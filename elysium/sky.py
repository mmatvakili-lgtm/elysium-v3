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


MODELS = "ecmwf_ifs025,icon_global,gfs_global"       # چند مدل مستقل؛ تک‌مدل گاهی چند درجه خطا و بارانِ اشتباه می‌دهد
VARS = "temperature_2m,weather_code,precipitation,cloud_cover,is_day,wind_speed_10m"


def _vals(cur, name):
    """مقدارهای عددی یک متغیر از همه‌ی مدل‌ها (کلیدها با نام مدل پسوند می‌گیرند: temperature_2m_icon_global)"""
    return [v for k, v in cur.items() if (k == name or k.startswith(name + "_")) and isinstance(v, (int, float)) and not isinstance(v, bool)]


def _median(xs):
    xs = sorted(xs)
    n = len(xs)
    return None if not n else xs[n // 2] if n % 2 else (xs[n // 2 - 1] + xs[n // 2]) / 2


def parse_current(cur):
    """ترکیب مدل‌ها: دما و ابر = میانه؛ «باران/برف» فقط اگر اکثر مدل‌ها همین الان بارش واقعی (≥۰٫۱ میلی‌متر) نشان بدهند؛ وگرنه ابری/صاف"""
    temps, rain, cloud, codes = _vals(cur, "temperature_2m"), _vals(cur, "precipitation"), _vals(cur, "cloud_cover"), _vals(cur, "weather_code")
    if not temps:
        return None
    temp = _median(temps)
    wet = sum(1 for r in rain if r >= 0.1)
    if rain and wet * 2 >= len(rain) and wet:
        wet_codes = [c for c in codes if kind_of(c) in ("storm", "snow", "rain", "drizzle")]
        kind = "storm" if any(kind_of(c) == "storm" for c in wet_codes) and wet * 2 > len(rain) else \
               "snow" if temp <= 1 else "drizzle" if (_median(rain) or 0) < 0.3 else "rain"
    elif sum(1 for c in codes if c in (45, 48)) * 2 > max(1, len(codes)):
        kind = "fog"
    else:
        kind = "cloud" if (_median(cloud) if cloud else 0) >= 60 else "clear"
    day = _vals(cur, "is_day")
    wind = _median(_vals(cur, "wind_speed_10m"))
    return {"temp": round(temp), "code": int(_median(codes) or 0), "kind": kind, "is_day": bool(_median(day) if day else 1), "wind": round(wind or 0)}


def _fetch(key, lat, lon):
    try:
        base = {"latitude": lat, "longitude": lon, "timezone": "auto", "current": VARS}
        try:
            w = parse_current(_get("https://api.open-meteo.com/v1/forecast", {**base, "models": MODELS})["current"])
        except (requests.RequestException, KeyError, ValueError):
            w = None
        if w is None:                                       # اگر ترکیب مدل‌ها جواب نداد، مدل پیش‌فرض
            w = parse_current(_get("https://api.open-meteo.com/v1/forecast", base)["current"])
        if w is None:
            raise ValueError("empty")
        _cache[key] = (time.time(), w)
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
