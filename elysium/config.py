import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def _load_dotenv():
    env = ROOT / ".env"
    if not env.exists():
        return
    for line in env.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        v = v.split("  #")[0].strip().strip('"').strip("'")
        os.environ.setdefault(k.strip(), v)


_load_dotenv()


def _bool(name, default):
    return os.environ.get(name, str(int(default))).strip().lower() in ("1", "true", "yes", "on")


class Config:
    SECRET = os.environ.get("ELYSIUM_SECRET", "")
    BASE_URL = os.environ.get("ELYSIUM_BASE_URL", "http://localhost:5000").rstrip("/")
    DATA_DIR = Path(os.environ.get("ELYSIUM_DATA_DIR", ROOT / "data")).resolve()
    DB_PATH = DATA_DIR / "elysium.db"
    UPLOAD_DIR = DATA_DIR / "uploads"

    TELEGRAM_TOKEN = os.environ.get("TELEGRAM_TOKEN", "")
    TELEGRAM_BOT_USERNAME = os.environ.get("TELEGRAM_BOT_USERNAME", "").lstrip("@")
    TELEGRAM_WEBHOOK_SECRET = os.environ.get("TELEGRAM_WEBHOOK_SECRET", "")
    TG_ASYNC = _bool("ELYSIUM_TG_ASYNC", True)       # وب‌هوک/کرون در پس‌زمینه (جلوگیری از قفل‌شدن تک‌رشته‌ی uWSGI)
    CRON_SECRET = os.environ.get("ELYSIUM_CRON_SECRET", "")
    # سقف حجم پوشه‌ی data (دیتابیس + آپلودها + بکاپ‌ها) به مگابایت؛ ۰ = بدون سقف. روی میزبان با سهمیه‌ی دیسک (مثلاً ۵۱۲ مگ) تنظیم شود
    try:
        DATA_QUOTA_MB = max(0, int(os.environ.get("ELYSIUM_DATA_QUOTA_MB", "0") or 0))
    except ValueError:
        DATA_QUOTA_MB = 0

    GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "")
    GEMINI_MODEL = os.environ.get("GEMINI_MODEL", "gemini-flash-lite-latest")
    # سرور تک‌پردازه است؛ هر تماس کند با Gemini همه را معطل می‌کند. پس مهلت کوتاه و سقف همزمانی داریم
    AI_TIMEOUT = max(4, int(os.environ.get("ELYSIUM_AI_TIMEOUT", "12") or 12))
    AI_MAX_CONCURRENT = max(1, int(os.environ.get("ELYSIUM_AI_MAX_CONCURRENT", "2") or 2))

    COOKIE_SECURE = _bool("ELYSIUM_COOKIE_SECURE", BASE_URL.startswith("https"))
    ALLOWED_ORIGINS = [x.strip().rstrip("/") for x in os.environ.get("ELYSIUM_ALLOWED_ORIGINS", "").split(",") if x.strip()]   # مثلاً https://my-site.netlify.app وقتی Netlify جلوی سرور است
    ASYNC_NOTIFY = _bool("ELYSIUM_ASYNC_NOTIFY", False)     # پیش‌فرض: ارسال هم‌زمان (روی هاست اشتراکی نخ‌های پس‌زمینه ممکن است کشته شوند)
    TRUST_PROXY = _bool("ELYSIUM_TRUST_PROXY", BASE_URL.startswith("https"))   # پشت nginx/PythonAnywhere: روشن
    OPEN_REGISTRATION = _bool("ELYSIUM_OPEN_REGISTRATION", True)
    PLATFORM_INVITE = os.environ.get("ELYSIUM_PLATFORM_INVITE", "")
    ADMIN_USERS = {x.strip().lower() for x in os.environ.get("ELYSIUM_ADMIN_USERS", "").split(",") if x.strip()}      # نام‌کاربری مدیر(ها) برای صفحه‌ی مدیریت
    ADMIN_REQUIRE_2FA = _bool("ELYSIUM_ADMIN_REQUIRE_2FA", True)

    SESSION_IDLE_DAYS = 30
    SESSION_MAX_DAYS = 90
    INVITE_HOURS = 72
    MAX_CONTENT_LENGTH = 40 * 1024 * 1024

    # حجم مجاز هر نوع فایل (بایت)
    LIMITS = {"photo": 12 * 1024 * 1024, "video": 35 * 1024 * 1024,
              "audio": 25 * 1024 * 1024, "doodle": 5 * 1024 * 1024, "avatar": 3 * 1024 * 1024}


def validate(cfg=Config):
    problems = []
    if len(cfg.SECRET) < 32 or not cfg.SECRET.isascii():
        problems.append("ELYSIUM_SECRET تنظیم نشده یا کوتاه است. دستور «python manage.py init» یک .env امن می‌سازد.")
    return problems
