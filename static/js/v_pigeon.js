// نامه با کبوتر: نمای کلی پروازها، رها کردن کبوتر (انتخاب گونه + مراسم رهاسازی) و ردیاب زنده‌ی پرواز
import { h, icon, empty, sheet, toast, num, fmtDateTime } from "./ui.js";
import { t, errMsg, lang } from "./i18n.js";
import { api, S } from "./api.js";
import { sfx, vibrate } from "./sfx.js";
import { burst } from "./fx.js";
import { createFlightMap, drawPigeon, slerp, BREED_LOOK } from "./pigeon_map.js";

const BREEDS = ["classic", "swift", "veteran"];
const pname = (i) => t("pg_name_" + (i % 16));
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const colorsFor = (p) => (p.dir === "out" ? [S.user.color, S.partner?.color || "#A8C99A"] : [S.partner?.color || "#A8C99A", S.user.color]);

export function duration(sec) {
  sec = Math.max(0, Math.round(sec));
  const hh = Math.floor(sec / 3600), mm = Math.floor((sec % 3600) / 60), ss = sec % 60;
  if (hh >= 24) { const d = Math.floor(hh / 24); return [t("u_days", { n: num(d) }), hh % 24 ? t("pg_u_h", { n: num(hh % 24) }) : ""].filter(Boolean).join(t("and")); }
  if (hh) return [t("pg_u_h", { n: num(hh) }), mm ? t("pg_u_m", { n: num(mm) }) : ""].filter(Boolean).join(t("and"));
  if (mm) return t("pg_u_m", { n: num(mm) });
  return t("pg_u_s", { n: num(ss) });
}
const digits = (s) => (lang() === "fa" ? String(s).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[d]) : String(s));
const clock = (sec) => { sec = Math.max(0, Math.floor(sec)); const p = (x) => digits(String(x).padStart(2, "0")); const d = Math.floor(sec / 86400); return (d ? num(d) + (lang() === "fa" ? " روز " : "d ") : "") + [Math.floor((sec % 86400) / 3600), Math.floor((sec % 3600) / 60), sec % 60].map(p).join(":"); };
const coord = (lat, lon) => `${Math.abs(lat).toFixed(2)}°${lat >= 0 ? "N" : "S"}  ${Math.abs(lon).toFixed(2)}°${lon >= 0 ? "E" : "W"}`;
const cardinal = (deg) => t("pg_c_" + (Math.round(deg / 45) % 8));
const surviveColor = (pct) => `hsl(${clamp((pct - 45) * 2.2, 0, 125)}, 72%, 58%)`;

let timers = [], stops = [];
const later = (fn, ms) => { const id = setInterval(fn, ms); timers.push(id); return id; };
const cleanup = () => { timers.forEach(clearInterval); timers = []; stops.forEach((f) => f()); stops = []; };

export async function render(el, arg, ctx) {
  cleanup();
  if (arg === "new") await compose(el, ctx);
  else if (arg && /^\d+$/.test(arg)) await track(el, +arg, ctx);
  else await overview(el, ctx);
  return cleanup;
}

// =============================================================== نمای کلی
async function overview(el, ctx) {
  const { pigeons } = await api.get("/api/pigeons");
  const active = pigeons.filter((p) => p.status === "flying"), past = pigeons.filter((p) => p.status !== "flying");
  const mine = pigeons.filter((p) => p.dir === "out");
  const stat = (n, label, cls = "") => h("div", { class: "pg-stat " + cls }, h("b", null, num(n)), h("span", null, label));
  const hero = h("section", { class: "pg-hero panel glass rim reveal" },
    h("div", { class: "pg-hero-art", "aria-hidden": "true" }, heroPigeon()),
    h("div", { class: "pg-hero-txt" }, h("h2", { class: "glowtext" }, t("pg_title")), h("p", { class: "muted" }, t("pg_intro")),
      h("div", { class: "row wrap" }, h("a", { class: "btn lg", href: "#/pigeon/new" }, icon("send"), t("pg_send_new")), h("a", { class: "btn ghost", href: "#/letters" }, icon("mail"), t("nav_letters")))),
    h("div", { class: "pg-stats" }, stat(mine.length, t("pg_stat_sent")), stat(mine.filter((p) => p.status === "delivered").length, t("pg_stat_arrived"), "ok"), stat(mine.filter((p) => p.status === "lost").length, t("pg_stat_lost"), "bad")));
  const parts = [hero];
  if (active.length) parts.push(h("section", { class: "reveal" }, h("div", { class: "section-title" }, h("h3", null, t("pg_flying_now"), h("span", { class: "pg-live" }, t("pg_live")))), h("div", { class: "pg-cards" }, active.map(flightCard))));
  if (past.length) parts.push(h("section", { class: "reveal" }, h("div", { class: "section-title" }, h("h3", null, t("pg_history"))), h("div", { class: "list" }, past.map(historyRow))));
  const lost = mine.filter((p) => p.status === "lost");
  if (lost.length) parts.push(h("section", { class: "pg-memorial panel glass reveal" }, h("h3", null, "🕯 " + t("pg_memorial")), h("div", { class: "pg-memo-list" }, lost.map((p) => h("a", { href: "#/pigeon/" + p.id, class: "pg-memo" }, h("span", null, "🪶"), h("span", { class: "grow" }, t("pg_memorial_line", { name: pname(p.name_i), km: num(Math.round(p.flown_km)) })), h("small", { class: "muted" }, `${p.from.city} ← ${p.to.city}`))))));
  if (!pigeons.length) parts.push(empty(t("pg_none")));
  el.replaceChildren(h("div", { class: "stack pg-over" }, parts));
  // شمارش معکوس زنده‌ی کارت‌ها
  later(() => el.querySelectorAll("[data-arr]").forEach((n) => { const left = (Date.parse(n.dataset.arr) - Date.now() - (+n.dataset.skew)) / 1000; n.textContent = left > 0 ? clock(left) : t("pg_landing"); }), 1000);
  later(async () => { try { const d = await api.get("/api/pigeons"); if (d.pigeons.filter((p) => p.status === "flying").length !== active.length) { cleanup(); overview(el, ctx); } } catch {} }, 20000);
}
function heroPigeon() {
  const cv = h("canvas", { width: 260, height: 170 }); const g = cv.getContext("2d"); let raf = 0, T = 0;
  const loop = () => { T += 0.03; g.clearRect(0, 0, 260, 170); drawPigeon(g, 130, 88 + Math.sin(T) * 5, -0.35, 44, T * 6, { alt: 26, look: BREED_LOOK.classic }); raf = requestAnimationFrame(loop); };
  loop(); stops.push(() => cancelAnimationFrame(raf)); return cv;
}
function flightCard(p) {
  const skew = Date.parse(p.now) - Date.now();
  const prog = h("i", { style: { inlineSize: p.frac * 100 + "%" } });
  const dot = h("span", { class: "pg-dot", style: { insetInlineStart: p.frac * 100 + "%" } }, "🕊");
  const upd = () => { const f = clamp((Date.now() + skew - Date.parse(p.depart_at)) / (Date.parse(p.arrive_at) - Date.parse(p.depart_at)), 0, 0.999); prog.style.inlineSize = f * 100 + "%"; dot.style.insetInlineStart = f * 100 + "%"; };
  later(upd, 2000);
  return h("a", { class: "pg-card panel glass reveal", href: "#/pigeon/" + p.id, "data-tilt": "4", style: { "--a": colorsFor(p)[0], "--b": colorsFor(p)[1] } },
    h("div", { class: "row spread" }, h("span", { class: "pg-dir" }, p.dir === "out" ? t("pg_out_yours") : t("pg_in_for_you")), h("span", { class: "pg-name" }, pname(p.name_i))),
    h("div", { class: "pg-mini-route" }, h("b", null, p.from.city), h("div", { class: "pg-rail sm" }, prog, dot), h("b", null, p.to.city)),
    h("div", { class: "row spread" }, h("span", { class: "pg-count", "data-arr": p.arrive_at, "data-skew": skew, role: "timer" }, clock((Date.parse(p.arrive_at) - Date.now() - skew) / 1000)), h("span", { class: "muted small" }, `${num(Math.round(p.left_km))} ${t("pg_km")}`),
      h("span", { class: "btn small ghost" }, t("pg_track"))));
}
function historyRow(p) {
  const ok = p.status === "delivered";
  return h("a", { class: "item pg-row " + (ok ? "ok" : "bad"), href: "#/pigeon/" + p.id },
    h("span", { class: "bar", style: { "--c": ok ? "var(--ok)" : "var(--danger)" } }),
    h("div", { class: "grow" }, h("div", { class: "t" }, `${p.from.city} ← ${p.to.city}`), h("div", { class: "s" }, `${pname(p.name_i)} · ${num(Math.round(p.distance_km))} ${t("pg_km")}${p.dir === "out" && p.title ? " · " + p.title : ""}`)),
    h("span", { class: "pg-chip " + (ok ? "ok" : "bad") }, ok ? t("pg_st_delivered") : t("pg_st_lost")));
}

// =============================================================== انتخاب گونه
function breedCard(b, q, selected, onPick) {
  const cv = h("canvas", { width: 160, height: 92 }); const g = cv.getContext("2d"); let T = 0, raf = 0, hover = false;
  const loop = () => { T += hover || selected() ? 0.2 : 0.035; g.clearRect(0, 0, 160, 92); drawPigeon(g, 80, 46, -0.3, 22, T, { look: BREED_LOOK[b], alt: 12 }); raf = requestAnimationFrame(loop); };
  loop(); stops.push(() => cancelAnimationFrame(raf));
  const bar = h("i", { style: { inlineSize: q.survive_pct + "%", background: surviveColor(q.survive_pct) } });
  const card = h("button", { type: "button", class: "pg-breed", role: "radio", "aria-checked": "false", onclick: () => onPick(b), onpointerenter: () => (hover = true), onpointerleave: () => (hover = false) },
    cv, h("b", null, t("pg_breed_" + b)), h("span", { class: "muted small" }, t("pg_breed_" + b + "_d")),
    h("dl", null, h("div", null, h("dt", null, t("pg_speed")), h("dd", null, `${num(q.speed_kmh)} ${t("pg_kmh")}`)), h("div", null, h("dt", null, t("pg_time")), h("dd", null, duration(q.seconds))),
      h("div", null, h("dt", null, t("pg_survive")), h("dd", { style: { color: surviveColor(q.survive_pct) } }, num(q.survive_pct) + "٪"))), h("div", { class: "pg-bar" }, bar));
  return card;
}
function breedPicker(plan, initial, onChange) {
  let cur = initial; const cards = {};
  const wrap = h("div", { class: "pg-breeds", role: "radiogroup", "aria-label": t("pg_choose_breed") });
  const paint = () => BREEDS.forEach((b) => cards[b].setAttribute("aria-checked", String(b === cur)));
  BREEDS.forEach((b) => { cards[b] = breedCard(b, plan.breeds.find((x) => x.id === b), () => b === cur, (k) => { cur = k; sfx.pop(); vibrate(10); paint(); onChange(k); }); wrap.append(cards[b]); });
  paint(); return { el: wrap, get: () => cur };
}

// =============================================================== نوشتن و رها کردن
async function compose(el, ctx) {
  const back = h("a", { class: "btn ghost small", href: "#/letters" }, icon("back"), t("back"));
  if (!S.partner) return el.replaceChildren(h("div", { class: "stack" }, back, empty(t("pg_no_partner"))));
  let plan;
  try { plan = await api.get("/api/pigeons/plan"); }
  catch (e) {
    const need = e.code === "city_missing_me" ? "pg_need_city_me" : e.code === "city_missing_partner" ? "pg_need_city_partner" : null;
    return el.replaceChildren(h("div", { class: "stack" }, back, need ? h("div", { class: "panel glass pg-needcity" }, h("div", { class: "pg-bigicon" }, "🕊"), h("p", null, t(need)),
      e.code === "city_missing_me" ? h("a", { class: "btn", href: "#/settings/profile" }, icon("pin"), t("pg_choose_city")) : null) : empty(errMsg(e.code))));
  }
  let breed = "classic";
  const map = createFlightMap({ from: plan.from, to: plan.to, seed: 11, colors: [S.user.color, S.partner.color], breed });
  const now = Date.now(); map.set({ status: "flying", frac: 0, depart_at: new Date(now - 4e9).toISOString(), arrive_at: new Date(now + 96e9).toISOString(), now: new Date(now).toISOString(), speed_kmh: 70, events: [] });
  stops.push(() => map.destroy());
  const picker = breedPicker(plan, breed, (b) => { breed = b; map.setBreed(b); info(); });
  const eta = h("div", { class: "pg-previewline" });
  const info = () => { const q = plan.breeds.find((x) => x.id === breed); eta.replaceChildren(h("span", null, icon("pin"), `${plan.from.city} ← ${plan.to.city}`), h("span", null, `${num(Math.round(plan.distance_km))} ${t("pg_km")}`), h("span", null, icon("clock"), duration(q.seconds)), h("span", { style: { color: surviveColor(q.survive_pct) } }, t("pg_survive") + " " + num(q.survive_pct) + "٪")); };
  info();
  const title = h("input", { type: "text", maxlength: 120, required: true, placeholder: t("letter_title_ph") });
  const text = h("textarea", { required: true, maxlength: 20000, placeholder: t("letter_body_ph"), style: { "min-block-size": "220px" } });
  const err = h("p", { class: "error", role: "alert" });
  const go = h("button", { class: "btn lg pg-release", type: "submit" }, icon("send"), t("pg_release"));
  const form = h("form", { class: "stack", onsubmit: async (e) => {
    e.preventDefault(); err.textContent = ""; go.disabled = true;
    try {
      const [r] = await Promise.all([api.post("/api/pigeons", { title: title.value, body: text.value, breed }), releaseCeremony(breed)]);
      toast(t("pg_released")); ctx.go("pigeon/" + r.pigeon.id);
    } catch (ex) { err.textContent = errMsg(ex.code, ex.data); go.disabled = false; err.classList.add("shake"); setTimeout(() => err.classList.remove("shake"), 600); }
  } },
    h("div", { class: "field" }, h("label", null, t("title")), title), h("div", { class: "field" }, h("label", null, t("letter")), text),
    h("p", { class: "pg-risk" }, "⚠ ", t("pg_risk_note"), plan.weather_risk > 0.02 ? h("span", { class: "pg-wx" }, " " + t("pg_weather_note")) : null), err, go);
  el.replaceChildren(h("div", { class: "stack pg-compose" },
    h("div", { class: "row spread wrap" }, back, h("div", { class: "seg", role: "tablist" }, h("button", { role: "tab", "aria-selected": "false", onclick: () => ctx.go("letters/new") }, t("pg_mode_normal")), h("button", { role: "tab", "aria-selected": "true" }, t("pg_mode_pigeon")))),
    h("h2", null, t("pg_new_title")), h("section", { class: "pg-stage panel glass rim" }, map.el, eta),
    h("h3", null, t("pg_choose_breed")), picker.el, form));
}

// مراسم رهاسازی: کبوتر نامه به پا، بال می‌زند و از صفحه اوج می‌گیرد
function releaseCeremony(breed) {
  return new Promise((done) => {
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return setTimeout(done, 400);
    const cv = h("canvas", { class: "pg-release-cv" }), veil = h("div", { class: "pg-release-veil" }, cv, h("p", null, t("pg_releasing")));
    document.body.append(veil); const g = cv.getContext("2d"), dpr = Math.min(2, devicePixelRatio || 1);
    const W = (cv.width = innerWidth * dpr), H = (cv.height = innerHeight * dpr); g.scale(dpr, dpr); const w = W / dpr, hh = H / dpr;
    sfx.open(); vibrate([20, 30, 20]);
    const t0 = performance.now(), feathers = [];
    const frame = (now) => {
      const k = (now - t0) / 2300; g.clearRect(0, 0, w, hh);
      const lift = clamp((k - 0.28) / 0.72, 0, 1), e = lift * lift * (3 - 2 * lift);
      const x = w / 2 + e * w * 0.42, y = hh * 0.62 - e * hh * 0.62 - Math.sin(k * 9) * 3 * (1 - e), size = (Math.min(w, hh) * 0.11) * (1 - e * 0.55);
      drawPigeon(g, x, y, -0.2 - e * 0.9, size, k * 34, { look: BREED_LOOK[breed], alt: 30 * (1 - e * 0.8), alpha: 1 - clamp((k - 0.88) / 0.12, 0, 1) });
      if (k > 0.25 && feathers.length < 40 && Math.random() < 0.5) feathers.push({ x, y, vx: (Math.random() - 0.5) * 80, vy: Math.random() * 40 - 10, r: Math.random() * 6, life: 1 });
      for (const f of feathers) { f.life -= 0.012; f.x += f.vx * 0.016; f.y += f.vy * 0.016; f.vy += 0.6; f.r += 0.06; g.save(); g.globalAlpha = Math.max(0, f.life) * 0.8; g.translate(f.x, f.y); g.rotate(f.r); g.fillStyle = "#e8ecf4"; g.beginPath(); g.ellipse(0, 0, 7, 2.2, 0, 0, 6.3); g.fill(); g.restore(); }
      if (k < 1) requestAnimationFrame(frame); else { veil.classList.add("out"); setTimeout(() => { veil.remove(); done(); }, 350); }
    };
    requestAnimationFrame(frame);
  });
}

// =============================================================== ردیاب زنده
async function track(el, id, ctx) {
  let p;
  try { p = (await api.get("/api/pigeons/" + id)).pigeon; } catch (e) { return el.replaceChildren(empty(errMsg(e.code), h("a", { class: "btn ghost", href: "#/pigeon" }, t("back")))); }
  const map = createFlightMap({ from: p.from, to: p.to, seed: id * 31 + 5, colors: colorsFor(p), breed: p.breed });
  stops.push(() => map.destroy());
  const seenKey = "elysium_pg_end_" + id, wasSeen = (() => { try { return localStorage.getItem(seenKey) === "1"; } catch { return true; } })();
  map.set(p, { instant: wasSeen || p.status === "flying" ? false : Date.now() - Date.parse(p.ended_at) > 90000 });
  let skew = Date.parse(p.now) - Date.now();

  // --- عناصر
  const chip = h("span", { class: "pg-chip" }), eta = h("div", { class: "pg-bignum", role: "timer" }), etaSub = h("div", { class: "muted small" });
  const prog = h("i"), dot = h("span", { class: "pg-dot" }, "🕊"), pct = h("b", { class: "pg-pct" });
  const flown = h("b"), left = h("b"), alt = h("b"), spd = h("b"), hdg = h("b"), pos = h("b", { class: "ltr" }), air = h("b"), arrow = h("span", { class: "pg-arrow" }, icon("send"));
  const tile = (label, node, extra = "") => h("div", { class: "pg-tile " + extra }, h("span", { class: "muted small" }, label), node);
  const mood = h("p", { class: "pg-mood" }), end = h("div"), diary = h("ol", { class: "pg-diary-list" });
  const who = p.dir === "out" ? t("pg_out_yours") : t("pg_in_for_you");
  const liveBadge = h("span", { class: "pg-livebadge" }, h("i"), t("pg_live"));
  const head = h("div", { class: "pg-head" }, h("a", { class: "btn ghost small", href: "#/pigeon" }, icon("back"), t("back")),
    h("div", { class: "pg-route" }, h("span", { class: "pg-city", style: { "--c": colorsFor(p)[0] } }, p.from.city), h("span", { class: "pg-arr" }, icon("send")), h("span", { class: "pg-city", style: { "--c": colorsFor(p)[1] } }, p.to.city)),
    h("div", { class: "row" }, h("span", { class: "pg-name" }, t("pg_pigeon_name", { name: pname(p.name_i) })), chip));
  const hud = h("section", { class: "pg-hud panel glass rim" },
    h("div", { class: "pg-hud-top" }, h("div", null, h("div", { class: "muted small" }, who), eta, etaSub), h("div", { class: "pg-compass", title: t("pg_heading") }, arrow, hdg)),
    h("div", { class: "pg-rail" }, prog, dot), h("div", { class: "row spread small" }, h("span", { class: "muted" }, p.from.city), pct, h("span", { class: "muted" }, p.to.city)));
  const tiles = h("div", { class: "pg-tiles" }, tile(t("pg_flown"), h("span", null, flown, " ", t("pg_km"))), tile(t("pg_left"), h("span", null, left, " ", t("pg_km"))), tile(t("pg_speed"), h("span", null, spd, " ", t("pg_kmh"))),
    tile(t("pg_alt"), h("span", null, alt, " ", t("pg_m"))), tile(t("pg_position"), pos, "wide"), tile(t("pg_air"), air, "wide"));
  const diaryBox = h("section", { class: "panel glass pg-diary" }, h("h3", null, "📖 " + t("pg_diary")), diary);
  el.replaceChildren(h("div", { class: "stack pg-track" }, head, h("section", { class: "pg-stage panel glass rim" }, map.el, liveBadge), hud, mood, end, tiles, diaryBox));

  // --- پر کردن داده
  let known = 0, lastFetch = 0;
  const evText = (e) => t("pg_ev_" + e.k, { name: pname(p.name_i) });
  function paintDiary(announce) {
    const evs = p.events.slice().reverse();
    diary.replaceChildren(...(evs.length ? evs.map((e, i) => h("li", { class: "pg-ev" + (e.k.startsWith("die_") ? " die" : e.k === "arrive" ? " ok" : "") + (announce && i === 0 && p.events.length > known ? " new" : ""), onclick: () => map.focus(e.f) },
      h("time", { class: "muted small" }, new Intl.DateTimeFormat(undefined, { timeStyle: "short" }).format(new Date(e.at))), h("span", null, evText(e)))) : [h("li", { class: "muted" }, t("pg_diary_wait"))]));
    if (announce && p.events.length > known) { const e = p.events[p.events.length - 1]; if (!["arrive", "takeoff"].includes(e.k) && !e.k.startsWith("die_")) { toast("🕊 " + evText(e)); map.focus(e.f); } }
    known = p.events.length;
  }
  function paintEnd(live) {
    if (p.status === "flying") return end.replaceChildren();
    const ok = p.status === "delivered", mine = p.dir === "out", cause = p.die ? t("pg_ev_die_" + p.die.cause, { name: pname(p.name_i) }) : "";
    const open = p.letter_id ? h("a", { class: "btn", href: "#/letters/" + p.letter_id }, icon("mail"), mine ? t("pg_see_letter") : t("pg_open_letter")) : null;
    end.replaceChildren(ok
      ? h("section", { class: "pg-end ok panel glass rim" + (live ? " pop" : "") }, h("div", { class: "pg-bigicon" }, "🕊"), h("h2", { class: "glowtext" }, t("pg_arrived_title")), h("p", { class: "muted" }, mine ? t("pg_arrived_out") : t("pg_arrived_in")), open)
      : h("section", { class: "pg-end bad panel glass" + (live ? " pop" : "") }, h("div", { class: "pg-bigicon" }, "🪶"), h("h2", null, t("pg_lost_title")),
        h("p", { class: "muted" }, mine ? t("pg_lost_out", { cause }) : t("pg_lost_in")),
        mine ? h("p", { class: "small muted" }, t("pg_lost_at", { km: num(Math.round(p.flown_km)), total: num(Math.round(p.distance_km)) }), p.risk ? " " + t("pg_chance_was", { n: num(Math.round((1 - p.risk) * 100)) }) : "") : null,
        mine ? h("div", { class: "row wrap center", style: { "justify-content": "center" } }, h("button", { class: "btn", onclick: () => resendSheet(p, ctx) }, icon("send"), t("pg_resend")), h("a", { class: "btn ghost", href: "#/letters/edit-" + p.letter_id }, icon("edit"), t("pg_edit_first"))) : null));
  }
  function paintStatic() {
    chip.className = "pg-chip " + (p.status === "flying" ? "live" : p.status === "delivered" ? "ok" : "bad"); chip.textContent = t("pg_st_" + p.status);
    liveBadge.hidden = p.status !== "flying";
  }
  function tick() {
    const nowMs = Date.now() + skew, dep = Date.parse(p.depart_at), arr = Date.parse(p.arrive_at);
    const f = p.status === "flying" ? clamp((nowMs - dep) / (arr - dep), 0, 0.9995) : p.status === "delivered" ? 1 : p.die.frac;
    const lat = slerp(p.from, p.to, f), km = p.distance_km * f;
    prog.style.inlineSize = f * 100 + "%"; dot.style.insetInlineStart = f * 100 + "%"; dot.classList.toggle("dead", p.status === "lost"); pct.textContent = num((f * 100).toFixed(1)) + "٪";
    flown.textContent = num(Math.round(km)); left.textContent = num(Math.round(p.distance_km - km)); spd.textContent = p.status === "flying" ? num(Math.round(p.speed_kmh)) : "—";
    alt.textContent = p.status === "flying" ? num(Math.round(130 + 90 * Math.sin(f * Math.PI) + 14 * Math.sin(nowMs / 3000))) : "0";
    pos.textContent = coord(lat.lat, lat.lon); hdg.textContent = cardinal(p.pos.bearing); arrow.style.transform = `rotate(${p.pos.bearing - 45}deg)`;
    air.textContent = p.air ? `${p.air.is_day ? "☀" : "☾"} ${num(p.air.temp)}° · ${t("w_" + p.air.kind)} · ${t("pg_wind", { n: num(p.air.wind) })}` : "—";
    if (p.status === "flying") {
      const lft = (arr - nowMs) / 1000; eta.textContent = lft > 0 ? clock(lft) : t("pg_landing"); etaSub.textContent = `${t("pg_eta_at", { when: fmtDateTime(p.arrive_at) })} · ${t("pg_eta_unsure")}`;
      mood.textContent = t("pg_mood_" + (f < 0.08 ? 0 : f < 0.35 ? 1 : f < 0.65 ? 2 : f < 0.9 ? 3 : 4));
    } else {
      eta.textContent = p.status === "delivered" ? "✓" : "✕"; etaSub.textContent = fmtDateTime(p.ended_at); mood.textContent = "";
    }
  }
  paintStatic(); paintDiary(false); paintEnd(false); tick(); later(tick, 500);

  // --- هم‌گام‌سازی با سرور (کندتر وقتی دور است، تندتر نزدیک رسیدن)
  async function poll() {
    if (p.status !== "flying") return;
    const left = (Date.parse(p.arrive_at) - Date.now() - skew) / 1000;
    if (Date.now() - lastFetch < (left < 90 ? 2000 : 5000)) return;
    lastFetch = Date.now();
    try {
      const prev = p.status; p = (await api.get("/api/pigeons/" + id)).pigeon; skew = Date.parse(p.now) - Date.now();
      map.set(p); paintStatic(); paintDiary(true);
      if (prev === "flying" && p.status !== "flying") ended();
    } catch { /* بی‌صدا؛ نبض بعدی دوباره تلاش می‌کند */ }
  }
  function ended() {
    try { localStorage.setItem(seenKey, "1"); } catch {}
    paintEnd(true); paintDiary(false);
    if (p.status === "delivered") { sfx.chime(); vibrate([40, 40, 80]); setTimeout(() => burst(innerWidth / 2, innerHeight * 0.4, { n: 28, items: ["🪶", "✦", "💌"] }), 1800); }
    else { sfx.shrine(); vibrate([120]); }
  }
  later(poll, 1000);
  if (p.status !== "flying") { try { localStorage.setItem(seenKey, "1"); } catch {} }
}

// =============================================================== ارسال دوباره
async function resendSheet(p, ctx) {
  let plan; try { plan = await api.get("/api/pigeons/plan"); } catch (e) { return toast(errMsg(e.code), true); }
  const picker = breedPicker(plan, p.breed, () => {});
  const go = h("button", { class: "btn lg", onclick: async () => {
    go.disabled = true;
    try { const [r] = await Promise.all([api.post(`/api/pigeons/${p.id}/resend`, { breed: picker.get() }), releaseCeremony(picker.get())]); sh.close(); toast(t("pg_released")); ctx.go("pigeon/" + r.pigeon.id); }
    catch (e) { toast(errMsg(e.code), true); go.disabled = false; }
  } }, icon("send"), t("pg_release"));
  const sh = sheet(t("pg_resend_pick"), h("div", { class: "stack" }, picker.el, h("p", { class: "pg-risk" }, "⚠ ", t("pg_risk_note")), go));
}
