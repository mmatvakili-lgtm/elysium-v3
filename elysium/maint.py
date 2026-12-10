"""خاموش/روشن کردن سایت: وجود فایل data/MAINTENANCE یعنی «در حال نگهداری». فقط /api/ بسته می‌شود؛ webhook تلگرام باز می‌ماند تا بتوان با /on دوباره روشن کرد."""
from .config import Config


def _p():
    return Config.DATA_DIR / "MAINTENANCE"


def is_on():
    try:
        return _p().exists()
    except OSError:
        return False


def set_off(off):
    """off=True → سایت خاموش (نگهداری)؛ off=False → روشن"""
    p = _p()
    if off:
        p.write_text("1")
    else:
        try:
            p.unlink()
        except FileNotFoundError:
            pass
    return is_on()
