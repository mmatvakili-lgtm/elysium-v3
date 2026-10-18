#!/usr/bin/env python3
"""Elysium management tool:  python manage.py <command>

  init          create .env with random secrets (if missing)          [--force to overwrite]
  check         self-diagnostics before running / publishing
  prepublish    full pre-GitHub check: diagnostics + tests + secret scan
  run           run the local server on http://localhost:5000         [--open to open the browser]
  secret        print a random secret
  set-webhook   register the Telegram webhook (+ bot commands)
  jobs          run scheduled jobs once
  backup        make a database backup now (data/backups, last 7 kept)
  health        print the health report
  poll          run the bot with long-polling (local development)
  users         list users
"""
import re
import secrets
import sys
from pathlib import Path

for _s in (sys.stdout, sys.stderr):          # ویندوز: جلوگیری از UnicodeEncodeError
    try:
        _s.reconfigure(errors="replace")
    except Exception:
        pass

ROOT = Path(__file__).resolve().parent


def cmd_init(force=False):
    env = ROOT / ".env"
    if env.exists() and not force:
        txt = env.read_text(encoding="utf-8")
        m = re.search(r"^ELYSIUM_SECRET=(.*)$", txt, re.M)
        if m and len(m.group(1).split("#")[0].strip()) >= 32:
            print(".env already exists and has a secret; leaving it untouched."); return
    tpl = (ROOT / ".env.example").read_text(encoding="utf-8")
    tok = lambda: secrets.token_urlsafe(36)
    for key in ("ELYSIUM_SECRET", "TELEGRAM_WEBHOOK_SECRET", "ELYSIUM_CRON_SECRET"):
        tpl = re.sub(rf"^{key}=.*$", f"{key}={tok()}", tpl, flags=re.M)
    env.write_text(tpl, encoding="utf-8")
    print(".env created with random secrets. Put your Telegram token inside it if you use the bot.")


def main():
    cmd = sys.argv[1] if len(sys.argv) > 1 else "help"
    if cmd == "secret":
        print(secrets.token_urlsafe(48)); return
    if cmd == "init":
        return cmd_init("--force" in sys.argv)
    if cmd == "run" and not (ROOT / ".env").exists():
        cmd_init()
    sys.path.insert(0, str(ROOT))
    if cmd == "check":
        from elysium import selfcheck
        sys.exit(1 if selfcheck.run()[0] else 0)
    if cmd == "prepublish":
        import subprocess
        from elysium import selfcheck
        print("1) Self-diagnostics"); fails = selfcheck.run()[0]
        print("\n2) Backend tests")
        t = subprocess.run([sys.executable, "-W", "ignore", str(ROOT / "tests" / "test_api.py")], capture_output=True, text=True)
        print((t.stderr.strip().splitlines() or ["?"])[-1]); fails += t.returncode != 0
        print("\n3) Secret scan of files that would be published")
        leaks = selfcheck.scan_secrets()
        for path, what in leaks:
            print(f" [FAIL] {path}: {what}")
        if not leaks:
            print(" [OK]   no tokens/keys found; .env and data/ are git-ignored")
        ok = not fails and not leaks
        print("\n" + ("READY TO PUBLISH." if ok else "NOT READY: fix the items marked [FAIL] above."))
        sys.exit(0 if ok else 1)
    if cmd not in ("run", "set-webhook", "jobs", "poll", "users", "backup", "health"):
        print(__doc__); return
    from elysium import create_app
    from elysium.config import Config
    from elysium import notify as nt, jobs
    try:
        app = create_app()
    except RuntimeError as e:
        sys.exit(f"[FAIL] {e}")
    if cmd == "run":
        url = "http://localhost:5000"
        print(f"Elysium is running on {url}   (press Ctrl+C to stop)")
        if "--open" in sys.argv:
            import threading, webbrowser
            threading.Timer(1.2, lambda: webbrowser.open(url)).start()
        app.run(host="127.0.0.1", port=5000, debug=False, threaded=True)
    elif cmd == "set-webhook":
        r = nt.tg("setWebhook", json={"url": Config.BASE_URL + "/hooks/telegram", "secret_token": Config.TELEGRAM_WEBHOOK_SECRET,
                                      "allowed_updates": ["message", "callback_query", "my_chat_member"], "drop_pending_updates": True})
        print("webhook:", "OK" if r.get("ok") else "FAILED " + str(r.get("description", "")))
        for lang, cmds in (("fa", [("menu", "منوی اصلی"), ("counters", "روزشمار"), ("echo", "پژواک سریع"), ("invite", "کد دعوت"), ("status", "وضعیت"), ("lang", "زبان"), ("missions", "ماموریت‌های هفته"), ("duo", "سؤال دونفره"), ("dream", "رؤیای تازه"), ("journal", "ژورنال امروز"), ("star", "ستاره‌ی تازه"), ("tip", "پیشنهاد"), ("remind", "یادآور"), ("reminders", "یادآورهای من"), ("cancel", "انصراف")]),
                           ("en", [("menu", "Main menu"), ("counters", "Counters"), ("echo", "Quick echo"), ("invite", "Invite code"), ("status", "Status"), ("lang", "Language"), ("missions", "Weekly missions"), ("duo", "Duo question"), ("dream", "New dream"), ("journal", "Today's journal"), ("star", "New star"), ("tip", "Suggestion"), ("remind", "Reminder"), ("reminders", "My reminders"), ("cancel", "Cancel")])):
            nt.tg("setMyCommands", json={"commands": [{"command": a, "description": b} for a, b in cmds], "language_code": lang})
        nt.tg("setMyCommands", json={"commands": [{"command": "menu", "description": "Menu"}, {"command": "counters", "description": "Counters"}]})
        # دستورهای گروه (منوی «/» داخل گروه‌ها)
        grp = {"fa": [("game", "پنل همه‌ی بازی‌ها"), ("quiz", "کوییز"), ("question", "سؤال"), ("wyr", "ترجیح می‌دی؟"), ("truth", "حقیقت"), ("dare", "جرئت"), ("never", "من تا حالا هرگز"),
                      ("mlt", "کدوم‌مون بیشتر؟"), ("riddle", "چیستان"), ("movie", "حدس فیلم"), ("xo", "دوز"), ("rps", "سنگ‌کاغذ‌قیچی"), ("fal", "فال امروز"), ("challenge", "چالش روز"),
                      ("dateidea", "ایده‌ی قرار"), ("love", "جمله‌ی عاشقانه"), ("match", "سنجش عشق"), ("days", "روزشمار"), ("daily", "پیام صبحگاهی"), ("link", "اتصال به فضا"), ("help", "راهنما")],
               "en": [("game", "All games"), ("quiz", "Quiz"), ("question", "Question"), ("wyr", "Would you rather"), ("truth", "Truth"), ("dare", "Dare"), ("never", "Never have I ever"),
                      ("mlt", "Most likely to"), ("riddle", "Riddle"), ("movie", "Guess the movie"), ("xo", "Tic-tac-toe"), ("rps", "Rock paper scissors"), ("fal", "Fortune"), ("challenge", "Daily challenge"),
                      ("dateidea", "Date idea"), ("love", "Love note"), ("match", "Love meter"), ("days", "Counters"), ("daily", "Morning message"), ("link", "Connect to space"), ("help", "Help")]}
        for lang, cmds in grp.items():
            nt.tg("setMyCommands", json={"commands": [{"command": a, "description": b} for a, b in cmds], "language_code": lang, "scope": {"type": "all_group_chats"}})
        nt.tg("setMyCommands", json={"commands": [{"command": a, "description": b} for a, b in grp["en"]], "scope": {"type": "all_group_chats"}})
    elif cmd == "backup":
        from elysium import ops
        print("backup:", ops.backup_now())
        print("kept:", [b.name for b in ops.backups()])
    elif cmd == "health":
        with app.app_context():
            from elysium import ops
            from elysium.db import get_db
            print(ops.health(get_db()))
    elif cmd == "jobs":
        with app.app_context():
            from elysium.db import get_db
            print(jobs.run_all(get_db()))
    elif cmd == "users":
        with app.app_context():
            from elysium.db import q
            for u in q("SELECT id,username,space_id,tg_chat_id IS NOT NULL AS tg,totp_enabled AS tfa FROM users"):
                print(dict(u))
    elif cmd == "poll":
        import time
        import requests
        from elysium import bot
        off = 0
        nt.tg("deleteWebhook")
        print("polling… Ctrl+C to stop")
        while True:
            try:
                r = requests.get(f"https://api.telegram.org/bot{Config.TELEGRAM_TOKEN}/getUpdates", params={"offset": off, "timeout": 30}, timeout=40).json()
                for u in r.get("result", []):
                    off = u["update_id"] + 1
                    with app.test_request_context("/"):
                        try:
                            bot.handle_update(u)
                        except Exception as e:      # noqa: BLE001
                            print("error", type(e).__name__, e)
            except requests.RequestException:
                time.sleep(3)


if __name__ == "__main__":
    main()
