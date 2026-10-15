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


def reply(user, space, text, events_text, history):
    """(متن پاسخ, alert) یا (None, False) در صورت خطا"""
    lang = user["lang"] if user["lang"] in SYSTEM else "fa"
    sys_prompt = SYSTEM[lang].format(space=space["name"], time=util.local_now(user["tz"]).strftime("%H:%M"), events=events_text[:1200])
    contents = [{"role": "user" if r == "user" else "model", "parts": [{"text": t}]} for r, t in history]
    contents.append({"role": "user", "parts": [{"text": text[:1500]}]})
    try:
        r = requests.post(
            f"https://generativelanguage.googleapis.com/v1beta/models/{Config.GEMINI_MODEL}:generateContent",
            headers={"x-goog-api-key": Config.GEMINI_API_KEY},
            json={"system_instruction": {"parts": [{"text": sys_prompt}]}, "contents": contents,
                  "generationConfig": {"temperature": 0.7, "maxOutputTokens": 300}}, timeout=20)
        out = r.json()["candidates"][0]["content"]["parts"][0]["text"].strip()
    except Exception as e:     # بدون چاپ URL/کلید
        log.warning("gemini error: %s", type(e).__name__)
        return None, False
    alert = "[ALERT]" in out
    return out.replace("[ALERT]", "").strip(), alert
