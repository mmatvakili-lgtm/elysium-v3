"""نقشه‌ی مشترک: جاهایی که با هم رفته‌اید (been) و جاهایی که دوست دارید بروید (wish). مختصات از جست‌وجوی شهر (/api/geo/search) یا لمس نقشه می‌آید."""
from flask import Blueprint, g, jsonify

from .api_common import body, ok
from .db import get_db, one, q, run
from . import security as sec, services, util
from .notify import notify

bp = Blueprint("places", __name__, url_prefix="/api")
MAX_PLACES = 300


def _view(r, names, me):
    return {"id": r["id"], "name": r["name"], "country": r["country"] or "", "lat": r["lat"], "lon": r["lon"], "kind": r["kind"], "emoji": r["emoji"] or ("📍" if r["kind"] == "been" else "🌠"),
            "note": r["note"] or "", "visited_on": r["visited_on"], "mine": r["author_id"] == me, "who": names.get(r["author_id"], ""), "created_at": r["created_at"]}


def _f(v, lo, hi):
    try:
        x = float(v)
    except (TypeError, ValueError):
        return None
    return x if lo <= x <= hi else None


@bp.get("/places")
@sec.in_space
def places_list():
    sid, me = g.user["space_id"], g.user["id"]
    names = {u["id"]: u["display_name"] for u in services.members(get_db(), sid)}
    rows = [_view(r, names, me) for r in q("SELECT * FROM places WHERE space_id=? ORDER BY COALESCE(visited_on, created_at) DESC, id DESC", (sid,))]
    homes = [{"name": u["display_name"], "city": u["city"], "lat": u["lat"], "lon": u["lon"]} for u in services.members(get_db(), sid) if u["lat"] is not None]
    return jsonify({"places": rows, "homes": homes, "countries": len({r["country"] for r in rows if r["country"] and r["kind"] == "been"}),
                    "been": sum(1 for r in rows if r["kind"] == "been"), "wish": sum(1 for r in rows if r["kind"] == "wish")})


def _fields(d, cur=None):
    name = util.clean(d.get("name", cur["name"] if cur else ""), 80)
    lat, lon = _f(d.get("lat", cur["lat"] if cur else None), -90, 90), _f(d.get("lon", cur["lon"] if cur else None), -180, 180)
    kind = d.get("kind", cur["kind"] if cur else "wish")
    if not name or lat is None or lon is None or kind not in ("been", "wish"):
        return None
    vo = d.get("visited_on", cur["visited_on"] if cur else None)
    vo = util.parse_date(vo).isoformat() if vo and util.parse_date(vo) else None
    return {"name": name, "country": util.clean(d.get("country", cur["country"] if cur else ""), 60), "lat": lat, "lon": lon, "kind": kind,
            "emoji": util.clean(d.get("emoji", cur["emoji"] if cur else ""), 4) or None, "note": util.clean(d.get("note", cur["note"] if cur else ""), 300, multiline=True) or None,
            "visited_on": vo if kind == "been" else None}


@bp.post("/places")
@sec.in_space
def place_add():
    f = _fields(body())
    if not f:
        return sec.err("bad_place")
    if not sec.hit(f"place:{g.user['id']}", 40, 3600):
        return sec.err("rate_limited", 429)
    if one("SELECT COUNT(*) c FROM places WHERE space_id=?", (g.user["space_id"],))["c"] >= MAX_PLACES:
        return sec.err("map_full", 409)
    pid = run("INSERT INTO places(space_id,author_id,name,country,lat,lon,kind,emoji,note,visited_on,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
              (g.user["space_id"], g.user["id"], f["name"], f["country"], f["lat"], f["lon"], f["kind"], f["emoji"], f["note"], f["visited_on"], util.iso()))
    p = sec.partner_of()
    if p:
        notify(p, "n_place", name=f["name"])
    return ok(id=pid)


def _row(pid):
    return one("SELECT * FROM places WHERE id=? AND space_id=?", (pid, g.user["space_id"]))


@bp.put("/places/<int:pid>")
@sec.in_space
def place_edit(pid):
    r = _row(pid)
    if not r:
        return sec.err("not_found", 404)
    d = body()
    if r["author_id"] != g.user["id"]:                 # همراه فقط می‌تواند «رفتیم!» را ثبت کند (نوع و تاریخ)
        d = {k: d[k] for k in ("kind", "visited_on") if k in d}
    f = _fields(d, r)
    if not f:
        return sec.err("bad_place")
    run("UPDATE places SET name=?,country=?,lat=?,lon=?,kind=?,emoji=?,note=?,visited_on=? WHERE id=?",
        (f["name"], f["country"], f["lat"], f["lon"], f["kind"], f["emoji"], f["note"], f["visited_on"], pid))
    return ok()


@bp.delete("/places/<int:pid>")
@sec.in_space
def place_del(pid):
    r = _row(pid)
    if not r or r["author_id"] != g.user["id"]:
        return sec.err("not_found", 404)
    run("DELETE FROM places WHERE id=?", (pid,))
    return ok()
