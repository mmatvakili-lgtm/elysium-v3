#!/usr/bin/env python3
"""انتقال داده‌های نسخه‌ی قدیمی (elysium.db با web_users/letters/…) به یک فضای جدید.

پیش‌نیاز: هر دو نفر روی سایت جدید ثبت‌نام کرده‌اند و در یک فضا هستند.
رمزهای قدیمی (متن ساده) عمداً منتقل نمی‌شوند.

  python tools/migrate_legacy.py --old /path/elysium.db --admin matin --partner moti
        [--old-uploads /path/uploads] [--old-data /path/data.json] [--download-media]
        [--admin-chat-id 12345] [--partner-chat-id 67890] [--dry-run]
"""
import argparse
import base64
import re
import sqlite3
import sys
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from elysium import create_app, files, notify, security, util          # noqa: E402
from elysium.config import Config                                      # noqa: E402
from elysium.db import connect                                         # noqa: E402

TEHRAN = ZoneInfo("Asia/Tehran")


def tehran_local_to_utc(s):
    if not s:
        return None
    for fmt in ("%Y-%m-%dT%H:%M", "%Y-%m-%dT%H:%M:%S", "%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M"):
        try:
            return util.iso(datetime.strptime(s, fmt).replace(tzinfo=TEHRAN))
        except ValueError:
            pass
    return None


def utc_naive(s):
    """CURRENT_TIMESTAMP در SQLite به UTC است"""
    try:
        return util.iso(datetime.strptime(s[:19], "%Y-%m-%d %H:%M:%S").replace(tzinfo=util.UTC))
    except (ValueError, TypeError):
        return util.iso()


def category(c):
    c = (c or "")
    return ("love" if "عاشق" in c or "love" in c.lower() else "funny" if "خنده" in c or "fun" in c.lower()
            else "miss" if "دلتنگ" in c or "miss" in c.lower() else "daily")


def parse_event(date_str):
    parts = [p for p in re.split(r"[/.\-]", str(date_str).strip()) if p.strip().isdigit()]
    try:
        if len(parts) >= 3:
            y, m, d = (int(parts[0]), int(parts[1]), int(parts[2]))
            if y < 100:
                y += 1400
            return util.j2g(y, m, d), 1
        if len(parts) == 2:
            m, d = int(parts[0]), int(parts[1])
            jy = util.g2j(*util.local_today("Asia/Tehran").timetuple()[:3])[0]
            return util.j2g(jy, m, d), 2
    except (ValueError, OverflowError):
        pass
    return None, 0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--old", required=True); ap.add_argument("--admin", required=True, help="نام کاربری جدیدِ صاحب نقش admin")
    ap.add_argument("--partner", required=True, help="نام کاربری جدیدِ صاحب نقش user")
    ap.add_argument("--old-uploads", help="پوشه‌ی uploads قدیمی (فایل نقاشی/ویدیوی بوم و پیام‌های صوتی پژواک)")
    ap.add_argument("--admin-chat-id", type=int, help="chat_id تلگرام صاحب نقش admin؛ برای نسبت‌دادن درست نویسنده‌ی خاطره/آهنگ و وصل‌کردن خودکار ربات")
    ap.add_argument("--partner-chat-id", type=int, help="chat_id تلگرام نفر دوم؛ ربات بدون اتصال دوباره برایش کار می‌کند")
    ap.add_argument("--old-data", help="فایل data.json قدیمی (فهرست «دلیل‌های روزانه» و شمارنده‌ی ارسال‌شده‌ها)")
    ap.add_argument("--download-media", action="store_true", help="دانلود خاطرات/آهنگ‌ها از تلگرام (به TELEGRAM_TOKEN همان ربات قبلی نیاز دارد)")
    ap.add_argument("--only-media", action="store_true", help="فقط خاطرات و آهنگ‌ها را از تلگرام بگیر (بدون تکرار بقیه‌ی داده‌ها)")
    ap.add_argument("--dry-run", action="store_true")
    a = ap.parse_args()
    create_app()
    new = connect()
    old = sqlite3.connect(f"file:{a.old}?mode=ro", uri=True); old.row_factory = sqlite3.Row
    ua = new.execute("SELECT * FROM users WHERE username=?", (a.admin.lower(),)).fetchone()
    ub = new.execute("SELECT * FROM users WHERE username=?", (a.partner.lower(),)).fetchone()
    if not ua or not ub or not ua["space_id"] or ua["space_id"] != ub["space_id"]:
        sys.exit("هر دو کاربر باید در سایت جدید ثبت‌نام کرده و در یک فضا باشند.")
    sid = ua["space_id"]
    who = lambda role: ua["id"] if role == "admin" else ub["id"]
    stats = {k: 0 for k in ("reasons", "bot_links", "profiles", "events", "letters", "vault", "echoes", "voices", "doodles", "memories", "songs", "skipped")}
    uploads = Path(a.old_uploads) if a.old_uploads else None
    old_roles = {r["username"]: r["role"] for r in old.execute("SELECT username,role FROM web_users")}
    new.execute("BEGIN")
    try:
        if not a.only_media:      # --only-media: فقط خاطرات/آهنگ‌ها (بعد از اجرای قبلی که دانلود تلگرام خطا داد)
            # پروفایل‌ها (نام نمایشی و عکس). رمزهای قدیمی عمداً منتقل نمی‌شوند.
            for r in old.execute("SELECT role,display_name,avatar FROM web_users"):
                u = ua if r["role"] == "admin" else ub
                if r["display_name"]:
                    new.execute("UPDATE users SET display_name=? WHERE id=?", (util.clean(r["display_name"], 40), u["id"]))
                if r["avatar"] and files.Image is not None:
                    try:
                        raw = base64.b64decode(r["avatar"].split(",", 1)[-1])
                        new.execute("UPDATE users SET avatar=? WHERE id=?", (files.avatar_from_bytes(raw), u["id"]))
                    except Exception:        # noqa: BLE001
                        stats["skipped"] += 1
                stats["profiles"] += 1
            # ربات: اتصال خودکار chat_id های قدیمی (نیاز به لینک‌کردن دستی نیست)
            for user, cid in ((ua, a.admin_chat_id), (ub, a.partner_chat_id)):
                if cid and not new.execute("SELECT 1 FROM users WHERE tg_chat_id=? AND id!=?", (cid, user["id"])).fetchone():
                    new.execute("UPDATE users SET tg_chat_id=? WHERE id=?", (cid, user["id"])); stats["bot_links"] += 1
            # «دلیل‌های روزانه» از data.json: نویسنده admin؛ آن‌هایی که قبلاً فرستاده شده‌اند «نمایش‌داده‌شده» علامت می‌خورند
            if a.old_data and Path(a.old_data).is_file():
                import json
                blob = json.loads(Path(a.old_data).read_text(encoding="utf-8"))
                sent = int(blob.get("current_reason_index", 0))
                from datetime import timedelta as _td
                for i, rs in enumerate(blob.get("reasons", [])):
                    title = util.clean(rs.get("title"), 120)
                    if not title:
                        continue
                    shown = util.iso(util.now() - _td(days=3, seconds=sent - i)) if i < sent else None
                    new.execute("INSERT INTO reasons(space_id,author_id,emoji,title,body,created_at,revealed_at) VALUES(?,?,?,?,?,?,?)",
                                (sid, ua["id"], util.clean(rs.get("emoji"), 8) or "💗", title, util.clean(rs.get("text"), 1500, True), util.iso(), shown))
                    stats["reasons"] += 1
            for r in old.execute("SELECT title,date_str FROM events"):
                d, kind = parse_event(r["date_str"])
                if not d:
                    stats["skipped"] += 1; continue
                iso = f"{d[0]:04d}-{d[1]:02d}-{d[2]:02d}"
                if new.execute("SELECT 1 FROM events WHERE space_id=? AND title=? AND date=?", (sid, r["title"], iso)).fetchone():
                    continue
                new.execute("INSERT INTO events(space_id,title,date,recurring,created_by,created_at) VALUES(?,?,?,?,?,?)", (sid, r["title"], iso, kind, ua["id"], util.iso()))
                stats["events"] += 1
            cols = {c["name"] for c in old.execute("PRAGMA table_info(letters)")}
            for r in old.execute("SELECT * FROM letters ORDER BY id"):
                g = lambda k: r[k] if k in cols else None
                unlock = tehran_local_to_utc(g("unlock_date")); sched = tehran_local_to_utc(g("scheduled_time"))
                notified = 1 if (not sched or util.parse_iso(sched) <= util.now()) else 0
                new.execute("""INSERT INTO letters(space_id,author_id,title,body,created_at,edited_at,unlock_at,notify_at,notified,unlock_notified,read_at)
                               VALUES(?,?,?,?,?,?,?,?,?,1,?)""",
                            (sid, who(r["created_by"]), r["title"] or "—", r["content"] or "", utc_naive(g("timestamp")), tehran_local_to_utc(g("edited_at")) if g("edited_at") else None,
                             unlock, sched, notified, tehran_local_to_utc(g("read_at")) if g("read_at") else None))
                stats["letters"] += 1
            for r in old.execute("SELECT question,answer,secret_content FROM vault"):
                if r["question"] and r["answer"] and r["secret_content"]:
                    new.execute("INSERT INTO vault_items(space_id,author_id,question,answer_hash,secret,created_at) VALUES(?,?,?,?,?,?)",
                                (sid, ua["id"], r["question"], security.hash_password(util.norm_answer(r["answer"])), r["secret_content"], util.iso()))
                    stats["vault"] += 1
            for r in old.execute("SELECT type,content,created_at FROM echoes"):
                if r["type"] == "text" and r["content"]:
                    new.execute("INSERT INTO echoes(space_id,sender_id,kind,body,created_at,read_at) VALUES(?,?,?,?,?,?)",
                                (sid, ub["id"], "text", util.clean(r["content"], 600, True), utc_naive(r["created_at"]), util.iso()))
                    stats["echoes"] += 1
                elif r["type"] == "voice" and uploads and (uploads / str(r["content"])).is_file():
                    try:
                        f = files.save_bytes(sid, (uploads / r["content"]).read_bytes(), {"audio"})
                        new.execute("INSERT INTO echoes(space_id,sender_id,kind,file,mime,created_at,read_at) VALUES(?,?,?,?,?,?,?)",
                                    (sid, ub["id"], "voice", f["file"], f["mime"], utc_naive(r["created_at"]), util.iso()))
                        stats["voices"] += 1
                    except files.UploadError:
                        stats["skipped"] += 1
            if uploads and "doodles" in {t["name"] for t in old.execute("SELECT name FROM sqlite_master WHERE type='table'")}:
                for r in old.execute("SELECT * FROM doodles ORDER BY id"):
                    p = uploads / str(r["filename"])
                    if not p.is_file():
                        stats["skipped"] += 1; continue
                    try:
                        f = files.save_bytes(sid, p.read_bytes(), {"photo", "video"})
                    except files.UploadError:
                        stats["skipped"] += 1; continue
                    kind = "drawing" if r["kind"] == "drawing" else ("video" if f["kind"] == "video" else "image")
                    sender = ua["id"] if old_roles.get(r["sender"]) == "admin" else ub["id"]
                    new.execute("INSERT INTO doodles(space_id,sender_id,file,caption,created_at,seen_at,kind) VALUES(?,?,?,?,?,?,?)",
                                (sid, sender, f["file"], r["caption"] or None, tehran_local_to_utc((r["created_at"] or "")[:19].replace(" ", "T")) or util.iso(),
                                 util.iso() if r["seen_at"] else None, kind))
                    stats["doodles"] += 1
        if a.download_media or a.only_media:
            if not notify.enabled():
                sys.exit("برای --download-media مقدار TELEGRAM_TOKEN (ربات قبلی) را در .env بگذار.")
            mcols = {c["name"] for c in old.execute("PRAGMA table_info(memories)")}
            for r in old.execute("SELECT * FROM memories ORDER BY id"):
                data = notify.download_file(r["file_id"], 20 * 1024 * 1024)
                if not data or data == b"TOOBIG":
                    stats["skipped"] += 1; continue
                try:
                    f = files.save_bytes(sid, data, {"photo", "video", "audio"})
                except files.UploadError:
                    stats["skipped"] += 1; continue
                md = (r["memory_date"] if "memory_date" in mcols else None) or None
                by = ua["id"] if (not a.admin_chat_id or r["added_by"] in (None, a.admin_chat_id)) else ub["id"]
                new.execute("INSERT INTO memories(space_id,author_id,kind,file,thumb,mime,size,category,story,memory_date,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                            (sid, by, f["kind"], f["file"], f["thumb"], f["mime"], f["size"], category(r["category"]),
                             (r["description"] if "description" in mcols else None), md if md and util.parse_date(md) else None, util.iso()))
                stats["memories"] += 1
            for r in old.execute("SELECT * FROM songs ORDER BY id"):
                data = notify.download_file(r["file_id"], 20 * 1024 * 1024)
                if not data or data == b"TOOBIG":
                    stats["skipped"] += 1; continue
                try:
                    f = files.save_bytes(sid, data, {"audio"})
                except files.UploadError:
                    stats["skipped"] += 1; continue
                by = ua["id"] if (not a.admin_chat_id or r["added_by"] in (None, a.admin_chat_id)) else ub["id"]
                new.execute("INSERT INTO songs(space_id,uploader_id,title,file,mime,size,created_at) VALUES(?,?,?,?,?,?,?)",
                            (sid, by, r["title"] or "—", f["file"], f["mime"], f["size"], util.iso()))
                stats["songs"] += 1
        new.execute("ROLLBACK" if a.dry_run else "COMMIT")
    except Exception:
        new.execute("ROLLBACK"); raise
    print(("[dry-run] " if a.dry_run else "") + "منتقل شد:", stats)


if __name__ == "__main__":
    main()
