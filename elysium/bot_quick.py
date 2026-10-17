"""ربات: ثبت سریع (رؤیا، ژورنال، ستاره)، ماموریت‌های هفتگی با دکمه، «دونفره» (سؤال روزانه با پاسخ همزمان)، پیشنهاد هوشمند و خلاصه‌ی هفتگی.
فقط در چت خصوصی با کاربرِ عضو فضا. هیچ متن خصوصی (ژورنال/پاسخ‌ها) به گروه یا به همراه پیش از شرطش نمی‌رسد."""
import random
from datetime import timedelta

from . import ai, fun, missions as M, notify as nt, security as sec, util
from .texts import tr

CMDS = {"/dream", "/journal", "/star", "/missions", "/duo", "/tip"}
EXAMPLES = {"/dream": "/dream دیدن شفق قطبی", "/journal": "/journal امروز خیلی خوب بود", "/star": "/star قول می‌دهم همیشه کنارت باشم"}
MAX_DREAMS, MAX_STARS = 200, 150


def _sp(db, user):
    return db.execute("SELECT * FROM spaces WHERE id=?", (user["space_id"],)).fetchone()


def _partner(db, user):
    return db.execute("SELECT * FROM users WHERE space_id=? AND id!=?", (user["space_id"], user["id"])).fetchone()


def _say(user, key, markup=None, **kw):
    nt.send_text(user["tg_chat_id"], tr(user["lang"], key, **kw), markup)


def on_private(db, msg, user):
    """True اگر فرمان مصرف شد"""
    text = (msg.get("text") or "").strip()
    if not text.startswith("/"):
        return False
    head, _, arg = text.partition(" ")
    cmd = head.split("@")[0].lower()
    if cmd not in CMDS:
        return False
    arg = arg.strip()
    sid = user["space_id"]
    if cmd in ("/dream", "/journal", "/star") and not arg:
        _say(user, "q_usage", ex=EXAMPLES[cmd])
        return True
    p = _partner(db, user)
    if cmd == "/dream":
        if db.execute("SELECT COUNT(*) c FROM dreams WHERE space_id=?", (sid,)).fetchone()["c"] >= MAX_DREAMS:
            _say(user, "q_dream_full")
        else:
            title = util.clean(arg, 140)
            db.execute("INSERT INTO dreams(space_id,author_id,title,emoji,category,created_at) VALUES(?,?,?,?,?,?)", (sid, user["id"], title, "🌠", "other", util.iso()))
            nt.notify(p, "n_dream", title=title)
            _say(user, "q_dream_ok")
    elif cmd == "/journal":
        day = util.local_today(_sp(db, user)["tz"]).isoformat()
        cur = db.execute("SELECT id, body FROM journal WHERE space_id=? AND author_id=? AND day=?", (sid, user["id"], day)).fetchone()
        if cur:
            db.execute("UPDATE journal SET body=?, edited_at=? WHERE id=?", (util.clean(cur["body"] + "\n" + arg, 3000, multiline=True), util.iso(), cur["id"]))
        else:
            db.execute("INSERT INTO journal(space_id,author_id,day,body,created_at) VALUES(?,?,?,?,?)", (sid, user["id"], day, util.clean(arg, 3000, multiline=True), util.iso()))
        _say(user, "q_journal_ok")
    elif cmd == "/star":
        if db.execute("SELECT COUNT(*) c FROM stars WHERE space_id=?", (sid,)).fetchone()["c"] >= MAX_STARS:
            _say(user, "q_star_full")
        else:
            db.execute("INSERT INTO stars(space_id,author_id,x,y,label,emoji,kind,created_at) VALUES(?,?,?,?,?,?,?,?)",
                       (sid, user["id"], round(random.uniform(.08, .92), 3), round(random.uniform(.1, .9), 3), util.clean(arg, 120), None, "note", util.iso()))
            nt.notify(p, "n_star")
            _say(user, "q_star_ok")
    elif cmd == "/missions":
        send_missions(db, user)
    elif cmd == "/duo":
        duo_start(db, user, p)
    elif cmd == "/tip":
        tip(db, user)
    return True


# ------------------------------------------------------------------ ماموریت‌ها
def _mission_state(db, user):
    sid = user["space_id"]
    week = M.week_key(util.local_today(_sp(db, user)["tz"]))
    done = {r["mission"] for r in db.execute("SELECT mission FROM mission_done WHERE space_id=? AND week=? AND user_id=?", (sid, week, user["id"])).fetchall()}
    return week, M.picks(sid, week), done


def _mission_markup(user, week, pk, done):
    lang = user["lang"] if user["lang"] in M.POOL else "fa"
    return {"inline_keyboard": [[{"text": ("✅ " if i in done else "⬜ ") + M.POOL[lang][idx][:55], "callback_data": f"ms:{i}"}] for i, idx in enumerate(pk)]}


def send_missions(db, user):
    week, pk, done = _mission_state(db, user)
    _say(user, "ms_head", _mission_markup(user, week, pk, done))


def on_callback(db, cq):
    chat_id, mid = cq["message"]["chat"]["id"], cq["message"]["message_id"]
    nt.tg("answerCallbackQuery", json={"callback_query_id": cq["id"]})
    user = db.execute("SELECT * FROM users WHERE tg_chat_id=?", (chat_id,)).fetchone()
    if not user or not user["space_id"]:
        return
    try:
        i = int((cq.get("data") or "ms:x").split(":")[1])
    except ValueError:
        return
    week, pk, done = _mission_state(db, user)
    if not 0 <= i < len(pk):
        return
    sid = user["space_id"]
    if i in done:
        db.execute("DELETE FROM mission_done WHERE space_id=? AND week=? AND mission=? AND user_id=?", (sid, week, i, user["id"]))
        done.discard(i)
    else:
        db.execute("INSERT OR IGNORE INTO mission_done(space_id,week,mission,user_id,created_at) VALUES(?,?,?,?,?)", (sid, week, i, user["id"], util.iso()))
        done.add(i)
        p = _partner(db, user)
        if p and not db.execute("SELECT 1 FROM mission_done WHERE space_id=? AND week=? AND mission=? AND user_id=?", (sid, week, i, p["id"])).fetchone():
            pl = p["lang"] if p["lang"] in M.POOL else "fa"
            nt.notify(p, "n_mission", text=M.POOL[pl][pk[i]])
    nt.tg("editMessageReplyMarkup", json={"chat_id": chat_id, "message_id": mid, "reply_markup": _mission_markup(user, week, pk, done)})


# ------------------------------------------------------------------ دونفره
def _duo_q(user, day):
    n = min(len(fun.items("question", "fa")), len(fun.items("question", "en")))
    idx = random.Random(f"duo:{user['space_id']}:{day}").randrange(n)
    return idx, fun.items("question", user["lang"] if user["lang"] in ("fa", "en") else "fa")[idx]


def duo_start(db, user, p):
    from . import bot
    day = util.local_today(_sp(db, user)["tz"]).isoformat()
    idx, q = _duo_q(user, day)
    if db.execute("SELECT 1 FROM duo_answers WHERE space_id=? AND day=? AND user_id=?", (user["space_id"], day, user["id"])).fetchone():
        return _say(user, "duo_have")
    bot.set_state(db, user["tg_chat_id"], "duo", {"day": day, "idx": idx})
    _say(user, "duo_q", q=q)


def duo_answer(db, user, text):
    """پاسخ در حالت «duo»؛ پس از پاسخ هر دو، هر دو جواب برای هر دو فرستاده می‌شود"""
    from . import bot
    st, data = bot.get_state(db, user["tg_chat_id"])
    day, idx = data.get("day"), data.get("idx", 0)
    bot.set_state(db, user["tg_chat_id"])
    sid = user["space_id"]
    db.execute("INSERT OR REPLACE INTO duo_answers(space_id,day,user_id,qidx,answer,created_at) VALUES(?,?,?,?,?,?)", (sid, day, user["id"], idx, util.clean(text, 500, multiline=True), util.iso()))
    p = _partner(db, user)
    other = db.execute("SELECT answer FROM duo_answers WHERE space_id=? AND day=? AND user_id=?", (sid, day, p["id"])).fetchone() if p else None
    if not other:
        nt.notify(p, "n_duo")
        return _say(user, "duo_wait")
    mine = util.clean(text, 500, multiline=True)
    for u, a1, a2, n1, n2 in ((user, mine, other["answer"], user["display_name"], p["display_name"]), (p, other["answer"], mine, p["display_name"], user["display_name"])):
        lst = fun.items("question", u["lang"] if u["lang"] in ("fa", "en") else "fa")
        _say(u, "duo_both", q=lst[idx % len(lst)], n1=n1, a1=a1, n2=n2, a2=a2)


# ------------------------------------------------------------------ پیشنهاد هوشمند
def tip(db, user):
    lang = user["lang"] if user["lang"] in ("fa", "en") else "fa"
    out = None
    if ai.available():
        sp = _sp(db, user)
        ask = ("به این دو نفر یک پیشنهاد کوتاه و مشخص برای یک فعالیت عاشقانه‌ی امروز یا همین هفته بده (۲ جمله)." if lang == "fa"
               else "Give this couple one short, concrete suggestion for a romantic activity today or this week (2 sentences).")
        sysp = ("تو دستیار گرم زوج‌ها هستی؛ فارسی و کوتاه جواب بده." if lang == "fa" else "You are a warm couples' assistant; reply briefly.") + f" streak={sp['streak']}"
        out = ai._generate(sysp, [], ask, max_tokens=160)
    if out:
        return nt.send_text(user["tg_chat_id"], tr(lang, "tip_head") + "\n" + out)
    nt.send_text(user["tg_chat_id"], tr(lang, "tip_ai_fail" if ai.available() else "tip_head") + "\n" + fun.pick("dateidea", lang))


# ------------------------------------------------------------------ خلاصه‌ی هفتگی (کار زمان‌بندی)
def weekly_summary(db):
    n = 0
    for sp in db.execute("SELECT * FROM spaces").fetchall():
        now = util.local_now(sp["tz"])
        if now.isoweekday() != 7 or now.hour < 18:
            continue
        week = M.week_key(now.date())
        if db.execute("SELECT 1 FROM weekly_sent WHERE space_id=? AND week=?", (sp["id"], week)).fetchone():
            continue
        db.execute("INSERT OR REPLACE INTO weekly_sent(space_id,week) VALUES(?,?)", (sp["id"], week))
        since = util.iso(util.now() - timedelta(days=7))
        c = lambda tbl: db.execute(f"SELECT COUNT(*) c FROM {tbl} WHERE space_id=? AND created_at>=?", (sp["id"], since)).fetchone()["c"]
        stats = dict(letters=c("letters"), memories=c("memories"), journal=c("journal"), missions=c("mission_done"), dreams=c("dreams"))
        total = sum(stats.values())
        for u in db.execute("SELECT * FROM users WHERE space_id=?", (sp["id"],)).fetchall():
            lang = u["lang"] if u["lang"] in ("fa", "en") else "fa"
            txt = "\n".join([tr(lang, "wk_head", space=sp["name"]), tr(lang, "wk_line", **stats), tr(lang, "wk_streak", n=sp["streak"]), tr(lang, "wk_nice" if total >= 3 else "wk_quiet")])
            if u["tg_chat_id"] and u["tg_notify"]:
                nt.send_text(u["tg_chat_id"], txt, nt.site_markup(tr(lang, "open_site")))
            n += 1
    return n
