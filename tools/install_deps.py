#!/usr/bin/env python3
"""Robust dependency installer for Elysium (ASCII output, works on Windows cmd).

Order of attempts:
  1. ./wheels folder present      -> offline install (no internet needed)
  2. normal install of everything -> with long timeouts and retries
  3. one package at a time        -> so one slow download cannot block the rest
Environment variables:
  ELYSIUM_PIP_MIRROR   alternative package index URL (e.g. a mirror you can reach)
  ELYSIUM_PIP_RETRIES  retry count (default 5)
"""
import importlib
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REQ = ROOT / "requirements.txt"
CORE = {"flask": "Flask", "requests": "requests"}
EXTRA = {"PIL": "Pillow", "cryptography": "cryptography", "tzdata": "tzdata", "pywebpush": "pywebpush"}

HELP = """
-----------------------------------------------------------------------
Could not install: {missing}
This is almost always a NETWORK problem (pypi.org unreachable or too slow).
Pick ONE of these fixes, then run start.bat / start.sh again:

 A) Use a VPN or proxy, then (Windows cmd):
        set HTTPS_PROXY=http://127.0.0.1:PORT
    (macOS/Linux:  export HTTPS_PROXY=http://127.0.0.1:PORT)

 B) Use a PyPI mirror you can reach:
        set ELYSIUM_PIP_MIRROR=https://YOUR-MIRROR/simple
    (Many cloud providers publish a PyPI mirror; search for the current address.)

 C) Offline install - on ANY computer with internet and the SAME OS and
    Python version, run:
        python -m pip download -r requirements.txt -d wheels
    Copy the resulting "wheels" folder next to start.bat. It is used automatically.
-----------------------------------------------------------------------
"""


def have(mod):
    try:
        importlib.import_module(mod)
        return True
    except ImportError:
        return False


def pip(args):
    retries = os.environ.get("ELYSIUM_PIP_RETRIES", "5")
    cmd = [sys.executable, "-m", "pip", "install", "--disable-pip-version-check", f"--retries={retries}", "--default-timeout=60", *args]
    return subprocess.call(cmd)


def requirement_lines():
    return [l.strip() for l in REQ.read_text(encoding="utf-8").splitlines() if l.strip() and not l.strip().startswith("#")]


def main():
    todo = [m for m in list(CORE) + list(EXTRA) if not have(m)]
    if not todo:
        print("Dependencies: all installed.")
        return 0
    print("Installing dependencies (missing: " + ", ".join(todo) + ") ...")
    wheels = ROOT / "wheels"
    base = []
    if wheels.is_dir() and any(wheels.iterdir()):
        print("Using offline wheels folder.")
        base = ["--no-index", "--find-links", str(wheels)]
    elif os.environ.get("ELYSIUM_PIP_MIRROR"):
        base = ["-i", os.environ["ELYSIUM_PIP_MIRROR"]]
    if pip(base + ["-r", str(REQ)]) != 0:
        print("\nBulk install failed; trying one package at a time ...")
        for line in requirement_lines():
            pip(base + [line])
    missing_core = [CORE[m] for m in CORE if not have(m)]
    missing_extra = [EXTRA[m] for m in EXTRA if not have(m)]
    if missing_core:
        print(HELP.format(missing=", ".join(missing_core)))
        return 1
    if missing_extra:
        print("\n[WARN] Optional packages missing: " + ", ".join(missing_extra) + ". The app will run, with reduced features")
        print("       (no photo GPS stripping / no 2FA key encryption / fixed Tehran time zone / no phone push notifications).")
    print("Dependencies: OK")
    return 0


if __name__ == "__main__":
    sys.exit(main())
