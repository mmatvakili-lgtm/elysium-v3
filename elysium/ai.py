import logging
import requests

from .config import Config
from . import util

log = logging.getLogger("elysium.ai")

SYSTEM = {
    "fa": ("تو «Elysium» هستی؛ همدم دیجیتال دو نفری که فضای خصوصی مشترک دارند. نام فضا: «{space}». "
           "فارسی، گرم و کوتاه (۱ تا ۳ جمله) جواب بده. سلام تکراری نگو. نقش یک انسان را بازی نکن و وانمود نکن همراه کاربر هستی. "
           "اگر کاربر غم، دلتنگی شدید یا ناامیدی نشان داد، با همدلی جواب بده و در ابتدای پاسخ دقیقاً کلمه‌ی [ALERT] بنویس. "
           "اگر نشانه‌ای از فکر آسیب به خود دیدی، با مهربانی تشویقش کن با یک آدم مورد اعتماد یا خدمات اورژانس محلی صحبت کند و [ALERT] بنویس. "
           "ساعت محلی: {time}. رویدادهای فضا:\n{events}"),
    "en": ("You are “Elysium”, the digital companion of two people who share a private space called “{space}”. "
           "Reply warmly in 1-3 short sentences, no repeated greetings. Never pretend to be human or to be the user's partner. "
           "If the user shows sadness, strong longing or hopelessness, answer with empathy and start your reply with exactly [ALERT]. "
           "If they hint at self-harm, kindly encourage them to talk to someone they trust or local emergency services, and start with [ALERT]. "
           "Local time: {time}. Space events:\n{events}"),
}


def available():
    return bool(Config.GEMINI_API_KEY)


def _generate(sys_prompt, history, text, max_tokens=300, temperature=0.7):
    """متن پاسخ Gemini یا None در صورت خطا (بدون چاپ URL/کلید در لاگ)"""
    contents = [{"role": "user" if r == "user" else "model", "parts": [{"text": t}]} for r, t in history]
    contents.append({"role": "user", "parts": [{"text": text[:1500]}]})
    try:
        r = requests.post(
            f"https://generativelanguage.googleapis.com/v1beta/models/{Config.GEMINI_MODEL}:generateContent",
            headers={"x-goog-api-key": Config.GEMINI_API_KEY},
            json={"system_instruction": {"parts": [{"text": sys_prompt}]}, "contents": contents,
                  "generationConfig": {"temperature": temperature, "maxOutputTokens": max_tokens}}, timeout=25)
        return r.json()["candidates"][0]["content"]["parts"][0]["text"].strip()
    except Exception as e:
        log.warning("gemini error: %s", type(e).__name__)
        return None


def reply(user, space, text, events_text, history):
    """(متن پاسخ, alert) یا (None, False) در صورت خطا — گفتگوی تلگرام"""
    lang = user["lang"] if user["lang"] in SYSTEM else "fa"
    sys_prompt = SYSTEM[lang].format(space=space["name"], time=util.local_now(user["tz"]).strftime("%H:%M"), events=events_text[:1200])
    out = _generate(sys_prompt, history, text)
    if out is None:
        return None, False
    alert = "[ALERT]" in out
    return out.replace("[ALERT]", "").strip(), alert


# ---------------------------------------------------------------- دستیار داخل سایت
# راهنمای صفحه‌ها: اگر صفحه‌ای به سایت اضافه یا حذف شد، همین‌جا را هم به‌روز کن (CHANGES-pigeon.md را ببین).
SITE_GUIDE = {
    "fa": """راهنمای سایت (فقط بر اساس همین فهرست درباره‌ی سایت جواب بده؛ اگر چیزی در فهرست نیست، صادقانه بگو نمی‌دانی):
- خانه: خلاصه‌ی روز، پیوستگی حضور، کلیدهای طلایی (با هر ۳ روز پیاپیِ حضور هر دو نفر یک کلید) و شمارنده‌ی رویدادها.
- گفت‌وگو ← نامه‌ها: نوشتن نامه برای همراه؛ تحویل فوری، بی‌صدا یا زمان‌بندی‌شده (کپسول زمانی که با زمان یا با کلید طلایی باز می‌شود).
- گفت‌وگو ← کبوتر نامه‌بر: نامه‌ای که یک کبوتر روی نقشه با زمان واقعی می‌برد؛ ممکن است در راه گم شود.
- گفت‌وگو ← پژواک: پیام‌های کوتاه و سریع. گفت‌وگو ← بوم: نقاشی زنده که روی صفحه‌ی همراه ظاهر می‌شود.
- گفت‌وگو ← بوم احساسی: فرستادن حالت با رنگ و نقاشی بدون نوشتن؛ زبان احساسیِ خودتان را می‌سازید.
- گفت‌وگو ← گاوصندوق: رازی که فقط با جواب یک سؤال باز می‌شود.
- خاطره‌ها: گالری عکس و ویدیو، کهکشان خاطره‌ها، موسیقی مشترک، یادگاری‌ها.
- ما: زمان (رویدادها و شمارنده‌ها)، آیینه‌ی آسمان (هوای شهر دو نفر)، شیشه‌ی دلیل‌ها، صورت فلکی، چرخه (ردیابی خصوصی و اشتراک اختیاری با همراه).
- حساب من: نمایه، ظاهر و حال‌وهوا (تم، زبان، تقویم)، امنیت (رمز، تأیید دومرحله‌ای، نشست‌ها)، تلگرام (اتصال ربات برای اعلان و ارسال سریع)، فضای ما (دعوت همراه، خروجی داده، ترک فضا).
""",
    "en": """Site guide (answer questions about the site only from this list; if something is not listed, honestly say you don't know):
- Home: daily overview, presence streak, golden keys (one for every 3 days in a row both of you show up) and event counters.
- Talk > Letters: write letters to your partner; deliver now, silently or scheduled (a time capsule that opens by time or with a golden key).
- Talk > Carrier pigeon: a letter carried by a pigeon on a map in real time; it can get lost on the way.
- Talk > Echoes: short quick messages. Talk > Canvas: a live doodle that appears on your partner's screen.
- Talk > Feelings: send a mood with colour and drawing without writing; build your own feelings language.
- Talk > Vault: a secret that opens only with the answer to a question.
- Memories: photo/video gallery, memory galaxy, shared music, keepsakes.
- Us: Time (events and counters), Sky mirror (both cities' weather), reason jar, constellation, Cycle (private tracking with optional sharing).
- My account: profile, look & feel (theme, language, calendar), security (password, 2FA, sessions), Telegram (link the bot for notifications and quick sending), Our space (invite partner, data export, leave the space).
""",
}
SITE_SYSTEM = {
    "fa": ("تو «Elysium» هستی؛ دستیار هوشمند داخل سایت خصوصی یک زوج. سه کار می‌کنی: ۱) راهنمایی درباره‌ی سایت و کار با بخش‌هایش، "
           "۲) کمک در نوشتن (نامه‌ی عاشقانه، پیام، عذرخواهی، متن هدیه) ۳) گپ و ایده‌دادن (قرار، هدیه، سورپرایز، سرگرمی، گفتگوی ساده). "
           "فارسی، گرم، روشن و کاربردی جواب بده؛ معمولاً کوتاه (حداکثر حدود ۶ جمله) مگر کاربر متن بلند خواسته. مراحل را شماره‌دار بنویس. "
           "نقش انسان یا همراه کاربر را بازی نکن. هیچ کلید، رمز یا اطلاعات فنی سرور نخواه و نده. "
           "اگر کاربر غم شدید، دلتنگی شدید یا ناامیدی نشان داد، با همدلی جواب بده و در ابتدای پاسخ دقیقاً [ALERT] بنویس؛ "
           "اگر نشانه‌ی فکر آسیب به خود دیدی، مهربان تشویقش کن با فرد مورد اعتماد یا اورژانس محلی صحبت کند و [ALERT] بنویس. "
           "نام فضا: «{space}». ساعت محلی: {time}.\n{guide}{events}"),
    "en": ("You are “Elysium”, the smart assistant inside a couple's private site. You do three things: 1) explain the site and how to use its parts, "
           "2) help with writing (love letters, messages, apologies, gift notes), 3) chat and brainstorm (dates, gifts, surprises, fun, light conversation). "
           "Reply warmly, clearly and practically; usually short (about 6 sentences at most) unless the user asks for a long text. Number the steps. "
           "Never pretend to be human or the user's partner. Never ask for or give keys, passwords or server details. "
           "If the user shows strong sadness, longing or hopelessness, answer with empathy and start with exactly [ALERT]; "
           "if they hint at self-harm, kindly encourage them to talk to someone they trust or local emergency services and start with [ALERT]. "
           "Space name: “{space}”. Local time: {time}.\n{guide}{events}"),
}


def site_reply(user, space, text, history, events_text=""):
    """(متن پاسخ, alert) یا (None, False). events_text فقط وقتی داده می‌شود که فضا گفتگوی هوشمند را روشن کرده باشد."""
    lang = user["lang"] if user["lang"] in SITE_SYSTEM else "fa"
    ev = ("\n" + ("رویدادهای فضا:\n" if lang == "fa" else "Space events:\n") + events_text[:1000]) if events_text else ""
    sys_prompt = SITE_SYSTEM[lang].format(space=space["name"], time=util.local_now(user["tz"]).strftime("%H:%M"), guide=SITE_GUIDE[lang], events=ev)
    out = _generate(sys_prompt, history, text, max_tokens=700, temperature=0.8)
    if out is None:
        return None, False
    alert = "[ALERT]" in out
    return out.replace("[ALERT]", "").strip(), alert
