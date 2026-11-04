"""منطق مشترک بین API، ربات و کارهای زمان‌بندی‌شده."""
import json
import random
from datetime import timedelta

from .config import Config
from . import cycle, util
from .notify import notify

KEY_EVERY = 3        # هر ۳ روز حضور هم‌زمان هر دو نفر = یک کلید طلایی (مثل نسخه‌ی قبلی)
THEMES = ("ember", "gold", "moon", "dawn")


def user_public(u, me=False):
    out = {"id": u["id"], "display_name": u["display_name"], "avatar": u["avatar"], "color": u["color"],
           "tz": u["tz"], "last_seen": u["last_seen"], "city": u["city"]}
    seen = util.parse_iso(u["last_seen"])
    out["online"] = bool(seen and (util.now() - seen).total_seconds() < 45)
    if me:
        out.update({"username": u["username"], "lang": u["lang"], "theme": u["theme"] if u["theme"] in THEMES else "ember",
                    "gender": u["gender"], "has_location": u["lat"] is not None, "night_owl": bool(u["night_owl"]),
                    "totp_enabled": bool(u["totp_enabled"]), "tg_linked": bool(u["tg_chat_id"]),
                    "tg_notify": bool(u["tg_notify"]), "mood_alerts": bool(u["mood_alerts"]), "notify_hour": u["notify_hour"], "weekly_hour": u["weekly_hour"],
                    "is_admin": u["username"].lower() in Config.ADMIN_USERS})
    return out


def is_online(u):
    seen = util.parse_iso(u["last_seen"])
    return bool(seen and (util.now() - seen).total_seconds() < 45)


def _about(sp):
    from . import ai
    return ai.about_of(sp)


def space_public(sp):
    return {"id": sp["id"], "name": sp["name"], "started_on": sp["started_on"], "calendar": sp["calendar"],
            "tz": sp["tz"], "ai_enabled": bool(sp["ai_enabled"]), "streak": sp["streak"],
            "best_streak": sp["best_streak"], "keys": sp["keys"], "about": _about(sp)}


def members(db, space_id):
    return db.execute("SELECT * FROM users WHERE space_id=? ORDER BY id", (space_id,)).fetchall()


def file_url(space_id, name):
    return f"/api/f/{space_id}/{name}" if name else None


# ---------- رشته‌ی روزهای مشترک ----------
def checkin(db, user):
    sp = db.execute("SELECT * FROM spaces WHERE id=?", (user["space_id"],)).fetchone()
    if not sp:
        return None
    day = util.local_today(sp["tz"])
    if sp["last_streak_day"] == day.isoformat():       # امروز هر دو آمده‌اند و رگه ثبت شده؛ نبض‌های بعدی نیازی به نوشتن ندارند
        return sp
    db.execute("INSERT OR IGNORE INTO checkins(space_id,day,user_id) VALUES(?,?,?)", (sp["id"], day.isoformat(), user["id"]))
    n = db.execute("SELECT COUNT(DISTINCT user_id) c FROM checkins WHERE space_id=? AND day=?", (sp["id"], day.isoformat())).fetchone()["c"]
    if n >= 2 and sp["last_streak_day"] != day.isoformat():
        prev = (day - timedelta(days=1)).isoformat()
        streak = sp["streak"] + 1 if sp["last_streak_day"] == prev else 1
        keys = sp["keys"] + (1 if streak % KEY_EVERY == 0 else 0)
        db.execute("UPDATE spaces SET streak=?, best_streak=MAX(best_streak,?), last_streak_day=?, keys=? WHERE id=?",
                   (streak, streak, day.isoformat(), keys, sp["id"]))
        if keys > sp["keys"]:
            for m in members(db, sp["id"]):
                notify(m, "n_key", streak=streak)
        sp = db.execute("SELECT * FROM spaces WHERE id=?", (sp["id"],)).fetchone()
    return sp


# ---------- دلیل امروز ----------
def reveal_today(db, recipient):
    """(reason, is_new) — یک دلیل تازه از همراه برای امروزِ گیرنده."""
    partner = db.execute("SELECT id FROM users WHERE space_id=? AND id!=?", (recipient["space_id"], recipient["id"])).fetchone()
    if not partner:
        return None, False
    today = util.local_today(recipient["tz"])
    rows = db.execute("SELECT * FROM reasons WHERE space_id=? AND author_id=? AND revealed_at IS NOT NULL ORDER BY revealed_at DESC LIMIT 1",
                      (recipient["space_id"], partner["id"])).fetchall()
    if rows:
        at = util.parse_iso(rows[0]["revealed_at"]).astimezone(util.zone(recipient["tz"])).date()
        if at == today:
            return rows[0], False
    pool = db.execute("SELECT * FROM reasons WHERE space_id=? AND author_id=? AND revealed_at IS NULL",
                      (recipient["space_id"], partner["id"])).fetchall()
    if not pool:
        total = db.execute("SELECT COUNT(*) c FROM reasons WHERE space_id=? AND author_id=?",
                           (recipient["space_id"], partner["id"])).fetchone()["c"]
        if not total:
            return None, False
        db.execute("UPDATE reasons SET revealed_at=NULL WHERE space_id=? AND author_id=?", (recipient["space_id"], partner["id"]))
        pool = db.execute("SELECT * FROM reasons WHERE space_id=? AND author_id=?", (recipient["space_id"], partner["id"])).fetchall()
    pick = random.choice(pool)
    db.execute("UPDATE reasons SET revealed_at=? WHERE id=?", (util.iso(), pick["id"]))
    return db.execute("SELECT * FROM reasons WHERE id=?", (pick["id"],)).fetchone(), True


def reason_view(r):
    return {"id": r["id"], "emoji": r["emoji"] or "💗", "title": r["title"], "body": r["body"] or "",
            "revealed_at": r["revealed_at"]}


# ---------- نامه‌ها ----------
def letter_locked_for(letter, uid):
    """نامه برای این کاربر قفل است؟ (نویسنده هیچ‌وقت قفل نمی‌بیند)"""
    return bool(letter["author_id"] != uid and letter["unlock_at"] and not letter["key_opened"]
                and util.in_future(letter["unlock_at"]))


def counts_unread(db, user):
    sid, uid = user["space_id"], user["id"]
    now_s = util.iso()
    letters = db.execute("""SELECT COUNT(*) c FROM letters WHERE space_id=? AND author_id!=? AND read_at IS NULL
                            AND (unlock_at IS NULL OR unlock_at<=? OR key_opened=1)
                            AND (notified=1 OR notify_at<=?)""", (sid, uid, now_s, now_s)).fetchone()["c"]
    echoes = db.execute("SELECT COUNT(*) c FROM echoes WHERE space_id=? AND sender_id!=? AND read_at IS NULL", (sid, uid)).fetchone()["c"]
    doodles = db.execute("SELECT COUNT(*) c FROM doodles WHERE space_id=? AND sender_id!=? AND seen_at IS NULL", (sid, uid)).fetchone()["c"]
    feelings = db.execute("SELECT COUNT(*) c FROM feelings WHERE space_id=? AND sender_id!=? AND seen_at IS NULL", (sid, uid)).fetchone()["c"]
    return {"letters": letters, "echoes": echoes, "doodles": doodles, "feelings": feelings}


REMIND_DAYS = (0, 1, 2, 3, 5, 7, 10, 14, 21, 30)      # چند روز قبل می‌شود یادآوری گرفت (۰ = همان روز)


def remind_cfg(row, member_ids):
    """تنظیم یادآور یک رویداد: چه کسانی، چند روز قبل، ساعت چند. ستون خالی = رفتار قدیمی (هر دو نفر، همان روز و یک روز قبل)"""
    try:
        users = json.loads(row["remind_users"]) if row["remind_users"] is not None else list(member_ids)
        days = json.loads(row["remind_days"]) if row["remind_days"] else [0, 1]
    except (ValueError, TypeError):
        users, days = list(member_ids), [0, 1]
    hour = row["remind_hour"] if row["remind_hour"] is not None else 9
    return {"users": [u for u in users if u in member_ids], "days": sorted({d for d in days if d in REMIND_DAYS}), "hour": hour}


def parse_remind(raw, member_ids):
    """ورودی یادآور از کاربر → (users_json, days_json, hour)؛ None اگر فرستاده نشده باشد. کاربر یا روزِ خالی = یادآور خاموش"""
    if not isinstance(raw, dict):
        return None
    users = [u for u in (raw.get("users") or []) if isinstance(u, int) and not isinstance(u, bool) and u in member_ids][:2]
    days = sorted({d for d in (raw.get("days") or []) if isinstance(d, int) and not isinstance(d, bool) and d in REMIND_DAYS})
    h = raw.get("hour")
    hour = h if isinstance(h, int) and not isinstance(h, bool) and 0 <= h <= 23 else 9
    if not users or not days:
        users, days = [], []
    return json.dumps(sorted(set(users))), json.dumps(days), hour


def sorted_events(db, sp, tz):
    today = util.local_today(tz)
    rows = db.execute("SELECT * FROM events WHERE space_id=?", (sp["id"],)).fetchall()
    ids = [m["id"] for m in members(db, sp["id"])]
    views = []
    for r in rows:
        v = util.event_view(r, today, sp["calendar"])
        v["remind"] = remind_cfg(r, ids)
        views.append(v)

    def key(v):
        if v["today"]:
            return (0, 0)
        if v["next"]:
            return (1, v["next"]["days"])
        return (2, -(v["elapsed"]["total_days"] if v["elapsed"] else 0))
    return sorted(views, key=key)


# ---------- پیوستن به فضا ----------
def join_space(db, user, code_raw):
    """None یعنی موفق؛ در غیر این صورت کد خطا"""
    from .notify import notify as _n
    code = "".join(ch for ch in str(code_raw or "").upper() if ch.isalnum())
    if len(code) < 6:
        return "invalid_invite"
    db.execute("BEGIN IMMEDIATE")
    try:
        u = db.execute("SELECT space_id FROM users WHERE id=?", (user["id"],)).fetchone()
        inv = db.execute("SELECT * FROM invites WHERE code=?", (code,)).fetchone()
        if u["space_id"]:
            err = "already_in_space"
        elif not inv or inv["used_at"] or util.parse_iso(inv["expires_at"]) <= util.now():
            err = "invalid_invite"
        elif db.execute("SELECT COUNT(*) c FROM users WHERE space_id=?", (inv["space_id"],)).fetchone()["c"] >= 2:
            err = "space_full"
        else:
            db.execute("UPDATE users SET space_id=? WHERE id=?", (inv["space_id"], user["id"]))
            db.execute("UPDATE invites SET used_by=?, used_at=? WHERE id=?", (user["id"], util.iso(), inv["id"]))
            err = None
        db.execute("COMMIT" if err is None else "ROLLBACK")
    except Exception:
        db.execute("ROLLBACK")
        raise
    if err is None:
        cycle.reset_sharing(db, [r["id"] for r in db.execute("SELECT id FROM users WHERE space_id=?", (inv["space_id"],)).fetchall()])   # اعضا عوض شد: اشتراک چرخه باید دوباره و آگاهانه روشن شود
        for m in db.execute("SELECT * FROM users WHERE space_id=? AND id!=?", (inv["space_id"], user["id"])).fetchall():
            if (m["color"] or "").lower() == (user["color"] or "").lower():       # دو ستاره‌ی هم‌رنگ؟ رنگ نفر دوم را متمایز کن
                db.execute("UPDATE users SET color=? WHERE id=?", ("#A8C99A" if m["color"].lower() != "#a8c99a" else "#F97B22", user["id"]))
            _n(m, "n_joined", name=user["display_name"])
    return err


def new_invite(db, space_id, user_id):
    db.execute("DELETE FROM invites WHERE space_id=? AND used_at IS NULL", (space_id,))
    code = util.code(10)
    exp = util.iso(util.now() + timedelta(hours=Config.INVITE_HOURS))
    db.execute("INSERT INTO invites(space_id,code,created_by,expires_at) VALUES(?,?,?,?)", (space_id, code, user_id, exp))
    return {"code": f"{code[:5]}-{code[5:]}", "expires_at": exp}


def active_invite(db, space_id):
    r = db.execute("SELECT code,expires_at FROM invites WHERE space_id=? AND used_at IS NULL AND expires_at>? ORDER BY id DESC LIMIT 1",
                   (space_id, util.iso())).fetchone()
    return {"code": f"{r['code'][:5]}-{r['code'][5:]}", "expires_at": r["expires_at"]} if r else None


def drop_space_if_empty(db, space_id):
    from . import files
    if db.execute("SELECT COUNT(*) c FROM users WHERE space_id=?", (space_id,)).fetchone()["c"] == 0:
        db.execute("DELETE FROM spaces WHERE id=?", (space_id,))
        files.purge_space(space_id)
        return True
    return False
