import pathlib, tempfile, time, unittest
from unittest import mock
from elysium import create_app


class R:
    def json(self): return {"ok": True, "result": {"message_id": 1}}


class AsyncWebhook(unittest.TestCase):
    def test_webhook_returns_fast_when_telegram_is_slow(self):
        app = create_app({"SECRET": "s" * 48, "DATA_DIR": pathlib.Path(tempfile.mkdtemp()), "COOKIE_SECURE": False,
                          "TELEGRAM_TOKEN": "1:x", "TELEGRAM_WEBHOOK_SECRET": "whs", "CRON_SECRET": "cr"})
        done = []
        def slow(*a, **k):
            time.sleep(0.6); done.append(1) if a[0].endswith("sendMessage") else None; return R()
        c = app.test_client()
        with mock.patch("requests.post", slow):
            t = time.time()
            for i in range(3):
                r = c.post("/hooks/telegram", json={"update_id": 700 + i, "message": {"chat": {"id": 9, "type": "private"}, "from": {"id": 5}, "text": "/start"}},
                           headers={"X-Telegram-Bot-Api-Secret-Token": "whs"})
                self.assertEqual(r.status_code, 200)
            self.assertLess(time.time() - t, 0.5)          # سرور منتظر تلگرام نمی‌ماند
            self.assertTrue(c.get("/hooks/cron?key=cr").json["ok"])
            time.sleep(3)
            self.assertEqual(len(done), 3)                 # کار در پس‌زمینه انجام شد


if __name__ == "__main__":
    unittest.main()
