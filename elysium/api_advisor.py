"""مشاور رابطه: پیشنهادهای مشخص برای قرار، گفت‌وگو، آشتی، عذرخواهی، قدردانی، آخر هفته، پیام عاشقانه و سورپرایز.
با هوش مصنوعی (اگر فعال باشد) و در غیر این صورت از فهرست‌های آماده. امکانات: لحن، گفت‌وگوی ادامه‌دار برای تغییر پیشنهاد،
و ذخیره‌ی پیشنهادهای خوب برای همه‌ی اعضای فضا. به مدل فقط شمارش‌های کلی (روز با هم، پیوستگی، روز از آخرین نامه/خاطره)
و متن اختیاری خودِ کاربر داده می‌شود؛ هیچ نامه، ژورنال، پاسخ یا داده‌ی چرخه‌ای ارسال نمی‌شود."""
import random

from flask import Blueprint, g

from .api_common import body, ok
from .db import one, q, run
from . import ai, fun, security as sec, util

bp = Blueprint("advisor", __name__, url_prefix="/api")
FUN_KIND = {"date": "dateidea", "talk": "question", "reconnect": "challenge", "love": "love", "surprise": "challenge"}
TONES = ("warm", "playful", "calm")
MAX_SAVED = 100
ASK = {
    "fa": {"date": "یک ایده‌ی مشخص و قابل‌اجرا برای قرار این هفته بده.", "talk": "سه سؤال عمیق و صمیمی برای گفت‌وگوی امشب بده.",
           "reconnect": "ما این روزها کمتر با هم وقت می‌گذرانیم. یک برنامه‌ی کوچک ۳ مرحله‌ای برای نزدیک‌شدن دوباره بده.",
           "love": "یک پیام عاشقانه‌ی کوتاه و صمیمی (نه کلیشه‌ای) برای فرستادن به همراهم بنویس.", "surprise": "یک سورپرایز کوچک و ارزان برای همراهم پیشنهاد بده.",
           "conflict": "ما اختلاف‌نظر داشته‌ایم. یک روش مشخص برای شروع یک گفت‌وگوی سخت، بدون دعوا، با ۳ جمله‌ی آغازین بده.",
           "apology": "می‌خواهم از همراهم عذرخواهی کنم. یک متن کوتاه، صادقانه و بدون «اما» برای عذرخواهی بنویس.",
           "gratitude": "می‌خواهم از همراهم قدردانی کنم. یک متن کوتاه و گرم برای تشکر از کاری که برایم کرده بنویس.",
           "weekend": "یک برنامه‌ی آخر هفته‌ی کامل (صبح تا شب) برای دو نفر پیشنهاد بده که هم استراحت باشد هم خاطره‌ساز."},
    "en": {"date": "Give one concrete, doable date idea for this week.", "talk": "Give three deep, warm questions for tonight's conversation.",
           "reconnect": "We've been spending less time together lately. Give a small 3-step plan to reconnect.",
           "love": "Write a short, warm, non-cliché love message I can send to my partner.", "surprise": "Suggest one small, cheap surprise for my partner.",
           "conflict": "We've had a disagreement. Give a concrete way to start a hard conversation without a fight, with 3 opening sentences.",
           "apology": "I want to apologize to my partner. Write a short, sincere apology without a 'but'.",
           "gratitude": "I want to thank my partner. Write a short, warm thank-you for something they did for me.",
           "weekend": "Give a full weekend plan (morning to night) for two that is both restful and memorable."},
}
TONE = {"fa": {"warm": "لحن: گرم و صمیمی", "playful": "لحن: شوخ و سبک", "calm": "لحن: آرام و منطقی"},
        "en": {"warm": "Tone: warm and close", "playful": "Tone: playful and light", "calm": "Tone: calm and logical"}}
SYSTEM = {"fa": "تو مشاور گرم و محترم یک زوج هستی. فارسی، مشخص و کوتاه (حداکثر ۶ جمله) جواب بده. نقش درمانگر بازی نکن و تشخیص روانی نده. اگر نشانه‌ی خشونت یا آسیب دیدی، مهربانانه پیشنهاد کن با فرد مورد اعتماد یا خدمات محلی صحبت کند. {tone}. {ctx}",
          "en": "You are a warm, respectful advisor for a couple. Answer concretely and briefly (max 6 sentences). Don't act as a therapist or diagnose. If you notice abuse or self-harm cues, kindly suggest talking to someone trusted or local services. {tone}. {ctx}"}
# فهرست آماده برای وقتی هوش مصنوعی خاموش است (کیف‌ها بدون فهرست fun)
CURATED = {
    "fa": {
        "conflict": ["وقتی آرام هستید، بگویید: «می‌خواهم درباره‌ی چیزی حرف بزنم که برایم مهم است؛ الان وقتش هست؟»", "احساستان را با «من» بگویید: «وقتی X می‌شود، من احساس Y می‌کنم»، نه با سرزنش.", "اول یک چیزی که همراهتان را درک می‌کنید بگویید، بعد نظرتان را."],
        "apology": ["«حق با توست و من بد رفتار کردم. متأسفم؛ می‌خواهم بهتر باشم.»", "«ببخش که حرفم آزارت داد. نمی‌خواستم تو را ناراحت کنم.»", "یک کار مشخص هم بکنید: چای دم کنید یا برایش بنویسید که چقدر دوستش دارید."],
        "gratitude": ["«امروز که کمکم کردی واقعاً قدردانت هستم؛ نمی‌دانی چقدر به من آرامش داد.»", "یک یادداشت کوچک بگذارید: «ممنون که همیشه کنارمی.»", "کاری را که همیشه او انجام می‌دهد، امروز شما انجام دهید و بگویید به خاطر او."],
        "weekend": ["صبح: صبحانه‌ی خانگی و قدم زدن. ظهر: یک غذای جدید درست کنید. عصر: یک فیلم یا بازی فقط برای دو نفر.", "یک روز بدون گوشی: یک کافه‌ی جدید، بعد یک قدم زدن در پارک، شب یک بازی روی میز.", "یک صبح دیروقت، دو ساعت بی‌برنامه، بعد یک شام بیرون با یک خاطره‌ی تازه."],
    },
    "en": {
        "conflict": ["When you're both calm, say: “There's something important to me I'd like to talk about; is now a good time?”", "Start with 'I feel' instead of 'you always': “When X happens, I feel Y.”", "Begin by naming what you understand about their side, then share yours."],
        "apology": ["“You're right and I was wrong. I'm sorry; I want to do better.”", "“I'm sorry my words hurt you. I never wanted to upset you.”", "Pair it with an action: make them tea or write why you love them."],
        "gratitude": ["“Thank you for helping me today; I really appreciate you. It calmed me more than you know.”", "Leave a small note: “Thanks for always being there.”", "Do the thing they usually do today, and tell them it was for them."],
        "weekend": ["Morning: home breakfast and a walk. Noon: cook something new. Evening: a film or a game just for two.", "A phone-free day: try a new café, a park walk, and a board game at night.", "A late start, two hours with no plan, then dinner out with one new memory."],
    },
}
_LAST = {}
_RECENT = {}                                   # آخرین پیشنهادهای هوش مصنوعی برای هر (فضا، نوع)؛ برای جلوگیری از تکرار


def _history(raw):
    """گفت‌وگوی قبلی را از ورودی می‌خواند؛ نقش‌های نامعتبر و متن‌های خیلی بلند حذف می‌شوند"""
    out = []
    for m in (raw if isinstance(raw, list) else [])[-8:]:
        if not isinstance(m, dict):
            continue
        txt = util.clean(m.get("text"), 900, multiline=True)
        if txt:
            out.append(("user" if m.get("role") == "user" else "model", txt))
    return out


def _ctx():
    sid = g.user["space_id"]
    sp = one("SELECT * FROM spaces WHERE id=?", (sid,))
    today = util.local_today(sp["tz"])
    parts = []
    start = util.parse_date(sp["started_on"])
    if start and (today - start).days >= 0:
        parts.append(f"days together={(today - start).days}")
    parts.append(f"streak={sp['streak']}")
    last = [r["m"] for r in (one("SELECT MAX(created_at) AS m FROM letters WHERE space_id=?", (sid,)), one("SELECT MAX(created_at) AS m FROM memories WHERE space_id=?", (sid,))) if r and r["m"]]
    if last:
        ld = util.parse_date(max(last)[:10])
        if ld:
            parts.append(f"days since last letter or memory={(today - ld).days}")
    return "; ".join(parts) + "."


def _curated(kind, lang):
    if kind in CURATED[lang]:
        pool = CURATED[lang][kind]
        last = _LAST.get((lang, kind))
        choices = [x for x in pool if x != last] or pool
        choice = random.choice(choices)
        _LAST[(lang, kind)] = choice
        return choice
    return fun.pick(FUN_KIND.get(kind, "question"), lang)


@bp.post("/advisor")
@sec.in_space
def advisor():
    d = body()
    kind = d.get("kind") if d.get("kind") in ASK["en"] else "date"
    tone = d.get("tone") if d.get("tone") in TONES else "warm"
    if not sec.hit(f"advisor:{g.user['id']}", 40, 3600):
        return sec.err("rate_limited", 429)
    lang = g.user["lang"] if g.user["lang"] in ("fa", "en") else "fa"
    note = util.clean(d.get("note"), 300, multiline=True)
    followup = util.clean(d.get("followup"), 300, multiline=True)
    if ai.available():
        first = ASK[lang][kind] + (("\n" + ("توضیح من: " if lang == "fa" else "My note: ") + note) if note else "")
        sp = one("SELECT * FROM spaces WHERE id=?", (g.user["space_id"],))
        sysp = ai.with_about(SYSTEM[lang].format(tone=TONE[lang][tone], ctx=_ctx()), sp, lang)
        recent = _RECENT.setdefault((g.user["space_id"], kind), [])
        if recent and not followup:
            sysp += ("\n\nپیشنهادهای اخیرِ قبلی (تکرارشان نکن و چیز تازه بده):\n" if lang == "fa" else "\n\nRecent earlier suggestions (do not repeat them; give something new):\n") \
                + "\n".join("- " + r[:160].replace("\n", " ") for r in recent)
        if followup:
            hist = [("user", first)] + _history(d.get("history"))
            out = ai._generate(sysp, hist, followup, max_tokens=380)
        else:
            out = ai._generate(sysp, [], first, max_tokens=380)
        if out:
            if not followup:
                recent.append(out); del recent[:-3]
            return ok(text=out, source="ai", kind=kind)
    return ok(text=_curated(kind, lang), source="curated", kind=kind)


def _saved_row(r):
    return {"id": r["id"], "kind": r["kind"], "text": r["text"], "source": r["source"], "mine": r["author_id"] == g.user["id"], "created_at": r["created_at"]}


@bp.get("/advisor/saved")
@sec.in_space
def saved_list():
    rows = q("SELECT * FROM advisor_saved WHERE space_id=? ORDER BY id DESC LIMIT ?", (g.user["space_id"], MAX_SAVED))
    return ok(items=[_saved_row(r) for r in rows])


@bp.post("/advisor/saved")
@sec.in_space
def saved_add():
    d = body()
    text = util.clean(d.get("text"), 1200, multiline=True)
    if not text:
        return sec.err("bad_text", 400)
    kind = d.get("kind") if d.get("kind") in ASK["en"] else "date"
    source = "ai" if d.get("source") == "ai" else "curated"
    sid = g.user["space_id"]
    rid = run("INSERT INTO advisor_saved(space_id,author_id,kind,text,source,created_at) VALUES(?,?,?,?,?,?)",
              (sid, g.user["id"], kind, text, source, util.iso()))
    extra = q("SELECT id FROM advisor_saved WHERE space_id=? ORDER BY id DESC LIMIT -1 OFFSET ?", (sid, MAX_SAVED))
    if extra:
        run("DELETE FROM advisor_saved WHERE id IN (%s)" % ",".join("?" * len(extra)), tuple(r["id"] for r in extra))
    return ok(id=rid)


@bp.delete("/advisor/saved/<int:sid_>")
@sec.in_space
def saved_delete(sid_):
    r = one("SELECT * FROM advisor_saved WHERE id=? AND space_id=?", (sid_, g.user["space_id"]))
    if not r or r["author_id"] != g.user["id"]:
        return sec.err("not_found", 404)
    run("DELETE FROM advisor_saved WHERE id=?", (sid_,))
    return ok()
