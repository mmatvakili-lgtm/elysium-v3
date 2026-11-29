"""پت مشترک زوج. موجودی امتیاز = امتیاز ماموریت‌ها − خرج‌های پت (هر دو نفر از یک کیف پول مشترک خرج می‌کنند)."""
import json
from datetime import datetime, timezone

from flask import Blueprint, g, jsonify

from .api_common import body
from .api_together import _mission_stats
from .db import one, q, run
from . import pet as P, security as sec, util
from .notify import notify

bp = Blueprint("pet", __name__, url_prefix="/api")


def _now():
    return datetime.now(timezone.utc)


def _fullness(row):
    try:
        hours = (_now() - datetime.fromisoformat(row["fed_at"])).total_seconds() / 3600
    except ValueError:
        hours = 0
    return max(0.0, min(100.0, row["fullness"] - max(0.0, hours) * P.DECAY_PER_HOUR))


def _balance(sid):
    earned = _mission_stats(sid, None, None)[0]
    spent = one("SELECT COALESCE(SUM(cost),0) c FROM pet_buys WHERE space_id=?", (sid,))["c"]
    return earned - spent, earned


def _owned(sid):
    return {r["item"] for r in q("SELECT DISTINCT item FROM pet_buys WHERE space_id=? AND item IN (%s)" % ",".join("?" * len(P.ITEMS)), (sid, *P.ITEMS))}


def _fed_today(sid, uid):
    day = util.iso()[:10]
    return bool(one("SELECT 1 FROM pet_buys WHERE space_id=? AND user_id=? AND item='food:daily' AND created_at>=?", (sid, uid, day)))


def _view():
    sid, me = g.user["space_id"], g.user["id"]
    row = one("SELECT * FROM pets WHERE space_id=?", (sid,))
    bal, earned = _balance(sid)
    out = {"balance": bal, "earned": earned, "kinds": list(P.KINDS), "foods": [{"id": k, "cost": c, "gain": gn} for k, (c, gn) in P.FOODS.items()],
           "items": [{"id": k, "cost": c, "slot": s} for k, (c, s) in P.ITEMS.items()], "pet": None}
    if row:
        f = _fullness(row)
        out["pet"] = {"kind": row["kind"], "name": row["name"], "fullness": round(f), "worn": json.loads(row["worn"] or "[]"), "owned": sorted(_owned(sid)),
                      "fed_today": _fed_today(sid, me)}
    return out


@bp.get("/pet")
@sec.in_space
def pet_get():
    return jsonify(_view())


@bp.post("/pet")
@sec.in_space
def pet_set():
    """ساخت پت (یا عوض‌کردن نوع/نام آن)"""
    sid = g.user["space_id"]
    d = body()
    kind = d.get("kind")
    name = str(d.get("name") or "").strip()[:P.MAX_NAME]
    row = one("SELECT * FROM pets WHERE space_id=?", (sid,))
    if kind is not None and kind not in P.KINDS:
        return sec.err("bad_pet", 400)
    if not row:
        if kind is None or not name:
            return sec.err("bad_pet", 400)
        run("INSERT INTO pets(space_id,kind,name,fullness,fed_at,worn,created_at) VALUES(?,?,?,?,?,?,?)", (sid, kind, name, 60, util.iso(), "[]", util.iso()))
        p = sec.partner_of()
        if p:
            notify(p, "n_pet", name=name)
    else:
        run("UPDATE pets SET kind=?, name=? WHERE space_id=?", (kind or row["kind"], name or row["name"], sid))
    return jsonify(_view())


@bp.post("/pet/feed")
@sec.in_space
def pet_feed():
    sid, me = g.user["space_id"], g.user["id"]
    row = one("SELECT * FROM pets WHERE space_id=?", (sid,))
    if not row:
        return sec.err("no_pet", 404)
    food = body().get("food")
    if food not in P.FOODS:
        return sec.err("bad_pet", 400)
    cost, gain = P.FOODS[food]
    if food == "daily":
        if _fed_today(sid, me):
            return sec.err("pet_fed_today", 409)
    elif _balance(sid)[0] < cost:
        return sec.err("pet_no_points", 402)
    run("INSERT INTO pet_buys(space_id,user_id,item,cost,created_at) VALUES(?,?,?,?,?)", (sid, me, "food:" + food, cost, util.iso()))
    run("UPDATE pets SET fullness=?, fed_at=? WHERE space_id=?", (min(100.0, _fullness(row) + gain), util.iso(), sid))
    return jsonify(_view())


@bp.post("/pet/buy")
@sec.in_space
def pet_buy():
    sid, me = g.user["space_id"], g.user["id"]
    if not one("SELECT 1 FROM pets WHERE space_id=?", (sid,)):
        return sec.err("no_pet", 404)
    item = body().get("item")
    if item not in P.ITEMS:
        return sec.err("bad_pet", 400)
    if item in _owned(sid):
        return sec.err("pet_owned", 409)
    cost = P.ITEMS[item][0]
    if _balance(sid)[0] < cost:
        return sec.err("pet_no_points", 402)
    run("INSERT INTO pet_buys(space_id,user_id,item,cost,created_at) VALUES(?,?,?,?,?)", (sid, me, item, cost, util.iso()))
    return _wear(sid, item, True)


@bp.post("/pet/wear")
@sec.in_space
def pet_wear():
    sid = g.user["space_id"]
    d = body()
    item = d.get("item")
    if not one("SELECT 1 FROM pets WHERE space_id=?", (sid,)):
        return sec.err("no_pet", 404)
    if item not in P.ITEMS or item not in _owned(sid):
        return sec.err("bad_pet", 400)
    return _wear(sid, item, bool(d.get("on", True)))


def _wear(sid, item, on):
    row = one("SELECT worn FROM pets WHERE space_id=?", (sid,))
    worn = [w for w in json.loads(row["worn"] or "[]") if w in P.ITEMS and w != item]
    if on:
        worn = [w for w in worn if P.ITEMS[w][1] != P.ITEMS[item][1]] + [item]          # هر جایگاه یک لباس
    run("UPDATE pets SET worn=? WHERE space_id=?", (json.dumps(worn), sid))
    return jsonify(_view())
