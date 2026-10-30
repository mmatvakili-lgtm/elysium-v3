"""پردازش پس‌زمینه‌ی وب‌هوک تلگرام و کرون.

چرا: روی PythonAnywhere فقط یک پردازه‌ی uWSGI با یک رشته داریم. اگر هندلر وب‌هوک (بازی‌های گروه، AI، ارسال‌های پشت‌سرهم)
هنگام صحبت با API تلگرام معطل شود، کل سایت و ربات منتظر می‌ماند و «قفل» به نظر می‌رسد. اینجا درخواست فوراً ۲۰۰ می‌گیرد
و کار واقعی در رشته‌های پس‌زمینه انجام می‌شود. هر چت همیشه روی یک رشته‌ی ثابت می‌رود تا ترتیب پیام‌ها و دکمه‌ها حفظ شود."""
import logging
import queue
import threading

log = logging.getLogger("elysium.tgq")
SHARDS = 4
MAXQ = 300
_queues = [queue.Queue(MAXQ) for _ in range(SHARDS)]
_started = False
_lock = threading.Lock()
_cron_lock = threading.Lock()


def _chat_key(update):
    for k in ("message", "edited_message", "callback_query", "my_chat_member"):
        v = update.get(k)
        if v:
            ch = (v.get("message") or v).get("chat") or {}
            return ch.get("id") or (v.get("from") or {}).get("id") or 0
    return 0


def _loop(qq, app):
    from .bot import handle_update
    while True:
        update = qq.get()
        try:
            with app.app_context():
                handle_update(update)
        except Exception:
            log.exception("update failed")


def _start(app):
    global _started
    with _lock:
        if _started:
            return
        for qq in _queues:
            threading.Thread(target=_loop, args=(qq, app), daemon=True).start()
        _started = True


def submit(app, update):
    """True اگر در صف گذاشته شد (و پاسخ فوری ۲۰۰ بدهیم)."""
    _start(app)
    try:
        _queues[abs(int(_chat_key(update) or 0)) % SHARDS].put_nowait(update)
        return True
    except queue.Full:
        log.warning("telegram queue full; update dropped")
        return True


def run_cron_async(app):
    """کرون را در پس‌زمینه اجرا می‌کند؛ اگر نوبت قبلی هنوز می‌دود، رد می‌شود. False یعنی در حال اجراست."""
    if not _cron_lock.acquire(blocking=False):
        return False

    def work():
        try:
            from . import jobs
            from .db import connect
            with app.app_context():
                db = connect()
                try:
                    jobs.run_all(db)
                finally:
                    db.close()
        except Exception:
            log.exception("cron failed")
        finally:
            _cron_lock.release()
    threading.Thread(target=work, daemon=True).start()
    return True
