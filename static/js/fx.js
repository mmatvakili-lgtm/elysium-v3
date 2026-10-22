// موتور افکت‌های بصری: ستاره‌های زنده، نور پویا، تیلت سه‌بعدی، ریپل، نمایش تدریجی، انفجار ذرات، صحنه‌های آب‌وهوا
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const coarse = matchMedia("(pointer: coarse)").matches;
const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const rgbOf = (n, d) => (css(n) || d).split(",").map((x) => parseInt(x, 10));
let palette = { a: [249, 123, 34], g: [124, 144, 112], t: [254, 232, 176] };
export function refreshPalette() { paintNebula(); palette = { a: rgbOf("--accent-rgb", "249,123,34"), g: rgbOf("--green-rgb", "124,144,112"), t: [254, 232, 176] }; }
const P = { x: 0, y: 0, active: false, last: 0 };
// ---- حالت کارایی: auto (تشخیص دستگاه ضعیف) | full | lite
export const perfPref = () => { try { return localStorage.getItem("elysium_perf") || "auto"; } catch { return "auto"; } };
export function isLite() {
  const p = perfPref(); if (p !== "auto") return p === "lite";
  const c = navigator.connection || {};
  return (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4 || !!c.saveData;
}
export function applyPerf() { document.documentElement.classList.toggle("lite", isLite()); dispatchEvent(new Event("resize")); }

// ---------------------------------------------------------------- ستاره‌ها
function starfield(canvas) {
  const c = canvas.getContext("2d"); let W = 0, H = 0, dpr = 1, stars = [], shoots = [], raf = 0, nextShoot = 3000;
  const resize = () => {
    dpr = Math.min(devicePixelRatio || 1, 1.5); W = innerWidth; H = innerHeight; canvas.width = W * dpr; canvas.height = H * dpr; c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.round(Math.min(isLite() ? 70 : 170, (W * H) / (coarse || isLite() ? 11000 : 8000)));
    stars = Array.from({ length: n }, () => ({ x: Math.random() * W, y: Math.random() * H, z: 0.25 + Math.random() * 0.75, r: 0.4 + Math.random() * 1.4, p: Math.random() * 6.28, s: 0.6 + Math.random() * 1.8, k: Math.random() }));
  };
  const col = (k) => (k < 0.62 ? palette.t : k < 0.85 ? palette.a : palette.g);
  let last = 0;
  const frame = (t) => {
    raf = requestAnimationFrame(frame);
    if (document.hidden || t - last < (coarse ? 33 : 16)) return;
    const dt = t - last; last = t; c.clearRect(0, 0, W, H);
    const ox = (P.x - W / 2) / W, oy = (P.y - H / 2) / H;
    for (const s of stars) {
      const a = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(t / 1000 * s.s + s.p)), [r, g, b] = col(s.k);
      const x = (s.x - ox * 26 * s.z + W) % W, y = (s.y - oy * 20 * s.z + H) % H;
      c.fillStyle = `rgba(${r},${g},${b},${a * (0.35 + s.z * 0.65)})`; c.beginPath(); c.arc(x, y, s.r * s.z * 1.3, 0, 6.283); c.fill();
      if (s.r > 1.5 && s.z > 0.8) { c.fillStyle = `rgba(${r},${g},${b},${a * 0.12})`; c.beginPath(); c.arc(x, y, s.r * 5, 0, 6.283); c.fill(); }
    }
    nextShoot -= dt;
    if (nextShoot <= 0 && !reduce && !isLite()) { nextShoot = 5000 + Math.random() * 9000; const [r, g, b] = col(Math.random()); shoots.push({ x: Math.random() * W, y: Math.random() * H * 0.5, vx: 9 + Math.random() * 6, vy: 4 + Math.random() * 3, l: 1, c: `${r},${g},${b}` }); }
    shoots = shoots.filter((s) => s.l > 0);
    for (const s of shoots) { s.x += s.vx; s.y += s.vy; s.l -= 0.018; const gr = c.createLinearGradient(s.x, s.y, s.x - s.vx * 9, s.y - s.vy * 9); gr.addColorStop(0, `rgba(${s.c},${s.l})`); gr.addColorStop(1, `rgba(${s.c},0)`); c.strokeStyle = gr; c.lineWidth = 1.6; c.beginPath(); c.moveTo(s.x, s.y); c.lineTo(s.x - s.vx * 9, s.y - s.vy * 9); c.stroke(); }
  };
  resize(); addEventListener("resize", resize);
  if (reduce) { frame(1); cancelAnimationFrame(raf); } else raf = requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- نور پویا + تیلت + ریپل
function lighting() {
  const root = document.documentElement.style; let pend = false;
  const move = (e) => {
    P.x = e.clientX; P.y = e.clientY; P.last = performance.now(); P.active = true;
    if (!pend) { pend = true; requestAnimationFrame(() => { pend = false; root.setProperty("--mx", P.x + "px"); root.setProperty("--my", P.y + "px"); }); }
    const el = e.target.closest?.(".glass,.panel,.keep");
    if (el) { const r = el.getBoundingClientRect(); el.style.setProperty("--lx", ((e.clientX - r.left) / r.width) * 100 + "%"); el.style.setProperty("--ly", ((e.clientY - r.top) / r.height) * 100 + "%"); }
    const t = e.target.closest?.("[data-tilt]");
    if (t && !coarse && !reduce) { const r = t.getBoundingClientRect(), px = (e.clientX - r.left) / r.width - 0.5, py = (e.clientY - r.top) / r.height - 0.5, m = +t.dataset.tilt || 8;
      t.classList.add("tilting"); t.style.transform = `perspective(900px) rotateX(${(-py * m).toFixed(2)}deg) rotateY(${(px * m).toFixed(2)}deg) translateZ(6px)`; }
  };
  addEventListener("pointermove", move, { passive: true });
  addEventListener("pointerdown", (e) => {
    move(e);
    const b = e.target.closest?.(".btn,.seg button,.filters button");
    if (b && !reduce) { const r = b.getBoundingClientRect(), s = Math.max(r.width, r.height) * 2, sp = document.createElement("span"); sp.className = "fx-ripple"; sp.style.cssText = `width:${s}px;height:${s}px;left:${e.clientX - r.left - s / 2}px;top:${e.clientY - r.top - s / 2}px`; if (getComputedStyle(b).position === "static") b.style.position = "relative"; b.append(sp); setTimeout(() => sp.remove(), 750); }
  }, { passive: true });
  addEventListener("pointerout", (e) => { const t = e.target.closest?.("[data-tilt]"); if (t && !t.contains(e.relatedTarget)) { t.classList.remove("tilting"); t.style.transform = ""; } }, { passive: true });
  if (coarse && !reduce) {                       // لمسی: نور آرام به‌صورت خودکار می‌چرخد
    let a = 0; setInterval(() => { if (document.hidden || performance.now() - P.last < 5000) return; a += 0.02; P.x = innerWidth * (0.5 + 0.35 * Math.cos(a)); P.y = innerHeight * (0.35 + 0.2 * Math.sin(a * 1.3)); root.setProperty("--mx", P.x + "px"); root.setProperty("--my", P.y + "px"); }, 60);
  }
}

// ---------------------------------------------------------------- نمایش تدریجی
let io = null;
export function reveal(root = document) {
  const els = [...root.querySelectorAll(".reveal:not(.in)")];
  if (!els.length) return;
  if (reduce || !("IntersectionObserver" in window)) return els.forEach((e) => e.classList.add("in"));
  io ||= new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: 0.12 });
  els.forEach((e, i) => { e.style.setProperty("--d", i % 8); io.observe(e); });
}

// ---------------------------------------------------------------- انفجار ذرات
export function burst(x, y, { n = 24, items = ["❤", "✦", "✧", "★", "💫"], colors = null, spread = 220 } = {}) {
  if (reduce) return;
  const cols = colors || [`rgb(${palette.a})`, "#FFD76A", `rgb(${palette.g})`, "#fff3d4", "#ff6b81"];
  for (let i = 0; i < n; i++) {
    const p = document.createElement("span"); p.className = "fx-particle"; p.textContent = items[i % items.length]; p.style.left = x + "px"; p.style.top = y + "px"; p.style.color = cols[i % cols.length]; p.style.fontSize = 14 + Math.random() * 20 + "px";
    document.body.append(p); const a = Math.random() * 6.283, d = (0.4 + Math.random() * 0.6) * spread;
    const an = p.animate([{ transform: "translate(-50%,-50%) scale(.2)", opacity: 1 }, { transform: `translate(calc(-50% + ${Math.cos(a) * d}px), calc(-50% + ${Math.sin(a) * d - 60}px)) scale(1.2) rotate(${(Math.random() - 0.5) * 360}deg)`, opacity: 1, offset: 0.55 }, { transform: `translate(calc(-50% + ${Math.cos(a) * d * 1.25}px), calc(-50% + ${Math.sin(a) * d + 90}px)) scale(.4)`, opacity: 0 }], { duration: 1300 + Math.random() * 900, easing: "cubic-bezier(.2,.7,.3,1)" });
    an.onfinish = () => p.remove();
  }
}
export function starRain(ms = 4200) {
  if (reduce) return; const end = Date.now() + ms;
  const t = setInterval(() => {
    if (Date.now() > end) return clearInterval(t);
    const p = document.createElement("span"); p.className = "fx-particle"; p.textContent = ["✦", "✧", "★", "✨"][Math.floor(Math.random() * 4)]; p.style.left = Math.random() * 100 + "vw"; p.style.top = "-5vh"; p.style.color = ["#FFD700", "#FFE27A", "#fff3d4"][Math.floor(Math.random() * 3)]; document.body.append(p);
    p.animate([{ transform: "translateY(0) rotate(0)", opacity: 1 }, { transform: `translateY(112vh) rotate(${Math.random() * 540}deg)`, opacity: 0.2 }], { duration: 2400 + Math.random() * 1800, easing: "ease-in" }).onfinish = () => p.remove();
  }, 70);
}

// ---------------------------------------------------------------- آب‌وهوا
const SKY = {
  clear_day: ["#2f7fd1", "#8fd0ff"], clear_night: ["#05071a", "#1c2658"], cloud_day: ["#566c84", "#a4b4c6"], cloud_night: ["#0d1220", "#2a3248"],
  rain: ["#1c2735", "#4a5d73"], drizzle: ["#2b3a4b", "#6a7f94"], storm: ["#0e1118", "#2b3140"], snow: ["#6d7f95", "#dbe6f2"], fog: ["#6b7480", "#b4bcc6"],
};
export function weatherScene(canvas, kind = "clear", isDay = true) {
  const c = canvas.getContext("2d"); let W = 0, H = 0, raf = 0, parts = [], clouds = [], flash = 0, alive = true;
  const key = kind === "clear" || kind === "cloud" ? `${kind}_${isDay ? "day" : "night"}` : kind;
  const [c1, c2] = SKY[key] || SKY.clear_day;
  const size = () => { const r = canvas.getBoundingClientRect(); const d = Math.min(devicePixelRatio || 1, 1.5); W = r.width; H = r.height; canvas.width = W * d; canvas.height = H * d; c.setTransform(d, 0, 0, d, 0, 0);
    const wet = ["rain", "drizzle", "storm"].includes(kind), n = kind === "snow" ? 60 : wet ? (kind === "drizzle" ? 40 : 90) : kind === "clear" && !isDay ? 50 : 0;
    parts = Array.from({ length: n }, () => ({ x: Math.random() * W, y: Math.random() * H, v: kind === "snow" ? 0.4 + Math.random() : 5 + Math.random() * 6, r: Math.random() * 1.5 + 0.5, p: Math.random() * 6 }));
    clouds = Array.from({ length: kind === "clear" ? 2 : 6 }, (_, i) => ({ x: Math.random() * W, y: H * (0.1 + Math.random() * 0.4), s: 0.6 + Math.random() * 0.9, v: 0.1 + Math.random() * 0.25 })); };
  const cloud = (x, y, s, a) => { c.fillStyle = `rgba(255,255,255,${a})`; for (const [dx, dy, r] of [[0, 0, 22], [24, -8, 28], [52, 0, 22], [26, 8, 20]]) { c.beginPath(); c.arc(x + dx * s, y + dy * s, r * s, 0, 6.283); c.fill(); } };
  const frame = (t) => {
    if (!alive) return; raf = requestAnimationFrame(frame); if (document.hidden) return;
    const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, c1); g.addColorStop(1, c2); c.fillStyle = g; c.fillRect(0, 0, W, H);
    if (kind === "clear" || kind === "cloud") {                 // خورشید یا ماه
      const x = W * 0.78, y = H * 0.3, glow = c.createRadialGradient(x, y, 0, x, y, H * 0.6);
      glow.addColorStop(0, isDay ? "rgba(255,230,150,.9)" : "rgba(190,210,255,.5)"); glow.addColorStop(1, "rgba(255,255,255,0)"); c.fillStyle = glow; c.fillRect(0, 0, W, H);
      c.fillStyle = isDay ? "#fff3b0" : "#e8eeff"; c.beginPath(); c.arc(x, y, H * 0.1, 0, 6.283); c.fill();
      if (!isDay) { c.fillStyle = c1; c.beginPath(); c.arc(x + H * 0.04, y - H * 0.02, H * 0.09, 0, 6.283); c.fill(); }
    }
    if (kind === "fog") { c.fillStyle = "rgba(255,255,255,.12)"; for (let i = 0; i < 4; i++) c.fillRect(0, H * (0.15 + i * 0.22) + Math.sin(t / 2000 + i) * 8, W, H * 0.12); }
    for (const k of clouds) { k.x += k.v; if (k.x > W + 80) k.x = -120; cloud(k.x, k.y, k.s, kind === "storm" ? 0.28 : kind === "clear" ? 0.5 : 0.4); }
    if (kind === "snow") for (const p of parts) { p.y += p.v; p.x += Math.sin(t / 700 + p.p) * 0.4; if (p.y > H) { p.y = -4; p.x = Math.random() * W; } c.fillStyle = "rgba(255,255,255,.9)"; c.beginPath(); c.arc(p.x, p.y, p.r + 0.6, 0, 6.283); c.fill(); }
    else if (["rain", "drizzle", "storm"].includes(kind)) { c.strokeStyle = "rgba(190,215,255,.55)"; c.lineWidth = 1; c.beginPath(); for (const p of parts) { p.y += p.v; p.x -= 1.2; if (p.y > H) { p.y = -10; p.x = Math.random() * W; } c.moveTo(p.x, p.y); c.lineTo(p.x - 1.5, p.y + 9 + p.v); } c.stroke(); }
    else if (kind === "clear" && !isDay) for (const p of parts) { c.fillStyle = `rgba(255,255,255,${0.3 + 0.7 * Math.abs(Math.sin(t / 900 + p.p))})`; c.fillRect(p.x, p.y * 0.7, p.r, p.r); }
    if (kind === "storm") { if (Math.random() < 0.004) flash = 1; if (flash > 0) { c.fillStyle = `rgba(255,255,255,${flash * 0.5})`; c.fillRect(0, 0, W, H); flash -= 0.06; } }
  };
  size(); const ro = new ResizeObserver(size); ro.observe(canvas);
  if (reduce) { frame(0); alive = false; } else raf = requestAnimationFrame(frame);
  return () => { alive = false; cancelAnimationFrame(raf); ro.disconnect(); };
}
let rainStop = null;
export function rainOverlay(kind) {                               // مثل «rain-effect» نسخه‌ی قبلی: باران روی کل صفحه
  rainStop?.(); rainStop = null; document.querySelector(".rain-overlay")?.remove();
  if (!kind || reduce || !["rain", "storm", "drizzle"].includes(kind)) return;
  const cv = document.createElement("canvas"); cv.className = "rain-overlay"; document.body.append(cv);
  const c = cv.getContext("2d"); let W = (cv.width = innerWidth), H = (cv.height = innerHeight), alive = true;
  const drops = Array.from({ length: kind === "drizzle" ? 70 : 150 }, () => ({ x: Math.random() * W, y: Math.random() * H, v: 9 + Math.random() * 10 }));
  const f = () => { if (!alive) return; requestAnimationFrame(f); if (document.hidden) return; c.clearRect(0, 0, W, H); c.strokeStyle = "rgba(190,210,240,.35)"; c.beginPath(); for (const d of drops) { d.y += d.v; d.x -= 2; if (d.y > H) { d.y = -20; d.x = Math.random() * W; } c.moveTo(d.x, d.y); c.lineTo(d.x - 2, d.y + 16); } c.stroke(); };
  f(); rainStop = () => { alive = false; cv.remove(); };
}

// ---------------------------------------------------------------- سحابی نقاشی‌شده (v7)
const NEB = { ember: "ember", gold: "ember", moon: "moon" };
let nebEl = null, nebKey = "";
function paintNebula() {
  if (!nebEl) return;
  const th = document.documentElement.dataset.theme || "ember", key = th + (isLite() ? "L" : "");
  if (key === nebKey) return; nebKey = key; nebEl.replaceChildren();
  if (!NEB[th]) return;                                           // تم روشن: بدون سحابی
  import("./v7.js").then(({ Art }) => Art.nebula(nebEl, { seed: 3, pal: NEB[th], w: isLite() ? 320 : 640, h: isLite() ? 200 : 400, dens: .85, stars: 0, bright: .62 }));
}

// ---------------------------------------------------------------- راه‌اندازی
let revTimer = 0;
/** هر عنصر .reveal که بعداً (بعد از ساخت صفحه) به DOM اضافه شود هم آشکار می‌شود */
const ART = [[".kn-hero", "violet", 141], [".sky-arena", "violet", 111], [".wr-card", "ember", 121], [".adm-stat", "moon", 131], [".pg-hero", "violet", 11], [".vlt-hero", "moon", 21], [".ms-hero", "ember", 31], [".dr-top", "violet", 41], [".tl-stats", "green", 51], [".cy-intro", "ember", 61], [".cy-hero", "violet", 71], [".adv-card", "moon", 81], [".lt-lock", "moon", 91], [".occ-next", "ember", 101]];
const artCache = new Map();
/** پس‌زمینه‌ی سحابی ملایم برای کارت‌های بالای صفحات (یک‌بار ساخته می‌شود و کپی می‌شود) */
function paintArt() {
  const todo = []; for (const [sel, pal, seed] of ART) document.querySelectorAll(sel + ":not([data-art])").forEach((el) => todo.push([el, pal, seed]));
  if (!todo.length) return;
  import("./v7.js").then(({ Art }) => {
    for (const [el, pal, seed] of todo) {
      if (el.dataset.art) continue; el.dataset.art = "1";
      let src = artCache.get(pal + seed);
      if (!src) { const tmp = document.createElement("div"); Art.nebula(tmp, { seed, pal, w: 360, h: 180, dens: 1.15, stars: 40, bright: 1.25 }); src = tmp.firstChild; artCache.set(pal + seed, src); }
      const c = document.createElement("canvas"); c.width = 360; c.height = 180; c.className = "art-bg"; c.setAttribute("aria-hidden", "true"); c.getContext("2d").drawImage(src, 0, 0);
      el.classList.add("has-art"); el.prepend(c);
    }
  });
}
let artTimer = 0;
function autoReveal() {
  new MutationObserver(() => { clearTimeout(revTimer); revTimer = setTimeout(() => reveal(document), 60); clearTimeout(artTimer); artTimer = setTimeout(paintArt, 80); }).observe(document.body, { childList: true, subtree: true });
}
export function initFx() {
  if (document.getElementById("fx-bg")) return;
  autoReveal();
  const bg = document.createElement("div"); bg.id = "fx-bg"; const cv = document.createElement("canvas"); bg.append(cv);
  const neb = document.createElement("div"); neb.className = "nebula"; nebEl = neb;
  const cl = document.createElement("div"); cl.className = "cursor-light";
  const vg = document.createElement("div"); vg.className = "vignette"; const gr = document.createElement("div"); gr.className = "grain";
  document.body.prepend(gr); document.body.prepend(vg); document.body.prepend(cl); document.body.prepend(bg); document.body.prepend(neb);
  document.documentElement.classList.toggle("lite", isLite());
  refreshPalette(); starfield(cv); lighting();
}
