from flask import Blueprint, g, jsonify, request

from .api_common import body, ok
from .db import get_db, one, q, run
from . import cycle, files, security as sec, services, sky, util
from .notify import notify
from .services import file_url

bp = Blueprint("social", __name__, url_prefix="/api")


def _partner():
    return sec.partner_of()


# =========================================================== پژواک
def _echo_view(e):
    return {"id": e["id"], "kind": e["kind"], "body": e["body"] or "", "url": file_url(g.user["space_id"], e["file"]),
            "mine": e["sender_id"] == g.user["id"], "created_at": e["created_at"], "read_at": e["read_at"],
            "delivered_at": e["delivered_at"] or e["read_at"]}      # ✓ ارسال‌شده · ✓✓ رسیده (برنامه‌ی همراه پیام را گرفته) · ✓✓ رنگی دیده‌شده


@bp.get("/echoes")
@sec.in_space
def echoes_list():
    rows = q("SELECT * FROM echoes WHERE space_id=? ORDER BY id DESC LIMIT 60", (g.user["space_id"],))
    out = [_echo_view(e) for e in rows]
    if request.args.get("mark") == "1":
        run("UPDATE echoes SET read_at=?, delivered_at=COALESCE(delivered_at,?) WHERE space_id=? AND sender_id!=? AND read_at IS NULL", (util.iso(), util.iso(), g.user["space_id"], g.user["id"]))
    run("UPDATE echoes SET delivered_at=? WHERE space_id=? AND sender_id!=? AND delivered_at IS NULL", (util.iso(), g.user["space_id"], g.user["id"]))
    return jsonify({"echoes": out})


@bp.post("/echoes")
@sec.in_space
def echo_create():
    sid, p = g.user["space_id"], _partner()
    if not sec.hit(f"echo:{g.user['id']}", 60, 3600):
        return sec.err("rate_limited", 429)
    f = request.files.get("file")
    if f:
        try:
            r = files.save_upload(sid, f, {"audio"})
        except files.UploadError as e:
            return sec.err(e.code, 413 if e.code == "too_big" else 400)
        eid = run("INSERT INTO echoes(space_id,sender_id,kind,file,mime,created_at) VALUES(?,?,?,?,?,?)",
                  (sid, g.user["id"], "voice", r["file"], r["mime"], util.iso()))
        if p and not services.is_online(p):
            notify(p, "n_echo_voice", name=g.user["display_name"])
    else:
        text = util.clean(body().get("body"), 600, multiline=True)
        if not text:
            return sec.err("empty_message")
        eid = run("INSERT INTO echoes(space_id,sender_id,kind,body,created_at) VALUES(?,?,?,?,?)", (sid, g.user["id"], "text", text, util.iso()))
        if p and not services.is_online(p):
            notify(p, "n_echo", name=g.user["display_name"], text=text[:300])
    return ok(echo=_echo_view(one("SELECT * FROM echoes WHERE id=?", (eid,))))


@bp.delete("/echoes/<int:eid>")
@sec.in_space
def echo_delete(eid):
    e = one("SELECT * FROM echoes WHERE id=? AND space_id=? AND sender_id=?", (eid, g.user["space_id"], g.user["id"]))
    if e:
        run("DELETE FROM echoes WHERE id=?", (eid,))
        files.delete_files(g.user["space_id"], e["file"])
    return ok()


@bp.patch("/echoes/<int:eid>")
@sec.in_space
def echo_edit(eid):
    e = one("SELECT * FROM echoes WHERE id=? AND space_id=? AND sender_id=?", (eid, g.user["space_id"], g.user["id"]))
    if not e or e["kind"] != "text":
        return sec.err("not_found", 404)
    text = util.clean(body().get("body"), 600, multiline=True)
    if not text:
        return sec.err("empty_echo")
    run("UPDATE echoes SET body=? WHERE id=?", (text, eid))
    return ok(body=text)


# =========================================================== بوم
def _doodle_reactions(did):
    rows = q("""SELECT r.user_id, r.emoji, r.note, u.display_name
                FROM doodle_reactions r JOIN users u ON u.id=r.user_id
                WHERE r.doodle_id=?""", (did,))
    return [{"user_id": r["user_id"], "who": r["display_name"], "emoji": r["emoji"], "note": r["note"] or ""} for r in rows]


def _doodle_view(d):
    return {"id": d["id"], "kind": d["kind"], "url": file_url(g.user["space_id"], d["file"]), "caption": d["caption"] or "",
            "mine": d["sender_id"] == g.user["id"], "created_at": d["created_at"], "seen_at": d["seen_at"],
            "reactions": _doodle_reactions(d["id"])}


@bp.post("/doodles")
@sec.in_space
def doodle_create():
    f = request.files.get("file")
    if not f:
        return sec.err("no_file")
    if not sec.hit(f"doodle:{g.user['id']}", 60, 3600):
        return sec.err("rate_limited", 429)
    drawing = request.form.get("kind") == "drawing"
    try:
        r = files.save_upload(g.user["space_id"], f, {"photo"} if drawing else {"photo", "video"}, "doodle" if drawing else None)
    except files.UploadError as e:
        return sec.err(e.code, 413 if e.code == "too_big" else 400)
    kind = "drawing" if drawing else ("video" if r["kind"] == "video" else "image")
    did = run("INSERT INTO doodles(space_id,sender_id,file,caption,created_at,kind) VALUES(?,?,?,?,?,?)",
              (g.user["space_id"], g.user["id"], r["file"], util.clean(request.form.get("caption"), 200), util.iso(), kind))
    p = _partner()
    if p and not services.is_online(p):
        notify(p, "n_doodle", name=g.user["display_name"])
    return ok(doodle=_doodle_view(one("SELECT * FROM doodles WHERE id=?", (did,))))


@bp.get("/doodles")
@sec.in_space
def doodles_list():
    rows = q("SELECT * FROM doodles WHERE space_id=? ORDER BY id DESC LIMIT 60", (g.user["space_id"],))
    return jsonify({"doodles": [_doodle_view(d) for d in rows]})


@bp.post("/doodles/<int:did>/seen")
@sec.in_space
def doodle_seen(did):
    run("UPDATE doodles SET seen_at=? WHERE id=? AND space_id=? AND sender_id!=? AND seen_at IS NULL",
        (util.iso(), did, g.user["space_id"], g.user["id"]))
    return ok()


@bp.delete("/doodles/<int:did>")
@sec.in_space
def doodle_delete(did):
    d = one("SELECT * FROM doodles WHERE id=? AND space_id=? AND sender_id=?", (did, g.user["space_id"], g.user["id"]))
    if d:
        run("DELETE FROM doodles WHERE id=?", (did,))
        files.delete_files(g.user["space_id"], d["file"])
    return ok()


# =========================================================== نبض و خانه
@bp.post("/pulse")
@sec.in_space
def pulse():
    db = get_db()
    run("UPDATE users SET last_seen=? WHERE id=?", (util.iso(), g.user["id"]))
    sp = services.checkin(db, g.user)
    run("UPDATE echoes SET delivered_at=? WHERE space_id=? AND sender_id!=? AND delivered_at IS NULL", (util.iso(), g.user["space_id"], g.user["id"]))   # برنامه‌ی همراه روشن است: پیام‌ها «رسیده»
    p = _partner()
    inbox = one("SELECT * FROM doodles WHERE space_id=? AND sender_id!=? AND seen_at IS NULL ORDER BY id LIMIT 1",
                (g.user["space_id"], g.user["id"]))
    from . import api_pigeon
    return jsonify({"partner": services.user_public(p) if p else None, "unread": services.counts_unread(db, g.user),
                    "doodle": _doodle_view(inbox) if inbox else None, "streak": sp["streak"], "keys": sp["keys"],
                    "pigeons": api_pigeon.pulse_info(db, g.user)})


@bp.get("/home")
@sec.in_space
def home():
    db = get_db()
    sp = one("SELECT * FROM spaces WHERE id=?", (g.user["space_id"],))
    evs = services.sorted_events(db, sp, g.user["tz"])
    today_ev = [e for e in evs if e["today"]]
    upcoming = [e for e in evs if e["next"] and not e["today"]][:3]
    milestone = next((e for e in evs if e["elapsed"] and e["recurring"]), None)
    reason, new = services.reveal_today(db, g.user)
    card = cycle.partner_card(db, g.user)
    locked = db.execute("SELECT COUNT(*) c FROM letters WHERE space_id=? AND author_id!=? AND unlock_at>? AND key_opened=0 AND (notified=1 OR notify_at<=?)",
                        (sp["id"], g.user["id"], util.iso(), util.iso())).fetchone()["c"]
    return jsonify({"today": today_ev, "upcoming": upcoming, "milestone": milestone,
                    "cycle": card if card["shared"] and card.get("state") else None,
                    "reason": services.reason_view(reason) if reason else None,
                    "unread": services.counts_unread(db, g.user), "locked_capsules": locked,
                    "counts": {"memories": db.execute("SELECT COUNT(*) c FROM memories WHERE space_id=?", (sp["id"],)).fetchone()["c"],
                               "letters": db.execute("SELECT COUNT(*) c FROM letters WHERE space_id=?", (sp["id"],)).fetchone()["c"]}})


# =========================================================== آیینه‌ی آسمان
@bp.get("/geo/search")
@sec.auth
def geo_search():
    q = util.clean(request.args.get("q"), 80)
    if len(q) < 2 or not sec.hit(f"geo:{g.user['id']}", 30, 600):
        return jsonify({"results": []})
    return jsonify({"results": sky.geocode(q)})


@bp.get("/sky")
@sec.in_space
def sky_mirror():
    def one_side(u):
        if u is None or u["lat"] is None:
            return None
        w = sky.weather(u["lat"], u["lon"])
        out = {"city": u["city"], "weather": w, "name": u["display_name"]}
        if w is None:                                                  # فقط وقتی سرور هوا ندارد؛ مختصات شهر (گرد‌شده) برای گرفتن هوا از مرورگر
            out["lat"], out["lon"] = round(u["lat"], 1), round(u["lon"], 1)
        return out     # weather=None یعنی سرویس هوا در دسترس نیست
    return jsonify({"me": one_side(g.user), "partner": one_side(_partner())})


@bp.post("/doodles/<int:did>/react")
@sec.in_space
def doodle_react(did):
    d = one("SELECT * FROM doodles WHERE id=? AND space_id=?", (did, g.user["space_id"]))
    if not d:
        return sec.err("not_found", 404)
    emoji = util.clean(body().get("emoji"), 8) or "❤️"
    note = util.clean(body().get("note"), 140)
    run("""INSERT INTO doodle_reactions(doodle_id,user_id,emoji,note,created_at) VALUES(?,?,?,?,?)
           ON CONFLICT(doodle_id,user_id) DO UPDATE SET emoji=excluded.emoji, note=excluded.note, created_at=excluded.created_at""",
        (did, g.user["id"], emoji, note, util.iso()))
    if d["sender_id"] != g.user["id"]:
        author = one("SELECT * FROM users WHERE id=?", (d["sender_id"],))
        if author:
            notify(author, "n_doodle_react", name=g.user["display_name"], emoji=emoji, note=note)
    return ok(reactions=_doodle_reactions(did))


@bp.patch("/doodles/<int:did>")
@sec.in_space
def doodle_edit(did):
    d = one("SELECT * FROM doodles WHERE id=? AND space_id=? AND sender_id=?", (did, g.user["space_id"], g.user["id"]))
    if not d:
        return sec.err("not_found", 404)
    cap = util.clean(body().get("caption"), 200)
    run("UPDATE doodles SET caption=? WHERE id=?", (cap, did))
    return ok(caption=cap)
