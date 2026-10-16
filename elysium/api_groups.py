"""مدیریت گروه‌های تلگرام از داخل سایت: لینک «افزودن به گروه»، فهرست، پیام صبحگاهی، زبان، قطع اتصال."""
from datetime import timedelta

from flask import Blueprint, g

from .api_common import body, ok
from .config import Config
from .db import get_db, run
from . import notify as nt, security as sec, util

bp = Blueprint("tg_groups", __name__, url_prefix="/api")


def _view(r, me_id):
    return {"chat_id": r["chat_id"], "title": r["title"] or "", "lang": r["lang"], "daily": bool(r["daily"]), "mine": r["linked_by"] == me_id, "since": r["created_at"]}


def _list():
    rows = get_db().execute("SELECT * FROM tg_groups WHERE space_id=? ORDER BY created_at", (g.user["space_id"],)).fetchall()
    return [_view(r, g.user["id"]) for r in rows]


@bp.get("/tg/groups")
@sec.in_space
def groups_list():
    return ok(groups=_list(), bot=Config.TELEGRAM_BOT_USERNAME, tg_linked=bool(g.user["tg_chat_id"]))


@bp.post("/tg/groups/code")
@sec.in_space
def groups_code():
    """لینک t.me/<bot>?startgroup=...: بعد از انتخاب گروه، ربات اضافه می‌شود و همان‌جا خودکار به فضا وصل می‌شود"""
    if not Config.TELEGRAM_BOT_USERNAME:
        return sec.err("bot_not_configured", 503)
    if not g.user["tg_chat_id"]:
        return sec.err("tg_not_linked", 409)             # بدون اتصال چت خصوصی، در گروه عضو شناخته نمی‌شود
    if not sec.hit(f"tggcode:{g.user['id']}", 10, 3600):
        return sec.err("rate_limited", 429)
    run("DELETE FROM tg_link_codes WHERE user_id=? OR expires_at<?", (g.user["id"], util.iso()))
    code = util.code(10)
    run("INSERT INTO tg_link_codes(code,user_id,expires_at) VALUES(?,?,?)", (code, g.user["id"], util.iso(util.now() + timedelta(minutes=30))))
    return ok(link=f"https://t.me/{Config.TELEGRAM_BOT_USERNAME}?startgroup=grp_{code}")


def _mine(chat_id):
    return get_db().execute("SELECT * FROM tg_groups WHERE chat_id=? AND space_id=?", (chat_id, g.user["space_id"])).fetchone()


@bp.patch("/tg/groups/<int(signed=True):chat_id>")
@sec.in_space
def group_patch(chat_id):
    if not _mine(chat_id):
        return sec.err("not_found", 404)
    d = body()
    if "daily" in d:
        run("UPDATE tg_groups SET daily=? WHERE chat_id=?", (1 if d["daily"] else 0, chat_id))
    if d.get("lang") in ("fa", "en"):
        run("UPDATE tg_groups SET lang=? WHERE chat_id=?", (d["lang"], chat_id))
    return ok(groups=_list())


@bp.delete("/tg/groups/<int(signed=True):chat_id>")
@sec.in_space
def group_unlink(chat_id):
    gr = _mine(chat_id)
    if not gr:
        return sec.err("not_found", 404)
    run("DELETE FROM tg_groups WHERE chat_id=?", (chat_id,))
    sec.audit("tg_group_unlinked", detail=str(chat_id))
    return ok(groups=_list())
