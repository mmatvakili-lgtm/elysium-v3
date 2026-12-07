"""بوم احساسی: نقاشی آزاد + کادرهای رنگ‌آمیزی‌شونده (درصد پرشدگی و شدت مستقل) + ایموجی،
ارسال دوطرفه، تاریخچه، «زبان احساسیِ» هر نفر، و اطلاع‌رسانی مستقل از طریق تلگرام و اعلان گوشی."""
import json
import re

from flask import Blueprint, g, jsonify, request

from .api_common import HEX, body, ok, to_int
from .db import get_db, one, q, run
from . import files, push, security as sec, services, util
from .notify import notify, notify_photo, site_markup
from .services import file_url
from .texts import tr

bp = Blueprint("feelings", __name__, url_prefix="/api")
EFFECTS = ("solid", "soft", "glow", "glitter", "hearts", "dots")
KEY_RE = re.compile(r"^[a-z0-9_]{1,24}$")
MAX_FRAMES, MAX_PALETTE = 8, 12

_BASE = [("red", "#ef4444", "🔥", "glow"), ("pink", "#ff6b9d", "💖", "glitter"), ("green", "#10b981", "🌿", "soft"),
         ("blue", "#3b82f6", "🌧️", "soft"), ("yellow", "#f59e0b", "☀️", "glow"), ("purple", "#8b5cf6", "😢", "soft")]
_TEXT = {
    "fa": {"red": ("هیجان شدید", "عصبانیت، هیجان یا احساس شدید"), "pink": ("عشق", "عشق، محبت، ذوق و حس اکلیلی"),
           "green": ("آرامش", "آرامش، شادابی و حال خوب"), "blue": ("دلتنگی", "دلتنگی، آرامش یا غم"),
           "yellow": ("شادی", "شادی، ذوق و انرژی"), "purple": ("ناراحتی", "غم، دلشکستگی یا حال گرفته")},
    "en": {"red": ("Intense", "Anger, excitement or a strong feeling"), "pink": ("Love", "Love, affection, sparkly joy"),
           "green": ("Calm", "Calm, fresh, feeling good"), "blue": ("Missing you", "Missing, calm or sadness"),
           "yellow": ("Joy", "Joy, delight and energy"), "purple": ("Sad", "Sadness, hurt or feeling down")},
}


def default_palette(lang):
    tx = _TEXT.get(lang, _TEXT["fa"])
    return [{"key": k, "color": c, "name": tx[k][0], "meaning": tx[k][1], "emoji": e, "effect": fx} for k, c, e, fx in _BASE]


def _fa(n, lang):
    s = str(n)
    return s.translate(str.maketrans("0123456789", "۰۱۲۳۴۵۶۷۸۹")) if lang == "fa" else s


# ---------------------------------------------------------------- پالت (زبان احساسی)
def clean_palette(items):
    if not isinstance(items, list) or not 1 <= len(items) <= MAX_PALETTE:
        return None
    out, seen = [], set()
    for it in items:
        if not isinstance(it, dict):
            return None
        key, color, effect = str(it.get("key", "")), str(it.get("color", "")), str(it.get("effect", "solid"))
        name = util.clean(it.get("name"), 24)
        if not KEY_RE.match(key) or key in seen or not HEX.match(color) or not name:
            return None
        seen.add(key)
        out.append({"key": key, "color": color.lower(), "name": name, "meaning": util.clean(it.get("meaning"), 80),
                    "emoji": util.clean(it.get("emoji"), 16) or "💗", "effect": effect if effect in EFFECTS else "solid"})
    return out


def get_palette(user):
    row = one("SELECT data FROM feeling_palettes WHERE user_id=?", (user["id"],))
    if row:
        try:
            pal = clean_palette(json.loads(row["data"]))
            if pal:
                sad = next(x for x in default_palette(user["lang"]) if x["key"] == "purple")
                for it in pal:                       # فیلد قدیمی «رویا» به «ناراحتی» تبدیل می‌شود
                    if it["key"] == "purple" and it["name"] in ("رویا", "Dreamy"):
                        it.update(name=sad["name"], meaning=sad["meaning"], emoji=sad["emoji"], effect=sad["effect"])
                return pal
        except ValueError:
            pass
    return default_palette(user["lang"])


@bp.get("/feelings/palette")
@sec.in_space
def palette_get():
    p = sec.partner_of()
    return jsonify({"mine": get_palette(g.user), "partner": get_palette(p) if p else None,
                    "defaults": default_palette(g.user["lang"])})


@bp.put("/feelings/palette")
@sec.in_space
def palette_put():
    pal = clean_palette(body().get("palette"))
    if pal is None:
        return sec.err("bad_palette")
    run("REPLACE INTO feeling_palettes(user_id,data,updated_at) VALUES(?,?,?)",
        (g.user["id"], json.dumps(pal, ensure_ascii=False), util.iso()))
    return ok(palette=pal)


# ---------------------------------------------------------------- کادرها و نمایش
def clean_frames(raw):
    try:
        frames = json.loads(raw or "[]")
    except ValueError:
        return None
    if not isinstance(frames, list) or len(frames) > MAX_FRAMES:
        return None
    out = []
    for fr in frames:
        if not isinstance(fr, dict) or not HEX.match(str(fr.get("color", ""))):
            return None
        try:
            fill = round(max(0.0, min(100.0, float(fr.get("fill", 0)))), 1)
            inten = int(fr.get("intensity", 3))
        except (TypeError, ValueError):
            return None
        if fill < 1:             # کادر خالی ارسال نمی‌شود
            continue
        fx = str(fr.get("effect", "solid"))
        out.append({"key": util.clean(fr.get("key"), 24), "color": str(fr["color"]).lower(), "name": util.clean(fr.get("name"), 24),
                    "emoji": util.clean(fr.get("emoji"), 16), "effect": fx if fx in EFFECTS else "solid",
                    "fill": fill, "intensity": max(1, min(5, inten))})
    return out


def _view(r):
    try:
        frames = json.loads(r["frames"] or "[]")
    except ValueError:
        frames = []
    sid = g.user["space_id"]
    return {"id": r["id"], "mine": r["sender_id"] == g.user["id"], "emoji": r["emoji"] or "", "intensity": r["intensity"],
            "note": r["note"] or "", "frames": frames, "reply_to": r["reply_to"], "created_at": r["created_at"],
            "seen_at": r["seen_at"], "url": file_url(sid, r["file"]), "thumb": file_url(sid, r["thumb"])}


def _summary(frames, lang):
    top = sorted(frames, key=lambda f: -f["fill"])[:4]
    return " · ".join(f"{f['emoji']} {f['name']} {_fa(int(round(f['fill'])), lang)}{'٪' if lang == 'fa' else '%'}".strip() for f in top)


def _notify_partner(p, fid, emoji, frames, note, card_path):
    """تلگرام و اعلان گوشی کاملاً مستقل‌اند؛ خطای یکی به دیگری و به ذخیره‌ی احساس سرایت نمی‌کند."""
    lang = p["lang"]
    summary = _summary(frames, lang) or (f"«{note}»" if note else "")
    name = g.user["display_name"]
    markup = site_markup(tr(lang, "open_site"), f"/#/feelings/{fid}")
    try:
        if card_path:
            notify_photo(p, "n_feeling", card_path, markup=markup, name=name, emoji=emoji, summary=summary)
        else:
            notify(p, "n_feeling", markup=markup, name=name, emoji=emoji, summary=summary)
    except Exception:           # noqa: BLE001
        pass
    try:
        push.notify_user(p, push.feeling_payload(p, name, fid, emoji, summary or (f"«{note}»" if note else "")))
    except Exception:           # noqa: BLE001
        pass


# ---------------------------------------------------------------- ارسال و فهرست
@bp.post("/feelings")
@sec.in_space
def feeling_create():
    sid = g.user["space_id"]
    if not sec.hit(f"feeling:{g.user['id']}", 60, 3600):
        return sec.err("rate_limited", 429)
    frames = clean_frames(request.form.get("frames", "[]"))
    if frames is None:
        return sec.err("bad_frames")
    emoji = util.clean(request.form.get("emoji"), 16)
    note = util.clean(request.form.get("note"), 120)
    inten = to_int(request.form.get("intensity"), None, 1, 5)
    reply_to = to_int(request.form.get("reply_to"), None, 1)
    if reply_to and not one("SELECT id FROM feelings WHERE id=? AND space_id=?", (reply_to, sid)):
        return sec.err("feeling_not_found", 404)
    card = request.files.get("card")
    saved = None
    if card:
        try:
            saved = files.save_upload(sid, card, {"photo"}, "doodle")
        except files.UploadError as e:
            return sec.err(e.code, 413 if e.code == "too_big" else 400)
    if not (saved or frames or emoji):
        return sec.err("empty_feeling")
    fid = run("INSERT INTO feelings(space_id,sender_id,file,thumb,emoji,intensity,note,frames,reply_to,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)",
              (sid, g.user["id"], saved["file"] if saved else None, saved["thumb"] if saved else None, emoji, inten, note,
               json.dumps(frames, ensure_ascii=False), reply_to, util.iso()))
    p = sec.partner_of()
    if p:
        card_path = files.abs_path(sid, saved["file"]) if saved else None
        _notify_partner(p, fid, emoji, frames, note, card_path)
    return ok(feeling=_view(one("SELECT * FROM feelings WHERE id=?", (fid,))))


@bp.get("/feelings")
@sec.in_space
def feelings_list():
    sid, uid = g.user["space_id"], g.user["id"]
    box = request.args.get("box", "all")
    cond, args = ["space_id=?"], [sid]
    if box == "sent":
        cond.append("sender_id=?"); args.append(uid)
    elif box == "received":
        cond.append("sender_id!=?"); args.append(uid)
    elif box == "unseen":
        cond += ["sender_id!=?", "seen_at IS NULL"]; args.append(uid)
    before = to_int(request.args.get("before"), 0, 1) or 0
    if before:
        cond.append("id<?"); args.append(before)
    limit = to_int(request.args.get("limit"), 24, 1, 40)
    rows = q(f"SELECT * FROM feelings WHERE {' AND '.join(cond)} ORDER BY id DESC LIMIT ?", (*args, limit + 1))
    unseen = one("SELECT COUNT(*) c FROM feelings WHERE space_id=? AND sender_id!=? AND seen_at IS NULL", (sid, uid))["c"]
    return jsonify({"feelings": [_view(r) for r in rows[:limit]], "has_more": len(rows) > limit, "unseen": unseen})


@bp.get("/feelings/<int:fid>")
@sec.in_space
def feeling_get(fid):
    r = one("SELECT * FROM feelings WHERE id=? AND space_id=?", (fid, g.user["space_id"]))
    if not r:
        return sec.err("feeling_not_found", 404)
    return jsonify({"feeling": _view(r)})


@bp.post("/feelings/<int:fid>/seen")
@sec.in_space
def feeling_seen(fid):
    run("UPDATE feelings SET seen_at=? WHERE id=? AND space_id=? AND sender_id!=? AND seen_at IS NULL",
        (util.iso(), fid, g.user["space_id"], g.user["id"]))
    return ok(unseen=services.counts_unread(get_db(), g.user)["feelings"])


@bp.delete("/feelings/<int:fid>")
@sec.in_space
def feeling_delete(fid):
    r = one("SELECT * FROM feelings WHERE id=? AND space_id=? AND sender_id=?", (fid, g.user["space_id"], g.user["id"]))
    if r:
        run("DELETE FROM feelings WHERE id=?", (fid,))
        files.delete_files(g.user["space_id"], r["file"], r["thumb"])
    return ok()
