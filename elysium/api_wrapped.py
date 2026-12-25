"""«مرور سال» (Wrapped): آمار سال مشترک شما از روی داده‌های خودتان؛ فقط شمارش و جمع‌بندی، بدون متن خصوصی (نامه‌ها/ژورنال/گاوصندوق)."""
from collections import Counter

from flask import Blueprint, g, jsonify, request

from .db import get_db, one, q
from . import pet as P, security as sec, services, util
from .services import file_url

bp = Blueprint("wrapped", __name__, url_prefix="/api")


def _cnt(sql, args):
    return one(sql, args)["c"]


@bp.get("/wrapped")
@sec.in_space
def wrapped():
    sid, me = g.user["space_id"], g.user["id"]
    sp = one("SELECT * FROM spaces WHERE id=?", (sid,))
    today = util.local_today(sp["tz"])
    try:
        year = int(request.args.get("year") or today.year)
    except ValueError:
        return sec.err("bad_value")
    if not 2000 <= year <= today.year:
        return sec.err("bad_value")
    pre = f"{year}-%"
    names = {u["id"]: u["display_name"] for u in services.members(get_db(), sid)}

    # فعالیت هر ماه/روز هفته از همه‌ی منبع‌ها (شامل مراقبت‌های پت)
    stamps = []
    for tbl, col in (
        ("memories", "created_at"), ("letters", "created_at"), ("songs", "created_at"),
        ("reasons", "created_at"), ("keepsakes", "created_at"), ("feelings", "created_at"),
        ("doodles", "created_at"), ("stars", "created_at"), ("places", "created_at"),
        ("dreams", "created_at"), ("journal", "created_at"), ("pet_logs", "created_at"),
    ):
        stamps += [r[0] for r in q(f"SELECT {col} FROM {tbl} WHERE space_id=? AND {col} LIKE ?", (sid, pre))]

    months, wdays = Counter(), Counter()
    for s in stamps:
        dt = util.parse_iso(s)
        if dt:
            lt = dt.astimezone(util.zone(sp["tz"]))
            months[lt.month] += 1
            wdays[lt.isoweekday()] += 1

    # سال‌های دارای فعالیت در فضا
    years_set = {today.year}
    for tbl in ("memories", "letters", "reasons", "pet_logs"):
        for r in q(f"SELECT DISTINCT substr(created_at, 1, 4) y FROM {tbl} WHERE space_id=?", (sid,)):
            if r["y"] and r["y"].isdigit():
                y = int(r["y"])
                if 2000 <= y <= today.year:
                    years_set.add(y)

    mem_kinds = {r["kind"]: r["c"] for r in q("SELECT kind, COUNT(*) c FROM memories WHERE space_id=? AND created_at LIKE ? GROUP BY kind", (sid, pre))}
    top_ph = one(
        "SELECT file, thumb FROM memories WHERE space_id=? AND kind='photo' AND created_at LIKE ? ORDER BY favorite DESC, id DESC LIMIT 1",
        (sid, pre),
    )
    letters = q("SELECT author_id, body FROM letters WHERE space_id=? AND created_at LIKE ?", (sid, pre))
    words = sum(len(l["body"].split()) for l in letters)
    emojis = Counter(
        [r["emoji"] for r in q("SELECT emoji FROM feelings WHERE space_id=? AND created_at LIKE ? AND emoji IS NOT NULL", (sid, pre))]
        + [r["mood"] for r in q("SELECT mood FROM journal WHERE space_id=? AND created_at LIKE ? AND mood IS NOT NULL", (sid, pre))]
    )
    pig = q("SELECT distance_km FROM pigeons WHERE space_id=? AND fate='deliver' AND arrive_at LIKE ? AND arrive_at<=?", (sid, pre, util.iso()))
    start = util.parse_date(sp["started_on"])

    # آمار پت مشترک در این سال
    pet_row = one("SELECT kind, name, xp FROM pets WHERE space_id=?", (sid,))
    pet_info = None
    if pet_row:
        lvl, stage, _, _ = P.level_info(pet_row["xp"])
        cares = _cnt("SELECT COUNT(*) c FROM pet_logs WHERE space_id=? AND created_at LIKE ?", (sid, pre))
        pet_info = {"name": pet_row["name"], "kind": pet_row["kind"], "level": lvl, "stage": stage, "cares": cares}

    out = {
        "year": year,
        "space": sp["name"],
        "names": list(names.values()),
        "years": sorted(years_set),
        "days_together": (today - start).days if start and start <= today else None,
        "best_streak": sp["best_streak"],
        "streak": sp["streak"],
        "memories": {"total": sum(mem_kinds.values()), **mem_kinds},
        "top_photo": file_url(sid, top_ph["thumb"] or top_ph["file"]) if top_ph else None,
        "letters": {"total": len(letters), "mine": sum(1 for l in letters if l["author_id"] == me), "words": words},
        "songs": _cnt("SELECT COUNT(*) c FROM songs WHERE space_id=? AND created_at LIKE ?", (sid, pre)),
        "reasons": _cnt("SELECT COUNT(*) c FROM reasons WHERE space_id=? AND created_at LIKE ?", (sid, pre)),
        "reasons_revealed": _cnt("SELECT COUNT(*) c FROM reasons WHERE space_id=? AND revealed_at LIKE ?", (sid, pre)),
        "reasons_total": _cnt("SELECT COUNT(*) c FROM reasons WHERE space_id=?", (sid,)),
        "keepsakes": _cnt("SELECT COUNT(*) c FROM keepsakes WHERE space_id=? AND created_at LIKE ?", (sid, pre)),
        "feelings": _cnt("SELECT COUNT(*) c FROM feelings WHERE space_id=? AND created_at LIKE ?", (sid, pre)),
        "doodles": _cnt("SELECT COUNT(*) c FROM doodles WHERE space_id=? AND created_at LIKE ?", (sid, pre)),
        "pigeons": {"count": len(pig), "km": round(sum(p["distance_km"] for p in pig))},
        "stars": _cnt("SELECT COUNT(*) c FROM stars WHERE space_id=? AND created_at LIKE ?", (sid, pre)),
        "places": {
            "added": _cnt("SELECT COUNT(*) c FROM places WHERE space_id=? AND created_at LIKE ?", (sid, pre)),
            "been": _cnt("SELECT COUNT(*) c FROM places WHERE space_id=? AND kind='been' AND visited_on LIKE ?", (sid, pre)),
        },
        "dreams": {
            "added": _cnt("SELECT COUNT(*) c FROM dreams WHERE space_id=? AND created_at LIKE ?", (sid, pre)),
            "done": _cnt("SELECT COUNT(*) c FROM dreams WHERE space_id=? AND done_at LIKE ?", (sid, pre)),
        },
        "missions": _cnt("SELECT COUNT(*) c FROM mission_done WHERE space_id=? AND week LIKE ?", (sid, f"{year}-W%")),
        "journal": {
            "mine": _cnt("SELECT COUNT(*) c FROM journal WHERE space_id=? AND author_id=? AND day LIKE ?", (sid, me, pre)),
            "total": _cnt("SELECT COUNT(*) c FROM journal WHERE space_id=? AND day LIKE ?", (sid, pre)),
        },
        "pet": pet_info,
        "top_mood": emojis.most_common(1)[0][0] if emojis else None,
        "moods": [e for e, _ in emojis.most_common(3)],
        "busiest_month": months.most_common(1)[0][0] if months else None,
        "busiest_weekday": wdays.most_common(1)[0][0] if wdays else None,
        "activity": sum(months.values()),
        "months": [months.get(m, 0) for m in range(1, 13)],
    }
    return jsonify(out)
