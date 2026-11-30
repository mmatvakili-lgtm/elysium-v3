"""پت مشترک پیشرفته: ۶ گونه، ۴ نیاز زنده، رشد و سطح‌بندی، اکشن‌های تعاملی، مینی‌بازی، اکسسوری و تم اتاق."""

KINDS = ("dog", "cat", "rabbit", "bird", "fox", "panda")

# غذا: (هزینه امتیاز، سیری، شادی، XP)
FOODS = {
    "daily": (0, 28, 8, 8),
    "snack": (1, 15, 10, 6),
    "treat": (2, 22, 18, 12),
    "feast": (4, 48, 22, 20),
    "cake":  (6, 40, 45, 35),
}

# لباس و اتاق: (هزینه امتیاز، جایگاه)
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

# نرخ تغییر در ساعت
DECAY_FULLNESS = 2.4
DECAY_HAPPINESS = 1.9
DECAY_ENERGY = 1.6
DECAY_HYGIENE = 1.2
SLEEP_ENERGY_GAIN = 18.0
SLEEP_FULLNESS_DECAY = 1.0

# زمان انتظار بین اکشن‌ها (ثانیه)
COOLDOWNS = {"pet": 600, "play": 900, "bath": 1800, "game": 1800}

MAX_NAME = 24


def level_info(xp):
    """(سطح، مرحله‌ی رشد، XP فعلی در سطح، XP لازم برای سطح بعد)"""
    xp = max(0, int(xp or 0))
    lvl = 1
    need = 60
    rem = xp
    while rem >= need:
        rem -= need
        lvl += 1
        need = int(need * 1.28)
    stage = "baby" if lvl <= 2 else ("young" if lvl <= 5 else ("grown" if lvl <= 9 else "legend"))
    return lvl, stage, rem, need