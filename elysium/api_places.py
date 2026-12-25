"""نقشه‌ی مشترک: مکان‌های رفته (been)، آرزوها (wish)، موقعیت دقیق خانه‌ی هر نفر (home) و استخراج لینک نشان/بلد/گوگل‌مپ."""
import html as _html
import re
from urllib.parse import unquote, urlparse

import requests
from flask import Blueprint, g, jsonify

from .api_common import body, ok
from .db import get_db, one, q, run
from . import security as sec, services, util
from .notify import notify
from .services import file_url

bp = Blueprint("places", __name__, url_prefix="/api")
MAX_PLACES = 300
ALLOWED_LINK_HOSTS = (
    "google.com", "www.google.com", "maps.google.com", "maps.app.goo.gl", "goo.gl",
    "neshan.org", "www.neshan.org", "nshn.ir",
    "balad.ir", "www.balad.ir",
)


def _view(r, names, me):
    return {
        "id": r["id"], "name": r["name"], "country": r["country"] or "",
        "lat": r["lat"], "lon": r["lon"], "kind": r["kind"],
        "emoji": r["emoji"] or ("🏠" if r["kind"] == "home" else "📍" if r["kind"] == "been" else "🌠"),
        "note": r["note"] or "", "visited_on": r["visited_on"],
        "mine": r["author_id"] == me, "who": names.get(r["author_id"], ""),
        "created_at": r["created_at"],
    }


def _place_memories_map(sid):
    rows = q(
        """SELECT pm.place_id, m.id, m.file, m.thumb, m.story
           FROM place_memories pm
           JOIN memories m ON m.id = pm.memory_id
           WHERE m.space_id=? AND m.kind='photo'
           ORDER BY m.id DESC""",
        (sid,),
    )
    out = {}
    for r in rows:
        out.setdefault(r["place_id"], []).append({
            "id": r["id"],
            "url": file_url(sid, r["file"]),
            "thumb": file_url(sid, r["thumb"] or r["file"]),
            "story": r["story"] or "",
        })
    return out


def _f(v, lo, hi):
    try:
        x = float(v)
    except (TypeError, ValueError):
        return None
    return x if lo <= x <= hi else None


def _extract_coords(text):
    u = _html.unescape(unquote(text or ""))
    patterns = [
        r"@(-?\d+\.\d+),\s*(-?\d+\.\d+)",
        r"!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)",
        r"(?:center|q|ll|destination|origin|query)=(-?\d+\.\d+)(?:,|%2C|\s)+(-?\d+\.\d+)",
        r'["\']?(?:lat|latitude)["\']?\s*[:=]\s*["\']?(-?\d+\.\d+)["\']?[^0-9-]{1,40}["\']?(?:lon|lng|longitude)["\']?\s*[:=]\s*["\']?(-?\d+\.\d+)',
        r"#\d+(?:\.\d+)?/(-?\d+\.\d+)/(-?\d+\.\d+)",
        r"/(-?\d+\.\d+),\s*(-?\d+\.\d+)",
        r"^\s*(-?\d+\.\d+)\s*[,،\s]\s*(-?\d+\.\d+)\s*$",
    ]
    for pat in patterns:
        m = re.search(pat, u)
        if m:
            lat, lon = _f(m.group(1), -90, 90), _f(m.group(2), -180, 180)
            if lat is not None and lon is not None and not (abs(lat) < 0.01 and abs(lon) < 0.01):
                return lat, lon
    return None, None


@bp.post("/geo/resolve")
@sec.in_space
def geo_resolve():
    raw = str(body().get("url") or "").strip()
    # ۱) اگر کاربر مختصات مستقیم (مثلاً 35.6892, 51.3890) یا لینک کامل حاوی مختصات پیست کرده باشد
    lat, lon = _extract_coords(raw)
    if lat is not None and lon is not None:
        return ok(lat=round(lat, 6), lon=round(lon, 6), url=raw)

    m = re.search(r"https?://[^\s]+", raw)
    if not m:
        return sec.err("bad_place")
    target = m.group(0)
    host = (urlparse(target).hostname or "").lower()
    if not any(host == h or host.endswith("." + h) for h in ALLOWED_LINK_HOSTS):
        return sec.err("bad_place")

    final_url = target
    try:
        r = requests.get(
            target,
            allow_redirects=True,
            timeout=(6, 10),
            headers={
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
                "Accept-Language": "en-US,en;q=0.9,fa;q=0.8",
            },
            cookies={
                "CONSENT": "YES+cb.20210328-17-p0.en+FX+667",
                "SOCS": "CAESHAgBEhJnd3NfMjAyMzA4MTAtMF9SQzIaAmVuIAEaBgiA_LyaBg",
            },
        )
        final_url = r.url or target
        # ۲) بررسی تمام لینک‌های زنجیره‌ی ریدایرکت (قبل از صفحه‌ی Consent)
        for hop in list(r.history) + [r]:
            for cand in (hop.headers.get("Location"), hop.url):
                if cand:
                    lat, lon = _extract_coords(cand)
                    if lat is not None:
                        return ok(lat=round(lat, 6), lon=round(lon, 6), url=cand)
        # ۳) بررسی محتوای HTML (تگ staticmap گوگل‌مپ و JSON نشان/بلد)
        if r.text:
            lat, lon = _extract_coords(r.text[:150000])
    except Exception:
        pass

    if lat is None or lon is None:
        return sec.err("bad_place")
    return ok(lat=round(lat, 6), lon=round(lon, 6), url=final_url)


@bp.get("/places")
@sec.in_space
def places_list():
    sid, me = g.user["space_id"], g.user["id"]
    names = {u["id"]: u["display_name"] for u in services.members(get_db(), sid)}
    all_rows = q("SELECT * FROM places WHERE space_id=? ORDER BY COALESCE(visited_on, created_at) DESC, id DESC", (sid,))
    pmap = _place_memories_map(sid)
    rows = [{**_view(r, names, me), "memories": pmap.get(r["id"], [])} for r in all_rows if r["kind"] in ("been", "wish")]
    seen_users = set()
    homes = []
    for r in all_rows:
        if r["kind"] == "home" and r["author_id"] not in seen_users:
            seen_users.add(r["author_id"])
            homes.append({
                "id": r["id"], "user_id": r["author_id"], "mine": r["author_id"] == me,
                "name": names.get(r["author_id"], ""), "label": r["name"],
                "lat": r["lat"], "lon": r["lon"],
            })
    return jsonify({
        "places": rows,
        "homes": homes,
        "countries": len({r["country"] for r in rows if r["country"] and r["kind"] == "been"}),
        "been": sum(1 for r in rows if r["kind"] == "been"),
        "wish": sum(1 for r in rows if r["kind"] == "wish"),
    })


def _fields(d, cur=None):
    name = util.clean(d.get("name", cur["name"] if cur else ""), 80)
    lat, lon = _f(d.get("lat", cur["lat"] if cur else None), -90, 90), _f(d.get("lon", cur["lon"] if cur else None), -180, 180)
    kind = d.get("kind", cur["kind"] if cur else "wish")
    if not name or lat is None or lon is None or kind not in ("been", "wish", "home"):
        return None
    vo = d.get("visited_on", cur["visited_on"] if cur else None)
    vo = util.parse_date(vo).isoformat() if vo and util.parse_date(vo) else None
    return {
        "name": name,
        "country": util.clean(d.get("country", cur["country"] if cur else ""), 60),
        "lat": lat, "lon": lon, "kind": kind,
        "emoji": util.clean(d.get("emoji", cur["emoji"] if cur else ""), 4) or None,
        "note": util.clean(d.get("note", cur["note"] if cur else ""), 300, multiline=True) or None,
        "visited_on": vo if kind == "been" else None,
    }


@bp.post("/places")
@sec.in_space
def place_add():
    f = _fields(body())
    if not f:
        return sec.err("bad_place")
    if not sec.hit(f"place:{g.user['id']}", 40, 3600):
        return sec.err("rate_limited", 429)
    sid, uid = g.user["space_id"], g.user["id"]
    if f["kind"] == "home":
        ex = one("SELECT id FROM places WHERE space_id=? AND author_id=? AND kind='home'", (sid, uid))
        if ex:
            run("UPDATE places SET name=?,country=?,lat=?,lon=?,emoji='🏠',note=? WHERE id=?",
                (f["name"], f["country"], f["lat"], f["lon"], f["note"], ex["id"]))
            return ok(id=ex["id"])
        pid = run("INSERT INTO places(space_id,author_id,name,country,lat,lon,kind,emoji,note,visited_on,created_at) VALUES(?,?,?,?,?,?,'home','🏠',?,NULL,?)",
                  (sid, uid, f["name"], f["country"], f["lat"], f["lon"], f["note"], util.iso()))
        return ok(id=pid)

    if one("SELECT COUNT(*) c FROM places WHERE space_id=? AND kind IN ('been','wish')", (sid,))["c"] >= MAX_PLACES:
        return sec.err("map_full", 409)
    pid = run("INSERT INTO places(space_id,author_id,name,country,lat,lon,kind,emoji,note,visited_on,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
              (sid, uid, f["name"], f["country"], f["lat"], f["lon"], f["kind"], f["emoji"], f["note"], f["visited_on"], util.iso()))
    p = sec.partner_of()
    if p:
        notify(p, "n_place", name=f["name"])
    return ok(id=pid)


def _row(pid):
    return one("SELECT * FROM places WHERE id=? AND space_id=?", (pid, g.user["space_id"]))


@bp.post("/places/<int:pid>/memories")
@sec.in_space
def place_set_memories(pid):
    r = _row(pid)
    if not r:
        return sec.err("not_found", 404)
    sid = g.user["space_id"]
    raw_ids = body().get("memory_ids")
    if not isinstance(raw_ids, list):
        return sec.err("bad_place")
    clean_ids = []
    for x in raw_ids[:20]:
        try:
            clean_ids.append(int(x))
        except (TypeError, ValueError):
            pass
    valid = set()
    if clean_ids:
        ph = ",".join("?" * len(clean_ids))
        valid = {m["id"] for m in q(f"SELECT id FROM memories WHERE space_id=? AND kind='photo' AND id IN ({ph})", (sid, *clean_ids))}
    run("DELETE FROM place_memories WHERE place_id=?", (pid,))
    for mid in sorted(valid):
        run("INSERT OR IGNORE INTO place_memories(place_id,memory_id) VALUES(?,?)", (pid, mid))
    return ok(memories=_place_memories_map(sid).get(pid, []))


@bp.put("/places/<int:pid>")
@sec.in_space
def place_edit(pid):
    r = _row(pid)
    if not r:
        return sec.err("not_found", 404)
    d = body()
    if r["author_id"] != g.user["id"]:
        d = {k: d[k] for k in ("kind", "visited_on") if k in d}
    f = _fields(d, r)
    if not f:
        return sec.err("bad_place")
    run("UPDATE places SET name=?,country=?,lat=?,lon=?,kind=?,emoji=?,note=?,visited_on=? WHERE id=?",
        (f["name"], f["country"], f["lat"], f["lon"], f["kind"], f["emoji"], f["note"], f["visited_on"], pid))
    return ok()


@bp.delete("/places/<int:pid>")
@sec.in_space
def place_del(pid):
    r = _row(pid)
    if not r or r["author_id"] != g.user["id"]:
        return sec.err("not_found", 404)
    run("DELETE FROM places WHERE id=?", (pid,))
    return ok()
