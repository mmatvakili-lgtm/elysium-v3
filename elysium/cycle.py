"""چرخه‌ی ماهانه: محاسبه‌ی پیش‌بینی، فاز، بینش و بارگذاری داده.

بدون وابستگی به Flask (فقط یک اتصال sqlite گرفته می‌شود) تا هم API، هم کارهای زمان‌بندی‌شده و هم تست‌ها از همین منطق استفاده کنند.
همه‌چیز «تقویمی و تخمینی» است، نه تشخیص پزشکی.
"""
import math
from datetime import timedelta
from statistics import pstdev

from . import cycle_model as cm
from . import util

DEFAULT_CYCLE, DEFAULT_PERIOD = 28, 5
CYCLE_RANGE = (18, 60)            # بازه‌ی مجاز «چرخه‌ی معمول» (و کران‌های بازه‌ی اعلام‌شده) در تنظیمات
PERIOD_RANGE = (2, 20)            # بازه‌ی مجاز «طول پریود معمول»
PLAUSIBLE = (15, 60)              # فاصله‌هایی که از تاریخچه یاد گرفته می‌شوند (بیرون از آن اشتباه ثبت فرض می‌شود)
LUTEAL = 14                       # طول تقریبی فاز لوتئال؛ تخمک‌گذاری ≈ ۱۴ روز مانده به شروع بعدی
MIN_GAP = 10                      # دو شروع پریود نزدیک‌تر از این به‌احتمال زیاد ثبت تکراری است
MAX_PERIOD = 20
HISTORY_DAYS = 800                # ثبت پیشینه‌دار تا این‌قدر قبل
STALE_DAYS = 90                   # اگر از آخرین پریودِ ثبت‌شده این‌قدر گذشته، پیش‌بینی بی‌معنی است

PHASES = ("menstrual", "follicular", "ovulation", "luteal")
SYMPTOMS = ("cramps", "headache", "backache", "bloating", "tender", "acne", "nausea", "fatigue",
            "cravings", "insomnia", "anxious", "irritable", "sad", "sensitive", "spotting", "sleepy", "dizzy")
PARTNER_STATES = ("period", "bright", "calm", "pms")
SHARE_LEVELS = (0, 1, 2)          # ۰ خصوصی، ۱ فقط حال‌وهوای کلی، ۲ با حال امروز (بدون یادداشت)

DEFAULTS = {"enabled": 0, "avg_cycle": DEFAULT_CYCLE, "avg_period": DEFAULT_PERIOD, "share_level": 0,
            "remind_self": 1, "remind_partner": 0, "remind_days": 2, "show_fertile": 0, "remind_log": 0, "watch_partner": 1,
            "cycle_min": 0, "cycle_max": 0, "period_min": 0, "period_max": 0}      # بازه‌ی اعلام‌شده؛ ۰ = تعیین نشده
SETTING_COLS = tuple(DEFAULTS)


def clamp(n, lo, hi):
    return max(lo, min(hi, n))


def day_iso(d):
    return d.isoformat() if d else None


# ---------------------------------------------------------------- بارگذاری از دیتابیس
def load_settings(db, uid):
    row = db.execute("SELECT * FROM cycle_settings WHERE user_id=?", (uid,)).fetchone()
    out = dict(DEFAULTS)
    if row:
        out.update({k: row[k] for k in SETTING_COLS})
    return out


def load_periods(db, uid):
    """[{id, start(date), end(date|None)}] به ترتیب زمان"""
    rows = db.execute("SELECT id,start_day,end_day FROM cycle_periods WHERE user_id=? ORDER BY start_day", (uid,)).fetchall()
    out = []
    for r in rows:
        s = util.parse_date(r["start_day"])
        if s:
            out.append({"id": r["id"], "start": s, "end": util.parse_date(r["end_day"]) if r["end_day"] else None})
    return out


def load_logs(db, uid, since=None):
    sql, args = "SELECT * FROM cycle_logs WHERE user_id=?", [uid]
    if since:
        sql += " AND day>=?"
        args.append(since.isoformat())
    out = []
    for r in db.execute(sql + " ORDER BY day", args).fetchall():
        d = util.parse_date(r["day"])
        if d:
            out.append({"day": d, "flow": r["flow"], "mood": r["mood"], "energy": r["energy"], "pain": r["pain"],
                        "symptoms": [s for s in (r["symptoms"] or "").split(",") if s in SYMPTOMS], "note": r["note"] or ""})
    return out


def reset_sharing(db, user_ids):
    """وقتی ترکیب اعضای فضا عوض می‌شود، هر اشتراک قبلی باید دوباره و آگاهانه روشن شود."""
    ids = [int(i) for i in user_ids]
    if ids:
        db.execute(f"UPDATE cycle_settings SET share_level=0, remind_partner=0 WHERE user_id IN ({','.join('?' * len(ids))})", ids)


# ---------------------------------------------------------------- پیش‌بینی
def lengths(periods):
    out = []
    for a, b in zip(periods, periods[1:]):
        n = (b["start"] - a["start"]).days
        if PLAUSIBLE[0] <= n <= PLAUSIBLE[1]:
            out.append(n)
    return out


def predicted_length(periods, default):
    """(طول پیش‌بینی‌شده، تعداد چرخه‌های یادگرفته‌شده، فهرست آخرین طول‌ها). میانگین وزنی: چرخه‌های تازه‌تر وزن بیشتری دارند."""
    ls = lengths(periods)[-6:]
    if not ls:
        return default, 0, []
    w = list(range(1, len(ls) + 1))
    return int(round(sum(x * y for x, y in zip(ls, w)) / sum(w))), len(ls), ls


# ---- چرخه‌های متغیر (مثلاً یک بار ۲۶ روز، یک بار ۳۵ روز) ----
# میانگین تکی برای چنین چرخه‌هایی همیشه اشتباه است (۳۰ روز هیچ‌وقت درست نیست). پس به‌جای یک عدد، «توزیع» طول چرخه را می‌سازیم
# (cycle_model.py): تاریخچه‌ی وزن‌دار + «بازه‌ی معمول» اعلام‌شده‌ی کاربر + الگوی ترتیبی (یک‌درمیان/روند)، و شرطی می‌کنیم:
# اگر تا روز ۲۷ پریود نیامده، چرخه‌های کوتاه‌تر از ۲۷ حذف می‌شوند. چرخه‌های منظم دقیقاً با الگوریتم قبلی محاسبه می‌شوند.
VAR_MIN_CYCLES = 3
VAR_RANGE, VAR_SD = 6, 2.5        # اگر بیشترین‌منهایکمترین ≥ ۶ روز یا انحراف‌معیار ≥ ۲٫۵: «متغیر»
USER_RANGE_MIN_WIDTH = 3          # بازه‌ی اعلام‌شده‌ی کاربر از این پهن‌تر باشد، مدل بازه‌ای فعال می‌شود
POSTERIOR_VARIABLE_WIDTH = 5      # و فقط وقتی بازه‌ی نهاییِ ۸۰٪ این‌قدر پهن مانده باشد (داده‌ی منظم بر دانش قبلی غلبه می‌کند)
HORIZON = 6
HEAT_CYCLES = 3                   # برای چند چرخه‌ی بعدی «احتمال روزبه‌روز شروع پریود» ساخته می‌شود


def is_variable(ls):
    return len(ls) >= VAR_MIN_CYCLES and (max(ls) - min(ls) >= VAR_RANGE or pstdev(ls) >= VAR_SD)


def _opt(st, key):
    try:
        return int(st[key] or 0)
    except (KeyError, IndexError, TypeError, ValueError):
        return 0


def user_range(st, lo_key="cycle_min", hi_key="cycle_max", limits=PLAUSIBLE):
    """بازه‌ی اعلام‌شده‌ی کاربر (lo, hi) یا None. هر دو باید تنظیم شده و منطقی باشند."""
    lo, hi = _opt(st, lo_key), _opt(st, hi_key)
    if lo and hi and hi >= lo:
        return clamp(lo, *limits), clamp(hi, *limits)
    return None


def forecast(ls, day=1, prior=None):
    """توزیع طول چرخه‌ی جاری به شرطِ «تا روز day هنوز پریود نیامده» (L ≥ day).
    خروجی: point (میانگین توزیع)، lo/hi (بازه‌ی ۸۰٪)، q25/q75، beyond (از همه‌ی انتظارها طولانی‌تر شده)، n، pattern، _p (توزیع)."""
    ls = list(ls)[-10:]
    d = cm.distribution(ls, day, prior)
    if d is None:
        return None
    s = cm.summary(d, ls, prior, day)
    return {**s, "beyond": d["beyond"], "n": len(ls), "pattern": d["pattern"], "prior_w": d["prior_w"], "_p": d["p"]}


def _confidence(width, n_cycles):
    if n_cycles < 2:
        return "learning"
    return "high" if width <= 4 and n_cycles >= 4 else ("medium" if width <= 8 else "low")


def spread(ls):
    """نیم‌پهنای بازه‌ی عدم‌قطعیت (روز)"""
    if len(ls) < 2:
        return 2
    return clamp(int(round(pstdev(ls))), 1, 7)


def predicted_period(periods, default):
    ls = [(p["end"] - p["start"]).days + 1 for p in periods[-6:] if p["end"]]
    ls = [x for x in ls if 1 <= x <= 14]
    return clamp(int(round(sum(ls) / len(ls))), *PERIOD_RANGE) if ls else default


def ovulation_day(L, P):
    return min(max(L - LUTEAL, P + 3), L - 3)


def phase_of(day, P, L):
    """فاز یک «روز چرخه» (۱ = اولین روز پریود)"""
    ov = ovulation_day(L, P)
    if day <= P:
        return "menstrual"
    if day < ov - 1:
        return "follicular"
    if day <= ov + 1:
        return "ovulation"
    return "luteal"


def segments(P, L):
    ov = ovulation_day(L, P)
    raw = [("menstrual", 1, P), ("follicular", P + 1, ov - 2), ("ovulation", ov - 1, ov + 1), ("luteal", ov + 2, L)]
    return [{"phase": p, "from": a, "to": b} for p, a, b in raw if b >= a]


def compute(periods, today, st):
    """وضعیت امروز. st: avg_cycle, avg_period, show_fertile"""
    ps = sorted((p for p in periods if p["start"] <= today), key=lambda p: p["start"])
    if not ps:
        return {"has_data": False}
    last = ps[-1]
    L, n_cycles, ls = predicted_length(ps, st["avg_cycle"])
    sd = spread(ls)
    P = predicted_period(ps, st["avg_period"])
    day = (today - last["start"]).days + 1
    period_len = ((last["end"] - last["start"]).days + 1) if last["end"] else P
    ongoing = last["end"] is None and day <= P + 2
    next_start = last["start"] + timedelta(days=L)
    to_next = (next_start - today).days
    late = max(0, -to_next)
    ov = ovulation_day(L, period_len)
    ph = phase_of(day, period_len, L)
    seg = next((s for s in segments(period_len, L) if s["phase"] == ph), {"from": 1, "to": L})
    out = {
        "has_data": True, "day": day, "cycle_len": L, "period_len": P, "phase": ph, "phase_day": day - seg["from"] + 1,
        "phase_len": seg["to"] - seg["from"] + 1, "progress": clamp(day / L, 0, 1), "last_start": day_iso(last["start"]),
        "ongoing": ongoing, "open_period_id": last["id"] if last["end"] is None else None,
        "next_start": day_iso(next_start), "days_to_next": to_next, "late": late, "spread": sd,
        "window": [day_iso(next_start - timedelta(days=sd)), day_iso(next_start + timedelta(days=sd))],
        "pms": ph == "luteal" and to_next <= 5, "stale": day > STALE_DAYS, "cycles_learned": n_cycles,
        "segments": segments(period_len, L), "ovulation_day": ov if st["show_fertile"] else None,
    }
    preds, fertile = [], []
    for i in range(1, 7):
        s = last["start"] + timedelta(days=L * i)
        preds.append({"start": day_iso(s), "end": day_iso(s + timedelta(days=P - 1)),
                      "from": day_iso(s - timedelta(days=sd)), "to": day_iso(s + timedelta(days=sd))})
    if st["show_fertile"]:
        for i in range(0, 6):
            c0 = last["start"] + timedelta(days=L * i)
            fertile.append({"from": day_iso(c0 + timedelta(days=ov - 6)), "to": day_iso(c0 + timedelta(days=ov)),
                            "peak": day_iso(c0 + timedelta(days=ov - 1))})
    out["predictions"], out["fertile"] = preds, fertile
    all_ls = lengths(ps)[-10:]
    out["variable"], out["beyond"], out["range"] = False, False, [L, L]
    out["confidence"] = _confidence(2 * sd, n_cycles)
    prior = user_range(st)
    if is_variable(all_ls):
        _apply_variable(out, ps, last, day, all_ls, period_len, P, today, st, prior)
    elif prior and prior[1] - prior[0] >= USER_RANGE_MIN_WIDTH:
        f = forecast(all_ls, day, prior)                   # بازه‌ی اعلام‌شده + تاریخچه؛ اگر داده‌ی منظم بازه را تنگ کرد، همان الگوریتم قبلی می‌ماند
        if f and (f["beyond"] or day > prior[1] or f["lo"] > L or f["hi"] - f["lo"] >= POSTERIOR_VARIABLE_WIDTH):   # یا الگوریتم ساده از قبل رد شده ولی بازه‌ی کاربر هنوز اجازه می‌دهد
            _apply_variable(out, ps, last, day, all_ls, period_len, P, today, st, prior)
    out["user_range"] = list(prior) if prior else None
    return out


def _heat(last_start, dist, i):
    """احتمال روزبه‌روزِ شروع پریودِ i‌ام؛ p مطلق، h نسبت به بیشینه‌ی همان چرخه (برای رنگ‌آمیزی تقویم)"""
    top = max(dist.values())
    return [{"d": day_iso(last_start + timedelta(days=s)), "p": round(v, 3), "h": round(v / top, 2), "i": i}
            for s, v in sorted(dist.items()) if v >= 0.015 or v >= top * 0.12]


def _apply_variable(out, ps, last, day, ls, period_len, P, today, st, prior):
    """چرخه‌ی متغیر: پیش‌بینی، بازه، احتمال روزبه‌روز و پنجره‌ی باروری را از توزیع شرطی بازنویسی می‌کند"""
    f0, f = forecast(ls, 1, prior), forecast(ls, day, prior)
    L, lo, hi, beyond = f["point"], f["lo"], f["hi"], f["beyond"]
    sd = clamp(math.ceil((hi - lo) / 2), 1, 14)
    next_start = last["start"] + timedelta(days=L)
    ph = phase_of(day, period_len, L)
    seg = next((s for s in segments(period_len, L) if s["phase"] == ph), {"from": 1, "to": L})
    to_next = (next_start - today).days
    first = {L: 1.0} if beyond else f["_p"]
    hz = cm.horizon(first, f0["_p"], HORIZON)
    pr_lo = user_range(st, "period_min", "period_max", PERIOD_RANGE)
    P_hi = max(P, pr_lo[1]) if pr_lo else P
    out.update({
        "variable": True, "beyond": beyond, "cycle_len": L, "range": [lo, hi], "phase": ph, "phase_day": day - seg["from"] + 1,
        "phase_len": seg["to"] - seg["from"] + 1, "progress": clamp(day / L, 0, 1), "ongoing": last["end"] is None and day <= P + 2,
        "next_start": day_iso(next_start), "days_to_next": to_next, "late": max(0, -to_next), "spread": sd,
        "window": [day_iso(last["start"] + timedelta(days=lo)), day_iso(last["start"] + timedelta(days=hi))],
        "pms": ph == "luteal" and 0 < to_next <= 5 and not beyond, "segments": segments(period_len, L),
        "ovulation_day": ovulation_day(L, period_len) if st["show_fertile"] else None, "cycles_learned": len(ls),
        "confidence": cm.confidence(hi - lo, len(ls), beyond),
    })
    if out["confidence"] == "high":
        out["confidence"] = "medium"                                    # تاریخچه‌ی متغیر هرگز «بالا» نیست
    preds, fertile, heat, points = [], [], [], []
    for i, dist in enumerate(hz, 1):
        a, b = cm.quantile(dist, 0.1), cm.quantile(dist, 0.9)
        pt = L if i == 1 else int(round(sum(s * v for s, v in dist.items())))
        points.append((pt, a, b))
        s = last["start"] + timedelta(days=pt)
        preds.append({"start": day_iso(s), "end": day_iso(s + timedelta(days=P - 1)), "end_hi": day_iso(s + timedelta(days=P_hi - 1)),
                      "from": day_iso(last["start"] + timedelta(days=a if i > 1 else lo)), "to": day_iso(last["start"] + timedelta(days=b if i > 1 else hi))})
        if i <= HEAT_CYCLES:
            heat += _heat(last["start"], dist, i)
    if st["show_fertile"]:
        for j in range(min(4, HORIZON)):
            pt, a, b = points[j]
            c0 = last["start"] if j == 0 else last["start"] + timedelta(days=points[j - 1][0])
            lo_d, hi_d = (lo, hi) if j == 0 else (a, b)
            f_from = max(last["start"] + timedelta(days=lo_d - 20), c0 + timedelta(days=P))
            fertile.append({"from": day_iso(f_from), "to": day_iso(last["start"] + timedelta(days=hi_d - 14)),
                            "peak": day_iso(last["start"] + timedelta(days=pt - 15))})
    out["predictions"], out["fertile"], out["heat"] = preds, fertile, heat
    out["model"] = {"prior": list(prior) if prior else None, "prior_weight": f["prior_w"], "pattern": f["pattern"], "n": len(ls),
                    "q25": f["q25"], "q75": f["q75"], "dist": [[x, p] for x, p in f["mass"]], "from_day": day}


def partner_state(state):
    """چهار حالتِ کلی‌ای که همراه می‌بیند (بدون جزئیات باروری)"""
    if not state.get("has_data") or state.get("stale"):
        return None
    ph = state["phase"]
    if ph == "menstrual":
        return "period"
    if ph in ("follicular", "ovulation"):
        return "bright"
    return "pms" if state["pms"] else "calm"


# ---------------------------------------------------------------- آمار و بینش
def stats(periods, default_len, default_period, st=None):
    L, n, ls = predicted_length(periods, default_len)
    out = {"cycles": n, "lengths": ls, "avg": round(sum(ls) / len(ls), 1) if ls else None,
           "min": min(ls) if ls else None, "max": max(ls) if ls else None, "avg_period": predicted_period(periods, default_period),
           "sd": round(pstdev(ls), 1) if len(ls) > 1 else None, "regularity": None, "total_periods": len(periods),
           "user_range": None, "suggest_range": None, "outside": 0}
    if len(ls) >= 3:
        out["regularity"] = "regular" if out["sd"] <= 2 else ("mostly" if out["sd"] <= 4 else "irregular")
    pr = user_range(st) if st is not None else None
    out["user_range"] = list(pr) if pr else None
    if len(ls) >= 4:
        out["suggest_range"] = [min(ls), max(ls)]                    # «بازه‌ای که واقعاً دیده‌ام»؛ با یک لمس قابل اعمال است
    if pr and ls:
        out["outside"] = sum(1 for x in ls if x < pr[0] - 1 or x > pr[1] + 1)
    return out


def hints(periods, state, st):
    """هشدارهای ملایم؛ هیچ‌کدام تشخیص پزشکی نیستند"""
    out = []
    if st["cycles"] < 2:
        out.append("fewdata")
    if st["regularity"] == "irregular":
        out.append("irregular")
    if state.get("variable"):
        out.append("variable")
    if st.get("outside", 0) >= 2 and st["cycles"] >= 4 and st.get("suggest_range"):
        out.append("range_off")
    if state.get("model", {}).get("pattern") if state.get("has_data") else None:
        out.append("pattern_" + state["model"]["pattern"])
    if st["avg"] and st["cycles"] >= 3 and st["avg"] < 21:
        out.append("short")
    if st["avg"] and st["cycles"] >= 3 and st["avg"] > 38:
        out.append("long")
    if state.get("has_data") and state.get("late", 0) >= 10 and not state.get("stale"):
        out.append("late")
    if state.get("has_data") and state.get("stale"):
        out.append("stale")
    if any(p["end"] and (p["end"] - p["start"]).days + 1 >= 10 for p in periods[-4:]):
        out.append("longperiod")
    return out


def _avg(xs):
    xs = [x for x in xs if x is not None]
    return round(sum(xs) / len(xs), 2) if xs else None


def insights(periods, logs, L, P):
    """میانگین حال‌وهوا، انرژی و درد به تفکیک روزِ چرخه و فاز"""
    starts = [p["start"] for p in periods]
    by_day = {}
    by_phase = {ph: {"mood": [], "energy": [], "pain": [], "sym": {}} for ph in PHASES}
    n = 0
    for lg in logs:
        prior = [s for s in starts if s <= lg["day"]]
        if not prior:
            continue
        cd = (lg["day"] - prior[-1]).days + 1
        if cd > L + 7 or not any(lg[k] is not None for k in ("mood", "energy", "pain")):
            continue
        n += 1
        d = min(cd, L)
        slot = by_day.setdefault(d, {"mood": [], "energy": [], "pain": []})
        ph = by_phase[phase_of(d, P, L)]
        for k in ("mood", "energy", "pain"):
            if lg[k] is not None:
                slot[k].append(lg[k])
                ph[k].append(lg[k])
        for s in lg["symptoms"]:
            ph["sym"][s] = ph["sym"].get(s, 0) + 1
    return {
        "n_logs": n, "ready": n >= 7,
        "by_day": [{"day": d, **{k: _avg(by_day.get(d, {}).get(k, [])) for k in ("mood", "energy", "pain")}} for d in range(1, L + 1)],
        "by_phase": {ph: {"n": len(v["mood"]) + len(v["energy"]) + len(v["pain"]), "mood": _avg(v["mood"]), "energy": _avg(v["energy"]),
                          "pain": _avg(v["pain"]), "top": [k for k, _ in sorted(v["sym"].items(), key=lambda kv: (-kv[1], kv[0]))[:3]]}
                     for ph, v in by_phase.items()},
    }


# ---------------------------------------------------------------- کارت همراه و خروجی
def partner_card(db, viewer, use_ai=False):
    """آنچه همراهِ بیننده اجازه‌ی دیدنش را داده. اگر چیزی به اشتراک گذاشته نشده باشد، حتی وجود ردیابی هم لو نمی‌رود."""
    if not viewer["space_id"]:
        return {"shared": False}
    owner = db.execute("SELECT * FROM users WHERE space_id=? AND id!=?", (viewer["space_id"], viewer["id"])).fetchone()
    if not owner:
        return {"shared": False}
    if owner["gender"] == "male":
        return {"shared": False, "partner_is_male": True}
    st = load_settings(db, owner["id"])
    if not st["enabled"] or st["share_level"] < 1:
        return {"shared": False}
    today = util.local_today(owner["tz"])
    state = compute(load_periods(db, owner["id"]), today, st)
    ps = partner_state(state)
    out = {"shared": True, "level": st["share_level"], "name": owner["display_name"], "state": ps,
           "notify": bool(st["remind_partner"]), "remind_days": st["remind_days"]}      # همراه خودش اجازه داده به بیننده یادآور برسد؟
    if ps:
        out["days_to_next"] = max(state["days_to_next"], 0)
    if ps and st["share_level"] >= 2:
        row = db.execute("SELECT mood,energy,pain,flow,symptoms FROM cycle_logs WHERE user_id=? AND day=?", (owner["id"], today.isoformat())).fetchone()
        if row:
            out["today"] = {"mood": row["mood"], "energy": row["energy"], "pain": row["pain"], "flow": row["flow"],
                            "symptoms": [s for s in (row["symptoms"] or "").split(",") if s in SYMPTOMS]}
    if ps:
        from . import cycle_guide
        snap = cycle_guide.snapshot(ps, out.get("today"), st["share_level"])
        snap["period_day"] = state["phase_day"] if ps == "period" else None
        out["guide"] = cycle_guide.guide(snap, viewer["lang"], use_ai=use_ai)
    return out


def export_data(db, uid):
    """نسخه‌ی کامل داده‌ی چرخه‌ی همین کاربر (فقط خودش؛ در خروجی فضا برای همراه هرگز نمی‌آید)"""
    st = load_settings(db, uid)
    if not st["enabled"] and not db.execute("SELECT 1 FROM cycle_periods WHERE user_id=?", (uid,)).fetchone():
        return None
    return {
        "settings": st,
        "periods": [dict(r) for r in db.execute("SELECT start_day,end_day FROM cycle_periods WHERE user_id=? ORDER BY start_day", (uid,))],
        "logs": [dict(r) for r in db.execute("SELECT day,flow,mood,energy,pain,symptoms,note FROM cycle_logs WHERE user_id=? ORDER BY day", (uid,))],
    }
