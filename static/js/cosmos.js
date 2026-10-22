// کیهان: سیاره‌های رویه‌ای (بافت نویز + نورپردازی + جو + حلقه + قمر) و کهکشان مارپیچ.
// همه‌چیز با Canvas ساخته می‌شود؛ بدون فایل تصویر. در حالت lite یا کاهش حرکت، فقط یک بار رسم می‌شود.
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const isLite = () => false;

// ---------- نویز قطعی (بذردار)
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function noiseGrid(seed, n) { const r = rng(seed), g = new Float32Array(n * n); for (let i = 0; i < g.length; i++) g[i] = r(); return g; }
function fbm(grids, u, v) {                // u,v در [0,1) و دوره‌ای در u
  let a = 0, amp = 0.55, tot = 0;
  for (let o = 0; o < grids.length; o++) {
    const n = 8 << o, g = grids[o], x = u * n, y = v * n, x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), G = (i, j) => g[(((j % n) + n) % n) * n + (((i % n) + n) % n)];
    const top = G(x0, y0) * (1 - sx) + G(x0 + 1, y0) * sx, bot = G(x0, y0 + 1) * (1 - sx) + G(x0 + 1, y0 + 1) * sx;
    a += (top * (1 - sy) + bot * sy) * amp; tot += amp; amp *= 0.5;
  }
  return a / tot;
}
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const ramp = (stops, t) => { t = Math.max(0, Math.min(0.9999, t)); for (let i = 0; i < stops.length - 1; i++) { const [p0, c0] = stops[i], [p1, c1] = stops[i + 1]; if (t >= p0 && t <= p1) return mix(c0, c1, (t - p0) / (p1 - p0)); } return stops[stops.length - 1][1]; };

// ---------- انواع سیاره
const KINDS = {
  ember: { gas: true, stops: [[0, [92, 34, 18]], [0.3, [176, 78, 28]], [0.55, [244, 150, 66]], [0.8, [255, 205, 140]], [1, [255, 232, 190]]], atmo: [255, 150, 70], ring: [255, 214, 160] },
  violet: { gas: true, stops: [[0, [38, 24, 78]], [0.35, [88, 58, 160]], [0.65, [168, 120, 230]], [1, [240, 214, 255]]], atmo: [170, 130, 255], ring: [226, 200, 255] },
  azure: { gas: true, stops: [[0, [14, 40, 92]], [0.4, [40, 110, 190]], [0.7, [120, 190, 240]], [1, [226, 246, 255]]], atmo: [120, 200, 255], ring: [196, 232, 255] },
  terra: { land: true, atmo: [140, 200, 255], ring: [255, 236, 200] },
  sage: { land: true, tint: [150, 190, 120], atmo: [168, 220, 160], ring: [220, 236, 200] },
  teal: { gas: true, stops: [[0, [6, 48, 52]], [0.35, [16, 116, 108]], [0.6, [64, 206, 172]], [0.82, [242, 150, 60]], [1, [255, 214, 150]]], atmo: [90, 230, 200], ring: [200, 240, 230] },
  moon: { stops: [[0, [70, 70, 74]], [0.5, [138, 136, 132]], [1, [214, 210, 202]]], atmo: [200, 200, 210], ring: [220, 220, 220] },
};

function makeTexture(kind, seed) {
  const W = 1024, H = 512, K = KINDS[kind] || KINDS.ember, grids = [noiseGrid(seed, 8), noiseGrid(seed + 7, 16), noiseGrid(seed + 13, 32), noiseGrid(seed + 29, 64)];
  const cloudG = [noiseGrid(seed + 101, 8), noiseGrid(seed + 111, 16), noiseGrid(seed + 131, 32)];
  const data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = x / W, v = y / H; let c;
    if (K.gas) {                           // نوارهای عرضی + آشفتگی
      const warp = fbm(grids, u, v) - 0.5, bands = 0.5 + 0.5 * Math.sin((v + warp * 0.35) * 6.283 * 5.5 + fbm(grids, u * 1, v * 2) * 5);
      c = ramp(K.stops, bands * 0.75 + fbm(grids, u, v) * 0.4);
    } else if (K.land) {                   // اقیانوس/خشکی + ابر
      const e = fbm(grids, u, v), sea = 0.5, lat = Math.abs(v - 0.5) * 2;
      if (e < sea) c = mix([8, 28, 78], [28, 96, 160], Math.pow(e / sea, 2.2));
      else { const t = (e - sea) / (1 - sea); c = t < 0.35 ? mix([52, 120, 64], K.tint || [96, 150, 70], t / 0.35) : mix(K.tint || [96, 150, 70], [176, 154, 112], Math.min(1, (t - 0.35) / 0.5)); }
      if (lat > 0.86) c = mix(c, [240, 246, 252], Math.min(1, (lat - 0.86) / 0.08));
      const cl = fbm(cloudG, u, v); const cv = Math.max(0, (cl - 0.52) * 3.2); c = mix(c, [255, 255, 255], Math.min(0.85, cv));
    } else {                               // قمر: دهانه‌ها
      const e = fbm(grids, u, v); c = ramp(K.stops, e * 1.1); const d = fbm(grids, u * 3 % 1, v * 3 % 1); if (d > 0.62) c = mix(c, [40, 40, 44], 0.35);
    }
    const i = (y * W + x) * 4; data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2]; data[i + 3] = 255;
  }
  return { W, H, data };
}

// ---------- ثبت و حلقه‌ی انیمیشن مشترک
const live = new Set(); let raf = 0, last = 0;
function loop(t) {
  raf = requestAnimationFrame(loop);
  if (document.hidden || t - last < 40) return;                 // ~۲۴ فریم بر ثانیه
  const dt = t - last; last = t;
  for (const p of live) {
    if (!p.el.isConnected) { if (p.seen || performance.now() - p.born > 4000) live.delete(p); continue; }
    p.seen = true; if (p.vis) p.draw(dt);
  }
  if (!live.size) { cancelAnimationFrame(raf); raf = 0; }
}
const io = "IntersectionObserver" in window ? new IntersectionObserver((es) => es.forEach((e) => { for (const p of live) if (p.el === e.target) p.vis = e.isIntersecting; }), { rootMargin: "80px" }) : null;
function register(p) { p.vis = true; p.born = performance.now(); live.add(p); io?.observe(p.el); if (!raf && !(reduce || isLite())) raf = requestAnimationFrame(loop); }

/**
 * سیاره: بوم مربعی با حلقه و قمر اختیاری.
 * opts: { size, kind, seed, ring, moons, speed, tilt (deg), light: [x,y] }
 */
function planet({ size = 200, kind = "ember", seed = 7, ring = false, moons = 0, speed = 1, tilt = -18, light = [-0.55, -0.4] } = {}) {
  const K = KINDS[kind] || KINDS.ember, tex = makeTexture(kind, seed), cvs = document.createElement("canvas");
  const box = ring || moons ? 2.35 : 1.5, CS = Math.round(size * box), d = Math.min(devicePixelRatio || 1, 2), P = Math.round(size * (size > 150 ? 1 : Math.min(d, 1.5))), Rd = size * d / 2;
  cvs.width = cvs.height = Math.round(CS * d); cvs.style.cssText = `inline-size:${CS}px;block-size:${CS}px;transform:rotate(${tilt}deg)`; cvs.className = "planet-cv"; cvs.setAttribute("aria-hidden", "true");
  const ctx = cvs.getContext("2d"), off = document.createElement("canvas"); off.width = off.height = P; const oc = off.getContext("2d"), img = oc.createImageData(P, P);
  let lx = light[0], ly = light[1], lz = 0.72; const ll = Math.hypot(lx, ly, lz); lx /= ll; ly /= ll; lz /= ll;
  const R = P / 2, atmo = K.atmo; let rot = (seed % 100) / 100 * 6.283, moonA = Array.from({ length: moons }, (_, i) => i * 2.4 + 0.7);
  const renderSphere = () => {
    const px = img.data, { W, H, data } = tex;
    for (let y = 0; y < P; y++) {
      const ny = (y + 0.5 - R) / R;
      for (let x = 0; x < P; x++) {
        const nx = (x + 0.5 - R) / R, r2 = nx * nx + ny * ny, i = (y * P + x) * 4;
        if (r2 >= 1.002) { px[i + 3] = 0; continue; }
        const nz = Math.sqrt(Math.max(0, 1 - r2)), lon = Math.atan2(nx, nz) + rot, lat = Math.asin(Math.max(-1, Math.min(1, ny)));
        let u = (lon / 6.283185) % 1; if (u < 0) u += 1;
        const ti = (Math.min(H - 1, Math.max(0, ((lat / Math.PI + 0.5) * H) | 0)) * W + ((u * W) | 0)) * 4;
        const dif = nx * lx + ny * ly + nz * lz, lit = Math.max(0, dif), term = Math.pow(Math.min(1, Math.max(0, (dif + 0.12) / 0.5)), 0.9);
        const fres = Math.pow(1 - nz, 2.6), spec = K.land ? Math.pow(Math.max(0, 2 * dif * nz - lz), 24) * (data[ti + 2] > data[ti] + 40 ? 0.5 : 0) : 0;
        const a = 0.05 + 0.95 * term * (0.55 + 0.45 * lit);
        px[i] = Math.min(255, data[ti] * a + atmo[0] * fres * 0.55 * (0.25 + term) + spec * 255);
        px[i + 1] = Math.min(255, data[ti + 1] * a + atmo[1] * fres * 0.55 * (0.25 + term) + spec * 255);
        px[i + 2] = Math.min(255, data[ti + 2] * a + atmo[2] * fres * 0.55 * (0.25 + term) + spec * 255);
        px[i + 3] = r2 > 0.99 ? Math.max(0, 255 * (1.002 - r2) / 0.012) : 255;
      }
    }
    oc.putImageData(img, 0, 0);
  };
  const ringBand = (c, cx, cy, rx, ry, front) => {            // نیم‌حلقه‌ی پشت (بالا) یا جلو (پایین)
    const [r, g, b] = K.ring, a0 = front ? 0 : Math.PI, a1 = front ? Math.PI : Math.PI * 2;
    for (const [k, w, al] of [[1.38, 0.16, 0.5], [1.58, 0.1, 0.34], [1.74, 0.2, 0.42], [1.98, 0.05, 0.22]]) {
      c.strokeStyle = `rgba(${r},${g},${b},${al})`; c.lineWidth = w * rx * 0.62; c.beginPath(); c.ellipse(cx, cy, rx * k * 0.5, ry * k * 0.5, 0, a0, a1); c.stroke();
    }
  };
  const draw = (dt = 0) => {
    rot += (dt / 1000) * 0.11 * speed; renderSphere();
    const cx = cvs.width / 2, cy = cvs.height / 2; ctx.clearRect(0, 0, cvs.width, cvs.height);
    // درخشش جو
    const gg = ctx.createRadialGradient(cx, cy, Rd * 0.9, cx, cy, Rd * 1.35); gg.addColorStop(0, `rgba(${atmo},0.32)`); gg.addColorStop(1, `rgba(${atmo},0)`); ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(cx, cy, Rd * 1.35, 0, 6.283); ctx.fill();
    const rx = Rd * 2, ry = Rd * 2 * 0.3;                        // حلقه با زاویه‌ی دید ملایم
    if (ring) ringBand(ctx, cx, cy, rx, ry, false);
    const moon = (m, front) => { const x = cx + Math.cos(m.a) * Rd * 1.75, y = cy + Math.sin(m.a) * Rd * 1.75 * 0.3, s = Rd * m.s, isFront = Math.sin(m.a) > 0; if (isFront !== front) return; const g = ctx.createRadialGradient(x - s * 0.35, y - s * 0.35, s * 0.1, x, y, s); g.addColorStop(0, "rgba(255,250,240,.95)"); g.addColorStop(1, "rgba(80,76,72,.95)"); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, s, 0, 6.283); ctx.fill(); };
    const ms = moonA.map((a, i) => ({ a, s: 0.09 + (i % 2) * 0.04 })); moonA = moonA.map((a, i) => a + (dt / 1000) * (0.5 - i * 0.12) * speed);
    ms.forEach((m) => moon(m, false));
    ctx.drawImage(off, cx - Rd, cy - Rd, Rd * 2, Rd * 2);
    if (ring) ringBand(ctx, cx, cy, rx, ry, true);
    ms.forEach((m) => moon(m, true));
  };
  const el = document.createElement("div"); el.className = "planet"; el.style.cssText = `inline-size:${CS}px;block-size:${CS}px`; el.append(cvs);
  const inst = { el: cvs, draw, vis: true, seen: false, born: 0 };
  draw(0);
  if (!(reduce) && location.search.includes('live')) register(inst);
  return el;
}

// ---------- کهکشان مارپیچ (یک بار رسم می‌شود؛ چرخش با CSS)
function galaxy({ size = 520, arms = 2, seed = 11, tint = [255, 190, 130], cool = [150, 190, 255] } = {}) {
  const d = Math.min(devicePixelRatio || 1, 1.5), S = Math.round(size * d), c = document.createElement("canvas"); c.width = c.height = S; c.className = "galaxy-cv"; c.setAttribute("aria-hidden", "true");
  const x = c.getContext("2d"), r = rng(seed), cx = S / 2, N = isLite() ? 900 : 2600;
  const core = x.createRadialGradient(cx, cx, 0, cx, cx, S * 0.2); core.addColorStop(0, "rgba(255,244,220,.95)"); core.addColorStop(0.25, `rgba(${tint},.45)`); core.addColorStop(1, `rgba(${tint},0)`); x.fillStyle = core; x.fillRect(0, 0, S, S);
  for (let i = 0; i < N; i++) {
    const t = Math.pow(r(), 0.7), rad = t * S * 0.46, arm = (i % arms) * (6.283 / arms), a = arm + t * 7.2 + (r() - 0.5) * (0.5 + (1 - t) * 0.9), sc = (r() - 0.5) * S * 0.035 * (0.4 + t);
    const px = cx + Math.cos(a) * rad + sc, py = cx + Math.sin(a) * rad + sc * 0.6, hot = r() < 0.18 + (1 - t) * 0.4, col = hot ? tint : cool, al = (0.12 + r() * 0.5) * (1 - t * 0.55);
    x.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},${al})`; x.beginPath(); x.arc(px, py, (0.5 + r() * 1.4) * d, 0, 6.283); x.fill();
  }
  for (let i = 0; i < 16; i++) {          // غبار نرم روی بازوها
    const t = 0.2 + r() * 0.7, a = (i % arms) * (6.283 / arms) + t * 7.2, px = cx + Math.cos(a) * t * S * 0.46, py = cx + Math.sin(a) * t * S * 0.46, g = x.createRadialGradient(px, py, 0, px, py, S * 0.07);
    g.addColorStop(0, `rgba(${cool},.07)`); g.addColorStop(1, `rgba(${cool},0)`); x.fillStyle = g; x.fillRect(px - S * 0.07, py - S * 0.07, S * 0.14, S * 0.14);
  }
  c.style.cssText = `inline-size:${size}px;block-size:${size}px`;
  return c;
}

// ---------- لایه‌ی کهکشانیِ پس‌زمینه‌ی کل برنامه (آرام و کم‌نور)
const ZONES = { home: "home", talk: "talk", mem: "mem", us: "us", together: "together", me: "me" };
let layer = null;
function _unused1() {
  if (layer || document.getElementById("cosmos")) return;
  layer = document.createElement("div"); layer.id = "cosmos"; layer.setAttribute("aria-hidden", "true"); layer.dataset.zone = "home";
  const g = document.createElement("div"); g.className = "cz-galaxy"; g.append(galaxy({ size: 640, seed: 21 }));
  const a = document.createElement("div"); a.className = "cz-planet cz-a"; a.append(planet({ size: 220, kind: "ember", seed: 5, ring: true, moons: 1, tilt: -16 }));
  const b = document.createElement("div"); b.className = "cz-planet cz-b"; b.append(planet({ size: 120, kind: "sage", seed: 9, speed: 1.4 }));
  const c = document.createElement("div"); c.className = "cz-planet cz-c"; c.append(planet({ size: 90, kind: "violet", seed: 3, speed: 0.8 }));
  layer.append(g, a, b, c);
  const nebula = document.querySelector(".nebula"); (nebula?.after(layer)) || document.body.prepend(layer);
}
/** منطقه‌ی فعلی (گروه منو) را به لایه می‌گوید تا سیاره‌ها آرام جابه‌جا شوند */
function _unused2(route) {
  if (!layer) return; const r = String(route).split("/")[0];
  const map = { home: "home", letters: "talk", pigeon: "talk", moments: "talk", feelings: "talk", vault: "talk", gallery: "mem", music: "mem", keepsakes: "mem", timeline: "us", map: "us", time: "us", sky: "us", constellation: "us", cycle: "us", missions: "together", dreams: "together", journal: "together", advisor: "together", wrapped: "together", settings: "me", admin: "me" };
  layer.dataset.zone = ZONES[map[r]] || "home";
}

window.Cosmos = { planet, galaxy };
// ستاره‌های ثابت (بذردار) برای ماکاپ‌ها
function starfield(canvas, { seed = 5, n = 220 } = {}) {
  const el = canvas.parentElement, W = el.clientWidth || 1440, H = el.clientHeight || 900; canvas.width = W; canvas.height = H;
  const c = canvas.getContext("2d"), r = rng(seed);
  for (let i = 0; i < n; i++) {
    const x = r() * W, y = r() * H, z = r(), rad = 0.4 + z * 1.3, k = r(), col = k < 0.62 ? "254,232,176" : k < 0.85 ? "249,123,34" : "168,201,154";
    c.fillStyle = `rgba(${col},${0.25 + z * 0.65})`; c.beginPath(); c.arc(x, y, rad, 0, 6.283); c.fill();
    if (z > 0.9) { c.fillStyle = `rgba(${col},0.14)`; c.beginPath(); c.arc(x, y, rad * 5, 0, 6.283); c.fill(); }
  }
}
window.Cosmos.starfield = starfield;
