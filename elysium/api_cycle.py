"""چرخه‌ی ماهانه: ثبت پریود و حال روزانه، پیش‌بینی زنده، اشتراک‌گذاری اختیاری با همراه.

حریم خصوصی: داده‌ی هر کاربر فقط مال خودش است (user_id). همراه فقط آنچه صاحب‌داده صریحاً اجازه داده می‌بیند (cycle.partner_card)،
و یادداشت‌های شخصی هرگز به اشتراک گذاشته نمی‌شوند.
"""
import re
from datetime import timedelta

from flask import Blueprint, g

from .api_common import body, ok, to_int
from .db import get_db, one, run
from . import cycle, security as sec, util

bp = Blueprint("cycle", __name__, url_prefix="/api")
BOOLS = ("enabled", "remind_self", "remind_partner", "show_fertile", "remind_log", "watch_partner")
ISO = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def _today():
    return util.local_today(g.user["tz"])


def _day(v, today):
    """تاریخ ISO معتبر، نه در آینده و نه خیلی قدیمی؛ وگرنه None"""
    if not isinstance(v, str) or not ISO.match(v):
        return None
    d = util.parse_date(v)
    if not d or d > today or d < today - timedelta(days=cycle.HISTORY_DAYS):
        return None
    return d


def _guard():
    return None if sec.hit(f"cycle:{g.user['id']}", 400, 3600) else sec.err("rate_limited", 429)


def _period_view(p):
    return {"id": p["id"], "start": p["start"].isoformat(), "end": p["end"].isoformat() if p["end"] else None,
            "length": (p["end"] - p["start"]).days + 1 if p["end"] else None}


def _log_view(lg):
    return {"day": lg["day"].isoformat(), "flow": lg["flow"], "mood": lg["mood"], "energy": lg["energy"], "pain": lg["pain"],
            "symptoms": lg["symptoms"], "note": lg["note"]}


def _summary():
    db, uid = get_db(), g.user["id"]
    st = cycle.load_settings(db, uid)
    today = _today()
    out = {"today": today.isoformat(), "settings": {k: (bool(v) if k in BOOLS else v) for k, v in st.items()}}
    if not st["enabled"]:
        return out
    periods = cycle.load_periods(db, uid)
    logs = cycle.load_logs(db, uid, today - timedelta(days=420))
    state = cycle.compute(periods, today, st)
    stats = cycle.stats(periods, st["avg_cycle"], st["avg_period"], st)
    out.update({"periods": [_period_view(p) for p in periods[-48:]], "logs": [_log_view(x) for x in logs], "state": state,
                "stats": stats, "hints": cycle.hints(periods, state, stats),
                "insights": cycle.insights(periods, logs, state["cycle_len"], state["period_len"]) if state["has_data"] else None})
    return out


def _conflict(periods, start, end, skip_id):
    end = end or start
    for p in periods:
        if p["id"] == skip_id:
            continue
        if abs((p["start"] - start).days) < cycle.MIN_GAP:
            return "period_too_close"
        if start <= (p["end"] or p["start"]) and end >= p["start"]:
            return "period_overlap"
    return None


# ------------------------------------------------------------------ خلاصه و تنظیمات
@bp.get("/cycle")
@sec.auth
def cycle_get():
    return ok(**_summary())


@bp.put("/cycle/settings")
@sec.auth
def settings_put():
    bad = _guard()
    if bad:
        return bad
    d, uid = body(), g.user["id"]
    if d.get("enabled") and g.user["gender"] == "male":
        return sec.err("cycle_not_for_male", 409)
    cur = cycle.load_settings(get_db(), uid)
    new = dict(cur)
    for k in BOOLS:
        if k in d:
            new[k] = 1 if d[k] else 0
    for k, lo, hi in (("avg_cycle", *cycle.CYCLE_RANGE), ("avg_period", *cycle.PERIOD_RANGE), ("remind_days", 1, 5), ("share_level", 0, 2)):
        if k in d:
            n = to_int(d[k], None, lo, hi)
            if n is None:
                return sec.err("bad_value")
            new[k] = n
    for lo_k, hi_k, limits, mid_k in (("cycle_min", "cycle_max", cycle.CYCLE_RANGE, "avg_cycle"), ("period_min", "period_max", cycle.PERIOD_RANGE, "avg_period")):
        if lo_k in d or hi_k in d:
            vals = []
            for k in (lo_k, hi_k):
                n = to_int(d.get(k, cur[k]), None, 0, limits[1])
                if n is None or (n and n < limits[0]):
                    return sec.err("bad_value")
                vals.append(n)
            lo, hi = vals
            if bool(lo) != bool(hi):                       # تک‌کرانه معنی ندارد: دیگری همان مقدار می‌شود
                lo = hi = lo or hi
            if lo > hi:
                lo, hi = hi, lo
            new[lo_k], new[hi_k] = lo, hi
            if lo:
                new[mid_k] = int(round((lo + hi) / 2))       # عدد تکیِ قدیمی همیشه با وسط بازه هماهنگ می‌ماند
    if new["share_level"] == 0:
        new["remind_partner"] = 0
    cols = ",".join(("user_id", *cycle.SETTING_COLS, "updated_at"))
    run(f"REPLACE INTO cycle_settings({cols}) VALUES({','.join('?' * (len(cycle.SETTING_COLS) + 2))})",
        (uid, *[new[c] for c in cycle.SETTING_COLS], util.iso()))
    if new["share_level"] != cur["share_level"]:
        sec.audit("cycle_sharing", detail=str(new["share_level"]))
    return ok(**_summary())


# ------------------------------------------------------------------ پریود
def tell_started(db, user, start, today):
    """اعلان «پریودش شروع شد» به همراه (فقط با اجازه‌ی صریح و یک بار)؛ هم از سایت و هم از ربات"""
    st = cycle.load_settings(db, user["id"])
    if (today - start).days > 1 or st["share_level"] < 1 or not st["remind_partner"]:
        return
    partner = sec.partner_of(user)
    if partner and cycle.load_settings(db, partner["id"])["watch_partner"]:
        from . import jobs
        from .notify import notify
        if jobs._once(db, user["id"], "p_started", start.isoformat()):
            notify(partner, "n_cycle_started_partner", name=user["display_name"])


@bp.post("/cycle/period")
@sec.auth
def period_add():
    bad = _guard()
    if bad:
        return bad
    d, today, uid = body(), _today(), g.user["id"]
    start = _day(d.get("start_day"), today)
    if not start:
        return sec.err("bad_date")
    end = None
    if d.get("end_day"):
        end = _day(d["end_day"], today)
        if not end or end < start or (end - start).days + 1 > cycle.MAX_PERIOD:
            return sec.err("bad_date")
    problem = _conflict(cycle.load_periods(get_db(), uid), start, end, None)
    if problem:
        return sec.err(problem, 409)
    run("INSERT INTO cycle_periods(user_id,start_day,end_day,created_at) VALUES(?,?,?,?)",
        (uid, start.isoformat(), end.isoformat() if end else None, util.iso()))
    tell_started(get_db(), g.user, start, today)
    return ok(**_summary())


@bp.post("/cycle/period/end")
@sec.auth
def period_end():
    bad = _guard()
    if bad:
        return bad
    d, today, uid = body(), _today(), g.user["id"]
    open_ = [p for p in cycle.load_periods(get_db(), uid) if p["end"] is None]
    if not open_:
        return sec.err("no_open_period", 409)
    p = open_[-1]
    end = _day(d.get("end_day") or today.isoformat(), today)
    if not end or end < p["start"] or (end - p["start"]).days + 1 > cycle.MAX_PERIOD:
        return sec.err("bad_date")
    run("UPDATE cycle_periods SET end_day=? WHERE id=?", (end.isoformat(), p["id"]))
    return ok(**_summary())


@bp.patch("/cycle/period/<int:pid>")
@sec.auth
def period_edit(pid):
    bad = _guard()
    if bad:
        return bad
    d, today, uid = body(), _today(), g.user["id"]
    periods = cycle.load_periods(get_db(), uid)
    cur = next((p for p in periods if p["id"] == pid), None)
    if not cur:
        return sec.err("not_found", 404)
    start, end = cur["start"], cur["end"]
    if "start_day" in d:
        start = _day(d["start_day"], today)
    if "end_day" in d:
        end = _day(d["end_day"], today) if d["end_day"] else None
        if d["end_day"] and not end:
            return sec.err("bad_date")
    if not start or (end and (end < start or (end - start).days + 1 > cycle.MAX_PERIOD)):
        return sec.err("bad_date")
    problem = _conflict(periods, start, end, pid)
    if problem:
        return sec.err(problem, 409)
    run("UPDATE cycle_periods SET start_day=?, end_day=? WHERE id=?", (start.isoformat(), end.isoformat() if end else None, pid))
    return ok(**_summary())


@bp.delete("/cycle/period/<int:pid>")
@sec.auth
def period_delete(pid):
    run("DELETE FROM cycle_periods WHERE id=? AND user_id=?", (pid, g.user["id"]))
    return ok(**_summary())


# ------------------------------------------------------------------ حال روزانه
@bp.put("/cycle/log/<day>")
@sec.auth
def log_put(day):
    bad = _guard()
    if bad:
        return bad
    d, uid = body(), g.user["id"]
    when = _day(day, _today())
    if not when:
        return sec.err("bad_date")

    def level(key, lo, hi):
        v = d.get(key)
        if v is None or v == "":
            return None
        n = to_int(v, None, lo, hi)
        if n is None:
            raise ValueError(key)
        return n
    try:
        flow, mood, energy, pain = level("flow", 0, 3), level("mood", 1, 5), level("energy", 1, 5), level("pain", 0, 5)
    except ValueError:
        return sec.err("bad_value")
    raw = d.get("symptoms")
    syms = list(dict.fromkeys(s for s in (raw if isinstance(raw, list) else []) if isinstance(s, str) and s in cycle.SYMPTOMS))[:10]
    note = util.clean(d.get("note"), 500, multiline=True)
    if all(x is None for x in (flow, mood, energy, pain)) and not syms and not note:
        run("DELETE FROM cycle_logs WHERE user_id=? AND day=?", (uid, when.isoformat()))
    else:
        run("REPLACE INTO cycle_logs(user_id,day,flow,mood,energy,pain,symptoms,note,updated_at) VALUES(?,?,?,?,?,?,?,?,?)",
            (uid, when.isoformat(), flow, mood, energy, pain, ",".join(syms), note or None, util.iso()))
        _tell_partner(uid, when, mood, pain, syms)
    return ok(**_summary())


def _tell_partner(uid, when, mood, pain, syms, user=None):
    """«حال امروزم» را (فقط اگر خودش سطح اشتراک ۲ و یادآور همراه را روشن کرده و همراه هم اعلان خواسته) با راهنمای مراقبت برای همراه می‌فرستد؛ روزی یک‌بار"""
    from .texts import tr
    user = user or g.user
    if when != util.local_today(user["tz"]) or not (syms or (mood and mood <= 2) or (pain and pain >= 4)):
        return
    st = cycle.load_settings(get_db(), uid)
    if st["share_level"] < 2 or not st["remind_partner"]:
        return
    partner = sec.partner_of(user)
    if not partner or not cycle.load_settings(get_db(), partner["id"])["watch_partner"]:
        return
    from . import jobs
    from .notify import notify
    if not jobs._once(get_db(), uid, "p_status", when.isoformat()):
        return
    lang = partner["lang"]
    shown = [tr(lang, "cyl_sym_" + k) for k in syms[:4]]
    tip = tr(lang, "cyl_tip_" + syms[0]) if syms else tr(lang, "cyl_tip_mood_low" if mood and mood <= 2 else "cyl_tip_pain_high")
    try:                                                          # راهنمای تحلیل‌شده (هوش مصنوعی یا تحلیل ترکیبی محلی) جای نکته‌ی ساده می‌نشیند
        gd = cycle.partner_card(get_db(), partner, use_ai=True).get("guide")
        if gd:
            tip = gd["headline"] + "\n" + "\n".join("• " + x for x in gd["do"][:3]) + (("\n⚠️ " + gd["watch"]) if gd.get("watch") else "")
    except Exception:
        pass
    sep = "، " if lang == "fa" else ", "
    lines = []
    if mood:
        lines.append(f"{tr(lang, 'cyl_lbl_mood')}: {tr(lang, 'cyl_mood_%d' % mood)}")
    if shown:
        lines.append(f"{tr(lang, 'cyl_lbl_syms')}: {sep.join(shown)}")
    notify(partner, "n_cycle_status_partner", name=user["display_name"], lines="\n".join(lines), tip=tip)


@bp.delete("/cycle/log/<day>")
@sec.auth
def log_delete(day):
    if ISO.match(day):
        run("DELETE FROM cycle_logs WHERE user_id=? AND day=?", (g.user["id"], day))
    return ok(**_summary())


# ------------------------------------------------------------------ همراه و حذف
@bp.get("/cycle/partner")
@sec.in_space
def partner_view():
    return ok(**cycle.partner_card(get_db(), g.user))


@bp.get("/cycle/partner/guide")
@sec.in_space
def partner_guide():
    """همان کارتِ همراه ولی با تحلیل هوش مصنوعی (اگر در دسترس باشد)؛ فرانت اول نسخه‌ی محلی را نشان می‌دهد و بعد این را جایگزین می‌کند"""
    if not sec.hit(f"cycle-guide:{g.user['id']}", 30, 3600):
        return sec.err("rate_limited", 429)
    card = cycle.partner_card(get_db(), g.user, use_ai=True)
    return ok(guide=card.get("guide"))


@bp.post("/cycle/erase")
@sec.auth
def erase():
    uid = g.user["id"]
    if not sec.hit(f"cycle-erase:{uid}", 5, 3600):
        return sec.err("rate_limited", 429)
    if not sec.verify_password(g.user["password_hash"], str(body().get("password", ""))):
        return sec.err("invalid_credentials", 403)
    for tbl in ("cycle_periods", "cycle_logs", "cycle_notified", "cycle_settings"):
        run(f"DELETE FROM {tbl} WHERE user_id=?", (uid,))
    sec.audit("cycle_deleted")
    return ok(**_summary())
