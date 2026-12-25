import sqlite3
from flask import g
from .config import Config

SCHEMA_V1 = """
CREATE TABLE spaces(
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  started_on TEXT,
  calendar TEXT NOT NULL DEFAULT 'gregorian',
  tz TEXT NOT NULL DEFAULT 'Asia/Tehran',
  ai_enabled INTEGER NOT NULL DEFAULT 0,
  streak INTEGER NOT NULL DEFAULT 0,
  best_streak INTEGER NOT NULL DEFAULT 0,
  last_streak_day TEXT,
  keys INTEGER NOT NULL DEFAULT 0,
  last_reason_day TEXT,
  created_by INTEGER,
  created_at TEXT NOT NULL
);

CREATE TABLE users(
  id INTEGER PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  avatar TEXT,
  color TEXT NOT NULL DEFAULT '#FF8A7A',
  lang TEXT NOT NULL DEFAULT 'fa',
  tz TEXT NOT NULL DEFAULT 'Asia/Tehran',
  theme TEXT NOT NULL DEFAULT 'dark',
  totp_secret TEXT,
  totp_enabled INTEGER NOT NULL DEFAULT 0,
  totp_last_step INTEGER NOT NULL DEFAULT 0,
  failed_logins INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  space_id INTEGER REFERENCES spaces(id) ON DELETE SET NULL,
  tg_chat_id INTEGER UNIQUE,
  tg_notify INTEGER NOT NULL DEFAULT 1,
  mood_alerts INTEGER NOT NULL DEFAULT 0,
  last_seen TEXT,
  created_at TEXT NOT NULL,
  password_changed_at TEXT
);
CREATE INDEX idx_users_space ON users(space_id);

CREATE TABLE sessions(
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  csrf TEXT NOT NULL,
  device TEXT,
  ip TEXT,
  created_at TEXT NOT NULL,
  last_seen TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

CREATE TABLE recovery_codes(
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL,
  used_at TEXT
);

CREATE TABLE invites(
  id INTEGER PRIMARY KEY,
  space_id INTEGER NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE,
  created_by INTEGER NOT NULL,
  expires_at TEXT NOT NULL,
  used_by INTEGER,
  used_at TEXT
);

CREATE TABLE tg_link_codes(
  code TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);

CREATE TABLE bot_state(
  chat_id INTEGER PRIMARY KEY,
  state TEXT NOT NULL DEFAULT 'idle',
  data TEXT,
  updated_at TEXT
);
CREATE TABLE processed_updates(update_id INTEGER PRIMARY KEY, created_at TEXT NOT NULL);

CREATE TABLE rate_limits(key TEXT PRIMARY KEY, count INTEGER NOT NULL, reset_at TEXT NOT NULL);

CREATE TABLE audit(
  id INTEGER PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  event TEXT NOT NULL,
  detail TEXT,
  ip TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_audit_user ON audit(user_id, id DESC);

CREATE TABLE letters(
  id INTEGER PRIMARY KEY,
  space_id INTEGER NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL,
  edited_at TEXT,
  unlock_at TEXT,
  notify_at TEXT,
  notified INTEGER NOT NULL DEFAULT 1,
  unlock_notified INTEGER NOT NULL DEFAULT 1,
  key_opened INTEGER NOT NULL DEFAULT 0,
  read_at TEXT
);
CREATE INDEX idx_letters_space ON letters(space_id, id DESC);

CREATE TABLE letter_reactions(
  letter_id INTEGER NOT NULL REFERENCES letters(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY(letter_id, user_id, kind)
);

CREATE TABLE memories(
  id INTEGER PRIMARY KEY,
  space_id INTEGER NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  file TEXT NOT NULL,
  thumb TEXT,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL DEFAULT 0,
  category TEXT NOT NULL DEFAULT 'daily',
  story TEXT,
  memory_date TEXT,
  favorite INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_memories_space ON memories(space_id, id DESC);

CREATE TABLE events(
  id INTEGER PRIMARY KEY,
  space_id INTEGER NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  emoji TEXT,
  date TEXT NOT NULL,
  recurring INTEGER NOT NULL DEFAULT 0,
  created_by INTEGER,
  created_at TEXT NOT NULL,
  last_reminded TEXT
);

CREATE TABLE songs(
  id INTEGER PRIMARY KEY,
  space_id INTEGER NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  uploader_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  artist TEXT,
  file TEXT NOT NULL,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE song_likes(
  song_id INTEGER NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY(song_id, user_id)
);

CREATE TABLE vault_items(
  id INTEGER PRIMARY KEY,
  space_id INTEGER NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  question TEXT NOT NULL,
  hint TEXT,
  answer_hash TEXT NOT NULL,
  secret TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  opened_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE echoes(
  id INTEGER PRIMARY KEY,
  space_id INTEGER NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  body TEXT,
  file TEXT,
  mime TEXT,
  created_at TEXT NOT NULL,
  read_at TEXT
);

CREATE TABLE doodles(
  id INTEGER PRIMARY KEY,
  space_id INTEGER NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  file TEXT NOT NULL,
  caption TEXT,
  created_at TEXT NOT NULL,
  seen_at TEXT
);

CREATE TABLE reasons(
  id INTEGER PRIMARY KEY,
  space_id INTEGER NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  emoji TEXT,
  title TEXT NOT NULL,
  body TEXT,
  created_at TEXT NOT NULL,
  revealed_at TEXT
);

CREATE TABLE keepsakes(
  id INTEGER PRIMARY KEY,
  space_id INTEGER NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  emoji TEXT NOT NULL,
  title TEXT NOT NULL,
  story TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE ai_history(
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  text TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE checkins(
  space_id INTEGER NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY(space_id, day, user_id)
);
"""

SCHEMA_V2 = """
ALTER TABLE users ADD COLUMN city TEXT;
ALTER TABLE users ADD COLUMN lat REAL;
ALTER TABLE users ADD COLUMN lon REAL;
ALTER TABLE users ADD COLUMN night_owl INTEGER NOT NULL DEFAULT 1;
ALTER TABLE doodles ADD COLUMN kind TEXT NOT NULL DEFAULT 'drawing';
UPDATE users SET theme='ember' WHERE theme='dark';
UPDATE users SET theme='dawn' WHERE theme='light';
"""

# --- نامه با کبوتر: هر پرواز یک ردیف؛ سرنوشت (رسیدن/مردن) هنگام فرستادن تعیین و سمت سرور نگه داشته می‌شود
SCHEMA_V3 = """
CREATE TABLE pigeons(
  id INTEGER PRIMARY KEY,
  space_id INTEGER NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  letter_id INTEGER NOT NULL REFERENCES letters(id) ON DELETE CASCADE,
  sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  recipient_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  breed TEXT NOT NULL DEFAULT 'classic',
  name_i INTEGER NOT NULL DEFAULT 0,
  from_city TEXT, from_lat REAL NOT NULL, from_lon REAL NOT NULL,
  to_city TEXT, to_lat REAL NOT NULL, to_lon REAL NOT NULL,
  distance_km REAL NOT NULL,
  speed_kmh REAL NOT NULL,
  risk REAL NOT NULL,
  depart_at TEXT NOT NULL,
  arrive_at TEXT NOT NULL,
  fate TEXT NOT NULL DEFAULT 'deliver',
  die_frac REAL,
  die_cause TEXT,
  events TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'flying',
  ended_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_pigeons_space ON pigeons(space_id, id DESC);
CREATE INDEX idx_pigeons_letter ON pigeons(letter_id, id DESC);
"""

# --- چرخه (v_cycle.js): داده بر پایه‌ی user_id. شماره‌ی ۴ چون ۳ قبلاً برای کبوتر مصرف شده
SCHEMA_V4 = """
CREATE TABLE cycle_settings(
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  enabled INTEGER NOT NULL DEFAULT 0,
  avg_cycle INTEGER NOT NULL DEFAULT 28,
  avg_period INTEGER NOT NULL DEFAULT 5,
  share_level INTEGER NOT NULL DEFAULT 0,
  remind_self INTEGER NOT NULL DEFAULT 1,
  remind_partner INTEGER NOT NULL DEFAULT 0,
  remind_days INTEGER NOT NULL DEFAULT 2,
  show_fertile INTEGER NOT NULL DEFAULT 0,
  remind_log INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT
);

CREATE TABLE cycle_periods(
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  start_day TEXT NOT NULL,
  end_day TEXT,
  created_at TEXT NOT NULL,
  UNIQUE(user_id, start_day)
);

CREATE TABLE cycle_logs(
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  flow INTEGER,
  mood INTEGER,
  energy INTEGER,
  pain INTEGER,
  symptoms TEXT,
  note TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY(user_id, day)
);

CREATE TABLE cycle_notified(
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  ref_day TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY(user_id, kind, ref_day)
);
"""

# --- بوم احساسی (v_feelings.js) + اعلان Web Push. شماره‌ی ۵ چون ۳=کبوتر و ۴=چرخه
SCHEMA_V5 = """
CREATE TABLE feelings(
  id INTEGER PRIMARY KEY,
  space_id INTEGER NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  file TEXT,
  thumb TEXT,
  emoji TEXT,
  intensity INTEGER,
  note TEXT,
  frames TEXT NOT NULL DEFAULT '[]',
  reply_to INTEGER REFERENCES feelings(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  seen_at TEXT
);
CREATE INDEX idx_feelings_space ON feelings(space_id, id DESC);

CREATE TABLE feeling_palettes(
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  data TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE push_subs(
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  ua TEXT,
  created_at TEXT NOT NULL,
  last_ok TEXT,
  fails INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_push_user ON push_subs(user_id);
"""

# V6: سمتِ «همراهِ بیننده» در چرخه: آیا می‌خواهم وقتی همراهم اجازه داده، از وضعیتش یادآور بگیرم؟ (پیش‌فرض بله)
SCHEMA_V6 = """
ALTER TABLE cycle_settings ADD COLUMN watch_partner INTEGER NOT NULL DEFAULT 1;
"""

# V7: گروه‌های تلگرام که ربات در آن‌ها عضو است و به یک فضا وصل شده‌اند (بازی، سؤال، روزشمار، پیام صبحگاهی)
SCHEMA_V7 = """
CREATE TABLE tg_groups(
  chat_id INTEGER PRIMARY KEY,
  space_id INTEGER NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  title TEXT,
  lang TEXT NOT NULL DEFAULT 'fa',
  daily INTEGER NOT NULL DEFAULT 0,
  last_daily TEXT,
  linked_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_tg_groups_space ON tg_groups(space_id);
"""

# V8: جنسیت (اختیاری) برای شخصی‌سازی؛ فعلاً فقط برای مخفی‌کردن ردیابی چرخه برای مردها
SCHEMA_V8 = """
ALTER TABLE users ADD COLUMN gender TEXT NOT NULL DEFAULT '';
"""

# V9: صورت فلکی مشترک؛ ستاره‌های ماندگار (آرزو/خاطره/پیام) و خطوط بین آن‌ها + نام آسمان
SCHEMA_V9 = """
CREATE TABLE stars(
  id INTEGER PRIMARY KEY,
  space_id INTEGER NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  x REAL NOT NULL, y REAL NOT NULL,
  label TEXT NOT NULL,
  emoji TEXT,
  kind TEXT NOT NULL DEFAULT 'wish',
  created_at TEXT NOT NULL
);
CREATE INDEX idx_stars_space ON stars(space_id, id);
CREATE TABLE star_links(
  space_id INTEGER NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  a INTEGER NOT NULL REFERENCES stars(id) ON DELETE CASCADE,
  b INTEGER NOT NULL REFERENCES stars(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY(a, b)
);
ALTER TABLE spaces ADD COLUMN sky_name TEXT;
"""

# V10: نقشه‌ی مشترک؛ جاهایی که با هم رفته‌اید (been) یا دوست دارید بروید (wish)
SCHEMA_V10 = """
CREATE TABLE places(
  id INTEGER PRIMARY KEY,
  space_id INTEGER NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  country TEXT,
  lat REAL NOT NULL, lon REAL NOT NULL,
  kind TEXT NOT NULL DEFAULT 'wish',
  emoji TEXT,
  note TEXT,
  visited_on TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_places_space ON places(space_id, id);
"""

# V11: رؤیاها (فهرست آرزوها)، ماموریت‌های هفتگی و ژورنال مشترک
SCHEMA_V11 = """
CREATE TABLE dreams(
  id INTEGER PRIMARY KEY,
  space_id INTEGER NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  emoji TEXT,
  category TEXT NOT NULL DEFAULT 'other',
  done_at TEXT,
  done_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_dreams_space ON dreams(space_id, id);
CREATE TABLE mission_done(
  space_id INTEGER NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  week TEXT NOT NULL,
  mission INTEGER NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  PRIMARY KEY(space_id, week, mission, user_id)
);
CREATE TABLE journal(
  id INTEGER PRIMARY KEY,
  space_id INTEGER NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  body TEXT NOT NULL,
  mood TEXT,
  created_at TEXT NOT NULL,
  edited_at TEXT,
  UNIQUE(space_id, author_id, day)
);
CREATE INDEX idx_journal_space ON journal(space_id, day);
"""

# V12: پاسخ‌های «دونفره» (سؤال روزانه‌ی ربات) و ثبت ارسال خلاصه‌ی هفتگی
SCHEMA_V12 = """
CREATE TABLE duo_answers(
  space_id INTEGER NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  qidx INTEGER NOT NULL,
  answer TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY(space_id, day, user_id)
);
CREATE TABLE weekly_sent(
  space_id INTEGER PRIMARY KEY REFERENCES spaces(id) ON DELETE CASCADE,
  week TEXT NOT NULL
);
"""

# V13: یادآورهای ربات (/remind)
SCHEMA_V13 = """
CREATE TABLE reminders(
  id INTEGER PRIMARY KEY,
  space_id INTEGER NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  target TEXT NOT NULL DEFAULT 'me',
  text TEXT NOT NULL,
  due_at TEXT NOT NULL,
  sent INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_reminders_due ON reminders(sent, due_at);
"""

# V14: ریاکشن نامه می‌تواند یک جملهٔ کوتاه «حس دقیق» هم داشته باشد
SCHEMA_V14 = """
ALTER TABLE letter_reactions ADD COLUMN note TEXT NOT NULL DEFAULT '';
"""

# V15: بازی‌های دونفره‌ی ربات (دوز، سنگ‌کاغذ‌قیچی، تاس) بین دو عضو فضا
SCHEMA_V15 = """
CREATE TABLE duels(
  id INTEGER PRIMARY KEY,
  space_id INTEGER NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  p1 INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  p2 INTEGER REFERENCES users(id) ON DELETE CASCADE,
  state TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'waiting',
  msgs TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_duels_space ON duels(space_id, id);
"""

# V16: «چقدر منو می‌شناسی؟»: سؤال‌های سفارشی و دور‌های آزمون (جواب‌دهنده ← حدس‌زننده)
SCHEMA_V16 = """
CREATE TABLE know_custom(
  id INTEGER PRIMARY KEY,
  space_id INTEGER NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  options TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE know_rounds(
  id INTEGER PRIMARY KEY,
  space_id INTEGER NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  subject_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  guesser_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'answer',
  questions TEXT NOT NULL,
  answers TEXT,
  guesses TEXT,
  score INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  done_at TEXT
);
CREATE INDEX idx_know_space ON know_rounds(space_id, id);
"""

SCHEMA_V17 = """
CREATE TABLE advisor_saved(
  id INTEGER PRIMARY KEY,
  space_id INTEGER NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  text TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'curated',
  created_at TEXT NOT NULL
);
CREATE INDEX idx_advisor_space ON advisor_saved(space_id, id);
"""

SCHEMA_V18 = """
ALTER TABLE events ADD COLUMN remind_users TEXT;
ALTER TABLE events ADD COLUMN remind_days TEXT;
ALTER TABLE events ADD COLUMN remind_hour INTEGER NOT NULL DEFAULT 9;
CREATE TABLE event_notified(
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ref_day TEXT NOT NULL,
  offset INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY(event_id, user_id, ref_day, offset)
);
"""

SCHEMA_V19 = """
ALTER TABLE users ADD COLUMN notify_hour INTEGER NOT NULL DEFAULT 9;
ALTER TABLE users ADD COLUMN weekly_hour INTEGER NOT NULL DEFAULT 18;
"""

SCHEMA_V20 = """
CREATE TABLE game_results(
  id INTEGER PRIMARY KEY,
  space_id INTEGER NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  winner INTEGER REFERENCES users(id) ON DELETE SET NULL,
  p1 INTEGER NOT NULL,
  p2 INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_game_results_space ON game_results(space_id, kind);
"""

SCHEMA_V21 = """
ALTER TABLE spaces ADD COLUMN about TEXT NOT NULL DEFAULT '{}';
"""

SCHEMA_V22 = """
ALTER TABLE cycle_settings ADD COLUMN cycle_min INTEGER NOT NULL DEFAULT 0;
ALTER TABLE cycle_settings ADD COLUMN cycle_max INTEGER NOT NULL DEFAULT 0;
ALTER TABLE cycle_settings ADD COLUMN period_min INTEGER NOT NULL DEFAULT 0;
ALTER TABLE cycle_settings ADD COLUMN period_max INTEGER NOT NULL DEFAULT 0;
"""

SCHEMA_V23 = "ALTER TABLE keepsakes ADD COLUMN kind TEXT NOT NULL DEFAULT 'ours';"

SCHEMA_V24 = """
CREATE TABLE pets(
  space_id INTEGER PRIMARY KEY REFERENCES spaces(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  name TEXT NOT NULL,
  fullness REAL NOT NULL DEFAULT 60,
  fed_at TEXT NOT NULL,
  worn TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
);
CREATE TABLE pet_buys(
  id INTEGER PRIMARY KEY,
  space_id INTEGER NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  item TEXT NOT NULL,
  cost INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_pet_buys_space ON pet_buys(space_id, item);
"""

SCHEMA_V25 = """
ALTER TABLE pets ADD COLUMN happiness REAL NOT NULL DEFAULT 70;
ALTER TABLE pets ADD COLUMN energy REAL NOT NULL DEFAULT 80;
ALTER TABLE pets ADD COLUMN hygiene REAL NOT NULL DEFAULT 85;
ALTER TABLE pets ADD COLUMN xp INTEGER NOT NULL DEFAULT 0;
ALTER TABLE pets ADD COLUMN sleeping INTEGER NOT NULL DEFAULT 0;
ALTER TABLE pets ADD COLUMN sleep_at TEXT;
ALTER TABLE pets ADD COLUMN updated_at TEXT;
ALTER TABLE pets ADD COLUMN last_pet_at TEXT;
ALTER TABLE pets ADD COLUMN last_play_at TEXT;
ALTER TABLE pets ADD COLUMN last_bath_at TEXT;
ALTER TABLE pets ADD COLUMN last_game_at TEXT;

CREATE TABLE pet_logs(
  id INTEGER PRIMARY KEY,
  space_id INTEGER NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX idx_pet_logs_space ON pet_logs(space_id, id DESC);
"""

SCHEMA_V26 = """
ALTER TABLE keepsakes ADD COLUMN file TEXT;
ALTER TABLE keepsakes ADD COLUMN thumb TEXT;
"""

SCHEMA_V27 = """
CREATE TABLE IF NOT EXISTS doodle_reactions (
  doodle_id INTEGER NOT NULL REFERENCES doodles(id) ON DELETE CASCADE,
  user_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  emoji     TEXT NOT NULL,
  note      TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY (doodle_id, user_id)
);
"""

SCHEMA_V28 = """
CREATE TABLE IF NOT EXISTS pet_decor (
  space_id INTEGER NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  item     TEXT NOT NULL,
  x        REAL NOT NULL,
  y        REAL NOT NULL,
  PRIMARY KEY (space_id, item)
);
"""

SCHEMA_V29 = """
CREATE TABLE IF NOT EXISTS pet_colors (
  space_id INTEGER NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  item     TEXT NOT NULL,
  color    TEXT NOT NULL,
  PRIMARY KEY (space_id, item)
);
DELETE FROM pet_buys WHERE item = 'decor:cushion';
DELETE FROM pet_decor WHERE item = 'cushion';
"""

SCHEMA_V30 = """
ALTER TABLE echoes ADD COLUMN delivered_at TEXT;
"""

SCHEMA_V31 = """
DELETE FROM pet_buys WHERE item='decor:tree';
DELETE FROM pet_decor WHERE item='tree';
"""

SCHEMA_V32 = """
CREATE TABLE IF NOT EXISTS app_flags (k TEXT PRIMARY KEY, v TEXT);
"""

SCHEMA_V33 = """
CREATE TABLE IF NOT EXISTS music_sync (
  space_id   INTEGER PRIMARY KEY REFERENCES spaces(id) ON DELETE CASCADE,
  song_id    INTEGER NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  playing    INTEGER NOT NULL DEFAULT 1,
  position   REAL NOT NULL DEFAULT 0,
  updated_at REAL NOT NULL,
  by_id      INTEGER NOT NULL,
  by_name    TEXT NOT NULL
);
"""

SCHEMA_V34 = """
ALTER TABLE pet_decor ADD COLUMN flip INTEGER NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS place_memories (
  place_id  INTEGER NOT NULL REFERENCES places(id) ON DELETE CASCADE,
  memory_id INTEGER NOT NULL REFERENCES memories(id) ON DELETE CASCADE,
  PRIMARY KEY (place_id, memory_id)
);
"""

MIGRATIONS = [SCHEMA_V1, SCHEMA_V2, SCHEMA_V3, SCHEMA_V4, SCHEMA_V5, SCHEMA_V6, SCHEMA_V7, SCHEMA_V8, SCHEMA_V9, SCHEMA_V10, SCHEMA_V11, SCHEMA_V12, SCHEMA_V13, SCHEMA_V14, SCHEMA_V15, SCHEMA_V16, SCHEMA_V17, SCHEMA_V18, SCHEMA_V19, SCHEMA_V20, SCHEMA_V21, SCHEMA_V22, SCHEMA_V23, SCHEMA_V24, SCHEMA_V25, SCHEMA_V26, SCHEMA_V27, SCHEMA_V28, SCHEMA_V29, SCHEMA_V30, SCHEMA_V31, SCHEMA_V32, SCHEMA_V33, SCHEMA_V34]

def connect(path=None):
    path = path or Config.DB_PATH
    Config.DATA_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path), timeout=10, isolation_level=None)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys=ON")
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA synchronous=NORMAL")      # در WAL امن است و نوشتن را سریع‌تر می‌کند
    conn.execute("PRAGMA busy_timeout=8000")
    return conn


def migrate(conn):
    ver = conn.execute("PRAGMA user_version").fetchone()[0]
    for i, script in enumerate(MIGRATIONS, start=1):
        if i > ver:
            conn.executescript("BEGIN;" + script + f"PRAGMA user_version={i};COMMIT;")


def get_db():
    if "db" not in g:
        g.db = connect()
    return g.db


def close_db(_exc=None):
    db = g.pop("db", None)
    if db is not None:
        db.close()


def q(sql, args=()):
    return get_db().execute(sql, args).fetchall()


def one(sql, args=()):
    return get_db().execute(sql, args).fetchone()


def run(sql, args=()):
    cur = get_db().execute(sql, args)
    return cur.lastrowid


class tx:
    """with tx(db): ... — تراکنش صریح (برای چند نوشتن وابسته)"""
    def __init__(self, db=None):
        self.db = db or get_db()

    def __enter__(self):
        self.db.execute("BEGIN IMMEDIATE")
        return self.db

    def __exit__(self, et, ev, tb):
        self.db.execute("ROLLBACK" if et else "COMMIT")
        return False
