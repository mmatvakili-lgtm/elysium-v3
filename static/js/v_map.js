// نقشه‌ی مشترک (نسخه‌ی وکتوری): مرز واقعی کشورها، شهرها با زوم ظاهر می‌شوند؛ کشورهای رفته و آرزوها هایلایت می‌شوند.
// خانه‌ی هر دو نفر با کمان بین‌شان، مسیر سفرها به ترتیب تاریخ. تک‌کلیک = جای تازه، دوبار‌کلیک/دوبار‌لمس = بزرگ‌نمایی، کشیدن = حرکت، دو انگشت = زوم.
import { h, icon, iconBtn, sheet, toast, confirmBox, fmtDate, num, spinner, empty } from "./ui.js";
import { t, lang, errMsg } from "./i18n.js";
import { api, S } from "./api.js";
import { sfx } from "./sfx.js";
import { burst } from "./fx.js";
import { slerp } from "./pigeon_map.js";
import { dateField } from "./cal.js";

const EMO = ["📍", "🏖", "🏔", "🏙", "🍝", "🏛", "🎡", "🌌", "💍", "🌲"];
const ZMIN = 1, ZMAX = 40, SHIFTS = [-360, 0, 360];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const norm = (lo) => ((lo + 540) % 360) - 180;
let GEO = null;

// داده‌ی کشورها و شهرها (Natural Earth) یک بار دریافت می‌شود
async function loadGeo() {
  if (GEO) return GEO;
  const get = (f) => fetch(new URL("../data/" + f, import.meta.url)).then((r) => { if (!r.ok) throw new Error(f); return r.json(); });
  const [cs, ks] = await Promise.all([get("countries.json"), get("cities.json")]);
  const countries = cs.map((c) => {
    // حلقه‌هایی که از خط ۱۸۰ درجه رد می‌شوند (مثل روسیه) را پیوسته می‌کنیم تا نقطه‌یابی درست باشد
    const rings = c.r.map((enc) => {
      const a = new Float32Array(enc.length); let off = 0, prev = enc[0] / 100;
      for (let i = 0; i < enc.length; i += 2) {
        const lo = enc[i] / 100; if (lo - prev > 180) off -= 360; else if (lo - prev < -180) off += 360; prev = lo;
        a[i] = lo + off; a[i + 1] = enc[i + 1] / 100;
      }
      return a;
    });
    let x0 = 999, x1 = -999, y0 = 999, y1 = -999;
    rings.forEach((a) => { for (let i = 0; i < a.length; i += 2) { x0 = Math.min(x0, a[i]); x1 = Math.max(x1, a[i]); y0 = Math.min(y0, a[i + 1]); y1 = Math.max(y1, a[i + 1]); } });
    return { code: c.c, n: c.n, e: c.e, lx: c.x, ly: c.y, rings, x0, x1, y0, y1, area: (x1 - x0) * (y1 - y0) };
  });
  const cities = ks.map(([n, x, y, c, p]) => ({ n, x, y, c, p })).sort((a, b) => b.p - a.p);
  GEO = { countries, cities };
  return GEO;
}
function inside(rings, x, y) {
  let on = false;
  for (const a of rings) for (let i = 0, j = a.length - 2; i < a.length; j = i, i += 2) {
    const xi = a[i], yi = a[i + 1], xj = a[j], yj = a[j + 1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) on = !on;
  }
  return on;
}
// اندیس کشوری که نقطه‌ی (lon,lat) در آن است؛ -1 یعنی دریا
function countryAt(G, lon, lat) {
  if (!G) return -1;
  for (let i = 0; i < G.countries.length; i++) {
    const k = G.countries[i];
    for (const sh of [0, 360, -360]) {
      const x = lon + sh;
      if (x < k.x0 || x > k.x1 || lat < k.y0 || lat > k.y1) continue;
      if (inside(k.rings, x, lat)) return i;
    }
  }
  return -1;
}
const minZoomFor = (p) => (p >= 5e6 ? 1.2 : p >= 1e6 ? 2.2 : p >= 3e5 ? 3.5 : p >= 1e5 ? 6 : 14);

export async function render(el) {
  let D = null, G = null, view = { lon: 30, lat: 25, z: 1 }, alive = true, raf = 0, drag = null, trip = true, hover = -1;
  let visited = new Set(), wished = new Set(), tapTimer = 0, lastTap = null, pinch = null;
  const ptrs = new Map();
  const arena = h("div", { class: "map-arena", role: "application", "aria-label": t("map_aria") }), cv = h("canvas"), pins = h("div", { class: "map-pins" }), tip = h("div", { class: "map-tip", hidden: true });
  arena.append(cv, pins, tip);
  const stats = h("section", { class: "panel glass reveal tl-stats" }), list = h("div", { class: "stack" });
  const zoomAt = (k, x, y) => {
    const [lo, la] = unproj(x, y); view.z = clamp(view.z * k, ZMIN, ZMAX); const s = sc();
    view.lon = norm(lo - (x - Wd / 2) / s); view.lat = clamp(la + (y - Ht / 2) / s, -80, 80); place();
  };
  const zoom = (k) => zoomAt(k, Wd / 2, Ht / 2);
  const tools = h("div", { class: "map-tools" }, iconBtn("plus", t("map_zoom_in"), () => zoom(1.6)), iconBtn("minus", t("map_zoom_out"), () => zoom(1 / 1.6)),
    h("button", { class: "btn ghost small", onclick: () => { view = { lon: 30, lat: 25, z: 1 }; place(); } }, t("map_reset")),
    h("button", { class: "btn ghost small", "aria-pressed": "true", onclick: (e) => { trip = !trip; e.currentTarget.setAttribute("aria-pressed", String(trip)); e.currentTarget.classList.toggle("on", trip); } }, icon("pin"), t("map_trip")));
  tools.lastChild.classList.add("on");
  const addBtn = h("div", { class: "row wrap", style: { gap: "8px" } }, h("button", { class: "btn", onclick: () => addSheet(null, "been") }, icon("plus"), t("map_add_been")),
    h("button", { class: "btn ghost", onclick: () => addSheet(null, "wish") }, icon("plus"), t("map_add_wish")));
  el.replaceChildren(h("div", { class: "stack" }, h("div", { class: "row spread" }, h("p", { class: "muted small" }, t("map_intro")), addBtn), stats, tools, h("p", { class: "muted small map-hint" }, t("map_hint")), arena, list));
  const c = cv.getContext("2d"); let Wd = 0, Ht = 0;
  const FF = () => getComputedStyle(document.body).fontFamily || "sans-serif";
  const size = () => { const r = arena.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2); Wd = r.width; Ht = r.height; cv.width = Wd * d; cv.height = Ht * d; c.setTransform(d, 0, 0, d, 0, 0); place(); };
  const ro = new ResizeObserver(size);
  // طرح استوانه‌ای: مقیاس پایه طوری که کل جهان در عرض جا شود
  const sc = () => (Wd / 360) * view.z;
  const proj = (lon, lat) => { let dx = lon - view.lon; if (dx > 180) dx -= 360; if (dx < -180) dx += 360; return [Wd / 2 + dx * sc(), Ht / 2 - (lat - view.lat) * sc()]; };
  const unproj = (x, y) => [norm(view.lon + (x - Wd / 2) / sc()), view.lat - (y - Ht / 2) / sc()];
  let T0 = performance.now();

  // مسیر یک کشور (با حلقه‌ها و حفره‌ها) در یک نسخه‌ی افقی
  function trace(k, sh) {
    c.beginPath();
    for (const a of k.rings) {
      for (let i = 0; i < a.length; i += 2) {
        const lo = a[i], la = a[i + 1], x = Wd / 2 + (lo + sh - view.lon) * sc(), y = Ht / 2 - (la - view.lat) * sc();
        if (i === 0 || Math.abs(lo - a[i - 2]) > 180) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.closePath();
    }
  }
  const onScreen = (k, sh) => {
    const x0 = Wd / 2 + (k.x0 + sh - view.lon) * sc(), x1 = Wd / 2 + (k.x1 + sh - view.lon) * sc();
    const y0 = Ht / 2 - (k.y1 - view.lat) * sc(), y1 = Ht / 2 - (k.y0 - view.lat) * sc();
    return !(x1 < 0 || x0 > Wd || y1 < 0 || y0 > Ht);
  };
  function drawWorld() {
    // شبکه‌ی کم‌رنگ طول و عرض
    c.strokeStyle = "rgba(170,160,255,.07)"; c.lineWidth = 1; c.beginPath();
    for (let la = -60; la <= 60; la += 30) { const y = Ht / 2 - (la - view.lat) * sc(); c.moveTo(0, y); c.lineTo(Wd, y); }
    for (let lo = -180; lo < 180; lo += 30) { const [x] = proj(lo, 0); c.moveTo(x, 0); c.lineTo(x, Ht); }
    c.stroke();
    // پرکردن کشورها: رفته (طلایی)، آرزو (آبی)، زیر نشانگر (صورتی)، بقیه (تیره)
    G.countries.forEach((k, i) => {
      if (!k.rings.length) return;
      c.fillStyle = i === hover ? "rgba(236,106,156,.32)" : visited.has(i) ? "rgba(255,215,106,.26)" : wished.has(i) ? "rgba(110,231,255,.16)" : "#1b1845";
      for (const sh of SHIFTS) if (onScreen(k, sh)) { trace(k, sh); c.fill("evenodd"); }
    });
    // مرز کشورها: خط ثابت حدود ۱ پیکسل، پس با زوم هم واضح می‌ماند
    c.strokeStyle = "rgba(186,176,255,.5)"; c.lineWidth = 1; c.lineJoin = "round";
    G.countries.forEach((k) => { if (!k.rings.length) return; for (const sh of SHIFTS) if (onScreen(k, sh)) { trace(k, sh); c.stroke(); } });
    // نام کشورها: هر کشور وقتی جا باشد که بزرگ‌نمایی‌اش کافی باشد
    c.textAlign = "center"; c.textBaseline = "middle"; c.shadowColor = "rgba(5,4,18,.9)"; c.shadowBlur = 4;
    const fa = lang() === "fa";
    G.countries.forEach((k) => {
      const zs = Math.sqrt(k.area) * view.z; if (zs < 60) return;
      const [x, y] = proj(k.lx, k.ly); if (x < -40 || x > Wd + 40 || y < -20 || y > Ht + 20) return;
      const size = Math.min(15, Math.max(9, 8 + Math.sqrt(k.area) / 9));
      c.font = `600 ${size}px ${FF()}`; c.fillStyle = "rgba(234,230,255,.82)"; c.fillText(fa ? k.n : k.e, x, y);
    });
    // شهرها: هر شهر با درجه‌ی بزرگی‌اش؛ برچسب فقط وقتی جا هست
    const occ = [];
    const cityFont = `500 11px ${FF()}`; c.font = cityFont; c.textAlign = "left";
    for (const ci of G.cities) {
      if (view.z < minZoomFor(ci.p)) continue;
      const [x, y] = proj(ci.x, ci.y); if (x < -10 || x > Wd + 10 || y < -10 || y > Ht + 10) continue;
      c.shadowBlur = 0; c.fillStyle = "rgba(110,231,255,.9)"; c.beginPath(); c.arc(x, y, 1.3 + Math.min(1.8, Math.log10(Math.max(ci.p, 1e4) / 1e4) * 0.6), 0, 6.283); c.fill();
      if (view.z < minZoomFor(ci.p) * 1.3) continue;
      const w = c.measureText(ci.n).width, box = [x + 5, y - 6, x + 5 + w, y + 6];
      if (occ.some((b) => box[0] < b[2] + 4 && box[2] + 4 > b[0] && box[1] < b[3] + 2 && box[3] + 2 > b[1])) continue;
      occ.push(box); c.shadowColor = "rgba(5,4,18,.95)"; c.shadowBlur = 4; c.fillStyle = "rgba(234,250,255,.92)"; c.fillText(ci.n, x + 5, y);
    }
    c.shadowBlur = 0; c.textAlign = "center";
  }
  function frame(now) {
    if (!alive) return; raf = requestAnimationFrame(frame); const T = (now - T0) / 1000;
    c.clearRect(0, 0, Wd, Ht);
    if (G) drawWorld();
    if (!D) return;
    // کمان بین خانه‌ی دو نفر
    if (D.homes.length === 2) arc(D.homes[0], D.homes[1], "rgba(236,106,156,.8)", T, true);
    // مسیر سفرها (رفته‌ها به ترتیب تاریخ)
    if (trip) { const bs = D.places.filter((p) => p.kind === "been" && p.visited_on).sort((a, b) => a.visited_on.localeCompare(b.visited_on)); for (let i = 1; i < bs.length; i++) arc(bs[i - 1], bs[i], "rgba(249,123,34,.55)", T, false); }
    D.homes.forEach((hm, i) => { const [x, y] = proj(hm.lon, hm.lat); c.fillStyle = "#ec6a9c"; c.shadowColor = "#ec6a9c"; c.shadowBlur = 14; c.beginPath(); c.arc(x, y, 4 + Math.sin(T * 2 + i) * 1.2, 0, 6.283); c.fill(); c.shadowBlur = 0; });
  }
  function arc(a, b, col, T, pulse) {
    c.strokeStyle = col; c.lineWidth = pulse ? 2 : 1.5; c.setLineDash(pulse ? [] : [5, 5]); c.beginPath();
    let prev = null; for (let k = 0; k <= 40; k++) { const p = slerp(a, b, k / 40), [x, y] = proj(p.lon, p.lat); if (!prev || Math.abs(x - prev[0]) > Wd / 2) c.moveTo(x, y); else c.lineTo(x, y); prev = [x, y]; }
    c.stroke(); c.setLineDash([]);
    if (pulse) { const p = slerp(a, b, (T * .12) % 1), [x, y] = proj(p.lon, p.lat); c.fillStyle = "#fff"; c.beginPath(); c.arc(x, y, 3, 0, 6.283); c.fill(); }
  }
  function place() {
    pins.querySelectorAll(".map-pin").forEach((b) => { const [x, y] = proj(+b.dataset.lon, +b.dataset.lat); b.style.left = x + "px"; b.style.top = y + "px"; b.hidden = x < -20 || y < -20 || x > Wd + 20 || y > Ht + 20; });
  }
  function markCountries() {
    visited = new Set(); wished = new Set();
    if (!G || !D) return;
    D.places.forEach((p) => { const i = countryAt(G, p.lon, p.lat); if (i >= 0) (p.kind === "been" ? visited : wished).add(i); });
  }
  async function load() {
    try { D = await api.get("/api/places"); } catch (e) { arena.replaceChildren(empty(errMsg(e.code, e.data))); return; }
    if (!G) { try { G = await loadGeo(); } catch { G = null; toast(t("map_geo_fail"), true); } }
    markCountries();
    const stat = (v, l) => h("div", { class: "tl-stat" }, h("b", null, num(v)), h("span", null, t(l)));
    stats.replaceChildren(stat(D.been, "map_st_been"), stat(D.wish, "map_st_wish"));
    pins.replaceChildren(...D.places.map((p) => h("button", { class: "map-pin " + p.kind, "data-lon": p.lon, "data-lat": p.lat, "aria-label": p.name, title: p.name, onclick: (e) => { e.stopPropagation(); detail(p); } }, p.emoji)));
    const row = (p) => h("a", { class: "tl-item k-" + (p.kind === "been" ? "memory" : "song"), href: "javascript:void 0", onclick: () => { view = { lon: p.lon, lat: p.lat, z: Math.max(view.z, 4) }; place(); arena.scrollIntoView({ behavior: "smooth", block: "center" }); } },
      h("span", { class: "tl-dot" }, p.emoji), h("span", { class: "tl-txt" }, h("b", null, p.name), h("small", null, [p.country, p.kind === "been" && p.visited_on ? fmtDate(p.visited_on, { dateStyle: "medium" }) : "", p.who].filter(Boolean).join(" · "))));
    const been = D.places.filter((p) => p.kind === "been"), wish = D.places.filter((p) => p.kind === "wish");
    list.replaceChildren(...(D.places.length ? [been.length ? h("section", { class: "panel glass reveal" }, h("h3", null, "⭐ " + t("map_been")), h("div", { class: "tl-items" }, been.map(row))) : null,
      wish.length ? h("section", { class: "panel glass reveal" }, h("h3", null, "🌠 " + t("map_wish")), h("div", { class: "tl-items" }, wish.map(row))) : null] : [empty(t("map_empty"))]).filter(Boolean));
    place();
  }
  // ---------- حرکت، کشیدن، دو انگشت، تک/دوبار لمس
  const pts2 = () => [...ptrs.values()];
  arena.addEventListener("pointerdown", (e) => {
    if (e.target.closest(".map-pin")) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); try { arena.setPointerCapture(e.pointerId); } catch {}
    if (ptrs.size === 2) { const [a, b] = pts2(); pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: view.z }; drag = null; clearTimeout(tapTimer); lastTap = null; }
    else drag = { x: e.clientX, y: e.clientY, lon: view.lon, lat: view.lat, moved: false };
  });
  arena.addEventListener("pointermove", (e) => {
    if (!ptrs.has(e.pointerId)) { if (e.pointerType === "mouse") hoverAt(e); return; }
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 2 && pinch) {
      const [a, b] = pts2(), d = Math.hypot(a.x - b.x, a.y - b.y), r = arena.getBoundingClientRect();
      const target = clamp(pinch.z * d / pinch.d, ZMIN, ZMAX);
      zoomAt(target / view.z, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top); return;
    }
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.abs(dx) + Math.abs(dy) > 5) drag.moved = true; if (!drag.moved) return;
    view.lon = norm(drag.lon - dx / sc()); view.lat = clamp(drag.lat + dy / sc(), -80, 80); place();
  });
  arena.addEventListener("pointerleave", () => { hover = -1; tip.hidden = true; });
  function hoverAt(e) {
    if (!G) return; const r = arena.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    const [lo, la] = unproj(x, y), i = countryAt(G, lo, la); hover = i;
    if (i < 0) { tip.hidden = true; return; }
    const k = G.countries[i]; tip.textContent = lang() === "fa" ? k.n : k.e; tip.hidden = false;
  }
  const up = (e) => {
    const was = ptrs.size; ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = null;
    const d = drag; if (ptrs.size === 0) drag = null;
    if (e.type === "pointercancel" || !d || d.moved || was !== 1) return;
    const r = arena.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, now = performance.now();
    if (lastTap && now - lastTap.t < 320 && Math.hypot(lastTap.x - x, lastTap.y - y) < 30) { clearTimeout(tapTimer); lastTap = null; zoomAt(2.2, x, y); return; }
    lastTap = { t: now, x, y }; clearTimeout(tapTimer);
    tapTimer = setTimeout(() => {
      if (!alive) return; const [lon, lat] = unproj(x, y), i = countryAt(G, lon, lat);
      addSheet({ lon, lat, country: i >= 0 ? G.countries[i].e : "" });
    }, 280);
  };
  arena.addEventListener("pointerup", up); arena.addEventListener("pointercancel", up);
  arena.addEventListener("wheel", (e) => { e.preventDefault(); const r = arena.getBoundingClientRect(); zoomAt(e.deltaY < 0 ? 1.25 : 0.8, e.clientX - r.left, e.clientY - r.top); }, { passive: false });

  // ---------- افزودن
  function addSheet(at, kind0 = "wish") {
    let kind = kind0, emoji = kind0 === "been" ? "📍" : "🌠", pick = at ? { name: "", country: at.country || "", lat: at.lat, lon: at.lon } : null;
    const q = h("input", { type: "search", placeholder: t("map_search_ph"), autocomplete: "off" }), res = h("div", { class: "geo-results" }), name = h("input", { type: "text", maxlength: 80, placeholder: t("map_name_ph") }), note = h("input", { type: "text", maxlength: 300, placeholder: t("map_note_ph") });
    const df = dateField(S.space?.calendar || "gregorian", null), dateField_ = h("div", { class: "field", hidden: kind !== "been" }, h("label", null, t("map_when")), df.el), err = h("p", { class: "error", role: "alert" });
    const chosen = h("p", { class: "muted small" }, pick ? (pick.country ? "📍 " + pick.country : "📍 " + pick.lat.toFixed(2) + ", " + pick.lon.toFixed(2)) : t("map_pick_hint"));
    const search = async () => {
      const term = q.value.trim();
      if (term.length < 2) return;
      res.replaceChildren(h("p", { class: "muted small" }, "…"));
      const low = term.toLowerCase();
      let results = [];
      // ۱) جستجوی آنی در لیست شهرها و کشورهای داخلی نقشه
      if (G) {
        const localC = G.countries.filter((k) => k.n.includes(term) || k.e.toLowerCase().includes(low)).slice(0, 4)
          .map((k) => ({ name: lang() === "fa" ? k.n : k.e, admin: "", country: k.e, lat: k.ly, lon: k.lx }));
        const localK = G.cities.filter((ci) => ci.n.toLowerCase().includes(low)).slice(0, 5)
          .map((ci) => ({ name: ci.n, admin: "", country: ci.c || "", lat: ci.y, lon: ci.x }));
        results.push(...localK, ...localC);
      }
      // ۲) جستجو از سرور
      try {
        const sr = await api.get("/api/geo/search?q=" + encodeURIComponent(term));
        if (sr.results?.length) results = [...sr.results, ...results];
      } catch {}
      // ۳) فال‌بک مستقیم از مرورگر (Nominatim — پشتیبانی عالی از فارسی مثل تهران، شیراز، اصفهان)
      if (results.length < 2) {
        try {
          const nr = await fetch("https://nominatim.openstreetmap.org/search?format=json&limit=6&accept-language=fa,en&q=" + encodeURIComponent(term));
          if (nr.ok) {
            const arr = await nr.json();
            results.push(...arr.map((x) => ({
              name: (x.display_name || term).split(",")[0].trim(),
              admin: (x.display_name || "").split(",").slice(1, 3).join("، ").trim(),
              country: "",
              lat: parseFloat(x.lat),
              lon: parseFloat(x.lon),
            })));
          }
        } catch {}
      }
      // حذف تکراری‌ها
      const seen = new Set();
      results = results.filter((r) => { const k = r.name + Math.round(r.lat * 10); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 8);
      res.replaceChildren(...(results.length ? results.map((r) => h("button", {
        type: "button",
        onclick: () => {
          pick = { name: r.name, country: r.country || "", lat: r.lat, lon: r.lon };
          name.value = r.name;
          chosen.textContent = `📍 ${r.name}${r.country ? " · " + r.country : ""}`;
          res.replaceChildren();
        },
      }, `${r.name}${r.admin ? "، " + r.admin : ""}${r.country ? " · " + r.country : ""}`)) : [h("p", { class: "muted small" }, t("city_none"))]));
    };
    const searchBtn = h("button", { type: "button", class: "btn ghost small", onclick: search }, icon("search"), t("search"));
    const pickOnMapBtn = !at ? h("button", {
      type: "button", class: "btn ghost small",
      onclick: () => { s.close(); toast(t("map_hint")); arena.scrollIntoView({ behavior: "smooth", block: "center" }); },
    }, icon("pin"), t("map_pick_hint")) : null;
    q.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); search(); } });
    const kinds = h("div", { class: "tl-chips" }, [["wish", "map_wish_one"], ["been", "map_been_one"]].map(([k, l]) => h("button", { type: "button", class: "chip" + (k === kind ? " on" : ""), onclick: (ev) => { kind = k; emoji = k === "been" ? "📍" : "🌠"; kinds.querySelectorAll(".chip").forEach((b) => b.classList.toggle("on", b === ev.currentTarget)); dateField_.hidden = k !== "been"; } }, t(l))));
    const em = h("div", { class: "sk2-emojis" }, EMO.map((x) => h("button", { type: "button", class: "chip", onclick: (ev) => { emoji = x; em.querySelectorAll(".chip").forEach((b) => b.classList.toggle("on", b === ev.currentTarget)); } }, x)));
    const s = sheet(t("map_add"), h("form", { class: "stack", onsubmit: async (ev) => {
      ev.preventDefault(); err.textContent = ""; if (!pick) return void (err.textContent = errMsg("bad_place"));
      try { await api.post("/api/places", { name: name.value || pick.name, country: pick.country, lat: pick.lat, lon: pick.lon, kind, emoji, note: note.value, visited_on: kind === "been" ? df.value || null : null });
        s.close(); sfx.success?.(); view = { lon: pick.lon, lat: pick.lat, z: Math.max(view.z, 2.5) }; const r = arena.getBoundingClientRect(); burst(r.left + r.width / 2, r.top + r.height / 2, { n: 18, items: ["📍", "✦", "★"] }); await load(); }
      catch (x) { err.textContent = errMsg(x.code, x.data); }
    } }, h("div", { class: "field" }, h("label", null, t("map_search")), h("div", { class: "row", style: { gap: "6px" } }, h("div", { class: "grow" }, q), searchBtn)),
    res, chosen, pickOnMapBtn, h("div", { class: "field" }, h("label", null, t("map_name")), name), kinds, dateField_, em, h("div", { class: "field" }, note), err,
      h("div", { class: "actions" }, h("button", { class: "btn", type: "submit" }, t("map_pin_it")))));
  }
  function detail(p) {
    const sh = sheet(p.emoji + " " + p.name, h("div", { class: "stack" }, h("p", { class: "muted small" }, [p.country, p.kind === "been" ? t("map_been_one") + (p.visited_on ? " · " + fmtDate(p.visited_on, { dateStyle: "medium" }) : "") : t("map_wish_one"), p.who].filter(Boolean).join(" · ")),
      p.note ? h("p", null, p.note) : null,
      h("div", { class: "actions" }, p.kind === "wish" ? h("button", { class: "btn", onclick: async () => { await api.put("/api/places/" + p.id, { kind: "been", visited_on: new Date().toISOString().slice(0, 10) }); sh.close(); sfx.success?.(); const r = arena.getBoundingClientRect(); burst(r.left + r.width / 2, r.top + r.height / 2, { n: 30, items: ["🎉", "✦", "★"] }); load(); } }, icon("check"), t("map_we_went")) : null,
        p.mine ? h("button", { class: "btn ghost", onclick: () => {
          const em = h("input", { type: "text", maxlength: 4, value: p.emoji || "📍", style: { "max-inline-size": "70px" } });
          const nm = h("input", { type: "text", maxlength: 80, value: p.name });
          const nt = h("textarea", { maxlength: 500, style: { "min-block-size": "80px" } }); nt.value = p.note || "";
          const es = sheet(t("edit"), h("form", { class: "stack", onsubmit: async (ev) => { ev.preventDefault();
            try { await api.put("/api/places/" + p.id, { emoji: em.value, name: nm.value, note: nt.value }); es.close(); sh.close(); load(); } catch (x) { toast(errMsg(x.code, x.data), true); } } },
            em, nm, nt, h("button", { class: "btn", type: "submit" }, t("save"))));
        } }, icon("edit"), t("edit")) : null,
        p.mine ? h("button", { class: "btn danger", onclick: async () => { if (!(await confirmBox(t("map_del_q")))) return; await api.del("/api/places/" + p.id); sh.close(); load(); } }, icon("trash"), t("delete")) : null)));
  }
  ro.observe(arena); size(); raf = requestAnimationFrame(frame);
  await load();
  return () => { alive = false; clearTimeout(tapTimer); cancelAnimationFrame(raf); ro.disconnect(); };
}
