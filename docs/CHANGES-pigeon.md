# تغییرات «نامه با کبوتر» (۲۰۲۶-۱۰-۱۵) — محل دقیق هر تغییر

هیچ ویژگی قبلی حذف یا بازنویسی نشده؛ همه‌چیز افزودنی است. شماره‌ها خط‌های فایل **پس از تغییر**اند.
قانون برای هوش‌های مصنوعی دیگر: این بلوک‌ها را دست نزنید/پاک نکنید؛ فایل‌های «جدید» را کامل نگه دارید.

## فایل‌های جدید
- `elysium/pigeon.py` — منطق خالص (بدون Flask): فاصله (haversine)، کمان دایره‌ی عظیمه، گونه‌ها (classic/swift/veteran)، خطر، برنامه‌ی پرواز و سرنوشت (`plan`)، وضعیت لحظه‌ای (`progress`)، رویدادهای قابل‌نمایش (`visible_events`).
- `elysium/api_pigeon.py` — API: `GET /api/pigeons/plan`، `POST /api/pigeons`، `GET /api/pigeons`، `GET /api/pigeons/<id>`، `POST /api/pigeons/<id>/resend`. توابع کمکی: `resolve`, `tick`, `view`, `pulse_info`, `mini`.
- `static/js/v_pigeon.js` — صفحه‌ها: `#/pigeon` (نمای کلی)، `#/pigeon/new` (رها کردن)، `#/pigeon/<id>` (ردیاب زنده)، برگه‌ی ارسال دوباره.
- `static/js/pigeon_map.js` — نقشه‌ی رادار Canvas و ترسیم کبوتر (`createFlightMap`, `drawPigeon`, `slerp`).

## فایل‌های موجود (فقط این بخش‌ها اضافه/عوض شده)
| فایل | خط‌ها | چه شد |
|---|---|---|
| `elysium/db.py` | 257–286 | `SCHEMA_V3` (جدول `pigeons` + دو ایندکس) و افزوده شدن به `MIGRATIONS` |
| `elysium/__init__.py` | 45–46 | ثبت `api_pigeon` در import و `register_blueprint` |
| `elysium/api_content.py` | 12 | `from . import pigeon as P` |
| | 54–61، 66، 69–70 | `_pigeon_mini()` و فیلد `pigeon` در `_letter_view`؛ `scheduled_for` برای نامه‌ی کبوتری `None` |
| | 160–168 | `letter_edit`: ویرایش در حال پرواز ⇒ خطای `pigeon_in_flight`؛ نامه‌ی گم‌شده فقط متن را عوض می‌کند و پنهان می‌ماند |
| `elysium/jobs.py` | 9–10، 24–25 | `run_all` ← `api_pigeon.tick`؛ `scheduled_letters` اعلان عمومی نامه‌ی کبوتری را رد می‌کند |
| `elysium/api_social.py` | 131، 133–134 | `pulse` کلید `pigeons` را برمی‌گرداند |
| `elysium/texts.py` | 59–63 (fa)، 118–122 (en) | اعلان‌های `n_pigeon_*` |
| `elysium/selfcheck.py` | 14–19 | کلیدهای پویای `pg_*` در `DYN` (وگرنه `manage.py check` شکست می‌خورد) |
| `static/js/ui.js` | 69 | آیکون `bird` |
| `static/js/nav.js` | 9 | آیتم منو `["pigeon","bird","nav_pigeon"]` در گروه «گفت‌وگو» |
| `static/js/main.js` | 11، 18، 23، 104، 109–118، 129 | import `sfx/vibrate`، مسیر `pigeon` در `VIEWS`، `pigeonState`، `announcePigeons()` در `pulse`، پاک کردن در `stopTimers` |
| `static/js/v_letters.js` | 37، 41، 60، 99–100، 104 | چیپ وضعیت کبوتر در فهرست؛ دکمه‌ی «با کبوتر»؛ دکمه‌ی ردیابی در خواندن نامه؛ تب «معمولی | با کبوتر» هنگام نوشتن؛ پنهان شدن گزینه‌های ارسال برای نامه‌ی کبوتری |
| `static/js/v_home.js` | 1، 13، 32–42 | کارت زنده‌ی «کبوتر در پرواز» روی خانه |
| `static/js/strings.js` | 155–224 (fa)، 365–434 (en) | همه‌ی کلیدهای `pg_*` و `e_pigeon_in_flight`، `e_too_many_pigeons`، `e_city_missing_*`، `e_not_lost` |
| `static/app.css` | 378–481 | بخش «نامه با کبوتر» (کلاس‌های `.pg-*`) |
| `tests/test_api.py` | 27، 258–333 | متد `put` در `Client` و تست `test_pigeon_letters` |

## قواعد رفتاری (برای عدم تداخل)
- نامه‌ی کبوتری یک ردیف عادی در `letters` است با `notified=0` و `notify_at=زمان رسیدن`؛ اگر کبوتر قرار است بمیرد `notify_at=2999-01-01` (`pigeon.FAR_FUTURE`) تا هرگز برای گیرنده باز نشود. به این دو ستون دست نزنید.
- سرنوشت (`fate`, `die_frac`, `die_cause`, `events` بعدی) هرگز پیش از رخ دادن به کلاینت نمی‌رود؛ `view()` فقط وضعیت «تا همین لحظه» می‌دهد و `risk` تا پایان پرواز `null` است.
- مختصات شهرها در پاسخ به ۲ رقم اعشار گرد می‌شود (مرکز شهر، نه آدرس).
- هر نفر حداکثر ۳ کبوتر هم‌زمان؛ ۱۲ پرواز در ساعت.

---
## Merged from elysium-v3_1.zip (2026-10-15)
Copied as-is: elysium/api_auth.py (`_audio`, `audio` in `_config`), bot.py (`/invite`), config.py (`ASYNC_NOTIFY`), notify.py, manage.py, static/js/sfx.js, static/js/v_sky.js, README*.md, tools/*, static/audio/.
3-way merged (no overlap with pigeon blocks): elysium/api_social.py (sky `one_side`, line ~167), elysium/texts.py (`b_invite`, `invite_*`), static/js/main.js (`setAssets` import + call), static/js/strings.js (`sky_unavailable`), tests/test_api.py.

---
## Netlify front door (2026-10-15)
NEW: netlify.toml, tools/build_front.py (builds dist/ + _redirects proxy to backend).
elysium/config.py: `ALLOWED_ORIGINS` (env ELYSIUM_ALLOWED_ORIGINS) above `ASYNC_NOTIFY`.
elysium/security.py `check_csrf_and_origin`: origin also accepted if listed in `Config.ALLOWED_ORIGINS`.
.env.example: ELYSIUM_ALLOWED_ORIGINS line. .gitignore: dist/.

## tools/migrate_legacy.py (2026-10-15)
New flag `--only-media`: runs only the memories/songs download block (the rest wrapped in `if not a.only_media:`), so media can be imported later without duplicating letters/reasons.

## elysium/notify.py (2026-10-15)
`tg()` and `download_file()` retry up to 4 times on `requests.exceptions.ConnectionError` (incl. ProxyError; PythonAnywhere's proxy sometimes answers 503). `import time` added at top.

---
## Cycle merged in (2026-10-15) — details in CHANGES-cycle.md
NEW: elysium/cycle.py, elysium/api_cycle.py, static/js/v_cycle.js.
db.py: `SCHEMA_V4` = cycle tables (V3 stays pigeons); `MIGRATIONS = [V1..V4]`. An existing DB at user_version 3 upgrades automatically.
__init__.py registers both `api_pigeon` and `api_cycle`; jobs.py `run_all` has both "pigeons" and "cycle"; selfcheck.py DYN has both sets of prefixes; main.js VIEWS has `pigeon` and `cycle`; v_home.js has both cards.
tests/e2e_browser.py step 12b: `B.reload()` instead of a second `B.goto` to the same hash (goto to the same hash doesn't reload the page).

---
## Emotional canvas ("feelings") merged in (2026-10-16) — details in CHANGES-feelings.md
NEW: elysium/api_feelings.py, elysium/push.py, static/js/paint.js, static/js/v_feelings.js, static/sw.js (+ GET /sw.js route in __init__.py).
db.py: `SCHEMA_V5` = feelings/feeling_palettes/push_subs (the feelings package called it V3; renumbered because 3=pigeons, 4=cycle). `MIGRATIONS = [V1..V5]`.
Merged into: __init__.py (api_feelings, push), notify.py (notify_photo), texts.py, services.py (counts_unread feelings), api_space.py (export), selfcheck.py DYN (nav_ + fl_*), requirements.txt/tools/install_deps.py (pywebpush), nav.js (feelings item in "talk"), main.js (VIEWS, lastFeelings, SW messages), v_home.js, strings.js, app.css, tests (feelings tests use chat ids 5242/5141/5343 to avoid clashing with the bot test's 4242).

## Mobile fix (2026-10-16) — static/app.css, end of file ("موبایل: اصلاح منوی پایین…")
Root cause: `:root.night-owl body { filter: … }` (active after midnight) made `body` a containing block for every `position: fixed` element, so the bottom dock and side drawer scrolled away with the page. The filter rule was removed from its old place (line ~354) and replaced by a fixed `body::after` overlay with `backdrop-filter`.
Side drawer: only `.nav` scrolls; `.brand` and `.side-foot` (user + logout) stay visible; compact paddings for screens shorter than 740px.

## Stray "=======" line fixed in app.css (it had broken the :root --ph-* variables of the cycle section in final3).

## Cycle: partner-side view for users who don't track (V6)
- `db.py`: `SCHEMA_V6` (`ALTER TABLE cycle_settings ADD COLUMN watch_partner INTEGER NOT NULL DEFAULT 1`), appended to `MIGRATIONS` (now V1..V6).
- `cycle.py`: `DEFAULTS["watch_partner"]=1`; `partner_card()` also returns `notify` (partner turned "tell my partner" on) and `remind_days`.
- `api_cycle.py`: `BOOLS` includes `watch_partner`.
- `jobs.py` `cycle_reminders`: partner reminders are sent only if the receiving partner's `watch_partner` is on.
- `static/js/v_cycle.js`: `render()` opens the "partner" tab by default when the user doesn't track and has a partner (`mkSeg()`); new `watchPanel()` (switch + status) shown in the partner tab and in settings; onboarding gets a "just show my partner" link.
- `static/js/strings.js`: `cy_watch_title/label/hint/on/off`, `cy_just_partner` (fa + en).
- tests: `test_cycle_viewer_without_tracking`; e2e step 12b opens `#/cycle/today`.

## AI assistant chat box in the site (no migration)
- NEW `elysium/api_ai.py`: `POST /api/ai/chat` {text, history} -> {reply}. `@sec.in_space`, 40 msgs/hour/user, errors `ai_unavailable` (503, no GEMINI_API_KEY), `ai_fail` (502), `empty`. Space events are sent to the model only if the space turned on the "companion" switch (`spaces.ai_enabled`). `[ALERT]` handling like the bot (partner notified only with `mood_alerts`, never the text). History is NOT stored on the server: the browser sends the last 10 turns.
- `elysium/ai.py`: shared `_generate()`; `reply()` (Telegram) unchanged in behavior; NEW `site_reply()`, `SITE_SYSTEM`, `SITE_GUIDE` (fa/en list of pages — update it when a page is added/removed).
- `elysium/__init__.py`: `api_ai` added to the import and blueprint tuple.
- NEW `static/js/ai_chat.js` (floating button + panel; history in localStorage per user id); `static/js/main.js`: `aiChat` mounted in `start()` when `S.config.ai_available`, unmounted in `showAuth()`.
- `static/app.css`: end of file, block "دستیار هوشمند" (`.aic*`).
- `static/js/strings.js`: `aic_*`, `e_ai_unavailable`, `e_ai_fail`, `e_empty` (fa + en).
- tests: `test_ai_site_chat`; e2e step 12d (Gemini mocked).
- Needs `GEMINI_API_KEY` in the server `.env` (+ Reload); without it the button does not appear.

## Telegram bot in groups + fun commands (migration V7)
- `db.py`: `SCHEMA_V7` (`tg_groups`: chat_id PK (negative for groups), space_id, title, lang, daily, last_daily, linked_by, created_at), `MIGRATIONS` now V1..V7.
- NEW `elysium/fun.py`: static content banks (question, wyr, truth, dare, dateidea, love, love-meter) in fa/en; `pick(kind, lang, seed)`.
- NEW `elysium/bot_group.py`: group + private fun handling. Commands for everyone: /game /question /wyr (native poll) /truth /dare /dateidea /love /match /dice /poll /help /link; members of the linked space only: /days /couple /reason /memory /song /ask (Gemini) /daily /lang /unlink. Auto-link when a space member adds the bot; `/start grp_<code>` from the site's "add to group" link; `my_chat_member` (added/removed), `migrate_to_chat_id`; per-chat rate limit 40/min; commands addressed to other bots (`/x@other`) ignored; `daily_posts()` = 09:00-22:00 space-time morning message once a day (today's events + upcoming + question of the day).
- Privacy: groups never show letters, vault, feelings, cycle; space commands check `from.id` == a user's `tg_chat_id` in the group's space.
- `bot.py`: imports `bot_group`; `handle_update` routes `my_chat_member`, group messages, group/`fun:` callbacks; private chat: `bot_group.on_private_fun` (before COMMANDS) serves /game /question /wyr /truth /dare /dateidea /love /match /dice /poll /ask /days /couple.
- `jobs.py` `run_all`: `"groups": bot_group.daily_posts(db)`.
- NEW `elysium/api_groups.py`: `GET /api/tg/groups`, `POST /api/tg/groups/code` (needs Telegram linked), `PATCH|DELETE /api/tg/groups/<int(signed=True):chat_id>` (negative ids!). Registered in `__init__.py`.
- `manage.py set-webhook`: `allowed_updates` now includes `my_chat_member`; registers group command menus (scope all_group_chats). RUN `python manage.py set-webhook` again after deploying.
- `static/js/v_settings.js`: `tgGroups()` panel on settings/telegram; `strings.js` (`tg_group*`, `ev_tg_group_*`, `e_tg_not_linked`); `app.css` (`.tg-group`); `selfcheck.py` (audit events).
- tests: `test_bot_groups`, `test_fun_content_parity`; e2e step 12e.

## بازی‌های ربات V2 (دسته‌بندی، کوییز، چیستان، دوز…)
- `elysium/fun_fa.py` و `elysium/fun_en.py` (جدید): همه‌ی محتوا با ساختار `DATA[نوع][دسته]`؛ افزودن مورد = یک خط به فهرست مناسب در هر دو فایل.
- `elysium/fun.py`: `CATS`, `CAT_LABEL`, `items()`, `pick(kind, lang, cat=None, seed=None)`.
- `elysium/bot_games.py` (جدید): دوز (XO، مقابل ربات در چت خصوصی / دونفره در گروه، بدون ذخیره‌ی وضعیت) و سنگ‌کاغذ‌قیچی.
- `elysium/bot_group.py`: پنل گروه‌بندی‌شده، منوی دسته (`menu:<نوع>`)، `fun:<نوع>:<دسته>`، دکمه‌ی «جواب» (`rv:`)، دستورهای تازه `/quiz /riddle /movie /never /mlt /challenge /fal /xo /rps`، چالش روز در پیام صبحگاهی.
- `elysium/bot.py`: callbackهای `menu: xo: rps: rv:` به ماژول گروه می‌روند. `manage.py`: منوی دستورهای گروه (برای ثبت: `python manage.py set-webhook`).
- `tests/test_api.py`: `test_fun_content_parity` به‌روز، `test_bot_games_v2` جدید.

## چرخه: پیش‌فرض برای همراه (مردها)
- `static/js/v_cycle.js` (`onboarding`): اگر همراه وجود دارد، دکمه‌ی اصلی «فقط وضعیت همراهم را ببینم» است و «شروع ردیابی» ghost می‌شود. متن در `strings.js` (`cy_just_partner`). `tests/e2e_browser.py` خط ۲۱۸: انتخابگر `.cy-intro button.btn`.

## جنسیت (V8) و چرخه‌ی مردها
- `elysium/db.py`: `SCHEMA_V8` (`users.gender`، پیش‌فرض خالی؛ مهاجرت خودکار).
- `elysium/api_auth.py` (`profile_update`): `gender` ∈ {"", female, male}؛ با «male» ردیابی چرخه‌ی کاربر خاموش می‌شود. `elysium/services.py` (`user_public`): فیلد `gender`.
- `elysium/api_cycle.py` (`settings_put`): فعال‌کردن ردیابی برای male ← ۴۰۹ `cycle_not_for_male`.
- `static/js/v_cycle.js`: برای male فقط تب‌های «همراه» و «تنظیمات» (فقط پنل دیدن وضعیت همراه)؛ در معرفی لینک «من مرد هستم». `static/js/v_settings.js` (`profile`): انتخاب جنسیت. متن‌ها در `strings.js`.
- `tests/test_api.py`: `test_cycle_gender_male`.

## خط زمانی مشترک (مسیر / تقویم / ماه‌ها)
- `elysium/api_timeline.py` (جدید) و ثبت در `elysium/__init__.py`: `GET /api/timeline`؛ ادغام شروع داستان، رویدادها و سالگردهای گذشته، خاطره، نامه، آهنگ، دلیل، یادگاری، احساس، نقاشی، کبوتر و نقاط عطف (۵۰/۱۰۰/۲۰۰/… روز) + «در راه است». نامه‌ی قفل‌شده و دلیل آشکارنشده بدون متن؛ گاوصندوق و چرخه نیست.
- `static/js/v_timeline.js` (جدید): سه تب، فیلتر نوع، آمار؛ مسیر در `static/js/main.js` (`timeline`) و منو در `static/js/nav.js` (گروه «ما»: «خط زمان»).
- `static/app.css`: بخش «خط زمانی» انتهای فایل. `static/js/strings.js`: کلیدهای `tl_*` و `nav_timeline`. `elysium/selfcheck.py`: `DYN` برای `tl_k_`، `tl_tab_`، `nav_timeline`.
- `tests/test_api.py`: `test_timeline`. `tests/e2e_browser.py`: مرحله‌ی 12f؛ انتخابگر مرحله‌ی چرخه `.cy-intro .actions button`.

## گاوصندوق جدید، صورت فلکی مشترک، نقشه‌ی مشترک، بکاپ و مانیتور، راهنمای رمز
- **گاوصندوق:** `static/js/v_vault.js` بازنویسی شد (در فولادی SVG با شماره‌گیر، لرزش در جواب غلط، انیمیشن باز شدن + ذرات، تایپ تدریجی راز، ویزارد ۳مرحله‌ای با پیش‌نمایش زنده‌ی نرمال‌سازی جواب و هشدار جواب ضعیف). CSS بخش «گاوصندوق» انتهای `static/app.css`؛ رشته‌ها `vlt_*`.
- **رمز حساب:** `static/js/auth.js` (`pwMeter`): نوار قدرت + چک‌لیست زنده زیر رمز در ثبت‌نام و بازیابی؛ رشته‌های `pw_*`.
- **صورت فلکی:** `elysium/api_constellation.py` + `SCHEMA_V9` (`stars`, `star_links`, `spaces.sky_name`)؛ `static/js/v_constellation.js` بازنویسی شد (آسمان مشترک ماندگار، ستاره‌گذاری، وصل‌کردن، نام آسمان، شهاب، اعلان `n_star`). بازیِ قدیمی در دکمه‌ی «بازی ستاره‌ها» مانده؛ نمایش تصادفی روی صفحه‌ی خانه (`main.js`) حذف شد.
- **نقشه‌ی مشترک:** `elysium/api_places.py` + `SCHEMA_V10` (`places`)، `static/js/v_map.js`، `static/js/worldmask.js` (ماسک خشکی ۲ درجه‌ای برای نقشه‌ی نقطه‌چین بدون تایل). منو: گروه «ما» ← «نقشه‌ی ما».
- **بکاپ و مانیتور:** `elysium/ops.py`: بکاپ روزانه‌ی gzip در `data/backups` (۷ تای آخر) از `jobs.run_all`؛ ضربان کرون؛ `GET /hooks/health?key=<CRON_SECRET>` (۲۰۰ سالم / ۵۰۳ مشکل)؛ هشدار تلگرامی به مدیر با `ELYSIUM_ADMIN_TG_ID`؛ ارسال هفتگی بکاپ به تلگرام مدیر با `ELYSIUM_BACKUP_TO_ADMIN=1`. دستورهای `python manage.py backup` و `python manage.py health`. خطای هر کار در `run_all` جدا مهار می‌شود.
- تست‌ها: `test_constellation`, `test_places_map`, `test_ops_backup_health`؛ e2e مراحل ۹، ۱۲، ۱۲g به‌روز/جدید.

## با هم: ماموریت‌های هفتگی، رؤیاها، ژورنال، مرور سال (V11)
- `elysium/db.py`: مهاجرت V11 (جدول‌های `dreams`, `mission_done`, `journal`).
- `elysium/missions.py` (فهرست ۲۴تایی fa/en، ۵ ماموریت در هفته، سطح‌ها)، `elysium/api_together.py` (`/api/missions`, `/api/dreams`, `/api/journal`)، `elysium/api_wrapped.py` (`/api/wrapped?year=`)؛ ثبت در `elysium/__init__.py`.
- ژورنال: یادداشت همراه تا وقتی همان روز ننوشته‌ای قفل است و متنش به مرورگر نمی‌رسد. Wrapped فقط شمارش است.
- فرانت: `static/js/v_missions.js`, `v_dreams.js`, `v_journal.js` (+کتابچه‌ی چاپی ماه), `v_wrapped.js`؛ مسیرها در `main.js` (VIEWS)، گروه «با هم» در `nav.js` (GROUPS)، متن‌ها در `strings.js` (بعد از `cy_just_partner`)، استایل در انتهای `static/app.css`، کلیدهای پویا در `selfcheck.py` (DYN).
- `texts.py`: `n_star`, `n_place`, `n_dream`, `n_dream_done`, `n_mission`.
- تست‌ها: `test_together_missions_dreams_journal`, `test_wrapped`؛ e2e گام 12h.

## قفل برنامه (PIN)، PWA، خروجی کامل‌تر
- `static/js/lock.js` (جدید): PIN ۴ تا ۸ رقمی، هش PBKDF2 فقط در localStorage همین دستگاه؛ قفل بعد از N دقیقه پس‌زمینه‌بودن؛ ۵ اشتباه = صبر فزاینده؛ «فراموشی PIN» = خروج از حساب. فراخوانی در `main.js` (بخش راه‌اندازی، `initLock`).
- `static/js/v_settings.js`: تابع `pinSection()` و ردیف «نصب روی گوشی» در `security()`؛ `main.js`: ذخیره‌ی `beforeinstallprompt`.
- PWA: `static/manifest.webmanifest`، `static/icon-192.png`، `static/icon-512.png`، لینک‌ها در `index.html`؛ `elysium/__init__.py` نوع MIME مانیفست.
- `elysium/api_space.py` (`/api/export`): افزودن places، dreams، journal (فقط خودت)، stars، mission_done.
- استایل `.lk-*` در انتهای `static/app.css`؛ متن‌های `lk_*` و `pwa_*` در `strings.js`.

## ربات: ثبت سریع، ماموریت‌ها، دونفره، پیشنهاد، خلاصه‌ی هفتگی (V12)
- `elysium/db.py`: مهاجرت V12 (`duo_answers`, `weekly_sent`).
- `elysium/bot_quick.py` (جدید): `/dream`, `/journal` (به یادداشت امروز اضافه می‌کند)، `/star`، `/missions` (دکمه‌های `ms:<n>`)، `/duo` (سؤال روزانه؛ جواب هر نفر تا وقتی هر دو جواب ندهند دیده نمی‌شود)، `/tip` (با Gemini اگر فعال باشد، وگرنه ایده‌ی قرار)، `weekly_summary` (یکشنبه بعد از ۱۸ به وقت فضا، فقط شمارش، یک بار در هفته).
- اتصال‌ها: `elysium/bot.py` (`on_message`: قبل از `bot_group.on_private_fun`؛ حالت `duo`؛ `handle_update`: پیشوند `ms:`)، `elysium/jobs.py` (گام `weekly`)، `manage.py` (منوی فرمان‌ها؛ بعد از pull یک بار `python manage.py set-webhook`)، `elysium/texts.py` (کلیدهای `q_*`, `ms_*`, `duo_*`, `tip_*`, `wk_*`, `n_duo`).
- تست: `test_bot_quick_duo_weekly`.

## صفحه‌ی معرفی (لندینگ)
- `static/js/landing.js` (جدید): قهرمان صفحه نقشه‌ی نقطه‌ای جهان با نامه‌ی در پرواز بین دو شهر (از `worldmask.js` و `slerp`)؛ بخش‌ها: ویژگی‌ها (شبکه‌ی نامتقارن)، ربات تلگرام (گفت‌وگوی نمونه)، حریم خصوصی، دعوت پایانی با آسمان ستاره‌ای. دوزبانه (کلیدهای `ld_*`) و `prefers-reduced-motion` رعایت می‌شود.
- `static/js/main.js` (`showAuth`): بازدیدکننده‌ی بدون حساب با آدرس خالی یا `#/welcome` اول لندینگ را می‌بیند؛ لینک دعوت (`#/join/…`) مستقیم به ثبت‌نام می‌رود. `static/js/auth.js`: `renderAuth(root, onDone, mode)` برای باز شدن مستقیم ثبت‌نام/ورود.
- استایل `.ld-*` در انتهای `static/app.css`؛ تست e2e گام 12j.

## فونت فارسی و رفع صفحه‌ی خالی ماموریت‌ها
- `static/app.css`: `:root[lang="fa"]` حالا `--f-display` و `--f-read` را Vazirmatn می‌گذارد (به‌جای Aref Ruqaa و Noto Naskh) و عنوان‌ها `font-weight:700` و فاصله‌ی خط بازتر؛ متن نامه‌ها `line-height:2.1`.
- `static/js/v_missions.js`: بعد از تیک، صفحه از سرور دوباره خوانده می‌شود (نه از پاسخ POST)، جلوه‌ها در try جدا هستند و خطای رندر به‌جای صفحه‌ی خالی پیام و دکمه‌ی «تلاش دوباره» نشان می‌دهد. `replaceChildren(..., null)` که متن «null» را وارد صفحه می‌کرد (ماموریت‌ها و ژورنال) با `.filter(Boolean)` اصلاح شد.
- e2e: بررسی نبودن «null» و کامل‌شدن همان ماموریت توسط همراه.

## مشاور رابطه، یادآورهای ربات، پوسته‌ی آفلاین (V13)
- `elysium/api_advisor.py` (جدید، `POST /api/advisor` با `kind`: date/talk/reconnect/love/surprise و `note` اختیاری): با Gemini اگر فعال باشد، وگرنه از فهرست‌های `fun`. به مدل فقط روز با هم، پیوستگی و متن اختیاری کاربر می‌رسد. ثبت در `elysium/__init__.py`.
- فرانت: `static/js/v_advisor.js`، مسیر در `main.js`، آیتم «مشاور رابطه» در گروه «با هم» (`nav.js`)، متن‌های `adv_*`، `selfcheck.py` (DYN: `adv_k_`).
- `elysium/db.py`: V13 (`reminders`). `elysium/bot_quick.py`: `/remind` (`20:30`، `2h/30m/3d`، `فردا 09:00`، `2026-11-02 18:00`؛ پیشوند `همراه`/`هردو`)، `/reminders` با دکمه‌ی حذف (`rm:`)، `reminders_due` (گام `reminders` در `jobs.py`). منوی فرمان‌ها در `manage.py` (دوباره `set-webhook`).
- `static/sw.js`: کش «network-first» فقط برای `/`، `/index.html` و `/static/*`؛ هیچ API یا داده‌ی کاربر کش نمی‌شود. ثبت Service Worker هنگام ورود در `main.js`.
- تست‌ها: `test_reminders_and_advisor`؛ e2e گام 12k.

## Admin dashboard (aggregates only)
- `elysium/api_admin.py` (new): `/api/admin/stats`, `/api/admin/backup`, `/api/admin/test_alert`. Non-admin gets 404; admin without 2FA gets 403 `admin_needs_2fa`; actions need password re-entry; visits and actions are audited. Only counts are returned (no usernames, names, text, files, IPs, Telegram ids).
- `elysium/config.py`: `ADMIN_USERS`, `ADMIN_REQUIRE_2FA`. `services.user_public`: `is_admin`.
- `static/js/v_admin.js` (new), route `admin` in `main.js`, item in `nav.js` ("me" group), strings `adm_*`, `selfcheck.py` DYN, CSS `.adm-*`.
- Tests: `test_admin_dashboard_privacy`, e2e step 12l.
- Setup: put `ELYSIUM_ADMIN_USERS=<your username>` in `.env`, enable 2FA on that account (or `ELYSIUM_ADMIN_REQUIRE_2FA=0`), then Reload.

## Sahel font, overflow, profile menu, landing back
- `static/app.css`: `@font-face` SahelH (Black) / SahelB (Bold) from jsDelivr (rastikerdar/sahel-font v3.4.0); `:root[lang=fa]` `--f-display`/`--f-read` and `.ld[dir=rtl]` use them, Vazirmatn is the fallback. Appended block "رفع سرریز و خوانایی": `.sheet`/`.codebox` no longer overflow on phones (2FA key wraps), `.menu-pop` is opaque.
- `static/js/main.js`: entering auth from the landing pushes `#/login`; Back returns to the landing (`authMode` + `hashchange`); after login the `#/login` entry is replaced.
