#!/usr/bin/env python3
"""Netlify build: copies index.html + static/ into dist/ and writes dist/_redirects that
proxies /api/* and /hooks/* to the Python server (PythonAnywhere). The browser only ever sees the Netlify address.
Backend address: env ELYSIUM_BACKEND (Netlify -> Site settings -> Environment variables), e.g. https://rico6.pythonanywhere.com"""
import os, shutil, subprocess, sys
from pathlib import Path

root = Path(__file__).resolve().parent.parent
dist = root / "dist"
backend = os.environ.get("ELYSIUM_BACKEND", "").strip().rstrip("/")
cf = os.environ.get("CF_PAGES") or os.environ.get("WORKERS_CI")             # Cloudflare: پروکسی را worker.js انجام می‌دهد
if not backend.startswith("https://") and not cf:
    sys.exit("ELYSIUM_BACKEND must be set to https://YOURNAME.pythonanywhere.com")
if dist.exists():
    shutil.rmtree(dist)
dist.mkdir()
shutil.copy(root / "index.html", dist / "index.html")
shutil.copytree(root / "static", dist / "static")


def minify():
    """حذف فاصله و ساده‌سازی بی‌خطر JS/CSS (بدون تغییر نام متغیرها). هر خطایی → همان فایل‌های اصلی می‌مانند و دیپلوی خراب نمی‌شود."""
    if os.environ.get("ELYSIUM_NO_MINIFY"):
        return
    try:
        js = sorted(str(p) for p in (dist / "static" / "js").glob("*.js"))
        before = sum(Path(p).stat().st_size for p in js)
        esb = ["npx", "--yes", "esbuild@0.24.0"]
        r = subprocess.run(esb + js + ["--outdir=" + str(dist / "static" / "js"), "--allow-overwrite", "--minify-whitespace", "--charset=utf8", "--log-level=error"], capture_output=True, text=True, timeout=240)
        if r.returncode:
            print("minify skipped:", r.stderr[-300:]); return
        css = dist / "static" / "app.css"
        if css.exists():
            subprocess.run(esb + [str(css), "--outfile=" + str(css), "--allow-overwrite", "--minify-whitespace", "--charset=utf8", "--log-level=error"], capture_output=True, text=True, timeout=120)
        after = sum(Path(p).stat().st_size for p in js)
        print(f"minified js: {before // 1024}KB -> {after // 1024}KB")
    except Exception as e:
        print("minify skipped:", e)


minify()
(dist / "_redirects").write_text(
    ("" if cf else f"/api/*    {backend}/api/:splat    200\n/hooks/*  {backend}/hooks/:splat  200\n")
    + "/sw.js    /static/sw.js         200\n", encoding="utf-8")
(dist / "_headers").write_text(
    "/\n  Cache-Control: public, max-age=0, must-revalidate\n"
    "/index.html\n  Cache-Control: public, max-age=0, must-revalidate\n"
    "/sw.js\n  Cache-Control: public, max-age=0, must-revalidate\n"
    "/static/sw.js\n  Cache-Control: public, max-age=0, must-revalidate\n"
    "/static/js/*\n  Cache-Control: public, max-age=0, must-revalidate\n"
    "/static/app.css\n  Cache-Control: public, max-age=0, must-revalidate\n"
    # فایل‌های سنگین و بی‌تغییر (داده‌ی شهرها/کشورها، آیکون، فونت و صدا) یک هفته کش می‌شوند؛ JS و CSS همیشه با سرور تطبیق داده می‌شوند (ETag؛ سبک و سریع) تا بعد از هر دیپلوی فوراً نسخه‌ی جدید بیاید
    "/static/data/*\n  Cache-Control: public, max-age=604800\n"
    "/static/fonts/*\n  Cache-Control: public, max-age=604800\n"
    "/static/audio/*\n  Cache-Control: public, max-age=604800\n"
    "/static/icon-*.png\n  Cache-Control: public, max-age=604800\n", encoding="utf-8")
print("dist ready ->", dist, "| backend:", backend)
