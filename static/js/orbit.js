// صحنه‌ی سه‌بعدی خانه: دو گوی نورانی که دور هم می‌چرخند و با یک رشته‌ی نور به هم وصل‌اند.
// وقتی همراه آنلاین است، مدار تنگ‌تر و رشته‌ی نور پرنورتر می‌شود («هم‌نوایی»).
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const hex = (h) => { const m = /^#?([0-9a-f]{6})$/i.exec(h || ""); const n = m ? parseInt(m[1], 16) : 0xf97b22; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

export function startOrbit(canvas, getState) {
  const c = canvas.getContext("2d"); let W = 0, H = 0, raf = 0, t0 = performance.now(), together = 0, alive = true, tiltX = 0.9, tiltTarget = 0.9, spin = 0;
  const dust = Array.from({ length: 70 }, () => ({ a: Math.random() * 6.283, r: 0.55 + Math.random() * 0.9, y: (Math.random() - 0.5) * 0.35, s: 0.1 + Math.random() * 0.5, z: Math.random() }));
  const trails = [[], []];
  const resize = () => { const r = canvas.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2); W = r.width; H = r.height; canvas.width = W * d; canvas.height = H * d; c.setTransform(d, 0, 0, d, 0, 0); };
  resize(); const ro = new ResizeObserver(resize); ro.observe(canvas);
  const move = (e) => { const r = canvas.getBoundingClientRect(); tiltTarget = 0.55 + ((e.clientY - r.top) / Math.max(r.height, 1)) * 0.8; };
  canvas.addEventListener("pointermove", move, { passive: true });

  const orb = (x, y, s, rgb, bright) => {
    const R = 30 * s, g = c.createRadialGradient(x, y, 0, x, y, R * 3.2);
    g.addColorStop(0, `rgba(${rgb},${0.55 * bright})`); g.addColorStop(0.35, `rgba(${rgb},${0.18 * bright})`); g.addColorStop(1, `rgba(${rgb},0)`); c.fillStyle = g; c.beginPath(); c.arc(x, y, R * 3.2, 0, 6.283); c.fill();
    const b = c.createRadialGradient(x - R * 0.3, y - R * 0.35, R * 0.1, x, y, R); b.addColorStop(0, `rgba(255,255,255,${0.95 * bright})`); b.addColorStop(0.35, `rgba(${rgb},${bright})`); b.addColorStop(1, `rgba(${rgb.map((v) => Math.round(v * 0.35))},${bright})`);
    c.fillStyle = b; c.beginPath(); c.arc(x, y, R, 0, 6.283); c.fill();
  };

  const frame = (now) => {
    if (!alive) return; raf = requestAnimationFrame(frame); if (document.hidden || !W || !H) return;
    const st = getState(), tt = (now - t0) / 1000;
    together += ((st.together ? 1 : 0) - together) * 0.03; tiltX += (tiltTarget - tiltX) * 0.04;
    spin += (0.35 + together * 0.35) * 0.016;
    const cx = W / 2, cy = H * 0.52, R = Math.min(W * 0.34, H * 0.9) * (1.15 - together * 0.4), sin = Math.sin(tiltX), cos = Math.cos(tiltX);
    c.clearRect(0, 0, W, H);
    // حلقه‌های مدار
    c.lineWidth = 1; for (let k = 0; k < 3; k++) { c.strokeStyle = `rgba(254,232,176,${0.07 - k * 0.018})`; c.beginPath(); c.ellipse(cx, cy, R * (1 + k * 0.28), R * (1 + k * 0.28) * sin, 0, 0, 6.283); c.stroke(); }
    // گرد و غبار مداری
    const items = [];
    for (const d of dust) { const a = d.a + spin * d.s, x = Math.cos(a) * R * d.r, z = Math.sin(a) * R * d.r; items.push({ z, draw: () => { const p = 1 / (1 - z / (R * 5)); c.fillStyle = `rgba(254,232,176,${0.15 + 0.35 * d.z})`; c.beginPath(); c.arc(cx + x * p, cy + (z * sin * cos * 0.0 + z * sin + d.y * R * cos) * p * 0.6, 0.8 + d.z * 1.2, 0, 6.283); c.fill(); } }); }
    // دو جرم
    const bodies = [0, 1].map((i) => {
      const a = spin * 1.2 + i * Math.PI, rr = R * (i === 1 ? 1 + (1 - together) * 0.18 : 1), x = Math.cos(a) * rr, z = Math.sin(a) * rr;
      const p = 1 / (1 - z / (R * 4)), sx = cx + x * p, sy = cy + (z * sin) * p - z * 0.0 + Math.sin(tt * 1.3 + i) * 5;
      return { i, sx, sy, s: 0.8 + 0.5 * p, z, rgb: hex(st.colors[i]), bright: i === 1 ? 0.35 + 0.65 * Math.max(together, st.hasPartner ? 0.35 : 0) : 1 };
    });
    // رشته‌ی نور
    const [A, B] = bodies, mx = (A.sx + B.sx) / 2, my = (A.sy + B.sy) / 2 - H * (0.12 + together * 0.1) - Math.sin(tt * 1.6) * 4;
    const g = c.createLinearGradient(A.sx, A.sy, B.sx, B.sy); g.addColorStop(0, `rgba(${A.rgb},${0.35 + together * 0.65})`); g.addColorStop(1, `rgba(${B.rgb},${0.2 + together * 0.8})`);
    c.lineCap = "round"; c.strokeStyle = g; c.shadowColor = `rgba(${A.rgb},.9)`; c.shadowBlur = 8 + together * 22; c.lineWidth = 1.5 + together * 2.6;
    c.beginPath(); c.moveTo(A.sx, A.sy); c.quadraticCurveTo(mx, my, B.sx, B.sy); c.stroke(); c.shadowBlur = 0;
    if (together > 0.2) for (let k = 0; k < 4; k++) { const u = (tt * 0.25 + k / 4) % 1, x = (1 - u) * (1 - u) * A.sx + 2 * (1 - u) * u * mx + u * u * B.sx, y = (1 - u) * (1 - u) * A.sy + 2 * (1 - u) * u * my + u * u * B.sy; c.fillStyle = `rgba(255,240,200,${together * (1 - Math.abs(u - 0.5))})`; c.beginPath(); c.arc(x, y, 2.4, 0, 6.283); c.fill(); }
    // دنباله + رسم با ترتیب عمق
    for (const b of bodies) { const tr = trails[b.i]; tr.push([b.sx, b.sy]); if (tr.length > 26) tr.shift(); items.push({ z: b.z, draw: () => { tr.forEach(([x, y], k) => { c.fillStyle = `rgba(${b.rgb},${(k / tr.length) * 0.18 * b.bright})`; c.beginPath(); c.arc(x, y, (k / tr.length) * 9 * b.s, 0, 6.283); c.fill(); }); orb(b.sx, b.sy, b.s, b.rgb, b.bright); } }); }
    items.sort((a, b) => a.z - b.z).forEach((it) => it.draw());
  };
  if (reduce) { frame(performance.now()); alive = false; } else raf = requestAnimationFrame(frame);
  return () => { alive = false; cancelAnimationFrame(raf); ro.disconnect(); };
}
