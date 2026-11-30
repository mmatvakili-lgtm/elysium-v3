// موتور رندر سه‌بعدی، انیمیشن زنده و مینی‌بازی ستاره‌چینی پت مشترک (HiDPI Canvas)
const PAL = {
  dog: {
    body: "#e8a86b",
    hi: "#ffe1b8",
    sh: "#a4622e",
    belly: "#fff3df",
    ear: "#9e5c2a",
    nose: "#3d2314",
    cheek: "#ff8c8c",
  },
  cat: {
    body: "#f4b183",
    hi: "#ffe4cc",
    sh: "#b86b3a",
    belly: "#fff6ec",
    ear: "#e09464",
    nose: "#ff8da1",
    cheek: "#ff99ac",
  },
  rabbit: {
    body: "#f4f1ee",
    hi: "#ffffff",
    sh: "#c9c0b8",
    belly: "#ffffff",
    ear: "#f9c6d0",
    nose: "#ff8fa3",
    cheek: "#ffb3c1",
  },
  bird: {
    body: "#7cc4ff",
    hi: "#d2ecff",
    sh: "#3c7fb8",
    belly: "#eef8ff",
    ear: "#4da3e8",
    nose: "#ffb347",
    cheek: "#ff9aa2",
  },
  fox: {
    body: "#f27435",
    hi: "#ffb987",
    sh: "#a63d12",
    belly: "#fff4e6",
    ear: "#2e2421",
    nose: "#241914",
    cheek: "#ff8585",
  },
  panda: {
    body: "#f6f6f6",
    hi: "#ffffff",
    sh: "#c7ccd4",
    belly: "#ffffff",
    ear: "#23252b",
    nose: "#23252b",
    cheek: "#ff9eb5",
  },
};

const ROOMS = {
  room_cozy: {
    top: "#201726",
    bot: "#33221c",
    floor: "#4a3326",
    lamp: "rgba(255,214,130,.24)",
  },
  room_garden: {
    top: "#152a2e",
    bot: "#24473c",
    floor: "#2f5e43",
    lamp: "rgba(168,230,175,.22)",
  },
  room_beach: {
    top: "#15324a",
    bot: "#2f6b8a",
    floor: "#c9a875",
    lamp: "rgba(255,225,150,.28)",
  },
  room_space: {
    top: "#070918",
    bot: "#181538",
    floor: "#231e4a",
    lamp: "rgba(170,150,255,.26)",
  },
};

const SCALE_BY_STAGE = { baby: 0.86, young: 0.94, grown: 1.0, legend: 1.06 };

export function createPetStage(container, initial, onInteract) {
  const cv = document.createElement("canvas");
  cv.className = "pet-cv";
  container.replaceChildren(cv);
  const c = cv.getContext("2d");

  let st = { ...initial },
    W = 320,
    H = 260,
    D = Math.min(2, devicePixelRatio || 1),
    raf = 0,
    alive = true;
  let lookX = 0,
    lookY = 0,
    tx = 0,
    ty = 0,
    blink = 0,
    nextBlink = 2.5;
  let anim = { kind: null, until: 0, start: 0 };
  let rub = 0,
    rubbing = false,
    lastPt = null,
    rubCd = 0;
  let game = null;
  const parts = [];

  const spawn = (emoji, x, y, n = 5, spread = 46) => {
    for (let i = 0; i < n; i++) {
      parts.push({
        e: emoji,
        x: x + (Math.random() - 0.5) * spread,
        y: y + (Math.random() - 0.5) * 18,
        vx: (Math.random() - 0.5) * 32,
        vy: -35 - Math.random() * 45,
        life: 1,
        dec: 0.7 + Math.random() * 0.5,
        sz: 14 + Math.random() * 10,
      });
    }
  };

  const resize = () => {
    const r = container.getBoundingClientRect();
    if (!r.width || !r.height) return;
    W = r.width;
    H = r.height;
    cv.width = W * D;
    cv.height = H * D;
    c.setTransform(D, 0, 0, D, 0, 0);
  };
  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(container);

  const rel = (e) => {
    const r = cv.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  cv.addEventListener("pointermove", (e) => {
    const p = rel(e);
    tx = Math.max(-1, Math.min(1, (p.x - W / 2) / (W * 0.35)));
    ty = Math.max(-1, Math.min(1, (p.y - H * 0.48) / (H * 0.35)));
    if (!game && rubbing && lastPt) {
      const dist = Math.hypot(p.x - lastPt.x, p.y - lastPt.y);
      rub += dist;
      lastPt = p;
      if (Math.random() < 0.22) spawn("💖", p.x, p.y, 1, 14);
      if (rub > 140 && performance.now() > rubCd) {
        rub = 0;
        rubCd = performance.now() + 2600;
        trigger("pet");
        onInteract?.("pet");
      }
    }
  });

  cv.addEventListener("pointerdown", (e) => {
    const p = rel(e);
    if (game) {
      for (let i = game.stars.length - 1; i >= 0; i--) {
        const s = game.stars[i];
        if (Math.hypot(p.x - s.x, p.y - s.y) < 34) {
          game.stars.splice(i, 1);
          game.score++;
          trigger("poke");
          spawn("✨", s.x, s.y, 5, 24);
          break;
        }
      }
      return;
    }
    rubbing = true;
    lastPt = p;
    rub = 0;
    if (Math.hypot(p.x - W / 2, p.y - H * 0.54) < 88) {
      trigger("poke");
      spawn(st.sleeping ? "💤" : "✨", p.x, p.y - 10, 3, 28);
    }
  });

  const endRub = () => {
    rubbing = false;
    lastPt = null;
  };
  cv.addEventListener("pointerup", endRub);
  cv.addEventListener("pointerleave", () => {
    endRub();
    tx = 0;
    ty = 0;
  });

  function trigger(kind) {
    const now = performance.now();
    const dur =
      {
        poke: 520,
        pet: 1400,
        eat: 1700,
        play: 2000,
        bath: 2100,
        levelup: 2200,
      }[kind] || 1200;
    anim = { kind, start: now, until: now + dur };
    if (kind === "eat") spawn("🍪", W / 2, H * 0.56, 7, 60);
    if (kind === "play") spawn("⚽", W / 2, H * 0.45, 5, 90);
    if (kind === "bath") spawn("🫧", W / 2, H * 0.5, 14, 120);
    if (kind === "pet") spawn("💗", W / 2, H * 0.38, 8, 70);
    if (kind === "levelup") spawn("⭐", W / 2, H * 0.4, 14, 130);
  }

  const sphere = (x, y, rx, ry, hi, base, sh) => {
    c.save();
    c.translate(x, y);
    c.scale(1, ry / rx);
    const g = c.createRadialGradient(
      -rx * 0.32,
      -rx * 0.36,
      rx * 0.08,
      0,
      0,
      rx,
    );
    g.addColorStop(0, hi);
    g.addColorStop(0.55, base);
    g.addColorStop(1, sh);
    c.fillStyle = g;
    c.beginPath();
    c.arc(0, 0, rx, 0, 6.283);
    c.fill();
    c.restore();
  };

  function drawRoom(t) {
    const worn = st.worn || [];
    const rKey = worn.find((w) => w.startsWith("room_")) || "room_cozy";
    const rm = ROOMS[rKey] || ROOMS.room_cozy;
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, rm.top);
    g.addColorStop(0.7, rm.bot);
    g.addColorStop(1, rm.floor);
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);

    const lx = W * 0.5,
      ly = H * 0.25;
    const lg = c.createRadialGradient(lx, ly, 10, lx, ly, W * 0.65);
    lg.addColorStop(0, st.sleeping ? "rgba(120,150,255,.12)" : rm.lamp);
    lg.addColorStop(1, "transparent");
    c.fillStyle = lg;
    c.fillRect(0, 0, W, H);

    if (rKey === "room_space" || st.sleeping) {
      for (let i = 0; i < 22; i++) {
        const sx = (((i * 67) % 100) / 100) * W,
          sy = (((i * 41) % 58) / 100) * H;
        const tw = 0.25 + 0.75 * Math.abs(Math.sin(t * 1.4 + i));
        c.fillStyle = `rgba(255,255,255,${0.55 * tw})`;
        c.beginPath();
        c.arc(sx, sy, 1 + (i % 2) * 0.8, 0, 6.283);
        c.fill();
      }
    }
    c.fillStyle = "rgba(0,0,0,.18)";
    c.beginPath();
    c.ellipse(W / 2, H * 0.86, W * 0.62, H * 0.16, 0, 0, 6.283);
    c.fill();
    if (st.sleeping) {
      c.fillStyle = "rgba(5,8,22,.36)";
      c.fillRect(0, 0, W, H);
    }
  }

  function drawAccessories(slot, worn, headR) {
    if (slot === "neck") {
      if (worn.includes("cape")) {
        c.fillStyle = "#c9384a";
        c.beginPath();
        c.moveTo(-26, 26);
        c.quadraticCurveTo(0, 36, 26, 26);
        c.lineTo(44, 72);
        c.quadraticCurveTo(0, 82, -44, 72);
        c.closePath();
        c.fill();
      }
      if (worn.includes("scarf")) {
        c.fillStyle = "#e85d5d";
        c.beginPath();
        c.roundRect(-30, 22, 60, 14, 7);
        c.fill();
        c.fillStyle = "#ff8585";
        c.beginPath();
        c.roundRect(10, 30, 12, 24, 5);
        c.fill();
      }
    }
    if (slot === "face" && worn.includes("glasses")) {
      c.strokeStyle = "#222";
      c.lineWidth = 2.6;
      c.fillStyle = "rgba(20,25,40,.65)";
      c.beginPath();
      c.roundRect(-27, -10, 22, 15, 6);
      c.fill();
      c.stroke();
      c.beginPath();
      c.roundRect(5, -10, 22, 15, 6);
      c.fill();
      c.stroke();
      c.beginPath();
      c.moveTo(-5, -3);
      c.lineTo(5, -3);
      c.stroke();
      c.fillStyle = "rgba(255,255,255,.35)";
      c.fillRect(-23, -7, 6, 3);
      c.fillRect(9, -7, 6, 3);
    }
    if (slot === "head") {
      if (worn.includes("crown")) {
        const g = c.createLinearGradient(0, -headR - 22, 0, -headR + 4);
        g.addColorStop(0, "#fff2a6");
        g.addColorStop(1, "#e5a017");
        c.fillStyle = g;
        c.beginPath();
        c.moveTo(-18, -headR + 3);
        c.lineTo(-22, -headR - 17);
        c.lineTo(-8, -headR - 7);
        c.lineTo(0, -headR - 22);
        c.lineTo(8, -headR - 7);
        c.lineTo(22, -headR - 17);
        c.lineTo(18, -headR + 3);
        c.closePath();
        c.fill();
        c.fillStyle = "#ff5c77";
        c.beginPath();
        c.arc(0, -headR - 6, 3, 0, 6.283);
        c.fill();
      }
      if (worn.includes("hat")) {
        c.fillStyle = "#24222c";
        c.beginPath();
        c.ellipse(0, -headR + 2, 34, 7, 0, 0, 6.283);
        c.fill();
        c.beginPath();
        c.roundRect(-20, -headR - 26, 40, 28, 7);
        c.fill();
        c.fillStyle = "#f97b22";
        c.fillRect(-20, -headR - 6, 40, 5);
      }
      if (worn.includes("bow")) {
        c.fillStyle = "#ff6b9d";
        c.beginPath();
        c.ellipse(22, -headR + 6, 12, 7, -0.35, 0, 6.283);
        c.fill();
        c.beginPath();
        c.ellipse(34, -headR + 12, 12, 7, 0.35, 0, 6.283);
        c.fill();
        c.fillStyle = "#ffd0e0";
        c.beginPath();
        c.arc(28, -headR + 9, 4.5, 0, 6.283);
        c.fill();
      }
      if (worn.includes("flower")) {
        c.save();
        c.translate(-26, -headR + 10);
        c.fillStyle = "#ffb7d5";
        for (let i = 0; i < 5; i++) {
          const a = (i * 6.283) / 5;
          c.beginPath();
          c.arc(Math.cos(a) * 7, Math.sin(a) * 7, 5.5, 0, 6.283);
          c.fill();
        }
        c.fillStyle = "#ffd76a";
        c.beginPath();
        c.arc(0, 0, 4.5, 0, 6.283);
        c.fill();
        c.restore();
      }
      if (worn.includes("headphones")) {
        c.strokeStyle = "#333847";
        c.lineWidth = 5;
        c.beginPath();
        c.arc(0, -4, headR + 4, Math.PI * 1.08, Math.PI * 1.92);
        c.stroke();
        c.fillStyle = "#f97b22";
        c.beginPath();
        c.roundRect(-headR - 9, -12, 12, 24, 6);
        c.fill();
        c.beginPath();
        c.roundRect(headR - 3, -12, 12, 24, 6);
        c.fill();
      }
    }
  }

  function frame(now) {
    if (!alive) return;
    raf = requestAnimationFrame(frame);
    if (document.hidden || !W || !H) return;
    const t = now / 1000;
    lookX += (tx - lookX) * 0.1;
    lookY += (ty - lookY) * 0.1;

    if (t > nextBlink) {
      blink = 1;
      nextBlink = t + 2.4 + Math.random() * 3.2;
    }
    if (blink > 0) blink = Math.max(0, blink - 0.14);

    const pal = PAL[st.kind] || PAL.dog;
    const worn = st.worn || [];
    const activeAnim = now < anim.until ? anim.kind : null;
    const ap = activeAnim ? (now - anim.start) / (anim.until - anim.start) : 0;

    drawRoom(t);

    const breathe = Math.sin(t * (st.sleeping ? 1.6 : 2.8));
    let jumpY = 0,
      sqX = 1,
      sqY = 1,
      tilt = Math.sin(t * 1.3) * 0.03 + lookX * 0.06;
    if (activeAnim === "poke" || activeAnim === "play") {
      const bounce = Math.abs(
        Math.sin(ap * Math.PI * (activeAnim === "play" ? 3 : 1)),
      );
      jumpY = -bounce * (activeAnim === "play" ? 34 : 20);
      sqY = 1 + bounce * 0.12;
      sqX = 1 - bounce * 0.08;
    } else if (activeAnim === "pet" || rubbing) {
      sqX = 1.05 + Math.sin(t * 12) * 0.02;
      sqY = 0.95;
      tilt = Math.sin(t * 7) * 0.08;
    } else if (activeAnim === "bath") {
      tilt = Math.sin(t * 22) * 0.12;
    }

    const sc =
      (SCALE_BY_STAGE[st.stage] || 1) * Math.min(W / 320, H / 250, 1.15);
    const cx = W / 2,
      baseY = H * 0.78;

    if (st.stage === "legend") {
      const ag = c.createRadialGradient(
        cx,
        baseY - 58 * sc,
        10,
        cx,
        baseY - 58 * sc,
        95 * sc,
      );
      ag.addColorStop(0, "rgba(255,215,106,.26)");
      ag.addColorStop(1, "transparent");
      c.fillStyle = ag;
      c.beginPath();
      c.arc(cx, baseY - 58 * sc, 95 * sc, 0, 6.283);
      c.fill();
    }

    const shScale = Math.max(0.55, 1 + jumpY / 90);
    c.fillStyle = "rgba(0,0,0,.35)";
    c.beginPath();
    c.ellipse(
      cx,
      baseY + 8 * sc,
      48 * sc * shScale,
      12 * sc * shScale,
      0,
      0,
      6.283,
    );
    c.fill();

    c.save();
    c.translate(cx, baseY + jumpY);
    c.scale(sc * sqX, sc * sqY);

    const wagSpeed =
      activeAnim === "pet" || st.mood === "ecstatic" || st.mood === "happy"
        ? 9
        : st.mood === "hungry" || st.mood === "sad"
          ? 1.5
          : 4.2;
    const wag = st.sleeping ? 0.1 : Math.sin(t * wagSpeed) * 0.35;
    if (st.kind !== "bird") {
      c.save();
      c.translate(34, -22);
      c.rotate(wag);
      if (st.kind === "rabbit" || st.kind === "panda") {
        sphere(8, 0, 11, 11, "#fff", pal.body, pal.sh);
      } else {
        c.strokeStyle = pal.body;
        c.lineWidth = st.kind === "fox" ? 16 : 11;
        c.lineCap = "round";
        c.beginPath();
        c.moveTo(0, 0);
        c.quadraticCurveTo(22, -14, 28, -32);
        c.stroke();
        if (st.kind === "fox") {
          c.strokeStyle = "#fff";
          c.lineWidth = 11;
          c.beginPath();
          c.moveTo(22, -24);
          c.lineTo(28, -32);
          c.stroke();
        }
      }
      c.restore();
    }

    if (worn.includes("cape")) drawAccessories("neck", ["cape"], 42);

    const by = -34 - breathe * 1.8;
    sphere(
      0,
      by,
      40 + breathe * 1.2,
      36 - breathe * 0.8,
      pal.hi,
      pal.body,
      pal.sh,
    );
    sphere(0, by + 6, 25, 22, "#ffffff", pal.belly, pal.hi);

    if (st.kind === "bird") {
      const flap =
        activeAnim === "play" || activeAnim === "poke"
          ? Math.sin(t * 24) * 0.55
          : Math.sin(t * 3) * 0.1;
      for (const s of [-1, 1]) {
        c.save();
        c.translate(s * 36, by - 4);
        c.rotate(s * (0.25 + flap));
        sphere(s * 8, 8, 12, 22, pal.hi, pal.ear, pal.sh);
        c.restore();
      }
    }

    const pawCol = st.kind === "panda" ? "#262830" : pal.body;
    const pawSh = st.kind === "panda" ? "#111216" : pal.sh;
    sphere(-22, -4, 13, 10, pal.hi, pawCol, pawSh);
    sphere(22, -4, 13, 10, pal.hi, pawCol, pawSh);
    const armWave =
      activeAnim === "pet" || activeAnim === "play" ? Math.sin(t * 14) * 6 : 0;
    sphere(-29, by + 4 - armWave, 10, 14, pal.hi, pawCol, pawSh);
    sphere(29, by + 4 + armWave, 10, 14, pal.hi, pawCol, pawSh);

    if (worn.includes("scarf")) drawAccessories("neck", ["scarf"], 42);

    const headR = st.stage === "baby" ? 44 : 41;
    c.save();
    c.translate(0, -76 - breathe * 2.5);
    c.rotate(tilt);

    c.fillStyle = "rgba(0,0,0,.14)";
    c.beginPath();
    c.ellipse(0, headR - 4, 30, 8, 0, 0, 6.283);
    c.fill();

    const earTwitch = Math.sin(t * 3.1) > 0.96 ? 0.16 : 0;
    if (st.kind === "rabbit") {
      for (const s of [-1, 1]) {
        c.save();
        c.translate(s * 18, -headR + 8);
        c.rotate(s * (0.14 + earTwitch));
        sphere(0, -24, 11, 28, pal.hi, pal.body, pal.sh);
        sphere(0, -23, 6, 20, "#ffe4ec", pal.ear, "#e39eb0");
        c.restore();
      }
    } else if (st.kind === "dog") {
      for (const s of [-1, 1]) {
        c.save();
        c.translate(s * 34, -10);
        c.rotate(s * (0.28 + earTwitch));
        sphere(0, 14, 13, 24, pal.body, pal.ear, "#6e3d19");
        c.restore();
      }
    } else if (st.kind === "cat" || st.kind === "fox") {
      const eh = st.kind === "fox" ? 34 : 26;
      for (const s of [-1, 1]) {
        c.save();
        c.translate(s * 24, -headR + 12);
        c.rotate(s * (0.22 + earTwitch));
        c.fillStyle = pal.body;
        c.beginPath();
        c.moveTo(-14, 10);
        c.lineTo(0, -eh);
        c.lineTo(14, 10);
        c.closePath();
        c.fill();
        c.fillStyle = st.kind === "fox" ? pal.ear : "#ffb8c6";
        c.beginPath();
        c.moveTo(-8, 6);
        c.lineTo(0, -eh + 8);
        c.lineTo(8, 6);
        c.closePath();
        c.fill();
        c.restore();
      }
    } else if (st.kind === "panda") {
      sphere(-28, -headR + 10, 14, 14, "#434752", pal.ear, "#111");
      sphere(28, -headR + 10, 14, 14, "#434752", pal.ear, "#111");
    } else if (st.kind === "bird") {
      sphere(0, -headR - 4, 8, 12, pal.hi, pal.ear, pal.sh);
      sphere(7, -headR - 1, 6, 10, pal.hi, pal.ear, pal.sh);
    }

    sphere(0, 0, headR, headR * 0.92, pal.hi, pal.body, pal.sh);

    if (st.kind === "panda") {
      c.fillStyle = "#23252b";
      c.beginPath();
      c.ellipse(-16, -2, 12, 10, -0.25, 0, 6.283);
      c.fill();
      c.beginPath();
      c.ellipse(16, -2, 12, 10, 0.25, 0, 6.283);
      c.fill();
    } else if (st.kind === "fox") {
      c.fillStyle = pal.belly;
      c.beginPath();
      c.ellipse(-18, 14, 18, 12, -0.2, 0, 6.283);
      c.fill();
      c.beginPath();
      c.ellipse(18, 14, 18, 12, 0.2, 0, 6.283);
      c.fill();
    }

    c.fillStyle = pal.cheek;
    c.globalAlpha = activeAnim === "pet" || rubbing ? 0.55 : 0.28;
    c.beginPath();
    c.ellipse(-24, 10, 9, 5.5, 0, 0, 6.283);
    c.fill();
    c.beginPath();
    c.ellipse(24, 10, 9, 5.5, 0, 0, 6.283);
    c.fill();
    c.globalAlpha = 1;

    const happyEyes =
      activeAnim === "pet" ||
      activeAnim === "eat" ||
      rubbing ||
      st.mood === "ecstatic";
    const closedEyes = st.sleeping || blink > 0.55;
    for (const s of [-1, 1]) {
      const ex = s * 15,
        ey = -3;
      if (closedEyes) {
        c.strokeStyle = "#231a16";
        c.lineWidth = 2.6;
        c.lineCap = "round";
        c.beginPath();
        c.arc(ex, ey + 2, 7, 0.15 * Math.PI, 0.85 * Math.PI);
        c.stroke();
      } else if (happyEyes) {
        c.strokeStyle = "#231a16";
        c.lineWidth = 2.8;
        c.lineCap = "round";
        c.beginPath();
        c.arc(ex, ey + 4, 7, 1.15 * Math.PI, 1.85 * Math.PI);
        c.stroke();
      } else {
        c.fillStyle = "#1c1512";
        c.beginPath();
        c.arc(ex + lookX * 3.2, ey + lookY * 2.5, 7.6, 0, 6.283);
        c.fill();
        c.fillStyle = "#fff";
        c.beginPath();
        c.arc(ex + lookX * 3.2 - 2.6, ey + lookY * 2.5 - 2.6, 2.7, 0, 6.283);
        c.fill();
        c.beginPath();
        c.arc(ex + lookX * 3.2 + 2.2, ey + lookY * 2.5 + 2.2, 1.2, 0, 6.283);
        c.fill();
      }
    }

    if (st.kind === "bird") {
      c.fillStyle = pal.nose;
      c.beginPath();
      c.moveTo(-7, 6);
      c.lineTo(7, 6);
      c.lineTo(0, 16);
      c.closePath();
      c.fill();
    } else {
      sphere(0, 11, 13, 10, "#fff", pal.belly, pal.hi);
      c.fillStyle = pal.nose;
      c.beginPath();
      c.ellipse(0, 7, 5, 3.6, 0, 0, 6.283);
      c.fill();
      c.strokeStyle = "#3a251c";
      c.lineWidth = 2;
      c.lineCap = "round";
      if (activeAnim === "eat") {
        const chew = Math.abs(Math.sin(t * 16)) * 5;
        c.fillStyle = "#e06d7a";
        c.beginPath();
        c.ellipse(0, 15, 5, 2.5 + chew, 0, 0, 6.283);
        c.fill();
      } else if (st.mood === "hungry" || st.mood === "sad") {
        c.beginPath();
        c.arc(0, 18, 5, 1.15 * Math.PI, 1.85 * Math.PI);
        c.stroke();
      } else {
        c.beginPath();
        c.arc(-4, 12, 4, 0.1 * Math.PI, 0.9 * Math.PI);
        c.stroke();
        c.beginPath();
        c.arc(4, 12, 4, 0.1 * Math.PI, 0.9 * Math.PI);
        c.stroke();
      }
    }

    drawAccessories("face", worn, headR);
    drawAccessories("head", worn, headR);
    c.restore();
    c.restore();

    if (st.sleeping && Math.random() < 0.025)
      spawn("💤", cx + 38, baseY - 110 * sc, 1, 14);
    if (st.hygiene < 30 && !st.sleeping && Math.random() < 0.02)
      spawn("💨", cx + (Math.random() - 0.5) * 60, baseY - 50 * sc, 1, 10);

    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.x += p.vx * 0.016;
      p.y += p.vy * 0.016;
      p.life -= p.dec * 0.016;
      if (p.life <= 0) {
        parts.splice(i, 1);
        continue;
      }
      c.save();
      c.globalAlpha = Math.max(0, p.life);
      c.font = `${p.sz}px sans-serif`;
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(p.e, p.x, p.y);
      c.restore();
    }

    if (game) {
      const left = Math.max(0, (game.end - now) / 1000);
      if (Math.random() < 0.055 && game.stars.length < 6) {
        game.stars.push({
          x: 34 + Math.random() * (W - 68),
          y: -16,
          vy: 55 + Math.random() * 55,
        });
      }
      for (let i = game.stars.length - 1; i >= 0; i--) {
        const s = game.stars[i];
        s.y += s.vy * 0.016;
        c.font = "26px sans-serif";
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.fillText("⭐", s.x, s.y);
        if (s.y > H + 20) game.stars.splice(i, 1);
      }
      c.fillStyle = "rgba(0,0,0,.55)";
      c.beginPath();
      c.roundRect(12, 12, 134, 30, 15);
      c.fill();
      c.fillStyle = "#ffd76a";
      c.font = "700 13px Vazirmatn,sans-serif";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillText(`⭐ ${game.score}   ⏱ ${left.toFixed(1)}s`, 79, 27);
      if (left <= 0) {
        const scVal = game.score,
          cb = game.onDone;
        game = null;
        cb?.(scVal);
      }
    }
  }

  raf = requestAnimationFrame(frame);
  return {
    update(next) {
      st = { ...st, ...next };
    },
    trigger,
    startGame(onDone) {
      game = { end: performance.now() + 15000, score: 0, stars: [], onDone };
    },
    stop() {
      alive = false;
      cancelAnimationFrame(raf);
      ro.disconnect();
    },
  };
}
