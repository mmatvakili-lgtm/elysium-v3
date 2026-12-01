"""خط زمانی مشترک: همه‌ی اتفاق‌های فضا (خاطره، نامه، آهنگ، رویداد، دلیل، یادگاری، احساس، نقاشی، کبوتر، نقاط عطف) روی یک محور تاریخ.

حریم خصوصی: فقط چیزهایی که خودِ کاربر در بخش خودش می‌بیند (نامه‌ی قفل‌شده بدون عنوان؛ نامه‌ی زمان‌بندی‌شده‌ی نرسیده فقط برای نویسنده؛
دلیلِ هنوز آشکارنشده بدون متن؛ گاوصندوق و چرخه اصلاً نیست).
"""
from datetime import date, timedelta

from flask import Blueprint, g, jsonify

from .db import get_db, q, one
from . import security as sec, services, util
from .services import file_url

bp = Blueprint("timeline", __name__, url_prefix="/api")
MILESTONE_DAYS = (50, 100, 200, 300, 365, 500, 700, 1000, 1500, 2000, 2500, 3000, 3650, 5000, 7300, 10000)
CAP = 1500


def _local_date(ts, tz):
    dt = util.parse_iso(ts)
    return dt.astimezone(util.zone(tz)).date().isoformat() if dt else None


def _anniversaries(d, today, calendar, recurring, title, emoji, eid, min_date=None):
    """رخدادهای سالانه‌ی گذشته‌ی یک رویداد تکرارشونده (سال دوم به بعد)"""
    out = []
    sy, sm, sd = util.to_cal(d, calendar)
    ty, _, _ = util.to_cal(today, calendar)
    for year in range(sy + 1, min(ty, sy + 80) + 1):
        day = min(sd, util.days_in_month(calendar, year, sm))
        occ = util.from_cal(year, sm, day, calendar)
        if occ <= today and (min_date is None or occ >= min_date):
            out.append({"id": f"a{eid}-{year}", "date": occ.isoformat(), "kind": "anniv", "title": title, "emoji": emoji or "🎉",
                        "years": (year - sy) if recurring == 1 else 0, "route": "#/timeline/upcoming"})
    return out


def _future_occurrences(d, today, calendar, recurring, years_ahead=3):
    """تاریخ‌های آینده‌ی یک رویداد (تکرارشونده: چند سال بعد؛ یک‌بارمصرف: همان روز)"""
    out = []
    if not recurring:
        if d > today:
            out.append((d, 0))
        return out
    sy, sm, sd = util.to_cal(d, calendar)
    ty, _, _ = util.to_cal(today, calendar)
    for year in range(max(ty, sy), ty + years_ahead + 1):      # از سال خودِ رویداد هم (تولدی که امسال هنوز نرسیده)
        day = min(sd, util.days_in_month(calendar, year, sm))
        occ = util.from_cal(year, sm, day, calendar)
        if occ > today:
            out.append((occ, (year - sy) if recurring == 1 else 0))
    return out


@bp.get("/timeline")
@sec.in_space
def timeline():
    sid, me = g.user["space_id"], g.user["id"]
    sp = one("SELECT * FROM spaces WHERE id=?", (sid,))
    tz, cal = sp["tz"], sp["calendar"]
    today = util.local_today(tz)
    names = {u["id"]: u["display_name"] for u in services.members(get_db(), sid)}
    items, upcoming, planned = [], [], []

    def add(kind, id_, ts=None, day=None, **kw):
        d = day or _local_date(ts, tz)
        if d:
            items.append({"id": f"{kind[0]}{id_}", "date": d, "kind": kind, **kw})

    started = util.parse_date(sp["started_on"])
    if started:
        add("start", sp["id"], day=started.isoformat(), title=sp["name"], emoji="💞", route="#/home")
        for n in MILESTONE_DAYS:
            dd = started + timedelta(days=n)
            row = {"id": f"d{n}", "date": dd.isoformat(), "kind": "milestone", "title": n, "emoji": "✨", "route": "#/home"}
            if dd <= today:
                items.append(row)
            else:
                planned.append({**row, "id": f"pd{n}", "days": (dd - today).days})
                if len(upcoming) < 6 and not upcoming:
                    upcoming.append({**row, "days": (dd - today).days})
                if sum(1 for x in planned if x["kind"] == "milestone") >= 3:
                    break

    for r in q("SELECT * FROM events WHERE space_id=?", (sid,)):
        d = util.parse_date(r["date"])
        if not d:
            continue
        if d <= today:
            add("event", r["id"], day=d.isoformat(), title=r["title"], emoji=r["emoji"] or "📌", route="#/timeline/upcoming")
        if r["recurring"]:
            items.extend(_anniversaries(d, today, cal, r["recurring"], r["title"], r["emoji"], r["id"], started))
        for occ, yrs in _future_occurrences(d, today, cal, r["recurring"]):
            planned.append({"id": f"pe{r['id']}-{occ.isoformat()}", "date": occ.isoformat(), "kind": "event" if not yrs else "anniv", "title": r["title"],
                            "emoji": r["emoji"] or "📌", "years": yrs, "days": (occ - today).days, "route": "#/timeline/upcoming"})
        v = util.event_view(r, today, cal)
        if v["next"] and not v["today"]:
            upcoming.append({"id": f"e{r['id']}", "date": v["next"]["date"], "kind": "event", "title": r["title"], "emoji": r["emoji"] or "📌",
                             "days": v["next"]["days"], "years": v["next"]["years"], "route": "#/timeline/upcoming"})

    for m in q("SELECT * FROM memories WHERE space_id=? ORDER BY id DESC LIMIT ?", (sid, CAP)):
        add("memory", m["id"], ts=m["created_at"], day=util.parse_date(m["memory_date"]).isoformat() if util.parse_date(m["memory_date"]) else None,
            title=m["story"] or "", mkind=m["kind"], thumb=file_url(sid, m["thumb"]) if m["thumb"] else (file_url(sid, m["file"]) if m["kind"] == "photo" else None),
            emoji={"photo": "📷", "video": "🎬"}.get(m["kind"], "🎙"), who=names.get(m["author_id"], ""), mine=m["author_id"] == me, route="#/gallery")

    for l in q("SELECT * FROM letters WHERE space_id=? AND (author_id=? OR notified=1 OR notify_at<=?) ORDER BY id DESC LIMIT ?", (sid, me, util.iso(), CAP)):
        locked = services.letter_locked_for(l, me)
        add("letter", l["id"], ts=l["created_at"], title="" if locked else l["title"], locked=bool(locked), emoji="🔒" if locked else "✉️",
            who=names.get(l["author_id"], ""), mine=l["author_id"] == me, route="#/letters")
        if l["unlock_at"] and not locked and not util.in_future(l["unlock_at"]) and _local_date(l["unlock_at"], tz) != _local_date(l["created_at"], tz):
            add("letter", f"{l['id']}u", ts=l["unlock_at"], title=l["title"], emoji="🔓", who=names.get(l["author_id"], ""), mine=l["author_id"] == me, route="#/letters", unlocked=True)

    for l in q("SELECT * FROM letters WHERE space_id=? AND (author_id=? OR notified=1 OR notify_at<=?) AND unlock_at IS NOT NULL", (sid, me, util.iso())):
        if util.in_future(l["unlock_at"]):
            ud = _local_date(l["unlock_at"], tz)
            locked = services.letter_locked_for(l, me)
            if ud and ud > today.isoformat():
                planned.append({"id": f"pl{l['id']}", "date": ud, "kind": "letter", "title": "" if locked else l["title"], "locked": bool(locked), "emoji": "🔒",
                                "days": (util.parse_date(ud) - today).days, "route": "#/letters"})

    for p in q("SELECT * FROM pigeons WHERE space_id=? AND fate='deliver' AND arrive_at>?", (sid, util.iso())):
        ad = _local_date(p["arrive_at"], tz)
        if ad and ad > today.isoformat():
            planned.append({"id": f"pp{p['id']}", "date": ad, "kind": "pigeon", "title": f"{p['from_city'] or ''} → {p['to_city'] or ''}".strip(" →"), "emoji": "🕊",
                            "days": (util.parse_date(ad) - today).days, "route": "#/pigeon"})

    for s in q("SELECT * FROM songs WHERE space_id=? ORDER BY id DESC LIMIT ?", (sid, CAP)):
        add("song", s["id"], ts=s["created_at"], title=s["title"], emoji="🎧", who=names.get(s["uploader_id"], ""), mine=s["uploader_id"] == me, route="#/music")

    for r in q("SELECT * FROM reasons WHERE space_id=? ORDER BY id DESC LIMIT ?", (sid, CAP)):
        shown = bool(r["revealed_at"]) or r["author_id"] == me
        add("reason", r["id"], ts=r["created_at"], title=r["title"] if shown else "", emoji=(r["emoji"] or "💗") if shown else "💗", hidden=not shown,
            who=names.get(r["author_id"], ""), mine=r["author_id"] == me, route="#/keepsakes/reasons")

    for k in q("SELECT * FROM keepsakes WHERE space_id=? ORDER BY id DESC LIMIT ?", (sid, CAP)):
        add("keepsake", k["id"], ts=k["created_at"], title=k["title"], emoji=k["emoji"], who=names.get(k["author_id"], ""), mine=k["author_id"] == me, route="#/keepsakes")

    for f in q("SELECT * FROM feelings WHERE space_id=? ORDER BY id DESC LIMIT ?", (sid, CAP)):
        add("feeling", f["id"], ts=f["created_at"], title=f["note"] or "", emoji=f["emoji"] or "🎨", thumb=file_url(sid, f["thumb"]) if f["thumb"] else None,
            who=names.get(f["sender_id"], ""), mine=f["sender_id"] == me, route="#/feelings")

    for d in q("SELECT * FROM doodles WHERE space_id=? ORDER BY id DESC LIMIT ?", (sid, CAP)):
        add("doodle", d["id"], ts=d["created_at"], title=d["caption"] or "", emoji="🖌", thumb=file_url(sid, d["file"]),
            who=names.get(d["sender_id"], ""), mine=d["sender_id"] == me, route="#/feelings/draw")

    for p in q("SELECT * FROM pigeons WHERE space_id=? AND fate='deliver' AND arrive_at<=? ORDER BY id DESC LIMIT ?", (sid, util.iso(), CAP)):
        add("pigeon", p["id"], ts=p["arrive_at"], title=f"{p['from_city'] or ''} → {p['to_city'] or ''}".strip(" →"), emoji="🕊",
            who=names.get(p["sender_id"], ""), mine=p["sender_id"] == me, route="#/pigeon")

    items = [i for i in items if i["date"] <= today.isoformat()]
    items.sort(key=lambda i: (i["date"], i["id"]), reverse=True)
    upcoming.sort(key=lambda i: i["days"])
    counts = {}
    for i in items:
        counts[i["kind"]] = counts.get(i["kind"], 0) + 1
    planned.sort(key=lambda i: (i["days"], i["id"]))
    return jsonify({"items": items, "upcoming": upcoming[:5], "planned": planned[:200], "today": today.isoformat(), "started_on": started.isoformat() if started else None,
                    "calendar": cal, "counts": counts, "days_together": (today - started).days if started and started <= today else None})
