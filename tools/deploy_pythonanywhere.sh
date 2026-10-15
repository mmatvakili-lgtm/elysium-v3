#!/bin/bash
# Run this inside a PythonAnywhere *Bash console*, from the project folder:
#     bash tools/deploy_pythonanywhere.sh
# The virtualenv Python MUST match the Python version chosen in the Web tab, e.g.:
#     PYTHON=python3.10 bash tools/deploy_pythonanywhere.sh
# It creates the virtualenv, installs packages, creates .env with random secrets,
# sets your site address, runs the self-check and prints what to paste into the Web tab.
set -e
cd "$(dirname "$0")/.."
ME="$(whoami)"
PY="${PYTHON:-python3}"      # example:  PYTHON=python3.10 bash tools/deploy_pythonanywhere.sh (must match the Python version in the Web tab)
echo "== 1/5 virtualenv"
[ -d .venv ] || $PY -m venv .venv
. .venv/bin/activate
echo "== 2/5 packages"
python tools/install_deps.py
echo "== 3/5 .env"
python manage.py init
sed -i "s|^ELYSIUM_BASE_URL=.*|ELYSIUM_BASE_URL=https://${ME}.pythonanywhere.com|" .env
echo "== 4/5 self-check"
python manage.py check
HERE="$(pwd)"
echo
echo "== 5/5 NOW DO THIS IN THE 'Web' TAB (one time):"
echo "   a) Add a new web app -> Manual configuration -> pick Python 3.10 or newer"
echo "   b) Virtualenv:   ${HERE}/.venv"
echo "   c) Open the WSGI configuration file, DELETE everything, and paste:"
echo
echo "        import sys"
echo "        sys.path.insert(0, \"${HERE}\")"
echo "        from wsgi import application"
echo
echo "   d) Turn on 'Force HTTPS', then press the green Reload button."
echo "   e) Open https://${ME}.pythonanywhere.com  -> you should see the Elysium login page."
echo
echo "Telegram bot (optional): put TELEGRAM_TOKEN and TELEGRAM_BOT_USERNAME into .env, then run:"
echo "        python manage.py set-webhook"
echo "Scheduled jobs (every 5 min) - call this URL from cron-job.org:"
echo "        https://${ME}.pythonanywhere.com/hooks/cron?key=\$(grep ELYSIUM_CRON_SECRET .env | cut -d= -f2)"
