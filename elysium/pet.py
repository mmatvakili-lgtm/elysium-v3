"""پت مشترک پیشرفته: ۶ گونه با رشد واقعی ۴مرحله‌ای، نیازهای به‌هم‌پیوسته، بونوس مراقبت و اتاق‌های دکوردار."""

KINDS = ("dog", "cat", "rabbit", "bird", "fox", "panda")

# غذاها: (هزینه امتیاز، سیری، شادی، انرژی، XP پایه)
# نام و ظاهر هر غذا در فرانت بر اساس مرحله‌ی رشد تغییر می‌کند (نوزاد: شیشه‌شیر و پوره ← کودک: غذای نرم ← بالغ: وعده کامل)
FOODS = {
    "daily":    (0, 24, 8,  8,  12),
    "snack":    (1, 16, 12, 6,  8),
    "treat":    (2, 24, 20, 10, 14),
    "feast":    (4, 44, 24, 16, 22),
    "cake":     (6, 38, 46, 14, 36),
    # منوی متنوع پس از مرحله‌ی نوزادی
    "sandwich": (2, 32, 16, 10, 16),
    "pizza":    (3, 40, 26, 12, 20),
    "burger":   (3, 42, 22, 14, 20),
    "fries":    (2, 22, 24, 8,  13),
    "icecream": (2, 14, 34, 8,  15),
    "donut":    (2, 16, 30, 8,  14),
}

# دسته‌بندی و کمترین مرحله‌ی رشدِ هر غذا (نوزاد فقط غذاهای نرم می‌خورد)
FOOD_META = {
    "daily":    ("main", "baby"),
    "feast":    ("main", "baby"),
    "sandwich": ("main", "young"),
    "pizza":    ("main", "young"),
    "burger":   ("main", "young"),
    "snack":    ("dessert", "baby"),
    "treat":    ("dessert", "baby"),
    "cake":     ("dessert", "baby"),
    "fries":    ("dessert", "young"),
    "icecream": ("dessert", "young"),
    "donut":    ("dessert", "young"),
}

# لباس و تم اتاق: (هزینه امتیاز، جایگاه)
ITEMS = {
    "bow": (3, "head"),
    "flower": (3, "head"),
    "hat": (5, "head"),
    "cap": (5, "head"),
    "headphones": (6, "head"),
    "crown": (12, "head"),
    "glasses": (4, "face"),
    "scarf": (5, "neck"),
    "cape": (10, "neck"),
    "bowtie": (4, "neck"),
    "halo": (9, "head"),
    "wizard": (8, "head"),
    "tshirt": (6, "body"),
    "hoodie": (9, "body"),
    "dress": (9, "body"),
    "sweater": (8, "body"),
    "overalls": (8, "body"),
    "room_cozy": (0, "room"),
    "room_garden": (6, "room"),
    "room_beach": (8, "room"),
    "room_space": (10, "room"),
    "room_winter": (9, "room"),
    "room_library": (10, "room"),
}

FREE_ITEMS = ("room_cozy",)

# ماموریت‌های روزانه‌ی پت: (پاداش امتیاز، پاداش XP) — هر ماموریت برای هر دو نفر یک بار در روز
DAILY = {"feed": (2, 12), "play": (2, 12), "care": (1, 10), "duo": (4, 30), "stars": (3, 20)}
STARS_TARGET = 20              # چالش دو نفره: مجموع امتیاز ستاره‌چینی هر دو نفر در یک روز
WEEK_NEED, WEEK_REWARD = 5, (10, 60)   # چالش هفته: ۵ روز که هر دو نفر مراقب پت بوده‌اند → (امتیاز، XP)
COOK_PER_DAY = 3
CARE_ACTS = ("feed", "pet", "play", "bath", "game", "seek", "cook", "ball", "pen", "jump", "memo", "fish")
SPORTS = {"ball": (60, (12, 24, 36)), "pen": (45, (8, 16, 24)), "jump": (70, (10, 20, 35)), "memo": (40, (14, 26, 38)), "fish": (40, (8, 16, 26))}   # بازی → (سقف امتیاز، آستانه‌ی ۱/۲/۳ ستاره)
SPORT_REWARDED, SPORT_STAR_PTS, SPORT_RECORD_PTS = 5, (0, 1, 2, 4), 5
# ── دکور هر محیط: id → (قیمت، محیط، ناحیه، رنگ‌های قابل خرید) ──
# ناحیه: wall = فقط روی دیوار، floor = فقط روی زمین، air = معلق (کهکشان/آسمان)، surface = فرش/پتو/حوله‌ی ثابتِ زمین
# رنگ‌ها: رنگ اول همیشه «پیش‌فرض» و رایگان است؛ بقیه جدا جدا خریده می‌شوند
PAL = ("rose", "blue", "green", "purple", "gold", "red", "teal", "orange", "black", "white")
ROOMS = ("room_cozy", "room_garden", "room_beach", "room_space", "room_winter", "room_library")
INDOOR = ("room_cozy", "room_winter", "room_library")          # فضای بسته: باران و برف فقط پشت پنجره
ZONE_Y = {"wall": (0.10, 0.46), "floor": (0.76, 0.95), "air": (0.10, 0.66), "surface": (0.84, 0.84), "free": (0.14, 0.95)}
_FR, _LA, _CH = ("gold", "black", "white", "rose"), ("gold", "red", "teal"), ("red", "blue", "green", "purple", "gold")
_RUG = ("rose", "blue", "green", "purple", "gold", "teal")
DECOR_DEF = {
    # اتاق دنج
    "rug": (0, "room_cozy", "surface", _RUG), "plant": (3, "room_cozy", "free", ()), "frame": (4, "room_cozy", "wall", _FR),
    "lamp": (5, "room_cozy", "free", _LA), "toybox": (6, "room_cozy", "floor", ("red", "blue", "green", "purple")),
    "aquarium": (10, "room_cozy", "floor", ()), "beanbag": (5, "room_cozy", "floor", ("rose", "blue", "green", "purple", "orange")),
    # باغچه
    "g_basket": (5, "room_garden", "floor", ()), "g_flowers": (3, "room_garden", "floor", ()), "g_bench": (6, "room_garden", "floor", ("red", "blue", "green", "teal")),
    "g_bird": (4, "room_garden", "air", ()), "g_blanket": (4, "room_garden", "surface", ("rose", "blue", "red", "green", "gold")),
    # ساحل
    "b_umbrella": (6, "room_beach", "floor", ("rose", "blue", "red", "teal", "gold")), "b_boat": (7, "room_beach", "floor", ()),
    "b_castle": (4, "room_beach", "floor", ()), "b_ball": (3, "room_beach", "floor", ("rose", "blue", "red", "teal", "gold")),
    "b_towel": (3, "room_beach", "surface", ("rose", "blue", "red", "teal", "gold")), "b_bucket": (3, "room_beach", "floor", ()),
    # کهکشان
    "s_rocket": (8, "room_space", "air", ()), "s_ufo": (7, "room_space", "air", ()), "s_sat": (6, "room_space", "air", ()),
    "s_planet": (5, "room_space", "air", ("rose", "blue", "green", "orange")), "s_comet": (4, "room_space", "air", ()),
    "s_moon": (5, "room_space", "air", ()), "s_earth": (6, "room_space", "air", ()),
    "s_flag": (3, "room_space", "floor", ("red", "blue", "green")),
    # کلبه‌ی زمستانی
    "w_rug": (0, "room_winter", "surface", _RUG), "w_tree": (8, "room_winter", "floor", ()), "w_wreath": (4, "room_winter", "wall", ()),
    "w_stock": (4, "room_winter", "wall", ()), "w_chair": (6, "room_winter", "floor", _CH), "w_lamp": (5, "room_winter", "free", _LA), "w_frame": (4, "room_winter", "wall", _FR),
    # کتابخانه
    "l_rug": (0, "room_library", "surface", _RUG), "l_globe": (6, "room_library", "floor", ()), "l_chair": (6, "room_library", "floor", _CH),
    "l_plant": (3, "room_library", "free", ()), "l_frame": (4, "room_library", "wall", _FR), "l_lamp": (5, "room_library", "free", _LA), "l_scope": (8, "room_library", "floor", ()),
}
DECOR = {k: v[0] for k, v in DECOR_DEF.items()}                 # قیمت هر دکور (سازگار با کد قبلی)
BUILTIN_DECOR = ("rug", "w_rug", "l_rug")                      # فرش داخلی اتاق: همیشه هست و فقط رنگش عوض می‌شود (روی فرش، فرش نمی‌افتد)
CLOTH_COLORS = {k: PAL for k in ("tshirt", "hoodie", "dress", "sweater", "overalls", "cape", "scarf", "bowtie", "bow", "hat", "cap")}


def color_options(item):
    """رنگ‌های قابل خرید برای یک لباس یا دکور (خالی = رنگ‌پذیر نیست)"""
    if item in DECOR_DEF:
        return DECOR_DEF[item][3]
    return CLOTH_COLORS.get(item, ())


def color_cost(item):
    """هر رنگ تازه نصف قیمت خود کالا (حداقل ۱ امتیاز؛ فرش داخلی ۲)"""
    base = DECOR[item] if item in DECOR else ITEMS.get(item, (2,))[0]
    return max(1, base // 2) if base else 2


PATHS = ("sun", "moon", "leaf", "star")                                                                        # مسیر رشد: آورای پت در هر مرحله
STAGE_ORDER = ("baby", "young", "grown", "legend")
COUPONS = {"dinner": 8, "movie": 8, "massage": 6, "hug": 3, "dishes": 5, "breakfast": 6, "walk": 4, "surprise": 10, "custom": 12}   # کوپن هدیه‌ی زوج (امتیاز)
DUEL_PTS = {"win": 6, "draw": 3, "lose": 2}   # دوئل غیرهم‌زمان: جایزه‌ی برنده/مساوی/بازنده
CROWN_PTS = 5                                  # تاج برنده‌ی هفته‌ی قبل در هر بازی
# دستاوردها: id → (شمارنده، هدف، امتیاز، XP)
ACHIEVEMENTS = {
    "first_ball": ("ball", 1, 2, 20), "first_pen": ("pen", 1, 2, 20), "seek10": ("seek", 10, 4, 40), "cook5": ("cook", 5, 4, 40),
    "ball_pro": ("best_ball", 24, 6, 60), "pen_pro": ("best_pen", 16, 6, 60), "streak7": ("streak", 7, 8, 80),
    "duel_win": ("duel_win", 1, 5, 50), "duel_5": ("duel_win", 5, 10, 100), "week1": ("week", 1, 6, 60), "jump_pro": ("best_jump", 20, 6, 60), "memo_pro": ("best_memo", 26, 6, 60), "fish_pro": ("best_fish", 16, 6, 60), "level5": ("level", 5, 5, 50), "rich": ("earned", 100, 5, 50),
}
ACTIONS = ("pet", "play", "bath", "sleep", "seek", "cook")

# نرخ تغییر در ساعت (فقط خواب پروسه‌ی طولانی و واقعی دارد)
DECAY_FULLNESS = 1.9
DECAY_HAPPINESS = 1.4
DECAY_ENERGY = 1.1
DECAY_HYGIENE = 2.0
SLEEP_ENERGY_GAIN = 18.0       # هر ساعت خواب = +۱۸٪ انرژی (شارژ کامل واقعی در چند ساعت)
SLEEP_FULLNESS_DECAY = 0.65

# کول‌داون خیلی کوتاه فقط برای جلوگیری از اسپم؛ محدودیت واقعیِ بازی، انرژی است
COOLDOWNS = {"pet": 0, "play": 0, "bath": 0, "game": 90, "seek": 0}

MAX_NAME = 24


def xp_for_level(lvl):
    """منحنی رشد طولانی و واقعی: از نوزاد مینی تا بالغ و افسانه‌ای در طول هفته‌ها مراقبت مشترک"""
    return 420 + (lvl - 1) * 340 + (lvl - 1) ** 2 * 95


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
    stage = "baby" if lvl <= 6 else ("young" if lvl <= 13 else ("grown" if lvl <= 22 else "legend"))
    return lvl, stage, rem, need


def care_multiplier(st):
    """مراقبت عالی (همه نیازها ≥۷۰٪): ۱.۲۵ برابر XP؛ بی‌توجهی شدید (<۲۰٪): نصف XP"""
    if st["fullness"] >= 70 and st["happiness"] >= 70 and st["energy"] >= 70 and st["hygiene"] >= 70:
        return 1.25
    if st["fullness"] < 20 or st["hygiene"] < 20:
        return 0.5
    return 1.0
