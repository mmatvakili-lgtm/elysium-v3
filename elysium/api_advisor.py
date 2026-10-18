"""مشاور رابطه: پیشنهادهای مشخص برای قرار، گفت‌وگو، آشتی‌دادن دوباره و سورپرایز.
با هوش مصنوعی (اگر فعال باشد) و در غیر این صورت از فهرست‌های آماده. به مدل فقط شمارش‌های کلی (روز با هم، پیوستگی) و متن اختیاری خودِ کاربر
داده می‌شود؛ هیچ نامه، ژورنال، پاسخ یا داده‌ی چرخه‌ای ارسال نمی‌شود."""
from flask import Blueprint, g

from .api_common import body, ok
from .db import get_db
from . import ai, fun, security as sec, util

bp = Blueprint("advisor", __name__, url_prefix="/api")
KINDS = {"date": "dateidea", "talk": "question", "reconnect": "challenge", "love": "love", "surprise": "challenge"}
ASK = {
    "fa": {"date": "یک ایده‌ی مشخص و قابل‌اجرا برای قرار این هفته بده.", "talk": "سه سؤال عمیق و صمیمی برای گفت‌وگوی امشب بده.",
           "reconnect": "ما این روزها کمتر با هم وقت می‌گذرانیم. یک برنامه‌ی کوچک ۳ مرحله‌ای برای نزدیک‌شدن دوباره بده.",
           "love": "یک پیام عاشقانه‌ی کوتاه و صمیمی (نه کلیشه‌ای) برای فرستادن به همراهم بنویس.", "surprise": "یک سورپرایز کوچک و ارزان برای همراهم پیشنهاد بده."},
    "en": {"date": "Give one concrete, doable date idea for this week.", "talk": "Give three deep, warm questions for tonight's conversation.",
           "reconnect": "We've been spending less time together lately. Give a small 3-step plan to reconnect.",
           "love": "Write a short, warm, non-cliché love message I can send to my partner.", "surprise": "Suggest one small, cheap surprise for my partner."},
}
SYSTEM = {"fa": "تو مشاور گرم و محترم یک زوج هستی. فارسی، مشخص و کوتاه (حداکثر ۶ جمله) جواب بده. نقش درمانگر بازی نکن و تشخیص روانی نده. اگر نشانه‌ی خشونت یا آسیب دیدی، مهربانانه پیشنهاد کن با فرد مورد اعتماد یا خدمات محلی صحبت کند. {ctx}",
          "en": "You are a warm, respectful advisor for a couple. Answer concretely and briefly (max 6 sentences). Don't act as a therapist or diagnose. If you notice abuse or self-harm cues, kindly suggest talking to someone trusted or local services. {ctx}"}


@bp.post("/advisor")
@sec.in_space
def advisor():
    d = body()
    kind = d.get("kind") if d.get("kind") in KINDS else "date"
    if not sec.hit(f"advisor:{g.user['id']}", 30, 3600):
        return sec.err("rate_limited", 429)
    lang = g.user["lang"] if g.user["lang"] in ("fa", "en") else "fa"
    db = get_db()
    sp = db.execute("SELECT * FROM spaces WHERE id=?", (g.user["space_id"],)).fetchone()
    start = util.parse_date(sp["started_on"])
    days = (util.local_today(sp["tz"]) - start).days if start else None
    note = util.clean(d.get("note"), 300, multiline=True)
    if ai.available():
        ctx = (f"days together={days}; " if days is not None and days >= 0 else "") + f"streak={sp['streak']}."
        ask = ASK[lang][kind] + (("\n" + ("توضیح من: " if lang == "fa" else "My note: ") + note) if note else "")
        out = ai._generate(SYSTEM[lang].format(ctx=ctx), [], ask, max_tokens=380)
        if out:
            return ok(text=out, source="ai")
    return ok(text=fun.pick(KINDS[kind], lang), source="curated")
