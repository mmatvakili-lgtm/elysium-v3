"""متن‌های دوزبانه‌ی ربات و اعلان‌ها. کلیدها در هر دو زبان یکسان‌اند."""

T = {
    "fa": {
        # منو
        "m_counters": "⏳ روزشمار", "m_memory": "📸 یه خاطره", "m_songs": "🎵 آهنگ",
        "m_letter": "💌 نامه جدید", "m_date": "➕ افزودن تاریخ", "m_more": "🌙 بیشتر", "cancel": "❌ انصراف",
        "open_site": "باز کردن سایت 🌍", "back_menu": "به منوی اصلی برگشتیم. 🌸",
        # لینک حساب
        "start_unlinked": "سلام! من ربات Elysium هستم.\nبرای اتصال، توی سایت به «تنظیمات ← تلگرام» برو و روی «اتصال ربات» بزن.",
        "link_ok": "✅ حسابت وصل شد، {name}!",
        "link_bad": "این کد اتصال معتبر نیست یا منقضی شده. از تنظیمات سایت یک کد جدید بگیر.",
        "link_taken": "این چت قبلاً به حساب دیگری وصل شده است.",
        "no_space": "هنوز عضو هیچ فضایی نیستی. اول توی سایت یک فضا بساز یا با کد دعوت وارد شو.",
        "alone": "هنوز همراهت به فضا نپیوسته؛ ولی می‌تونی از همین الان چیزهایی اضافه کنی.",
        "welcome": "به فضای «{space}» خوش اومدی. 🌸\nچه کاری انجام بدم؟",
        "unlinked": "اتصال ربات قطع شد. هر وقت خواستی دوباره از تنظیمات سایت وصلش کن.",
        # روزشمار / خاطره / آهنگ
        "counters_title": "⏳ روزشمار {space}:", "counters_empty": "هنوز رویدادی ثبت نشده. با «➕ افزودن تاریخ» شروع کن.",
        "ev_today": "🎉 امروز {title} است!", "ev_left": "🔸 {days} روز مانده تا {title}",
        "ev_elapsed": "✔️ {title}: {text} گذشته", "ev_anniv_today": "🎉 امروز سالگرد {title} است ({years} ساله)!",
        "u_y": "{n} سال", "u_m": "{n} ماه", "u_d": "{n} روز", "and": " و ", "just_now": "چند لحظه",
        "memory_empty": "هنوز خاطره‌ای ثبت نشده. یه عکس یا ویدیو برام بفرست!",
        "song_empty": "هنوز آهنگی نداریم. یه فایل صوتی برام بفرست!",
        "song_menu": "بخش موسیقی 🎧", "song_random": "🎲 پخش تصادفی", "song_list": "📜 لیست آهنگ‌ها",
        # آپلود
        "ask_category": "📥 دریافت شد. دسته‌بندی این خاطره چیه؟",
        "cat_love": "❤️ عاشقانه", "cat_funny": "😂 خنده‌دار", "cat_miss": "🥺 دلتنگی", "cat_daily": "🌟 روزمره",
        "mem_saved": "✅ خاطره توی «{cat}» ذخیره شد.", "ask_song_title": "🎵 آهنگ رسید! اسمش رو بنویس:",
        "song_saved": "✅ آهنگ «{title}» اضافه شد.", "too_big": "این فایل از حد مجاز بزرگ‌تره.",
        "bad_file": "این نوع فایل پشتیبانی نمی‌شود.", "save_failed": "ذخیره نشد. دوباره امتحان کن.",
        # نامه
        "ask_letter_title": "✍️ عنوان نامه چیه؟", "ask_letter_body": "📝 عنوان «{title}» ثبت شد. حالا متن نامه رو بنویس:",
        "ask_delivery": "چطور برسه؟", "d_now": "🔔 با اعلان (همین الان)", "d_silent": "🔕 بی‌صدا",
        "letter_saved": "✅ نامه ذخیره شد.", "letter_notified": "اعلان برای همراهت رفت.",
        # تاریخ
        "ask_date": ("📝 تاریخ و نام رویداد رو بفرست:\n\n🔸 اتفاق مشخص (سالگرد هم حساب می‌شه):\n1402/05/16 اولین قرار\n\n"
                     "🔸 مناسبت سالانه:\n08/03 تولد"),
        "date_bad": "❌ تاریخ معتبری پیدا نشد. مثال: 1402/05/16 اولین قرار", "date_saved": "✅ «{title}» برای {date} ذخیره شد.",
        # بیشتر
        "more_menu": "چه کاری؟", "b_echo": "📡 پژواک سریع", "b_reason": "💗 دلیل امروز", "b_status": "🌌 وضعیت فضا",
        "b_lang": "🌐 زبان", "b_unlink": "🔌 قطع اتصال", "b_invite": "🎟 کد دعوت",
        "invite_full": "فضای شما کامل است (دو عضو) و کد دعوت لازم نیست.", "invite_info": "🎟 کد دعوت: {code}\n\nلینک: {link}\n\n۷۲ ساعت معتبر است و فقط یک بار کار می‌کند.",
        "ask_echo": "پیامت رو بنویس تا برای همراهت بفرستم:", "echo_sent": "📡 پژواک فرستاده شد.",
        "reason_none": "هنوز دلیلِ تازه‌ای برای امروز نداری. 💗", "reason_yours": "💗 دلیل امروز:\n{emoji} {title}\n{body}",
        "status": "🌌 {space}\n🔥 رشته‌ی روزها: {streak} (رکورد {best})\n🗝 کلید طلایی: {keys}\n💌 نامه‌ی ناخوانده: {unread}",
        "lang_pick": "زبان را انتخاب کن:", "lang_set": "✅ زبان تغییر کرد.",
        "unlink_confirm": "مطمئنی؟ دیگر اعلان‌ها و دستورها از این چت کار نمی‌کنند.", "yes": "بله", "no": "نه",
        "unknown": "متوجه نشدم. از منو استفاده کن. 🌸", "canceled": "لغو شد.",
        "ai_off": "گفتگوی هوشمند برای این فضا خاموش است (از تنظیمات سایت روشنش کن).",
        "ai_fail": "الان نمی‌تونم جواب بدم. کمی بعد دوباره بگو. 🌙",
        # اعلان‌ها
        "n_letter": "💌 {name} برات نامه‌ای نوشته: «{title}»", "n_capsule": "⏳ {name} یک کپسول زمانی برات گذاشته که {when} باز می‌شود.",
        "n_unlocked": "🔓 کپسول «{title}» از طرف {name} حالا باز شد.",
        "n_echo": "📡 {name} یک پژواک فرستاد:\n{text}", "n_echo_voice": "📡 {name} یک پیام صوتی فرستاد.",
        "n_doodle": "🎨 {name} برات روی بوم نقاشی فرستاد.", "n_reaction": "{emoji} {name} نامه‌ی «{title}» رو خوند و واکنش نشون داد.",
        "n_reason": "🌅 دلیل امروز که {name} دوستت داره:\n{emoji} {title}\n{body}",
        "n_joined": "🌌 {name} به فضای شما پیوست!", "n_memory": "📸 {name} یک خاطره‌ی تازه اضافه کرد.",
        "n_event_today": "🎉 امروز {title} است!", "n_event_tomorrow": "🔔 فردا {title} است.",
        "n_pigeon_sent": "🕊 {name} کبوتری از {city_from} به سمت تو فرستاد؛ حدود {eta} می‌رسد.",
        "n_pigeon_arrived": "🕊💌 کبوتر نامه‌بر از طرف {name} رسید! نامه‌ی «{title}» را بخوان.",
        "n_pigeon_arrived_sender": "🕊✅ کبوتر {pname} صحیح و سالم به {city_to} رسید و نامه‌ات تحویل شد.",
        "n_pigeon_lost": "🕊💔 کبوتر {pname} در راه {city_to} جان باخت؛ نامه نرسید. نسخه‌ی نامه پیش خودت است و می‌توانی دوباره بفرستی.",
        "n_pigeon_lost_to": "🕊 کبوتری که از طرف {name} به سمتت می‌آمد هیچ‌وقت نرسید…",
        "n_mood": "🫂 {name} امروز دلش کمی سنگینه. شاید وقتش باشه یه پیام بهش بدی.",
        "mood_to_sender": "حواسم هست. اگه خواستی همراهت هم خبر دار می‌شه. 🫶",
        "n_login": "🔐 ورود تازه به حساب تو:\n{device}\nاگر خودت نبودی، فوراً رمزت را عوض کن.",
        "n_pw_changed": "🔐 رمز حساب تو تغییر کرد. اگر خودت نبودی، با کد بازیابی رمز را ریست کن.",
        "n_vault_open": "🔓 همراهت رازی که در گاوصندوق گذاشته بودی را باز کرد: «{q}»",
        "n_key": "🗝 به یک کلید طلایی رسیدید! رشته‌ی روزهای شما {streak} است.",
        "n_cycle_soon": "🌙 حدود {days} روز دیگه پریودت شروع می‌شه. از الان یه برنامه‌ی نرم و آروم برای خودت بچین.",
        "n_cycle_today": "🌸 طبق پیش‌بینی، امروز ممکنه پریودت شروع بشه. اگه شروع شد، توی بخش «چرخه» ثبتش کن.",
        "n_cycle_late": "🤍 چند روزی از تاریخ پیش‌بینی‌شده گذشته. تأخیر چندروزه کاملاً شایعه؛ هر وقت شروع شد ثبتش کن.",
        "n_cycle_log": "📝 امروز حالت چطور بود؟ یه ثبت سریع توی بخش «چرخه» بذار.",
        "n_cycle_soon_partner": "🫂 {name} حدود {days} روز دیگه وارد روزهای پریودش می‌شه. یه پیام مهربون یا یه سورپرایز کوچیک حتماً به دلش می‌شینه.",
        "n_cycle_pms_partner": "🤍 {name} این چند روز ممکنه کمی حساس‌تر یا خسته‌تر باشه. صبوری و یه بغل کوچولو خیلی کمک می‌کنه.",
    },
    "en": {
        "m_counters": "⏳ Counters", "m_memory": "📸 A memory", "m_songs": "🎵 A song",
        "m_letter": "💌 New letter", "m_date": "➕ Add date", "m_more": "🌙 More", "cancel": "❌ Cancel",
        "open_site": "Open the site 🌍", "back_menu": "Back to the main menu. 🌸",
        "start_unlinked": "Hi! I'm the Elysium bot.\nTo connect, open the site → Settings → Telegram and tap “Connect bot”.",
        "link_ok": "✅ Account connected, {name}!",
        "link_bad": "This link code is invalid or expired. Get a new one from the site settings.",
        "link_taken": "This chat is already linked to another account.",
        "no_space": "You're not in a space yet. Create one on the site or join with an invite code.",
        "alone": "Your partner hasn't joined yet, but you can start adding things now.",
        "welcome": "Welcome to “{space}”. 🌸\nWhat shall we do?",
        "unlinked": "Bot disconnected. Reconnect any time from the site settings.",
        "counters_title": "⏳ {space} counters:", "counters_empty": "No events yet. Start with “➕ Add date”.",
        "ev_today": "🎉 Today is {title}!", "ev_left": "🔸 {days} days until {title}",
        "ev_elapsed": "✔️ {title}: {text} ago", "ev_anniv_today": "🎉 Today is the anniversary of {title} ({years} years)!",
        "u_y": "{n}y", "u_m": "{n}mo", "u_d": "{n}d", "and": " ", "just_now": "moments",
        "memory_empty": "No memories yet. Send me a photo or video!",
        "song_empty": "No songs yet. Send me an audio file!",
        "song_menu": "Music 🎧", "song_random": "🎲 Shuffle", "song_list": "📜 Song list",
        "ask_category": "📥 Got it. Which category?",
        "cat_love": "❤️ Love", "cat_funny": "😂 Funny", "cat_miss": "🥺 Missing", "cat_daily": "🌟 Everyday",
        "mem_saved": "✅ Saved under “{cat}”.", "ask_song_title": "🎵 Got the song! Type its title:",
        "song_saved": "✅ “{title}” added.", "too_big": "That file is too large.",
        "bad_file": "That file type isn't supported.", "save_failed": "Couldn't save it. Try again.",
        "ask_letter_title": "✍️ What's the letter's title?", "ask_letter_body": "📝 Title “{title}” set. Now write the letter:",
        "ask_delivery": "How should it arrive?", "d_now": "🔔 With a notification", "d_silent": "🔕 Silently",
        "letter_saved": "✅ Letter saved.", "letter_notified": "Your partner has been notified.",
        "ask_date": ("📝 Send the date and event name:\n\n🔸 A specific moment (anniversaries count too):\n2023-08-07 First date\n\n"
                     "🔸 A yearly occasion:\n08-07 Birthday"),
        "date_bad": "❌ No valid date found. Example: 2023-08-07 First date", "date_saved": "✅ “{title}” saved for {date}.",
        "more_menu": "What would you like?", "b_echo": "📡 Quick echo", "b_reason": "💗 Today's reason", "b_status": "🌌 Space status",
        "b_lang": "🌐 Language", "b_unlink": "🔌 Disconnect", "b_invite": "🎟 Invite code",
        "invite_full": "Your space is full (two members); no invite is needed.", "invite_info": "🎟 Invite code: {code}\n\nLink: {link}\n\nValid for 72 hours, works once.",
        "ask_echo": "Type your message and I'll send it to your partner:", "echo_sent": "📡 Echo sent.",
        "reason_none": "No fresh reason for today. 💗", "reason_yours": "💗 Today's reason:\n{emoji} {title}\n{body}",
        "status": "🌌 {space}\n🔥 Day streak: {streak} (best {best})\n🗝 Golden keys: {keys}\n💌 Unread letters: {unread}",
        "lang_pick": "Choose a language:", "lang_set": "✅ Language changed.",
        "unlink_confirm": "Are you sure? Notifications and commands from this chat will stop.", "yes": "Yes", "no": "No",
        "unknown": "I didn't get that. Please use the menu. 🌸", "canceled": "Cancelled.",
        "ai_off": "The companion chat is off for this space (turn it on in site settings).",
        "ai_fail": "I can't answer right now. Try again in a bit. 🌙",
        "n_letter": "💌 {name} wrote you a letter: “{title}”", "n_capsule": "⏳ {name} left you a time capsule that opens {when}.",
        "n_unlocked": "🔓 The capsule “{title}” from {name} just opened.",
        "n_echo": "📡 {name} sent an echo:\n{text}", "n_echo_voice": "📡 {name} sent a voice message.",
        "n_doodle": "🎨 {name} sent you a drawing.", "n_reaction": "{emoji} {name} read “{title}” and reacted.",
        "n_reason": "🌅 Today's reason {name} loves you:\n{emoji} {title}\n{body}",
        "n_joined": "🌌 {name} joined your space!", "n_memory": "📸 {name} added a new memory.",
        "n_event_today": "🎉 Today is {title}!", "n_event_tomorrow": "🔔 Tomorrow is {title}.",
        "n_pigeon_sent": "🕊 {name} released a pigeon from {city_from} toward you; it should arrive in about {eta}.",
        "n_pigeon_arrived": "🕊💌 {name}'s pigeon has landed! Read the letter “{title}”.",
        "n_pigeon_arrived_sender": "🕊✅ Pigeon {pname} reached {city_to} safely and your letter was delivered.",
        "n_pigeon_lost": "🕊💔 Pigeon {pname} didn't survive the flight to {city_to}; the letter never arrived. You still have your copy and can send it again.",
        "n_pigeon_lost_to": "🕊 A pigeon that {name} sent toward you never arrived…",
        "n_mood": "🫂 {name} is feeling a little heavy today. Maybe send them a message.",
        "mood_to_sender": "I'm here. If you'd like, your partner can know too. 🫶",
        "n_login": "🔐 New sign-in to your account:\n{device}\nIf this wasn't you, change your password now.",
        "n_pw_changed": "🔐 Your password was changed. If this wasn't you, reset it with a recovery code.",
        "n_vault_open": "🔓 Your partner opened the secret you left in the vault: “{q}”",
        "n_key": "🗝 You earned a golden key! Your streak is {streak} days.",
        "n_cycle_soon": "🌙 Your period is expected in about {days} day(s). A good moment to plan something gentle for yourself.",
        "n_cycle_today": "🌸 Your period may start today, going by the prediction. If it does, log it in the Cycle section.",
        "n_cycle_late": "🤍 It has been a few days past the predicted date. A few days either way is very common; log it when it starts.",
        "n_cycle_log": "📝 How was your day? Add a quick entry in the Cycle section.",
        "n_cycle_soon_partner": "🫂 {name} will enter their period in about {days} day(s). A kind message or a tiny surprise would mean a lot.",
        "n_cycle_pms_partner": "🤍 {name} may feel a bit more sensitive or tired these days. Patience and a small hug help a lot.",
    },
}

CATS = ("love", "funny", "miss", "daily")


def tr(lang, key, **kw):
    s = T.get(lang, T["fa"]).get(key) or T["fa"].get(key, key)
    try:
        return s.format(**kw) if kw else s
    except (KeyError, IndexError):
        return s


def all_labels(key):
    """همه‌ی ترجمه‌های یک کلید (برای تشخیص دکمه‌ی منو در هر زبان)"""
    return {T[l][key] for l in T if key in T[l]}
