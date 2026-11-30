"""آیینه‌ی آسمان: جست‌وجوی شهر و آب‌وهوای لحظه‌ای (Open-Meteo؛ بدون کلید API). نتیجه ۱۰ دقیقه کش می‌شود."""
import logging
import threading
import time

import requests

log = logging.getLogger("elysium.sky")
_cache = {}                                 # (lat, lon) → (زمان، هوا)
_fail = {}                                  # کلید → زمان آخرین شکست؛ تا TTL_FAIL دوباره تلاش نمی‌کنیم
_busy = {}                                  # کلید → رشته‌ی در حال گرفتن هوا
TTL = 600
TTL_FAIL = 90
WAIT = 1.0                                  # حداکثر ثانیه‌ای که درخواست کاربر برای هوا صبر می‌کند؛ بعدش بدون هوا جواب می‌دهیم (مرورگر خودش می‌گیرد)
TIMEOUT = (6, 10)                           # اتصال، پاسخ؛ در رشته‌ی پس‌زمینه است و جلوی سایت را نمی‌گیرد (پراکسی PythonAnywhere گاهی کند است)


def _get(url, params, timeout=TIMEOUT):
    r = requests.get(url, params=params, timeout=timeout)
    r.raise_for_status()
    return r.json()


def geocode(query):
    if time.time() - _fail.get("geo", 0) < TTL_FAIL:
        return []
    try:
        d = _get("https://geocoding-api.open-meteo.com/v1/search", {"name": query, "count": 6, "language": "en", "format": "json"}, timeout=(4, 6))
    except Exception:
        _fail["geo"] = time.time()
        return []
    return [{"name": r.get("name", ""), "admin": r.get("admin1", ""), "country": r.get("country", ""),
             "lat": r["latitude"], "lon": r["longitude"]} for r in d.get("results", []) if "latitude" in r]


def kind_of(code):
    if code in (95, 96, 99):
        return "storm"
    if code in (71, 73, 75, 77, 85, 86):
        return "snow"
    if code in (61, 63, 65, 66, 67, 80, 81, 82):
        return "rain"
    if code in (51, 53, 55, 56, 57):
        return "drizzle"
    if code in (45, 48):
        return "fog"
    if code in (2, 3):
        return "cloud"
    return "clear"


def _fetch(key, lat, lon):
    try:
        d = _get("https://api.open-meteo.com/v1/forecast", {"latitude": lat, "longitude": lon, "timezone": "auto",
                 "current": "temperature_2m,weather_code,is_day,precipitation,wind_speed_10m"})
        c = d["current"]
        _cache[key] = (time.time(), {"temp": round(c["temperature_2m"]), "code": c["weather_code"], "kind": kind_of(c["weather_code"]),
                                     "is_day": bool(c["is_day"]), "wind": round(c.get("wind_speed_10m", 0))})
        _fail.pop(key, None)
    except Exception as e:
        _fail[key] = time.time()
        log.warning("weather fetch failed: %s", type(e).__name__)
    finally:
        _busy.pop(key, None)


def weather(lat, lon):
    """همیشه سریع برمی‌گردد: کش تازه، یا (اگر نبود) تا WAIT ثانیه برای رشته‌ی پس‌زمینه صبر می‌کند؛ نشد None (مرورگر جایگزین می‌شود)"""
    key = (round(lat, 2), round(lon, 2))
    hit = _cache.get(key)
    if hit and time.time() - hit[0] < TTL:
        return hit[1]
    th = _busy.get(key)
    if th is None and time.time() - _fail.get(key, 0) >= TTL_FAIL:
        th = _busy[key] = threading.Thread(target=_fetch, args=(key, lat, lon), daemon=True)
        th.start()
    if th is not None:
        th.join(WAIT)
    hit = _cache.get(key)
    return hit[1] if hit else None
