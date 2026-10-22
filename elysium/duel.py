"""بازی‌های دونفره‌ی ربات بین دو عضو یک فضا: دوز، سنگ‌کاغذ‌قیچی و تاس.

وضعیت هر بازی در جدول duels است. هر بازیکن پیام مخصوص خودش را دارد و با هر حرکت همه‌ی پیام‌ها ویرایش می‌شوند.
callback: dd:<id>:<arg>   arg: j = پیوستن | 0..8 = خانه‌ی دوز | r/p/s = انتخاب | d = تاس | n = دور بعد | x = بی‌اثر
"""
import json
import random

from . import notify as nt
from .bot_games import BEATS, RPS, SYM, winner
from . import fun
from .util import iso

TITLE = {"fa": {"xo": "⭕❌ دوز دونفره", "rps": "✊✋✌️ سنگ، کاغذ، قیچی", "dice": "🎲 تاس دونفره", "tod": "🎲 جرئت یا حقیقت"},
         "en": {"xo": "⭕❌ Tic-tac-toe, two players", "rps": "✊✋✌️ Rock, paper, scissors", "dice": "🎲 Dice duel", "tod": "🎲 Truth or dare"}}
GAME = {"fa": {"xo": "دوز", "rps": "سنگ‌کاغذ‌قیچی", "dice": "تاس", "tod": "جرئت یا حقیقت"}, "en": {"xo": "tic-tac-toe", "rps": "rock-paper-scissors", "dice": "dice", "tod": "truth or dare"}}
D = {
    "fa": {"invite": "🎮 {name} تو را به {game} دعوت کرد.", "join": "🎮 بپیوند", "again": "🔁 دور بعد", "waiting": "⏳ منتظر {partner} تا بپیوندد…",
           "xo_turn": "نوبت {who} ({sym})", "xo_you": "تو", "win": "🏆 {who} برد!", "draw": "🤝 مساوی شد!", "rps_pick": "انتخابت را بکن:",
           "locked": "✅ انتخابت ثبت شد؛ منتظر {partner}…", "line": "{me}: {a}   🆚   {opp}: {b}", "you_win": "🎉 تو بردی!", "you_lose": "😅 {opp} برد.",
           "tie": "🤝 مساوی!", "dice_roll": "🎲 بینداز", "dice_locked": "✅ تاس تو ثبت شد؛ منتظر {partner}…",
           "need_space": "برای بازی دونفره اول باید عضو فضای مشترک باشی و تلگرامت به ربات وصل باشد.",
           "no_partner": "همراهت هنوز به فضا نپیوسته. بعد از پیوستنش دوباره امتحان کن.",
           "no_tg": "همراهت هنوز ربات را در تلگرام باز نکرده؛ بازی را در گروه بساز تا از آنجا بپیوندد.",
           "your_turn": "🔔 نوبت توست ({game})", "over": "🏁 {game} تمام شد.",
           "tod_choose": "نوبت توست. حقیقت یا جرئت؟", "tod_wait_pick": "⏳ {partner} دارد انتخاب می‌کند حقیقت بپرسد یا جرئت بده…", "tod_truth": "🫣 حقیقت", "tod_dare": "🔥 جرئت",
           "tod_answered": "✅ جواب دادم", "tod_wait_answer": "⏳ منتظر جواب {partner}…", "tod_answer": "جوابت را بده و بعد دکمه‌ی زیر را بزن."},
    "en": {"invite": "🎮 {name} invited you to {game}.", "join": "🎮 Join", "again": "🔁 Next round", "waiting": "⏳ Waiting for {partner} to join…",
           "xo_turn": "{who}'s turn ({sym})", "xo_you": "You", "win": "🏆 {who} won!", "draw": "🤝 It's a draw!", "rps_pick": "Make your pick:",
           "locked": "✅ Pick locked; waiting for {partner}…", "line": "{me}: {a}   🆚   {opp}: {b}", "you_win": "🎉 You win!", "you_lose": "😅 {opp} wins.",
           "tie": "🤝 Tie!", "dice_roll": "🎲 Roll", "dice_locked": "✅ Your roll is in; waiting for {partner}…",
           "need_space": "To play two-player games you need to be in the shared space and have Telegram linked to the bot.",
           "no_partner": "Your partner hasn't joined the space yet. Try again once they do.",
           "no_tg": "Your partner hasn't opened the bot on Telegram yet; create the game in a group so they can join there.",
           "your_turn": "🔔 Your turn ({game})", "over": "🏁 {game} is over.",
           "tod_choose": "Your turn. Truth or dare?", "tod_wait_pick": "⏳ {partner} is choosing truth or dare…", "tod_truth": "🫣 Truth", "tod_dare": "🔥 Dare",
           "tod_answered": "✅ I answered", "tod_wait_answer": "⏳ Waiting for {partner}'s answer…", "tod_answer": "Answer out loud or by message, then tap below."},
}


def _fresh(kind, pn, p1=None):
    if kind == "tod":
        return {"pn": pn, "turn": p1, "step": "pick", "q": "", "qk": "", "used": []}
    if kind == "xo":
        return {"pn": pn, "b": "." * 9}
    if kind == "rps":
        return {"pn": pn, "picks": {}}
    return {"pn": pn, "rolls": {}}


def _get(db, did):
    r = db.execute("SELECT * FROM duels WHERE id=?", (did,)).fetchone()
    if not r:
        return None
    return {"id": r["id"], "space_id": r["space_id"], "kind": r["kind"], "p1": r["p1"], "p2": r["p2"], "state": json.loads(r["state"]),
            "status": r["status"], "msgs": json.loads(r["msgs"])}


def _save(db, d):
    db.execute("UPDATE duels SET p2=?, state=?, status=?, msgs=?, updated_at=? WHERE id=?",
               (d["p2"], json.dumps(d["state"], ensure_ascii=False), d["status"], json.dumps(d["msgs"]), iso(), d["id"]))


def _users(db, d):
    ids = [i for i in (d["p1"], d["p2"]) if i]
    rows = db.execute(f"SELECT id, display_name, lang, tg_chat_id FROM users WHERE id IN ({','.join('?' * len(ids))})", ids).fetchall()
    return {r["id"]: {"name": r["display_name"], "lang": r["lang"] or "fa", "tg": r["tg_chat_id"]} for r in rows}


def _render(d, uid, users):
    lang = users.get(uid, {}).get("lang", "fa")
    t = D[lang]
    kind, st, did = d["kind"], d["state"], d["id"]
    title = TITLE[lang][kind]
    if d["status"] == "waiting":
        return f"{title}\n\n" + t["waiting"].format(partner=st.get("pn", "?")), None
    p1, p2 = d["p1"], d["p2"]
    opp_id = p2 if uid == p1 else p1
    opp = users.get(opp_id, {}).get("name", "?")
    done = d["status"] == "done"
    rows = []
    if kind == "tod":
        answerer = p2 if st["turn"] == p1 else p1
        if st["step"] == "pick":
            if uid == st["turn"]:
                rows.append([{"text": t["tod_truth"], "callback_data": f"dd:{did}:t"}, {"text": t["tod_dare"], "callback_data": f"dd:{did}:c"}])
                text = f"{title}\n\n{t['tod_choose']}"
            else:
                text = f"{title}\n\n" + t["tod_wait_pick"].format(partner=opp)
        else:
            label = t["tod_truth"] if st["qk"] == "truth" else t["tod_dare"]
            body = f"{title}\n\n{label}\n{st['q']}"
            if uid == answerer:
                rows.append([{"text": t["tod_answered"], "callback_data": f"dd:{did}:a"}])
                text = f"{body}\n\n{t['tod_answer']}"
            else:
                text = f"{body}\n\n" + t["tod_wait_answer"].format(partner=opp)
        return text, ({"inline_keyboard": rows} if rows else None)
    if kind == "xo":
        b = st["b"]
        x_turn = b.count("X") == b.count("O")
        turn_uid = p1 if x_turn else p2
        head = f"{users.get(p1, {}).get('name', '?')} ❌   ·   {users.get(p2, {}).get('name', '?')} ⭕"
        if done:
            w = winner(b)
            if w == "draw":
                status = t["draw"]
            else:
                wuid = p1 if w == "X" else p2
                status = t["win"].format(who=t["xo_you"] if wuid == uid else users.get(wuid, {}).get("name", "?"))
        else:
            status = t["xo_turn"].format(who=t["xo_you"] if turn_uid == uid else users.get(turn_uid, {}).get("name", "?"), sym=SYM["X" if x_turn else "O"])
        for r in range(3):
            row = []
            for c in range(3):
                i = r * 3 + c
                live = not done and b[i] == "." and turn_uid == uid
                row.append({"text": SYM[b[i]], "callback_data": f"dd:{did}:{i}" if live else f"dd:{did}:x"})
            rows.append(row)
        text = f"{title}\n{head}\n\n{status}"
    else:
        key = "picks" if kind == "rps" else "rolls"
        vals = st[key]
        mine = vals.get(str(uid))
        if done:
            a, b = vals[str(uid)], vals[str(opp_id)]
            if kind == "rps":
                res = t["tie"] if a == b else (t["you_win"] if BEATS[a] == b else t["you_lose"].format(opp=opp))
                line = t["line"].format(me=t["xo_you"], a=RPS[a], opp=opp, b=RPS[b])
            else:
                res = t["tie"] if a == b else (t["you_win"] if a > b else t["you_lose"].format(opp=opp))
                line = t["line"].format(me=t["xo_you"], a=f"🎲 {a}", opp=opp, b=f"🎲 {b}")
            text = f"{title}\n\n{line}\n{res}"
        elif mine:
            text = f"{title}\n\n" + (t["locked"] if kind == "rps" else t["dice_locked"]).format(partner=opp)
        elif kind == "rps":
            rows.append([{"text": RPS[k], "callback_data": f"dd:{did}:{k}"} for k in "rps"])
            text = f"{title}\n\n{t['rps_pick']}"
        else:
            rows.append([{"text": t["dice_roll"], "callback_data": f"dd:{did}:d"}])
            text = f"{title}\n\n{t['dice_roll']}"
    if done:
        rows.append([{"text": t["again"], "callback_data": f"dd:{did}:n"}])
    return text, ({"inline_keyboard": rows} if rows else None)


def _track(db, d, uid, chat, res):
    mid = ((res or {}).get("result") or {}).get("message_id")
    if mid:
        d["msgs"][str(uid)] = [chat, mid]
        db.execute("UPDATE duels SET msgs=? WHERE id=?", (json.dumps(d["msgs"]), d["id"]))


def _refresh(db, d):
    users = _users(db, d)
    for uid_s, (chat, mid) in d["msgs"].items():
        text, markup = _render(d, int(uid_s), users)
        payload = {"chat_id": chat, "message_id": mid, "text": text}
        if markup:
            payload["reply_markup"] = markup
        nt.tg("editMessageText", json=payload)


def _ping(db, d, uid, key):
    """پیام کوتاه به یک بازیکن (در همان چتی که پیام بازی دارد)"""
    if str(uid) not in d["msgs"]:
        return
    users = _users(db, d)
    lang = users.get(uid, {}).get("lang", "fa")
    nt.send_text(d["msgs"][str(uid)][0], D[lang][key].format(game=GAME[lang][d["kind"]]))


def start(ctx, kind):
    db, lang, u = ctx["db"], ctx["lang"], ctx["user"]
    chat = ctx["chat_id"]
    t = D[lang]
    if not u or not ctx.get("member") or not u["space_id"]:
        return nt.send_text(chat, t["need_space"])
    partner = db.execute("SELECT * FROM users WHERE space_id=? AND id!=? ORDER BY id LIMIT 1", (u["space_id"], u["id"])).fetchone()
    if not partner:
        return nt.send_text(chat, t["no_partner"])
    if ctx["private"] and not partner["tg_chat_id"]:
        return nt.send_text(chat, t["no_tg"])
    cur = db.execute("INSERT INTO duels(space_id,kind,p1,p2,state,status,msgs,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)",
                     (u["space_id"], kind, u["id"], None, json.dumps(_fresh(kind, partner["display_name"], u["id"])), "waiting", "{}", iso(), iso()))
    d = _get(db, cur.lastrowid)
    text, _m = _render(d, u["id"], {u["id"]: {"name": u["display_name"], "lang": lang}})
    res = nt.send_text(chat, text)
    _track(db, d, u["id"], chat, res)
    if partner["tg_chat_id"]:
        nt.tg("sendMessage", json={"chat_id": partner["tg_chat_id"], "text": t["invite"].format(name=u["display_name"], game=GAME[lang][kind]),
                                   "reply_markup": {"inline_keyboard": [[{"text": t["join"], "callback_data": f"dd:{d['id']}:j"}]]}})
    return res


def _join(db, d, cq, ctx):
    u = ctx["user"]
    if d["status"] != "waiting" or not u or not ctx.get("member") or u["space_id"] != d["space_id"] or u["id"] == d["p1"]:
        return
    d["p2"], d["status"] = u["id"], "playing"
    _save(db, d)
    users = _users(db, d)
    chat = ((cq.get("message") or {}).get("chat") or {}).get("id")
    text, markup = _render(d, u["id"], users)
    _track(db, d, u["id"], chat, nt.send_text(chat, text, markup))
    _refresh(db, d)


def _move(db, d, uid, arg):
    if d["status"] == "waiting" or uid not in (d["p1"], d["p2"]):
        return
    st, kind = d["state"], d["kind"]
    if kind == "tod":
        answerer = d["p2"] if st["turn"] == d["p1"] else d["p1"]
        if st["step"] == "pick" and arg in ("t", "c") and uid == st["turn"]:
            qk = "truth" if arg == "t" else "dare"
            users = _users(db, d)
            lang = users.get(answerer, {}).get("lang", "fa")
            lst = [x for x in fun.items(qk, lang) if x not in st["used"]] or fun.items(qk, lang)
            q = random.choice(lst)
            st["used"] = (st["used"] + [q])[-60:]
            st.update(step="answer", qk=qk, q=q)
            _save(db, d)
            _ping(db, d, answerer, "your_turn")
            return _refresh(db, d)
        if st["step"] == "answer" and arg == "a" and uid == answerer:
            st.update(step="pick", turn=answerer)
            _save(db, d)
            return _refresh(db, d)
        return
    if arg == "n":
        if d["status"] != "done":
            return
        d["state"], d["status"] = _fresh(kind, st["pn"], d["p1"]), "playing"
    elif d["status"] != "playing":
        return
    elif kind == "xo":
        if not arg.isdigit() or not 0 <= int(arg) < 9:
            return
        i, b = int(arg), st["b"]
        x_turn = b.count("X") == b.count("O")
        if b[i] != "." or (uid == d["p1"]) != x_turn:
            return
        b = b[:i] + ("X" if x_turn else "O") + b[i + 1:]
        st["b"] = b
        other = d["p2"] if uid == d["p1"] else d["p1"]
        if winner(b):
            d["status"] = "done"
            _ping(db, d, other, "over")
        else:
            _ping(db, d, other, "your_turn")
    elif kind == "rps":
        if arg not in RPS or str(uid) in st["picks"]:
            return
        st["picks"][str(uid)] = arg
    else:
        if arg != "d" or str(uid) in st["rolls"]:
            return
        st["rolls"][str(uid)] = random.randint(1, 6)
    if kind in ("rps", "dice") and arg != "n":
        if len(st["picks" if kind == "rps" else "rolls"]) == 2:
            d["status"] = "done"
            for pid in (d["p1"], d["p2"]):
                _ping(db, d, pid, "over")
    _save(db, d)
    _refresh(db, d)


def on_callback(db, cq, ctx):
    parts = (cq.get("data") or "").split(":")
    if len(parts) != 3 or not parts[1].isdigit():
        return
    d = _get(db, int(parts[1]))
    u = ctx["user"]
    if not d or not u:
        return
    if parts[2] == "j":
        return _join(db, d, cq, ctx)
    if u["id"] not in (d["p1"], d["p2"]):
        return
    _move(db, d, u["id"], parts[2])
