"""مدل آماریِ طول چرخه (بیزی، بدون وابستگی خارجی).

ورودی‌ها:
  • تاریخچه‌ی طول چرخه‌ها (تازه‌ترها وزن بیشتر)
  • «بازه‌ی معمولِ» اعلام‌شده‌ی کاربر (مثلاً ۲۶ تا ۳۵) به‌عنوان دانشِ قبلی (prior) که با ثبت هر چرخه کم‌رنگ‌تر می‌شود
  • الگوی ترتیبی: یک‌درمیان (۲۶، ۳۵، ۲۶، ۳۵…) یا روندِ صعودی/نزولی
  • شرطی‌سازی: «تا روز d هنوز پریود نیامده» → چرخه‌های کوتاه‌تر از d حذف می‌شوند

خروجی یک «توزیع احتمال» روی طول چرخه است؛ بازه، نقطه‌ی تخمین، اعتماد و احتمالِ روزبه‌روزِ شروع پریود
(برای چرخه‌ی بعد و چرخه‌های بعدتر، با هم‌پیچی توزیع‌ها) از همین توزیع ساخته می‌شود.
همه‌چیز تقویمی و تخمینی است، نه تشخیص پزشکی.
"""
import math
from statistics import pstdev

GRID_LO, GRID_HI = 15, 60
DECAY = 0.85                      # وزن هر چرخه‌ی قدیمی‌تر نسبت به بعدی
PRIOR_W0, PRIOR_TAU, PRIOR_MIN = 3.0, 2.5, 0.3     # وزن دانش قبلی = max(0.3, 3·e^(−n/2.5)) چرخه‌ی مجازی
PRIOR_EDGE = 1.2                  # نرمیِ لبه‌های بازه‌ی کاربر (روز)
MIN_SEQ = 6                       # حداقل چرخه برای تشخیص الگوی ترتیبی
BEYOND_MASS = 0.03                # اگر کمتر از ۳٪ جرم احتمال بعد از روز d مانده: «از همه‌ی انتظارها دیرتر»


def clamp(n, lo, hi):
    return max(lo, min(hi, n))


def _corr(a, b):
    n = len(a)
    if n < 3:
        return 0.0
    ma, mb = sum(a) / n, sum(b) / n
    sa = math.sqrt(sum((x - ma) ** 2 for x in a))
    sb = math.sqrt(sum((y - mb) ** 2 for y in b))
    if sa < 1e-9 or sb < 1e-9:
        return 0.0
    return sum((x - ma) * (y - mb) for x, y in zip(a, b)) / (sa * sb)


def sequence(ls):
    """الگوی ترتیبی: {pattern, mean, sd, w} یا None. فقط وقتی سیگنال واقعاً قوی است."""
    ls = list(ls)[-10:]
    n = len(ls)
    if n < MIN_SEQ or pstdev(ls) < 1.5:
        return None
    mu, sd = sum(ls) / n, pstdev(ls)
    k = min(n, 8)
    ys, xs = ls[-k:], list(range(k))
    mx, my = (k - 1) / 2, sum(ys) / k
    sxx = sum((x - mx) ** 2 for x in xs)
    slope = sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / sxx if sxx else 0
    r2 = _corr(xs, ys) ** 2
    if k >= MIN_SEQ and abs(slope) >= 0.6 and r2 >= 0.55:
        return {"pattern": "trend_up" if slope > 0 else "trend_down", "mean": my + slope * (k - mx),
                "sd": max(1.0, pstdev(ys) * math.sqrt(1 - r2)), "w": k * r2 * 0.5}
    best = None
    for lag in (1, 2):
        r = _corr(ls[:-lag], ls[lag:])
        if best is None or abs(r) > abs(best[0]) + 0.05:          # لگ ۲ فقط وقتی برنده می‌شود که واقعاً قوی‌تر باشد
            best = (r, lag)
    r, lag = best
    if abs(r) >= 0.55:
        mean = mu + r * (ls[-lag] - mu)
        return {"pattern": "alternating" if (lag == 1 and r < 0) else "repeating", "mean": mean,
                "sd": max(1.0, sd * math.sqrt(1 - r * r)), "w": n * r * r * 0.8}
    return None


def _prior_density(L, plo, phi):
    """چگالی یکنواخت روی [plo, phi] با لبه‌های نرم"""
    if L < plo:
        return math.exp(-0.5 * ((plo - L) / PRIOR_EDGE) ** 2)
    if L > phi:
        return math.exp(-0.5 * ((L - phi) / PRIOR_EDGE) ** 2)
    return 1.0


def distribution(ls, day=1, prior=None):
    """توزیع طول چرخه به شرط L ≥ day.
    ls: طول‌های ثبت‌شده؛ prior: (lo, hi) اعلام‌شده‌ی کاربر یا None.
    خروجی: {p: {L: احتمال}, beyond, n, pattern, prior_w} یا None اگر نه تاریخچه هست نه دانش قبلی."""
    ls = list(ls)[-10:]
    n = len(ls)
    if not ls and not prior:
        return None
    grid = list(range(GRID_LO, GRID_HI + 1))
    raw = {L: 0.0 for L in grid}
    if ls:
        ws = [DECAY ** (n - 1 - i) for i in range(n)]
        h = clamp(0.6 * pstdev(ls) * n ** -0.2, 1.0, 2.0) if n > 1 else 1.5
        for x, w in zip(ls, ws):
            for L in grid:
                raw[L] += w * math.exp(-0.5 * ((L - x) / h) ** 2) / (h * 2.5066)
    prior_w = 0.0
    if prior:
        plo, phi = prior
        prior_w = max(PRIOR_MIN, PRIOR_W0 * math.exp(-n / PRIOR_TAU))
        dens = {L: _prior_density(L, plo, phi) for L in grid}
        tot = sum(dens.values())
        for L in grid:
            raw[L] += prior_w * dens[L] / tot
    seq = sequence(ls)
    if seq:
        s = seq["sd"]
        for L in grid:
            raw[L] += seq["w"] * math.exp(-0.5 * ((L - seq["mean"]) / s) ** 2) / (s * 2.5066)
    total = sum(raw.values())
    left = sum(v for L, v in raw.items() if L >= day)
    out = {"n": n, "pattern": seq["pattern"] if seq else None, "prior_w": round(prior_w, 2), "beyond": False}
    if total <= 0 or left / total < BEYOND_MASS or day > GRID_HI:
        out.update({"p": {}, "beyond": True})
        return out
    out["p"] = {L: v / left for L, v in raw.items() if L >= day}
    return out


def quantile(p, q):
    cum = 0.0
    for L in sorted(p):
        cum += p[L]
        if cum >= q:
            return L
    return max(p)


def summary(dist, ls, prior, day=1):
    """lo/hi (بازه‌ی ۸۰٪)، q25/q75، نقطه‌ی تخمین (میانگین) و منحنی‌ی خلاصه‌شده"""
    p = dist["p"]
    if not p:
        top = max(list(ls) + ([prior[1]] if prior else []) or [day])       # «انتظار می‌رفت دیرترین این روز باشد»؛ پس دیرکرد = day − top
        return {"point": top, "lo": top, "hi": top, "q25": top, "q75": top, "mass": []}
    lo, hi = quantile(p, 0.1), quantile(p, 0.9)
    anchors = list(ls) + (list(prior) if prior else [])
    lo, hi = max(lo, min(anchors) - 1, day), min(hi, max(anchors) + 2)
    mean = sum(L * v for L, v in p.items())
    point = clamp(int(round(mean)), lo, hi)
    mass = [(L, round(v, 4)) for L, v in sorted(p.items()) if v >= 0.005]
    return {"point": point, "lo": lo, "hi": hi, "q25": quantile(p, 0.25), "q75": quantile(p, 0.75), "mass": mass}


def convolve(a, b):
    out = {}
    for x, px in a.items():
        for y, py in b.items():
            out[x + y] = out.get(x + y, 0.0) + px * py
    return out


def horizon(first, unconditional, k):
    """توزیع زمانِ شروعِ پریودِ i‌ام (i = 1..k) نسبت به آخرین شروع: چرخه‌ی اول شرطی، بقیه بی‌قید. بازه‌ها با افق گسترده‌تر می‌شوند."""
    cur, out = dict(first), []
    for i in range(1, k + 1):
        if i > 1:
            cur = convolve(cur, unconditional)
            keep = {s: v for s, v in cur.items() if v >= 1e-5}          # هرس دُم‌های ناچیز تا اندازه کوچک بماند
            z = sum(keep.values())
            cur = {s: v / z for s, v in keep.items()}
        out.append(cur)
    return out


def confidence(width, n_cycles, beyond):
    if beyond or n_cycles < 2:
        return "low" if beyond else "learning"
    if width <= 4 and n_cycles >= 4:
        return "high"
    return "medium" if width <= 8 else "low"
