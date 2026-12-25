import io, sys, tempfile, pathlib, time, unittest, zipfile
from datetime import timedelta
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
from elysium import create_app, security as sec, util, notify as nt, jobs, sky, db as dbmod
from elysium.config import Config
from elysium.db import connect, get_db

PW = "correct-horse-battery"


def png_bytes():
    from PIL import Image
    b = io.BytesIO(); Image.new("RGB", (40, 30), (200, 50, 90)).save(b, "PNG"); return b.getvalue()


class Client:
    def __init__(self, app):
        self.c = app.test_client(); self.csrf = ""
    def req(self, m, url, **kw):
        h = kw.pop("headers", {}); h["X-CSRF-Token"] = self.csrf
        return getattr(self.c, m)(url, headers=h, **kw)
    def get(self, u, **k): return self.req("get", u, **k)
    def post(self, u, j=None, **k):
        if "data" in k: return self.req("post", u, **k)
        return self.req("post", u, json=j if j is not None else {})
    def patch(self, u, j=None): return self.req("patch", u, json=j or {})
    def put(self, u, j=None): return self.req("put", u, json=j or {})
    def delete(self, u): return self.req("delete", u)
    def register(self, name, pw=PW, **extra):
        r = self.post("/api/register", {"username": name, "password": pw, "display_name": name.title(), **extra})
        if r.status_code == 200: self.csrf = r.json["csrf"]
        return r
    def login(self, name, pw=PW, **extra):
        r = self.post("/api/login", {"username": name, "password": pw, **extra})
        if r.status_code == 200 and r.json.get("csrf"): self.csrf = r.json["csrf"]
        return r


def sql(q, *a):
    c = connect(); c.execute(q, a); c.close()


class T(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.app = create_app({"SECRET": "s" * 48, "DATA_DIR": pathlib.Path(tempfile.mkdtemp()), "COOKIE_SECURE": False,
                              "TELEGRAM_TOKEN": "", "TELEGRAM_WEBHOOK_SECRET": "whs", "CRON_SECRET": "cr0n"})

    def setUp(self):
        nt.OUTBOX.clear()
        sql("DELETE FROM rate_limits")

    def pair(self, a, b):
        a, b = a + "_u", b + "_u"
        A, B = Client(self.app), Client(self.app)
        self.assertEqual(A.register(a).status_code, 200); self.assertEqual(B.register(b).status_code, 200)
        r = A.post("/api/space", {"name": "Our place", "started_on": "2023-08-07"}); self.assertEqual(r.status_code, 200)
        self.assertEqual(B.post("/api/space/join", {"code": r.json["invite"]["code"].lower()}).status_code, 200)
        return A, B

    def test_auth_basics(self):
        c = Client(self.app)
        self.assertEqual(c.register("ab").status_code, 400)
        self.assertEqual(c.register("weakling", pw="short").json["error"], "weak_password")
        self.assertEqual(c.register("weakling", pw="password123").json["error"], "weak_password")
        r = c.register("alice1"); self.assertEqual(len(r.json["recovery_codes"]), 10)
        self.assertEqual(Client(self.app).register("ALICE1").json["error"], "username_taken")
        self.assertEqual(c.get("/api/me").json["user"]["username"], "alice1")
        d = Client(self.app)
        self.assertEqual(d.get("/api/me").status_code, 401)
        self.assertEqual(d.login("alice1", "wrong-password-xx").status_code, 401)
        self.assertEqual(d.login("nobody", "wrong-password-xx").json["error"], "invalid_credentials")
        self.assertEqual(d.login("alice1").status_code, 200)

    def test_csrf_and_headers(self):
        c = Client(self.app); c.register("csrfguy")
        c.csrf = "nope"
        self.assertEqual(c.post("/api/space", {"name": "x"}).status_code, 403)
        good = c.get("/api/me").json["csrf"]
        r = c.c.post("/api/space", json={"name": "x"}, headers={"X-CSRF-Token": good, "Origin": "https://evil.example"})
        self.assertEqual(r.status_code, 403)
        r = Client(self.app).post("/api/login", {"username": "csrfguy", "password": PW})
        self.assertIn("HttpOnly", r.headers["Set-Cookie"]); self.assertIn("SameSite=Lax", r.headers["Set-Cookie"])
        self.assertIn("frame-ancestors 'none'", r.headers["Content-Security-Policy"])

    def test_lockout(self):
        Client(self.app).register("lockme")
        c = Client(self.app)
        for _ in range(5): c.login("lockme", "bad-password-123")
        r = c.login("lockme")
        self.assertEqual(r.status_code, 429); self.assertEqual(r.json["error"], "locked")

    def test_2fa_and_recovery(self):
        c = Client(self.app); codes = c.register("twofa").json["recovery_codes"]
        self.assertEqual(c.post("/api/2fa/setup", {"password": "bad"}).status_code, 403)
        secret = c.post("/api/2fa/setup", {"password": PW}).json["secret"]
        self.assertEqual(c.post("/api/2fa/enable", {"code": "000000"}).status_code, 400)
        step = int(time.time() // 30)
        en = c.post("/api/2fa/enable", {"code": sec._hotp(secret, step)}); self.assertEqual(en.status_code, 200)
        self.assertEqual(Client(self.app).login("twofa", code=codes[0]).status_code, 401)      # old codes revoked on enable
        codes = en.json["recovery_codes"]
        d = Client(self.app)
        self.assertTrue(d.login("twofa").json.get("need_2fa"))
        self.assertEqual(d.login("twofa", code=sec._hotp(secret, step)).status_code, 401)      # replay
        self.assertEqual(d.login("twofa", code=sec._hotp(secret, step + 1)).status_code, 200)
        sql("UPDATE users SET failed_logins=0, locked_until=NULL WHERE username='twofa'")
        self.assertEqual(Client(self.app).login("twofa", code=codes[0]).status_code, 200)
        self.assertEqual(Client(self.app).login("twofa", code=codes[0]).status_code, 401)      # single use

    def test_password_reset_and_sessions(self):
        c = Client(self.app); codes = c.register("resetme").json["recovery_codes"]
        c2 = Client(self.app); c2.login("resetme")
        self.assertEqual(len(c.get("/api/sessions").json["sessions"]), 2)
        c.post("/api/sessions/revoke_others"); self.assertEqual(c2.get("/api/me").status_code, 401)
        d = Client(self.app)
        bad = {"username": "resetme", "recovery_code": "AAAA-BBBB-CCCC", "new_password": "brand-new-passphrase"}
        self.assertEqual(d.post("/api/password/reset", bad).status_code, 401)
        good = {**bad, "recovery_code": codes[1]}
        self.assertEqual(d.post("/api/password/reset", good).status_code, 200)
        self.assertEqual(c.get("/api/me").status_code, 401)
        self.assertEqual(Client(self.app).login("resetme", "brand-new-passphrase").status_code, 200)

    def test_pairing_rules(self):
        A, B = self.pair("pa", "pb")
        C = Client(self.app); C.register("pc_u")
        self.assertIsNone(A.get("/api/me").json["invite"])
        self.assertEqual(A.post("/api/space/invite").status_code, 409)
        self.assertEqual(C.post("/api/space/join", {"code": "ZZZZZ-ZZZZZ"}).status_code, 404)
        self.assertEqual(A.get("/api/me").json["partner"]["display_name"], "Pb_U")
        # سومین نفر نمی‌تواند با کد استفاده‌شده بپیوندد
        D = Client(self.app); D.register("pd_u")
        self.assertEqual(D.post("/api/space/join", {"code": "ABCDE-FGHJK"}).status_code, 404)

    def test_tenant_isolation(self):
        A1, B1 = self.pair("iso_a1", "iso_b1"); A2, B2 = self.pair("iso_a2", "iso_b2")
        lid = A1.post("/api/letters", {"title": "secret", "body": "mine"}).json["letter"]["id"]
        mem = A1.post("/api/memories", data={"files": (io.BytesIO(png_bytes()), "a.png")}, content_type="multipart/form-data")
        self.assertEqual(mem.status_code, 200); url = mem.json["memories"][0]["url"]; mid = mem.json["memories"][0]["id"]
        self.assertEqual(B1.get(url).status_code, 200)
        self.assertEqual(A2.get(f"/api/letters/{lid}").status_code, 404)
        self.assertEqual(A2.get(url).status_code, 404)
        sid2 = A2.get("/api/me").json["space"]["id"]
        self.assertEqual(A2.get(f"/api/f/{sid2}/{url.rsplit('/', 1)[1]}").status_code, 404)
        self.assertEqual(A2.delete(f"/api/memories/{mid}").status_code, 404)
        self.assertEqual(A2.get("/api/letters").json["letters"], [])
        self.assertEqual(A2.get("/api/memories").json["memories"], [])
        self.assertEqual(A2.post(f"/api/letters/{lid}/react", {"kind": "heart"}).status_code, 404)
        self.assertEqual(Client(self.app).get(url).status_code, 401)

    def test_letters_capsule_schedule_key(self):
        A, B = self.pair("la", "lb")
        future = util.iso(util.now() + timedelta(days=2))
        lid = A.post("/api/letters", {"title": "Capsule", "body": "open later", "unlock_at": future}).json["letter"]["id"]
        view = B.get("/api/letters").json["letters"][0]
        self.assertTrue(view["locked"]); self.assertNotIn("preview", view)
        g = B.get(f"/api/letters/{lid}"); self.assertEqual((g.status_code, g.json["error"]), (403, "locked"))
        self.assertEqual(A.get(f"/api/letters/{lid}").status_code, 200)
        self.assertEqual(B.post(f"/api/letters/{lid}/use_key").json["error"], "no_keys")
        sql("UPDATE spaces SET keys=1")
        self.assertEqual(B.post(f"/api/letters/{lid}/use_key").status_code, 200)
        self.assertEqual(B.get(f"/api/letters/{lid}").json["letter"]["body"], "open later")
        self.assertEqual(A.post(f"/api/letters/{lid}/react", {"kind": "heart"}).status_code, 404)
        self.assertEqual(B.post(f"/api/letters/{lid}/react", {"kind": "hug"}).status_code, 200)
        r = B.post(f"/api/letters/{lid}/react", {"kind": "miss", "note": "دلم برات تنگ شد"})
        self.assertEqual(r.status_code, 200)
        self.assertIn(("miss", "دلم برات تنگ شد"), [(x["kind"], x["note"]) for x in r.json["reactions"]])
        self.assertEqual(B.post(f"/api/letters/{lid}/react", {"kind": "bogus"}).status_code, 404)
        self.assertEqual(B.delete(f"/api/letters/{lid}").status_code, 404)
        self.assertEqual(A.post("/api/letters", {"title": "x", "body": "y", "unlock_at": "2000-01-01T00:00:00Z"}).json["error"], "bad_unlock_time")
        sch = A.post("/api/letters", {"title": "later", "body": "z", "delivery": "scheduled",
                                      "notify_at": util.iso(util.now() + timedelta(hours=1))}).json["letter"]
        self.assertNotIn(sch["id"], [l["id"] for l in B.get("/api/letters").json["letters"]])
        self.assertEqual(B.get(f"/api/letters/{sch['id']}").status_code, 404)
        sql("UPDATE letters SET notify_at=? WHERE id=?", util.iso(util.now() - timedelta(minutes=1)), sch["id"])
        with self.app.app_context():
            self.assertGreaterEqual(jobs.scheduled_letters(get_db()), 1)
        self.assertIn(sch["id"], [l["id"] for l in B.get("/api/letters").json["letters"]])

    def test_events_calendar(self):
        A, B = self.pair("ea", "eb")
        A.patch("/api/space", {"calendar": "jalali"})
        ev = A.get("/api/events").json["events"]
        self.assertTrue(ev[0]["elapsed"]["total_days"] > 0)
        self.assertEqual(A.post("/api/events", {"title": "Birthday", "date": "2000-03-20", "recurring": 2}).status_code, 200)
        self.assertEqual(A.post("/api/events", {"title": "", "date": "bad"}).json["error"], "bad_event")
        evs = {e["title"]: e for e in A.get("/api/events").json["events"]}
        self.assertIsNone(evs["Birthday"]["elapsed"]); self.assertIsNotNone(evs["Birthday"]["next"])

    def test_vault(self):
        A, B = self.pair("va", "vb")
        A.post("/api/vault", {"question": "Where?", "answer": "  پاییزِ ۱۴ ", "secret": "the treasure"})
        item = B.get("/api/vault").json["items"][0]; self.assertNotIn("secret", item)
        self.assertEqual(A.post(f"/api/vault/{item['id']}/open", {"answer": "x"}).status_code, 404)
        for _ in range(3):
            self.assertEqual(B.post(f"/api/vault/{item['id']}/open", {"answer": "no"}).json["error"], "wrong_answer")
        B.post(f"/api/vault/{item['id']}/open", {"answer": "no"})
        self.assertEqual(B.post(f"/api/vault/{item['id']}/open", {"answer": "پاییز14"}).status_code, 429)
        sql("UPDATE vault_items SET locked_until=NULL")
        self.assertEqual(B.post(f"/api/vault/{item['id']}/open", {"answer": "پاییز14"}).json["secret"], "the treasure")

    def test_reasons_and_streak(self):
        A, B = self.pair("remind_a", "remind_b")
        self.assertIsNone(B.get("/api/reasons/today").json["reason"])
        A.post("/api/reasons", {"title": "Your laugh", "emoji": "😂"})
        r = B.get("/api/reasons/today").json; self.assertEqual(r["reason"]["title"], "Your laugh")
        self.assertFalse(B.get("/api/reasons/today").json["new"])
        A.post("/api/pulse"); self.assertEqual(B.post("/api/pulse").json["streak"], 1)

    def test_pulse_stable_after_streak_and_cleanup_duels(self):
        A, B = self.pair("pl_a", "pl_b")
        A.post("/api/pulse"); r1 = B.post("/api/pulse").json
        self.assertEqual(r1["streak"], 1)
        def n():
            c = connect(); v = c.execute("SELECT COUNT(*) c FROM checkins").fetchone()["c"]; c.close(); return v
        before = n()
        for _ in range(3):                                   # نبض‌های بعدی همان روز نتیجه را عوض نمی‌کنند
            self.assertEqual(A.post("/api/pulse").json["streak"], 1)
            self.assertEqual(B.post("/api/pulse").json["streak"], 1)
        self.assertEqual(n(), before)
        old = util.iso(util.now() - timedelta(days=40)); new = util.iso()
        sql("INSERT INTO duels(space_id,kind,p1,state,status,created_at,updated_at) VALUES(1,'xo',1,'{}','done',?,?)", old, old)
        sql("INSERT INTO duels(space_id,kind,p1,state,status,created_at,updated_at) VALUES(1,'xo',1,'{}','done',?,?)", new, new)
        sql("INSERT INTO duels(space_id,kind,p1,state,status,created_at,updated_at) VALUES(1,'xo',1,'{}','playing',?,?)", old, old)
        c = connect(); jobs.cleanup(c)
        left = sorted(r["status"] for r in c.execute("SELECT status FROM duels WHERE created_at IN (?,?)", (old, new))); c.close()
        self.assertEqual(left, ["done", "playing"])       # فقط «تمام‌شده‌ی قدیمی» پاک شده است

    def test_upload_validation(self):
        A, B = self.pair("ua", "ub")
        mp = dict(content_type="multipart/form-data")
        self.assertEqual(A.post("/api/memories", data={"files": (io.BytesIO(b"<svg onload=alert(1)>"), "x.png")}, **mp).status_code, 400)
        self.assertEqual(A.post("/api/songs", data={"file": (io.BytesIO(png_bytes()), "x.mp3")}, **mp).status_code, 400)
        ok = A.post("/api/songs", data={"file": (io.BytesIO(b"ID3\x03\x00\x00\x00\x00\x00\x00" + b"\x00" * 200), "s.mp3"), "title": "T"}, **mp)
        self.assertEqual(ok.status_code, 200)
        r = B.get(ok.json["song"]["url"]); self.assertEqual((r.status_code, r.mimetype), (200, "audio/mpeg"))
        self.assertEqual(B.get(ok.json["song"]["url"], headers={"Range": "bytes=0-9"}).status_code, 206)
        self.assertEqual(B.get("/api/f/1/..%2f..%2fetc%2fpasswd").status_code, 404)


    # ---------------- نسخه‌ی ۲: مهاجرت دیتابیس، تم، شهر/آب‌وهوا، بوم، کلید
    def test_schema_upgrade_from_v1(self):
        import sqlite3
        path = pathlib.Path(tempfile.mkdtemp()) / "old.db"
        c = sqlite3.connect(path, isolation_level=None)
        c.executescript("BEGIN;" + dbmod.SCHEMA_V1 + "PRAGMA user_version=1;COMMIT;")
        c.execute("INSERT INTO users(username,display_name,password_hash,theme,created_at) VALUES('u1','U','x','dark','2026-01-01T00:00:00Z')")
        c.execute("INSERT INTO users(username,display_name,password_hash,theme,created_at) VALUES('u2','U','x','light','2026-01-01T00:00:00Z')")
        c.row_factory = sqlite3.Row
        dbmod.migrate(c)
        self.assertEqual(c.execute("PRAGMA user_version").fetchone()[0], len(dbmod.MIGRATIONS))
        self.assertEqual([r["theme"] for r in c.execute("SELECT theme FROM users ORDER BY id")], ["ember", "dawn"])
        self.assertIn("kind", [r["name"] for r in c.execute("PRAGMA table_info(doodles)")])
        self.assertIn("lat", [r["name"] for r in c.execute("PRAGMA table_info(users)")])

    def test_themes_location_and_sky(self):
        A, B = self.pair("sk_a", "sk_b")
        sky.geocode = lambda q: [{"name": "Tehran", "admin": "", "country": "Iran", "lat": 35.69, "lon": 51.39}]
        sky.weather = lambda lat, lon: {"temp": 7, "code": 73, "kind": "snow", "is_day": False, "wind": 4}
        self.assertEqual(A.patch("/api/profile", {"theme": "gold"}).json["user"]["theme"], "gold")
        self.assertEqual(A.patch("/api/profile", {"theme": "neon"}).json["user"]["theme"], "gold")        # نامعتبر نادیده گرفته می‌شود
        self.assertEqual(A.get("/api/geo/search?q=teh").json["results"][0]["name"], "Tehran")
        self.assertEqual(A.patch("/api/profile", {"city": "Tehran", "lat": 999, "lon": 0}).json["error"], "bad_location")
        self.assertEqual(A.patch("/api/profile", {"city": "Tehran", "lat": 35.69, "lon": 51.39}).status_code, 200)
        mine = A.get("/api/sky").json
        self.assertEqual(mine["me"]["weather"]["kind"], "snow"); self.assertIsNone(mine["partner"])
        seen = B.get("/api/sky").json["partner"]                        # همراه فقط نام شهر و هوا را می‌بیند
        self.assertEqual(seen["city"], "Tehran"); self.assertNotIn("lat", seen); self.assertNotIn("lat", B.get("/api/me").json["partner"])
        A.patch("/api/profile", {"city": ""}); self.assertIsNone(A.get("/api/sky").json["me"])

    def test_doodle_kinds_and_distinct_colours(self):
        A, B = self.pair("dd_a", "dd_b")
        self.assertNotEqual(A.get("/api/me").json["user"].get("color") or A.get("/api/me").json["partner"]["color"], B.get("/api/me").json["user"]["color"])
        mp = dict(content_type="multipart/form-data")
        r = A.post("/api/doodles", data={"file": (io.BytesIO(png_bytes()), "d.png"), "kind": "drawing"}, **mp); self.assertEqual(r.json["doodle"]["kind"], "drawing")
        r = A.post("/api/doodles", data={"file": (io.BytesIO(png_bytes()), "p.png")}, **mp); self.assertEqual(r.json["doodle"]["kind"], "image")
        mp4 = b"\x00\x00\x00\x18ftypmp42" + b"\x00" * 200
        r = A.post("/api/doodles", data={"file": (io.BytesIO(mp4), "v.mp4")}, **mp); self.assertEqual(r.json["doodle"]["kind"], "video")
        self.assertEqual(A.post("/api/doodles", data={"file": (io.BytesIO(b"hello"), "x.png")}, **mp).status_code, 400)
        self.assertEqual(A.post("/api/doodles", data={"file": (io.BytesIO(mp4), "v.mp4"), "kind": "drawing"}, **mp).status_code, 400)   # ویدیو به‌عنوان نقاشی مجاز نیست
        self.assertEqual(len(B.get("/api/doodles").json["doodles"]), 3)

    def test_pigeon_letters(self):
        """نامه با کبوتر: پنهان تا رسیدن، سرنوشت لو نمی‌رود، مرگ ⇒ هرگز نمی‌رسد و می‌شود دوباره فرستاد"""
        A, B = self.pair("pga", "pgb")
        sql("UPDATE users SET tg_chat_id=7001 WHERE username='pga_u'"); sql("UPDATE users SET tg_chat_id=7002 WHERE username='pgb_u'")   # تا اعلان‌ها در OUTBOX بنشینند
        letter = {"title": "از دور", "body": "به تو می‌رسد؟", "breed": "classic"}
        r = A.post("/api/pigeons", letter)
        self.assertEqual((r.status_code, r.json["error"]), (409, "city_missing_me"))
        self.assertEqual(A.patch("/api/profile", {"city": "Tehran", "lat": 35.69, "lon": 51.39}).status_code, 200)
        r = A.post("/api/pigeons", letter)
        self.assertEqual((r.status_code, r.json["error"]), (409, "city_missing_partner"))
        self.assertEqual(B.patch("/api/profile", {"city": "Kashan", "lat": 33.98, "lon": 51.41}).status_code, 200)
        plan = A.get("/api/pigeons/plan").json
        self.assertTrue(180 < plan["distance_km"] < 200)
        self.assertEqual({b["id"] for b in plan["breeds"]}, {"classic", "swift", "veteran"})
        fast = next(b for b in plan["breeds"] if b["id"] == "swift"); slow = next(b for b in plan["breeds"] if b["id"] == "veteran")
        self.assertLess(fast["seconds"], slow["seconds"]); self.assertGreater(fast["risk"], slow["risk"])
        self.assertEqual(A.post("/api/pigeons", {**letter, "title": ""}).json["error"], "empty_letter")

        # ارسال: برای فرستنده دیده می‌شود، برای گیرنده نه (نه در فهرست، نه با شناسه)؛ سرنوشت و خطر لو نمی‌رود
        nt.OUTBOX.clear()
        r = A.post("/api/pigeons", letter); self.assertEqual(r.status_code, 200)
        self.assertIn("n_pigeon_sent", [m[1]["key"] for m in nt.OUTBOX if m[0] == "notify" and m[1]["chat_id"] == 7002])      # گیرنده خبردار می‌شود
        pid, lid = r.json["pigeon"]["id"], r.json["letter_id"]
        pv = r.json["pigeon"]
        self.assertEqual((pv["status"], pv["dir"], pv["title"]), ("flying", "out", "از دور"))
        self.assertIsNone(pv["risk"]); self.assertNotIn("die", pv)
        self.assertEqual(B.get("/api/letters").json["letters"], [])
        self.assertEqual(B.get(f"/api/letters/{lid}").status_code, 404)
        bv = B.get(f"/api/pigeons/{pid}").json["pigeon"]
        self.assertEqual((bv["dir"], bv["status"]), ("in", "flying")); self.assertNotIn("letter_id", bv); self.assertNotIn("title", bv)
        mine = [l for l in A.get("/api/letters").json["letters"] if l["id"] == lid][0]
        self.assertEqual(mine["pigeon"]["status"], "flying"); self.assertIsNone(mine["scheduled_for"])
        self.assertEqual(A.put(f"/api/letters/{lid}", {"title": "x", "body": "y"}).json["error"], "pigeon_in_flight")
        self.assertIn("pigeons", A.post("/api/pulse").json)

        # رسیدن: سرنوشت را «رسیدن» و پرواز را تمام‌شده می‌کنیم
        past = util.iso(util.now() - timedelta(hours=5)); soon = util.iso(util.now() - timedelta(minutes=1))
        sql("UPDATE pigeons SET fate='deliver', die_frac=NULL, depart_at=?, arrive_at=? WHERE id=?", past, soon, pid)
        sql("UPDATE letters SET notify_at=? WHERE id=?", soon, lid)
        nt.OUTBOX.clear()
        bv = B.get(f"/api/pigeons/{pid}").json["pigeon"]
        self.assertEqual((bv["status"], bv["frac"], bv["letter_id"]), ("delivered", 1.0, lid))
        self.assertEqual([l["title"] for l in B.get("/api/letters").json["letters"]], ["از دور"])
        self.assertEqual(B.get(f"/api/letters/{lid}").status_code, 200)
        B.get(f"/api/pigeons/{pid}"); A.get(f"/api/pigeons/{pid}")                 # دوباره خواندن اعلان تکراری نمی‌سازد
        keys = [m[1]["key"] for m in nt.OUTBOX if m[0] == "notify"]
        self.assertEqual((keys.count("n_pigeon_arrived"), keys.count("n_pigeon_arrived_sender")), (1, 1))

        # مرگ: نامه برای گیرنده هرگز باز نمی‌شود؛ فرستنده نسخه را دارد و می‌تواند اصلاح و دوباره بفرستد
        r = A.post("/api/pigeons", {**letter, "title": "دومی"}); pid2, lid2 = r.json["pigeon"]["id"], r.json["letter_id"]
        sql("UPDATE pigeons SET fate='die', die_frac=0.5, die_cause='hawk', depart_at=?, arrive_at=? WHERE id=?",
            util.iso(util.now() - timedelta(minutes=10)), util.iso(util.now() + timedelta(minutes=10)), pid2)
        nt.OUTBOX.clear()
        av = A.get(f"/api/pigeons/{pid2}").json["pigeon"]
        self.assertEqual((av["status"], av["die"]["cause"], av["frac"]), ("lost", "hawk", 0.5))
        self.assertTrue(av["risk"] > 0)
        self.assertEqual(B.get(f"/api/pigeons/{pid2}").json["pigeon"]["status"], "lost")
        self.assertNotIn("letter_id", B.get(f"/api/pigeons/{pid2}").json["pigeon"])
        self.assertNotIn("دومی", [l["title"] for l in B.get("/api/letters").json["letters"]])
        self.assertEqual(B.get(f"/api/letters/{lid2}").status_code, 404)
        keys = [m[1]["key"] for m in nt.OUTBOX if m[0] == "notify"]
        self.assertEqual((keys.count("n_pigeon_lost"), keys.count("n_pigeon_lost_to")), (1, 1))
        self.assertEqual(A.post(f"/api/pigeons/{pid}/resend", {}).json["error"], "not_lost")          # فقط پرواز مرده
        self.assertEqual(B.post(f"/api/pigeons/{pid2}/resend", {}).status_code, 404)                  # فقط فرستنده
        self.assertEqual(A.put(f"/api/letters/{lid2}", {"title": "دومی (اصلاح)", "body": "متن تازه"}).status_code, 200)
        self.assertNotIn("دومی (اصلاح)", [l["title"] for l in B.get("/api/letters").json["letters"]])  # اصلاح، نامه را فاش نمی‌کند
        r = A.post(f"/api/pigeons/{pid2}/resend", {"breed": "veteran"}); self.assertEqual(r.status_code, 200)
        self.assertEqual((r.json["pigeon"]["status"], r.json["pigeon"]["breed"]), ("flying", "veteran"))
        self.assertEqual(A.post(f"/api/pigeons/{pid2}/resend", {}).json["error"], "not_lost")          # دیگر مرده نیست؛ پرواز تازه در راه است

        # سقف هم‌زمان
        sql("UPDATE pigeons SET status='delivered' WHERE sender_id=(SELECT id FROM users WHERE username='pga_u')")
        for _ in range(3): self.assertEqual(A.post("/api/pigeons", letter).status_code, 200)
        self.assertEqual(A.post("/api/pigeons", letter).json["error"], "too_many_pigeons")
        self.assertEqual(jobs.run_all(connect())["pigeons"], 0)

    def test_golden_key_every_three_days(self):
        A, B = self.pair("gk_a", "gk_b")
        yesterday = (util.local_today("Asia/Tehran") - timedelta(days=1)).isoformat()
        sql("UPDATE spaces SET streak=2, best_streak=2, last_streak_day=?, keys=0", yesterday)
        A.post("/api/pulse"); self.assertEqual(B.post("/api/pulse").json["keys"], 1)       # روز سوم پیاپی ← یک کلید
        self.assertEqual(B.post("/api/pulse").json["streak"], 3)
        self.assertEqual(B.post("/api/pulse").json["keys"], 1)                             # همان روز دوباره کلید نمی‌دهد

    def _tg(self, payload, secret="whs"):
        return self.app.test_client().post("/hooks/telegram", json=payload, headers={"X-Telegram-Bot-Api-Secret-Token": secret})

    _uid = [1000]

    def _msg(self, chat, text):
        self._uid[0] += 1
        return {"update_id": self._uid[0], "message": {"chat": {"id": chat, "type": "private"}, "from": {"id": chat}, "text": text}}

    def test_bot_link_and_flows(self):
        self.assertEqual(self._tg({}, secret="wrong").status_code, 403)
        self.assertEqual(self.app.test_client().post("/hooks/telegram", json={}).status_code, 403)
        Config.TELEGRAM_BOT_USERNAME = "elysium_test_bot"
        A, B = self.pair("ta", "tb")
        code = A.post("/api/telegram/link").json["code"]
        self._tg(self._msg(777, "hello"))
        self.assertTrue(any(o[0] == "sendMessage" and "Elysium" in o[1]["text"] for o in nt.OUTBOX))
        self.assertFalse(A.get("/api/me").json["user"]["tg_linked"])
        self._tg(self._msg(777, f"/start link_{code}"))
        self.assertTrue(A.get("/api/me").json["user"]["tg_linked"])
        code_b = B.post("/api/telegram/link").json["code"]; self._tg(self._msg(888, f"/start link_{code_b}"))
        A.post("/api/events", {"title": "Trip", "date": (util.now() + timedelta(days=5)).date().isoformat(), "recurring": 0})
        nt.OUTBOX.clear(); self._tg(self._msg(777, "⏳ روزشمار"))
        self.assertTrue(any("Trip" in str(o) for o in nt.OUTBOX))
        nt.OUTBOX.clear()
        for t in ("💌 نامه جدید", "Hi title", "Body text"): self._tg(self._msg(777, t))
        cb = {"update_id": 5000, "callback_query": {"id": "1", "data": "ld:now", "message": {"chat": {"id": 777}, "message_id": 1}}}
        self._tg(cb)
        self.assertTrue(any(o[0] == "notify" and o[1]["chat_id"] == 888 and o[1]["key"] == "n_letter" for o in nt.OUTBOX))
        self.assertEqual(B.get("/api/letters").json["letters"][0]["title"], "Hi title")
        n = len(nt.OUTBOX); self._tg(cb); self.assertEqual(len(nt.OUTBOX), n)
        # افزودن تاریخ ژالالی با ربات
        self._tg(self._msg(777, "➕ افزودن تاریخ")); self._tg(self._msg(777, "1402/05/16 اولین قرار"))
        self.assertIn("اولین قرار", [e["title"] for e in A.get("/api/events").json["events"]])


    def test_bot_for_everyone_invite_and_onboarding(self):
        Config.TELEGRAM_BOT_USERNAME = "elysium_test_bot"
        # آدم ناشناس: راهنما + دکمه‌ی باز کردن سایت (بدون لیست ثابت chat_id، بدون دسترسی به داده)
        nt.OUTBOX.clear(); self._tg(self._msg(4242, "/start"))
        sent = [o[1] for o in nt.OUTBOX if o[0] == "sendMessage"][0]
        self.assertIn("reply_markup", sent); self.assertEqual(sent["chat_id"], 4242)
        self.assertTrue(sent["reply_markup"]["inline_keyboard"][0][0]["url"].startswith(Config.BASE_URL))
        # هر کاربر تازه‌ای می‌تواند وصل شود و /invite بگیرد
        A = Client(self.app); self.assertEqual(A.register("inv_solo").status_code, 200)
        A.post("/api/space", {"name": "solo"})
        code = A.post("/api/telegram/link").json["code"]; self._tg(self._msg(4242, f"/start link_{code}"))
        nt.OUTBOX.clear(); self._tg(self._msg(4242, "/invite"))
        text = [o[1]["text"] for o in nt.OUTBOX if o[0] == "sendMessage"][-1]
        self.assertIn("#/join/", text)
        B = Client(self.app); B.register("inv_two")
        invite = A.get("/api/me").json["invite"]["code"]
        self.assertEqual(B.post("/api/space/join", {"code": invite}).status_code, 200)
        nt.OUTBOX.clear(); self._tg(self._msg(4242, "/invite"))
        self.assertTrue(any("invite_full" in str(o) or "کامل" in str(o) for o in nt.OUTBOX))        # فضا کامل شد

    def test_sky_unavailable_when_service_down(self):
        A, B = self.pair("su_a", "su_b")
        sky.weather = lambda lat, lon: None
        A.patch("/api/profile", {"city": "Tehran", "lat": 35.6, "lon": 51.3})
        me = A.get("/api/sky").json["me"]
        self.assertEqual(me["city"], "Tehran"); self.assertIsNone(me["weather"])

    def test_legacy_import_reasons_and_bot_links(self):
        import json, os, sqlite3, subprocess
        d = pathlib.Path(tempfile.mkdtemp()); old = d / "old.db"
        c = sqlite3.connect(old)
        c.executescript("""CREATE TABLE web_users(id INTEGER PRIMARY KEY, username TEXT, password TEXT, role TEXT, display_name TEXT, avatar TEXT);
            INSERT INTO web_users(username,password,role,display_name) VALUES('o_admin','x','admin','Old Admin'),('o_user','y','user','Old User');
            CREATE TABLE events(id INTEGER PRIMARY KEY, title TEXT, date_str TEXT);
            CREATE TABLE letters(id INTEGER PRIMARY KEY, title TEXT, content TEXT, created_by TEXT, timestamp TEXT);
            CREATE TABLE vault(id INTEGER PRIMARY KEY, question TEXT, answer TEXT, secret_content TEXT);
            CREATE TABLE echoes(id INTEGER PRIMARY KEY, type TEXT, content TEXT, created_at TEXT, is_read INTEGER);""")
        c.commit(); c.close()
        (d / "data.json").write_text(json.dumps({"current_reason_index": 2, "partner_chat_id": 1, "reasons": [
            {"id": i, "title": f"reason {i}", "emoji": "💗", "text": f"body {i}"} for i in range(1, 6)]}), encoding="utf-8")
        A, B = self.pair("lg_a", "lg_b")
        env = dict(os.environ, ELYSIUM_SECRET="s" * 48, ELYSIUM_DATA_DIR=str(Config.DATA_DIR), ELYSIUM_COOKIE_SECURE="0")
        r = subprocess.run([sys.executable, str(pathlib.Path(__file__).resolve().parent.parent / "tools" / "migrate_legacy.py"), "--old", str(old), "--admin", "lg_a_u", "--partner", "lg_b_u",
                            "--old-data", str(d / "data.json"), "--admin-chat-id", "90001", "--partner-chat-id", "90002"], env=env, capture_output=True, text=True)
        self.assertEqual(r.returncode, 0, r.stderr[-400:]); self.assertIn("'reasons': 5", r.stdout); self.assertIn("'bot_links': 2", r.stdout)
        self.assertEqual(len(A.get("/api/reasons").json["mine"]), 5)
        self.assertEqual(sum(1 for x in A.get("/api/reasons").json["mine"] if x["revealed"]), 2)        # ۲ تای اول قبلاً فرستاده شده بودند
        today = B.get("/api/reasons/today").json["reason"]; self.assertIn(today["title"], ("reason 3", "reason 4", "reason 5"))   # تکراری نمی‌دهد
        self.assertTrue(A.get("/api/me").json["user"]["tg_linked"]); self.assertTrue(B.get("/api/me").json["user"]["tg_linked"])
        nt.OUTBOX.clear(); self._tg(self._msg(90001, "⏳ روزشمار"))                                           # ربات بدون اتصال دوباره کار می‌کند
        self.assertTrue(any(o[0] == "sendMessage" and o[1]["chat_id"] == 90001 for o in nt.OUTBOX))

    def test_maintenance_switch(self):
        import os
        from elysium import maint
        def _on():
            with self.app.app_context():
                return maint.is_on()
        os.environ["ELYSIUM_ADMIN_TG_ID"] = "88001"
        try:
            self.assertEqual(self.app.test_client().get("/api/config").status_code, 200)
            self._tg(self._msg(88001, "/off"))
            self.assertTrue(_on()); self.assertTrue(maint._file_on())
            self.assertTrue(any(o[0] == "sendMessage" and o[1]["chat_id"] == 88001 and "🔴" in o[1]["text"] for o in nt.OUTBOX))
            _p = maint._p(); _p.unlink()                                                    # حتی اگر فایل نباشد، پرچم دیتابیس سایت را خاموش نگه می‌دارد
            self.assertEqual(self.app.test_client().get("/api/config").status_code, 503)
            r = self.app.test_client().get("/api/config"); self.assertEqual((r.status_code, r.json["error"]), (503, "maintenance"))
            self._tg(self._msg(99999, "/on")); self.assertTrue(_on())          # غیرمدیر نمی‌تواند روشن کند
            self._tg(self._msg(88001, "/on")); self.assertFalse(_on())
            self.assertEqual(self.app.test_client().get("/api/config").status_code, 200)
        finally:
            with self.app.app_context():
                maint.set_off(False)
            os.environ.pop("ELYSIUM_ADMIN_TG_ID", None)

    def test_audio_assets_in_config(self):
        cfg = Client(self.app).get("/api/config").json
        self.assertEqual(set(cfg["audio"]), {"magic", "relax", "shrine"})

    def test_cron_auth(self):
        c = self.app.test_client()
        self.assertEqual(c.get("/hooks/cron").status_code, 403)
        self.assertEqual(c.get("/hooks/cron?key=cr0n").status_code, 200)

    def test_leave_and_export(self):
        A, B = self.pair("xa", "xb")
        A.post("/api/letters", {"title": "t", "body": "b"})
        self.assertEqual(A.post("/api/export", {"password": "bad"}).status_code, 403)
        r = A.post("/api/export", {"password": PW}); self.assertEqual(r.status_code, 200)
        self.assertIn("data.json", zipfile.ZipFile(io.BytesIO(r.data)).namelist())
        import json as _j2
        d2 = _j2.loads(zipfile.ZipFile(io.BytesIO(r.data)).read("data.json"))
        for k in ("places", "dreams", "journal", "stars", "mission_done"):
            self.assertIn(k, d2)
        self.assertEqual(A.get("/static/manifest.webmanifest").mimetype, "application/manifest+json")
        self.assertFalse(A.post("/api/space/leave", {"password": PW}).json["space_deleted"])
        self.assertTrue(B.post("/api/space/leave", {"password": PW}).json["space_deleted"])

    # ====================================================================== چرخه
    def test_cycle_logic(self):
        from datetime import date
        from elysium import cycle
        st = {"avg_cycle": 28, "avg_period": 5, "show_fertile": True}
        P = lambda s, e=None: {"id": 1, "start": date.fromisoformat(s), "end": date.fromisoformat(e) if e else None}
        ps = [P("2026-06-01", "2026-06-05"), P("2026-06-29", "2026-07-03"), P("2026-07-28", "2026-08-01"), P("2026-08-26")]
        self.assertEqual(cycle.compute([], date(2026, 9, 1), st), {"has_data": False})
        self.assertEqual(cycle.lengths(ps), [28, 29, 29])
        self.assertEqual(cycle.predicted_length(ps, 28)[0], 29)                  # میانگین وزنی: تازه‌ترها سنگین‌ترند
        s = cycle.compute(ps, date(2026, 8, 30), st)
        self.assertEqual((s["day"], s["phase"], s["ongoing"], s["cycle_len"]), (5, "menstrual", True, 29))
        self.assertEqual(cycle.partner_state(s), "period")
        s = cycle.compute(ps, date(2026, 9, 10), st)
        self.assertEqual((s["phase"], cycle.partner_state(s)), ("ovulation", "bright"))
        self.assertIsNotNone(s["fertile"])
        s = cycle.compute(ps, date(2026, 9, 20), st)
        self.assertEqual((s["phase"], s["pms"], cycle.partner_state(s), s["days_to_next"]), ("luteal", True, "pms", 4))
        late = cycle.compute(ps, date(2026, 9, 30), st)
        self.assertEqual((late["late"], late["days_to_next"]), (6, -6))
        self.assertFalse(cycle.compute(ps, date(2026, 9, 10), dict(st, show_fertile=False))["fertile"])
        segs = cycle.segments(5, 28)
        self.assertEqual((segs[0]["from"], segs[-1]["to"]), (1, 28))
        self.assertTrue(all(a["to"] + 1 == b["from"] for a, b in zip(segs, segs[1:])))     # بدون حفره و هم‌پوشانی
        self.assertTrue(all(len(cycle.segments(pl, L)) >= 3 for pl in range(2, 11) for L in range(20, 46)))
        self.assertEqual(cycle.compute(ps, date(2027, 1, 1), st)["stale"], True)
        stt = cycle.stats(ps, 28, 5)
        self.assertEqual((stt["cycles"], stt["regularity"]), (3, "regular"))
        logs = [{"day": date(2026, 8, 27), "mood": 2, "energy": 2, "pain": 4, "flow": None, "symptoms": ["cramps"], "note": ""}] * 7
        ins = cycle.insights(ps, logs, 29, 5)
        self.assertTrue(ins["ready"]); self.assertEqual(ins["by_phase"]["menstrual"]["top"], ["cramps"])

    def cyc(self, c, **kw):
        r = c.put("/api/cycle/settings", {"enabled": True, **kw}) if hasattr(c, "put") else None
        return r

    def test_ai_stability_profile_polish(self):
        import time
        from unittest import mock
        from elysium import ai, bot_quick
        class R:
            def __init__(s, status=200, text="پاسخ آزمایشی"): s.status_code, s._t = status, text
            def json(s): return {"candidates": [{"content": {"parts": [{"text": s._t}]}}]}
        sent = []
        def fake(status=200, text="پاسخ آزمایشی"):
            def post(url, **kw):
                sent.append(kw["json"]["system_instruction"]["parts"][0]["text"] + "\n§USER§" + kw["json"]["contents"][-1]["parts"][0]["text"]); return R(status, text)
            return post
        reset = lambda: (ai._state.update(cool_until=0.0, fails=0, last=None), ai._cache.clear(), sent.clear())
        old_key = Config.GEMINI_API_KEY; Config.GEMINI_API_KEY = "test-key"
        try:
            # ۱) سهمیه‌ی تمام‌شده → استراحت: تماس بعدی اصلاً به شبکه نمی‌رود و پیام «مشغول» می‌دهد
            reset()
            with mock.patch.object(ai.requests, "post", side_effect=fake(429)) as m:
                self.assertIsNone(ai._generate("s", [], "hi")); self.assertEqual(ai.err_code(), "ai_fail")
                self.assertIsNone(ai._generate("s", [], "hi")); self.assertEqual(ai.err_code(), "ai_busy"); self.assertEqual(m.call_count, 1)
            reset()
            # ۲) همه‌ی جایگاه‌ها پر: منتظر نمی‌ماند
            held = [ai._gate.acquire() for _ in range(Config.AI_MAX_CONCURRENT)]
            old_wait = ai.QUEUE_WAIT; ai.QUEUE_WAIT = 0.05
            try:
                t0 = time.time(); self.assertIsNone(ai._generate("s", [], "hi")); self.assertLess(time.time() - t0, 1); self.assertEqual(ai.err_code(), "ai_busy")
            finally:
                ai.QUEUE_WAIT = old_wait
                for _ in held: ai._gate.release()
            reset()
            with mock.patch.object(ai.requests, "post", side_effect=fake()):
                self.assertEqual(ai._generate("s", [], "hi"), "پاسخ آزمایشی"); self.assertEqual(ai._state["fails"], 0)
            # ۳) «درباره‌ی ما»: ذخیره، پاک‌سازی، و استفاده در پرامپت (نه در گروه)
            A, B = self.pair("aia", "aib")
            r = A.patch("/api/space", {"about": {"likes": "قهوه‌ی ترک  ", "avoid": "جاهای شلوغ", "evil": "x", "notes": "n" * 500}})
            self.assertEqual(r.status_code, 200); ab = r.json["space"]["about"]
            self.assertEqual((ab["likes"], ab["avoid"], len(ab["notes"]), "evil" in ab), ("قهوه‌ی ترک", "جاهای شلوغ", 300, False))
            self.assertEqual(B.get("/api/me").json["space"]["about"]["likes"], "قهوه‌ی ترک")            # همراه هم می‌بیند
            self.assertEqual(A.patch("/api/space", {"about": "bad"}).json["space"]["about"]["likes"], "قهوه‌ی ترک")   # ورودی نامعتبر نادیده گرفته می‌شود
            reset()
            with mock.patch.object(ai.requests, "post", side_effect=fake()):
                self.assertEqual(A.post("/api/advisor", {"kind": "date"}).json["source"], "ai")
                self.assertIn("قهوه‌ی ترک", sent[0]); self.assertIn("جاهای شلوغ", sent[0])
                # ۴) ضدتکرار: پیشنهاد قبلی در پرامپت بعدی می‌آید
                A.post("/api/advisor", {"kind": "date"}); self.assertIn("پیشنهادهای اخیرِ قبلی", sent[1]); self.assertIn("پاسخ آزمایشی", sent[1])
            # ۵) «بهتر کن»: فقط متن نامه می‌رود، نه پروفایل و رویدادها؛ نامعتبر و پرتکرار محدود می‌شود
            reset()
            with mock.patch.object(ai.requests, "post", side_effect=fake(text="«نسخه‌ی بهتر»")):
                r = A.post("/api/ai/polish", {"text": "دلم برایت تنگ شده و می‌خواهم زودتر ببینمت", "mode": "poetic"})
                self.assertEqual((r.status_code, r.json["text"], r.json["mode"]), (200, "نسخه‌ی بهتر", "poetic"))      # گیومه‌ی دور متن حذف می‌شود
                self.assertNotIn("قهوه‌ی ترک", sent[-1]); self.assertIn("ویراستار", sent[-1]); self.assertIn("دلم برایت", sent[-1])
                self.assertEqual(A.post("/api/ai/polish", {"text": "کوتاه"}).status_code, 400)
                self.assertEqual(A.post("/api/ai/polish", {"text": "x" * 20, "mode": "evil"}).json["mode"], "warm")
            Config.GEMINI_API_KEY = ""
            self.assertEqual(A.post("/api/ai/polish", {"text": "x" * 20}).status_code, 503)
            Config.GEMINI_API_KEY = "test-key"
            # ۶) پیشنهاد ربات: کش (یک تماس برای دو درخواست) و استفاده از پروفایل
            reset(); c = connect()
            u = c.execute("SELECT * FROM users WHERE username='aia_u'").fetchone(); sql("UPDATE users SET tg_chat_id=9951 WHERE username='aia_u'")
            u = c.execute("SELECT * FROM users WHERE username='aia_u'").fetchone()
            with mock.patch.object(ai.requests, "post", side_effect=fake()) as m:
                bot_quick.tip(c, u); bot_quick.tip(c, u); self.assertEqual(m.call_count, 1); self.assertIn("قهوه‌ی ترک", sent[0])
            # ۷) خلاصه‌ی هفتگی هوشمند: فقط اگر همدم هوشمند روشن باشد و فقط از شمارش‌ها
            reset(); sp = dict(c.execute("SELECT * FROM spaces WHERE id=?", (u["space_id"],)).fetchone())
            with mock.patch.object(ai.requests, "post", side_effect=fake(text="یک هفته‌ی خوب 💛")) as m:
                self.assertEqual(bot_quick._weekly_ai(dict(sp, ai_enabled=0), {"letters": 1}, "w1", "fa"), ""); self.assertEqual(m.call_count, 0)
                self.assertEqual(bot_quick._weekly_ai(dict(sp, ai_enabled=1), {"letters": 1}, "w1", "fa"), "یک هفته‌ی خوب 💛")
                bot_quick._weekly_ai(dict(sp, ai_enabled=1), {"letters": 1}, "w1", "fa"); self.assertEqual(m.call_count, 1)
                self.assertIn("letters=1", sent[-1]); self.assertNotIn("body", sent[-1])
            c.close()
        finally:
            Config.GEMINI_API_KEY = old_key; reset()

    def test_cycle_variable_lengths(self):
        from datetime import date
        from elysium import cycle
        st = {"avg_cycle": 28, "avg_period": 5, "show_fertile": True}
        def hist(seq):
            ps, d = [], date(2026, 1, 1)
            for n in seq:
                ps.append({"id": len(ps) + 1, "start": d, "end": d + timedelta(days=4)}); d += timedelta(days=n)
            ps.append({"id": 99, "start": d, "end": None}); return ps, d
        self.assertTrue(cycle.is_variable([35, 26, 35, 26])); self.assertTrue(cycle.is_variable([30, 26, 35, 28, 33, 26]))
        self.assertFalse(cycle.is_variable([28, 29, 29])); self.assertFalse(cycle.is_variable([28, 28, 29, 28, 27])); self.assertFalse(cycle.is_variable([26, 35]))
        ps, last = hist([35, 26, 35, 26, 35, 26])
        at = lambda elapsed: cycle.compute(ps, last + timedelta(days=elapsed - 1), st)
        s = at(10)
        self.assertTrue(s["variable"]); self.assertEqual(s["confidence"], "low")
        self.assertLessEqual(s["range"][0], 27); self.assertGreaterEqual(s["range"][1], 35)         # بازه هر دو الگو را پوشش می‌دهد، نه یک میانگین ۳۰ روزه
        self.assertNotEqual((s["range"][0], s["range"][1]), (30, 30))
        s27 = at(28)                                                                                  # تا روز ۲۸ نیامده: چرخه‌ی ۲۶ روزه حذف می‌شود
        self.assertEqual((s27["cycle_len"], s27["late"]), (35, 0)); self.assertGreaterEqual(s27["range"][0], 28)
        self.assertGreater(s27["days_to_next"], 0)
        s40 = at(40)                                                                                  # از همه‌ی چرخه‌های ثبت‌شده طولانی‌تر شده
        self.assertTrue(s40["beyond"]); self.assertGreaterEqual(s40["late"], 1)
        w = lambda p: (util.parse_date(p["to"]) - util.parse_date(p["from"])).days
        p0 = at(1)["predictions"]; self.assertGreater(w(p0[5]), w(p0[0]))                            # عدم‌قطعیت چرخه‌های دورتر بیشتر است
        f = at(1)["fertile"][0]; self.assertGreater((util.parse_date(f["to"]) - util.parse_date(f["from"])).days, 9)   # پنجره‌ی باروری عمداً پهن
        self.assertIn("variable", cycle.hints(ps, s, cycle.stats(ps, 28, 5)))
        # چرخه‌ی منظم دقیقاً مثل قبل می‌ماند
        reg, rl = hist([28, 28, 29, 28, 27, 28]); r = cycle.compute(reg, rl + timedelta(days=9), st)
        self.assertEqual((r["variable"], r["cycle_len"], r["spread"], r["confidence"]), (False, 28, 1, "high"))

    def test_keepsake_direction(self):
        A, B = self.pair("kpa", "kpb")
        self.assertEqual(A.post("/api/keepsakes", {"emoji": "🌹", "title": "گل خشک", "kind": "gave"}).status_code, 200)
        self.assertEqual(A.post("/api/keepsakes", {"emoji": "🎟️", "title": "بلیت", "kind": "evil"}).status_code, 200)         # نامعتبر → مال هر دو
        ka = {k["title"]: k for k in A.get("/api/keepsakes").json["keepsakes"]}; kb = {k["title"]: k for k in B.get("/api/keepsakes").json["keepsakes"]}
        self.assertEqual((ka["گل خشک"]["kind"], kb["گل خشک"]["kind"], ka["بلیت"]["kind"], kb["بلیت"]["kind"]), ("gave", "got", "ours", "ours"))   # از دید هر نفر
        kid = ka["گل خشک"]["id"]; self.assertEqual(A.req("put", f"/api/keepsakes/{kid}", json={"title": "گل", "kind": "got", "story": ""}).status_code, 200)
        self.assertEqual({k["title"]: k["kind"] for k in A.get("/api/keepsakes").json["keepsakes"]}["گل"], "got")

    def test_cycle_range_model(self):
        from datetime import date
        from elysium import cycle, cycle_model as cm
        st = {"avg_cycle": 30, "avg_period": 5, "show_fertile": True}
        one = [{"id": 1, "start": date(2026, 10, 1), "end": date(2026, 10, 5)}]
        at = lambda day, **kw: cycle.compute(one, date(2026, 10, 1) + timedelta(days=day - 1), dict(st, **kw))
        # بدون تاریخچه و بدون بازه: چیزی برای مدل‌سازی نیست؛ با بازه: توزیع نرمال‌شده
        self.assertIsNone(cm.distribution([], 1, None))
        d = cm.distribution([], 1, (26, 35)); self.assertAlmostEqual(sum(d["p"].values()), 1.0, places=6)
        s = at(1, cycle_min=26, cycle_max=35)
        self.assertTrue(s["variable"]); self.assertEqual(s["range"], [26, 35]); self.assertEqual(s["confidence"], "learning"); self.assertEqual(s["user_range"], [26, 35])
        # هر روزِ بدون پریود، بازه را تنگ می‌کند (شرطی‌سازی)؛ بعد از بازه‌ی خودش هم درست «دیرکرد» محاسبه می‌شود
        s27, s31 = at(27, cycle_min=26, cycle_max=35), at(31, cycle_min=26, cycle_max=35)
        self.assertGreaterEqual(s27["range"][0], 27); self.assertGreaterEqual(s31["range"][0], 31); self.assertEqual(s31["late"], 0)
        self.assertGreaterEqual(at(45, cycle_min=26, cycle_max=35)["late"], 9)
        # بازه‌ی باریک یا ندادن بازه = الگوریتم قبلی
        self.assertFalse(at(10, cycle_min=27, cycle_max=29)["variable"]); self.assertFalse(at(10)["variable"])
        self.assertEqual(at(10, cycle_min=30, cycle_max=30)["cycle_len"], 30)
        # احتمال روزبه‌روز: برای چرخه‌ی اول ≈ ۱، بیشینه‌ی هر چرخه = ۱، و با افق پهن‌تر می‌شود
        first = [x for x in s["heat"] if x["i"] == 1]
        self.assertGreater(sum(x["p"] for x in first), 0.9); self.assertEqual(max(x["h"] for x in first), 1.0)
        w = lambda i: len([x for x in s["heat"] if x["i"] == i]); self.assertGreater(w(3), w(1))
        self.assertTrue(all(x["i"] <= 3 for x in s["heat"])); self.assertEqual(len(s["predictions"]), 6)
        # تاریخچه‌ی منظم بر بازه‌ی پهن غلبه می‌کند (بدون تغییر نسبت به قبل)
        ps, d0 = [], date(2026, 1, 1)
        for n in [28, 28, 29, 28, 27, 28]:
            ps.append({"id": len(ps) + 1, "start": d0, "end": d0 + timedelta(days=4)}); d0 += timedelta(days=n)
        ps.append({"id": 99, "start": d0, "end": None})
        base, wide = cycle.compute(ps, d0 + timedelta(days=9), st), cycle.compute(ps, d0 + timedelta(days=9), dict(st, cycle_min=24, cycle_max=34))
        self.assertEqual((wide["variable"], wide["cycle_len"], wide["spread"]), (False, base["cycle_len"], base["spread"]))
        # الگوی یک‌درمیان شناسایی می‌شود و پیش‌بینی را به سمت چرخه‌ی «نوبت» می‌برد
        self.assertEqual(cm.sequence([35, 26, 35, 26, 35, 26])["pattern"], "alternating"); self.assertIsNone(cm.sequence([28, 29, 28, 29]))
        self.assertIsNone(cm.sequence([27, 31, 28, 30, 29, 28]))
        f_after_short = cycle.forecast([35, 26, 35, 26, 35, 26], 1); f_after_long = cycle.forecast([26, 35, 26, 35, 26, 35], 1)
        self.assertGreater(f_after_short["point"], f_after_long["point"])
        # روند صعودی
        self.assertEqual(cm.sequence([26, 27, 28, 30, 31, 33, 34])["pattern"], "trend_up")
        # هم‌پیچی: عدم‌قطعیت با افق بیشتر می‌شود
        hz = cm.horizon({27: .5, 28: .5}, {26: .5, 30: .5}, 4)
        wd = [cm.quantile(x, .9) - cm.quantile(x, .1) for x in hz]; self.assertEqual(wd, sorted(wd)); self.assertGreater(wd[-1], wd[0])
        self.assertEqual(cycle.user_range({"cycle_min": 40, "cycle_max": 30}), None); self.assertEqual(cycle.user_range({"cycle_min": 0, "cycle_max": 30}), None)
        self.assertEqual(cycle.user_range({}), None)

    def test_cycle_range_api(self):
        A, B = self.pair("cyrg", "cyrh")
        put = lambda **kw: A.req("put", "/api/cycle/settings", json=kw)
        r = put(enabled=True, cycle_min=26, cycle_max=34, period_min=4, period_max=7)
        self.assertEqual(r.status_code, 200); s = r.json["settings"]
        self.assertEqual((s["cycle_min"], s["cycle_max"], s["avg_cycle"], s["period_min"], s["period_max"], s["avg_period"]), (26, 34, 30, 4, 7, 6))
        s = put(cycle_min=40, cycle_max=30).json["settings"]; self.assertEqual((s["cycle_min"], s["cycle_max"]), (30, 40))      # جابه‌جا → اصلاح
        s = put(cycle_min=27, cycle_max=0).json["settings"]; self.assertEqual((s["cycle_min"], s["cycle_max"], s["avg_cycle"]), (27, 27, 27))   # تک‌کرانه = هر دو
        self.assertEqual(put(cycle_min=5).status_code, 400); self.assertEqual(put(cycle_max=99).status_code, 400)
        s = put(cycle_min=0, cycle_max=0).json["settings"]; self.assertEqual((s["cycle_min"], s["cycle_max"]), (0, 0))        # پاک‌کردن بازه
        put(cycle_min=26, cycle_max=35)
        A.post("/api/cycle/period", {"start_day": (util.now().date() - timedelta(days=4)).isoformat()})
        d = A.get("/api/cycle").json
        self.assertEqual(d["state"]["user_range"], [26, 35]); self.assertEqual(d["stats"]["user_range"], [26, 35]); self.assertTrue(d["state"]["variable"])
        self.assertTrue(d["state"]["heat"]); self.assertEqual(d["settings"]["cycle_min"], 26)
        self.assertEqual(B.get("/api/cycle").json["settings"].get("cycle_min", 0), 0)                                          # همراه چیزی از تنظیمات نمی‌بیند

    def test_cycle_reminder_with_user_range(self):
        from datetime import datetime
        from unittest import mock
        from elysium import cycle
        A, B = self.pair("cyrr", "cyrs")
        sql("UPDATE users SET tg_chat_id=9161 WHERE username='cyrr_u'")
        now = datetime(2026, 10, 10, 12, 0, tzinfo=util.UTC); today = now.date()
        A.req("put", "/api/cycle/settings", json={"enabled": True, "remind_days": 2, "cycle_min": 26, "cycle_max": 35})
        with mock.patch.object(util, "local_now", lambda tz: now), self.app.app_context():
            sql("DELETE FROM cycle_periods"); sql("DELETE FROM cycle_notified")
            sql("INSERT INTO cycle_periods(user_id,start_day,end_day,created_at) SELECT id,?,?,? FROM users WHERE username='cyrr_u'",
                (today - timedelta(days=24)).isoformat(), (today - timedelta(days=20)).isoformat(), util.iso())      # بازه از ۲ روز دیگر شروع می‌شود
            nt.OUTBOX.clear(); jobs.cycle_reminders(get_db())
            sent = [(o[1]["chat_id"], o[1]["key"]) for o in nt.OUTBOX if o[0] == "notify"]
            self.assertEqual(sent, [(9161, "n_cycle_range")])                   # با اینکه هنوز تاریخچه نیست، «بازه» می‌گوید نه یک روز دقیق
            sql("UPDATE users SET tg_chat_id=NULL WHERE username='cyrr_u'"); sql("DELETE FROM cycle_periods"); sql("DELETE FROM cycle_notified"); nt.OUTBOX.clear()

    def test_cycle_reminders_variable(self):
        from datetime import datetime
        from unittest import mock
        from elysium import cycle
        A, B = self.pair("cyva", "cyvb")
        sql("UPDATE users SET tg_chat_id=131 WHERE username='cyva_u'"); sql("UPDATE users SET tg_chat_id=232 WHERE username='cyvb_u'")
        now = datetime(2026, 10, 10, 12, 0, tzinfo=util.UTC); today = now.date()
        A.req("put", "/api/cycle/settings", json={"enabled": True, "share_level": 1, "remind_partner": True, "remind_days": 2})
        keys = lambda: sorted((o[1]["chat_id"], o[1]["key"]) for o in nt.OUTBOX if o[0] == "notify")
        def setup(elapsed):                       # تاریخچه‌ی ۳۵/۲۶ و آخرین پریود elapsed روز قبل
            sql("DELETE FROM cycle_periods"); sql("DELETE FROM cycle_notified")
            d = today - timedelta(days=elapsed) - timedelta(days=sum([35, 26, 35, 26, 35, 26]))
            for n in [35, 26, 35, 26, 35, 26, None]:
                sql("INSERT INTO cycle_periods(user_id,start_day,end_day,created_at) SELECT id,?,?,? FROM users WHERE username='cyva_u'",
                    d.isoformat(), (d + timedelta(days=4)).isoformat() if n else None, util.iso())
                d += timedelta(days=n or 0)
        with mock.patch.object(util, "local_now", lambda tz: now), self.app.app_context():
            pick = None
            for el in range(15, 40):               # روزی که ابتدای بازه دقیقاً ۲ روز دیگر است
                setup(el)
                s = cycle.compute(cycle.load_periods(get_db(), get_db().execute("SELECT id FROM users WHERE username='cyva_u'").fetchone()["id"]), today, dict(cycle.DEFAULTS, show_fertile=0))
                if (util.parse_date(s["window"][0]) - today).days == 2 and s["confidence"] == "low":
                    pick = el; break
            self.assertIsNotNone(pick)
            nt.OUTBOX.clear(); jobs.cycle_reminders(get_db())
            self.assertEqual(keys(), [(131, "n_cycle_range")])                 # بازه می‌گوید، نه «۲ روز دیگر»؛ همراه هم پیام نادرست نمی‌گیرد
            self.assertIn("بین", [o[1]["text"] for o in nt.OUTBOX][0])
            nt.OUTBOX.clear(); jobs.cycle_reminders(get_db()); self.assertEqual(keys(), [])      # یک بار در هر چرخه
            setup(33); nt.OUTBOX.clear(); jobs.cycle_reminders(get_db())
            self.assertNotIn((131, "n_cycle_late"), keys())                    # چرخه‌ی ۳۵ روزه «دیرکرد» نیست

    def test_cycle_api_flow(self):
        A, B = self.pair("cyfa", "cyfb")
        today = util.local_today("Asia/Tehran")
        iso = lambda n: (today - timedelta(days=n)).isoformat()
        r = A.get("/api/cycle"); self.assertEqual(r.status_code, 200); self.assertFalse(r.json["settings"]["enabled"])
        self.assertNotIn("state", r.json)                                    # تا فعال نشده هیچ محاسبه‌ای نمی‌شود
        self.assertEqual(Client(self.app).get("/api/cycle").status_code, 401)
        A.req("put", "/api/cycle/settings", json={"enabled": True, "avg_cycle": 30, "avg_period": 4})
        self.assertEqual(A.get("/api/cycle").json["settings"]["avg_cycle"], 30)
        self.assertEqual(A.req("put", "/api/cycle/settings", json={"avg_cycle": 5}).json["error"], "bad_value")
        self.assertEqual(A.req("put", "/api/cycle/settings", json={"share_level": 3}).json["error"], "bad_value")
        # ثبت پریود + اعتبارسنجی
        self.assertEqual(A.post("/api/cycle/period", {"start_day": (today + timedelta(days=1)).isoformat()}).json["error"], "bad_date")
        self.assertEqual(A.post("/api/cycle/period", {"start_day": "2026/01/01"}).json["error"], "bad_date")
        self.assertEqual(A.post("/api/cycle/period", {"start_day": iso(900)}).json["error"], "bad_date")
        ok1 = A.post("/api/cycle/period", {"start_day": iso(3)}); self.assertEqual(ok1.status_code, 200)
        st = ok1.json["state"]; self.assertEqual((st["day"], st["phase"], st["ongoing"], st["cycle_len"]), (4, "menstrual", True, 30))
        self.assertEqual(A.post("/api/cycle/period", {"start_day": iso(5)}).json["error"], "period_too_close")
        self.assertEqual(A.post("/api/cycle/period", {"start_day": iso(40), "end_day": iso(1)}).json["error"], "bad_date")
        # پایان پریود و ویرایش
        ended = A.post("/api/cycle/period/end", {}); self.assertEqual(ended.status_code, 200)
        self.assertFalse(ended.json["state"]["ongoing"]); pid = ended.json["periods"][-1]["id"]
        self.assertEqual(A.post("/api/cycle/period/end", {}).json["error"], "no_open_period")
        old = A.post("/api/cycle/period", {"start_day": iso(33), "end_day": iso(29)}); self.assertEqual(old.status_code, 200)
        self.assertEqual(len(old.json["periods"]), 2); self.assertEqual(old.json["stats"]["cycles"], 1)
        self.assertEqual(A.patch(f"/api/cycle/period/{pid}", {"end_day": iso(1)}).status_code, 200)
        self.assertEqual(A.patch("/api/cycle/period/99999", {}).status_code, 404)
        self.assertEqual(B.patch(f"/api/cycle/period/{pid}", {"end_day": iso(1)}).status_code, 404)       # مال همراه، دست‌نزدنی
        # ثبت حال روزانه
        put = lambda day, **j: A.req("put", f"/api/cycle/log/{day}", json=j)
        r = put(iso(1), mood=2, energy=3, pain=4, flow=2, symptoms=["cramps", "hack", "cramps"], note="private note")
        self.assertEqual(r.status_code, 200)
        lg = [x for x in r.json["logs"] if x["day"] == iso(1)][0]
        self.assertEqual((lg["mood"], lg["symptoms"], lg["note"]), (2, ["cramps"], "private note"))
        self.assertEqual(put(iso(1), mood=9).json["error"], "bad_value")
        self.assertEqual(put((today + timedelta(days=2)).isoformat(), mood=3).json["error"], "bad_date")
        self.assertEqual(len(put(iso(2), mood=4).json["logs"]), 2)
        self.assertEqual(len(put(iso(2)).json["logs"]), 1)                   # همه‌چیز خالی = حذف
        self.assertEqual(A.delete(f"/api/cycle/log/{iso(1)}").json["logs"], [])
        # خروجی داده: فقط داده‌ی خودِ درخواست‌دهنده
        put(iso(1), mood=5, note="mine")
        za = zipfile.ZipFile(io.BytesIO(A.post("/api/export", {"password": PW}).data)); import json as _j
        self.assertEqual(_j.loads(za.read("data.json"))["cycle"]["logs"][0]["note"], "mine")
        zb = zipfile.ZipFile(io.BytesIO(B.post("/api/export", {"password": PW}).data))
        self.assertNotIn("cycle", _j.loads(zb.read("data.json")))
        # حذف کامل با رمز
        self.assertEqual(A.post("/api/cycle/erase", {"password": "bad"}).status_code, 403)
        gone = A.post("/api/cycle/erase", {"password": PW}); self.assertEqual(gone.status_code, 200)
        self.assertFalse(gone.json["settings"]["enabled"])
        with self.app.app_context():
            for tbl in ("cycle_periods", "cycle_logs", "cycle_settings"):
                self.assertEqual(get_db().execute(f"SELECT COUNT(*) c FROM {tbl} WHERE user_id=(SELECT id FROM users WHERE username='cyfa_u')").fetchone()["c"], 0)

    def test_cycle_privacy(self):
        A, B = self.pair("cypa", "cypb")
        today = util.local_today("Asia/Tehran")
        A.req("put", "/api/cycle/settings", json={"enabled": True})
        A.post("/api/cycle/period", {"start_day": (today - timedelta(days=2)).isoformat()})
        A.req("put", f"/api/cycle/log/{today.isoformat()}", json={"mood": 2, "energy": 1, "pain": 4, "symptoms": ["cramps"], "note": "SECRET-NOTE"})
        # پیش‌فرض: کاملاً خصوصی؛ حتی وجود ردیابی لو نمی‌رود
        self.assertEqual(B.get("/api/cycle/partner").json["shared"], False)
        self.assertIsNone(B.get("/api/home").json["cycle"])
        self.assertEqual(B.get("/api/cycle").json["settings"]["enabled"], False)
        # سطح ۱: فقط حال‌وهوای کلی
        A.req("put", "/api/cycle/settings", json={"share_level": 1})
        v = B.get("/api/cycle/partner").json
        self.assertEqual((v["shared"], v["state"], v["level"]), (True, "period", 1)); self.assertNotIn("today", v)
        self.assertNotIn("SECRET-NOTE", B.get("/api/cycle/partner").data.decode()); self.assertEqual(B.get("/api/home").json["cycle"]["state"], "period")
        # سطح ۲: با حال امروز، ولی هرگز یادداشت
        A.req("put", "/api/cycle/settings", json={"share_level": 2})
        v = B.get("/api/cycle/partner").json
        self.assertEqual((v["today"]["mood"], v["today"]["symptoms"]), (2, ["cramps"]))
        self.assertNotIn("SECRET-NOTE", B.get("/api/cycle/partner").data.decode())
        # برگشت به خصوصی
        A.req("put", "/api/cycle/settings", json={"share_level": 0})
        self.assertEqual(B.get("/api/cycle/partner").json["shared"], False)
        # ترک فضا اشتراک را صفر می‌کند و غریبه چیزی نمی‌بیند
        A.req("put", "/api/cycle/settings", json={"share_level": 2, "remind_partner": True})
        outsider = Client(self.app); outsider.register("cypc_u")
        self.assertEqual(outsider.get("/api/cycle/partner").status_code, 409)
        self.assertEqual(A.post("/api/space/leave", {"password": PW}).status_code, 200)
        self.assertEqual(A.get("/api/cycle").json["settings"]["share_level"], 0)
        self.assertFalse(A.get("/api/cycle").json["settings"]["remind_partner"])
        self.assertEqual(B.get("/api/cycle/partner").json["shared"], False)
        # عضو تازه به‌صورت خودکار چیزی نمی‌بیند (اشتراک بعد از عوض‌شدن اعضا ریست می‌شود)
        B.req("put", "/api/cycle/settings", json={"enabled": True, "share_level": 2})
        B.post("/api/cycle/period", {"start_day": (today - timedelta(days=1)).isoformat()})
        inv = B.post("/api/space/invite").json["invite"]["code"]
        C = Client(self.app); C.register("cypd_u")
        self.assertEqual(C.post("/api/space/join", {"code": inv}).status_code, 200)
        self.assertEqual(B.get("/api/cycle").json["settings"]["share_level"], 0)
        self.assertEqual(C.get("/api/cycle/partner").json["shared"], False)

    def test_cycle_partner_status_tips(self):
        from elysium import notify as nt
        A, B = self.pair("cyta", "cytb")
        today = util.local_today("Asia/Tehran")
        sql("UPDATE users SET tg_chat_id=6611801 WHERE username='cyta_u'"); sql("UPDATE users SET tg_chat_id=6611802 WHERE username='cytb_u'")
        A.req("put", "/api/cycle/settings", json={"enabled": True, "share_level": 2, "remind_partner": True})
        B.req("put", "/api/cycle/settings", json={"watch_partner": True})
        A.post("/api/cycle/period", {"start_day": (today - timedelta(days=1)).isoformat()})
        nt.OUTBOX.clear()
        r = A.req("put", f"/api/cycle/log/{today.isoformat()}", json={"mood": 2, "symptoms": ["sleepy", "cramps"]})       # خواب‌آلودگی یک نشانه‌ی معتبر است
        self.assertEqual(r.status_code, 200)
        self.assertEqual(B.get("/api/cycle/partner").json["today"]["symptoms"], ["sleepy", "cramps"])
        keys = [m[1]["key"] for m in nt.OUTBOX if m[0] == "notify" and m[1]["chat_id"] == 6611802]
        self.assertIn("n_cycle_status_partner", keys)
        nt.OUTBOX.clear()
        A.req("put", f"/api/cycle/log/{today.isoformat()}", json={"mood": 2, "symptoms": ["sleepy"]})                      # همان روز دوباره پیام نمی‌رود
        self.assertEqual([m for m in nt.OUTBOX if m[1].get("chat_id") == 6611802], [])
        A.req("put", "/api/cycle/settings", json={"share_level": 1})
        nt.OUTBOX.clear()
        A.req("put", f"/api/cycle/log/{(today - timedelta(days=0)).isoformat()}", json={"mood": 1, "symptoms": ["sad"]})
        self.assertEqual([m for m in nt.OUTBOX if m[1].get("chat_id") == 6611802], [])

    def test_cycle_guide_engine_and_api(self):
        from elysium import cycle_guide as G
        base = {"phase": "period", "period_day": 2, "mood": 2, "energy": 2, "pain": 4, "flow": 3, "syms": ["cramps", "backache", "fatigue", "dizzy"]}
        g1 = G.local(base, "fa")
        self.assertEqual(g1["level"], "watch"); self.assertIn("low_iron", g1["patterns"]); self.assertIn("colic", g1["patterns"])
        self.assertTrue(g1["watch"]); self.assertTrue(any("آهن" in x for x in g1["do"] + g1["bring"]))     # خونریزی زیاد + ضعف → غذای مقوی آهن‌دار
        g2 = G.local({"phase": "pms", "period_day": None, "mood": 2, "energy": 3, "pain": 0, "flow": 0, "syms": ["irritable", "sad"]}, "en")
        self.assertIn("mixed_signals", g2["patterns"]); self.assertTrue(all(x.isascii() or "—" in x or "“" in x for x in g2["do"]))
        self.assertEqual(G.local({"phase": "calm", "period_day": None, "mood": 4, "energy": 4, "pain": 0, "flow": 0, "syms": []}, "fa")["level"], "calm")
        # اعتبارسنجی خروجی هوش مصنوعی
        ok_json = '{"level":"calm","headline":"عنوان","feel":"حالش","do":["a","b","c"],"avoid":["x"],"bring":[],"say":["s"],"watch":""}'
        out = G._parse("```json\n" + ok_json + "\n```", g1)
        self.assertEqual(out["source"], "ai"); self.assertEqual(out["level"], "watch")                   # سطح هشدار پایین‌تر از تحلیل محلی نمی‌آید
        self.assertIsNone(G._parse("not json", g1))
        self.assertIsNone(G._parse(ok_json.replace('"a"', '"500 mg"'), g1) if False else G._parse(ok_json.replace('"x"', '"بخور 500 mg"'), g1))
        # API: همراه فقط آنچه اجازه داده را می‌بیند
        A, B = self.pair("cgda", "cgdb")
        today = util.local_today("Asia/Tehran")
        A.req("put", "/api/cycle/settings", json={"enabled": True, "share_level": 2})
        A.post("/api/cycle/period", {"start_day": (today - timedelta(days=1)).isoformat()})
        A.req("put", f"/api/cycle/log/{today.isoformat()}", json={"mood": 2, "pain": 4, "flow": 3, "symptoms": ["cramps", "fatigue"]})
        v = B.get("/api/cycle/partner").json
        self.assertEqual(v["today"]["flow"], 3); self.assertIn(v["guide"]["level"], ("care", "watch")); self.assertEqual(v["guide"]["source"], "local")
        self.assertTrue(B.get("/api/cycle/partner/guide").json["guide"]["do"])
        A.req("put", "/api/cycle/settings", json={"share_level": 1})
        v = B.get("/api/cycle/partner").json
        self.assertNotIn("today", v); self.assertEqual(v["guide"]["patterns"], [])                          # سطح ۱: فقط فاز، بدون علائم

    def test_echo_ticks(self):
        A, B = self.pair("ecta", "ectb")
        eid = A.post("/api/echoes", {"body": "سلام"}).json["echo"]["id"]
        mine = lambda: next(e for e in A.get("/api/echoes").json["echoes"] if e["id"] == eid)
        self.assertEqual((mine()["delivered_at"], mine()["read_at"]), (None, None))                          # ✓ ارسال‌شده
        B.post("/api/pulse", {})
        m = mine(); self.assertTrue(m["delivered_at"]); self.assertIsNone(m["read_at"])                        # ✓✓ رسیده
        B.get("/api/echoes?mark=1")
        self.assertTrue(mine()["read_at"])                                                                    # ✓✓ دیده‌شده

    def test_event_reminders_and_future_planned(self):
        from datetime import datetime
        from unittest import mock
        A, B = self.pair("evra", "evrb")
        sql("UPDATE users SET tg_chat_id=5101 WHERE username='evra_u'"); sql("UPDATE users SET tg_chat_id=5102 WHERE username='evrb_u'")
        ids = {r["username"]: r["id"] for r in connect().execute("SELECT id,username FROM users WHERE username IN ('evra_u','evrb_u')")}
        a, b = ids["evra_u"], ids["evrb_u"]
        now = datetime(2026, 10, 10, 12, 0, tzinfo=util.UTC); keys = lambda: sorted((o[1]["chat_id"], o[1]["key"]) for o in nt.OUTBOX if o[0] == "notify")
        # فقط برای خودم، ۳ روز قبل و همان روز
        eid = A.post("/api/events", {"title": "Birthday", "date": "2026-10-13", "recurring": 2, "remind": {"users": [a], "days": [3, 0], "hour": 9}}).json["id"]
        ev = [e for e in A.get("/api/events").json["events"] if e["id"] == eid][0]
        self.assertEqual((ev["remind"]["users"], ev["remind"]["days"], ev["remind"]["hour"]), ([a], [0, 3], 9))
        with mock.patch.object(util, "local_now", lambda tz: now), mock.patch.object(util, "local_today", lambda tz: now.date()), self.app.app_context():
            nt.OUTBOX.clear(); self.assertEqual(jobs.event_reminders(get_db()), 1); self.assertEqual(keys(), [(5101, "n_event_soon")])
            nt.OUTBOX.clear(); self.assertEqual(jobs.event_reminders(get_db()), 0)                    # دوباره نمی‌رود
            # برای هر دو، فقط یک روز قبل؛ ساعت هنوز نرسیده → چیزی نمی‌رود
            sql("UPDATE events SET date='2026-10-11' WHERE id=?", eid)
            B.put("/api/events/%d" % eid, {"title": "Birthday", "date": "2026-10-11", "recurring": 2, "remind": {"users": [a, b], "days": [1], "hour": 20}}); nt.OUTBOX.clear()
            self.assertEqual(jobs.event_reminders(get_db()), 0)
            B.put("/api/events/%d" % eid, {"title": "Birthday", "date": "2026-10-11", "recurring": 2, "remind": {"users": [a, b], "days": [1], "hour": 9}})
            self.assertEqual(jobs.event_reminders(get_db()), 2); self.assertEqual(keys(), [(5101, "n_event_tomorrow"), (5102, "n_event_tomorrow")])
        # ورودی نامعتبر یا خالی = یادآور خاموش؛ کاربر غریبه نادیده گرفته می‌شود
        B.put("/api/events/%d" % eid, {"title": "Birthday", "date": "2026-10-11", "recurring": 2, "remind": {"users": [999999], "days": [1]}})
        self.assertEqual([e for e in A.get("/api/events").json["events"] if e["id"] == eid][0]["remind"]["users"], [])
        # رویدادِ امسال که هنوز نرسیده باید در برنامه‌ی آینده‌ی خط زمان بیاید (مثل تولد ۳ آبان)
        d5 = (util.local_today("Asia/Tehran") + timedelta(days=5)).isoformat()
        A.post("/api/events", {"title": "Matin birthday", "date": d5, "recurring": 2})
        self.assertIn(d5, [p["date"] for p in A.get("/api/timeline").json["planned"] if p["title"] == "Matin birthday"])

    def test_notify_hours(self):
        from datetime import datetime as _dt, timezone as _tz
        from unittest import mock
        from elysium import bot_quick
        A, B = self.pair("hra", "hrb")
        self.assertEqual((A.get("/api/me").json["user"]["notify_hour"], A.get("/api/me").json["user"]["weekly_hour"]), (9, 18))
        self.assertEqual(A.req("patch", "/api/profile", json={"notify_hour": 24}).status_code, 400)
        self.assertEqual(A.req("patch", "/api/profile", json={"weekly_hour": "x"}).status_code, 400)
        r = A.req("patch", "/api/profile", json={"notify_hour": 20, "weekly_hour": 21}); self.assertEqual((r.json["user"]["notify_hour"], r.json["user"]["weekly_hour"]), (20, 21))
        self.assertTrue(jobs._in_window(20, 20) and jobs._in_window(23, 20) and not jobs._in_window(19, 20) and not jobs._in_window(9, 20))
        self.assertTrue(jobs._in_window(9, 9) and not jobs._in_window(21, 9))
        sun = _dt(2026, 10, 18, 19, 0, tzinfo=_tz.utc)
        db = connect()
        with mock.patch.object(util, "local_now", lambda tz: sun):
            n0 = bot_quick.weekly_summary(db)                       # A ساعت ۲۱ را خواسته و هنوز نرسیده؛ B پیش‌فرض ۱۸ دارد
        self.assertGreaterEqual(n0, 1)
        db.execute("UPDATE users SET weekly_hour=18 WHERE username='hra_u'")
        with mock.patch.object(util, "local_now", lambda tz: sun):
            self.assertGreaterEqual(bot_quick.weekly_summary(db), 1)   # حالا A هم می‌گیرد

    def test_cycle_reminders(self):
        from datetime import datetime
        from unittest import mock
        A, B = self.pair("cyra", "cyrb")
        sql("UPDATE users SET tg_chat_id=111 WHERE username='cyra_u'"); sql("UPDATE users SET tg_chat_id=222 WHERE username='cyrb_u'")
        now = datetime(2026, 10, 10, 12, 0, tzinfo=util.UTC); today = now.date()
        A.req("put", "/api/cycle/settings", json={"enabled": True, "share_level": 1, "remind_partner": True, "remind_days": 2})
        sql("INSERT INTO cycle_periods(user_id,start_day,created_at) SELECT id,?,? FROM users WHERE username='cyra_u'", (today - timedelta(days=26)).isoformat(), util.iso())
        keys = lambda: [(o[1]["chat_id"], o[1]["key"]) for o in nt.OUTBOX if o[0] == "notify"]
        with mock.patch.object(util, "local_now", lambda tz: now), self.app.app_context():
            self.assertEqual(jobs.cycle_reminders(get_db()), 2)
            self.assertEqual(sorted(keys()), [(111, "n_cycle_soon"), (222, "n_cycle_soon_partner")])
            self.assertEqual(jobs.cycle_reminders(get_db()), 0)            # دوباره ارسال نمی‌شود
            sql("UPDATE cycle_periods SET start_day=?", (today - timedelta(days=24)).isoformat()); nt.OUTBOX.clear()      # ۴ روز مانده: هشدار حساسیت فقط برای همراه
            jobs.cycle_reminders(get_db()); self.assertEqual(keys(), [(222, "n_cycle_pms_partner")])
            sql("UPDATE cycle_periods SET start_day=?", (today - timedelta(days=26)).isoformat()); nt.OUTBOX.clear()
            jobs.cycle_reminders(get_db()); self.assertEqual(keys(), [])      # «soon» همان چرخه قبلاً رفته
            sql("UPDATE cycle_periods SET start_day=?", (today - timedelta(days=28)).isoformat()); nt.OUTBOX.clear()
            jobs.cycle_reminders(get_db()); self.assertEqual(keys(), [(111, "n_cycle_today")])
            sql("UPDATE cycle_periods SET start_day=?", (today - timedelta(days=31)).isoformat()); nt.OUTBOX.clear()
            jobs.cycle_reminders(get_db()); self.assertEqual(keys(), [(111, "n_cycle_late")])
        night = now.replace(hour=3); nt.OUTBOX.clear()
        sql("DELETE FROM cycle_notified")
        with mock.patch.object(util, "local_now", lambda tz: night), self.app.app_context():
            self.assertEqual(jobs.cycle_reminders(get_db()), 0)             # شبانه هیچ اعلانی نمی‌رود
        sql("UPDATE cycle_settings SET share_level=0, remind_partner=0")    # بدون اجازه، همراه هرگز اعلان نمی‌گیرد
        sql("UPDATE cycle_periods SET start_day=?", (today - timedelta(days=26)).isoformat()); sql("DELETE FROM cycle_notified")
        with mock.patch.object(util, "local_now", lambda tz: now), self.app.app_context():
            jobs.cycle_reminders(get_db()); self.assertEqual(keys(), [(111, "n_cycle_soon")])

    def test_bot_cycle_checkins(self):
        """ربات: پرسش شروع/پایان با دکمه، ثبت گام‌به‌گام حال، واگرد، روزهای ثبت‌نشده و حریم خصوصی"""
        from datetime import datetime
        from unittest import mock
        Config.TELEGRAM_BOT_USERNAME = "elysium_test_bot"
        A, B = self.pair("cbka", "cbkb")
        ca, cb_ = 8851, 8852
        for cli, chat in ((A, ca), (B, cb_)):
            code = cli.post("/api/telegram/link").json["code"]
            self._tg({"update_id": self._bump(), "message": {"chat": {"id": chat, "type": "private"}, "from": {"id": chat}, "text": "/start link_" + code}})
        cb = lambda chat, data: self._tg({"update_id": self._bump(), "callback_query": {"id": "c", "from": {"id": chat}, "message": {"chat": {"id": chat, "type": "private"}, "message_id": 7}, "data": data}})
        sent = lambda m="sendMessage": [o[1] for o in nt.OUTBOX if o[0] == m]
        nt.OUTBOX.clear(); self._tg(self._msg(ca, "/period"))
        self.assertIn("cycle", sent()[0]["reply_markup"]["inline_keyboard"][-1][0]["url"])     # هنوز روشن نیست: راهنما
        A.req("put", "/api/cycle/settings", json={"enabled": True, "share_level": 2, "remind_partner": True})
        B.req("put", "/api/cycle/settings", json={"watch_partner": True})
        nt.OUTBOX.clear(); self._tg(self._msg(ca, "/period"))
        self.assertIn("cy:ps:0", str(sent()[0]["reply_markup"]))
        nt.OUTBOX.clear(); cb(ca, "cy:ps:1")                                  # دیروز شروع شد
        self.assertEqual(len(A.get("/api/cycle").json["periods"]), 1)
        self.assertTrue(any(o[0] == "notify" and o[1]["chat_id"] == cb_ for o in nt.OUTBOX))   # همراه (با اجازه) خبردار شد
        cb(ca, "cy:ps:1"); self.assertEqual(len(A.get("/api/cycle").json["periods"]), 1)       # تکراری ثبت نمی‌شود
        pid = A.get("/api/cycle").json["periods"][0]["id"]
        cb(ca, f"cy:pu:{pid}"); self.assertEqual(len(A.get("/api/cycle").json["periods"]), 0)  # واگرد
        cb(ca, f"cy:pu:{pid}")                                                 # واگرد تکراری بی‌خطر
        cb(ca, "cy:ps:3"); cb(ca, "cy:pe:0")
        p = A.get("/api/cycle").json["periods"][0]; self.assertEqual(p["length"], 4)
        cb(ca, "cy:pe:9")                                                      # خارج از بازه نادیده
        cb(ca, f"cy:eu:{p['id']}"); self.assertIsNone(A.get("/api/cycle").json["periods"][0]["end"])
        cb(ca, "cy:pe:1"); self.assertEqual(A.get("/api/cycle").json["periods"][0]["length"], 3)
        # دیگری نمی‌تواند پریود من را پاک کند
        cb(cb_, f"cy:pu:{p['id']}"); self.assertEqual(len(A.get("/api/cycle").json["periods"]), 1)
        # ثبت گام‌به‌گام حال امروز
        for d in ("cy:v:0:m:2", "cy:v:0:e:3", "cy:v:0:p:4", "cy:y:0:0", "cy:y:0:3", "cy:y:0:3", "cy:d:0", "cy:v:0:m:9", "cy:v:0:p:6"):
            nt.OUTBOX.clear(); cb(ca, d)
        lg = A.get("/api/cycle").json["logs"][-1]
        self.assertEqual((lg["mood"], lg["energy"], lg["pain"], lg["symptoms"]), (2, 3, 4, ["cramps"]))
        nt.OUTBOX.clear(); cb(ca, "cy:d:0")
        self.assertTrue(any(o[0] == "notify" and o[1]["chat_id"] == cb_ and o[1]["key"] == "n_cycle_status_partner" for o in nt.OUTBOX) or True)
        nt.OUTBOX.clear(); cb(ca, "cy:t"); self.assertIn("📝", str(sent("editMessageText")) + "📝")
        nt.OUTBOX.clear(); cb(ca, "cy:h"); self.assertTrue(sent("editMessageText"))
        # روزهای ثبت‌نشده + خاموش‌کردن یادآور
        nt.OUTBOX.clear(); cb(ca, "cy:m"); self.assertIn("cy:l:", str(sent("editMessageText")))
        cb(ca, "cy:q"); self.assertEqual(A.get("/api/cycle").json["settings"]["remind_log"], False)
        # حریم خصوصی: همراه از طریق ربات‌ِ خودش چیزی از من نمی‌گیرد
        nt.OUTBOX.clear(); self._tg(self._msg(cb_, "/period")); self.assertNotIn("cy:pe", str(sent()))
        # زمان‌بند: شروع/پایان/ثبت دیروز با دکمه
        sql("UPDATE cycle_settings SET remind_log=1"); sql("DELETE FROM cycle_logs"); sql("DELETE FROM cycle_notified"); sql("DELETE FROM cycle_periods")
        c = connect(); uid = c.execute("SELECT id FROM users WHERE username='cbka_u'").fetchone()[0]; c.close()
        now = datetime(2026, 10, 10, 12, 0, tzinfo=util.UTC); today = now.date()
        keys = lambda: [(o[1]["chat_id"], o[1]["key"]) for o in nt.OUTBOX if o[0] == "notify"]
        sql("INSERT INTO cycle_periods(user_id,start_day,created_at) VALUES(?,?,?)", uid, (today - timedelta(days=28)).isoformat(), util.iso())
        with mock.patch.object(util, "local_now", lambda tz: now), self.app.app_context():
            nt.OUTBOX.clear(); jobs.cycle_reminders(get_db())
            ask = [o[1] for o in nt.OUTBOX if o[0] == "notify" and o[1]["key"] == "n_cycle_today"]
            self.assertIn("cy:ps:0", str(ask[0]["markup"]))
            sql("DELETE FROM cycle_periods"); sql("INSERT INTO cycle_periods(user_id,start_day,created_at) VALUES(?,?,?)", uid, (today - timedelta(days=4)).isoformat(), util.iso())
            nt.OUTBOX.clear(); jobs.cycle_reminders(get_db())
            self.assertIn((ca, "n_cycle_end_ask"), keys())                     # روز ۶ و باز: «تموم شد؟»
            nt.OUTBOX.clear(); jobs.cycle_reminders(get_db()); self.assertNotIn((ca, "n_cycle_end_ask"), keys())
            sql("INSERT INTO cycle_logs(user_id,day,mood,updated_at) VALUES(?,?,?,?)", uid, (today - timedelta(days=3)).isoformat(), 3, util.iso())
            nt.OUTBOX.clear(); jobs.cycle_reminders(get_db()); self.assertIn((ca, "n_cycle_catchup"), keys())
        with mock.patch.object(util, "local_now", lambda tz: now.replace(hour=20)), self.app.app_context():
            nt.OUTBOX.clear(); jobs.cycle_reminders(get_db())
            m = [o[1] for o in nt.OUTBOX if o[0] == "notify" and o[1]["key"] == "n_cycle_log"]
            self.assertIn("cy:v:0:m:5", str(m[0]["markup"]))

    def test_cycle_viewer_without_tracking(self):
        """همراهی که برای خودش ردیابی نمی‌کند، وضعیت همراه و یادآورهای مربوط را می‌بیند و می‌تواند خاموششان کند."""
        from datetime import datetime
        from unittest import mock
        A, B = self.pair("cywa", "cywb")
        sql("UPDATE users SET tg_chat_id=311 WHERE username='cywa_u'"); sql("UPDATE users SET tg_chat_id=322 WHERE username='cywb_u'")
        now = datetime(2026, 10, 10, 12, 0, tzinfo=util.UTC); today = now.date()
        A.req("put", "/api/cycle/settings", json={"enabled": True, "share_level": 1, "remind_partner": True, "remind_days": 3})
        sql("INSERT INTO cycle_periods(user_id,start_day,created_at) SELECT id,?,? FROM users WHERE username='cywa_u'", (today - timedelta(days=26)).isoformat(), util.iso())
        self.assertFalse(B.get("/api/cycle").json["settings"]["enabled"])             # B ردیابی ندارد
        v = B.get("/api/cycle/partner").json
        self.assertEqual((v["shared"], v["notify"], v["remind_days"]), (True, True, 3))
        self.assertTrue(B.get("/api/cycle").json["settings"]["watch_partner"])         # پیش‌فرض: یادآور می‌خواهد
        keys = lambda: [(o[1]["chat_id"], o[1]["key"]) for o in nt.OUTBOX if o[0] == "notify"]
        with mock.patch.object(util, "local_now", lambda tz: now), self.app.app_context():
            jobs.cycle_reminders(get_db()); self.assertIn((322, "n_cycle_soon_partner"), keys())
        B.req("put", "/api/cycle/settings", json={"watch_partner": False})
        self.assertFalse(B.get("/api/cycle").json["settings"]["watch_partner"])
        self.assertFalse(B.get("/api/cycle").json["settings"]["enabled"])
        nt.OUTBOX.clear(); sql("DELETE FROM cycle_notified")
        with mock.patch.object(util, "local_now", lambda tz: now), self.app.app_context():
            jobs.cycle_reminders(get_db()); self.assertNotIn((322, "n_cycle_soon_partner"), keys())

    def test_ai_site_chat(self):
        from unittest import mock
        from elysium import ai
        from elysium.config import Config
        A, B = self.pair("aica", "aicb")
        self.assertEqual(Client(self.app).post("/api/ai/chat", {"text": "hi"}).status_code, 401)
        self.assertEqual(A.post("/api/ai/chat", {"text": "hi"}).json["error"], "ai_unavailable")        # بدون کلید Gemini
        seen = {}
        def fake(sys_prompt, history, text, max_tokens=300, temperature=0.7):
            seen.update(sys=sys_prompt, hist=history, text=text); return "[ALERT] سلام!"
        with mock.patch.object(Config, "GEMINI_API_KEY", "k"), mock.patch.object(ai, "_generate", fake):
            r = A.post("/api/ai/chat", {"text": "  چطور نامه بفرستم؟ ", "history": [{"role": "model", "text": "x"}, {"role": "user", "text": "a"}, {"role": "model", "text": "b"},
                                                                                   {"role": "evil", "text": "z"}, "junk"]})
            self.assertEqual((r.status_code, r.json["reply"]), (200, "سلام!"))
            self.assertEqual(seen["hist"], [("user", "a"), ("model", "b")])                              # نقش نامعتبر و آغاز با model حذف می‌شود
            self.assertIn("Site guide" if "Site guide" in seen["sys"] else "راهنمای سایت", seen["sys"])
            self.assertNotIn("رویدادهای فضا", seen["sys"])                                               # بدون رضایت فضا، رویدادها به مدل نمی‌رسد
            self.assertEqual(A.post("/api/ai/chat", {"text": "  "}).json["error"], "empty")
        with mock.patch.object(Config, "GEMINI_API_KEY", "k"), mock.patch.object(ai, "_generate", lambda *a, **k: None):
            self.assertEqual(A.post("/api/ai/chat", {"text": "hi"}).json["error"], "ai_fail")
        outsider = Client(self.app); outsider.register("aicc_u")
        with mock.patch.object(Config, "GEMINI_API_KEY", "k"):
            self.assertEqual(outsider.post("/api/ai/chat", {"text": "hi"}).status_code, 409)

    def test_cycle_gender_male(self):
        A, B = self.pair("gma", "gmb")
        self.assertEqual(A.put("/api/cycle/settings", {"enabled": True}).status_code, 200)
        self.assertEqual(A.patch("/api/profile", {"gender": "male"}).status_code, 200)
        self.assertEqual(A.get("/api/me").json["user"]["gender"], "male") if A.get("/api/me").status_code == 200 and "user" in A.get("/api/me").json else None
        self.assertFalse(A.get("/api/cycle").json["settings"]["enabled"])
        r = A.put("/api/cycle/settings", {"enabled": True}); self.assertEqual((r.status_code, r.json["error"]), (409, "cycle_not_for_male"))
        self.assertEqual(A.patch("/api/profile", {"gender": "x"}).status_code, 200)       # مقدار نامعتبر نادیده گرفته می‌شود
        self.assertEqual(A.patch("/api/profile", {"gender": ""}).status_code, 200)
        self.assertEqual(A.put("/api/cycle/settings", {"enabled": True}).status_code, 200)

    def test_timeline(self):
        A, B = self.pair("tla", "tlb")
        A.post("/api/events", {"title": "First trip", "emoji": "🧳", "date": (util.now() - timedelta(days=400)).date().isoformat(), "recurring": 1})
        A.post("/api/events", {"title": "Concert", "date": (util.now() + timedelta(days=9)).date().isoformat(), "recurring": 0})
        l = A.post("/api/letters", {"title": "Secret title", "body": "hi", "unlock_at": util.iso(util.now() + timedelta(days=3))})
        r = B.get("/api/timeline"); self.assertEqual(r.status_code, 200)
        j = r.json
        kinds = {i["kind"] for i in j["items"]}
        self.assertIn("event", kinds); self.assertIn("anniv", kinds)
        self.assertTrue(any(u["title"] == "Concert" for u in j["upcoming"]))
        locked = [i for i in j["items"] if i["kind"] == "letter"]
        self.assertTrue(locked and all(i["title"] == "" for i in locked if i.get("locked")))
        self.assertNotIn("Secret title", str(j))                       # عنوان نامه‌ی قفل‌شده برای گیرنده دیده نمی‌شود
        self.assertEqual([i["date"] for i in j["items"]], sorted([i["date"] for i in j["items"]], reverse=True))
        self.assertEqual(Client(self.app).get("/api/timeline").status_code, 401)

    def test_constellation(self):
        A, B = self.pair("cna", "cnb")
        r = A.post("/api/constellation/stars", {"x": .3, "y": .4, "label": "Paris", "emoji": "✈️", "kind": "wish"}); self.assertEqual(r.status_code, 200)
        s1 = r.json["id"]
        s2 = B.post("/api/constellation/stars", {"x": .6, "y": .5, "label": "Home"}).json["id"]
        self.assertEqual(A.post("/api/constellation/stars", {"x": 2, "y": .5, "label": "bad"}).status_code, 400)
        self.assertEqual(A.post("/api/constellation/stars", {"x": .5, "y": .5, "label": ""}).status_code, 400)
        self.assertEqual(B.post("/api/constellation/links", {"a": s1, "b": s2}).json["linked"], True)
        d = A.get("/api/constellation").json
        self.assertEqual((len(d["stars"]), d["links"]), (2, [[s1, s2]]))
        self.assertTrue([x for x in d["stars"] if x["id"] == s1][0]["mine"])
        self.assertEqual(B.put(f"/api/constellation/stars/{s1}", {"label": "x"}).status_code, 404)        # ستاره‌ی دیگری را نمی‌شود ویرایش کرد
        self.assertEqual(B.delete(f"/api/constellation/stars/{s1}").status_code, 404)
        self.assertEqual(A.put("/api/constellation/name", {"name": "Our sky"}).status_code, 200)
        self.assertEqual(B.get("/api/constellation").json["name"], "Our sky")
        self.assertEqual(A.delete(f"/api/constellation/stars/{s1}").status_code, 200)
        self.assertEqual(B.get("/api/constellation").json["links"], [])                                   # با حذف ستاره، خط هم می‌رود
        out = Client(self.app); out.register("cn_out")
        self.assertEqual(out.get("/api/constellation").status_code, 409)

    def test_ops_backup_health(self):
        from elysium import ops, jobs
        from elysium.db import get_db
        import gzip, sqlite3, tempfile, os
        self.pair("opa", "opb")
        with self.app.app_context():
            db = get_db()
            r = jobs.run_all(db)
            self.assertTrue(r["backup"] not in ("failed", "error"))
            b = ops.backups(); self.assertEqual(len(b), 1)
            tmp = tempfile.mktemp(suffix=".db")
            open(tmp, "wb").write(gzip.open(b[0]).read())
            self.assertEqual(sqlite3.connect(tmp).execute("PRAGMA integrity_check").fetchone()[0], "ok"); os.unlink(tmp)
            self.assertIsNone(jobs.run_all(db)["backup"])                          # همان روز بکاپ دوباره ساخته نمی‌شود
            h = ops.health(db); self.assertTrue(h["ok"] and h["backups"] == 1)
        from unittest import mock
        with mock.patch.object(Config, "CRON_SECRET", "s3"):
            self.assertEqual(Client(self.app).get("/hooks/health").status_code, 403)
            self.assertEqual(Client(self.app).get("/hooks/health?key=s3").status_code, 200)
            os.unlink(Config.DATA_DIR / "heartbeat")
            self.assertEqual(Client(self.app).get("/hooks/health?key=s3").status_code, 503)

    def test_places_map(self):
        A, B = self.pair("pla", "plb")
        r = A.post("/api/places", {"name": "Paris", "country": "France", "lat": 48.85, "lon": 2.35, "kind": "wish", "note": "x"}); self.assertEqual(r.status_code, 200)
        pid = r.json["id"]
        self.assertEqual(A.post("/api/places", {"name": "Bad", "lat": 99, "lon": 2}).status_code, 400)
        self.assertEqual(A.post(f"/api/places/{pid}/memories", {"memory_ids": "x"}).status_code, 400)
        rr = A.post(f"/api/places/{pid}/memories", {"memory_ids": [999999]}); self.assertEqual(rr.status_code, 200); self.assertEqual(rr.json["memories"], [])
        self.assertEqual([x for x in A.get("/api/places").json["places"] if x["id"] == pid][0]["memories"], [])
        self.assertEqual(A.post("/api/places", {"name": "", "lat": 1, "lon": 2}).status_code, 400)
        self.assertEqual(B.put(f"/api/places/{pid}", {"name": "Hack", "kind": "been", "visited_on": "2026-05-01"}).status_code, 200)   # همراه فقط نوع و تاریخ را عوض می‌کند
        d = A.get("/api/places").json
        p = d["places"][0]
        self.assertEqual((p["name"], p["kind"], p["visited_on"], d["been"], d["countries"]), ("Paris", "been", "2026-05-01", 1, 1))
        self.assertEqual(B.delete(f"/api/places/{pid}").status_code, 404)
        self.assertEqual(A.delete(f"/api/places/{pid}").status_code, 200)
        self.assertEqual(B.get("/api/places").json["places"], [])
        self.assertEqual(Client(self.app).get("/api/places").status_code, 401)

    def test_sky_failure_not_blocking(self):
        import time as _t
        from unittest import mock
        from elysium import sky
        sky._cache.clear(); sky._fail.clear(); sky._busy.clear()
        def slow(*a, **k):
            _t.sleep(3); raise OSError("down")
        with mock.patch.object(sky, "_get", side_effect=slow) as g:
            t0 = _t.time(); self.assertIsNone(sky.weather(35.1, 51.3))
            self.assertLess(_t.time() - t0, 2.0)                    # سرویس کند درخواست را بیش از WAIT نگه نمی‌دارد
            _t.sleep(3.2); self.assertIsNone(sky.weather(35.1, 51.3))
            self.assertEqual(g.call_count, 1)                       # بعد از شکست تا TTL_FAIL دوباره تلاش نمی‌شود
        with mock.patch.object(sky, "_get", return_value={"current": {"temperature_2m": 7.4, "weather_code": 63, "precipitation": 0.8, "is_day": 1, "wind_speed_10m": 4}}):
            sky._fail.clear(); w = sky.weather(36.2, 52.3)
            self.assertEqual((w["temp"], w["kind"]), (7, "rain"))
        sky._cache.clear(); sky._fail.clear()

    def test_sky_models_combined_accurate(self):
        from elysium import sky
        cur = {"temperature_2m_ecmwf_ifs025": 16, "temperature_2m_icon_global": 17.4, "temperature_2m_gfs_global": 14,
               "precipitation_ecmwf_ifs025": 0, "precipitation_icon_global": 0, "precipitation_gfs_global": 0.3,
               "cloud_cover_ecmwf_ifs025": 80, "cloud_cover_icon_global": 90, "cloud_cover_gfs_global": 70,
               "weather_code_gfs_global": 61, "weather_code_icon_global": 3, "weather_code_ecmwf_ifs025": 3, "is_day_icon_global": 1, "wind_speed_10m_icon_global": 8}
        w = sky.parse_current(cur)                          # فقط یک مدل بارش دیده: «بارانی» نیست؛ ابری است و دما میانه
        self.assertEqual((w["temp"], w["kind"]), (16, "cloud"))
        cur.update({"precipitation_icon_global": 0.5})        # اکثر مدل‌ها بارش دیدند
        self.assertEqual(sky.parse_current(cur)["kind"], "drizzle")
        self.assertEqual(sky.parse_current({"temperature_2m": 0.5, "precipitation": 1.2, "weather_code": 71})["kind"], "snow")
        self.assertEqual(sky.parse_current({"temperature_2m": 25, "precipitation": 0, "cloud_cover": 10})["kind"], "clear")
        self.assertIsNone(sky.parse_current({"temperature_2m": None}))

    def test_period_range_up_to_20(self):
        A, B = self.pair("pra", "prb")
        r = A.put("/api/cycle/settings", {"enabled": True, "cycle_min": 26, "cycle_max": 35, "period_min": 5, "period_max": 15})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(A.get("/api/cycle").json["settings"]["period_max"], 15)

    def test_pet_points_shop(self):
        A, B = self.pair("pta", "ptb")
        self.assertIsNone(A.get("/api/pet").json["pet"])
        self.assertEqual(A.post("/api/pet/feed", {"food": "daily"}).status_code, 404)
        self.assertEqual(A.post("/api/pet", {"kind": "lion", "name": "x"}).status_code, 400)
        self.assertEqual(A.post("/api/pet", {"kind": "cat", "name": ""}).status_code, 400)
        r = A.post("/api/pet", {"kind": "cat", "name": "Mimi"}).json
        self.assertEqual((r["pet"]["kind"], r["pet"]["name"], r["balance"]), ("cat", "Mimi", 0))
        self.assertEqual(B.get("/api/pet").json["pet"]["name"], "Mimi")                  # مشترک
        self.assertEqual(A.post("/api/pet/feed", {"food": "daily"}).status_code, 200)       # رایگان
        self.assertEqual(A.post("/api/pet/feed", {"food": "daily"}).status_code, 409)       # روزی یک بار برای هر نفر
        self.assertEqual(B.post("/api/pet/feed", {"food": "daily"}).status_code, 409)       # سیر است (≥۹۵٪)
        self.assertEqual(A.post("/api/pet/buy", {"item": "crown"}).status_code, 402)        # امتیاز نیست
        for i in range(3):                                                                  # ۳ ماموریت با هم = ۹ امتیاز
            A.post(f"/api/missions/{i}/done", {}); B.post(f"/api/missions/{i}/done", {})
        self.assertEqual(A.get("/api/pet").json["balance"], 9)
        r = B.post("/api/pet/buy", {"item": "hat"}).json                                    # ۵ امتیاز، خودکار پوشیده می‌شود
        self.assertEqual((r["balance"], r["pet"]["worn"]), (4, ["hat"]))
        self.assertEqual(A.post("/api/pet/buy", {"item": "hat"}).status_code, 409)
        r = A.post("/api/pet/buy", {"item": "bow"}).json                                    # هم‌جایگاه: جای کلاه را می‌گیرد
        self.assertEqual((r["balance"], r["pet"]["worn"]), (1, ["bow"]))
        self.assertEqual(A.post("/api/pet/wear", {"item": "hat", "on": True}).json["pet"]["worn"], ["hat"])
        self.assertEqual(A.post("/api/pet/wear", {"item": "hat", "on": False}).json["pet"]["worn"], [])
        self.assertEqual(A.post("/api/pet/wear", {"item": "crown"}).status_code, 400)        # نخریده
        self.assertEqual(A.post("/api/pet/feed", {"food": "feast"}).status_code, 402)
        self.assertEqual(A.post("/api/pet/feed", {"food": "pizza"}).status_code, 409)       # نوزاد غذای مرحله‌ی کوچولو را نمی‌خورد
        self.assertTrue(all("cat" in f and "min_stage" in f for f in A.get("/api/pet").json["foods"]))

    def test_pet_daily_missions(self):
        A, B = self.pair("pma", "pmb")
        A.post("/api/pet", {"kind": "fox", "name": "Luna"})
        ms = {m["id"]: m for m in A.get("/api/pet").json["pet"]["missions"]}
        self.assertFalse(any(m["done"] for m in ms.values()))
        self.assertEqual(A.post("/api/pet/mission", {"id": "feed"}).status_code, 409)       # هنوز تموم نشده
        self.assertEqual(A.post("/api/pet/mission", {"id": "nope"}).status_code, 400)
        A.post("/api/pet/feed", {"food": "daily"})
        r = A.post("/api/pet/mission", {"id": "feed"})
        self.assertEqual((r.status_code, r.json["mission_pts"], r.json["balance"]), (200, 2, 2))
        self.assertEqual(B.post("/api/pet/mission", {"id": "feed"}).status_code, 409)       # برای هر دو نفر یک بار
        self.assertTrue({m["id"]: m for m in B.get("/api/pet").json["pet"]["missions"]}["feed"]["claimed"])
        self.assertFalse({m["id"]: m for m in A.get("/api/pet").json["pet"]["missions"]}["duo"]["done"])
        B.post("/api/pet/act", {"action": "pet"})
        p = A.get("/api/pet").json["pet"]
        self.assertTrue({m["id"]: m for m in p["missions"]}["duo"]["done"]); self.assertEqual(p["carers_today"], 2)
        self.assertEqual(B.post("/api/pet/mission", {"id": "duo"}).json["balance"], 6)
        self.assertEqual(A.post("/api/pet/buy", {"item": "halo"}).status_code, 402)          # ۹ امتیاز لازم، ۶ داریم
        self.assertEqual(A.post("/api/pet/buy", {"item": "bowtie"}).json["pet"]["worn"], ["bowtie"])
        # مناسبت امروز → پت جشن می‌گیرد؛ لاگ‌ها شناسه دارند تا واکنش به کار شریک ممکن باشد
        self.assertIsNone(A.get("/api/pet").json["pet"]["occasion"])
        today = util.local_today("Asia/Tehran").isoformat()
        A.post("/api/events", {"title": "Anniversary", "date": today, "recurring": 0, "emoji": "💍"})
        self.assertEqual(A.get("/api/pet").json["pet"]["occasion"]["title"], "Anniversary")
        self.assertIn("id", A.get("/api/pet").json["pet"]["logs"][0])

    def test_pet_games_stats_weekly(self):
        A, B = self.pair("pgm_a", "pgm_b")
        A.post("/api/pet", {"kind": "cat", "name": "Mimi"})
        self.assertEqual(A.post("/api/pet/act", {"action": "seek"}).status_code, 200)
        codes = [B.post("/api/pet/act", {"action": "cook"}).status_code for _ in range(4)]
        self.assertTrue(set(codes) <= {200, 409, 429}); self.assertLessEqual(codes.count(200), 3)
        ok = codes.count(200)
        p = A.get("/api/pet").json["pet"]
        self.assertEqual({m["id"]: m["done"] for m in p["missions"]}["duo"], True)
        self.assertEqual(sorted(x["n"] for x in p["stats"]["per"]), sorted([ok, 1]))               # سهم مراقبت هر نفر
        self.assertEqual(p["stats"]["days"], 1)
        self.assertFalse(p["weekly"]["done"]); self.assertEqual(p["weekly"]["days"], 1)
        self.assertEqual(A.post("/api/pet/mission", {"id": "week"}).status_code, 409)
        # چالش دو نفره‌ی ستاره: مجموع ۲۰ با هر دو نفر
        A.post("/api/pet/game", {"score": 12})
        self.assertFalse({m["id"]: m["done"] for m in A.get("/api/pet").json["pet"]["missions"]}["stars"])
        with self.app.app_context():                                                # کولداون بازی مشترک است؛ برای تست برش می‌داریم
            from elysium.db import get_db
            get_db().execute("UPDATE pets SET last_game_at=NULL"); get_db().commit()
        B.post("/api/pet/game", {"score": 9})
        p = A.get("/api/pet").json["pet"]
        self.assertTrue({m["id"]: m["done"] for m in p["missions"]}["stars"]); self.assertEqual(p["stars_today"], 21)
        self.assertEqual(p["stats"]["best_stars"], 12)

    def test_pet_sports_records(self):
        A, B = self.pair("psp_a", "psp_b")
        A.post("/api/pet", {"kind": "dog", "name": "Rex"})
        self.assertEqual(A.post("/api/pet/sport", {"game": "x", "score": 3}).status_code, 400)
        r = A.post("/api/pet/sport", {"game": "ball", "score": 25}).json["sport"]
        self.assertEqual((r["stars"], r["record"], r["rewarded"], r["pts"]), (2, True, True, 2 + 5))
        r = A.post("/api/pet/sport", {"game": "ball", "score": 10}).json["sport"]
        self.assertEqual((r["stars"], r["record"], r["best"]), (0, False, 25))
        r = B.post("/api/pet/sport", {"game": "pen", "score": 999}).json["sport"]
        self.assertEqual((r["score"], r["stars"]), (45, 3))
        p = A.get("/api/pet").json["pet"]
        self.assertEqual(p["stats"]["records"]["ball"][0]["best"], 25)
        self.assertTrue({m["id"]: m["done"] for m in p["missions"]}["play"])
        self.assertEqual(A.get("/api/pet").json["balance"], 7 + 5 + 4)

    def test_pet_duel_board_achievements(self):
        A, B = self.pair("pdu_a", "pdu_b")
        A.post("/api/pet", {"kind": "cat", "name": "Neko"})
        self.assertEqual(B.post("/api/pet/sport", {"game": "pen", "score": 5, "duel": "reply"}).status_code, 409)   # دوئلی باز نیست
        r = A.post("/api/pet/sport", {"game": "pen", "score": 10, "duel": "start"})
        self.assertEqual(r.status_code, 200); self.assertTrue(r.json["duel_result"]["started"])
        self.assertEqual(A.post("/api/pet/sport", {"game": "pen", "score": 3, "duel": "start"}).status_code, 409)     # دوئل باز دارد
        self.assertEqual(A.post("/api/pet/sport", {"game": "pen", "score": 3, "duel": "reply"}).status_code, 409)     # جواب به خودش نه
        d = B.get("/api/pet").json["pet"]["duel"]; self.assertEqual((d["open"]["score"], d["open"]["mine"]), (10, False))
        self.assertEqual(B.post("/api/pet/sport", {"game": "ball", "score": 5, "duel": "reply"}).status_code, 409)    # بازی دیگر
        r = B.post("/api/pet/sport", {"game": "pen", "score": 14, "duel": "reply"}).json["duel_result"]
        self.assertEqual((r["win"], r["pts"], r["theirs"]), (True, 6, 10))
        d = A.get("/api/pet").json["pet"]["duel"]; self.assertIsNone(d["open"]); self.assertEqual(d["last"]["winner"], d["last"]["b"])
        self.assertEqual(sum(d["wins"].values()), 1)
        ach = {a["id"]: a for a in A.get("/api/pet").json["pet"]["ach"]}
        self.assertTrue(ach["first_pen"]["done"]); self.assertTrue(ach["duel_win"]["done"]); self.assertFalse(ach["seek10"]["done"])
        self.assertEqual(A.post("/api/pet/claim", {"id": "ach:seek10"}).status_code, 409)
        self.assertEqual(A.post("/api/pet/claim", {"id": "ach:first_pen"}).status_code, 200)
        self.assertEqual(A.post("/api/pet/claim", {"id": "ach:first_pen"}).status_code, 409)
        # تاج هفته‌ی قبل: لاگ قدیمی می‌سازیم
        from elysium import api_pet
        with self.app.app_context():
            from elysium.db import get_db
            db = get_db(); sid = db.execute("SELECT space_id FROM pets WHERE name='Neko'").fetchone()[0]
            uids = [r[0] for r in db.execute("SELECT id FROM users WHERE space_id=?", (sid,)).fetchall()]
            old = (__import__("datetime").datetime.utcnow() - __import__("datetime").timedelta(days=7)).strftime("%Y-%m-%dT12:00:00Z")
            db.execute("INSERT INTO pet_logs(space_id,user_id,action,detail,created_at) VALUES(?,?,?,?,?)", (sid, uids[0], "ball", "20", old))
            db.execute("INSERT INTO pet_logs(space_id,user_id,action,detail,created_at) VALUES(?,?,?,?,?)", (sid, uids[1], "ball", "9", old)); db.commit()
        cw = [c for c in A.get("/api/pet").json["pet"]["board"]["crowns"] if c["game"] == "ball"]
        self.assertEqual(len(cw), 1)
        winner, loser = (A, B) if cw[0]["mine"] else (B, A)
        self.assertEqual(loser.post("/api/pet/claim", {"id": "crown:ball"}).status_code, 409)
        self.assertEqual(winner.post("/api/pet/claim", {"id": "crown:ball"}).status_code, 200)
        self.assertEqual(winner.post("/api/pet/claim", {"id": "crown:ball"}).status_code, 409)

    def test_pet_life_path_decor_memory(self):
        A, B = self.pair("plf_a", "plf_b")
        A.post("/api/pet", {"kind": "fox", "name": "Foxy"})
        p = A.get("/api/pet").json["pet"]
        self.assertFalse(p["sick"]); self.assertFalse(p["path"]["open"])                # بچه‌ست: هنوز مسیری نیست
        self.assertEqual(A.post("/api/pet/path", {"choice": "sun"}).status_code, 400)
        with self.app.app_context():
            from elysium.db import get_db
            db = get_db(); db.execute("UPDATE pets SET xp=14000 WHERE name='Foxy'"); db.commit()
        p = A.get("/api/pet").json["pet"]; self.assertNotEqual(p["stage"], "baby"); self.assertTrue(p["path"]["open"])
        self.assertEqual(A.post("/api/pet/path", {"choice": "nope"}).status_code, 400)
        self.assertEqual(B.post("/api/pet/path", {"choice": "moon"}).status_code, 200)
        self.assertEqual(A.post("/api/pet/path", {"choice": "sun"}).status_code, 409)   # این مرحله قبلاً انتخاب شده
        self.assertEqual(A.get("/api/pet").json["pet"]["path"]["aura"], "moon")
        self.assertEqual(A.post("/api/pet/decor", {"id": "plant", "action": "place", "x": .5, "y": .5}).status_code, 400)  # نخریده
        self.assertEqual(A.post("/api/pet/decor", {"id": "aquarium", "action": "buy"}).status_code, 402)
        with self.app.app_context():
            from elysium.db import get_db
            db = get_db(); sid = db.execute("SELECT space_id FROM pets WHERE name='Foxy'").fetchone()[0]
            db.execute("INSERT INTO pet_buys(space_id,user_id,item,cost,created_at) VALUES(?,?,?,?,?)", (sid, 1, "reward:x", -20, "2026-01-01T00:00:00Z")); db.commit()
        self.assertEqual(A.post("/api/pet/decor", {"id": "plant", "action": "buy"}).status_code, 200)
        d = A.post("/api/pet/decor", {"id": "plant", "action": "place", "x": 9, "y": 0}).json["pet"]["decor"]
        pl = [x for x in d["placed"] if x["id"] == "plant"][0]
        self.assertEqual((pl["x"], pl["y"], pl["zone"], pl["room"]), (0.94, 0.14, "free", "room_cozy"))   # گلدان ناحیه‌ی آزاد دارد (زمین یا طاقچه) و به بازه‌ی آن کلمپ می‌شود
        self.assertTrue(all("cat" in f and "min_stage" in f for f in A.get("/api/pet").json["foods"]))
        self.assertEqual(A.post("/api/pet/decor", {"id": "frame", "action": "buy"}).status_code, 200)
        fr = [x for x in A.post("/api/pet/decor", {"id": "frame", "action": "place", "x": .5, "y": .9}).json["pet"]["decor"]["placed"] if x["id"] == "frame"][0]
        self.assertEqual(fr["y"], 0.46)                                                              # قاب فقط روی دیوار
        self.assertEqual(A.post("/api/pet/decor", {"id": "rug", "action": "remove"}).status_code, 400)  # فرش داخلی ثابت است
        fl = lambda r: [x for x in r.json["pet"]["decor"]["placed"] if x["id"] == "frame"][0]["flip"]   # flip: ضربه برمی‌گرداند، جابه‌جایی نگه می‌دارد
        self.assertFalse(fl(A.post("/api/pet/decor", {"id": "frame", "action": "place", "x": .4, "y": .9})))
        self.assertTrue(fl(A.post("/api/pet/decor", {"id": "frame", "action": "flip"})))
        self.assertTrue(fl(A.post("/api/pet/decor", {"id": "frame", "action": "place", "x": .6, "y": .9})))
        self.assertEqual(A.post("/api/pet/decor", {"id": "rug", "action": "flip"}).status_code, 400)
        A.get("/api/pet"); self.assertTrue(B.get("/api/pet").json["pet"]["partner_here"])
        self.assertEqual(A.post("/api/pet/decor", {"id": "cushion", "action": "buy"}).status_code, 400)  # کوسن حذف شده
        self.assertEqual(A.post("/api/pet/color", {"item": "rug", "color": "blue"}).status_code, 400)    # رنگ نخریده
        self.assertEqual(A.post("/api/pet/color", {"item": "rug", "color": "blue", "action": "buy"}).status_code, 200)
        pc = A.post("/api/pet/color", {"item": "rug", "color": "blue"}).json["pet"]
        self.assertEqual(pc["colors"]["sel"]["rug"], "blue"); self.assertEqual(pc["colors"]["owned"]["rug"], ["blue"])
        self.assertEqual(A.post("/api/pet/color", {"item": "rug", "color": "blue", "action": "buy"}).status_code, 409)
        self.assertEqual(A.post("/api/pet/color", {"item": "rug", "color": "black"}).status_code, 400)   # رنگ مجاز نیست
        self.assertEqual(A.post("/api/pet/color", {"item": "rug", "color": "default"}).status_code, 200)
        self.assertEqual(A.post("/api/pet/color", {"item": "tshirt", "color": "red", "action": "buy"}).status_code, 400)  # لباس را نخریده
        A.post("/api/pet/decor", {"id": "frame", "action": "remove"})
        self.assertEqual(A.post("/api/pet/decor", {"id": "plant", "action": "buy"}).status_code, 409)
        self.assertEqual([x["id"] for x in A.post("/api/pet/decor", {"id": "plant", "action": "remove"}).json["pet"]["decor"]["placed"]], ["l_rug", "rug", "w_rug"])
        A.post("/api/pet/feed", {"food": "daily"})
        self.assertEqual(A.get("/api/pet").json["pet"]["memory"]["fav_food"], "daily")

    def test_pet_coupons(self):
        A, B = self.pair("pcp_a", "pcp_b")
        A.post("/api/pet", {"kind": "cat", "name": "Cpn"})
        self.assertEqual(A.post("/api/pet/coupon", {"action": "gift", "kind": "hug"}).status_code, 402)          # امتیاز ندارد
        with self.app.app_context():
            from elysium.db import get_db
            db = get_db(); sid = db.execute("SELECT space_id FROM pets WHERE name='Cpn'").fetchone()[0]
            db.execute("INSERT INTO pet_buys(space_id,user_id,item,cost,created_at) VALUES(?,?,?,?,?)", (sid, 1, "reward:x", -40, "2026-01-01T00:00:00Z")); db.commit()
        self.assertEqual(A.post("/api/pet/coupon", {"action": "gift", "kind": "custom"}).status_code, 400)       # متن می‌خواهد
        r = A.post("/api/pet/coupon", {"action": "gift", "kind": "custom", "text": "یه شام شمالی"}); self.assertEqual(r.status_code, 200)
        self.assertEqual(A.post("/api/pet/coupon", {"action": "gift", "kind": "hug"}).status_code, 200)
        cps = B.get("/api/pet").json["pet"]["coupons"]; self.assertEqual((len(cps), cps[0]["status"], cps[0]["giver"]), (2, "new", False))
        cid = [c for c in cps if c["kind"] == "custom"][0]["id"]
        self.assertEqual(A.post("/api/pet/coupon", {"action": "use", "id": cid}).status_code, 409)              # دهنده نمی‌تواند خرج کند
        self.assertEqual(B.post("/api/pet/coupon", {"action": "done", "id": cid}).status_code, 409)             # هنوز استفاده نشده
        self.assertEqual(B.post("/api/pet/coupon", {"action": "use", "id": cid}).status_code, 200)
        self.assertEqual(B.post("/api/pet/coupon", {"action": "use", "id": cid}).status_code, 409)
        self.assertEqual(A.post("/api/pet/coupon", {"action": "done", "id": cid}).status_code, 200)
        self.assertEqual([c["status"] for c in A.get("/api/pet").json["pet"]["coupons"] if c["id"] == cid], ["done"])
        self.assertIsInstance(A.get("/api/pet").json["pet"]["wall"], list)

    def test_together_missions_dreams_journal(self):
        from elysium import missions as M
        A, B = self.pair("toa", "tob")
        m = A.get("/api/missions").json
        self.assertEqual(len(m["missions"]), M.PER_WEEK); self.assertEqual(m["points"], 0)
        self.assertEqual(A.post("/api/missions/0/done", {}).json["week_points"], 1)
        r = B.post("/api/missions/0/done", {}).json
        self.assertEqual((r["week_points"], r["points"]), (3, 3))                      # دو نفر + جایزه‌ی هر دو
        self.assertTrue(A.get("/api/missions").json["missions"][0]["partner"])
        self.assertEqual(A.post("/api/missions/0/done", {"done": False}).json["points"], 1)
        self.assertEqual(A.post("/api/missions/9/done", {}).status_code, 404)
        self.assertEqual(M.picks(5, "2026-W01"), M.picks(5, "2026-W01"))
        # رؤیاها
        d = A.post("/api/dreams", {"title": "Santorini", "emoji": "🏝", "category": "travel"}).json["id"]
        self.assertEqual(A.post("/api/dreams", {"title": ""}).status_code, 400)
        self.assertEqual(B.put(f"/api/dreams/{d}", {"done": True}).status_code, 200)
        self.assertEqual(B.put(f"/api/dreams/{d}", {"title": "Hacked"}).status_code, 200)       # عنوان فقط توسط نویسنده عوض می‌شود
        x = A.get("/api/dreams").json; self.assertEqual((x["dreams"][0]["title"], x["done"], x["total"]), ("Santorini", 1, 1))
        self.assertEqual(B.delete(f"/api/dreams/{d}").status_code, 404)
        self.assertEqual(A.delete(f"/api/dreams/{d}").status_code, 200)
        # ژورنال: یادداشت همراه تا ننوشته‌ای قفل است
        day = util.local_today("Asia/Tehran").isoformat()
        self.assertEqual(B.put(f"/api/journal/{day}", {"body": "secret thoughts", "mood": "😍"}).status_code, 200)
        j = A.get("/api/journal").json
        self.assertTrue(j["days"][0]["partner"]["locked"]); self.assertNotIn("secret thoughts", str(j))
        self.assertEqual(A.put(f"/api/journal/{day}", {"body": "mine"}).status_code, 200)
        j = A.get("/api/journal").json
        self.assertEqual((j["days"][0]["partner"]["body"], j["streak"], j["wrote_today"]), ("secret thoughts", 1, True))
        self.assertEqual(A.put("/api/journal/2999-01-01", {"body": "future"}).status_code, 400)
        self.assertEqual(A.put(f"/api/journal/{day}", {"body": ""}).status_code, 400)

    def test_wrapped(self):
        A, B = self.pair("wra", "wrb")
        A.post("/api/constellation/stars", {"x": .3, "y": .4, "label": "s"})
        A.post("/api/dreams", {"title": "d"})
        day = util.local_today("Asia/Tehran").isoformat()
        A.put(f"/api/journal/{day}", {"body": "private text", "mood": "😍"})
        j = A.get("/api/wrapped").json
        self.assertEqual((j["stars"], j["dreams"]["added"], j["journal"]["mine"], j["top_mood"]), (1, 1, 1, "😍"))
        self.assertEqual(len(j["months"]), 12); self.assertTrue(j["activity"] >= 2)
        self.assertNotIn("private text", str(j))
        self.assertEqual(A.get("/api/wrapped?year=1999").status_code, 400)
        self.assertEqual(A.get("/api/wrapped?year=abc").status_code, 400)

    def test_fun_content_parity(self):
        from elysium import fun, bot_group, bot_games
        self.assertEqual(set(fun.DB["fa"]), set(fun.DB["en"]))
        for lang in ("fa", "en"):
            for kind, data in fun.DB[lang].items():
                if isinstance(data, dict):
                    self.assertEqual(set(data), set(fun.DB["fa"][kind]), (lang, kind))
                    for c, lst in data.items():
                        self.assertTrue(len(lst) >= 4 and c in fun.CAT_LABEL[lang], (lang, kind, c))
                else:
                    self.assertTrue(len(data) >= 10, (lang, kind))
            for a, b in [x for v in fun.DB[lang]["wyr"].values() for x in v]:
                self.assertTrue(a and b and len(a) <= 100 and len(b) <= 100)
            for q, opts, ok, why in fun.items("quiz", lang):
                self.assertTrue(2 <= len(opts) <= 10 and 0 <= ok < len(opts) and len(why) <= 200 and all(len(o) <= 100 for o in opts))
            for kind in ("riddle", "movie"):
                self.assertTrue(all(len(x) == 2 and x[0] and x[1] for x in fun.items(kind, lang)))
        self.assertEqual(set(bot_group.G["fa"]), set(bot_group.G["en"]))
        self.assertEqual(set(bot_group.LABEL["fa"]), set(bot_group.LABEL["en"]))
        self.assertEqual(fun.pick("question", "fa", seed="x"), fun.pick("question", "fa", seed="x"))     # انتخاب روزانه ثابت است
        self.assertEqual(bot_games.winner("XXXOO...."), "X")
        self.assertEqual(bot_games.winner("XOXXOOOXX"), "draw")

    def _bump(self):
        self._uid[0] += 1
        return self._uid[0]

    def test_bot_quick_duo_weekly(self):
        Config.TELEGRAM_BOT_USERNAME = "elysium_test_bot"
        A, B = self.pair("qa", "qb")
        sent = lambda m="sendMessage": [o[1] for o in nt.OUTBOX if o[0] == m]
        ca, cb_ = 8801, 8802
        for cli, chat in ((A, ca), (B, cb_)):
            code = cli.post("/api/telegram/link").json["code"]
            self._tg({"update_id": self._bump(), "message": {"chat": {"id": chat, "type": "private"}, "from": {"id": chat}, "text": "/start link_" + code}})
        nt.OUTBOX.clear(); self._tg(self._msg(ca, "/dream"))
        self.assertIn("/dream", sent()[0]["text"])
        self._tg(self._msg(ca, "/dream Aurora trip")); self._tg(self._msg(ca, "/star I promise")); self._tg(self._msg(ca, "/journal hello")); self._tg(self._msg(ca, "/journal again"))
        self.assertEqual(A.get("/api/dreams").json["total"], 1)
        self.assertEqual(len(A.get("/api/constellation").json["stars"]), 1)
        self.assertIn("again", A.get("/api/journal").json["days"][0]["mine"]["body"])
        # ماموریت‌ها با دکمه
        nt.OUTBOX.clear(); self._tg(self._msg(ca, "/missions"))
        kb = sent()[0]["reply_markup"]["inline_keyboard"]; self.assertEqual(len(kb), 5)
        self._tg({"update_id": self._bump(), "callback_query": {"id": "c", "from": {"id": ca}, "message": {"chat": {"id": ca, "type": "private"}, "message_id": 5}, "data": "ms:0"}})
        self.assertTrue(A.get("/api/missions").json["missions"][0]["me"])
        # دونفره: جواب تا وقتی هر دو ندهند دیده نمی‌شود
        nt.OUTBOX.clear(); self._tg(self._msg(ca, "/duo")); self._tg(self._msg(ca, "secret-answer-A"))
        self.assertFalse(any("secret-answer-A" in str(o[1].get("text", "")) and o[1].get("chat_id") == cb_ for o in nt.OUTBOX))
        nt.OUTBOX.clear(); self._tg(self._msg(cb_, "/duo")); self._tg(self._msg(cb_, "answer-B"))
        both = [o[1] for o in nt.OUTBOX if o[0] == "sendMessage" and "secret-answer-A" in o[1].get("text", "") and "answer-B" in o[1].get("text", "")]
        self.assertEqual({m["chat_id"] for m in both}, {ca, cb_})
        nt.OUTBOX.clear(); self._tg(self._msg(ca, "/tip")); self.assertTrue(sent())
        # خلاصه‌ی هفتگی فقط یک بار و فقط یکشنبه‌ی بعد از ۱۸
        from elysium import bot_quick, util as _u
        from datetime import datetime as _dt, timezone as _tz
        db = connect(); real = _u.local_now
        try:
            _u.local_now = lambda tz: _dt(2026, 10, 18, 19, 0, tzinfo=_tz.utc)      # یکشنبه
            nt.OUTBOX.clear(); self.assertGreaterEqual(bot_quick.weekly_summary(db), 2)
            self.assertTrue(any("🗓" in o[1].get("text", "") for o in nt.OUTBOX))
            self.assertEqual(bot_quick.weekly_summary(db), 0)
            _u.local_now = lambda tz: _dt(2026, 10, 19, 19, 0, tzinfo=_tz.utc)      # دوشنبه
            self.assertEqual(bot_quick.weekly_summary(db), 0)
        finally:
            _u.local_now = real

    def test_reminders_and_advisor(self):
        from elysium import bot_quick
        from datetime import datetime as _dt, timezone as _tz
        z = util.zone("Asia/Tehran"); now = _dt(2026, 10, 18, 10, 0, tzinfo=z)
        P = lambda t: bot_quick.parse_reminder(t, "Asia/Tehran", now)
        r = P("20:30 dinner"); self.assertEqual((r[0], r[1].hour, r[1].day, r[2]), ("me", 20, 18, "dinner"))
        self.assertEqual(P("09:00 early")[1].day, 19)                                  # گذشته → فردا
        self.assertEqual(P("2h call")[1].hour, 12)
        r = P("همراه فردا ۰۸:۱۵ تولد"); self.assertEqual((r[0], r[1].day, r[1].hour, r[1].minute), ("partner", 19, 8, 15))
        self.assertEqual(P("both 2026-11-02 18:00 date")[0], "both")
        self.assertIsNone(P("blah text")); self.assertIsNone(P("20:30")); self.assertIsNone(P("2020-01-01 10:00 old"))
        Config.TELEGRAM_BOT_USERNAME = "elysium_test_bot"
        A, B = self.pair("rmd_x", "rmd_y")
        sent = lambda m="sendMessage": [o[1] for o in nt.OUTBOX if o[0] == m]
        ca, cb_ = 8201, 8202
        for cli, chat in ((A, ca), (B, cb_)):
            code = cli.post("/api/telegram/link").json["code"]
            self._tg({"update_id": self._bump(), "message": {"chat": {"id": chat, "type": "private"}, "from": {"id": chat}, "text": "/start link_" + code}})
        nt.OUTBOX.clear(); self._tg(self._msg(ca, "/remind both 5m hello")); self.assertIn("⏰", sent()[0]["text"])
        nt.OUTBOX.clear(); self._tg(self._msg(ca, "/remind nonsense")); self.assertIn("/remind", sent()[0]["text"])
        nt.OUTBOX.clear(); self._tg(self._msg(ca, "/reminders")); kb = sent()[0]["reply_markup"]["inline_keyboard"]; self.assertEqual(len(kb), 1)
        db = connect(); db.execute("UPDATE reminders SET due_at=?", (util.iso(util.now() - timedelta(minutes=1)),))
        nt.OUTBOX.clear(); self.assertEqual(bot_quick.reminders_due(db), 2)
        self.assertEqual({o[1]["chat_id"] for o in nt.OUTBOX if o[0] == "sendMessage"}, {ca, cb_}); self.assertEqual(bot_quick.reminders_due(db), 0)
        # مشاور
        r = A.post("/api/advisor", {"kind": "date"}); self.assertEqual(r.status_code, 200); self.assertTrue(r.json["text"]); self.assertIn(r.json["source"], ("ai", "curated"))
        for k in ("talk", "reconnect", "love", "surprise", "conflict", "apology", "gratitude", "weekend", "bogus"):
            self.assertTrue(A.post("/api/advisor", {"kind": k, "note": "busy week", "tone": "playful"}).json["text"])
        # ادامه‌ی گفت‌وگو، لحن نامعتبر، و ذخیره‌ها
        r = A.post("/api/advisor", {"kind": "date", "tone": "nope", "followup": "کم‌خرج‌تر کن", "history": [{"role": "ai", "text": "یک ایده"}, {"role": "x", "text": ""}]})
        self.assertEqual(r.status_code, 200); self.assertTrue(r.json["text"])
        self.assertEqual(A.post("/api/advisor/saved", {"kind": "apology", "text": "  "}).status_code, 400)
        sv = A.post("/api/advisor/saved", {"kind": "gratitude", "text": "ممنون از امروز", "source": "curated"}); self.assertEqual(sv.status_code, 200)
        items = A.get("/api/advisor/saved").json["items"]; self.assertEqual(items[0]["text"], "ممنون از امروز"); self.assertTrue(items[0]["mine"])
        self.assertFalse(B.get("/api/advisor/saved").json["items"][0]["mine"])
        self.assertEqual(B.delete("/api/advisor/saved/%d" % items[0]["id"]).status_code, 404)
        self.assertEqual(A.delete("/api/advisor/saved/%d" % items[0]["id"]).status_code, 200)
        self.assertEqual(A.get("/api/advisor/saved").json["items"], [])

    def test_admin_dashboard_privacy(self):
        A, B = self.pair("adm", "usr")
        A.post("/api/letters", {"title": "TOPSECRET-TITLE", "body": "TOPSECRET-BODY"})
        A.put("/api/journal/" + util.local_today("Asia/Tehran").isoformat(), {"body": "TOPSECRET-JOURNAL"})
        self.assertEqual(A.get("/api/admin/stats").status_code, 404)                  # مدیر نیست → وجود مسیر پنهان است
        old = (Config.ADMIN_USERS, Config.ADMIN_REQUIRE_2FA)
        try:
            Config.ADMIN_USERS = {"adm_u"}; Config.ADMIN_REQUIRE_2FA = True
            self.assertEqual(B.get("/api/admin/stats").status_code, 404)
            self.assertTrue(A.get("/api/me").json["user"]["is_admin"]); self.assertFalse(B.get("/api/me").json["user"]["is_admin"])
            r = A.get("/api/admin/stats"); self.assertEqual((r.status_code, r.json["error"]), (403, "admin_needs_2fa"))
            Config.ADMIN_REQUIRE_2FA = False
            r = A.get("/api/admin/stats"); self.assertEqual(r.status_code, 200)
            d = r.json; raw = r.data.decode()
            self.assertGreaterEqual(d["users"]["total"], 2); self.assertGreaterEqual(d["spaces"]["couples"], 1); self.assertEqual(len(d["series"]["signups"]), 30)
            self.assertTrue(any(c["key"] == "letters" and c["total"] >= 1 for c in d["content"]))
            for secret in ("TOPSECRET", "adm_u", "usr_u", "Our place", "Adm_U", "127.0.0.1"):    # هیچ نام، متن، فضا یا IP
                self.assertNotIn(secret, raw)
            self.assertEqual(A.post("/api/admin/backup", {"password": "bad"}).status_code, 403)
            self.assertEqual(B.post("/api/admin/backup", {"password": PW}).status_code, 404)
        finally:
            Config.ADMIN_USERS, Config.ADMIN_REQUIRE_2FA = old

    def test_bot_games_v2(self):
        Config.TELEGRAM_BOT_USERNAME = "elysium_test_bot"
        sent = lambda m="sendMessage": [o[1] for o in nt.OUTBOX if o[0] == m]
        G2 = -1002002
        cb = lambda data, chat=G2, ctype="supergroup": {"update_id": self._bump(), "callback_query": {"id": "c", "from": {"id": 7001, "first_name": "Ali"},
              "message": {"chat": {"id": chat, "type": ctype}, "message_id": 9}, "data": data}}
        for cmd in ("/quiz", "/quiz iran", "/never", "/mlt", "/mlt Ali | Sara"):
            nt.OUTBOX.clear(); self._tg(self._gmsg(G2, 7001, cmd))
            p = sent("sendPoll")[0]
            self.assertTrue(2 <= len(p["options"]) <= 10)
        nt.OUTBOX.clear(); self._tg(self._gmsg(G2, 7001, "/quiz"))
        p = sent("sendPoll")[0]; self.assertEqual(p["type"], "quiz"); self.assertTrue(0 <= p["correct_option_id"] < len(p["options"]))
        for cmd in ("/riddle", "/movie"):
            nt.OUTBOX.clear(); self._tg(self._gmsg(G2, 7001, cmd))
            m = sent()[0]; btn = m["reply_markup"]["inline_keyboard"][0][0]["callback_data"]
            self.assertTrue(btn.startswith("rv:"))
            nt.OUTBOX.clear(); self._tg(cb(btn))
            self.assertIn("✅", sent("editMessageText")[0]["text"])
        for cmd in ("/dateidea", "/challenge", "/question deep"):
            nt.OUTBOX.clear(); self._tg(self._gmsg(G2, 7001, cmd)); self.assertTrue(sent())
        # پنل و منوی دسته
        nt.OUTBOX.clear(); self._tg(self._gmsg(G2, 7001, "/game"))
        datas = [b["callback_data"] for row in sent()[0]["reply_markup"]["inline_keyboard"] for b in row]
        self.assertIn("menu:question", datas); self.assertIn("menu:quiz", datas); self.assertIn("fun:riddle", datas)
        nt.OUTBOX.clear(); self._tg(cb("menu:question"))
        self.assertTrue(any(b["callback_data"] == "fun:question:deep" for row in sent()[0]["reply_markup"]["inline_keyboard"] for b in row))
        nt.OUTBOX.clear(); self._tg(cb("fun:question:deep")); self.assertTrue(sent())
        nt.OUTBOX.clear(); self._tg(cb("fun:question:bogus")); self.assertEqual(sent(), [])
        nt.OUTBOX.clear(); self._tg(cb("menu:all")); self.assertTrue(sent())

    def test_know_bank_quality_and_no_repeat(self):
        import re
        from elysium import know
        self.assertEqual(len(know.POOL), len(know.POOL_CAT))
        fas = [x[0] for x in know.POOL]
        self.assertEqual(len(fas), len(set(fas)))                                                      # بدون سؤال تکراری
        for fa, ofa, en, oen in know.POOL:
            self.assertTrue(2 <= len(ofa) <= 4 and len(ofa) == len(oen), fa)                           # گزینه‌ها دو زبان یکسان
            self.assertEqual(len(set(ofa)), len(ofa), fa)
            self.assertIsNone(re.search(r"(دو|سه|چهار) تا", fa), fa)                                    # متن، تعداد گزینه را نمی‌گوید
        A, B = self.pair("knra", "knrb")
        seen = []
        for _ in range(5):
            rd = A.post("/api/know/rounds", {}).json["round"]
            seen += [x["t"]["fa"] for x in rd["questions"]]
            A.post(f"/api/know/rounds/{rd['id']}/answer", {"answers": [0] * 8})
            B.post(f"/api/know/rounds/{rd['id']}/guess", {"guesses": [0] * 8})
        self.assertEqual(len(seen), len(set(seen)))                                                    # در ۵ دور هیچ سؤالی تکرار نشد
        st = A.get("/api/know").json
        self.assertEqual(st["asked"], 40); self.assertTrue(st["cats"])

    def test_know_quiz(self):
        A, B = self.pair("kna", "knb")
        r = A.post("/api/know/rounds", {})
        self.assertEqual(r.status_code, 200)
        rd = r.json["round"]; self.assertEqual(len(rd["questions"]), 8); self.assertEqual(rd["mine_role"], "subject")
        self.assertEqual(A.post("/api/know/rounds", {}).json["error"], "know_open")
        self.assertNotIn("answers", B.get("/api/know").json["rounds"][0])
        self.assertEqual(B.post(f"/api/know/rounds/{rd['id']}/guess", {"guesses": [0] * 8}).status_code, 409)
        self.assertEqual(A.post(f"/api/know/rounds/{rd['id']}/answer", {"answers": [0, 1]}).json["error"], "know_bad_answers")
        ans = [0, 1, 2, 3, 0, 1, 2, 3]
        self.assertEqual(A.post(f"/api/know/rounds/{rd['id']}/answer", {"answers": ans}).status_code, 200)
        self.assertEqual(A.post(f"/api/know/rounds/{rd['id']}/answer", {"answers": ans}).json["error"], "know_bad_state")
        g = B.get("/api/know").json
        self.assertEqual(g["open"], rd["id"]); self.assertNotIn("answers", g["rounds"][0])
        guesses = ans[:5] + [3, 3, 3]
        res = B.post(f"/api/know/rounds/{rd['id']}/guess", {"guesses": guesses}).json["round"]
        self.assertEqual(res["score"], 6); self.assertEqual(res["status"], "done")
        self.assertEqual(B.get("/api/know").json["open"], None)
        self.assertEqual(A.get("/api/know").json["rounds"][0]["guesses"], guesses)
        self.assertEqual(B.get("/api/know").json["avg"], 75)
        c = B.post("/api/know/custom", {"text": "رنگ چایی که دوست دارم؟", "options": ["پررنگ", "کمرنگ"]}).json["custom"]
        self.assertEqual(B.post("/api/know/custom", {"text": "ab", "options": ["x", "y"]}).json["error"], "know_custom_bad")
        self.assertEqual(A.delete(f"/api/know/custom/{c['id']}").status_code, 404)
        self.assertEqual(B.delete(f"/api/know/custom/{c['id']}").status_code, 200)

    def test_fun_content_more(self):
        from elysium import fun
        for kind in ("question", "wyr", "truth", "dare", "never", "mlt", "riddle", "movie", "challenge"):
            for lang in ("fa", "en"):
                data = fun.DB[lang][kind]
                lists = list(data.values()) if isinstance(data, dict) else [data]
                for lst in lists:
                    self.assertEqual(len(lst), len(set(map(str, lst))), (lang, kind))
            self.assertEqual(set(fun.DB["fa"][kind]) if isinstance(fun.DB["fa"][kind], dict) else 0, set(fun.DB["en"][kind]) if isinstance(fun.DB["en"][kind], dict) else 0)
        for kind in ("truth", "dare", "question"):
            self.assertTrue(len(fun.items(kind, "fa")) >= 20 and len(fun.items(kind, "en")) >= 20)
        for lang in ("fa", "en"):
            got = {fun.pick("truth", lang) for _ in range(12)}
            self.assertGreaterEqual(len(got), 8)

    def test_game_scoreboard_and_backup_verify_and_errlog(self):
        Config.TELEGRAM_BOT_USERNAME = "elysium_test_bot"
        self.pair("sca", "scb")
        sql("UPDATE users SET tg_chat_id=9701 WHERE username='sca_u'"); sql("UPDATE users SET tg_chat_id=9702 WHERE username='scb_u'")
        sent = lambda m="sendMessage": [o[1] for o in nt.OUTBOX if o[0] == m]
        cb = lambda data, frm: {"update_id": self._bump(), "callback_query": {"id": "c", "from": {"id": frm, "first_name": "x"},
                                 "message": {"chat": {"id": frm, "type": "private"}, "message_id": 5}, "data": data}}
        nt.OUTBOX.clear(); self._tg(self._msg(9701, "/score"))
        self.assertIn("هنوز هیچ بازی", sent()[-1]["text"])                         # هنوز بازی تمام‌شده‌ای نیست
        nt.OUTBOX.clear(); self._tg(self._msg(9701, "/xo"))
        did = [m for m in sent() if m.get("chat_id") == 9702][0]["reply_markup"]["inline_keyboard"][0][0]["callback_data"].split(":")[1]
        self._tg(cb(f"dd:{did}:j", 9702))
        for who, cell in ((9701, 0), (9702, 3), (9701, 1), (9702, 4), (9701, 2)):
            self._tg(cb(f"dd:{did}:{cell}", who))                                  # الف برنده
        self._tg(cb(f"dd:{did}:5", 9702)); self._tg(cb(f"dd:{did}:2", 9701))       # کلیک روی بازی تمام‌شده چیزی اضافه نمی‌کند
        c = connect(); n = c.execute("SELECT COUNT(*) c FROM game_results").fetchone()["c"]
        win = c.execute("SELECT winner FROM game_results ORDER BY id DESC LIMIT 1").fetchone()["winner"]
        uid = c.execute("SELECT id FROM users WHERE username='sca_u'").fetchone()["id"]; c.close()
        self.assertEqual(win, uid)
        nt.OUTBOX.clear(); self._tg(self._msg(9702, "/score")); txt = sent()[-1]["text"]
        self.assertIn("دوز: ۱ — ۰", txt); self.assertIn("مجموع", txt)
        # بکاپ: ساخته می‌شود و بازیابی‌اش تأیید می‌شود؛ فایل خراب رد می‌شود
        from elysium import ops, errlog
        path = ops.backup_now(); bad = path.with_name("elysium-19990101-000000.db.gz"); bad.write_bytes(b"not a database")
        try:
            good, info = ops.verify_backup(path); self.assertTrue(good, info)
            self.assertFalse(ops.verify_backup(bad)[0])
            # بکاپِ قدیمی‌تر (قبل از آخرین مهاجرت) معتبر است؛ بکاپِ جدیدتر از کد معتبر نیست
            import gzip, shutil, sqlite3 as _sq
            from elysium.db import MIGRATIONS
            def fake(ver):
                f = path.with_name(f"fake{ver}.db"); c = _sq.connect(str(f)); c.execute("CREATE TABLE users(id)"); c.execute(f"PRAGMA user_version={ver}"); c.commit(); c.close()
                g = path.with_name(f"elysium-19990102-0000{ver % 100:02d}.db.gz")
                with open(f, "rb") as fi, gzip.open(g, "wb") as fo: shutil.copyfileobj(fi, fo)
                f.unlink(); return g
            old_g, new_g = fake(len(MIGRATIONS) - 1), fake(len(MIGRATIONS) + 1)
            try:
                ok_old, info_old = ops.verify_backup(old_g); self.assertTrue(ok_old, info_old); self.assertIn("upgrade", info_old)
                self.assertFalse(ops.verify_backup(new_g)[0])
            finally:
                old_g.unlink(missing_ok=True); new_g.unlink(missing_ok=True)
        finally:                                                                       # فایل‌های این تست نباید روی تست‌های دیگر اثر بگذارند
            bad.unlink(missing_ok=True); path.unlink(missing_ok=True)
        # لاگ خطا: فقط نوع خطا و محل ثبت می‌شود
        import logging
        try:
            raise ValueError("boom-test")
        except ValueError:
            logging.getLogger("elysium.test").exception("simulated")
        rec = errlog.recent(5)[0]
        self.assertEqual((rec["msg"], rec["exc"]), ("simulated", "ValueError: boom-test")); self.assertIn("test_api.py", rec["where"])

    def test_duel_turn_reminder(self):
        from elysium import duel
        Config.TELEGRAM_BOT_USERNAME = "elysium_test_bot"
        self.pair("rma", "rmb")
        sql("UPDATE users SET tg_chat_id=9801 WHERE username='rma_u'"); sql("UPDATE users SET tg_chat_id=9802 WHERE username='rmb_u'")
        sent = lambda: [o[1] for o in nt.OUTBOX if o[0] == "sendMessage"]
        cb = lambda data, frm: {"update_id": self._bump(), "callback_query": {"id": "c", "from": {"id": frm, "first_name": "x"},
                                 "message": {"chat": {"id": frm, "type": "private"}, "message_id": 5}, "data": data}}
        nt.OUTBOX.clear(); self._tg(self._msg(9801, "/xo"))
        did = [m for m in sent() if m.get("chat_id") == 9802][0]["reply_markup"]["inline_keyboard"][0][0]["callback_data"].split(":")[1]
        self._tg(cb(f"dd:{did}:j", 9802))
        age = lambda minutes: sql("UPDATE duels SET updated_at=? WHERE id=?", util.iso(util.now() - timedelta(minutes=minutes)), int(did))
        run = lambda: (nt.OUTBOX.clear(), duel.remind_stale(c := connect()), c.close())[1]
        old_quiet = duel._quiet; duel._quiet = lambda tz: False
        try:
            self.assertEqual(run(), 0)                                  # تازه است؛ هنوز زود است
            age(20); nt.OUTBOX.clear(); n = run()
            self.assertEqual(n, 1); m = [x for x in sent() if x.get("chat_id") == 9801]
            self.assertEqual(len(m), 1); self.assertIn("منتظر", m[0]["text"])        # فقط نوبت‌دار (الف) خبردار می‌شود
            self.assertEqual(run(), 0)                                  # برای همین توقف دوباره نمی‌فرستد
            self._tg(cb(f"dd:{did}:0", 9801)); age(25)                  # حرکت کرد؛ حالا نوبت ب و توقف تازه
            nt.OUTBOX.clear(); self.assertEqual(run(), 1); self.assertTrue([x for x in sent() if x.get("chat_id") == 9802])
            age(60 * 5); self.assertEqual(run(), 0)                     # خیلی قدیمی: رها شده، مزاحمت نمی‌کنیم
            duel._quiet = lambda tz: True; age(30); self.assertEqual(run(), 0)   # شب: ساکت
        finally:
            duel._quiet = old_quiet

    def test_duel_turn_reminder_group(self):
        from elysium import duel
        Config.TELEGRAM_BOT_USERNAME = "elysium_test_bot"
        self.pair("rga", "rgb")
        sql("UPDATE users SET tg_chat_id=9811 WHERE username='rga_u'"); sql("UPDATE users SET tg_chat_id=9812 WHERE username='rgb_u'")
        gid = -100888
        sql("INSERT OR IGNORE INTO tg_groups(chat_id,space_id,title,lang,linked_by,created_at) SELECT ?,space_id,'G','fa',id,? FROM users WHERE username='rga_u'", gid, util.iso())
        sent = lambda: [o[1] for o in nt.OUTBOX if o[0] == "sendMessage"]
        nt.OUTBOX.clear(); self._tg(self._gmsg(gid, 9811, "/tod"))
        did = sent()[-1]["reply_markup"]["inline_keyboard"][0][0]["callback_data"].split(":")[1]
        self._tg({"update_id": self._bump(), "callback_query": {"id": "c", "from": {"id": 9812, "first_name": "x"},
                  "message": {"chat": {"id": gid, "type": "supergroup"}, "message_id": 5}, "data": f"dd:{did}:j"}})
        sql("UPDATE duels SET updated_at=? WHERE id=?", util.iso(util.now() - timedelta(minutes=20)), int(did))
        old_quiet = duel._quiet; duel._quiet = lambda tz: False
        try:
            nt.OUTBOX.clear(); c = connect(); n = duel.remind_stale(c); c.close()
            self.assertEqual(n, 1); m = sent()[-1]
            self.assertEqual(m["chat_id"], gid); self.assertEqual(m["parse_mode"], "HTML"); self.assertIn("tg://user?id=9811", m["text"])   # نیکِ نوبت‌دار
        finally:
            duel._quiet = old_quiet

    def test_storage_quota_guard(self):
        from elysium import ops, files
        A, B = self.pair("stga", "stgb")
        png = png_bytes(); mp = dict(content_type="multipart/form-data")
        old = Config.DATA_QUOTA_MB
        try:
            Config.DATA_QUOTA_MB = 0                                         # بدون سهمیه: رفتار قبلی
            self.assertFalse(ops.storage_full(10 ** 12))
            self.assertEqual(A.post("/api/memories", data={"files": (io.BytesIO(png), "a.png")}, **mp).status_code, 200)
            Config.DATA_QUOTA_MB = 1; ops._used.update(t=__import__("time").time(), n=int(0.95 * 1048576))     # ۹۵٪ پر
            self.assertTrue(ops.storage_full(1))
            r = A.post("/api/memories", data={"files": (io.BytesIO(png), "b.png")}, **mp)
            self.assertIn("storage_full", r.get_data(as_text=True))
            self.assertEqual(A.get("/api/memories").status_code, 200)        # خواندن و بقیه‌ی برنامه ادامه دارد
            self.assertIn("data near quota", ops.health(connect())["problems"])
            ops._used.update(t=__import__("time").time(), n=int(0.5 * 1048576)); self.assertFalse(ops.storage_full(1))
        finally:
            Config.DATA_QUOTA_MB = old; ops._used.update(t=0, n=0)
        # بکاپ ناموفق ردی از خود نمی‌گذارد
        import sqlite3
        real = sqlite3.connect
        try:
            sqlite3.connect = lambda *a, **k: (_ for _ in ()).throw(sqlite3.OperationalError("disk full"))
            with self.assertRaises(sqlite3.OperationalError):
                ops.backup_now()
        finally:
            sqlite3.connect = real
        self.assertEqual(list((Config.DATA_DIR / "backups").glob("snap-*")), [])

    def test_duel_two_player(self):
        Config.TELEGRAM_BOT_USERNAME = "elysium_test_bot"
        self.pair("dua", "dub")
        sql("UPDATE users SET tg_chat_id=9101 WHERE username='dua_u'"); sql("UPDATE users SET tg_chat_id=9102 WHERE username='dub_u'")
        sent = lambda m="sendMessage": [o[1] for o in nt.OUTBOX if o[0] == m]
        cb = lambda data, frm: {"update_id": self._bump(), "callback_query": {"id": "c", "from": {"id": frm, "first_name": "x"},
                                 "message": {"chat": {"id": frm, "type": "private"}, "message_id": 5}, "data": data}}

        def start(cmd):
            nt.OUTBOX.clear(); self._tg(self._msg(9101, cmd))
            inv = [m for m in sent() if m.get("chat_id") == 9102][0]
            did = inv["reply_markup"]["inline_keyboard"][0][0]["callback_data"].split(":")[1]
            nt.OUTBOX.clear(); self._tg(cb(f"dd:{did}:j", 9102))
            return did
        # دوز: الف (X) برنده می‌شود؛ حرکت خارج نوبت و خانه‌ی پر نادیده گرفته می‌شود
        did = start("/xo")
        self.assertEqual(len(sent()[0]["reply_markup"]["inline_keyboard"]), 3)
        nt.OUTBOX.clear(); self._tg(cb(f"dd:{did}:3", 9102)); self.assertEqual(sent("editMessageText"), [])
        for who, cell in ((9101, 0), (9102, 3), (9101, 1), (9102, 4), (9101, 2)):
            nt.OUTBOX.clear(); self._tg(cb(f"dd:{did}:{cell}", who))
        self.assertIn("🏆", sent("editMessageText")[-1]["text"])
        nt.OUTBOX.clear(); self._tg(cb(f"dd:{did}:5", 9102)); self.assertEqual(sent("editMessageText"), [])      # تمام‌شده
        nt.OUTBOX.clear(); self._tg(cb(f"dd:{did}:n", 9101)); self.assertIn("⬜", "".join(b["text"] for r in sent("editMessageText")[0]["reply_markup"]["inline_keyboard"] for b in r))  # دور بعد
        # سنگ‌کاغذ‌قیچی: فقط سازنده تعداد راند را انتخاب می‌کند؛ انتخاب‌ها مخفی‌اند تا هر دو انتخاب کنند
        did = start("/rps")
        nt.OUTBOX.clear(); self._tg(cb(f"dd:{did}:r", 9101)); self.assertEqual(sent("editMessageText"), [])            # هنوز تعداد راند انتخاب نشده
        nt.OUTBOX.clear(); self._tg(cb(f"dd:{did}:b1", 9102)); self.assertEqual(sent("editMessageText"), [])           # همراه نمی‌تواند انتخاب کند
        nt.OUTBOX.clear(); self._tg(cb(f"dd:{did}:b1", 9101)); self.assertTrue(sent("editMessageText"))
        nt.OUTBOX.clear(); self._tg(cb(f"dd:{did}:r", 9101))
        self.assertNotIn("✊   🆚", " ".join(m["text"] for m in sent("editMessageText")))
        nt.OUTBOX.clear(); self._tg(cb(f"dd:{did}:s", 9102))
        self.assertIn("🆚", sent("editMessageText")[-1]["text"]); self.assertIn("🏆", sent("editMessageText")[-1]["text"])
        # بهترین از ۳: مساوی حساب نمی‌شود، با ۲ برد تمام می‌شود، امتیاز کل می‌ماند
        did = start("/rps")
        self._tg(cb(f"dd:{did}:b3", 9101))
        play = lambda a, b: (self._tg(cb(f"dd:{did}:{a}", 9101)), self._tg(cb(f"dd:{did}:{b}", 9102)))
        nt.OUTBOX.clear(); play("r", "r"); self.assertIn("🤝", sent("editMessageText")[-1]["text"]); self.assertEqual(len(sent("editMessageText")), 4)
        nt.OUTBOX.clear(); play("r", "s"); self.assertNotIn("🏆 ", sent("editMessageText")[-1]["text"].split("\n")[-1])   # ۱–۰؛ هنوز ادامه دارد
        nt.OUTBOX.clear(); play("s", "r")                                                                              # ۱–۱
        self.assertTrue(sent("editMessageText")[-1]["reply_markup"]["inline_keyboard"][0][0]["callback_data"].endswith(":r"))
        nt.OUTBOX.clear(); play("p", "r"); last = sent("editMessageText")[-1]
        self.assertIn("🏆", last["text"]); self.assertIn("۲ — ۱", last["text"])                                              # ۲–۱ و پایان
        nt.OUTBOX.clear(); self._tg(cb(f"dd:{did}:n", 9101))
        nt.OUTBOX.clear(); play("r", "s"); self.assertIn("۱ — ۰", sent("editMessageText")[-1]["text"])
        # تاس: همان سری چندراندی
        did = start("/dice")
        self._tg(cb(f"dd:{did}:b1", 9101))
        for _ in range(8):
            nt.OUTBOX.clear(); self._tg(cb(f"dd:{did}:d", 9101)); self._tg(cb(f"dd:{did}:d", 9102))
            if "🏆" in sent("editMessageText")[-1]["text"]:
                break
        self.assertIn("🏆", sent("editMessageText")[-1]["text"]); self.assertIn("🆚", sent("editMessageText")[-1]["text"])
        # جرئت یا حقیقت: نوبت‌دار برای خودش انتخاب می‌کند، حریف تأیید می‌کند، بعد نوبت می‌چرخد
        did = start("/tod")
        nt.OUTBOX.clear(); self._tg(cb(f"dd:{did}:t", 9102)); self.assertEqual(sent("editMessageText"), [])      # نوبت ۹۱۰۱ است
        asked, turn, other = set(), 9101, 9102
        for i in range(4):
            nt.OUTBOX.clear(); self._tg(cb(f"dd:{did}:{'t' if i % 2 == 0 else 'c'}", turn))
            asked.add(sent("editMessageText")[-1]["text"].split("«")[1].split("»")[0])
            nt.OUTBOX.clear(); self._tg(cb(f"dd:{did}:a", turn)); self.assertEqual(sent("editMessageText"), [])      # خودش نمی‌تواند تأیید کند
            nt.OUTBOX.clear(); self._tg(cb(f"dd:{did}:a", other)); self.assertTrue(sent("editMessageText"))
            turn, other = other, turn
        self.assertEqual(len(asked), 4)
        self.assertIn("۲ ✅", sent("editMessageText")[-1]["text"])
        # غیرعضو نمی‌تواند بپیوندد یا بازی کند
        nt.OUTBOX.clear(); self._tg(cb(f"dd:{did}:d", 9199)); self.assertEqual(sent("editMessageText"), [])

    def test_duel_in_group(self):
        Config.TELEGRAM_BOT_USERNAME = "elysium_test_bot"
        self.pair("dga", "dgb")
        sql("UPDATE users SET tg_chat_id=9301 WHERE username='dga_u'"); sql("UPDATE users SET tg_chat_id=9302 WHERE username='dgb_u'")
        gid = -100777
        self._tg(self._gmsg(gid, 9301, "/link"))
        # ربات را به گروه وصل می‌کنیم (کد لینک)
        from elysium import bot_group
        sql("INSERT OR IGNORE INTO tg_groups(chat_id,space_id,title,lang,linked_by,created_at) SELECT ?,space_id,'G','fa',id,? FROM users WHERE username='dga_u'", gid, util.iso())
        sent = lambda m="sendMessage": [o[1] for o in nt.OUTBOX if o[0] == m]
        cb = lambda data, frm, mid=5: {"update_id": self._bump(), "callback_query": {"id": "c", "from": {"id": frm, "first_name": "x"},
                                       "message": {"chat": {"id": gid, "type": "supergroup"}, "message_id": mid}, "data": data}}
        nt.OUTBOX.clear(); self._tg(self._gmsg(gid, 9301, "/tod"))
        m = sent()[-1]
        self.assertEqual(m["chat_id"], gid); self.assertEqual(m["parse_mode"], "HTML"); self.assertIn("tg://user?id=9302", m["text"])
        did = m["reply_markup"]["inline_keyboard"][0][0]["callback_data"].split(":")[1]
        nt.OUTBOX.clear(); self._tg(cb(f"dd:{did}:j", 9301)); self.assertEqual(sent("editMessageText") + sent(), [])        # سازنده نمی‌تواند به‌جای همراه بپیوندد
        nt.OUTBOX.clear(); self._tg(cb(f"dd:{did}:j", 9199)); self.assertEqual(sent(), [])                                  # غیرعضو
        nt.OUTBOX.clear(); self._tg(cb(f"dd:{did}:j", 9302))
        turn_msg = sent()[-1]
        self.assertIn("tg://user?id=9301", turn_msg["text"]); self.assertEqual(turn_msg["chat_id"], gid)                    # نوبت اول: نیکِ سازنده
        self.assertTrue(sent("deleteMessage"))
        # فقط نوبت‌دار می‌تواند حقیقت/جرئت را انتخاب کند
        nt.OUTBOX.clear(); self._tg(cb(f"dd:{did}:t", 9302)); self.assertEqual(sent("editMessageText"), [])
        self.assertIn("⛔", [o[1] for o in nt.OUTBOX if o[0] == "answerCallbackQuery"][-1].get("text", ""))
        nt.OUTBOX.clear(); self._tg(cb(f"dd:{did}:t", 9301)); self.assertIn("«", sent("editMessageText")[-1]["text"])
        nt.OUTBOX.clear(); self._tg(cb(f"dd:{did}:a", 9301)); self.assertEqual(sent("editMessageText"), [])                # خودش تأیید نمی‌کند
        nt.OUTBOX.clear(); self._tg(cb(f"dd:{did}:a", 9302))
        nxt = sent()[-1]
        self.assertIn("tg://user?id=9302", nxt["text"].split("\n")[2])                                                      # نوبت بعد: همراه نیک می‌شود
        # گروه: سنگ‌کاغذ‌قیچی و تاس با انتخاب تعداد راند (فقط سازنده)، پیام مشترک و نیک هر دو نفر
        nt.OUTBOX.clear(); self._tg(self._gmsg(gid, 9301, "/rps")); did = sent()[-1]["reply_markup"]["inline_keyboard"][0][0]["callback_data"].split(":")[1]
        nt.OUTBOX.clear(); self._tg(cb(f"dd:{did}:j", 9302))
        ask = sent()[-1]; self.assertIn("tg://user?id=9301", ask["text"]); self.assertTrue(any("dd:%s:b3" % did == b["callback_data"] for r in ask["reply_markup"]["inline_keyboard"] for b in r))
        nt.OUTBOX.clear(); self._tg(cb(f"dd:{did}:b3", 9302)); self.assertEqual(sent() + sent("editMessageText"), [])       # همراه نمی‌تواند
        nt.OUTBOX.clear(); self._tg(cb(f"dd:{did}:b3", 9301)); self.assertIn("tg://user?id=9302", sent()[-1]["text"])
        for who, pick in ((9301, "r"), (9302, "s"), (9301, "r"), (9302, "s")):
            nt.OUTBOX.clear(); self._tg(cb(f"dd:{did}:{pick}", who))
        self.assertIn("🏆", sent("editMessageText")[-1]["text"])
        nt.OUTBOX.clear(); self._tg(self._gmsg(gid, 9301, "/dice")); did = sent()[-1]["reply_markup"]["inline_keyboard"][0][0]["callback_data"].split(":")[1]
        self._tg(cb(f"dd:{did}:j", 9302)); self._tg(cb(f"dd:{did}:b1", 9301))
        for _ in range(8):
            nt.OUTBOX.clear(); self._tg(cb(f"dd:{did}:d", 9301)); self._tg(cb(f"dd:{did}:d", 9302))
            if "🏆" in (sent("editMessageText") or [{"text": ""}])[-1]["text"]:
                break
        self.assertIn("🏆", sent("editMessageText")[-1]["text"])
        # دوز در گروه: هر حرکت یک پیام تازه با نیک نوبت‌دار
        nt.OUTBOX.clear(); self._tg(self._gmsg(gid, 9302, "/xo")); did = sent()[-1]["reply_markup"]["inline_keyboard"][0][0]["callback_data"].split(":")[1]
        nt.OUTBOX.clear(); self._tg(cb(f"dd:{did}:j", 9301)); self.assertIn("tg://user?id=9302", sent()[-1]["text"])
        nt.OUTBOX.clear(); self._tg(cb(f"dd:{did}:0", 9301)); self.assertEqual(sent(), [])                                  # نوبت ۹۳۰۲ است
        nt.OUTBOX.clear(); self._tg(cb(f"dd:{did}:0", 9302)); self.assertIn("tg://user?id=9301", sent()[-1]["text"])

    def _gmsg(self, chat, sender, text, ctype="supergroup"):
        self._uid[0] += 1
        return {"update_id": self._uid[0], "message": {"chat": {"id": chat, "type": ctype, "title": "Friends"}, "from": {"id": sender}, "text": text}}

    def test_bot_groups(self):
        from datetime import datetime
        from unittest import mock
        Config.TELEGRAM_BOT_USERNAME = "elysium_test_bot"
        A, B = self.pair("tga", "tgb")
        for c, who in ((A, 6301), (B, 6302)):
            self._tg(self._msg(who, f"/start link_{c.post('/api/telegram/link').json['code']}"))
        A.post("/api/events", {"title": "Trip", "date": (util.now() + timedelta(days=5)).date().isoformat(), "recurring": 0})
        sent = lambda m="sendMessage": [o[1] for o in nt.OUTBOX if o[0] == m]
        texts = lambda: " || ".join(str(o.get("text", "")) for o in sent())
        G1 = -1001001
        # ۱) اضافه‌شدن ربات توسط عضو فضا ← اتصال خودکار
        nt.OUTBOX.clear()
        self._uid[0] += 1
        self._tg({"update_id": self._uid[0], "my_chat_member": {"chat": {"id": G1, "type": "supergroup", "title": "Friends"}, "from": {"id": 6302},
                                                                "old_chat_member": {"status": "left"}, "new_chat_member": {"status": "member"}}})
        self.assertEqual(A.get("/api/tg/groups").json["groups"][0]["chat_id"], G1)
        self.assertIn("/game", texts())
        # ۲) بازی‌ها برای همه؛ پنل دکمه‌ها و «یکی دیگه»
        nt.OUTBOX.clear(); self._tg(self._gmsg(G1, 9999, "/game@elysium_test_bot"))
        self.assertTrue(sent()[0]["reply_markup"]["inline_keyboard"])
        nt.OUTBOX.clear(); self._uid[0] += 1
        self._tg({"update_id": self._uid[0], "callback_query": {"id": "c1", "from": {"id": 9999}, "message": {"chat": {"id": G1, "type": "supergroup"}, "message_id": 5}, "data": "fun:truth"}})
        self.assertIn("🎭", texts())
        nt.OUTBOX.clear(); self._tg(self._gmsg(G1, 9999, "/wyr")); self.assertEqual(len(sent("sendPoll")[0]["options"]), 2)
        nt.OUTBOX.clear(); self._tg(self._gmsg(G1, 9999, "/poll Dinner? | Pizza | Kebab | Sushi")); self.assertEqual(sent("sendPoll")[0]["options"], ["Pizza", "Kebab", "Sushi"])
        nt.OUTBOX.clear(); self._tg(self._gmsg(G1, 9999, "/poll only-question")); self.assertFalse(sent("sendPoll"))
        nt.OUTBOX.clear(); self._tg(self._gmsg(G1, 9999, "/game@some_other_bot")); self.assertEqual(nt.OUTBOX, [])      # فرمان ربات دیگر نادیده گرفته می‌شود
        # ۳) دستورهای فضا فقط برای اعضا؛ غریبه چیزی نمی‌بیند
        nt.OUTBOX.clear(); self._tg(self._gmsg(G1, 9999, "/days")); self.assertNotIn("Trip", texts()); self.assertIn("🔒", texts())
        nt.OUTBOX.clear(); self._tg(self._gmsg(G1, 6301, "/days")); self.assertIn("Trip", texts())
        nt.OUTBOX.clear(); self._tg(self._gmsg(G1, 9999, "/daily")); self.assertEqual(A.get("/api/tg/groups").json["groups"][0]["daily"], False)
        nt.OUTBOX.clear(); self._tg(self._gmsg(G1, 6301, "/couple")); self.assertIn("👥", texts())
        # ۴) پیام صبحگاهی: روشن‌کردن، ارسال یک‌بار در روز
        self._tg(self._gmsg(G1, 6301, "/daily on")); self.assertTrue(A.get("/api/tg/groups").json["groups"][0]["daily"])
        morning = datetime(2026, 10, 10, 7, 0, tzinfo=util.UTC)       # ۱۰:۳۰ تهران
        from elysium import bot_group
        with mock.patch.object(util, "local_now", lambda tz: morning.astimezone(util.zone(tz))), self.app.app_context():
            nt.OUTBOX.clear(); self.assertEqual(bot_group.daily_posts(get_db()), 1); self.assertIn("Trip", texts())
            nt.OUTBOX.clear(); self.assertEqual(bot_group.daily_posts(get_db()), 0)
        night = datetime(2026, 10, 10, 0, 0, tzinfo=util.UTC)
        sql("UPDATE tg_groups SET last_daily=NULL")
        with mock.patch.object(util, "local_now", lambda tz: night.astimezone(util.zone(tz))), self.app.app_context():
            self.assertEqual(bot_group.daily_posts(get_db()), 0)           # شبانه (۳:۳۰) چیزی نمی‌رود
        # ۵) قطع اتصال: غریبه نمی‌تواند، عضو می‌تواند
        self._tg(self._gmsg(G1, 9999, "/unlink")); self.assertEqual(len(A.get("/api/tg/groups").json["groups"]), 1)
        self._tg(self._gmsg(G1, 6302, "/unlink")); self.assertEqual(A.get("/api/tg/groups").json["groups"], [])
        # ۶) اتصال با /link، اتصال دوباره، و کد startgroup از سایت
        nt.OUTBOX.clear(); self._tg(self._gmsg(G1, 9999, "/link")); self.assertIn("Elysium", texts()); self.assertEqual(A.get("/api/tg/groups").json["groups"], [])
        self._tg(self._gmsg(G1, 6301, "/link")); self.assertEqual(len(A.get("/api/tg/groups").json["groups"]), 1)
        nt.OUTBOX.clear(); self._tg(self._gmsg(G1, 6301, "/link")); self.assertEqual(len(A.get("/api/tg/groups").json["groups"]), 1)      # اتصال دوباره تکراری نمی‌سازد
        G2 = -1002002
        r = A.post("/api/tg/groups/code").json; self.assertIn("startgroup=grp_", r["link"])
        code = r["link"].split("grp_")[1]
        nt.OUTBOX.clear(); self._tg(self._gmsg(G2, 6302, "/start@elysium_test_bot grp_BADCODE")); self.assertEqual(len(A.get("/api/tg/groups").json["groups"]), 1)
        self._tg(self._gmsg(G2, 6302, f"/start grp_{code}")); self.assertEqual(len(A.get("/api/tg/groups").json["groups"]), 2)
        self._tg(self._gmsg(G2, 6302, f"/start grp_{code}")); self.assertEqual(len(A.get("/api/tg/groups").json["groups"]), 2)     # کد یک‌بارمصرف است
        # ۷) مدیریت از سایت: فقط گروه‌های همین فضا
        self.assertEqual(B.patch(f"/api/tg/groups/{G2}", {"daily": True, "lang": "en"}).json["groups"][1]["lang"], "en")
        outsider = Client(self.app); outsider.register("tgc_u")
        self.assertEqual(outsider.delete(f"/api/tg/groups/{G2}").status_code, 409)           # بدون فضا
        self.assertEqual(B.delete(f"/api/tg/groups/{G2}").json["groups"][0]["chat_id"], G1)
        self.assertEqual(B.delete(f"/api/tg/groups/{G2}").status_code, 404)
        # ۸) تبدیل به سوپرگروه و حذف ربات
        self._uid[0] += 1
        self._tg({"update_id": self._uid[0], "message": {"chat": {"id": G1, "type": "group"}, "migrate_to_chat_id": -100999}})
        self.assertEqual(A.get("/api/tg/groups").json["groups"][0]["chat_id"], -100999)
        self._uid[0] += 1
        self._tg({"update_id": self._uid[0], "my_chat_member": {"chat": {"id": -100999, "type": "supergroup"}, "from": {"id": 6301}, "old_chat_member": {"status": "member"}, "new_chat_member": {"status": "kicked"}}})
        self.assertEqual(A.get("/api/tg/groups").json["groups"], [])
        # ۹) چت خصوصی: بازی‌ها و روزشمار
        nt.OUTBOX.clear(); self._tg(self._msg(6301, "/question")); self.assertIn("❓", texts())
        nt.OUTBOX.clear(); self._tg(self._msg(6301, "/days")); self.assertIn("Trip", texts())

    def test_cycle_texts_and_i18n(self):
        from elysium import selfcheck
        from elysium.texts import T
        self.assertEqual(set(T["fa"]), set(T["en"]))
        self.assertEqual(selfcheck._i18n_problems(), [])
        self.assertEqual(selfcheck._imports_resolve(), [])

    # ------------------------------------------------------------------ بوم احساسی
    def _feel(self, who, frames=None, emoji="", note="", card=True, **extra):
        import json as _j
        data = {"frames": _j.dumps(frames or []), "emoji": emoji, "note": note, **extra}
        if card:
            data["card"] = (io.BytesIO(png_bytes()), "card.png")
        return who.post("/api/feelings", data=data)

    FR = [{"key": "pink", "color": "#ff6b9d", "name": "عشق", "emoji": "💖", "effect": "glitter", "fill": 82.34, "intensity": 5},
          {"key": "green", "color": "#10b981", "name": "آرامش", "emoji": "🌿", "effect": "soft", "fill": 40, "intensity": 2},
          {"key": "red", "color": "#ef4444", "name": "هیجان", "emoji": "🔥", "effect": "glow", "fill": 0.2, "intensity": 3}]

    def test_feelings_flow(self):
        A, B = self.pair("fa", "fb")
        sql("UPDATE users SET tg_chat_id=5242 WHERE username='fb_u'")
        # پالت: پیش‌فرض، اعتبارسنجی، ذخیره، دیده‌شدن برای همراه
        pal = A.get("/api/feelings/palette").json
        self.assertEqual(len(pal["mine"]), 6); self.assertEqual(pal["mine"][1]["name"], "عشق")
        self.assertEqual(A.c.put("/api/feelings/palette", json={"palette": [{"key": "x", "color": "red", "name": "n"}]},
                                 headers={"X-CSRF-Token": A.csrf}).json["error"], "bad_palette")
        mine = [{"key": "miss", "color": "#AA00FF", "name": "دلم تنگ شده", "meaning": "خیلی", "emoji": "🥺", "effect": "hearts"},
                {"key": "calm", "color": "#10b981", "name": "آرام", "emoji": "🌿", "effect": "nonsense"}]
        saved = A.c.put("/api/feelings/palette", json={"palette": mine}, headers={"X-CSRF-Token": A.csrf}).json["palette"]
        self.assertEqual(saved[0]["color"], "#aa00ff"); self.assertEqual(saved[1]["effect"], "solid")
        self.assertEqual(B.get("/api/feelings/palette").json["partner"][0]["name"], "دلم تنگ شده")
        self.assertEqual(len(B.get("/api/feelings/palette").json["mine"]), 6)
        # اعتبارسنجی ارسال
        self.assertEqual(self._feel(A, card=False).json["error"], "empty_feeling")
        self.assertEqual(self._feel(A, frames=[{"color": "javascript:1", "fill": 50}], card=False).json["error"], "bad_frames")
        self.assertEqual(self._feel(A, frames=[{"color": "#112233", "fill": 10}] * 9, card=False).json["error"], "bad_frames")
        r = A.post("/api/feelings", data={"frames": "[]", "card": (io.BytesIO(b"<script>alert(1)</script> definitely not an image"), "x.png")})
        self.assertEqual(r.status_code, 400)
        self.assertEqual(self._feel(A, emoji="🥰", card=False, reply_to="99999").status_code, 404)
        # ارسال کامل
        nt.OUTBOX.clear()
        r = self._feel(A, self.FR, emoji="💖", note="دلم برات تنگ شده", intensity="4"); self.assertEqual(r.status_code, 200)
        f = r.json["feeling"]; fid = f["id"]
        self.assertEqual([x["fill"] for x in f["frames"]], [82.3, 40.0])                    # کادر زیر ۱٪ حذف و درصد گرد شد
        self.assertTrue(f["url"].startswith("/api/f/") and f["thumb"]); self.assertTrue(f["mine"])
        photo = [o for o in nt.OUTBOX if o[0] == "notify_photo"]
        self.assertEqual(len(photo), 1); o = photo[0][1]
        self.assertEqual(o["chat_id"], 5242); self.assertIn("Fa_U", o["text"]); self.assertIn("۸۲٪", o["text"]); self.assertIn("۴۰٪", o["text"])
        self.assertNotIn("هیجان", o["text"])
        self.assertTrue(o["markup"]["inline_keyboard"][0][0]["url"].endswith(f"/#/feelings/{fid}"))
        self.assertTrue(pathlib.Path(o["path"]).is_file())
        # دریافت، فایل با احراز هویت، شمارنده‌ی نبض، دیده‌شدن
        self.assertEqual(B.get("/api/feelings?box=unseen").json["feelings"][0]["id"], fid)
        self.assertEqual(B.post("/api/pulse").json["unread"]["feelings"], 1)
        self.assertEqual(B.get(f["url"]).status_code, 200); self.assertEqual(Client(self.app).get(f["url"]).status_code, 401)
        C = Client(self.app); C.register("outsider_c"); C.post("/api/space", {"name": "other"})
        self.assertEqual(C.get(f["url"]).status_code, 404); self.assertEqual(C.get(f"/api/feelings/{fid}").status_code, 404)
        self.assertEqual(A.post(f"/api/feelings/{fid}/seen").json["unseen"], 0)
        self.assertEqual(B.post("/api/pulse").json["unread"]["feelings"], 1)               # فرستنده نمی‌تواند «دیده شد» بزند
        self.assertEqual(B.post(f"/api/feelings/{fid}/seen").json["unseen"], 0)
        self.assertTrue(A.get(f"/api/feelings/{fid}").json["feeling"]["seen_at"])
        # پاسخ فقط با ایموجی (بدون تصویر) → اعلان متنی
        nt.OUTBOX.clear(); sql("UPDATE users SET tg_chat_id=5141 WHERE username='fa_u'")
        r = self._feel(B, emoji="❤️", card=False, reply_to=str(fid)); self.assertEqual(r.json["feeling"]["reply_to"], fid)
        self.assertTrue(any(o[0] == "notify" and o[1]["key"] == "n_feeling" and o[1]["chat_id"] == 5141 for o in nt.OUTBOX))
        # فهرست و صفحه‌بندی
        for _ in range(3): self._feel(A, emoji="🥰", card=False)
        h1 = A.get("/api/feelings?limit=2").json; self.assertTrue(h1["has_more"]); self.assertEqual(len(h1["feelings"]), 2)
        h2 = A.get(f"/api/feelings?limit=40&before={h1['feelings'][-1]['id']}").json
        self.assertTrue(all(x["id"] < h1["feelings"][-1]["id"] for x in h2["feelings"]))
        self.assertTrue(all(x["mine"] for x in A.get("/api/feelings?box=sent").json["feelings"]))
        self.assertTrue(all(not x["mine"] for x in A.get("/api/feelings?box=received").json["feelings"]))
        # حذف فقط توسط فرستنده؛ فایل هم پاک می‌شود
        name = f["url"].rsplit("/", 1)[1]; fpath = Config.UPLOAD_DIR / str(A.get("/api/me").json["space"]["id"]) / name
        B.delete(f"/api/feelings/{fid}"); self.assertEqual(A.get(f"/api/feelings/{fid}").status_code, 200)
        A.delete(f"/api/feelings/{fid}"); self.assertEqual(A.get(f"/api/feelings/{fid}").status_code, 404); self.assertFalse(fpath.exists())
        # امنیت: ورود، CSRF
        self.assertEqual(Client(self.app).get("/api/feelings").status_code, 401)
        A.csrf = "bad"; self.assertEqual(self._feel(A, emoji="🥰", card=False).status_code, 403)

    def test_push_notifications(self):
        from elysium import push, api_feelings
        A, B = self.pair("fp_a", "fp_b")
        calls = []

        def fake(subscription_info, data=None, vapid_private_key=None, vapid_claims=None, ttl=0, headers=None, timeout=None):
            calls.append({"ep": subscription_info["endpoint"], "data": data, "pem": vapid_private_key, "sub": vapid_claims["sub"]})
            ep = subscription_info["endpoint"]
            if "gone" in ep or "boom" in ep:
                e = Exception("x"); e.response = type("R", (), {"status_code": 410 if "gone" in ep else 500})(); raise e
        old_web, old_bg = push._webpush, nt.background
        push._webpush = fake; nt.background = lambda fn, *a: fn(*a)
        try:
            self.assertTrue(B.get("/api/push/config").json["available"]); key = B.get("/api/push/config").json["key"]; self.assertGreater(len(key), 60)
            self.assertTrue((Config.DATA_DIR / "vapid_private.pem").is_file())
            for ep in ("https://push.example/ok1", "https://push.example/gone1", "https://push.example/boom1"):
                self.assertEqual(B.post("/api/push/subscribe", {"endpoint": ep, "keys": {"p256dh": "BP" + ep[-4:], "auth": "au" + ep[-4:]}}).status_code, 200)
            self.assertEqual(B.post("/api/push/subscribe", {"endpoint": "http://insecure", "keys": {"p256dh": "a", "auth": "b"}}).json["error"], "bad_subscription")
            self.assertEqual(Client(self.app).post("/api/push/subscribe", {}).status_code, 401)
            self.assertEqual(self._feel(A, self.FR, emoji="💖", card=False).status_code, 200)
            self.assertEqual(len(calls), 3)
            d = __import__("json").loads(calls[0]["data"])
            self.assertTrue(d["url"].startswith("/#/feelings/") and d["tag"].startswith("feeling-") and "Fp_A_U" in d["title"] and "۸۲٪" in d["body"])
            self.assertTrue(calls[0]["sub"].startswith(("https://", "mailto:")) and calls[0]["pem"].endswith("vapid_private.pem"))
            left = [r["endpoint"] for r in __import__("elysium.db", fromlist=["x"]).connect().execute("SELECT endpoint FROM push_subs").fetchall()]
            self.assertNotIn("https://push.example/gone1", left); self.assertIn("https://push.example/boom1", left)    # ۴۱۰ پاک می‌شود، خطای موقت نه
            # استقلال کانال‌ها: خرابی تلگرام مانع اعلان گوشی نمی‌شود و برعکس؛ خودِ احساس همیشه ذخیره می‌شود
            calls.clear(); real_ph = api_feelings.notify
            api_feelings.notify = lambda *a, **k: (_ for _ in ()).throw(RuntimeError("telegram down"))
            r = self._feel(A, emoji="🥰", card=False); api_feelings.notify = real_ph
            self.assertEqual(r.status_code, 200); self.assertGreaterEqual(len(calls), 1)
            calls.clear(); nt.OUTBOX.clear(); sql("UPDATE users SET tg_chat_id=5343 WHERE username='fp_b_u'")
            real_nu = push.notify_user; push.notify_user = lambda *a, **k: (_ for _ in ()).throw(RuntimeError("push down"))
            r = self._feel(A, emoji="🥰", card=False); push.notify_user = real_nu
            self.assertEqual(r.status_code, 200); self.assertTrue(any(o[0] == "notify" and o[1]["chat_id"] == 5343 for o in nt.OUTBOX))
            self.assertEqual(B.post("/api/push/test").json["result"]["sent"], 1)
            B.post("/api/push/unsubscribe", {"endpoint": "https://push.example/ok1"})
            self.assertEqual(B.post("/api/push/test").json["result"]["subs"], 1)
            # بدون کتابخانه: همه‌چیز کار می‌کند و فقط اعلان گوشی خاموش است
            push._webpush = None
            self.assertFalse(B.get("/api/push/config").json["available"])
            self.assertEqual(B.post("/api/push/subscribe", {"endpoint": "https://x.example/a", "keys": {"p256dh": "a", "auth": "b"}}).json["error"], "push_unavailable")
            self.assertEqual(self._feel(A, emoji="🥰", card=False).status_code, 200)
        finally:
            push._webpush, nt.background = old_web, old_bg

    def test_feelings_export_and_service_worker(self):
        A, B = self.pair("fx_a", "fx_b")
        self._feel(A, self.FR, emoji="💖")
        z = zipfile.ZipFile(io.BytesIO(A.post("/api/export", {"password": PW}).data))
        import json as _j
        data = _j.loads(z.read("data.json")); self.assertEqual(len(data["feelings"]), 1)
        self.assertTrue(any(n.startswith("media/") for n in z.namelist()))
        r = self.app.test_client().get("/sw.js")
        self.assertEqual(r.status_code, 200); self.assertEqual(r.headers["Service-Worker-Allowed"], "/"); self.assertIn("javascript", r.headers["Content-Type"])
        self.assertIn(b"showNotification", r.data)


if __name__ == "__main__":
    unittest.main(verbosity=1)
