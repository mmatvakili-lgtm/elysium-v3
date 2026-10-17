// صفحه‌ی معرفی (لندینگ): برای بازدیدکننده‌ی بدون حساب. قهرمان صفحه: نقشه‌ی نقطه‌ای جهان با مسیر یک نامه‌ی در پرواز بین دو نفر.
import { h } from "./ui.js";
import { t, lang, setLang } from "./i18n.js";
import { land, W as MW, H as MH } from "./worldmask.js";
import { slerp } from "./pigeon_map.js";

const NS = "http://www.w3.org/2000/svg";
const svg = (html, cls, vb = "0 0 100 100") => { const s = document.createElementNS(NS, "svg"); s.setAttribute("viewBox", vb); s.setAttribute("class", cls || ""); s.setAttribute("aria-hidden", "true"); s.innerHTML = html; return s; };
const A = { lat: 35.7, lon: 51.4 }, B = { lat: 52.5, lon: 13.4 };      // دو شهر نمونه
let stop = null;
export const stopLanding = () => { stop?.(); stop = null; };

function heroMap(cv, setClock) {
  const c = cv.getContext("2d"), LAND = land(), reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let Wd = 0, Ht = 0, dpr = 1, raf = 0, t0 = performance.now(), mx = 0, my = 0;
  const rgb = (v, d) => (getComputedStyle(document.documentElement).getPropertyValue(v).trim() || d);
  const fit = () => { dpr = Math.min(2, devicePixelRatio || 1); Wd = cv.clientWidth; Ht = cv.clientHeight; cv.width = Wd * dpr; cv.height = Ht * dpr; c.setTransform(dpr, 0, 0, dpr, 0, 0); };
  const scale = () => Math.max(Wd / 150, Ht / 95, 3.2);                 // پیکسل بر درجه
  const proj = (lon, lat) => { const sc = scale(), cx = (A.lon + B.lon) / 2 - 8, cy = (A.lat + B.lat) / 2 + 2; const wide = matchMedia("(min-width:900px)").matches; return [Wd * (wide ? (document.documentElement.dir === "rtl" ? .3 : .7) : .5) + (lon - cx) * sc + mx * 6, Ht * (wide ? .5 : .27) - (lat - cy) * sc + my * 4]; };
  function frame(now) {
    const T = (now - t0) / 1000, acc = rgb("--accent-rgb", "249,123,34"), grn = rgb("--green-rgb", "124,144,112");
    c.clearRect(0, 0, Wd, Ht);
    const sc = scale(), step = Math.max(2, Math.round(sc * 2)), r = Math.max(.9, sc * .42);
    c.fillStyle = "rgba(254,232,176,.17)";
    for (let j = 0; j < MH; j++) for (let i = 0; i < MW; i++) if (LAND[j * MW + i]) { const [x, y] = proj(i * 2 - 179, 89 - j * 2); if (x > -4 && x < Wd + 4 && y > -4 && y < Ht + 4) { c.beginPath(); c.arc(x, y, r, 0, 6.283); c.fill(); } }
    // مسیر نامه: در ۲٫۶ ثانیه‌ی اول کشیده می‌شود
    const draw = reduce ? 1 : Math.min(1, T / 2.6), ease = 1 - (1 - draw) ** 3;
    c.lineWidth = 1.6; c.strokeStyle = `rgba(${acc},.75)`; c.setLineDash([2, 6]); c.beginPath();
    let prev = null; for (let k = 0; k <= 60 * ease; k++) { const p = slerp(A, B, k / 60), [x, y] = proj(p.lon, p.lat) ; const lift = Math.sin(Math.PI * k / 60) * sc * 9; if (!prev) c.moveTo(x, y - lift); else c.lineTo(x, y - lift); prev = [x, y - lift]; }
    c.stroke(); c.setLineDash([]);
    // دو نفر
    for (const [p, col, ph] of [[A, acc, 0], [B, grn, 1.7]]) {
      const [x, y] = proj(p.lon, p.lat), pulse = reduce ? .5 : (Math.sin(T * 1.6 + ph) + 1) / 2;
      const g = c.createRadialGradient(x, y, 0, x, y, sc * (5 + pulse * 3)); g.addColorStop(0, `rgba(${col},.55)`); g.addColorStop(1, `rgba(${col},0)`);
      c.fillStyle = g; c.beginPath(); c.arc(x, y, sc * 8, 0, 6.283); c.fill();
      c.fillStyle = `rgb(${col})`; c.beginPath(); c.arc(x, y, Math.max(3.5, sc * .9), 0, 6.283); c.fill();
    }
    // نامه‌ی در پرواز
    if (draw >= 1) {
      const loop = 14, f = reduce ? .42 : ((T - 2.6) % loop) / loop, p = slerp(A, B, f), [x, y0] = proj(p.lon, p.lat), y = y0 - Math.sin(Math.PI * f) * sc * 9;
      const q = slerp(A, B, Math.min(1, f + .01)), [x2, y2] = proj(q.lon, q.lat), ang = Math.atan2((y2 - Math.sin(Math.PI * Math.min(1, f + .01)) * sc * 9) - y, x2 - x);
      c.save(); c.translate(x, y); c.rotate(ang); c.fillStyle = "#FEE8B0"; c.shadowColor = `rgba(${acc},.9)`; c.shadowBlur = 14;
      c.beginPath(); c.moveTo(9, 0); c.lineTo(-7, -6); c.lineTo(-3, 0); c.lineTo(-7, 6); c.closePath(); c.fill(); c.restore();
      setClock(Math.max(1, Math.round((1 - f) * 221)));
    }
    if (!reduce) raf = requestAnimationFrame(frame);
  }
  fit(); const ro = new ResizeObserver(() => { fit(); if (reduce) frame(performance.now()); }); ro.observe(cv);
  const mv = (e) => { mx = (e.clientX / innerWidth - .5) * 2; my = (e.clientY / innerHeight - .5) * 2; };
  if (!reduce) addEventListener("pointermove", mv, { passive: true });
  raf = requestAnimationFrame(frame);
  return () => { cancelAnimationFrame(raf); ro.disconnect(); removeEventListener("pointermove", mv); };
}

function skyCanvas(cv) {
  const c = cv.getContext("2d"), reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let Wd, Ht, stars = [], raf = 0;
  const fit = () => { const d = Math.min(2, devicePixelRatio || 1); Wd = cv.clientWidth; Ht = cv.clientHeight; cv.width = Wd * d; cv.height = Ht * d; c.setTransform(d, 0, 0, d, 0, 0);
    stars = Array.from({ length: Math.round(Wd * Ht / 5500) }, (_, i) => ({ x: Math.random() * Wd, y: Math.random() * Ht, r: Math.random() * 1.4 + .3, p: Math.random() * 6.28, hot: i % 23 === 0 })); };
  const frame = (now) => {
    c.clearRect(0, 0, Wd, Ht);
    const hot = stars.filter((s) => s.hot).sort((a, b) => a.x - b.x); c.strokeStyle = "rgba(254,232,176,.22)"; c.lineWidth = 1; c.beginPath(); hot.forEach((s, i) => { const q = hot[i - 1]; if (q && Math.hypot(s.x - q.x, s.y - q.y) < 280) { c.moveTo(q.x, q.y); c.lineTo(s.x, s.y); } }); c.stroke();
    for (const s of stars) { const a = reduce ? .8 : .45 + .55 * Math.sin(now / 900 + s.p) ** 2; c.fillStyle = s.hot ? `rgba(249,123,34,${a})` : `rgba(254,232,176,${a * .8})`; c.beginPath(); c.arc(s.x, s.y, s.hot ? s.r + 1.6 : s.r, 0, 6.283); c.fill(); }
    if (!reduce) raf = requestAnimationFrame(frame);
  };
  fit(); const ro = new ResizeObserver(() => { fit(); if (reduce) frame(0); }); ro.observe(cv); raf = requestAnimationFrame(frame);
  return () => { cancelAnimationFrame(raf); ro.disconnect(); };
}

const miniLetter = () => svg('<rect x="8" y="22" width="84" height="58" rx="8" fill="rgba(254,232,176,.08)" stroke="rgba(254,232,176,.4)"/><path d="M10 26l40 30 40-30" fill="none" stroke="rgba(254,232,176,.5)" stroke-width="2"/><circle cx="76" cy="66" r="13" fill="#15111f" stroke="var(--accent)" stroke-width="2"/><rect x="70" y="64" width="12" height="9" rx="2" fill="var(--accent)"/><path d="M72 64v-3a4 4 0 018 0v3" fill="none" stroke="var(--accent)" stroke-width="2"/>', "ld-mini", "0 0 100 100");
const miniPigeon = () => svg('<path d="M8 74Q50 -6 92 40" fill="none" stroke="var(--accent)" stroke-width="2" stroke-dasharray="3 5"/><circle cx="8" cy="74" r="5" fill="var(--accent)"/><circle cx="92" cy="40" r="5" fill="var(--leaf)"/><path d="M58 22l12-3-6 9z" fill="#FEE8B0"/>', "ld-mini");
const miniVault = () => svg('<circle cx="50" cy="50" r="38" fill="rgba(254,232,176,.06)" stroke="rgba(254,232,176,.35)" stroke-width="2"/><circle cx="50" cy="50" r="24" fill="none" stroke="var(--accent)" stroke-width="3" stroke-dasharray="2 6" stroke-linecap="round"/><circle cx="50" cy="50" r="6" fill="var(--accent)"/><path d="M50 50L66 34" stroke="var(--accent)" stroke-width="3" stroke-linecap="round"/>', "ld-mini");
const miniSky = () => svg('<g stroke="rgba(254,232,176,.4)" stroke-width="1.2" fill="none"><path d="M14 80L34 52 52 64 70 30 86 44"/></g><g fill="#FEE8B0"><circle cx="14" cy="80" r="3"/><circle cx="34" cy="52" r="3.5"/><circle cx="52" cy="64" r="2.5"/><circle cx="86" cy="44" r="3"/></g><circle cx="70" cy="30" r="5" fill="var(--accent)"/><circle cx="26" cy="22" r="1.5" fill="#FEE8B0"/><circle cx="80" cy="82" r="1.5" fill="#FEE8B0"/><circle cx="56" cy="14" r="1.2" fill="#FEE8B0"/>', "ld-mini ld-mini-tall", "0 0 100 100");
const miniTimeline = () => svg('<path d="M12 50h76" stroke="rgba(254,232,176,.3)" stroke-width="2"/><g fill="var(--accent)"><circle cx="14" cy="50" r="5"/><circle cx="40" cy="50" r="4"/><circle cx="66" cy="50" r="4"/></g><circle cx="88" cy="50" r="5" fill="none" stroke="var(--leaf)" stroke-width="2"/><path d="M40 50V30M66 50v20" stroke="rgba(254,232,176,.35)" stroke-width="1.5"/><rect x="30" y="18" width="20" height="12" rx="3" fill="rgba(254,232,176,.12)"/><rect x="56" y="70" width="20" height="12" rx="3" fill="rgba(254,232,176,.12)"/>', "ld-mini");
const miniRing = () => svg('<circle cx="50" cy="50" r="34" fill="none" stroke="rgba(254,232,176,.14)" stroke-width="9"/><circle cx="50" cy="50" r="34" fill="none" stroke="var(--accent)" stroke-width="9" stroke-linecap="round" stroke-dasharray="128 214" transform="rotate(-90 50 50)"/><text x="50" y="57" text-anchor="middle" fill="#FEE8B0" font-size="22" font-weight="700">3/5</text>', "ld-mini");

export function renderLanding(root, { onEnter }) {
  stopLanding();
  const fa = lang() === "fa";
  const clock = h("b", null, ""), setClock = (m) => { clock.textContent = t("ld_clock", { h: Math.floor(m / 60), m: String(m % 60).padStart(2, "0") }); };
  const heroCv = h("canvas", { class: "ld-map", "aria-hidden": "true" }), skyCv = h("canvas", { class: "ld-skycv", "aria-hidden": "true" });
  const cta = (mode, cls = "") => h("button", { class: "btn ld-btn " + cls, onclick: () => onEnter(mode) }, mode === "register" ? t("ld_cta") : t("login"));
  const tile = (cls, vis, title, text, extra) => h("article", { class: "ld-tile " + cls }, vis, h("div", { class: "ld-tt" }, h("h3", null, title), h("p", null, text), extra || null));
  const msg = (who, text) => h("div", { class: "ld-msg " + who }, text);
  const fact = (a, b) => h("div", { class: "ld-fact" }, h("h3", null, a), h("p", null, b));

  const page = h("div", { class: "ld", dir: fa ? "rtl" : "ltr" },
    h("header", { class: "ld-top" }, h("a", { class: "ld-logo", href: "#/welcome", "aria-label": "Elysium" }, svg('<circle cx="9" cy="20" r="4.5" fill="#FF8A7A"/><circle cx="23" cy="12" r="4.5" fill="#7C9070"/><path d="M9 20L23 12" stroke="#FEE8B0" stroke-width="1.6"/>', "", "0 0 32 32"), h("span", null, "Elysium")),
      h("div", { class: "ld-top-actions" }, h("button", { class: "btn ghost small", onclick: () => { setLang(fa ? "en" : "fa"); renderLanding(root, { onEnter }); } }, fa ? "English" : "فارسی"), cta("login", "ghost small"))),
    h("section", { class: "ld-hero" }, heroCv,
      h("div", { class: "ld-hero-t" }, h("h1", null, t("ld_h1")), h("p", { class: "ld-sub" }, t("ld_sub")), h("div", { class: "ld-cta" }, cta("register"), cta("login", "ghost"))),
      h("div", { class: "ld-flight", role: "status" }, h("span", { class: "ld-dot" }), h("span", null, t("ld_flight")), clock)),
    h("section", { class: "ld-sec" }, h("h2", null, t("ld_h2")), h("p", { class: "ld-lead" }, t("ld_lead")),
      h("div", { class: "ld-bento" },
        tile("a", miniLetter(), t("ld_t_letters"), t("ld_d_letters")),
        tile("d", miniSky(), t("ld_t_sky"), t("ld_d_sky")),
        tile("b", miniPigeon(), t("ld_t_pigeon"), t("ld_d_pigeon")),
        tile("c", miniVault(), t("ld_t_vault"), t("ld_d_vault")),
        tile("e", miniTimeline(), t("ld_t_time"), t("ld_d_time")),
        tile("f", miniRing(), t("ld_t_missions"), t("ld_d_missions")))),
    h("section", { class: "ld-sec ld-bot" },
      h("div", { class: "ld-bot-t" }, h("h2", null, t("ld_bot_h")), h("p", { class: "ld-lead" }, t("ld_bot_p"))),
      h("div", { class: "ld-chat", "aria-label": "Telegram" }, msg("me", "/duo"), msg("bot", t("ld_chat_q")), msg("me", t("ld_chat_a")), msg("me", "/dream " + t("ld_chat_dream")), msg("bot", "🌠 " + t("ld_chat_ok")))),
    h("section", { class: "ld-sec ld-priv" }, h("h2", null, t("ld_p_h")),
      h("div", { class: "ld-facts" }, fact(t("ld_f1"), t("ld_f1d")), fact(t("ld_f2"), t("ld_f2d")), fact(t("ld_f3"), t("ld_f3d")), fact(t("ld_f4"), t("ld_f4d")))),
    h("section", { class: "ld-final" }, skyCv, h("div", { class: "ld-final-t" }, h("h2", null, t("ld_end")), h("p", { class: "ld-lead" }, t("ld_end_p")), h("div", { class: "ld-cta" }, cta("register"), cta("login", "ghost")))),
    h("footer", { class: "ld-foot" }, h("span", null, t("ld_foot"))));
  root.replaceChildren(page);
  window.scrollTo(0, 0);
  const s1 = heroMap(heroCv, setClock), s2 = skyCanvas(skyCv);
  stop = () => { s1(); s2(); };
}
