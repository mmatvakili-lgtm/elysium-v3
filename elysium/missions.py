"""ماموریت‌های هفتگی زوج: هر هفته ۵ ماموریت ثابت برای هر فضا (با seed شناسه‌ی فضا + هفته) از این فهرست انتخاب می‌شود.
برای افزودن مورد تازه، یک خط به هر دو فهرست اضافه کن (ترتیب مهم نیست؛ تعداد برابر لازم نیست ولی هر دو زبان حداقل ۵ مورد داشته باشند)."""
import hashlib
import random

POOL = {
    "fa": [
        "یک عکس از چیزی که امروز یاد همراهت افتادی بفرست.", "یک ویس ۳۰ ثانیه‌ای صمیمی بفرست.", "یک نامه‌ی کوتاه توی سایت بنویس.", "امروز یک کار کوچیک که همیشه همراهت می‌کنه، تو انجام بده.",
        "ده دقیقه گوشی رو کنار بذارید و فقط با هم حرف بزنید.", "یک آهنگ بفرست که حال این روزت رو نشون بده.", "یک خاطره‌ی قشنگ رو توی گالری ثبت کن.", "یک دلیل تازه به شیشه‌ی دلیل‌ها اضافه کن.",
        "یک رؤیای تازه به فهرست رؤیاها اضافه کن.", "یک تعریف صادقانه و خاص از همراهت بکن.", "با هم یک غذای جدید بپزید یا سفارش بدید.", "پیاده‌روی نیم‌ساعته‌ی دونفره (حتی تلفنی).",
        "قبل از خواب بگو امروز بهترین لحظه‌ت چی بود.", "یک ستاره روی آسمان مشترکتون بذار.", "یک جای تازه روی نقشه‌ی مشترک پین کن.", "یک بغل طولانی؛ حداقل بیست ثانیه!",
        "یک سؤال تازه که تا حالا نپرسیدی از همراهت بپرس.", "با هم یک فیلم یا قسمت سریال ببینید.", "یک نقاشی ساده توی بوم زنده برای همراهت بکش.", "یک قرار رمانتیک برای آخر هفته پیشنهاد بده.",
        "یک سورپرایز خیلی کوچیک (شکلات، گل، یادداشت) تدارک ببین.", "امشب فقط از چیزهای خوب هم حرف بزنید.", "یک عکس قدیمی از خودتون پیدا کن و برای هم بفرست.", "سه چیز که ازش ممنونی رو برای همراهت بنویس.",
    ],
    "en": [
        "Send a photo of something that reminded you of your partner today.", "Send a warm 30-second voice note.", "Write a short letter on the site.", "Do one small chore your partner usually does.",
        "Put phones away for ten minutes and just talk.", "Send a song that shows your mood these days.", "Save a lovely memory in the gallery.", "Add a new reason to the reasons jar.",
        "Add a new dream to the bucket list.", "Give your partner a sincere, specific compliment.", "Cook or order a new dish together.", "A half-hour walk together (even by phone).",
        "Before bed, share the best moment of your day.", "Place a star in your shared sky.", "Pin a new place on your shared map.", "A long hug; at least twenty seconds!",
        "Ask a question you've never asked your partner.", "Watch a movie or an episode together.", "Draw something simple on the live canvas.", "Suggest a romantic weekend plan.",
        "Plan a tiny surprise (chocolate, a flower, a note).", "Tonight, talk only about good things.", "Find an old photo of the two of you and send it.", "Write three things you're grateful for about your partner.",
    ],
}
PER_WEEK = 5
LEVELS = (0, 5, 15, 30, 60, 100, 160, 240, 350, 500)       # امتیاز لازم برای هر سطح


def week_key(today):
    y, w, _ = today.isocalendar()
    return f"{y}-W{w:02d}"


def picks(space_id, week):
    """اندیس ماموریت‌های این هفته؛ برای هر دو زبان یکسان (اندیس روی کوتاه‌ترین فهرست)"""
    n = min(len(POOL["fa"]), len(POOL["en"]))
    r = random.Random(hashlib.sha256(f"{space_id}:{week}".encode()).digest())
    return r.sample(range(n), PER_WEEK)


def level_of(points):
    lv = max(i for i, need in enumerate(LEVELS) if points >= need)
    nxt = LEVELS[lv + 1] if lv + 1 < len(LEVELS) else None
    return lv + 1, nxt
