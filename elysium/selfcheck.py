"""Self-diagnostics. Run:  python manage.py check   (ASCII-only output so Windows cmd shows it correctly)"""
import re
import sys

from .config import Config, ROOT, validate

OK, WARN, FAIL = "[OK]  ", "[WARN]", "[FAIL]"
STATIC = ROOT / "static"
DYN = {"pet_bfood_": ["daily", "snack", "treat", "feast", "cake"], "vault_f_": ["all", "locked", "opened", "mine"], "pet_k_": ["dog", "cat", "rabbit", "bird", "fox", "panda"],
        "pet_food_": ["daily", "snack", "treat", "feast", "cake", "sandwich", "pizza", "burger", "fries", "icecream", "donut"],
        "pet_item_": ["bow", "hat", "crown", "flower", "glasses", "scarf", "cape", "headphones", "room_cozy", "room_garden", "room_beach", "room_space", "tshirt", "hoodie", "dress", "sweater", "overalls", "cap", "bowtie", "halo", "wizard", "room_winter", "room_library"],
        "pet_say_": ["sleeping", "hungry", "tired", "dirty", "sad", "ok", "happy", "ecstatic"],
        "pet_tut_t_": ["0", "1", "2", "3", "4"],
        "pet_tut_b_": ["0", "1", "2", "3", "4"],
        "pet_tut_t_": ["0", "1", "2", "3", "4"],
        "pet_tut_b_": ["0", "1", "2", "3", "4"],
        "pet_st_": ["baby", "young", "grown", "legend"],
        "cyg_lv_": ["calm", "gentle", "care", "watch"], "echo_st_": ["sending", "sent", "delivered", "seen"], "pet_act_": ["pet", "play", "bath", "sleep", "wake", "game", "seek", "cook", "pen", "jump", "memo", "fish"], "pet_rec_": ["ball", "pen", "jump", "memo", "fish"], "pet_coupon_st_": ["new", "used", "done"], "pet_coupon_": ["dinner", "movie", "massage", "hug", "dishes", "breakfast", "walk", "surprise", "custom"], "pet_path_": ["sun", "moon", "leaf", "star"], "pet_zone_": ["wall", "floor", "air", "surface", "free"], "pet_decor_": ['plant', 'rug', 'frame', 'lamp', 'toybox', 'aquarium', 'beanbag', 'g_basket', 'g_flowers', 'g_bench', 'g_bird', 'g_blanket', 'b_umbrella', 'b_boat', 'b_castle', 'b_ball', 'b_towel', 'b_bucket', 's_rocket', 's_ufo', 's_sat', 's_planet', 's_comet', 's_moon', 's_earth', 's_flag', 'w_rug', 'w_tree', 'w_wreath', 'w_stock', 'w_chair', 'w_lamp', 'w_frame', 'l_rug', 'l_globe', 'l_chair', 'l_plant', 'l_frame', 'l_lamp', 'l_scope'], "pet_col_": ["default", "rose", "blue", "green", "purple", "gold", "red", "teal", "orange", "black", "white"], "pet_zone_": ["wall", "floor", "air", "surface"], "pet_mem_act_": ["feed", "pet", "play", "bath", "game", "seek", "cook", "ball", "pen"], "pet_food_": ["daily", "snack", "treat", "feast", "cake"], "pet_gi_": ["ball", "pen", "seek", "cook", "game", "jump", "memo", "fish"], "pet_ach_": ["first_ball", "first_pen", "seek10", "cook5", "ball_pro", "pen_pro", "streak7", "duel_win", "duel_5", "week1", "level5", "rich", "jump_pro", "memo_pro", "fish_pro"],
        "pet_tab_": ["care", "shop", "diary", "arena", "fun"], "pet_fd_": ["play", "pen", "jump", "fish", "memo", "game", "seek", "cook"],
        "pet_log_": ["adopt", "feed", "pet", "play", "bath", "sleep", "wake", "buy", "game", "claim", "seek", "cook", "ball", "pen", "duel_open", "duel_done", "path", "jump", "memo", "fish", "coupon_buy", "coupon_use", "coupon_done"], "pet_m_": ["feed", "play", "care", "duo", "stars"], "pet_trait_": ["playful", "shy", "energetic", "sleepy"], "keep_k_": ["ours", "gave", "got"], "sec_": ["feel", "draw", "echo"], "about_": ["likes", "places", "avoid", "notes", "likes_ph", "places_ph", "avoid_ph", "notes_ph"], "polish_": ["warm", "short", "poetic", "clear"], "adv_tone_": ["warm", "playful", "calm"], "sk2_k_": ["wish", "memory", "promise", "note"], "vlt_step_": ["0", "1", "2"], "pw_level_": ["0", "1", "2", "3"], "tl_k_": ["start", "event", "anniv", "milestone", "memory", "letter", "song", "reason", "keepsake", "feeling", "doodle", "pigeon"], "tl_tab_": ["path", "calendar", "months"], "nav_": ["pet", "home", "letters", "gallery", "time", "music", "moments", "vault", "keepsakes", "settings", "sky", "constellation", "cycle", "feelings", "timeline", "map", "missions", "dreams", "journal", "wrapped", "advisor", "admin"], "adm_c_": ["memories", "letters", "pigeons", "echoes", "doodles", "feelings", "songs", "reasons", "keepsakes", "vault_items", "stars", "places", "dreams", "journal", "mission_done", "events"], "adm_cal_": ["jalali", "gregorian"], "adv_k_": ["date", "talk", "reconnect", "love", "surprise"], "ms_b_": ["first", "p10", "p50", "p100", "w1", "w5"], "dr_c_": ["travel", "home", "food", "fun", "learn", "love", "other"],
       "ph_": ["menstrual", "follicular", "ovulation", "luteal"], "phd_": ["menstrual", "follicular", "ovulation", "luteal"],
       "sym_": ["cramps", "headache", "backache", "bloating", "tender", "acne", "nausea", "fatigue", "cravings", "insomnia", "anxious", "irritable", "sad", "sensitive", "spotting", "sleepy", "dizzy"],
       "cyt_": ["cramps", "headache", "backache", "bloating", "tender", "acne", "nausea", "fatigue", "cravings", "insomnia", "anxious", "irritable", "sad", "sensitive", "spotting", "sleepy", "dizzy", "mood_low", "pain_high", "generic"], "cyt_state_": ["period", "bright", "calm", "pms"],
       "know_cat_": ["food", "taste", "daily", "love", "social", "dreams", "fun", "values"], "fl_lv_": ["1", "2", "3", "4", "5"], "flow_": ["0", "1", "2", "3"], "cmood_": ["1", "2", "3", "4", "5"], "cyst_": ["period", "bright", "calm", "pms"],
       "cyc_": ["hug", "tea", "rest", "energy"], "cycm_": ["hug", "tea", "rest", "energy"],
       "hint_": ["fewdata", "irregular", "variable", "short", "long", "late", "stale", "longperiod", "range_off", "pattern_alternating", "pattern_repeating", "pattern_trend_up", "pattern_trend_down"], "cy_pat_": ["alternating", "repeating", "trend_up", "trend_down"], "cy_conf_": ["learning", "low", "medium", "high"], "share_": ["0", "1", "2"], "sharedesc_": ["0", "1", "2"],
       "reg_": ["regular", "mostly", "irregular"], "cytab_": ["today", "calendar", "insights", "partner", "settings"],
       "fl_tab_": ["compose", "inbox", "history", "lang"], "fl_fx_": ["solid", "soft", "glow", "glitter", "hearts", "dots"], "fl_box_": ["all", "received", "sent"],
       "w_": ["clear", "cloud", "rain", "drizzle", "storm", "snow", "fog"], "dm_": ["draw", "photo", "video"], "view_": ["grid", "galaxy"], "perf_": ["auto", "full", "lite"],
       "tab_": ["inbox", "sent", "keep", "reasons", "echo", "doodle"], "cat_": ["all", "favorite", "love", "funny", "miss", "daily"],
       "cal_": ["jalali", "gregorian"], "deliv_": ["now", "silent", "scheduled"], "ev_kind_": ["0", "1", "2"], "theme_": ["ember", "gold", "moon", "dawn"],
       "ev_": ["login", "login_failed", "register", "password_changed", "password_reset", "2fa_enabled", "2fa_disabled", "2fa_failed", "recovery_code_used",
               "recovery_regenerated", "sessions_revoked", "telegram_linked", "telegram_unlinked", "space_created", "space_joined", "space_left", "export", "cycle_sharing", "cycle_deleted", "tg_group_linked", "tg_group_unlinked"],
       # نامه با کبوتر (v_pigeon.js): کلیدهای پویا
       "pg_breed_": ["classic", "swift", "veteran", "classic_d", "swift_d", "veteran_d"], "pg_c_": [str(i) for i in range(8)], "pg_mood_": [str(i) for i in range(5)],
       "pg_name_": [str(i) for i in range(16)], "pg_st_": ["flying", "delivered", "lost"],
       "pg_ev_": ["takeoff", "climb", "tailwind", "rest", "river", "mountain", "flock", "village", "headwind", "sunset", "lake", "clouds", "dodged_hawk", "storm_passed", "sing", "arrive"],
       "pg_ev_die_": ["hawk", "storm", "exhaustion", "wires", "cold"]}
INSTALL_HINT = "run:  python tools/install_deps.py   (see README: 'pypi.org unreachable?')"


def _imports_resolve():
    problems = []
    for f in (STATIC / "js").glob("*.js"):
        src = f.read_text(encoding="utf-8")
        for m in re.finditer(r'(?:from\s+|import\()\s*"(\./[^"]+)"', src):
            if not (f.parent / m.group(1)).is_file():
                problems.append(f"{f.name} imports missing file {m.group(1)}")
    idx = (ROOT / "index.html").read_text(encoding="utf-8")
    for m in re.finditer(r'(?:src|href)="(static/[^"]+)"', idx):
        if not (ROOT / m.group(1)).is_file():
            problems.append(f"index.html references missing file {m.group(1)}")
    if re.search(r'(?:src|href)="/static/', idx):
        problems.append("index.html uses absolute /static/ paths (breaks on file:// and sub-paths)")
    return problems


def _i18n_problems():
    src = (STATIC / "js" / "strings.js").read_text(encoding="utf-8")
    parts = re.split(r"\n  en: \{", src)
    if len(parts) != 2:
        return ["unknown structure in strings.js"]
    keys = {l: set(re.findall(r'\b([a-z][a-z0-9_]*):\s*"', blob)) for l, blob in zip(("fa", "en"), parts)}
    used = set()
    for f in (STATIC / "js").glob("*.js"):
        src = f.read_text(encoding="utf-8")
        used |= set(re.findall(r'\bt\("([a-z0-9_]+)"', src))
        if f.name == "nav.js":          # برچسب‌های منو به‌صورت آرایه‌ی ثابت نوشته شده‌اند
            used |= set(re.findall(r'"((?:nav|grp)_[a-z]+)"', src))
        if f.name == "v_settings.js":
            used |= {"nav_profile", "nav_look", "nav_security", "nav_telegram", "nav_space"}
    expanded = set()
    for k in used:
        expanded |= {k + v for v in DYN[k]} if k in DYN else {k}
    out = [f"missing translation key {l}:{k}" for l in keys for k in sorted(expanded - keys[l])]
    out += [f"key present in only one language: {k}" for k in sorted(keys["fa"] ^ keys["en"])]
    return out


def run(verbose=True):
    """returns (failures, warnings)"""
    results = []
    add = lambda level, msg: results.append((level, msg))

    v = sys.version_info
    add(OK if v >= (3, 9) else FAIL, f"Python {v.major}.{v.minor}.{v.micro}" + ("" if v >= (3, 9) else "  -> Python 3.9 or newer is required"))
    for mod, need in (("flask", True), ("requests", True), ("werkzeug", True), ("PIL", False), ("cryptography", False), ("pywebpush", False)):
        try:
            __import__(mod)
            add(OK, f"package {mod}")
        except ImportError:
            add(FAIL if need else WARN, f"package {mod} is NOT installed  ->  {INSTALL_HINT}" if need else
                f"package {mod} is not installed (recommended: " + {"PIL": "strips GPS data from photos", "cryptography": "encrypts 2FA keys", "pywebpush": "phone push notifications"}[mod] + f")  ->  {INSTALL_HINT}")
    try:
        from zoneinfo import ZoneInfo
        ZoneInfo("Asia/Tehran")
        add(OK, "time zone database")
    except Exception:
        add(WARN, "time zone database missing (pip install tzdata); using a built-in fixed offset for Asia/Tehran, other zones fall back to UTC")
    import hashlib
    add(OK if hasattr(hashlib, "scrypt") else WARN, "scrypt available" if hasattr(hashlib, "scrypt") else "scrypt missing in this Python; pbkdf2 is used instead")

    for p in validate():
        add(FAIL, "ELYSIUM_SECRET is missing or too short  ->  run:  python manage.py init")
    if Config.SECRET and len(Config.SECRET) >= 32:
        add(OK, "ELYSIUM_SECRET is set")
    add(OK if (ROOT / ".env").exists() else WARN, ".env exists" if (ROOT / ".env").exists() else ".env not found  ->  run:  python manage.py init")
    if Config.BASE_URL.startswith("https") and not Config.COOKIE_SECURE:
        add(WARN, "BASE_URL is https but secure cookies are off")
    if not Config.BASE_URL.startswith("https"):
        add(WARN, f"ELYSIUM_BASE_URL={Config.BASE_URL}  (fine for local use; on a real server it must be https://...)")
    if Config.TELEGRAM_TOKEN:
        good = bool(Config.TELEGRAM_BOT_USERNAME and Config.TELEGRAM_WEBHOOK_SECRET)
        add(OK if good else FAIL, "Telegram: token + bot username + webhook secret" if good else "Telegram: TELEGRAM_BOT_USERNAME and TELEGRAM_WEBHOOK_SECRET are also required")
    else:
        add(WARN, "Telegram bot not configured (optional)")
    if not Config.CRON_SECRET:
        add(WARN, "ELYSIUM_CRON_SECRET is empty: scheduled jobs cannot be triggered over HTTP")
    try:
        Config.DATA_DIR.mkdir(parents=True, exist_ok=True)
        t = Config.DATA_DIR / ".write-test"
        t.write_text("x")
        t.unlink()
        add(OK, f"data folder is writable: {Config.DATA_DIR}")
    except OSError as e:
        add(FAIL, f"data folder is not writable: {e}")
    for f in ("index.html", "static/app.css", "static/boot-check.js", "static/js/main.js"):
        add(OK if (ROOT / f).is_file() else FAIL, f if (ROOT / f).is_file() else f"{f} not found")
    try:
        for p in _imports_resolve():
            add(FAIL, p)
        i18n = _i18n_problems()
        for p in i18n:
            add(FAIL, p)
        if not i18n:
            add(OK, "Persian and English translations are complete and consistent")
    except OSError as e:
        add(FAIL, f"cannot read front-end files: {e}")
    fails = sum(1 for r in results if r[0] == FAIL)
    warns = sum(1 for r in results if r[0] == WARN)
    if verbose:
        for level, msg in results:
            print(f" {level} {msg}")
        print(f"\n{'READY' if not fails else 'FIX THE [FAIL] ITEMS ABOVE'}   (failures: {fails}, warnings: {warns})")
    return fails, warns


# ---------------------------------------------------------------- before publishing to GitHub
SECRET_PATTERNS = [
    (re.compile(r"\b\d{8,12}:[A-Za-z0-9_-]{30,50}"), "Telegram bot token"),
    (re.compile(r"\bAIza[0-9A-Za-z_-]{30,50}"), "Google/Gemini API key"),
    (re.compile(r"\b(?:sk|pk)[-_](?:live|test|ant)[-_A-Za-z0-9]{16,}\b"), "API key"),
    (re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----"), "private key"),
    (re.compile(r"^\s*(?:ELYSIUM_SECRET|TELEGRAM_WEBHOOK_SECRET|ELYSIUM_CRON_SECRET|TELEGRAM_TOKEN|GEMINI_API_KEY)\s*=\s*[A-Za-z0-9_\-:]{16,}", re.M), "secret value in a file"),
]
SKIP_DIRS = {".git", ".venv", "venv", "__pycache__", "data", "node_modules", ".github", "wheels"}
SKIP_FILES = {".env", "elysium-v2.zip"}


def scan_secrets():
    """scans the files that would be published; returns [(path, what)]"""
    found = []
    for f in ROOT.rglob("*"):
        if not f.is_file() or any(part in SKIP_DIRS for part in f.relative_to(ROOT).parts) or f.name in SKIP_FILES:
            continue
        if f.suffix in (".png", ".jpg", ".zip", ".db", ".pyc", ".ico", ".woff2", ".whl"):
            continue
        try:
            txt = f.read_text(encoding="utf-8")
        except (UnicodeDecodeError, OSError):
            continue
        for rx, label in SECRET_PATTERNS:
            if rx.search(txt):
                found.append((str(f.relative_to(ROOT)), label))
    gi = ROOT / ".gitignore"
    ignored = gi.read_text(encoding="utf-8") if gi.exists() else ""
    for need in (".env", "data/", ".venv"):
        if need not in ignored:
            found.append((".gitignore", f"'{need}' is not listed in .gitignore"))
    return found
