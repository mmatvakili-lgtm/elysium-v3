# Elysium v3

A private space for two people. Any two people can sign up, link with an invite code and get a space of their own.

> Persian version of this guide: [README.md](README.md)

## Contents

1. What you need
2. Run it on your computer
3. If installing packages fails
4. Test before publishing
5. Import data from the previous system
6. Telegram bot: for everyone, not a fixed list
7. Publish to GitHub
8. Put the site online (PythonAnywhere)
9. Switch over from the old version (exact order)
10. Look, fonts and performance
11. Troubleshooting
12. Security and limits
13. Monthly cycle

---

## 1. What you need

- Python 3.9 or newer. On Windows, tick "Add Python to PATH" in the installer.
- Internet access to install packages, or the offline `wheels` folder (section 3).
- A modern browser (2023 or newer).

## 2. Run it on your computer

Windows: double-click `start.bat`. macOS / Linux:

```
./start.sh
```

The scripts do everything: create a virtual environment, install packages, create `.env` with random secrets, run the self-check and start the server. When you see this line the browser opens:

```
Elysium is running on http://localhost:5000
```

Do not double-click `index.html`. The app has a server and browsers refuse to run it from a local file. If you try, you get a bilingual help panel instead of a blank page.

Manual start:

```
python manage.py init
python manage.py check
python manage.py run
```

## 3. If installing packages fails

The usual cause is that `pypi.org` is unreachable or very slow. The installer retries and installs packages one by one. If it still fails, pick one of three fixes.

**Fix 1: VPN or proxy.** On Windows:

```
set HTTPS_PROXY=http://127.0.0.1:PORT
start.bat
```

**Fix 2: a package mirror**, if you know one you can reach:

```
set ELYSIUM_PIP_MIRROR=https://ADDRESS/simple
start.bat
```

**Fix 3: offline install.** On any computer with internet, the same OS and the same Python version:

```
python -m pip download -r requirements.txt -d wheels
```

Copy the `wheels` folder next to `start.bat`. The installer uses it automatically and needs no internet.

## 4. Test before publishing

```
python manage.py check
python manage.py prepublish
python tests/e2e_browser.py
```

- `check` verifies Python, packages, files and translations, and tells you how to fix each problem.
- `prepublish` also runs the 23 backend tests and scans publishable files for tokens and keys. It stops if it finds a Telegram token or API key, or if `.env` / `data/` are not git-ignored.
- `e2e_browser.py` opens a real browser and walks the whole user journey (30 checks). One-time setup: `pip install playwright` then `playwright install chromium`.

## 5. Import data from the previous system

Do this **on PythonAnywhere itself** (section 9 gives the exact order). The old files are in your home folder, next to `app.py`:

- `elysium.db`
- `data.json` (the daily-reasons list and its "already sent" counter)
- the `uploads` folder (drawings and voice messages)

In a Bash console:

```
cd ~/elysium
source .venv/bin/activate
python tools/migrate_legacy.py --old ~/elysium.db --admin FIRST_USERNAME --partner SECOND_USERNAME --old-uploads ~/uploads --old-data ~/data.json --admin-chat-id FIRST_ID --partner-chat-id SECOND_ID --dry-run
```

- The two usernames are the accounts you created on the new site. The first takes the old "admin" role, the second the old "user" role.
- `FIRST_ID` is the `ADMIN_CHAT_ID` inside the old `app.py`. Take the second person's ID from `partner_chat_id` in `data.json` or from `ALLOWED_CHAT_IDS`. With both IDs the bot works for both people without relinking.
- `--dry-run` writes nothing and only shows counts. If it looks right, run the same command without it.

What is imported: profile names and photos, events (Jalali dates converted correctly), letters with time locks and schedules, the vault, text and voice echoes, canvas drawings, photos and videos, **the daily reasons from `data.json`** (those already sent will not repeat) and the bot link for both people.

Memories and songs only have Telegram file IDs. To import them the token of the **same old bot** must be in `.env`, and you add this option (only files under 20 MB are downloaded):

```
--download-media
```

Old passwords were stored in plain text and are intentionally not imported; everyone sets a new one.

## 6. Telegram bot: for everyone, not a fixed list

The old bot had a fixed list of IDs (`ALLOWED_CHAT_IDS`) and some admin-only features. The new version has no fixed list:

- Anyone with an account links the bot to their own account with a single-use code and sees only their own space's data.
- Both people can write letters and send events, memories, songs and echoes.
- Notifications (letter, capsule, echo, drawing, morning reason, event reminder) reach the partner in the same space.
- Someone with no account who opens the bot sees a help message and an "Open the site" button, and has no access to data.
- `/invite` returns the invite code and join link.

Setup:

1. Message BotFather in Telegram. `/newbot` for a new bot, `/mybots` for the old one.
2. Put these two values in `.env` (username without the @):

```
TELEGRAM_TOKEN=bot_token
TELEGRAM_BOT_USERNAME=bot_username
```

3. `TELEGRAM_WEBHOOK_SECRET` was created by `python manage.py init`.
4. On the **online server** run (the site address must be https):

```
python manage.py set-webhook
```

5. Each person opens Account, Telegram, "Connect bot" in the site and presses Start in Telegram. People for whom you ran section 5 with the IDs do not need this step.

Notes:

- A bot has exactly one webhook. Once you point the old bot at the new server, the old site stops receiving its messages. Use a separate test bot for testing.
- To test on your own computer without an online server, `python manage.py poll` runs the bot by polling. Telegram is blocked on some networks and needs a VPN.
- To go back to the old bot, point the webhook at the old site's `/webhook` path (section 9).

### 6.1 Feelings canvas and phone notifications

The **Feelings** page (menu "Talk") lets you send how you feel without writing: a free canvas, colourable frames (each frame's fill percentage and intensity are stored separately), emoji and brush effects (soft, glow, glitter, hearts, dots). Each person defines their own "emotional language" (name, meaning, emoji and effect of every colour) and the partner sees the meaning next to the feeling. The receiver gets an inbox and a history and can answer with an emoji or a drawing.

After every send, two notifications go out **independently** (a failure of one never stops the other):

1. **Telegram:** if your partner linked the bot and has notifications on, the card image and a percentage summary are sent with a deep-link button.
2. **Phone push (Web Push):** install `pywebpush` (`pip install pywebpush`; it is in `requirements.txt`). VAPID keys are created automatically the first time in `data/vapid_private.pem`; back that file up and never commit it (`data/` is already git-ignored). Each user turns phone notifications on in the Feelings page, tab "Our language". Browser notifications only work over `https` (or `localhost`). On iPhone the site must first be added to the Home Screen. Without `pywebpush` everything still works; only phone push is off (`python manage.py check` warns).

Links like `#/feelings/<id>` (from a Telegram message or a notification) open that feeling directly. `static/sw.js` is served at `/sw.js`.

## 7. Publish to GitHub

Leave the old `elysium-universe` repository untouched. Put the new version in a fresh repository.

1. On github.com create an empty repository (no README, no .gitignore). Suggested name: `elysium-v3`.
2. In the project folder:

```
python manage.py prepublish
git init -b main
git add .
git status
```

3. `git status` must not list `.env`, `data` or `.venv`. If it does, stop and check `.gitignore`.
4. Continue:

```
git commit -m "Elysium v3"
git remote add origin https://github.com/USERNAME/elysium-v3.git
git push -u origin main
```

5. When pushing, GitHub asks for your username and a Personal Access Token, not your account password.

Important: rotate the old Telegram token and Gemini key before publishing, because the old code had them in plain text. Rotate the bot token in BotFather with `/revoke`.

## 8. Put the site online (PythonAnywhere)

GitHub and Netlify only store static files and do not run Python, so the app must run on a server such as PythonAnywhere (section 9 has the full switch-over order). Facts about the **free** plan:

- It has only **one web app**. So the new version takes the place of the old one at the same address. Back up the old version first.
- Every 3 months you must press the renewal button (Run until 3 months from today) in the Web tab or the site is switched off.
- The server may only reach an allowlist of sites. The Telegram API is on it. Check the PythonAnywhere allowlist for the weather service (`open-meteo.com`) and Gemini. If it is not allowed, only the weather card says "The weather service is not reachable from this server." and the rest of the site works.
- The virtualenv Python version must match the version chosen in the Web tab.
- PythonAnywhere's own scheduler is daily on the free plan, so we use cron-job.org (below).

Install steps:

1. In a Bash console fetch the code. If the repository is private, upload the folder in the Files tab and use `unzip`.

```
git clone https://github.com/USERNAME/elysium-v3.git elysium
cd elysium
PYTHON=python3.10 bash tools/deploy_pythonanywhere.sh
```

Change `python3.10` to the version you select in the Web tab. The script creates the virtualenv, installs packages, creates `.env` with random secrets and your site address, and prints what to put in the Web tab.

2. Open `.env` in the Files tab or with `nano .env` and write the Telegram values (and `GEMINI_API_KEY` if needed).
3. Web tab: set the virtualenv path to `/home/YOURNAME/elysium/.venv`. Open the WSGI file, **first save the old content to a text file on your computer**, then delete everything and paste the three lines the script printed.
4. Turn on Force HTTPS and press the green Reload button. Open your site address; you should see the login page.

### Scheduled jobs (cron-job.org)

Time-locked letters, event reminders and the morning reason need a call every 5 minutes. You have two old jobs in cron-job.org (`trigger_scheduled_letters` and `trigger_daily_reason`). The new version does both with **one** URL:

1. In cron-job.org open Cronjobs and click the pencil next to "Elysium Scheduled Letters".
2. Rename it to `Elysium Jobs`.
3. Set the URL (take the key from `ELYSIUM_CRON_SECRET` in the new `.env`):

```
https://YOURNAME.pythonanywhere.com/hooks/cron?key=KEY_VALUE
```

4. Set the schedule to "Every 5 minutes" and save.
5. **Delete** the second job, "Our Universe Daily Surprise". The morning reason now arrives automatically at 9 a.m. in each person's own time zone.
6. After saving, press the test-run button. You should see `200 OK`.

The old key (`our_universe_daily_13`) was visible in a screenshot and in the old code and must never be used again. Choose the new key randomly and do not publish it.

### Next updates

After every new push to GitHub, in a Bash console:

```
cd ~/elysium
bash tools/update_pythonanywhere.sh
```

### Netlify and GitHub Pages

Neither can run the app. If you want your old Netlify address to keep working, once the new site is live on PythonAnywhere, put the files from `tools/netlify_redirect` (after replacing `YOUR-SITE`) in place of the old repository's files and push. Netlify rebuilds automatically and sends everyone to the new site. A short guide is inside that folder. Hosting the app itself on Netlify is not possible because Python cannot run there.

## 9. Switch over from the old version (exact order)

Because the free plan has one web app, the new version replaces the old one. The old site is down for about 20 to 30 minutes. Pick a quiet night.

**A) Backup (before anything)**

1. In a Bash console:

```
cd ~
zip -r backup_old.zip elysium.db data.json uploads app.py magic.mp3 relax.mp3 shrine.mp3
```

2. In the Files tab download `backup_old.zip` and keep it on your computer.
3. In the Web tab note the current Python version and virtualenv path, and save the WSGI file content to a text file. You need these to roll back.
4. Copy the old bot token (inside `app.py`).

**B) Set up the new version (section 8, steps 1 to 4)**

**C) Create the accounts**

1. Open your site address. Person one signs up, saves the recovery codes, then creates the space.
2. Person two signs up and joins with the invite code.

**D) Import the data** (section 5). Put the old bot token in `.env` first. Dry run first, then the real run.

**E) Bot**

1. Run `python manage.py set-webhook`.
2. Send `/start` to the bot in Telegram. If you gave the IDs in section 5, the menu opens.

**F) cron-job.org**: change it as described in section 8.

**G) Final test:** sign in, write a letter, ask the bot for the counters, send an echo and check it reaches your partner in Telegram.

**H) Rotate the old keys right away:** the bot token (in BotFather with `/revoke`, then put the new value in `.env` and run `set-webhook` again), the Gemini key and the cron key.

**Rolling back to the old version if something goes wrong:**

1. Web tab: put back the virtualenv path and Python version you noted, paste the old WSGI content and press Reload.
2. Point the bot webhook at the old path (replace `TOKEN` with the bot token):

```
https://api.telegram.org/botTOKEN/setWebhook?url=https://YOURNAME.pythonanywhere.com/webhook
```

3. Put the cron-job.org jobs back to the old URLs.

**If you do not want the old site down:** run the new version on your own computer (`start.bat`), create the two accounts and do the import with the files you downloaded. Then upload the whole `data` folder to PythonAnywhere. Memories and songs only import if the download from Telegram works, which needs a VPN in Iran.

## 10. Look, fonts and performance

- Account, Look and feel has four themes: Ember (black, orange and green; the default), Gold, Moonlight and Dawn (light). Sound, rain on screen and Night owl mode are there too.
- The same page has Performance and effects: Auto, Full or Lite. In Auto, weaker phones switch to Lite by themselves.
- If you put your old sound files (`magic.mp3`, `shrine.mp3`, `relax.mp3`) into `static/audio`, the site uses them instead of the built-in synthesized sounds. Sound works without them too.
- Fonts load from the internet by default (jsDelivr and Google). If those are slow or blocked on your network, run this once with internet so the fonts are stored on your own server:

```
python tools/fetch_fonts.py
```

- Each person has a star colour. The default is orange for the first person and green for the second.
- Click the Elysium logo 7 times in a row to find a secret.
- Every 3 days in a row that you both visit earns a golden key, which opens a time capsule early.

## 11. Troubleshooting

| Symptom | Cause and fix |
|---|---|
| Blank page when double-clicking index.html | Do not open it directly. Run `start.bat`. |
| `Read timed out` or `No matching distribution` while installing | The network cannot reach pypi.org. See section 3. |
| `ModuleNotFoundError: No module named flask` | Packages are not installed. Run `python tools/install_deps.py`. |
| Persian text is scrambled in the cmd window | Terminal output is intentionally English. Persian is only in the site. |
| Login does nothing and returns to the login page | Secure cookies do not work on plain http at an address other than localhost. Use https on a server. |
| The bot does not answer | Run `python manage.py check`, run `set-webhook` again and make sure the address is https. |
| A time-locked letter sends no notification | The scheduled job is not called every 5 minutes. See section 8. |
| The weather card says "The weather service is not reachable" | The server cannot reach `open-meteo.com` (free plan). See the allowlist or upgrade. The rest of the site is fine. |
| Animations feel slow | Set Performance and effects to Lite. |
| Times are wrong | The tzdata package is missing. Run `python tools/install_deps.py`. |

## 12. Security and limits

- Passwords are stored with scrypt. Sessions are server-side with an `HttpOnly` cookie. State-changing requests need a CSRF token and an origin check.
- An account is locked temporarily after several failed attempts. Two-factor authentication (TOTP) and 10 single-use recovery codes are included.
- Every space is fully isolated and files are served only with authentication and a space check.
- The bot token never reaches the browser.
- Uploaded file types are detected from their content and photo location data (GPS) is stripped.
- A city is only used for the sky mirror; your partner sees the city name and weather, never coordinates.
- Account recovery has no email. If you lose both the password and the recovery codes there is no way back.
- Two-factor setup has no QR code; the key is given as text.
- Each user belongs to one space and each space has two members.
- The database is SQLite, enough for dozens to hundreds of spaces.
- The interface is automatically tested on Chromium. Please also try Safari, Firefox and voice recording on a real phone.

## 13. Monthly cycle

Menu "Us" → **Cycle**. Every member can track their own cycle: a live ring for today's phase, a countdown to the next period, a calendar (Jalali or Gregorian), quick mood logging and a full daily log (mood, energy, pain, flow, symptoms, private note), insights (how mood and energy move across the cycle) and Telegram reminders.

**Privacy (important):**
- Cycle data belongs only to its owner (`user_id`) and is **fully private by default**; the partner can't even tell tracking is on.
- The owner has three sharing levels: private, general mood, with today's feelings. Private notes and fertility estimates are **never** shared.
- Leaving the space or a new member joining automatically resets sharing to "private".
- The full data export includes only the requester's own cycle data. Deleting everything needs a password confirmation (cycle settings).

**Reminders** run from the same 5-minute scheduled job (section 8) and need the Telegram bot connected: a few days before, on the day, a few days late, and (optionally) an evening log reminder. Messages to the partner are sent only with explicit permission and only between 09:00 and 21:00.

**Limits:** everything is a calendar-based estimate (a weighted average of recent cycles; the ± uncertainty is shown) and is neither medical advice nor contraception. The tables are created automatically on first start (migration 3); back up the `data/` folder before updating a server.
