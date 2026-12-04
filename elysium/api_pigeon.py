"""نامه با کبوتر — API. منطق خالص در pigeon.py است؛ اینجا ذخیره، دسترسی و اعلان‌ها."""
import json
import time
from datetime import timedelta

from flask import Blueprint, g, jsonify

from .api_common import body, ok, to_int
from .api_content import _letter_fields
from .db import get_db
from . import pigeon as P, security as sec, sky, util
from .notify import notify

bp = Blueprint("pigeon", __name__, url_prefix="/api")
MAX_ACTIVE = 3                    # هر نفر هم‌زمان حداکثر ۳ کبوتر در هوا
_AIR = {}                         # هوای زیر بال کبوتر: کش ۵ دقیقه‌ای تا به سرویس هواشناسی فشار نیاید


# ---------- ابزارها (با db صریح تا jobs.py هم بتواند صدا بزند) ----------
def _user(db, uid):
    return db.execute("SELECT * FROM users WHERE id=?", (uid,)).fetchone()


def _pname(user, name_i):
    names = P.NAMES.get(user["lang"] if user else "fa", P.NAMES["fa"])
    return names[name_i % len(names)]


def _end(u):
    return {"city": u["city"] or "", "lat": round(u["lat"], 2), "lon": round(u["lon"], 2)}


def resolve(db, p):
    """اگر پرواز به پایان رسیده، وضعیت را ثبت و فقط یک‌بار اعلان بفرست (ایمن در برابر هم‌زمانی)."""
    if p["status"] != "flying":
        return p
    st, _frac, ended = P.progress(p)
    if st == "flying":
        return p
    cur = db.execute("UPDATE pigeons SET status=?, ended_at=? WHERE id=? AND status='flying'", (st, ended, p["id"]))
    if cur.rowcount == 1:
        sender, rcpt = _user(db, p["sender_id"]), _user(db, p["recipient_id"])
        if st == "delivered":
            db.execute("UPDATE letters SET notified=1 WHERE id=?", (p["letter_id"],))
            title = (db.execute("SELECT title FROM letters WHERE id=?", (p["letter_id"],)).fetchone() or {"title": ""})["title"]
            notify(rcpt, "n_pigeon_arrived", path=f"pigeon/{p['id']}", name=sender["display_name"], title=title)
            notify(sender, "n_pigeon_arrived_sender", path=f"pigeon/{p['id']}", pname=_pname(sender, p["name_i"]), city_to=p["to_city"] or "")
        else:
            notify(sender, "n_pigeon_lost", pname=_pname(sender, p["name_i"]), city_to=p["to_city"] or "")
            notify(rcpt, "n_pigeon_lost_to", name=sender["display_name"])
    return db.execute("SELECT * FROM pigeons WHERE id=?", (p["id"],)).fetchone()


def tick(db, space_id=None):
    """همه‌ی پروازهای تمام‌شده را قطعی کن (از pulse، فهرست و jobs.py)"""
    # مرگ پیش از رسیدنِ برنامه‌ریزی‌شده رخ می‌دهد؛ پس همه‌ی در حال پرواز را بررسی می‌کنیم (تعدادشان کم است)
    sql = "SELECT * FROM pigeons WHERE status='flying'"
    args = []
    if space_id:
        sql += " AND space_id=?"
        args.append(space_id)
    n = 0
    for p in db.execute(sql, args).fetchall():
        if resolve(db, p)["status"] != "flying":
            n += 1
    return n


def latest_for_letter(db, lid):
    return db.execute("SELECT * FROM pigeons WHERE letter_id=? ORDER BY id DESC LIMIT 1", (lid,)).fetchone()


def mini(p):
    """نمای کوچک برای فهرست نامه‌ها (بدون لو دادن سرنوشتِ در حال پرواز)"""
    st, frac, _ = P.progress(p)
    return {"id": p["id"], "status": st, "frac": round(frac, 4), "from_city": p["from_city"], "to_city": p["to_city"],
            "name_i": p["name_i"], "breed": p["breed"], "arrive_at": p["arrive_at"]}


def _air(p, lat, lon):
    hit = _AIR.get(p["id"])
    if hit and time.time() - hit[0] < 300:
        return hit[1]
    w = sky.weather(round(lat * 2) / 2, round(lon * 2) / 2)      # شبکه‌ی ۰٫۵ درجه: کش هواشناسی هم کار می‌کند
    out = {"temp": w["temp"], "kind": w["kind"], "wind": w["wind"], "is_day": w["is_day"]} if w else None
    _AIR[p["id"]] = (time.time(), out)
    return out


def view(p, me_id, detail=False):
    st, frac, ended = P.progress(p)
    mine = p["sender_id"] == me_id
    lat, lon = P.interpolate(p["from_lat"], p["from_lon"], p["to_lat"], p["to_lon"], frac)
    out = {"id": p["id"], "dir": "out" if mine else "in", "status": st, "frac": round(frac, 5), "breed": p["breed"], "name_i": p["name_i"],
           "from": {"city": p["from_city"], "lat": round(p["from_lat"], 2), "lon": round(p["from_lon"], 2)},     # مرکز شهر، نه آدرس
           "to": {"city": p["to_city"], "lat": round(p["to_lat"], 2), "lon": round(p["to_lon"], 2)},
           "distance_km": round(p["distance_km"], 1), "flown_km": round(p["distance_km"] * frac, 1), "left_km": round(p["distance_km"] * (1 - frac), 1),
           "speed_kmh": p["speed_kmh"], "depart_at": p["depart_at"], "arrive_at": p["arrive_at"], "ended_at": ended,
           "pos": {"lat": round(lat, 3), "lon": round(lon, 3), "bearing": round(P.bearing(p["from_lat"], p["from_lon"], p["to_lat"], p["to_lon"]), 1)},
           "now": util.iso(), "events": P.visible_events(p, frac)}
    if mine or st == "delivered":
        out["letter_id"] = p["letter_id"]
    if st == "lost":
        out["die"] = {"frac": p["die_frac"], "cause": p["die_cause"], "lat": out["pos"]["lat"], "lon": out["pos"]["lon"]}
    if mine:
        out["risk"] = p["risk"] if st != "flying" else None      # عدد خطر تا پایان پرواز پنهان است (حس تعلیق)
        out["title"] = (get_db().execute("SELECT title FROM letters WHERE id=?", (p["letter_id"],)).fetchone() or {"title": ""})["title"]
    if detail and st == "flying":
        out["air"] = _air(p, lat, lon)
    return out


def pulse_info(db, user):
    """برای نبض: پروازهای در حال انجام + پروازهایی که ۱۵ دقیقه‌ی اخیر تمام شده‌اند"""
    tick(db, user["space_id"])
    cut = util.iso(util.now() - timedelta(minutes=15))
    rows = db.execute("""SELECT * FROM pigeons WHERE space_id=? AND (status='flying' OR ended_at>=?) ORDER BY id DESC LIMIT 6""",
                      (user["space_id"], cut)).fetchall()
    return [{"id": p["id"], "dir": "out" if p["sender_id"] == user["id"] else "in", "status": p["status"], "frac": round(P.progress(p)[1], 4),
             "arrive_at": p["arrive_at"], "from_city": p["from_city"], "to_city": p["to_city"]} for p in rows]


def _plan_ctx():
    """مبدأ و مقصد برای کاربر فعلی؛ در صورت کمبود شهر، (None, کد خطا)"""
    me, pa = g.user, sec.partner_of()
    if not pa:
        return None, "no_partner"
    if me["lat"] is None:
        return None, "city_missing_me"
    if pa["lat"] is None:
        return None, "city_missing_partner"
    return (me, pa), None


def _extra_risk(a, b):
    mid = P.interpolate(a["lat"], a["lon"], b["lat"], b["lon"], 0.5)
    return P.weather_risk([sky.weather(*[round(x * 2) / 2 for x in mid]), sky.weather(round(b["lat"], 1), round(b["lon"], 1))])


# ---------- مسیرها ----------
@bp.get("/pigeons/plan")
@sec.in_space
def plan_preview():
    ctx, bad = _plan_ctx()
    if bad:
        return sec.err(bad, 409)
    me, pa = ctx
    dist = P.haversine(me["lat"], me["lon"], pa["lat"], pa["lon"])
    extra = _extra_risk(me, pa)
    return jsonify({"from": _end(me), "to": _end(pa), "distance_km": round(dist, 1), "weather_risk": round(extra, 3), "breeds": P.quote(dist, extra)})


def _launch(db, letter, me, pa, breed):
    dist = P.haversine(me["lat"], me["lon"], pa["lat"], pa["lon"])
    pl = P.plan(dist, breed, _extra_risk(me, pa))
    dep = util.now()
    arr = dep + timedelta(seconds=pl["seconds"])
    # نامه تا لحظه‌ی رسیدن برای گیرنده پنهان می‌ماند (همان سازوکار «زمان‌بندی‌شده»)؛ اگر کبوتر بمیرد، هرگز باز نمی‌شود
    db.execute("UPDATE letters SET notified=0, notify_at=?, read_at=NULL WHERE id=?",
               (util.iso(arr) if pl["fate"] == "deliver" else P.FAR_FUTURE, letter["id"]))
    pid = db.execute("""INSERT INTO pigeons(space_id,letter_id,sender_id,recipient_id,breed,name_i,from_city,from_lat,from_lon,to_city,to_lat,to_lon,
                        distance_km,speed_kmh,risk,depart_at,arrive_at,fate,die_frac,die_cause,events,status,created_at)
                        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'flying',?)""",
                     (me["space_id"], letter["id"], me["id"], pa["id"], breed, pl["name_i"], me["city"], me["lat"], me["lon"], pa["city"], pa["lat"], pa["lon"],
                      dist, pl["speed_kmh"], pl["risk"], util.iso(dep), util.iso(arr), pl["fate"], pl["die_frac"], pl["die_cause"],
                      json.dumps(pl["events"]), util.iso())).lastrowid
    notify(pa, "n_pigeon_sent", name=me["display_name"], city_from=me["city"] or "", eta=util.human_delta(timedelta(seconds=pl["seconds"]), pa["lang"]))
    return db.execute("SELECT * FROM pigeons WHERE id=?", (pid,)).fetchone()


def _active_count(db, uid):
    tick(db, g.user["space_id"])
    return db.execute("SELECT COUNT(*) c FROM pigeons WHERE sender_id=? AND status='flying'", (uid,)).fetchone()["c"]


@bp.post("/pigeons")
@sec.in_space
def send_pigeon():
    d = body()
    ctx, bad = _plan_ctx()
    if bad:
        return sec.err(bad, 409)
    me, pa = ctx
    f, bad = _letter_fields({**d, "delivery": "now"})
    if bad:
        return sec.err(bad)
    breed = d.get("breed") if d.get("breed") in P.BREEDS else "classic"
    if not sec.hit(f"pigeon:{me['id']}", 12, 3600):
        return sec.err("rate_limited", 429)
    db = get_db()
    if _active_count(db, me["id"]) >= MAX_ACTIVE:
        return sec.err("too_many_pigeons", 429)
    lid = db.execute("""INSERT INTO letters(space_id,author_id,title,body,created_at,unlock_at,notify_at,notified,unlock_notified)
                        VALUES(?,?,?,?,?,?,NULL,0,?)""",
                     (me["space_id"], me["id"], f["title"], f["body"], util.iso(), f["unlock_at"], 0 if f["unlock_at"] else 1)).lastrowid
    letter = db.execute("SELECT * FROM letters WHERE id=?", (lid,)).fetchone()
    p = _launch(db, letter, me, pa, breed)
    return ok(pigeon=view(p, me["id"], True), letter_id=lid)


@bp.get("/pigeons")
@sec.in_space
def list_pigeons():
    db = get_db()
    tick(db, g.user["space_id"])
    rows = db.execute("SELECT * FROM pigeons WHERE space_id=? ORDER BY id DESC LIMIT 40", (g.user["space_id"],)).fetchall()
    return jsonify({"pigeons": [view(p, g.user["id"]) for p in rows]})


def _get(pid):
    db = get_db()
    p = db.execute("SELECT * FROM pigeons WHERE id=? AND space_id=?", (pid, g.user["space_id"])).fetchone()
    return (resolve(db, p) if p else None), db


@bp.get("/pigeons/<int:pid>")
@sec.in_space
def get_pigeon(pid):
    p, _db = _get(pid)
    if not p:
        return sec.err("not_found", 404)
    return jsonify({"pigeon": view(p, g.user["id"], True)})


@bp.post("/pigeons/<int:pid>/resend")
@sec.in_space
def resend(pid):
    p, db = _get(pid)
    if not p or p["sender_id"] != g.user["id"]:
        return sec.err("not_found", 404)
    last = latest_for_letter(db, p["letter_id"])
    if last["id"] != p["id"] or p["status"] != "lost":
        return sec.err("not_lost", 409)
    ctx, bad = _plan_ctx()
    if bad:
        return sec.err(bad, 409)
    me, pa = ctx
    if not sec.hit(f"pigeon:{me['id']}", 12, 3600):
        return sec.err("rate_limited", 429)
    if _active_count(db, me["id"]) >= MAX_ACTIVE:
        return sec.err("too_many_pigeons", 429)
    breed = body().get("breed") if body().get("breed") in P.BREEDS else p["breed"]
    letter = db.execute("SELECT * FROM letters WHERE id=?", (p["letter_id"],)).fetchone()
    np_ = _launch(db, letter, me, pa, breed)
    return ok(pigeon=view(np_, me["id"], True))
