"""بازی‌های دونفره‌ی ربات بین دو عضو یک فضا: دوز، سنگ‌کاغذ‌قیچی، تاس و جرئت یا حقیقت.

قانون‌های مشترک همه‌ی بازی‌ها:
• فقط دو نفر: کسی که بازی را ساخته (p1) و همراهش در همان فضا (p2). همراه با دکمه‌ی «بپیوند» وارد می‌شود.
• در گروه یک پیام مشترک است؛ هر نوبت، بازیکنِ نوبت‌دار نیک (mention) می‌شود و فقط او می‌تواند حرکت کند.
  کس دیگری دکمه را بزند فقط یک هشدار کوتاه می‌بیند و چیزی تغییر نمی‌کند.
• در چت خصوصی هر بازیکن پیام مخصوص خودش را دارد و با هر حرکت همه‌ی پیام‌ها ویرایش می‌شوند.
• جرئت یا حقیقت: نوبت‌دار حقیقت/جرئت را برای خودش انتخاب می‌کند ← ربات یک سؤال می‌پرسد ← نوبت‌دار جواب می‌دهد/انجام می‌دهد
  ← حریف تأیید می‌کند ← نوبت به حریف می‌رسد و همین‌طور می‌چرخد.
callback: dd:<id>:<arg>   arg: j پیوستن | 0..8 خانه‌ی دوز | r/p/s انتخاب | d تاس | t/c حقیقت/جرئت | a تأیید | k سؤال دیگر
                          | e پایان | n دور بعد | x بی‌اثر
"""
import html as _html
import json
import random

from . import notify as nt
from .bot_games import BEATS, RPS, SYM, winner
from . import fun
from datetime import timedelta

from . import util
from .db import tx
from .util import iso

TITLE = {"fa": {"xo": "⭕❌ دوز دونفره", "rps": "✊✋✌️ سنگ، کاغذ، قیچی", "dice": "🎲 تاس دونفره", "tod": "🎭🔥 جرئت یا حقیقت"},
         "en": {"xo": "⭕❌ Tic-tac-toe, two players", "rps": "✊✋✌️ Rock, paper, scissors", "dice": "🎲 Dice duel", "tod": "🎭🔥 Truth or dare"}}
GAME = {"fa": {"xo": "دوز", "rps": "سنگ‌کاغذ‌قیچی", "dice": "تاس", "tod": "جرئت یا حقیقت"}, "en": {"xo": "tic-tac-toe", "rps": "rock-paper-scissors", "dice": "dice", "tod": "truth or dare"}}
D = {
    "fa": {"invite": "🎮 {name} تو را به {game} دعوت کرد.", "join": "🎮 بپیوند", "again": "🔁 دور بعد", "waiting": "⏳ منتظر {partner} تا بپیوندد…",
           "invite_g": "🎮 {name} {partner} را به {game} دعوت کرد.\n{partner}، دکمه‌ی زیر را بزن تا بپیوندی 👇",
           "xo_turn": "🎯 نوبت {who} ({sym})", "xo_you": "تو", "win": "🏆 {who} برد!", "draw": "🤝 مساوی شد!", "rps_pick": "انتخابت را بکن:",
           "both_pick": "هر دو نفر انتخابتان را بکنید (انتخاب‌ها مخفی می‌ماند):", "both_roll": "هر دو نفر تاس بیندازید:",
           "locked": "✅ انتخابت ثبت شد؛ منتظر {partner}…", "line": "{me}: {a}   🆚   {opp}: {b}", "you_win": "🎉 تو بردی!", "you_lose": "😅 {opp} برد.",
           "wins": "🏆 {who} برد!", "tie": "🤝 مساوی!", "dice_roll": "🎲 بینداز", "dice_locked": "✅ تاس تو ثبت شد؛ منتظر {partner}…",
           "need_space": "برای بازی دونفره اول باید عضو فضای مشترک باشی و تلگرامت به ربات وصل باشد.",
           "no_partner": "همراهت هنوز به فضا نپیوسته. بعد از پیوستنش دوباره امتحان کن.",
           "no_tg": "همراهت هنوز تلگرامش را به ربات وصل نکرده؛ بدون آن نمی‌تواند به بازی بپیوندد. از او بخواه ربات را باز کند و حسابش را وصل کند.",
           "nudge": "⏰ {who}، حریفت منتظر حرکتِ توست ({game})", "nudge_g": "⏰ {who}، منتظر حرکتِ تو هستیم ({game}) 👆",
           "your_turn": "🔔 نوبت توست ({game})", "over": "🏁 {game} تمام شد.",
           "fmt_ask": "چند راند بازی کنیم؟ (فقط {who} انتخاب می‌کند)", "fmt_wait": "⏳ منتظر انتخاب تعداد راند توسط {who}…", "fmt_ask_me": "چند راند بازی کنیم؟",
           "fmt1": "۱️⃣ تک‌راند", "fmt3": "🏅 بهترین از ۳", "fmt5": "🏅 بهترین از ۵", "fmt7": "🏆 بهترین از ۷",
           "series": "🏁 {fmt} · راند {r}", "fmt_1": "تک‌راند", "fmt_n": "بهترین از {n}", "need": "برای بردن {k} راند لازم است",
           "round_tie": "🤝 راند {r} مساوی شد؛ دوباره!", "round_win": "✅ راند {r}: {who} برد", "series_win": "🏆 {who} برنده‌ی کل بازی شد!", "series_tie": "🤝 مساوی",
           "series_total": "📊 مجموع بازی‌ها: {a} {na} — {nb} {b}", "xo_first": "شروع‌کننده این دور: {who}",
           "x_score": "📊 {a} {na} — {nb} {b}", "round_n": "دور {r}",
           "picked": "✅ ثبت شد", "ph_ok": "✅", "ph_wait": "⏳",
           "t_turn": "🎯 نوبت {who}", "t_choose": "{who}، حقیقت یا جرئت؟", "t_choose_me": "نوبت توست. حقیقت یا جرئت؟",
           "t_wait_pick": "⏳ منتظر انتخاب {who}…", "t_truth": "🫣 حقیقت", "t_dare": "🔥 جرئت",
           "t_do": "{who} باید جواب بدهد / انجام بدهد. بعد از آن {judge} تأیید کند 👇", "t_do_me": "جواب بده / انجام بده؛ بعد منتظر تأیید {judge} باش.",
           "t_judge_me": "وقتی {who} جواب داد / انجام داد، تأیید کن 👇", "t_ok": "✅ جواب داد / انجام داد", "t_next_q": "🔁 سؤال دیگر",
           "t_score": "📊 {a}: {na} ✅   ·   {b}: {nb} ✅", "end": "🏁 پایان بازی", "t_over": "🏁 بازی تمام شد.",
           "t_done_ok": "✅ {who} تأیید شد. حالا نوبت {nxt} است.",
           "no_turn": "⛔ الان نوبت تو نیست.", "not_judge": "⛔ تأیید با {judge} است، نه خودت.", "not_player": "⛔ این بازی برای تو نیست.",
           "closed": "این بازی تمام شده.", "only_partner": "⛔ فقط {partner} می‌تواند بپیوندد.", "joined": "✅ پیوستی!",
           "already": "قبلاً انجام شده.", "not_member": "⛔ اول باید عضو همین فضا باشی.",
           "sc_title": "🏆 امتیاز بازی‌ها", "sc_none": "هنوز هیچ بازی دو نفره‌ای تمام نشده.\nبا /xo ، /rps یا /dice شروع کنید!",
           "sc_tie": "{n} مساوی", "sc_total": "مجموع", "sc_solo": "برای جدول امتیاز باید همراهی در فضا داشته باشی."},
    "en": {"invite": "🎮 {name} invited you to {game}.", "join": "🎮 Join", "again": "🔁 Next round", "waiting": "⏳ Waiting for {partner} to join…",
           "invite_g": "🎮 {name} invited {partner} to {game}.\n{partner}, tap below to join 👇",
           "xo_turn": "🎯 {who}'s turn ({sym})", "xo_you": "You", "win": "🏆 {who} won!", "draw": "🤝 It's a draw!", "rps_pick": "Make your pick:",
           "both_pick": "Both players: make your pick (picks stay hidden):", "both_roll": "Both players: roll the dice:",
           "locked": "✅ Pick locked; waiting for {partner}…", "line": "{me}: {a}   🆚   {opp}: {b}", "you_win": "🎉 You win!", "you_lose": "😅 {opp} wins.",
           "wins": "🏆 {who} wins!", "tie": "🤝 Tie!", "dice_roll": "🎲 Roll", "dice_locked": "✅ Your roll is in; waiting for {partner}…",
           "need_space": "To play two-player games you need to be in the shared space and have Telegram linked to the bot.",
           "no_partner": "Your partner hasn't joined the space yet. Try again once they do.",
           "no_tg": "Your partner hasn't linked Telegram to the bot yet, so they can't join. Ask them to open the bot and link their account.",
           "nudge": "⏰ {who}, your partner is waiting for your move ({game})", "nudge_g": "⏰ {who}, we're waiting for your move ({game}) 👆",
           "your_turn": "🔔 Your turn ({game})", "over": "🏁 {game} is over.",
           "fmt_ask": "How many rounds? (only {who} chooses)", "fmt_wait": "⏳ Waiting for {who} to choose the rounds…", "fmt_ask_me": "How many rounds?",
           "fmt1": "1️⃣ Single round", "fmt3": "🏅 Best of 3", "fmt5": "🏅 Best of 5", "fmt7": "🏆 Best of 7",
           "series": "🏁 {fmt} · Round {r}", "fmt_1": "Single round", "fmt_n": "Best of {n}", "need": "First to {k} round wins",
           "round_tie": "🤝 Round {r} was a tie; again!", "round_win": "✅ Round {r}: {who} wins", "series_win": "🏆 {who} wins the match!", "series_tie": "🤝 Tie",
           "series_total": "📊 Matches: {a} {na} — {nb} {b}", "xo_first": "Starting this game: {who}",
           "x_score": "📊 {a} {na} — {nb} {b}", "round_n": "Game {r}",
           "picked": "✅ Locked in", "ph_ok": "✅", "ph_wait": "⏳",
           "t_turn": "🎯 {who}'s turn", "t_choose": "{who}, truth or dare?", "t_choose_me": "Your turn. Truth or dare?",
           "t_wait_pick": "⏳ Waiting for {who} to choose…", "t_truth": "🫣 Truth", "t_dare": "🔥 Dare",
           "t_do": "{who} must answer / do it. Then {judge} confirms 👇", "t_do_me": "Answer / do it, then wait for {judge} to confirm.",
           "t_judge_me": "When {who} has answered / done it, confirm 👇", "t_ok": "✅ Answered / done", "t_next_q": "🔁 Another question",
           "t_score": "📊 {a}: {na} ✅   ·   {b}: {nb} ✅", "end": "🏁 End game", "t_over": "🏁 Game over.",
           "t_done_ok": "✅ {who} confirmed. Now it's {nxt}'s turn.",
           "no_turn": "⛔ It's not your turn.", "not_judge": "⛔ {judge} has to confirm, not you.", "not_player": "⛔ This game isn't yours.",
           "closed": "This game is over.", "only_partner": "⛔ Only {partner} can join.", "joined": "✅ You joined!",
           "already": "Already done.", "not_member": "⛔ You need to be a member of this space first.",
           "sc_title": "🏆 Games scoreboard", "sc_none": "No two-player game has finished yet.\nStart one with /xo, /rps or /dice!",
           "sc_tie": "{n} draw(s)", "sc_total": "Total", "sc_solo": "You need a partner in the space for a scoreboard."},
}


def _esc(s):
    return _html.escape(str(s), quote=False)


def _fresh(kind, pn, p1=None, **extra):
    base = {"pn": pn, **extra}
    if kind == "tod":
        return {**base, "turn": p1, "step": "pick", "q": "", "qk": "", "used": [], "score": {}}
    if kind == "xo":
        return {**base, "b": "." * 9, "x": p1, "score": {}}
    key = "picks" if kind == "rps" else "rolls"
    return {**base, key: {}, "best": None, "round": 1, "wins": {}, "last": None, "sw": {}}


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


def _shared(d):
    """بازی در گروه: یک پیام مشترک برای هر دو نفر"""
    return d["state"].get("mode") == "g"


def _other(d, uid):
    return d["p2"] if uid == d["p1"] else d["p1"]


def _who(users, uid, h):
    """نام بازیکن؛ در گروه به‌صورت نیک (mention) قابل‌کلیک تا اعلان بخورد"""
    name = users.get(uid, {}).get("name", "?")
    tg = users.get(uid, {}).get("tg")
    if h and tg:
        return f'<a href="tg://user?id={int(tg)}">{_esc(name)}</a>'
    return _esc(name) if h else name


def _num(lang, n):
    s = str(n)
    return s.translate(str.maketrans("0123456789", "۰۱۲۳۴۵۶۷۸۹")) if lang == "fa" else s


FACES = "⚀⚁⚂⚃⚄⚅"


def _need(best):
    return best // 2 + 1          # برای تک‌راند ۱، بهترین از ۳ → ۲، ۵ → ۳، ۷ → ۴


def _xo_turn(d):
    b, x = d["state"]["b"], d["state"].get("x", d["p1"])
    return x if b.count("X") == b.count("O") else _other(d, x)


def _actors(d):
    """چه کسی الان اجازه‌ی حرکت دارد (فهرست uid)"""
    st, kind = d["state"], d["kind"]
    if d["status"] != "playing":
        return []
    if kind == "tod":
        return [st["turn"]] if st["step"] == "pick" else [_other(d, st["turn"])]
    if kind == "xo":
        return [_xo_turn(d)]
    if st.get("best") is None:
        return [d["p1"]]
    key = "picks" if kind == "rps" else "rolls"
    return [u for u in (d["p1"], d["p2"]) if str(u) not in st[key]]


def _turn_uid(d):
    """نوبت‌دار (برای نیک و اعلان)؛ None یعنی هر دو هم‌زمان"""
    if d["kind"] == "tod":
        return d["state"]["turn"]
    if d["kind"] == "xo":
        return _xo_turn(d)
    return None


def _fmt_label(t, best, lang="fa"):
    return t["fmt_1"] if best == 1 else t["fmt_n"].format(n=_num(lang, best))


def _val(kind, v):
    return RPS[v] if kind == "rps" else f"{FACES[v - 1]} {v}"


def _beats(kind, a, b):
    """آیا a بر b می‌برد؟"""
    return BEATS[a] == b if kind == "rps" else a > b


def _render(d, viewer, users, h=False, lang=None):
    """viewer=None یعنی پیام مشترک گروه (دکمه‌ها برای هر دو دیده می‌شود و سرور اجازه را کنترل می‌کند)"""
    lang = lang or users.get(viewer, {}).get("lang", "fa")
    t = D[lang]
    kind, st, did = d["kind"], d["state"], d["id"]
    title = TITLE[lang][kind]
    p1, p2 = d["p1"], d["p2"]
    W = lambda uid: _who(users, uid, h)
    me = lambda uid: (t["xo_you"] if (viewer is not None and uid == viewer) else W(uid))
    if d["status"] == "waiting":
        if _shared(d):
            return f"{title}\n\n" + t["invite_g"].format(name=W(p1), partner=st.get("pmention") if h else st.get("pn", "?"), game=GAME[lang][kind]), \
                {"inline_keyboard": [[{"text": t["join"], "callback_data": f"dd:{did}:j"}]]}
        return f"{title}\n\n" + t["waiting"].format(partner=st.get("pn", "?")), None
    rows = []
    done = d["status"] == "done"
    can = lambda uid: viewer is None or viewer == uid
    opp = _other(d, viewer) if viewer is not None else None
    head = f"{W(p1)}  🆚  {W(p2)}"
    again = [{"text": t["again"], "callback_data": f"dd:{did}:n"}]
    if kind == "tod":
        turn, judge = st["turn"], _other(d, st["turn"])
        sc = st.get("score", {})
        score = t["t_score"].format(a=W(p1), na=_num(lang, sc.get(str(p1), 0)), b=W(p2), nb=_num(lang, sc.get(str(p2), 0)))
        if done:
            return f"{title}\n{head}\n\n{t['t_over']}\n{score}", {"inline_keyboard": [again]}
        if st["step"] == "pick":
            if viewer is None or viewer == turn:
                body = t["t_choose"].format(who=W(turn)) if viewer is None else t["t_choose_me"]
            else:
                body = t["t_wait_pick"].format(who=W(turn))
            if can(turn):
                rows.append([{"text": t["t_truth"], "callback_data": f"dd:{did}:t"}, {"text": t["t_dare"], "callback_data": f"dd:{did}:c"}])
        else:
            label = t["t_truth"] if st["qk"] == "truth" else t["t_dare"]
            q = _esc(st["q"]) if h else st["q"]
            if viewer is None:
                tail = t["t_do"].format(who=W(turn), judge=W(judge))
            elif viewer == turn:
                tail = t["t_do_me"].format(judge=W(judge))
            else:
                tail = t["t_judge_me"].format(who=W(turn))
            body = f"{label}\n«{q}»\n\n{tail}"
            if can(judge):
                rows.append([{"text": t["t_ok"], "callback_data": f"dd:{did}:a"}, {"text": t["t_next_q"], "callback_data": f"dd:{did}:k"}])
        rows.append([{"text": t["end"], "callback_data": f"dd:{did}:e"}])
        return f"{title}\n{head}\n{t['t_turn'].format(who=W(turn))}\n\n{body}\n\n{score}", {"inline_keyboard": rows}
    if kind == "xo":
        b, x = st["b"], st.get("x", p1)
        o = _other(d, x)
        turn_uid = _xo_turn(d)
        sc = st.get("score", {})
        head = f"{W(x)} ❌   ·   {W(o)} ⭕"
        total = t["x_score"].format(a=W(p1), na=_num(lang, sc.get(str(p1), 0)), b=W(p2), nb=_num(lang, sc.get(str(p2), 0)))
        if done:
            w = winner(b)
            status = t["draw"] if w == "draw" else t["win"].format(who=me(x if w == "X" else o))
        else:
            status = t["xo_turn"].format(who=me(turn_uid), sym=SYM["X" if b.count("X") == b.count("O") else "O"])
        for r in range(3):
            row = []
            for c in range(3):
                i = r * 3 + c
                live = not done and b[i] == "." and can(turn_uid)
                row.append({"text": SYM[b[i]], "callback_data": f"dd:{did}:{i}" if live else f"dd:{did}:x"})
            rows.append(row)
        if done:
            rows.append(again)
        return f"{title}\n{head}\n{total}\n\n{status}", {"inline_keyboard": rows}
    # ---- سنگ‌کاغذ‌قیچی و تاس: سری چندراندی
    key = "picks" if kind == "rps" else "rolls"
    vals = st[key]
    best = st.get("best")
    if best is None:
        if viewer is None:
            body = t["fmt_ask"].format(who=W(p1))
        elif viewer == p1:
            body = t["fmt_ask_me"]
        else:
            body = t["fmt_wait"].format(who=W(p1))
        if can(p1):
            rows.append([{"text": t["fmt1"], "callback_data": f"dd:{did}:b1"}, {"text": t["fmt3"], "callback_data": f"dd:{did}:b3"}])
            rows.append([{"text": t["fmt5"], "callback_data": f"dd:{did}:b5"}, {"text": t["fmt7"], "callback_data": f"dd:{did}:b7"}])
        return f"{title}\n{head}\n\n{body}", {"inline_keyboard": rows}
    wins = st.get("wins", {})
    w1, w2 = wins.get(str(p1), 0), wins.get(str(p2), 0)
    score = f"{W(p1)}  {_num(lang, w1)} — {_num(lang, w2)}  {W(p2)}"
    series = t["series"].format(fmt=_fmt_label(t, best, lang), r=_num(lang, st.get("round", 1)))
    lines = [title, head, series if not done else _fmt_label(t, best, lang), score]
    if best > 1:
        lines.append(t["need"].format(k=_num(lang, _need(best))))
    last = st.get("last")
    if last:
        la, lb = _val(kind, last["a"]), _val(kind, last["b"])
        lines.append("")
        lines.append(f"{W(p1)}: {la}   🆚   {W(p2)}: {lb}")
        if last["res"] == "tie":
            lines.append(t["round_tie"].format(r=_num(lang, last["round"])))
        else:
            lines.append(t["round_win"].format(r=_num(lang, last["round"]), who=W(p1 if last["res"] == "p1" else p2)))
    if done:
        lines.append("")
        lines.append(t["series_win"].format(who=W(p1 if w1 > w2 else p2)))
        sw = st.get("sw", {})
        if sw:
            lines.append(t["series_total"].format(a=W(p1), na=_num(lang, sw.get(str(p1), 0)), nb=_num(lang, sw.get(str(p2), 0)), b=W(p2)))
        rows.append(again)
        return "\n".join(lines), {"inline_keyboard": rows}
    lines.append("")
    if viewer is None:
        lines.append(t["both_pick"] if kind == "rps" else t["both_roll"])
        lines.append("   ".join(f"{W(u)} {t['ph_ok'] if str(u) in vals else t['ph_wait']}" for u in (p1, p2)))
    elif str(viewer) in vals:
        lines.append((t["locked"] if kind == "rps" else t["dice_locked"]).format(partner=W(opp)))
    else:
        lines.append(t["rps_pick"] if kind == "rps" else t["dice_roll"])
    if (viewer is None and len(vals) < 2) or (viewer is not None and str(viewer) not in vals):
        if kind == "rps":
            rows.append([{"text": RPS[k], "callback_data": f"dd:{did}:{k}"} for k in "rps"])
        else:
            rows.append([{"text": t["dice_roll"], "callback_data": f"dd:{did}:d"}])
    return "\n".join(lines), ({"inline_keyboard": rows} if rows else None)


# ------------------------------------------------------------------ ارسال و ویرایش
def _payload(chat, text, markup, h):
    p = {"chat_id": chat, "text": text}
    if markup:
        p["reply_markup"] = markup
    if h:
        p["parse_mode"] = "HTML"
        p["disable_web_page_preview"] = True
    return p


def _send(chat, text, markup, h):
    return nt.tg("sendMessage", json=_payload(chat, text, markup, h), timeout=8)


def _track(db, d, key, chat, res):
    mid = ((res or {}).get("result") or {}).get("message_id")
    if mid:
        d["msgs"][str(key)] = [chat, mid]
        db.execute("UPDATE duels SET msgs=? WHERE id=?", (json.dumps(d["msgs"]), d["id"]))


def _refresh(db, d):
    """همه‌ی پیام‌های بازی را با وضعیت فعلی ویرایش می‌کند"""
    users = _users(db, d)
    for key, (chat, mid) in list(d["msgs"].items()):
        if key == "g":
            text, markup = _render(d, None, users, True, d["state"].get("lang", "fa"))
            payload = {**_payload(chat, text, markup, True), "message_id": mid}
        else:
            text, markup = _render(d, int(key), users)
            payload = {**_payload(chat, text, markup, False), "message_id": mid}
        nt.tg("editMessageText", json=payload)


def _announce(db, d):
    """گروه: پیام قبلی را پاک می‌کند و پیام تازه‌ی نوبت را می‌فرستد تا نوبت‌دار نیک و اعلان بخورد"""
    if not _shared(d):
        return _refresh(db, d)
    users = _users(db, d)
    old = d["msgs"].get("g")
    chat = old[0] if old else d["state"]["chat"]
    text, markup = _render(d, None, users, True, d["state"].get("lang", "fa"))
    res = _send(chat, text, markup, True)
    if (res or {}).get("ok"):
        if old:
            nt.tg("deleteMessage", json={"chat_id": old[0], "message_id": old[1]})
        _track(db, d, "g", chat, res)
    else:
        _refresh(db, d)


def _ping(db, d, uid, key):
    """چت خصوصی: پیام کوتاه «نوبت توست» (در گروه لازم نیست؛ پیام نوبت خودش نیک می‌کند)"""
    if _shared(d) or str(uid) not in d["msgs"]:
        return
    users = _users(db, d)
    lang = users.get(uid, {}).get("lang", "fa")
    nt.send_text(d["msgs"][str(uid)][0], D[lang][key].format(game=GAME[lang][d["kind"]]))


def _waiting_on(d):
    """چه کسی باید حرکت کند (فهرست شناسه‌ها)"""
    st, kind = d["state"], d["kind"]
    if kind == "tod":
        return [st["turn"]] if st["step"] == "pick" else [_other(d, st["turn"])]
    if kind == "xo":
        return [_xo_turn(d)]
    if st.get("best") is None:
        return [d["p1"]]
    key = "picks" if kind == "rps" else "rolls"
    return [u for u in (d["p1"], d["p2"]) if str(u) not in st.get(key, {})]


def _quiet(tz):
    """شب (۰ تا ۷ به وقت خود کاربر): یادآوری نمی‌فرستیم"""
    try:
        return 0 <= util.now().astimezone(util.zone(tz)).hour < 7
    except Exception:
        return False


def remind_stale(db, after_min=10, until_h=3):
    """بازی‌های دو نفره‌ای که بیش از چند دقیقه معطل مانده‌اند: یک یادآوری برای کسی که باید حرکت کند (برای هر توقف فقط یک بار)"""
    lo = iso(util.now() - timedelta(hours=until_h)); hi = iso(util.now() - timedelta(minutes=after_min))
    ids = [r["id"] for r in db.execute("SELECT id FROM duels WHERE status='playing' AND updated_at<? AND updated_at>? ORDER BY id LIMIT 50", (hi, lo))]
    sent = 0
    for did in ids:
        with tx(db):
            d = _get(db, did)
            ts = (db.execute("SELECT updated_at FROM duels WHERE id=?", (did,)).fetchone() or {"updated_at": None})["updated_at"]
            if not d or d["status"] != "playing" or d["state"].get("rem") == ts:
                continue
            d["state"]["rem"] = ts                                    # علامت «یادآوری شد»؛ updated_at عوض نمی‌شود تا زمان بازی دست نخورد
            db.execute("UPDATE duels SET state=? WHERE id=? AND updated_at=?", (json.dumps(d["state"], ensure_ascii=False), did, ts))
        users = _users(db, d)
        late = [u for u in _waiting_on(d) if u in users]
        tzs = {r["id"]: r["tz"] for r in db.execute("SELECT id, tz FROM users WHERE id IN (%s)" % ",".join("?" * len(late)), late)} if late else {}
        late = [u for u in late if not _quiet(tzs.get(u))]
        if not late:
            continue
        if _shared(d):
            lang = d["state"].get("lang", "fa")
            who = " ".join(_who(users, u, True) for u in late)
            _send(d["state"]["chat"], D[lang]["nudge_g"].format(who=who, game=GAME[lang][d["kind"]]), None, True)
            sent += 1
        else:
            for u in late:
                if str(u) in d["msgs"]:
                    lang = users[u]["lang"]
                    nt.send_text(d["msgs"][str(u)][0], D[lang]["nudge"].format(who=users[u]["name"], game=GAME[lang][d["kind"]]))
                    sent += 1
    return sent


def _toast(cq, text):
    nt.tg("answerCallbackQuery", json={"callback_query_id": cq["id"], "text": text[:190]})


# ------------------------------------------------------------------ شروع و پیوستن
def _active_in_chat(db, space_id, chat):
    rows = db.execute("SELECT id FROM duels WHERE space_id=? AND status IN ('waiting','playing') ORDER BY id DESC LIMIT 20", (space_id,)).fetchall()
    for r in rows:
        d = _get(db, r["id"])
        if d["state"].get("chat") == chat:
            yield d


def start(ctx, kind):
    db, lang, u = ctx["db"], ctx["lang"], ctx["user"]
    chat = ctx["chat_id"]
    t = D[lang]
    if not u or not ctx.get("member") or not u["space_id"]:
        return nt.send_text(chat, t["need_space"])
    partner = db.execute("SELECT * FROM users WHERE space_id=? AND id!=? ORDER BY id LIMIT 1", (u["space_id"], u["id"])).fetchone()
    if not partner:
        return nt.send_text(chat, t["no_partner"])
    if not partner["tg_chat_id"]:
        return nt.send_text(chat, t["no_tg"])
    group = not ctx["private"]
    for old in _active_in_chat(db, u["space_id"], chat):          # یک بازی فعال در هر چت: قبلی بسته می‌شود
        old["status"] = "done"; _save(db, old)
        gm = old["msgs"].get("g")
        if gm:
            nt.tg("deleteMessage", json={"chat_id": gm[0], "message_id": gm[1]})
    extra = {"chat": chat, "lang": lang}
    users = {u["id"]: {"name": u["display_name"], "lang": lang, "tg": u["tg_chat_id"]},
             partner["id"]: {"name": partner["display_name"], "lang": partner["lang"] or "fa", "tg": partner["tg_chat_id"]}}
    if group:
        extra["mode"] = "g"
        extra["pmention"] = _who(users, partner["id"], True)
    cur = db.execute("INSERT INTO duels(space_id,kind,p1,p2,state,status,msgs,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?)",
                     (u["space_id"], kind, u["id"], None, json.dumps(_fresh(kind, partner["display_name"], u["id"], **extra), ensure_ascii=False), "waiting", "{}", iso(), iso()))
    d = _get(db, cur.lastrowid)
    if group:
        text, markup = _render(d, None, users, True, lang)
        res = _send(chat, text, markup, True)
        _track(db, d, "g", chat, res)
        return res
    text, _m = _render(d, u["id"], users)
    res = nt.send_text(chat, text)
    _track(db, d, u["id"], chat, res)
    nt.tg("sendMessage", json={"chat_id": partner["tg_chat_id"], "text": D[partner["lang"] or "fa"]["invite"].format(name=u["display_name"], game=GAME[partner["lang"] or "fa"][kind]),
                               "reply_markup": {"inline_keyboard": [[{"text": D[partner["lang"] or "fa"]["join"], "callback_data": f"dd:{d['id']}:j"}]]}})
    return res


# ------------------------------------------------------------------ حرکت‌ها (داخل تراکنش؛ بدون شبکه)
def _play_tod(db, d, uid, arg, users):
    st = d["state"]
    turn, judge = st["turn"], _other(d, st["turn"])
    lang = users.get(turn, {}).get("lang", "fa")
    if arg == "e":
        d["status"] = "done"
        return ("refresh", None)
    if st["step"] == "pick":
        if arg not in ("t", "c"):
            return (None, None)
        if uid != turn:
            return (None, "no_turn")
        qk = "truth" if arg == "t" else "dare"
        return _ask(st, qk, lang)
    if arg == "a":
        if uid != judge:
            return (None, "not_judge")
        sc = st.setdefault("score", {})
        sc[str(turn)] = sc.get(str(turn), 0) + 1
        st.update(step="pick", turn=judge, q="", qk="")
        return ("announce", None)
    if arg == "k":
        if uid != judge:
            return (None, "not_judge")
        return _ask(st, st["qk"], lang)
    return (None, None)


def _ask(st, qk, lang):
    lst = [x for x in fun.items(qk, lang) if x not in st["used"]] or fun.items(qk, lang)
    q = random.choice(lst)
    st["used"] = (st["used"] + [q])[-60:]
    st.update(step="answer", qk=qk, q=q)
    return ("refresh", None)


def _finish_round(d):
    """هر دو انتخاب کرده‌اند: برنده‌ی راند را حساب می‌کند و راند بعد را آماده می‌کند. اثر ('refresh'/'announce', یادداشت)"""
    st, kind = d["state"], d["kind"]
    key = "picks" if kind == "rps" else "rolls"
    a, b = st[key][str(d["p1"])], st[key][str(d["p2"])]
    res = "tie" if a == b else ("p1" if _beats(kind, a, b) else "p2")
    st["last"] = {"a": a, "b": b, "res": res, "round": st["round"]}
    st[key] = {}
    if res == "tie":
        return ("refresh", None)
    wins = st.setdefault("wins", {})
    uid = d["p1"] if res == "p1" else d["p2"]
    wins[str(uid)] = wins.get(str(uid), 0) + 1
    st["round"] += 1
    if wins[str(uid)] >= _need(st["best"]):
        d["status"] = "done"
        sw = st.setdefault("sw", {})
        sw[str(uid)] = sw.get(str(uid), 0) + 1
        return ("refresh", "over")
    return ("refresh", None)


def _play(db, d, uid, arg, users):
    """حالت را عوض می‌کند و (اثر، پیام هشدار) برمی‌گرداند؛ اثر: refresh | announce | None"""
    st, kind = d["state"], d["kind"]
    if arg == "x":
        return (None, None)
    if arg == "n":
        if d["status"] != "done":
            return (None, "already")
        keep = {k: st[k] for k in ("chat", "lang", "mode", "pmention") if k in st}
        new = _fresh(kind, st["pn"], d["p1"], **keep)
        if kind == "xo":
            new["x"] = _other(d, st.get("x", d["p1"]))          # شروع‌کننده هر دور عوض می‌شود
            new["score"] = st.get("score", {})
        elif kind in ("rps", "dice"):
            new["best"], new["sw"] = st.get("best"), st.get("sw", {})
        d["state"], d["status"] = new, "playing"
        return ("announce", None)
    if d["status"] == "done":
        return (None, "closed")
    if kind == "tod":
        return _play_tod(db, d, uid, arg, users)
    actors = _actors(d)
    if kind == "xo":
        if not arg.isdigit() or not 0 <= int(arg) < 9:
            return (None, None)
        if uid not in actors:
            return (None, "no_turn")
        i, b = int(arg), st["b"]
        if b[i] != ".":
            return (None, None)
        x_turn = b.count("X") == b.count("O")
        st["b"] = b[:i] + ("X" if x_turn else "O") + b[i + 1:]
        w = winner(st["b"])
        if w:
            d["status"] = "done"
            if w != "draw":
                x = st.get("x", d["p1"])
                wid = x if w == "X" else _other(d, x)
                sc = st.setdefault("score", {})
                sc[str(wid)] = sc.get(str(wid), 0) + 1
            return ("refresh", "over")
        return ("announce", "turn")
    # سنگ‌کاغذ‌قیچی / تاس
    if st.get("best") is None:
        if arg in ("b1", "b3", "b5", "b7"):
            if uid != d["p1"]:
                return (None, "no_turn")
            st["best"] = int(arg[1])
            return ("announce" if _shared(d) else "refresh", None)
        return (None, None)
    key = "picks" if kind == "rps" else "rolls"
    if (kind == "rps" and arg not in RPS) or (kind == "dice" and arg != "d"):
        return (None, None)
    if str(uid) in st[key]:
        return (None, "already")
    st[key][str(uid)] = arg if kind == "rps" else random.randint(1, 6)
    if len(st[key]) == 2:
        return _finish_round(d)
    return ("refresh", None)


def _record(db, d):
    """نتیجه‌ی یک دست تمام‌شده‌ی دوز/سنگ‌کاغذ‌قیچی/تاس را می‌نویسد؛ winner=NULL یعنی مساوی"""
    st, kind = d["state"], d["kind"]
    if kind not in ("xo", "rps", "dice"):
        return
    win = None
    if kind == "xo":
        w = winner(st["b"])
        if w in ("X", "O"):
            x = st.get("x", d["p1"])
            win = x if w == "X" else _other(d, x)
    else:
        res = (st.get("last") or {}).get("res")
        win = d["p1"] if res == "p1" else d["p2"] if res == "p2" else None
    db.execute("INSERT INTO game_results(space_id,kind,winner,p1,p2,created_at) VALUES(?,?,?,?,?,?)",
               (d["space_id"], kind, win, d["p1"], d["p2"], iso()))


def score_text(db, space_id, lang):
    """جدول امتیاز دو نفر برای همه‌ی بازی‌های تمام‌شده (متن ساده)"""
    t = D[lang if lang in D else "fa"]
    lang = lang if lang in D else "fa"
    mem = db.execute("SELECT id, display_name FROM users WHERE space_id=? ORDER BY id LIMIT 2", (space_id,)).fetchall()
    if len(mem) < 2:
        return t["sc_solo"]
    a, b = mem[0], mem[1]
    rows = db.execute("SELECT kind, winner, COUNT(*) n FROM game_results WHERE space_id=? AND ((p1=? AND p2=?) OR (p1=? AND p2=?)) GROUP BY kind, winner",
                      (space_id, a["id"], b["id"], b["id"], a["id"])).fetchall()
    if not rows:
        return f"{t['sc_title']}\n\n{t['sc_none']}"
    per, ta, tb = {}, 0, 0
    for r in rows:
        k = per.setdefault(r["kind"], [0, 0, 0])
        if r["winner"] == a["id"]:
            k[0] += r["n"]; ta += r["n"]
        elif r["winner"] == b["id"]:
            k[1] += r["n"]; tb += r["n"]
        else:
            k[2] += r["n"]
    icons = {"xo": "❌⭕", "rps": "✊✋✌️", "dice": "🎲"}
    lines = [f"{t['sc_title']}", f"{a['display_name']}  🆚  {b['display_name']}", ""]
    for kind in ("xo", "rps", "dice"):
        if kind in per:
            x, y, z = per[kind]
            tie = "  (" + t["sc_tie"].format(n=_num(lang, z)) + ")" if z else ""
            lines.append(f"{icons[kind]} {GAME[lang][kind]}: {_num(lang, x)} — {_num(lang, y)}{tie}")
    lines += ["", f"🏁 {t['sc_total']}: {a['display_name']} {_num(lang, ta)} — {_num(lang, tb)} {b['display_name']}"]
    return "\n".join(lines)


def on_callback(db, cq, ctx):
    """همیشه به callback پاسخ می‌دهد (با هشدار کوتاه در صورت حرکت نامعتبر)"""
    parts = (cq.get("data") or "").split(":")
    u = ctx["user"]
    if len(parts) != 3 or not parts[1].isdigit():
        return nt.tg("answerCallbackQuery", json={"callback_query_id": cq["id"]})
    lang = ctx["lang"]
    t = D[lang]
    effect = note = None
    toast = None
    d = None
    with tx(db):
        d = _get(db, int(parts[1]))
        users = _users(db, d) if d else {}
        if not d or not u:
            toast = t["not_player"]
        elif parts[2] == "j":
            if d["status"] != "waiting":
                toast = t["already"]
            elif u["id"] == d["p1"]:
                toast = None
            elif not ctx.get("member") or u["space_id"] != d["space_id"]:
                toast = t["not_member"]
            else:
                d["p2"], d["status"] = u["id"], "playing"
                _save(db, d)
                effect = "join"
        elif u["id"] not in (d["p1"], d["p2"]) or d["status"] == "waiting":
            toast = t["not_player"]
        else:
            users = _users(db, d)
            effect, note = _play(db, d, u["id"], parts[2], users)
            if effect:
                if note == "over":
                    _record(db, d)                    # نتیجه‌ی تمام‌شده برای جدول امتیاز (دقیقاً یک بار؛ بعدش بازی بسته است)
                _save(db, d)
            elif note in D["fa"]:
                judge = _other(d, d["state"].get("turn", u["id"])) if d["kind"] == "tod" else None
                toast = t[note].format(judge=users.get(judge, {}).get("name", "?"), partner="", who="")
    nt.tg("answerCallbackQuery", json={"callback_query_id": cq["id"], **({"text": toast[:190]} if toast else {})})
    if not effect or not d:
        return
    if effect == "join":
        if _shared(d):
            return _announce(db, d)
        chat = ((cq.get("message") or {}).get("chat") or {}).get("id")
        users = _users(db, d)
        text, markup = _render(d, u["id"], users)
        _track(db, d, u["id"], chat, nt.send_text(chat, text, markup))
        return _refresh(db, d)
    (_announce if effect == "announce" else _refresh)(db, d)
    if not _shared(d):
        nxt = _turn_uid(d)
        if note == "over":
            for pid in (d["p1"], d["p2"]):
                if effect == "refresh" and d["status"] == "done":
                    _ping(db, d, pid, "over")
        elif effect == "announce" and nxt:
            _ping(db, d, nxt, "your_turn")
        elif d["kind"] == "tod" and d["state"]["step"] == "answer":
            _ping(db, d, _other(d, d["state"]["turn"]), "your_turn")
