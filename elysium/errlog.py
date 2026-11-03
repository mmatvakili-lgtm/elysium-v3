"""آخرین خطاهای سرور در حافظه (فقط برای پنل ادمین): حداکثر ۵۰ مورد، بدون ذخیره روی دیسک.
فقط نوع خطا، پیام کوتاه و محل رخداد (نام فایل:خط) نگه داشته می‌شود؛ مقدارهای کاربر و ردیابی کامل ذخیره نمی‌شود."""
import logging
import os
import traceback
from collections import deque

from . import util

_BUF = deque(maxlen=50)


class RingHandler(logging.Handler):
    def __init__(self):
        super().__init__(level=logging.ERROR)

    def emit(self, record):
        try:                                   # هیچ‌وقت نباید خودِ ثبت خطا باعث خطا شود
            where = exc = ""
            if record.exc_info and record.exc_info[1] is not None:
                et, ev, tb = record.exc_info
                exc = f"{et.__name__}: {str(ev)[:160]}"
                fr = traceback.extract_tb(tb)
                if fr:
                    where = f"{os.path.basename(fr[-1].filename)}:{fr[-1].lineno} ({fr[-1].name})"
            _BUF.append({"at": util.iso(), "logger": record.name[:40], "msg": record.getMessage()[:200], "exc": exc, "where": where})
        except Exception:
            pass


def install():
    root = logging.getLogger()
    if not any(isinstance(h, RingHandler) for h in root.handlers):
        root.addHandler(RingHandler())


def recent(n=30):
    return list(_BUF)[-n:][::-1]
