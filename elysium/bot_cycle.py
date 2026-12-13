"""چرخه در ربات تلگرام: تأیید شروع/پایان پریود، ثبت گام‌به‌گام حال روزانه (همه با دکمه)، وضعیت امروز و هفته‌ی اخیر،
یادآور روزهای ثبت‌نشده. فقط در چت خصوصی با خودِ کاربر؛ هیچ داده‌ای از اینجا به همراه نمی‌رسد مگر طبق سطح اشتراکِ خودش
(همان منطق سایت: api_cycle.tell_started / _tell_partner).

callback (همه با پیشوند cy:، کوتاه‌تر از ۶۴ بایت، بدون حالت ذخیره‌شده؛ off = چند روز پیش، ۰..۶):
  ps:<off> شروع پریود | pe:<off> پایان پریود | pu:<id> / eu:<id> واگرد شروع / پایان | x:<s|e|l> «هنوز نه / بعداً»
  l:<off>:<گام> نمایش گام ثبت | v:<off>:<فیلد>:<مقدار> ثبت مقدار و رفتن به گام بعد | y:<off>:<i> نشانه | d:<off> پایان ثبت
  t وضعیت | h هفته‌ی اخیر | m روزهای ثبت‌نشده | q خاموش‌کردن یادآور ثبت"""
from datetime import timedelta

from . import api_cycle, cycle, notify as nt, util
from .db import get_db
from .texts import tr

MOODS = ("😞", "🙁", "😐", "🙂", "😍")
STEPS = ("m", "e", "p", "f", "s")
FIELD = {"m": ("mood", 1, 5), "e": ("energy", 1, 5), "p": ("pain", 0, 5), "f": ("flow", 0, 3)}
BACK = 6                                  # تا چند روز پیش را می‌شود از ربات ثبت کرد
CMDS = {"/period", "/cycle", "/mood"}


# ------------------------------------------------------------------ ابزار
def _say(user, text, markup=None):
    nt.send_text(user["tg_chat_id"], text, markup)


def _edit(chat_id, mid, text, markup=None):
    payload = {"chat_id": chat_id, "message_id": mid, "text": text[:4000]}
    if markup:
        payload["reply_markup"] = markup
    nt.tg("editMessageText", json=payload)


def _btn(lang, key, data, **kw):
    return {"text": tr(lang, key, **kw), "callback_data": data}


def _fmt(user, d):
    sp = get_db().execute("SELECT calendar FROM spaces WHERE id=?", (user["space_id"],)).fetchone()
    if sp and sp["calendar"] == "jalali":
        y, m, dd = util.g2j(d.year, d.month, d.day)
        return f"{y}/{m:02d}/{dd:02d}"
    return d.isoformat()


def _short(d):
    return f"{d.month:02d}-{d.day:02d}"


def _label(user, today, off):
    lang = user["lang"]
    if off == 0:
        return tr(lang, "cyb_today")
    if off == 1:
        return tr(lang, "cyb_yday")
    return _fmt(user, today - timedelta(days=off))


def _site(user, rows):
    rows.append(nt.site_markup(tr(user["lang"], "open_site"), "cycle")["inline_keyboard"][0])
    return {"inline_keyboard": rows}


def _enabled(db, user):
    """کاربرِ مجاز؟ (چرخه روشن و غیر از حالت «مرد»)؛ وگرنه راهنمای روشن‌کردن"""
    if user["gender"] != "male" and cycle.load_settings(db, user["id"])["enabled"]:
        return True
    _say(user, tr(user["lang"], "cyb_off"), nt.site_markup(tr(user["lang"], "open_site"), "cycle"))
    return False


def _today(user):
    return util.local_today(user["tz"])


def _log(db, uid, day):
    return db.execute("SELECT * FROM cycle_logs WHERE user_id=? AND day=?", (uid, day.isoformat())).fetchone()


def _in_period(db, uid, day):
    """آیا این روز داخل یک پریود ثبت‌شده است؟ (پریود بازمانده تا طول معمول + ۲ روز حساب می‌شود)"""
    extra = cycle.load_settings(db, uid)["avg_period"] + 1
    return any(p["start"] <= day <= (p["end"] or p["start"] + timedelta(days=extra)) for p in cycle.load_periods(db, uid))


def _save(db, uid, day, **vals):
    row = _log(db, uid, day)
    cur = {k: (row[k] if row else None) for k in ("flow", "mood", "energy", "pain", "symptoms", "note")}
    cur.update(vals)
    db.execute("REPLACE INTO cycle_logs(user_id,day,flow,mood,energy,pain,symptoms,note,updated_at) VALUES(?,?,?,?,?,?,?,?,?)",
               (uid, day.isoformat(), cur["flow"], cur["mood"], cur["energy"], cur["pain"], cur["symptoms"] or "", cur["note"], util.iso()))


def _summary_lines(user, row):
    lang = user["lang"]
    if not row:
        return []
    out = []
    if row["mood"]:
        out.append(f"{tr(lang, 'cyl_lbl_mood')}: {tr(lang, 'cyl_mood_%d' % row['mood'])}")
    if row["energy"]:
        out.append(f"{tr(lang, 'cyb_l_energy')}: {'⚡' * row['energy']}")
    if row["pain"] is not None:
        out.append(f"{tr(lang, 'cyb_l_pain')}: {row['pain']}/5")
    if row["flow"] is not None:
        out.append(f"{tr(lang, 'cyb_l_flow')}: {tr(lang, 'cyb_flow_%d' % row['flow'])}")
    syms = [s for s in (row["symptoms"] or "").split(",") if s in cycle.SYMPTOMS]
    if syms:
        out.append(f"{tr(lang, 'cyl_lbl_syms')}: " + ("، " if lang == "fa" else ", ").join(tr(lang, "cyl_sym_" + s) for s in syms))
    return out


# ------------------------------------------------------------------ پریود
def start_period(db, user, off):
    """(وضعیت، شناسه) — وضعیت: ok | dup | close | overlap | bad"""
    today = _today(user)
    start = today - timedelta(days=off)
    if not 0 <= off <= BACK:
        return "bad", None
    periods = cycle.load_periods(db, user["id"])
    if any(p["start"] == start for p in periods):
        return "dup", None
    problem = api_cycle._conflict(periods, start, None, None)
    if problem:
        return ("close" if problem == "period_too_close" else "overlap"), None
    cur = db.execute("INSERT INTO cycle_periods(user_id,start_day,end_day,created_at) VALUES(?,?,?,?)", (user["id"], start.isoformat(), None, util.iso()))
    api_cycle.tell_started(db, user, start, today)
    return "ok", cur.lastrowid


def end_period(db, user, off):
    """(وضعیت، شناسه، شروع) — وضعیت: ok | none | before | long | bad"""
    today = _today(user)
    end = today - timedelta(days=off)
    open_ = [p for p in cycle.load_periods(db, user["id"]) if p["end"] is None]
    if not 0 <= off <= BACK:
        return "bad", None, None
    if not open_:
        return "none", None, None
    p = open_[-1]
    if end < p["start"]:
        return "before", None, p["start"]
    if (end - p["start"]).days + 1 > cycle.MAX_PERIOD:
        return "long", None, p["start"]
    db.execute("UPDATE cycle_periods SET end_day=? WHERE id=?", (end.isoformat(), p["id"]))
    return "ok", p["id"], p["start"]


def _after_start(user, today, off, pid):
    lang = user["lang"]
    return {"inline_keyboard": [[_btn(lang, "cyb_b_log_today", f"cy:l:{off}:m")], [_btn(lang, "cyb_b_undo", f"cy:pu:{pid}")]]}


def on_period_cb(db, user, chat_id, mid, act, parts):
    lang, today = user["lang"], _today(user)
    if act == "ps":
        off = _int(parts[2], 0, BACK)
        st, pid = start_period(db, user, off)
        d = _fmt(user, today - timedelta(days=off))
        if st == "ok":
            return _edit(chat_id, mid, tr(lang, "cyb_start_ok", date=d), _after_start(user, today, off, pid))
        return _edit(chat_id, mid, tr(lang, {"dup": "cyb_start_dup", "close": "cyb_start_close", "overlap": "cyb_start_close"}.get(st, "cyb_bad"), date=d))
    if act == "pe":
        off = _int(parts[2], 0, BACK)
        st, pid, start = end_period(db, user, off)
        d = _fmt(user, today - timedelta(days=off))
        if st == "ok":
            n = (today - timedelta(days=off) - start).days + 1
            kb = {"inline_keyboard": [[_btn(lang, "cyb_b_undo", f"cy:eu:{pid}")]]}
            return _edit(chat_id, mid, tr(lang, "cyb_end_ok", date=d, n=n), kb)
        return _edit(chat_id, mid, tr(lang, {"none": "cyb_end_none", "before": "cyb_end_before", "long": "cyb_end_long"}.get(st, "cyb_bad"), start=_fmt(user, start) if start else ""))
    if act == "pu":                                   # واگرد شروعِ همین ثبت (فقط پریودِ خودش)
        db.execute("DELETE FROM cycle_periods WHERE id=? AND user_id=?", (_int(parts[2], 0, 1 << 40), user["id"]))
        return _edit(chat_id, mid, tr(lang, "cyb_undo_ok"))
    if act == "eu":
        db.execute("UPDATE cycle_periods SET end_day=NULL WHERE id=? AND user_id=?", (_int(parts[2], 0, 1 << 40), user["id"]))
        return _edit(chat_id, mid, tr(lang, "cyb_undo_ok"))


def _int(v, lo, hi):
    try:
        return max(lo, min(hi, int(v)))
    except (TypeError, ValueError):
        return lo


# ------------------------------------------------------------------ پرسش شروع/پایان (از زمان‌بند)
def start_keyboard(user, late=False):
    lang = user["lang"]
    row = [_btn(lang, "cyb_b_yes_today", "cy:ps:0"), _btn(lang, "cyb_b_yday", "cy:ps:1")]
    rows = [row, [_btn(lang, "cyb_b_ago", "cy:ps:2", n=2), _btn(lang, "cyb_b_ago", "cy:ps:3", n=3), _btn(lang, "cyb_b_ago", "cy:ps:4", n=4)] if late else [],
            [_btn(lang, "cyb_b_not_yet", "cy:x:s")]]
    return _site(user, [r for r in rows if r])


def end_keyboard(user):
    lang = user["lang"]
    return _site(user, [[_btn(lang, "cyb_b_ended_today", "cy:pe:0"), _btn(lang, "cyb_b_yday", "cy:pe:1")],
                        [_btn(lang, "cyb_b_ago", "cy:pe:2", n=2), _btn(lang, "cyb_b_ago", "cy:pe:3", n=3)], [_btn(lang, "cyb_b_still", "cy:x:e")]])


def log_prompt_keyboard(user, db, off=0, missed=()):
    """دکمه‌های حال کلی برای روز مورد نظر + روزهای ثبت‌نشده + خاموش‌کردن یادآور"""
    lang = user["lang"]
    rows = [[{"text": f"{e}", "callback_data": f"cy:v:{off}:m:{i + 1}"} for i, e in enumerate(MOODS)]]
    today = _today(user)
    miss = [o for o in missed if o != off][:3]
    if miss:
        rows.append([{"text": "📅 " + _label(user, today, o), "callback_data": f"cy:l:{o}:m"} for o in miss])
    rows.append([_btn(lang, "cyb_b_stop", "cy:q")])
    return _site(user, rows)


def missed_days(db, user, span=3):
    """روزهای اخیر (امروز را شامل نمی‌شود) که ثبت ندارند و بعد از اولین پریودِ ثبت‌شده‌اند"""
    periods = cycle.load_periods(db, user["id"])
    if not periods:
        return []
    today, first = _today(user), periods[0]["start"]
    return [o for o in range(1, span + 1) if today - timedelta(days=o) >= first and not _log(db, user["id"], today - timedelta(days=o))]


# ------------------------------------------------------------------ ثبت گام‌به‌گام حال روز
def _next_step(db, user, off, step):
    day = _today(user) - timedelta(days=off)
    i = STEPS.index(step) + 1
    while i < len(STEPS) and STEPS[i] == "f" and not _in_period(db, user["id"], day):
        i += 1
    return STEPS[i] if i < len(STEPS) else None


def _step_screen(db, user, off, step):
    lang, today = user["lang"], _today(user)
    day = today - timedelta(days=off)
    row = _log(db, user["id"], day)
    head = tr(lang, "cyb_log_head", date=_label(user, today, off))
    done = _summary_lines(user, row)
    text = head + ("\n" + "\n".join(done) if done else "") + "\n\n" + tr(lang, "cyb_q_" + step)
    skip = [_btn(lang, "cyb_b_skip", f"cy:l:{off}:{_next_step(db, user, off, step)}" if _next_step(db, user, off, step) else f"cy:d:{off}"),
            _btn(lang, "cyb_b_done", f"cy:d:{off}")]
    if step == "s":
        chosen = set((row["symptoms"] if row else "").split(","))
        btns = [{"text": ("✅ " if s in chosen else "") + tr(lang, "cyl_sym_" + s), "callback_data": f"cy:y:{off}:{i}"} for i, s in enumerate(cycle.SYMPTOMS)]
        rows = [btns[i:i + 2] for i in range(0, len(btns), 2)] + [[_btn(lang, "cyb_b_done", f"cy:d:{off}")]]
    else:
        name, lo, hi = FIELD[step]
        if step == "m":
            vals = [{"text": f"{MOODS[v - 1]}", "callback_data": f"cy:v:{off}:m:{v}"} for v in range(lo, hi + 1)]
        elif step == "f":
            vals = [{"text": tr(lang, "cyb_flow_%d" % v), "callback_data": f"cy:v:{off}:f:{v}"} for v in range(lo, hi + 1)]
        else:
            vals = [{"text": ("0" if v == 0 else str(v)), "callback_data": f"cy:v:{off}:{step}:{v}"} for v in range(lo, hi + 1)]
        rows = [vals[:3], vals[3:]] if step == "f" else [vals]
        rows.append(skip)
    return text, {"inline_keyboard": [r for r in rows if r]}


def _finish(db, user, off):
    lang, today = user["lang"], _today(user)
    day = today - timedelta(days=off)
    row = _log(db, user["id"], day)
    lines = _summary_lines(user, row)
    if not lines:
        return tr(lang, "cyb_empty"), {"inline_keyboard": [[_btn(lang, "cyb_b_log_today", f"cy:l:{off}:m")]]}
    syms = [s for s in (row["symptoms"] or "").split(",") if s in cycle.SYMPTOMS]
    try:
        api_cycle._tell_partner(user["id"], day, row["mood"], row["pain"], syms, user)
    except Exception:
        pass
    st = cycle.load_settings(db, user["id"])
    text = tr(lang, "cyb_saved", date=_label(user, today, off)) + "\n" + "\n".join(lines)
    if st["share_level"] == 0:
        text += "\n\n" + tr(lang, "cyb_private")
    rows = [[_btn(lang, "cyb_b_edit", f"cy:l:{off}:m"), _btn(lang, "cyb_b_status", "cy:t")]]
    miss = missed_days(db, user)
    if miss:
        rows.append([_btn(lang, "cyb_b_missed", "cy:m")])
    return text, {"inline_keyboard": rows}


def on_log_cb(db, user, chat_id, mid, act, parts):
    off = _int(parts[2], 0, BACK)
    lang = user["lang"]
    day = _today(user) - timedelta(days=off)
    if act == "l":
        step = parts[3] if len(parts) > 3 and parts[3] in STEPS else "m"
        return _edit(chat_id, mid, *_step_screen(db, user, off, step))
    if act == "v" and len(parts) == 5 and parts[3] in FIELD:
        name, lo, hi = FIELD[parts[3]]
        try:
            val = int(parts[4])
        except ValueError:
            return
        if not lo <= val <= hi:
            return
        _save(db, user["id"], day, **{name: val})
        nxt = _next_step(db, user, off, parts[3])
        return _edit(chat_id, mid, *(_step_screen(db, user, off, nxt) if nxt else _finish(db, user, off)))
    if act == "y" and len(parts) == 4:
        i = _int(parts[3], 0, len(cycle.SYMPTOMS) - 1)
        row = _log(db, user["id"], day)
        cur = [s for s in (row["symptoms"] if row else "").split(",") if s in cycle.SYMPTOMS]
        s = cycle.SYMPTOMS[i]
        cur = [x for x in cur if x != s] if s in cur else (cur + [s])[:10]
        _save(db, user["id"], day, symptoms=",".join(cur))
        return _edit(chat_id, mid, *_step_screen(db, user, off, "s"))
    if act == "d":
        return _edit(chat_id, mid, *_finish(db, user, off))


# ------------------------------------------------------------------ وضعیت، تاریخچه، روزهای ثبت‌نشده
def status(db, user):
    lang, today = user["lang"], _today(user)
    periods = cycle.load_periods(db, user["id"])
    st = cycle.load_settings(db, user["id"])
    state = cycle.compute(periods, today, st)
    rows = []
    if not state["has_data"]:
        lines = [tr(lang, "cyb_nodata")]
        rows.append([_btn(lang, "cyb_b_start", "cy:ps:0")])
        return "🌸 " + "\n".join(lines), _site(user, rows)
    lines = [tr(lang, "cyb_status_head"), tr(lang, "cyb_s_day", day=state["day"], phase=tr(lang, "cyb_phase_" + state["phase"]))]
    open_ = state["open_period_id"] is not None
    if state["ongoing"] and open_:
        lines.append(tr(lang, "cyb_s_period_day", day=state["day"]))
    d = state["days_to_next"]
    if d > 0:
        lines.append(tr(lang, "cyb_s_next", date=_fmt(user, util.parse_date(state["next_start"])), days=d))
    elif d == 0:
        lines.append(tr(lang, "cyb_s_today_next"))
    elif not open_ or state["day"] > cycle.MAX_PERIOD:
        lines.append(tr(lang, "cyb_s_late", n=state["late"]))
    row = _log(db, user["id"], today)
    lines.append("")
    lines.append(tr(lang, "cyb_s_today"))
    lines += _summary_lines(user, row) or [tr(lang, "cyb_s_nolog")]
    lines += ["", tr(lang, "cyb_s_week") + ": " + _strip(db, user, today)]
    rows.append([_btn(lang, "cyb_b_end", "cy:pe:0")] if open_ else [_btn(lang, "cyb_b_start", "cy:ps:0")])
    rows.append([_btn(lang, "cyb_b_log_today", "cy:l:0:m"), _btn(lang, "cyb_b_hist", "cy:h")])
    if missed_days(db, user, BACK):
        rows.append([_btn(lang, "cyb_b_missed", "cy:m")])
    return "\n".join(lines), _site(user, rows)


def _strip(db, user, today):
    out = []
    for o in range(6, -1, -1):
        r = _log(db, user["id"], today - timedelta(days=o))
        out.append(MOODS[r["mood"] - 1] if r and r["mood"] else ("▪️" if r else "▫️"))
    return " ".join(out)


def history(db, user):
    lang, today = user["lang"], _today(user)
    lines = [tr(lang, "cyb_hist_head")]
    for o in range(0, 7):
        d = today - timedelta(days=o)
        r = _log(db, user["id"], d)
        bits = []
        if r:
            if r["mood"]:
                bits.append(MOODS[r["mood"] - 1])
            if r["energy"]:
                bits.append("⚡%d" % r["energy"])
            if r["pain"]:
                bits.append("🤕%d" % r["pain"])
            if r["flow"]:
                bits.append("🩸" * r["flow"])
            bits += [tr(lang, "cyl_sym_" + s).split(" ")[0] for s in (r["symptoms"] or "").split(",") if s in cycle.SYMPTOMS][:4]
        lines.append(f"{_short(d)}  " + (" ".join(bits) if bits else "—"))
    rows = [[_btn(lang, "cyb_b_log_today", "cy:l:0:m"), _btn(lang, "cyb_b_status", "cy:t")]]
    return "\n".join(lines), {"inline_keyboard": rows}


def missed_menu(db, user):
    lang, today = user["lang"], _today(user)
    miss = missed_days(db, user, BACK)
    if not miss:
        return tr(lang, "cyb_missed_none"), {"inline_keyboard": [[_btn(lang, "cyb_b_status", "cy:t")]]}
    rows = [[{"text": f"📅 {_label(user, today, o)}", "callback_data": f"cy:l:{o}:m"} for o in miss[i:i + 2]] for i in range(0, len(miss), 2)]
    return tr(lang, "cyb_missed_head"), {"inline_keyboard": rows}


# ------------------------------------------------------------------ ورودی‌ها
def on_private(db, msg, user):
    """True اگر فرمان مصرف شد: /period /cycle /mood"""
    text = (msg.get("text") or "").strip()
    cmd = text.split(" ")[0].split("@")[0].lower()
    if cmd not in CMDS:
        return False
    if not _enabled(db, user):
        return True
    if cmd == "/mood":
        _say(user, *_log_first(user))
        return True
    _say(user, *status(db, user))
    return True


def _log_first(user):
    lang = user["lang"]
    return tr(lang, "cyb_log_head", date=tr(lang, "cyb_today")) + "\n\n" + tr(lang, "cyb_q_m"), {
        "inline_keyboard": [[{"text": e, "callback_data": f"cy:v:0:m:{i + 1}"} for i, e in enumerate(MOODS)]]}


def on_callback(db, cq):
    chat_id, mid = cq["message"]["chat"]["id"], cq["message"]["message_id"]
    nt.tg("answerCallbackQuery", json={"callback_query_id": cq["id"]})
    user = db.execute("SELECT * FROM users WHERE tg_chat_id=?", (chat_id,)).fetchone()
    if not user or not user["space_id"] or user["gender"] == "male":
        return
    lang = user["lang"]
    parts = (cq.get("data") or "").split(":")
    act = parts[1] if len(parts) > 1 else ""
    if not cycle.load_settings(db, user["id"])["enabled"]:
        return _edit(chat_id, mid, tr(lang, "cyb_off"))
    if act in ("ps", "pe", "pu", "eu") and len(parts) == 3:
        return on_period_cb(db, user, chat_id, mid, act, parts)
    if act in ("l", "v", "y", "d") and len(parts) >= 3:
        return on_log_cb(db, user, chat_id, mid, act, parts)
    if act == "x" and len(parts) == 3:
        return _edit(chat_id, mid, tr(lang, {"s": "cyb_snooze_s", "e": "cyb_snooze_e"}.get(parts[2], "cyb_snooze_l")),
                     {"inline_keyboard": [[_btn(lang, "cyb_b_status", "cy:t")]]})
    if act == "q":
        db.execute("UPDATE cycle_settings SET remind_log=0, updated_at=? WHERE user_id=?", (util.iso(), user["id"]))
        return _edit(chat_id, mid, tr(lang, "cyb_q_off"))
    if act == "t":
        return _edit(chat_id, mid, *status(db, user))
    if act == "h":
        return _edit(chat_id, mid, *history(db, user))
    if act == "m":
        return _edit(chat_id, mid, *missed_menu(db, user))
