// موتور نقاشی بوم احساسی: قلم‌های جلوه‌دار، پاک‌کن، بازگردانی، محاسبه‌ی درصد پرشدگی و ساخت کارت تصویری.
// هر ضربه از روی «دانه‌ی تصادفی» دوباره قابل رسم است؛ پس بازگردانی و بازسازی دقیقاً همان نتیجه را می‌دهند.
export const EFFECTS = ["solid", "soft", "glow", "glitter", "hearts", "dots"];

const rng = (seed) => { let a = seed | 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
function heart(c, x, y, s) { c.beginPath(); c.moveTo(x, y + s * 0.4); c.bezierCurveTo(x - s * 1.1, y - s * 0.1, x - s * 0.6, y - s * 0.95, x, y - s * 0.4); c.bezierCurveTo(x + s * 0.6, y - s * 0.95, x + s * 1.1, y - s * 0.1, x, y + s * 0.4); c.closePath(); }
function spark(c, x, y, r) { c.beginPath(); c.moveTo(x, y - r); c.quadraticCurveTo(x, y, x + r, y); c.quadraticCurveTo(x, y, x, y + r); c.quadraticCurveTo(x, y, x - r, y); c.quadraticCurveTo(x, y, x, y - r); c.closePath(); }
function line(c, pts) {
  c.beginPath();
  if (pts.length === 1) { c.arc(pts[0][0], pts[0][1], c.lineWidth / 2, 0, 6.2832); c.fillStyle = c.strokeStyle; c.fill(); return; }
  c.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length - 1; i++) c.quadraticCurveTo(pts[i][0], pts[i][1], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2);
  const l = pts[pts.length - 1]; c.lineTo(l[0], l[1]); c.stroke();
}
function walk(pts, step, fn) {
  let acc = 0;
  if (pts.length === 1) return fn(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], d = Math.hypot(x1 - x0, y1 - y0); if (!d) continue;
    for (let pos = acc ? step - acc : 0; pos <= d; pos += step) fn(x0 + (x1 - x0) * pos / d, y0 + (y1 - y0) * pos / d);
    acc = (acc + d) % step;
  }
}
function decorate(c, st, top, hgt) {
  const r = rng(st.seed || 7), n = Math.round(hgt / 9); c.save();
  for (let i = 0; i < n; i++) {
    const x = r() * c.canvas.width, y = top + r() * hgt;
    c.fillStyle = st.effect === "hearts" ? "#fff" : (r() > 0.5 ? "#fff" : "#ffe9a8"); c.globalAlpha = 0.55 + r() * 0.4;
    if (st.effect === "hearts") { heart(c, x, y, 4 + r() * 4); c.fill(); } else if (st.effect === "dots") { c.beginPath(); c.arc(x, y, 1.5 + r() * 2, 0, 6.2832); c.fill(); } else { spark(c, x, y, 2 + r() * 3.5); c.fill(); }
  }
  c.restore();
}
// solid=true: فقط «کجا رنگ خورده» (برای محاسبه‌ی درصد)، بدون جلوه
function stroke(c, st, solid) {
  c.save(); c.lineCap = c.lineJoin = "round";
  if (st.t === "level") {
    const hgt = c.canvas.height * st.pct / 100, top = c.canvas.height - hgt;
    c.fillStyle = solid ? "#000" : st.color; c.globalAlpha = solid ? 1 : 0.92; c.fillRect(0, top, c.canvas.width, hgt);
    if (!solid && ["glitter", "hearts", "dots"].includes(st.effect)) decorate(c, st, top, hgt);
    return c.restore();
  }
  const pts = st.pts; if (!pts.length) return c.restore();
  if (st.erase) { c.globalCompositeOperation = "destination-out"; c.strokeStyle = "#000"; c.lineWidth = st.size * 1.4; line(c, pts); return c.restore(); }
  const col = solid ? "#000" : st.color, r = rng(st.seed || 1), sz = st.size; c.strokeStyle = col; c.lineWidth = sz;
  if (solid || st.effect === "solid") line(c, pts);
  else if (st.effect === "soft") { c.globalAlpha = 0.3; c.lineWidth = sz * 2; line(c, pts); c.globalAlpha = 0.9; c.lineWidth = sz; line(c, pts); }
  else if (st.effect === "glow") { c.shadowColor = col; c.shadowBlur = sz * 1.6; line(c, pts); c.shadowBlur = sz * 0.6; c.globalAlpha = 0.85; c.lineWidth = sz * 0.55; c.strokeStyle = "#fff"; line(c, pts); }
  else if (st.effect === "glitter") {
    c.globalAlpha = 0.55; line(c, pts); c.globalAlpha = 1;
    walk(pts, Math.max(5, sz * 0.55), (x, y) => { const a = r() * 6.28, d = r() * sz * 0.9; c.fillStyle = r() > 0.5 ? "#fff" : "#ffe9a8"; c.shadowColor = col; c.shadowBlur = 6; spark(c, x + Math.cos(a) * d, y + Math.sin(a) * d, 1.2 + r() * sz * 0.28); c.fill(); });
  } else if (st.effect === "hearts") { c.globalAlpha = 0.28; line(c, pts); c.globalAlpha = 1; c.fillStyle = col; walk(pts, Math.max(8, sz * 1.3), (x, y) => { heart(c, x, y, sz * (0.55 + r() * 0.35)); c.fill(); }); }
  else if (st.effect === "dots") walk(pts, Math.max(6, sz * 1.1), (x, y) => { c.fillStyle = col; c.beginPath(); c.arc(x, y, sz * (0.28 + r() * 0.25), 0, 6.2832); c.fill(); });
  c.restore();
}

const layerOf = (w, hh) => Object.assign(document.createElement("canvas"), { width: w, height: hh });

export class Surface {
  // opts: { mask: درصد پرشدگی حساب شود؟، getStyle: () => ({color,size,effect,erase}), onChange(surface, live) }
  constructor(canvas, opts = {}) {
    this.c = canvas; this.ctx = canvas.getContext("2d"); this.layer = layerOf(canvas.width, canvas.height); this.lctx = this.layer.getContext("2d");
    this.maskOn = !!opts.mask; this.getStyle = opts.getStyle; this.onChange = opts.onChange || (() => {});
    if (this.maskOn) { this.mask = layerOf(canvas.width, canvas.height); this.mctx = this.mask.getContext("2d", { willReadFrequently: true }); }
    this.strokes = []; this.redoStack = []; this.cur = null; this.pct = 0; this._t = 0;
  }
  begin(x, y) { const s = this.getStyle(); this.cur = { t: "path", pts: [[x, y]], color: s.color, size: s.size, effect: s.effect, erase: !!s.erase, seed: (Math.random() * 1e9) | 0 }; this.paint(); }
  extend(pts) {
    if (!this.cur) return;
    for (const p of pts) { const l = this.cur.pts[this.cur.pts.length - 1]; if (Math.hypot(p[0] - l[0], p[1] - l[1]) >= 1.5) this.cur.pts.push(p); }
    this.paint(); const now = Date.now(); if (this.maskOn && now - this._t > 120) { this._t = now; this.measure(true); }
  }
  end() {
    if (!this.cur) return; const st = this.cur; this.cur = null; this.strokes.push(st); this.redoStack = []; stroke(this.lctx, st);
    if (this.maskOn) { this.applyMask(st); this.measure(false); } this.paint(); this.onChange(this);
  }
  applyMask(st) { if (st.erase) { const c = this.mctx; c.save(); c.globalCompositeOperation = "destination-out"; c.strokeStyle = "#000"; c.lineCap = c.lineJoin = "round"; c.lineWidth = st.size * 1.4; line(c, st.pts); c.restore(); } else stroke(this.mctx, st, true); }
  paint() { this.ctx.clearRect(0, 0, this.c.width, this.c.height); this.ctx.drawImage(this.layer, 0, 0); if (this.cur) stroke(this.ctx, this.cur); }
  rebuild() {
    this.lctx.clearRect(0, 0, this.layer.width, this.layer.height); if (this.maskOn) this.mctx.clearRect(0, 0, this.mask.width, this.mask.height);
    for (const s of this.strokes) { stroke(this.lctx, s); if (this.maskOn) this.applyMask(s); }
    this.paint(); if (this.maskOn) this.measure(false); this.onChange(this);
  }
  undo() { if (this.strokes.length) { this.redoStack.push(this.strokes.pop()); this.rebuild(); } }
  redo() { if (this.redoStack.length) { this.strokes.push(this.redoStack.pop()); this.rebuild(); } }
  clear() { this.strokes = []; this.redoStack = []; this.rebuild(); }
  addLevel(pct, style) { this.strokes.push({ t: "level", pct, color: style.color, effect: style.effect, seed: (Math.random() * 1e9) | 0 }); this.redoStack = []; this.rebuild(); }
  get empty() { return this.strokes.length === 0; }
  measure(live) {
    let src = this.mctx;
    if (live && this.cur) {
      const tmp = layerOf(this.mask.width, this.mask.height), tc = tmp.getContext("2d", { willReadFrequently: true }); tc.drawImage(this.mask, 0, 0);
      if (this.cur.erase) { tc.globalCompositeOperation = "destination-out"; tc.strokeStyle = "#000"; tc.lineCap = "round"; tc.lineWidth = this.cur.size * 1.4; line(tc, this.cur.pts); } else stroke(tc, this.cur, true);
      src = tc;
    }
    const d = src.getImageData(0, 0, this.mask.width, this.mask.height).data; let n = 0;
    for (let i = 3; i < d.length; i += 16) if (d[i] > 100) n++;          // هر چهارمین پیکسل کافی و سریع است
    this.pct = Math.round(n / (d.length / 16) * 1000) / 10; this.onChange(this, true);
  }
}

export function bindPointer(surface) {
  const cv = surface.c; let active = null;
  const pos = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height]; };
  cv.addEventListener("pointerdown", (e) => { if (e.pointerType === "mouse" && e.button !== 0) return; active = e.pointerId; try { cv.setPointerCapture(e.pointerId); } catch {} const p = pos(e); surface.begin(p[0], p[1]); e.preventDefault(); });
  cv.addEventListener("pointermove", (e) => { if (active !== e.pointerId) return; let evs = e.getCoalescedEvents ? e.getCoalescedEvents() : []; if (!evs.length) evs = [e]; surface.extend(evs.map(pos)); e.preventDefault(); });
  const up = (e) => { if (active !== e.pointerId) return; active = null; surface.end(); };
  cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up); cv.addEventListener("contextmenu", (e) => e.preventDefault());
}

// ---------------------------------------------------------------- کارت تصویری (برای ارسال، تلگرام و اعلان)
function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
const EMOJI_FONT = '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
export async function buildCard({ free, freeSize, bg, frames, frameSize, emoji, title, pct, accent = "#F97B22", font = "Vazirmatn, Tahoma, sans-serif" }) {
  const painted = frames.filter((f) => f.pct >= 1), hasDraw = free && !free.empty;
  if (!hasDraw && !painted.length) return null;
  try { await document.fonts?.ready; } catch {}
  const W = 960, pad = 34, inner = W - 2 * pad, headH = 84, footH = 56, gap = 22, fr = frameSize[1] / frameSize[0];
  const dh = hasDraw ? Math.round(inner * freeSize[1] / freeSize[0]) : 0;
  const cols = Math.min(4, Math.max(1, painted.length)), tw = (inner - (cols - 1) * 14) / cols, ph = (tw - 16) * fr, th = ph + 16 + 74, rows = Math.ceil(painted.length / cols);
  const fh = painted.length ? rows * th + (rows - 1) * 14 : 0, H = Math.round(pad + headH + (hasDraw ? dh + gap : 0) + (painted.length ? fh + gap : 0) + footH);
  const cv = layerOf(W, H), c = cv.getContext("2d");
  const g = c.createLinearGradient(0, 0, W, H); g.addColorStop(0, "#1c2030"); g.addColorStop(1, "#0d0f16"); c.fillStyle = g; c.fillRect(0, 0, W, H);
  const glow = c.createRadialGradient(W * 0.85, 0, 10, W * 0.85, 0, W * 0.8); glow.addColorStop(0, accent + "47"); glow.addColorStop(1, accent + "00"); c.fillStyle = glow; c.fillRect(0, 0, W, H);
  c.direction = document.documentElement.dir === "ltr" ? "ltr" : "rtl"; c.textBaseline = "middle";
  const rtl = c.direction === "rtl", start = rtl ? W - pad : pad, end = rtl ? pad : W - pad;
  c.fillStyle = "#ffe9d1"; c.font = `bold 34px ${font}`; c.textAlign = rtl ? "right" : "left"; c.fillText(title, start, pad + headH / 2 - 4);
  if (emoji) { c.font = `58px ${EMOJI_FONT}`; c.textAlign = rtl ? "left" : "right"; c.fillText(emoji, end, pad + headH / 2 - 2); }
  let y = pad + headH;
  if (hasDraw) { c.save(); rr(c, pad, y, inner, dh, 22); c.clip(); c.fillStyle = bg; c.fillRect(pad, y, inner, dh); c.drawImage(free.layer, pad, y, inner, dh); c.restore(); c.strokeStyle = "rgba(255,255,255,.12)"; c.lineWidth = 2; rr(c, pad, y, inner, dh, 22); c.stroke(); y += dh + gap; }
  painted.forEach((f, i) => {
    const col = i % cols, row = Math.floor(i / cols), x = pad + (rtl ? cols - 1 - col : col) * (tw + 14), yy = y + row * (th + 14);
    c.fillStyle = "rgba(255,255,255,.06)"; rr(c, x, yy, tw, th, 18); c.fill();
    c.save(); rr(c, x + 8, yy + 8, tw - 16, ph, 12); c.clip(); c.fillStyle = "#11131b"; c.fillRect(x, yy, tw, th); c.drawImage(f.surface.layer, x + 8, yy + 8, tw - 16, ph); c.restore();
    const by = yy + 8 + ph + 26;
    c.textAlign = rtl ? "right" : "left"; c.fillStyle = "#fff"; c.font = `bold 20px ${font}, ${EMOJI_FONT}`; c.fillText(`${f.emoji} ${f.name}`, rtl ? x + tw - 14 : x + 14, by);
    c.textAlign = rtl ? "left" : "right"; c.fillStyle = f.color; c.fillText(pct(f.pct), rtl ? x + 14 : x + tw - 14, by);
    c.fillStyle = "rgba(255,255,255,.12)"; rr(c, x + 14, by + 18, tw - 28, 8, 4); c.fill();
    const bw = (tw - 28) * f.pct / 100; c.fillStyle = f.color; rr(c, rtl ? x + 14 + (tw - 28) - bw : x + 14, by + 18, bw, 8, 4); c.fill();
  });
  c.textAlign = "center"; c.fillStyle = "rgba(255,233,209,.55)"; c.font = `20px ${font}`; c.fillText("Elysium ✦", W / 2, H - footH / 2);
  return new Promise((res) => cv.toBlob(res, "image/png"));
}
