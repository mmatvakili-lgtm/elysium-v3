import hmac
import sqlite3
import re
from datetime import timedelta

from flask import Blueprint, g, jsonify, request

from .api_common import body, ok, HEX
from .config import Config
from .db import get_db, one, q, run, tx
from . import files, security as sec, services, util
from .notify import notify

bp = Blueprint("auth", __name__, url_prefix="/api")
USERNAME = re.compile(r"^[a-z0-9_.]{3,24}$")
RECOVERY_RE = re.compile(r"^\d{6}$")


def _audio():
    from .config import ROOT
    return {n: (ROOT / "static" / "audio" / f"{n}.mp3").is_file() for n in ("magic", "relax", "shrine")}


def _config():
    return {"audio": _audio(), "registration_open": Config.OPEN_REGISTRATION, "telegram_bot": Config.TELEGRAM_BOT_USERNAME,
            "ai_available": bool(Config.GEMINI_API_KEY), "avatar_upload": files.Image is not None}


@bp.get("/config")
def config():
    return jsonify(_config())


def _me_payload():
    u = g.user
    out = {"user": services.user_public(u, me=True), "csrf": g.session["csrf"], "config": _config(),
           "space": None, "partner": None, "invite": None}
    if u["space_id"]:
        db = get_db()
        sp = services.checkin(db, u)
        out["space"] = services.space_public(sp)
        p = sec.partner_of(u)
        out["partner"] = services.user_public(p) if p else None
        if not p:
            out["invite"] = services.active_invite(db, u["space_id"])
    return out


@bp.get("/me")
def me():
    if g.user is None:
        return jsonify({"error": "unauthenticated", "config": _config()}), 401
    run("UPDATE users SET last_seen=? WHERE id=?", (util.iso(), g.user["id"]))
    g.user = one("SELECT * FROM users WHERE id=?", (g.user["id"],))
    return jsonify(_me_payload())


# ---------- ثبت‌نام / ورود ----------
@bp.post("/register")
def register():
    d = body()
    if not Config.OPEN_REGISTRATION:
        if not Config.PLATFORM_INVITE or not hmac.compare_digest(str(d.get("platform_invite", "")), Config.PLATFORM_INVITE):
            return sec.err("registration_closed", 403)
    if not sec.hit(f"reg:{sec.client_ip()}", 10, 3600):
        return sec.err("rate_limited", 429)
    username = str(d.get("username", "")).strip().lower()
    pw = d.get("password", "")
    if not USERNAME.match(username):
        return sec.err("bad_username")
    prob = sec.password_problem(pw, username)
    if prob:
        return sec.err(prob)
    if one("SELECT 1 FROM users WHERE username=?", (username,)):
        return sec.err("username_taken", 409)
    color = d.get("color") if HEX.match(str(d.get("color", ""))) else "#F97B22"
    lang = d.get("lang") if d.get("lang") in ("fa", "en") else "fa"
    tz = d.get("tz") if util.valid_tz(d.get("tz", "")) else ("Asia/Tehran" if lang == "fa" else "UTC")
    name = util.clean(d.get("display_name"), 40) or username
    pwh = sec.hash_password(pw)          # هش سنگین قبل از قفل نوشتن، تا ترافیک هم‌زمان معطل نماند
    db = get_db()
    try:
        with tx(db):                          # ثبت‌نام اتمی: یا همه‌چیز، یا هیچ (کاربر نیمه‌کاره نمی‌ماند)
            uid = run("INSERT INTO users(username,display_name,password_hash,color,lang,tz,theme,created_at,password_changed_at) VALUES(?,?,?,?,?,?,?,?,?)",
                      (username, name, pwh, color, lang, tz, "ember", util.iso(), util.iso()))
            codes = sec.make_recovery_codes(uid)
            sec.audit("register", uid)
            tok, csrf = sec.create_session(uid)
    except sqlite3.IntegrityError:
        return sec.err("username_taken", 409)
    joined = None
    if d.get("invite_code"):          # join_space تراکنش خودش را دارد؛ بعد از ثبت‌نام اتمی
        user = one("SELECT * FROM users WHERE id=?", (uid,))
        joined = services.join_space(db, user, d["invite_code"]) or "ok"
    resp = jsonify({"ok": True, "recovery_codes": codes, "csrf": csrf, "join": joined})
    return sec.set_cookie(resp, tok)


def _register_failure(u):
    n = u["failed_logins"] + 1
    lock = None
    if n >= 5:
        lock = util.iso(util.now() + timedelta(minutes=min(5 * 2 ** (n - 5), 720)))
    run("UPDATE users SET failed_logins=?, locked_until=? WHERE id=?", (n, lock, u["id"]))


@bp.post("/login")
def login():
    d = body()
    ip = sec.client_ip()
    if not sec.hit(f"login:{ip}", 30, 600):
        return sec.err("rate_limited", 429)
    username = str(d.get("username", "")).strip().lower()
    pw = str(d.get("password", ""))
    u = one("SELECT * FROM users WHERE username=?", (username,)) if USERNAME.match(username) else None
    if not u:
        sec.fake_verify(pw)
        return sec.err("invalid_credentials", 401)
    if u["locked_until"] and util.parse_iso(u["locked_until"]) > util.now():
        mins = max(1, int((util.parse_iso(u["locked_until"]) - util.now()).total_seconds() // 60) + 1)
        return sec.err("locked", 429, retry_minutes=mins)
    if not sec.verify_password(u["password_hash"], pw):
        _register_failure(u)
        sec.audit("login_failed", u["id"])
        return sec.err("invalid_credentials", 401)
    if u["totp_enabled"]:
        code = str(d.get("code", "")).strip()
        if not code:
            return jsonify({"need_2fa": True})
        good = False
        if RECOVERY_RE.match(code.replace(" ", "")):
            step = sec.totp_verify(sec.unseal(u["totp_secret"]), code, u["totp_last_step"])
            if step:
                run("UPDATE users SET totp_last_step=? WHERE id=?", (step, u["id"]))
                good = True
        elif sec.use_recovery_code(u["id"], code):
            good = True
            sec.audit("recovery_code_used", u["id"])
        if not good:
            _register_failure(u)
            sec.audit("2fa_failed", u["id"])
            return sec.err("invalid_code", 401)
    run("UPDATE users SET failed_logins=0, locked_until=NULL, last_seen=? WHERE id=?", (util.iso(), u["id"]))
    tok, csrf = sec.create_session(u["id"])
    sec.audit("login", u["id"], sec.device_label())
    notify(u, "n_login", markup=None, device=f"{sec.device_label()} · {ip}")
    resp = jsonify({"ok": True, "csrf": csrf})
    return sec.set_cookie(resp, tok)


@bp.post("/logout")
def logout():
    if g.session:
        run("DELETE FROM sessions WHERE id=?", (g.session["id"],))
    return sec.clear_cookie(jsonify({"ok": True}))


# ---------- رمز عبور ----------
@bp.post("/password/change")
@sec.auth
def password_change():
    d = body()
    if not sec.hit(f"pwchg:{g.user['id']}", 8, 3600):
        return sec.err("rate_limited", 429)
    if not sec.verify_password(g.user["password_hash"], str(d.get("old_password", ""))):
        return sec.err("invalid_credentials", 403)
    prob = sec.password_problem(d.get("new_password"), g.user["username"])
    if prob:
        return sec.err(prob)
    run("UPDATE users SET password_hash=?, password_changed_at=? WHERE id=?",
        (sec.hash_password(d["new_password"]), util.iso(), g.user["id"]))
    run("DELETE FROM sessions WHERE user_id=? AND id!=?", (g.user["id"], g.session["id"]))
    sec.audit("password_changed")
    notify(g.user, "n_pw_changed", markup=None)
    return ok()


@bp.post("/password/reset")
def password_reset():
    d = body()
    username = str(d.get("username", "")).strip().lower()
    if not sec.hit(f"reset:{sec.client_ip()}", 8, 3600) or not sec.hit(f"reset-u:{username}", 6, 3600):
        return sec.err("rate_limited", 429)
    u = one("SELECT * FROM users WHERE username=?", (username,))
    prob = sec.password_problem(d.get("new_password"), username)
    if prob:
        return sec.err(prob)
    if not u or not sec.use_recovery_code(u["id"], d.get("recovery_code", "")):
        return sec.err("invalid_recovery", 401)
    run("UPDATE users SET password_hash=?, password_changed_at=?, failed_logins=0, locked_until=NULL WHERE id=?",
        (sec.hash_password(d["new_password"]), util.iso(), u["id"]))
    run("DELETE FROM sessions WHERE user_id=?", (u["id"],))
    sec.audit("password_reset", u["id"])
    notify(u, "n_pw_changed", markup=None)
    return ok()


def _reauth():
    d = body()
    if not sec.hit(f"reauth:{g.user['id']}", 10, 600):
        return sec.err("rate_limited", 429)
    if not sec.verify_password(g.user["password_hash"], str(d.get("password", ""))):
        return sec.err("invalid_credentials", 403)
    return None


# ---------- ۲FA ----------
@bp.post("/2fa/setup")
@sec.auth
def totp_setup():
    bad = _reauth()
    if bad:
        return bad
    if g.user["totp_enabled"]:
        return sec.err("already_enabled", 409)
    secret = sec.new_totp_secret()
    run("UPDATE users SET totp_secret=? WHERE id=?", (sec.seal(secret), g.user["id"]))
    return ok(secret=secret, uri=sec.totp_uri(secret, g.user["username"]))


@bp.post("/2fa/enable")
@sec.auth
def totp_enable():
    if not g.user["totp_secret"] or g.user["totp_enabled"]:
        return sec.err("bad_state", 409)
    step = sec.totp_verify(sec.unseal(g.user["totp_secret"]), body().get("code", ""), 0)
    if not step:
        return sec.err("invalid_code", 400)
    run("UPDATE users SET totp_enabled=1, totp_last_step=? WHERE id=?", (step, g.user["id"]))
    codes = sec.make_recovery_codes(g.user["id"])
    sec.audit("2fa_enabled")
    return ok(recovery_codes=codes)


@bp.post("/2fa/disable")
@sec.auth
def totp_disable():
    bad = _reauth()
    if bad:
        return bad
    run("UPDATE users SET totp_enabled=0, totp_secret=NULL WHERE id=?", (g.user["id"],))
    sec.audit("2fa_disabled")
    return ok()


@bp.post("/recovery/regenerate")
@sec.auth
def recovery_regen():
    bad = _reauth()
    if bad:
        return bad
    sec.audit("recovery_regenerated")
    return ok(recovery_codes=sec.make_recovery_codes(g.user["id"]))


@bp.get("/recovery/remaining")
@sec.auth
def recovery_left():
    n = one("SELECT COUNT(*) c FROM recovery_codes WHERE user_id=? AND used_at IS NULL", (g.user["id"],))["c"]
    return ok(remaining=n)


# ---------- نشست‌ها و لاگ ----------
@bp.get("/sessions")
@sec.auth
def sessions():
    rows = q("SELECT * FROM sessions WHERE user_id=? ORDER BY last_seen DESC", (g.user["id"],))
    return jsonify({"sessions": [{"id": s["id"], "device": s["device"], "ip": s["ip"], "created_at": s["created_at"],
                                  "last_seen": s["last_seen"], "current": s["id"] == g.session["id"]} for s in rows]})


@bp.delete("/sessions/<int:sid>")
@sec.auth
def session_revoke(sid):
    run("DELETE FROM sessions WHERE id=? AND user_id=? AND id!=?", (sid, g.user["id"], g.session["id"]))
    return ok()


@bp.post("/sessions/revoke_others")
@sec.auth
def sessions_revoke_others():
    run("DELETE FROM sessions WHERE user_id=? AND id!=?", (g.user["id"], g.session["id"]))
    sec.audit("sessions_revoked")
    return ok()


@bp.get("/audit")
@sec.auth
def audit_log():
    rows = q("SELECT event,detail,ip,created_at FROM audit WHERE user_id=? ORDER BY id DESC LIMIT 30", (g.user["id"],))
    return jsonify({"events": [dict(r) for r in rows]})


# ---------- پروفایل ----------
@bp.patch("/profile")
@sec.auth
def profile_update():
    d = body()
    sets, args = [], []
    if "display_name" in d:
        name = util.clean(d["display_name"], 40)
        if not name:
            return sec.err("bad_name")
        sets.append("display_name=?"); args.append(name)
    if "color" in d and HEX.match(str(d["color"])):
        sets.append("color=?"); args.append(d["color"])
    if d.get("lang") in ("fa", "en"):
        sets.append("lang=?"); args.append(d["lang"])
    if d.get("gender") in ("", "female", "male"):
        sets.append("gender=?"); args.append(d["gender"])
        if d["gender"] == "male":                     # مردها چرخه‌ی شخصی ندارند: ردیابی خاموش می‌شود (وضعیت همراه همچنان دیده می‌شود)
            run("UPDATE cycle_settings SET enabled=0 WHERE user_id=?", (g.user["id"],))
    if d.get("theme") in services.THEMES:
        sets.append("theme=?"); args.append(d["theme"])
    if "tz" in d and util.valid_tz(str(d["tz"])):
        sets.append("tz=?"); args.append(d["tz"])
    if "city" in d:
        city = util.clean(d["city"], 80)
        try:
            lat, lon = (float(d["lat"]), float(d["lon"])) if city else (None, None)
        except (TypeError, ValueError, KeyError):
            return sec.err("bad_location")
        if city and not (-90 <= lat <= 90 and -180 <= lon <= 180):
            return sec.err("bad_location")
        sets += ["city=?", "lat=?", "lon=?"]; args += [city or None, lat, lon]
    for k in ("tg_notify", "mood_alerts", "night_owl"):
        if k in d:
            sets.append(f"{k}=?"); args.append(1 if d[k] else 0)
    for k in ("notify_hour", "weekly_hour"):                # ساعت پیام‌های خودکار (۰ تا ۲۳)
        if k in d:
            hv = d[k]
            if not isinstance(hv, int) or isinstance(hv, bool) or not 0 <= hv <= 23:
                return sec.err("bad_hour")
            sets.append(f"{k}=?"); args.append(hv)
    if sets:
        run(f"UPDATE users SET {','.join(sets)} WHERE id=?", (*args, g.user["id"]))
    u = one("SELECT * FROM users WHERE id=?", (g.user["id"],))
    return ok(user=services.user_public(u, me=True))


@bp.post("/profile/avatar")
@sec.auth
def avatar():
    f = request.files.get("file")
    if not f:
        return sec.err("no_file")
    try:
        uri = files.avatar_data_uri(f)
    except files.UploadError as e:
        return sec.err(e.code)
    run("UPDATE users SET avatar=? WHERE id=?", (uri, g.user["id"]))
    return ok(avatar=uri)


# ---------- تلگرام ----------
@bp.post("/telegram/link")
@sec.auth
def tg_link():
    if not Config.TELEGRAM_BOT_USERNAME:
        return sec.err("bot_not_configured", 503)
    run("DELETE FROM tg_link_codes WHERE user_id=? OR expires_at<?", (g.user["id"], util.iso()))
    code = util.code(10)
    run("INSERT INTO tg_link_codes(code,user_id,expires_at) VALUES(?,?,?)",
        (code, g.user["id"], util.iso(util.now() + timedelta(minutes=10))))
    return ok(code=code, link=f"https://t.me/{Config.TELEGRAM_BOT_USERNAME}?start=link_{code}")


@bp.post("/telegram/unlink")
@sec.auth
def tg_unlink():
    run("UPDATE users SET tg_chat_id=NULL WHERE id=?", (g.user["id"],))
    sec.audit("telegram_unlinked")
    return ok()


# ---------- حذف حساب ----------
@bp.post("/account/delete")
@sec.auth
def account_delete():
    bad = _reauth()
    if bad:
        return bad
    uid, sid = g.user["id"], g.user["space_id"]
    run("DELETE FROM users WHERE id=?", (uid,))
    if sid:
        services.drop_space_if_empty(get_db(), sid)
    return sec.clear_cookie(jsonify({"ok": True}))
