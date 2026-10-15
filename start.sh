#!/usr/bin/env sh
# Local run for macOS / Linux:  ./start.sh
cd "$(dirname "$0")" || exit 1
PY=python3; command -v python3 >/dev/null 2>&1 || PY=python
$PY -c "import sys; sys.exit(0 if sys.version_info >= (3, 9) else 1)" 2>/dev/null || { echo "Python 3.9+ is required: https://www.python.org/downloads/"; exit 1; }
[ -d .venv ] || $PY -m venv .venv || exit 1
. .venv/bin/activate
python tools/install_deps.py || exit 1
python manage.py init
python manage.py check || exit 1
python manage.py run --open
