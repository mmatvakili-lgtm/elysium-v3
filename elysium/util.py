import calendar as _cal
import re
import secrets
from datetime import datetime, timedelta, timezone, date
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

UTC = timezone.utc
CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"


# ---------- زمان ----------
def now():
    return datetime.now(UTC)


def iso(dt=None):
    return (dt or now()).astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def parse_iso(s):
    if not s:
        return None
    try:
        s = s.strip().replace("Z", "+00:00")
        dt = datetime.fromisoformat(s)
        return dt.astimezone(UTC) if dt.tzinfo else dt.replace(tzinfo=UTC)
    except (ValueError, AttributeError):
        return None


def in_future(s):
    dt = parse_iso(s)
    return bool(dt and dt > now())


_TEHRAN = timezone(timedelta(hours=3, minutes=30), "Asia/Tehran")     # ایران از ۱۴۰۱ ساعت تابستانی ندارد؛ جایگزین وقتی tzdata نصب نیست


def zone(tz):
    try:
        return ZoneInfo(tz or "UTC")
    except Exception:                      # ویندوز بدون tzdata: حتی "UTC" هم پیدا نمی‌شود
        return _TEHRAN if tz == "Asia/Tehran" else UTC


def valid_tz(tz):
    try:
        ZoneInfo(tz)
        return True
    except Exception:
        return tz in ("Asia/Tehran", "UTC")


def local_today(tz):
    return now().astimezone(zone(tz)).date()


def local_now(tz):
    return now().astimezone(zone(tz))


def parse_date(s):
    try:
        return date.fromisoformat((s or "").strip()[:10])
    except ValueError:
        return None


# ---------- کدها ----------
def code(n=10):
    return "".join(secrets.choice(CODE_ALPHABET) for _ in range(n))


def token():
    return secrets.token_urlsafe(32)


# ---------- متن ----------
_CTRL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\u202a-\u202e\u2066-\u2069]")


def clean(s, maxlen=200, multiline=False):
    if s is None:
        return ""
    s = _CTRL.sub("", str(s)).replace("\r\n", "\n").replace("\r", "\n")
    if not multiline:
        s = " ".join(s.split())
    return s.strip()[:maxlen]


def norm_answer(s):
    """نرمال‌سازی پاسخ معما: بی‌حساسیت به فاصله/اعراب/ی-ک عربی/اعداد فارسی"""
    s = clean(s, 200).lower()
    s = s.replace("ي", "ی").replace("ك", "ک").replace("ۀ", "ه").replace("ة", "ه")
    s = re.sub(r"[\u064b-\u065f\u0670\u200c\u200d\s]", "", s)
    s = s.translate(str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789"))
    return re.sub(r"[^\w]", "", s, flags=re.UNICODE)


# ---------- تشخیص نوع فایل از روی محتوا ----------
def sniff(head: bytes):
    """نوع واقعی فایل را از بایت‌های ابتدایی می‌خواند. (kind, mime, ext) یا None"""
    if head[:3] == b"\xff\xd8\xff":
        return "photo", "image/jpeg", "jpg"
    if head[:8] == b"\x89PNG\r\n\x1a\n":
        return "photo", "image/png", "png"
    if head[:4] == b"GIF8":
        return "photo", "image/gif", "gif"
    if head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        return "photo", "image/webp", "webp"
    if head[:4] == b"RIFF" and head[8:12] == b"WAVE":
        return "audio", "audio/wav", "wav"
    if head[4:8] == b"ftyp":
        brand = head[8:12]
        if brand == b"qt  ":
            return "video", "video/quicktime", "mov"
        if brand in (b"M4A ", b"M4B ", b"M4P "):
            return "audio", "audio/mp4", "m4a"
        return "video", "video/mp4", "mp4"
    if head[:4] == b"\x1a\x45\xdf\xa3":
        return "webm", "video/webm", "webm"
    if head[:4] == b"OggS":
        return "audio", "audio/ogg", "ogg"
    if head[:3] == b"ID3" or (len(head) > 1 and head[0] == 0xFF and (head[1] & 0xE0) == 0xE0):
        return "audio", "audio/mpeg", "mp3"
    return None


# ---------- تقویم جلالی ----------
def g2j(gy, gm, gd):
    g_d_m = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334]
    if gy > 1600:
        jy, gy = 979, gy - 1600
    else:
        jy, gy = 0, gy - 621
    gy2 = gy + 1 if gm > 2 else gy
    days = 365 * gy + (gy2 + 3) // 4 - (gy2 + 99) // 100 + (gy2 + 399) // 400 - 80 + gd + g_d_m[gm - 1]
    jy += 33 * (days // 12053)
    days %= 12053
    jy += 4 * (days // 1461)
    days %= 1461
    if days > 365:
        jy += (days - 1) // 365
        days = (days - 1) % 365
    if days < 186:
        return jy, 1 + days // 31, 1 + days % 31
    return jy, 7 + (days - 186) // 30, 1 + (days - 186) % 30


def j2g(jy, jm, jd):
    if jy > 979:
        gy, jy = 1600, jy - 979
    else:
        gy, jy = 621, jy
    days = (365 * jy + (jy // 33) * 8 + ((jy % 33) + 3) // 4 + 78 + jd
            + ((jm - 1) * 31 if jm < 7 else (jm - 7) * 30 + 186))
    gy += 400 * (days // 146097)
    days %= 146097
    if days > 36524:
        days -= 1
        gy += 100 * (days // 36524)
        days %= 36524
        if days >= 365:
            days += 1
    gy += 4 * (days // 1461)
    days %= 1461
    if days > 365:
        gy += (days - 1) // 365
        days = (days - 1) % 365
    gd = days + 1
    leap = (gy % 4 == 0 and gy % 100 != 0) or gy % 400 == 0
    sal = [0, 31, 29 if leap else 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
    gm = 0
    while gm < 13 and gd > sal[gm]:
        gd -= sal[gm]
        gm += 1
    return gy, gm, gd


def to_cal(d, calendar):
    """date → (y, m, d) در تقویم مورد نظر"""
    return g2j(d.year, d.month, d.day) if calendar == "jalali" else (d.year, d.month, d.day)


def from_cal(y, m, d, calendar):
    if calendar == "jalali":
        gy, gm, gd = j2g(y, m, d)
        return date(gy, gm, gd)
    return date(y, m, d)


def days_in_month(calendar, y, m):
    if calendar == "jalali":
        if m <= 6:
            return 31
        if m <= 11:
            return 30
        return 30 if g2j(*j2g(y, 12, 30)) == (y, 12, 30) else 29
    return _cal.monthrange(y, m)[1]


def elapsed(start: date, today: date, calendar):
    """فاصله‌ی دقیق سال/ماه/روز در همان تقویمی که کاربر استفاده می‌کند"""
    sy, sm, sd = to_cal(start, calendar)
    ty, tm, td = to_cal(today, calendar)
    y, m, d = ty - sy, tm - sm, td - sd
    if d < 0:
        m -= 1
        pm, py = (tm - 1, ty) if tm > 1 else (12, ty - 1)
        d += days_in_month(calendar, py, pm)
    if m < 0:
        y -= 1
        m += 12
    return {"years": y, "months": m, "days": d, "total_days": (today - start).days}


def next_occurrence(start: date, today: date, calendar):
    sy, sm, sd = to_cal(start, calendar)
    ty, _, _ = to_cal(today, calendar)
    for year in (ty, ty + 1, ty + 2):
        day = min(sd, days_in_month(calendar, year, sm))
        cand = from_cal(year, sm, day, calendar)
        if cand >= today:
            return cand, year - sy
    return None, 0


def event_view(row, today, calendar):
    d = parse_date(row["date"])
    out = {"id": row["id"], "title": row["title"], "emoji": row["emoji"], "date": row["date"],
           "recurring": bool(row["recurring"]), "kind": row["recurring"], "elapsed": None, "next": None, "today": False}
    if not d:
        return out
    if row["recurring"]:
        nxt, years = next_occurrence(d, today, calendar)
        if nxt:
            out["next"] = {"date": nxt.isoformat(), "days": (nxt - today).days,
                           "years": years if row["recurring"] == 1 else 0}
            out["today"] = nxt == today
        if d <= today and row["recurring"] == 1:
            out["elapsed"] = elapsed(d, today, calendar)
    elif d > today:
        out["next"] = {"date": d.isoformat(), "days": (d - today).days, "years": 0}
    else:
        out["elapsed"] = elapsed(d, today, calendar)
        out["today"] = d == today
    return out


def human_delta(td: timedelta, lang="fa"):
    s = int(td.total_seconds())
    d, s = divmod(s, 86400)
    h, s = divmod(s, 3600)
    m = s // 60
    if lang == "fa":
        parts = [f"{d} روز" if d else "", f"{h} ساعت" if h else "", f"{m} دقیقه" if m and not d else ""]
        return " و ".join(p for p in parts if p) or "کمتر از یک دقیقه"
    parts = [f"{d}d" if d else "", f"{h}h" if h else "", f"{m}m" if m and not d else ""]
    return " ".join(p for p in parts if p) or "<1m"
