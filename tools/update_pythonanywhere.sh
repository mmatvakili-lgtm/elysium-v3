#!/bin/bash
# Update a running PythonAnywhere site after you pushed new code to GitHub.
# Run in a Bash console from the project folder:   bash tools/update_pythonanywhere.sh
set -e
cd "$(dirname "$0")/.."
ME="$(whoami)"
git pull
. .venv/bin/activate
python tools/install_deps.py
python manage.py check
# touching the WSGI file makes PythonAnywhere reload the site
WSGI="/var/www/$(echo "$ME" | tr 'A-Z' 'a-z')_pythonanywhere_com_wsgi.py"
if [ -f "$WSGI" ]; then touch "$WSGI" && echo "Site reloaded."; else echo "Press the green Reload button in the Web tab (could not find $WSGI)."; fi
