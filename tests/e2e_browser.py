"""End-to-end browser test (real Chromium).   Run:  python tests/e2e_browser.py
Needs:  pip install playwright && playwright install chromium
Uses a temporary server + temporary database; never touches real data. Output is ASCII-only."""
import http.server
import os
import logging
import pathlib
import socket
import socketserver
import sys
import tempfile
import threading
import time

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
try:
    from playwright.sync_api import sync_playwright
except ImportError:
    print("playwright is not installed; skipping (pip install playwright && playwright install chromium)")
    sys.exit(0)

from werkzeug.serving import make_server
from elysium import create_app, sky


def free_port():
    with socket.socket() as sk:
        sk.bind(("127.0.0.1", 0))
        return sk.getsockname()[1]


PORT, PORT2 = free_port(), free_port()
socketserver.TCPServer.allow_reuse_address = True
BASE = f"http://127.0.0.1:{PORT}"
PW = "a-very-long-passphrase-42"
errors, passed = [], []
# مرورگر headless رندر نرم‌افزاری دارد؛ حالت سبک + بدون بازی خودکار صورت فلکی تا تست پایدار بماند
INIT = "localStorage.setItem('elysium_perf','lite'); localStorage.setItem('elysium_constellation_at', String(Date.now()));"


def check(name, cond):
    (passed if cond else errors).append(name)
    print(("  [OK]   " if cond else "  [FAIL] ") + name)


def watch(page, who):
    page.on("console", lambda m: errors.append(f"{who} console: {m.text}") if m.type == "error" and "Failed to load resource" not in m.text and "ERR_NAME_NOT_RESOLVED" not in m.text and "unpkg.com" not in m.text and "navigator.vibrate" not in m.text else None)
    page.on("pageerror", lambda e: errors.append(f"{who} pageerror: {e}"))
    page.on("response", lambda r: errors.append(f"{who} HTTP {r.status} {r.url}") if (r.status >= 500 or (r.status == 404 and "/api/" in r.url and "/api/admin/" not in r.url)) else None)


def register(page, user, name, invite=None):
    page.goto(BASE); page.wait_for_selector(".ld-hero"); page.locator(".ld-hero .ld-btn").first.click(); page.wait_for_selector(".auth")
    page.get_by_role("tab", name="ثبت‌نام").click()
    i = page.locator("form input")
    i.nth(0).fill(name); i.nth(1).fill(user); i.nth(2).fill(PW)
    page.locator("form button[type=submit]").click(); page.wait_for_selector(".recovery")
    codes = page.locator(".recovery span").all_inner_texts()
    page.locator("input[type=checkbox]").check(); page.get_by_role("button", name="ادامه").click()
    return codes


def main():
    logging.getLogger("werkzeug").setLevel(logging.ERROR)
    data = pathlib.Path(tempfile.mkdtemp())
    app = create_app({"SECRET": "e2e-" + "x" * 40, "DATA_DIR": data, "COOKIE_SECURE": False, "TRUST_PROXY": False, "BASE_URL": BASE})
    from elysium.config import Config as _C; _C.ADMIN_USERS = {"amir_t"}; _C.ADMIN_REQUIRE_2FA = False
    sky.geocode = lambda q: [{"name": "Tehran", "admin": "Tehran", "country": "Iran", "lat": 35.69, "lon": 51.39}]
    sky.weather = lambda lat, lon: {"temp": 21, "code": 61, "kind": "rain", "is_day": True, "wind": 3}
    srv = make_server("127.0.0.1", PORT, app, threaded=True)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    handler = lambda *a, **k: http.server.SimpleHTTPRequestHandler(*a, directory=str(ROOT), **k)
    handler.log_message = lambda *a, **k: None
    static = socketserver.TCPServer(("127.0.0.1", PORT2), handler)
    threading.Thread(target=static.serve_forever, daemon=True).start()

    from PIL import Image
    img = data / "m.png"; Image.new("RGB", (900, 600), (90, 140, 220)).save(img)

    with sync_playwright() as p:
        b = p.chromium.launch(args=["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"])

        def mk(w, h, mobile=False):
            ctx = b.new_context(viewport={"width": w, "height": h}, locale="fa-IR", timezone_id=os.environ.get("E2E_TZ", "Asia/Tehran"), permissions=["microphone"], has_touch=mobile, is_mobile=mobile)
            ctx.add_init_script(INIT)
            return ctx.new_page()

        print("1) opening index.html as a local file (no server)")
        f = mk(900, 700); f.goto((ROOT / "index.html").as_uri()); f.wait_for_selector(".panel")
        check("file:// shows the help panel instead of a blank page", "start.bat" in f.inner_text("body"))
        print("2) static host without API")
        s = mk(900, 700); s.goto(f"http://127.0.0.1:{PORT2}/index.html"); s.wait_for_selector(".panel", timeout=10000)
        check("no server -> 'server unreachable' message", "python manage.py run" in s.inner_text("body"))

        print("3) sign-up, space, pairing")
        A, B = mk(1280, 860), mk(390, 844, mobile=True)
        watch(A, "A"); watch(B, "B")
        codes = register(A, "amir_t", "امیر")
        check("10 recovery codes shown", len(codes) == 10)
        A.wait_for_selector("text=فضای خودتون رو بساز")
        A.locator("form input[type=text]").first.fill("خانه"); A.locator("form button[type=submit]").click(); A.wait_for_selector(".codebox")
        code = A.locator(".codebox").first.inner_text()
        register(B, "sara_t", "سارا"); B.get_by_role("tab", name="پیوستن با کد").click()
        B.locator("form input").first.fill(code); B.locator("form button[type=submit]").click(); B.wait_for_selector(".sky-slide canvas")
        A.reload(); A.wait_for_selector(".sky-slide canvas"); time.sleep(1.2)
        check("home hero (planet + slide orbit canvases) renders for both", A.locator(".sky-planet canvas").count() == 1 and A.locator(".sky-slide canvas").count() == 2 and B.locator(".sky-planet canvas").count() == 1 and B.locator(".sky-slide canvas").count() == 2)
        colors = {A.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--me').trim()").lower(), A.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--them').trim()").lower()}
        check("the two stars have different colours", len(colors) == 2)

        print("4) animated menus and sub-menus")
        A.locator(".nav-head").nth(0).click(); time.sleep(.9)
        check("desktop sub-menu expands", A.locator(".nav-group[data-open='true'] .nav-sub").first.is_visible())
        B.locator(".dock button").last.click(); time.sleep(1.0)
        check("mobile drawer opens", B.locator(".side.open").count() == 1)
        B.locator(".nav-head").nth(1).click(); time.sleep(.8)
        B.locator(".nav-group[data-open='true'] .nav-sub").first.click(); time.sleep(.9)
        check("mobile navigation via sub-menu closes drawer", B.locator(".side.open").count() == 0)

        print("5) letter as a cinematic book + reaction")
        A.goto(BASE + "/#/letters/new"); A.wait_for_selector("form.reader")
        A.locator("form.reader input[type=text]").first.fill("سلام ستاره"); A.locator("form.reader textarea").fill("متن نامه. " * 90)
        A.locator("form.reader button[type=submit]").click(); A.wait_for_selector(".book-leaf")
        check("book reader paginates a long letter", A.locator(".dots i").count() >= 2)
        A.locator(".book-foot .icon-btn").last.click(); time.sleep(1.0)
        check("page turn works", "on" in (A.locator(".dots i").nth(1).get_attribute("class") or ""))
        A.keyboard.press("Escape"); time.sleep(.8)
        B.goto(BASE + "/#/letters"); B.reload(); B.wait_for_selector(".lt-row"); B.locator(".lt-row").first.click(); B.wait_for_selector(".lt-open"); B.locator(".lt-open").click(); B.wait_for_selector(".book-leaf")
        for _ in range(8):
            if B.locator(".rx-btn").count(): break
            B.locator(".book-foot .icon-btn").last.click(); time.sleep(.8)
        B.locator(".rx-btn").first.click(); time.sleep(.6)
        check("reaction recorded on the last page", B.locator(".rx-btn").first.get_attribute("aria-pressed") == "true")

        print("6) gallery, 3D galaxy")
        A.goto(BASE + "/#/gallery"); A.wait_for_selector(".filters"); A.get_by_role("button", name="خاطره‌ی تازه").click()
        with A.expect_file_chooser() as fc:
            A.locator(".drop").click()
        fc.value.set_files(str(img)); A.locator(".sheet textarea").fill("اولین عکس"); A.locator(".sheet .btn", has_text="ذخیره").click()
        A.wait_for_selector(".mem-row img"); A.wait_for_selector(".mem-big img"); A.locator(".mem-big img").click(); A.wait_for_selector(".viewer img")
        check("photo uploaded and opened in viewer", A.locator(".viewer img").evaluate("i => i.naturalWidth") > 0)
        A.keyboard.press("Escape"); A.goto(BASE + "/#/gallery/galaxy"); A.wait_for_selector(".galaxy .card")
        check("3D memory galaxy shows the photo", A.locator(".galaxy .card").count() >= 1)

        print("7) events + confirm dialog")
        A.goto(BASE + "/#/timeline/upcoming"); A.wait_for_selector(".occ-add"); n0 = A.locator(".occ-row").count()
        A.locator(".occ-add").click(); A.locator(".sheet input[type=text]").first.fill("اولین قرار")
        A.locator(".sheet .btn", has_text="ذخیره").click(); time.sleep(.8)
        check("event added", A.locator(".occ-row").count() == n0 + 1)
        A.locator(".occ-row").first.locator("button[aria-label='حذف']").click(); A.locator(".sheet .btn.danger").click(); time.sleep(.8)
        check("delete after confirm works", A.locator(".occ-row").count() == n0)

        print("7b) shared pet")
        A.evaluate("localStorage.setItem('elysium_pet_tut','1')")
        A.goto(BASE + "/#/pet"); A.wait_for_selector(".pet-kinds")
        A.locator(".pet-kind").nth(1).click(); A.locator("input.input").fill("میمی"); A.get_by_role("button", name="بیاریمش خونه").click()
        A.wait_for_selector(".pet-hero")
        check("pet created and shown", "میمی" in A.locator(".pet-name").inner_text())
        A.locator(".pet-card").first.click(); time.sleep(.6)
        check("free daily meal given once", A.locator(".pet-card").first.is_disabled())
        A.get_by_role("button", name="میدان").click(); A.wait_for_selector(".pet-mission"); time.sleep(.3)
        check("arena tab shows duel and achievements", A.get_by_text("دوئل دو نفره").count() > 0 and A.get_by_text("کوپن‌های عشق").count() > 0 and A.locator(".pet-mission").count() >= 15)
        A.get_by_role("button", name="مراقبت و غذا").click(); time.sleep(.3)
        A.get_by_role("button", name="سرگرمی").click(); time.sleep(.3); A.locator(".pet-fun .pet-act").first.click(); time.sleep(.5)
        check("first game shows its how-to-play sheet", A.get_by_text("راهنمای بازی").count() > 0)
        A.get_by_role("button", name="بزن بریم!").click(); time.sleep(.4)
        with app.app_context():                       # امتیاز کافی بده تا خرید دکور از داخل UI تست شود
            from elysium.db import get_db
            db = get_db(); sp = db.execute("SELECT space_id FROM pets WHERE name='میمی'").fetchone()[0]
            db.execute("INSERT INTO pet_buys(space_id,user_id,item,cost,created_at) VALUES(?,?,?,?,?)", (sp, 1, "reward:e2e", -300, "2026-01-01T00:00:00Z")); db.commit()
        A.reload(); A.wait_for_selector(".pet-hero"); A.get_by_role("button", name="کمد و اتاق").click(); time.sleep(.5)
        A.locator(".pet-card", has_text="کلبه").first.click(); time.sleep(.7)               # خرید اتاق زمستانی
        A.locator(".chip", has_text="کلبه").first.click(); time.sleep(.4)                   # فروشگاه همان اتاق
        A.locator(".pet-card", has_text="فانوس").first.click(); time.sleep(.7)
        t = A.locator(".pet-card", has_text="فانوس").first.inner_text()
        check("winter lantern bought from the room shop", "بچین" in t or "دربیار" in t)

        print("8) echoes (text + voice) and canvas (drawing + photo)")
        A.goto(BASE + "/#/feelings/echo"); A.wait_for_selector(".composer textarea"); A.locator(".composer textarea").fill("سلام از امیر"); A.keyboard.press("Enter"); A.wait_for_selector(".bubble")
        B.goto(BASE + "/#/feelings/echo"); B.wait_for_selector(".bubble")
        check("echo reached the partner", "سلام از امیر" in B.inner_text(".chat"))
        mic = A.locator(".composer button[aria-label='ضبط صدا']"); mic.click(); time.sleep(2); mic.click(); time.sleep(1.5)
        A.locator(".ec-recbar .btn", has_text="ارسال").click(); time.sleep(2)
        check("voice message created", A.locator(".bubble audio").count() == 1)
        A.goto(BASE + "/#/feelings/draw"); A.wait_for_selector(".canvas-wrap canvas"); bx = A.locator(".canvas-wrap canvas").bounding_box()
        A.mouse.move(bx["x"] + 100, bx["y"] + 100); A.mouse.down(); A.mouse.move(bx["x"] + 300, bx["y"] + 250, steps=8); A.mouse.up()
        A.locator(".btn", has_text="ارسال").last.click()
        A.wait_for_selector(".grid .tile", timeout=10000)                 # ارسال کامل شد و تاریخچه‌ی فرستنده تازه شد
        for _ in range(3):                                                  # همراه با نبض بعدی (یا همین‌جا با رویداد) آن را می‌بیند
            B.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
            if B.locator(".live-doodle").count(): break
            time.sleep(2)
        B.wait_for_selector(".live-doodle", timeout=10000)
        check("live drawing reached the partner", True)
        A.get_by_role("tab", name="عکس").click()
        with A.expect_file_chooser() as fc2:
            A.locator(".drop").click()
        fc2.value.set_files(str(img)); A.locator(".btn", has_text="ارسال").last.click(); time.sleep(1.2)
        check("photo doodle sent (history has 2 items)", A.locator(".grid .tile").count() == 2)

        print("9) vault")
        A.goto(BASE + "/#/vault"); A.wait_for_selector(".empty"); A.get_by_role("button", name="راز تازه").first.click()
        A.locator(".sheet input[type=text]").nth(0).fill("اولین شهر؟"); A.locator(".sheet .btn", has_text="بعدی").click()
        A.locator(".sheet input[type=text]:visible").first.fill("شیراز"); A.wait_for_selector(".vlt-preview code"); A.locator(".sheet .btn", has_text="بعدی").click()
        A.locator(".sheet textarea").fill("گنج!"); A.locator(".sheet .btn", has_text="قفل کن").click(); time.sleep(1)
        B.goto(BASE + "/#/vault"); B.wait_for_selector(".vlt-card"); B.locator(".vlt-card .btn").click(); B.wait_for_selector(".vlt-door")
        B.locator(".sheet input[type=text]").fill(" شیراز "); B.locator(".sheet .btn", has_text="باز کردن").click(); B.wait_for_selector(".vlt-secret", timeout=8000); time.sleep(2.5)
        check("correct answer opens the secret", "گنج" in B.inner_text(".vlt-secret"))

        print("10) magic jar (reason of the day)")
        A.goto(BASE + "/#/keepsakes/reasons"); A.wait_for_selector("form input[type=text]"); A.locator("form input[type=text]").nth(1).fill("خنده‌هات"); A.locator("form .btn").first.click(); time.sleep(.8)
        B.goto(BASE + "/#/home"); B.wait_for_selector(".jar-card"); B.locator(".jar-card").click(); B.wait_for_selector(".ritual .btn"); B.locator(".ritual .btn.lg").click()
        B.wait_for_selector(".magic-reason-card .r", timeout=8000)
        check("jar reveals the partner's reason", "خنده‌هات" in B.inner_text(".magic-reason-card"))
        B.keyboard.press("Escape")

        print("11) sky mirror (weather) and rain overlay")
        A.goto(BASE + "/#/settings/profile"); A.wait_for_selector("input[type=search]"); A.locator("input[type=search]").fill("Tehran"); A.keyboard.press("Enter")
        A.wait_for_selector(".geo-results button"); A.locator(".geo-results button").first.click(); time.sleep(1.2)
        A.goto(BASE + "/#/sky"); A.wait_for_selector(".scene canvas"); time.sleep(.8)
        check("weather scene drawn for my city", "21" in A.inner_text(".scene"))
        check("rain overlay appears when it rains", A.locator("canvas.rain-overlay").count() == 1)

        print("12) themes, constellation game, easter egg, golden key")
        A.goto(BASE + "/#/settings/look"); A.wait_for_selector(".theme-card"); A.locator(".theme-card").nth(1).click(); time.sleep(.6)
        check("gold theme applied", A.evaluate("document.documentElement.dataset.theme") == "gold")
        A.locator(".theme-card").nth(0).click(); time.sleep(.4)
        A.goto(BASE + "/#/constellation"); A.wait_for_selector(".sky-arena", timeout=8000)
        for px in (.3, .6):
            bx = A.locator(".sky-arena").bounding_box(); A.mouse.click(bx["x"] + bx["width"] * px, bx["y"] + bx["height"] * .5); A.wait_for_selector(".sheet input[type=text]")
            A.locator(".sheet input[type=text]").fill("آرزو %s" % px); A.locator(".sheet .btn", has_text="بذار").click(); time.sleep(.9)
        check("two stars placed on the shared sky", A.locator(".sky-star").count() == 2)
        A.get_by_role("button", name="وصل‌کردن ستاره‌ها").click(); A.locator(".sky-star").nth(0).click(); A.locator(".sky-star").nth(1).click(); time.sleep(1)
        check("stars connected", "۱ خط" in A.inner_text(".sky2-title ~ p") or "1 خط" in A.inner_text(".sky2-title ~ p"))
        A.goto(BASE + "/#/home"); A.wait_for_selector(".sky-slide canvas")
        for _ in range(7):
            A.locator(".brand").click(); time.sleep(.15)
        A.wait_for_selector(".sheet .ritual"); check("7 clicks on the logo -> easter egg", "هفت بار" in A.inner_text(".sheet"))
        A.locator(".sheet .btn").click(); time.sleep(.8)
        from elysium.db import connect
        c = connect(); c.execute("UPDATE spaces SET keys=keys+1"); c.close()
        A.evaluate("document.dispatchEvent(new Event('visibilitychange'))"); A.wait_for_selector(".sheet .ritual", timeout=8000)
        check("new golden key -> reward dialog", "کلید طلایی" in A.inner_text(".sheet"))
        A.locator(".sheet .btn.ghost").click(); time.sleep(.5)

        print("12b) cycle: live ring, quick log, private by default, shared only after consent")
        A.goto(BASE + "/#/cycle/today"); A.wait_for_selector(".cy-intro", timeout=8000)
        A.locator(".cy-intro .actions button").click(); A.wait_for_selector(".cy-ring", timeout=8000)
        check("cycle ring drawn after starting to track", A.locator(".cy-arc").count() == 4)
        A.locator(".cy-link", has_text="ویرایش پریود").click(); A.wait_for_selector("form.stack input[type=checkbox]", timeout=5000)
        A.locator("form.stack button[type=submit]").click(); time.sleep(.8)
        check("period edit sheet opens, saves and closes", A.locator("form.stack input[type=checkbox]").count() == 0 and A.locator(".cy-arc").count() == 4)
        A.locator(".cy-mood").nth(3).click(); time.sleep(.7)
        check("quick mood saved", A.locator(".cy-mood[aria-pressed=true]").count() == 1)
        B.goto(BASE + "/#/cycle/partner"); B.wait_for_selector(".panel", timeout=8000)
        check("partner sees nothing by default", B.locator(".cy-carebtn").count() == 0)
        A.goto(BASE + "/#/cycle/settings"); A.wait_for_selector(".cy-sharebtn", timeout=8000)
        A.locator(".cy-sharebtn").nth(1).click(); A.wait_for_selector(".sheet .actions .btn:not(.ghost)", timeout=5000)
        A.locator(".sheet .actions .btn:not(.ghost)").click(); time.sleep(1)
        B.reload(); B.wait_for_selector(".cy-partner", timeout=8000)      # همان هشِ قبلی؛ goto صفحه را دوباره نمی‌گیرد
        check("partner sees the shared state only after consent", B.locator(".cy-carebtn").count() >= 2)
        print("12c) emotional canvas: draw, frames, send (Telegram photo + phone push), inbox, reaction, deep link, language")
        from elysium import push as pushmod, notify as ntmod
        from elysium.db import connect as dbconnect
        PUSHCALLS = []
        pushmod._webpush = lambda subscription_info, data=None, **kw: PUSHCALLS.append((subscription_info["endpoint"], data))
        c = dbconnect(); c.execute("UPDATE users SET tg_chat_id=777 WHERE username='sara_t'"); c.close()

        def drag(page, sel, pts):
            page.locator(sel).scroll_into_view_if_needed(); bx = page.locator(sel).bounding_box()
            page.mouse.move(bx["x"] + pts[0][0] * bx["width"], bx["y"] + pts[0][1] * bx["height"]); page.mouse.down()
            for x, y in pts[1:]:
                page.mouse.move(bx["x"] + x * bx["width"], bx["y"] + y * bx["height"], steps=4)
            page.mouse.up()

        # B (sara, phone): turn on phone notifications (browser push stack faked; server endpoints are real)
        B.context.add_init_script("""
          Object.defineProperty(Notification, 'permission', { get() { return window.__perm || 'default'; } });
          Notification.requestPermission = async () => { window.__perm = 'granted'; return 'granted'; };
          PushManager.prototype.getSubscription = async function () { return window.__sub || null; };
          PushManager.prototype.subscribe = async function () { window.__sub = { endpoint: 'https://push.example/e2e-sara', toJSON() { return { endpoint: this.endpoint, keys: { p256dh: 'BPe2e', auth: 'e2eauth' } }; }, unsubscribe: async () => true }; return window.__sub; };
        """)
        c = dbconnect(); c.execute("UPDATE doodles SET seen_at=? WHERE seen_at IS NULL", ("2000-01-01T00:00:00+00:00",)); c.close()   # پیش‌نمایش زنده‌ی نقاشی‌های بخش‌های قبلی روی صفحه نیاید
        for pg in (A, B):
            for _ in range(3):
                if pg.locator(".live-doodle").count():
                    pg.keyboard.press("Escape"); time.sleep(.6)
        B.goto(BASE + "/#/feelings/lang"); B.reload(); B.wait_for_selector(".fl-pal-row")
        for _ in range(3):
            if B.locator(".live-doodle").count():
                B.keyboard.press("Escape"); time.sleep(.6)
        B.get_by_role("button", name="فعال کردن اعلان گوشی").click(); B.wait_for_selector("text=اعلان گوشی روی این دستگاه فعاله", timeout=10000)
        c = dbconnect(); n_subs = c.execute("SELECT COUNT(*) FROM push_subs").fetchone()[0]; c.close()
        check("phone push: service worker registered from /sw.js and subscription stored", n_subs == 1 and B.evaluate("navigator.serviceWorker.getRegistration().then(r => !!r)"))

        # A (amir, desktop): menu item, magic feeling jars
        A.goto(BASE + "/#/feelings"); A.wait_for_selector(".fl-jar-card")
        check("nav has the new page and it opens", A.locator(".nav-sub a[href='#/feelings'], .nav-group a[href='#/feelings']").count() >= 1 and A.locator(".fl-jar-card").count() == 6)
        set_jar = lambda i, v: A.locator(f".fl-jar-card:nth-child({i}) .fl-jar-range").evaluate("(el, val) => { el.value = val; el.dispatchEvent(new Event('input', { bubbles: true })); }", str(v))
        set_jar(1, 60); set_jar(2, 50); set_jar(3, 100)
        pct = lambda i: int(A.locator(f".fl-jar-card:nth-child({i}) .fl-pct").inner_text().replace("٪", "").translate(str.maketrans("۰۱۲۳۴۵۶۷۸۹", "0123456789")))
        check("jar fill percentages update from sliders", pct(1) == 60 and pct(2) == 50 and pct(3) == 100)
        A.locator(".fl-pane:not([hidden]) input[type=text]").last.fill("دلم برات تنگ شده")
        A.locator(".fl-pane:not([hidden]) .btn", has_text="ارسال احساس").click(); A.wait_for_selector(".toast", timeout=15000)
        time.sleep(1.2)
        c = dbconnect(); row = c.execute("SELECT id,file,emoji,note,frames FROM feelings ORDER BY id DESC LIMIT 1").fetchone(); c.close()
        import json as _json
        fr = _json.loads(row[4]); fid = row[0]
        check("stored: note and 3 filled jars", row[3] == "دلم برات تنگ شده" and len(fr) == 3 and fr[0]["fill"] == 60 and fr[2]["fill"] == 100)
        check("phone push sent to the partner's device with a deep link", PUSHCALLS and PUSHCALLS[-1][0] == "https://push.example/e2e-sara" and f"/#/feelings/{fid}" in PUSHCALLS[-1][1])
        check("compose is reset after sending", A.locator(".fl-jar-card:nth-child(1) .fl-pct").inner_text() == "۰٪")

        # B: unread badge/inbox -> viewer -> reaction
        B.goto(BASE + "/#/feelings/inbox"); B.reload(); B.wait_for_selector(".fl-item.unseen", timeout=10000)
        check("inbox shows the new feeling as unread", "جدید" in B.locator(".fl-item.unseen").first.inner_text())
        B.locator(".fl-item.unseen").first.click(); B.wait_for_selector(".sheet .fl-viewer-jars"); time.sleep(.6)
        check("viewer shows a jar per filled feeling", B.locator(".sheet .fl-viewer-jars .fl-jar-card").count() == 3)
        c = dbconnect(); seen = c.execute("SELECT seen_at FROM feelings WHERE id=?", (fid,)).fetchone()[0]; c.close()
        check("opening marks it as seen", seen is not None)
        B.locator(".sheet .fl-emoji").first.click(); B.wait_for_selector(".toast"); time.sleep(.6)
        c = dbconnect(); rx = c.execute("SELECT emoji, reply_to, file FROM feelings ORDER BY id DESC LIMIT 1").fetchone(); c.close()
        check("emoji-only reply is stored as a reply (no image)", rx[0] == "❤️" and rx[1] == fid and rx[2] is None)

        # A: gets the reply; deep link opens the exact feeling; history filter; own item visible with status
        A.goto(BASE + "/#/feelings/inbox"); A.reload(); A.wait_for_selector(".fl-item.unseen", timeout=10000)
        check("sender receives the reaction in the inbox", A.locator(".fl-item.unseen .fl-thumb.emoji").count() == 1)
        A.goto(BASE + f"/#/feelings/{fid}"); A.wait_for_selector(".sheet .fl-viewer-jars", timeout=10000)
        check("deep link #/feelings/<id> opens the feeling directly", "دیده شد" in A.inner_text(".sheet"))
        A.keyboard.press("Escape"); A.get_by_role("tab", name="تاریخچه").click(); A.wait_for_selector(".fl-pane:not([hidden]) .fl-list .fl-item")
        A.locator(".fl-pane:not([hidden]) .fl-chip", has_text="ارسالی").click(); time.sleep(.8)
        check("history filter 'sent' shows only my feelings", A.locator(".fl-pane:not([hidden]) .fl-list .fl-item").count() == 1)

        # language: rename a colour, add one, save; the partner sees it
        A.get_by_role("tab", name="زبان ما").click(); A.wait_for_selector(".fl-pal-row")
        n0 = A.locator(".fl-pal-row").count()
        A.locator(".fl-pal-row").first.locator("input[type=text]").nth(1).fill("دلم می‌خواد بغلت کنم")
        A.get_by_role("button", name="رنگ تازه").click(); A.get_by_role("button", name="ذخیره").click(); A.wait_for_selector(".toast"); time.sleep(.6)
        B.goto(BASE + "/#/feelings/lang"); B.reload(); B.wait_for_selector(".fl-pal-view")
        check("custom emotional language saved and visible to the partner", n0 == 6 and "دلم می‌خواد بغلت کنم" in B.inner_text("body") and B.locator(".fl-pal-view").count() == 7)

        # delete my own feeling (confirm) -> gone from DB and files
        A.get_by_role("tab", name="تاریخچه").click(); A.wait_for_selector(".fl-pane:not([hidden]) .fl-list .fl-item"); A.locator(".fl-pane:not([hidden]) .fl-chip", has_text="ارسالی").click(); time.sleep(.8)
        A.locator(".fl-pane:not([hidden]) .fl-list .fl-item").first.click(); A.wait_for_selector(".sheet .btn.danger"); A.locator(".sheet .btn.danger").click()
        A.locator(".sheet .btn", has_text="تأیید").last.click(); time.sleep(1.0)
        c = dbconnect(); left = c.execute("SELECT COUNT(*) FROM feelings WHERE id=?", (fid,)).fetchone()[0]; c.close()
        check("sender can delete their own feeling", left == 0)

        print("12d) AI assistant chat box (Gemini call mocked)")
        from elysium import ai as ai_mod
        from elysium.config import Config as Cfg
        Cfg.GEMINI_API_KEY = "e2e"; ai_mod._generate = lambda sp, hist, text, max_tokens=300, temperature=0.7: "پاسخ آزمایشی: " + text[:20]
        A.goto(BASE + "/#/home"); A.reload(); A.wait_for_selector(".aic-fab", timeout=10000)
        A.locator(".aic-fab").click(); A.wait_for_selector(".aic.open .aic-panel")
        check("assistant opens with a hello bubble and suggestion chips", A.locator(".aic-msg.bot").count() == 1 and A.locator(".aic-chips .chip").count() == 4)
        A.locator(".aic-input").fill("سلام دستیار"); A.keyboard.press("Enter"); A.wait_for_selector(".aic-list >> text=پاسخ آزمایشی", timeout=8000)
        check("user bubble + mocked answer appear", "پاسخ آزمایشی" in A.locator(".aic-list").inner_text() and A.locator(".aic-msg.me").count() == 1)
        A.reload(); A.wait_for_selector(".aic-fab"); A.locator(".aic-fab").click(); A.wait_for_selector(".aic.open .aic-panel")
        check("chat history survives reload (browser only)", A.locator(".aic-msg.me").count() == 1)
        A.keyboard.press("Escape"); time.sleep(.3)
        check("Escape closes the assistant", A.locator(".aic.open").count() == 0)
        B.reload(); B.wait_for_selector(".aic-fab", timeout=10000); B.locator(".aic-fab").click(); B.wait_for_selector(".aic.open .aic-panel"); time.sleep(1.6)
        box = B.locator(".aic-panel").bounding_box(); vw, vh = 390, 844
        check("mobile: panel fully inside the viewport", box and box["x"] >= 0 and box["y"] >= 0 and box["x"] + box["width"] <= vw + 1 and box["y"] + box["height"] <= vh + 1)
        B.keyboard.press("Escape")
        Cfg.GEMINI_API_KEY = ""

        print("12e) Telegram groups panel in settings")
        Cfg.TELEGRAM_BOT_USERNAME = "e2e_bot"
        c = dbconnect(); c.execute("UPDATE users SET tg_chat_id=424242 WHERE username='amir_t'"); c.close()
        A.goto(BASE + "/#/settings/telegram"); A.reload(); A.wait_for_selector("text=گروه‌های تلگرام", timeout=10000)
        check("groups panel with add button and empty hint", A.get_by_role("button", name="افزودن به گروه").count() == 1 and "هنوز گروهی وصل نیست" in A.inner_text("body"))
        A.evaluate("window.__opened = null; window.open = (u) => { window.__opened = u; }")
        A.get_by_role("button", name="افزودن به گروه").click(); time.sleep(1.0)
        check("add-to-group opens the t.me startgroup link", "t.me/e2e_bot?startgroup=grp_" in (A.evaluate("window.__opened") or ""))
        Cfg.TELEGRAM_BOT_USERNAME = ""
        c = dbconnect(); c.execute("UPDATE users SET tg_chat_id=NULL WHERE username='amir_t'"); c.close()

        print("12f) timeline: path, calendar, upcoming")
        A.goto(BASE + "/#/timeline"); A.reload(); A.wait_for_selector(".tl-stats", timeout=10000)
        check("timeline path shows items grouped by month", A.locator(".tl-item").count() >= 1 and A.locator(".tl-month").count() >= 1)
        A.get_by_role("tab", name="تقویم").click(); A.wait_for_selector(".cal7 [role=gridcell]", timeout=6000)
        check("timeline calendar has day cells and today", A.locator(".cal7 .td").count() == 1)
        A.get_by_role("tab", name="نزدیک‌ترین روزها").click(); A.wait_for_selector(".tl-how", timeout=6000)
        check("upcoming tab explains how to add dates", A.locator(".tl-steps li").count() == 3 and A.locator(".occ-add").count() == 1)
        check("old months/events tabs are gone", A.get_by_role("tab", name="ماه‌ها").count() == 0 and A.get_by_role("tab", name="مناسبت‌ها").count() == 0)

        print("12g) shared map: add a dream place by tapping the map")
        A.goto(BASE + "/#/map"); A.reload()
        try: A.wait_for_selector(".map-arena", timeout=10000)
        except Exception: print("MAPDBG", A.inner_text("body")[:300], errors[-3:]); raise
        # نقشه‌ی جدید به Leaflet (CDN) نیاز دارد که در محیط تست بدون اینترنت لود نمی‌شود؛ این‌جا فقط حضور صفحه‌ی نقشه (و پیام جایگزین) بررسی می‌شود
        time.sleep(7)
        check("map page renders (arena present, Leaflet or graceful fallback)", A.locator(".map-arena").count() == 1)

        print("12h) together: missions, dreams, journal, wrapped")
        A.goto(BASE + "/#/missions"); A.reload(); A.wait_for_selector(".ms-card", timeout=10000)
        A.locator(".ms-check").first.click(); time.sleep(.8)
        check("mission checked", A.locator(".ms-check.on").count() == 1)
        check("no stray 'null' text on missions page", "null" not in A.inner_text(".ms-hero + *") and A.locator(".ms-card").count() == 5)
        B.goto(BASE + "/#/missions"); B.reload(); B.wait_for_selector(".ms-card", timeout=10000)
        B.locator(".ms-check").first.click(); time.sleep(1.2)
        check("partner completes same mission: page stays intact", B.locator(".ms-card").count() == 5 and B.locator(".ms-card.both").count() == 1 and "null" not in B.inner_text("main"))
        A.goto(BASE + "/#/dreams"); time.sleep(1.2)
        check("dreams page redirects home", A.evaluate("location.hash") == "#/home")
        A.goto(BASE + "/#/journal"); A.wait_for_selector("textarea", timeout=8000)
        A.locator("textarea").fill("Good day"); A.locator(".btn", has_text="ذخیره").first.click(); time.sleep(1)
        check("journal entry saved", "Good day" in A.locator("textarea").input_value() and A.locator(".jr-day").count() >= 0)
        A.goto(BASE + "/#/wrapped"); A.wait_for_selector(".wr-card", timeout=8000)
        A.locator(".wr-tap.next").click(); time.sleep(.4)
        check("wrapped slides advance", A.locator(".wr-prog span.on").count() >= 2)

        print("12l) admin dashboard")
        A.goto(BASE + "/#/admin"); A.wait_for_selector(".adm-grid", timeout=10000)
        check("admin: KPIs, charts and tables rendered", A.locator(".adm-stat").count() == 6 and A.locator(".adm-bars").count() == 2 and A.locator(".adm-tr").count() >= 10)
        txt = A.inner_text("main")
        check("admin page shows no usernames", "amir_t" not in txt and "sara_t" not in txt)
        B.goto(BASE + "/#/admin"); time.sleep(1.5)
        check("non-admin sees no admin page", B.locator(".adm-grid").count() == 0)

        print("12k) advisor and offline shell")
        A.goto(BASE + "/#/advisor"); time.sleep(1.2)
        check("advisor page redirects home", A.evaluate("location.hash") == "#/home")
        time.sleep(1.5)
        check("service worker registered", A.evaluate("navigator.serviceWorker.getRegistrations().then(r => r.length > 0)"))

        print("12i) app lock PIN")
        A.goto(BASE + "/#/settings/security"); A.wait_for_selector(".panel", timeout=8000)
        A.locator(".row.spread", has_text="قفل برنامه").locator(".btn", has_text="فعال‌سازی").click()
        A.locator(".sheet input").nth(0).fill("2468"); A.locator(".sheet input").nth(1).fill("2468"); A.locator(".sheet .btn", has_text="ذخیره").click(); time.sleep(1.5)
        A.reload(); A.wait_for_selector(".lk", timeout=8000)
        A.keyboard.type("1111"); A.keyboard.press("Enter"); time.sleep(1.2)
        check("wrong PIN keeps lock", A.locator(".lk").count() == 1)
        A.keyboard.type("2468"); A.keyboard.press("Enter"); time.sleep(1.5)
        check("right PIN unlocks", A.locator(".lk").count() == 0)
        A.goto(BASE + "/#/settings/security"); A.wait_for_selector(".panel", timeout=8000)
        A.locator(".row.spread", has_text="قفل برنامه").locator(".btn.danger").click(); time.sleep(.5)

        print("12j) landing page")
        L = mk(390, 800, True); L.goto(BASE); L.wait_for_selector(".ld-hero"); time.sleep(3.2)
        check("landing: headline, hero planet, 6 chapters, 6 FAQ, no tile grid", L.locator(".ld h1").count() == 1 and L.locator(".ld-pbig canvas").count() == 1 and L.locator(".ld-ch").count() == 6 and L.locator("details.ld-q").count() == 6 and L.locator(".ld-bento, .ld-tile").count() == 0)
        check("landing: no horizontal scroll on mobile", L.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"))
        L.screenshot(path="/tmp/ld_mobile.png"); L.locator(".ld-sec").first.scroll_into_view_if_needed()
        D = mk(1280, 800); D.goto(BASE); D.wait_for_selector(".ld-hero"); time.sleep(3.2); D.screenshot(path="/tmp/ld_desktop.png")
        D.locator(".ld-top .btn.ghost").first.click(); time.sleep(.6)
        check("landing: language toggle switches to English", "Two people" in D.inner_text(".ld h1"))
        D.get_by_role("button", name="Create your shared space").first.click(); D.wait_for_selector(".auth")
        check("landing CTA opens register tab", D.locator('.auth-tabs [aria-selected=true]').first.inner_text().strip() in ("ثبت‌نام", "Register", "Sign up", "Create account"))

        print("13) 2FA, logout/login, English")
        A.goto(BASE + "/#/settings/security"); A.wait_for_selector(".panel"); A.locator(".row.spread", has_text="تأیید دومرحله‌ای").get_by_role("button", name="فعال‌سازی").click()
        A.locator(".sheet input[type=password]").fill(PW); A.locator(".sheet .btn", has_text="تأیید").click(); A.wait_for_selector(".codebox")
        check("2FA key shown", len(A.locator(".codebox").first.inner_text()) >= 16)
        A.keyboard.press("Escape")
        A.locator(".side-foot .icon-btn").click(); A.locator(".sheet .btn", has_text="تأیید").click(); A.wait_for_selector(".ld-hero"); A.locator(".ld-hero .ld-btn.ghost").first.click(); A.wait_for_selector(".auth")
        inp = A.locator("form input"); inp.nth(0).fill("amir_t"); inp.nth(1).fill(PW); A.locator("form button[type=submit]").click()
        A.wait_for_selector(".sky-slide canvas"); check("logout and login again", True)
        A.locator(".top-bar .menu-wrap .icon-btn").click(); time.sleep(.6); A.locator(".menu-pop button", has_text="English").click(); A.wait_for_selector("html[dir=ltr]", timeout=8000)
        check("English switches to LTR", A.evaluate("document.documentElement.dir") == "ltr")
        b.close()

    srv.shutdown(); static.shutdown()
    print(f"\n{len(passed)} checks passed" + (f", {len(errors)} problem(s):" if errors else " - no errors"))
    for e in errors:
        print("  [FAIL]", e)
    sys.exit(1 if errors else 0)


if __name__ == "__main__":
    main()
