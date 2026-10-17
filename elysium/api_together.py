"""«با هم»: ماموریت‌های هفتگی، فهرست رؤیاها و ژورنال مشترک.

ژورنال: هر نفر هر روز یک یادداشت دارد؛ یادداشت همراه تا وقتی خودت همان روز ننوشته‌ای قفل است (متنش اصلاً به مرورگر نمی‌رسد)."""
from datetime import timedelta

from flask import Blueprint, g, jsonify, request

from .api_common import body, ok
from .db import get_db, one, q, run
from . import missions as M, security as sec, services, util
from .notify import notify

bp = Blueprint("together", __name__, url_prefix="/api")
DREAM_CATS = ("travel", "home", "food", "fun", "learn", "love", "other")
MOODS = ("😍", "🙂", "😌", "😴", "😔", "😤", "🤒", "🥳")
MAX_DREAMS = 200


def _sp():
    return one("SELECT * FROM spaces WHERE id=?", (g.user["space_id"],))


def _today():
    return util.local_today(_sp()["tz"])


# =========================================================== ماموریت‌ها
def _mission_stats(sid, me, pid):
    rows = q("SELECT week, mission, user_id FROM mission_done WHERE space_id=?", (sid,))
    by = {}
    for r in rows:
        by.setdefault((r["week"], r["mission"]), set()).add(r["user_id"])
    points = sum(len(v) + (1 if len(v) >= 2 else 0) for v in by.values())
    weeks = {}
    for (w, m), v in by.items():
        if len(v) >= 2:
            weeks[w] = weeks.get(w, 0) + 1
    return points, sum(1 for c in weeks.values() if c >= M.PER_WEEK), by


@bp.get("/missions")
@sec.in_space
def missions_get():
    sid, me = g.user["space_id"], g.user["id"]
    p = sec.partner_of()
    today = _today()
    week = M.week_key(today)
    pk = M.picks(sid, week)
    points, perfect, by = _mission_stats(sid, me, p["id"] if p else None)
    lang = g.user["lang"] if g.user["lang"] in M.POOL else "fa"
    items = [{"id": i, "text": M.POOL[lang][idx], "me": me in by.get((week, i), set()), "partner": bool(p and p["id"] in by.get((week, i), set()))} for i, idx in enumerate(pk)]
    done_week = sum(len(by.get((week, i), set())) + (1 if len(by.get((week, i), set())) >= 2 else 0) for i in range(M.PER_WEEK))
    level, nxt = M.level_of(points)
    return jsonify({"week": week, "missions": items, "week_points": done_week, "week_max": M.PER_WEEK * 3, "points": points, "level": level, "next_at": nxt,
                    "perfect_weeks": perfect, "partner": p["display_name"] if p else None, "days_left": 7 - today.isoweekday() + 1})


@bp.post("/missions/<int:mid>/done")
@sec.in_space
def mission_done(mid):
    sid, me = g.user["space_id"], g.user["id"]
    if not 0 <= mid < M.PER_WEEK:
        return sec.err("not_found", 404)
    week = M.week_key(_today())
    d = body()
    have = one("SELECT 1 FROM mission_done WHERE space_id=? AND week=? AND mission=? AND user_id=?", (sid, week, mid, me))
    want = d.get("done", True)
    if want and not have:
        run("INSERT INTO mission_done(space_id,week,mission,user_id,created_at) VALUES(?,?,?,?,?)", (sid, week, mid, me, util.iso()))
        p = sec.partner_of()
        if p and not one("SELECT 1 FROM mission_done WHERE space_id=? AND week=? AND mission=? AND user_id=?", (sid, week, mid, p["id"])):
            lang = p["lang"] if p["lang"] in M.POOL else "fa"
            notify(p, "n_mission", text=M.POOL[lang][M.picks(sid, week)[mid]])
    elif not want and have:
        run("DELETE FROM mission_done WHERE space_id=? AND week=? AND mission=? AND user_id=?", (sid, week, mid, me))
    return missions_get()


# =========================================================== رؤیاها
def _dream(r, names, me):
    return {"id": r["id"], "title": r["title"], "emoji": r["emoji"] or "🌠", "category": r["category"], "done": bool(r["done_at"]), "done_at": r["done_at"],
            "done_by": names.get(r["done_by"], ""), "who": names.get(r["author_id"], ""), "mine": r["author_id"] == me, "created_at": r["created_at"]}


@bp.get("/dreams")
@sec.in_space
def dreams_list():
    sid, me = g.user["space_id"], g.user["id"]
    names = {u["id"]: u["display_name"] for u in services.members(get_db(), sid)}
    rows = [_dream(r, names, me) for r in q("SELECT * FROM dreams WHERE space_id=? ORDER BY (done_at IS NOT NULL), id DESC", (sid,))]
    return jsonify({"dreams": rows, "done": sum(1 for r in rows if r["done"]), "total": len(rows)})


@bp.post("/dreams")
@sec.in_space
def dream_add():
    d, sid = body(), g.user["space_id"]
    title = util.clean(d.get("title"), 140)
    if not title:
        return sec.err("bad_dream")
    if not sec.hit(f"dream:{g.user['id']}", 40, 3600):
        return sec.err("rate_limited", 429)
    if one("SELECT COUNT(*) c FROM dreams WHERE space_id=?", (sid,))["c"] >= MAX_DREAMS:
        return sec.err("dreams_full", 409)
    cat = d.get("category") if d.get("category") in DREAM_CATS else "other"
    did = run("INSERT INTO dreams(space_id,author_id,title,emoji,category,created_at) VALUES(?,?,?,?,?,?)", (sid, g.user["id"], title, util.clean(d.get("emoji"), 4) or None, cat, util.iso()))
    p = sec.partner_of()
    if p:
        notify(p, "n_dream", title=title)
    return ok(id=did)


def _drow(did):
    return one("SELECT * FROM dreams WHERE id=? AND space_id=?", (did, g.user["space_id"]))


@bp.put("/dreams/<int:did>")
@sec.in_space
def dream_edit(did):
    r = _drow(did)
    if not r:
        return sec.err("not_found", 404)
    d = body()
    if "done" in d:                                    # هر دو نفر می‌توانند «انجام شد» را بزنند یا برگردانند
        if d["done"] and not r["done_at"]:
            run("UPDATE dreams SET done_at=?, done_by=? WHERE id=?", (util.iso(), g.user["id"], did))
            p = sec.partner_of()
            if p:
                notify(p, "n_dream_done", title=r["title"])
        elif not d["done"]:
            run("UPDATE dreams SET done_at=NULL, done_by=NULL WHERE id=?", (did,))
    if r["author_id"] == g.user["id"] and ("title" in d or "emoji" in d or "category" in d):
        title = util.clean(d.get("title", r["title"]), 140)
        if not title:
            return sec.err("bad_dream")
        run("UPDATE dreams SET title=?, emoji=?, category=? WHERE id=?", (title, util.clean(d.get("emoji", r["emoji"] or ""), 4) or None, d.get("category") if d.get("category") in DREAM_CATS else r["category"], did))
    return ok()


@bp.delete("/dreams/<int:did>")
@sec.in_space
def dream_del(did):
    r = _drow(did)
    if not r or r["author_id"] != g.user["id"]:
        return sec.err("not_found", 404)
    run("DELETE FROM dreams WHERE id=?", (did,))
    return ok()


# =========================================================== ژورنال
def _streak(sid, uid, today):
    days = {r["day"] for r in q("SELECT day FROM journal WHERE space_id=? AND author_id=?", (sid, uid))}
    n, d = 0, today if today.isoformat() in days else today - timedelta(days=1)
    while d.isoformat() in days:
        n += 1
        d -= timedelta(days=1)
    return n


@bp.get("/journal")
@sec.in_space
def journal_get():
    sid, me = g.user["space_id"], g.user["id"]
    today = _today()
    month = (request.args.get("month") or today.strftime("%Y-%m"))[:7]
    if len(month) != 7 or not util.parse_date(month + "-01"):
        return sec.err("bad_value")
    p = sec.partner_of()
    names = {u["id"]: u["display_name"] for u in services.members(get_db(), sid)}
    rows = q("SELECT * FROM journal WHERE space_id=? AND day LIKE ? ORDER BY day DESC", (sid, month + "-%"))
    mine = {r["day"]: r for r in rows if r["author_id"] == me}
    days = {}
    for r in rows:
        e = days.setdefault(r["day"], {"day": r["day"], "mine": None, "partner": None})
        if r["author_id"] == me:
            e["mine"] = {"body": r["body"], "mood": r["mood"], "edited": bool(r["edited_at"])}
        else:
            if r["day"] in mine:
                e["partner"] = {"body": r["body"], "mood": r["mood"], "who": names.get(r["author_id"], "")}
            else:
                e["partner"] = {"locked": True, "mood": None, "who": names.get(r["author_id"], "")}
    return jsonify({"month": month, "days": sorted(days.values(), key=lambda e: e["day"], reverse=True), "today": today.isoformat(), "streak": _streak(sid, me, today),
                    "partner_streak": _streak(sid, p["id"], today) if p else 0, "wrote_today": today.isoformat() in mine, "partner": p["display_name"] if p else None,
                    "total": one("SELECT COUNT(*) c FROM journal WHERE space_id=? AND author_id=?", (sid, me))["c"]})


@bp.put("/journal/<day>")
@sec.in_space
def journal_put(day):
    sid, me = g.user["space_id"], g.user["id"]
    d = util.parse_date(day)
    today = _today()
    if not d or d > today or (today - d).days > 400:
        return sec.err("bad_date")
    text = util.clean(body().get("body"), 3000, multiline=True)
    mood = body().get("mood") if body().get("mood") in MOODS else None
    if not text:
        return sec.err("bad_journal")
    if not sec.hit(f"journal:{me}", 60, 3600):
        return sec.err("rate_limited", 429)
    cur = one("SELECT id FROM journal WHERE space_id=? AND author_id=? AND day=?", (sid, me, d.isoformat()))
    if cur:
        run("UPDATE journal SET body=?, mood=?, edited_at=? WHERE id=?", (text, mood, util.iso(), cur["id"]))
    else:
        run("INSERT INTO journal(space_id,author_id,day,body,mood,created_at) VALUES(?,?,?,?,?,?)", (sid, me, d.isoformat(), text, mood, util.iso()))
    return ok()


@bp.delete("/journal/<day>")
@sec.in_space
def journal_del(day):
    run("DELETE FROM journal WHERE space_id=? AND author_id=? AND day=?", (g.user["space_id"], g.user["id"], day))
    return ok()
