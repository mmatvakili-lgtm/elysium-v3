"""صفحه‌ی مدیریت: فقط آمار تجمیعی و وضعیت سرور برای مدیر.

حریم خصوصی کاربران ساختاری حفظ می‌شود: هیچ نام‌کاربری، نام نمایشی، نام فضا، متن (نامه/ژورنال/گاوصندوق/پاسخ‌ها)، فایل، آدرس IP، شناسه‌ی تلگرام یا داده‌ی چرخه
در هیچ پاسخی نیست؛ فقط شمارش و توزیع. دسترسی: نام‌کاربری در ELYSIUM_ADMIN_USERS + (به‌طور پیش‌فرض) تأیید دومرحله‌ای روشن. برای کاربر دیگر مسیر ۴۰۴ می‌دهد.
هر بازدید و هر عمل مدیر در گزارش فعالیتِ خودِ مدیر ثبت می‌شود؛ اعمال حساس (بکاپ، هشدار آزمایشی) رمز را دوباره می‌خواهند."""
import os
import platform
import sys
from datetime import timedelta
from functools import wraps

from flask import Blueprint, g, jsonify

from .api_common import body, ok
from .config import Config
from .db import get_db
from . import errlog, ops, security as sec, util

bp = Blueprint("admin", __name__, url_prefix="/api/admin")
STARTED = util.now()
# جدول → ستون زمان ساخت؛ فقط برای شمارش استفاده می‌شود
CONTENT = (("memories", "created_at"), ("letters", "created_at"), ("pigeons", "created_at"), ("echoes", "created_at"), ("doodles", "created_at"), ("feelings", "created_at"),
           ("songs", "created_at"), ("reasons", "created_at"), ("keepsakes", "created_at"), ("vault_items", "created_at"), ("stars", "created_at"), ("places", "created_at"),
           ("dreams", "created_at"), ("journal", "created_at"), ("mission_done", "created_at"), ("events", "created_at"))


def admin_only(fn):
    @wraps(fn)
    def w(*a, **k):
        u = getattr(g, "user", None)
        if u is None:
            return sec.err("unauthenticated", 401)
        if u["username"].lower() not in Config.ADMIN_USERS:
            return sec.err("not_found", 404)
        if Config.ADMIN_REQUIRE_2FA and not u["totp_enabled"]:
            return sec.err("admin_needs_2fa", 403)
        return fn(*a, **k)
    return w


def _n(db, sql, *args):
    try:
        return db.execute(sql, args).fetchone()[0] or 0
    except Exception:
        return 0


def _dir_size(path):
    total = 0
    try:
        for root, _, files in os.walk(path):
            for f in files:
                try:
                    total += os.path.getsize(os.path.join(root, f))
                except OSError:
                    pass
    except OSError:
        pass
    return total


@bp.get("/stats")
@admin_only
def stats():
    if not sec.hit(f"admin:{g.user['id']}", 60, 3600):
        return sec.err("rate_limited", 429)
    db = get_db()
    now = util.now()
    ago = lambda **kw: util.iso(now - timedelta(**kw))
    d1, d7, d30 = ago(days=1), ago(days=7), ago(days=30)

    users = _n(db, "SELECT COUNT(*) FROM users")
    spaces = _n(db, "SELECT COUNT(*) FROM spaces")
    by_members = {r[0]: r[1] for r in db.execute("SELECT m, COUNT(*) FROM (SELECT (SELECT COUNT(*) FROM users u WHERE u.space_id=s.id) m FROM spaces s) GROUP BY m").fetchall()}
    # ثبت‌نام و محتوای ۳۰ روز اخیر (به تفکیک روز، به وقت UTC)
    days = [(now - timedelta(days=i)).strftime("%Y-%m-%d") for i in range(29, -1, -1)]
    signups = {r[0]: r[1] for r in db.execute("SELECT substr(created_at,1,10), COUNT(*) FROM users WHERE created_at>=? GROUP BY 1", (d30,)).fetchall()}
    content_day = {}
    totals = []
    for tbl, col in CONTENT:
        total = _n(db, f"SELECT COUNT(*) FROM {tbl}")
        last7 = _n(db, f"SELECT COUNT(*) FROM {tbl} WHERE {col}>=?", d7)
        totals.append({"key": tbl, "total": total, "last7": last7})
        try:
            for r in db.execute(f"SELECT substr({col},1,10), COUNT(*) FROM {tbl} WHERE {col}>=? GROUP BY 1", (d30,)).fetchall():
                content_day[r[0]] = content_day.get(r[0], 0) + r[1]
        except Exception:
            pass
    logins = db.execute("SELECT event, COUNT(*) FROM audit WHERE created_at>=? AND event IN ('login','login_failed','2fa_failed','password_reset','recovery_code_used') GROUP BY 1", (d1,)).fetchall()
    sec_ev = {r[0]: r[1] for r in logins}
    sizes = {"db": os.path.getsize(Config.DB_PATH) if Config.DB_PATH.exists() else 0, "uploads": _dir_size(Config.UPLOAD_DIR),
             "backups": sum(b.stat().st_size for b in ops.backups()), "quota": Config.DATA_QUOTA_MB * 1048576 if Config.DATA_QUOTA_MB else None}
    bk = [{"name": b.name, "size": b.stat().st_size, "age_h": round((now.timestamp() - b.stat().st_mtime) / 3600, 1)} for b in ops.backups()[-7:]][::-1]
    cron = ops._age_s(ops._marker("heartbeat"))
    sec.audit("admin_view")
    return jsonify({
        "generated_at": util.iso(),
        "errors": errlog.recent(30),
        "users": {"total": users, "new_24h": _n(db, "SELECT COUNT(*) FROM users WHERE created_at>=?", d1), "new_7d": _n(db, "SELECT COUNT(*) FROM users WHERE created_at>=?", d7),
                  "new_30d": _n(db, "SELECT COUNT(*) FROM users WHERE created_at>=?", d30), "active_24h": _n(db, "SELECT COUNT(*) FROM users WHERE last_seen>=?", d1),
                  "active_7d": _n(db, "SELECT COUNT(*) FROM users WHERE last_seen>=?", d7), "active_30d": _n(db, "SELECT COUNT(*) FROM users WHERE last_seen>=?", d30),
                  "online_now": _n(db, "SELECT COUNT(*) FROM users WHERE last_seen>=?", ago(seconds=60)), "no_space": _n(db, "SELECT COUNT(*) FROM users WHERE space_id IS NULL"),
                  "twofa": _n(db, "SELECT COUNT(*) FROM users WHERE totp_enabled=1"), "tg_linked": _n(db, "SELECT COUNT(*) FROM users WHERE tg_chat_id IS NOT NULL"),
                  "lang": {r[0]: r[1] for r in db.execute("SELECT lang, COUNT(*) FROM users GROUP BY 1").fetchall()},
                  "theme": {r[0]: r[1] for r in db.execute("SELECT theme, COUNT(*) FROM users GROUP BY 1").fetchall()}},
        "spaces": {"total": spaces, "couples": by_members.get(2, 0), "single": by_members.get(1, 0), "empty": by_members.get(0, 0), "new_7d": _n(db, "SELECT COUNT(*) FROM spaces WHERE created_at>=?", d7),
                   "ai_enabled": _n(db, "SELECT COUNT(*) FROM spaces WHERE ai_enabled=1"), "avg_streak": round(_n(db, "SELECT AVG(streak) FROM spaces"), 1),
                   "best_streak": _n(db, "SELECT MAX(best_streak) FROM spaces"), "tg_groups": _n(db, "SELECT COUNT(*) FROM tg_groups"),
                   "calendar": {r[0]: r[1] for r in db.execute("SELECT calendar, COUNT(*) FROM spaces GROUP BY 1").fetchall()}},
        "series": {"days": days, "signups": [signups.get(d, 0) for d in days], "content": [content_day.get(d, 0) for d in days]},
        "content": sorted(totals, key=lambda x: -x["total"]),
        "pigeons": {"delivered": _n(db, "SELECT COUNT(*) FROM pigeons WHERE fate='deliver'"), "lost": _n(db, "SELECT COUNT(*) FROM pigeons WHERE fate='lost'"),
                    "km": round(_n(db, "SELECT SUM(distance_km) FROM pigeons WHERE fate='deliver'"))},
        "security": {"logins_24h": sec_ev.get("login", 0), "failed_logins_24h": sec_ev.get("login_failed", 0), "failed_2fa_24h": sec_ev.get("2fa_failed", 0),
                     "resets_24h": sec_ev.get("password_reset", 0), "recovery_used_24h": sec_ev.get("recovery_code_used", 0), "locked_now": _n(db, "SELECT COUNT(*) FROM users WHERE locked_until>?", util.iso()),
                     "sessions": _n(db, "SELECT COUNT(*) FROM sessions WHERE expires_at>?", util.iso())},
        "system": {"health": ops.health(db), "sizes": sizes, "backups": bk, "cron_age_s": None if cron is None else int(cron), "uptime_s": int((now - STARTED).total_seconds()),
                   "python": platform.python_version(), "schema": _n(db, "PRAGMA user_version"), "bot": bool(Config.TELEGRAM_TOKEN), "ai": bool(Config.GEMINI_API_KEY),
                   "admin_tg": os.environ.get("ELYSIUM_ADMIN_TG_ID", "").strip().lstrip("-").isdigit(), "offsite_backup": os.environ.get("ELYSIUM_BACKUP_TO_ADMIN", "").strip().lower() in ("1", "true", "yes")},
    })


def _confirm():
    if not sec.verify_password(g.user["password_hash"], str(body().get("password", ""))):
        return sec.err("invalid_credentials", 403)
    if not sec.hit(f"adminact:{g.user['id']}", 10, 3600):
        return sec.err("rate_limited", 429)
    return None


@bp.post("/backup")
@admin_only
def backup():
    bad = _confirm()
    if bad:
        return bad
    try:
        p = ops.backup_now()
    except Exception:
        return sec.err("backup_failed", 500)
    sec.audit("admin_backup")
    return ok(name=p.name, size=p.stat().st_size)


@bp.post("/test_alert")
@admin_only
def test_alert():
    bad = _confirm()
    if bad:
        return bad
    sent = ops.alert_admin("پیام آزمایشی: هشدارهای مدیر کار می‌کنند.", "test", 0)
    sec.audit("admin_test_alert")
    return ok(sent=bool(sent))
