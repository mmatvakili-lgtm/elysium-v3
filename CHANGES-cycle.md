# گزارش تغییرات: بخش «چرخه» (Cycle) روی Elysium v3

> **⚠ در نسخه‌ی ادغام‌شده با کبوتر:** مهاجرت چرخه `SCHEMA_V4` است (نه V3 که در متن پایین آمده)، چون V3 مال جدول `pigeons` است. `MIGRATIONS = [V1, V2, V3, V4]`. فایل `cycle.patch` فقط روی نسخه‌ی اصلیِ بدون کبوتر اعمال می‌شود؛ برای نسخه‌ی ادغام‌شده از همین گزارش استفاده کن.

> این فایل برای این است که هر هوش مصنوعی یا برنامه‌نویس دیگری بتواند دقیقاً بفهمد چه چیزی، کجا و چرا عوض شده.
> **diff کامل و قابل‌اجرا:** `cycle.patch`  (از ریشه‌ی پروژه: `patch -p1 < cycle.patch` یا `git apply cycle.patch`)

## ۱. خلاصه

یک بخش «چرخه» به منوی «ما» اضافه شد: هر عضو می‌تواند چرخه‌ی خودش را ردیابی کند؛ حلقه‌ی زنده‌ی فاز امروز با شمارش معکوس، پیش‌بینی خودآموز (میانگین وزنی چرخه‌های اخیر + بازه‌ی عدم‌قطعیت)، تقویم جلالی/میلادی، ثبت سریع و کامل حال، بینش‌ها، یادآور تلگرامی، و «حالت همراه» با اشتراک اختیاری و سه‌سطحی.

**تصمیم‌های طراحی (که باید حفظ شوند):**
1. داده بر پایه‌ی `user_id` است، نه `space_id`؛ چون داده‌ی سلامت مال یک نفر است نه کل فضا. (تنها استثنای عمدی نسبت به قاعده‌ی «هر کوئری با space_id فیلتر می‌شود»؛ همراه فقط از مسیر `cycle.partner_card` می‌خواند.)
2. پیش‌فرض کاملاً خصوصی؛ همراه حتی وجود ردیابی را نمی‌بیند.
3. یادداشت شخصی و تخمین باروری هرگز به همراه نمی‌رسند.
4. با ترک فضا یا پیوستن عضو تازه، اشتراک خودکار صفر می‌شود (`cycle.reset_sharing`).
5. محاسبات در `cycle.py` بدون Flask هستند تا API، کار زمان‌بندی‌شده و تست‌ها یک منطق را مشترک استفاده کنند.
6. همه‌چیز «تخمین تقویمی» است و در رابط هم همین گفته می‌شود.

## ۲. فایل‌های تازه

| فایل | کار |
|---|---|
| `elysium/cycle.py` | منطق خالص: `compute` (وضعیت امروز، فازها، پیش‌بینی ۶ چرخه‌ی بعد، بازه‌ی باروری اختیاری)، `stats`، `hints`، `insights`، `partner_state`، `partner_card`، `export_data`، `reset_sharing` و بارگذاری از دیتابیس |
| `elysium/api_cycle.py` | blueprint با مسیرهای `/api/cycle...` (جدول پایین) |
| `static/js/v_cycle.js` | ویو: تب‌های امروز / تقویم / بینش‌ها / همراه / تنظیمات؛ حلقه‌ی SVG زنده؛ برگه‌ی ثبت روزانه |

## ۳. مدل داده (مهاجرت ۳ در `elysium/db.py`)

- `cycle_settings(user_id PK, enabled, avg_cycle, avg_period, share_level 0..2, remind_self, remind_partner, remind_days, show_fertile, remind_log, updated_at)`
- `cycle_periods(id, user_id, start_day, end_day NULL, created_at, UNIQUE(user_id,start_day))`
- `cycle_logs(user_id, day, flow 0..3, mood 1..5, energy 1..5, pain 0..5, symptoms 'a,b', note, PK(user_id,day))`
- `cycle_notified(user_id, kind, ref_day, created_at, PK(user_id,kind,ref_day))` ← جلوگیری از اعلان تکراری

همه با `ON DELETE CASCADE` به `users`. مهاجرت خودکار و فقط افزایشی است (بدون دست‌زدن به جدول‌های قبلی).

## ۴. API

| متد و مسیر | دسترسی | کار |
|---|---|---|
| `GET /api/cycle` | ورود | همه‌چیز خودِ کاربر: تنظیمات، پریودها، حال‌ها، `state`، `stats`، `hints`، `insights` (تا فعال نشده فقط تنظیمات) |
| `PUT /api/cycle/settings` | ورود | تنظیمات (اعتبارسنجی بازه‌ها؛ `share_level=0` یعنی `remind_partner=0`) |
| `POST /api/cycle/period` | ورود | ثبت پریود `{start_day, end_day?}`؛ خطاها: `bad_date`، `period_too_close` (فاصله‌ی کمتر از ۱۰ روز)، `period_overlap` |
| `POST /api/cycle/period/end` | ورود | پایان پریودِ باز |
| `PATCH/DELETE /api/cycle/period/<id>` | ورود (فقط مال خودش) | ویرایش/حذف |
| `PUT/DELETE /api/cycle/log/<YYYY-MM-DD>` | ورود | ثبت/حذف حال روز (همه‌چیز خالی = حذف) |
| `GET /api/cycle/partner` | عضو فضا | کارت همراه، فیلترشده با `share_level` |
| `POST /api/cycle/erase` | ورود + رمز | حذف کامل داده‌ی چرخه‌ی خودش |

هر تغییر، خلاصه‌ی تازه (همان خروجی `GET /api/cycle`) را برمی‌گرداند؛ فرانت `D` را با آن جایگزین می‌کند.

## ۵. فایل‌های تغییرکرده: کجا و چه

| فایل | محل دقیق | تغییر |
|---|---|---|
| `elysium/__init__.py` | تابع `create_app`، جایی که `api_*` ماژول‌ها import و ثبت می‌شوند | ثبت blueprint جدید |
| `elysium/db.py` | بالای فهرست `MIGRATIONS` (`SCHEMA_V3` اضافه شد و به فهرست پیوست شد) | مهاجرت ۳ (۴ جدول) |
| `elysium/services.py` | تابع `join_space`، بلافاصله بعد از موفقیت و قبل از اعلان به اعضای قبلی | ریست اشتراک هنگام تغییر اعضا |
| `elysium/api_space.py` | توابع `leave` (بعد از `UPDATE users SET space_id=NULL`) و `export` (بعد از ساخت دیکشنری `data`) | ترک فضا + خروجی داده |
| `elysium/api_social.py` | تابع `home`: متغیر `card` و کلید `"cycle"` در JSON خروجی | کارت همراه در صفحه‌ی خانه |
| `elysium/jobs.py` | تابع جدید `cycle_reminders` (+ `_once`) قبل از `cleanup`؛ اضافه‌شدن به `run_all`؛ پاک‌سازی `cycle_notified` در `cleanup` | یادآورهای چرخه |
| `elysium/texts.py` | انتهای دیکشنری هر دو زبان، بعد از `n_key` | متن اعلان‌های تلگرام (fa و en) |
| `elysium/selfcheck.py` | ثابت `DYN` (کلیدهای تازه) و فهرست `ev_` | پیشوندهای پویای ترجمه + رویدادهای audit |
| `static/js/nav.js` | `GROUPS` گروه «us» (آیتم آخر) | آیتم منو |
| `static/js/main.js` | ثابت `VIEWS` (آخرین ورودی) | ثبت ویو |
| `static/js/ui.js` | جدول `ICONS` بعد از `pin`: `drop`, `calendar`, `chart`, `left`, `right` | پنج آیکون تازه |
| `static/js/v_home.js` | تابع `render`: بلوک `if (d.cycle)` قبل از `sky-mini` | کارت همراه روی خانه |
| `static/js/strings.js` | انتهای بلوک `fa` و انتهای بلوک `en` (زیر کامنت `// چرخه` / `// Cycle`) | ۱۶۹ کلید تازه در هر زبان (`cy_*`، `ph_*`، `phd_*`، `sym_*`، `flow_*`، `cmood_*`، `cyst_*`، `cyc_*`/`cycm_*`، `hint_*`، `share_*`/`sharedesc_*`، `reg_*`، `cytab_*`، `nav_cycle`، `ev_cycle_*`، `e_bad_date` و …) |
| `static/app.css` | انتهای فایل، بلوک «چرخه (v_cycle.js)» | رنگ فازها (`--ph-*`، با نسخه‌ی تم dawn)، کلاس‌های `cy-*`، انیمیشن‌های `cyArc/cyPulse/cyFloat`، حالت lite و reduced-motion |
| `tests/test_api.py` | انتهای کلاس `T`، بخش «چرخه» | ۵ تست تازه: منطق، جریان API، حریم خصوصی، یادآورها، همخوانی ترجمه |
| `tests/e2e_browser.py` | قبل از مرحله‌ی «13)» | مرحله‌ی «12b) cycle» |
| `README.md`, `README.en.md` | فهرست + بخش ۱۳ تازه در انتها | مستندات |

### برش‌های دقیقِ تغییرهای کوچک


#### `elysium/__init__.py`: ثبت blueprint جدید
_محل: تابع `create_app`، جایی که `api_*` ماژول‌ها import و ثبت می‌شوند_

```diff
--- قبل: elysium/__init__.py
+++ بعد: elysium/__init__.py
@@ -44,4 +44,4 @@
 
-    from . import api_auth, api_space, api_content, api_social, bot
-    for m in (api_auth, api_space, api_content, api_social, bot):
+    from . import api_auth, api_space, api_content, api_social, api_cycle, bot
+    for m in (api_auth, api_space, api_content, api_social, api_cycle, bot):
         app.register_blueprint(m.bp)
```

#### `elysium/db.py`: مهاجرت ۳ (۴ جدول)
_محل: بالای فهرست `MIGRATIONS` (`SCHEMA_V3` اضافه شد و به فهرست پیوست شد)_

```diff
--- قبل: elysium/db.py
+++ بعد: elysium/db.py
@@ -256,3 +256,49 @@
 
-MIGRATIONS = [SCHEMA_V1, SCHEMA_V2]
+SCHEMA_V3 = """
+CREATE TABLE cycle_settings(
+  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
+  enabled INTEGER NOT NULL DEFAULT 0,
+  avg_cycle INTEGER NOT NULL DEFAULT 28,
+  avg_period INTEGER NOT NULL DEFAULT 5,
+  share_level INTEGER NOT NULL DEFAULT 0,
+  remind_self INTEGER NOT NULL DEFAULT 1,
+  remind_partner INTEGER NOT NULL DEFAULT 0,
+  remind_days INTEGER NOT NULL DEFAULT 2,
+  show_fertile INTEGER NOT NULL DEFAULT 0,
+  remind_log INTEGER NOT NULL DEFAULT 0,
+  updated_at TEXT
+);
+
+CREATE TABLE cycle_periods(
+  id INTEGER PRIMARY KEY,
+  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
+  start_day TEXT NOT NULL,
+  end_day TEXT,
+  created_at TEXT NOT NULL,
+  UNIQUE(user_id, start_day)
+);
+
+CREATE TABLE cycle_logs(
+  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
+  day TEXT NOT NULL,
+  flow INTEGER,
+  mood INTEGER,
+  energy INTEGER,
+  pain INTEGER,
+  symptoms TEXT,
+  note TEXT,
+  updated_at TEXT NOT NULL,
+  PRIMARY KEY(user_id, day)
+);
+
+CREATE TABLE cycle_notified(
+  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
+  kind TEXT NOT NULL,
+  ref_day TEXT NOT NULL,
+  created_at TEXT NOT NULL,
+  PRIMARY KEY(user_id, kind, ref_day)
+);
+"""
+
+MIGRATIONS = [SCHEMA_V1, SCHEMA_V2, SCHEMA_V3]
 
```

#### `elysium/services.py`: ریست اشتراک هنگام تغییر اعضا
_محل: تابع `join_space`، بلافاصله بعد از موفقیت و قبل از اعلان به اعضای قبلی_

```diff
--- قبل: elysium/services.py
+++ بعد: elysium/services.py
@@ -5,3 +5,3 @@
 from .config import Config
-from . import util
+from . import cycle, util
 from .notify import notify
@@ -155,2 +155,3 @@
     if err is None:
+        cycle.reset_sharing(db, [r["id"] for r in db.execute("SELECT id FROM users WHERE space_id=?", (inv["space_id"],)).fetchall()])   # اعضا عوض شد: اشتراک چرخه باید دوباره و آگاهانه روشن شود
         for m in db.execute("SELECT * FROM users WHERE space_id=? AND id!=?", (inv["space_id"], user["id"])).fetchall():
```

#### `elysium/api_space.py`: ترک فضا + خروجی داده
_محل: توابع `leave` (بعد از `UPDATE users SET space_id=NULL`) و `export` (بعد از ساخت دیکشنری `data`)_

```diff
--- قبل: elysium/api_space.py
+++ بعد: elysium/api_space.py
@@ -10,3 +10,3 @@
 from .db import get_db, one, q, run
-from . import security as sec, services, util
+from . import cycle, security as sec, services, util
 
@@ -92,2 +92,3 @@
     run("UPDATE users SET space_id=NULL WHERE id=?", (g.user["id"],))
+    cycle.reset_sharing(get_db(), [g.user["id"]])
     sec.audit("space_left")
@@ -125,2 +126,5 @@
     }
+    mine = cycle.export_data(get_db(), uid)        # فقط داده‌ی چرخه‌ی خودِ درخواست‌دهنده
+    if mine:
+        data["cycle"] = mine
     fd, tmp = tempfile.mkstemp(suffix=".zip", dir=str(Config.DATA_DIR))
```

#### `elysium/api_social.py`: کارت همراه در صفحه‌ی خانه
_محل: تابع `home`: متغیر `card` و کلید `"cycle"` در JSON خروجی_

```diff
--- قبل: elysium/api_social.py
+++ بعد: elysium/api_social.py
@@ -4,3 +4,3 @@
 from .db import get_db, one, q, run
-from . import files, security as sec, services, sky, util
+from . import cycle, files, security as sec, services, sky, util
 from .notify import notify
@@ -144,2 +144,3 @@
     reason, new = services.reveal_today(db, g.user)
+    card = cycle.partner_card(db, g.user)
     locked = db.execute("SELECT COUNT(*) c FROM letters WHERE space_id=? AND author_id!=? AND unlock_at>? AND key_opened=0 AND (notified=1 OR notify_at<=?)",
@@ -147,2 +148,3 @@
     return jsonify({"today": today_ev, "upcoming": upcoming, "milestone": milestone,
+                    "cycle": card if card["shared"] and card.get("state") else None,
                     "reason": services.reason_view(reason) if reason else None,
```

#### `elysium/jobs.py`: یادآورهای چرخه
_محل: تابع جدید `cycle_reminders` (+ `_once`) قبل از `cleanup`؛ اضافه‌شدن به `run_all`؛ پاک‌سازی `cycle_notified` در `cleanup`_

```diff
--- قبل: elysium/jobs.py
+++ بعد: elysium/jobs.py
@@ -3,3 +3,3 @@
 
-from . import services, util
+from . import cycle, services, util
 from .notify import notify, fmt_dt
@@ -9,3 +9,3 @@
     out = {"letters": scheduled_letters(db), "unlocked": unlocked_capsules(db), "reasons": morning_reasons(db),
-           "events": event_reminders(db)}
+           "events": event_reminders(db), "cycle": cycle_reminders(db)}
     cleanup(db)
@@ -80,2 +80,43 @@
 
+def _once(db, uid, kind, ref):
+    """یک اعلان را برای هر (کاربر، نوع، مرجع) فقط یک بار مجاز می‌کند"""
+    cur = db.execute("INSERT OR IGNORE INTO cycle_notified(user_id,kind,ref_day,created_at) VALUES(?,?,?,?)", (uid, kind, ref, util.iso()))
+    return cur.rowcount == 1
+
+
+def cycle_reminders(db):
+    """یادآور شروع پریود (برای خودش و، فقط با اجازه‌ی صریح، برای همراه) + یادآور ثبت روزانه"""
+    n = 0
+    rows = db.execute("""SELECT u.*, s.avg_cycle, s.avg_period, s.show_fertile, s.remind_self, s.remind_partner, s.remind_days,
+                                s.share_level, s.remind_log
+                         FROM users u JOIN cycle_settings s ON s.user_id=u.id
+                         WHERE s.enabled=1 AND u.tg_chat_id IS NOT NULL""").fetchall()
+    for u in rows:
+        now = util.local_now(u["tz"])
+        if not 9 <= now.hour < 21:
+            continue
+        today = now.date()
+        state = cycle.compute(cycle.load_periods(db, u["id"]), today, u)
+        if not state["has_data"] or state["stale"]:
+            continue
+        d, ref = state["days_to_next"], state["next_start"]
+        if u["remind_self"]:
+            if 1 <= d <= u["remind_days"] and _once(db, u["id"], "soon", ref):
+                n += notify(u, "n_cycle_soon", days=d)
+            elif d == 0 and _once(db, u["id"], "today", ref):
+                n += notify(u, "n_cycle_today")
+            elif 3 <= state["late"] <= 6 and _once(db, u["id"], "late", ref):
+                n += notify(u, "n_cycle_late")
+        if u["remind_log"] and now.hour >= 20 and not db.execute("SELECT 1 FROM cycle_logs WHERE user_id=? AND day=?", (u["id"], today.isoformat())).fetchone() \
+                and _once(db, u["id"], "log", today.isoformat()):
+            n += notify(u, "n_cycle_log")
+        partner = db.execute("SELECT * FROM users WHERE space_id=? AND id!=?", (u["space_id"], u["id"])).fetchone() if u["space_id"] else None
+        if partner and u["share_level"] >= 1 and u["remind_partner"]:
+            if 1 <= d <= u["remind_days"] and _once(db, u["id"], "p_soon", ref):
+                n += notify(partner, "n_cycle_soon_partner", name=u["display_name"], days=d)
+            if state["pms"] and u["remind_days"] < d <= 5 and _once(db, u["id"], "p_pms", ref):      # قبل از پیام «پریود نزدیک است»، نه هم‌زمان با آن
+                n += notify(partner, "n_cycle_pms_partner", name=u["display_name"])
+    return n
+
+
 def cleanup(db):
@@ -98 +139,2 @@
     db.execute("DELETE FROM audit WHERE created_at<?", (util.iso(util.now() - timedelta(days=180)),))
+    db.execute("DELETE FROM cycle_notified WHERE created_at<?", (util.iso(util.now() - timedelta(days=150)),))
```

#### `elysium/texts.py`: متن اعلان‌های تلگرام (fa و en)
_محل: انتهای دیکشنری هر دو زبان، بعد از `n_key`_

```diff
--- قبل: elysium/texts.py
+++ بعد: elysium/texts.py
@@ -64,2 +64,8 @@
         "n_key": "🗝 به یک کلید طلایی رسیدید! رشته‌ی روزهای شما {streak} است.",
+        "n_cycle_soon": "🌙 حدود {days} روز دیگه پریودت شروع می‌شه. از الان یه برنامه‌ی نرم و آروم برای خودت بچین.",
+        "n_cycle_today": "🌸 طبق پیش‌بینی، امروز ممکنه پریودت شروع بشه. اگه شروع شد، توی بخش «چرخه» ثبتش کن.",
+        "n_cycle_late": "🤍 چند روزی از تاریخ پیش‌بینی‌شده گذشته. تأخیر چندروزه کاملاً شایعه؛ هر وقت شروع شد ثبتش کن.",
+        "n_cycle_log": "📝 امروز حالت چطور بود؟ یه ثبت سریع توی بخش «چرخه» بذار.",
+        "n_cycle_soon_partner": "🫂 {name} حدود {days} روز دیگه وارد روزهای پریودش می‌شه. یه پیام مهربون یا یه سورپرایز کوچیک حتماً به دلش می‌شینه.",
+        "n_cycle_pms_partner": "🤍 {name} این چند روز ممکنه کمی حساس‌تر یا خسته‌تر باشه. صبوری و یه بغل کوچولو خیلی کمک می‌کنه.",
     },
@@ -118,2 +124,8 @@
         "n_key": "🗝 You earned a golden key! Your streak is {streak} days.",
+        "n_cycle_soon": "🌙 Your period is expected in about {days} day(s). A good moment to plan something gentle for yourself.",
+        "n_cycle_today": "🌸 Your period may start today, going by the prediction. If it does, log it in the Cycle section.",
+        "n_cycle_late": "🤍 It has been a few days past the predicted date. A few days either way is very common; log it when it starts.",
+        "n_cycle_log": "📝 How was your day? Add a quick entry in the Cycle section.",
+        "n_cycle_soon_partner": "🫂 {name} will enter their period in about {days} day(s). A kind message or a tiny surprise would mean a lot.",
+        "n_cycle_pms_partner": "🤍 {name} may feel a bit more sensitive or tired these days. Patience and a small hug help a lot.",
     },
```

#### `elysium/selfcheck.py`: پیشوندهای پویای ترجمه + رویدادهای audit
_محل: ثابت `DYN` (کلیدهای تازه) و فهرست `ev_`_

```diff
--- قبل: elysium/selfcheck.py
+++ بعد: elysium/selfcheck.py
@@ -8,3 +8,9 @@
 STATIC = ROOT / "static"
-DYN = {"nav_": ["home", "letters", "gallery", "time", "music", "moments", "vault", "keepsakes", "settings", "sky", "constellation"],
+DYN = {"nav_": ["home", "letters", "gallery", "time", "music", "moments", "vault", "keepsakes", "settings", "sky", "constellation", "cycle"],
+       "ph_": ["menstrual", "follicular", "ovulation", "luteal"], "phd_": ["menstrual", "follicular", "ovulation", "luteal"],
+       "sym_": ["cramps", "headache", "backache", "bloating", "tender", "acne", "nausea", "fatigue", "cravings", "insomnia", "anxious", "irritable", "sad", "sensitive", "spotting"],
+       "flow_": ["0", "1", "2", "3"], "cmood_": ["1", "2", "3", "4", "5"], "cyst_": ["period", "bright", "calm", "pms"],
+       "cyc_": ["hug", "tea", "rest", "energy"], "cycm_": ["hug", "tea", "rest", "energy"],
+       "hint_": ["fewdata", "irregular", "short", "long", "late", "stale", "longperiod"], "share_": ["0", "1", "2"], "sharedesc_": ["0", "1", "2"],
+       "reg_": ["regular", "mostly", "irregular"], "cytab_": ["today", "calendar", "insights", "partner", "settings"],
        "w_": ["clear", "cloud", "rain", "drizzle", "storm", "snow", "fog"], "dm_": ["draw", "photo", "video"], "view_": ["grid", "galaxy"], "perf_": ["auto", "full", "lite"],
@@ -13,3 +19,3 @@
        "ev_": ["login", "login_failed", "register", "password_changed", "password_reset", "2fa_enabled", "2fa_disabled", "2fa_failed", "recovery_code_used",
-               "recovery_regenerated", "sessions_revoked", "telegram_linked", "telegram_unlinked", "space_created", "space_joined", "space_left", "export"]}
+               "recovery_regenerated", "sessions_revoked", "telegram_linked", "telegram_unlinked", "space_created", "space_joined", "space_left", "export", "cycle_sharing", "cycle_deleted"]}
 INSTALL_HINT = "run:  python tools/install_deps.py   (see README: 'pypi.org unreachable?')"
```

#### `static/js/nav.js`: آیتم منو
_محل: `GROUPS` گروه «us» (آیتم آخر)_

```diff
--- قبل: static/js/nav.js
+++ بعد: static/js/nav.js
@@ -10,3 +10,3 @@
   { id: "mem", icon: "image", label: "grp_mem", items: [["gallery", "image", "nav_gallery"], ["gallery/galaxy", "sparkle", "nav_galaxy"], ["music", "music", "nav_music"], ["keepsakes", "gem", "nav_keepsakes"]] },
-  { id: "us", icon: "heart", label: "grp_us", items: [["time", "clock", "nav_time"], ["sky", "cloud", "nav_sky"], ["keepsakes/reasons", "heart", "nav_reasons"], ["constellation", "star", "nav_constellation"]] },
+  { id: "us", icon: "heart", label: "grp_us", items: [["time", "clock", "nav_time"], ["sky", "cloud", "nav_sky"], ["keepsakes/reasons", "heart", "nav_reasons"], ["constellation", "star", "nav_constellation"], ["cycle", "moon", "nav_cycle"]] },
   { id: "me", icon: "gear", label: "grp_me", items: [["settings/profile", "user", "nav_profile"], ["settings/look", "palette", "nav_look"], ["settings/security", "shield", "nav_security"], ["settings/telegram", "send", "nav_telegram"], ["settings/space", "home", "nav_space"]] },
```

#### `static/js/main.js`: ثبت ویو
_محل: ثابت `VIEWS` (آخرین ورودی)_

```diff
--- قبل: static/js/main.js
+++ بعد: static/js/main.js
@@ -15,3 +15,3 @@
   keepsakes: () => import("./v_keepsakes.js"), moments: () => import("./v_moments.js"), settings: () => import("./v_settings.js"),
-  sky: () => import("./v_sky.js"), constellation: () => import("./v_constellation.js"),
+  sky: () => import("./v_sky.js"), constellation: () => import("./v_constellation.js"), cycle: () => import("./v_cycle.js"),
 };
```

#### `static/js/ui.js`: پنج آیکون تازه
_محل: جدول `ICONS` بعد از `pin`: `drop`, `calendar`, `chart`, `left`, `right`_

```diff
--- قبل: static/js/ui.js
+++ بعد: static/js/ui.js
@@ -69,2 +69,7 @@
   pin: "M12 21s-7-6-7-11a7 7 0 0114 0c0 5-7 11-7 11zM12 12a2 2 0 100-4 2 2 0 000 4",
+  drop: "M12 3s6 6.5 6 11a6 6 0 01-12 0c0-4.5 6-11 6-11z",
+  calendar: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
+  chart: "M4 20V4M4 20h16M8 16v-4M12 16V8M16 16v-6",
+  left: "M15 5l-7 7 7 7",
+  right: "M9 5l7 7-7 7",
 };
```

#### `static/js/v_home.js`: کارت همراه روی خانه
_محل: تابع `render`: بلوک `if (d.cycle)` قبل از `sky-mini`_

```diff
--- قبل: static/js/v_home.js
+++ بعد: static/js/v_home.js
@@ -31,2 +31,8 @@
 
+  if (d.cycle) {                                   // فقط وقتی همراه صریحاً اشتراک را روشن کرده
+    const ph = { period: "var(--ph-menstrual)", bright: "var(--ph-follicular)", calm: "var(--ph-luteal)", pms: "var(--ph-luteal)" }[d.cycle.state];
+    const em = { period: "🌸", bright: "✨", calm: "🌿", pms: "🫧" }[d.cycle.state];
+    parts.push(h("a", { class: "cy-mini glass reveal", href: "#/cycle/partner", style: { "--ph": ph } }, h("span", { class: "cy-miniemoji", "aria-hidden": "true" }, em),
+      h("span", { class: "grow" }, h("span", { class: "t" }, t("cyst_" + d.cycle.state, { name: d.cycle.name })), h("span", { class: "muted small", style: { display: "block" } }, t("cy_mini_sub")))));
+  }
   if (sky.me || sky.partner) parts.push(h("div", { class: "sky-mini reveal" }, sceneCard(sky.me, S.user.display_name, false, stops), sceneCard(sky.partner, p?.display_name || "—", false, stops)));
```

## ۶. قراردادهای پروژه که باید رعایت شوند (برای هر تغییر بعدی)

- **ترجمه:** هر کلید تازه باید هم در `fa` و هم در `en` باشد. اگر با پیشوند پویا ساخته می‌شود (`t("sym_" + k)`)، پیشوند و مقدارهایش را در `DYN` فایل `elysium/selfcheck.py` ثبت کن. صحت: `python manage.py check`.
- **CSP:** `style-src` بدون `unsafe-inline` است؛ استایل فقط با کلاس CSS یا با `h(..., { style: {...} })` (که از `setProperty` استفاده می‌کند). هرگز `style="..."` داخل رشته‌ی HTML ننویس.
- **مهاجرت:** تغییر جدول = یک `SCHEMA_V4` تازه به `MIGRATIONS` (هیچ‌وقت `SCHEMA_V3` را ویرایش نکن).
- **پایتون ۳٫۹:** CI روی ۳٫۹ و ۳٫۱۲ اجرا می‌شود (بدون `match`، بدون `X | Y` در زمان اجرا).
- **قبل از انتشار:** `python manage.py prepublish`.

## ۷. محل تغییر چیزهای رایج

| می‌خواهی | کجا |
|---|---|
| الگوریتم پیش‌بینی/فازها | `elysium/cycle.py`: `predicted_length`, `spread`, `ovulation_day`, `phase_of`, `compute` |
| هشدارهای ملایم (نامنظم، دیرکرد…) | `cycle.hints` + کلیدهای `hint_*` در `strings.js` |
| متن و زمان‌بندی یادآورها | `jobs.cycle_reminders` (بازه‌ی ۹ تا ۲۱) + `texts.py` (`n_cycle_*`) |
| سطح‌های اشتراک و آنچه همراه می‌بیند | `cycle.partner_card` + `share_*`/`sharedesc_*` |
| ظاهر | بلوک «چرخه» در `static/app.css` |
| پیام‌های آماده‌ی «مهربانی» | `CARE`/`CARE_EMOJI` در `v_cycle.js` + `cyc_*`/`cycm_*` |
| نمودارها | `curveChart` و بخش طول چرخه‌ها در `insightsView` (`v_cycle.js`) |

## ۸. چه چیزی آزمایش شد، چه چیزی نه

**اجرا و موفق (روی نسخه‌ی نهایی):**
- `python tests/test_api.py`: ۲۴ تست (۱۹ قبلی + ۵ تازه)، همه موفق.
- `python manage.py check`: بدون خطا (ترجمه‌ها کامل و هم‌خوان).
- سازگاری سینتکس با پایتون ۳٫۹ برای همه‌ی فایل‌های `.py`.
- تست دود فرانت با DOM شبیه‌سازی‌شده و **پاسخ‌های واقعیِ همین بک‌اند** (۹۴ بررسی، فارسی/جلالی و انگلیسی/میلادی): رندر همه‌ی تب‌ها، کلیک‌ها، ثبت سریع حال، برگه‌ها، تغییر ماه، سطح‌های اشتراک.
- ریاضی ماه‌های جلالی در ۱۴۴ ماه (۱۳۹۹ تا ۱۴۱۰) با `Intl` تقویم پارسی تطبیق داده شد.
- `cycle.patch` روی نسخه‌ی اصلی اعمال شد و نتیجه با درخت نهایی کاملاً یکسان بود.

**اجرا نشد (باید خودت انجام بدهی):**
- `python tests/e2e_browser.py` (مرحله‌ی 12b نوشته شده ولی کرومیوم در محیط من نبود).
- نگاه چشمی به طراحی در مرورگر و گوشی واقعی (انیمیشن حلقه، رنگ‌ها، چینش موبایل، تم‌های مختلف).
- دریافت واقعی اعلان تلگرام (منطق با OUTBOX تست شده، نه با ربات واقعی).

