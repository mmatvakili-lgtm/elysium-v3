import json
import os
import tempfile
import zipfile

from flask import Blueprint, after_this_request, g, jsonify, send_file

from .api_common import body, ok
from .config import Config
from .db import get_db, one, q, run
from . import cycle, security as sec, services, util

bp = Blueprint("space", __name__, url_prefix="/api")


@bp.post("/space")
@sec.auth
def create_space():
    if g.user["space_id"]:
        return sec.err("already_in_space", 409)
    d = body()
    name = util.clean(d.get("name"), 60)
    if not name:
        return sec.err("bad_name")
    started = d.get("started_on")
    started = util.parse_date(started).isoformat() if util.parse_date(started) else None
    cal = d.get("calendar") if d.get("calendar") in ("jalali", "gregorian") else ("jalali" if g.user["lang"] == "fa" else "gregorian")
    db = get_db()
    sid = run("INSERT INTO spaces(name,started_on,calendar,tz,created_by,created_at) VALUES(?,?,?,?,?,?)",
              (name, started, cal, g.user["tz"], g.user["id"], util.iso()))
    run("UPDATE users SET space_id=? WHERE id=?", (sid, g.user["id"]))
    if started:
        run("INSERT INTO events(space_id,title,emoji,date,recurring,created_by,created_at) VALUES(?,?,?,?,1,?,?)",
            (sid, "Our day" if g.user["lang"] == "en" else "روز ما", "💞", started, g.user["id"], util.iso()))
    inv = services.new_invite(db, sid, g.user["id"])
    sec.audit("space_created", detail=name)
    sp = one("SELECT * FROM spaces WHERE id=?", (sid,))
    return ok(space=services.space_public(sp), invite=inv)


@bp.post("/space/join")
@sec.auth
def join():
    if not sec.hit(f"join:{g.user['id']}", 8, 900) or not sec.hit(f"join-ip:{sec.client_ip()}", 20, 900):
        return sec.err("rate_limited", 429)
    res = services.join_space(get_db(), g.user, body().get("code"))
    if res:
        return sec.err(res, 409 if res != "invalid_invite" else 404)
    sec.audit("space_joined")
    return ok()


@bp.post("/space/invite")
@sec.in_space
def invite_new():
    if len(services.members(get_db(), g.user["space_id"])) >= 2:
        return sec.err("space_full", 409)
    return ok(invite=services.new_invite(get_db(), g.user["space_id"], g.user["id"]))


@bp.patch("/space")
@sec.in_space
def space_update():
    d = body()
    sets, args = [], []
    if "name" in d:
        n = util.clean(d["name"], 60)
        if not n:
            return sec.err("bad_name")
        sets.append("name=?"); args.append(n)
    if "started_on" in d:
        pd = util.parse_date(d["started_on"])
        sets.append("started_on=?"); args.append(pd.isoformat() if pd else None)
    if d.get("calendar") in ("jalali", "gregorian"):
        sets.append("calendar=?"); args.append(d["calendar"])
    if "ai_enabled" in d:
        sets.append("ai_enabled=?"); args.append(1 if d["ai_enabled"] else 0)
    if isinstance(d.get("about"), dict):                    # «درباره‌ی ما»: فقط چهار فیلد متنی کوتاه؛ هر مقدار خالی یعنی پاک‌کردن
        from . import ai
        clean = {k: util.clean(d["about"].get(k), ai.ABOUT_MAX, multiline=True) for k in ai.ABOUT_KEYS}
        sets.append("about=?"); args.append(json.dumps({k: v for k, v in clean.items() if v}, ensure_ascii=False))
    if "tz" in d and util.valid_tz(str(d["tz"])):
        sets.append("tz=?"); args.append(d["tz"])
    if sets:
        run(f"UPDATE spaces SET {','.join(sets)} WHERE id=?", (*args, g.user["space_id"]))
    return ok(space=services.space_public(one("SELECT * FROM spaces WHERE id=?", (g.user["space_id"],))))


@bp.post("/space/leave")
@sec.in_space
def leave():
    d = body()
    if not sec.verify_password(g.user["password_hash"], str(d.get("password", ""))):
        return sec.err("invalid_credentials", 403)
    sid = g.user["space_id"]
    run("UPDATE users SET space_id=NULL WHERE id=?", (g.user["id"],))
    cycle.reset_sharing(get_db(), [g.user["id"]])
    sec.audit("space_left")
    gone = services.drop_space_if_empty(get_db(), sid)
    return ok(space_deleted=gone)


@bp.post("/export")
@sec.in_space
def export():
    if not sec.verify_password(g.user["password_hash"], str(body().get("password", ""))):
        return sec.err("invalid_credentials", 403)
    if not sec.hit(f"export:{g.user['id']}", 3, 3600):
        return sec.err("rate_limited", 429)
    sid, uid = g.user["space_id"], g.user["id"]
    now_s = util.iso()

    def rows(sql, *a):
        return [dict(r) for r in q(sql, a)]

    data = {
        "exported_at": now_s,
        "space": dict(one("SELECT name,started_on,calendar,tz,streak,best_streak,keys FROM spaces WHERE id=?", (sid,))),
        "members": rows("SELECT id,display_name FROM users WHERE space_id=?", sid),
        "letters": rows("""SELECT id,author_id,title,body,created_at,edited_at,unlock_at,read_at FROM letters
                           WHERE space_id=? AND (author_id=? OR unlock_at IS NULL OR unlock_at<=? OR key_opened=1)""", sid, uid, now_s),
        "memories": rows("SELECT id,author_id,kind,file,category,story,memory_date,favorite,created_at FROM memories WHERE space_id=?", sid),
        "events": rows("SELECT title,emoji,date,recurring FROM events WHERE space_id=?", sid),
        "songs": rows("SELECT title,artist,file,created_at FROM songs WHERE space_id=?", sid),
        "echoes": rows("SELECT sender_id,kind,body,file,created_at FROM echoes WHERE space_id=?", sid),
        "doodles": rows("SELECT sender_id,file,caption,created_at FROM doodles WHERE space_id=?", sid),
        "feelings": rows("SELECT id,sender_id,file,emoji,intensity,note,frames,reply_to,created_at FROM feelings WHERE space_id=?", sid),
        "reasons": rows("SELECT author_id,emoji,title,body FROM reasons WHERE space_id=? AND author_id=?", sid, uid),
        "keepsakes": rows("SELECT author_id,emoji,title,story FROM keepsakes WHERE space_id=?", sid),
        "vault": rows("SELECT question,hint,secret FROM vault_items WHERE space_id=? AND author_id=?", sid, uid),
        "places": rows("SELECT name,country,lat,lon,kind,note,visited_on,created_at FROM places WHERE space_id=?", sid),
        "dreams": rows("SELECT title,emoji,category,author_id,created_at,done_at FROM dreams WHERE space_id=?", sid),
        "journal": rows("SELECT day,body,mood,created_at FROM journal WHERE space_id=? AND author_id=?", sid, uid),
        "stars": rows("SELECT id,author_id,kind,label,x,y,created_at FROM stars WHERE space_id=?", sid),
        "mission_done": rows("SELECT week,mission,user_id FROM mission_done WHERE space_id=?", sid),
    }
    mine = cycle.export_data(get_db(), uid)        # فقط داده‌ی چرخه‌ی خودِ درخواست‌دهنده
    if mine:
        data["cycle"] = mine
    fd, tmp = tempfile.mkstemp(suffix=".zip", dir=str(Config.DATA_DIR))
    os.close(fd)
    with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("data.json", json.dumps(data, ensure_ascii=False, indent=2))
        names = {m["file"] for m in data["memories"]} | {s["file"] for s in data["songs"]} | \
                {e["file"] for e in data["echoes"] if e["file"]} | {dd["file"] for dd in data["doodles"]} | \
                {f["file"] for f in data["feelings"] if f["file"]}
        for n in names:
            p = Config.UPLOAD_DIR / str(sid) / n
            if p.is_file():
                z.write(p, f"media/{n}")

    @after_this_request
    def _cleanup(resp):
        try:
            os.unlink(tmp)
        except OSError:
            pass
        return resp
    sec.audit("export")
    return send_file(tmp, mimetype="application/zip", as_attachment=True, download_name="elysium-export.zip")
