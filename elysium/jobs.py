"""کارهای زمان‌بندی‌شده؛ هر ۵ دقیقه یک بار اجرا شود (manage.py jobs یا /hooks/cron)."""
from datetime import timedelta

from . import cycle, services, util
from .notify import notify, fmt_dt


def run_all(db):
    import logging
    from . import api_pigeon, bot_group, bot_quick, duel, ops, tgcmds
    ops.heartbeat()
    steps = (("pigeons", api_pigeon.tick), ("letters", scheduled_letters), ("unlocked", unlocked_capsules), ("reasons", morning_reasons),
             ("events", event_reminders), ("cycle", cycle_reminders), ("groups", bot_group.daily_posts), ("weekly", bot_quick.weekly_summary), ("reminders", bot_quick.reminders_due), ("games", duel.remind_stale), ("storage", ops.storage_alert), ("backup", ops.maybe_backup), ("commands", tgcmds.sync), ("pet", pet_reminders))
    out, failed = {}, []
    import time
    for name, fn in steps:                 # خطای یک کار نباید بقیه را متوقف کند؛ مدیر خبردار می‌شود
        t0 = time.monotonic()
        try:
            out[name] = fn(db)
            if time.monotonic() - t0 > 3:
                logging.getLogger("elysium.jobs").warning("job %s slow: %.1fs", name, time.monotonic() - t0)
        except Exception as e:
            logging.getLogger("elysium.jobs").exception("job %s failed", name)
            out[name] = "error"
            failed.append(f"{name}: {type(e).__name__}: {e}")
    if failed:
        ops.alert_admin("کار(های) زمان‌بندی‌شده خطا دادند:\n" + "\n".join(failed), "jobs")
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


def _in_window(hour, start):
    """پیام‌های روزانه از ساعتی که کاربر انتخاب کرده تا ۱۲ ساعت بعد (حداکثر تا نیمه‌شب) فرستاده می‌شوند"""
    start = 9 if start is None else start
    return start <= hour < min(24, start + 12)


def morning_reasons(db):
    n = 0
    for u in db.execute("SELECT * FROM users WHERE tg_chat_id IS NOT NULL AND tg_notify=1 AND space_id IS NOT NULL").fetchall():
        if not _in_window(util.local_now(u["tz"]).hour, u["notify_hour"]):
            continue
        r, new = services.reveal_today(db, u)
        if r and new:
            p = db.execute("SELECT display_name FROM users WHERE space_id=? AND id!=?", (u["space_id"], u["id"])).fetchone()
            notify(u, "n_reason", name=p["display_name"], emoji=r["emoji"] or "💗", title=r["title"], body=r["body"] or "")
            n += 1
    return n


def event_reminders(db):
    """یادآور مناسبت‌ها: هر رویداد تنظیم خودش را دارد (برای چه کسی، چند روز قبل، ساعت چند)؛ هر اعلان برای هر (کاربر، تاریخ، فاصله) فقط یک بار می‌رود"""
    n = 0
    for sp in db.execute("SELECT * FROM spaces").fetchall():
        now = util.local_now(sp["tz"]); today = util.local_today(sp["tz"])
        mem = {m["id"]: m for m in services.members(db, sp["id"])}
        for row in db.execute("SELECT * FROM events WHERE space_id=?", (sp["id"],)).fetchall():
            cfg = services.remind_cfg(row, list(mem))
            if not cfg["users"] or not cfg["days"] or now.hour < cfg["hour"]:
                continue
            v = util.event_view(row, today, sp["calendar"])
            left = 0 if v["today"] else (v["next"]["days"] if v["next"] else None)
            if left is None or left not in cfg["days"]:
                continue
            ref = today.isoformat() if v["today"] else v["next"]["date"]
            key = "n_event_today" if left == 0 else ("n_event_tomorrow" if left == 1 else "n_event_soon")
            title = f"{row['emoji']} {row['title']}" if row["emoji"] else row["title"]
            for uid in cfg["users"]:
                cur = db.execute("INSERT OR IGNORE INTO event_notified(event_id,user_id,ref_day,offset,created_at) VALUES(?,?,?,?,?)", (row["id"], uid, ref, left, util.iso()))
                if cur.rowcount == 1 and notify(mem[uid], key, title=title, days=left):
                    n += 1
    return n


def _once(db, uid, kind, ref):
    """یک اعلان را برای هر (کاربر، نوع، مرجع) فقط یک بار مجاز می‌کند"""
    cur = db.execute("INSERT OR IGNORE INTO cycle_notified(user_id,kind,ref_day,created_at) VALUES(?,?,?,?)", (uid, kind, ref, util.iso()))
    return cur.rowcount == 1


def _end_ask_days(P):
    """روزهایی از پریودِ باز که می‌پرسیم «تموم شد؟»: طول معمول، دو روز بعد، پنج روز بعد"""
    return {P, P + 2, P + 5}


def cycle_reminders(db):
    """یادآور شروع پریود (برای خودش و، فقط با اجازه‌ی صریح، برای همراه) + یادآور ثبت روزانه"""
    from . import bot_cycle
    n = 0
    rows = db.execute("""SELECT u.*, s.avg_cycle, s.avg_period, s.show_fertile, s.remind_self, s.remind_partner, s.remind_days,
                                s.share_level, s.remind_log, s.cycle_min, s.cycle_max, s.period_min, s.period_max
                         FROM users u JOIN cycle_settings s ON s.user_id=u.id
                         WHERE s.enabled=1 AND u.tg_chat_id IS NOT NULL""").fetchall()
    for u in rows:
        now = util.local_now(u["tz"])
        if not _in_window(now.hour, u["notify_hour"]):
            continue
        today = now.date()
        state = cycle.compute(cycle.load_periods(db, u["id"]), today, u)
        if not state["has_data"] or state["stale"]:
            continue
        d, ref = state["days_to_next"], state["next_start"]
        wide = state.get("variable") and state["confidence"] in ("low", "learning") and not state.get("beyond") and state["range"][1] - state["range"][0] > 6
        if u["remind_self"]:
            if wide:                              # چرخه‌ی خیلی متغیر: به‌جای «روز مشخص» بازه را می‌گوییم (یک بار در هر چرخه)
                lo = (util.parse_date(state["window"][0]) - today).days
                hi = (util.parse_date(state["window"][1]) - today).days
                if 1 <= lo <= u["remind_days"] and _once(db, u["id"], "range", state["last_start"]):
                    n += notify(u, "n_cycle_range", a=lo, b=hi)
            elif 1 <= d <= u["remind_days"] and _once(db, u["id"], "soon", ref):
                n += notify(u, "n_cycle_soon", days=d)
            elif d == 0 and _once(db, u["id"], "today", ref):
                n += notify(u, "n_cycle_today", markup=bot_cycle.start_keyboard(u))
            elif 3 <= state["late"] <= 6 and _once(db, u["id"], "late", ref):
                n += notify(u, "n_cycle_late", markup=bot_cycle.start_keyboard(u, late=True))
            elif state["late"] in (9, 14) and _once(db, u["id"], f"late{state['late']}", ref):          # هنوز شروعی ثبت نشده: دوباره با ملایمت می‌پرسیم
                n += notify(u, "n_cycle_late", markup=bot_cycle.start_keyboard(u, late=True))
            if state["open_period_id"] is not None and state["day"] in _end_ask_days(state["period_len"]) and state["day"] <= cycle.MAX_PERIOD \
                    and _once(db, u["id"], f"ask_end{state['day']}", state["last_start"]):
                n += notify(u, "n_cycle_end_ask", markup=bot_cycle.end_keyboard(u), day=state["day"])
        today_iso = today.isoformat()
        has_log = db.execute("SELECT 1 FROM cycle_logs WHERE user_id=? AND day=?", (u["id"], today_iso)).fetchone()
        if u["remind_log"] and not has_log and now.hour >= 20 and _once(db, u["id"], "log", today_iso):
            n += notify(u, "n_cycle_log", markup=bot_cycle.log_prompt_keyboard(u, db, 0, bot_cycle.missed_days(db, u)))
        elif u["remind_log"] and now.hour < 20 and bot_cycle.missed_days(db, u, 1) \
                and db.execute("SELECT 1 FROM cycle_logs WHERE user_id=? AND day>=?", (u["id"], (today - timedelta(days=14)).isoformat())).fetchone() \
                and _once(db, u["id"], "catchup", today_iso):
            n += notify(u, "n_cycle_catchup", markup=bot_cycle.log_prompt_keyboard(u, db, 1, bot_cycle.missed_days(db, u)))
        partner = db.execute("SELECT * FROM users WHERE space_id=? AND id!=?", (u["space_id"], u["id"])).fetchone() if u["space_id"] else None
        if partner and u["gender"] != "male" and u["share_level"] >= 1 and u["remind_partner"] and cycle.load_settings(db, partner["id"])["watch_partner"]:
            if d == 3 and _once(db, u["id"], "p_3d", ref):
                n += notify(partner, "n_cycle_3d_partner", name=u["display_name"])
            elif not wide and 1 <= d <= u["remind_days"] and _once(db, u["id"], "p_soon", ref):
                n += notify(partner, "n_cycle_soon_partner", name=u["display_name"], days=d)
            if state["pms"] and u["remind_days"] < d <= 5 and _once(db, u["id"], "p_pms", state["last_start"] if state.get("variable") else ref):
                n += notify(partner, "n_cycle_pms_partner", name=u["display_name"])
            if state["phase"] == "menstrual" or state["ongoing"]:
                pday = min(5, max(1, state["day"]))
                if _once(db, u["id"], f"p_mday_{state['day']}", state["last_start"]):
                    n += notify(partner, f"n_cycle_day_{pday}", name=u["display_name"], day=state["day"])
    return n

def pet_reminders(db):
    """اعلان روزانه (حداکثر روزی یک بار بین ۹ تا ۲۱) وقتی پت خیلی گرسنه است"""
    from . import api_pet
    n = 0
    for row in db.execute("SELECT * FROM pets").fetchall():
        st = api_pet._live_stats(row)
        if st["fullness"] >= 25 or st["sleeping"]:
            continue
        members = db.execute("SELECT * FROM users WHERE space_id=? AND tg_chat_id IS NOT NULL AND tg_notify=1", (row["space_id"],)).fetchall()
        for u in members:
            now = util.local_now(u["tz"])
            if not 9 <= now.hour < 21:
                continue
            if _once(db, u["id"], "pet_hungry", now.date().isoformat()):
                n += notify(u, "n_pet_hungry", name=row["name"])
    return n


def cleanup(db):
    from .config import Config
    cutoff = util.now().timestamp() - 3600
    for z in list(Config.DATA_DIR.glob("tmp*.zip")) + list((Config.DATA_DIR / "backups").glob("snap-*.db")) + list((Config.DATA_DIR / "backups").glob("verify-*.db*")):          # خروجی‌های داده‌ای که حذفشان هنگام ارسال ممکن نشد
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
    db.execute("DELETE FROM cycle_notified WHERE created_at<?", (util.iso(util.now() - timedelta(days=150)),))
    db.execute("DELETE FROM event_notified WHERE created_at<?", (util.iso(util.now() - timedelta(days=400)),))
    db.execute("DELETE FROM duels WHERE status='done' AND updated_at<?", (util.iso(util.now() - timedelta(days=30)),))   # بازی‌های دو نفره‌ی تمام‌شده
