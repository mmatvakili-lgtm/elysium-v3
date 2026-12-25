import os
import hmac
import json
import logging
import re
import sqlite3
from datetime import timedelta

from flask import Blueprint, current_app, jsonify, request

from . import bot_cycle
from .config import Config
from .db import get_db
from . import ai, bot_group, bot_quick, files, jobs, notify as nt, security as sec, services, util
from .texts import tr, all_labels, CATS

bp = Blueprint("bot", __name__)
log = logging.getLogger("elysium.bot")

COMMANDS = {"/counters": "m_counters", "/memory": "m_memory", "/song": "m_songs", "/letter": "m_letter",
            "/date": "m_date", "/more": "m_more"}
EXTRA = {"/invite": "b_invite", "/echo": "b_echo", "/status": "b_status", "/lang": "b_lang", "/unlink": "b_unlink", "/reason": "b_reason"}
MENU_KEYS = ("m_counters", "m_memory", "m_songs", "m_letter", "m_date", "m_more")
DATE_RE = re.compile(r"(\d{2,4})[/.\-](\d{1,2})(?:[/.\-](\d{1,2}))?")


# ------------------------------------------------------------------ حالت گفتگو
STATE_TTL_SECS = 1800  # انقضای خودکار حالت‌های چندمرحله‌ای پس از ۳۰ دقیقه بی‌فعالیتی


def _ack(cq, text=None):
    """پاسخ سریع و ایزوله به کلیک دکمه شیشه‌ای تا پروکسی/شبکه جریان ربات را قفل نکند."""
    payload = {"callback_query_id": cq["id"]}
    if text:
        payload["text"] = text[:180]
    try:
        nt.tg("answerCallbackQuery", json=payload, timeout=1.5)
    except Exception:
        pass


def get_state(db, chat_id):
    r = db.execute("SELECT state,data,updated_at FROM bot_state WHERE chat_id=?", (chat_id,)).fetchone()
    if not r or r["state"] == "idle":
        return ("idle", {})
    dt = util.parse_iso(r["updated_at"])
    if dt and (util.now() - dt).total_seconds() > STATE_TTL_SECS:
        set_state(db, chat_id)
        return ("idle", {})
    try:
        return (r["state"], json.loads(r["data"] or "{}"))
    except (ValueError, TypeError):
        return (r["state"], {})


def set_state(db, chat_id, state="idle", data=None):
    db.execute("REPLACE INTO bot_state(chat_id,state,data,updated_at) VALUES(?,?,?,?)",
               (chat_id, state, json.dumps(data or {}, ensure_ascii=False), util.iso()))


def menu_markup(lang):
    t = lambda k: {"text": tr(lang, k)}
    return {"keyboard": [[t("m_counters"), t("m_memory")], [t("m_songs"), t("m_letter")], [t("m_date"), t("m_more")]],
            "resize_keyboard": True}


def cancel_markup(lang):
    return {"keyboard": [[{"text": tr(lang, "cancel")}]], "resize_keyboard": True}


def menu(user, text):
    nt.send_text(user["tg_chat_id"], text, menu_markup(user["lang"]))


def say(user, key, markup=None, **kw):
    nt.send_text(user["tg_chat_id"], tr(user["lang"], key, **kw), markup)


def space_of(db, user):
    return db.execute("SELECT * FROM spaces WHERE id=?", (user["space_id"],)).fetchone()


# ------------------------------------------------------------------ متن روزشمار
def _elapsed_text(lang, e):
    parts = []
    if e["years"]:
        parts.append(tr(lang, "u_y", n=e["years"]))
    if e["months"]:
        parts.append(tr(lang, "u_m", n=e["months"]))
    if e["days"]:
        parts.append(tr(lang, "u_d", n=e["days"]))
    return tr(lang, "and").join(parts) or tr(lang, "just_now")


def counters_text(db, user, sp):
    evs = services.sorted_events(db, sp, user["tz"])
    if not evs:
        return tr(user["lang"], "counters_empty")
    lines = [tr(user["lang"], "counters_title", space=sp["name"]), ""]
    for e in evs:
        title = f"{e['emoji']} {e['title']}" if e["emoji"] else e["title"]
        if e["today"]:
            if e["recurring"] and e["next"] and e["next"]["years"] > 0:
                lines.append(tr(user["lang"], "ev_anniv_today", title=title, years=e["next"]["years"]))
            else:
                lines.append(tr(user["lang"], "ev_today", title=title))
        elif e["next"]:
            lines.append(tr(user["lang"], "ev_left", title=title, days=e["next"]["days"]))
        elif e["elapsed"]:
            lines.append(tr(user["lang"], "ev_elapsed", title=title, text=_elapsed_text(user["lang"], e["elapsed"])))
        lines.append("")
    return "\n".join(lines).strip()


# ------------------------------------------------------------------ اتصال حساب
def do_link(db, chat_id, code, tg_user):
    row = db.execute("SELECT * FROM tg_link_codes WHERE code=? AND expires_at>?", (code.upper(), util.iso())).fetchone()
    if not row:
        nt.send_text(chat_id, tr("fa", "link_bad") + "\n\n" + tr("en", "link_bad"))
        return
    u = db.execute("SELECT * FROM users WHERE id=?", (row["user_id"],)).fetchone()
    other = db.execute("SELECT id FROM users WHERE tg_chat_id=? AND id!=?", (chat_id, u["id"])).fetchone()
    if other:
        nt.send_text(chat_id, tr(u["lang"], "link_taken"))
        return
    db.execute("UPDATE users SET tg_chat_id=? WHERE id=?", (chat_id, u["id"]))
    db.execute("DELETE FROM tg_link_codes WHERE user_id=?", (u["id"],))
    sec.audit("telegram_linked", u["id"])
    u = db.execute("SELECT * FROM users WHERE id=?", (u["id"],)).fetchone()
    set_state(db, chat_id)
    menu(u, tr(u["lang"], "link_ok", name=u["display_name"]))


# ------------------------------------------------------------------ ورودی اصلی
def handle_update(update):
    db = get_db()
    uid = update.get("update_id")
    if uid is not None:
        try:
            db.execute("INSERT INTO processed_updates(update_id,created_at) VALUES(?,?)", (uid, util.iso()))
        except sqlite3.IntegrityError:
            return
    if "my_chat_member" in update:
        return bot_group.on_membership(db, update["my_chat_member"])
    if "callback_query" in update:
        cq = update["callback_query"]
        if (cq.get("data") or "").startswith("ms:"):
            return bot_quick.on_callback(db, cq)
        if (cq.get("data") or "").startswith("cy:"):
            return bot_cycle.on_callback(db, cq)
        if (cq.get("data") or "").startswith("rm:"):
            return bot_quick.on_reminder_callback(db, cq)
        if (cq.get("message") or {}).get("chat", {}).get("type") in ("group", "supergroup") or (cq.get("data") or "").startswith(bot_group.CB_PREFIXES):
            return bot_group.on_callback(db, cq)            # دکمه‌های گروه و بازی‌ها
        return on_callback(db, cq)
    msg = update.get("message")
    if not msg:
        return
    ctype = msg.get("chat", {}).get("type")
    if ctype == "private":
        on_message(db, msg)
    elif ctype in ("group", "supergroup"):
        bot_group.on_group_message(db, msg)


def on_message(db, msg):
    chat_id = msg["chat"]["id"]
    text = (msg.get("text") or "").strip()
    if text.startswith("/start"):
        arg = text.split(" ", 1)[1].strip() if " " in text else ""
        if arg.startswith("link_"):
            return do_link(db, chat_id, arg[5:], msg.get("from", {}))
    if text in ("/off", "/on", "/status") and str(chat_id) == os.environ.get("ELYSIUM_ADMIN_TG_ID", "").strip():      # فقط مدیر: خاموش/روشن کردن سایت
        from . import maint
        errs = []
        if text != "/status":
            _, errs = maint.set_off(text == "/off")
        nt.send_text(chat_id, ("🔴 سایت خاموش است" if maint.is_on() else "🟢 سایت روشن است") + (" ⚠️ " + " ".join(errs) if errs else ""))
        return
    user = db.execute("SELECT * FROM users WHERE tg_chat_id=?", (chat_id,)).fetchone()
    if not user:
        nt.send_text(chat_id, tr("fa", "start_unlinked") + "\n\n" + tr("en", "start_unlinked"), nt.site_markup(tr("fa", "open_site") + " / " + tr("en", "open_site")))
        return
    if not user["space_id"]:
        return say(user, "no_space", nt.site_markup(tr(user["lang"], "open_site")))
    if any(k in msg for k in ("photo", "video", "video_note", "voice", "audio", "document")):
        set_state(db, chat_id)
        return on_media(db, user, msg)
    if not text:
        return
    state, data = get_state(db, chat_id)
    lang = user["lang"]
    low = text.split("@")[0].lower() if text.startswith("/") else None

    # --- فرمان‌ها و دکمه‌های منو همیشه جریان قبلی را لغو می‌کنند
    if text in all_labels("cancel") or low == "/cancel":
        set_state(db, chat_id)
        return menu(user, tr(lang, "back_menu"))
    action = None
    if low in ("/start", "/menu", "/help"):
        set_state(db, chat_id)
        return menu(user, tr(lang, "welcome", space=space_of(db, user)["name"]))
    if low and bot_cycle.on_private(db, msg, user):          # /period /cycle /mood
        set_state(db, chat_id)
        return
    if low and bot_quick.on_private(db, msg, user):
        set_state(db, chat_id) if low != "/duo" else None
        return
    if low and bot_group.on_private_fun(db, msg, user):          # /game /question /wyr /truth /dare /dateidea /love /match /dice /poll /ask /days /couple
        return
    if low in COMMANDS:
        action = COMMANDS[low]
    elif low in EXTRA:
        action = EXTRA[low]
    else:
        for k in MENU_KEYS:
            if text in all_labels(k):
                action = k
    if action:
        set_state(db, chat_id)
        return run_action(db, user, action)

    # --- جریان‌های چندمرحله‌ای
    if state == "letter_title":
        set_state(db, chat_id, "letter_body", {"title": util.clean(text, 120)})
        return say(user, "ask_letter_body", cancel_markup(lang), title=util.clean(text, 120))
    if state == "letter_body":
        set_state(db, chat_id, "letter_delivery", {"title": data.get("title", "—"), "body": util.clean(text, 20000, multiline=True)})
        kb = {"inline_keyboard": [[{"text": tr(lang, "d_now"), "callback_data": "ld:now"}],
                                  [{"text": tr(lang, "d_silent"), "callback_data": "ld:silent"}]]}
        return say(user, "ask_delivery", kb)
    if state == "duo":
        return bot_quick.duo_answer(db, user, text)
    if state == "date":
        return save_date(db, user, text)
    if state == "echo":
        return save_echo(db, user, text)
    if state == "song_title":
        title = util.clean(text, 100)
        db.execute("UPDATE songs SET title=? WHERE id=? AND space_id=?", (title, data.get("song_id"), user["space_id"]))
        set_state(db, chat_id)
        return menu(user, tr(lang, "song_saved", title=title))

    # --- گفتگوی آزاد (اگر روشن باشد)
    sp = space_of(db, user)
    if text.startswith("/"):
        return say(user, "unknown")
    if sp["ai_enabled"] and ai.available():
        return companion(db, user, sp, text)
    say(user, "unknown")


# ------------------------------------------------------------------ اکشن‌های منو
def run_action(db, user, action):
    lang, chat_id = user["lang"], user["tg_chat_id"]
    sp = space_of(db, user)
    if action == "m_counters":
        return menu(user, counters_text(db, user, sp))
    if action == "m_memory":
        return _send_random_memory(db, user, sp["id"])
    if action == "m_songs":
        kb = {"inline_keyboard": [[{"text": tr(lang, "song_random"), "callback_data": "song:rand"}],
                                  [{"text": tr(lang, "song_list"), "callback_data": "song:list"}]]}
        return say(user, "song_menu", kb)
    if action == "m_letter":
        set_state(db, chat_id, "letter_title")
        return say(user, "ask_letter_title", cancel_markup(lang))
    if action == "m_date":
        set_state(db, chat_id, "date")
        return say(user, "ask_date", cancel_markup(lang))
    if action == "m_more":
        b = lambda k, d: [{"text": tr(lang, k), "callback_data": d}]
        kb = {"inline_keyboard": [b("b_echo", "more:echo"), b("b_invite", "more:invite"), b("b_reason", "more:reason"), b("b_status", "more:status"),
                                  b("b_lang", "more:lang"), b("b_unlink", "more:unlink")]}
        return say(user, "more_menu", kb)
    if action == "b_invite":
        if len(services.members(db, sp["id"])) >= 2:
            return say(user, "invite_full")
        inv = services.active_invite(db, sp["id"]) or services.new_invite(db, sp["id"], user["id"])
        return say(user, "invite_info", code=inv["code"], link=f"{Config.BASE_URL}/#/join/{inv['code']}")
    if action == "b_echo":
        set_state(db, chat_id, "echo")
        return say(user, "ask_echo", cancel_markup(lang))
    if action == "b_reason":
        r, _ = services.reveal_today(db, user)
        if not r:
            return say(user, "reason_none")
        return say(user, "reason_yours", emoji=r["emoji"] or "💗", title=r["title"], body=r["body"] or "")
    if action == "b_status":
        un = services.counts_unread(db, user)
        return say(user, "status", space=sp["name"], streak=sp["streak"], best=sp["best_streak"], keys=sp["keys"], unread=un["letters"])
    if action == "b_lang":
        kb = {"inline_keyboard": [[{"text": "فارسی", "callback_data": "lang:fa"}, {"text": "English", "callback_data": "lang:en"}]]}
        return say(user, "lang_pick", kb)
    if action == "b_unlink":
        kb = {"inline_keyboard": [[{"text": tr(lang, "yes"), "callback_data": "unlink:yes"}, {"text": tr(lang, "no"), "callback_data": "unlink:no"}]]}
        return say(user, "unlink_confirm", kb)


# ------------------------------------------------------------------ ذخیره‌ها
def save_date(db, user, text):
    sp = space_of(db, user)
    m = DATE_RE.search(text)
    lang = user["lang"]
    if not m:
        return say(user, "date_bad")
    a, b, c = m.group(1), int(m.group(2)), m.group(3)
    title = util.clean(text.replace(m.group(0), ""), 80) or ("Untitled" if lang == "en" else "رویداد بدون عنوان")
    cal = sp["calendar"]
    try:
        if c is not None:                                  # سال-ماه-روز یا روز/ماه/سال
            x, y, z = int(a), b, int(c)
            yy, mm, dd = (x, y, z) if len(a) == 4 or x > 31 else (z, y, x)
            d = util.from_cal(yy, mm, dd, cal)
            rec = 1
        else:                                              # ماه/روز → سالانه
            mm, dd = int(a), b
            yy = util.to_cal(util.local_today(user["tz"]), cal)[0]
            d = util.from_cal(yy, mm, min(dd, util.days_in_month(cal, yy, mm)), cal)
            rec = 2
    except (ValueError, OverflowError):
        return say(user, "date_bad")
    db.execute("INSERT INTO events(space_id,title,date,recurring,created_by,created_at) VALUES(?,?,?,?,?,?)",
               (sp["id"], title, d.isoformat(), rec, user["id"], util.iso()))
    set_state(db, user["tg_chat_id"])
    menu(user, tr(lang, "date_saved", title=title, date=m.group(0)))


def save_echo(db, user, text):
    clean = util.clean(text, 600, multiline=True)
    db.execute("INSERT INTO echoes(space_id,sender_id,kind,body,created_at) VALUES(?,?,?,?,?)",
               (user["space_id"], user["id"], "text", clean, util.iso()))
    p = sec.partner_of(user)
    if p:
        nt.notify(p, "n_echo", name=user["display_name"], text=clean[:300])
    set_state(db, user["tg_chat_id"])
    menu(user, tr(user["lang"], "echo_sent"))


def finalize_letter(db, user, delivery):
    chat_id = user["tg_chat_id"]
    state, data = get_state(db, chat_id)
    if state != "letter_delivery":
        return
    db.execute("INSERT INTO letters(space_id,author_id,title,body,created_at,notified,unlock_notified) VALUES(?,?,?,?,?,1,1)",
               (user["space_id"], user["id"], data["title"], data["body"], util.iso()))
    p = sec.partner_of(user)
    if p and delivery == "now":
        nt.notify(p, "n_letter", name=user["display_name"], title=data["title"])
    set_state(db, chat_id)
    menu(user, tr(user["lang"], "letter_saved") + (" " + tr(user["lang"], "letter_notified") if p and delivery == "now" else ""))


# ------------------------------------------------------------------ دریافت رسانه
def on_media(db, user, msg):
    lang, chat_id, sid = user["lang"], user["tg_chat_id"], user["space_id"]
    fid, as_song = None, False
    if msg.get("photo"):
        fid = msg["photo"][-1]["file_id"]
    elif msg.get("video"):
        fid = msg["video"]["file_id"]
    elif msg.get("video_note"):
        fid = msg["video_note"]["file_id"]
    elif msg.get("voice"):
        fid = msg["voice"]["file_id"]
    elif msg.get("audio"):
        fid, as_song = msg["audio"]["file_id"], True
    elif msg.get("document"):
        mt = (msg["document"].get("mime_type") or "")
        if mt.startswith(("image/", "video/")):
            fid = msg["document"]["file_id"]
        elif mt.startswith("audio/"):
            fid, as_song = msg["document"]["file_id"], True
    if not fid:
        return say(user, "bad_file")
    data = nt.download_file(fid, 20 * 1024 * 1024)
    if data == b"TOOBIG":
        return say(user, "too_big")
    if not data:
        return say(user, "save_failed")
    try:
        if as_song:
            r = files.save_bytes(sid, data, {"audio"})
            meta = msg.get("audio") or {}
            title = util.clean(meta.get("title") or (meta.get("file_name") or "").rsplit(".", 1)[0], 100) or "—"
            sidx = db.execute("INSERT INTO songs(space_id,uploader_id,title,artist,file,mime,size,created_at) VALUES(?,?,?,?,?,?,?,?)",
                              (sid, user["id"], title, util.clean(meta.get("performer"), 80), r["file"], r["mime"], r["size"], util.iso())).lastrowid
            set_state(db, chat_id, "song_title", {"song_id": sidx})
            return say(user, "ask_song_title", cancel_markup(lang))
        r = files.save_bytes(sid, data, {"photo", "video", "audio"})
    except files.UploadError as e:
        return say(user, e.code if e.code in ("too_big", "storage_full") else "bad_file")
    mid = db.execute("""INSERT INTO memories(space_id,author_id,kind,file,thumb,mime,size,category,story,created_at)
                        VALUES(?,?,?,?,?,?,?,?,?,?)""",
                     (sid, user["id"], r["kind"], r["file"], r["thumb"], r["mime"], r["size"], "daily",
                      util.clean(msg.get("caption"), 2000, multiline=True), util.iso())).lastrowid
    rows = [[{"text": tr(lang, f"cat_{c}"), "callback_data": f"cat:{mid}:{c}"} for c in CATS[:2]],
            [{"text": tr(lang, f"cat_{c}"), "callback_data": f"cat:{mid}:{c}"} for c in CATS[2:]]]
    say(user, "ask_category", {"inline_keyboard": rows})
    p = sec.partner_of(user)
    if p:
        nt.notify(p, "n_memory", name=user["display_name"])


def _send_random_memory(db, user, sid, exclude_id=None):
    chat_id, lang = user["tg_chat_id"], user["lang"]
    if exclude_id is not None:
        m = db.execute("SELECT * FROM memories WHERE space_id=? AND id!=? ORDER BY RANDOM() LIMIT 1", (sid, exclude_id)).fetchone()
    else:
        m = None
    if not m:
        m = db.execute("SELECT * FROM memories WHERE space_id=? ORDER BY RANDOM() LIMIT 1", (sid,)).fetchone()
    if not m:
        return say(user, "memory_empty")
    p = files.abs_path(sid, m["file"])
    cap = " ".join(x for x in (m["story"], m["memory_date"]) if x)
    if p:
        nt.send_file(chat_id, m["kind"] if m["kind"] in ("photo", "video") else "audio", p, cap)
        btn = "🔁 یکی دیگه" if lang == "fa" else "🔁 Another"
        nt.send_text(chat_id, "✨", {"inline_keyboard": [[{"text": btn, "callback_data": f"mem:rand:{m['id']}"}]]})


def _song_list_markup(db, sid, lang, page=0, per_page=8):
    total = db.execute("SELECT COUNT(*) c FROM songs WHERE space_id=?", (sid,)).fetchone()["c"]
    if not total:
        return None, 0, 0
    pages = max(1, (total + per_page - 1) // per_page)
    page = max(0, min(page, pages - 1))
    rows = db.execute("SELECT id,title FROM songs WHERE space_id=? ORDER BY id DESC LIMIT ? OFFSET ?",
                      (sid, per_page, page * per_page)).fetchall()
    kb = [[{"text": f"🎵 {r['title'][:45]}", "callback_data": f"song:{r['id']}"}] for r in rows]
    nav = []
    if page > 0:
        nav.append({"text": "◀️ قبلی" if lang == "fa" else "◀️ Prev", "callback_data": f"song:list:{page - 1}"})
    if page < pages - 1:
        nav.append({"text": "بعدی ▶️" if lang == "fa" else "Next ▶️", "callback_data": f"song:list:{page + 1}"})
    if nav:
        kb.append(nav)
    kb.append([{"text": tr(lang, "song_random"), "callback_data": "song:rand"}])
    return {"inline_keyboard": kb}, page + 1, pages


# ------------------------------------------------------------------ دکمه‌های شیشه‌ای
def on_callback(db, cq):
    msg = cq.get("message") or {}
    chat_id = (msg.get("chat") or {}).get("id")
    mid = msg.get("message_id")
    _ack(cq)
    if not chat_id:
        return
    user = db.execute("SELECT * FROM users WHERE tg_chat_id=?", (chat_id,)).fetchone()
    if not user or not user["space_id"]:
        return
    lang, sid = user["lang"], user["space_id"]
    parts = (cq.get("data") or "").split(":")
    kind = parts[0]
    drop = lambda: nt.tg("deleteMessage", json={"chat_id": chat_id, "message_id": mid})

    if kind == "cat" and len(parts) == 3 and parts[2] in CATS and parts[1].isdigit():
        db.execute("UPDATE memories SET category=? WHERE id=? AND space_id=?", (parts[2], int(parts[1]), sid))
        drop()
        menu(user, tr(lang, "mem_saved", cat=tr(lang, f"cat_{parts[2]}")))
    elif kind == "mem" and len(parts) >= 2 and parts[1] == "rand":
        drop()
        ex = int(parts[2]) if len(parts) >= 3 and parts[2].isdigit() else None
        _send_random_memory(db, user, sid, exclude_id=ex)
    elif kind == "song" and len(parts) >= 2:
        if parts[1] == "list":
            page = int(parts[2]) if len(parts) >= 3 and parts[2].isdigit() else 0
            kb, cur_p, total_p = _song_list_markup(db, sid, lang, page)
            if not kb:
                drop()
                return say(user, "song_empty")
            hdr = f"{tr(lang, 'song_list')} ({cur_p}/{total_p})" if total_p > 1 else tr(lang, "song_list")
            res = nt.tg("editMessageText", json={"chat_id": chat_id, "message_id": mid, "text": hdr, "reply_markup": kb})
            if not res.get("ok"):
                drop()
                nt.send_text(chat_id, hdr, kb)
            return
        drop()
        if parts[1] == "rand":
            s = db.execute("SELECT * FROM songs WHERE space_id=? ORDER BY RANDOM() LIMIT 1", (sid,)).fetchone()
        elif parts[1].isdigit():
            s = db.execute("SELECT * FROM songs WHERE space_id=? AND id=?", (sid, int(parts[1]))).fetchone()
        else:
            s = None
        if not s:
            return say(user, "song_empty")
        p = files.abs_path(sid, s["file"])
        if p:
            nt.send_file(chat_id, "audio", p, f"🎧 {s['title']}")
    elif kind == "ld":
        drop()
        finalize_letter(db, user, parts[1])
    elif kind == "more":
        drop()
        run_action(db, user, {"echo": "b_echo", "invite": "b_invite", "reason": "b_reason", "status": "b_status", "lang": "b_lang", "unlink": "b_unlink"}.get(parts[1], "m_more"))
    elif kind == "lang" and parts[1] in ("fa", "en"):
        db.execute("UPDATE users SET lang=? WHERE id=?", (parts[1], user["id"]))
        drop()
        user = db.execute("SELECT * FROM users WHERE id=?", (user["id"],)).fetchone()
        menu(user, tr(parts[1], "lang_set"))
    elif kind == "unlink":
        drop()
        if parts[1] == "yes":
            db.execute("UPDATE users SET tg_chat_id=NULL WHERE id=?", (user["id"],))
            nt.send_text(chat_id, tr(lang, "unlinked"), {"remove_keyboard": True})
        else:
            menu(user, tr(lang, "canceled"))


# ------------------------------------------------------------------ همدم هوشمند
def companion(db, user, sp, text):
    hist = [(r["role"], r["text"]) for r in reversed(db.execute(
        "SELECT role,text FROM ai_history WHERE user_id=? ORDER BY id DESC LIMIT 6", (user["id"],)).fetchall())]
    out, alert = ai.reply(user, sp, text, counters_text(db, user, sp), hist)
    if out is None:
        return say(user, ai.err_code())
    for role, t in (("user", text[:1500]), ("model", out[:1500])):
        db.execute("INSERT INTO ai_history(user_id,role,text,created_at) VALUES(?,?,?,?)", (user["id"], role, t, util.iso()))
    nt.send_text(user["tg_chat_id"], out or tr(user["lang"], "ai_fail"))
    if alert and user["mood_alerts"]:        # فقط با رضایت صریح کاربر و بدون ارسال متن او
        p = sec.partner_of(user)
        if p:
            nt.notify(p, "n_mood", name=user["display_name"])


# ------------------------------------------------------------------ مسیرهای HTTP
@bp.post("/hooks/telegram")
def webhook():
    if not Config.TELEGRAM_WEBHOOK_SECRET or not hmac.compare_digest(
            request.headers.get("X-Telegram-Bot-Api-Secret-Token", ""), Config.TELEGRAM_WEBHOOK_SECRET):
        return jsonify({"error": "forbidden"}), 403
    update = request.get_json(silent=True) or {}
    if nt.enabled() and Config.TG_ASYNC:       # در حالت واقعی: فوراً ۲۰۰؛ کار در رشته‌ی پس‌زمینه (وگرنه تک‌رشته‌ی سرور قفل می‌شود)
        from . import tgq
        tgq.submit(current_app._get_current_object(), update)
        return jsonify({"ok": True})
    try:
        handle_update(update)
    except Exception:
        log.exception("update failed")       # همیشه 200 تا تلگرام دوباره‌فرستی نکند
    return jsonify({"ok": True})


@bp.route("/hooks/cron", methods=["GET", "POST"])
def cron():
    key = request.headers.get("X-Cron-Secret") or request.args.get("key", "")
    if not Config.CRON_SECRET or not hmac.compare_digest(key, Config.CRON_SECRET):
        return jsonify({"error": "forbidden"}), 403
    if nt.enabled() and Config.TG_ASYNC and request.args.get("sync") != "1":
        from . import tgq
        started = tgq.run_cron_async(current_app._get_current_object())
        return jsonify({"ok": True, "started": started, "running": not started})
    return jsonify({"ok": True, **jobs.run_all(get_db())})


@bp.get("/hooks/health")
def health():
    """برای سرویس‌های پایش: ۲۰۰ سالم، ۵۰۳ مشکل (کرون قدیمی، دیتابیس، بکاپ، دیسک)"""
    key = request.headers.get("X-Cron-Secret") or request.args.get("key", "")
    if not Config.CRON_SECRET or not hmac.compare_digest(key, Config.CRON_SECRET):
        return jsonify({"error": "forbidden"}), 403
    from . import ops
    r = ops.health(get_db())
    return jsonify(r), 200 if r["ok"] else 503
