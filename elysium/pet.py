"""پت مشترک پیشرفته: ۶ گونه، ۴ نیاز به‌هم‌پیوسته، رشد منطقی و تدریجی، بونوس مراقبت و اتاق‌های دکوردار."""

KINDS = ("dog", "cat", "rabbit", "bird", "fox", "panda")

# غذا: (هزینه امتیاز، سیری، شادی، انرژی، XP پایه)
FOODS = {
    "daily": (0, 26, 8, 8, 12),
    "snack": (1, 16, 12, 6, 8),
    "treat": (2, 24, 20, 10, 15),
    "feast": (4, 48, 24, 18, 25),
    "cake":  (6, 40, 48, 15, 40),
}

# لباس و تم اتاق: (هزینه امتیاز، جایگاه)
ITEMS = {
    "bow": (3, "head"),
    "flower": (3, "head"),
    "hat": (5, "head"),
    "headphones": (6, "head"),
    "crown": (12, "head"),
    "glasses": (4, "face"),
    "scarf": (5, "neck"),
    "cape": (10, "neck"),
    "room_cozy": (0, "room"),
    "room_garden": (6, "room"),
    "room_beach": (8, "room"),
    "room_space": (10, "room"),
}

FREE_ITEMS = ("room_cozy",)
ACTIONS = ("pet", "play", "bath", "sleep")

# نرخ تغییر در ساعت (کاملاً متعادل و واقعی)
DECAY_FULLNESS = 2.0
DECAY_HAPPINESS = 1.6
DECAY_ENERGY = 1.5
DECAY_HYGIENE = 1.2
SLEEP_ENERGY_GAIN = 20.0      # هر ساعت خواب = +۲۰٪ انرژی (از ۰ تا ۱۰۰ حدود ۵ ساعت)
SLEEP_FULLNESS_DECAY = 0.7

# زمان انتظار بین اکشن‌ها (ثانیه) تا رشد تدریجی و واقعی باشد
COOLDOWNS = {"pet": 1200, "play": 2700, "bath": 3600, "game": 2700}

MAX_NAME = 24


def xp_for_level(lvl):
    """XP لازم برای عبور از سطح lvl به lvl+1 (شروع از ۲۵۰ و رشد تدریجی)"""
    return 250 + (lvl - 1) * 180 + (lvl - 1) ** 2 * 45


def level_info(xp):
    """(سطح، مرحله‌ی رشد، XP فعلی در سطح، XP لازم برای سطح بعد)"""
    xp = max(0, int(xp or 0))
    lvl = 1
    rem = xp
    need = xp_for_level(lvl)
    while rem >= need:
        rem -= need
        lvl += 1
        need = xp_for_level(lvl)
    stage = "baby" if lvl <= 3 else ("young" if lvl <= 7 else ("grown" if lvl <= 12 else "legend"))
    return lvl, stage, rem, need


def care_multiplier(st):
    """اگر هر ۴ نیاز بالای ۷۰٪ باشد: ۱.۲۵ برابر XP؛ اگر خیلی گرسنه یا کثیف باشد: نصف XP"""
    if st["fullness"] >= 70 and st["happiness"] >= 70 and st["energy"] >= 70 and st["hygiene"] >= 70:
        return 1.25
    if st["fullness"] < 20 or st["hygiene"] < 20:
        return 0.5
    return 1.0
