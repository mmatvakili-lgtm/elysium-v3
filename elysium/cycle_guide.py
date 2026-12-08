"""راهنمای رفتار برای همراه: از حال امروزِ طرف مقابل (فقط آنچه خودش به اشتراک گذاشته) یک گزارش و پیشنهاد می‌سازد.

دو لایه:
  1) تحلیل محلی (همیشه): هر علامت به «نیازها» وزن می‌دهد، بعد ترکیب‌ها (مثلاً گرفتگی + کمردرد + خونریزی زیاد + خستگی) به‌عنوان یک
     «الگو» جدا تحلیل می‌شود و نیازها را تقویت یا اصلاح می‌کند؛ نه صرفاً چند شرطِ ساده. خروجی هم اگر هوش مصنوعی در دسترس نباشد کامل است.
  2) هوش مصنوعی (اگر کلید Gemini تنظیم باشد): همان تحلیل محلی را به‌عنوان تکیه‌گاه می‌گیرد و پاسخ دقیق‌تر و شخصی‌تر می‌نویسد.
     فقط کدهای بی‌نام (فاز، روز، حال، انرژی، درد، خونریزی، علائم) فرستاده می‌شود؛ نه نام، نه یادداشت. خروجی اعتبارسنجی می‌شود
     و اگر خراب بود یا هوش مصنوعی در دسترس نبود، تحلیل محلی جایش را می‌گیرد.
"""
import json
import re

from . import ai

# ------------------------------------------------------------------ نیازها: (کار، پرهیز، چیزی که می‌شود گرفت، جمله‌ی پیشنهادی) هرکدام (فارسی، انگلیسی)
NEEDS = {
    "heat": (("کیسه‌ی آب گرم یا یه پتوی گرم کنار شکم و کمرش بذار", "Put a warm water bottle or a warm blanket by their belly and back"),
             ("بهش نگو «تحمل کن» یا «اینکه چیزی نیست»", "Don't say “just bear it” or “it's nothing”"),
             ("کیسه‌ی آب گرم", "a warm water bottle"), ("برات یه کیسه‌ی آب گرم بیارم؟", "Shall I bring you a warm water bottle?")),
    "massage": (("یه ماساژ ملایم روی کمر یا یه بالش زیر کمرش بذار", "Give a gentle back rub or put a pillow behind their back"), None, None, None),
    "rest": (("بذار استراحت کنه و برنامه‌ی سنگین رو عقب بنداز", "Let them rest and postpone anything heavy"),
             ("بهش فشار نیار برای بیرون رفتن یا کار اضافه", "Don't push for going out or extra tasks"), None,
             ("امروز استراحت کن، بقیه‌ش با من", "Rest today, I've got the rest")),
    "chores": (("کارهای خونه و خرید رو تو بردار", "Take over the chores and errands"), None, None, ("کارها رو من انجام می‌دم", "I'll take care of the chores")),
    "quiet": (("محیط رو آروم و کم‌نور کن و سر و صدا نکن", "Keep it quiet and dim, avoid noise"),
              ("صدای بلند، نور تند و بحث‌های طولانی نه", "No loud sounds, harsh light or long debates"), None, None),
    "hydrate": (("یه لیوان آب یا دم‌نوش گرم بهش بده", "Offer a glass of water or a warm herbal tea"), None, ("آب یا دم‌نوش گرم", "water or a warm herbal tea"), None),
    "light": (("غذای سبک و کم‌نمک؛ چای زنجبیل یا نعناع", "Light, low-salt food; ginger or mint tea"),
              ("غذای چرب، تند و خیلی شور نه", "Nothing greasy, spicy or very salty"), ("چای زنجبیل یا نعناع و بیسکویت ساده", "ginger or mint tea and plain biscuits"), None),
    "sweet": (("خوراکی مورد علاقه‌ش یا یه چیز شیرین براش بگیر", "Get their favorite treat or something sweet"), None,
              ("شکلات یا خوراکی مورد علاقه‌ش", "chocolate or their favorite snack"), ("هوس چی کردی؟ برات می‌گیرم", "What are you craving? I'll get it")),
    "iron": (("یه غذای مقوی و آهن‌دار بگیر یا بپز (مثل عدسی، گوشت قرمز، جگر، سبزی‌های تیره)", "Get or cook a nourishing iron-rich meal (lentils, red meat, liver, dark greens)"),
             ("بدون صبحانه و بدون غذا ولش نکن", "Don't let them skip meals"),
             ("غذای مقوی آهن‌دار و یه نوشیدنی شیرین گرم", "an iron-rich meal and a sweet warm drink"), ("بیا یه چیز مقوی بخوریم", "Let's eat something nourishing")),
    "hug": (("بغلش کن و کنارش باش؛ نیازی نیست چیزی درست کنی", "Hold them and stay close; you don't need to fix anything"), None, None,
            ("بغلم بیا، من اینجام", "Come here, I'm with you")),
    "listen": (("گوش بده، راه‌حل نده و نصیحت نکن", "Just listen, don't offer solutions or advice"),
               ("وسط حرفش نپر و مقایسه نکن", "Don't interrupt or compare"), None, ("هر چی تو دلته بگو، من گوش می‌دم", "Tell me anything, I'm listening")),
    "space": (("بهش فضا بده و شخصی نگیر", "Give them space and don't take it personally"),
              ("با زودرنجی‌ش بحث نکن و دنبال منطق نگرد", "Don't argue with the irritability or look for logic"), None,
              ("هر وقت خواستی من هستم", "I'm here whenever you want")),
    "soft_words": (("نرم و با ملایمت حرف بزن", "Speak softly and gently"),
                   ("شوخی تیز و کنایه نه", "No sharp jokes or sarcasm"), None, ("دوستت دارم، همین‌طور که هستی", "I love you just as you are")),
    "sleep": (("شب رو آروم کن: بدون موبایل، یه نوشیدنی گرم و موزیک ملایم", "Make the evening calm: no phones, a warm drink and soft music"), None, None, None),
    "sit": (("همین‌جا بنشونش، آروم بلند شه و تنهاش نذار", "Have them sit down, stand up slowly and don't leave them alone"), None, ("چیز شیرین و آب", "something sweet and water"), None),
    "softtouch": (("بغل و لمس رو ملایم نگه دار", "Keep hugs and touch gentle"), ("بغل محکم و فشار روی سینه نه", "No tight hugs or pressure on the chest"), None, None),
    "reassure": (("بهش اطمینان بده که کنارشی و همه‌چی درسته", "Reassure them that you're there and it's okay"),
                 ("به ظاهر یا پوستش گیر نده", "Don't comment on their looks or skin"), None, ("تو برام همیشه قشنگی", "You're always beautiful to me")),
}

# ------------------------------------------------------------------ وزن علائم روی نیازها
SYM = {
    "cramps": {"heat": 3, "rest": 2, "massage": 1}, "backache": {"heat": 2, "massage": 3, "rest": 1}, "headache": {"quiet": 3, "hydrate": 2, "rest": 1},
    "bloating": {"light": 3, "hydrate": 1, "heat": 1}, "tender": {"softtouch": 3}, "acne": {"reassure": 2}, "nausea": {"light": 3, "hydrate": 1, "sit": 1},
    "fatigue": {"rest": 3, "chores": 3}, "cravings": {"sweet": 3}, "insomnia": {"sleep": 3, "quiet": 1, "rest": 1}, "anxious": {"listen": 2, "reassure": 2, "hug": 2},
    "irritable": {"space": 3, "soft_words": 1}, "sad": {"hug": 3, "listen": 2, "reassure": 1}, "sensitive": {"soft_words": 3, "reassure": 1},
    "spotting": {"reassure": 1, "rest": 1}, "sleepy": {"rest": 2, "chores": 1}, "dizzy": {"sit": 3, "sweet": 2, "hydrate": 2, "iron": 1},
}

# ------------------------------------------------------------------ الگوها: ترکیب چند نشانه که معنایی جدا از تک‌تکشان دارد
# هر الگو: (شرط, تقویت نیازها, تیتر, «حالش چطوره»)
def _has(s, *k):
    return all(x in s["syms"] for x in k)


def _any(s, *k):
    return sum(1 for x in k if x in s["syms"])


PATTERNS = {
    "colic": (lambda s: (_has(s, "cramps") and (_has(s, "backache") or s["pain"] >= 3)) or s["pain"] >= 4,
              {"heat": 4, "rest": 3, "massage": 2, "chores": 2},
              ("درد پریودش جدیه", "Their period pain is real today"),
              ("بدنش درگیره و حوصله‌ی زیادی نداره؛ درد باعث می‌شه زودرنج‌تر و خسته‌تر هم باشه", "Their body is struggling; pain can make them more irritable and tired too")),
    "low_iron": (lambda s: s["flow"] >= 3 and (_any(s, "fatigue", "dizzy", "sleepy") >= 1 or s["energy"] in (1, 2)),
                 {"iron": 5, "rest": 3, "sit": 1, "chores": 2},
                 ("خونریزی زیاده و بدنش بی‌رمقه", "Heavy bleeding and low energy"),
                 ("با خونریزی زیاد بدن آهن و انرژی از دست می‌ده؛ ضعف و سرگیجه‌ش جدیه و باید کامل بهش برسی", "Heavy bleeding drains iron and energy; the weakness and dizziness are real and deserve full care")),
    "pms_emotional": (lambda s: s["phase"] == "pms" and _any(s, "irritable", "sad", "sensitive", "anxious") >= 2,
                      {"soft_words": 3, "listen": 2, "space": 1, "reassure": 2},
                      ("موج احساسی قبل از پریود", "A pre-period emotional wave"),
                      ("هورمون‌ها احساساتش رو شدید می‌کنن؛ چیزی که می‌گه یا حس می‌کنه واقعیه ولی بزرگ‌تر از معمول دیده می‌شه", "Hormones are amplifying their feelings; what they feel is real but looks bigger than usual")),
    "pms_physical": (lambda s: s["phase"] == "pms" and _has(s, "bloating") and _any(s, "tender", "cravings", "acne") >= 1,
                     {"light": 2, "softtouch": 2, "sweet": 2, "reassure": 1},
                     ("نشانه‌های جسمی قبل از پریود", "Physical pre-period signs"),
                     ("نفخ و حساسیت بدنش اذیتش می‌کنه و ممکنه از ظاهرش ناراضی باشه", "Bloating and tenderness bother them, and they may feel unhappy with how they look")),
    "migraine": (lambda s: _has(s, "headache") and _any(s, "nausea", "sensitive", "dizzy") >= 1,
                 {"quiet": 4, "hydrate": 2, "light": 1, "rest": 2},
                 ("سردرد شدید با حالت تهوع یا حساسیت", "Headache with nausea or sensitivity"),
                 ("سردرد همراه حالت تهوع یا حساسیت به نور و صدا معمولاً فقط با آرامش و تاریکی بهتر می‌شه", "A headache with nausea or light/sound sensitivity mostly eases with calm and darkness")),
    "burnout": (lambda s: _has(s, "insomnia") and _any(s, "anxious", "fatigue") >= 2,
                {"sleep": 3, "rest": 3, "listen": 2, "chores": 2},
                ("بی‌خوابی و اضطراب، خسته‌ی ذهنی", "Sleepless and anxious, mentally drained"),
                ("بی‌خوابی اضطرابش رو بیشتر می‌کنه و اضطراب خوابش رو؛ ذهنش خسته‌ست", "Poor sleep fuels anxiety and anxiety fuels poor sleep; their mind is exhausted")),
    "low_mood": (lambda s: s["mood"] in (1, 2) and (s["energy"] in (1, 2) or _any(s, "sad", "fatigue", "sleepy") >= 1),
                 {"hug": 3, "listen": 2, "chores": 2, "reassure": 2},
                 ("امروز دلش گرفته و انرژی نداره", "Feeling low with no energy today"),
                 ("حال و انرژیش هر دو پایینه؛ بیشتر از راه‌حل، حضور تو و کم کردن بارش کمک می‌کنه", "Mood and energy are both low; your presence and lightening their load help more than solutions")),
    "sugar_dip": (lambda s: _has(s, "dizzy") and _any(s, "cravings", "fatigue", "nausea") >= 1,
                  {"sweet": 3, "sit": 3, "hydrate": 2},
                  ("سرگیجه با ضعف", "Dizziness with weakness"),
                  ("افت قند یا کم‌آبی ممکنه پشت این ضعف باشه؛ اول بنشونش و چیزی بده بخوره", "Low sugar or dehydration may be behind this; sit them down and offer something to eat first")),
    "mixed_signals": (lambda s: _has(s, "irritable") and _any(s, "sad", "anxious") >= 1,
                      {"space": -2, "hug": -1, "listen": 1, "soft_words": 3},
                      ("هم دلش نزدیکی می‌خواد هم فضا", "They need closeness and space at once"),
                      ("خودش هم دقیق نمی‌دونه چی می‌خواد؛ کنارش باش ولی بدون فشار و سؤال زیاد", "They may not know exactly what they need; stay near without pressure or too many questions")),
}

WATCH = (("اگه درد شدید و غیرعادیه یا ضعف و سرگیجه ادامه پیدا کرد، با ملایمت پیشنهاد بده با پزشک مشورت کنه", "If the pain is severe and unusual, or the weakness and dizziness persist, gently suggest checking with a doctor"))
GENERIC = {
    "calm": (("امروز حالش خوبه؛ فقط کنارش باش 💗", "They're doing well today; just stay close 💗"),
             ("بدون نشانه‌ی خاصی؛ یه پیام یا خوراکی کوچیک دلش رو گرم می‌کنه", "No special signs; a small message or treat will warm their heart")),
    "gentle": (("امروز کمی ملایمت لازم داره 🌸", "They need some gentleness today 🌸"), None),
    "care": (("امروز بیشتر از همیشه به مراقبتت نیاز داره 🤍", "They need your care more than usual today 🤍"), None),
    "watch": (("امروز مراقبت جدی لازمه 🚨", "They need serious care today 🚨"), None),
}
PHASE_NEEDS = {"period": {"heat": 1, "rest": 1}, "pms": {"soft_words": 1, "sweet": 1, "reassure": 1}, "bright": {}, "calm": {}}
FEEL = {
    "heat": ("بدنش درد یا گرفتگی داره", "Their body is aching or cramping"), "quiet": ("سرش درد می‌کنه و آرامش می‌خواد", "Their head hurts and they want calm"),
    "rest": ("خسته‌ست و انرژیش کمه", "They are tired and low on energy"), "hug": ("دلش گرفته و نیاز به حضور تو داره", "They're feeling down and need your presence"),
    "listen": ("می‌خواد حرف بزنه و شنیده بشه", "They want to talk and be heard"), "space": ("زودرنجه و فضا می‌خواد", "They're irritable and need room"),
    "light": ("معده‌ش ناراحته", "Their stomach is unsettled"), "sweet": ("هوس چیزی شیرین کرده", "They're craving something sweet"),
    "soft_words": ("احساساتش حساسه", "Their feelings are tender"), "sleep": ("خواب خوبی نداشته", "They haven't been sleeping well"),
    "sit": ("سرگیجه و ضعف داره", "They feel dizzy and weak"), "iron": ("بدنش بی‌رمقه", "Their body feels drained"),
}


def _t(pair, lang):
    return pair[0] if lang == "fa" else pair[1]


def snapshot(state, today_log, share_level):
    """ورودی‌ی تحلیل از آنچه همراه اجازه‌ی دیدنش را داده. state = partner_state (period|bright|calm|pms)"""
    snap = {"phase": state, "period_day": None, "mood": 0, "energy": 0, "pain": 0, "flow": 0, "syms": []}
    if today_log and share_level >= 2:
        snap.update(mood=today_log.get("mood") or 0, energy=today_log.get("energy") or 0, pain=today_log.get("pain") or 0,
                    flow=today_log.get("flow") or 0, syms=list(today_log.get("symptoms") or []))
    return snap


def analyze(s):
    """امتیاز نیازها + الگوهای فعال + سطح مراقبت"""
    sc = {}

    def add(k, w):
        sc[k] = sc.get(k, 0) + w
    for sym in s["syms"]:
        for k, w in SYM.get(sym, {}).items():
            add(k, w)
    if s["pain"] >= 2:
        add("heat", s["pain"]); add("rest", 1)
    if s["flow"] >= 2:
        add("iron", s["flow"] - 1); add("rest", 1)
    if s["mood"] in (1, 2):
        add("hug", 3 - (s["mood"] - 1)); add("listen", 1)
    if s["energy"] in (1, 2):
        add("rest", 3 - (s["energy"] - 1)); add("chores", 2)
    for k, w in PHASE_NEEDS.get(s["phase"], {}).items():
        add(k, w)
    hit = [n for n, p in PATTERNS.items() if p[0](s)]
    for n in hit:
        for k, w in PATTERNS[n][1].items():
            add(k, w)
    sc = {k: v for k, v in sc.items() if v > 0}
    red = s["pain"] >= 5 or (s["flow"] >= 3 and _has(s, "dizzy") and _any(s, "fatigue", "nausea") >= 1) or (s["pain"] >= 4 and _has(s, "spotting") and s["phase"] != "period")
    load = sum(sc.values()) + 4 * len(hit)
    level = "watch" if red else "care" if (s["pain"] >= 4 or s["mood"] == 1 or len(hit) >= 2 or load >= 18) else "gentle" if (s["syms"] or s["mood"] in (1, 2) or s["pain"] >= 2 or s["flow"] >= 2 or s["phase"] in ("period", "pms")) else "calm"
    return sc, hit, level


def local(s, lang="fa"):
    sc, hit, level = analyze(s)
    lang = "en" if lang == "en" else "fa"
    ranked = [k for k, _ in sorted(sc.items(), key=lambda kv: -kv[1])]
    if "space" in ranked[:4] and ("hug" in ranked[:4] or "listen" in ranked[:4]) and "mixed_signals" not in hit:   # نیاز به فاصله و نزدیکی هم‌زمان
        hit.append("mixed_signals"); sc["space"] -= 2; ranked = [k for k, _ in sorted(sc.items(), key=lambda kv: -kv[1])]
    do = [_t(NEEDS[k][0], lang) for k in ranked[:4]]
    avoid = [_t(NEEDS[k][1], lang) for k in ranked[:5] if NEEDS[k][1]][:3]
    bring = [_t(NEEDS[k][2], lang) for k in ranked[:6] if NEEDS[k][2]][:3]
    say = [_t(NEEDS[k][3], lang) for k in ranked[:6] if NEEDS[k][3]][:2]
    if hit:
        head, feel = (_t(PATTERNS[hit[0]][2], lang), _t(PATTERNS[hit[0]][3], lang))
    else:
        g = GENERIC[level]
        head = _t(g[0], lang)
        feel = _t(g[1], lang) if g[1] else (_t(FEEL[ranked[0]], lang) if ranked and ranked[0] in FEEL else "")
    if hit and len(hit) > 1:
        feel += " · " + _t(PATTERNS[hit[1]][2], lang)
    if not do:
        do = [_t(("فقط کنارش باش و بپرس چی کمکش می‌کنه", "Just be there and ask what would help"), lang)]
    if not say:
        say = [_t(("دوستت دارم؛ هر چی لازم داشتی بگو", "I love you; tell me whatever you need"), lang)]
    return {"level": level, "headline": head, "feel": feel, "do": do, "avoid": avoid, "bring": bring, "say": say,
            "watch": _t(WATCH, lang) if level == "watch" else "", "patterns": hit, "source": "local"}


# ------------------------------------------------------------------ هوش مصنوعی (اختیاری، با اتکا به تحلیل محلی)
_SYS = {
    "fa": ("تو مشاور مهربان و دقیقِ رابطه هستی. همراهِ یک نفر که پریود/چرخه‌ی ماهانه دارد می‌خواهد بداند امروز چطور رفتار کند. "
           "فقط بر اساس داده‌ی ورودی (فاز، روز، حال ۱ تا ۵، انرژی ۱ تا ۵، درد ۰ تا ۵، خونریزی ۰ تا ۳، علائم) و «تحلیل اولیه» پاسخ بده؛ ترکیبِ علائم را با هم تحلیل کن، نه تک‌تک. "
           "گرم، عملی و مشخص بنویس، کوتاه (هر مورد حداکثر یک جمله). تشخیص پزشکی نده، دارو و دوز پیشنهاد نکن؛ فقط در نشانه‌های هشدار با ملایمت پیشنهاد مراجعه به پزشک بده. "
           "نام، ضمیر مذکر/مؤنث و حدس درباره‌ی چیزی خارج از ورودی ننویس؛ به او با «او» اشاره کن. "
           "فقط یک JSON معتبر برگردان با این کلیدها: level (calm|gentle|care|watch)، headline (عنوان کوتاه)، feel (یک تا دو جمله: الان چه حالی دارد)، "
           "do (۳ تا ۴ کار مشخص)، avoid (۲ تا ۳ پرهیز)، bring (۰ تا ۳ چیزی که می‌شود برایش گرفت، مثل خوراکی یا وسیله)، say (۱ تا ۲ جمله‌ی نمونه که همراه بگوید)، watch (رشته؛ خالی اگر هشدار نیست). همه‌ی متن‌ها به فارسی."),
    "en": ("You are a warm, precise relationship coach. The partner of someone with a menstrual cycle wants to know how to behave today. "
           "Answer only from the input data (phase, day, mood 1-5, energy 1-5, pain 0-5, flow 0-3, symptoms) and the draft analysis; analyse the symptoms together as a combination, not one by one. "
           "Be warm, practical and specific, short (one sentence per item). Give no medical diagnosis, no drugs or doses; only for warning signs gently suggest seeing a doctor. "
           "Do not write names or gendered pronouns or guess beyond the input; use “they”. "
           "Return only valid JSON with keys: level (calm|gentle|care|watch), headline (short), feel (1-2 sentences: how they feel now), do (3-4 concrete actions), avoid (2-3 things to avoid), "
           "bring (0-3 things to get them such as food or items), say (1-2 sample sentences the partner can say), watch (string; empty when no warning). All text in English."),
}
_BAD = re.compile(r"https?://|www\.|\b\d+\s?(mg|ml|mcg)\b|میلی‌?گرم|قرص|<[a-z]", re.I)


def _clean(v, n=170):
    v = re.sub(r"\s+", " ", str(v or "")).strip()
    return v[:n] if v and not _BAD.search(v) else ""


def _items(v, lo, hi):
    out = [x for x in (_clean(i) for i in (v if isinstance(v, list) else [])) if x][:hi]
    return out if len(out) >= lo else None


def _parse(raw, base):
    m = re.search(r"\{.*\}", raw or "", re.S)
    if not m:
        return None
    try:
        d = json.loads(m.group(0))
    except ValueError:
        return None
    do, avoid, say = _items(d.get("do"), 2, 4), _items(d.get("avoid"), 1, 3), _items(d.get("say"), 1, 2)
    head, feel = _clean(d.get("headline"), 90), _clean(d.get("feel"), 260)
    level = d.get("level") if d.get("level") in ("calm", "gentle", "care", "watch") else None
    if not (do and avoid and say and head and feel and level):
        return None
    # سطح هشدار را از تحلیل محلی پایین‌تر نمی‌آوریم (محافظه‌کارانه)
    order = ("calm", "gentle", "care", "watch")
    if order.index(level) < order.index(base["level"]):
        level = base["level"]
    return {"level": level, "headline": head, "feel": feel, "do": do, "avoid": avoid, "bring": _items(d.get("bring"), 0, 3) or [], "say": say,
            "watch": _clean(d.get("watch"), 200) or (base["watch"] if level == "watch" else ""), "patterns": base["patterns"], "source": "ai"}


def guide(s, lang="fa", use_ai=True):
    """گزارش نهایی: AI اگر در دسترس و معتبر بود، وگرنه تحلیل محلی"""
    lang = "en" if lang == "en" else "fa"
    base = local(s, lang)
    if not use_ai or not ai.available():
        return base
    key = "cyg:" + lang + ":" + json.dumps(s, sort_keys=True)

    def make():
        prompt = json.dumps({"input": s, "draft_analysis": {"level": base["level"], "patterns": base["patterns"], "headline": base["headline"], "do": base["do"]}}, ensure_ascii=False)
        return _parse(ai._generate(_SYS[lang], [], prompt, max_tokens=700, temperature=0.4), base)
    return ai.cached(key, 6 * 3600, make) or base
