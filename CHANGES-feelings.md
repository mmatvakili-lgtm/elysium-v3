# بوم احساسی (Emotional Canvas) روی Elysium v3 — گزارش دقیق تغییرات

> این فایل برای دادن به هوش‌های مصنوعی/توسعه‌دهنده‌های دیگر نوشته شده. همه‌ی تغییرات روی ساختار خودِ v3 انجام شده
> (نشست+CSRF، فضا (space)، migration، i18n دوزبانه، CSP، تست‌های موجود). فایل `feelings.patch` همین تغییرات را به‌صورت
> `diff -ruN` دارد: `cd elysium && patch -p1 < feelings.patch`.

## ۰. خلاصه‌ی ویژگی
صفحه‌ی `#/feelings` (منوی «گفت‌وگو ← بوم احساسی»): بوم آزاد، کادرهای رنگ‌آمیزی‌شونده (درصد پرشدگی + شدت مستقل ۱ تا ۵)،
ایموجی و جلوه‌ی قلم (`solid soft glow glitter hearts dots`)، ارسال دوطرفه (فقط بین دو نفرِ یک space)، صندوق ورودی، تاریخچه،
پاسخ با ایموجی/نقاشی، «زبان احساسی» شخصی هر کاربر (پالت)، و اطلاع‌رسانی **مستقل**: تلگرام (عکس کارت + لینک مستقیم) و Web Push.

## ۱. فایل‌های جدید (۵ فایل)
| فایل | نقش |
|---|---|
| `elysium/api_feelings.py` | Blueprint `feelings` (`/api/feelings*`): پالت، ساخت/فهرست/نمایش/دیده‌شد/حذف، اعتبارسنجی، اعلان به همراه |
| `elysium/push.py` | Blueprint `push` (`/api/push/*`) + کلیدهای VAPID + ارسال Web Push (`deliver`, `notify_user`, `available`, `keys`) |
| `static/js/paint.js` | موتور نقاشی (`Surface`, `bindPointer`, `buildCard`, `EFFECTS`) — بدون وابستگی |
| `static/js/v_feelings.js` | نمای SPA (`export async function render(el, arg)`)؛ تب‌ها: ارسال / صندوق ورودی / تاریخچه / زبان ما + اعلان گوشی |
| `static/sw.js` | Service Worker فقط برای push (کش ندارد)؛ سرو‌شده از `/sw.js` |

## ۲. فایل‌های تغییرکرده (محل دقیق، شماره‌ی خط‌ها در فایل جدید)
| فایل | خط‌ها | تغییر |
|---|---|---|
| `elysium/db.py` | 257–294 | `SCHEMA_V3` (جدول‌های `feelings`, `feeling_palettes`, `push_subs` + ایندکس‌ها) و `MIGRATIONS = [V1, V2, V3]` |
| `elysium/__init__.py` | 45–46, 72–78 | ثبت blueprintهای `api_feelings` و `push` در حلقه‌ی ثبت؛ مسیر `GET /sw.js` (هدر `Service-Worker-Allowed: /` و `Cache-Control: no-cache`) قبل از `/static/<path:p>` |
| `elysium/notify.py` | 78–106 | `_photo_task` و `notify_photo(user, key, path, markup="site", **kw)` — ارسال `sendPhoto` با کپشن، در صورت خطا فال‌بک به متن؛ در حالت تست در `OUTBOX` ثبت می‌شود با نام `"notify_photo"` |
| `elysium/texts.py` | 65–68 (fa), 123–125 (en) | کلیدهای `n_feeling`, `push_feeling_title`, `push_feeling_body`, `push_test_title`, `push_test_body` (هر دو زبان، هم‌کلید) |
| `elysium/services.py` | 113–114 | `counts_unread` حالا `feelings` هم برمی‌گرداند (مبنای نشانک منو، `/api/pulse` و صفحه‌ی خانه) |
| `elysium/api_space.py` | 122, 132–133 | خروجی export شامل `feelings` و فایل‌های کارتشان |
| `elysium/selfcheck.py` | 9–10, 64, 70 | `DYN`: `nav_`+`feelings`، `fl_tab_`, `fl_fx_`, `fl_box_`؛ بررسی اختیاری بسته‌ی `pywebpush` با هشدار |
| `requirements.txt` | 7 | `pywebpush>=2.0` |
| `tools/install_deps.py` | 21, 87 | `pywebpush` در بسته‌های اختیاری + متن هشدار |
| `static/js/nav.js` | 9, 91, 93–94 | آیتم `["feelings","palette","nav_feelings"]` در گروه «گفت‌وگو»؛ `setBadges` پارامتر `feelings` را می‌گیرد |
| `static/js/main.js` | 10, 17, 21, 100–101, 120–123 | import `sfx`؛ متغیر `lastFeelings`؛ مسیر `feelings` در `VIEWS`؛ توست «احساس تازه» در `pulse()`؛ شنونده‌ی پیام‌های Service Worker (`navigate`, `push`) |
| `static/js/v_home.js` | 36 | لینک «N احساس تازه» در فهرست صندوق خانه |
| `static/js/strings.js` | 155–180 (fa), 321–346 (en) | کلیدهای `nav_feelings`, `fl_*`, `unread_feelings`, `e_empty_feeling`, `e_bad_frames`, `e_bad_palette`, `e_feeling_not_found`, `e_push_unavailable`, `e_bad_subscription` |
| `static/app.css` | 378–433 | بلوک انتهایی با پیشوند `fl-*` (فقط از متغیرهای تم پروژه) |
| `README.md` / `README.en.md` | 151–161 / 149–159 | بخش ۶.۱ بوم احساسی و اعلان گوشی |
| `tests/test_api.py` | 315–445 | ۳ تست جدید: `test_feelings_flow`, `test_push_notifications`, `test_feelings_export_and_service_worker` |
| `tests/e2e_browser.py` | 216–309 | بخش `12b)` (۱۹ بررسی مرورگر)؛ قبل از بخش ۱۳ |

## ۳. قرارداد API (همه نیاز به نشست + هدر `X-CSRF-Token` برای نوشتن؛ همه با `@sec.in_space` یا `@sec.auth`)
| متد و مسیر | بدنه | پاسخ / خطا |
|---|---|---|
| `GET /api/feelings/palette` | — | `{mine, partner|null, defaults}` (نام‌های پیش‌فرض به زبان کاربر) |
| `PUT /api/feelings/palette` | `{palette:[{key,color,name,meaning,emoji,effect}]}` (۱ تا ۱۲) | `{palette}` / `bad_palette` |
| `POST /api/feelings` | multipart: `card`(PNG اختیاری), `frames`(JSON), `emoji`, `intensity`(1-5), `note`(≤120), `reply_to` | `{feeling}` / `empty_feeling`, `bad_frames`, `feeling_not_found`(404), `bad_file`, `too_big`(413), `rate_limited`(429، ۶۰ در ساعت) |
| `GET /api/feelings?box=all\|sent\|received\|unseen&before=<id>&limit≤40` | — | `{feelings, has_more, unseen}` |
| `GET /api/feelings/<id>` | — | `{feeling}` / 404 |
| `POST /api/feelings/<id>/seen` | — | `{ok, unseen}` (فقط برای گیرنده اثر دارد) |
| `DELETE /api/feelings/<id>` | — | فقط فرستنده؛ فایل‌ها هم پاک می‌شوند |
| `GET /api/push/config` | — | `{available, key, devices}` |
| `POST /api/push/subscribe` | `{endpoint(https), keys:{p256dh,auth}}` | `{devices}` / `push_unavailable`(409), `bad_subscription` (حداکثر ۸ دستگاه) |
| `POST /api/push/unsubscribe` | `{endpoint}` | `{ok}` |
| `POST /api/push/test` | — | `{result:{sent,failed,removed,subs}}` |
| `GET /sw.js` | — | Service Worker |

شیء `feeling`: `{id, mine, emoji, intensity, note, frames:[{key,color,name,emoji,effect,fill,intensity}], reply_to, created_at, seen_at, url, thumb}`
(`url`/`thumb` مسیرهای `/api/f/<space>/<file>` موجودند؛ احراز هویت و ایزوله‌سازی space همان قبلی).

## ۴. قواعدی که حتماً رعایت شده (برای تغییرات بعدی)
- **CSP**: `script-src 'self'`، بدون `style` درون‌خطی در HTML. استایل پویا فقط از طریق `h(..., {style:{...}})` (CSSOM) — هرگز `setAttribute("style")`.
- **i18n**: هر کلید باید در `fa` و `en` باشد و فقط حروف کوچک/عدد/زیرخط؛ کلیدهای پویا (`t("fl_tab_"+k)`) باید در `DYN` فایل `elysium/selfcheck.py` ثبت شوند. بررسی: `python manage.py check`.
- **Python ≥ 3.9** (CI روی 3.9 و 3.12): بدون `X | Y` در نوع‌ها و بدون `match`.
- **فایل‌ها** فقط از طریق `files.save_upload(..., {"photo"}, "doodle")` (تشخیص نوع، حجم، حذف EXIF، thumb).
- **اعلان‌ها**: تلگرام از `notify`/`notify_photo` (به `tg_notify` و `tg_chat_id` کاربر احترام می‌گذارد)، push از `push.notify_user`؛ هر کدام در try/except جدا و در رشته‌ی پس‌زمینه؛ خطای یکی هرگز ذخیره‌ی احساس یا کانال دیگر را خراب نمی‌کند.
- کلیدهای VAPID در `data/vapid_private.pem` (ایگنور گیت؛ اسکن راز `manage.py prepublish` تمیز است).
- هیچ audit-event جدیدی اضافه نشد (چون `ev_*` ترجمه می‌خواهد).

## ۵. اجرای تست
```
python tests/test_api.py        # ۲۲ تست (۱۹ قبلی + ۳ جدید)
python tests/e2e_browser.py     # ۴۹ بررسی (۳۰ قبلی + ۱۹ جدید)
python manage.py check          # ترجمه‌ها، import ها، بسته‌ها
```
نتیجه‌ی آخرین اجرا: ۲۲/۲۲ و ۴۹/۴۹ موفق، بدون خطای کنسول؛ `check` و اسکن راز تمیز (به‌جز نبودنِ `.env` در محیط آزمایش).

## ۶. آنچه تأیید نشده
- کتابخانه‌ی واقعی `pywebpush` در محیط آزمایش نصب نبود: منطق ارسال با تابع جعلی (و کلید VAPID واقعی) تست شد؛ ارسال واقعی به سرویس‌های push باید روی سرور خودتان با دکمه‌ی «تست اعلان» دیده شود.
- ارسال واقعی به API تلگرام انجام نشد (حالت `OUTBOX`)؛ ساختار درخواست `sendPhoto` همان الگوی `tg()` موجود است.
- آیفون: اعلان فقط بعد از «Add to Home Screen» (قید خودِ iOS). حساب رایگان PythonAnywhere دسترسی خروجی را محدود می‌کند؛ اگر push نرسید، تلگرام جداگانه کار می‌کند.
