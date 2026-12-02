// موتور سه‌بعدی و انیمیشن زنده‌ی پت مشترک
const PAL = {
  dog:    { body: "#e8a86b", hi: "#ffe4be", sh: "#9f5b28", belly: "#fff4e2", ear: "#8f4e21", nose: "#3d2314", cheek: "#ff8c8c" },
  cat:    { body: "#f4b183", hi: "#ffe6d0", sh: "#b56837", belly: "#fff7ee", ear: "#df9060", nose: "#ff8da1", cheek: "#ff99ac" },
  rabbit: { body: "#f4f1ee", hi: "#ffffff", sh: "#c5bbb2", belly: "#ffffff", ear: "#f9c2ce", nose: "#ff8fa3", cheek: "#ffb3c1" },
  bird:   { body: "#7cc4ff", hi: "#d6eeff", sh: "#397ab3", belly: "#eef8ff", ear: "#4ba1e6", nose: "#ffb347", cheek: "#ff9aa2" },
  fox:    { body: "#f27435", hi: "#ffbc8a", sh: "#a43b10", belly: "#fff5e8", ear: "#2d2320", nose: "#241914", cheek: "#ff8585" },
  panda:  { body: "#f6f6f6", hi: "#ffffff", sh: "#c4c9d2", belly: "#ffffff", ear: "#22242a", nose: "#22242a", cheek: "#ff9eb5" },
};

const SCALE_BY_STAGE = { baby: 0.84, young: 0.93, grown: 1.0, legend: 1.07 };
const DIRT_SPOTS = [
  { x: -18, y: -32, r: 7 }, { x: 16, y: -22, r: 8 }, { x: -4, y: -16, r: 6 },
  { x: -22, y: -74, r: 6 }, { x: 20, y: -64, r: 5.5 }, { x: 4, y: -42, r: 7.5 },
];

const dirtCountFor = (hyg) => {
  const h = hyg ?? 100;
  if (h >= 75) return 0;
  if (h >= 50) return 2;
  if (h >= 25) return 4;
  return DIRT_SPOTS.length;
};

export function createPetStage(container, initial, onInteract) {
  const cv = document.createElement("canvas");
  cv.className = "pet-cv";
  container.replaceChildren(cv);
  const c = cv.getContext("2d");

  let st = { ...initial }, W = 320, H = 260, D = Math.min(2, devicePixelRatio || 1), raf = 0, alive = true;
  let lookX = 0, lookY = 0, tx = 0, ty = 0, blink = 0, nextBlink = 2.5;
  let anim = { kind: null, until: 0, start: 0 };
  let rub = 0, rubbing = false, lastPt = null, rubCd = 0;
  let posX = 0, targetX = 0, nextWalk = 3.5;
  let bubble = { text: "", until: 0 };
  let game = null, bath = null, ball = null;
  const parts = [];

  const say = (txt, ms = 2800) => { bubble = { text: txt, until: performance.now() + ms }; };

  const spawn = (emoji, x, y, n = 5, spread = 46) => {
    for (let i = 0; i < n; i++) {
      parts.push({
        e: emoji, x: x + (Math.random() - 0.5) * spread, y: y + (Math.random() - 0.5) * 18,
        vx: (Math.random() - 0.5) * 36, vy: -36 - Math.random() * 48,
        life: 1, dec: 0.72 + Math.random() * 0.5, sz: 14 + Math.random() * 10,
      });
    }
  };

  const resize = () => {
    const r = container.getBoundingClientRect();
    if (!r.width || !r.height) return;
    W = r.width; H = r.height;
    cv.width = W * D; cv.height = H * D;
    c.setTransform(D, 0, 0, D, 0, 0);
  };
  resize();
  const ro = new ResizeObserver(resize); ro.observe(container);

  const rel = (e) => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };

  cv.addEventListener("pointermove", (e) => {
    const p = rel(e);
    tx = Math.max(-1, Math.min(1, (p.x - (W / 2 + posX)) / (W * 0.35)));
    ty = Math.max(-1, Math.min(1, (p.y - H * 0.48) / (H * 0.35)));

    if (bath) {
      bath.ptr = p;
      if (rubbing && lastPt && bath.tool === "soap") {
        const dist = Math.hypot(p.x - lastPt.x, p.y - lastPt.y);
        lastPt = p;
        const dx = p.x - W / 2, dy = p.y - H * 0.56;
        if (Math.hypot(dx, dy) < 86 && dist > 3) {
          if (Math.random() < 0.38 && bath.suds.length < 40) {
            bath.suds.push({ ox: dx + (Math.random() - 0.5) * 14, oy: dy + (Math.random() - 0.5) * 14, r: 8 + Math.random() * 9, hp: 1.0 });
            bath.soaped++;
          }
          if (Math.random() < 0.22) spawn("🫧", p.x, p.y, 1, 16);
        }
      }
      return;
    }

    if (!game && !ball && rubbing && lastPt) {
      const dist = Math.hypot(p.x - lastPt.x, p.y - lastPt.y);
      rub += dist; lastPt = p;
      if (Math.random() < 0.22) spawn("💖", p.x, p.y, 1, 14);
      if (rub > 135 && performance.now() > rubCd) {
        rub = 0; rubCd = performance.now() + 2400;
        trigger("pet"); onInteract?.("pet");
      }
    }
  });

  cv.addEventListener("pointerdown", (e) => {
    const p = rel(e);
    rubbing = true; lastPt = p; rub = 0;
    if (game) {
      for (let i = game.stars.length - 1; i >= 0; i--) {
        const s = game.stars[i];
        if (Math.hypot(p.x - s.x, p.y - s.y) < 36) { game.stars.splice(i, 1); game.score++; trigger("poke"); spawn("✨", s.x, s.y, 5, 24); break; }
      }
      return;
    }
    if (ball) {
      if (Math.hypot(p.x - ball.x, p.y - ball.y) < ball.r + 34) {
        ball.vx = (ball.x - p.x) * 8 + (Math.random() - 0.5) * 240;
        ball.vy = -260 - Math.random() * 140;
        ball.bounces++; trigger("poke"); spawn("💛", ball.x, ball.y, 3, 24);
      }
      return;
    }
    if (bath) {
      const soapPos = { x: 42, y: H - 36 }, showerHook = { x: W - 42, y: 66 };
      if (Math.hypot(p.x - showerHook.x, p.y - showerHook.y) < 34) {
        bath.tool = "shower"; bath.draggingTool = "shower"; bath.spraying = true; bath.ptr = p; return;
      }
      if (Math.hypot(p.x - soapPos.x, p.y - soapPos.y) < 34) {
        bath.tool = "soap"; bath.draggingTool = "soap"; bath.spraying = false; bath.ptr = p; return;
      }
      bath.ptr = p;
      bath.draggingTool = bath.tool;
      bath.spraying = bath.tool === "shower";
      return;
    }
    if (Math.hypot(p.x - (W / 2 + posX), p.y - H * 0.54) < 88) {
      trigger("poke");
      spawn(st.sleeping ? "💤" : "✨", p.x, p.y - 10, 3, 28);
    }
  });

  const endRub = () => {
    rubbing = false; lastPt = null;
    if (bath) { bath.draggingTool = null; bath.spraying = false; }
  };
  cv.addEventListener("pointerup", endRub);
  cv.addEventListener("pointerleave", () => { endRub(); tx = 0; ty = 0; if (bath) bath.ptr = null; });

  function trigger(kind) {
    const now = performance.now();
    const dur = { poke: 520, pet: 1400, eat: 1800, play: 1700, bath: 1600, levelup: 2300 }[kind] || 1200;
    anim = { kind, start: now, until: now + dur };
    if (kind === "eat") spawn("🍪", W / 2 + posX, H * 0.56, 7, 60);
    if (kind === "bath") spawn("🫧", W / 2, H * 0.5, 14, 120);
    if (kind === "pet") spawn("💗", W / 2 + posX, H * 0.38, 8, 70);
    if (kind === "levelup") spawn("⭐", W / 2 + posX, H * 0.4, 14, 130);
    const lines = {
      poke: ["هی! قلقلکم اومد 😆", "بپر بپر! ✨", "اینجام! 🐾"],
      pet:  ["آخ جون نوازش 💖", "خُرخُر… عاشقتم 🥹", "بازم نازَم کن!"],
      eat:  ["به‌به چه خوشمزه‌ست! 😋", "نوش جانم! 🍖", "انرژیم برگشت ✨"],
      play: ["بگیرمش! ⚽", "ایول چه بازی‌ای! 💛"],
      bath: ["آخیش تمیز و خوشبو شدم! 🫧", "برق افتادم ✨"],
      levelup: ["بزرگ‌تر شدم! 🎉⭐"],
    };
    if (lines[kind] && !st.sleeping) say(lines[kind][Math.floor(Math.random() * lines[kind].length)]);
  }

  function drawShowerHead(x, y, spraying) {
    c.save();
    c.translate(x, y);
    c.rotate(-0.45);
    // دسته‌ی فلزی سه‌بعدی (متصل مستقیم به شیلنگ)
    const hg = c.createLinearGradient(-5, 0, 5, 0);
    hg.addColorStop(0, "#64748b"); hg.addColorStop(0.5, "#f1f5f9"); hg.addColorStop(1, "#475569");
    c.fillStyle = hg;
    c.beginPath(); c.roundRect(-4.5, 0, 9, 28, 4); c.fill();
    // گردن و سرِ دوش
    const cg = c.createRadialGradient(-4, -8, 2, 0, -6, 18);
    cg.addColorStop(0, "#ffffff"); cg.addColorStop(0.55, "#cbd5e1"); cg.addColorStop(1, "#475569");
    c.fillStyle = cg;
    c.beginPath(); c.ellipse(0, -6, 16, 10, 0, 0, 6.283); c.fill();
    // صفحه‌ی خروجی آب + سوراخ‌ها
    c.fillStyle = spraying ? "#7dd3fc" : "#334155";
    c.beginPath(); c.ellipse(-2, -1, 12, 5.5, 0, 0, 6.283); c.fill();
    c.fillStyle = spraying ? "#e0f2fe" : "#94a3b8";
    for (let i = -2; i <= 2; i++) { c.beginPath(); c.arc(-2 + i * 4.2, -1, 1.1, 0, 6.283); c.fill(); }
    c.restore();
  }

  const sphere = (x, y, rx, ry, hi, base, sh) => {
    c.save(); c.translate(x, y); c.scale(1, ry / rx);
    const g = c.createRadialGradient(-rx * 0.32, -rx * 0.36, rx * 0.08, 0, 0, rx);
    g.addColorStop(0, hi); g.addColorStop(0.55, base); g.addColorStop(1, sh);
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, rx, 0, 6.283); c.fill();
    c.restore();
  };

  function drawRoom(t) {
    const worn = st.worn || [], rKey = worn.find((w) => w.startsWith("room_")) || "room_cozy";
    const hr = new Date().getHours();
    const dusk = !st.sleeping && hr >= 17 && hr <= 19;
    const night = st.sleeping || hr >= 20 || hr < 6;

    if (rKey === "room_garden") {
      const sky = c.createLinearGradient(0, 0, 0, H * 0.72);
      sky.addColorStop(0, night ? "#0e1a30" : dusk ? "#5d4a7a" : "#4a9bd9");
      sky.addColorStop(1, night ? "#1b3048" : dusk ? "#ff9e7d" : "#b8e6ff");
      c.fillStyle = sky; c.fillRect(0, 0, W, H);
      c.fillStyle = night ? "rgba(255,255,255,.12)" : "rgba(255,255,255,.78)";
      for (let i = 0; i < 3; i++) {
        const cx2 = ((t * (6 + i * 3) + i * 140) % (W + 100)) - 50, cy2 = 34 + i * 22;
        c.beginPath(); c.arc(cx2, cy2, 16, 0, 6.283); c.arc(cx2 + 15, cy2 - 5, 20, 0, 6.283); c.arc(cx2 + 32, cy2, 15, 0, 6.283); c.fill();
      }
      c.fillStyle = "#3c8c57"; c.beginPath(); c.ellipse(W * 0.25, H * 0.78, W * 0.48, H * 0.28, 0, 0, 6.283); c.fill();
      c.fillStyle = "#4ea865"; c.beginPath(); c.ellipse(W * 0.78, H * 0.8, W * 0.5, H * 0.26, 0, 0, 6.283); c.fill();
      const gr = c.createLinearGradient(0, H * 0.68, 0, H); gr.addColorStop(0, "#59b86c"); gr.addColorStop(1, "#2f7844");
      c.fillStyle = gr; c.fillRect(0, H * 0.68, W, H * 0.32);
      c.fillStyle = "#6b4426"; c.fillRect(W * 0.08, H * 0.38, 16, H * 0.35);
      sphere(W * 0.08 + 8, H * 0.34, 34, 30, "#8fe085", "#439952", "#265e33");
      sphere(W * 0.08 + 26, H * 0.4, 24, 22, "#8fe085", "#4ea85c", "#265e33");
      const fCols = ["#ff7aa8", "#ffd76a", "#ff9e57", "#c49bff", "#ff6b8b"];
      for (let i = 0; i < 9; i++) {
        const fx = W * (0.1 + i * 0.1), fy = H * (0.76 + (i % 3) * 0.05), sway = Math.sin(t * 2.2 + i) * 3;
        c.strokeStyle = "#2b6e3c"; c.lineWidth = 2; c.beginPath(); c.moveTo(fx, fy + 14); c.quadraticCurveTo(fx + sway, fy + 6, fx + sway, fy); c.stroke();
        c.fillStyle = fCols[i % fCols.length];
        for (let p = 0; p < 5; p++) { const a = (p * 6.283) / 5; c.beginPath(); c.arc(fx + sway + Math.cos(a) * 4.5, fy + Math.sin(a) * 4.5, 3.2, 0, 6.283); c.fill(); }
        c.fillStyle = "#fff4a3"; c.beginPath(); c.arc(fx + sway, fy, 2.4, 0, 6.283); c.fill();
      }
      if (!night) {
        for (let b = 0; b < 2; b++) {
          const bx = W * (0.28 + b * 0.45) + Math.sin(t * 1.3 + b * 2) * 32, by = H * 0.34 + Math.cos(t * 2.1 + b) * 16;
          const wing = 4 + Math.abs(Math.sin(t * 14 + b)) * 5;
          c.fillStyle = b ? "#ffd76a" : "#ff9ec4";
          c.beginPath(); c.ellipse(bx - 4, by, wing, 5, -0.3, 0, 6.283); c.ellipse(bx + 4, by, wing, 5, 0.3, 0, 6.283); c.fill();
        }
      }
    } else if (rKey === "room_beach") {
      const sky = c.createLinearGradient(0, 0, 0, H * 0.56);
      sky.addColorStop(0, night ? "#0c1c36" : dusk ? "#5c3c6e" : "#2e8bc0");
      sky.addColorStop(1, night ? "#1b395c" : dusk ? "#ff9e7d" : "#ffd6a5");
      c.fillStyle = sky; c.fillRect(0, 0, W, H);
      sphere(W * 0.78, H * 0.22, 24, 24, "#fffbe0", night ? "#e2e8f0" : "#ffd166", night ? "#94a3b8" : "#f4a261");
      const sea = c.createLinearGradient(0, H * 0.52, 0, H * 0.72); sea.addColorStop(0, "#1d6fa5"); sea.addColorStop(1, "#38b6c9");
      c.fillStyle = sea; c.fillRect(0, H * 0.52, W, H * 0.22);
      c.strokeStyle = "rgba(255,255,255,.45)"; c.lineWidth = 2;
      for (let w = 0; w < 3; w++) {
        const wy = H * (0.58 + w * 0.05), wx = ((t * 18 + w * 90) % (W + 60)) - 30;
        c.beginPath(); c.moveTo(wx, wy); c.quadraticCurveTo(wx + 24, wy - 4, wx + 48, wy); c.stroke();
      }
      const sand = c.createLinearGradient(0, H * 0.7, 0, H); sand.addColorStop(0, "#f2d096"); sand.addColorStop(1, "#cfa163");
      c.fillStyle = sand; c.fillRect(0, H * 0.7, W, H * 0.3);
      c.strokeStyle = "#7a5230"; c.lineWidth = 11; c.lineCap = "round";
      c.beginPath(); c.moveTo(W * 0.9, H * 0.74); c.quadraticCurveTo(W * 0.84, H * 0.5, W * 0.88, H * 0.28); c.stroke();
      c.fillStyle = "#2d8a4e";
      for (let f = 0; f < 5; f++) {
        const ang = -2.6 + f * 0.65 + Math.sin(t * 1.5 + f) * 0.06;
        c.save(); c.translate(W * 0.88, H * 0.28); c.rotate(ang); c.beginPath(); c.ellipse(22, 0, 26, 7, 0, 0, 6.283); c.fill(); c.restore();
      }
      c.font = "16px sans-serif"; c.fillText("🐚", W * 0.14, H * 0.86); c.fillText("⭐", W * 0.82, H * 0.88);
    } else if (rKey === "room_space") {
      const bg = c.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, "#050714"); bg.addColorStop(0.68, "#161136"); bg.addColorStop(1, "#261f54");
      c.fillStyle = bg; c.fillRect(0, 0, W, H);
      const neb = c.createRadialGradient(W * 0.25, H * 0.3, 10, W * 0.25, H * 0.3, W * 0.45);
      neb.addColorStop(0, "rgba(180,100,255,.26)"); neb.addColorStop(1, "transparent"); c.fillStyle = neb; c.fillRect(0, 0, W, H);
      for (let i = 0; i < 34; i++) {
        const sx = ((i * 73) % 100) / 100 * W, sy = ((i * 41) % 68) / 100 * H, tw = 0.25 + 0.75 * Math.abs(Math.sin(t * 1.6 + i));
        c.fillStyle = `rgba(255,255,255,${0.7 * tw})`; c.beginPath(); c.arc(sx, sy, 0.9 + (i % 3) * 0.55, 0, 6.283); c.fill();
      }
      c.save(); c.translate(W * 0.8, H * 0.24);
      sphere(0, 0, 18, 18, "#ffd4a3", "#e07a5f", "#6b2d3c");
      c.strokeStyle = "rgba(255,232,190,.6)"; c.lineWidth = 2.6; c.beginPath(); c.ellipse(0, 0, 32, 8, -0.3, 0, 6.283); c.stroke();
      c.restore();
      c.fillStyle = "#1f1a45"; c.fillRect(0, H * 0.74, W, H * 0.26);
      c.strokeStyle = "rgba(163,191,250,.45)"; c.lineWidth = 2; c.beginPath(); c.ellipse(W / 2, H * 0.82, W * 0.42, H * 0.1, 0, 0, 6.283); c.stroke();
    } else {
      const wall = c.createLinearGradient(0, 0, 0, H * 0.72); wall.addColorStop(0, "#24192b"); wall.addColorStop(1, "#382529");
      c.fillStyle = wall; c.fillRect(0, 0, W, H * 0.72);
      const fl = c.createLinearGradient(0, H * 0.72, 0, H); fl.addColorStop(0, "#5c3d2e"); fl.addColorStop(1, "#3d261c");
      c.fillStyle = fl; c.fillRect(0, H * 0.72, W, H * 0.28);
      c.fillStyle = night ? "#121830" : "#5b9bd5"; c.beginPath(); c.roundRect(W * 0.08, H * 0.14, 62, 68, 10); c.fill();
      c.strokeStyle = "#8c6244"; c.lineWidth = 4; c.stroke();
      c.beginPath(); c.moveTo(W * 0.08 + 31, H * 0.14); c.lineTo(W * 0.08 + 31, H * 0.14 + 68);
      c.moveTo(W * 0.08, H * 0.14 + 34); c.lineTo(W * 0.08 + 62, H * 0.14 + 34); c.stroke();
      c.fillStyle = night ? "#ffe89e" : "#ffd166"; c.beginPath(); c.arc(W * 0.08 + 46, H * 0.14 + 18, 7, 0, 6.283); c.fill();
      c.fillStyle = "#2b1e24"; c.beginPath(); c.roundRect(W * 0.74, H * 0.17, 44, 34, 6); c.fill();
      c.strokeStyle = "#b88a58"; c.lineWidth = 2.5; c.stroke();
      c.fillStyle = "#ff7a98"; c.font = "15px sans-serif"; c.textAlign = "center"; c.fillText("♥", W * 0.74 + 22, H * 0.17 + 22);
      c.fillStyle = "#6e3b46"; c.beginPath(); c.roundRect(W * 0.2, H * 0.5, W * 0.6, H * 0.26, 18); c.fill();
      c.fillStyle = "#854a57"; c.beginPath(); c.roundRect(W * 0.23, H * 0.61, W * 0.54, H * 0.14, 12); c.fill();
      c.strokeStyle = "#a3825c"; c.lineWidth = 3; c.beginPath(); c.moveTo(W * 0.88, H * 0.74); c.lineTo(W * 0.88, H * 0.44); c.stroke();
      c.fillStyle = "#f4c078";
      c.beginPath(); c.moveTo(W * 0.88 - 16, H * 0.46); c.lineTo(W * 0.88 - 10, H * 0.34); c.lineTo(W * 0.88 + 10, H * 0.34); c.lineTo(W * 0.88 + 16, H * 0.46); c.closePath(); c.fill();
      const lg = c.createRadialGradient(W * 0.88, H * 0.44, 4, W * 0.88, H * 0.44, 110);
      lg.addColorStop(0, st.sleeping ? "rgba(255,214,130,.08)" : "rgba(255,214,130,.32)"); lg.addColorStop(1, "transparent");
      c.fillStyle = lg; c.fillRect(0, 0, W, H);
      c.fillStyle = "rgba(249,123,34,.22)"; c.beginPath(); c.ellipse(W / 2, H * 0.83, W * 0.36, H * 0.1, 0, 0, 6.283); c.fill();
    }

    if (st.sleeping) { c.fillStyle = "rgba(6,10,26,.44)"; c.fillRect(0, 0, W, H); }
  }

  function drawAccessories(slot, worn, headR) {
    if (slot === "neck") {
      if (worn.includes("cape")) {
        c.fillStyle = "#c9384a";
        c.beginPath(); c.moveTo(-26, 26); c.quadraticCurveTo(0, 36, 26, 26); c.lineTo(44, 72); c.quadraticCurveTo(0, 82, -44, 72); c.closePath(); c.fill();
      }
      if (worn.includes("scarf")) {
        c.fillStyle = "#e85d5d"; c.beginPath(); c.roundRect(-30, 22, 60, 14, 7); c.fill();
        c.fillStyle = "#ff8585"; c.beginPath(); c.roundRect(10, 30, 12, 24, 5); c.fill();
      }
    }
    if (slot === "face" && worn.includes("glasses")) {
      c.strokeStyle = "#222"; c.lineWidth = 2.6; c.fillStyle = "rgba(20,25,40,.65)";
      c.beginPath(); c.roundRect(-27, -10, 22, 15, 6); c.fill(); c.stroke();
      c.beginPath(); c.roundRect(5, -10, 22, 15, 6); c.fill(); c.stroke();
      c.beginPath(); c.moveTo(-5, -3); c.lineTo(5, -3); c.stroke();
      c.fillStyle = "rgba(255,255,255,.35)"; c.fillRect(-23, -7, 6, 3); c.fillRect(9, -7, 6, 3);
    }
    if (slot === "head") {
      if (worn.includes("crown")) {
        const g = c.createLinearGradient(0, -headR - 22, 0, -headR + 4);
        g.addColorStop(0, "#fff2a6"); g.addColorStop(1, "#e5a017"); c.fillStyle = g;
        c.beginPath(); c.moveTo(-18, -headR + 3); c.lineTo(-22, -headR - 17); c.lineTo(-8, -headR - 7);
        c.lineTo(0, -headR - 22); c.lineTo(8, -headR - 7); c.lineTo(22, -headR - 17); c.lineTo(18, -headR + 3); c.closePath(); c.fill();
        c.fillStyle = "#ff5c77"; c.beginPath(); c.arc(0, -headR - 6, 3, 0, 6.283); c.fill();
      }
      if (worn.includes("hat")) {
        c.fillStyle = "#24222c"; c.beginPath(); c.ellipse(0, -headR + 2, 34, 7, 0, 0, 6.283); c.fill();
        c.beginPath(); c.roundRect(-20, -headR - 26, 40, 28, 7); c.fill();
        c.fillStyle = "#f97b22"; c.fillRect(-20, -headR - 6, 40, 5);
      }
      if (worn.includes("bow")) {
        c.fillStyle = "#ff6b9d";
        c.beginPath(); c.ellipse(22, -headR + 6, 12, 7, -0.35, 0, 6.283); c.fill();
        c.beginPath(); c.ellipse(34, -headR + 12, 12, 7, 0.35, 0, 6.283); c.fill();
        c.fillStyle = "#ffd0e0"; c.beginPath(); c.arc(28, -headR + 9, 4.5, 0, 6.283); c.fill();
      }
      if (worn.includes("flower")) {
        c.save(); c.translate(-26, -headR + 10); c.fillStyle = "#ffb7d5";
        for (let i = 0; i < 5; i++) { const a = (i * 6.283) / 5; c.beginPath(); c.arc(Math.cos(a) * 7, Math.sin(a) * 7, 5.5, 0, 6.283); c.fill(); }
        c.fillStyle = "#ffd76a"; c.beginPath(); c.arc(0, 0, 4.5, 0, 6.283); c.fill(); c.restore();
      }
      if (worn.includes("headphones")) {
        c.strokeStyle = "#333847"; c.lineWidth = 5; c.beginPath(); c.arc(0, -4, headR + 4, Math.PI * 1.08, Math.PI * 1.92); c.stroke();
        c.fillStyle = "#f97b22"; c.beginPath(); c.roundRect(-headR - 9, -12, 12, 24, 6); c.fill();
        c.beginPath(); c.roundRect(headR - 3, -12, 12, 24, 6); c.fill();
      }
    }
  }

  function frame(now) {
    if (!alive) return;
    raf = requestAnimationFrame(frame);
    if (document.hidden || !W || !H) return;
    const t = now / 1000;

    if (ball) {
      tx = Math.max(-1, Math.min(1, (ball.x - (W / 2 + posX)) / (W * 0.35)));
      ty = Math.max(-1, Math.min(1, (ball.y - H * 0.48) / (H * 0.35)));
    }
    lookX += (tx - lookX) * 0.12; lookY += (ty - lookY) * 0.12;

    if (t > nextBlink) { blink = 1; nextBlink = t + 2.4 + Math.random() * 3.2; }
    if (blink > 0) blink = Math.max(0, blink - 0.14);

    let walkBob = 0;
    if (!st.sleeping && !bath && !game) {
      if (t > nextWalk) { targetX = (Math.random() - 0.5) * Math.min(86, W * 0.24); nextWalk = t + 4.5 + Math.random() * 4; }
      const dx = targetX - posX;
      if (Math.abs(dx) > 1.5) { posX += dx * 0.016; walkBob = Math.abs(Math.sin(t * 7.5)) * 3.5; }
    } else { posX *= 0.9; }

    const pal = PAL[st.kind] || PAL.dog, worn = st.worn || [];
    const activeAnim = now < anim.until ? anim.kind : null;
    const ap = activeAnim ? (now - anim.start) / (anim.until - anim.start) : 0;

    drawRoom(t);

    const breathe = Math.sin(t * (st.sleeping ? 1.5 : 2.8));
    let jumpY = -walkBob, sqX = st.sleeping ? 1.07 : 1, sqY = st.sleeping ? 0.91 : 1;
    let tilt = st.sleeping ? 0.14 : (Math.sin(t * 1.3) * 0.03 + lookX * 0.06);
    if (activeAnim === "poke" || activeAnim === "play") {
      const bounce = Math.abs(Math.sin(ap * Math.PI * (activeAnim === "play" ? 2 : 1)));
      jumpY = -bounce * (activeAnim === "play" ? 30 : 18); sqY = 1 + bounce * 0.11; sqX = 1 - bounce * 0.07;
    } else if (activeAnim === "pet" || (!bath && rubbing)) {
      sqX = 1.05 + Math.sin(t * 12) * 0.02; sqY = 0.95; tilt = Math.sin(t * 7) * 0.08;
    } else if (activeAnim === "bath") { tilt = Math.sin(t * 20) * 0.12; }

    const sc = (SCALE_BY_STAGE[st.stage] || 1) * Math.min(W / 320, H / 250, 1.15);
    const cx = W / 2 + posX, baseY = H * 0.78;

    if (st.sleeping) {
      const cg = c.createRadialGradient(cx, baseY - 45 * sc, 10, cx, baseY - 45 * sc, (82 + breathe * 10) * sc);
      cg.addColorStop(0, "rgba(56,189,248,.28)"); cg.addColorStop(1, "transparent");
      c.fillStyle = cg; c.beginPath(); c.arc(cx, baseY - 45 * sc, 92 * sc, 0, 6.283); c.fill();
      sphere(cx, baseY + 2 * sc, 64 * sc, 18 * sc, "#8fa8ff", "#4a5d9e", "#26315e");
    } else if (st.stage === "legend") {
      const ag = c.createRadialGradient(cx, baseY - 58 * sc, 10, cx, baseY - 58 * sc, 95 * sc);
      ag.addColorStop(0, "rgba(255,215,106,.26)"); ag.addColorStop(1, "transparent");
      c.fillStyle = ag; c.beginPath(); c.arc(cx, baseY - 58 * sc, 95 * sc, 0, 6.283); c.fill();
    }

    if (bath) {
      c.fillStyle = "#d9eef7"; c.beginPath(); c.ellipse(W / 2, baseY - 20 * sc, 78 * sc, 24 * sc, 0, 0, 6.283); c.fill();
      c.fillStyle = "#7dd3fc"; c.beginPath(); c.ellipse(W / 2, baseY - 18 * sc, 70 * sc, 18 * sc, 0, 0, 6.283); c.fill();
    } else if (!st.sleeping) {
      const shScale = Math.max(0.55, 1 + jumpY / 90);
      c.fillStyle = "rgba(0,0,0,.35)";
      c.beginPath(); c.ellipse(cx, baseY + 8 * sc, 48 * sc * shScale, 12 * sc * shScale, 0, 0, 6.283); c.fill();
    }

    c.save(); c.translate(cx, baseY + jumpY); c.scale(sc * sqX, sc * sqY);

    const wagSpeed = (activeAnim === "pet" || ball || st.mood === "ecstatic" || st.mood === "happy") ? 9.5 : (st.mood === "hungry" || st.mood === "sad" ? 1.5 : 4.2);
    const wag = st.sleeping ? 0.08 : Math.sin(t * wagSpeed) * 0.35;
    if (st.kind !== "bird") {
      c.save(); c.translate(34, -22); c.rotate(wag);
      if (st.kind === "rabbit" || st.kind === "panda") sphere(8, 0, 11, 11, "#fff", pal.body, pal.sh);
      else {
        c.strokeStyle = pal.body; c.lineWidth = st.kind === "fox" ? 16 : 11; c.lineCap = "round";
        c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(22, -14, 28, -32); c.stroke();
        if (st.kind === "fox") { c.strokeStyle = "#fff"; c.lineWidth = 11; c.beginPath(); c.moveTo(22, -24); c.lineTo(28, -32); c.stroke(); }
      }
      c.restore();
    }

    if (worn.includes("cape")) drawAccessories("neck", ["cape"], 42);

    const by = -34 - breathe * 1.8;
    sphere(0, by, 40 + breathe * 1.2, 36 - breathe * 0.8, pal.hi, pal.body, pal.sh);
    sphere(0, by + 6, 25, 22, "#ffffff", pal.belly, pal.hi);

    if (st.kind === "bird") {
      const flap = (activeAnim === "play" || activeAnim === "poke" || ball) ? Math.sin(t * 22) * 0.5 : Math.sin(t * 3) * 0.1;
      for (const s of [-1, 1]) { c.save(); c.translate(s * 36, by - 4); c.rotate(s * (0.25 + flap)); sphere(s * 8, 8, 12, 22, pal.hi, pal.ear, pal.sh); c.restore(); }
    }

    const pawCol = st.kind === "panda" ? "#262830" : pal.body, pawSh = st.kind === "panda" ? "#111216" : pal.sh;
    sphere(-22, -4, 13, 10, pal.hi, pawCol, pawSh);
    sphere(22, -4, 13, 10, pal.hi, pawCol, pawSh);
    const armWave = activeAnim === "pet" || activeAnim === "play" || ball ? Math.sin(t * 14) * 6 : 0;
    sphere(-29, by + 4 - armWave, 10, 14, pal.hi, pawCol, pawSh);
    sphere(29, by + 4 + armWave, 10, 14, pal.hi, pawCol, pawSh);

    if (worn.includes("scarf")) drawAccessories("neck", ["scarf"], 42);

    const headR = st.stage === "baby" ? 44 : 41;
    c.save(); c.translate(0, -76 - breathe * 2.5); c.rotate(tilt);
    c.fillStyle = "rgba(0,0,0,.14)"; c.beginPath(); c.ellipse(0, headR - 4, 30, 8, 0, 0, 6.283); c.fill();

    const earTwitch = Math.sin(t * 3.1) > 0.96 ? 0.16 : 0;
    if (st.kind === "rabbit") {
      for (const s of [-1, 1]) {
        c.save(); c.translate(s * 18, -headR + 8); c.rotate(s * (0.14 + earTwitch));
        sphere(0, -24, 11, 28, pal.hi, pal.body, pal.sh); sphere(0, -23, 6, 20, "#ffe4ec", pal.ear, "#e39eb0"); c.restore();
      }
    } else if (st.kind === "cat" || st.kind === "fox") {
      const eh = st.kind === "fox" ? 34 : 26;
      for (const s of [-1, 1]) {
        c.save(); c.translate(s * 24, -headR + 12); c.rotate(s * (0.22 + earTwitch));
        c.fillStyle = pal.body; c.beginPath(); c.moveTo(-14, 10); c.lineTo(0, -eh); c.lineTo(14, 10); c.closePath(); c.fill();
        c.fillStyle = st.kind === "fox" ? pal.ear : "#ffb8c6";
        c.beginPath(); c.moveTo(-8, 6); c.lineTo(0, -eh + 8); c.lineTo(8, 6); c.closePath(); c.fill(); c.restore();
      }
    } else if (st.kind === "panda") {
      sphere(-28, -headR + 10, 14, 14, "#434752", pal.ear, "#111");
      sphere(28, -headR + 10, 14, 14, "#434752", pal.ear, "#111");
    } else if (st.kind === "bird") {
      sphere(0, -headR - 4, 8, 12, pal.hi, pal.ear, pal.sh); sphere(7, -headR - 1, 6, 10, pal.hi, pal.ear, pal.sh);
    }

    sphere(0, 0, headR, headR * 0.92, pal.hi, pal.body, pal.sh);

    // گوش‌های آویزان و سه‌بعدی سگ (جلوی لبه‌ی سر)
    if (st.kind === "dog") {
      const earBounce = Math.abs(jumpY) * 0.012 + earTwitch;
      for (const s of [-1, 1]) {
        c.save(); c.translate(s * (headR - 4), -12); c.rotate(s * (-0.18 - earBounce));
        sphere(s * 5, 18, 13, 25, pal.body, pal.ear, "#5c3012"); c.restore();
      }
    }

    if (st.kind === "panda") {
      c.fillStyle = "#23252b"; c.beginPath(); c.ellipse(-16, -2, 12, 10, -0.25, 0, 6.283); c.fill();
      c.beginPath(); c.ellipse(16, -2, 12, 10, 0.25, 0, 6.283); c.fill();
    } else if (st.kind === "fox") {
      c.fillStyle = pal.belly; c.beginPath(); c.ellipse(-18, 14, 18, 12, -0.2, 0, 6.283); c.fill();
      c.beginPath(); c.ellipse(18, 14, 18, 12, 0.2, 0, 6.283); c.fill();
    }

    c.fillStyle = pal.cheek; c.globalAlpha = (activeAnim === "pet" || (!bath && rubbing)) ? 0.55 : 0.28;
    c.beginPath(); c.ellipse(-24, 10, 9, 5.5, 0, 0, 6.283); c.fill();
    c.beginPath(); c.ellipse(24, 10, 9, 5.5, 0, 0, 6.283); c.fill();
    c.globalAlpha = 1;

    const happyEyes = !st.sleeping && (activeAnim === "pet" || activeAnim === "eat" || (!bath && rubbing));
    const closedEyes = st.sleeping || blink > 0.65;
    for (const s of [-1, 1]) {
      const ex = s * 15, ey = -3;
      if (closedEyes) {
        c.strokeStyle = "#231a16"; c.lineWidth = 2.6; c.lineCap = "round";
        c.beginPath(); c.arc(ex, ey + 2, 7, 0.15 * Math.PI, 0.85 * Math.PI); c.stroke();
      } else if (happyEyes) {
        c.strokeStyle = "#231a16"; c.lineWidth = 2.8; c.lineCap = "round";
        c.beginPath(); c.arc(ex, ey + 4, 7, 1.15 * Math.PI, 1.85 * Math.PI); c.stroke();
      } else {
        c.fillStyle = "#1c1512"; c.beginPath(); c.arc(ex + lookX * 3.4, ey + lookY * 2.6, 7.6, 0, 6.283); c.fill();
        c.fillStyle = "#fff"; c.beginPath(); c.arc(ex + lookX * 3.4 - 2.6, ey + lookY * 2.6 - 2.6, 2.7, 0, 6.283); c.fill();
        c.beginPath(); c.arc(ex + lookX * 3.4 + 2.2, ey + lookY * 2.6 + 2.2, 1.2, 0, 6.283); c.fill();
        if (st.energy < 25) { c.fillStyle = pal.body; c.fillRect(ex - 9, ey - 10, 18, 6); }
      }
    }

    if (st.kind === "bird") {
      c.fillStyle = pal.nose; c.beginPath(); c.moveTo(-7, 6); c.lineTo(7, 6); c.lineTo(0, 16); c.closePath(); c.fill();
    } else {
      sphere(0, 11, 13, 10, "#fff", pal.belly, pal.hi);
      c.fillStyle = pal.nose; c.beginPath(); c.ellipse(0, 7, 5, 3.6, 0, 0, 6.283); c.fill();
      c.strokeStyle = "#3a251c"; c.lineWidth = 2; c.lineCap = "round";
      if (activeAnim === "eat") {
        const chew = Math.abs(Math.sin(t * 16)) * 5;
        c.fillStyle = "#e06d7a"; c.beginPath(); c.ellipse(0, 15, 5, 2.5 + chew, 0, 0, 6.283); c.fill();
      } else if (st.mood === "hungry" || st.mood === "sad") {
        c.beginPath(); c.arc(0, 18, 5, 1.15 * Math.PI, 1.85 * Math.PI); c.stroke();
      } else {
        c.beginPath(); c.arc(-4, 12, 4, 0.1 * Math.PI, 0.9 * Math.PI); c.stroke();
        c.beginPath(); c.arc(4, 12, 4, 0.1 * Math.PI, 0.9 * Math.PI); c.stroke();
      }
    }

    if (!bath) { drawAccessories("face", worn, headR); drawAccessories("head", worn, headR); }
    c.restore();

    if (!bath) {
      const cnt = dirtCountFor(st.hygiene);
      if (cnt > 0) {
        const al = st.hygiene < 25 ? 0.68 : st.hygiene < 50 ? 0.48 : 0.28;
        c.fillStyle = `rgba(92, 62, 36, ${al})`;
        for (let i = 0; i < cnt; i++) {
          const sp = DIRT_SPOTS[i];
          c.beginPath(); c.ellipse(sp.x, sp.y, sp.r, sp.r * 0.72, i, 0, 6.283); c.fill();
        }
      }
    }
    c.restore();

    if (activeAnim === "eat") {
      const bx = cx - 40 * sc, by2 = baseY + 6 * sc;
      c.fillStyle = "#e05a47";
      c.beginPath(); c.moveTo(bx - 16, by2); c.lineTo(bx - 12, by2 - 11); c.lineTo(bx + 12, by2 - 11); c.lineTo(bx + 16, by2); c.closePath(); c.fill();
      c.fillStyle = "#f4b942"; c.beginPath(); c.ellipse(bx, by2 - 11, 12, 4, 0, 0, 6.283); c.fill();
    }

    if (bath) {
      const dt = 0.016;
      const soapPos = { x: 42, y: H - 36 }, showerHook = { x: W - 42, y: 66 };
      const showerPos = (bath.tool === "shower" && bath.ptr && (bath.draggingTool === "shower" || bath.spraying)) ? bath.ptr : showerHook;

      for (const sp of bath.dirt) {
        if (sp.hp <= 0.05) continue;
        c.fillStyle = `rgba(92, 62, 36, ${(sp.hp * 0.65).toFixed(2)})`;
        c.beginPath(); c.ellipse(W / 2 + sp.ox, H * 0.56 + sp.oy, sp.r, sp.r * 0.72, 0.4, 0, 6.283); c.fill();
      }

      for (const sd of bath.suds) {
        const rr = Math.max(2, sd.r * sd.hp);
        sphere(W / 2 + sd.ox, H * 0.56 + sd.oy, rr, rr * 0.9, "#ffffff", "#eef8ff", "#cfe9fa");
      }

      const tg = c.createLinearGradient(W / 2, baseY - 22 * sc, W / 2, baseY + 26 * sc);
      tg.addColorStop(0, "#ffffff"); tg.addColorStop(1, "#cbd5e1"); c.fillStyle = tg;
      c.beginPath(); c.moveTo(W / 2 - 76 * sc, baseY - 20 * sc); c.quadraticCurveTo(W / 2, baseY - 2 * sc, W / 2 + 76 * sc, baseY - 20 * sc);
      c.lineTo(W / 2 + 62 * sc, baseY + 22 * sc); c.quadraticCurveTo(W / 2, baseY + 34 * sc, W / 2 - 62 * sc, baseY + 22 * sc); c.closePath(); c.fill();

      c.strokeStyle = "#94a3b8"; c.lineWidth = 4.5; c.lineCap = "round";
     c.beginPath(); c.moveTo(W - 14, baseY + 4); c.quadraticCurveTo(W - 4, H * 0.54, showerPos.x + 12, showerPos.y + 24); c.stroke();
      c.fillStyle = "#475569"; c.beginPath(); c.roundRect(showerHook.x - 14, showerHook.y - 16, 28, 32, 10); c.fill();
      c.strokeStyle = bath.tool === "shower" ? "#38bdf8" : "rgba(255,255,255,.3)"; c.lineWidth = 2; c.stroke();

      c.fillStyle = "rgba(255,255,255,.16)"; c.beginPath(); c.ellipse(soapPos.x, soapPos.y + 8, 24, 10, 0, 0, 6.283); c.fill();
      c.strokeStyle = bath.tool === "soap" ? "#ff9eb5" : "rgba(255,255,255,.25)"; c.lineWidth = 2; c.stroke();

      if (bath.spraying && bath.tool === "shower") {
        const nozX = showerPos.x - 6, nozY = showerPos.y + 10;
        for (let k = 0; k < 4; k++) {
          bath.drops.push({ x: nozX + (Math.random() - 0.5) * 28, y: nozY + Math.random() * 10, vx: (Math.random() - 0.5) * 18, vy: 190 + Math.random() * 75, life: 0.65 });
        }
        for (let i = bath.suds.length - 1; i >= 0; i--) {
          const sd = bath.suds[i], sx = W / 2 + sd.ox, sy = H * 0.56 + sd.oy;
          if (Math.abs(sx - nozX) < 30 && sy > nozY - 8 && sy < nozY + 145) {
            sd.hp -= dt * 0.52;
            if (sd.hp <= 0.12) { bath.suds.splice(i, 1); if (Math.random() < 0.35) spawn("✨", sx, sy, 1, 10); }
          }
        }
        for (const sp of bath.dirt) {
          const sx = W / 2 + sp.ox, sy = H * 0.56 + sp.oy;
          if (sp.hp > 0 && Math.abs(sx - nozX) < 32 && sy > nozY - 8 && sy < nozY + 145) {
            sp.hp = Math.max(0, sp.hp - dt * 0.45);
          }
        }
        if (bath.soaped >= 14 && bath.suds.length === 0 && bath.dirt.every((d) => d.hp <= 0.08)) {
          const cb = bath.onDone; bath = null; trigger("bath"); spawn("✨", W / 2, H * 0.48, 14, 100); cb?.();
        }
      }

      if (bath) {
        for (let i = bath.drops.length - 1; i >= 0; i--) {
          const dr = bath.drops[i]; dr.x += dr.vx * dt; dr.y += dr.vy * dt; dr.life -= 0.04;
          if (dr.life <= 0) { bath.drops.splice(i, 1); continue; }
          c.fillStyle = `rgba(125,211,252,${dr.life.toFixed(2)})`;
          c.beginPath(); c.ellipse(dr.x, dr.y, 2.2, 6, 0, 0, 6.283); c.fill();
        }
        c.font = "26px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
        const spDraw = (bath.tool === "soap" && bath.ptr && rubbing) ? bath.ptr : soapPos;
        c.fillText("🧼", spDraw.x, spDraw.y);
        drawShowerHead(showerPos.x, showerPos.y, bath.spraying && bath.tool === "shower");

        c.fillStyle = "rgba(0,0,0,.64)"; c.beginPath(); c.roundRect(12, 12, W - 24, 32, 16); c.fill();
        c.fillStyle = "#fff"; c.font = "700 12px Vazirmatn,sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
        const msg = bath.soaped < 14
          ? `🧼 صابون رو روی بدنش بمال (${Math.min(100, Math.round((bath.soaped / 14) * 100))}٪)`
          : bath.tool !== "shower"
            ? `🚿 حالا دوش رو از بالا بردار و کف‌ها رو بشور!`
            : `🚿 دوش رو روی کف‌ها نگه دار (کف باقی‌مانده: ${bath.suds.length})`;
        c.fillText(msg, W / 2, 28);
      }
    }

    if (ball) {
      const left = Math.max(0, (ball.end - now) / 1000);
      ball.vy += 420 * 0.016; ball.x += ball.vx * 0.016; ball.y += ball.vy * 0.016; ball.rot += ball.vx * 0.0025;
      let hit = false;
      if (ball.x < ball.r) { ball.x = ball.r; ball.vx = Math.abs(ball.vx) * 0.92; hit = true; }
      if (ball.x > W - ball.r) { ball.x = W - ball.r; ball.vx = -Math.abs(ball.vx) * 0.92; hit = true; }
      if (ball.y < ball.r + 36) { ball.y = ball.r + 36; ball.vy = Math.abs(ball.vy) * 0.88; hit = true; }
      if (ball.y > H - ball.r - 6) { ball.y = H - ball.r - 6; ball.vy = -Math.max(220, Math.abs(ball.vy) * 0.86); ball.vx += (Math.random() - 0.5) * 90; hit = true; }
      if (hit) { ball.bounces++; trigger("play"); spawn("✨", ball.x, ball.y, 2, 18); if (Math.random() < 0.45) spawn("💛", cx, baseY - 90 * sc, 1, 30); }
      c.save(); c.translate(ball.x, ball.y); c.rotate(ball.rot);
      c.font = `${ball.r * 2}px sans-serif`; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("⚽", 0, 1); c.restore();
      c.fillStyle = "rgba(0,0,0,.55)"; c.beginPath(); c.roundRect(12, 12, 165, 30, 15); c.fill();
      c.fillStyle = "#ffd76a"; c.font = "700 12.5px Vazirmatn,sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
      c.fillText(`⚽ ضربه بزن!  ⏱ ${left.toFixed(1)}s`, 94, 27);
      if (left <= 0) { const cb = ball.onDone; ball = null; spawn("🎉", cx, H * 0.45, 10, 90); cb?.(); }
    }

    if (st.sleeping) {
      if (Math.random() < 0.025) spawn("💤", cx + 38, baseY - 105 * sc, 1, 14);
      if (Math.random() < 0.018) spawn("⚡", cx - 34, baseY - 75 * sc, 1, 18);
    }
    if (!bath && st.hygiene < 35 && !st.sleeping && Math.random() < 0.025) spawn("💨", cx + (Math.random() - 0.5) * 60, baseY - 50 * sc, 1, 10);

    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i]; p.x += p.vx * 0.016; p.y += p.vy * 0.016; p.life -= p.dec * 0.016;
      if (p.life <= 0) { parts.splice(i, 1); continue; }
      c.save(); c.globalAlpha = Math.max(0, p.life); c.font = `${p.sz}px sans-serif`; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(p.e, p.x, p.y); c.restore();
    }

    if (bubble.text && now < bubble.until && !game && !bath) {
      const al = Math.min(1, (bubble.until - now) / 400);
      c.save(); c.globalAlpha = al; c.font = "600 12.5px Vazirmatn,sans-serif";
      const tw = Math.min(W - 36, c.measureText(bubble.text).width + 24);
      const bx = Math.max(12, Math.min(W - tw - 12, cx - tw / 2)), by2 = Math.max(10, baseY - 150 * sc);
      c.fillStyle = "rgba(18,14,12,.84)"; c.strokeStyle = "rgba(255,255,255,.22)"; c.lineWidth = 1;
      c.beginPath(); c.roundRect(bx, by2, tw, 30, 15); c.fill(); c.stroke();
      c.fillStyle = "#fff5dc"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(bubble.text, bx + tw / 2, by2 + 15);
      c.restore();
    }

    if (game) {
      const left = Math.max(0, (game.end - now) / 1000);
      if (Math.random() < 0.055 && game.stars.length < 6) game.stars.push({ x: 34 + Math.random() * (W - 68), y: -16, vy: 55 + Math.random() * 55 });
      for (let i = game.stars.length - 1; i >= 0; i--) {
        const s = game.stars[i]; s.y += s.vy * 0.016;
        c.font = "26px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("⭐", s.x, s.y);
        if (s.y > H + 20) game.stars.splice(i, 1);
      }
      c.fillStyle = "rgba(0,0,0,.55)"; c.beginPath(); c.roundRect(12, 12, 134, 30, 15); c.fill();
      c.fillStyle = "#ffd76a"; c.font = "700 13px Vazirmatn,sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
      c.fillText(`⭐ ${game.score}   ⏱ ${left.toFixed(1)}s`, 79, 27);
      if (left <= 0) { const scVal = game.score, cb = game.onDone; game = null; cb?.(scVal); }
    }
  }

  raf = requestAnimationFrame(frame);
  return {
    update(next) {
      const woke = st.sleeping && next.sleeping === false;
      st = { ...st, ...next };
      if (woke) { blink = 0; nextBlink = performance.now() / 1000 + 3.0; }
    },
    trigger, say,
    startGame(onDone) { bath = null; ball = null; game = { end: performance.now() + 15000, score: 0, stars: [], onDone }; },
    startBath(onDone) {
      game = null; ball = null;
      const sc0 = (SCALE_BY_STAGE[st.stage] || 1) * Math.min(W / 320, H / 250, 1.15);
      bath = {
        tool: "soap",
        draggingTool: null,
        spraying: false,
        soaped: 0,
        suds: [],
        dirt: DIRT_SPOTS.slice(0, dirtCountFor(st.hygiene)).map((sp) => ({ ox: sp.x * sc0, oy: (sp.y + 42) * sc0, r: sp.r * sc0, hp: 1 })),
        drops: [],
        ptr: null,
        onDone,
      };
    },
    startBall(onDone) { game = null; bath = null; ball = { x: W * 0.25, y: 54, vx: 210, vy: -120, r: 16, rot: 0, bounces: 0, end: performance.now() + 10000, onDone }; },
    stop() { alive = false; cancelAnimationFrame(raf); ro.disconnect(); },
  };
}
