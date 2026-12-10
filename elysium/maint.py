"""خاموش/روشن کردن سایت. وضعیت «خاموش» در دو جا نگه داشته می‌شود تا یکی خراب شد دیگری کار کند: فایل data/MAINTENANCE و ردیف maint در جدول app_flags.
فقط /api/ بسته می‌شود؛ webhook تلگرام باز می‌ماند تا بتوان با /on دوباره روشن کرد."""
import logging

from .config import Config

log = logging.getLogger("elysium.maint")


def _p():
    return Config.DATA_DIR / "MAINTENANCE"


def _file_on():
    try:
        return _p().exists()
    except OSError:
        return False


def _db_on():
    try:
        from .db import get_db
        return get_db().execute("SELECT v FROM app_flags WHERE k='maint'").fetchone() is not None
    except Exception:
        return False


def is_on():
    return _file_on() or _db_on()


def set_off(off):
    """off=True → سایت خاموش (نگهداری)؛ off=False → روشن. خروجی: (وضعیت نهایی، فهرست خطاها)"""
    errs = []
    try:
        from .db import get_db
        db = get_db()
        if off:
            db.execute("INSERT OR REPLACE INTO app_flags(k,v) VALUES('maint','1')")
        else:
            db.execute("DELETE FROM app_flags WHERE k='maint'")
    except Exception as e:
        log.exception("maint db flag failed"); errs.append("db:" + type(e).__name__)
    try:
        if off:
            _p().write_text("1")
        else:
            _p().unlink(missing_ok=True)
    except Exception as e:
        log.exception("maint file flag failed"); errs.append("file:" + type(e).__name__)
    return is_on(), errs
