"""محتوای سرگرمی ربات (گروه و چت خصوصی).

داده‌ها در fun_fa.py و fun_en.py هستند: DATA[نوع][دسته] = فهرست (نوع‌های بدون دسته مستقیم فهرست‌اند).
همه‌چیز ثابت و بدون هوش مصنوعی است تا رایگان و همیشه کار کند. «انتخاب روزانه» با seed (تاریخ) تعیین می‌شود.
برای افزودن مورد تازه فقط یک خط به فهرست مناسب در هر دو فایل اضافه کن (دسته‌ی تازه را در هر دو و در CAT_LABEL اینجا بنویس).
"""
import hashlib
import random
from collections import deque

from . import fun_en, fun_fa
from .fun_more import MORE_EN, MORE_FA


def _merge(base, extra):
    """محتوای تکمیلی را به فهرست‌ها اضافه می‌کند؛ موارد تکراری حذف می‌شوند"""
    for kind, val in extra.items():
        if isinstance(val, dict):
            for cat, lst in val.items():
                have = base[kind][cat]
                base[kind][cat] = list(have) + [x for x in lst if x not in have]
        else:
            have = base[kind]
            base[kind] = list(have) + [x for x in val if x not in have]


_merge(fun_fa.DATA, MORE_FA)
_merge(fun_en.DATA, MORE_EN)
DB = {"fa": fun_fa.DATA, "en": fun_en.DATA}

# نوع‌هایی که دسته‌بندی دارند → دسته‌ها (به ترتیب نمایش)
CATS = {kind: tuple(v) for kind, v in fun_fa.DATA.items() if isinstance(v, dict)}
KINDS = tuple(fun_fa.DATA)
CAT_LABEL = {
    "fa": {"love": "💞 عاشقانه", "deep": "🌊 عمیق", "funny": "😂 بامزه", "future": "🔮 آینده", "memory": "📸 خاطره", "friends": "👥 دوستانه",
           "adventure": "🏔 ماجراجویی", "life": "🏡 زندگی", "soft": "🌸 ملایم", "spicy": "🌶 تند", "romantic": "🌹 رمانتیک", "home": "🏠 خونگی",
           "out": "🌆 بیرون", "budget": "💸 کم‌خرج", "sweet": "🍯 شیرین", "miss": "🥺 دلتنگی", "morning": "☀️ صبح", "night": "🌙 شب",
           "compliment": "😍 تعریف", "couple": "💑 زوجی", "general": "🌍 عمومی", "iran": "🇮🇷 ایران", "science": "🔬 علم", "movies": "🎬 فیلم"},
    "en": {"love": "💞 Romantic", "deep": "🌊 Deep", "funny": "😂 Funny", "future": "🔮 Future", "memory": "📸 Memories", "friends": "👥 Friends",
           "adventure": "🏔 Adventure", "life": "🏡 Life", "soft": "🌸 Soft", "spicy": "🌶 Spicy", "romantic": "🌹 Romantic", "home": "🏠 At home",
           "out": "🌆 Out", "budget": "💸 Budget", "sweet": "🍯 Sweet", "miss": "🥺 Missing you", "morning": "☀️ Morning", "night": "🌙 Night",
           "compliment": "😍 Compliments", "couple": "💑 Couples", "general": "🌍 General", "iran": "🇮🇷 Iran", "science": "🔬 Science", "movies": "🎬 Movies"},
}


def items(kind, lang, cat=None):
    """فهرست مورد‌ها؛ cat نامعتبر/خالی → همه‌ی دسته‌ها"""
    data = DB.get(lang, fun_fa.DATA).get(kind) or fun_fa.DATA[kind]
    if isinstance(data, dict):
        if cat in data:
            return list(data[cat])
        return [x for v in data.values() for x in v]
    return list(data)


def _rng(seed):
    return random.Random(hashlib.sha256(str(seed).encode()).digest()) if seed is not None else random


_RECENT = {}


def pick(kind, lang, cat=None, seed=None):
    """یک مورد؛ با seed ثابت، همیشه همان مورد (برای «سؤال امروز»). بدون seed، موارد اخیر کمتر تکرار می‌شوند."""
    lst = items(kind, lang, cat)
    if seed is not None:
        return _rng(seed).choice(lst)
    recent = _RECENT.setdefault((lang, kind, cat), deque(maxlen=max(1, min(15, len(lst) // 3))))
    pool = [x for x in lst if x not in recent] or lst
    choice = random.choice(pool)
    recent.append(choice)
    return choice


def pick_index(kind, lang, cat=None):
    """(اندیس در فهرست کامل، مورد) برای انواعی که باید دوباره بازیابی شوند (چیستان با دکمه‌ی جواب)"""
    lst = items(kind, lang, cat)
    i = random.randrange(len(lst))
    return i, lst[i]


def _rng(seed):
    return random.Random(hashlib.sha256(str(seed).encode()).digest()) if seed is not None else random


_RECENT = {}


def pick(kind, lang, cat=None, seed=None):
    """یک مورد؛ با seed ثابت، همیشه همان مورد (برای «سؤال امروز»). بدون seed، موارد اخیر کمتر تکرار می‌شوند."""
    lst = items(kind, lang, cat)
    if seed is not None:
        return _rng(seed).choice(lst)
    recent = _RECENT.setdefault((lang, kind, cat), deque(maxlen=max(1, min(15, len(lst) // 3))))
    pool = [x for x in lst if x not in recent] or lst
    choice = random.choice(pool)
    recent.append(choice)
    return choice


def pick_index(kind, lang, cat=None):
    """(اندیس در فهرست کامل، مورد) برای انواعی که باید دوباره بازیابی شوند (چیستان با دکمه‌ی جواب)"""
    lst = items(kind, lang, cat)
    i = random.randrange(len(lst))
    return i, lst[i]


METER = {   # آستانه‌ی بالا → جمله
    "fa": [(95, "تقریباً کامل! کهکشان خودتون رو ساختید. 🌌"), (80, "عاشقانه‌ست؛ امروز هر کاری کنید عالی می‌شه. 💞"),
           (60, "حال خوبیه؛ یه قهوه‌ی دونفره ببرتش بالاتر. ☕"), (40, "نیمه‌روشن؛ یه پیام کوچیک همه‌چیز رو عوض می‌کنه. 🌤"),
           (0, "امروز یه بغل طولانی لازم دارید. 🫂")],
    "en": [(95, "Nearly perfect! You've built your own galaxy. 🌌"), (80, "Lovely; whatever you do today will turn out great. 💞"),
           (60, "A good vibe; a coffee for two would lift it higher. ☕"), (40, "Half-lit; one small message can change everything. 🌤"),
           (0, "Today calls for a long hug. 🫂")],
}


def _rng(seed):
    return random.Random(hashlib.sha256(str(seed).encode()).digest()) if seed is not None else random
