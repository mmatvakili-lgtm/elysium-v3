"""محتوای سرگرمی ربات (گروه و چت خصوصی): سؤال، ترجیح، حقیقت/جرئت، ایده‌ی قرار، جمله‌ی عاشقانه و سنجش عشق.

همه‌چیز ثابت و بدون هوش مصنوعی است تا بدون هزینه و همیشه کار کند. «انتخاب روزانه» با seed (تاریخ) تعیین می‌شود تا برای همه‌ی اعضای گروه در یک روز یکسان باشد.
برای افزودن مورد تازه، فقط یک خط به فهرست مناسب در هر دو زبان اضافه کن (تعداد فارسی و انگلیسی لازم نیست برابر باشد، ولی هر دو فهرست پر باشند).
"""
import hashlib
import random

KINDS = ("question", "wyr", "truth", "dare", "dateidea", "love")

QUESTION = {
    "fa": [
        "کدوم خاطره‌ی مشترکمون رو اگه می‌شد یه بار دیگه زندگی کنی، انتخاب می‌کنی؟",
        "اولین باری که منو دیدی، چی به ذهنت رسید؟",
        "یه عادت کوچیک من که بهش لبخند می‌زنی چیه؟",
        "اگه فردا یه روز کاملاً آزاد داشتیم، دوست داشتی چه‌جوری بگذرونیمش؟",
        "یه چیزی که هیچ‌وقت بهم نگفتی و دوست داری بدونم؟",
        "چه لحظه‌ای احساس کردی واقعاً دوستم داری؟",
        "بزرگ‌ترین رؤیایی که هنوز بهش نرسیدی چیه و چه‌جوری می‌تونم کمکت کنم؟",
        "کدوم آهنگ یاد ما می‌افته؟",
        "یه چیز جدید که دوست داری با هم امتحان کنیم؟",
        "ده سال دیگه خودمون رو کجا و چه‌جوری می‌بینی؟",
        "کدوم یکی از ویژگی‌های من بیشتر از همه آرومت می‌کنه؟",
        "یه روز بد که من کنارت بودم و کمکت کرد کدوم بود؟",
        "اگه می‌تونستی یه ماه با هم سفر کنیم، کجا می‌رفتیم؟",
        "چی باعث می‌شه توی رابطه‌مون بیشتر احساس امنیت کنی؟",
        "یه غذایی که دوست داری با هم یاد بگیریم بپزیم؟",
        "بامزه‌ترین اتفاقی که بین ما افتاده چیه؟",
        "از چه چیزی توی خودت بیشتر خجالت می‌کشی ولی من دوستش دارم؟",
        "اگه یه نامه به خودمون ده سال بعد بنویسی، اولین جمله‌ش چیه؟",
        "کدوم کار من تو رو بیشتر از همه ذوق‌زده می‌کنه؟",
        "یه قولی که دوست داری به هم بدیم؟",
        "چه چیزی از دوران بچگی‌ت هست که دوست داری من بدونم؟",
        "کدوم روز هفته رو با هم بیشتر دوست داری و چرا؟",
        "یه چیز ساده که حال تو رو فوراً خوب می‌کنه؟",
        "اگه ما یه فیلم بودیم، ژانرش چی بود؟",
    ],
    "en": [
        "Which shared memory would you relive if you could do it all over again?",
        "What went through your mind the first time you saw me?",
        "What's a tiny habit of mine that makes you smile?",
        "If we had a completely free day tomorrow, how would you spend it?",
        "Is there something you've never told me but would like me to know?",
        "When did you feel, for sure, that you really love me?",
        "What's the biggest dream you haven't reached yet, and how can I help?",
        "Which song reminds you of us?",
        "What's something new you'd like us to try together?",
        "Where and how do you picture us in ten years?",
        "Which of my qualities calms you the most?",
        "Tell me about a rough day when I helped just by being there.",
        "If we could travel together for a month, where would we go?",
        "What makes you feel most secure in our relationship?",
        "What dish would you like us to learn to cook together?",
        "What's the funniest thing that ever happened between us?",
        "What's something about yourself you're shy about that I love?",
        "If you wrote us a letter for ten years from now, what would the first line be?",
        "What's something I do that makes you really excited?",
        "What's a promise you'd like us to make to each other?",
        "What's something from your childhood you'd like me to know?",
        "Which day of the week do you like best together, and why?",
        "What's one simple thing that instantly improves your mood?",
        "If we were a movie, what genre would we be?",
    ],
}

WYR = {   # (گزینه‌ی الف، گزینه‌ی ب)
    "fa": [
        ("یه سفر ناگهانی به جایی که تا حالا نرفتیم", "یه شب فیلم و پتو و خوراکی توی خونه"),
        ("همیشه یه سورپرایز کوچیک از طرف من", "یه سورپرایز بزرگ فقط سالی یه بار"),
        ("صبح‌های زود کنار هم قهوه خوردن", "شب‌های دیر کنار هم بیدار موندن"),
        ("کوه و جنگل", "دریا و ساحل"),
        ("یه نامه‌ی دست‌نویس", "یه ویس بلند"),
        ("اینکه من آشپزی کنم", "اینکه تو آشپزی کنی"),
        ("یه ماه بدون گوشی", "یه ماه بدون موسیقی"),
        ("بازگشت به اولین قرارمون", "دیدن ده سال بعد از الان"),
        ("خونه‌ای وسط شهر شلوغ", "خونه‌ای توی دل طبیعت"),
        ("دعوای کوتاه و آشتی سریع", "ناراحتی آروم و حرف‌زدنِ طولانی"),
        ("هدیه‌ی گرون و آماده", "هدیه‌ی ارزون ولی دست‌ساز"),
        ("همیشه یه فصل: بهار", "همیشه یه فصل: زمستون با شومینه"),
        ("یاد گرفتن رقص با هم", "یاد گرفتن یه ساز با هم"),
        ("کمپ زدن زیر ستاره‌ها", "یه هتل شیک با ناهار مفصل"),
        ("فهمیدن فکر همیشگی طرف مقابل", "اینکه همیشه برات سورپرایز بمونه"),
        ("عکس‌های زیاد از لحظه‌ها", "فقط خاطره‌ی توی ذهن"),
        ("یه سگ بامزه", "یه گربه‌ی لوس"),
        ("همه‌ی شب‌ها فیلم ببینیم", "همه‌ی شب‌ها بازی کنیم"),
    ],
    "en": [
        ("A sudden trip somewhere we've never been", "A cozy movie night at home with blankets and snacks"),
        ("A small surprise from me every day", "One big surprise once a year"),
        ("Coffee together at early mornings", "Staying up late together at night"),
        ("Mountains and forests", "Sea and beach"),
        ("A handwritten letter", "A long voice message"),
        ("Me cooking tonight", "You cooking tonight"),
        ("A month without phones", "A month without music"),
        ("Going back to our first date", "Seeing us ten years from now"),
        ("A flat in the middle of a busy city", "A house deep in nature"),
        ("A short fight and a quick make-up", "Quiet upset and a long talk"),
        ("An expensive ready-made gift", "A cheap but handmade gift"),
        ("Spring forever", "Winter forever with a fireplace"),
        ("Learning to dance together", "Learning an instrument together"),
        ("Camping under the stars", "A fancy hotel with a big lunch"),
        ("Always knowing what the other thinks", "Staying a little mystery to each other"),
        ("Tons of photos of every moment", "Only memories in our minds"),
        ("A goofy dog", "A spoiled cat"),
        ("Movies every night", "Games every night"),
    ],
}

TRUTH = {
    "fa": [
        "بامزه‌ترین دروغ کوچیکی که تا حالا گفتی چی بود؟",
        "اولین چیزی که از من دیدی و خوشت اومد؟",
        "یه عادت بد خودت که فکر می‌کنی من هنوز نمی‌دونم؟",
        "آخرین باری که از دلتنگی گریه کردی کی بود؟",
        "چه چیزی رو توی رابطه‌مون دوست داری عوض بشه؟",
        "یه رازِ کوچیک که تا حالا نگفتی؟",
        "کدوم لحظه‌ی با هم بودن بیشتر از همه خجالتی‌ت کرد؟",
        "اگه فقط یه چیز از من رو می‌تونستی تغییر بدی، چی بود؟",
        "یه رؤیای عجیب که درباره‌ی من دیدی؟",
        "چه چیزی توی شخصیتت هست که فکر می‌کنی سخت‌تره دوستش داشته باشم؟",
        "اگه بتونی یه حس رو برای همیشه ثابت نگه داری، کدوم؟",
        "آخرین باری که بهم حسادت کردی کی بود؟",
    ],
    "en": [
        "What's the funniest little lie you ever told?",
        "What's the first thing you liked about me?",
        "What bad habit of yours do you think I still don't know about?",
        "When did you last cry because you missed someone?",
        "What would you like to change in our relationship?",
        "Tell a small secret you've never shared.",
        "Which moment together made you the shyest?",
        "If you could change one thing about me, what would it be?",
        "What's the weirdest dream you've had about me?",
        "What part of your personality do you think is hardest to love?",
        "If you could keep one feeling forever, which one?",
        "When did you last feel jealous?",
    ],
}

DARE = {
    "fa": [
        "یه جمله‌ی عاشقانه‌ی بامزه با صدای کارتونی بگو.",
        "ده ثانیه بدون پلک‌زدن به چشم طرف مقابل نگاه کن.",
        "یه آهنگ مورد علاقه‌ت رو دو خط بخون.",
        "سه چیز که توی طرف مقابل دوست داری رو سریع بگو.",
        "یه ویس بفرست و فقط بگو «دوستت دارم» ولی با ده لحن مختلف.",
        "یه عکس سلفی بامزه بفرست.",
        "یه شعر کوتاه و بی‌ربط همین الان بساز.",
        "تا ۲۴ ساعت دیگه یه کار خوب بی‌دلیل برای طرف مقابل انجام بده.",
        "یه خاطره‌ی خنده‌دار از ما رو با حرکت و صدا بازی کن.",
        "برای طرف مقابل یه لقب جدید و بامزه انتخاب کن.",
        "با چشم بسته حدس بزن نوشیدنی مورد علاقه‌ش چیه.",
        "یه پیام صمیمی بنویس که فقط از ایموجی ساخته شده باشه.",
    ],
    "en": [
        "Say a cute love line in a cartoon voice.",
        "Look into your partner's eyes for ten seconds without blinking.",
        "Sing two lines of your favourite song.",
        "Quickly name three things you love about your partner.",
        "Send a voice note saying only “I love you” in ten different tones.",
        "Send a goofy selfie.",
        "Make up a short silly poem right now.",
        "Within 24 hours, do one kind thing for your partner for no reason.",
        "Act out a funny memory of us with sounds and moves.",
        "Pick a brand-new cute nickname for your partner.",
        "With your eyes closed, guess your partner's favourite drink.",
        "Write a heartfelt message made only of emojis.",
    ],
}

DATEIDEA = {
    "fa": [
        "پیک‌نیک غروب با یه پتو و چای داغ.",
        "یه شب آشپزی مشترک: هر کدوم یه بخش از شام رو بپزید.",
        "ماراتن فیلم: انتخاب هر کدوم یه فیلم که اون یکی ندیده.",
        "پیاده‌روی شبانه و بستنی بدون مقصد مشخص.",
        "رفتن به یه کافه‌ی جدید که تا حالا نرفتید و انتخاب سفارش همدیگه.",
        "یه آلبوم عکس مشترک بسازید و عکس‌های قدیمی رو مرور کنید.",
        "بازی‌های رومیزی با شرط‌بندی‌های کوچیک و بامزه (مثلاً ماساژ پا).",
        "طلوع آفتاب رو با هم ببینید.",
        "یه نقاشی مشترک: هر کدوم یه رنگ و یه تکه از کاغذ.",
        "نوشتن نامه‌ی ده سال بعد و گذاشتنش توی کپسول زمانی سایتتون.",
        "تماشای ستاره‌ها از پشت‌بوم یا بیرون شهر.",
        "یه روز «بله‌ی کوچیک»: هر کدوم پیشنهادهای ریز بده و اون یکی بگه بله.",
        "یه کلاس رایگان آنلاین (رقص، نقاشی، زبان) رو با هم ببینید.",
        "پختن دسر دوتایی و عکس گرفتن از نتیجه (حتی اگه بد شد!).",
        "سفر یک‌روزه به نزدیک‌ترین شهر یا روستای قشنگ.",
    ],
    "en": [
        "A sunset picnic with a blanket and hot tea.",
        "A cook-together night: each of you makes part of dinner.",
        "Movie marathon: each of you picks a film the other hasn't seen.",
        "A late-night walk and ice cream with no destination.",
        "Try a new cafe and order for each other.",
        "Make a shared photo album and look through old pictures.",
        "Board games with tiny, silly stakes (like a foot massage).",
        "Watch the sunrise together.",
        "A joint painting: one colour each and one half of the paper each.",
        "Write a letter to your future selves and seal it in your time capsule.",
        "Stargazing from a rooftop or outside the city.",
        "A “small yes” day: each suggests little things and the other says yes.",
        "Take a free online class together (dance, drawing, a language).",
        "Bake a dessert together and photograph the result (even if it fails!).",
        "A one-day trip to the nearest lovely town or village.",
    ],
}

LOVE = {
    "fa": [
        "تو همون «خونه»ای هستی که هر جای دنیا باشم بهش برمی‌گردم. 🏡",
        "بودنت، ساده‌ترین دلیل برای خوب‌بودنِ روزمه. ☀️",
        "هر چقدر هم دنیا شلوغ باشه، آرامشم کنار توئه. 🌙",
        "دوستت دارم، نه فقط امروز؛ توی همه‌ی فردا‌ها هم. 💗",
        "دنیا با تو یه کم قشنگ‌تره، یه کم آروم‌تر، یه کم خودمونی‌تر. ✨",
        "اگه ستاره‌ها رو می‌شد شمرد، هنوز هم تو اولین‌شون بودی. ⭐",
        "ممنون که بودی، که هستی، و که قراره باشی. 🌷",
        "دستت رو که می‌گیرم، همه‌چیز سر جاش برمی‌گرده. 🤝",
        "تو بهترین اتفاقِ بی‌برنامه‌ی زندگی منی. 🌸",
        "با تو حتی سکوت هم حرفای قشنگ داره. 🫶",
        "هر روز بیشتر از دیروز خوش‌حالم که تو رو دارم. 🌅",
        "قلبم یه جای ثابت برای تو داره؛ هیچ‌وقت خالی‌ش نمی‌کنم. ❤️",
        "تو بهونه‌ی همیشگیِ لبخندهای منی. 😊",
        "کنار تو بزرگ‌ترین ماجراجویی‌ها هم آروم و امنه. 🧭",
    ],
    "en": [
        "You're the “home” I return to wherever I am in the world. 🏡",
        "Your being here is the simplest reason my day is good. ☀️",
        "However busy the world gets, my calm is next to you. 🌙",
        "I love you, not just today but in every tomorrow too. 💗",
        "The world is a little prettier, calmer and cozier with you. ✨",
        "If the stars could be counted, you'd still be the first. ⭐",
        "Thank you for being here, for staying, and for what's coming. 🌷",
        "When I hold your hand, everything falls back into place. 🤝",
        "You're the best unplanned thing that ever happened to me. 🌸",
        "With you even silence says lovely things. 🫶",
        "Every day I'm happier than yesterday that I have you. 🌅",
        "My heart keeps a permanent place for you; I'll never empty it. ❤️",
        "You're the constant reason behind my smiles. 😊",
        "Next to you even the biggest adventures feel calm and safe. 🧭",
    ],
}

BANK = {"question": QUESTION, "wyr": WYR, "truth": TRUTH, "dare": DARE, "dateidea": DATEIDEA, "love": LOVE}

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


def pick(kind, lang, seed=None):
    """یک مورد از فهرست؛ با seed ثابت، همیشه همان مورد (برای «سؤال امروز»)."""
    items = BANK[kind].get(lang) or BANK[kind]["fa"]
    return _rng(seed).choice(items)


def love_meter(seed):
    """درصد ثابت برای هر seed (مثلاً فضا + تاریخ)؛ بین ۵۵ تا ۱۰۰ تا همیشه مهربان بماند"""
    return 55 + int(hashlib.sha256(str(seed).encode()).hexdigest()[:6], 16) % 46


def meter_text(pct, lang):
    for floor, text in METER.get(lang, METER["fa"]):
        if pct >= floor:
            return text
    return ""
