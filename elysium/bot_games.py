"""بازی‌های تعاملی ربات بدون ذخیره‌ی وضعیت: دوز (XO) و سنگ‌کاغذ‌قیچی. وضعیت بازی داخل callback_data ذخیره می‌شود (≤ ۶۴ بایت).

دوز: callback = xo:<m>:<صفحه ۹ حرفی از . X O>:<خانه>   (m: b = مقابل ربات، p = دو نفره در گروه)
در چت خصوصی بازیکن X است و ربات O؛ در گروه نوبت به‌ترتیب تعداد مهره‌ها عوض می‌شود و هر کسی می‌تواند بزند.
"""
import random

from . import notify as nt

LINES = ((0, 1, 2), (3, 4, 5), (6, 7, 8), (0, 3, 6), (1, 4, 7), (2, 5, 8), (0, 4, 8), (2, 4, 6))
SYM = {".": "⬜", "X": "❌", "O": "⭕"}
T = {
    "fa": {"title": "⭕❌ دوز", "bot": "تو ❌ هستی، من ⭕", "pvp": "بازی دونفره: نوبت {turn}", "win": "🏆 {w} برد!", "draw": "🤝 مساوی شد!", "lose": "🤖 این دور من بردم! دوباره؟",
           "youwin": "🎉 تو بردی!", "again": "🔁 بازی تازه"},
    "en": {"title": "⭕❌ Tic-tac-toe", "bot": "You're ❌, I'm ⭕", "pvp": "Two players: {turn}'s turn", "win": "🏆 {w} wins!", "draw": "🤝 It's a draw!", "lose": "🤖 I won this one! Again?",
           "youwin": "🎉 You won!", "again": "🔁 New game"},
}
RPS = {"r": "✊", "p": "✋", "s": "✌️"}
RPS_T = {
    "fa": {"title": "✊✋✌️ سنگ، کاغذ، قیچی؛ انتخاب کن:", "win": "🎉 {name} بردی!", "lose": "🤖 من بردم!", "draw": "🤝 مساوی!", "line": "{name}: {a}   🆚   🤖: {b}"},
    "en": {"title": "✊✋✌️ Rock, paper, scissors; pick one:", "win": "🎉 {name} wins!", "lose": "🤖 I win!", "draw": "🤝 Draw!", "line": "{name}: {a}   🆚   🤖: {b}"},
}
BEATS = {"r": "s", "p": "r", "s": "p"}


def winner(b):
    for x, y, z in LINES:
        if b[x] != "." and b[x] == b[y] == b[z]:
            return b[x]
    return "draw" if "." not in b else None


def bot_move(b):
    """برد ← مسدودکردن ← مرکز ← گوشه؛ گاهی (۲۰٪) تصادفی تا قابل‌شکست بماند"""
    free = [i for i, c in enumerate(b) if c == "."]
    if random.random() < 0.2:
        return random.choice(free)
    for me in ("O", "X"):
        for x, y, z in LINES:
            cells = [b[x], b[y], b[z]]
            if cells.count(me) == 2 and cells.count(".") == 1:
                return (x, y, z)[cells.index(".")]
    if 4 in free:
        return 4
    corners = [i for i in (0, 2, 6, 8) if i in free]
    return random.choice(corners or free)


def xo_markup(mode, b, lang, over=False):
    rows = [[{"text": SYM[b[r * 3 + c]], "callback_data": "xo:x" if over or b[r * 3 + c] != "." else f"xo:{mode}:{b}:{r * 3 + c}"} for c in range(3)] for r in range(3)]
    if over:
        rows.append([{"text": T[lang]["again"], "callback_data": f"xo:{mode}:{'.' * 9}:n"}])
    return {"inline_keyboard": rows}


def xo_text(mode, b, lang, w=None, name=""):
    t = T[lang]
    if w == "draw":
        return f"{t['title']}\n\n{t['draw']}"
    if w:
        if mode == "b":
            return f"{t['title']}\n\n{t['youwin'] if w == 'X' else t['lose']}"
        return f"{t['title']}\n\n{t['win'].format(w=SYM[w])}"
    turn = "X" if b.count("X") <= b.count("O") else "O"
    return f"{t['title']}\n\n" + (t["bot"] if mode == "b" else t["pvp"].format(turn=SYM[turn]))


def send_xo(chat_id, lang, private):
    mode = "b" if private else "p"
    return nt.send_text(chat_id, xo_text(mode, "." * 9, lang), xo_markup(mode, "." * 9, lang))


def on_xo(cq, lang, private):
    """callback دوز؛ پیام را ویرایش می‌کند"""
    parts = (cq.get("data") or "").split(":")
    msg = cq.get("message") or {}
    if len(parts) != 4 or parts[1] not in ("b", "p") or len(parts[2]) != 9 or set(parts[2]) - set(".XO"):
        return
    mode, b = parts[1], parts[2]
    if parts[3] == "n":                                   # بازی تازه
        b = "." * 9
    else:
        try:
            i = int(parts[3])
        except ValueError:
            return
        if not 0 <= i < 9 or b[i] != ".":
            return
        if winner(b):
            return
        cells = list(b)
        turn = "X" if mode == "b" else ("X" if b.count("X") <= b.count("O") else "O")
        cells[i] = turn
        b = "".join(cells)
        if mode == "b" and not winner(b):
            cells[bot_move(b)] = "O"
            b = "".join(cells)
    w = winner(b)
    nt.tg("editMessageText", json={"chat_id": (msg.get("chat") or {}).get("id"), "message_id": msg.get("message_id"), "text": xo_text(mode, b, lang, w),
                                    "reply_markup": xo_markup(mode, b, lang, over=bool(w))})


def send_rps(chat_id, lang):
    row = [{"text": v, "callback_data": f"rps:{k}"} for k, v in RPS.items()]
    return nt.send_text(chat_id, RPS_T[lang]["title"], {"inline_keyboard": [row]})


def on_rps(cq, lang):
    pick = (cq.get("data") or "").partition(":")[2]
    if pick not in RPS:
        return
    bot = random.choice("rps")
    t = RPS_T[lang]
    res = t["draw"] if pick == bot else (t["win"].format(name=(cq.get("from") or {}).get("first_name", "")) if BEATS[pick] == bot else t["lose"])
    chat = ((cq.get("message") or {}).get("chat") or {}).get("id")
    name = (cq.get("from") or {}).get("first_name", "")
    nt.send_text(chat, t["line"].format(name=name, a=RPS[pick], b=RPS[bot]) + "\n" + res, {"inline_keyboard": [[{"text": v, "callback_data": f"rps:{k}"} for k, v in RPS.items()]]})
