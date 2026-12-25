import random
from datetime import timedelta

from flask import Blueprint, g, jsonify, request, send_file

from .api_common import body, ok, to_int
from .db import get_db, one, q, run
from . import files, security as sec, services, util
from .config import Config
from .notify import notify, fmt_dt
from .services import file_url
from . import pigeon as P

bp = Blueprint("content", __name__, url_prefix="/api")
CATS = ("love", "funny", "miss", "daily")
REACTION_EMOJI = {"heart": "💓", "hug": "🫂", "cry": "🥺", "smile": "😊", "kiss": "😘", "laugh": "😂", "miss": "🌙", "fire": "🔥",
                  "wow": "🤩", "proud": "🥹", "sad": "💔", "grateful": "🙏", "shy": "🙈", "sleepy": "😴"}
REACTIONS = tuple(REACTION_EMOJI)
MIME_BY_EXT = {"jpg": "image/jpeg", "png": "image/png", "gif": "image/gif", "webp": "image/webp", "mp4": "video/mp4",
               "mov": "video/quicktime", "webm": "video/webm", "mp3": "audio/mpeg", "m4a": "audio/mp4",
               "ogg": "audio/ogg", "wav": "audio/wav"}


def _space():
    return one("SELECT * FROM spaces WHERE id=?", (g.user["space_id"],))


def _partner():
    return sec.partner_of()


# =========================================================== فایل‌ها
@bp.get("/f/<int:space_id>/<name>")
@sec.in_space
def serve_file(space_id, name):
    if space_id != g.user["space_id"]:
        return sec.err("not_found", 404)
    p = files.abs_path(space_id, name)
    if not p:
        return sec.err("not_found", 404)
    resp = send_file(p, mimetype=MIME_BY_EXT.get(name.rsplit(".", 1)[-1], "application/octet-stream"),
                     conditional=True, max_age=86400)
    resp.headers["Cache-Control"] = "private, max-age=86400"
    return resp


# =========================================================== نامه‌ها
def _letter_row(lid):
    return one("SELECT * FROM letters WHERE id=? AND space_id=?", (lid, g.user["space_id"]))


def _reactions(lid):
    return [{"user_id": r["user_id"], "kind": r["kind"], "note": r["note"] or ""} for r in q("SELECT user_id,kind,note FROM letter_reactions WHERE letter_id=?", (lid,))]


def _pigeon_mini(pg):
    if not pg:
        return None
    st, frac, _ = P.progress(pg)
    return {"id": pg["id"], "status": st, "frac": round(frac, 4), "from_city": pg["from_city"], "to_city": pg["to_city"],
            "name_i": pg["name_i"], "breed": pg["breed"], "arrive_at": pg["arrive_at"]}


def _letter_view(l, preview=True):
    uid = g.user["id"]
    mine = l["author_id"] == uid
    locked = services.letter_locked_for(l, uid)
    pg = one("SELECT * FROM pigeons WHERE letter_id=? ORDER BY id DESC LIMIT 1", (l["id"],))     # نامه‌ی کبوتری؟
    out = {"id": l["id"], "title": l["title"], "mine": mine, "author_id": l["author_id"], "created_at": l["created_at"],
           "edited_at": l["edited_at"], "unlock_at": l["unlock_at"], "locked": locked, "read_at": l["read_at"],
           "scheduled_for": l["notify_at"] if (mine and not l["notified"] and not pg) else None,
           "reactions": _reactions(l["id"]), "pigeon": _pigeon_mini(pg)}
    if preview and not locked:
        out["preview"] = (l["body"][:110] + "…") if len(l["body"]) > 110 else l["body"]
    return out


@bp.get("/letters")
@sec.in_space
def letters_list():
    rows = q("""SELECT * FROM letters WHERE space_id=? AND (author_id=? OR notified=1 OR notify_at<=?) ORDER BY id DESC""",
             (g.user["space_id"], g.user["id"], util.iso()))
    return jsonify({"letters": [_letter_view(l) for l in rows]})


@bp.get("/letters/<int:lid>")
@sec.in_space
def letter_get(lid):
    l = _letter_row(lid)
    if not l or (l["author_id"] != g.user["id"] and not l["notified"] and util.in_future(l["notify_at"])):
        return sec.err("not_found", 404)
    if services.letter_locked_for(l, g.user["id"]):
        return sec.err("locked", 403, unlock_at=l["unlock_at"])
    if l["author_id"] != g.user["id"] and not l["read_at"]:
        run("UPDATE letters SET read_at=? WHERE id=?", (util.iso(), lid))
        l = _letter_row(lid)
    out = _letter_view(l, preview=False)
    out["body"] = l["body"]
    return jsonify({"letter": out})


def _letter_fields(d, partial=False):
    title = util.clean(d.get("title"), 120)
    text = util.clean(d.get("body"), 20000, multiline=True)
    if not title or not text:
        return None, "empty_letter"
    unlock = d.get("unlock_at") or None
    if unlock:
        dt = util.parse_iso(unlock)
        if not dt or dt <= util.now():
            return None, "bad_unlock_time"
        unlock = util.iso(dt)
    delivery = d.get("delivery") if d.get("delivery") in ("now", "silent", "scheduled") else "now"
    notify_at = None
    if delivery == "scheduled":
        dt = util.parse_iso(d.get("notify_at"))
        if not dt or dt <= util.now():
            return None, "bad_notify_time"
        notify_at = util.iso(dt)
    return {"title": title, "body": text, "unlock_at": unlock, "delivery": delivery, "notify_at": notify_at}, None


def _announce_letter(l, delivery):
    p = _partner()
    if not p or delivery != "now":
        return
    if l["unlock_at"]:
        notify(p, "n_capsule", name=g.user["display_name"],
               when=fmt_dt(l["unlock_at"], p["tz"], _space()["calendar"]))
    else:
        notify(p, "n_letter", name=g.user["display_name"], title=l["title"])


@bp.post("/letters")
@sec.in_space
def letter_create():
    f, bad = _letter_fields(body())
    if bad:
        return sec.err(bad)
    scheduled = f["delivery"] == "scheduled"
    lid = run("""INSERT INTO letters(space_id,author_id,title,body,created_at,unlock_at,notify_at,notified,unlock_notified)
                 VALUES(?,?,?,?,?,?,?,?,?)""",
              (g.user["space_id"], g.user["id"], f["title"], f["body"], util.iso(), f["unlock_at"], f["notify_at"],
               0 if scheduled else 1, 0 if (f["unlock_at"] and f["delivery"] != "silent") else 1))
    l = _letter_row(lid)
    _announce_letter(l, f["delivery"])
    return ok(letter=_letter_view(l))


@bp.put("/letters/<int:lid>")
@sec.in_space
def letter_edit(lid):
    l = _letter_row(lid)
    if not l or l["author_id"] != g.user["id"]:
        return sec.err("not_found", 404)
    d = body()
    f, bad = _letter_fields(d)
    if bad:
        return sec.err(bad)
    renotify = bool(d.get("renotify"))
    scheduled = f["delivery"] == "scheduled"
    pg = one("SELECT * FROM pigeons WHERE letter_id=? ORDER BY id DESC LIMIT 1", (lid,))
    if pg:
        st = P.progress(pg)[0]
        if st == "flying":                       # نامه روی بال کبوتر است؛ تا رسیدن یا مردنش تغییر نمی‌کند
            return sec.err("pigeon_in_flight", 409)
        if st == "lost":                         # نسخه‌ی گمشده را می‌شود اصلاح کرد، ولی تا ارسال دوباره پنهان می‌ماند
            run("UPDATE letters SET title=?,body=?,unlock_at=?,edited_at=? WHERE id=?",
                (f["title"], f["body"], f["unlock_at"], util.iso(), lid))
            return ok(letter=_letter_view(_letter_row(lid)))
    run("""UPDATE letters SET title=?,body=?,unlock_at=?,notify_at=?,notified=?,unlock_notified=?,edited_at=?,read_at=NULL,key_opened=0
           WHERE id=?""",
        (f["title"], f["body"], f["unlock_at"], f["notify_at"], 0 if scheduled else 1,
         0 if (f["unlock_at"] and f["delivery"] != "silent") else 1, util.iso(), lid))
    l = _letter_row(lid)
    if renotify:
        _announce_letter(l, f["delivery"])
    return ok(letter=_letter_view(l))


@bp.delete("/letters/<int:lid>")
@sec.in_space
def letter_delete(lid):
    l = _letter_row(lid)
    if not l or l["author_id"] != g.user["id"]:
        return sec.err("not_found", 404)
    run("DELETE FROM letters WHERE id=?", (lid,))
    return ok()


@bp.post("/letters/<int:lid>/react")
@sec.in_space
def letter_react(lid):
    l = _letter_row(lid)
    kind = body().get("kind")
    if not l or l["author_id"] == g.user["id"] or kind not in REACTIONS or services.letter_locked_for(l, g.user["id"]):
        return sec.err("not_found", 404)
    note = str(body().get("note") or "").strip()[:140]
    ex = one("SELECT note FROM letter_reactions WHERE letter_id=? AND user_id=? AND kind=?", (lid, g.user["id"], kind))
    if ex and not (note and note != (ex["note"] or "")):
        run("DELETE FROM letter_reactions WHERE letter_id=? AND user_id=? AND kind=?", (lid, g.user["id"], kind))
    else:
        if ex:
            run("UPDATE letter_reactions SET note=? WHERE letter_id=? AND user_id=? AND kind=?", (note, lid, g.user["id"], kind))
        else:
            run("INSERT INTO letter_reactions(letter_id,user_id,kind,note,created_at) VALUES(?,?,?,?,?)", (lid, g.user["id"], kind, note, util.iso()))
        author = one("SELECT * FROM users WHERE id=?", (l["author_id"],))
        emoji = REACTION_EMOJI[kind]
        if note:
            notify(author, "n_reaction_note", name=g.user["display_name"], title=l["title"], emoji=emoji, note=note)
        else:
            notify(author, "n_reaction", name=g.user["display_name"], title=l["title"], emoji=emoji)
    return ok(reactions=_reactions(lid))


@bp.post("/letters/<int:lid>/use_key")
@sec.in_space
def letter_use_key(lid):
    l = _letter_row(lid)
    if not l or not services.letter_locked_for(l, g.user["id"]):
        return sec.err("not_locked", 409)
    sp = _space()
    if sp["keys"] < 1:
        return sec.err("no_keys", 409)
    run("UPDATE spaces SET keys=keys-1 WHERE id=?", (sp["id"],))
    run("UPDATE letters SET key_opened=1 WHERE id=?", (lid,))
    return ok(keys=sp["keys"] - 1)


# =========================================================== خاطرات
def _mem_view(m):
    sid = g.user["space_id"]
    return {"id": m["id"], "kind": m["kind"], "url": file_url(sid, m["file"]), "thumb": file_url(sid, m["thumb"]),
            "mime": m["mime"], "category": m["category"], "story": m["story"] or "", "memory_date": m["memory_date"],
            "favorite": bool(m["favorite"]), "mine": m["author_id"] == g.user["id"], "created_at": m["created_at"]}


@bp.get("/memories")
@sec.in_space
def memories_list():
    sql, args = "SELECT * FROM memories WHERE space_id=?", [g.user["space_id"]]
    cat = request.args.get("category")
    if cat in CATS:
        sql += " AND category=?"; args.append(cat)
    if request.args.get("favorite") == "1":
        sql += " AND favorite=1"
    return jsonify({"memories": [_mem_view(m) for m in q(sql + " ORDER BY COALESCE(memory_date, substr(created_at,1,10)) DESC, id DESC", args)]})


@bp.post("/memories")
@sec.in_space
def memory_create():
    fl = request.files.getlist("files")[:20]
    if not fl:
        return sec.err("no_file")
    cat = request.form.get("category") if request.form.get("category") in CATS else "daily"
    story = util.clean(request.form.get("story"), 2000, multiline=True)
    pd = util.parse_date(request.form.get("memory_date"))
    made, errors = [], []
    for f in fl:
        try:
            r = files.save_upload(g.user["space_id"], f, {"photo", "video"})
        except files.UploadError as e:
            errors.append(e.code)
            continue
        mid = run("""INSERT INTO memories(space_id,author_id,kind,file,thumb,mime,size,category,story,memory_date,created_at)
                     VALUES(?,?,?,?,?,?,?,?,?,?,?)""",
                  (g.user["space_id"], g.user["id"], r["kind"], r["file"], r["thumb"], r["mime"], r["size"], cat, story,
                   pd.isoformat() if pd else None, util.iso()))
        made.append(_mem_view(one("SELECT * FROM memories WHERE id=?", (mid,))))
    if made and _partner():
        notify(_partner(), "n_memory", name=g.user["display_name"])
    if not made:
        return sec.err(errors[0] if errors else "no_file", 413 if errors and errors[0] == "too_big" else 400)
    return ok(memories=made, skipped=len(errors))


def _mem(mid):
    return one("SELECT * FROM memories WHERE id=? AND space_id=?", (mid, g.user["space_id"]))


@bp.patch("/memories/<int:mid>")
@sec.in_space
def memory_edit(mid):
    m = _mem(mid)
    if not m:
        return sec.err("not_found", 404)
    d = body()
    sets, args = [], []
    if d.get("category") in CATS:
        sets.append("category=?"); args.append(d["category"])
    if "story" in d:
        sets.append("story=?"); args.append(util.clean(d["story"], 2000, multiline=True))
    if "memory_date" in d:
        pd = util.parse_date(d["memory_date"])
        sets.append("memory_date=?"); args.append(pd.isoformat() if pd else None)
    if "favorite" in d:
        sets.append("favorite=?"); args.append(1 if d["favorite"] else 0)
    if sets:
        run(f"UPDATE memories SET {','.join(sets)} WHERE id=?", (*args, mid))
    return ok(memory=_mem_view(_mem(mid)))


@bp.delete("/memories/<int:mid>")
@sec.in_space
def memory_delete(mid):
    m = _mem(mid)
    if not m:
        return sec.err("not_found", 404)
    run("DELETE FROM memories WHERE id=?", (mid,))
    files.delete_files(g.user["space_id"], m["file"], m["thumb"])
    return ok()


@bp.get("/memories/lane")
@sec.in_space
def memory_lane():
    rows = q("SELECT * FROM memories WHERE space_id=? AND kind='photo'", (g.user["space_id"],))
    if not rows:
        return jsonify({"memory": None})
    today = util.local_today(g.user["tz"])
    same_day = [r for r in rows if r["memory_date"] and r["memory_date"][5:] == today.isoformat()[5:] and r["memory_date"][:4] != str(today.year)]
    pool = same_day or [r for r in rows if r["story"]] or list(rows)
    return jsonify({"memory": _mem_view(random.choice(pool)), "on_this_day": bool(same_day)})


# =========================================================== رویدادها
def _event_fields(d):
    title = util.clean(d.get("title"), 80)
    pd = util.parse_date(d.get("date"))
    rec = to_int(d.get("recurring"), 1, 0, 2)
    if not title or not pd:
        return None
    return title, util.clean(d.get("emoji"), 8), pd.isoformat(), rec


@bp.get("/events")
@sec.in_space
def events_list():
    return jsonify({"events": services.sorted_events(get_db(), _space(), g.user["tz"])})


@bp.post("/events")
@sec.in_space
def event_create():
    d = body()
    f = _event_fields(d)
    if not f:
        return sec.err("bad_event")
    ids = [m["id"] for m in services.members(get_db(), g.user["space_id"])]
    rm = services.parse_remind(d.get("remind"), ids) or (None, None, 9)       # بدون remind = رفتار قدیمی (هر دو، همان روز و یک روز قبل)
    dup = one("SELECT id FROM events WHERE space_id=? AND title=? AND date=?", (g.user["space_id"], f[0], f[2]))
    if dup:
        return ok(id=dup["id"])
    eid = run("INSERT INTO events(space_id,title,emoji,date,recurring,created_by,created_at,remind_users,remind_days,remind_hour) VALUES(?,?,?,?,?,?,?,?,?,?)",
              (g.user["space_id"], f[0], f[1] or None, f[2], f[3], g.user["id"], util.iso(), *rm))
    return ok(id=eid)


@bp.put("/events/<int:eid>")
@sec.in_space
def event_edit(eid):
    d = body()
    f = _event_fields(d)
    if not f or not one("SELECT 1 FROM events WHERE id=? AND space_id=?", (eid, g.user["space_id"])):
        return sec.err("bad_event")
    run("UPDATE events SET title=?,emoji=?,date=?,recurring=?,last_reminded=NULL WHERE id=?", (f[0], f[1] or None, f[2], f[3], eid))
    ids = [m["id"] for m in services.members(get_db(), g.user["space_id"])]
    rm = services.parse_remind(d.get("remind"), ids)
    if rm:
        run("UPDATE events SET remind_users=?,remind_days=?,remind_hour=? WHERE id=?", (*rm, eid))
    return ok()


@bp.delete("/events/<int:eid>")
@sec.in_space
def event_delete(eid):
    run("DELETE FROM events WHERE id=? AND space_id=?", (eid, g.user["space_id"]))
    return ok()


# =========================================================== آهنگ‌ها
def _song_view(s):
    likes = [r["user_id"] for r in q("SELECT user_id FROM song_likes WHERE song_id=?", (s["id"],))]
    return {"id": s["id"], "title": s["title"], "artist": s["artist"] or "", "url": file_url(g.user["space_id"], s["file"]),
            "mine": s["uploader_id"] == g.user["id"], "liked": g.user["id"] in likes, "liked_by_partner": any(u != g.user["id"] for u in likes)}


import time as _time
_SYNC_TTL = 6 * 3600  # انقضای خودکار وضعیت قدیمی پس از ۶ ساعت


def _sync_row(sid):
    r = one(
        """SELECT m.*, s.title AS song_title
           FROM music_sync m JOIN songs s ON s.id = m.song_id
           WHERE m.space_id=?""",
        (sid,),
    )
    if not r:
        return None
    if _time.time() - float(r["updated_at"] or 0) > _SYNC_TTL:
        run("DELETE FROM music_sync WHERE space_id=?", (sid,))
        return None
    return {
        "song_id": r["song_id"],
        "song_title": r["song_title"],
        "playing": bool(r["playing"]),
        "position": float(r["position"] or 0.0),
        "updated_at": float(r["updated_at"]),
        "by_id": r["by_id"],
        "by_name": r["by_name"],
    }


@bp.get("/songs/sync")
@sec.in_space
def songs_sync_get():
    return jsonify({"sync": _sync_row(g.user["space_id"]), "now": _time.time()})


@bp.post("/songs/sync")
@sec.in_space
def songs_sync_set():
    sid = g.user["space_id"]
    d = body()
    now = _time.time()
    if d.get("stop"):
        run("DELETE FROM music_sync WHERE space_id=?", (sid,))
        return ok(sync=None, now=now)
    song_id = to_int(d.get("song_id"), 0, 1, 10**9)
    if not song_id or not _song(song_id):
        return sec.err("not_found", 404)
    pos = max(0.0, float(d.get("position") or 0.0))
    playing = 1 if d.get("playing") else 0
    run(
        """INSERT INTO music_sync(space_id, song_id, playing, position, updated_at, by_id, by_name)
           VALUES(?,?,?,?,?,?,?)
           ON CONFLICT(space_id) DO UPDATE SET
             song_id=excluded.song_id,
             playing=excluded.playing,
             position=excluded.position,
             updated_at=excluded.updated_at,
             by_id=excluded.by_id,
             by_name=excluded.by_name""",
        (sid, song_id, playing, pos, now, g.user["id"], g.user["display_name"]),
    )
    return ok(sync=_sync_row(sid), now=now)


@bp.get("/songs")
@sec.in_space
def songs_list():
    return jsonify({"songs": [_song_view(s) for s in q("SELECT * FROM songs WHERE space_id=? ORDER BY id DESC", (g.user["space_id"],))]})


@bp.post("/songs")
@sec.in_space
def song_create():
    f = request.files.get("file")
    if not f:
        return sec.err("no_file")
    try:
        r = files.save_upload(g.user["space_id"], f, {"audio"})
    except files.UploadError as e:
        return sec.err(e.code, 413 if e.code == "too_big" else 400)
    title = util.clean(request.form.get("title"), 100) or util.clean((f.filename or "").rsplit(".", 1)[0], 100) or "—"
    sid = run("INSERT INTO songs(space_id,uploader_id,title,artist,file,mime,size,created_at) VALUES(?,?,?,?,?,?,?,?)",
              (g.user["space_id"], g.user["id"], title, util.clean(request.form.get("artist"), 80), r["file"], r["mime"], r["size"], util.iso()))
    return ok(song=_song_view(one("SELECT * FROM songs WHERE id=?", (sid,))))


def _song(sid):
    return one("SELECT * FROM songs WHERE id=? AND space_id=?", (sid, g.user["space_id"]))


@bp.post("/songs/<int:sid>/like")
@sec.in_space
def song_like(sid):
    if not _song(sid):
        return sec.err("not_found", 404)
    if one("SELECT 1 FROM song_likes WHERE song_id=? AND user_id=?", (sid, g.user["id"])):
        run("DELETE FROM song_likes WHERE song_id=? AND user_id=?", (sid, g.user["id"]))
    else:
        run("INSERT INTO song_likes(song_id,user_id) VALUES(?,?)", (sid, g.user["id"]))
    return ok(song=_song_view(_song(sid)))


@bp.patch("/songs/<int:sid>")
@sec.in_space
def song_edit(sid):
    s = _song(sid)
    if not s or s["uploader_id"] != g.user["id"]:
        return sec.err("not_found", 404)
    d = body()
    run("UPDATE songs SET title=?, artist=? WHERE id=?",
        (util.clean(d.get("title"), 100) or s["title"], util.clean(d.get("artist"), 80), sid))
    return ok(song=_song_view(_song(sid)))


@bp.delete("/songs/<int:sid>")
@sec.in_space
def song_delete(sid):
    s = _song(sid)
    if not s or s["uploader_id"] != g.user["id"]:
        return sec.err("not_found", 404)
    run("DELETE FROM songs WHERE id=?", (sid,))
    files.delete_files(g.user["space_id"], s["file"])
    return ok()


# =========================================================== گاوصندوق
def _vault_view(v):
    mine = v["author_id"] == g.user["id"]
    out = {"id": v["id"], "question": v["question"], "hint": v["hint"] or "", "mine": mine,
           "opened": bool(v["opened_at"]), "opened_at": v["opened_at"]}
    if mine or v["opened_at"]:
        out["secret"] = v["secret"]
    if not mine and v["locked_until"] and util.in_future(v["locked_until"]):
        out["locked_until"] = v["locked_until"]
    return out


@bp.get("/vault")
@sec.in_space
def vault_list():
    return jsonify({"items": [_vault_view(v) for v in q("SELECT * FROM vault_items WHERE space_id=? ORDER BY id DESC", (g.user["space_id"],))]})


@bp.post("/vault")
@sec.in_space
def vault_create():
    d = body()
    qn, secret, ans = util.clean(d.get("question"), 200), util.clean(d.get("secret"), 5000, multiline=True), util.norm_answer(d.get("answer"))
    if not qn or not secret or len(ans) < 1:
        return sec.err("bad_vault")
    run("INSERT INTO vault_items(space_id,author_id,question,hint,answer_hash,secret,created_at) VALUES(?,?,?,?,?,?,?)",
        (g.user["space_id"], g.user["id"], qn, util.clean(d.get("hint"), 200), sec.hash_password(ans), secret, util.iso()))
    return ok()


def _vault(vid):
    return one("SELECT * FROM vault_items WHERE id=? AND space_id=?", (vid, g.user["space_id"]))


@bp.post("/vault/<int:vid>/open")
@sec.in_space
def vault_open(vid):
    v = _vault(vid)
    if not v or v["author_id"] == g.user["id"]:
        return sec.err("not_found", 404)
    if v["opened_at"]:
        return ok(secret=v["secret"])
    if v["locked_until"] and util.in_future(v["locked_until"]):
        return sec.err("locked", 429, locked_until=v["locked_until"])
    ans = util.norm_answer(body().get("answer"))
    if ans and sec.verify_password(v["answer_hash"], ans):
        run("UPDATE vault_items SET opened_at=?, attempts=0, locked_until=NULL WHERE id=?", (util.iso(), vid))
        author = one("SELECT * FROM users WHERE id=?", (v["author_id"],))
        notify(author, "n_vault_open", q=v["question"])
        return ok(secret=v["secret"])
    n = v["attempts"] + 1
    lock = util.iso(util.now() + timedelta(minutes=min(2 ** (n - 4), 240))) if n >= 4 else None
    run("UPDATE vault_items SET attempts=?, locked_until=? WHERE id=?", (n, lock, vid))
    return sec.err("wrong_answer", 403, attempts_left=max(0, 4 - n), locked_until=lock)


@bp.put("/vault/<int:vid>")
@sec.in_space
def vault_edit(vid):
    v = _vault(vid)
    if not v or v["author_id"] != g.user["id"]:
        return sec.err("not_found", 404)
    d = body()
    qn, secret = util.clean(d.get("question"), 200) or v["question"], util.clean(d.get("secret"), 5000, multiline=True) or v["secret"]
    ans = util.norm_answer(d.get("answer"))
    run("UPDATE vault_items SET question=?, secret=?, hint=?, answer_hash=?, opened_at=NULL, attempts=0, locked_until=NULL WHERE id=?",
        (qn, secret, util.clean(d.get("hint"), 200), sec.hash_password(ans) if ans else v["answer_hash"], vid))
    return ok()


@bp.delete("/vault/<int:vid>")
@sec.in_space
def vault_delete(vid):
    v = _vault(vid)
    if not v or v["author_id"] != g.user["id"]:
        return sec.err("not_found", 404)
    run("DELETE FROM vault_items WHERE id=?", (vid,))
    return ok()


# =========================================================== دلایل
@bp.get("/reasons")
@sec.in_space
def reasons_list():
    mine = q("SELECT * FROM reasons WHERE space_id=? AND author_id=? ORDER BY id DESC", (g.user["space_id"], g.user["id"]))
    p = _partner()
    got = q("SELECT * FROM reasons WHERE space_id=? AND author_id=? AND revealed_at IS NOT NULL ORDER BY revealed_at DESC LIMIT 100",
            (g.user["space_id"], p["id"])) if p else []
    return jsonify({"mine": [{**services.reason_view(r), "revealed": bool(r["revealed_at"])} for r in mine],
                    "received": [services.reason_view(r) for r in got]})


@bp.get("/reasons/today")
@sec.in_space
def reason_today():
    r, new = services.reveal_today(get_db(), g.user)
    return jsonify({"reason": services.reason_view(r) if r else None, "new": new})


@bp.post("/reasons")
@sec.in_space
def reason_create():
    d = body()
    title = util.clean(d.get("title"), 120)
    if not title:
        return sec.err("empty_reason")
    rid = run("INSERT INTO reasons(space_id,author_id,emoji,title,body,created_at) VALUES(?,?,?,?,?,?)",
              (g.user["space_id"], g.user["id"], util.clean(d.get("emoji"), 8) or "💗", title,
               util.clean(d.get("body"), 1500, multiline=True), util.iso()))
    return ok(id=rid)


@bp.put("/reasons/<int:rid>")
@sec.in_space
def reason_edit(rid):
    d = body()
    title = util.clean(d.get("title"), 120)
    if not title:
        return sec.err("empty_reason")
    run("UPDATE reasons SET emoji=COALESCE(NULLIF(?,''),emoji), title=?, body=? WHERE id=? AND space_id=? AND author_id=?",
        (util.clean(d.get("emoji"), 8), title, util.clean(d.get("body"), 1500, multiline=True), rid, g.user["space_id"], g.user["id"]))
    return ok()


@bp.delete("/reasons/<int:rid>")
@sec.in_space
def reason_delete(rid):
    run("DELETE FROM reasons WHERE id=? AND space_id=? AND author_id=?", (rid, g.user["space_id"], g.user["id"]))
    return ok()


# =========================================================== یادگاری‌ها
KEEP_KINDS = ("ours", "gave", "got")          # مال هر دو / نویسنده به پارتنرش داده / نویسنده از پارتنرش گرفته
_FLIP = {"gave": "got", "got": "gave", "ours": "ours"}


def _keep_view(k):
    mine = k["author_id"] == g.user["id"]
    kind = k["kind"] if k["kind"] in KEEP_KINDS else "ours"
    return {"id": k["id"], "emoji": k["emoji"], "title": k["title"], "story": k["story"] or "", "mine": mine,
            "kind": kind if mine else _FLIP[kind],
            "url": file_url(g.user["space_id"], k["file"]) if k["file"] else None,
            "thumb": file_url(g.user["space_id"], k["thumb"]) if k["thumb"] else None}


@bp.get("/keepsakes")
@sec.in_space
def keepsakes_list():
    return jsonify({"keepsakes": [_keep_view(k) for k in q("SELECT * FROM keepsakes WHERE space_id=? ORDER BY id", (g.user["space_id"],))]})


@bp.post("/keepsakes")
@sec.in_space
def keepsake_create():
    d = request.form if request.files else body()
    title, emoji = util.clean(d.get("title"), 60), util.clean(d.get("emoji"), 8) or "🎁"
    if not title:
        return sec.err("bad_keepsake")
    kind = d.get("kind") if d.get("kind") in KEEP_KINDS else "ours"
    f = request.files.get("file")
    saved = None
    if f:
        try:
            saved = files.save_upload(g.user["space_id"], f, {"photo"})
        except files.UploadError as e:
            return sec.err(e.code, 413 if e.code == "too_big" else 400)
    run("INSERT INTO keepsakes(space_id,author_id,emoji,title,story,kind,file,thumb,created_at) VALUES(?,?,?,?,?,?,?,?,?)",
        (g.user["space_id"], g.user["id"], emoji, title, util.clean(d.get("story"), 3000, multiline=True), kind,
         saved["file"] if saved else None, saved["thumb"] if saved else None, util.iso()))
    return ok()


@bp.put("/keepsakes/<int:kid>")
@sec.in_space
def keepsake_edit(kid):
    d = body()
    run("UPDATE keepsakes SET emoji=COALESCE(NULLIF(?,''),emoji), title=COALESCE(NULLIF(?,''),title), story=?, kind=COALESCE(?,kind) WHERE id=? AND space_id=? AND author_id=?",
        (util.clean(d.get("emoji"), 8), util.clean(d.get("title"), 60), util.clean(d.get("story"), 3000, multiline=True),
         d.get("kind") if d.get("kind") in KEEP_KINDS else None, kid, g.user["space_id"], g.user["id"]))
    return ok()


@bp.delete("/keepsakes/<int:kid>")
@sec.in_space
def keepsake_delete(kid):
    run("DELETE FROM keepsakes WHERE id=? AND space_id=? AND author_id=?", (kid, g.user["space_id"], g.user["id"]))
    return ok()
