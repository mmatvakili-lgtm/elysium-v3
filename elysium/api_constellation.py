"""صورت فلکی مشترک: آسمانی که هر دو نفر روی آن ستاره می‌گذارند (آرزو، خاطره، پیام کوتاه) و ستاره‌ها را با خط به هم وصل می‌کنند.
ستاره‌ها ماندگارند؛ هر نفر فقط ستاره‌ی خودش را ویرایش/حذف می‌کند؛ خط‌کشی و نام آسمان را هر دو می‌توانند عوض کنند."""
from flask import Blueprint, g, jsonify

from .api_common import body, ok
from .db import get_db, one, q, run
from . import security as sec, services, util
from .notify import notify

bp = Blueprint("constellation", __name__, url_prefix="/api")
MAX_STARS = 150
KINDS = ("wish", "memory", "promise", "note")


def _star(r, names, me):
    return {"id": r["id"], "x": r["x"], "y": r["y"], "label": r["label"], "emoji": r["emoji"] or "⭐", "kind": r["kind"], "mine": r["author_id"] == me,
            "who": names.get(r["author_id"], ""), "created_at": r["created_at"]}


@bp.get("/constellation")
@sec.in_space
def get_sky():
    sid, me = g.user["space_id"], g.user["id"]
    names = {u["id"]: u["display_name"] for u in services.members(get_db(), sid)}
    sp = one("SELECT sky_name FROM spaces WHERE id=?", (sid,))
    return jsonify({"stars": [_star(r, names, me) for r in q("SELECT * FROM stars WHERE space_id=? ORDER BY id", (sid,))],
                    "links": [[r["a"], r["b"]] for r in q("SELECT a,b FROM star_links WHERE space_id=?", (sid,))], "name": sp["sky_name"] or "", "max": MAX_STARS})


def _num(v):
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return f if 0.0 <= f <= 1.0 else None


@bp.post("/constellation/stars")
@sec.in_space
def add_star():
    d, sid = body(), g.user["space_id"]
    x, y, label = _num(d.get("x")), _num(d.get("y")), util.clean(d.get("label"), 120)
    if x is None or y is None or not label:
        return sec.err("bad_star")
    if not sec.hit(f"star:{g.user['id']}", 40, 3600):
        return sec.err("rate_limited", 429)
    if one("SELECT COUNT(*) c FROM stars WHERE space_id=?", (sid,))["c"] >= MAX_STARS:
        return sec.err("sky_full", 409)
    kind = d.get("kind") if d.get("kind") in KINDS else "wish"
    sid_ = run("INSERT INTO stars(space_id,author_id,x,y,label,emoji,kind,created_at) VALUES(?,?,?,?,?,?,?,?)",
               (sid, g.user["id"], x, y, label, util.clean(d.get("emoji"), 4) or None, kind, util.iso()))
    p = sec.partner_of()
    if p:
        notify(p, "n_star", label=label)
    return ok(id=sid_)


def _mine(star_id):
    return one("SELECT * FROM stars WHERE id=? AND space_id=?", (star_id, g.user["space_id"]))


@bp.put("/constellation/stars/<int:star_id>")
@sec.in_space
def edit_star(star_id):
    s = _mine(star_id)
    if not s or s["author_id"] != g.user["id"]:
        return sec.err("not_found", 404)
    d = body()
    label = util.clean(d.get("label", s["label"]), 120)
    if not label:
        return sec.err("bad_star")
    run("UPDATE stars SET label=?, emoji=? WHERE id=?", (label, util.clean(d.get("emoji", s["emoji"] or ""), 4) or None, star_id))
    return ok()


@bp.delete("/constellation/stars/<int:star_id>")
@sec.in_space
def del_star(star_id):
    s = _mine(star_id)
    if not s or s["author_id"] != g.user["id"]:
        return sec.err("not_found", 404)
    run("DELETE FROM stars WHERE id=?", (star_id,))
    return ok()


@bp.post("/constellation/links")
@sec.in_space
def toggle_link():
    d, sid = body(), g.user["space_id"]
    try:
        a, b = sorted((int(d.get("a")), int(d.get("b"))))
    except (TypeError, ValueError):
        return sec.err("bad_star")
    if a == b or not one("SELECT COUNT(*) c FROM stars WHERE space_id=? AND id IN (?,?)", (sid, a, b))["c"] == 2:
        return sec.err("bad_star")
    if one("SELECT 1 FROM star_links WHERE a=? AND b=?", (a, b)):
        run("DELETE FROM star_links WHERE a=? AND b=?", (a, b))
        return ok(linked=False)
    run("INSERT INTO star_links(space_id,a,b,created_at) VALUES(?,?,?,?)", (sid, a, b, util.iso()))
    return ok(linked=True)


@bp.put("/constellation/name")
@sec.in_space
def set_name():
    run("UPDATE spaces SET sky_name=? WHERE id=?", (util.clean(body().get("name"), 60) or None, g.user["space_id"]))
    return ok()
