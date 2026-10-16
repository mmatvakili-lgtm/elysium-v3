"""چت‌باکس هوشمند داخل سایت: راهنمای سایت، کمک در نوشتن و گپ/ایده.

بدون دیتابیس: تاریخچه‌ی گفتگو فقط در مرورگر کاربر می‌ماند و با هر پیام (حداکثر چند پیام آخر) فرستاده می‌شود.
رویدادهای فضا فقط وقتی به مدل داده می‌شوند که فضا «همدم هوشمند» را در تنظیمات روشن کرده باشد.
"""
from flask import Blueprint, g

from .api_common import body, ok
from .db import get_db
from . import ai, security as sec, util
from .notify import notify

bp = Blueprint("ai_chat", __name__, url_prefix="/api")
MAX_TEXT, MAX_TURNS = 1500, 10


def _history(raw):
    out = []
    for it in (raw if isinstance(raw, list) else [])[-MAX_TURNS:]:
        if isinstance(it, dict) and it.get("role") in ("user", "model") and isinstance(it.get("text"), str) and it["text"].strip():
            out.append((it["role"], it["text"][:MAX_TEXT]))
    while out and out[0][0] != "user":          # Gemini گفتگو را باید با پیام کاربر شروع کند
        out.pop(0)
    return out


@bp.post("/ai/chat")
@sec.in_space
def chat():
    if not ai.available():
        return sec.err("ai_unavailable", 503)
    uid = g.user["id"]
    if not sec.hit(f"aichat:{uid}", 40, 3600):
        return sec.err("rate_limited", 429)
    d = body()
    text = util.clean(d.get("text"), MAX_TEXT, multiline=True)
    if not text:
        return sec.err("empty")
    db = get_db()
    sp = db.execute("SELECT * FROM spaces WHERE id=?", (g.user["space_id"],)).fetchone()
    events = ""
    if sp["ai_enabled"]:
        from .bot import counters_text          # import دیرهنگام: bot خودش ai را import می‌کند
        events = counters_text(db, g.user, sp)
    out, alert = ai.site_reply(g.user, sp, text, _history(d.get("history")), events)
    if out is None:
        return sec.err("ai_fail", 502)
    if alert and g.user["mood_alerts"]:         # فقط با رضایت صریح کاربر و بدون ارسال متن او
        p = sec.partner_of(g.user)
        if p:
            notify(p, "n_mood", name=g.user["display_name"])
    return ok(reply=out)
