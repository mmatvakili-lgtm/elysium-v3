"""نامه با کبوتر: فاصله‌ی دو شهر با سرعت یک کبوتر طی می‌شود؛ ممکن است کبوتر در راه بمیرد.

اصل مهم: سرنوشت (رسیدن یا مردن) هنگام فرستادن تعیین می‌شود ولی تا لحظه‌ی رخ دادنش هرگز به کلاینت نمی‌رسد؛
فرستنده و گیرنده هر دو فقط وضعیتِ «تا همین لحظه» را می‌بینند. منطق این فایل بدون Flask است تا مستقل آزمایش شود.
"""
import json
import math
import random
from datetime import timedelta

from . import util

EARTH_KM = 6371.0088
FAR_FUTURE = "2999-01-01T00:00:00Z"      # نامه‌ی کبوترِ مرده هرگز برای گیرنده باز نمی‌شود (notify_at دور)
MIN_FLIGHT_S = 120                        # حتی دو شهرِ نزدیک، حداقل دو دقیقه پرواز

# گونه‌ها: سرعت (km/h) و ضریب خطر. تندپرواز زودتر می‌رسد ولی بیشتر ریسک دارد؛ کهنه‌کار کندتر ولی محتاط‌تر است.
BREEDS = {
    "classic": {"speed": 72, "risk": 1.0},
    "swift": {"speed": 96, "risk": 1.45},
    "veteran": {"speed": 56, "risk": 0.55},
}
NAMES = {
    "fa": ["پَر", "گلاره", "ماهان", "سپیده", "نسیم", "شهاب", "هما", "مهتاب", "کاکُل", "آبی", "پروانه", "سیمرغ", "بهار", "ابر", "نیلو", "ستاره"],
    "en": ["Wisp", "Rosie", "Mahan", "Dawn", "Zephyr", "Comet", "Juno", "Luna", "Tuft", "Azure", "Flutter", "Phoenix", "Spring", "Cloud", "Nilo", "Star"],
}
# رویدادهای بی‌خطر مسیر (کلیدها در strings.js با پیشوند pg_ev_ ترجمه می‌شوند) و علت‌های مرگ
SAFE_EVENTS = ["climb", "tailwind", "rest", "river", "mountain", "flock", "village", "headwind", "sunset", "lake", "clouds", "dodged_hawk", "storm_passed", "sing"]
FATAL = ["hawk", "storm", "exhaustion", "wires", "cold"]


# ---------- هندسه‌ی کره ----------
def haversine(lat1, lon1, lat2, lon2):
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * EARTH_KM * math.asin(min(1.0, math.sqrt(a)))


def interpolate(lat1, lon1, lat2, lon2, f):
    """نقطه‌ی f (۰..۱) روی کمان دایره‌ی عظیمه"""
    p1, l1, p2, l2 = map(math.radians, (lat1, lon1, lat2, lon2))
    d = haversine(lat1, lon1, lat2, lon2) / EARTH_KM
    if d < 1e-9:
        return lat1, lon1
    a, b = math.sin((1 - f) * d) / math.sin(d), math.sin(f * d) / math.sin(d)
    x = a * math.cos(p1) * math.cos(l1) + b * math.cos(p2) * math.cos(l2)
    y = a * math.cos(p1) * math.sin(l1) + b * math.cos(p2) * math.sin(l2)
    z = a * math.sin(p1) + b * math.sin(p2)
    return math.degrees(math.atan2(z, math.hypot(x, y))), math.degrees(math.atan2(y, x))


def bearing(lat1, lon1, lat2, lon2):
    p1, p2, dl = math.radians(lat1), math.radians(lat2), math.radians(lon2 - lon1)
    y = math.sin(dl) * math.cos(p2)
    x = math.cos(p1) * math.sin(p2) - math.sin(p1) * math.cos(p2) * math.cos(dl)
    return (math.degrees(math.atan2(y, x)) + 360) % 360


# ---------- خطر و برنامه‌ی پرواز ----------
def weather_risk(samples):
    """samples: لیست خروجی sky.weather (یا None). طوفان و باد شدید خطر را بالا می‌برند."""
    add = 0.0
    for w in samples:
        if not w:
            continue
        add += {"storm": 0.08, "snow": 0.04, "rain": 0.03, "fog": 0.02}.get(w.get("kind"), 0.0)
        if (w.get("wind") or 0) >= 35:
            add += 0.04
    return min(add, 0.18)


def risk_for(distance_km, breed, extra=0.0):
    base = 0.025 + 0.00012 * distance_km
    return round(max(0.01, min(0.6, base * BREEDS[breed]["risk"] + extra)), 4)


def flight_seconds(distance_km, speed_kmh):
    return max(MIN_FLIGHT_S, int(distance_km / speed_kmh * 3600))


def quote(distance_km, extra_risk=0.0, now=None):
    """پیش‌نمایش سه گونه برای صفحه‌ی ارسال"""
    now = now or util.now()
    out = []
    for k, b in BREEDS.items():
        secs = flight_seconds(distance_km, b["speed"])
        r = risk_for(distance_km, k, extra_risk)
        out.append({"id": k, "speed_kmh": b["speed"], "seconds": secs, "risk": r, "survive_pct": round((1 - r) * 100),
                    "eta_at": util.iso(now + timedelta(seconds=secs))})
    return out


def plan(distance_km, breed, extra_risk=0.0, seed=None):
    """سرنوشت و رویدادهای مسیر را یک‌بار و قطعی می‌سازد."""
    rng = random.Random(seed if seed is not None else random.SystemRandom().getrandbits(48))
    b = BREEDS[breed]
    speed = round(b["speed"] * rng.uniform(0.94, 1.06), 1)
    risk = risk_for(distance_km, breed, extra_risk)
    die = rng.random() < risk
    die_frac = round(rng.uniform(0.12, 0.92), 4) if die else None
    n = min(10, 3 + int(distance_km / 160))
    fr = sorted(round(rng.uniform(0.06, 0.93), 4) for _ in range(n))
    pool = SAFE_EVENTS[:]
    rng.shuffle(pool)
    events = [{"f": 0.0, "k": "takeoff"}] + [{"f": f, "k": pool[i % len(pool)]} for i, f in enumerate(fr)]
    cause = None
    if die:
        cause = rng.choice(FATAL)
        events = [e for e in events if e["f"] < die_frac - 0.02] + [{"f": die_frac, "k": "die_" + cause}]
    else:
        events.append({"f": 1.0, "k": "arrive"})
    return {"speed_kmh": speed, "risk": risk, "fate": "die" if die else "deliver", "die_frac": die_frac, "die_cause": cause,
            "events": events, "name_i": rng.randrange(len(NAMES["fa"])), "seconds": flight_seconds(distance_km, speed)}


# ---------- وضعیت در یک لحظه ----------
def progress(p, now=None):
    """(status, frac, ended_at) برای ردیف p در لحظه‌ی now. فقط از سمت سرور و بدون لو دادن آینده."""
    now = now or util.now()
    dep, arr = util.parse_iso(p["depart_at"]), util.parse_iso(p["arrive_at"])
    total = max(1.0, (arr - dep).total_seconds())
    frac = min(1.0, max(0.0, (now - dep).total_seconds() / total))
    if p["fate"] == "die" and p["die_frac"] is not None and frac >= p["die_frac"]:
        return "lost", p["die_frac"], util.iso(dep + timedelta(seconds=total * p["die_frac"]))
    if frac >= 1.0:
        return "delivered", 1.0, p["arrive_at"]
    return "flying", frac, None


def visible_events(p, frac):
    try:
        evs = json.loads(p["events"])
    except (TypeError, ValueError):
        evs = []
    dep, arr = util.parse_iso(p["depart_at"]), util.parse_iso(p["arrive_at"])
    total = (arr - dep).total_seconds()
    return [{"f": e["f"], "k": e["k"], "at": util.iso(dep + timedelta(seconds=total * e["f"]))} for e in evs if e["f"] <= frac + 1e-9]
