"""منوی «/» ربات تلگرام: در چت خصوصی و در گروه‌ها.

تلگرام دستورها را فقط وقتی در منو نشان می‌دهد که با setMyCommands ثبت شده باشند. برای اینکه به اجرای دستی set-webhook وابسته نباشد:
• کرون هر بار نسخه‌ی فهرست را با آخرین ثبت‌شده مقایسه می‌کند و اگر عوض شده بود دوباره ثبت می‌کند (sync).
• برای هر گروه وصل‌شده، ثبت مخصوص همان گروه (scope=chat) هم انجام می‌شود؛ چون بالاترین اولویت را دارد و بر ثبت‌های قدیمی می‌چربد."""
import hashlib
import json
import logging

from . import notify as nt
from .config import Config

log = logging.getLogger("elysium.tgcmds")

PRIVATE = {
    "fa": [("menu", "منوی اصلی"), ("counters", "روزشمار"), ("echo", "پیام سریع"), ("invite", "کد دعوت"), ("status", "وضعیت"), ("lang", "زبان"), ("missions", "ماموریت‌های هفته"),
           ("duo", "سؤال دونفره"), ("dream", "رؤیای تازه"), ("journal", "ژورنال امروز"), ("star", "ستاره‌ی تازه"), ("tip", "پیشنهاد"), ("remind", "یادآور"),
           ("reminders", "یادآورهای من"), ("period", "چرخه و ثبت پریود"), ("mood", "ثبت حال امروز"), ("game", "پنل بازی‌ها"), ("score", "امتیاز بازی‌ها"), ("tod", "جرئت یا حقیقت"), ("cancel", "انصراف")],
    "en": [("menu", "Main menu"), ("counters", "Counters"), ("echo", "Quick message"), ("invite", "Invite code"), ("status", "Status"), ("lang", "Language"), ("missions", "Weekly missions"),
           ("duo", "Duo question"), ("dream", "New dream"), ("journal", "Today's journal"), ("star", "New star"), ("tip", "Suggestion"), ("remind", "Reminder"),
           ("reminders", "My reminders"), ("period", "Cycle & period"), ("mood", "Log today's mood"), ("game", "Games panel"), ("score", "Games scoreboard"), ("tod", "Truth or dare"), ("cancel", "Cancel")],
}
GROUP = {
    "fa": [("game", "پنل همه‌ی بازی‌ها"), ("score", "امتیاز بازی‌ها"), ("tod", "جرئت یا حقیقت (دونفره)"), ("xo", "دوز"), ("rps", "سنگ‌کاغذ‌قیچی"), ("dice", "تاس"), ("quiz", "کوییز"), ("question", "سؤال"),
           ("wyr", "ترجیح می‌دی؟"), ("truth", "حقیقت"), ("dare", "جرئت"), ("never", "من تا حالا هرگز"), ("mlt", "کدوم‌مون بیشتر؟"), ("riddle", "چیستان"), ("movie", "حدس فیلم"),
           ("challenge", "چالش روز"), ("dateidea", "ایده‌ی قرار"), ("love", "جمله‌ی عاشقانه"), ("days", "روزشمار"),
           ("daily", "پیام صبحگاهی"), ("link", "اتصال به فضا"), ("help", "راهنما")],
    "en": [("game", "All games"), ("score", "Games scoreboard"), ("tod", "Truth or dare (2 players)"), ("xo", "Tic-tac-toe"), ("rps", "Rock paper scissors"), ("dice", "Dice"), ("quiz", "Quiz"), ("question", "Question"),
           ("wyr", "Would you rather"), ("truth", "Truth"), ("dare", "Dare"), ("never", "Never have I ever"), ("mlt", "Most likely to"), ("riddle", "Riddle"), ("movie", "Guess the movie"),
           ("challenge", "Daily challenge"), ("dateidea", "Date idea"), ("love", "Love note"), ("days", "Counters"),
           ("daily", "Morning message"), ("link", "Connect to space"), ("help", "Help")],
}


def _cmds(lst):
    return [{"command": a, "description": b[:256]} for a, b in lst]


def _set(commands, scope=None, lang=None):
    payload = {"commands": commands}
    if scope:
        payload["scope"] = scope
    if lang:
        payload["language_code"] = lang
    r = nt.tg("setMyCommands", json=payload)
    if not r.get("ok"):
        log.warning("setMyCommands failed: %s", r.get("description"))
    return bool(r.get("ok"))


def register_chat(chat_id, lang="fa"):
    """منوی «/» مخصوص یک گروه (بالاترین اولویت)"""
    lang = lang if lang in GROUP else "fa"
    return _set(_cmds(GROUP[lang]), {"type": "chat", "chat_id": chat_id})


def register_all(db=None):
    ok = True
    for scope in (None, {"type": "all_private_chats"}):
        for lang in ("fa", "en"):
            ok &= _set(_cmds(PRIVATE[lang]), scope, lang)
        ok &= _set(_cmds(PRIVATE["en"]), scope)
    for scope in ({"type": "all_group_chats"}, {"type": "all_chat_administrators"}):
        for lang in ("fa", "en"):
            ok &= _set(_cmds(GROUP[lang]), scope, lang)
        ok &= _set(_cmds(GROUP["en"]), scope)
    r = nt.tg("setChatMenuButton", json={"menu_button": {"type": "commands"}})       # دکمه‌ی «/» کنار نوار نوشتن (چت خصوصی)
    ok &= bool(r.get("ok"))
    if db is not None:
        for g in db.execute("SELECT chat_id, lang FROM tg_groups").fetchall():
            ok &= register_chat(g["chat_id"], g["lang"])
    return ok


def _version():
    return hashlib.sha256(json.dumps([PRIVATE, GROUP], ensure_ascii=False, sort_keys=True).encode()).hexdigest()[:16]


def sync(db):
    """کار کرون: فقط وقتی فهرست دستورها عوض شده یا گروهی تازه وصل شده دوباره ثبت می‌کند. تعداد ثبت‌ها را برمی‌گرداند."""
    if not nt.enabled():
        return 0
    f = Config.DATA_DIR / "cmds.version"
    groups = sorted(str(g["chat_id"]) for g in db.execute("SELECT chat_id FROM tg_groups").fetchall())
    stamp = _version() + "m" + ":" + hashlib.sha256(",".join(groups).encode()).hexdigest()[:8]
    try:
        if f.read_text().strip() == stamp:
            return 0
    except OSError:
        pass
    if register_all(db):
        try:
            f.write_text(stamp)
        except OSError:
            pass
        return 1
    return 0
