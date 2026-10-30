"""ربات در گروه‌های تلگرام (و دستورهای سرگرمی در چت خصوصی).

اتصال: عضو فضا در گروه /link می‌زند، یا از سایت (تنظیمات ← تلگرام ← افزودن به گروه) لینک می‌گیرد، یا خودش ربات را به گروه اضافه می‌کند
(اگر اضافه‌کننده عضو فضا و حسابش به ربات وصل باشد، گروه خودکار وصل می‌شود).
حریم خصوصی: داخل گروه هرگز نامه، گاوصندوق، احساس، چرخه یا پیام‌های خصوصی نمایش داده نمی‌شود. فقط روزشمار، دلیل‌های آشکارشده‌ی شیشه،
خاطره/آهنگ (با درخواست صریح یکی از اعضا) و وضعیت کلی. دستورهای وابسته به فضا فقط برای اعضای همان فضا کار می‌کنند؛ بقیه فقط بازی‌ها را می‌بینند.
"""
import logging

from .config import Config
from .db import get_db
from . import ai, duel, files, fun, tgcmds, notify as nt, security as sec, services, util
from .texts import tr

log = logging.getLogger("elysium.botgroup")

LABEL = {
    "fa": {"question": "❓ سؤال", "wyr": "🤔 ترجیح می‌دی؟", "truth": "🎭 حقیقت", "dare": "🔥 جرئت", "tod": "🎭🔥 جرئت یا حقیقت", "dateidea": "💡 ایده‌ی قرار", "love": "💌 جمله‌ی عاشقانه",
           "never": "🙈 من تا حالا هرگز…", "mlt": "👉 کدوم‌مون بیشتر؟", "quiz": "🧠 کوییز", "riddle": "🧩 چیستان", "movie": "🎬 حدس فیلم",
           "challenge": "🎯 چالش روز", "fal": "🔮 فال امروز", "match": "💘 سنجش عشق", "dice": "🎲 تاس", "xo": "⭕ دوز", "rps": "✂️ سنگ‌کاغذ‌قیچی",
           "another": "🔁 یکی دیگه", "cats": "📂 دسته‌ها", "random": "🎲 تصادفی", "answer": "🔎 جواب", "back": "⬅️ بازی‌ها"},
    "en": {"question": "❓ Question", "wyr": "🤔 Would you rather", "truth": "🎭 Truth", "dare": "🔥 Dare", "tod": "🎭🔥 Truth or dare", "dateidea": "💡 Date idea", "love": "💌 Love note",
           "never": "🙈 Never have I ever", "mlt": "👉 Most likely to", "quiz": "🧠 Quiz", "riddle": "🧩 Riddle", "movie": "🎬 Guess the movie",
           "challenge": "🎯 Daily challenge", "fal": "🔮 Fortune", "match": "💘 Love meter", "dice": "🎲 Dice", "xo": "⭕ Tic-tac-toe", "rps": "✂️ Rock paper scissors",
           "another": "🔁 Another", "cats": "📂 Categories", "random": "🎲 Random", "answer": "🔎 Answer", "back": "⬅️ Games"},
}
G = {
    "fa": {
        "welcome": ("سلام! من ربات Elysium هستم. 🌙\nبازی، سؤال، ایده‌ی قرار و جمله‌ی عاشقانه برای همه‌ی گروه دارم: /game\n\n"
                    "اگه یکی از اعضای یه فضای Elysium اینجاست، با /link گروه رو به فضاش وصل کنه تا روزشمار، خاطره، آهنگ و پیام صبحگاهی هم فعال بشه."),
        "welcome_linked": "سلام! گروه به فضای «{space}» وصل شد. 🌙\nبازی‌ها: /game\nروزشمار: /days\nپیام صبحگاهی: /daily\nراهنما: /help\nقطع اتصال: /unlink",
        "help_free": ("🌙 دستورها (برای همه):\n/game — پنل همه‌ی بازی‌ها\n\n💬 گفت‌وگو: /question /wyr /truth /dare /never /mlt\n"
                      "🧠 مسابقه: /quiz /riddle /movie\n🎮 بازی دونفره: /tod (جرئت یا حقیقت) /xo (دوز) /rps (سنگ‌کاغذ‌قیچی) /dice (تاس)\n✨ سرگرمی: /fal /challenge /love /dateidea /match\n"
                      "/poll سؤال | گزینه۱ | گزینه۲ — نظرسنجی\n\nبعضی دستورها دسته می‌پذیرن؛ مثلاً /question deep یا /quiz iran\n\n"
                      "برای وصل‌کردن گروه به فضای Elysium: /link"),
        "help_member": ("\n\n🌌 ویژه‌ی اعضای فضا:\n/days — روزشمار\n/couple — وضعیت فضا\n/reason — یکی از دلیل‌های شیشه\n/memory — یه خاطره\n/song — یه آهنگ\n"
                        "/ask سؤال — پرسیدن از هوش مصنوعی\n/daily — پیام صبحگاهی روشن/خاموش\n/lang — زبان گروه\n/unlink — قطع اتصال"),
        "link_ok": "✅ گروه به فضای «{space}» وصل شد.\nدستورها: /help — پیام صبحگاهی: /daily — قطع اتصال: /unlink",
        "link_already": "این گروه همین الان به فضای «{space}» وصله.",
        "link_other": "این گروه به فضای دیگری وصل است. اول عضوِ همون فضا /unlink بزنه.",
        "link_need_account": "برای وصل‌کردن، باید حسابت توی Elysium به ربات وصل باشه (سایت ← تنظیمات ← تلگرام) و عضو یه فضا باشی.",
        "link_bad_code": "این کد افزودن به گروه معتبر نیست یا منقضی شده. از سایت یک لینک جدید بگیر.",
        "unlink_ok": "قطع شد. بازی‌ها همچنان کار می‌کنند، ولی دستورهای فضا غیرفعال‌اند.",
        "members_only": "این دستور فقط برای اعضای فضای متصل به گروه است. 🔒",
        "not_linked": "این گروه هنوز به فضایی وصل نیست. یکی از اعضای فضا /link بزند.",
        "daily_on": "☀️ پیام صبحگاهی روشن شد؛ هر روز حدود ساعت ۹ صبح (به وقت فضا) یه پیام با سؤال روز و مناسبت‌ها می‌فرستم.",
        "daily_off": "پیام صبحگاهی خاموش شد.",
        "lang_set": "✅ زبان گروه تغییر کرد.", "lang_usage": "مثال: /lang fa یا /lang en",
        "poll_usage": "مثال:\n/poll امشب چی بخوریم؟ | پیتزا | کباب | سوشی", "poll_bad": "حداقل یه سؤال و دو گزینه لازمه (حداکثر ۱۰ گزینه).",
        "ask_usage": "مثال: /ask یه ایده برای سالگرد ازدواج بده", "ai_off": "هوش مصنوعی روی این سرور فعال نیست.", "ai_fail": "الان نمی‌تونم جواب بدم. کمی بعد دوباره بپرس. 🌙",
        "days_empty": "هنوز رویدادی ثبت نشده. از سایت یا ربات یه تاریخ اضافه کنید.",
        "couple": "🌌 {space}\n🔥 رشته‌ی روزها: {streak} (رکورد {best})\n🗝 کلید طلایی: {keys}\n👥 اعضا: {names}",
        "reason_none": "هنوز دلیلی آشکار نشده. 💗", "reason": "💗 یکی از دلیل‌ها:\n{emoji} {title}\n{body}",
        "memory_none": "هنوز خاطره‌ای ثبت نشده.", "song_none": "هنوز آهنگی ثبت نشده.",
        "game_title": "🎮 چی بازی کنیم؟", "wyr_q": "ترجیح می‌دی؟ 🤔",
        "match": "🔮 سنجش عشق امروز\n{bar} {pct}٪\n{text}",
        "daily_head": "🌅 صبح بخیر! «{space}»", "daily_today": "🎉 امروز:", "daily_next": "⏳ نزدیک‌ترین:", "daily_q": "❓ سؤال امروز:",
        "rate": "کمی آروم‌تر. ⏳", "pick_cat": "{game}\nیه دسته انتخاب کن:", "never_q": "🙈 {text}\n(من کردم / من هرگز)", "never_yes": "🙋 من کردم", "never_no": "😇 من هرگز",
        "mlt_both": "👥 هر دو", "mlt_me": "🙋 من", "mlt_you": "🫵 تو", "movie_q": "🎬 این ایموجی‌ها کدوم فیلمه؟\n\n{emoji}", "riddle_q": "🧩 {text}",
        "fal_title": "🔮 فال امروز (برای سرگرمی)", "daily_c": "🎯 چالش امروز:", "no_cat": "این دسته وجود نداره.",
        "ev_today": "🎉 امروز {title} است!", "ev_left": "🔸 {days} روز مانده تا {title}", "ev_anniv_today": "🎉 امروز سالگرد {title} است ({years} ساله)!",
    },
    "en": {
        "welcome": ("Hi! I'm the Elysium bot. 🌙\nI have games, questions, date ideas and love notes for the whole group: /game\n\n"
                    "If a member of an Elysium space is here, they can send /link to connect this group to their space (counters, memories, songs and a morning message)."),
        "welcome_linked": "Hi! This group is now connected to “{space}”. 🌙\nGames: /game\nCounters: /days\nMorning message: /daily\nHelp: /help\nDisconnect: /unlink",
        "help_free": ("🌙 Commands (for everyone):\n/game — all games panel\n\n💬 Talk: /question /wyr /truth /dare /never /mlt\n"
                      "🧠 Contests: /quiz /riddle /movie\n🎮 Two-player games: /tod (truth or dare) /xo (tic-tac-toe) /rps (rock-paper-scissors) /dice (dice)\n✨ Fun: /fal /challenge /love /dateidea /match\n"
                      "/poll question | option1 | option2 — a poll\n\nSome commands take a category, e.g. /question deep or /quiz iran\n\n"
                      "To connect this group to your Elysium space: /link"),
        "help_member": ("\n\n🌌 For space members:\n/days — counters\n/couple — space status\n/reason — one of the jar's reasons\n/memory — a memory\n/song — a song\n"
                        "/ask question — ask the AI\n/daily — morning message on/off\n/lang — group language\n/unlink — disconnect"),
        "link_ok": "✅ This group is now connected to “{space}”.\nCommands: /help — morning message: /daily — disconnect: /unlink",
        "link_already": "This group is already connected to “{space}”.",
        "link_other": "This group is connected to another space. A member of that space must send /unlink first.",
        "link_need_account": "To connect, your Elysium account must be linked to the bot (site > Settings > Telegram) and you must be in a space.",
        "link_bad_code": "This add-to-group code is invalid or expired. Get a new link from the site.",
        "unlink_ok": "Disconnected. Games still work, but space commands are off.",
        "members_only": "This command is only for members of the space connected to this group. 🔒",
        "not_linked": "This group isn't connected to a space yet. A space member can send /link.",
        "daily_on": "☀️ Morning message is on; every day around 9 AM (space time) I'll post the question of the day and any occasions.",
        "daily_off": "Morning message is off.",
        "lang_set": "✅ Group language changed.", "lang_usage": "Example: /lang fa or /lang en",
        "poll_usage": "Example:\n/poll What should we eat tonight? | Pizza | Kebab | Sushi", "poll_bad": "I need a question and at least two options (up to 10).",
        "ask_usage": "Example: /ask give me an anniversary idea", "ai_off": "The AI isn't enabled on this server.", "ai_fail": "I can't answer right now. Ask again in a bit. 🌙",
        "days_empty": "No events yet. Add a date from the site or the bot.",
        "couple": "🌌 {space}\n🔥 Day streak: {streak} (best {best})\n🗝 Golden keys: {keys}\n👥 Members: {names}",
        "reason_none": "No reason has been revealed yet. 💗", "reason": "💗 One of the reasons:\n{emoji} {title}\n{body}",
        "memory_none": "No memories yet.", "song_none": "No songs yet.",
        "game_title": "🎮 What shall we play?", "wyr_q": "Would you rather? 🤔",
        "match": "🔮 Today's love meter\n{bar} {pct}%\n{text}",
        "daily_head": "🌅 Good morning! “{space}”", "daily_today": "🎉 Today:", "daily_next": "⏳ Coming up:", "daily_q": "❓ Question of the day:",
        "rate": "Slow down a little. ⏳", "pick_cat": "{game}\nPick a category:", "never_q": "🙈 {text}\n(I have / I never)", "never_yes": "🙋 I have", "never_no": "😇 Never",
        "mlt_both": "👥 Both", "mlt_me": "🙋 Me", "mlt_you": "🫵 You", "movie_q": "🎬 Which movie is this?\n\n{emoji}", "riddle_q": "🧩 {text}",
        "fal_title": "🔮 Today's fortune (just for fun)", "daily_c": "🎯 Today's challenge:", "no_cat": "No such category.",
        "ev_today": "🎉 Today is {title}!", "ev_left": "🔸 {days} day(s) until {title}", "ev_anniv_today": "🎉 Today is the anniversary of {title} ({years} years)!",
    },
}
GAMES = ("question", "wyr", "truth", "dare", "never", "mlt", "quiz", "riddle", "movie", "challenge", "dateidea", "love", "fal", "match", "dice", "xo", "rps", "tod")
CB_PREFIXES = ("fun:", "menu:", "dd:", "rv:")
DICE = ("🎲", "🎯", "🏀", "⚽", "🎳", "🎰")


def gt(lang, key, **kw):
    s = G.get(lang, G["fa"]).get(key) or G["fa"].get(key, key)
    try:
        return s.format(**kw) if kw else s
    except (KeyError, IndexError):
        return s


# ---------------------------------------------------------------- زمینه‌ی اجرا
def _group(db, chat_id):
    return db.execute("SELECT * FROM tg_groups WHERE chat_id=?", (chat_id,)).fetchone()


def _space(db, sid):
    return db.execute("SELECT * FROM spaces WHERE id=?", (sid,)).fetchone() if sid else None


def _user_by_tg(db, tg_id):
    return db.execute("SELECT * FROM users WHERE tg_chat_id=?", (tg_id,)).fetchone() if tg_id else None


def _guess_lang(from_user):
    return "fa" if str((from_user or {}).get("language_code", "")).lower().startswith("fa") else "en"


def _ctx(db, chat, from_user):
    """زمینه‌ی یک پیام: گروه (در صورت اتصال)، کاربرِ عضو فضا (در صورت وجود) و زبان"""
    group = _group(db, chat["id"]) if chat["type"] != "private" else None
    user = _user_by_tg(db, (from_user or {}).get("id"))
    member = bool(user and user["space_id"] and (chat["type"] == "private" or (group and group["space_id"] == user["space_id"])))
    if chat["type"] == "private":
        lang = user["lang"] if user else _guess_lang(from_user)
        space_id = user["space_id"] if user else None
    else:
        lang = group["lang"] if group else _guess_lang(from_user)
        space_id = group["space_id"] if group else None
    return {"db": db, "chat_id": chat["id"], "chat": chat, "lang": lang, "group": group, "user": user, "member": member, "space_id": space_id,
            "private": chat["type"] == "private", "from": from_user or {}}


def say(ctx, key, markup=None, **kw):
    return nt.send_text(ctx["chat_id"], gt(ctx["lang"], key, **kw), markup)


def _raw(ctx, text, markup=None):
    return nt.send_text(ctx["chat_id"], text, markup)


def _need_member(ctx):
    if ctx["member"]:
        return True
    say(ctx, "members_only" if ctx["group"] or ctx["private"] else "not_linked")
    return False


# ---------------------------------------------------------------- محتوای بازی
def _fun_markup(lang, kind, cat=None, idx=None):
    L = LABEL[lang]
    tag = f"{kind}:{cat}" if cat else kind
    row = [{"text": L["another"], "callback_data": f"fun:{tag}"}]
    if kind in fun.CATS:
        row.append({"text": L["cats"], "callback_data": f"menu:{kind}"})
    rows = [row]
    if idx is not None:
        rows.insert(0, [{"text": L["answer"], "callback_data": f"rv:{kind}:{idx}"}])
    return {"inline_keyboard": rows}


def _names(ctx, arg):
    """نام‌ها برای «کدوم‌مون»: آرگومان، وگرنه اعضای فضا، وگرنه گزینه‌های عمومی"""
    parts = [util.clean(p, 40) for p in arg.replace("،", "|").replace(",", "|").split("|")]
    parts = [p for p in parts if p]
    if len(parts) >= 2:
        return parts[:10]
    if ctx["space_id"]:
        ms = [m["display_name"] for m in services.members(ctx["db"], ctx["space_id"])]
        if len(ms) >= 2:
            return [util.clean(m, 40) for m in ms[:10]]
    g = G[ctx["lang"]]
    return [g["mlt_me"], g["mlt_you"], g["mlt_both"]]


def _shuffled(options, correct):
    import random
    order = list(range(len(options))); random.shuffle(order)
    return [options[i] for i in order], order.index(correct)


def send_fun(ctx, kind, cat=None, arg=""):
    lang, cid = ctx["lang"], ctx["chat_id"]
    if kind == "wyr":
        a, b = fun.pick("wyr", lang, cat)
        return nt.tg("sendPoll", json={"chat_id": cid, "question": gt(lang, "wyr_q"), "options": [a[:100], b[:100]], "is_anonymous": False})
    if kind == "never":
        text = fun.pick("never", lang, cat)
        g = G[lang]
        return nt.tg("sendPoll", json={"chat_id": cid, "question": text[:300], "options": [g["never_yes"], g["never_no"]], "is_anonymous": False})
    if kind == "mlt":
        return nt.tg("sendPoll", json={"chat_id": cid, "question": fun.pick("mlt", lang)[:300], "options": [n[:100] for n in _names(ctx, arg)], "is_anonymous": False})
    if kind == "quiz":
        q, opts, ok, why = fun.pick("quiz", lang, cat)
        opts, ok = _shuffled(opts, ok)
        return nt.tg("sendPoll", json={"chat_id": cid, "question": q[:300], "options": [o[:100] for o in opts], "type": "quiz", "correct_option_id": ok,
                                       "explanation": why[:200], "is_anonymous": False})
    if kind == "match":
        return send_match(ctx)
    if kind == "dice":
        if ctx["member"]:
            return duel.start(ctx, "dice")
        return nt.tg("sendDice", json={"chat_id": cid, "emoji": "🎲"})
    if kind in ("xo", "rps"):
        return duel.start(ctx, kind)
    if kind == "tod":
        return duel.start(ctx, "tod") if ctx["member"] else _need_member(ctx)
    if kind in ("riddle", "movie"):
        lst = fun.items(kind, lang)
        i = __import__("random").randrange(len(lst))
        q, _a = lst[i]
        text = gt(lang, "riddle_q", text=q) if kind == "riddle" else gt(lang, "movie_q", emoji=q)
        return _raw(ctx, text, _fun_markup(lang, kind, idx=i))
    if kind == "fal":
        return _raw(ctx, f"{gt(lang, 'fal_title')}\n\n{fun.pick('fal', lang)}", _fun_markup(lang, kind))
    if kind == "challenge":
        return _raw(ctx, f"{LABEL[lang][kind]}\n\n{fun.pick('challenge', lang)}", _fun_markup(lang, kind))
    text = fun.pick(kind, lang, cat)
    return _raw(ctx, f"{LABEL[lang][kind]}\n\n{text}", _fun_markup(lang, kind, cat))


def send_cat_menu(ctx, kind):
    lang = ctx["lang"]
    cats = fun.CATS[kind]
    btns = [{"text": fun.CAT_LABEL[lang][c], "callback_data": f"fun:{kind}:{c}"} for c in cats]
    rows = [btns[i:i + 2] for i in range(0, len(btns), 2)]
    rows.append([{"text": LABEL[lang]["random"], "callback_data": f"fun:{kind}"}, {"text": LABEL[lang]["back"], "callback_data": "menu:all"}])
    return _raw(ctx, gt(lang, "pick_cat", game=LABEL[lang][kind]), {"inline_keyboard": rows})


def reveal(db, cq, lang):
    """جواب چیستان/فیلم؛ پیام را ویرایش می‌کند"""
    _, _, rest = (cq.get("data") or "").partition(":")
    kind, _, idx = rest.partition(":")
    msg = cq.get("message") or {}
    if kind not in ("riddle", "movie") or not idx.isdigit():
        return
    lst = fun.items(kind, lang)
    if int(idx) >= len(lst):
        return
    q, a = lst[int(idx)]
    head = gt(lang, "riddle_q", text=q) if kind == "riddle" else gt(lang, "movie_q", emoji=q)
    nt.tg("editMessageText", json={"chat_id": (msg.get("chat") or {}).get("id"), "message_id": msg.get("message_id"), "text": f"{head}\n\n✅ {a}",
                                    "reply_markup": _fun_markup(lang, kind)})


def send_match(ctx):
    lang = ctx["lang"]
    seed = f"{ctx['space_id'] or ctx['chat_id']}:{util.now().astimezone(util.zone('Asia/Tehran')).date().isoformat()}"
    pct = fun.love_meter(seed)
    filled = round(pct / 10)
    bar = "▰" * filled + "▱" * (10 - filled)
    pct_txt = str(pct).translate(str.maketrans("0123456789", "۰۱۲۳۴۵۶۷۸۹")) if lang == "fa" else str(pct)
    return say(ctx, "match", bar=bar, pct=pct_txt, text=fun.meter_text(pct, lang))


PANEL = (("question", "wyr"), ("tod", "never"), ("mlt", "quiz"), ("movie", "riddle"), ("challenge", "dateidea"), ("love", "fal"), ("match",), ("xo", "rps", "dice"))


def _panel_markup(lang):
    L = LABEL[lang]
    return {"inline_keyboard": [[{"text": L[k], "callback_data": f"menu:{k}" if k in fun.CATS else f"fun:{k}"} for k in row] for row in PANEL]}


def send_game_panel(ctx):
    return say(ctx, "game_title", _panel_markup(ctx["lang"]))


# ---------------------------------------------------------------- اتصال گروه به فضا
def link_group(db, chat, user, lang=None):
    """گروه را به فضای user وصل می‌کند؛ کد خطا یا None"""
    if not user or not user["space_id"]:
        return "link_need_account"
    g = _group(db, chat["id"])
    if g:
        return "link_already" if g["space_id"] == user["space_id"] else "link_other"
    db.execute("INSERT INTO tg_groups(chat_id,space_id,title,lang,linked_by,created_at) VALUES(?,?,?,?,?,?)",
               (chat["id"], user["space_id"], util.clean(chat.get("title") or "", 120), lang or user["lang"], user["id"], util.iso()))
    try:
        sec.audit("tg_group_linked", user_id=user["id"], detail=str(chat["id"]))
    except Exception:           # خارج از درخواست HTTP (مثلاً تست/ابزار) ثبت رویداد نباید اتصال را خراب کند
        pass
    return None


def cmd_link(ctx, arg):
    db, chat = ctx["db"], ctx["chat"]
    if ctx["private"]:
        return say(ctx, "welcome")
    err = link_group(db, chat, ctx["user"], ctx["lang"])
    if err in ("link_already", "link_other", "link_need_account"):
        sp = _space(db, ctx["group"]["space_id"]) if ctx["group"] else None
        return say(ctx, err, space=sp["name"] if sp else "")
    sp = _space(db, ctx["user"]["space_id"])
    ctx["lang"] = ctx["user"]["lang"]
    say(ctx, "link_ok", space=sp["name"])
    tgcmds.register_chat(chat["id"], ctx["lang"])


def cmd_start(ctx, arg):
    db = ctx["db"]
    if arg.startswith("grp_") and not ctx["private"]:
        row = db.execute("SELECT * FROM tg_link_codes WHERE code=? AND expires_at>?", (arg[4:].upper(), util.iso())).fetchone()
        if not row:
            return say(ctx, "link_bad_code")
        owner = db.execute("SELECT * FROM users WHERE id=?", (row["user_id"],)).fetchone()
        db.execute("DELETE FROM tg_link_codes WHERE code=?", (row["code"],))
        err = link_group(db, ctx["chat"], owner, owner["lang"] if owner else None)
        sp = _space(db, owner["space_id"]) if owner else None
        if err in ("link_already", "link_other", "link_need_account"):
            return say(ctx, err, space=sp["name"] if sp else "")
        ctx["lang"] = owner["lang"]
        return say(ctx, "welcome_linked", space=sp["name"])
    return cmd_help(ctx, arg)


def cmd_help(ctx, arg):
    text = gt(ctx["lang"], "help_free") + (gt(ctx["lang"], "help_member") if (ctx["group"] or ctx["private"]) else "")
    _raw(ctx, text)


def cmd_unlink(ctx, arg):
    if ctx["private"]:
        return
    if not _need_member(ctx):
        return
    ctx["db"].execute("DELETE FROM tg_groups WHERE chat_id=?", (ctx["chat_id"],))
    say(ctx, "unlink_ok")


def cmd_daily(ctx, arg):
    if ctx["private"] or not _need_member(ctx):
        return
    a = arg.strip().lower()
    cur = ctx["group"]["daily"]
    new = 1 if a in ("on", "روشن", "1") else 0 if a in ("off", "خاموش", "0") else (0 if cur else 1)
    ctx["db"].execute("UPDATE tg_groups SET daily=? WHERE chat_id=?", (new, ctx["chat_id"]))
    say(ctx, "daily_on" if new else "daily_off")


def cmd_lang(ctx, arg):
    if ctx["private"] or not _need_member(ctx):
        return
    a = arg.strip().lower()
    new = "fa" if a in ("fa", "farsi", "persian", "فارسی") else "en" if a in ("en", "english", "انگلیسی") else None
    if not new:
        return say(ctx, "lang_usage")
    ctx["db"].execute("UPDATE tg_groups SET lang=? WHERE chat_id=?", (new, ctx["chat_id"]))
    ctx["lang"] = new
    say(ctx, "lang_set")


# ---------------------------------------------------------------- دستورهای وابسته به فضا (فقط اعضا)
def _event_lines(lang, evs, only_today=False, limit=4):
    out = []
    for e in evs:
        title = f"{e['emoji']} {e['title']}" if e["emoji"] else e["title"]
        if e["today"]:
            out.append(gt(lang, "ev_anniv_today", title=title, years=e["next"]["years"]) if (e["recurring"] and e["next"] and e["next"]["years"] > 0)
                       else gt(lang, "ev_today", title=title))
        elif e["next"] and not only_today:
            out.append(gt(lang, "ev_left", title=title, days=e["next"]["days"]))
        if len(out) >= limit:
            break
    return out


def cmd_days(ctx, arg):
    if not _need_member(ctx):
        return
    from .bot import counters_text
    sp = _space(ctx["db"], ctx["space_id"])
    u = dict(ctx["user"]); u["lang"] = ctx["lang"]
    _raw(ctx, counters_text(ctx["db"], u, sp) if services.sorted_events(ctx["db"], sp, u["tz"]) else gt(ctx["lang"], "days_empty"))


def cmd_couple(ctx, arg):
    if not _need_member(ctx):
        return
    sp = _space(ctx["db"], ctx["space_id"])
    names = "، " if ctx["lang"] == "fa" else ", "
    say(ctx, "couple", space=sp["name"], streak=sp["streak"], best=sp["best_streak"], keys=sp["keys"],
        names=names.join(m["display_name"] for m in services.members(ctx["db"], sp["id"])))


def cmd_reason(ctx, arg):
    if not _need_member(ctx):
        return
    r = ctx["db"].execute("SELECT * FROM reasons WHERE space_id=? AND revealed_at IS NOT NULL ORDER BY RANDOM() LIMIT 1", (ctx["space_id"],)).fetchone()
    if not r:
        return say(ctx, "reason_none")
    say(ctx, "reason", emoji=r["emoji"] or "💗", title=r["title"], body=r["body"] or "")


def cmd_memory(ctx, arg):
    if not _need_member(ctx):
        return
    m = ctx["db"].execute("SELECT * FROM memories WHERE space_id=? ORDER BY RANDOM() LIMIT 1", (ctx["space_id"],)).fetchone()
    p = files.abs_path(ctx["space_id"], m["file"]) if m else None
    if not p:
        return say(ctx, "memory_none")
    nt.send_file(ctx["chat_id"], m["kind"] if m["kind"] in ("photo", "video") else "audio", p, " ".join(x for x in (m["story"], m["memory_date"]) if x))


def cmd_song(ctx, arg):
    if not _need_member(ctx):
        return
    s = ctx["db"].execute("SELECT * FROM songs WHERE space_id=? ORDER BY RANDOM() LIMIT 1", (ctx["space_id"],)).fetchone()
    p = files.abs_path(ctx["space_id"], s["file"]) if s else None
    if not p:
        return say(ctx, "song_none")
    nt.send_file(ctx["chat_id"], "audio", p, f"🎧 {s['title']}")


def cmd_ask(ctx, arg):
    if not _need_member(ctx):
        return
    if not ai.available():
        return say(ctx, "ai_off")
    q = util.clean(arg, 800, multiline=True)
    if not q:
        return say(ctx, "ask_usage")
    if not sec.hit(f"tgg-ai:{ctx['chat_id']}", 15, 3600):
        return say(ctx, "rate")
    lang = ctx["lang"]
    system = ("You are Elysium, a warm assistant in a Telegram group of a couple and their close circle. Answer briefly (max ~6 sentences), clearly and kindly, "
              "in " + ("Persian" if lang == "fa" else "English") + ". Never ask for or reveal passwords, keys or private data.")
    out = ai._generate(system, [], q, max_tokens=600, temperature=0.8)
    _raw(ctx, out.replace("[ALERT]", "").strip() if out else gt(lang, "ai_fail"))


# ---------------------------------------------------------------- نظرسنجی و تاس (برای همه)
def cmd_poll(ctx, arg):
    parts = [util.clean(p, 100) for p in arg.split("|")]
    parts = [p for p in parts if p]
    if len(parts) < 3 or len(parts) > 11:
        return say(ctx, "poll_bad" if arg.strip() else "poll_usage")
    nt.tg("sendPoll", json={"chat_id": ctx["chat_id"], "question": parts[0][:300], "options": parts[1:], "is_anonymous": False})


def cmd_dice(ctx, arg):
    if ctx["member"]:
        return duel.start(ctx, "dice")
    emo = next((e for e in DICE if e in arg), "🎲")
    nt.tg("sendDice", json={"chat_id": ctx["chat_id"], "emoji": emo})


FUN_CMDS = {"/question": "question", "/wyr": "wyr", "/truth": "truth", "/dare": "dare", "/dateidea": "dateidea", "/love": "love", "/match": "match", "/never": "never",
            "/mlt": "mlt", "/quiz": "quiz", "/riddle": "riddle", "/movie": "movie", "/challenge": "challenge", "/fal": "fal", "/xo": "xo", "/rps": "rps", "/tod": "tod", "/jod": "tod"}
PRIVATE_CMDS = set(FUN_CMDS) | {"/game", "/dice", "/poll", "/ask", "/days", "/couple"}
CMDS = {"/start": cmd_start, "/help": cmd_help, "/link": cmd_link, "/unlink": cmd_unlink, "/daily": cmd_daily, "/lang": cmd_lang, "/days": cmd_days,
        "/couple": cmd_couple, "/reason": cmd_reason, "/memory": cmd_memory, "/song": cmd_song, "/ask": cmd_ask, "/poll": cmd_poll, "/dice": cmd_dice,
        "/game": lambda ctx, arg: send_game_panel(ctx)}


def parse_command(text):
    """(فرمان کوچک‌شده, آرگومان) یا None؛ فرمانِ مخصوص ربات دیگر (@other) نادیده گرفته می‌شود"""
    if not text.startswith("/"):
        return None
    head, _, arg = text.partition(" ")
    cmd, _, target = head.partition("@")
    if target and Config.TELEGRAM_BOT_USERNAME and target.lower() != Config.TELEGRAM_BOT_USERNAME.lower():
        return None
    return cmd.lower(), arg.strip()


def run_command(ctx, cmd, arg):
    """True اگر فرمان این ماژول بود"""
    if cmd in FUN_CMDS:
        kind = FUN_CMDS[cmd]
        cat = arg.strip().lower() if arg.strip().lower() in fun.CATS.get(kind, ()) else None
        send_fun(ctx, kind, cat, arg)
        return True
    fn = CMDS.get(cmd)
    if not fn:
        return False
    fn(ctx, arg)
    return True


# ---------------------------------------------------------------- ورودی‌ها
def on_group_message(db, msg):
    chat = msg["chat"]
    if msg.get("migrate_to_chat_id"):                      # گروه به سوپرگروه تبدیل شد؛ شناسه عوض می‌شود
        db.execute("UPDATE tg_groups SET chat_id=? WHERE chat_id=?", (msg["migrate_to_chat_id"], chat["id"]))
        return
    parsed = parse_command(msg.get("text") or "")
    if not parsed:
        return
    if not sec.hit(f"tgg:{chat['id']}", 40, 60):           # جلوگیری از اسپم در گروه
        return
    ctx = _ctx(db, chat, msg.get("from"))
    run_command(ctx, *parsed)


def on_private_fun(db, msg, user):
    """دستورهای سرگرمی در چت خصوصی؛ True اگر مصرف شد. فقط فرمان‌هایی که با دستورهای فعلی ربات تداخل ندارند."""
    parsed = parse_command(msg.get("text") or "")
    if not parsed or parsed[0] not in PRIVATE_CMDS:
        return False
    ctx = _ctx(db, msg["chat"], msg.get("from"))
    return run_command(ctx, *parsed)


def on_callback(db, cq):
    msg = cq.get("message") or {}
    chat = msg.get("chat") or {}
    kind, _, what = (cq.get("data") or "").partition(":")
    if kind != "dd":               # بازی‌های دونفره خودشان (با هشدار کوتاه) پاسخ می‌دهند
        nt.tg("answerCallbackQuery", json={"callback_query_id": cq["id"]})
    if kind not in ("fun", "menu", "dd", "rv") or not chat:
        return
    if not sec.hit(f"tgg:{chat['id']}", 60, 60):
        if kind == "dd":
            nt.tg("answerCallbackQuery", json={"callback_query_id": cq["id"]})
        return
    ctx = _ctx(db, chat, cq.get("from"))
    if kind == "dd":
        return duel.on_callback(db, cq, ctx)
    if kind == "rv":
        return reveal(db, cq, ctx["lang"])
    game, _, cat = what.partition(":")
    if kind == "menu":
        if game == "all":
            return say(ctx, "game_title", _panel_markup(ctx["lang"]))
        if game in fun.CATS:
            return send_cat_menu(ctx, game)
        return
    if game not in GAMES or (cat and cat not in fun.CATS.get(game, ())):
        return
    send_fun(ctx, game, cat or None)


def on_membership(db, upd):
    """ربات به گروه اضافه یا از آن حذف شد"""
    chat = upd.get("chat") or {}
    if chat.get("type") not in ("group", "supergroup"):
        return
    new, old = (upd.get("new_chat_member") or {}).get("status"), (upd.get("old_chat_member") or {}).get("status")
    if new in ("left", "kicked"):
        db.execute("DELETE FROM tg_groups WHERE chat_id=?", (chat["id"],))
        return
    if new in ("member", "administrator") and old in ("left", "kicked", None):
        ctx = _ctx(db, chat, upd.get("from"))
        adder = ctx["user"]
        if adder and adder["space_id"] and not ctx["group"]:      # اضافه‌کننده عضو فضاست: خودکار وصل می‌شود
            link_group(db, chat, adder, adder["lang"])
            ctx["lang"] = adder["lang"]
            tgcmds.register_chat(chat["id"], adder["lang"])       # منوی «/» همین گروه
            sp = _space(db, adder["space_id"])
            return say(ctx, "welcome_linked", space=sp["name"])
        say(ctx, "welcome")


# ---------------------------------------------------------------- پیام صبحگاهی (از jobs.run_all)
def daily_posts(db):
    n = 0
    for gr in db.execute("SELECT * FROM tg_groups WHERE daily=1").fetchall():
        try:
            sp = _space(db, gr["space_id"])
            if not sp:
                continue
            now = util.local_now(sp["tz"]); today = now.date().isoformat()
            if not 9 <= now.hour < 22 or gr["last_daily"] == today:
                continue
            lang = gr["lang"]
            evs = services.sorted_events(db, sp, sp["tz"])
            lines = [gt(lang, "daily_head", space=sp["name"])]
            todays = _event_lines(lang, [e for e in evs if e["today"]], only_today=True, limit=3)
            nexts = _event_lines(lang, [e for e in evs if not e["today"] and e["next"]], limit=2)
            if todays:
                lines += ["", gt(lang, "daily_today")] + todays
            if nexts:
                lines += ["", gt(lang, "daily_next")] + nexts
            lines += ["", gt(lang, "daily_q"), fun.pick("question", lang, seed=f"{gr['chat_id']}:{today}"),
                      "", gt(lang, "daily_c"), fun.pick("challenge", lang, seed=f"c{gr['chat_id']}:{today}")]
            res = nt.send_text(gr["chat_id"], "\n".join(lines), _fun_markup(lang, "question"))
            db.execute("UPDATE tg_groups SET last_daily=? WHERE chat_id=?", (today, gr["chat_id"]))
            if res.get("ok") is False and res.get("error_code") in (400, 403):      # ربات از گروه حذف شده
                db.execute("DELETE FROM tg_groups WHERE chat_id=?", (gr["chat_id"],))
            else:
                n += 1
        except Exception:
            log.exception("group daily failed")
    return n
