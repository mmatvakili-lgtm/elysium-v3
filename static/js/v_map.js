// نقشه‌ی مشترک: جهانِ نقطه‌چین (بدون تایل خارجی)، جاهایی که رفته‌اید ⭐ و جاهایی که دوست دارید بروید 🌠،
// خانه‌ی هر دو نفر با کمان بین‌شان، مسیر سفرها به ترتیب تاریخ. روی نقشه بزن یا شهر جست‌وجو کن؛ همراه می‌تواند «رفتیم!» را ثبت کند.
import { h, icon, iconBtn, sheet, toast, confirmBox, fmtDate, num, spinner, empty } from "./ui.js";
import { t, lang, errMsg } from "./i18n.js";
import { api, S } from "./api.js";
import { sfx } from "./sfx.js";
import { burst } from "./fx.js";
import { land, W as MW, H as MH } from "./worldmask.js";
import { slerp } from "./pigeon_map.js";
import { dateField } from "./cal.js";

const EMO = ["📍", "🏖", "🏔", "🏙", "🍝", "🏛", "🎡", "🌌", "💍", "🌲"];

export async function render(el) {
  let D = null, view = { lon: 30, lat: 25, z: 1 }, alive = true, raf = 0, drag = null, trip = true;
  const arena = h("div", { class: "map-arena", role: "application", "aria-label": t("map_aria") }), cv = h("canvas"), pins = h("div", { class: "map-pins" });
  arena.append(cv, pins);
  const stats = h("section", { class: "panel glass reveal tl-stats" }), list = h("div", { class: "stack" });
  const zoom = (k) => { view.z = Math.min(10, Math.max(1, view.z * k)); place(); };
  const tools = h("div", { class: "map-tools" }, iconBtn("plus", t("map_zoom_in"), () => zoom(1.6)), iconBtn("minus", t("map_zoom_out"), () => zoom(1 / 1.6)),
    h("button", { class: "btn ghost small", onclick: () => { view = { lon: 30, lat: 25, z: 1 }; place(); } }, t("map_reset")),
    h("button", { class: "btn ghost small", "aria-pressed": "true", onclick: (e) => { trip = !trip; e.currentTarget.setAttribute("aria-pressed", String(trip)); e.currentTarget.classList.toggle("on", trip); } }, icon("pin"), t("map_trip")));
  tools.lastChild.classList.add("on");
  const addBtn = h("button", { class: "btn", onclick: () => addSheet() }, icon("plus"), t("map_add"));
  el.replaceChildren(h("div", { class: "stack" }, h("div", { class: "row spread" }, h("p", { class: "muted small" }, t("map_intro")), addBtn), stats, tools, arena, list));
  const c = cv.getContext("2d"); let Wd = 0, Ht = 0;
  const size = () => { const r = arena.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2); Wd = r.width; Ht = r.height; cv.width = Wd * d; cv.height = Ht * d; c.setTransform(d, 0, 0, d, 0, 0); place(); };
  const ro = new ResizeObserver(size);
  // طرح استوانه‌ای: مقیاس پایه طوری که کل جهان در عرض جا شود
  const sc = () => (Wd / 360) * view.z;
  const proj = (lon, lat) => { let dx = lon - view.lon; if (dx > 180) dx -= 360; if (dx < -180) dx += 360; return [Wd / 2 + dx * sc(), Ht / 2 - (lat - view.lat) * sc()]; };
  const unproj = (x, y) => { let lon = view.lon + (x - Wd / 2) / sc(); if (lon > 180) lon -= 360; if (lon < -180) lon += 360; return [lon, view.lat - (y - Ht / 2) / sc()]; };
  const LAND = land(); let T0 = performance.now();
  function frame(now) {
    if (!alive) return; raf = requestAnimationFrame(frame); const T = (now - T0) / 1000;
    c.clearRect(0, 0, Wd, Ht);
    const r = Math.max(1.1, sc() * 1.05);
    c.fillStyle = "rgba(255,215,106,.34)";
    for (let j = 0; j < MH; j++) for (let i = 0; i < MW; i++) if (LAND[j * MW + i]) { const [x, y] = proj(-180 + (i + .5) * 2, 90 - (j + .5) * 2); if (x < -4 || y < -4 || x > Wd + 4 || y > Ht + 4) continue; c.beginPath(); c.arc(x, y, r, 0, 6.283); c.fill(); }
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
  async function load() {
    try { D = await api.get("/api/places"); } catch (e) { arena.replaceChildren(empty(errMsg(e.code, e.data))); return; }
    const stat = (v, l) => h("div", { class: "tl-stat" }, h("b", null, num(v)), h("span", null, t(l)));
    stats.replaceChildren(stat(D.been, "map_st_been"), stat(D.wish, "map_st_wish"), stat(D.countries, "map_st_countries"));
    pins.replaceChildren(...D.places.map((p) => h("button", { class: "map-pin " + p.kind, "data-lon": p.lon, "data-lat": p.lat, "aria-label": p.name, title: p.name, onclick: (e) => { e.stopPropagation(); detail(p); } }, p.emoji)));
    const row = (p) => h("a", { class: "tl-item k-" + (p.kind === "been" ? "memory" : "song"), href: "javascript:void 0", onclick: () => { view = { lon: p.lon, lat: p.lat, z: Math.max(view.z, 3) }; place(); arena.scrollIntoView({ behavior: "smooth", block: "center" }); } },
      h("span", { class: "tl-dot" }, p.emoji), h("span", { class: "tl-txt" }, h("b", null, p.name), h("small", null, [p.country, p.kind === "been" && p.visited_on ? fmtDate(p.visited_on, { dateStyle: "medium" }) : "", p.who].filter(Boolean).join(" · "))));
    const been = D.places.filter((p) => p.kind === "been"), wish = D.places.filter((p) => p.kind === "wish");
    list.replaceChildren(...(D.places.length ? [been.length ? h("section", { class: "panel glass reveal" }, h("h3", null, "⭐ " + t("map_been")), h("div", { class: "tl-items" }, been.map(row))) : null,
      wish.length ? h("section", { class: "panel glass reveal" }, h("h3", null, "🌠 " + t("map_wish")), h("div", { class: "tl-items" }, wish.map(row))) : null] : [empty(t("map_empty"))]).filter(Boolean));
    place();
  }
  // ---------- حرکت با کشیدن و کلیک برای افزودن
  arena.addEventListener("pointerdown", (e) => { if (e.target.closest(".map-pin")) return; drag = { x: e.clientX, y: e.clientY, lon: view.lon, lat: view.lat, moved: false }; arena.setPointerCapture(e.pointerId); });
  arena.addEventListener("pointermove", (e) => { if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.abs(dx) + Math.abs(dy) > 5) drag.moved = true; if (!drag.moved) return;
    view.lon = ((drag.lon - dx / sc() + 540) % 360) - 180; view.lat = Math.max(-80, Math.min(80, drag.lat + dy / sc())); place(); });
  arena.addEventListener("pointerup", (e) => { const d = drag; drag = null; if (!d || d.moved) return; const r = arena.getBoundingClientRect(), [lon, lat] = unproj(e.clientX - r.left, e.clientY - r.top); addSheet({ lon, lat }); });
  arena.addEventListener("wheel", (e) => { e.preventDefault(); zoom(e.deltaY < 0 ? 1.25 : 0.8); }, { passive: false });

  // ---------- افزودن
  function addSheet(at) {
    let kind = "wish", emoji = "🌠", pick = at ? { name: "", country: "", lat: at.lat, lon: at.lon } : null;
    const q = h("input", { type: "search", placeholder: t("map_search_ph"), autocomplete: "off" }), res = h("div", { class: "geo-results" }), name = h("input", { type: "text", maxlength: 80, placeholder: t("map_name_ph") }), note = h("input", { type: "text", maxlength: 300, placeholder: t("map_note_ph") });
    const df = dateField(S.space?.calendar || "gregorian", null), dateField_ = h("div", { class: "field", hidden: true }, h("label", null, t("map_when")), df.el), err = h("p", { class: "error", role: "alert" });
    const chosen = h("p", { class: "muted small" }, pick ? "📍 " + pick.lat.toFixed(2) + ", " + pick.lon.toFixed(2) : t("map_pick_hint"));
    const search = async () => { if (q.value.trim().length < 2) return; res.replaceChildren(h("p", { class: "muted small" }, "…"));
      const { results } = await api.get("/api/geo/search?q=" + encodeURIComponent(q.value.trim()));
      res.replaceChildren(...(results.length ? results.map((r) => h("button", { type: "button", onclick: () => { pick = { name: r.name, country: r.country || "", lat: r.lat, lon: r.lon }; name.value = r.name; chosen.textContent = `📍 ${r.name}${r.country ? " · " + r.country : ""}`; res.replaceChildren(); } }, `${r.name}${r.admin ? "، " + r.admin : ""}${r.country ? " · " + r.country : ""}`)) : [h("p", { class: "muted small" }, t("city_none"))])); };
    q.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); search(); } });
    const kinds = h("div", { class: "tl-chips" }, [["wish", "map_wish_one"], ["been", "map_been_one"]].map(([k, l]) => h("button", { type: "button", class: "chip" + (k === kind ? " on" : ""), onclick: (ev) => { kind = k; emoji = k === "been" ? "📍" : "🌠"; kinds.querySelectorAll(".chip").forEach((b) => b.classList.toggle("on", b === ev.currentTarget)); dateField_.hidden = k !== "been"; } }, t(l))));
    const em = h("div", { class: "sk2-emojis" }, EMO.map((x) => h("button", { type: "button", class: "chip", onclick: (ev) => { emoji = x; em.querySelectorAll(".chip").forEach((b) => b.classList.toggle("on", b === ev.currentTarget)); } }, x)));
    const s = sheet(t("map_add"), h("form", { class: "stack", onsubmit: async (ev) => {
      ev.preventDefault(); err.textContent = ""; if (!pick) return void (err.textContent = errMsg("bad_place"));
      try { await api.post("/api/places", { name: name.value || pick.name, country: pick.country, lat: pick.lat, lon: pick.lon, kind, emoji, note: note.value, visited_on: kind === "been" ? df.value || null : null });
        s.close(); sfx.success?.(); view = { lon: pick.lon, lat: pick.lat, z: Math.max(view.z, 2.5) }; const r = arena.getBoundingClientRect(); burst(r.left + r.width / 2, r.top + r.height / 2, { n: 18, items: ["📍", "✦", "★"] }); await load(); }
      catch (x) { err.textContent = errMsg(x.code, x.data); }
    } }, h("div", { class: "field" }, h("label", null, t("map_search")), q), res, chosen, h("div", { class: "field" }, h("label", null, t("map_name")), name), kinds, dateField_, em, h("div", { class: "field" }, note), err,
      h("div", { class: "actions" }, h("button", { class: "btn", type: "submit" }, t("map_pin_it")))));
  }
  function detail(p) {
    const sh = sheet(p.emoji + " " + p.name, h("div", { class: "stack" }, h("p", { class: "muted small" }, [p.country, p.kind === "been" ? t("map_been_one") + (p.visited_on ? " · " + fmtDate(p.visited_on, { dateStyle: "medium" }) : "") : t("map_wish_one"), p.who].filter(Boolean).join(" · ")),
      p.note ? h("p", null, p.note) : null,
      h("div", { class: "actions" }, p.kind === "wish" ? h("button", { class: "btn", onclick: async () => { await api.put("/api/places/" + p.id, { kind: "been", visited_on: new Date().toISOString().slice(0, 10) }); sh.close(); sfx.success?.(); const r = arena.getBoundingClientRect(); burst(r.left + r.width / 2, r.top + r.height / 2, { n: 30, items: ["🎉", "✦", "★"] }); load(); } }, icon("check"), t("map_we_went")) : null,
        p.mine ? h("button", { class: "btn danger", onclick: async () => { if (!(await confirmBox(t("map_del_q")))) return; await api.del("/api/places/" + p.id); sh.close(); load(); } }, icon("trash"), t("delete")) : null)));
  }
  ro.observe(arena); size(); raf = requestAnimationFrame(frame);
  await load();
  return () => { alive = false; cancelAnimationFrame(raf); ro.disconnect(); };
}
