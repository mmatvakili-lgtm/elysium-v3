// موتور نقشه‌ی پرواز کبوتر (Canvas 2D، بدون کتابخانه و بدون تایل خارجی):
// رادار شبانه با کمان مسیر دایره‌ی عظیمه، کبوتر بال‌زن با سایه و پَر، فرود روی مقصد و سقوط در راه.
// مسیر و موقعیت از داده‌ی سرور محاسبه می‌شوند؛ سرنوشتِ پرواز هرگز پیش از رخ دادن به این فایل نمی‌رسد.
import { isLite } from "./fx.js";

const D2R = Math.PI / 180, TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, f) => a + (b - a) * f;
const easeOut = (x) => 1 - (1 - x) ** 3;
const rng = (seed) => { let s = (seed >>> 0) || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };

// ---------- هندسه (همان فرمول سرور در pigeon.py) ----------
export function slerp(a, b, f) {
  const p1 = a.lat * D2R, l1 = a.lon * D2R, p2 = b.lat * D2R, l2 = b.lon * D2R;
  const dp = p2 - p1, dl = l2 - l1;
  const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  const d = 2 * Math.asin(Math.min(1, Math.sqrt(h)));
  if (d < 1e-9) return { lat: a.lat, lon: a.lon };
  const A = Math.sin((1 - f) * d) / Math.sin(d), B = Math.sin(f * d) / Math.sin(d);
  const x = A * Math.cos(p1) * Math.cos(l1) + B * Math.cos(p2) * Math.cos(l2);
  const y = A * Math.cos(p1) * Math.sin(l1) + B * Math.cos(p2) * Math.sin(l2);
  const z = A * Math.sin(p1) + B * Math.sin(p2);
  return { lat: Math.atan2(z, Math.hypot(x, y)) / D2R, lon: Math.atan2(y, x) / D2R };
}

// ---------- ترسیم کبوتر سه‌بعدی و کیوت با ظاهر اختصاصی برای هر ۳ گونه (متعادل / سریع و مدرن / پیر و باتجربه) ----------
export const BREED_LOOK = {
  classic: { id: "classic", hi: "#eef3fa", body: "#b8c4d9", sh: "#6c7a94", wingHi: "#d4dceb", wing: "#7e8da8", wingSh: "#4a566e", bar: "#2e3748", sheen: ["#ff9f43", "#7ce0b0"] },
  swift:   { id: "swift",   hi: "#ffffff", body: "#f4ede0", sh: "#bfb4a0", wingHi: "#fffaf0", wing: "#ded5c3", wingSh: "#a39884", bar: "#e09f3e", sheen: ["#ffe066", "#ff6b35"] },
  veteran: { id: "veteran", hi: "#a8b4c9", body: "#67738a", sh: "#343c4d", wingHi: "#828fa8", wing: "#4c566b", wingSh: "#242a38", bar: "#161a24", sheen: ["#8fd6a8", "#ffd76a"] },
};

export function drawPigeon(c, x, y, ang, size, flap, { look = BREED_LOOK.classic, spread = 1, alt = 0, alpha = 1, envelope = true } = {}) {
  const isSwift = look.id === "swift";
  const isVet = look.id === "veteran";
  const wingMul = isSwift ? 1.18 : 1.0;                                              // بال‌های کشیده‌تر و چابک‌تر برای swift
  const wingSpan = ((0.5 + 0.5 * Math.cos(flap)) * spread + 0.14 * (1 - spread)) * wingMul;
  const sweep = (-0.26 * Math.sin(flap) * spread) - (isSwift ? 0.14 : 0);

  const drawSilhouette = (c2) => {
    for (let i = -2; i <= 2; i++) {
      c2.save(); c2.rotate(i * 0.12);
      c2.beginPath(); c2.ellipse(-1.26, 0, 0.58, 0.15, 0, 0, TAU); c2.fill();
      c2.restore();
    }
    for (const s of [-1, 1]) {
      c2.beginPath();
      c2.moveTo(0.45, s * 0.18);
      c2.bezierCurveTo(0.36, s * (0.58 + wingSpan * 0.58), -0.04 + sweep, s * (1.0 + wingSpan * 1.08), -0.66 + sweep * 1.4, s * (0.56 + wingSpan * 1.56));
      c2.bezierCurveTo(-0.56, s * (0.52 + wingSpan * 0.5), -0.52, s * 0.34, -0.5, s * 0.22);
      c2.closePath(); c2.fill();
    }
    c2.beginPath(); c2.ellipse(0.02, 0, isSwift ? 1.08 : 1.02, isSwift ? 0.42 : 0.48, 0, 0, TAU); c2.fill();
    c2.beginPath(); c2.arc(1.02, 0, 0.36, 0, TAU); c2.fill();
  };

  c.save(); c.globalAlpha = alpha;
  if (alt > 0) {
    c.save();
    c.translate(x + alt * 0.48, y + alt * 0.88); c.rotate(ang);
    c.scale(size * (1 + alt * 0.004), size * (1 + alt * 0.004));
    c.globalAlpha = 0.26 * alpha; c.fillStyle = "#000"; drawSilhouette(c); c.restore();
  }

  c.translate(x, y); c.rotate(ang); c.scale(size, size);

  // رگه‌های سرعت طلایی پشت بال برای گونه‌ی سریع (swift)
  if (isSwift && spread > 0.4) {
    c.strokeStyle = "rgba(255,224,102,.45)"; c.lineWidth = 0.06; c.lineCap = "round";
    for (const s of [-1, 1]) {
      c.beginPath(); c.moveTo(-0.7, s * 0.75); c.lineTo(-1.45, s * 0.9); c.stroke();
    }
  }

  // دم بادبزنی لایه‌لایه (۵ پر)
  for (let i = -2; i <= 2; i++) {
    c.save(); c.rotate(i * 0.12);
    const tg = c.createLinearGradient(-1.8, 0, -0.8, 0);
    tg.addColorStop(0, look.wingSh); tg.addColorStop(0.65, look.wing); tg.addColorStop(1, look.hi);
    c.fillStyle = tg;
    c.beginPath(); c.ellipse(-1.26, 0, 0.58, 0.15, 0, 0, TAU); c.fill();
    c.restore();
  }

  // بال‌های سه‌بعدی با گرادیان و نوارهای دوبل
  for (const s of [-1, 1]) {
    const wg = c.createLinearGradient(0.3, s * 0.2, -0.6 + sweep, s * (1.2 + wingSpan));
    wg.addColorStop(0, look.wingHi); wg.addColorStop(0.55, look.wing); wg.addColorStop(1, look.wingSh);
    c.fillStyle = wg;
    c.beginPath();
    c.moveTo(0.45, s * 0.18);
    c.bezierCurveTo(0.36, s * (0.58 + wingSpan * 0.58), -0.04 + sweep, s * (1.0 + wingSpan * 1.08), -0.66 + sweep * 1.4, s * (0.56 + wingSpan * 1.56));
    c.bezierCurveTo(-0.56, s * (0.52 + wingSpan * 0.5), -0.52, s * 0.34, -0.5, s * 0.22);
    c.closePath(); c.fill();

    c.strokeStyle = look.bar; c.lineCap = "round"; c.globalAlpha = 0.55 * alpha;
    c.lineWidth = 0.065;
    c.beginPath(); c.moveTo(0.14, s * 0.34); c.quadraticCurveTo(-0.14 + sweep, s * (0.68 + wingSpan * 0.48), -0.44 + sweep, s * (0.52 + wingSpan * 1.0)); c.stroke();
    c.lineWidth = 0.045;
    c.beginPath(); c.moveTo(-0.04, s * 0.32); c.quadraticCurveTo(-0.28 + sweep, s * (0.6 + wingSpan * 0.42), -0.52 + sweep, s * (0.48 + wingSpan * 0.85)); c.stroke();
    c.globalAlpha = alpha;
  }

  // بدن سه‌بعدی کروی
  const bg = c.createRadialGradient(0.2, -0.18, 0.08, 0, 0, 1.08);
  bg.addColorStop(0, look.hi); bg.addColorStop(0.55, look.body); bg.addColorStop(1, look.sh);
  c.fillStyle = bg;
  c.beginPath(); c.ellipse(0.02, 0, isSwift ? 1.08 : 1.02, isSwift ? 0.42 : 0.48, 0, 0, TAU); c.fill();

  // طوق درخشان گردن (یا شال‌گردن بافتنی برای گونه‌ی پیر و باتجربه veteran)
  if (isVet) {
    c.fillStyle = "#c94c4c";
    c.beginPath(); c.ellipse(0.72, 0, 0.22, 0.42, 0, 0, TAU); c.fill();
    c.fillStyle = "#ffd76a";
    c.beginPath(); c.ellipse(0.72, 0, 0.08, 0.38, 0, 0, TAU); c.fill();
  } else {
    const sh = c.createLinearGradient(0.58, -0.35, 0.96, 0.35);
    sh.addColorStop(0, look.sheen[0]); sh.addColorStop(1, look.sheen[1]);
    c.fillStyle = sh; c.globalAlpha = 0.85 * alpha;
    c.beginPath(); c.ellipse(0.74, 0, 0.25, 0.38, 0, 0, TAU); c.fill();
    c.globalAlpha = alpha;
  }

  // سر تپل سه‌بعدی + کاکل
  const hg = c.createRadialGradient(1.12, -0.14, 0.04, 1.02, 0, 0.38);
  hg.addColorStop(0, look.hi); hg.addColorStop(0.58, look.body); hg.addColorStop(1, look.sh);
  c.fillStyle = hg;
  c.beginPath(); c.arc(1.02, 0, 0.36, 0, TAU); c.fill();
  c.beginPath(); c.ellipse(0.84, 0, isSwift ? 0.22 : 0.16, 0.07, -0.25, 0, TAU); c.fill();

  // منقار سه‌بعدی طلایی + برآمدگی سفید روی بینی
  c.fillStyle = "#ffb86c";
  c.beginPath(); c.moveTo(1.32, -0.1); c.quadraticCurveTo(1.54, -0.05, 1.64, 0); c.quadraticCurveTo(1.54, 0.05, 1.32, 0.1); c.closePath(); c.fill();
  c.fillStyle = "#ffffff";
  c.beginPath(); c.ellipse(1.34, 0, 0.07, 0.085, 0, 0, TAU); c.fill();

  // لپ‌های صورتی نرم و چشم‌های درشت براق
  c.fillStyle = "#ff94b2"; c.globalAlpha = 0.48 * alpha;
  c.beginPath(); c.arc(1.02, -0.24, 0.095, 0, TAU); c.arc(1.02, 0.24, 0.095, 0, TAU); c.fill();
  c.globalAlpha = alpha;
  for (const s of [-1, 1]) {
    c.fillStyle = "#19120c"; c.beginPath(); c.arc(1.13, s * 0.16, 0.088, 0, TAU); c.fill();
    c.fillStyle = "#ffffff"; c.beginPath(); c.arc(1.16, s * 0.16 - 0.028, 0.034, 0, TAU); c.fill();
    c.beginPath(); c.arc(1.1, s * 0.16 + 0.025, 0.015, 0, TAU); c.fill();
  }

  // عینک خلبانی مدرن برای swift
  if (isSwift) {
    c.strokeStyle = "#2b2d42"; c.lineWidth = 0.05;
    c.beginPath(); c.arc(1.02, 0, 0.35, -1.1, 1.1); c.stroke();
    c.fillStyle = "rgba(56,189,248,.65)";
    c.beginPath(); c.ellipse(1.14, -0.16, 0.09, 0.11, 0, 0, TAU); c.fill(); c.stroke();
    c.beginPath(); c.ellipse(1.14, 0.16, 0.09, 0.11, 0, 0, TAU); c.fill(); c.stroke();
  }
  // ابروهای سفید پرپشت و بامزه برای گونه‌ی پیر و باتجربه (veteran)
  if (isVet) {
    c.strokeStyle = "#f1f5f9"; c.lineWidth = 0.065; c.lineCap = "round";
    for (const s of [-1, 1]) {
      c.beginPath(); c.moveTo(1.04, s * 0.24); c.lineTo(1.22, s * 0.13); c.stroke();
    }
  }

  // پاکت نامه‌ی سه‌بعدی با مهر موم قرمز
  if (envelope) {
    c.save(); c.translate(-0.68, 0.2); c.rotate(0.45);
    c.strokeStyle = "rgba(255,235,190,.85)"; c.lineWidth = 0.038;
    c.beginPath(); c.moveTo(0, 0); c.lineTo(-0.14, 0.11); c.stroke();
    c.fillStyle = "rgba(0,0,0,.22)"; c.fillRect(-0.56, 0.07, 0.46, 0.31);
    c.fillStyle = "#fff1cc"; c.fillRect(-0.58, 0.04, 0.46, 0.3);
    c.strokeStyle = "rgba(130,75,25,.55)"; c.lineWidth = 0.026;
    c.beginPath(); c.moveTo(-0.58, 0.04); c.lineTo(-0.35, 0.21); c.lineTo(-0.12, 0.04); c.stroke();
    c.fillStyle = "#e5484d"; c.beginPath(); c.arc(-0.35, 0.21, 0.052, 0, TAU); c.fill();
    c.fillStyle = "rgba(255,255,255,.55)"; c.beginPath(); c.arc(-0.365, 0.195, 0.015, 0, TAU); c.fill();
    c.restore();
  }
  c.restore();
}
function drawEnvelope(c, x, y, s, rot, alpha = 1) {
  c.save(); c.globalAlpha = alpha; c.translate(x, y); c.rotate(rot); c.scale(s, s);
  c.fillStyle = "#fee8b0"; c.fillRect(-0.5, -0.32, 1, 0.64);
  c.strokeStyle = "rgba(120,70,20,.6)"; c.lineWidth = 0.05; c.beginPath(); c.moveTo(-0.5, -0.32); c.lineTo(0, 0.08); c.lineTo(0.5, -0.32); c.stroke();
  c.fillStyle = "#e0503a"; c.beginPath(); c.arc(0, 0.08, 0.08, 0, TAU); c.fill(); c.restore();
}
function drawFeather(c, f) {
  c.save(); c.globalAlpha = clamp(f.life / f.max, 0, 1) * 0.85; c.translate(f.x, f.y); c.rotate(f.rot); c.fillStyle = f.col;
  c.beginPath(); c.ellipse(0, 0, f.s, f.s * 0.28, 0, 0, TAU); c.fill();
  c.strokeStyle = "rgba(0,0,0,.25)"; c.lineWidth = 0.7; c.beginPath(); c.moveTo(-f.s, 0); c.lineTo(f.s, 0); c.stroke(); c.restore();
}

// ---------- موتور نقشه ----------
export function createFlightMap({ from, to, seed = 7, colors = ["#F97B22", "#A8C99A"], breed = "classic" }) {
  const lite = isLite();
  const canvas = document.createElement("canvas");
  const el = document.createElement("div"); el.className = "pg-map"; el.append(canvas);
  const c = canvas.getContext("2d");
  let look = BREED_LOOK[breed] || BREED_LOOK.classic;
  const N = 96, path = Array.from({ length: N + 1 }, (_, i) => slerp(from, to, i / N));
  let W = 0, H = 0, dpr = 1, P = null, bg = null, raf = 0, last = 0, T = 0, dead = false;
  const feathers = [];
  const st = { status: "flying", frac: 0, dep: 0, arr: 1, skew: 0, dieFrac: null, events: [], phase: "fly", phaseT: 0, speed: 70, lastEv: 0, focus: null, seenEv: 0 };

  // --- پروجکشن: متناسب با کادر، با حداقل گستره تا شهرهای نزدیک هم فشرده نشوند
  function project() {
    const lat0 = (from.lat + to.lat) / 2, k = Math.cos(lat0 * D2R);
    const xs = path.map((p) => p.lon * k), ys = path.map((p) => -p.lat);
    const minx = Math.min(...xs), maxx = Math.max(...xs), miny = Math.min(...ys), maxy = Math.max(...ys);
    const sx = Math.max(maxx - minx, 0.8 * k), sy = Math.max(maxy - miny, 0.8);
    const pad = Math.min(W, H) * 0.2, scale = Math.min((W - pad * 2) / sx, (H - pad * 2) / sy);
    const cx = (minx + maxx) / 2, cy = (miny + maxy) / 2;
    P = { k, scale, cx, cy, fwd: (lat, lon) => [(lon * k - cx) * scale + W / 2, (-lat - cy) * scale + H / 2], inv: (x, y) => ({ lon: ((x - W / 2) / scale + cx) / k, lat: -((y - H / 2) / scale + cy) }) };
    P.pts = path.map((p) => P.fwd(p.lat, p.lon));
  }
  const at = (f) => { const i = clamp(f, 0, 1) * N, a = Math.floor(i), b = Math.min(N, a + 1), t = i - a; return [lerp(P.pts[a][0], P.pts[b][0], t), lerp(P.pts[a][1], P.pts[b][1], t)]; };
  const angAt = (f) => { const a = at(clamp(f - 0.012, 0, 1)), b = at(clamp(f + 0.012, 0, 1)); return Math.atan2(b[1] - a[1], b[0] - a[0]); };
  const rgb = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };

  // --- پس‌زمینه‌ی ثابت (کش‌شده): گرادیان، ناهمواری، شبکه‌ی مختصات
  function paintBg() {
    bg = document.createElement("canvas"); bg.width = W * dpr; bg.height = H * dpr;
    const g = bg.getContext("2d"); g.scale(dpr, dpr);
    const base = g.createRadialGradient(W * 0.5, H * 0.4, 0, W * 0.5, H * 0.5, Math.max(W, H) * 0.75);
    base.addColorStop(0, "#0f1418"); base.addColorStop(1, "#05070a"); g.fillStyle = base; g.fillRect(0, 0, W, H);
    const [x0, y0] = P.pts[0], [x1, y1] = P.pts[N];
    for (const [x, y, col] of [[x0, y0, colors[0]], [x1, y1, colors[1]]]) { const r = g.createRadialGradient(x, y, 0, x, y, Math.min(W, H) * 0.55); r.addColorStop(0, rgb(col, 0.2)); r.addColorStop(1, rgb(col, 0)); g.fillStyle = r; g.fillRect(0, 0, W, H); }
    // ناهمواری (خطوط تراز تصادفیِ ثابت برای هر پرواز)
    const R = rng(seed * 9973);
    g.lineWidth = 1; g.strokeStyle = "rgba(254,232,176,.06)";
    for (let b = 0; b < 9; b++) {
      const cx = R() * W, cy = R() * H, r0 = (0.08 + R() * 0.2) * Math.min(W, H), ph = [R() * 6, R() * 6, R() * 6];
      for (let ring = 0; ring < 4; ring++) {
        g.beginPath();
        for (let i = 0; i <= 48; i++) { const a = (i / 48) * TAU, k = 1 + 0.28 * Math.sin(a * 2 + ph[0]) + 0.16 * Math.sin(a * 3 + ph[1]) + 0.1 * Math.sin(a * 5 + ph[2]); const rr = r0 * (1 - ring * 0.22) * k; i ? g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.8) : g.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.8); }
        g.closePath(); g.stroke();
      }
    }
    // شبکه‌ی مختصات
    const tl = P.inv(0, 0), br = P.inv(W, H), spanLon = Math.abs(br.lon - tl.lon);
    const steps = [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 20, 30], step = steps.find((s) => spanLon / s <= 7) || 30;
    g.strokeStyle = "rgba(254,232,176,.075)"; g.fillStyle = "rgba(254,232,176,.32)"; g.font = "10px ui-monospace, Menlo, Consolas, monospace"; g.textBaseline = "top";
    for (let lon = Math.ceil(Math.min(tl.lon, br.lon) / step) * step; lon <= Math.max(tl.lon, br.lon); lon += step) { const [x] = P.fwd(0, lon); g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); g.fillText(lon.toFixed(step < 1 ? 2 : 0) + "°", x + 3, 4); }
    for (let lat = Math.ceil(Math.min(tl.lat, br.lat) / step) * step; lat <= Math.max(tl.lat, br.lat); lat += step) { const [, y] = P.fwd(lat, 0); g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); g.fillText(lat.toFixed(step < 1 ? 2 : 0) + "°", 4, y + 3); }
    // ستاره‌های ریز
    g.fillStyle = "rgba(255,243,212,.55)"; for (let i = 0; i < 46; i++) g.fillRect(R() * W, R() * H, 1, 1);
  }

  function resize() {
    const r = el.getBoundingClientRect(); if (!r.width) return;
    W = r.width; H = r.height; dpr = lite ? 1 : Math.min(2, window.devicePixelRatio || 1);
    canvas.width = W * dpr; canvas.height = H * dpr; canvas.style.width = W + "px"; canvas.style.height = H + "px";
    project(); paintBg();
  }
  const ro = new ResizeObserver(resize); ro.observe(el);

  // --- ذرات پَر
  function feather(x, y, n = 1, power = 1, col) {
    for (let i = 0; i < n; i++) feathers.push({ x, y, vx: (Math.random() - 0.5) * 26 * power, vy: (Math.random() - 0.3) * 22 * power + 6, rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 4, life: 2 + Math.random() * 1.6, max: 3.4, s: 4 + Math.random() * 4, col: col || (Math.random() < 0.5 ? "#e8ecf4" : "#aeb7c8") });
    while (feathers.length > 60) feathers.shift();
  }

  // --- به‌روزرسانی از داده‌ی سرور
  function set(p, { instant = false } = {}) {
    const first = !st.dep;
    st.dep = Date.parse(p.depart_at); st.arr = Date.parse(p.arrive_at); st.skew = Date.parse(p.now) - Date.now(); st.speed = p.speed_kmh;
    st.events = p.events || []; st.dieFrac = p.die ? p.die.frac : null;
    const prev = st.status; st.status = p.status;
    if (p.status === "flying") { st.phase = "fly"; }
    else if (p.status === "delivered") { if (prev === "flying" && !first && !instant) { st.phase = "land"; st.phaseT = 0; st.landFrom = st.frac; } else if (st.phase !== "landed" && st.phase !== "land") { st.phase = "landed"; st.phaseT = 99; st.frac = 1; } }
    else if (p.status === "lost") { if (prev === "flying" && !first && !instant) { st.phase = "fall"; st.phaseT = 0; st.frac = st.dieFrac; const [x, y] = at(st.frac); feather(x, y, 22, 2.4); } else if (st.phase !== "dead" && st.phase !== "fall") { st.phase = "dead"; st.phaseT = 99; st.frac = st.dieFrac; } }
    if (st.events.length > st.seenEv) { st.lastEv = T; st.seenEv = st.events.length; }
  }
  const focus = (f) => { st.focus = { f, t: T }; };

  // --- حلقه‌ی رسم
  function frame(ts) {
    if (dead) return; raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (ts - (last || ts)) / 1000); last = ts; T += dt;
    if (!W || document.hidden) return;
    st.phaseT += dt;
    // کسر پیمایش
    if (st.phase === "fly") st.frac = clamp((Date.now() + st.skew - st.dep) / Math.max(1, st.arr - st.dep), 0, 0.9995);
    else if (st.phase === "land") { const k = clamp(st.phaseT / 2.6, 0, 1); st.frac = lerp(st.landFrom, 1, easeOut(k)); if (k >= 1) { st.phase = "landed"; st.frac = 1; const [x, y] = P.pts[N]; feather(x, y, 16, 1.6); st.landedAt = T; } }
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H); c.drawImage(bg, 0, 0, W, H);

    // سایه‌ی ابرهای رهگذر
    if (!lite) for (let i = 0; i < 5; i++) { const x = ((T * (5 + i * 2.2) + i * 197) % (W + 260)) - 130, y = (i * 83.7 + 40) % H, r = 70 + i * 18; const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, "rgba(255,255,255,.055)"); g.addColorStop(1, "rgba(255,255,255,0)"); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); }

    // مسیر
    const f = st.frac, idx = f * N;
    c.lineCap = "round"; c.lineJoin = "round";
    c.setLineDash([2, 9]); c.strokeStyle = "rgba(254,232,176,.28)"; c.lineWidth = 2; c.beginPath(); P.pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke(); c.setLineDash([]);
    const [px, py] = at(f);
    const grad = c.createLinearGradient(P.pts[0][0], P.pts[0][1], P.pts[N][0], P.pts[N][1]); grad.addColorStop(0, colors[0]); grad.addColorStop(1, colors[1]);
    c.strokeStyle = grad; c.lineWidth = 3.4; if (!lite) { c.shadowColor = colors[0]; c.shadowBlur = 14; }
    c.beginPath(); c.moveTo(P.pts[0][0], P.pts[0][1]); for (let i = 1; i <= Math.floor(idx); i++) c.lineTo(P.pts[i][0], P.pts[i][1]); c.lineTo(px, py); c.stroke(); c.shadowBlur = 0;
    // مسیرِ نرفته پس از مرگ (خاکستری و نقطه‌چین)
    if (st.phase === "fall" || st.phase === "dead") { c.setLineDash([1, 8]); c.strokeStyle = "rgba(160,170,190,.35)"; c.lineWidth = 2; c.beginPath(); c.moveTo(px, py); for (let i = Math.ceil(idx); i <= N; i++) c.lineTo(P.pts[i][0], P.pts[i][1]); c.stroke(); c.setLineDash([]); }

    // نشانگر رویدادها
    for (const e of st.events) {
      if (e.k === "takeoff" || e.k === "arrive" || e.f > f + 1e-4 || e.k.startsWith("die_")) continue;
      const [x, y] = at(e.f), fresh = st.focus && Math.abs(st.focus.f - e.f) < 1e-6 ? clamp(1 - (T - st.focus.t) / 2.4, 0, 1) : 0;
      c.fillStyle = "rgba(254,232,176,.9)"; c.beginPath(); c.arc(x, y, 3.2, 0, TAU); c.fill();
      if (fresh > 0) { c.strokeStyle = `rgba(254,232,176,${fresh})`; c.lineWidth = 1.5; c.beginPath(); c.arc(x, y, 6 + (1 - fresh) * 20, 0, TAU); c.stroke(); }
    }

    // شهرها: فانوس و برچسب
    const beacon = (pt, col, label, big = false) => {
      const [x, y] = pt, ph = (T * 0.5) % 1;
      for (const o of [0, 0.5]) { const q = (ph + o) % 1; c.strokeStyle = rgb(col, 0.5 * (1 - q)); c.lineWidth = 1.5; c.beginPath(); c.arc(x, y, 8 + q * (big ? 46 : 30), 0, TAU); c.stroke(); }
      c.fillStyle = col; c.shadowColor = col; c.shadowBlur = lite ? 0 : 16; c.beginPath(); c.arc(x, y, 5.5, 0, TAU); c.fill(); c.shadowBlur = 0;
      c.fillStyle = "#050505"; c.beginPath(); c.arc(x, y, 2, 0, TAU); c.fill();
      c.font = "600 13px Vazirmatn, system-ui, sans-serif"; c.textAlign = "center"; c.textBaseline = "alphabetic";
      const ty = y > H * 0.78 ? y - 16 : y + 24; c.fillStyle = "rgba(5,5,5,.6)"; const wd = c.measureText(label).width; c.fillRect(x - wd / 2 - 6, ty - 13, wd + 12, 19);
      c.fillStyle = "#fee8b0"; c.fillText(label, x, ty);
    };
    beacon(P.pts[0], colors[0], from.city || "—"); beacon(P.pts[N], colors[1], to.city || "—", st.phase === "land" || st.phase === "landed");

    // کبوتر
    const ang = angAt(clamp(f, 0.01, 0.99));
    const look2 = look, size = clamp(Math.min(W, H) * 0.05, 15, 28);
    if (st.phase === "fly" || st.phase === "land") {
      const k = st.phase === "land" ? clamp(st.phaseT / 2.6, 0, 1) : 0;
      const bob = Math.sin(T * 2.1) * 2 * (1 - k), flap = T * (st.phase === "land" ? lerp(15, 4, k) : 13);
      const alt = lerp(11 + Math.sin(T * 0.8) * 3, 0, k * k);
      drawPigeon(c, px, py + bob, ang, size * lerp(1, 0.8, k), flap, { look: look2, alt, spread: lerp(1, 0.55, k) });
      if (st.phase === "fly" && !lite && Math.random() < dt * 3.2) feather(px - Math.cos(ang) * size, py - Math.sin(ang) * size, 1, 0.5);
    } else if (st.phase === "landed") {
      const bob = Math.sin(T * 1.4) * 0.8, [x, y] = P.pts[N];
      drawEnvelope(c, x + 18, y - 14, 14, -0.3);
      drawPigeon(c, x - 2, y - 4 + bob, ang - 0.3 + Math.sin(T * 0.7) * 0.12, size * 0.78, 0, { look: look2, spread: 0.12, envelope: false });
    } else if (st.phase === "fall") {
      const k = clamp(st.phaseT / 3.2, 0, 1), [x, y] = at(st.dieFrac);
      drawPigeon(c, x + k * 14, y + k * 38, ang + k * 9, size * lerp(1, 0.6, k), T * lerp(20, 2, k), { look: look2, spread: 1 - k * 0.7, alpha: 1 - k * 0.9, alt: 11 * (1 - k) });
      if (k >= 1) { st.phase = "dead"; }
    }
    if (st.phase === "dead" || st.phase === "fall") {                                // یادبود: حلقه‌ی خاموش و پَر
      const [x, y] = at(st.dieFrac ?? f), a = 0.3 + 0.12 * Math.sin(T * 1.6);
      c.strokeStyle = `rgba(190,198,214,${a})`; c.lineWidth = 1.5; c.setLineDash([3, 5]); c.beginPath(); c.arc(x, y, 15 + Math.sin(T * 1.2) * 1.5, 0, TAU); c.stroke(); c.setLineDash([]);
      c.font = "15px system-ui, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.globalAlpha = 0.85; c.fillText("🪶", x, y + 0.5); c.globalAlpha = 1;
    }
    // پَرها
    for (let i = feathers.length - 1; i >= 0; i--) { const p = feathers[i]; p.life -= dt; if (p.life <= 0) { feathers.splice(i, 1); continue; } p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.985; p.vy += 8 * dt; p.rot += p.vr * dt; drawFeather(c, p); }
  }
  raf = requestAnimationFrame(frame);

  return {
    el, set, focus, setBreed(b) { look = BREED_LOOK[b] || BREED_LOOK.classic; },
    frac: () => st.frac,
    destroy() { dead = true; cancelAnimationFrame(raf); ro.disconnect(); },
  };
}
