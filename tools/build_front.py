#!/usr/bin/env python3
"""Netlify build: copies index.html + static/ into dist/ and writes dist/_redirects that
proxies /api/* and /hooks/* to the Python server (PythonAnywhere). The browser only ever sees the Netlify address.
Backend address: env ELYSIUM_BACKEND (Netlify -> Site settings -> Environment variables), e.g. https://rico6.pythonanywhere.com"""
import os, shutil, sys
from pathlib import Path

root = Path(__file__).resolve().parent.parent
dist = root / "dist"
backend = os.environ.get("ELYSIUM_BACKEND", "").strip().rstrip("/")
if not backend.startswith("https://"):
    sys.exit("ELYSIUM_BACKEND must be set to https://YOURNAME.pythonanywhere.com")
if dist.exists():
    shutil.rmtree(dist)
dist.mkdir()
shutil.copy(root / "index.html", dist / "index.html")
shutil.copytree(root / "static", dist / "static")
(dist / "_redirects").write_text(
    f"/api/*    {backend}/api/:splat    200\n"
    f"/hooks/*  {backend}/hooks/:splat  200\n"
    "/sw.js    /static/sw.js         200\n", encoding="utf-8")
(dist / "_headers").write_text(
    "/static/*\n  Cache-Control: public, max-age=3600\n"
    # فایل‌های سنگین و بی‌تغییر (داده‌ی شهرها/کشورها، آیکون، فونت و صدا) یک هفته کش می‌شوند؛ JS و CSS همان ۱ ساعت می‌مانند تا بعد از هر دیپلوی نسخه‌ها نامتناسب نشوند
    "/static/data/*\n  Cache-Control: public, max-age=604800\n"
    "/static/fonts/*\n  Cache-Control: public, max-age=604800\n"
    "/static/audio/*\n  Cache-Control: public, max-age=604800\n"
    "/static/icon-*.png\n  Cache-Control: public, max-age=604800\n", encoding="utf-8")
print("dist ready ->", dist, "| backend:", backend)
