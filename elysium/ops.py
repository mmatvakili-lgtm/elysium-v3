"""عملیات سرور: بکاپ خودکار دیتابیس، ضربان کرون، گزارش سلامت و هشدار تلگرامی برای مدیر.

بکاپ روزانه (gzip از یک snapshot سازگار SQLite) در data/backups نگه داشته می‌شود (۷ تای آخر). اگر ELYSIUM_ADMIN_TG_ID و
ELYSIUM_BACKUP_TO_ADMIN=1 تنظیم باشد، هفته‌ای یک بار نسخه‌ی بکاپ به چت خصوصی مدیر در تلگرام هم می‌رود (بیرون از سرور).
فایل‌های آپلودی (عکس/ویدیو/آهنگ) در این بکاپ نیستند؛ پوشه‌ی data/uploads را گاهی خودت دانلود کن.
/hooks/health?key=<ELYSIUM_CRON_SECRET> برای سرویس‌های پایش (UptimeRobot / cron-job.org با هشدار شکست): ۲۰۰ = سالم، ۵۰۳ = مشکل.
"""
import gzip
import logging
import os
import shutil
import sqlite3
from datetime import timedelta
from pathlib import Path

from .config import Config
from . import notify as nt, util

log = logging.getLogger("elysium.ops")
KEEP = 7


def _dir():
    d = Config.DATA_DIR / "backups"
    d.mkdir(parents=True, exist_ok=True)
    return d


def backups():
    return sorted(_dir().glob("elysium-*.db.gz"))


_used = {"t": 0.0, "n": 0}


def data_used_bytes(max_age_s=60):
    """حجم پوشه‌ی data؛ نتیجه ۶۰ ثانیه کش می‌شود تا هر آپلود کل پوشه را نپیماید"""
    import time
    if time.time() - _used["t"] > max_age_s:
        total = 0
        for root, _, names in os.walk(Config.DATA_DIR):
            for n in names:
                try:
                    total += os.path.getsize(os.path.join(root, n))
                except OSError:
                    pass
        _used.update(t=time.time(), n=total)
    return _used["n"]


def note_written(n):
    """بعد از نوشتن فایل جدید، عدد کش‌شده را هم بالا می‌بریم تا چند آپلود پشت‌سرهم از سقف رد نشوند"""
    _used["n"] += int(n)


def quota_bytes():
    return Config.DATA_QUOTA_MB * 1024 * 1024 if Config.DATA_QUOTA_MB else None


def storage_full(extra=0, ratio=0.92):
    """True وقتی نوشتن extra بایت از ratio سهمیه فراتر می‌رود؛ بدون سهمیه همیشه False (رفتار قبلی)"""
    q = quota_bytes()
    return bool(q) and data_used_bytes() + extra > q * ratio


def storage_alert(db=None):
    """از ۸۰٪ سهمیه به بعد، روزی یک بار به مدیر هشدار می‌دهد"""
    q = quota_bytes()
    if not q:
        return None
    pct = data_used_bytes(0) / q
    if pct >= 0.8:
        alert_admin(f"فضای داده {pct:.0%} پر است ({data_used_bytes() // 1048576} از {Config.DATA_QUOTA_MB} مگابایت). آپلودها از ۹۲٪ متوقف می‌شوند؛ فایل‌های بزرگ را پاک کن یا بکاپ‌های قدیمی را حذف کن.", "storage", 24 * 3600)
    return round(pct, 3)


def backup_now():
    """یک بکاپ سازگار می‌سازد و مسیرش را برمی‌گرداند؛ در صورت خراب‌بودن دیتابیس ValueError"""
    stamp = util.now().strftime("%Y%m%d-%H%M%S")
    tmp = _dir() / f"snap-{stamp}.db"
    out = _dir() / f"elysium-{stamp}.db.gz"
    try:
        src = sqlite3.connect(str(Config.DB_PATH), timeout=20)
        try:
            dst = sqlite3.connect(str(tmp))
            try:
                src.backup(dst)
                if dst.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                    raise ValueError("integrity_check failed")
            finally:
                dst.close()
        finally:
            src.close()
        with open(tmp, "rb") as fi, gzip.open(out, "wb", compresslevel=6) as fo:
            shutil.copyfileobj(fi, fo)
    except BaseException:
        out.unlink(missing_ok=True)                  # بکاپ ناقص و کپی موقت نباید فضا را اشغال کنند (مثلاً وقتی دیسک پر شده)
        raise
    finally:
        tmp.unlink(missing_ok=True)
    for old in backups()[:-KEEP]:
        old.unlink(missing_ok=True)
    q = quota_bytes()
    while q and len(backups()) > 2 and sum(b.stat().st_size for b in backups()) > q * 0.25:     # بکاپ‌ها بیش از ۲۵٪ سهمیه نشوند (دست‌کم ۲ تا می‌مانند)
        backups()[0].unlink(missing_ok=True)
    return out


def verify_backup(path=None):
    """بکاپ را (کپی موقت) باز می‌کند و سالم‌بودن و نسخه‌ی ساختار را می‌سنجد؛ (True/False، توضیح). به دیتابیس زنده دست نمی‌زند."""
    from .db import MIGRATIONS
    path = path or (backups()[-1] if backups() else None)
    if path is None:
        return False, "no backup"
    tmp = _dir() / f"verify-{os.getpid()}.db"
    try:
        need = Config.DB_PATH.stat().st_size if Config.DB_PATH.exists() else 0
        if storage_full(need, 0.97):                  # برای کپی موقت جا نیست: رد می‌شویم (خطا حساب نمی‌شود)
            return True, "verify skipped: not enough free space for a temp copy"
        with gzip.open(path, "rb") as fi, open(tmp, "wb") as fo:
            shutil.copyfileobj(fi, fo)
        c = sqlite3.connect(f"file:{tmp}?mode=ro", uri=True)
        try:
            if c.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
                return False, "integrity_check failed"
            ver = c.execute("PRAGMA user_version").fetchone()[0]
            if ver > len(MIGRATIONS):                 # بکاپِ قدیمی‌تر مشکلی ندارد (هنگام بازیابی خودکار ارتقا می‌یابد)؛ فقط نسخه‌ی جدیدتر از کد غیرقابل‌بازیابی است
                return False, f"backup schema v{ver} is newer than the code (v{len(MIGRATIONS)})"
            users = c.execute("SELECT COUNT(*) FROM users").fetchone()[0]
        finally:
            c.close()
        note = f", will upgrade v{ver}→v{len(MIGRATIONS)} on restore" if ver < len(MIGRATIONS) else ""
        return True, f"{Path(path).name}: OK ({users} users, schema v{ver}{note})"
    except Exception as e:
        return False, f"{type(e).__name__}: {e}"
    finally:
        for f in (tmp, Path(str(tmp) + "-wal"), Path(str(tmp) + "-shm")):
            f.unlink(missing_ok=True)


def last_backup_age_h():
    b = backups()
    return None if not b else (util.now().timestamp() - b[-1].stat().st_mtime) / 3600


def _marker(name):
    return Config.DATA_DIR / name


def _age_s(path):
    try:
        return util.now().timestamp() - path.stat().st_mtime
    except OSError:
        return None


def heartbeat():
    p = _marker("heartbeat")
    try:
        p.write_text(util.iso())
        os.utime(p, None)
    except OSError:
        pass


def alert_admin(text, key="alert", every_s=3600):
    """هشدار به مدیر در تلگرام؛ حداکثر یک بار در هر بازه برای هر کلید"""
    admin = os.environ.get("ELYSIUM_ADMIN_TG_ID", "").strip()
    m = _marker(f"alert-{key}")
    a = _age_s(m)
    if not admin.lstrip("-").isdigit() or (a is not None and a < every_s):
        return False
    try:
        m.write_text(util.iso())
    except OSError:
        pass
    nt.send_text(int(admin), "⚠️ Elysium\n" + text[:3500])
    return True


def maybe_backup(db):
    """هر روز یک بکاپ (اولین اجرای کرون بعد از ۲۰ ساعت از بکاپ قبلی)؛ هفته‌ای یک بار هم به تلگرام مدیر"""
    age = last_backup_age_h()
    if age is not None and age < 20:
        return None
    try:
        path = backup_now()
    except Exception as e:
        log.exception("backup failed")
        alert_admin(f"بکاپ خودکار ناموفق بود: {e}", "backup", 6 * 3600)
        return "failed"
    good, info = verify_backup(path)                 # بکاپی که بازیابی نشود بکاپ نیست؛ اگر خراب بود مدیر خبردار می‌شود
    if not good:
        log.error("backup verify failed: %s", info)
        alert_admin(f"بکاپ ساخته شد ولی بازیابی‌اش ناموفق بود: {info}", "backup-verify", 6 * 3600)
    admin = os.environ.get("ELYSIUM_ADMIN_TG_ID", "").strip()
    if os.environ.get("ELYSIUM_BACKUP_TO_ADMIN", "").strip().lower() in ("1", "true", "yes") and admin.lstrip("-").isdigit():
        wk = _marker("backup-offsite")
        a = _age_s(wk)
        if a is None or a > 6.5 * 86400:
            try:
                nt.send_file(int(admin), "document", path, "Elysium backup " + util.now().strftime("%Y-%m-%d"))
                wk.write_text(util.iso())
            except Exception:
                log.exception("offsite backup failed")
    return path.name


def health(db):
    """گزارش سلامت؛ ok=False یعنی باید هشدار داد"""
    problems = []
    try:
        db.execute("SELECT 1 FROM users LIMIT 1").fetchone()
    except Exception as e:
        problems.append(f"db: {e}")
    cron = _age_s(_marker("heartbeat"))
    if Config.CRON_SECRET and (cron is None or cron > 20 * 60):
        problems.append("cron stale" if cron is not None else "cron never ran")
    age = last_backup_age_h()
    if age is not None and age > 72:
        problems.append("backup older than 3 days")
    try:
        free_mb = shutil.disk_usage(Config.DATA_DIR).free // (1024 * 1024)
    except OSError:
        free_mb = None
    if free_mb is not None and free_mb < 50:
        problems.append("disk almost full")
    q = quota_bytes()
    if q and data_used_bytes() > q * 0.9:
        problems.append("data near quota")
    return {"ok": not problems, "problems": problems, "cron_age_s": None if cron is None else int(cron), "backup_age_h": None if age is None else round(age, 1),
            "backups": len(backups()), "free_mb": free_mb, "data_mb": data_used_bytes() // 1048576, "quota_mb": Config.DATA_QUOTA_MB or None}
