# Elysium

**A private space for two people.** Letters, memories, a shared sky and small rituals, in a place that belongs only to the two of you. Self-hosted, with no build step and no third-party tracking.

[![tests](https://github.com/mmatvakili-lgtm/elysium-v3/actions/workflows/ci.yml/badge.svg)](https://github.com/mmatvakili-lgtm/elysium-v3/actions/workflows/ci.yml)
![Python 3.9+](https://img.shields.io/badge/python-3.9%2B-blue)
![Flask 3](https://img.shields.io/badge/flask-3.x-lightgrey)
![Languages](https://img.shields.io/badge/UI-Persian%20%2F%20English-orange)


<!-- Add screenshots here, for example: docs/screenshots/home.png, letters.png, sky.png -->

## What it is

Anyone can sign up, link with one other person through a single-use invite code and get a **space** of their own. A space has exactly two members, and everything inside it is isolated from every other space.

It is a multi-space platform: there are no fixed users in the code. The interface is fully bilingual (Persian with right-to-left layout, and English) and supports both the Jalali and the Gregorian calendar.

## Features

**Talk**
- **Letters** with time-capsule locks, scheduled delivery, read receipts and reactions.
- **Carrier pigeon letters**: a letter flies a real great-circle route between your two cities on a live radar map, with a pigeon species, hazards on the way and an arrival time.
- **Echoes**: short text or voice messages.
- **Live canvas**: draw together and see strokes appear on the other screen.
- **Feelings**: say how you feel without writing. A free canvas, colourable frames with their own fill and intensity, emoji and brush effects, and a personal "emotional language" the partner can read.
- **Vault**: a riddle safe; the answer is stored only as a hash.

**Memories**
- **Gallery** for photos and videos, plus a 3D **memory galaxy** view.
- **Music** with a persistent player.
- **Keepsakes** and a daily "reason" you can open together.

**Us**
- **Time**: counters for your dates (elapsed time or countdown), a time-since-start tally, and a streak. Visiting together for three days in a row earns a golden key that opens a time capsule early.
- **Sky mirror**: the weather in both of your cities side by side.
- **Constellation**, a small shared game of stars.
- **Cycle**: an optional personal cycle tracker (see [Privacy](#security-and-privacy)).

**Account**
- Four themes (Ember, Gold, Moonlight, Dawn), a Lite performance mode for weaker phones, optional sound.
- Two-factor authentication (TOTP), single-use recovery codes, device management and an activity log.
- Full data export.

**Notifications**
- A **Telegram bot** (account linking by single-use code, no fixed list of users): notifications, quick actions and saving media straight from the chat.
- **Web Push** for phones, with VAPID keys created automatically.
- An optional AI companion through the Gemini API, off unless you set a key.

## Quick start

You need Python 3.9 or newer and a modern browser (2023 or later).

```bash
git clone https://github.com/mmatvakili-lgtm/elysium-v3.git
cd elysium-v3
```

Then run it:

- **Windows:** double-click `start.bat`
- **macOS / Linux:** `./start.sh`
- **Manually:**

```bash
python -m venv .venv
# Windows: .venv\Scripts\activate    macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
python manage.py init     # creates .env with random secrets
python manage.py check    # self-diagnostics
python manage.py run      # http://localhost:5000
```

Open <http://localhost:5000>. Do not open `index.html` as a file: the app needs its server, and a `file://` page only shows a help panel.

## Configuration

`python manage.py init` creates a `.env` with the secrets filled in. Copy nothing by hand; edit only what you need. See [`.env.example`](.env.example).

| Variable | Purpose |
|---|---|
| `ELYSIUM_SECRET` | Required, 32+ random characters (created by `init`). |
| `ELYSIUM_BASE_URL` | Public address of the site, without a trailing slash. Use `https://` in production; secure cookies and proxy trust follow from it. |
| `TELEGRAM_TOKEN`, `TELEGRAM_BOT_USERNAME` | Optional. Bot token from BotFather and the bot's username without `@`. |
| `TELEGRAM_WEBHOOK_SECRET`, `ELYSIUM_CRON_SECRET` | Created by `init`. |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Optional AI companion. |
| `ELYSIUM_AI_TIMEOUT`, `ELYSIUM_AI_MAX_CONCURRENT` | AI call timeout in seconds (default 12) and max simultaneous AI calls (default 2). |
| `ELYSIUM_DATA_DIR` | Where the database and uploads live (default `./data`). |
| `ELYSIUM_OPEN_REGISTRATION`, `ELYSIUM_PLATFORM_INVITE` | Set registration to `0` to require a platform invite code. |
| `ELYSIUM_ALLOWED_ORIGINS` | Needed only when the front end is served from another origin. |

## Management commands

```text
python manage.py init         create .env with random secrets
python manage.py check        self-diagnostics
python manage.py prepublish   check + tests + secret scan before pushing to GitHub
python manage.py run          local server (--open opens the browser)
python manage.py set-webhook  register the Telegram webhook and bot commands
python manage.py jobs         run the scheduled jobs once
python manage.py poll         run the bot with long polling (local development)
python manage.py users        list users
python manage.py secret       print a random secret
```

## Tests

```bash
python manage.py prepublish        # diagnostics + backend tests + secret scan
python tests/test_api.py           # backend tests only
pip install playwright && playwright install chromium
python tests/e2e_browser.py        # full user journey in a real browser
```

GitHub Actions (`.github/workflows/ci.yml`) runs the backend suite on Python 3.9 and 3.12 and the browser suite on every push.

## Deployment

Elysium needs a host that runs Python. GitHub Pages and plain static hosting cannot run it on their own.

1. **Server.** The project ships with helper scripts for [PythonAnywhere](https://www.pythonanywhere.com): `tools/deploy_pythonanywhere.sh` for the first install and `tools/update_pythonanywhere.sh` after pushing new code. Any WSGI host (`wsgi.py` exposes `application`) works the same way.
2. **Scheduled jobs.** Letters, reminders and notifications need a request to `https://YOUR-SITE/hooks/cron?key=<ELYSIUM_CRON_SECRET>` every 5 minutes, from a cron service or a scheduled task.
3. **Telegram (optional).** Put the token and username in `.env`, make sure `ELYSIUM_BASE_URL` is `https`, then run `python manage.py set-webhook`. A bot has one webhook; use a separate bot for testing.
4. **Netlify front door (optional).** `tools/build_front.py` copies the static files and writes redirects that proxy `/api/*` and `/hooks/*` to your Python server. Set `ELYSIUM_BACKEND` to the server address.
5. **Fonts.** They load from public CDNs by default. To self-host them, run `python tools/fetch_fonts.py` once.

Always back up the `data/` folder before updating a server; database migrations run automatically on start and only add to the schema.

## Project layout

```text
index.html           entry page (served from the root so a file:// open shows a help panel)
manage.py            management tool
wsgi.py              WSGI entry point
elysium/             Flask backend: security, api_*, bot, jobs, notify, files, db, texts, ...
static/              app.css, boot-check.js, sw.js (push only), js/ (ES modules, no build step)
tests/               test_api.py and e2e_browser.py
tools/               deployment helpers, font fetcher, data import tool
```

## Security and privacy

- Passwords use scrypt. Sessions are server-side with an `HttpOnly`, `SameSite=Lax` cookie, CSRF tokens and an origin check. Accounts lock temporarily after repeated failures; rate limits apply.
- A strict Content-Security-Policy is sent with every page.
- Every space is isolated. Uploaded files are served only to authenticated members of the owning space. The file type is detected from its content and photo location data (GPS) is removed.
- The Telegram bot token never reaches the browser.
- Health data is treated separately. The **cycle** tracker is private by default (not even its existence is visible to the partner), can be shared at three levels chosen by its owner, never shares private notes, and its sharing resets automatically when the members of a space change. All cycle predictions are calendar-based estimates, not medical advice and not contraception.
- There is no email recovery. If both the password and the recovery codes are lost, the account cannot be recovered.
- SQLite is enough for dozens to hundreds of spaces; it is not meant for a large public service.

If you find a security problem, please open a private security advisory on GitHub rather than a public issue.

## Development notes

- **Translations.** Every UI string exists in both Persian and English. `python manage.py check` fails when a key is missing or unused.
- **CSP.** Styles are set through classes or CSSOM, never as inline `style="..."` strings.
- **Migrations.** Schema changes are new, append-only entries in `elysium/db.py`; do not edit an old one.
- **Python versions.** CI runs 3.9 and 3.12, so avoid newer-only syntax.
- Notes on larger features live in the `CHANGES-*.md` files next to this README.
