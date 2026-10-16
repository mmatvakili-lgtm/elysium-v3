"""اعلان گوشی (Web Push) با کلیدهای VAPID.
- کلیدها اولین بار خودکار در پوشه‌ی data ساخته می‌شوند (هرگز در گیت نمی‌روند).
- بدون بسته‌ی pywebpush همه‌چیز کار می‌کند؛ فقط اعلان گوشی خاموش است (تلگرام جداست).
- ارسال در رشته‌ی پس‌زمینه انجام می‌شود و خطای آن هرگز مانع ذخیره یا اعلان تلگرام نمی‌شود."""
import base64
import json
import logging
import os

from flask import Blueprint, g, request

from .api_common import body, ok
from .config import Config
from .db import connect, get_db, one, q, run
from . import notify as nt, security as sec, util
from .texts import tr

try:
    from pywebpush import webpush as _webpush
except Exception:            # بسته نصب نیست
    _webpush = None

log = logging.getLogger("elysium.push")
bp = Blueprint("push", __name__, url_prefix="/api/push")
OUTBOX = []                  # وقتی ارسال ممکن نیست، برای تست/عیب‌یابی اینجا جمع می‌شود
MAX_DEVICES = 8
_KEYS = {}


def _paths():
    return Config.DATA_DIR / "vapid_private.pem"


def keys():
    """(مسیر کلید خصوصی، کلید عمومی base64url) یا (None, None) اگر cryptography نصب نیست."""
    pem = _paths()
    if str(pem) in _KEYS:
        return _KEYS[str(pem)]
    try:
        from cryptography.hazmat.primitives import serialization
        from cryptography.hazmat.primitives.asymmetric import ec
        if pem.exists():
            key = serialization.load_pem_private_key(pem.read_bytes(), password=None)
        else:
            Config.DATA_DIR.mkdir(parents=True, exist_ok=True)
            key = ec.generate_private_key(ec.SECP256R1())
            pem.write_bytes(key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8,
                                              serialization.NoEncryption()))
            try:
                os.chmod(pem, 0o600)
            except OSError:
                pass
        pub = key.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
        out = (str(pem), base64.urlsafe_b64encode(pub).rstrip(b"=").decode())
    except Exception:           # noqa: BLE001
        out = (None, None)
    _KEYS[str(pem)] = out
    return out


def available():
    return _webpush is not None and keys()[0] is not None


def _subject():
    return Config.BASE_URL if Config.BASE_URL.startswith("https://") else "mailto:noreply@elysium.invalid"


def deliver(user_id, payload):
    """به همه‌ی دستگاه‌های یک کاربر می‌فرستد. اشتراک‌های مرده خودکار پاک می‌شوند. {sent, failed, removed, subs}"""
    out = {"sent": 0, "failed": 0, "removed": 0, "subs": 0}
    if not available():
        OUTBOX.append(("unavailable", user_id, payload))
        return dict(out, unavailable=True)
    pem = keys()[0]
    conn = connect()
    try:
        subs = conn.execute("SELECT * FROM push_subs WHERE user_id=?", (user_id,)).fetchall()
        out["subs"] = len(subs)
        data = json.dumps(payload, ensure_ascii=False)
        for s in subs:
            try:
                _webpush(subscription_info={"endpoint": s["endpoint"], "keys": {"p256dh": s["p256dh"], "auth": s["auth"]}},
                         data=data, vapid_private_key=pem, vapid_claims={"sub": _subject()}, ttl=86400,
                         headers={"Urgency": "high"}, timeout=8)
                conn.execute("UPDATE push_subs SET last_ok=?, fails=0 WHERE id=?", (util.iso(), s["id"]))
                out["sent"] += 1
            except Exception as e:      # noqa: BLE001
                code = getattr(getattr(e, "response", None), "status_code", None)
                fails = s["fails"] + 1
                if code in (404, 410) or fails >= 8:      # اشتراک منقضی یا مدت‌ها خراب
                    conn.execute("DELETE FROM push_subs WHERE id=?", (s["id"],))
                    out["removed"] += 1
                else:
                    conn.execute("UPDATE push_subs SET fails=? WHERE id=?", (fails, s["id"]))
                out["failed"] += 1
                log.warning("push failed (%s): %s", code, type(e).__name__)      # بدون چاپ آدرس اشتراک
    finally:
        conn.close()
    return out


def notify_user(user, payload):
    """بی‌صدا و در پس‌زمینه؛ مستقل از اعلان تلگرام."""
    if not user:
        return False
    nt.background(deliver, user["id"], payload)
    return True


def feeling_payload(user, sender_name, fid, emoji, summary):
    lang = user["lang"]
    return {"title": tr(lang, "push_feeling_title", name=sender_name, emoji=emoji or "💌").strip(),
            "body": summary or tr(lang, "push_feeling_body"), "url": f"/#/feelings/{fid}", "tag": f"feeling-{fid}", "id": fid}


# ---------------------------------------------------------------- API
@bp.get("/config")
@sec.auth
def config():
    return ok(available=available(), key=keys()[1] if available() else None,
              devices=one("SELECT COUNT(*) c FROM push_subs WHERE user_id=?", (g.user["id"],))["c"])


@bp.post("/subscribe")
@sec.auth
def subscribe():
    if not available():
        return sec.err("push_unavailable", 409)
    d = body()
    ep = str(d.get("endpoint", ""))
    k = d.get("keys") if isinstance(d.get("keys"), dict) else {}
    p256, auth = str(k.get("p256dh", "")), str(k.get("auth", ""))
    if not ep.startswith("https://") or len(ep) > 700 or not p256 or not auth or len(p256) > 200 or len(auth) > 100:
        return sec.err("bad_subscription")
    if not sec.hit(f"push-sub:{g.user['id']}", 20, 3600):
        return sec.err("rate_limited", 429)
    run("DELETE FROM push_subs WHERE endpoint=?", (ep,))
    run("INSERT INTO push_subs(user_id,endpoint,p256dh,auth,ua,created_at) VALUES(?,?,?,?,?,?)",
        (g.user["id"], ep, p256, auth, util.clean(request.headers.get("User-Agent"), 160), util.iso()))
    extra = q("SELECT id FROM push_subs WHERE user_id=? ORDER BY id DESC LIMIT -1 OFFSET ?", (g.user["id"], MAX_DEVICES))
    for r in extra:
        run("DELETE FROM push_subs WHERE id=?", (r["id"],))
    return ok(devices=one("SELECT COUNT(*) c FROM push_subs WHERE user_id=?", (g.user["id"],))["c"])


@bp.post("/unsubscribe")
@sec.auth
def unsubscribe():
    run("DELETE FROM push_subs WHERE endpoint=? AND user_id=?", (str(body().get("endpoint", "")), g.user["id"]))
    return ok()


@bp.post("/test")
@sec.auth
def test():
    if not available():
        return sec.err("push_unavailable", 409)
    if not sec.hit(f"push-test:{g.user['id']}", 10, 600):
        return sec.err("rate_limited", 429)
    lang = g.user["lang"]
    res = deliver(g.user["id"], {"title": tr(lang, "push_test_title"), "body": tr(lang, "push_test_body"),
                                 "url": "/#/feelings", "tag": "feelings-test", "id": 0})
    return ok(result=res)
