import logging
import time

from .config import Config, validate, ROOT      # فقط کتابخانه‌ی استاندارد؛ تا «manage.py check» بدون Flask هم بتواند خطا را بگوید

STATIC = ROOT / "static"


def create_app(overrides=None):
    from flask import Flask, g, jsonify, request, send_from_directory
    from werkzeug.middleware.proxy_fix import ProxyFix
    from . import db as dbm
    from . import security, maint

    for k, v in (overrides or {}).items():
        setattr(Config, k, v)
    if overrides and "DATA_DIR" in overrides:
        Config.DB_PATH = Config.DATA_DIR / "elysium.db"
        Config.UPLOAD_DIR = Config.DATA_DIR / "uploads"
    problems = validate()
    if problems:
        raise RuntimeError("; ".join(problems))
    Config.DATA_DIR.mkdir(parents=True, exist_ok=True)
    Config.UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    c = dbm.connect()
    dbm.migrate(c)
    c.close()

    app = Flask(__name__, static_folder=None)
    app.config["MAX_CONTENT_LENGTH"] = Config.MAX_CONTENT_LENGTH
    app.config["JSON_AS_ASCII"] = False
    app.json.ensure_ascii = False
    if Config.TRUST_PROXY:       # فقط پشت پراکسی واقعی؛ وگرنه هدر X-Forwarded-For قابل جعل است
        app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1)
    app.teardown_appcontext(dbm.close_db)
    logging.basicConfig(level=logging.INFO)
    from . import errlog
    errlog.install()

    @app.before_request
    def _before():
        g._t0 = time.monotonic()
        if request.path.startswith("/api/") and maint.is_on():
            resp = jsonify({"error": "maintenance"}); resp.status_code = 503; resp.headers["Retry-After"] = "60"
            return resp
        security.load_session()
        if request.path.startswith("/api/"):
            return security.check_csrf_and_origin()

    app.after_request(security.secure_headers)

    @app.after_request
    def _slow(resp):                       # سرور تک‌پردازه است: هر درخواست کند را در لاگ خطا ثبت کن تا بشود دلیل کندی را دید
        t0 = g.get("_t0")
        if t0 is not None and time.monotonic() - t0 > 2.0:
            logging.getLogger("elysium.slow").warning("slow request %s %s %s %.1fs", request.method, request.path, resp.status_code, time.monotonic() - t0)
        return resp

    from . import api_auth, api_space, api_content, api_social, api_pigeon, api_cycle, api_feelings, api_ai, api_groups, api_timeline, api_constellation, api_places, api_together, api_wrapped, api_pet, api_advisor, api_admin, api_know, push, bot
    for m in (api_auth, api_space, api_content, api_social, api_pigeon, api_cycle, api_feelings, api_ai, api_groups, api_timeline, api_constellation, api_places, api_together, api_wrapped, api_pet, api_advisor, api_admin, api_know, push, bot):
        app.register_blueprint(m.bp)

    @app.errorhandler(413)
    def _big(_e):
        return jsonify({"error": "too_big"}), 413

    @app.errorhandler(404)
    def _nf(_e):
        if request.path.startswith("/api/"):
            return jsonify({"error": "not_found"}), 404
        return "Not found", 404       # مسیریابی سایت با # است؛ سرور فقط «/» و «/static/…» را سرو می‌کند

    @app.errorhandler(405)
    def _na(_e):
        return jsonify({"error": "method_not_allowed"}), 405

    @app.errorhandler(500)
    def _ise(e):
        app.logger.exception("server error")
        return jsonify({"error": "server_error"}), 500

    @app.get("/")
    def index():
        return send_from_directory(ROOT, "index.html", max_age=0)    # فقط همین یک فایل از ریشه سرو می‌شود (نه .env)

    @app.get("/sw.js")
    def service_worker():       # باید در ریشه‌ی سایت سرو شود تا کل برنامه را پوشش دهد (اعلان گوشی)
        resp = send_from_directory(STATIC, "sw.js", max_age=0, mimetype="text/javascript")
        resp.headers["Cache-Control"] = "no-cache"
        resp.headers["Service-Worker-Allowed"] = "/"
        return resp

    @app.get("/static/<path:p>")
    def static_files(p):
        mt = "application/manifest+json" if p.endswith(".webmanifest") else None
        return send_from_directory(STATIC, p, max_age=0, mimetype=mt)

    return app
