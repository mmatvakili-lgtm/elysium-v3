"""آیینه‌ی آسمان: جست‌وجوی شهر و آب‌وهوای لحظه‌ای (Open-Meteo؛ بدون کلید API). نتیجه ۱۰ دقیقه کش می‌شود."""
import time

import requests

_cache = {}
_fail = {}                                  # کلید → زمان آخرین شکست؛ تا TTL_FAIL دوباره تلاش نمی‌کنیم
TTL = 600
TTL_FAIL = 90
TIMEOUT = (2.5, 4)                          # اتصال، پاسخ. سرور تک‌پردازه است و یک سرویس کند نباید کل سایت را بخواباند


def _get(url, params):
    r = requests.get(url, params=params, timeout=TIMEOUT)
    r.raise_for_status()
    return r.json()


def geocode(query):
    if time.time() - _fail.get("geo", 0) < TTL_FAIL:
        return []
    try:
        d = _get("https://geocoding-api.open-meteo.com/v1/search", {"name": query, "count": 6, "language": "en", "format": "json"})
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


def weather(lat, lon):
    key = (round(lat, 2), round(lon, 2))
    hit = _cache.get(key)
    if hit and time.time() - hit[0] < TTL:
        return hit[1]
    if time.time() - _fail.get("weather", 0) < TTL_FAIL:          # سرویس هوا تازه خطا داده: منتظرش نمی‌مانیم
        return hit[1] if hit else None
    try:
        d = _get("https://api.open-meteo.com/v1/forecast", {"latitude": lat, "longitude": lon, "timezone": "auto",
                 "current": "temperature_2m,weather_code,is_day,precipitation,wind_speed_10m"})
        c = d["current"]
        out = {"temp": round(c["temperature_2m"]), "code": c["weather_code"], "kind": kind_of(c["weather_code"]),
               "is_day": bool(c["is_day"]), "wind": round(c.get("wind_speed_10m", 0))}
    except Exception:
        _fail["weather"] = time.time()
        return hit[1] if hit else None
    _fail.pop("weather", None)
    _cache[key] = (time.time(), out)
    return out
