"""کارهای زمان‌بندی‌شده؛ هر ۵ دقیقه یک بار اجرا شود (manage.py jobs یا /hooks/cron)."""
from datetime import timedelta

from . import services, util
from .notify import notify, fmt_dt


def run_all(db):
    from . import api_pigeon
    out = {"pigeons": api_pigeon.tick(db), "letters": scheduled_letters(db), "unlocked": unlocked_capsules(db), "reasons": morning_reasons(db),
           "events": event_reminders(db)}
    cleanup(db)
    return out


def _recipient(db, letter):
    return db.execute("SELECT * FROM users WHERE space_id=? AND id!=?", (letter["space_id"], letter["author_id"])).fetchone()


def scheduled_letters(db):
    n = 0
    for l in db.execute("SELECT * FROM letters WHERE notified=0 AND notify_at<=?", (util.iso(),)).fetchall():
        db.execute("UPDATE letters SET notified=1 WHERE id=?", (l["id"],))
        if db.execute("SELECT 1 FROM pigeons WHERE letter_id=?", (l["id"],)).fetchone():
            continue                                  # اعلان نامه‌ی کبوتری را api_pigeon.resolve فرستاده است
        r = _recipient(db, l)
        author = db.execute("SELECT display_name FROM users WHERE id=?", (l["author_id"],)).fetchone()
        if r and author:
            if l["unlock_at"] and util.in_future(l["unlock_at"]):
                cal = db.execute("SELECT calendar FROM spaces WHERE id=?", (l["space_id"],)).fetchone()["calendar"]
                notify(r, "n_capsule", name=author["display_name"], when=fmt_dt(l["unlock_at"], r["tz"], cal))
            else:
                notify(r, "n_letter", name=author["display_name"], title=l["title"])
        n += 1
    return n


def unlocked_capsules(db):
    n = 0
    for l in db.execute("SELECT * FROM letters WHERE unlock_notified=0 AND notified=1 AND unlock_at<=?", (util.iso(),)).fetchall():
        db.execute("UPDATE letters SET unlock_notified=1 WHERE id=?", (l["id"],))
        r = _recipient(db, l)
        author = db.execute("SELECT display_name FROM users WHERE id=?", (l["author_id"],)).fetchone()
        if r and author:
            notify(r, "n_unlocked", name=author["display_name"], title=l["title"])
        n += 1
    return n


def morning_reasons(db):
    n = 0
    for u in db.execute("SELECT * FROM users WHERE tg_chat_id IS NOT NULL AND tg_notify=1 AND space_id IS NOT NULL").fetchall():
        if not 9 <= util.local_now(u["tz"]).hour < 21:
            continue
        r, new = services.reveal_today(db, u)
        if r and new:
            p = db.execute("SELECT display_name FROM users WHERE space_id=? AND id!=?", (u["space_id"], u["id"])).fetchone()
            notify(u, "n_reason", name=p["display_name"], emoji=r["emoji"] or "💗", title=r["title"], body=r["body"] or "")
            n += 1
    return n


def event_reminders(db):
    n = 0
    for sp in db.execute("SELECT * FROM spaces").fetchall():
        if util.local_now(sp["tz"]).hour < 8:
            continue
        today = util.local_today(sp["tz"])
        for row in db.execute("SELECT * FROM events WHERE space_id=?", (sp["id"],)).fetchall():
            if row["last_reminded"] == today.isoformat():
                continue
            v = util.event_view(row, today, sp["calendar"])
            key = "n_event_today" if v["today"] else ("n_event_tomorrow" if v["next"] and v["next"]["days"] == 1 else None)
            if not key:
                continue
            title = f"{row['emoji']} {row['title']}" if row["emoji"] else row["title"]
            db.execute("UPDATE events SET last_reminded=? WHERE id=?", (today.isoformat(), row["id"]))
            for m in services.members(db, sp["id"]):
                notify(m, key, title=title)
            n += 1
    return n


def cleanup(db):
    from .config import Config
    cutoff = util.now().timestamp() - 3600
    for z in Config.DATA_DIR.glob("tmp*.zip"):          # خروجی‌های داده‌ای که حذفشان هنگام ارسال ممکن نشد
        try:
            if z.stat().st_mtime < cutoff:
                z.unlink()
        except OSError:
            pass
    now_s, old = util.iso(), util.iso(util.now() - timedelta(days=2))
    db.execute("DELETE FROM sessions WHERE expires_at<?", (now_s,))
    db.execute("DELETE FROM sessions WHERE last_seen<?", (util.iso(util.now() - timedelta(days=30)),))
    db.execute("DELETE FROM invites WHERE expires_at<? AND used_at IS NULL", (now_s,))
    db.execute("DELETE FROM tg_link_codes WHERE expires_at<?", (now_s,))
    db.execute("DELETE FROM rate_limits WHERE reset_at<?", (now_s,))
    db.execute("DELETE FROM processed_updates WHERE created_at<?", (old,))
    db.execute("DELETE FROM ai_history WHERE created_at<?", (util.iso(util.now() - timedelta(days=1)),))
    db.execute("DELETE FROM audit WHERE created_at<?", (util.iso(util.now() - timedelta(days=180)),))
