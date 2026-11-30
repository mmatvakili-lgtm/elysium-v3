import base64
import hashlib
import hmac
import secrets
import struct
import time
from datetime import timedelta
from functools import wraps
from urllib.parse import urlparse

from flask import g, request, jsonify, make_response
from werkzeug.security import generate_password_hash, check_password_hash

from .config import Config
from .db import get_db, one, q, run
from . import util

COOKIE = "eu_s"
_METHOD = "scrypt" if hasattr(hashlib, "scrypt") else "pbkdf2:sha256:600000"    # برخی ساخت‌های پایتون scrypt ندارند
_DUMMY = generate_password_hash("elysium-timing-equalizer", method=_METHOD)
_COMMON = {
    "password", "123456789", "1234567890", "qwertyuiop", "iloveyou12", "password123", "12345678910",
    "11111111", "00000000", "abcdefghij", "asdfghjkl", "1q2w3e4r5t", "qazwsxedc", "letmein123",
    "admin12345", "admin123", "love123", "welcome123", "09123456789", "5555555555", "9876543210",
}


def err(code, status=400, **extra):
    return jsonify({"error": code, **extra}), status


# ---------- رمز ----------
def password_problem(pw, username=""):
    if not isinstance(pw, str) or len(pw) < 10:
        return "weak_password"
    if len(pw) > 128:
        return "password_too_long"
    low = pw.lower()
    if low in _COMMON or len(set(pw)) < 5:
        return "weak_password"
    if username and username.lower() in low:
        return "weak_password"
    return None


def hash_password(pw):
    return generate_password_hash(pw, method=_METHOD)


def verify_password(stored, pw):
    return check_password_hash(stored, pw)


def fake_verify(pw):
    check_password_hash(_DUMMY, pw)


def _hmac(value):
    return hmac.new(Config.SECRET.encode(), value.encode(), hashlib.sha256).hexdigest()


def sha(value):
    return hashlib.sha256(value.encode()).hexdigest()


# ---------- نرخ‌محدودسازی ----------
def hit(key, limit, window):
    """True یعنی مجاز. بعد از limit بار در window ثانیه، False برمی‌گرداند."""
    row = one("SELECT count, reset_at FROM rate_limits WHERE key=?", (key,))
    t = util.now()
    if not row or util.parse_iso(row["reset_at"]) <= t:
        run("REPLACE INTO rate_limits(key,count,reset_at) VALUES(?,?,?)",
            (key, 1, util.iso(t + timedelta(seconds=window))))
        return True
    if row["count"] >= limit:
        return False
    run("UPDATE rate_limits SET count=count+1 WHERE key=?", (key,))
    return True


def client_ip():
    return request.remote_addr or "?"


def audit(event, user_id=None, detail=None):
    uid = user_id if user_id is not None else (g.user["id"] if getattr(g, "user", None) else None)
    run("INSERT INTO audit(user_id,event,detail,ip,created_at) VALUES(?,?,?,?,?)",
        (uid, event, (detail or "")[:200], client_ip(), util.iso()))


# ---------- نشست ----------
def device_label():
    ua = request.headers.get("User-Agent", "")
    os_ = next((n for k, n in (("Android", "Android"), ("iPhone", "iOS"), ("iPad", "iPadOS"),
                               ("Windows", "Windows"), ("Mac OS", "macOS"), ("Linux", "Linux")) if k in ua), "?")
    br = next((n for k, n in (("Edg/", "Edge"), ("OPR/", "Opera"), ("Firefox", "Firefox"),
                              ("Chrome", "Chrome"), ("Safari", "Safari")) if k in ua), "?")
    return f"{br} · {os_}"


def create_session(user_id):
    tok, csrf = util.token(), util.token()
    t = util.now()
    run("INSERT INTO sessions(user_id,token_hash,csrf,device,ip,created_at,last_seen,expires_at) VALUES(?,?,?,?,?,?,?,?)",
        (user_id, sha(tok), csrf, device_label(), client_ip(), util.iso(t), util.iso(t),
         util.iso(t + timedelta(days=Config.SESSION_MAX_DAYS))))
    return tok, csrf


def set_cookie(resp, tok):
    resp.set_cookie(COOKIE, tok, max_age=Config.SESSION_MAX_DAYS * 86400, httponly=True,
                    secure=Config.COOKIE_SECURE, samesite="Lax", path="/")
    return resp


def clear_cookie(resp):
    resp.delete_cookie(COOKIE, path="/")
    return resp


def load_session():
    g.user = g.session = None
    tok = request.cookies.get(COOKIE)
    if not tok:
        return
    s = one("SELECT * FROM sessions WHERE token_hash=?", (sha(tok),))
    if not s:
        return
    t = util.now()
    idle_limit = util.parse_iso(s["last_seen"]) + timedelta(days=Config.SESSION_IDLE_DAYS)
    if util.parse_iso(s["expires_at"]) <= t or idle_limit <= t:
        run("DELETE FROM sessions WHERE id=?", (s["id"],))
        return
    u = one("SELECT * FROM users WHERE id=?", (s["user_id"],))
    if not u:
        return
    if (t - util.parse_iso(s["last_seen"])).total_seconds() > 60:
        run("UPDATE sessions SET last_seen=? WHERE id=?", (util.iso(t), s["id"]))
    g.session, g.user = s, u


def check_csrf_and_origin():
    """برای متدهای تغییردهنده: Origin هم‌میزبان + توکن CSRF نشست"""
    if request.method in ("GET", "HEAD", "OPTIONS"):
        return None
    origin = request.headers.get("Origin")
    if origin and urlparse(origin).netloc != request.host and origin.rstrip("/") not in Config.ALLOWED_ORIGINS:
        return err("bad_origin", 403)
    if g.session is not None:
        sent = request.headers.get("X-CSRF-Token", "")
        if not hmac.compare_digest(sent, g.session["csrf"]):
            return err("bad_csrf", 403)
    return None


def auth(fn):
    @wraps(fn)
    def w(*a, **k):
        if g.user is None:
            return err("unauthenticated", 401)
        return fn(*a, **k)
    return w


def in_space(fn):
    @wraps(fn)
    def w(*a, **k):
        if g.user is None:
            return err("unauthenticated", 401)
        if not g.user["space_id"]:
            return err("no_space", 409)
        return fn(*a, **k)
    return w


def partner_of(user=None):
    u = user or g.user
    if not u["space_id"]:
        return None
    return one("SELECT * FROM users WHERE space_id=? AND id!=?", (u["space_id"], u["id"]))


# ---------- TOTP (RFC 6238) ----------
def _fernet():
    try:
        from cryptography.fernet import Fernet
        return Fernet(base64.urlsafe_b64encode(hashlib.sha256((Config.SECRET + "|totp").encode()).digest()))
    except Exception:
        return None


def seal(secret):
    f = _fernet()
    return "f:" + f.encrypt(secret.encode()).decode() if f else "p:" + secret


def unseal(blob):
    if blob.startswith("f:"):
        return _fernet().decrypt(blob[2:].encode()).decode()
    return blob[2:]


def new_totp_secret():
    return base64.b32encode(secrets.token_bytes(20)).decode().rstrip("=")


def _hotp(secret, step):
    key = base64.b32decode(secret + "=" * (-len(secret) % 8), casefold=True)
    h = hmac.new(key, struct.pack(">Q", step), "sha1").digest()
    o = h[-1] & 0xF
    return f"{(struct.unpack('>I', h[o:o + 4])[0] & 0x7FFFFFFF) % 10**6:06d}"


def totp_verify(secret, code, last_step=0):
    code = "".join(ch for ch in str(code) if ch.isdigit())
    if len(code) != 6:
        return None
    cur = int(time.time() // 30)
    for off in (-1, 0, 1):
        step = cur + off
        if step > last_step and hmac.compare_digest(_hotp(secret, step), code):
            return step
    return None


def totp_uri(secret, username):
    return f"otpauth://totp/Elysium:{username}?secret={secret}&issuer=Elysium&digits=6&period=30"


# ---------- کدهای بازیابی ----------
def make_recovery_codes(user_id, n=10):
    run("DELETE FROM recovery_codes WHERE user_id=?", (user_id,))
    out = []
    rows = []
    for _ in range(n):
        c = util.code(12)
        out.append(f"{c[:4]}-{c[4:8]}-{c[8:]}")
        rows.append((user_id, _hmac(c)))
    get_db().executemany("INSERT INTO recovery_codes(user_id,code_hash) VALUES(?,?)", rows)
    return out


def use_recovery_code(user_id, raw):
    c = "".join(ch for ch in str(raw).upper() if ch.isalnum())
    if len(c) != 12:
        return False
    row = one("SELECT id FROM recovery_codes WHERE user_id=? AND code_hash=? AND used_at IS NULL", (user_id, _hmac(c)))
    if not row:
        return False
    run("UPDATE recovery_codes SET used_at=? WHERE id=?", (util.iso(), row["id"]))
    return True


# ---------- هدرهای امنیتی ----------
CSP = ("default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com https://cdn.jsdelivr.net; "
       "font-src 'self' https://fonts.gstatic.com https://cdn.jsdelivr.net; img-src 'self' data: blob:; "
       "media-src 'self' blob:; connect-src 'self' https://api.open-meteo.com; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'")


def secure_headers(resp):
    resp.headers["Content-Security-Policy"] = CSP
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["Referrer-Policy"] = "same-origin"
    resp.headers["X-Frame-Options"] = "DENY"
    resp.headers["Permissions-Policy"] = "camera=(), geolocation=(), microphone=(self)"
    if Config.COOKIE_SECURE:
        resp.headers["Strict-Transport-Security"] = "max-age=31536000"
    if request.path.startswith("/api/"):
        resp.headers.setdefault("Cache-Control", "no-store")
    return resp
