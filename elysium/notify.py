import logging
import threading
import time

import requests

from .config import Config
from .texts import tr
from . import util

log = logging.getLogger("elysium.notify")
OUTBOX = []          # در حالت تست/بدون توکن پیام‌ها اینجا جمع می‌شوند
_API = "https://api.telegram.org"


def enabled():
    return bool(Config.TELEGRAM_TOKEN)


def tg(method, json=None, files=None, data=None, timeout=12):
    if not enabled():
        OUTBOX.append((method, json or data))
        return {"ok": True, "result": {"message_id": 100000 + len(OUTBOX)}}     # شماره‌ی پیام فرضی (برای ویرایش در آزمایش)
    deadline = time.monotonic() + 25          # سقف کل زمانِ یک فراخوانی (با تلاش‌های مجدد)
    for attempt in range(3):
        try:
            if files:
                for f in files.values():            # بدنه‌ی فایل برای تلاش دوباره از اول خوانده شود
                    getattr(f, "seek", lambda *_: None)(0)
            r = requests.post(f"{_API}/bot{Config.TELEGRAM_TOKEN}/{method}", json=json, files=files, data=data, timeout=(4, timeout))
            out = r.json()
            if not out.get("ok"):
                log.warning("telegram %s failed: %s", method, out.get("description"))
            return out
        except requests.exceptions.ConnectionError as e:     # شامل ProxyError (پراکسی PythonAnywhere گاهی 503 می‌دهد)
            if attempt < 2 and time.monotonic() < deadline:
                time.sleep(0.5 * (attempt + 1)); continue
            log.warning("telegram %s error: %s", method, type(e).__name__)
        except (requests.RequestException, ValueError) as e:
            log.warning("telegram %s error: %s", method, type(e).__name__)   # بدون چاپ URL (توکن)
        break
    return {"ok": False, "description": "network"}


# مقصد دکمه‌ی «باز کردن سایت» برای هر اعلان (به‌جای صفحه‌ی خانه، مستقیم به بخش مربوط می‌رود)
ROUTES = {
    "n_capsule": "letters", "n_letter": "letters", "n_unlocked": "letters", "n_reaction": "letters", "n_reaction_note": "letters",
    "n_echo": "feelings/echo", "n_echo_voice": "feelings/echo", "n_doodle": "feelings/draw", "n_doodle_react": "feelings/draw",
    "n_feeling": "feelings", "n_memory": "gallery", "n_reason": "keepsakes/reasons", "n_event_soon": "timeline/upcoming", "n_event_today": "timeline/upcoming", "n_event_tomorrow": "timeline/upcoming",
    "n_pigeon_sent": "pigeon", "n_pigeon_arrived": "pigeon", "n_pigeon_arrived_sender": "pigeon", "n_pigeon_lost": "pigeon", "n_pigeon_lost_to": "pigeon",
    "n_vault_open": "vault", "n_star": "constellation", "n_place": "map", "n_pet": "pet", "n_pet_hungry": "pet", "n_pet_duel": "pet", "n_coupon": "pet", "n_coupon_use": "pet", "n_pet_duel_win": "pet", "n_pet_duel_lose": "pet", "n_pet_duel_draw": "pet",
    "n_mission": "missions", "n_dream": "missions", "n_dream_done": "missions", "n_know_ready": "know", "n_know_done": "know",
    "n_mood": "home", "n_duo": "home", "n_key": "home",
}


def route_for(key):
    if key in ROUTES:
        return ROUTES[key]
    return "cycle" if key.startswith("n_cycle_") else "home"


def site_markup(label, path=""):
    if path and not path.startswith("/#/"):
        path = "/#/" + path.lstrip("/#")
    return {"inline_keyboard": [[{"text": label, "url": Config.BASE_URL + path}]]}


def send_text(chat_id, text, markup=None):
    payload = {"chat_id": chat_id, "text": text[:4000]}
    if markup:
        payload["reply_markup"] = markup
    return tg("sendMessage", json=payload, timeout=8)


def _drop_chat_if_blocked(chat_id, res):
    if not res.get("ok") and res.get("error_code") == 403:   # کاربر ربات را بلاک کرده
        from .db import connect
        c = connect()
        c.execute("UPDATE users SET tg_chat_id=NULL WHERE tg_chat_id=?", (chat_id,))
        c.close()


def _task(chat_id, text, markup):
    _drop_chat_if_blocked(chat_id, send_text(chat_id, text, markup))


def background(fn, *a):
    if not Config.ASYNC_NOTIFY:
        return fn(*a)                       # هم‌زمان و قابل‌اعتماد (چند صدم ثانیه)
    try:
        threading.Thread(target=fn, args=a, daemon=True).start()
    except RuntimeError:
        fn(*a)


def notify(user, key, markup="site", path=None, **kw):
    """اعلان به یک کاربر (ردیف users) با زبان خودش. اگر ربات وصل نیست، بی‌صدا رد می‌شود."""
    if not user or not user["tg_chat_id"] or not user["tg_notify"]:
        return False
    text = tr(user["lang"], key, **kw)
    if markup == "site":
        markup = site_markup(tr(user["lang"], "open_site"), path or route_for(key))
    if enabled():
        background(_task, user["tg_chat_id"], text, markup)
    else:
        OUTBOX.append(("notify", {"chat_id": user["tg_chat_id"], "key": key, "text": text, "markup": markup}))
    return True


def _photo_task(chat_id, path, text, markup):
    import json as _json
    try:
        with open(path, "rb") as fh:
            data = {"chat_id": chat_id, "caption": text[:900]}
            if markup:
                data["reply_markup"] = _json.dumps(markup)
            res = tg("sendPhoto", data=data, files={"photo": fh}, timeout=40)
    except OSError:
        res = {"ok": False}
    if not res.get("ok") and res.get("error_code") != 403:      # عکس نرفت (مثلاً حجم/شبکه): دست‌کم متن برود
        res = send_text(chat_id, text, markup)
    _drop_chat_if_blocked(chat_id, res)


def notify_photo(user, key, path, markup="site", route=None, **kw):
    """مثل notify، ولی عکس (کارت احساس) هم همراه پیام می‌رود. اگر عکس نرفت، متن تنها فرستاده می‌شود."""
    if not user or not user["tg_chat_id"] or not user["tg_notify"]:
        return False
    text = tr(user["lang"], key, **kw)
    if markup == "site":
        markup = site_markup(tr(user["lang"], "open_site"), route or route_for(key))
    if enabled():
        background(_photo_task, user["tg_chat_id"], str(path), text, markup)
    else:
        OUTBOX.append(("notify_photo", {"chat_id": user["tg_chat_id"], "key": key, "text": text, "path": str(path), "markup": markup}))
    return True


def fmt_dt(iso_str, tz, calendar="gregorian"):
    dt = util.parse_iso(iso_str)
    if not dt:
        return ""
    loc = dt.astimezone(util.zone(tz))
    if calendar == "jalali":
        y, m, d = util.g2j(loc.year, loc.month, loc.day)
        return f"{y}/{m:02d}/{d:02d} {loc:%H:%M}"
    return f"{loc:%Y-%m-%d %H:%M}"


def download_file(file_id, max_bytes):
    """فایل را از تلگرام روی سرور می‌گیرد؛ آدرس دارای توکن هرگز به کلاینت نمی‌رسد."""
    if not enabled():
        return None
    info = tg("getFile", json={"file_id": file_id})
    if not info.get("ok"):
        return None
    res = info["result"]
    if res.get("file_size", 0) > max_bytes:
        return b"TOOBIG"
    deadline = time.monotonic() + 25          # سقف کل زمانِ یک فراخوانی (با تلاش‌های مجدد)
    for attempt in range(3):
        try:
            r = requests.get(f"{_API}/file/bot{Config.TELEGRAM_TOKEN}/{res['file_path']}", timeout=40, stream=True)
            buf = bytearray()
            for chunk in r.iter_content(65536):
                buf += chunk
                if len(buf) > max_bytes:
                    return b"TOOBIG"
            return bytes(buf)
        except requests.exceptions.ConnectionError:
            if attempt < 2 and time.monotonic() < deadline:
                time.sleep(0.5 * (attempt + 1)); continue
            return None
        except requests.RequestException:
            return None
    return None


def send_file(chat_id, kind, path, caption=""):
    field = {"photo": "photo", "video": "video", "audio": "audio", "voice": "voice"}.get(kind, "document")
    method = "send" + field.capitalize()
    if not enabled():
        OUTBOX.append((method, {"chat_id": chat_id, "path": str(path)}))
        return {"ok": True}
    with open(path, "rb") as fh:
        return tg(method, data={"chat_id": chat_id, "caption": caption[:900]}, files={field: fh}, timeout=60)
