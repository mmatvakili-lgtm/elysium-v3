#!/usr/bin/env python3
"""Netlify build: static front door for Elysium.   Run:  python tools/build_front.py
Copies index.html + static/ into dist/ and writes dist/_redirects so Netlify proxies the
server routes (/api/*, /hooks/*) to the Python backend (e.g. on PythonAnywhere).
Backend URL comes from env ELYSIUM_BACKEND, e.g. https://YOUR-SITE.pythonanywhere.com
On the backend, set ELYSIUM_ALLOWED_ORIGINS to the Netlify site URL.
"""
import os
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
PROXIED = ["/api/*", "/hooks/*"]   # every route the Flask app serves besides "/" and "/static/…"


def main():
    backend = os.environ.get("ELYSIUM_BACKEND", "").strip().rstrip("/")
    if backend and not backend.startswith(("https://", "http://")):
        print("ELYSIUM_BACKEND must start with https:// (got something else)", file=sys.stderr)
        return 1

    if DIST.exists():
        shutil.rmtree(DIST)
    DIST.mkdir()
    shutil.copy2(ROOT / "index.html", DIST / "index.html")
    shutil.copytree(ROOT / "static", DIST / "static", ignore=shutil.ignore_patterns("README.txt"))

    lines = [f"{p}  {backend}{p[:-1]}:splat  200!" for p in PROXIED] if backend else []
    (DIST / "_redirects").write_text("\n".join(lines) + "\n", encoding="utf-8")
    if backend:
        print(f"dist/ built; proxying {', '.join(PROXIED)} to the backend")
    else:
        print("WARNING: ELYSIUM_BACKEND is not set; dist/ built without a backend proxy "
              "(the site will show 'server isn't reachable')", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
