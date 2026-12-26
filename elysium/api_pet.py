"""پت مشترک پیشرفته: محاسبه‌ی دقیق خواب با parse_iso، نیازهای به‌هم‌پیوسته، محدودیت‌های منطقی سیری/تمیزی و رشد تدریجی."""
import datetime
import json
import time

from flask import Blueprint, g, jsonify

from .api_common import body
from .api_together import _mission_stats
from .db import get_db, one, q, run
from . import pet as P, security as sec, services, util
from .notify import notify
from .services import file_url
from .texts import tr

bp = Blueprint("pet", __name__, url_prefix="/api")


def _hours_since(ts):
    dt = util.parse_iso(ts)
    if not dt:
        return 0.0
    return max(0.0, (util.now() - dt).total_seconds() / 3600.0)


def _secs_left(ts, cd):
    dt = util.parse_iso(ts)
    if not dt:
        return 0
    elapsed = (util.now() - dt).total_seconds()
    return max(0, int(cd - elapsed))


def _clamp(v):
    return max(0.0, min(100.0, float(v)))


def _live_stats(row):
    """محاسبه‌ی لحظه‌ای ۴ نیاز (نوزاد کمی سریع‌تر خسته و گرسنه می‌شود)"""
    ref = row["updated_at"] or row["fed_at"]
    hrs = _hours_since(ref)
    sleeping = bool(row["sleeping"])
    _, stage, _, _ = P.level_info(row["xp"])
    baby_mul = 1.15 if stage == "baby" else 1.0

    full_decay = P.SLEEP_FULLNESS_DECAY if sleeping else P.DECAY_FULLNESS * baby_mul
    fullness = _clamp(row["fullness"] - hrs * full_decay)
    hygiene = _clamp(row["hygiene"] - hrs * (P.DECAY_HYGIENE * (0.3 if sleeping else 1.0)))
    hungry_mul = 1.45 if fullness < 20 else 1.0
    dirty_mul = 1.35 if hygiene < 25 else 1.0
    happiness = _clamp(row["happiness"] - hrs * P.DECAY_HAPPINESS * (0.35 if sleeping else hungry_mul * dirty_mul))
    energy = _clamp(row["energy"] + hrs * P.SLEEP_ENERGY_GAIN) if sleeping else _clamp(row["energy"] - hrs * P.DECAY_ENERGY * baby_mul * hungry_mul)
    if sleeping and energy >= 100.0:
        sleeping = False
    return {"fullness": fullness, "happiness": happiness, "energy": energy, "hygiene": hygiene, "sleeping": sleeping}


def _mood(st):
    if st["sleeping"]:
        return "sleeping"
    if st["fullness"] < 25:
        return "hungry"
    if st["energy"] < 20:
        return "tired"
    if st["hygiene"] < 30:
        return "dirty"
    if st["happiness"] < 35:
        return "sad"
    if st["fullness"] >= 75 and st["happiness"] >= 80 and st["hygiene"] >= 65:
        return "ecstatic"
    return "happy" if st["happiness"] >= 55 else "ok"


def _balance(sid):
    earned = _mission_stats(sid, None, None)[0]
    spent = one("SELECT COALESCE(SUM(cost),0) c FROM pet_buys WHERE space_id=?", (sid,))["c"]
    return earned - spent, earned


def _owned(sid):
    bought = {r["item"] for r in q("SELECT DISTINCT item FROM pet_buys WHERE space_id=? AND item IN (%s)" % ",".join("?" * len(P.ITEMS)), (sid, *P.ITEMS))}
    return bought | set(P.FREE_ITEMS)


def _fed_today(sid, uid):
    day = util.iso()[:10]
    return bool(one("SELECT 1 FROM pet_buys WHERE space_id=? AND user_id=? AND item='food:daily' AND created_at>=?", (sid, uid, day)))


def _log(sid, uid, action, detail=""):
    run("INSERT INTO pet_logs(space_id,user_id,action,detail,created_at) VALUES(?,?,?,?,?)", (sid, uid, action, detail, util.iso()))


def _missions(sid):
    """ماموریت‌های امروز از روی دفترچه‌ی پت؛ «duo» یعنی هر دو نفر امروز مراقبت کرده‌اند (بدون جدول جدید)"""
    rows = q("SELECT user_id, action, detail FROM pet_logs WHERE space_id=? AND created_at>=?", (sid, util.iso()[:10]))
    acts = {r["action"] for r in rows}
    who = {r["user_id"] for r in rows if r["action"] in P.CARE_ACTS and r["user_id"]}
    claimed = {r["detail"] for r in rows if r["action"] == "claim"}
    gp = [(r["user_id"], int(r["detail"])) for r in rows if r["action"] == "game" and (r["detail"] or "").isdigit()]
    stars = sum(sc for _, sc in gp)
    done = {"feed": bool(acts & {"feed", "cook"}), "play": bool(acts & {"play", "game", "seek", *P.SPORTS}), "care": bool(acts & {"pet", "bath"}),
            "duo": len(who) >= 2, "stars": stars >= P.STARS_TARGET and len({u for u, _ in gp}) >= 2}
    return [{"id": k, "done": done[k], "claimed": k in claimed, "pts": v[0], "xp": v[1]} for k, v in P.DAILY.items()], len(who), stars


def _week_id():
    d = datetime.date.fromisoformat(util.iso()[:10]); y, w, _ = d.isocalendar()
    return d, f"week:{y}-W{w:02d}"


def _weekly(sid):
    """چالش هفته: چند روزِ این هفته هر دو نفر مراقب پت بوده‌اند"""
    today, wid = _week_id()
    monday = (today - datetime.timedelta(days=today.weekday())).isoformat()
    ph = ",".join("?" * len(P.CARE_ACTS))
    days = one(f"SELECT COUNT(*) c FROM (SELECT substr(created_at,1,10) d FROM pet_logs WHERE space_id=? AND created_at>=? AND action IN ({ph}) "
               "GROUP BY d HAVING COUNT(DISTINCT user_id)>=2)", (sid, monday, *P.CARE_ACTS))["c"]
    claimed = bool(one("SELECT 1 FROM pet_logs WHERE space_id=? AND action='claim' AND detail=?", (sid, wid)))
    return {"days": days, "need": P.WEEK_NEED, "done": days >= P.WEEK_NEED, "claimed": claimed, "pts": P.WEEK_REWARD[0], "xp": P.WEEK_REWARD[1]}


def _stats(sid, me, names, created):
    """آمار دفترچه‌ی خاطرات: روزهای با هم، سهم مراقبت هر نفر، رکورد ستاره‌چینی"""
    ph = ",".join("?" * len(P.CARE_ACTS))
    per = [{"who": names.get(r["user_id"], ""), "n": r["c"], "mine": r["user_id"] == me}
           for r in q(f"SELECT user_id, COUNT(*) c FROM pet_logs WHERE space_id=? AND action IN ({ph}) GROUP BY user_id ORDER BY c DESC", (sid, *P.CARE_ACTS))]
    best = one("SELECT MAX(CAST(detail AS INTEGER)) b FROM pet_logs WHERE space_id=? AND action='game'", (sid,))["b"] or 0
    try:
        days = max(1, (datetime.date.fromisoformat(util.iso()[:10]) - datetime.date.fromisoformat((created or util.iso())[:10])).days + 1)
    except ValueError:
        days = 1
    rec = {}
    for gme in P.SPORTS:
        rec[gme] = [{"who": names.get(r["user_id"], ""), "best": r["b"], "mine": r["user_id"] == me}
                    for r in q("SELECT user_id, MAX(CAST(detail AS INTEGER)) b FROM pet_logs WHERE space_id=? AND action=? GROUP BY user_id ORDER BY b DESC", (sid, gme))]
    return {"days": days, "per": per, "best_stars": best, "records": rec}


def _week_bounds(offset=0):
    d = datetime.date.fromisoformat(util.iso()[:10]) + datetime.timedelta(weeks=offset)
    mon = d - datetime.timedelta(days=d.weekday())
    y, w, _ = mon.isocalendar()
    return mon.isoformat(), (mon + datetime.timedelta(days=7)).isoformat(), f"{y}-W{w:02d}"


def _week_best(sid, me, names, start, end):
    out = {}
    for gme in P.SPORTS:
        out[gme] = [{"who": names.get(r["user_id"], ""), "best": r["b"], "mine": r["user_id"] == me}
                    for r in q("SELECT user_id, MAX(CAST(detail AS INTEGER)) b FROM pet_logs WHERE space_id=? AND action=? AND created_at>=? AND created_at<? GROUP BY user_id ORDER BY b DESC",
                               (sid, gme, start, end))]
    return out


def _board(sid, me, names):
    """جدول هفته‌ی جاری و تاج برنده‌ی هفته‌ی قبل (تاج را فقط خودِ برنده می‌تواند یک‌بار بگیرد)"""
    s0, e0, _ = _week_bounds(0)
    s1, e1, wid = _week_bounds(-1)
    cur, prev = _week_best(sid, me, names, s0, e0), _week_best(sid, me, names, s1, e1)
    claimed = {r["detail"] for r in q("SELECT detail FROM pet_logs WHERE space_id=? AND action='claim' AND detail LIKE 'crown:%'", (sid,))}
    crowns = []
    for gme, rows in prev.items():
        if rows and (len(rows) == 1 or rows[0]["best"] > rows[1]["best"]) and rows[0]["best"] > 0:
            crowns.append({"game": gme, "who": rows[0]["who"], "best": rows[0]["best"], "mine": rows[0]["mine"],
                           "claimed": f"crown:{wid}:{gme}" in claimed, "pts": P.CROWN_PTS})
    return {"week": cur, "crowns": crowns}


def _duel(sid, me, names):
    last_open = one("SELECT * FROM pet_logs WHERE space_id=? AND action='duel_open' ORDER BY id DESC LIMIT 1", (sid,))
    last_done = one("SELECT * FROM pet_logs WHERE space_id=? AND action='duel_done' ORDER BY id DESC LIMIT 1", (sid,))
    out = {"open": None, "last": None, "wins": {}}
    if last_open and (not last_done or last_open["id"] > last_done["id"]):
        d = json.loads(last_open["detail"] or "{}")
        out["open"] = {"game": d.get("g"), "score": d.get("s", 0), "who": names.get(last_open["user_id"], ""), "mine": last_open["user_id"] == me}
    if last_done:
        d = json.loads(last_done["detail"] or "{}")
        out["last"] = {"game": d.get("g"), "a": names.get(d.get("a"), ""), "as": d.get("as", 0), "b": names.get(d.get("b"), ""), "bs": d.get("bs", 0),
                       "winner": names.get(d.get("w"), "") if d.get("w") else None, "i_won": d.get("w") == me, "draw": not d.get("w")}
    for r in q("SELECT detail FROM pet_logs WHERE space_id=? AND action='duel_done'", (sid,)):
        w = json.loads(r["detail"] or "{}").get("w")
        if w:
            out["wins"][names.get(w, "")] = out["wins"].get(names.get(w, ""), 0) + 1
    return out


def _achievements(sid, lvl, earned):
    cnt = {r["action"]: r["c"] for r in q("SELECT action, COUNT(*) c FROM pet_logs WHERE space_id=? GROUP BY action", (sid,))}
    best = {g: (one("SELECT MAX(CAST(detail AS INTEGER)) b FROM pet_logs WHERE space_id=? AND action=?", (sid, g))["b"] or 0) for g in P.SPORTS}
    days = sorted({r["d"] for r in q("SELECT substr(created_at,1,10) d FROM pet_logs WHERE space_id=?", (sid,))})
    streak = run_len = 0
    prev = None
    for d in days:
        dt = datetime.date.fromisoformat(d)
        run_len = run_len + 1 if prev and (dt - prev).days == 1 else 1
        streak = max(streak, run_len); prev = dt
    wins = sum(1 for r in q("SELECT detail FROM pet_logs WHERE space_id=? AND action='duel_done'", (sid,)) if json.loads(r["detail"] or "{}").get("w"))
    weeks = one("SELECT COUNT(*) c FROM pet_logs WHERE space_id=? AND action='claim' AND detail LIKE 'week:%'", (sid,))["c"]
    val = {"ball": cnt.get("ball", 0), "pen": cnt.get("pen", 0), "seek": cnt.get("seek", 0), "cook": cnt.get("cook", 0), **{"best_" + k: v for k, v in best.items()},
           "streak": streak, "duel_win": wins, "week": weeks, "level": lvl, "earned": earned}
    claimed = {r["detail"] for r in q("SELECT detail FROM pet_logs WHERE space_id=? AND action='claim' AND detail LIKE 'ach:%'", (sid,))}
    return [{"id": k, "prog": min(val[src], goal), "goal": goal, "done": val[src] >= goal, "claimed": f"ach:{k}" in claimed, "pts": pts, "xp": xp}
            for k, (src, goal, pts, xp) in P.ACHIEVEMENTS.items()]


def _sick(st):
    """مریضی از نیازها می‌آید و خودش با مراقبت خوب می‌شود (بی‌نیاز از ذخیره‌ی جدید)"""
    return st["hygiene"] < 20 and (st["fullness"] < 25 or st["happiness"] < 25)


def _path(sid, stage):
    rows = q("SELECT detail FROM pet_logs WHERE space_id=? AND action='path' ORDER BY id DESC", (sid,))
    cur = next((r["detail"].split(":")[1] for r in rows if r["detail"].startswith(stage + ":")), None)
    last = rows[0]["detail"].split(":")[1] if rows else None
    return {"current": cur, "aura": cur or last, "open": stage != "baby" and cur is None}


def _decor(sid):
    owned = ({r["item"][6:] for r in q("SELECT DISTINCT item FROM pet_buys WHERE space_id=? AND item LIKE 'decor:%'", (sid,))} & set(P.DECOR)) | set(P.BUILTIN_DECOR)
    rows = {r["item"]: r for r in q("SELECT * FROM pet_decor WHERE space_id=?", (sid,))}
    sel = _colors(sid)["sel"]
    placed = []
    for k in sorted(owned):
        _, room, zone, _c = P.DECOR_DEF[k]
        if k in P.BUILTIN_DECOR:
            placed.append({"id": k, "x": 0.5, "y": P.ZONE_Y["surface"][0], "zone": zone, "room": room, "color": sel.get(k, "default")})
        elif k in rows:
            lo, hi = P.ZONE_Y[zone]
            placed.append({"id": k, "x": rows[k]["x"], "y": max(lo, min(hi, rows[k]["y"])), "zone": zone, "room": room, "color": sel.get(k, "default"),
                           "flip": bool(rows[k]["flip"])})
    items = [{"id": k, "cost": v[0], "room": v[1], "zone": v[2], "colors": list(v[3]), "builtin": k in P.BUILTIN_DECOR, "color_cost": P.color_cost(k) if v[3] else 0} for k, v in P.DECOR_DEF.items()]
    return {"items": items, "owned": sorted(owned), "placed": placed}


def _colors(sid):
    """رنگ‌های خریداری‌شده و رنگ انتخاب‌شده‌ی هر لباس/دکور"""
    owned = {}
    for r in q("SELECT item FROM pet_buys WHERE space_id=? AND item LIKE 'color:%'", (sid,)):
        _, it, col = r["item"].split(":", 2)
        owned.setdefault(it, []).append(col)
    sel = {r["item"]: r["color"] for r in q("SELECT item, color FROM pet_colors WHERE space_id=?", (sid,))}
    return {"sel": sel, "owned": owned}


def _memory(sid, names):
    """چیزهایی که پت «یادش می‌ماند» — فقط از لاگ‌ها محاسبه می‌شود"""
    foods = q("SELECT detail, COUNT(*) c FROM pet_logs WHERE space_id=? AND action='feed' GROUP BY detail ORDER BY c DESC LIMIT 1", (sid,))
    hours = q("SELECT substr(created_at,12,2) h, COUNT(*) c FROM pet_logs WHERE space_id=? AND action IN (%s) GROUP BY h ORDER BY c DESC LIMIT 1" % ",".join("?" * len(P.CARE_ACTS)), (sid, *P.CARE_ACTS))
    day = util.iso()[:10]
    y = one("SELECT user_id, action FROM pet_logs WHERE space_id=? AND action IN (%s) AND created_at<? ORDER BY id DESC LIMIT 1" % ",".join("?" * len(P.CARE_ACTS)), (sid, *P.CARE_ACTS, day))
    return {"fav_food": foods[0]["detail"] if foods else None,
            "peak_hour": int(hours[0]["h"]) if hours else None,
            "last": {"who": names.get(y["user_id"], ""), "act": y["action"]} if y else None}


def _coupons(sid, me, names):
    """کوپن‌های هدیه‌ی زوج از لاگ‌ها: خرید (دهنده) ← استفاده (گیرنده) ← انجام شد (دهنده)"""
    buys = q("SELECT * FROM pet_logs WHERE space_id=? AND action='coupon_buy' ORDER BY id DESC LIMIT 20", (sid,))
    state = {}
    for r in q("SELECT action, detail FROM pet_logs WHERE space_id=? AND action IN ('coupon_use','coupon_done')", (sid,)):
        state[r["detail"]] = "done" if r["action"] == "coupon_done" else state.get(r["detail"], "used")
    out = []
    for b in buys:
        d = json.loads(b["detail"] or "{}")
        out.append({"id": b["id"], "kind": d.get("k"), "text": d.get("t") or "", "from": names.get(b["user_id"], ""), "giver": b["user_id"] == me,
                    "status": state.get(str(b["id"]), "new"), "at": b["created_at"]})
    return out


def _wall(sid):
    """عکس‌های مشترک برای قاب‌های دیوار اتاق (علاقه‌مندی‌ها اول)"""
    return [file_url(sid, r["thumb"] or r["file"]) for r in q("SELECT file, thumb FROM memories WHERE space_id=? AND kind='photo' ORDER BY favorite DESC, id DESC LIMIT 5", (sid,))]


def _world_context(sid, me, partner):
    """اتصال زنده‌ی اتاق پت به بخش‌های دیگر اپ (نامه‌ها، کبوتر، احساس پارتنر، مناسبت و روزشمار)"""
    world = {"days_together": 0, "unread_letters": 0, "pigeon_flying": False, "partner_low_mood": False, "next_event": None, "reason_waiting": False}
    now_iso = util.iso()
    try:
        sp = one("SELECT started_on, tz, calendar FROM spaces WHERE id=?", (sid,))
        if sp and sp["started_on"]:
            today = util.local_today(sp["tz"])
            d0 = datetime.date.fromisoformat(str(sp["started_on"])[:10])
            world["days_together"] = max(1, (today - d0).days + 1)
        if sp:
            today = util.local_today(sp["tz"])
            best_ev = None
            for row in q("SELECT * FROM events WHERE space_id=?", (sid,)):
                ev = util.event_view(row, today, sp["calendar"])
                dl = ev.get("days_left")
                if dl is not None and 0 < dl <= 14:
                    if not best_ev or dl < best_ev["days"]:
                        best_ev = {"title": row["title"], "days": int(dl), "emoji": row["emoji"] or "📅"}
            world["next_event"] = best_ev
    except Exception:
        pass
    try:
        r = one("SELECT COUNT(*) c FROM letters WHERE space_id=? AND author_id!=? AND read_at IS NULL AND (unlock_at IS NULL OR unlock_at<=?) AND (deliver_at IS NULL OR deliver_at<=?)", (sid, me, now_iso, now_iso))
        world["unread_letters"] = int(r["c"]) if r else 0
    except Exception:
        pass
    try:
        pg = one("SELECT 1 FROM pigeons WHERE space_id=? AND status='flying' LIMIT 1", (sid,))
        world["pigeon_flying"] = bool(pg)
    except Exception:
        pass
    try:
        if partner:
            fl = one("SELECT emoji, created_at FROM feelings WHERE space_id=? AND user_id=? ORDER BY id DESC LIMIT 1", (sid, partner["id"]))
            if fl and _hours_since(fl["created_at"]) <= 24 and (fl["emoji"] or "") in ("😢", "🥺", "😔", "😞", "💔", "🌧️", "😩", "😭", "🫂", "😰"):
                world["partner_low_mood"] = True
    except Exception:
        pass
    try:
        if partner:
            rs = one("SELECT 1 FROM reasons WHERE space_id=? AND author_id=? AND revealed_at IS NULL LIMIT 1", (sid, partner["id"]))
            world["reason_waiting"] = bool(rs)
    except Exception:
        pass
    return world


def _occasion(sid):
    """اگر امروز یکی از مناسبت‌های فضای شما باشد (تولد، سالگرد…)، پت جشن می‌گیرد"""
    sp = one("SELECT tz, calendar FROM spaces WHERE id=?", (sid,))
    if not sp:
        return None
    today = util.local_today(sp["tz"])
    for row in q("SELECT * FROM events WHERE space_id=?", (sid,)):
        if util.event_view(row, today, sp["calendar"])["today"]:
            return {"title": row["title"], "emoji": row["emoji"] or "🎉"}
    return None


def _view():
    sid, me = g.user["space_id"], g.user["id"]
    row = one("SELECT * FROM pets WHERE space_id=?", (sid,))
    bal, earned = _balance(sid)
    out = {
        "balance": bal, "earned": earned, "kinds": list(P.KINDS),
        "foods": [{"id": k, "cost": c, "gain": gn, "happy": hp, "energy": en, "xp": xp,
                   "cat": P.FOOD_META[k][0], "min_stage": P.FOOD_META[k][1]} for k, (c, gn, hp, en, xp) in P.FOODS.items()],
        "items": [{"id": k, "cost": c, "slot": s, "colors": list(P.color_options(k)), "color_cost": P.color_cost(k) if P.color_options(k) else 0} for k, (c, s) in P.ITEMS.items()],
        "pet": None,
    }
    if row:
        st = _live_stats(row)
        lvl, stage, xp_cur, xp_need = P.level_info(row["xp"])
        names = {u["id"]: u["display_name"] for u in services.members(get_db(), sid)}
        logs = [{"id": r["id"], "action": r["action"], "detail": r["detail"], "who": names.get(r["user_id"], ""), "mine": r["user_id"] == me, "at": r["created_at"]}
                for r in q("SELECT * FROM pet_logs WHERE space_id=? ORDER BY id DESC LIMIT 12", (sid,))]
        worn = [w for w in json.loads(row["worn"] or "[]") if w in P.ITEMS]
        out["pet"] = {
            "kind": row["kind"], "name": row["name"],
            "fullness": round(st["fullness"]), "happiness": round(st["happiness"]),
            "energy": round(st["energy"]), "energy_exact": round(st["energy"], 2),
            "hygiene": round(st["hygiene"]), "sleeping": st["sleeping"],
            "sleep_rate": P.SLEEP_ENERGY_GAIN, "care_mul": P.care_multiplier(st),
            "mood": _mood(st),
            "xp": row["xp"], "level": lvl, "stage": stage, "xp_cur": xp_cur, "xp_need": xp_need,
            "worn": worn, "owned": sorted(_owned(sid)),
            "fed_today": _fed_today(sid, me),
            "cooldowns": {
                "pet": _secs_left(row["last_pet_at"], P.COOLDOWNS["pet"]),
                "play": _secs_left(row["last_play_at"], P.COOLDOWNS["play"]),
                "bath": _secs_left(row["last_bath_at"], P.COOLDOWNS["bath"]),
                "game": _secs_left(row["last_game_at"], P.COOLDOWNS["game"]),
            },
            "logs": logs, "created_at": row["created_at"],
        }
        out["pet"]["missions"], out["pet"]["carers_today"], out["pet"]["stars_today"] = _missions(sid)
        out["pet"]["stars_target"] = P.STARS_TARGET
        out["pet"]["weekly"] = _weekly(sid)
        out["pet"]["stats"] = _stats(sid, me, names, row["created_at"])
        out["pet"]["occasion"] = _occasion(sid)
        out["pet"]["board"] = _board(sid, me, names)
        out["pet"]["duel"] = _duel(sid, me, names)
        out["pet"]["ach"] = _achievements(sid, lvl, earned)
        out["pet"]["sick"] = _sick(st)
        out["pet"]["path"] = _path(sid, stage)
        out["pet"]["decor"] = _decor(sid)
        out["pet"]["colors"] = _colors(sid)
        out["pet"]["memory"] = _memory(sid, names)
        out["pet"]["coupons"] = _coupons(sid, me, names)
        out["pet"]["coupon_items"] = [{"id": k, "cost": c} for k, c in P.COUPONS.items()]
        out["pet"]["wall"] = _wall(sid)
        now_ts = int(time.time())
        run("INSERT OR REPLACE INTO app_flags(k,v) VALUES(?,?)", (f"pet_here:{sid}:{me}", str(now_ts)))
        partner = sec.partner_of()
        p_here = False
        if partner:
            pf = one("SELECT v FROM app_flags WHERE k=?", (f"pet_here:{sid}:{partner['id']}",))
            try:
                p_here = bool(pf and (now_ts - int(pf["v"])) <= 35)
            except (TypeError, ValueError):
                p_here = False
        out["pet"]["partner_here"] = p_here
        out["pet"]["world"] = _world_context(sid, me, partner)
    return out


def _save_stats(sid, st, extra_sql="", extra_args=()):
    now = util.iso()
    sql = "UPDATE pets SET fullness=?, happiness=?, energy=?, hygiene=?, sleeping=?, updated_at=?" + extra_sql + " WHERE space_id=?"
    run(sql, (st["fullness"], st["happiness"], st["energy"], st["hygiene"], 1 if st["sleeping"] else 0, now, *extra_args, sid))


@bp.get("/pet")
@sec.in_space
def pet_get():
    return jsonify(_view())


@bp.post("/pet/presence")
@sec.in_space
def pet_presence():
    """حضور هم‌زمان زنده: لمس هم‌زمان (Heartbeat Touch) و رد نوازش زنده روی پت (بدون نیاز به جدول جدید)"""
    sid, me = g.user["space_id"], g.user["id"]
    d = body()
    mode = str(d.get("mode") or "idle")
    if mode not in ("idle", "beat", "pet"):
        mode = "idle"
    now_s = int(time.time())
    now_ms = int(time.time() * 1000)
    run("INSERT OR REPLACE INTO app_flags(k,v) VALUES(?,?)", (f"pet_here:{sid}:{me}", str(now_s)))
    if mode in ("beat", "pet"):
        try:
            x = max(0.05, min(0.95, float(d.get("x", 0.5))))
            y = max(0.05, min(0.95, float(d.get("y", 0.5))))
        except (TypeError, ValueError):
            x, y = 0.5, 0.5
        payload = json.dumps({"m": mode, "x": round(x, 3), "y": round(y, 3), "ts": now_ms})
        run("INSERT OR REPLACE INTO app_flags(k,v) VALUES(?,?)", (f"pet_touch:{sid}:{me}", payload))
    elif d.get("clear"):
        run("DELETE FROM app_flags WHERE k=?", (f"pet_touch:{sid}:{me}",))
    partner = sec.partner_of()
    p_here = False
    p_touch = None
    if partner:
        pf = one("SELECT v FROM app_flags WHERE k=?", (f"pet_here:{sid}:{partner['id']}",))
        try:
            p_here = bool(pf and (now_s - int(pf["v"])) <= 35)
        except (TypeError, ValueError):
            p_here = False
        tf = one("SELECT v FROM app_flags WHERE k=?", (f"pet_touch:{sid}:{partner['id']}",))
        if tf and tf["v"]:
            try:
                pt = json.loads(tf["v"])
                age = now_ms - int(pt.get("ts", 0))
                if 0 <= age <= 3600:
                    p_touch = {"mode": pt.get("m"), "x": pt.get("x", 0.5), "y": pt.get("y", 0.5), "age_ms": age}
            except (TypeError, ValueError, KeyError):
                p_touch = None
    synced = bool(mode == "beat" and p_touch and p_touch.get("mode") == "beat")
    return jsonify({"partner_here": p_here, "partner_touch": p_touch, "synced": synced})


@bp.post("/pet")
@sec.in_space
def pet_set():
    sid, me = g.user["space_id"], g.user["id"]
    d = body()
    kind = d.get("kind")
    name = str(d.get("name") or "").strip()[:P.MAX_NAME]
    row = one("SELECT * FROM pets WHERE space_id=?", (sid,))
    if kind is not None and kind not in P.KINDS:
        return sec.err("bad_pet", 400)
    if not row:
        if kind is None or not name:
            return sec.err("bad_pet", 400)
        now = util.iso()
        run("INSERT INTO pets(space_id,kind,name,fullness,happiness,energy,hygiene,xp,sleeping,fed_at,updated_at,worn,created_at) VALUES(?,?,?,75,80,85,90,0,0,?,?,?,?)",
            (sid, kind, name, now, now, "[]", now))
        _log(sid, me, "adopt", kind)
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
    if P.FOOD_META[food][1] != "baby" and P.level_info(row["xp"])[1] == "baby":
        return sec.err("pet_food_locked", 409)
    cost, gain, happy, en_gain, base_xp = P.FOODS[food]
    if food == "daily":
        if _fed_today(sid, me):
            return sec.err("pet_fed_today", 409)
    elif _balance(sid)[0] < cost:
        return sec.err("pet_no_points", 402)
    st = _live_stats(row)
    if st["fullness"] >= 95:
        return sec.err("pet_already_full", 409)
    xp = max(1, int(round(base_xp * P.care_multiplier(st))))
    st["sleeping"] = False
    st["fullness"] = _clamp(st["fullness"] + gain)
    st["happiness"] = _clamp(st["happiness"] + happy)
    st["energy"] = _clamp(st["energy"] + en_gain)
    now = util.iso()
    run("INSERT INTO pet_buys(space_id,user_id,item,cost,created_at) VALUES(?,?,?,?,?)", (sid, me, "food:" + food, cost, now))
    _save_stats(sid, st, ", fed_at=?, xp=xp+?", (now, xp))
    _log(sid, me, "feed", food)
    return jsonify(_view())


@bp.post("/pet/act")
@sec.in_space
def pet_act():
    sid, me = g.user["space_id"], g.user["id"]
    row = one("SELECT * FROM pets WHERE space_id=?", (sid,))
    if not row:
        return sec.err("no_pet", 404)
    act = body().get("action")
    if act not in P.ACTIONS:
        return sec.err("bad_pet", 400)
    st = _live_stats(row)
    now = util.iso()

    if act == "sleep":
        st["sleeping"] = not st["sleeping"]
        _save_stats(sid, st, ", sleep_at=?", (now if st["sleeping"] else None,))
        _log(sid, me, "sleep" if st["sleeping"] else "wake")
        return jsonify(_view())

    if st["sleeping"]:
        return sec.err("pet_sleeping", 409)

    if act == "cook":
        if st["fullness"] >= 95:
            return sec.err("pet_already_full", 409)
        n = one("SELECT COUNT(*) c FROM pet_logs WHERE space_id=? AND action='cook' AND created_at>=?", (sid, now[:10]))["c"]
        if n >= P.COOK_PER_DAY:
            return sec.err("pet_cook_limit", 429)
        st["fullness"] = _clamp(st["fullness"] + 16)
        st["happiness"] = _clamp(st["happiness"] + 10)
        st["energy"] = _clamp(st["energy"] + 5)
        xp = max(1, int(round(10 * P.care_multiplier(st))))
        _save_stats(sid, st, ", xp=xp+?", (xp,))
        _log(sid, me, "cook")
        return jsonify(_view())

    col = {"pet": "last_pet_at", "play": "last_play_at", "bath": "last_bath_at", "seek": "last_play_at"}[act]
    left = _secs_left(row[col], P.COOLDOWNS[act])
    if left > 0:
        return sec.err("pet_cooldown", 429, seconds=left)

    mul = P.care_multiplier(st)
    if act == "pet":
        st["happiness"] = _clamp(st["happiness"] + 14)
        xp = max(1, int(round(8 * mul)))
    elif act == "seek":
        if st["energy"] < 8:
            return sec.err("pet_tired", 409)
        st["happiness"] = _clamp(st["happiness"] + 16)
        st["energy"] = _clamp(st["energy"] - 3)
        xp = max(1, int(round(10 * mul)))
    elif act == "play":
        if st["energy"] < 8:
            return sec.err("pet_tired", 409)
        st["happiness"] = _clamp(st["happiness"] + 20)
        st["energy"] = _clamp(st["energy"] - 4)
        st["hygiene"] = _clamp(st["hygiene"] - 6)
        st["fullness"] = _clamp(st["fullness"] - 4)
        xp = max(1, int(round(12 * mul)))
    else:  # bath
        if st["hygiene"] > 70:
            return sec.err("pet_already_clean", 409)
        st["hygiene"] = 100.0
        st["happiness"] = _clamp(st["happiness"] + 12)
        xp = max(1, int(round(18 * mul)))

    _save_stats(sid, st, f", {col}=?, xp=xp+?", (now, xp))
    _log(sid, me, act)
    return jsonify(_view())


@bp.post("/pet/sport")
@sec.in_space
def pet_sport():
    """نتیجه‌ی بسکتبال/پنالتی: XP و شادی (۵ بازی در روز)، ستاره‌ی عملکرد، و جایزه‌ی رکورد شخصیِ تازه"""
    sid, me = g.user["space_id"], g.user["id"]
    row = one("SELECT * FROM pets WHERE space_id=?", (sid,))
    if not row:
        return sec.err("no_pet", 404)
    d = body(); game = d.get("game")
    if game not in P.SPORTS:
        return sec.err("bad_pet", 400)
    st = _live_stats(row)
    if st["sleeping"]:
        return sec.err("pet_sleeping", 409)
    if st["energy"] < 8:
        return sec.err("pet_tired", 409)
    cap, th = P.SPORTS[game]
    try:
        score = max(0, min(cap, int(d.get("score", 0))))
    except (TypeError, ValueError):
        score = 0
    stars = sum(score >= x for x in th)
    day = util.iso()[:10]
    prev = one("SELECT MAX(CAST(detail AS INTEGER)) b FROM pet_logs WHERE space_id=? AND user_id=? AND action=?", (sid, me, game))["b"]
    n_today = one("SELECT COUNT(*) c FROM pet_logs WHERE space_id=? AND action=? AND created_at>=?", (sid, game, day))["c"]
    rewarded = n_today < P.SPORT_REWARDED
    record = score > 0 and (prev is None or score > prev)
    pts = (P.SPORT_STAR_PTS[stars] if rewarded else 0) + (P.SPORT_RECORD_PTS if record else 0)
    xp = max(1, int(round((6 + score * 1.2) * P.care_multiplier(st)))) if rewarded else 0
    if rewarded:
        st["happiness"] = _clamp(st["happiness"] + 8 + min(score, 30) * 0.6)
    st["energy"] = _clamp(st["energy"] - 8)
    st["fullness"] = _clamp(st["fullness"] - 4)
    st["hygiene"] = _clamp(st["hygiene"] - 3)
    _save_stats(sid, st, ", xp=xp+?", (xp,))
    _log(sid, me, game, str(score))
    if pts:
        run("INSERT INTO pet_buys(space_id,user_id,item,cost,created_at) VALUES(?,?,?,?,?)", (sid, me, f"reward:{game}", -pts, util.iso()))
    best = max(score, prev or 0)
    duel_res = None
    mode = d.get("duel")
    if mode == "start":
        cur = _duel(sid, me, {})
        if cur["open"]:
            return sec.err("pet_duel_exists", 409)
        _log(sid, me, "duel_open", json.dumps({"g": game, "s": score}))
        p = sec.partner_of()
        if p:
            notify(p, "n_pet_duel", who=g.user["display_name"], g={"ball": "🏀", "pen": "⚽", "jump": "🏃", "memo": "🧠", "fish": "🎣"}[game], score=score)
        duel_res = {"started": True}
    elif mode == "reply":
        lo = one("SELECT * FROM pet_logs WHERE space_id=? AND action='duel_open' ORDER BY id DESC LIMIT 1", (sid,))
        ld = one("SELECT id FROM pet_logs WHERE space_id=? AND action='duel_done' ORDER BY id DESC LIMIT 1", (sid,))
        if not lo or (ld and ld["id"] > lo["id"]) or lo["user_id"] == me:
            return sec.err("pet_duel_none", 409)
        od = json.loads(lo["detail"] or "{}")
        if od.get("g") != game:
            return sec.err("pet_duel_none", 409)
        a_id, a_sc = lo["user_id"], int(od.get("s", 0))
        w = a_id if a_sc > score else me if score > a_sc else None
        _log(sid, me, "duel_done", json.dumps({"g": game, "a": a_id, "as": a_sc, "b": me, "bs": score, "w": w}))
        for uid, key in ((a_id, "win" if w == a_id else "draw" if w is None else "lose"), (me, "win" if w == me else "draw" if w is None else "lose")):
            run("INSERT INTO pet_buys(space_id,user_id,item,cost,created_at) VALUES(?,?,?,?,?)", (sid, uid, "reward:duel", -P.DUEL_PTS[key], util.iso()))
        p = sec.partner_of()
        if p:
            notify(p, "n_pet_duel_" + ("win" if w == a_id else "draw" if w is None else "lose"), who=g.user["display_name"], mine=a_sc, theirs=score)
        duel_res = {"done": True, "win": w == me, "draw": w is None, "pts": P.DUEL_PTS["win" if w == me else "draw" if w is None else "lose"], "mine": score, "theirs": a_sc}
    return jsonify({**_view(), "sport": {"game": game, "score": score, "stars": stars, "xp": xp, "pts": pts, "record": record, "best": best, "rewarded": rewarded}, "duel_result": duel_res})


@bp.post("/pet/claim")
@sec.in_space
def pet_claim():
    """جایزه‌ی دستاورد (ach:<id>) یا تاج هفته‌ی قبل (crown:<game>) — هر کدام فقط یک‌بار"""
    sid, me = g.user["space_id"], g.user["id"]
    row = one("SELECT * FROM pets WHERE space_id=?", (sid,))
    if not row:
        return sec.err("no_pet", 404)
    kind, _, key = str(body().get("id") or "").partition(":")
    names = {u["id"]: u["display_name"] for u in services.members(get_db(), sid)}
    if kind == "ach":
        a = next((x for x in _achievements(sid, P.level_info(row["xp"])[0], _balance(sid)[1]) if x["id"] == key), None)
        if not a:
            return sec.err("bad_pet", 400)
        if not a["done"]:
            return sec.err("pet_mission_open", 409)
        tag, pts, xp = f"ach:{key}", a["pts"], a["xp"]
    elif kind == "crown" and key in P.SPORTS:
        cr = next((x for x in _board(sid, me, names)["crowns"] if x["game"] == key), None)
        if not cr or not cr["mine"]:
            return sec.err("pet_mission_open", 409)
        tag, pts, xp = f"crown:{_week_bounds(-1)[2]}:{key}", cr["pts"], 0
    else:
        return sec.err("bad_pet", 400)
    cur = get_db().execute(
        "INSERT INTO pet_logs(space_id,user_id,action,detail,created_at) SELECT ?,?,'claim',?,? "
        "WHERE NOT EXISTS (SELECT 1 FROM pet_logs WHERE space_id=? AND action='claim' AND detail=?)", (sid, me, tag, util.iso(), sid, tag))
    if cur.rowcount != 1:
        return sec.err("pet_mission_claimed", 409)
    if xp:
        run("UPDATE pets SET xp=xp+? WHERE space_id=?", (xp, sid))
    run("INSERT INTO pet_buys(space_id,user_id,item,cost,created_at) VALUES(?,?,?,?,?)", (sid, me, "reward:" + kind, -pts, util.iso()))
    return jsonify({**_view(), "mission_pts": pts, "mission_xp": xp})


@bp.post("/pet/path")
@sec.in_space
def pet_path():
    """انتخاب مسیر رشد در هر مرحله (آورای پت): خورشید، ماه، برگ، ستاره"""
    sid, me = g.user["space_id"], g.user["id"]
    row = one("SELECT * FROM pets WHERE space_id=?", (sid,))
    if not row:
        return sec.err("no_pet", 404)
    choice = body().get("choice")
    stage = P.level_info(row["xp"])[1]
    if choice not in P.PATHS or stage == "baby":
        return sec.err("bad_pet", 400)
    if not _path(sid, stage)["open"]:
        return sec.err("pet_owned", 409)
    _log(sid, me, "path", f"{stage}:{choice}")
    return jsonify(_view())


@bp.post("/pet/decor")
@sec.in_space
def pet_decor():
    """خرید/چیدن/برداشتن دکور؛ هر دکور فقط در محیط خودش و فقط در ناحیه‌ی مجازش (دیوار/زمین/هوا) قرار می‌گیرد"""
    sid, me = g.user["space_id"], g.user["id"]
    if not one("SELECT 1 FROM pets WHERE space_id=?", (sid,)):
        return sec.err("no_pet", 404)
    d = body(); item = d.get("id")
    if item not in P.DECOR_DEF:
        return sec.err("bad_pet", 400)
    _, room, zone, _c = P.DECOR_DEF[item]
    lo, hi = P.ZONE_Y[zone]
    owned = item in _decor(sid)["owned"]
    act = d.get("action")
    default_x = {"wall": 0.5, "floor": 0.2, "air": 0.3, "surface": 0.5, "free": 0.22}[zone]
    if item in P.BUILTIN_DECOR:
        return sec.err("bad_pet", 400)                       # فرش داخلی: فقط رنگ دارد
    if act == "buy":
        if owned:
            return sec.err("pet_owned", 409)
        if _balance(sid)[0] < P.DECOR[item]:
            return sec.err("pet_no_points", 402)
        run("INSERT INTO pet_buys(space_id,user_id,item,cost,created_at) VALUES(?,?,?,?,?)", (sid, me, "decor:" + item, P.DECOR[item], util.iso()))
        run("INSERT OR REPLACE INTO pet_decor(space_id,item,x,y) VALUES(?,?,?,?)", (sid, item, default_x, 0.86 if zone == "floor" else (0.84 if zone == "free" else (lo + hi) / 2)))
    elif not owned:
        return sec.err("bad_pet", 400)
    elif act == "remove":
        run("DELETE FROM pet_decor WHERE space_id=? AND item=?", (sid, item))
    elif act == "place":
        try:
            x, y = max(0.06, min(0.94, float(d.get("x")))), max(lo, min(hi, float(d.get("y"))))
        except (TypeError, ValueError):
            return sec.err("bad_pet", 400)
        if zone == "surface":
            x = 0.5
        run("""INSERT INTO pet_decor(space_id,item,x,y,flip) VALUES(?,?,?,?,0)
               ON CONFLICT(space_id,item) DO UPDATE SET x=excluded.x, y=excluded.y""", (sid, item, x, y))
    elif act == "flip":
        if zone == "surface":
            return sec.err("bad_pet", 400)
        run("UPDATE pet_decor SET flip = CASE WHEN flip=1 THEN 0 ELSE 1 END WHERE space_id=? AND item=?", (sid, item))
    else:
        return sec.err("bad_pet", 400)
    return jsonify(_view())


@bp.post("/pet/color")
@sec.in_space
def pet_color():
    """خرید و انتخاب رنگ برای لباس یا دکور (رنگ پیش‌فرض رایگان است؛ هر رنگ دیگر جدا خریده می‌شود)"""
    sid, me = g.user["space_id"], g.user["id"]
    if not one("SELECT 1 FROM pets WHERE space_id=?", (sid,)):
        return sec.err("no_pet", 404)
    d = body(); item, color, act = d.get("item"), d.get("color"), d.get("action", "set")
    opts = P.color_options(item)
    if not opts or (color != "default" and color not in opts):
        return sec.err("bad_pet", 400)
    if item not in _owned(sid) and item not in _decor(sid)["owned"]:
        return sec.err("bad_pet", 400)
    have = color == "default" or color in _colors(sid)["owned"].get(item, ())
    if act == "buy":
        if have:
            return sec.err("pet_owned", 409)
        cost = P.color_cost(item)
        if _balance(sid)[0] < cost:
            return sec.err("pet_no_points", 402)
        run("INSERT INTO pet_buys(space_id,user_id,item,cost,created_at) VALUES(?,?,?,?,?)", (sid, me, f"color:{item}:{color}", cost, util.iso()))
        have = True
    if not have:
        return sec.err("bad_pet", 400)
    run("INSERT OR REPLACE INTO pet_colors(space_id,item,color) VALUES(?,?,?)", (sid, item, color))
    return jsonify(_view())


@bp.post("/pet/coupon")
@sec.in_space
def pet_coupon():
    """هدیه‌دادن کوپن به شریک (با امتیاز)، استفاده‌ی گیرنده، و «انجام شد» از طرف دهنده"""
    sid, me = g.user["space_id"], g.user["id"]
    if not one("SELECT 1 FROM pets WHERE space_id=?", (sid,)):
        return sec.err("no_pet", 404)
    d = body(); act = d.get("action")
    partner = sec.partner_of()
    names = {u["id"]: u["display_name"] for u in services.members(get_db(), sid)}
    if act == "gift":
        kind, text = d.get("kind"), str(d.get("text") or "").strip()[:60]
        if kind not in P.COUPONS or not partner or (kind == "custom" and not text):
            return sec.err("bad_pet", 400)
        if _balance(sid)[0] < P.COUPONS[kind]:
            return sec.err("pet_no_points", 402)
        run("INSERT INTO pet_buys(space_id,user_id,item,cost,created_at) VALUES(?,?,?,?,?)", (sid, me, "coupon:" + kind, P.COUPONS[kind], util.iso()))
        _log(sid, me, "coupon_buy", json.dumps({"k": kind, "t": text}, ensure_ascii=False))
        notify(partner, "n_coupon", who=g.user["display_name"], what=text or tr(partner["lang"], "coupon_" + kind))
    elif act in ("use", "done"):
        c = next((x for x in _coupons(sid, me, names) if x["id"] == d.get("id")), None)
        if not c:
            return sec.err("bad_pet", 400)
        if act == "use":
            if c["giver"] or c["status"] != "new":
                return sec.err("pet_coupon_state", 409)
            _log(sid, me, "coupon_use", str(c["id"]))
            if partner:
                notify(partner, "n_coupon_use", who=g.user["display_name"], what=c["text"] or tr(partner["lang"], "coupon_" + c["kind"]))
        else:
            if not c["giver"] or c["status"] != "used":
                return sec.err("pet_coupon_state", 409)
            _log(sid, me, "coupon_done", str(c["id"]))
    else:
        return sec.err("bad_pet", 400)
    return jsonify(_view())


@bp.post("/pet/game")
@sec.in_space
def pet_game():
    sid, me = g.user["space_id"], g.user["id"]
    row = one("SELECT * FROM pets WHERE space_id=?", (sid,))
    if not row:
        return sec.err("no_pet", 404)
    st = _live_stats(row)
    if st["sleeping"]:
        return sec.err("pet_sleeping", 409)
    if st["energy"] < 12:
        return sec.err("pet_tired", 409)
    left = _secs_left(row["last_game_at"], P.COOLDOWNS["game"])
    if left > 0:
        return sec.err("pet_cooldown", 429, seconds=left)
    try:
        score = max(0, min(15, int(body().get("score", 0))))
    except (TypeError, ValueError):
        score = 0
    xp = max(1, int(round((5 + score * 2) * P.care_multiplier(st))))
    st["happiness"] = _clamp(st["happiness"] + 10 + score * 1.4)
    st["energy"] = _clamp(st["energy"] - 10)
    st["fullness"] = _clamp(st["fullness"] - 5)
    now = util.iso()
    _save_stats(sid, st, ", last_game_at=?, xp=xp+?", (now, xp))
    _log(sid, me, "game", str(score))
    return jsonify({**_view(), "game_xp": xp, "game_score": score})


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
    _log(sid, me, "buy", item)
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
        worn = [w for w in worn if P.ITEMS[w][1] != P.ITEMS[item][1]] + [item]
    run("UPDATE pets SET worn=? WHERE space_id=?", (json.dumps(worn), sid))
    return jsonify(_view())


@bp.post("/pet/mission")
@sec.in_space
def pet_mission():
    sid, me = g.user["space_id"], g.user["id"]
    if not one("SELECT 1 FROM pets WHERE space_id=?", (sid,)):
        return sec.err("no_pet", 404)
    mid = body().get("id")
    if mid == "week":
        w = _weekly(sid)
        if not w["done"]:
            return sec.err("pet_mission_open", 409)
        wid = _week_id()[1]
        cur = get_db().execute(
            "INSERT INTO pet_logs(space_id,user_id,action,detail,created_at) SELECT ?,?,'claim',?,? "
            "WHERE NOT EXISTS (SELECT 1 FROM pet_logs WHERE space_id=? AND action='claim' AND detail=?)", (sid, me, wid, util.iso(), sid, wid))
        if cur.rowcount != 1:
            return sec.err("pet_mission_claimed", 409)
        run("UPDATE pets SET xp=xp+? WHERE space_id=?", (w["xp"], sid))
        run("INSERT INTO pet_buys(space_id,user_id,item,cost,created_at) VALUES(?,?,?,?,?)", (sid, me, "reward:week", -w["pts"], util.iso()))
        return jsonify({**_view(), "mission_pts": w["pts"], "mission_xp": w["xp"]})
    if mid not in P.DAILY:
        return sec.err("bad_pet", 400)
    m = next(x for x in _missions(sid)[0] if x["id"] == mid)
    if not m["done"]:
        return sec.err("pet_mission_open", 409)
    day = util.iso()[:10]
    cur = get_db().execute(
        "INSERT INTO pet_logs(space_id,user_id,action,detail,created_at) SELECT ?,?,'claim',?,? "
        "WHERE NOT EXISTS (SELECT 1 FROM pet_logs WHERE space_id=? AND action='claim' AND detail=? AND created_at>=?)",
        (sid, me, mid, util.iso(), sid, mid, day))
    if cur.rowcount != 1:
        return sec.err("pet_mission_claimed", 409)
    pts, xp = P.DAILY[mid]
    run("UPDATE pets SET xp=xp+? WHERE space_id=?", (xp, sid))
    run("INSERT INTO pet_buys(space_id,user_id,item,cost,created_at) VALUES(?,?,?,?,?)", (sid, me, "reward:" + mid, -pts, util.iso()))
    return jsonify({**_view(), "mission_pts": pts, "mission_xp": xp})
