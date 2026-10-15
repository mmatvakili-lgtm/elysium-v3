@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
where py >nul 2>nul && (set PY=py -3) || (set PY=python)
%PY% -c "import sys; sys.exit(0 if sys.version_info >= (3, 9) else 1)" >nul 2>nul || (echo Python 3.9+ is required: https://www.python.org/downloads/ ^(tick "Add Python to PATH"^) & pause & exit /b 1)
if not exist .venv\Scripts\python.exe %PY% -m venv .venv
call .venv\Scripts\activate.bat
python tools\install_deps.py || (pause & exit /b 1)
python manage.py init
python manage.py check || (pause & exit /b 1)
python manage.py run --open
pause
