// موتور سه‌بعدی و شبیه‌ساز موجود زنده: رشد واقعی ۴مرحله‌ای (آناتومی، رنگ، راه رفتن، تغذیه)،
// تفاوت گونه‌ای از نوزادی تا بلوغ، کثیفی سراسری، دوش وکتور حرفه‌ای و اتاق‌های دکوردار.
const BASE_PAL = {
  dog:    { body: "#e8a86b", hi: "#ffe4be", sh: "#9f5b28", belly: "#fff4e2", ear: "#8f4e21", nose: "#3d2314", cheek: "#ff8c8c" },
  cat:    { body: "#f4b183", hi: "#ffe6d0", sh: "#b56837", belly: "#fff7ee", ear: "#df9060", nose: "#ff8da1", cheek: "#ff99ac" },
  rabbit: { body: "#f4f1ee", hi: "#ffffff", sh: "#c5bbb2", belly: "#ffffff", ear: "#f9c2ce", nose: "#ff8fa3", cheek: "#ffb3c1" },
  bird:   { body: "#7cc4ff", hi: "#d6eeff", sh: "#397ab3", belly: "#eef8ff", ear: "#4ba1e6", nose: "#ffb347", cheek: "#ff9aa2" },
  fox:    { body: "#f27435", hi: "#ffbc8a", sh: "#a43b10", belly: "#fff5e8", ear: "#2d2320", nose: "#241914", cheek: "#ff8585" },
  panda:  { body: "#f6f6f6", hi: "#ffffff", sh: "#c4c9d2", belly: "#ffffff", ear: "#22242a", nose: "#22242a", cheek: "#ff9eb5" },
};

const STAGE_SPEC = {
  baby:   { sc: 0.68, headR: 47, bodyRx: 32, bodyRy: 28, paw: 9.0,  headY: -64, tailLen: 0.45, earSc: 0.72, pastel: 0.24, roam: 42 },
  young:  { sc: 0.84, headR: 43, bodyRx: 37, bodyRy: 34, paw: 11.5, headY: -72, tailLen: 0.78, earSc: 0.90, pastel: 0.08, roam: 76 },
  grown:  { sc: 1.00, headR: 40, bodyRx: 42, bodyRy: 38, paw: 13.5, headY: -78, tailLen: 1.00, earSc: 1.00, pastel: 0.00, roam: 92 },
  legend: { sc: 1.10, headR: 40, bodyRx: 44, bodyRy: 40, paw: 14.5, headY: -80, tailLen: 1.12, earSc: 1.08, pastel: 0.00, roam: 98 },
};

// مختصات دقیق اکسسوری‌ها به تفکیک گونه (بر حسب ضریب headR) تا هیچ تداخلی با چشم و گوش نباشد
const ANCHOR_MAP = {
  dog:    { capY: -0.78, capTilt: -0.04, capSc: 1.00, bowX: 0.78, bowY: -0.58, bowRot: 0.45, flowerX: -0.78, flowerY: -0.58 },
  cat:    { capY: -0.82, capTilt: -0.03, capSc: 0.94, bowX: 0.72, bowY: -0.68, bowRot: 0.52, flowerX: -0.72, flowerY: -0.68 },
  rabbit: { capY: -0.80, capTilt: -0.02, capSc: 0.90, bowX: 0.68, bowY: -0.66, bowRot: 0.40, flowerX: -0.68, flowerY: -0.66 },
  bird:   { capY: -0.84, capTilt: -0.05, capSc: 0.92, bowX: 0.74, bowY: -0.56, bowRot: 0.42, flowerX: -0.74, flowerY: -0.56 },
  fox:    { capY: -0.82, capTilt: -0.03, capSc: 0.94, bowX: 0.72, bowY: -0.68, bowRot: 0.50, flowerX: -0.72, flowerY: -0.68 },
  panda:  { capY: -0.80, capTilt: -0.03, capSc: 0.98, bowX: 0.74, bowY: -0.66, bowRot: 0.48, flowerX: -0.74, flowerY: -0.66 },
};
const BOW_STAGE_SC = { baby: 0.78, young: 0.88, grown: 0.96, legend: 1.02 };

// رشد تدریجی: هر سطح کمی بزرگ‌تر و بالغ‌تر می‌شود (نه فقط پرش بین مرحله‌ها)
const STAGE_LV = { baby: [1, 6], young: [7, 13], grown: [14, 22], legend: [23, 40] };
function blendSpec(stage, lvl) {
  const a = STAGE_SPEC[stage] || STAGE_SPEC.grown, nx = STAGE_SPEC[{ baby: "young", young: "grown", grown: "legend" }[stage]], r = STAGE_LV[stage];
  if (!nx || !r || !lvl) return a;
  const k = Math.max(0, Math.min(1, (lvl - r[0]) / (r[1] - r[0] + 1))) * 0.55, o = {};
  for (const key in a) o[key] = a[key] + (nx[key] - a[key]) * k;
  return o;
}

// لکه‌ها نسبت به بدن‌اند (ux/uy بین ۱- و ۱ روی بیضی بدن) تا هیچ‌وقت روی چشم یا بیرون از بدن نیفتند
const DIRT_SPOTS = [
  { ux: -0.42, uy: 0.1, r: 7 }, { ux: 0.5, uy: 0.32, r: 7.5 }, { ux: -0.05, uy: 0.62, r: 6 },
  { ux: -0.58, uy: 0.52, r: 5.5 }, { ux: 0.56, uy: -0.05, r: 5.5 }, { ux: 0.08, uy: 0.28, r: 7 },
];

const DIRT_FACE = [                                                  // لکه‌های صورت: فقط کنار گونه/پیشانی/چانه (نسبت به بیضی سر) و زیر چشم‌ها کشیده می‌شوند
  { ux: -0.68, uy: -0.5, r: 4.6 }, { ux: 0.72, uy: -0.42, r: 4.2 }, { ux: -0.84, uy: 0.34, r: 4.6 }, { ux: 0.8, uy: 0.5, r: 4.2 }, { ux: 0.12, uy: -0.84, r: 4 }, { ux: -0.34, uy: 0.86, r: 3.8 },
];

function mixHex(hex, targetHex, t) {
  if (!t) return hex;
  const p = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const a = p(hex), b = p(targetHex);
  const c = a.map((v, i) => Math.round(v + (b[i] - v) * t));
  return "#" + c.map((v) => v.toString(16).padStart(2, "0")).join("");
}

function stagePalette(kind, stage) {
  const base = BASE_PAL[kind] || BASE_PAL.dog;
  const spc = STAGE_SPEC[stage] || STAGE_SPEC.grown;
  if (!spc.pastel) return base;
  const earMix = kind === "panda" ? 0.52 : spc.pastel;
  return {
    ...base,
    body: mixHex(base.body, "#fff6eb", spc.pastel),
    sh: mixHex(base.sh, "#e8d5c4", spc.pastel * 0.85),
    ear: mixHex(base.ear, kind === "panda" ? "#bfa8b0" : "#fff2e6", earMix),
  };
}

export function getDirtProfile(hygiene) {
  const h = hygiene ?? 100;
  if (h >= 75) return { count: 0, face: 0, alpha: 0 };
  if (h >= 50) return { count: 2, face: 1, alpha: 0.34 };
  if (h >= 25) return { count: 4, face: 3, alpha: 0.56 };
  return { count: DIRT_SPOTS.length, face: DIRT_FACE.length, alpha: 0.76 };
}

let LOW_END = (() => { try { return (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 2; } catch { return false; } })();
const stillMotion = () => { try { return !!window.ELY?.still; } catch { return false; } };

// نور واقعی روز: ۰ = شب کامل … ۱ = روز کامل (با گذار نرم صبح و عصر)
export function daylight(hr) {
  if (hr < 5 || hr >= 20.5) return 0;
  if (hr < 7) return (hr - 5) / 2;
  if (hr < 17.5) return 1;
  return 1 - (hr - 17.5) / 3;
}
function skyColors(light) {
  let top = mixHex("#0b1328", "#4a9bd9", light), bot = mixHex("#1b3048", "#b8e6ff", light);
  if (light > 0 && light < 1) { const w = (1 - Math.abs(light * 2 - 1)) * 0.75; top = mixHex(top, "#5d4a7a", w); bot = mixHex(bot, "#ff9e7d", w); }
  return { top, bot };
}
const WET = { rain: 1, drizzle: 1, storm: 1 };

export function createPetStage(container, initial, onInteract) {
  const cv = document.createElement("canvas");
  cv.className = "pet-cv";
  container.replaceChildren(cv);
  const c = cv.getContext("2d");
  { // ایموجی رنگی همیشه کاملاً مات: اگر fillStyleِ نیمه‌شفاف از رسمِ قبلی مانده باشد، ایموجی کم‌رنگ/«بلوری» می‌شود
    const ft = c.fillText.bind(c), EMOJI_ONLY = /^(?:\p{Emoji_Presentation}|\p{Emoji}\uFE0F)(?:\u200d(?:\p{Emoji_Presentation}|\p{Emoji}\uFE0F))*$/u;
    c.fillText = (txt, x, y, mw) => { if (typeof txt === "string" && EMOJI_ONLY.test(txt)) { const fs = c.fillStyle; c.fillStyle = "#fff"; ft(txt, x, y, mw); c.fillStyle = fs; } else ft(txt, x, y, mw); };
  }

  let st = { ...initial }, W = 320, H = 260, D = Math.min(2, devicePixelRatio || 1), raf = 0, alive = true;
  const mkSpring = (v = 0, k = 180, d = 14) => ({
    v, vel: 0, k, d,
    step(target, dt) {
      this.vel = (this.vel + (target - this.v) * this.k * dt) * Math.exp(-this.d * dt);
      this.v += this.vel * dt;
      return this.v;
    },
    kick(imp) { this.vel += imp; },
  });
  const spSqY = mkSpring(1, 210, 12.5), spTilt = mkSpring(0, 145, 11.5), spEar = mkSpring(0, 170, 10.5), spLean = mkSpring(0, 130, 12.5), spHeadLag = mkSpring(0, 165, 13.5);
  let lookX = 0, lookY = 0, tx = 0, ty = 0, blink = 0, nextBlink = 2.5;
  let eyeOpen = 1, pupilSc = 1, cheekAl = 0.28, prevJumpY = 0, prevPosX = 0, dustCd = 0;
  const dust = [];
  const spawnDust = (x, y, n = 2) => {
    if (LOW_END || stillMotion() || bath || st.sleeping) return;
    for (let i = 0; i < n; i++) {
      dust.push({ x: x + (Math.random() - 0.5) * 14, y: y + (Math.random() - 0.5) * 4, vx: (Math.random() - 0.5) * 24, vy: -8 - Math.random() * 14, r: 2.5 + Math.random() * 3.2, life: 1 });
    }
    if (dust.length > 24) dust.splice(0, dust.length - 24);
  };
  let anim = { kind: null, until: 0, start: 0 };
  let rub = 0, rubbing = false, lastPt = null, rubCd = 0;
  let petGeo = null, touch = null, tapLog = [], ripples = [], holdLook = 0, tickleUntil = 0, hopUntil = 0, tailBoost = 0, curious = false, purrCd = 0;
  let lampOff = false, toy = null, occShown = false;
  let posX = 0, targetX = 0, nextWalk = 3.2, walkPhase = 0;
  let bubble = { text: "", until: 0 };
  let game = null, bath = null, ball = null, mini = null;   // mini: قایم‌باشک / آشپزی
  let idle = { kind: null, start: 0, until: 0, done: false }, nextIdle = 6, thought = { e: "", until: 0 }, lastMoodFx = 0;
  const parts = [];

  const say = (txt, ms = 2800) => { bubble = { text: txt, until: performance.now() + ms }; };

  let sceneFx = null, lastSceneKey = "";
  const triggerSceneFx = (tint = "#0b0d1f") => {
    if (stillMotion()) return;
    sceneFx = { t0: performance.now(), dur: 340, tint };
  };
  const sceneIdNow = () => (bath ? "bath" : mini ? "mini:" + mini.kind : ball ? "ball" : game ? "game" : st.sleeping ? "sleep" : roomKey());
  const hexLum = (hex) => {
    if (!hex || hex.length < 7) return 0.5;
    const r = parseInt(hex.slice(1, 3), 16) / 255, g = parseInt(hex.slice(3, 5), 16) / 255, b = parseInt(hex.slice(5, 7), 16) / 255;
    return 0.299 * r + 0.587 * g + 0.114 * b;
  };
  const rimStyle = (t, bodyHex) => {
    const lum = hexLum(bodyHex), lumK = lum > 0.82 ? 0.42 : lum > 0.65 ? 0.72 : 1;
    const mk = (col, a, dir) => ({ col, a: a * lumK, dir });
    if (bath) return mk("180,235,255", 0.22, -1);
    if (st.sleeping) return bedLampOn ? mk("255,214,130", 0.18, 1) : mk("120,160,255", 0.16, -1);
    const rk = roomKey(), dNow = new Date(), lt = daylight(dNow.getHours() + dNow.getMinutes() / 60);
    if (rk === "room_winter") return mk("255,152,68", 0.16 + Math.sin(t * 8) * 0.025, 1);
    if (rk === "room_space") return mk("155,180,255", 0.24 + Math.sin(t * 2.2) * 0.03, 0);
    if (rk === "room_library") return mk("255,210,120", 0.16, 0);
    if (rk === "room_beach" || rk === "room_garden") return lt > 0.35 ? mk("255,238,175", 0.16 * lt, 1) : mk("155,195,255", 0.16, -1);
    return !lampOff ? mk("255,214,135", 0.15 + 0.08 * (1 - lt), 1) : mk("145,175,255", 0.14, -1);
  };
  const drawRimOn = (x, y, rx, ry, rim) => {
    if (!rim || rim.a <= 0.015 || LOW_END) return;
    c.save();
    c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, 6.283); c.clip();
    const ox = rim.dir === 0 ? 0 : -rim.dir * rx * 0.24, oy = rim.dir === 0 ? ry * 0.18 : ry * 0.08;
    const g = c.createRadialGradient(x + ox, y + oy, rx * 0.62, x + ox, y + oy, rx * 1.12);
    g.addColorStop(0, `rgba(${rim.col},0)`);
    g.addColorStop(0.76, `rgba(${rim.col},0)`);
    g.addColorStop(1, `rgba(${rim.col},${rim.a.toFixed(3)})`);
    c.fillStyle = g; c.fillRect(x - rx - 2, y - ry - 2, rx * 2 + 4, ry * 2 + 4);
    c.strokeStyle = `rgba(${rim.col},${Math.min(0.42, rim.a * 1.45).toFixed(3)})`;
    c.lineWidth = 1.7;
    const a0 = rim.dir > 0 ? -0.85 : rim.dir < 0 ? 2.25 : -2.45;
    const a1 = rim.dir > 0 ? 0.85 : rim.dir < 0 ? 4.0 : -0.7;
    c.beginPath(); c.ellipse(x, y, rx - 0.8, ry - 0.8, 0, a0, a1); c.stroke();
    c.restore();
  };
  const drawVecPart = (p, t) => {
    const s = p.sz * 0.52 * (p.life > 0.82 ? (1 - p.life) / 0.18 : Math.min(1, p.life * 1.6));
    if (s <= 0.5) return true;
    const e = p.e;
    if (e === "✨" || e === "⭐" || e === "🌟") {
      const col = e === "✨" ? "#fff6c2" : "#ffd76a";
      c.save(); c.translate(p.x, p.y); c.rotate(p.rot);
      const gl = c.createRadialGradient(0, 0, 0, 0, 0, s * 1.8);
      gl.addColorStop(0, "rgba(255,235,145,0.45)"); gl.addColorStop(1, "rgba(255,235,145,0)");
      c.fillStyle = gl; c.beginPath(); c.arc(0, 0, s * 1.8, 0, 6.283); c.fill();
      c.fillStyle = col; c.beginPath();
      c.moveTo(0, -s); c.quadraticCurveTo(0, 0, s, 0); c.quadraticCurveTo(0, 0, 0, s); c.quadraticCurveTo(0, 0, -s, 0); c.quadraticCurveTo(0, 0, 0, -s);
      c.fill(); c.restore(); return true;
    }
    if (e === "💗" || e === "💖" || e === "💛") {
      const col = e === "💛" ? "#ffd76a" : "#ff6b9d";
      c.save(); c.translate(p.x + Math.sin(t * 5 + p.ph) * 3, p.y); c.rotate(Math.sin(t * 4 + p.ph) * 0.18);
      c.fillStyle = col; c.beginPath();
      c.moveTo(0, s * 0.72);
      c.bezierCurveTo(-s * 1.25, -s * 0.05, -s * 0.95, -s * 1.05, 0, -s * 0.35);
      c.bezierCurveTo(s * 0.95, -s * 1.05, s * 1.25, -s * 0.05, 0, s * 0.72);
      c.fill();
      c.fillStyle = "rgba(255,255,255,0.45)"; c.beginPath(); c.ellipse(-s * 0.36, -s * 0.25, s * 0.2, s * 0.12, -0.5, 0, 6.283); c.fill();
      c.restore(); return true;
    }
    if (e === "🫧") {
      const r = s * 0.92;
      c.save(); c.translate(p.x + Math.sin(t * 4 + p.ph) * 4, p.y);
      const bg = c.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
      bg.addColorStop(0, "rgba(255,255,255,0.65)"); bg.addColorStop(0.55, "rgba(180,232,255,0.22)"); bg.addColorStop(1, "rgba(140,210,255,0.55)");
      c.fillStyle = bg; c.beginPath(); c.arc(0, 0, r, 0, 6.283); c.fill();
      c.strokeStyle = "rgba(255,255,255,0.65)"; c.lineWidth = 1; c.stroke();
      c.fillStyle = "#ffffff"; c.beginPath(); c.ellipse(-r * 0.32, -r * 0.34, r * 0.26, r * 0.14, -0.65, 0, 6.283); c.fill();
      c.restore(); return true;
    }
    if (e === "💤") {
      c.save(); c.translate(p.x + Math.sin(t * 2.5 + p.ph) * 5, p.y);
      c.font = `800 ${Math.round(s * 1.45)}px system-ui,sans-serif`; c.textAlign = "center"; c.textBaseline = "middle";
      c.fillStyle = "#c7d9ff"; c.fillText("Z", 0, 0); c.restore(); return true;
    }
    if (e === "💧") {
      c.save(); c.translate(p.x, p.y); c.fillStyle = "#7dd3fc"; c.beginPath();
      c.moveTo(0, -s * 0.9); c.quadraticCurveTo(s * 0.85, s * 0.25, 0, s * 0.85); c.quadraticCurveTo(-s * 0.85, s * 0.25, 0, -s * 0.9); c.fill();
      c.fillStyle = "rgba(255,255,255,0.6)"; c.beginPath(); c.arc(-s * 0.16, s * 0.12, s * 0.16, 0, 6.283); c.fill();
      c.restore(); return true;
    }
    return false;
  };
  const spawn = (emoji, x, y, n = 5, spread = 46) => {
    for (let i = 0; i < n; i++) {
      parts.push({
        e: emoji, x: x + (Math.random() - 0.5) * spread, y: y + (Math.random() - 0.5) * 18,
        vx: (Math.random() - 0.5) * 36, vy: -36 - Math.random() * 48,
        life: 1, dec: 0.72 + Math.random() * 0.5, sz: 14 + Math.random() * 10,
        rot: Math.random() * 6.283, vrot: (Math.random() - 0.5) * 3.2, ph: Math.random() * 6.283,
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
  let inView = true;
  const io = typeof IntersectionObserver === "function" ? new IntersectionObserver((es) => { inView = es[0]?.isIntersecting !== false; }, { threshold: 0.02 }) : null;
  io?.observe(container);

  const rel = (e) => { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };

  // بدن پت: سر، شکم، پاها و دم؛ لمس بیرون از این ناحیه‌ها فقط به اتاق می‌رسد
  const zoneAt = (p) => {
    const g = petGeo; if (!g) return null;
    if (Math.hypot(p.x - g.cx, p.y - g.headY) < g.headR * 1.1) return "head";
    const bx = (p.x - g.cx) / g.bodyRx, by = (p.y - g.bodyY) / g.bodyRy;
    if (bx * bx + by * by < 1) return by > 0.45 ? "feet" : "belly";
    if (g.tail && Math.hypot(p.x - g.tailX, p.y - g.tailY) < g.tailR) return "tail";
    return null;
  };
  const petProgress = (amount) => {
    rub += amount;
    if (rub > 135 && performance.now() > rubCd) { rub = 0; rubCd = performance.now() + 2400; trigger("pet"); onInteract?.("pet"); }
  };
  const lookAt = (p) => {
    tx = Math.max(-1, Math.min(1, (p.x - (W / 2 + posX)) / (W * 0.35)));
    ty = Math.max(-1, Math.min(1, (p.y - H * 0.48) / (H * 0.35)));
  };
  // ضربه‌ی سریع روی پت (با نوازش فرق دارد): واکنش بسته به بخش بدن
  function onTapPet(p, zone) {
    const now = performance.now();
    if (st.sleeping) { trigger("poke"); spawn("💤", p.x, p.y - 10, 3, 28); onInteract?.("tap"); return; }
    tapLog = tapLog.filter((x) => now - x < 1800); tapLog.push(now);
    if (tapLog.length >= (st.trait === "shy" ? 3 : 5)) {                      // زیادی اذیتش کردی (خجالتی‌ها زودتر)
      tapLog = []; spawn(st.trait === "shy" ? "🙈" : "💢", p.x, p.y - 14, 2, 22); say(st.trait === "shy" ? "خجالت می‌کشم… 🙈" : "اذیت نکن دیگه! 😤", 2200);
      targetX = (Math.random() < 0.5 ? -1 : 1) * Math.min(STAGE_SPEC[st.stage]?.roam || 80, W * 0.26); nextWalk = now / 1000 + 4; hopUntil = now + 500;
      onInteract?.("idle:sigh"); return;
    }
    onInteract?.("tap");
    if (zone === "head") { trigger("poke"); spSqY.kick(-2.4); spTilt.kick((p.x < (petGeo?.cx || W / 2) ? 1 : -1) * 2.1); spEar.kick(3.2); tickleUntil = now + 450; hopUntil = now + 360; spawn("💫", p.x, p.y - 12, 4, 26); spawn("❗", p.x + 14, p.y - 26, 1, 16); if (Math.random() < 0.6) say(["بوپ! 😳", "هی! سَرَمه 🙈", "چیه؟ 👀"][Math.floor(Math.random() * 3)], 1800); }
    else if (zone === "belly") { spSqY.kick(-3.1); spTilt.kick(1.5); spEar.kick(2.0); tickleUntil = now + 800; spawn("🤭", p.x, p.y - 12, 2, 22); say(["هه‌هه قلقلکم میاد! 🤭", "نکن نکن! 😂"][Math.floor(Math.random() * 2)], 1800); }
    else if (zone === "feet") { spSqY.kick(2.8); spEar.kick(-2.6); hopUntil = now + 520; spawn("🐾", p.x, p.y, 2, 18); if (Math.random() < 0.5) say("پاهام! 🐾", 1500); }
    else if (zone === "tail") { spTilt.kick(-1.9); spSqY.kick(1.6); tailBoost = now + 1600; spawn("💫", p.x, p.y - 8, 3, 22); say("دُمم! 😆", 1600); }
  }
  // اشیای قابل لمس اتاق (ساعت، پنجره، لامپ، قاب عکس، شومینه، کتاب‌ها)
  const WX_LINE = { clear: "هوا آفتابیه ☀️", cloud: "هوا ابریه ☁️", rain: "بارون میاد 🌧️ خوبه تو خونه‌ایم", drizzle: "نم‌نم بارونه 🌦️", storm: "رعد و برقه! بغلم کن 😨", snow: "برف میاد ❄️ بریم بازی؟", fog: "هوا مه‌آلوده‌ست 🌫️" };
  function objectAt(p) {
    const rk = (st.worn || []).find((w) => w.startsWith("room_")) || "room_cozy";
    const inR = (x, y, w, h) => p.x >= x && p.x <= x + w && p.y >= y && p.y <= y + h;
    if (rk === "room_cozy") {
      if (Math.hypot(p.x - W * 0.5, p.y - H * 0.15) < 18) return "clock";
      if (inR(W * 0.08, H * 0.14, 62, 68)) return "window";
      if (inR(W * 0.88 - 20, H * 0.32, 40, H * 0.44)) return "lamp";
      if (inR(W * 0.74, H * 0.17, 44, 34)) return "picture";
    } else if (rk === "room_winter") {
      if (inR(W * 0.07, H * 0.12, 78, 82)) return "window";
      if (inR(W * 0.64, H * 0.3, W * 0.29, H * 0.44)) return "fire";
    } else if (rk === "room_library") {
      if (inR(W * 0.36, H * 0.14, W * 0.28, H * 0.34)) return "window";
      if (inR(W * 0.03, H * 0.07, W * 0.25, H * 0.66) || inR(W * 0.72, H * 0.07, W * 0.25, H * 0.66)) return "books";
    }
    return null;
  }
  function useObject(id, p) {
    const hr = new Date().getHours();
    if (id === "clock") { say("ساعت الان " + new Date().toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit" }) + " ⏰", 2600); }
    else if (id === "window") { if (st.world?.pigeon_flying) { spawn("🕊️", p.x, p.y, 2, 18); say("نگاه کن! یه کبوتر نامه‌بر داره تو آسمون پرواز می‌کنه 🕊️", 3000); } else say((hr >= 20 || hr < 6) && (!st.weather || st.weather === "clear") ? "شبه و آسمون پر از ستاره‌ست 🌙" : WX_LINE[st.weather] || WX_LINE.clear, 2800); }
    else if (id === "lamp") { lampOff = !lampOff; say(lampOff ? "ااای تاریک شد! 🌑" : "آخیش، روشن شد 💡", 2200); onInteract?.("idle:hop"); }
    else if (id === "picture") { spawn("💗", p.x, p.y, 5, 26); say("عکس ماست… عاشقتم 💗", 2600); }
    else if (id === "fire") { spawn("🔥", p.x, p.y, 2, 16); say("چقدر گرمه اینجا 🔥", 2400); }
    else if (id === "books") { spawn("📚", p.x, p.y, 2, 16); say("بیا یه داستان بخونیم 📖", 2400); }
  }

  // لمس جای دیگر اتاق: پت نگاه می‌کند و می‌رود همان‌جا
  function onTapRoom(p) {
    const now = performance.now();
    ripples.push({ x: p.x, y: p.y, t0: now });
    if (ripples.length > 4) ripples.shift();
    if (st.sleeping) {                                    // اتاق خواب: لمس چراغ‌خواب = خاموش/روشن
      if (Math.hypot(p.x - W * 0.84, p.y - (H * 0.76 - 50)) < 32) { bedLampOn = !bedLampOn; onInteract?.("tap"); }
      return;
    }
    const obj = objectAt(p);
    if (obj) { useObject(obj, p); onInteract?.("tap"); if (!st.sleeping) { lookAt(p); holdLook = now + 2200; } return; }
    if (st.sleeping) return;
    lookAt(p); holdLook = now + 2200;
    const range = Math.min(STAGE_SPEC[st.stage]?.roam || 80, W * 0.26);
    targetX = Math.max(-range, Math.min(range, p.x - W / 2));
    nextWalk = now / 1000 + 5; idle.kind = null; curious = Math.abs(targetX - posX) > 14;
    spawn("🐾", p.x, p.y, 1, 8);
    if (Math.random() < 0.3) say(["اومدم! 🐾", "چی اونجاست؟ 👀", "بریم ببینیم 🐾"][Math.floor(Math.random() * 3)], 1800);
    onInteract?.("tap");
  }

  cv.addEventListener("pointermove", (e) => {
    const p = rel(e);
    tx = Math.max(-1, Math.min(1, (p.x - (W / 2 + posX)) / (W * 0.35)));
    ty = Math.max(-1, Math.min(1, (p.y - H * 0.48) / (H * 0.35)));

    if (decorEdit?.drag) {
      const d = decorEdit.drag, z = ZONE_Y[d.zone] || [0.1, 0.95];
      let nx = Math.max(0.06, Math.min(0.94, p.x / W));
      let ny = Math.max(z[0], Math.min(z[1], p.y / H));
      activeSnap = null;
      if (d.zone === "free") {
        const surfs = SNAP_SURFACES[roomKey()] || [];
        for (const sf of surfs) {
          if (nx >= sf.x0 && nx <= sf.x1 && Math.abs(ny - sf.y) < 0.065) {
            ny = sf.y;
            activeSnap = sf;
            break;
          }
        }
      }
      d.x = nx; d.y = ny;
      if (Math.hypot(nx - decorEdit.x0, ny - decorEdit.y0) > 0.015) decorEdit.moved = true;
      return;
    }
    if (mini && mini.drag) { mini.drag.h.push({ x: p.x, y: p.y, t: performance.now() }); if (mini.drag.h.length > 8) mini.drag.h.shift(); }
    if (ball && ball.dragging) {
      const now = performance.now();
      (ball.h = ball.h || []).push({ x: p.x, y: p.y, t: now }); while (ball.h.length > 2 && now - ball.h[0].t > 140) ball.h.shift();
      const fv = ballFlick(now); ball.vx = fv.vx; ball.vy = fv.vy;
      ball.x = Math.max(ball.r, Math.min(W - ball.r, p.x));
      ball.y = Math.max(H * 0.56, Math.min(H - ball.r, p.y));   // توپ رو نمیشه بالا برد و توی سبد گذاشت
      ball.lastX = p.x; ball.lastY = p.y; ball.lastT = now;
      return;
    }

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

    if (!game && !ball && touch && lastPt) {
      const dist = Math.hypot(p.x - lastPt.x, p.y - lastPt.y);
      touch.moved += dist; lastPt = p;
      const inside = !!zoneAt(p);
      rubbing = inside && touch.moved > 8;
      if (rubbing) {
        touch.stroke = true;
        if (Math.random() < 0.22) spawn("💖", p.x, p.y, 1, 14);
        onInteract?.("stroke", { x: p.x / W, y: p.y / H });
        petProgress(dist);
      }
    }
  });

  // ── دکور اتاق، آورای مسیر رشد، فصل‌ها ──
  let decorEdit = null, sickSay = 0, lastFrameT = 0, dtEma = 16, slowN = 0;
  const wallImgs = new Map();
  const wallPhoto = (idx, now) => {            // عکس‌های مشترک روی قاب‌های دیوار؛ هر ۸ ثانیه عوض می‌شود
    const L = st.wall; if (!L || !L.length) return null;
    const url = L[(Math.floor(now / 8000) + idx) % L.length];
    let im = wallImgs.get(url);
    if (!im) { im = new Image(); im.onload = () => { im._ok = true; }; im.src = url; wallImgs.set(url, im); }
    return im._ok ? im : null;
  };
  const drawPhotoIn = (x, y, w, h, idx) => {
    const im = wallPhoto(idx, performance.now()); if (!im) return false;
    const k = Math.max(w / im.naturalWidth, h / im.naturalHeight), dw = im.naturalWidth * k, dh = im.naturalHeight * k;
    c.save(); c.beginPath(); c.roundRect(x, y, w, h, 3); c.clip(); c.drawImage(im, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh); c.restore();
    return true;
  };
  const roomKey = () => (st.worn || []).find((w) => w.startsWith("room_")) || "room_cozy";
  const OUTDOOR = { room_garden: 1, room_beach: 1 };                 // فقط فضای باز باران/برف/فصل را روی کل صحنه نشان می‌دهد؛ اتاق‌های بسته فقط از پشت پنجره
  const ZONE_Y = { wall: [0.10, 0.46], floor: [0.76, 0.95], air: [0.10, 0.66], surface: [0.84, 0.84], free: [0.14, 0.95] };
  const SNAP_SURFACES = {
    room_winter:  [{ x0: 0.62, x1: 0.94, y: 0.29 }], // لبه‌ی شومینه
    room_library: [{ x0: 0.36, x1: 0.64, y: 0.48 }], // طاقچه‌ی پنجره‌ی قوسی
    room_cozy:    [{ x0: 0.22, x1: 0.78, y: 0.50 }], // لبه‌ی مبل / طاقچه
  };
  let activeSnap = null;
  const PALS = {
    rose: ["#ff7aa8", "#e0507f"], blue: ["#4da3ff", "#2f7fd6"], green: ["#52c47a", "#2f9a58"], purple: ["#9a7cff", "#6d55d1"], gold: ["#f0b84f", "#c98d24"],
    red: ["#e8564a", "#b53328"], teal: ["#35c2c2", "#1f8f94"], orange: ["#ff9442", "#d96a16"], black: ["#4a4d5a", "#26282f"], white: ["#fafafa", "#cfd3da"],
  };
  const DEC_COL = {                                                      // رنگ پیش‌فرض هر دکور رنگ‌پذیر
    rug: ["#8a4b2e", "#d9985f"], w_rug: ["#8e2f3e", "#d9a58a"], l_rug: ["#2f5a4a", "#c8b57a"], g_blanket: ["#d9534f", "#ffffff"], b_towel: ["#2fa7c9", "#ffffff"],
    beanbag: ["#e0709a", "#b44b75"], toybox: ["#e8564a", "#b53328"], lamp: ["#c98d24", "#8a5a14"], w_lamp: ["#c98d24", "#8a5a14"], l_lamp: ["#c98d24", "#8a5a14"],
    frame: ["#8a5a2b", "#5e3a18"], w_frame: ["#8a5a2b", "#5e3a18"], l_frame: ["#8a5a2b", "#5e3a18"], g_bench: ["#a9743f", "#7a4f26"], b_umbrella: ["#ff6b6b", "#ffffff"],
    b_ball: ["#ffd23f", "#ff6b6b"], s_planet: ["#c9a0ff", "#8a5cd6"], s_flag: ["#e8564a", "#b53328"], w_chair: ["#a8323e", "#7a1f2b"], l_chair: ["#2f7a5f", "#1f5744"],
  };
  const decCol = (id) => PALS[st.colors?.[id]] || DEC_COL[id] || ["#c9a27a", "#8a5a2b"];
  const decUnit = () => Math.min(W / 320, H / 250, 1.15);
  const roomDecor = () => (st.decor || []).filter((d) => d.room === roomKey());
  const decBox = (d, u) => (d.zone === "floor" || d.zone === "free" ? [-28 * u, -58 * u, 28 * u, 8 * u] : [-32 * u, -26 * u, 32 * u, 26 * u]);
  const decorAt = (p) => {
    const L = roomDecor().filter((d) => d.zone !== "surface"), u = decUnit();
    for (let i = L.length - 1; i >= 0; i--) { const b = decBox(L[i], u), dx = p.x - L[i].x * W, dy = p.y - L[i].y * H; if (dx >= b[0] && dx <= b[2] && dy >= b[1] && dy <= b[3]) return L[i]; }
    return null;
  };
  const shadowAt = (x, y, w) => { c.fillStyle = "rgba(0,0,0,.28)"; c.beginPath(); c.ellipse(x, y, w, w * 0.22, 0, 0, 6.283); c.fill(); };
  const emo = (e, x, y, size, rot = 0) => { c.save(); c.translate(x, y); if (rot) c.rotate(rot); c.fillStyle = "#fff"; c.globalAlpha = 1; c.font = size + "px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(e, 0, 0); c.restore(); };
  const emoFloor = (e, size) => (x, y, t, u) => { shadowAt(x, y, size * u * 0.42); emo(e, x, y - size * u * 0.48, size * u); };
  const emoAir = (e, size, spin) => (x, y, t, u) => { const bob = Math.sin(t * 1.1 + x) * 4 * u; emo(e, x, y + bob, size * u, Math.sin(t * 0.6 + x) * spin); };
  const rnd = (x, y, w, h, r) => { c.beginPath(); c.roundRect(x, y, w, h, r); };
  const fishShape = (fx, fy, dir, s, body, fin) => {
    c.save(); c.translate(fx, fy); c.scale(dir, 1);
    c.fillStyle = fin; c.beginPath(); c.moveTo(-s * 0.8, 0); c.lineTo(-s * 1.5, -s * 0.55); c.lineTo(-s * 1.4, s * 0.55); c.closePath(); c.fill();
    c.fillStyle = body; c.beginPath(); c.ellipse(0, 0, s, s * 0.58, 0, 0, 6.283); c.fill();
    c.fillStyle = "rgba(255,255,255,.55)"; c.fillRect(-s * 0.1, -s * 0.5, s * 0.22, s);
    c.fillStyle = "#fff"; c.beginPath(); c.arc(s * 0.5, -s * 0.12, s * 0.2, 0, 6.283); c.fill(); c.fillStyle = "#222"; c.beginPath(); c.arc(s * 0.55, -s * 0.12, s * 0.1, 0, 6.283); c.fill();
    c.restore();
  };
  function drawSurface(d, t) {                                          // فرش، پتوی پیک‌نیک و حوله: روی زمین و زیر همه‌چیز (هرگز روی مبل نمی‌افتد)
    const col = decCol(d.id), cx0 = W / 2, cy0 = H * 0.85;
    if (d.id === "g_blanket" || d.id === "b_towel") {
      const bw = W * (d.id === "b_towel" ? 0.3 : 0.4), bh = H * 0.1, quad = () => { c.beginPath(); c.moveTo(cx0 - bw * 0.42, cy0 - bh / 2); c.lineTo(cx0 + bw * 0.42, cy0 - bh / 2); c.lineTo(cx0 + bw / 2, cy0 + bh / 2); c.lineTo(cx0 - bw / 2, cy0 + bh / 2); c.closePath(); };
      c.fillStyle = "rgba(0,0,0,.2)"; c.save(); c.translate(0, 3); quad(); c.fill(); c.restore();
      c.save(); quad(); c.clip(); c.fillStyle = col[1]; c.fillRect(cx0 - bw / 2, cy0 - bh / 2, bw, bh); c.fillStyle = col[0];
      if (d.id === "g_blanket") { c.globalAlpha = 0.6; for (let i = 0; i < 9; i++) c.fillRect(cx0 - bw / 2 + i * bw / 9, cy0 - bh / 2, bw / 18, bh); for (let j = 0; j < 4; j++) c.fillRect(cx0 - bw / 2, cy0 - bh / 2 + j * bh / 4, bw, bh / 8); c.globalAlpha = 1; }
      else for (let j = 0; j < 4; j++) c.fillRect(cx0 - bw / 2, cy0 - bh / 2 + j * bh / 4, bw, bh / 8 + (j % 2));
      c.restore(); return;
    }
    const rx = W * 0.36, ry = H * 0.085;
    c.fillStyle = "rgba(0,0,0,.2)"; c.beginPath(); c.ellipse(cx0, cy0 + 3, rx + 3, ry + 3, 0, 0, 6.283); c.fill();
    c.fillStyle = col[0]; c.beginPath(); c.ellipse(cx0, cy0, rx, ry, 0, 0, 6.283); c.fill();
    c.globalAlpha = 0.35; c.fillStyle = col[1]; c.beginPath(); c.ellipse(cx0, cy0, rx * 0.62, ry * 0.62, 0, 0, 6.283); c.fill(); c.globalAlpha = 1;
    c.strokeStyle = col[1]; c.lineWidth = 2.2; c.beginPath(); c.ellipse(cx0, cy0, rx * 0.84, ry * 0.84, 0, 0, 6.283); c.stroke();
    c.lineWidth = 1.2; c.beginPath(); for (let i = 0; i < 24; i++) { const a = (i / 24) * 6.283; c.moveTo(cx0 + Math.cos(a) * rx * 0.93, cy0 + Math.sin(a) * ry * 0.93); c.lineTo(cx0 + Math.cos(a) * rx * 0.99, cy0 + Math.sin(a) * ry * 0.99); } c.stroke();
  }
  const DECOR_DRAW = {
    plant: emoFloor("🪴", 40), l_plant: emoFloor("🪴", 40), g_flowers: emoFloor("🌷", 34), b_castle: emoFloor("🏰", 48), b_boat: emoFloor("⛵", 46),
    l_globe: (x, y, t, u) => { shadowAt(x, y, 14 * u); c.fillStyle = "#6b4a33"; rnd(x - 10 * u, y - 7 * u, 20 * u, 7 * u, 3 * u); c.fill(); c.fillRect(x - 2 * u, y - 18 * u, 4 * u, 12 * u); emo("🌍", x, y - 30 * u, 28 * u, Math.sin(t * 0.5) * 0.15); },
    l_scope: (x, y, t, u) => { shadowAt(x, y, 20 * u); c.strokeStyle = "#6b4a33"; c.lineWidth = 3 * u; c.lineCap = "round"; c.beginPath(); c.moveTo(x, y - 24 * u); c.lineTo(x - 16 * u, y); c.moveTo(x, y - 24 * u); c.lineTo(x + 16 * u, y); c.moveTo(x, y - 24 * u); c.lineTo(x, y); c.stroke(); emo("🔭", x, y - 34 * u, 34 * u, -0.5); },
    g_basket: (x, y, t, u) => {
      shadowAt(x, y, 24 * u); c.save(); c.translate(x, y); c.lineCap = "round";
      c.strokeStyle = "#8f5a26"; c.lineWidth = 3 * u; c.beginPath(); c.moveTo(-17 * u, -22 * u); c.bezierCurveTo(-17 * u, -52 * u, 17 * u, -52 * u, 17 * u, -22 * u); c.stroke();
      c.save(); c.translate(9 * u, -31 * u); c.rotate(-0.55); c.fillStyle = "#e8b667"; c.beginPath(); c.ellipse(0, 0, 5 * u, 16 * u, 0, 0, 6.283); c.fill(); c.strokeStyle = "#c98f3c"; c.lineWidth = 1.2 * u; for (const k of [-7, 0, 7]) { c.beginPath(); c.moveTo(-3 * u, k * u - 1 * u); c.lineTo(3 * u, k * u + 2 * u); c.stroke(); } c.restore();
      c.fillStyle = "#d9423f"; c.beginPath(); c.arc(-8 * u, -27 * u, 7 * u, 0, 6.283); c.fill(); c.fillStyle = "rgba(255,255,255,.4)"; c.beginPath(); c.arc(-10 * u, -29 * u, 2 * u, 0, 6.283); c.fill(); c.fillStyle = "#3fae67"; c.beginPath(); c.ellipse(-6 * u, -35 * u, 4 * u, 2 * u, -0.6, 0, 6.283); c.fill();
      const bg = c.createLinearGradient(-22 * u, 0, 22 * u, 0); bg.addColorStop(0, "#b97a3a"); bg.addColorStop(0.5, "#d9a05a"); bg.addColorStop(1, "#a86a2c");
      c.fillStyle = bg; c.beginPath(); c.moveTo(-23 * u, -21 * u); c.lineTo(23 * u, -21 * u); c.lineTo(18 * u, -1 * u); c.quadraticCurveTo(0, 3 * u, -18 * u, -1 * u); c.closePath(); c.fill();
      c.strokeStyle = "rgba(110,64,20,.55)"; c.lineWidth = 1.3 * u; for (const k of [-15, -9, -3]) { c.beginPath(); c.moveTo(-22 * u + Math.abs(k + 21) * 0.2 * u, k * u); c.lineTo(22 * u - Math.abs(k + 21) * 0.2 * u, k * u); c.stroke(); }
      for (let i = -3; i <= 3; i++) { c.beginPath(); c.moveTo(i * 6 * u, -21 * u); c.lineTo(i * 5 * u, -2 * u); c.stroke(); }
      c.fillStyle = "#8f5a26"; rnd(-25 * u, -25 * u, 50 * u, 6 * u, 3 * u); c.fill();
      c.fillStyle = "#e8564a"; c.beginPath(); c.moveTo(-25 * u, -22 * u); c.lineTo(-8 * u, -22 * u); c.lineTo(-12 * u, -10 * u); c.lineTo(-24 * u, -12 * u); c.closePath(); c.fill();
      c.fillStyle = "rgba(255,255,255,.75)"; for (const [a, b] of [[-22, -20], [-14, -20], [-18, -16], [-22, -12.5], [-14, -13]]) c.fillRect(a * u, b * u, 4 * u, 3.4 * u);
      c.restore();
    },
    b_bucket: (x, y, t, u) => {
      shadowAt(x, y, 26 * u); c.save(); c.translate(x, y); c.lineCap = "round";
      c.save(); c.translate(15 * u, -1 * u); c.rotate(0.3);
      c.strokeStyle = "#f2b632"; c.lineWidth = 3.4 * u; c.beginPath(); c.moveTo(0, -8 * u); c.lineTo(0, -34 * u); c.stroke();
      c.fillStyle = "#f2b632"; rnd(-5 * u, -42 * u, 10 * u, 8 * u, 3 * u); c.fill(); c.fillStyle = "#6b4a33"; c.beginPath(); c.ellipse(0, -38 * u, 2 * u, 1.6 * u, 0, 0, 6.283); c.fill();
      c.fillStyle = "#e8564a"; rnd(-7 * u, -14 * u, 14 * u, 15 * u, 4 * u); c.fill(); c.fillStyle = "rgba(255,255,255,.35)"; c.fillRect(-4 * u, -12 * u, 2 * u, 9 * u);
      c.restore();
      c.strokeStyle = "#2f78c0"; c.lineWidth = 2.4 * u; c.beginPath(); c.moveTo(-18 * u, -24 * u); c.bezierCurveTo(-18 * u, -44 * u, 4 * u, -44 * u, 4 * u, -24 * u); c.stroke();
      const bg = c.createLinearGradient(-20 * u, 0, 6 * u, 0); bg.addColorStop(0, "#3d8fdb"); bg.addColorStop(0.45, "#63b3f2"); bg.addColorStop(1, "#2f78c0");
      c.fillStyle = bg; c.beginPath(); c.moveTo(-21 * u, -26 * u); c.lineTo(7 * u, -26 * u); c.lineTo(3 * u, -1 * u); c.lineTo(-17 * u, -1 * u); c.closePath(); c.fill();
      c.fillStyle = "rgba(255,255,255,.55)"; c.beginPath(); c.moveTo(-19.8 * u, -19 * u); c.lineTo(5.8 * u, -19 * u); c.lineTo(5 * u, -14 * u); c.lineTo(-18.8 * u, -14 * u); c.closePath(); c.fill();
      c.fillStyle = "#e8c277"; c.beginPath(); c.ellipse(-7 * u, -26 * u, 14 * u, 4 * u, 0, 0, 6.283); c.fill(); c.fillStyle = "#d4a95c"; c.beginPath(); c.ellipse(-4 * u, -28.5 * u, 7 * u, 2.6 * u, 0, 0, 6.283); c.fill();
      c.restore();
    },
    w_tree: (x, y, t, u) => { shadowAt(x, y, 24 * u); emo("🎄", x, y - 32 * u, 64 * u); if (!LOW_END) for (let i = 0; i < 8; i++) { const a = 0.35 + 0.65 * Math.abs(Math.sin(t * 2 + i * 1.7)); c.fillStyle = ["#ffd76a", "#ff6b8b", "#8fe0ff", "#b7f58a"][i % 4]; c.globalAlpha = a; c.beginPath(); c.arc(x + ((i * 37) % 31 - 15) * u * 0.9, y - (12 + ((i * 53) % 46)) * u, 2 * u, 0, 6.283); c.fill(); } c.globalAlpha = 1; },
    w_wreath: (x, y, t, u) => { c.save(); c.translate(x, y); c.strokeStyle = "#2d8a4e"; c.lineWidth = 9 * u; c.beginPath(); c.arc(0, 0, 14 * u, 0, 6.283); c.stroke(); c.strokeStyle = "#3fae67"; c.lineWidth = 4 * u; c.setLineDash([4 * u, 3 * u]); c.beginPath(); c.arc(0, 0, 14 * u, 0.3, 6.6); c.stroke(); c.setLineDash([]); c.fillStyle = "#e8564a"; for (let i = 0; i < 5; i++) { const a = i * 1.3 + 0.4; c.beginPath(); c.arc(Math.cos(a) * 14 * u, Math.sin(a) * 14 * u, 2.2 * u, 0, 6.283); c.fill(); } c.save(); c.translate(0, 14 * u);
      for (const s of [-1, 1]) { c.fillStyle = "#b82e2e"; c.beginPath(); c.moveTo(s * 1 * u, 2 * u); c.lineTo(s * 4.5 * u, 1.5 * u); c.lineTo(s * 11 * u, 17 * u); c.lineTo(s * 8.2 * u, 15 * u); c.lineTo(s * 6 * u, 19.5 * u); c.closePath(); c.fill(); }
      for (const s of [-1, 1]) { c.save(); c.translate(s * 7 * u, -1.5 * u); c.rotate(s * 0.35); c.fillStyle = "#d23b3b"; c.strokeStyle = "#a02525"; c.lineWidth = 1 * u; c.beginPath(); c.ellipse(0, 0, 7 * u, 4.6 * u, 0, 0, 6.283); c.fill(); c.stroke(); c.fillStyle = "rgba(255,255,255,.25)"; c.beginPath(); c.ellipse(-s * 1 * u, -1.4 * u, 3.6 * u, 1.2 * u, 0, 0, 6.283); c.fill(); c.restore(); }
      c.fillStyle = "#e84a4a"; c.strokeStyle = "#a02525"; c.lineWidth = 1 * u; c.beginPath(); c.arc(0, 0, 3.4 * u, 0, 6.283); c.fill(); c.stroke(); c.restore();
      c.restore(); },
    w_stock: (x, y, t, u) => { c.strokeStyle = "#6b4a33"; c.lineWidth = 2 * u; c.beginPath(); c.moveTo(x - 30 * u, y - 12 * u); c.lineTo(x + 30 * u, y - 12 * u); c.stroke(); for (const sx of [-18, 0, 18]) emo("🧦", x + sx * u, y + 2 * u + Math.sin(t * 1.4 + sx) * 1.5 * u, 26 * u, Math.sin(t * 1.4 + sx) * 0.08); },
    g_bird: (x, y, t, u) => { const sw = Math.sin(t * 1.2 + x) * 0.05; c.save(); c.translate(x, y); c.rotate(sw); c.strokeStyle = "#6b4a33"; c.lineWidth = 1.5 * u; c.beginPath(); c.moveTo(0, -60 * u); c.lineTo(0, -16 * u); c.stroke(); c.fillStyle = "#c98d58"; rnd(-12 * u, -14 * u, 24 * u, 24 * u, 2 * u); c.fill(); c.fillStyle = "#b5503c"; c.beginPath(); c.moveTo(-16 * u, -13 * u); c.lineTo(0, -28 * u); c.lineTo(16 * u, -13 * u); c.closePath(); c.fill(); c.fillStyle = "#3a251c"; c.beginPath(); c.arc(0, -2 * u, 4.4 * u, 0, 6.283); c.fill(); c.fillStyle = "#8a5a2b"; c.fillRect(-4 * u, 8 * u, 8 * u, 2.4 * u); c.restore(); emo("🐦", x + 14 * u, y - 18 * u + Math.sin(t * 2 + x) * 1.5 * u, 14 * u); },
    s_rocket: emoAir("🚀", 40, 0.12), s_ufo: (x, y, t, u) => {
      const bob = Math.sin(t * 1.3 + x) * 5 * u;
      const tilt = Math.sin(t * 0.9 + x) * 0.16;
      c.save();
      c.translate(x, y + bob);
      c.rotate(tilt); // مخروط نور و بدنه هر دو درون یک چرخش‌اند!
      // مخروط نور هم‌محور با بدنه
      if (!LOW_END) {
        const bg = c.createLinearGradient(0, 6 * u, 0, 50 * u);
        bg.addColorStop(0, "rgba(130, 255, 210, 0.34)");
        bg.addColorStop(1, "rgba(130, 255, 210, 0)");
        c.fillStyle = bg;
        c.beginPath();
        c.moveTo(-10 * u, 6 * u); c.lineTo(10 * u, 6 * u);
        c.lineTo(25 * u, 50 * u); c.lineTo(-25 * u, 50 * u);
        c.closePath(); c.fill();
      }
      // گنبد شیشه‌ای بالا
      const dg = c.createRadialGradient(-3 * u, -9 * u, 1, 0, -6 * u, 12 * u);
      dg.addColorStop(0, "#e0faff"); dg.addColorStop(0.6, "#7dd3fc"); dg.addColorStop(1, "#0284c7");
      c.fillStyle = dg;
      c.beginPath(); c.ellipse(0, -4 * u, 11 * u, 9 * u, 0, Math.PI, Math.PI * 2); c.fill();
      // دیسک فلزی بشقاب‌پرنده
      const sg = c.createLinearGradient(-22 * u, 0, 22 * u, 0);
      sg.addColorStop(0, "#64748b"); sg.addColorStop(0.5, "#f1f5f9"); sg.addColorStop(1, "#475569");
      c.fillStyle = sg;
      c.beginPath(); c.ellipse(0, 1 * u, 22 * u, 7.5 * u, 0, 0, 6.283); c.fill();
      c.fillStyle = "#334155";
      c.beginPath(); c.ellipse(0, 4.5 * u, 13 * u, 3.6 * u, 0, 0, 6.283); c.fill();
      // چراغ‌های چشمک‌زن دور دیسک
      for (let i = -2; i <= 2; i++) {
        const on = Math.sin(t * 6 + i * 1.4) > 0;
        c.fillStyle = on ? "#fde047" : "#38bdf8";
        c.beginPath(); c.arc(i * 7.5 * u, 1.5 * u, 1.8 * u, 0, 6.283); c.fill();
      }
      c.restore();
    },
    s_sat: emoAir("🛰️", 36, 0.4), s_comet: (x, y, t, u) => { const k = (t * 0.12 + x) % 1; emo("☄️", x + Math.sin(t * 0.5) * 14 * u, y + Math.cos(t * 0.5) * 6 * u, 34 * u, -0.2 + k * 0.05); },
    s_moon: (x, y, t, u) => {
      const bob = Math.sin(t * 0.7 + x) * 3.5 * u, r = 19 * u;
      c.save(); c.translate(x, y + bob);
      const gl = c.createRadialGradient(0, 0, r * 0.6, 0, 0, r * 1.8);
      gl.addColorStop(0, "rgba(255, 244, 194, 0.28)"); gl.addColorStop(1, "rgba(255, 244, 194, 0)");
      c.fillStyle = gl; c.beginPath(); c.arc(0, 0, r * 1.8, 0, 6.283); c.fill();
      sphere(0, 0, r, r, "#fffbeb", "#fde68a", "#d4a64a");
      c.fillStyle = "rgba(180, 135, 65, 0.28)";
      for (const [cx, cy, cr] of [[-6, -5, 4.2], [6, 3, 5], [-3, 7, 3.2], [5, -8, 2.4]]) {
        c.beginPath(); c.arc(cx * u, cy * u, cr * u, 0, 6.283); c.fill();
      }
      c.restore();
    },
    s_earth: (x, y, t, u) => {
      const bob = Math.sin(t * 0.8 + x) * 4 * u, r = 20 * u;
      c.save(); c.translate(x, y + bob);
      const atm = c.createRadialGradient(0, 0, r * 0.55, 0, 0, r * 1.45);
      atm.addColorStop(0, "rgba(96, 165, 250, 0.34)"); atm.addColorStop(1, "rgba(96, 165, 250, 0)");
      c.fillStyle = atm; c.beginPath(); c.arc(0, 0, r * 1.45, 0, 6.283); c.fill();
      emo("🌍", 0, 1, 38 * u, Math.sin(t * 0.35) * 0.06);
      c.restore();
    },
    s_planet: null,
    s_flag: (x, y, t, u, col) => { shadowAt(x, y, 10 * u); c.strokeStyle = "#dfe3ee"; c.lineWidth = 2.4 * u; c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - 48 * u); c.stroke(); c.fillStyle = col[0]; c.beginPath(); c.moveTo(x, y - 48 * u); for (let i = 0; i <= 6; i++) c.lineTo(x + i * 4.2 * u, y - 48 * u + Math.sin(t * 4 + i * 0.9) * 2 * u); for (let i = 6; i >= 0; i--) c.lineTo(x + i * 4.2 * u, y - 34 * u + Math.sin(t * 4 + i * 0.9) * 2 * u); c.closePath(); c.fill(); c.fillStyle = col[1]; c.beginPath(); c.arc(x + 8 * u, y - 41 * u, 3 * u, 0, 6.283); c.fill(); },
    b_ball: (x, y, t, u, col) => { shadowAt(x, y, 12 * u); c.save(); c.translate(x, y - 12 * u); c.rotate(x * 0.01); c.fillStyle = col[0]; c.beginPath(); c.arc(0, 0, 12 * u, 0, 6.283); c.fill(); c.save(); c.beginPath(); c.arc(0, 0, 12 * u, 0, 6.283); c.clip(); c.fillStyle = col[1]; c.fillRect(-3 * u, -13 * u, 6 * u, 26 * u); c.fillStyle = "#fff"; c.fillRect(-13 * u, -3 * u, 26 * u, 6 * u); c.restore(); c.fillStyle = "rgba(255,255,255,.35)"; c.beginPath(); c.ellipse(-4 * u, -5 * u, 3.4 * u, 2 * u, -0.6, 0, 6.283); c.fill(); c.restore(); },
    b_umbrella: (x, y, t, u, col) => { shadowAt(x, y, 24 * u); c.save(); c.translate(x, y); c.rotate(-0.08); c.strokeStyle = "#8a5a2b"; c.lineWidth = 3 * u; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -58 * u); c.stroke(); for (let i = 0; i < 6; i++) { c.fillStyle = i % 2 ? col[1] : col[0]; c.beginPath(); c.moveTo(0, -58 * u); const a0 = Math.PI + (i * Math.PI) / 6, a1 = Math.PI + ((i + 1) * Math.PI) / 6; c.lineTo(Math.cos(a0) * 36 * u, -58 * u + Math.sin(a0) * 22 * u); c.quadraticCurveTo(Math.cos((a0 + a1) / 2) * 38 * u, -58 * u + Math.sin((a0 + a1) / 2) * 17 * u, Math.cos(a1) * 36 * u, -58 * u + Math.sin(a1) * 22 * u); c.closePath(); c.fill(); } c.fillStyle = "#8a5a2b"; c.beginPath(); c.arc(0, -80 * u, 2.4 * u, 0, 6.283); c.fill(); c.restore(); },
    g_bench: (x, y, t, u, col) => { shadowAt(x, y, 30 * u); c.fillStyle = col[1]; c.fillRect(x - 24 * u, y - 14 * u, 4 * u, 14 * u); c.fillRect(x + 20 * u, y - 14 * u, 4 * u, 14 * u); c.fillRect(x - 24 * u, y - 36 * u, 4 * u, 22 * u); c.fillRect(x + 20 * u, y - 36 * u, 4 * u, 22 * u); c.fillStyle = col[0]; for (const dy of [-35, -28, -21]) { rnd(x - 27 * u, y + dy * u, 54 * u, 5 * u, 2 * u); c.fill(); } rnd(x - 27 * u, y - 16 * u, 54 * u, 6 * u, 2 * u); c.fill(); c.fillStyle = "rgba(255,255,255,.22)"; c.fillRect(x - 25 * u, y - 15 * u, 50 * u, 1.6 * u); },
    beanbag: (x, y, t, u, col) => { shadowAt(x, y, 24 * u); c.fillStyle = col[0]; c.beginPath(); c.moveTo(x - 24 * u, y); c.bezierCurveTo(x - 30 * u, y - 18 * u, x - 14 * u, y - 36 * u, x, y - 34 * u); c.bezierCurveTo(x + 14 * u, y - 36 * u, x + 30 * u, y - 18 * u, x + 24 * u, y); c.closePath(); c.fill(); c.fillStyle = col[1]; c.beginPath(); c.ellipse(x, y - 1 * u, 24 * u, 4 * u, 0, 0, 3.1416); c.fill(); c.strokeStyle = "rgba(255,255,255,.3)"; c.lineWidth = 1.4 * u; c.beginPath(); c.moveTo(x - 2 * u, y - 33 * u); c.quadraticCurveTo(x - 10 * u, y - 18 * u, x - 6 * u, y - 4 * u); c.stroke(); c.fillStyle = "rgba(255,255,255,.22)"; c.beginPath(); c.ellipse(x - 9 * u, y - 24 * u, 6 * u, 3.4 * u, -0.7, 0, 6.283); c.fill(); },
    toybox: (x, y, t, u, col) => { shadowAt(x, y, 24 * u); emo("🧸", x - 9 * u, y - 36 * u, 24 * u, Math.sin(t * 1.6) * 0.1); emo("⚽", x + 13 * u, y - 31 * u, 17 * u); c.fillStyle = col[0]; rnd(x - 22 * u, y - 24 * u, 44 * u, 24 * u, 3 * u); c.fill(); c.fillStyle = col[1]; rnd(x - 24 * u, y - 29 * u, 48 * u, 7 * u, 3 * u); c.fill(); c.fillStyle = "#ffd76a"; rnd(x - 7 * u, y - 18 * u, 14 * u, 8 * u, 2 * u); c.fill(); c.fillStyle = "rgba(255,255,255,.55)"; c.font = `bold ${9 * u}px sans-serif`; c.textAlign = "center"; c.fillText("★", x - 14 * u, y - 10 * u); c.fillText("★", x + 14 * u, y - 10 * u); },
    w_chair: null, l_chair: null, lamp: null, w_lamp: null, l_lamp: null, frame: null, w_frame: null, l_frame: null,
  };
  const chairDraw = (x, y, t, u, col) => { shadowAt(x, y, 28 * u); c.fillStyle = "#4a3220"; c.fillRect(x - 22 * u, y - 5 * u, 4 * u, 5 * u); c.fillRect(x + 18 * u, y - 5 * u, 4 * u, 5 * u); c.fillStyle = col[1]; rnd(x - 20 * u, y - 46 * u, 40 * u, 32 * u, 10 * u); c.fill(); c.fillStyle = col[0]; rnd(x - 25 * u, y - 28 * u, 11 * u, 24 * u, 6 * u); c.fill(); rnd(x + 14 * u, y - 28 * u, 11 * u, 24 * u, 6 * u); c.fill(); rnd(x - 17 * u, y - 24 * u, 34 * u, 18 * u, 6 * u); c.fill(); c.fillStyle = "rgba(255,255,255,.2)"; rnd(x - 14 * u, y - 42 * u, 28 * u, 5 * u, 3 * u); c.fill(); c.fillStyle = "#ffd76a"; for (const sx of [-1, 1]) { c.beginPath(); c.arc(sx * 8 * u + x, y - 36 * u, 1.4 * u, 0, 6.283); c.fill(); } };
  const lanternDraw = (x, y, t, u, col) => {
    const w = 13 * u, h = 36 * u, fl = 0.85 + 0.15 * Math.sin(t * 7 + x), nightK = (st.sleeping || new Date().getHours() >= 19 || new Date().getHours() < 6) ? 1 : 0.55;
    shadowAt(x, y, 14 * u);
    const gl = c.createRadialGradient(x, y - h * 0.5, 2, x, y - h * 0.5, 78 * u); gl.addColorStop(0, `rgba(255,196,90,${0.5 * fl * nightK})`); gl.addColorStop(1, "rgba(255,196,90,0)"); c.fillStyle = gl; c.beginPath(); c.arc(x, y - h * 0.5, 78 * u, 0, 6.283); c.fill();
    c.strokeStyle = col[1]; c.lineWidth = 2 * u; c.beginPath(); c.arc(x, y - h - 1 * u, 7 * u, Math.PI, 0); c.stroke();
    c.fillStyle = col[1]; c.beginPath(); c.moveTo(x - w * 0.95, y - h * 0.84); c.lineTo(x - w * 0.4, y - h); c.lineTo(x + w * 0.4, y - h); c.lineTo(x + w * 0.95, y - h * 0.84); c.closePath(); c.fill();
    const gg = c.createLinearGradient(x - w, 0, x + w, 0); gg.addColorStop(0, "#ffd98a"); gg.addColorStop(0.5, "#fff4c8"); gg.addColorStop(1, "#ffcf6e"); c.fillStyle = gg; rnd(x - w * 0.8, y - h * 0.84, w * 1.6, h * 0.72, 4 * u); c.fill();
    c.fillStyle = "#ff9d2e"; c.beginPath(); c.ellipse(x, y - h * 0.44, 3 * u, (6 + Math.sin(t * 9 + x)) * u, 0, 0, 6.283); c.fill(); c.fillStyle = "#fff3b0"; c.beginPath(); c.ellipse(x, y - h * 0.42, 1.3 * u, 3 * u, 0, 0, 6.283); c.fill();
    c.strokeStyle = col[0]; c.lineWidth = 1.6 * u; c.beginPath(); for (const k of [-0.27, 0.27]) { c.moveTo(x + w * 1.6 * k, y - h * 0.84); c.lineTo(x + w * 1.6 * k, y - h * 0.12); } c.stroke();
    c.fillStyle = col[0]; rnd(x - w * 0.95, y - h * 0.14, w * 1.9, h * 0.14, 3 * u); c.fill();
  };
  const frameDraw = (x, y, t, u, col, idx) => {
    const w = 50 * u, h = 40 * u; c.save(); c.translate(x, y);
    c.strokeStyle = "rgba(60,40,30,.6)"; c.lineWidth = 1; c.beginPath(); c.moveTo(-10 * u, -h / 2); c.lineTo(0, -h / 2 - 9 * u); c.lineTo(10 * u, -h / 2); c.stroke();
    c.fillStyle = "rgba(0,0,0,.25)"; rnd(-w / 2 + 2, -h / 2 + 3, w, h, 4 * u); c.fill();
    c.fillStyle = col[0]; rnd(-w / 2, -h / 2, w, h, 4 * u); c.fill(); c.fillStyle = col[1]; rnd(-w / 2 + 3.5 * u, -h / 2 + 3.5 * u, w - 7 * u, h - 7 * u, 2 * u); c.fill();
    if (!drawPhotoIn(-w / 2 + 5 * u, -h / 2 + 5 * u, w - 10 * u, h - 10 * u, idx)) { c.fillStyle = "#2b1e24"; rnd(-w / 2 + 5 * u, -h / 2 + 5 * u, w - 10 * u, h - 10 * u, 2 * u); c.fill(); c.fillStyle = "#ff7a98"; c.font = `${15 * u}px sans-serif`; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("♥", 0, 1); }
    c.restore();
  };
  DECOR_DRAW.w_chair = chairDraw; DECOR_DRAW.l_chair = chairDraw;
  DECOR_DRAW.lamp = lanternDraw; DECOR_DRAW.w_lamp = lanternDraw; DECOR_DRAW.l_lamp = lanternDraw;
  DECOR_DRAW.frame = (x, y, t, u, col) => frameDraw(x, y, t, u, col, 1); DECOR_DRAW.w_frame = (x, y, t, u, col) => frameDraw(x, y, t, u, col, 2); DECOR_DRAW.l_frame = (x, y, t, u, col) => frameDraw(x, y, t, u, col, 3);
  DECOR_DRAW.aquarium = (x, y, t, u) => {                              // آکواریوم کامل روی کابینت: ماهی‌های رنگی، گیاه، قلعه، سنگ، حباب و نور
    const w = 74 * u, h = 48 * u, cab = 13 * u, ty = y - cab - h;
    shadowAt(x, y, w * 0.55);
    c.fillStyle = "#5c3f2b"; rnd(x - w / 2, y - cab, w, cab, 3 * u); c.fill(); c.fillStyle = "#7a5640"; c.fillRect(x - w / 2, y - cab, w, 2.4 * u); c.fillStyle = "#3a2619"; c.fillRect(x - w * 0.02, y - cab + 3 * u, w * 0.04, cab - 4 * u);
    c.save(); rnd(x - w / 2 + 2, ty + 2, w - 4, h - 4, 5 * u); c.clip();
    const wg = c.createLinearGradient(0, ty, 0, ty + h); wg.addColorStop(0, "#9fe7ff"); wg.addColorStop(1, "#2a86c4"); c.fillStyle = wg; c.fillRect(x - w / 2, ty, w, h);
    if (!LOW_END) { c.fillStyle = "rgba(255,255,255,.09)"; for (let k = 0; k < 3; k++) { c.beginPath(); c.moveTo(x - w * 0.3 + k * w * 0.28, ty); c.lineTo(x - w * 0.18 + k * w * 0.28, ty); c.lineTo(x - w * 0.34 + k * w * 0.28, ty + h); c.lineTo(x - w * 0.46 + k * w * 0.28, ty + h); c.closePath(); c.fill(); } }
    c.fillStyle = "#f0d79c"; c.fillRect(x - w / 2, ty + h - 9 * u, w, 9 * u); c.fillStyle = "rgba(160,120,70,.5)"; for (let k = 0; k < 9; k++) { c.beginPath(); c.arc(x - w * 0.45 + k * w * 0.11, ty + h - 4 * u - (k % 3) * 1.6 * u, 1.4 * u, 0, 6.283); c.fill(); }
    c.fillStyle = "#8a8f9c"; c.beginPath(); c.ellipse(x + w * 0.05, ty + h - 8 * u, 7 * u, 5 * u, 0, 0, 6.283); c.fill(); c.fillStyle = "#a7acb8"; c.beginPath(); c.ellipse(x + w * 0.03, ty + h - 10 * u, 4 * u, 2.6 * u, 0, 0, 6.283); c.fill();
    const cx2 = x + w * 0.24, cy2 = ty + h - 8 * u; c.fillStyle = "#b98fe0"; c.fillRect(cx2 - 9 * u, cy2 - 14 * u, 18 * u, 14 * u); for (const dx of [-9, 0, 7]) c.fillRect(cx2 + dx * u, cy2 - 18 * u, 4 * u, 5 * u); c.fillStyle = "#4b3a8f"; c.beginPath(); c.arc(cx2, cy2, 4 * u, Math.PI, 0); c.fill();
    c.lineCap = "round"; for (const [dx, hh, col] of [[-0.36, 30, "#2fae5f"], [-0.28, 22, "#46c978"], [-0.12, 26, "#2fae5f"]]) { c.strokeStyle = col; c.lineWidth = 3 * u; c.beginPath(); c.moveTo(x + w * dx, ty + h - 8 * u); for (let k = 1; k <= 5; k++) c.lineTo(x + w * dx + Math.sin(t * 1.6 + k + dx * 9) * 2.8 * u * (k / 5), ty + h - 8 * u - (hh * u * k) / 5); c.stroke(); }
    const FS = [["#ff9a3d", "#ffd0a0", 5], ["#4da3ff", "#bfe0ff", 4.4], ["#ffd23f", "#fff0a0", 4], ["#ff6b9d", "#ffc4da", 3.6]];
    for (let k = 0; k < (LOW_END ? 2 : 4); k++) {
      const sp = 0.5 + k * 0.17, ph = t * sp + k * 2.1, fx = x + Math.sin(ph) * w * 0.3, dir = Math.cos(ph) > 0 ? 1 : -1, fy = ty + h * (0.22 + k * 0.14) + Math.sin(t * 1.7 + k * 3) * 3 * u;
      fishShape(fx, fy, dir, FS[k][2] * u, FS[k][0], FS[k][1]);
    }
    if (!LOW_END) { c.fillStyle = "rgba(255,255,255,.7)"; for (let k = 0; k < 4; k++) { const by = ((t * 14 + k * 13) % (h - 12 * u)); c.beginPath(); c.arc(x - w * 0.4 + Math.sin(t * 3 + k) * 1.6 * u, ty + h - 10 * u - by, (1 + (k % 2) * 0.7) * u, 0, 6.283); c.fill(); } }
    c.restore();
    c.strokeStyle = "rgba(255,255,255,.8)"; c.lineWidth = 2 * u; rnd(x - w / 2 + 2, ty + 2, w - 4, h - 4, 5 * u); c.stroke(); c.fillStyle = "rgba(255,255,255,.22)"; rnd(x - w / 2 + 6 * u, ty + 6 * u, 5 * u, h - 14 * u, 3 * u); c.fill();
    c.fillStyle = "#2c2f3a"; rnd(x - w / 2 - 1, ty - 5 * u, w + 2, 6 * u, 3 * u); c.fill(); c.fillStyle = "rgba(255,255,255,.7)"; c.fillRect(x - w / 2 + 6 * u, ty - 3.2 * u, w - 12 * u, 1.8 * u);
  };
  function drawDecor(t, pass) {                                         // pass: back = پشت پت (دیوار، هوا، زمینِ دورتر) · front = جلوی پت (زمینِ نزدیک‌تر)
    const L = roomDecor(); if (!L.length) return;
    const u = decUnit(), baseY = H * 0.78;
    c.save(); c.globalAlpha = 1; c.textAlign = "center"; c.textBaseline = "middle";
    for (const d of L.slice().sort((a, b) => (a.zone === "surface" ? -1 : 0) - (b.zone === "surface" ? -1 : 0) || a.y - b.y)) {
      const front = (d.zone === "floor" || d.zone === "free") && d.y * H > baseY + 4;
      if ((pass === "front") !== front) continue;
      c.save(); c.globalAlpha = 1;
      if (d.zone === "surface") drawSurface(d, t);
      else {
        const fn = DECOR_DRAW[d.id];
        if (fn) {
          let rx = d.x, ry = d.y;
          if (!decorEdit && d.zone === "air" && rx > 0.32 && rx < 0.68 && ry > 0.24 && ry < 0.72) {
            if (d.id === "s_moon") { rx = 0.16; ry = 0.18; }
            else { rx = rx < 0.5 ? 0.20 : 0.80; ry = Math.min(ry, 0.24); }
          }
          if (d.flip) { c.save(); c.translate(rx * W, ry * H); c.scale(-1, 1); fn(0, 0, t, u, decCol(d.id)); c.restore(); }
          else fn(rx * W, ry * H, t, u, decCol(d.id));
        }
      }
      c.restore();
      if (decorEdit && d.zone !== "surface") { const b = decBox(d, u); c.strokeStyle = decorEdit.drag === d ? "#ffd76a" : "rgba(255,255,255,.7)"; c.lineWidth = 1.6; c.setLineDash([4, 4]); rnd(d.x * W + b[0], d.y * H + b[1], b[2] - b[0], b[3] - b[1], 8); c.stroke(); c.setLineDash([]); }
    }
    if (pass === "back" && decorEdit && activeSnap) {
      c.save();
      c.strokeStyle = "rgba(255, 215, 106, 0.9)";
      c.lineWidth = 2;
      c.setLineDash([5, 4]);
      c.beginPath();
      c.moveTo(activeSnap.x0 * W, activeSnap.y * H);
      c.lineTo(activeSnap.x1 * W, activeSnap.y * H);
      c.stroke();
      c.restore();
    }
    c.restore();
  }
  function drawAura(t, spc) {
    const A = { sun: ["255,196,60", "☀️"], moon: ["120,160,255", "🌙"], leaf: ["110,220,130", "🍃"], star: ["190,140,255", "✨"] }[st.aura];
    if (!A) return;
    const cyy = -spc.bodyRy * 0.95, R = spc.bodyRx + 38 + Math.sin(t * 2) * 3;
    const g = c.createRadialGradient(0, cyy, R * 0.3, 0, cyy, R); g.addColorStop(0, `rgba(${A[0]},.34)`); g.addColorStop(1, `rgba(${A[0]},0)`);
    c.fillStyle = g; c.beginPath(); c.arc(0, cyy, R, 0, 6.283); c.fill();
    if (!LOW_END) { c.save(); c.font = "15px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; for (let i = 0; i < 3; i++) { const a = t * 0.9 + i * 2.094; c.fillText(A[1], Math.cos(a) * (R - 8), cyy + Math.sin(a) * R * 0.55); } c.restore(); }
  }
  function drawSeason(t) {
    const k = st.season; if (!k || stillMotion()) return;
    const n = LOW_END ? 6 : 14;
    c.save();
    if (k === "summer") { const g = c.createRadialGradient(W * 0.92, 0, 4, W * 0.92, 0, W * 0.8); g.addColorStop(0, "rgba(255,214,120,.22)"); g.addColorStop(1, "rgba(255,214,120,0)"); c.fillStyle = g; c.fillRect(0, 0, W, H); c.restore(); return; }
    for (let i = 0; i < n; i++) {
      const fx = (i * 61.3 + Math.sin(t * 0.7 + i * 1.7) * 14 + W) % W, fy = ((t * (k === "winter" ? 22 : 30) + i * 47) % (H + 20)) - 10;
      c.save(); c.translate(fx, fy); c.rotate(t * (k === "winter" ? 0.4 : 1.4) + i);
      if (k === "winter") { c.fillStyle = "rgba(255,255,255,.85)"; c.beginPath(); c.arc(0, 0, 2.2, 0, 6.283); c.fill(); }
      else if (k === "autumn") { c.fillStyle = ["#e8832a", "#c9561f", "#e9b23a"][i % 3]; c.beginPath(); c.ellipse(0, 0, 5, 2.6, 0, 0, 6.283); c.fill(); }
      else { c.fillStyle = "rgba(255,183,208,.9)"; c.beginPath(); c.ellipse(0, 0, 3.6, 2, 0, 0, 6.283); c.fill(); }
      c.restore();
    }
    c.restore();
  }

  // ── بسکتبال: ۱۰ شوت، سه سطح (حلقه‌ی ثابت ← متحرک ← متحرک + باد)، شوت طلایی، رکورد ──
  const BALL_SHOTS = 10;
  const ballG = () => 820 * Math.max(0.8, Math.min(1.4, H / 250));          // گرانش (px/s²)
  const ballHoopX = (tm) => { const lv = ballLevel(ball); return lv >= 1 ? W * 0.79 + Math.sin(tm / 1000 * 1.3) * W * 0.1 : W * 0.8; };
  // سرعت رهاکردن از روی حرکت ۱۲۰ms آخر انگشت؛ اگر انگشت قبل از رها شدن ایستاده باشد، پرتاب ضعیف می‌شود
  function ballFlick(now) {
    const h = ball.h || []; if (h.length < 2) return { vx: 0, vy: 0 };
    const a = h.find((q) => now - q.t < 130) || h[0], b = h[h.length - 1], dt = Math.max(0.016, (b.t - a.t) / 1000);
    const age = (now - b.t) / 1000, fade = age > 0.07 ? Math.max(0, 1 - (age - 0.07) / 0.08) : 1;
    let vx = ((b.x - a.x) / dt) * fade, vy = ((b.y - a.y) / dt) * fade;
    const m = Math.hypot(vx, vy), cap = 1250 * Math.max(0.85, H / 250 * 0.9); if (m > cap) { vx *= cap / m; vy *= cap / m; }
    return { vx: vx * 0.8, vy: vy * 0.8 };
  }
  // نقطه‌ی عبور از ارتفاع حلقه و زمانش، برای راهنما و کمک‌هدف
  function ballAim(x, y, vx, vy, wind) {
    const g = ballG(), hy = H * 0.3, disc = vy * vy + 2 * g * (hy - y);
    if (disc < 0) return null;
    const t = (-vy + Math.sqrt(disc)) / g;
    return { t, x: x + vx * t + 0.5 * (wind || 0) * t * t };
  }
  function ballLaunch(v) {   // کمک‌هدف ملایم: اگر نزدیک حلقه بود کمی به سمت حلقه هدایتش می‌کند
    const b = ball, a = ballAim(b.x, b.y, v.vx, v.vy, b.wind);
    if (a && a.t > 0.15) { const err = ballHoopX(performance.now() + a.t * 1000) - a.x; if (Math.abs(err) < 70) v.vx += (err * 0.45) / a.t; }
    b.vx = v.vx; b.vy = v.vy;
  }
  function ballGuide(x, y, vx, vy) {   // فقط ابتدای مسیر با چند نقطه؛ نه کل مسیر
    const g = ballG(), a = ballAim(x, y, vx, vy, ball.wind), T = a ? a.t * 0.42 : 0.5;
    c.save(); c.fillStyle = "#fff";
    for (let i = 1; i <= 7; i++) { const tt = (T * i) / 7; c.globalAlpha = 0.85 * (1 - (i - 1) / 7); c.beginPath(); c.arc(x + vx * tt + 0.5 * (ball.wind || 0) * tt * tt, y + vy * tt + 0.5 * g * tt * tt, 3.4 - i * 0.22, 0, 6.283); c.fill(); }
    c.restore();
  }
  const ballLevel = (b) => (b.shot < 3 ? 0 : b.shot < 6 ? 1 : 2);
  function ballNewShot() {
    const b = ball, lv = ballLevel(b);
    b.x = W * (0.1 + Math.random() * 0.36); b.y = H - 28; b.sx = b.x; b.vx = 0; b.vy = 0; b.rot = 0;
    b.thrown = false; b.dragging = false; b.scored = false; b.rim = false; b.restAt = 0; b.gold = (b.shot + 1) % 5 === 0;
    b.wind = lv === 2 ? (Math.random() < 0.5 ? -1 : 1) * Math.round(25 + Math.random() * 45) : 0;
    if (b.shot === 3 || b.shot === 6) b.banner = { txt: b.shot === 3 ? "سطح ۲ · حلقه حرکت می‌کنه! 🎯" : "سطح ۳ · حلقه + باد! 💨", until: performance.now() + 1800 };
    else if (b.gold) b.banner = { txt: "شوت طلایی · امتیاز دو برابر! 🌟", until: performance.now() + 1500 };
  }
  function ballFinish() {
    const b = ball; if (!b) return;
    const cb = b.onDone, res = { score: b.score, made: b.made, shots: b.shot, best: b.best };
    ball = null;
    if (res.shots > 0) cb?.(res);
  }
  function ballResolve(now) {
    const b = ball;
    if (!b.scored) { b.streak = 0; if (Math.random() < 0.5) say(["نشد! دوباره 💪", "یه ذره مونده بود 😅"][Math.floor(Math.random() * 2)], 1100); }
    b.shot++;
    if (b.shot >= BALL_SHOTS) { b.over = now + 900; b.thrown = false; b.x = -99; } else ballNewShot();
  }

  // ── پنالتی: پت دروازه‌بان است؛ توپ را به سمت دروازه فلیک کن ──
  const penGoal = () => ({ x0: W * 0.1, x1: W * 0.9, y0: H * 0.2, y1: H * 0.74 });
  function penReset() {
    const m = mini; m.phase = "aim"; m.fl = null; m.drag = null; m.msg = null;
    m.sx = W * (0.3 + Math.random() * 0.4); m.sy = H * 0.9;
    m.keeper = { x: 0, tilt: 0, jump: 0 };
  }
  function penRelease() {
    const m = mini, d = m.drag, now = performance.now(); m.drag = null;
    if (!d || m.phase !== "aim" || d.h.length < 2) return;
    const a = d.h.find((q) => now - q.t < 170) || d.h[0], b = d.h[d.h.length - 1];
    const dt = Math.max(30, b.t - a.t), dx = b.x - a.x, dy = b.y - a.y;
    if (dy > -18) return;
    const sp = Math.hypot(dx, dy) / dt, pw = Math.max(0, Math.min(1, (sp - 0.35) / 1.3)), G = penGoal();
    const ty = G.y1 - 8 - pw * (G.y1 - G.y0 + 34), tx = m.sx + (dx / -dy) * (m.sy - ty);
    const pRead = Math.min(0.75, 0.3 + 0.09 * m.i + 0.03 * m.goals);
    const side = Math.random() < pRead ? (tx < W / 2 - W * 0.12 ? -1 : tx > W / 2 + W * 0.12 ? 1 : 0) : [-1, 0, 1][Math.floor(Math.random() * 3)];
    const dur = 0.95 - 0.5 * pw, delay = 0.14 + Math.random() * 0.1, kp = Math.max(0, Math.min(1, (dur - delay) / 0.45));
    const kx = W / 2 + side * W * 0.27 * (1 - Math.pow(1 - kp, 2));
    let res = "goal";
    if (ty < G.y0 - 3) res = "over";
    else if (tx < G.x0 - 4 || tx > G.x1 + 4) res = "wide";
    else if (Math.abs(tx - G.x0) < 8 || Math.abs(tx - G.x1) < 8) res = "post";
    else if (Math.abs(tx - kx) < W * 0.13 + kp * W * 0.03 && ty > G.y1 - H * (side === 0 ? 0.5 : 0.42)) res = "save";
    const corner = res === "goal" && Math.abs(tx - W / 2) > W * 0.3 && ty < G.y0 + (G.y1 - G.y0) * 0.4;
    m.phase = "fly"; m.fl = { t0: now, dur: dur * 1000, tx, ty, res, side, delay: delay * 1000, corner };
    onInteract?.("tap");
  }
  function penFinishShot(now) {
    const m = mini, f = m.fl;
    m.phase = "result"; m.resAt = now;
    if (f.res === "goal") {
      m.goals++; m.streak++;
      const pts = 3 + (f.corner ? 2 : 0) + Math.min(3, m.streak - 1); m.score += pts;
      m.msg = `GOAL! +${pts}${f.corner ? " · گوشه‌ی بالا ⭐" : ""}`; m.net = now;
      spawn("🎉", f.tx, f.ty, 5, 36); spawn("⭐", f.tx, f.ty, 3, 26); say(["آخ! گل خوردم 🥲", "عالی زدی! 👏"][Math.floor(Math.random() * 2)], 1100); onInteract?.("sport:goal");
    } else {
      m.streak = 0;
      m.msg = { save: "مهار شد! 🧤", post: "تیر دروازه! 😮", wide: "بیرون زد! 💨", over: "از بالای دروازه! 🚀" }[f.res];
      if (f.res === "save") { trigger("play"); hopUntil = now + 520; say("گرفتمش! 🧤", 1100); spawn("🧤", f.tx, f.ty, 3, 24); onInteract?.("sport:save"); }
      if (f.res === "post") onInteract?.("sport:post");
    }
  }
  function penStageUpdate(now) {          // حرکت دروازه‌بان (خودِ پت)
    const m = mini, k = m.keeper, f = m.fl;
    if (m.phase === "aim") { k.x += (Math.sin(now / 420) * 8 - k.x) * 0.1; k.tilt *= 0.85; k.jump *= 0.8; }
    else if (f) {
      const kp = Math.max(0, Math.min(1, (now - f.t0 - f.delay) / 450)), e = 1 - Math.pow(1 - kp, 2);
      k.x = f.side * W * 0.27 * e; k.tilt = f.side * 0.95 * e; k.jump = 34 * Math.sin(kp * Math.PI) * (f.side === 0 ? 1.4 : 0.7);
    }
  }
  function drawPitch(t) {
    const G = penGoal();
    const sky = c.createLinearGradient(0, 0, 0, H * 0.5); sky.addColorStop(0, "#5aa9f0"); sky.addColorStop(1, "#cfe8ff");
    c.fillStyle = sky; c.fillRect(0, 0, W, H);
    c.fillStyle = "#2f9e57"; c.fillRect(0, G.y1 - 20, W, H);
    for (let i = 0; i < 7; i++) { c.fillStyle = i % 2 ? "rgba(255,255,255,.06)" : "rgba(0,0,0,.05)"; c.fillRect(0, G.y1 - 20 + i * ((H - G.y1 + 20) / 7), W, (H - G.y1 + 20) / 7); }
    c.fillStyle = "rgba(0,0,0,.18)"; c.fillRect(G.x0 + 6, G.y0 + 6, G.x1 - G.x0 - 12, G.y1 - G.y0 - 6);       // عمق دروازه
    c.strokeStyle = "rgba(255,255,255,.32)"; c.lineWidth = 1;
    const wob = mini && mini.net && performance.now() - mini.net < 500 ? Math.sin(t * 40) * 2.5 : 0;
    for (let x = G.x0; x <= G.x1; x += 16) { c.beginPath(); c.moveTo(x + wob, G.y0); c.lineTo(x + wob, G.y1); c.stroke(); }
    for (let y = G.y0; y <= G.y1; y += 16) { c.beginPath(); c.moveTo(G.x0, y + wob); c.lineTo(G.x1, y + wob); c.stroke(); }
    c.strokeStyle = "#ffffff"; c.lineWidth = 5; c.lineCap = "round";
    c.beginPath(); c.moveTo(G.x0, G.y1); c.lineTo(G.x0, G.y0); c.lineTo(G.x1, G.y0); c.lineTo(G.x1, G.y1); c.stroke();
    c.strokeStyle = "rgba(255,255,255,.55)"; c.lineWidth = 2; c.beginPath(); c.moveTo(0, G.y1); c.lineTo(W, G.y1); c.stroke();
  }

  // ── زمین مخصوص هر بازی (به‌جای اتاق) ──
  const lg = (y0, y1, a, b) => { const g = c.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, a); g.addColorStop(1, b); return g; };
  function drawArena(kind, t) {
    const hz = H * 0.66;
    if (kind === "ball") {                                  // سالن بسکتبال
      c.fillStyle = lg(0, hz, "#3b4a6b", "#5b6f98"); c.fillRect(0, 0, W, hz);
      c.fillStyle = "rgba(255,255,255,.07)"; for (let i = 0; i < 6; i++) c.fillRect(i * W / 6 + 6, 14, W / 6 - 12, 10);       // نورافکن‌های سقف
      c.fillStyle = "rgba(0,0,0,.18)"; c.fillRect(0, hz - 26, W, 26);
      for (let i = 0; i < 14; i++) { c.fillStyle = ["#e8c27a", "#d9b06a", "#cfa75e"][i % 3]; c.fillRect(i * W / 14, hz - 24, W / 14 - 2, 20); }  // جایگاه تماشاگران
      c.fillStyle = lg(hz, H, "#d9a35f", "#b9803f"); c.fillRect(0, hz, W, H - hz);
      c.strokeStyle = "rgba(90,50,10,.18)"; c.lineWidth = 1; for (let i = 1; i < 9; i++) { const y = hz + (H - hz) * (i / 9); c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
      c.strokeStyle = "rgba(255,255,255,.75)"; c.lineWidth = 3;
      c.beginPath(); c.moveTo(0, hz + 4); c.lineTo(W, hz + 4); c.stroke();
      c.beginPath(); c.ellipse(W * 0.8, H - 2, W * 0.32, (H - hz) * 0.95, 0, Math.PI, 2 * Math.PI); c.stroke();               // خط سه‌امتیازی
      c.strokeRect(W * 0.8 - W * 0.12, hz + 4, W * 0.24, H - hz - 8);
      c.beginPath(); c.arc(W * 0.8, hz + (H - hz) * 0.55, 18, 0, 6.283); c.stroke();
    } else if (kind === "stars") {                          // آسمان شب
      c.fillStyle = lg(0, H, "#0b1030", "#2b2a62"); c.fillRect(0, 0, W, H);
      const n = LOW_END ? 14 : 34; c.fillStyle = "#fff";
      for (let i = 0; i < n; i++) { c.globalAlpha = 0.35 + 0.5 * Math.abs(Math.sin(t * 1.2 + i)); c.fillRect((i * 97.3) % W, (i * 53.1) % (H * 0.6), 2, 2); }
      c.globalAlpha = 1; c.fillStyle = "#fff6c9"; c.beginPath(); c.arc(W * 0.16, H * 0.2, 20, 0, 6.283); c.fill(); c.fillStyle = "#2b2a62"; c.beginPath(); c.arc(W * 0.16 + 8, H * 0.2 - 5, 18, 0, 6.283); c.fill();
      c.fillStyle = "#1b2a55"; c.beginPath(); c.moveTo(0, H * 0.78); c.quadraticCurveTo(W * 0.3, H * 0.6, W * 0.6, H * 0.76); c.quadraticCurveTo(W * 0.85, H * 0.66, W, H * 0.74); c.lineTo(W, H); c.lineTo(0, H); c.fill();
      c.fillStyle = "#223a6b"; c.fillRect(0, H * 0.84, W, H * 0.16);
    } else if (kind === "jump") {                           // پارک و مسیر دویدن
      c.fillStyle = lg(0, hz, "#7cc6ff", "#d7efff"); c.fillRect(0, 0, W, hz);
      const off = (mini && mini.dist) || 0;
      c.fillStyle = "rgba(255,255,255,.9)"; for (let i = 0; i < 3; i++) { const x = ((i * 190 + 40 - off * 0.12) % (W + 120) + W + 120) % (W + 120) - 60; c.beginPath(); c.ellipse(x, 40 + i * 22, 34, 12, 0, 0, 6.283); c.ellipse(x + 20, 34 + i * 22, 22, 10, 0, 0, 6.283); c.fill(); }
      c.fillStyle = "#6bbf6a"; c.beginPath(); c.moveTo(0, hz); c.quadraticCurveTo(W * 0.25, hz - 46, W * 0.5, hz - 8); c.quadraticCurveTo(W * 0.78, hz - 54, W, hz - 6); c.lineTo(W, hz); c.fill();
      c.fillStyle = "#4fa95a"; c.fillRect(0, hz, W, H * 0.12);
      c.fillStyle = lg(H * 0.78, H, "#c9704a", "#a85736"); c.fillRect(0, H * 0.78, W, H * 0.22);
      c.strokeStyle = "rgba(255,255,255,.7)"; c.lineWidth = 2; c.beginPath(); c.moveTo(0, H * 0.78); c.lineTo(W, H * 0.78); c.stroke();
    } else if (kind === "memo") {                           // میز بازی
      c.fillStyle = lg(0, H, "#6a4426", "#4a2c16"); c.fillRect(0, 0, W, H);
      c.fillStyle = lg(0, H, "#2f7a55", "#1f5a3e"); c.beginPath(); c.roundRect(10, 10, W - 20, H - 20, 16); c.fill();
      c.strokeStyle = "rgba(255,255,255,.18)"; c.lineWidth = 2; c.beginPath(); c.roundRect(18, 18, W - 36, H - 36, 12); c.stroke();
    } else if (kind === "fish") {                           // دریاچه و اسکله
      c.fillStyle = lg(0, H * 0.5, "#8fd0ff", "#e8f6ff"); c.fillRect(0, 0, W, H * 0.5);
      c.fillStyle = "#7fb08a"; c.beginPath(); c.moveTo(0, H * 0.5); c.lineTo(W * 0.2, H * 0.3); c.lineTo(W * 0.42, H * 0.5); c.lineTo(W * 0.64, H * 0.26); c.lineTo(W * 0.86, H * 0.5); c.lineTo(W, H * 0.4); c.lineTo(W, H * 0.5); c.fill();
      c.fillStyle = lg(H * 0.5, H, "#4aa3e6", "#1f5fa8"); c.fillRect(0, H * 0.5, W, H * 0.5);
      c.strokeStyle = "rgba(255,255,255,.3)"; c.lineWidth = 1.5; for (let i = 0; i < 4; i++) { c.beginPath(); for (let x = W * 0.45; x <= W; x += 18) c.lineTo(x, H * 0.58 + i * 22 + Math.sin(t * 1.6 + x / 30 + i) * 2.2); c.stroke(); }
      c.fillStyle = "#6e7f4a"; c.beginPath(); c.moveTo(0, H * 0.6); c.lineTo(W * 0.3, H * 0.62); c.lineTo(W * 0.36, H); c.lineTo(0, H); c.fill();
      c.fillStyle = "#a06a38"; c.fillRect(0, H * 0.78, W * 0.62, H * 0.06);                                       // اسکله
      c.strokeStyle = "rgba(60,30,10,.45)"; c.lineWidth = 1.5; for (let x = 8; x < W * 0.62; x += 22) { c.beginPath(); c.moveTo(x, H * 0.78); c.lineTo(x, H * 0.84); c.stroke(); }
      c.fillStyle = "#7d4f25"; for (const x of [W * 0.1, W * 0.58]) c.fillRect(x, H * 0.84, 8, H * 0.14);
    } else if (kind === "cook") {                           // آشپزخانه
      c.fillStyle = "#f3e7d3"; c.fillRect(0, 0, W, H * 0.6);
      c.strokeStyle = "rgba(0,0,0,.08)"; c.lineWidth = 1; for (let x = 0; x < W; x += 28) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H * 0.6); c.stroke(); } for (let y = 0; y < H * 0.6; y += 28) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
      c.fillStyle = "#9bd0f5"; c.fillRect(W * 0.08, H * 0.1, W * 0.2, H * 0.22); c.strokeStyle = "#8a5a2b"; c.lineWidth = 4; c.strokeRect(W * 0.08, H * 0.1, W * 0.2, H * 0.22);
      c.fillStyle = "#c98f55"; c.fillRect(0, H * 0.6, W, H * 0.06); c.fillStyle = "#8e5d33"; c.fillRect(0, H * 0.66, W, H * 0.04);
      for (let i = 0; i < 12; i++) for (let j = 0; j < 4; j++) { c.fillStyle = (i + j) % 2 ? "#e9dcc6" : "#cdbb9d"; c.fillRect(i * W / 12, H * 0.7 + j * (H * 0.3) / 4, W / 12 + 1, (H * 0.3) / 4 + 1); }
    } else if (kind === "seek") {                           // حیاط
      c.fillStyle = lg(0, H * 0.55, "#8fd0ff", "#e8f6ff"); c.fillRect(0, 0, W, H * 0.55);
      c.fillStyle = "#b98a54"; c.fillRect(0, H * 0.34, W, H * 0.22); c.fillStyle = "rgba(0,0,0,.14)"; for (let x = 0; x < W; x += 22) c.fillRect(x, H * 0.34, 2, H * 0.22);
      c.fillStyle = lg(H * 0.56, H, "#6fc16a", "#3f8f4a"); c.fillRect(0, H * 0.56, W, H * 0.44);
      drawGarden();
    }
  }

  // ── پرش از مانع، حافظه، ماهیگیری ──
  const MEMO_E = ["🍓", "🍪", "🐟", "🌸", "⭐", "🎈", "🍄", "🧁", "🎵", "🍀"], MEMO_MAX = 14;
  const memoScore = (m) => m.pairs * 4 + (m.pairs === 6 ? (MEMO_MAX - m.moves) * 2 : 0);
  const memoLayout = () => { const cw = Math.min((W - 24) / 4, (H - 78) / 3), gx = (W - cw * 4) / 2; return { cw, gx, gy: 54, pad: 6 }; };
  function jumpStep(now) {
    const m = mini, dt = Math.min(0.05, (now - (m.last || now)) / 1000); m.last = now;
    if (m.over) return;
    m.vh -= 900 * dt; m.h = Math.max(0, m.h + m.vh * dt); if (m.h === 0) m.vh = 0;
    const sp = Math.min(330, 170 + m.passed * 5), px = W * 0.28;
    m.dist = (m.dist || 0) + sp * dt;
    if (now > m.next) {
      const k = Math.random();
      m.obs.push({ x: W + 30, e: k < 0.5 ? "🪨" : k < 0.8 ? "🌵" : "🧱", passed: false });
      if (Math.random() < 0.5) m.coins.push({ x: W + 30 + 70 + Math.random() * 40, y: H * 0.78 - 78 - Math.random() * 20, got: false });
      m.next = now + (0.9 + Math.random() * 0.8) * 1000 * (170 / sp) * 1.1 + 350;
    }
    for (const o of m.obs) {
      o.x -= sp * dt;
      if (!o.passed && o.x < px - 26) { o.passed = true; m.passed++; m.score += 1; }
      if (!o.hit && now > m.inv && Math.abs(o.x - px) < 24 && m.h < 26) { o.hit = true; m.lives--; m.inv = now + 1100; spawn("💥", px, H * 0.74, 3, 22); onInteract?.("idle:sigh"); if (m.lives <= 0) { m.over = true; m.overAt = now; say("اوه نه! 😵", 1200); } }
    }
    for (const q of m.coins) { q.x -= sp * dt; if (!q.got && Math.abs(q.x - px) < 24 && Math.abs(q.y - (H * 0.78 - 28 - m.h)) < 34) { q.got = true; m.score += 2; spawn("⭐", q.x, q.y, 3, 22); onInteract?.("sport:coin"); } }
    m.obs = m.obs.filter((o) => o.x > -40); m.coins = m.coins.filter((q) => q.x > -40 && !q.got);
    if (m.passed >= 40 && !m.over) { m.over = true; m.overAt = now; say("وای چه سرعتی! 🏃", 1200); }
  }
  const FISH = [["🐟", 1, 55], ["🐠", 2, 25], ["🐡", 3, 12], ["🦈", 6, 3], ["👢", 0, 5]];
  const fishPick = () => { let r = Math.random() * 100; for (const f of FISH) { if ((r -= f[2]) < 0) return f; } return FISH[0]; };

  // ── ماهیگیری: چوب خم‌شونده با دسته، حلقه‌ها و چرخ؛ نخ، شناور و قلاب؛ انداختن، انتظار، نیش و بالا کشیدن ──
  const dirtX = (sp) => petGeo.cx + sp.ux * (sp.face ? petGeo.headR * 0.95 : petGeo.bodyRx * 0.62), dirtY = (sp) => (sp.face ? petGeo.headY + sp.uy * petGeo.headR * 0.88 : petGeo.bodyY + sp.uy * petGeo.bodyRy * 0.62);
  function drawFishing(m, now) {
    const g = petGeo, tx = W * 0.76, ty = H * 0.64 + 8;
    const base = { x: g.cx + g.bodyRx * 0.4, y: g.bodyY + g.bodyRy * 0.05 };
    const ck = m.castT0 ? Math.min(1, (now - m.castT0) / 800) : 1;
    let ang = -1.0, bend = 5 + Math.sin(now / 600) * 1.2;
    if (m.phase === "wait" && ck < 1) { ang = ck < 0.3 ? -1.0 - 0.7 * (ck / 0.3) : ck < 0.55 ? -1.7 + 1.55 * ((ck - 0.3) / 0.25) : -0.15 - 0.85 * ((ck - 0.55) / 0.45); bend = ck > 0.3 && ck < 0.6 ? -13 : 8; }
    else if (m.phase === "bite") bend = 17 + Math.sin(now / 45) * 5;
    else if (m.phase === "result" && m.catchE) bend = 14;
    const L = Math.min(W * 0.32, 150), nx = -Math.sin(ang), ny = Math.cos(ang);
    const tip = { x: base.x + Math.cos(ang) * L + nx * bend * 0.8, y: base.y + Math.sin(ang) * L + ny * bend * 0.8 };
    const ctl = { x: (base.x + tip.x) / 2 + nx * bend, y: (base.y + tip.y) / 2 + ny * bend };
    const q = (u) => ({ x: (1 - u) * (1 - u) * base.x + 2 * (1 - u) * u * ctl.x + u * u * tip.x, y: (1 - u) * (1 - u) * base.y + 2 * (1 - u) * u * ctl.y + u * u * tip.y });
    // موقعیت شناور
    let bob = null, hang = false;
    if (m.phase === "wait" && ck < 1) {
      if (ck < 0.5) { hang = true; bob = { x: tip.x, y: tip.y + 30 }; }
      else { const k = (ck - 0.5) / 0.5; bob = { x: tip.x + (tx - tip.x) * k, y: tip.y + (ty - tip.y) * k - Math.sin(k * Math.PI) * 80 }; }
    } else if (m.phase === "wait" || m.phase === "bite") {
      if (!m.landed) { m.landed = true; spawn("💦", tx, ty - 6, 3, 18); onInteract?.("idle:sniff"); }
      const dip = m.phase === "bite" ? 9 + Math.sin(now / 50) * 4 : Math.sin(now / 420) * 2;
      bob = { x: tx, y: ty + dip };
    } else { hang = true; bob = { x: tip.x + Math.sin(now / 300) * 3, y: tip.y + 34 }; }
    // چوب
    c.save(); c.lineCap = "round";
    for (let i = 0; i < 14; i++) {
      const a = q(i / 14), b = q((i + 1) / 14), u = i / 14;
      c.strokeStyle = u < 0.2 ? "#e9cba0" : u < 0.5 ? "#8a5a2c" : "#b57f45"; c.lineWidth = u < 0.2 ? 8 : 5.2 - 3.4 * u;
      c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
    }
    const r0 = q(0.22); c.fillStyle = "#c7ccd4"; c.strokeStyle = "#6b7280"; c.lineWidth = 1.4; c.beginPath(); c.arc(r0.x + nx * 7, r0.y + ny * 7, 5, 0, 6.283); c.fill(); c.stroke();      // چرخ
    c.strokeStyle = "#6b7280"; c.lineWidth = 1.2; for (const u of [0.45, 0.68, 0.88]) { const a = q(u); c.beginPath(); c.arc(a.x + nx * 2.6, a.y + ny * 2.6, 2, 0, 6.283); c.stroke(); }  // حلقه‌های نخ
    c.fillStyle = "#6b7280"; c.beginPath(); c.arc(tip.x, tip.y, 2.4, 0, 6.283); c.fill();
    // نخ
    c.strokeStyle = "rgba(255,255,255,.85)"; c.lineWidth = 1.2; c.beginPath(); c.moveTo(tip.x, tip.y);
    const sag = hang ? 4 : m.phase === "bite" ? 6 : 22;
    c.quadraticCurveTo((tip.x + bob.x) / 2, Math.max(tip.y, bob.y) + (hang ? 0 : sag) - (hang ? 0 : Math.abs(tip.y - bob.y) * 0.1), bob.x, bob.y - 6); c.stroke();
    // شناور: نیمه‌ی بالا قرمز، پایین سفید؛ هنگام نیش می‌رود زیر آب
    const sunk = m.phase === "bite" ? 0.35 : 0;
    c.save(); c.translate(bob.x, bob.y);
    if (sunk) { c.beginPath(); c.rect(-12, -14, 24, 14 + (1 - sunk) * 4); c.clip(); }
    c.fillStyle = "#fff"; c.beginPath(); c.ellipse(0, 0, 5.5, 7, 0, 0, 6.283); c.fill();
    c.fillStyle = "#e53935"; c.beginPath(); c.ellipse(0, 0, 5.5, 7, 0, Math.PI, 2 * Math.PI); c.fill();
    c.strokeStyle = "#e53935"; c.lineWidth = 1.6; c.beginPath(); c.moveTo(0, -7); c.lineTo(0, -12); c.stroke();
    c.restore();
    if (hang) { c.strokeStyle = "#cfd4dc"; c.lineWidth = 1.6; c.beginPath(); c.moveTo(bob.x, bob.y + 7); c.lineTo(bob.x, bob.y + 15); c.arc(bob.x - 3.5, bob.y + 15, 3.5, 0, Math.PI); c.stroke(); }   // قلاب
    else { c.strokeStyle = "rgba(255,255,255,.5)"; c.lineWidth = 1.4; for (let i = 0; i < 2; i++) { const k = ((now / 900) + i * 0.5) % 1; c.globalAlpha = 0.6 * (1 - k); c.beginPath(); c.ellipse(bob.x, ty + 4, 8 + k * 22, 2.6 + k * 7, 0, 0, 6.283); c.stroke(); } c.globalAlpha = 1; }
    if (m.phase === "result" && m.catchE && now - m.resAt < 1200) { c.font = "26px sans-serif"; c.textAlign = "center"; c.fillText(m.catchE, bob.x, bob.y + 26 + Math.sin(now / 90) * 3); }
    c.restore();
  }

  // ── مینی‌بازی‌ها: قایم‌باشک و آشپزی ──
  const SEEK = [[0.13, 0.72, "tree"], [0.37, 0.82, "bush"], [0.63, 0.76, "barrel"], [0.87, 0.72, "house"]];
  const FOODS = ["🥕", "🍅", "🥩", "🧀", "🍄", "🥦", "🐟", "🍎"];
  const seekSpots = () => SEEK.map(([fx, fy, e]) => ({ x: W * fx, y: H * fy, e }));
  // مخفیگاه‌های حیاط: درخت، بوته‌ی توت، بشکه‌ی چوبی، خانه‌ی سگ (وکتور، با سایه و جزئیات)
  function drawSeekSpot(id, x, y, t, shake) {
    const k = Math.max(0.8, Math.min(1.3, H / 260)), sw = Math.sin(t * 1.3 + x) * 1.2;
    c.save(); c.translate(x + shake, y); c.scale(k, k); c.fillStyle = "rgba(0,0,0,.22)"; c.beginPath(); c.ellipse(0, 25, id === "tree" ? 26 : 22, 5, 0, 0, 6.283); c.fill();
    if (id === "tree") {
      const tg = c.createLinearGradient(-7, 0, 7, 0); tg.addColorStop(0, "#8a5a2b"); tg.addColorStop(1, "#5e3a18"); c.fillStyle = tg; c.beginPath(); c.moveTo(-7, 26); c.lineTo(-5, -4); c.lineTo(5, -4); c.lineTo(7, 26); c.closePath(); c.fill();
      c.strokeStyle = "rgba(40,20,5,.35)"; c.lineWidth = 1; c.beginPath(); c.moveTo(-2, 22); c.lineTo(-2, 4); c.moveTo(2.5, 20); c.lineTo(3, 8); c.stroke();
      for (const [cx, cy, r, col] of [[-13, -8, 14, "#2f7f3d"], [13, -8, 14, "#2f7f3d"], [0, -22, 17, "#3f9a4a"], [-6, -10, 15, "#4fb35a"], [8, -12, 13, "#58bd62"]]) { c.fillStyle = col; c.beginPath(); c.arc(cx + sw, cy, r, 0, 6.283); c.fill(); }
      c.fillStyle = "rgba(255,255,255,.16)"; c.beginPath(); c.ellipse(-7 + sw, -26, 8, 4, -0.5, 0, 6.283); c.fill();
      c.fillStyle = "#e8564a"; for (const [ax, ay] of [[-12, -4], [9, -14], [2, -24], [14, -3]]) { c.beginPath(); c.arc(ax + sw, ay, 2.4, 0, 6.283); c.fill(); }
    } else if (id === "bush") {
      for (const [cx, cy, r, col] of [[-16, 8, 13, "#2a7a3a"], [16, 8, 13, "#2a7a3a"], [0, 0, 17, "#3a9449"], [-8, 6, 14, "#46a656"], [9, 4, 13, "#4fb35a"]]) { c.fillStyle = col; c.beginPath(); c.arc(cx + sw * 0.5, cy, r, 0, 6.283); c.fill(); }
      c.fillStyle = "#d8344f"; for (const [bx, by2] of [[-10, -2], [6, -8], [14, 6], [-3, 10], [-18, 10]]) { c.beginPath(); c.arc(bx, by2, 2.3, 0, 6.283); c.fill(); c.fillStyle = "rgba(255,255,255,.7)"; c.beginPath(); c.arc(bx - 0.7, by2 - 0.7, 0.7, 0, 6.283); c.fill(); c.fillStyle = "#d8344f"; }
    } else if (id === "barrel") {
      const bg = c.createLinearGradient(-17, 0, 17, 0); bg.addColorStop(0, "#9a6430"); bg.addColorStop(0.5, "#c08246"); bg.addColorStop(1, "#7d4f25");
      c.fillStyle = bg; c.beginPath(); c.moveTo(-14, -14); c.quadraticCurveTo(-21, 6, -14, 26); c.lineTo(14, 26); c.quadraticCurveTo(21, 6, 14, -14); c.closePath(); c.fill();
      c.fillStyle = "#5f5f6e"; for (const by2 of [-8, 18]) { c.beginPath(); c.roundRect(-17, by2, 34, 4, 1.5); c.fill(); }
      c.strokeStyle = "rgba(60,30,10,.35)"; c.lineWidth = 1; for (const bx of [-6, 0, 6]) { c.beginPath(); c.moveTo(bx, -12); c.lineTo(bx, 25); c.stroke(); }
      c.fillStyle = "#6e4420"; c.beginPath(); c.ellipse(0, -14, 14, 4.5, 0, 0, 6.283); c.fill(); c.fillStyle = "#3b2410"; c.beginPath(); c.ellipse(0, -14, 11, 3, 0, 0, 6.283); c.fill();
    } else {
      c.fillStyle = "#d9a066"; c.fillRect(-20, -4, 40, 30); c.fillStyle = "rgba(90,50,20,.25)"; for (let yy = 2; yy < 26; yy += 7) c.fillRect(-20, yy, 40, 1.2);
      c.fillStyle = "#c2412f"; c.beginPath(); c.moveTo(-26, -3); c.lineTo(0, -26); c.lineTo(26, -3); c.closePath(); c.fill(); c.fillStyle = "#9c2e20"; c.beginPath(); c.moveTo(0, -26); c.lineTo(26, -3); c.lineTo(20, -3); c.lineTo(0, -20); c.closePath(); c.fill();
      c.fillStyle = "#3b2410"; c.beginPath(); c.moveTo(-9, 26); c.lineTo(-9, 8); c.arc(0, 8, 9, Math.PI, 0); c.lineTo(9, 26); c.closePath(); c.fill();
      c.fillStyle = "#fff6e8"; c.beginPath(); c.roundRect(-5, -12, 10, 5, 2); c.fill(); c.fillStyle = "#c2412f"; c.font = "6px sans-serif"; c.textAlign = "center"; c.fillText("🦴", 0, -8);
    }
    c.restore();
  }
  function drawGarden() {                                                       // پس‌زمینه‌ی حیاط: تپه، خورشید و ابر، سنگ‌فرش، علف و پروانه
    const now = performance.now() / 1000;
    c.fillStyle = "#fff3b0"; c.beginPath(); c.arc(W * 0.84, H * 0.13, 15, 0, 6.283); c.fill(); c.fillStyle = "rgba(255,243,176,.3)"; c.beginPath(); c.arc(W * 0.84, H * 0.13, 24, 0, 6.283); c.fill();
    c.fillStyle = "rgba(255,255,255,.85)"; for (const [cx, cy, r] of [[0.2, 0.14, 1], [0.55, 0.2, 0.8]]) { const px = ((cx * W + now * 4 * r) % (W + 80)) - 40; for (const [dx, dy, rr] of [[0, 0, 12], [13, 3, 9], [-13, 4, 8]]) { c.beginPath(); c.arc(px + dx, cy * H + dy, rr * r, 0, 6.283); c.fill(); } }
    c.fillStyle = "#7ec27a"; c.beginPath(); c.ellipse(W * 0.25, H * 0.35, W * 0.4, H * 0.07, 0, Math.PI, 6.283); c.fill(); c.fillStyle = "#68b36a"; c.beginPath(); c.ellipse(W * 0.78, H * 0.35, W * 0.36, H * 0.055, 0, Math.PI, 6.283); c.fill();
    c.fillStyle = "rgba(255,255,255,.55)"; for (let i = 0; i < 7; i++) { c.beginPath(); c.ellipse(W * (0.3 + i * 0.07) + (i % 2) * 6, H * (0.6 + i * 0.055), 11 - i * 0.4, 4 + i * 0.25, 0, 0, 6.283); c.fill(); }
    c.strokeStyle = "rgba(30,90,40,.55)"; c.lineWidth = 1.4; c.lineCap = "round";
    for (let i = 0; i < 26; i++) { const gx = (i * 71 + 13) % W, gy = H * 0.6 + ((i * 53) % Math.floor(H * 0.36)); for (let j = -1; j <= 1; j++) { c.beginPath(); c.moveTo(gx + j * 3, gy); c.lineTo(gx + j * 4.5, gy - 6 - (j === 0 ? 3 : 0)); c.stroke(); } }
    for (const [fx, fy, col] of [[0.05, 0.9, "#ffd23f"], [0.5, 0.93, "#ff8fb0"], [0.95, 0.88, "#ffffff"]]) { c.fillStyle = col; c.beginPath(); c.arc(W * fx, H * fy, 2.6, 0, 6.283); c.fill(); }
    if (!LOW_END) for (const [bx, by2, col] of [[0.3, 0.5, "#ff9ec4"], [0.7, 0.46, "#ffd76a"]]) {
      const px = W * bx + Math.sin(now * 0.7 + bx * 9) * 30, py = H * by2 + Math.cos(now * 1.1 + bx * 5) * 12, fl = Math.abs(Math.sin(now * 9 + bx * 7));
      c.fillStyle = col; c.beginPath(); c.ellipse(px - 3.5, py, 3.4 * fl + 0.6, 4.2, -0.3, 0, 6.283); c.ellipse(px + 3.5, py, 3.4 * fl + 0.6, 4.2, 0.3, 0, 6.283); c.fill();
    }
  }
  const cookSpot = () => ({ x: W * 0.14, y: H * 0.62 });
  const cookItems = () => mini.pool.map((e, i) => ({ e, x: W * (i + 1) / (mini.pool.length + 1), y: H - 30 }));
  function seekHide() {
    const m = mini; let i;
    do { i = Math.floor(Math.random() * SEEK.length); } while (i === m.hide);
    m.hide = i; m.phase = "hidden"; m.t0 = performance.now(); m.round++;
  }
  function miniTap(p) {
    const m = mini, now = performance.now();
    if (hitExit(p)) {
      const cb = m.onDone, sc2 = m.kind === "memo" ? memoScore(m) : m.score;
      const k = m.kind === "seek" ? m.found : m.kind === "pen" ? (m.i > 0 ? { score: m.score, goals: m.goals, shots: m.i } : null) : (m.kind === "jump" || m.kind === "memo" || m.kind === "fish") && sc2 > 0 ? { score: sc2 } : null;
      mini = null;
      if (k) cb?.(k);
      return;
    }
    if (m.kind === "jump") { if (!m.over && m.h <= 2) { m.vh = 430; onInteract?.("idle:hop"); } return; }
    if (m.kind === "fish") {
      if (m.phase === "idle") { m.phase = "wait"; m.t0 = now; m.castT0 = now; m.landed = false; m.catchE = null; m.biteAt = now + 800 + 1300 + Math.random() * 2400; m.msg = null; onInteract?.("tap"); }
      else if (m.phase === "wait") { if (now - m.castT0 < 800) return; m.phase = "result"; m.resAt = now; m.msg = "زود بود! 😅"; m.cast++; onInteract?.("idle:sigh"); }
      else if (m.phase === "bite") { const f = fishPick(); m.score += f[1]; m.phase = "result"; m.resAt = now; m.cast++; m.catch = f[0]; m.catchE = f[1] ? [...f[0]][0] : "👢"; m.msg = f[1] ? `${f[0]} +${f[1]}` : "بوت کهنه! 👢"; spawn(f[1] ? "⭐" : "💧", W * 0.76, H * 0.64, 3, 24); if (f[1]) { trigger("play"); onInteract?.("idle:hop"); } }
      return;
    }
    if (m.kind === "memo") {
      if (m.lock > now) return;
      const L = memoLayout(); let hit = -1;
      m.cards.forEach((cd, i) => { const x = L.gx + (i % 4) * L.cw, y = L.gy + Math.floor(i / 4) * L.cw; if (p.x >= x && p.x <= x + L.cw && p.y >= y && p.y <= y + L.cw) hit = i; });
      if (hit < 0 || m.cards[hit].open || m.cards[hit].done) return;
      m.cards[hit].open = true; onInteract?.("tap");
      if (m.first < 0) { m.first = hit; return; }
      const a = m.cards[m.first], b = m.cards[hit]; m.moves++;
      if (a.e === b.e) { a.done = b.done = true; m.pairs++; m.first = -1; spawn("✨", W / 2, H / 2, 4, 40); if (m.pairs === 6) { m.over = true; m.overAt = now; say("همه رو پیدا کردی! 🧠", 1400); onInteract?.("sport:goal"); } }
      else { m.lock = now + 750; const i0 = m.first; m.first = -1; setTimeout(() => { if (mini === m) { a.open = false; b.open = false; } }, 750); }
      if (m.moves >= MEMO_MAX && m.pairs < 6) { m.over = true; m.overAt = now + 800; }
      return;
    }
    if (m.kind === "pen") {
      if (m.phase === "aim" && Math.hypot(p.x - m.sx, p.y - m.sy) < 52) m.drag = { h: [{ x: p.x, y: p.y, t: now }] };
      return;
    }
    if (m.kind === "seek") {
      if (m.phase !== "hidden") return;
      const sp = seekSpots();
      let hit = -1;
      for (let i = 0; i < sp.length; i++) if (Math.hypot(p.x - sp[i].x, p.y - sp[i].y) < 48) hit = i;
      if (hit < 0) return;
      if (hit === m.hide) {
        m.phase = "found"; m.found++; m.next = now + 1300;
        posX = targetX = Math.max(-W * 0.3, Math.min(W * 0.3, sp[hit].x - W / 2));
        hopUntil = now + 520; tailBoost = now + 1200;
        trigger("play"); say(["پیدام کردی! 🙈", "آخ جون! 🎉", "تو همیشه پیدام می‌کنی 💞"][Math.floor(Math.random() * 3)], 1500);
        spawn("✨", sp[hit].x, sp[hit].y, 5, 30); onInteract?.("idle:hop");
      } else { m.wrong[hit] = now + 380; spawn("❔", sp[hit].x, sp[hit].y - 20, 1, 12); onInteract?.("tap"); }
      return;
    }
    if (m.done) return;
    const it = cookItems(); let hit = -1;
    for (let i = 0; i < it.length; i++) if (Math.hypot(p.x - it[i].x, p.y - it[i].y) < 30) hit = i;
    if (hit < 0) return;
    const e = it[hit].e;
    if (m.need.includes(e) && !m.got.has(e) && !m.fly.some((f) => f.e === e)) {
      m.fly.push({ e, x0: it[hit].x, y0: it[hit].y, t0: now }); onInteract?.("tap");
    } else if (!m.need.includes(e)) {
      m.wrong[hit] = now + 380; m.lives--; spawn("❌", it[hit].x, it[hit].y - 24, 1, 14); onInteract?.("idle:sigh");
      if (m.lives <= 0) { m.done = true; m.fail = true; m.doneAt = now; say("اوه نه، این که تو دستور نبود 😅", 1600); }
    }
  }

  cv.addEventListener("pointerdown", (e) => {
    const p = rel(e);
    if (mini) { miniTap(p); return; }
    if (decorEdit) { const d = decorAt(p); if (d) { decorEdit.drag = d; decorEdit.x0 = d.x; decorEdit.y0 = d.y; decorEdit.moved = false; } return; }
    if (!game && !ball && !bath && !st.sleeping) {
      const dd = decorAt(p);
      if (dd) { targetX = Math.max(-W * 0.3, Math.min(W * 0.3, dd.x * W - W / 2)); spawn(dd.id === "plant" ? "🌿" : dd.id === "frame" ? "💞" : dd.id === "toybox" ? "💛" : "✨", dd.x * W, dd.y * H - 14, 2, 20); onInteract?.("tap"); return; }
    }
    rubbing = true; lastPt = p; rub = 0;
    if (game) {
      for (let i = game.stars.length - 1; i >= 0; i--) {
        const s = game.stars[i];
        if (Math.hypot(p.x - s.x, p.y - s.y) < 36) {
          game.stars.splice(i, 1);
          if (s.k === "meteor") { game.score = Math.max(0, game.score - 2); game.streak = 0; spawn("💥", s.x, s.y, 3, 24); onInteract?.("idle:sigh"); }
          else {
            game.streak++; game.score += s.k === "gold" ? 3 : 1;
            if (game.streak % 4 === 0) { game.score++; spawn("🔥", s.x, s.y - 12, 2, 20); }
            trigger("poke"); spawn(s.k === "gold" ? "🌟" : "✨", s.x, s.y, 5, 24); onInteract?.("idle:hop");
          }
          break;
        }
      }
      return;
    }
    if (ball) {
      if (hitExit(p)) { ballFinish(); return; }
      if (!ball.thrown && Math.hypot(p.x - ball.x, p.y - ball.y) < ball.r + 36) {
        ball.dragging = true;
        ball.vx = 0; ball.vy = 0;
        ball.lastX = p.x; ball.lastY = p.y; ball.lastT = performance.now();
        ball.x = p.x; ball.y = p.y;
      }
      return;
    }
    if (bath) {
      if (hitExit(p)) { bath = null; return; }
      const soapPos = { x: 42, y: H - 36 }, showerHook = { x: W - 44, y: 68 };
      if (Math.hypot(p.x - showerHook.x, p.y - showerHook.y) < 38) {
        bath.tool = "shower"; bath.draggingTool = "shower"; bath.spraying = true; bath.ptr = p; return;
      }
      if (Math.hypot(p.x - soapPos.x, p.y - soapPos.y) < 36) {
        bath.tool = "soap"; bath.draggingTool = "soap"; bath.spraying = false; bath.ptr = p; return;
      }
      bath.ptr = p; bath.draggingTool = bath.tool; bath.spraying = bath.tool === "shower";
      return;
    }
    const zone = zoneAt(p);
    touch = { p0: p, t0: performance.now(), zone, moved: 0, stroke: false };
    rubbing = false; lastPt = p; rub = 0;
    if (!zone) lookAt(p);
  });

  const endRub = (e) => {
    if (decorEdit?.drag) {
      const d = decorEdit.drag, moved = decorEdit.moved;
      decorEdit.drag = null; activeSnap = null;
      if (moved) decorEdit.onMove?.(d.id, d.x, d.y);
      else if (d.zone !== "surface") { d.flip = !d.flip; decorEdit.onFlip?.(d.id); }
      return;
    }
    if (touch && e && e.type === "pointerup" && !game && !ball && !bath) {
      const dtp = performance.now() - touch.t0;
      if (touch.moved < 14 && dtp < 450) { if (touch.zone) onTapPet(touch.p0, touch.zone); else onTapRoom(touch.p0); }
    }
    touch = null;
    rubbing = false; lastPt = null;
    if (bath) { bath.draggingTool = null; bath.spraying = false; }
    if (ball && ball.dragging) {
      ball.dragging = false;
      const fv = ballFlick(performance.now());
      if (fv.vy < -230) { ballLaunch(fv); ball.thrown = true; ball.t0 = performance.now(); ball.lt = ball.t0; ball.restAt = 0; trigger("play"); }   // رها کردن آرام = پرتاب نیست
      else { ball.vx = 0; ball.vy = 0; }
      ball.h = [];
    }
    if (mini && mini.kind === "pen" && mini.drag) penRelease();
  };
  cv.addEventListener("pointerup", endRub);
  cv.addEventListener("pointerleave", () => { endRub(); if (!holdLook) { tx = 0; ty = 0; } if (bath) bath.ptr = null; });

  let eatFood = "daily";
  const FOOD_FX = { baby: { daily: "🍼", snack: "🍌", treat: "🥗", feast: "🥣", cake: "🎂" }, big: { daily: "🥣", snack: "🍓", treat: "🍪", feast: "🍖", cake: "🍰", sandwich: "🥪", pizza: "🍕", burger: "🍔", fries: "🍟", icecream: "🍦", donut: "🍩" } };
  const EAT_LINES = {
    baby: { daily: ["مَلچ‌مُلوچ… شیر گرمم! 🍼", "آخ جون شیشه‌شیر 🥹"], snack: ["ممم موز! 🍌", "نرمه و شیرین 😋"], treat: ["پوره‌ی میوه‌ست! 🥣", "ممم… بازم! ✨"], feast: ["فرنی داغ و خوشمزه 🍮", "شکمم پر شد 🥹"], cake: ["کیک! جشن گرفتیم 🧁", "نوم نوم 🎉"] },
    big: { daily: ["به‌به نوش جانم! 😋", "غذای روزانه‌م عالیه 🥣"], snack: ["توت‌فرنگی! 🍓", "میان‌وعده‌ی تازه 😋"], treat: ["کلوچه! 🍪", "بازم بده! 🍪"], feast: ["چه ضیافتی! 🍖", "دستتون درد نکنه 💛"], cake: ["کیک جشن! 🎂", "به‌به چه کیکی 🥳"] , sandwich: ["ساندویچِ خوشمزه! 🥪", "به‌به نوش جونم 😋"], pizza:    ["پیتزااا! عاشقشم 🍕", "کش‌دار و عالی 💛"], burger:   ["چه برگری! 🍔", "انرژیم پر شد ⚡"], fries:    ["سیب‌زمینی ترد و داغ! 🍟", "یکی دیگه هم بده 😋"], icecream: ["بستنی خنک و شیرین! 🍦", "آخیش چه کیفی داد ✨"], donut:    ["دوناتِ شیرین! 🍩", "دهنم آب افتاد 🥹"] },
  };
  function trigger(kind) {
    let food = "daily"; if (kind.startsWith("eat:")) { food = kind.slice(4); kind = "eat"; }
    const now = performance.now();
    const dur = { poke: 520, pet: 1400, eat: 2200, play: 1700, bath: 1600, levelup: 2500 }[kind] || 1200;
    anim = { kind, start: now, until: now + dur };
    if (kind === "poke") { spSqY.kick(-2.5); spEar.kick(2.6); }
    else if (kind === "pet") { spSqY.kick(-1.5); spTilt.kick(1.2); }
    else if (kind === "eat") { spSqY.kick(-1.2); }
    else if (kind === "play") { spSqY.kick(3.1); spEar.kick(-2.8); }
    else if (kind === "levelup") { spSqY.kick(4.0); spEar.kick(-3.4); }
    const fk = st.stage === "baby" ? "baby" : "big";
    if (kind === "eat") { eatFood = FOOD_FX[fk][food] ? food : "daily"; spawn(FOOD_FX[fk][eatFood], W / 2 + posX, H * 0.56, 7, 60); }
    if (kind === "bath") spawn("🫧", W / 2, H * 0.5, 14, 120);
    if (kind === "pet") spawn("💗", W / 2 + posX, H * 0.38, 8, 70);
    if (kind === "levelup") spawn("⭐", W / 2 + posX, H * 0.4, 16, 130);
    const eatLines = EAT_LINES[fk][eatFood];
    const lines = {
      poke: st.stage === "baby" ? ["اوخ! قلقلکم اومد 🍼", "هی هی! ✨"] : ["بپر بپر! ✨", "اینجام! 🐾"],
      pet:  ["آخ جون نوازش 💖", (VOICE[st.kind] || "") + " عاشقتم 🥹", "بازم نازَم کن!"],
      eat:  eatLines,
      play: mini?.kind === "fish" ? ["صبر می‌کنم… 🎣", "ایول چه صیدی! 🐟"] : mini?.kind === "seek" ? ["پیدام کن! 🙈", "ایول! 💛"] : ball ? ["پرتاب! 🏀", "ایول چه شوتی! 💛"] : mini?.kind === "pen" ? ["بگیرمش! ⚽", "ایول چه شوتی! 💛"] : ["بگیرمش! 🎾", "ایول چه بازی‌ای! 💛"],
      bath: ["آخیش تمیز و خوشبو شدم! 🫧", "برق افتادم ✨"],
      levelup: ["بزرگ‌تر شدم! 🎉⭐"],
    };
    if (lines[kind] && !st.sleeping) say(lines[kind][Math.floor(Math.random() * lines[kind].length)]);
  }

  const VOICE = { dog: "هاپ هاپ~", cat: "میو~", rabbit: "فیت‌فیت~", bird: "جیک‌جیک~", fox: "یپ‌یپ~", panda: "هوم‌هوم~" };
  const sphere = (x, y, rx, ry, hi, base, sh) => {
    c.save(); c.translate(x, y); c.scale(1, ry / rx);
    const g = c.createRadialGradient(-rx * 0.32, -rx * 0.36, rx * 0.08, 0, 0, rx);
    g.addColorStop(0, hi); g.addColorStop(0.55, base); g.addColorStop(1, sh);
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, rx, 0, 6.283); c.fill();
    c.restore();
  };

  function drawShower(pos, spraying) {
    c.save();
    const topHandle = { x: pos.x + 8, y: pos.y - 22 };
    // شیلنگ منعطف از سقف بالا-راست متصل به بالای دسته
    c.strokeStyle = "#cbd5e1"; c.lineWidth = 4.5; c.lineCap = "round";
    c.beginPath();
    c.moveTo(W - 26, 0);
    c.bezierCurveTo(W - 22, pos.y * 0.45, topHandle.x + 18, topHandle.y - 20, topHandle.x, topHandle.y);
    c.stroke();
    c.strokeStyle = "rgba(15,23,42,.28)"; c.lineWidth = 1.4; c.setLineDash([3, 4]); c.stroke(); c.setLineDash([]);

    // دسته و سرِ دوش رو به پایین
    c.translate(pos.x, pos.y);
    c.rotate(spraying ? 0.22 : 0.12);
    const hg = c.createLinearGradient(-5, -24, 5, 0);
    hg.addColorStop(0, "#64748b"); hg.addColorStop(0.5, "#f8fafc"); hg.addColorStop(1, "#475569");
    c.fillStyle = hg;
    c.beginPath(); c.roundRect(-4.5, -24, 9, 24, 4); c.fill();

    // سر زنگوله‌ای رو به پایین
    const headG = c.createLinearGradient(-18, 0, 18, 12);
    headG.addColorStop(0, "#94a3b8"); headG.addColorStop(0.45, "#ffffff"); headG.addColorStop(1, "#475569");
    c.fillStyle = headG;
    c.beginPath();
    c.moveTo(-6, -2); c.quadraticCurveTo(-18, 1, -18, 9); c.lineTo(18, 9); c.quadraticCurveTo(18, 1, 6, -2); c.closePath();
    c.fill();

    // صفحه‌ی نازل و سوراخ‌های خروجی آب در پایین سر دوش
    c.fillStyle = "#1e293b";
    c.beginPath(); c.ellipse(0, 9, 17, 4, 0, 0, 6.283); c.fill();
    c.fillStyle = spraying ? "#7dd3fc" : "#94a3b8";
    for (let i = -2; i <= 2; i++) { c.beginPath(); c.arc(i * 5.5, 9, 1.3, 0, 6.283); c.fill(); }
    c.restore();
    return { x: pos.x - 4, y: pos.y + 12 };
  }

  function drawExitBtn() {
    c.save();
    c.globalAlpha = 1;
    c.fillStyle = "rgba(15, 23, 42, 0.78)";
    c.beginPath(); c.roundRect(12, 12, 68, 30, 15); c.fill();
    c.strokeStyle = "rgba(255,255,255,.25)"; c.lineWidth = 1; c.stroke();
    c.fillStyle = "#ffffff"; c.font = "700 12px Vazirmatn,sans-serif";
    c.textAlign = "center"; c.textBaseline = "middle";
    c.fillText("✕ خروج", 46, 27);
    c.restore();
  }
  const hitExit = (p) => p.x >= 10 && p.x <= 84 && p.y >= 10 && p.y <= 46;

  // خوراکی دقیقاً روی دهان: نوک شیشه‌شیر/قاشق/میوه در نقطه‌ی دهان (مختصات سر) و با خوردن کوچک می‌شود
  function drawFoodProp(ap, t, stage) {
    const f = eatFood, left = Math.max(0.2, 1 - ap * 0.8), chew = Math.sin(t * 16);
    c.save();
    if (stage === "baby" && f === "daily") {
      c.translate(1, 14); c.rotate(-0.95 + Math.sin(t * 14) * 0.05);
      c.fillStyle = "#fde68a"; c.beginPath(); c.ellipse(0, 4, 4.4, 6, 0, 0, 6.283); c.fill();
      c.fillStyle = "#ff8fa3"; c.beginPath(); c.roundRect(-9, 8, 18, 5, 2.5); c.fill();
      c.fillStyle = "rgba(220,235,250,.7)"; c.beginPath(); c.roundRect(-8.5, 12, 17, 32, 6); c.fill();
      const lv = 28 * left; c.fillStyle = "#fffaf0"; c.beginPath(); c.roundRect(-7, 42 - lv, 14, lv, 4); c.fill();
      c.strokeStyle = "rgba(120,140,170,.7)"; c.lineWidth = 1; for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(-5, 20 + i * 7); c.lineTo(1, 20 + i * 7); c.stroke(); }
    } else if (stage === "baby" && (f === "snack" || f === "treat" || f === "feast")) {
      c.translate(6, 19 + chew * 0.6); c.rotate(0.5);
      c.strokeStyle = "#cbd5e1"; c.lineWidth = 3; c.lineCap = "round"; c.beginPath(); c.moveTo(4, 1); c.lineTo(30, 7); c.stroke();
      c.fillStyle = "#e2e8f0"; c.beginPath(); c.ellipse(0, 0, 7, 4.6, 0, 0, 6.283); c.fill();
      c.fillStyle = f === "snack" ? "#ffe27a" : f === "treat" ? "#ff9a62" : "#fff1c9"; c.beginPath(); c.ellipse(-0.5, -2.4, 6 * left, 3.6 * left, 0, 0, 6.283); c.fill();
      if (f === "feast") { c.fillStyle = "#c98d24"; c.beginPath(); c.ellipse(-0.5, -4.4, 3.4 * left, 1.4 * left, 0, 0, 6.283); c.fill(); }
    } else if (stage === "baby") {
      c.font = `${26 * left}px sans-serif`; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("🧁", 14, 24 + chew);
    } else if (f === "daily") {
      c.translate(0, 38); c.fillStyle = "#e0e7ef"; c.beginPath(); c.ellipse(0, 0, 25, 7, 0, 0, 6.283); c.fill();
      c.fillStyle = "#d9b27a"; for (let i = 0; i < 7; i++) { c.beginPath(); c.arc(-14 + i * 4.6, -3 - (i % 2) * 2 + chew * 0.4, 3.6 * left + 0.6, 0, 6.283); c.fill(); }
      c.fillStyle = stage === "young" ? "#f59e0b" : "#e05a47"; c.beginPath(); c.moveTo(-26, 0); c.lineTo(-20, 13); c.lineTo(20, 13); c.lineTo(26, 0); c.closePath(); c.fill();
      c.fillStyle = "rgba(255,255,255,.35)"; c.fillRect(-18, 3, 36, 2.4);
    } else {
      const E = {
        snack: ["🍓", 22, 0], treat: ["🍪", 24, 0], feast: ["🍖", 30, 0.5], cake: ["🍰", 28, 0],
        sandwich: ["🥪", 26, -0.15], pizza: ["🍕", 28, 0.2], burger: ["🍔", 28, 0],
        fries: ["🍟", 26, -0.1], icecream: ["🍦", 28, 0.18], donut: ["🍩", 25, 0],
      }[f] || ["🍪", 24, 0];
      c.font = `${E[1] * left}px sans-serif`; c.textAlign = "center"; c.textBaseline = "middle"; c.translate(15, 23 + chew * 1.2); c.rotate(E[2]); c.fillText(E[0], 0, 0);
    }
    c.restore();
  }

  const BED_THEME = {
    room_cozy:    { wall0: "#1a1426", wall1: "#2c1e2e", fl: "#3b241b", wood: "#6e472b", blanket: "#c45c72", bTrim: "#f3c6cf", lamp: "#ffd782" },
    room_winter:  { wall0: "#2b1b12", wall1: "#42291a", fl: "#26170f", wood: "#59351c", blanket: "#9e2f3d", bTrim: "#f2d6c3", lamp: "#ffb35c" },
    room_space:   { wall0: "#050714", wall1: "#141033", fl: "#1b1640", wood: "#334155", blanket: "#4f46e5", bTrim: "#a5b4fc", lamp: "#7dd3fc" },
    room_beach:   { wall0: "#0c1e36", wall1: "#173554", fl: "#a6804e", wood: "#8c6239", blanket: "#0ea5a4", bTrim: "#cffafe", lamp: "#fde68a" },
    room_garden:  { wall0: "#0d1f1e", wall1: "#18332c", fl: "#2a4733", wood: "#6b4a2b", blanket: "#4d9e6b", bTrim: "#dcfce7", lamp: "#fef08a" },
    room_library: { wall0: "#111f24", wall1: "#1b3138", fl: "#2b1d15", wood: "#4f301b", blanket: "#2b6e5e", bTrim: "#d9c698", lamp: "#facc15" },
  };
  let bedLampOn = true;

  function drawBedroom(t) {
    const rk = roomKey(), bt = BED_THEME[rk] || BED_THEME.room_cozy;
    const wg = c.createLinearGradient(0, 0, 0, H * 0.72);
    wg.addColorStop(0, bt.wall0); wg.addColorStop(1, bt.wall1);
    c.fillStyle = wg; c.fillRect(0, 0, W, H * 0.72);
    c.fillStyle = bt.fl; c.fillRect(0, H * 0.72, W, H * 0.28);

    // پنجره‌ی شب با ماه و ستاره‌ها
    const wx = W * 0.1, wy = H * 0.14, ww = 56, wh = 62;
    c.save(); c.beginPath(); c.roundRect(wx, wy, ww, wh, rk === "room_space" ? 28 : 10); c.clip();
    c.fillStyle = "#080d24"; c.fillRect(wx, wy, ww, wh);
    for (let i = 0; i < 8; i++) {
      c.fillStyle = `rgba(255,255,255,${0.4 + 0.5 * Math.abs(Math.sin(t * 1.4 + i))})`;
      c.beginPath(); c.arc(wx + 8 + ((i * 19) % 42), wy + 8 + ((i * 17) % 40), 1.1, 0, 6.283); c.fill();
    }
    c.fillStyle = "#fff4cf"; c.beginPath(); c.arc(wx + 38, wy + 20, 7, 0, 6.283); c.fill();
    c.fillStyle = "#080d24"; c.beginPath(); c.arc(wx + 41, wy + 18, 6, 0, 6.283); c.fill();
    c.restore();
    c.strokeStyle = bt.wood; c.lineWidth = 3.5;
    c.beginPath(); c.roundRect(wx, wy, ww, wh, rk === "room_space" ? 28 : 10); c.stroke();

    // تاج تخت‌خواب و بالش
    const bx = W / 2, by = H * 0.78;
    c.fillStyle = bt.wood;
    c.beginPath(); c.roundRect(bx - 84, by - 72, 168, 56, [14, 14, 4, 4]); c.fill();
    c.fillStyle = "rgba(255,255,255,0.08)";
    c.beginPath(); c.roundRect(bx - 76, by - 64, 152, 40, 8); c.fill();
    // تشک سفید و بالش نرم
    c.fillStyle = "#e2e8f0";
    c.beginPath(); c.roundRect(bx - 88, by - 24, 176, 36, 12); c.fill();
    c.fillStyle = "#ffffff";
    c.beginPath(); c.ellipse(bx, by - 28, 46, 14, 0, 0, 6.283); c.fill();

    // میز کنار تخت و چراغ‌خواب لمسی
    const nx = W * 0.84, ny = H * 0.76;
    c.fillStyle = bt.wood;
    c.beginPath(); c.roundRect(nx - 24, ny - 28, 48, 34, 6); c.fill();
    c.fillStyle = "rgba(0,0,0,0.22)"; c.fillRect(nx - 18, ny - 16, 36, 2);
    c.fillStyle = "#fde68a"; c.beginPath(); c.arc(nx, ny - 20, 2, 0, 6.283); c.fill();
    // پایه‌ی چراغ‌خواب و آباژور
    c.fillStyle = "#cbd5e1"; c.fillRect(nx - 2, ny - 46, 4, 18);
    c.fillStyle = bedLampOn ? bt.lamp : "#475569";
    c.beginPath(); c.moveTo(nx - 14, ny - 44); c.lineTo(nx - 9, ny - 60); c.lineTo(nx + 9, ny - 60); c.lineTo(nx + 14, ny - 44); c.closePath(); c.fill();
    if (bedLampOn) {
      const pulse = 0.22 + Math.sin(t * 1.6) * 0.04;
      const lg = c.createRadialGradient(nx, ny - 50, 4, nx, ny - 50, 125);
      lg.addColorStop(0, `rgba(255, 224, 140, ${pulse})`); lg.addColorStop(1, "transparent");
      c.fillStyle = lg; c.fillRect(0, 0, W, H);
    }
  }

  function drawBedBlanket(cx, baseY, sc, breathe) {
    const bt = BED_THEME[roomKey()] || BED_THEME.room_cozy;
    const rise = breathe * 2.2;
    c.save();
    // پتوی نرم روی بدن پت که با نفس کشیدن بالا و پایین می‌رود
    c.fillStyle = bt.blanket;
    c.beginPath();
    c.moveTo(cx - 86, baseY + 14);
    c.quadraticCurveTo(cx - 70, baseY - 26 - rise, cx, baseY - 30 - rise);
    c.quadraticCurveTo(cx + 70, baseY - 26 - rise, cx + 86, baseY + 14);
    c.closePath(); c.fill();
    // لبه‌ی تاشده‌ی پتو
    c.strokeStyle = bt.bTrim; c.lineWidth = 6; c.lineCap = "round";
    c.beginPath();
    c.moveTo(cx - 70, baseY - 18 - rise);
    c.quadraticCurveTo(cx, baseY - 32 - rise, cx + 70, baseY - 18 - rise);
    c.stroke();
    c.restore();
  }

  function drawBathroom() {
    // دیوار آبی خیلی کمرنگ حمومی با خطوط کاشی ظریف
    const wall = c.createLinearGradient(0, 0, 0, H * 0.72);
    wall.addColorStop(0, "#dbeeff"); wall.addColorStop(1, "#edf6ff");
    c.fillStyle = wall; c.fillRect(0, 0, W, H * 0.72);
    c.strokeStyle = "rgba(120, 175, 220, 0.28)"; c.lineWidth = 1;
    for (let x = 0; x < W; x += 28) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, H * 0.72); c.stroke(); }
    for (let y = 0; y < H * 0.72; y += 22) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }

    // کف سفید با خطوط موزاییک حمومی
    c.fillStyle = "#f8fbff"; c.fillRect(0, H * 0.72, W, H * 0.28);
    c.strokeStyle = "rgba(148, 175, 200, 0.35)"; c.lineWidth = 1;
    for (let y = H * 0.72; y < H; y += 16) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
    for (let x = 0; x < W; x += 26) { c.beginPath(); c.moveTo(x, H * 0.72); c.lineTo(x - 14, H); c.stroke(); }

    // قرنیز آبی ملایم بین دیوار و کف
    c.fillStyle = "#93c5fd"; c.fillRect(0, H * 0.72 - 3, W, 5);
  }

  function drawSkyPigeon(x0, y0, w, h, tt) {
    if (!st.world?.pigeon_flying || stillMotion()) return;
    const prog = (tt * 0.14) % 1.4;
    if (prog > 1.15) return;
    const px = x0 + prog * w, py = y0 + h * 0.34 + Math.sin(tt * 3.2) * 3.5;
    const flap = Math.sin(tt * 14) * 4;
    c.save(); c.beginPath(); c.rect(x0, y0, w, h); c.clip();
    c.translate(px, py);
    c.fillStyle = "#ffffff";
    c.beginPath(); c.ellipse(0, 0, 5.5, 2.8, -0.1, 0, 6.283); c.fill();
    c.strokeStyle = "#f8fafc"; c.lineWidth = 1.8; c.lineCap = "round";
    c.beginPath(); c.moveTo(-1, -1); c.quadraticCurveTo(-5, -5 - flap, -9, -2 - flap * 0.7); c.stroke();
    c.beginPath(); c.moveTo(1, -1); c.quadraticCurveTo(4, -5 + flap * 0.6, 8, -2 + flap * 0.4); c.stroke();
    c.restore();
  }
  // آب‌وهوای واقعی شهر (ابر، باران، برف، مه) داخل یک ناحیه
  function drawWeather(x0, y0, w, h, tt, light) {
    drawSkyPigeon(x0, y0, w, h, tt);
    const k = st.weather || "clear";
    if (k === "clear") return;
    c.save(); c.beginPath(); c.rect(x0, y0, w, h); c.clip();
    const dark = k === "rain" || k === "storm" || k === "drizzle";
    if (dark) { c.fillStyle = `rgba(52,62,84,${0.18 + 0.2 * light + (k === "storm" ? 0.14 : 0)})`; c.fillRect(x0, y0, w, h); }
    if (k === "fog") { c.fillStyle = `rgba(220,228,238,${0.22 + 0.26 * light})`; c.fillRect(x0, y0, w, h); }
    if (k !== "fog" && k !== "snow") {
      const g = Math.round(150 * light + 120 * (1 - light));
      c.fillStyle = dark ? `rgba(${g - 60},${g - 50},${g - 30},.78)` : `rgba(${g + 80},${g + 85},${g + 95},.7)`;
      for (let i = 0; i < 3; i++) {
        const cw = w * 0.34, cxp = x0 + (((tt * (2.2 + i) + i * w * 0.5) % (w + cw * 2)) - cw), cyp = y0 + h * (0.14 + i * 0.16);
        c.beginPath(); c.ellipse(cxp, cyp, cw * 0.5, h * 0.09, 0, 0, 6.283); c.ellipse(cxp - cw * 0.2, cyp - h * 0.05, cw * 0.3, h * 0.08, 0, 0, 6.283); c.ellipse(cxp + cw * 0.22, cyp - h * 0.04, cw * 0.28, h * 0.075, 0, 0, 6.283); c.fill();
      }
    }
    if (dark) {
      const n = LOW_END ? 9 : k === "storm" ? 26 : k === "drizzle" ? 12 : 20, sp = k === "storm" ? 330 : 250;
      c.strokeStyle = "rgba(190,215,255,.62)"; c.lineWidth = 1.3; c.lineCap = "round"; c.beginPath();
      for (let i = 0; i < n; i++) {
        const rx = x0 + ((i * 47.3 + tt * 22) % w), ry = y0 + ((i * 61.7 + tt * sp) % h);
        c.moveTo(rx, ry); c.lineTo(rx - 3, ry + 9);
      }
      c.stroke();
    } else if (k === "snow") {
      c.fillStyle = "rgba(255,255,255,.9)";
      const n = LOW_END ? 10 : 22;
      for (let i = 0; i < n; i++) {
        const sx = x0 + ((i * 43.7 + Math.sin(tt * 0.9 + i) * 8 + w) % w), sy = y0 + ((i * 57.3 + tt * 34) % h);
        c.beginPath(); c.arc(sx, sy, 1.2 + (i % 3) * 0.5, 0, 6.283); c.fill();
      }
    }
    c.restore();
  }

  // ساعت دیواری با زمان واقعی
  function drawClock(x, y, r, d) {
    c.fillStyle = "#f3e4c8"; c.beginPath(); c.arc(x, y, r, 0, 6.283); c.fill();
    c.strokeStyle = "#8c6244"; c.lineWidth = 2.4; c.stroke();
    c.strokeStyle = "rgba(60,40,30,.55)"; c.lineWidth = 1;
    for (let i = 0; i < 12; i += 3) { const a = (i * 6.283) / 12; c.beginPath(); c.moveTo(x + Math.cos(a) * (r - 3.4), y + Math.sin(a) * (r - 3.4)); c.lineTo(x + Math.cos(a) * (r - 1.4), y + Math.sin(a) * (r - 1.4)); c.stroke(); }
    const mA = (d.getMinutes() / 60) * 6.283 - 1.5708, hA = (((d.getHours() % 12) + d.getMinutes() / 60) / 12) * 6.283 - 1.5708;
    c.strokeStyle = "#3a251c"; c.lineCap = "round";
    c.lineWidth = 1.8; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(hA) * r * 0.5, y + Math.sin(hA) * r * 0.5); c.stroke();
    c.lineWidth = 1.2; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(mA) * r * 0.76, y + Math.sin(mA) * r * 0.76); c.stroke();
  }

  function drawRoom(t) {
    const worn = st.worn || [], rKey = worn.find((w) => w.startsWith("room_")) || "room_cozy";
    const dNow = new Date(), hrF = dNow.getHours() + dNow.getMinutes() / 60;
    const tt = stillMotion() ? 0 : t;
    const light = st.sleeping ? 0 : daylight(hrF), wet = !!WET[st.weather];
    const hr = dNow.getHours();
    const dusk = !st.sleeping && hr >= 17 && hr <= 19;
    const night = st.sleeping || hr >= 20 || hr < 6;

    if (rKey === "room_garden") {
      const sky = c.createLinearGradient(0, 0, 0, H * 0.72);
      const sc2 = skyColors(light);
      sky.addColorStop(0, sc2.top); sky.addColorStop(1, sc2.bot);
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
      if (night && !LOW_END && !wet) {          // کرم شب‌تاب‌ها
        for (let i = 0; i < 7; i++) {
          const fx = W * (0.12 + ((i * 0.137) % 0.76)) + Math.sin(tt * 0.8 + i * 2) * 18, fy = H * (0.5 + ((i * 0.071) % 0.28)) + Math.cos(tt * 1.1 + i) * 10;
          const gl = 0.45 + 0.55 * Math.abs(Math.sin(tt * 1.7 + i * 1.9));
          c.fillStyle = `rgba(255,240,140,${0.85 * gl})`; c.beginPath(); c.arc(fx, fy, 2, 0, 6.283); c.fill();
          c.fillStyle = `rgba(255,240,140,${0.16 * gl})`; c.beginPath(); c.arc(fx, fy, 7, 0, 6.283); c.fill();
        }
      }
      if (!night && !wet) {
        for (let b = 0; b < 2; b++) {
          const bx = W * (0.28 + b * 0.45) + Math.sin(t * 1.3 + b * 2) * 32, by = H * 0.34 + Math.cos(t * 2.1 + b) * 16;
          const wing = 4 + Math.abs(Math.sin(t * 14 + b)) * 5;
          c.fillStyle = b ? "#ffd76a" : "#ff9ec4";
          c.beginPath(); c.ellipse(bx - 4, by, wing, 5, -0.3, 0, 6.283); c.ellipse(bx + 4, by, wing, 5, 0.3, 0, 6.283); c.fill();
        }
      }
      drawWeather(0, 0, W, H * 0.8, tt, light);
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
      { // صدف و ستاره‌ی دریایی به‌صورت برداری (شفاف و واضح)
        shadowAt(W * 0.14, H * 0.86 + 8, 10); emo("🐚", W * 0.14, H * 0.86, 24);
        c.save(); c.translate(W * 0.82, H * 0.88); c.fillStyle = "#f08a4b"; c.strokeStyle = "#c9622b"; c.lineWidth = 1.4; c.lineJoin = "round"; c.beginPath();
        for (let i = 0; i < 10; i++) { const r = i % 2 ? 4.2 : 10.5, a = -1.5708 + i * 0.6283; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.closePath(); c.fill(); c.stroke();
        c.fillStyle = "#ffd2a8"; for (let i = 0; i < 5; i++) { const a = -1.5708 + i * 1.2566; c.beginPath(); c.arc(Math.cos(a) * 6, Math.sin(a) * 6, 1, 0, 6.283); c.fill(); c.beginPath(); c.arc(Math.cos(a) * 8.6, Math.sin(a) * 8.6, 0.8, 0, 6.283); c.fill(); } c.restore(); }
      drawWeather(0, 0, W, H * 0.78, tt, light);
    } else if (rKey === "room_space") {
      const bg = c.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, "#050714"); bg.addColorStop(0.68, "#161136"); bg.addColorStop(1, "#261f54");
      c.fillStyle = bg; c.fillRect(0, 0, W, H);
      const neb = c.createRadialGradient(W * 0.25, H * 0.3, 10, W * 0.25, H * 0.3, W * 0.45);
      neb.addColorStop(0, "rgba(180,100,255,.26)"); neb.addColorStop(1, "transparent"); c.fillStyle = neb; c.fillRect(0, 0, W, H);
      for (let i = 0; i < 34; i++) {
        const sx = ((i * 73) % 100) / 100 * W, sy = ((i * 41) % 68) / 100 * H, tw = 0.25 + 0.75 * Math.abs(Math.sin(t * 1.6 + i));
        c.fillStyle = `rgba(255,255,255,${0.7 * tw})`; c.beginPath(); c.arc(sx, sy, 0.9 + (i % 3) * 0.55, 0, 6.283); c.fill();
      }
      c.save();
      c.translate(W * 0.82, H * 0.22);
      // لایه ۱: نیمه‌ی پشتی حلقه (پشت کره‌ی سیاره)
      c.strokeStyle = "rgba(255,220,175,.48)"; c.lineWidth = 3.2;
      c.beginPath(); c.ellipse(0, 0, 32, 8, -0.32, Math.PI, Math.PI * 2); c.stroke();
      // لایه ۲: کره‌ی سیاره با سایه‌روشن سه‌بعدی
      sphere(0, 0, 17, 17, "#ffe2bd", "#e07a5f", "#5e2436");
      // لایه ۳: نیمه‌ی جلویی حلقه (روی کره‌ی سیاره)
      c.strokeStyle = "rgba(255,238,205,.82)"; c.lineWidth = 3.4;
      c.beginPath(); c.ellipse(0, 0, 32, 8, -0.32, 0, Math.PI); c.stroke();
      c.restore();
      c.fillStyle = "#1f1a45"; c.fillRect(0, H * 0.74, W, H * 0.26);
      c.strokeStyle = "rgba(163,191,250,.45)"; c.lineWidth = 2; c.beginPath(); c.ellipse(W / 2, H * 0.82, W * 0.42, H * 0.1, 0, 0, 6.283); c.stroke();
    } else if (rKey === "room_winter") {
      const wl = c.createLinearGradient(0, 0, 0, H * 0.72); wl.addColorStop(0, "#52341f"); wl.addColorStop(1, "#6a472b");
      c.fillStyle = wl; c.fillRect(0, 0, W, H * 0.72);
      c.strokeStyle = "rgba(0,0,0,.2)"; c.lineWidth = 1.2;
      for (let i = 1; i < 9; i++) { c.beginPath(); c.moveTo(0, (H * 0.72 * i) / 9); c.lineTo(W, (H * 0.72 * i) / 9); c.stroke(); }
      const fw = c.createLinearGradient(0, H * 0.72, 0, H); fw.addColorStop(0, "#3a2416"); fw.addColorStop(1, "#271810");
      c.fillStyle = fw; c.fillRect(0, H * 0.72, W, H * 0.28);
      const wx = W * 0.07, wy = H * 0.12, ww = 78, wh = 82, scw = skyColors(light);
      c.save(); c.beginPath(); c.roundRect(wx, wy, ww, wh, 8); c.clip();
      const wsk = c.createLinearGradient(0, wy, 0, wy + wh); wsk.addColorStop(0, scw.top); wsk.addColorStop(1, scw.bot);
      c.fillStyle = wsk; c.fillRect(wx, wy, ww, wh);
      c.fillStyle = "#f4f8ff"; c.beginPath(); c.ellipse(wx + ww / 2, wy + wh + 4, ww * 0.7, 20, 0, 0, 6.283); c.fill();
      c.fillStyle = "#1f4a35";
      for (const [px, sz] of [[0.22, 1], [0.52, 1.3], [0.8, 0.9]]) {
        const bx = wx + ww * px, by = wy + wh - 6;
        for (let k = 0; k < 3; k++) { c.beginPath(); c.moveTo(bx - 11 * sz + k * 2, by - k * 11 * sz); c.lineTo(bx, by - k * 11 * sz - 15 * sz); c.lineTo(bx + 11 * sz - k * 2, by - k * 11 * sz); c.closePath(); c.fill(); }
        c.fillStyle = "#f4f8ff"; c.beginPath(); c.arc(bx, by - 34 * sz, 3, 0, 6.283); c.fill(); c.fillStyle = "#1f4a35";
      }
      c.fillStyle = "rgba(255,255,255,.92)";
      for (let i = 0; i < (LOW_END ? 8 : 16); i++) { c.beginPath(); c.arc(wx + ((i * 31.7 + Math.sin(tt * 0.9 + i) * 6 + ww) % ww), wy + ((i * 23.3 + tt * 26) % wh), 1.2 + (i % 3) * 0.45, 0, 6.283); c.fill(); }
      c.restore();
      c.strokeStyle = "#7a5233"; c.lineWidth = 4.5; c.beginPath(); c.roundRect(wx, wy, ww, wh, 8); c.stroke();
      c.beginPath(); c.moveTo(wx + ww / 2, wy); c.lineTo(wx + ww / 2, wy + wh); c.moveTo(wx, wy + wh / 2); c.lineTo(wx + ww, wy + wh / 2); c.stroke();
      // شومینه
      const fx = W * 0.64, fy = H * 0.3, fwid = W * 0.29, fh = H * 0.44;
      c.fillStyle = "#6e6772"; c.beginPath(); c.roundRect(fx, fy, fwid, fh, 8); c.fill();
      c.strokeStyle = "rgba(0,0,0,.25)"; c.lineWidth = 1;
      for (let r = 1; r < 5; r++) { c.beginPath(); c.moveTo(fx, fy + (fh * r) / 5); c.lineTo(fx + fwid, fy + (fh * r) / 5); c.stroke(); }
      c.fillStyle = "#4a3322"; c.beginPath(); c.roundRect(fx - 6, fy - 7, fwid + 12, 9, 3); c.fill();
      const ox = fx + fwid * 0.16, oy = fy + fh * 0.34, ow = fwid * 0.68, oh = fh * 0.66;
      c.fillStyle = "#1a1114"; c.beginPath(); c.roundRect(ox, oy, ow, oh, [14, 14, 0, 0]); c.fill();
      const fl = stillMotion() ? 0 : t;
      const fcx = ox + ow / 2, fbase = oy + oh - 5, fsp = Math.min(ow * 0.28, 34), fscale = Math.min(ow * 0.22, oh * 0.52, 34);
      const flLayers = [
        { dx: -fsp * 0.65, w: fscale * 0.42, h: fscale * 0.92, col: "#f97316", ph: 0.4 },
        { dx: fsp * 0.65, w: fscale * 0.42, h: fscale * 0.88, col: "#f97316", ph: 2.1 },
        { dx: -fsp * 0.22, w: fscale * 0.48, h: fscale * 1.18, col: "#fb923c", ph: 1.2 },
        { dx: fsp * 0.24, w: fscale * 0.46, h: fscale * 1.12, col: "#fbbf24", ph: 3.3 },
        { dx: 0, w: fscale * 0.52, h: fscale * 1.32, col: "#fde047", ph: 0.0 },
      ];
      for (const L of flLayers) {
        const hgt = L.h + Math.sin(fl * 6.5 + L.ph) * 4.5, sway = Math.sin(fl * 5 + L.ph) * 2.5;
        const lx = fcx + L.dx;
        c.fillStyle = L.col; c.beginPath();
        c.moveTo(lx - L.w, fbase);
        c.quadraticCurveTo(lx - L.w * 0.7, fbase - hgt * 0.55, lx + sway, fbase - hgt);
        c.quadraticCurveTo(lx + L.w * 0.7, fbase - hgt * 0.55, lx + L.w, fbase);
        c.closePath(); c.fill();
      }
      c.fillStyle = "#fff7cc"; c.beginPath(); c.ellipse(fcx, fbase - 4, fscale * 0.34, fscale * 0.38 + Math.sin(fl * 8) * 1.5, 0, 0, 6.283); c.fill();
      c.fillStyle = "#4a2f1c"; c.beginPath(); c.roundRect(fcx - fsp * 1.15, oy + oh - 6, fsp * 2.3, 6.5, 3); c.fill();
      c.fillStyle = "#6b4226"; c.beginPath(); c.roundRect(fcx - fsp * 0.85, oy + oh - 9, fsp * 1.7, 4.5, 2.2); c.fill();
      const fg = c.createRadialGradient(ox + ow / 2, oy + oh, 6, ox + ow / 2, oy + oh, 160);
      fg.addColorStop(0, `rgba(255,140,50,${0.3 + (stillMotion() ? 0 : Math.sin(t * 8) * 0.04)})`); fg.addColorStop(1, "transparent");
      c.fillStyle = fg; c.fillRect(0, 0, W, H);
    } else if (rKey === "room_library") {
      const wl = c.createLinearGradient(0, 0, 0, H * 0.72); wl.addColorStop(0, "#1c3036"); wl.addColorStop(1, "#27414a");
      c.fillStyle = wl; c.fillRect(0, 0, W, H * 0.72);
      const fw = c.createLinearGradient(0, H * 0.72, 0, H); fw.addColorStop(0, "#4a3426"); fw.addColorStop(1, "#2e1f16");
      c.fillStyle = fw; c.fillRect(0, H * 0.72, W, H * 0.28);
      const BK = ["#c0504d", "#e0a63a", "#4a7fb5", "#5b9a68", "#8e5ba8", "#d97b4f", "#c9c0a8", "#3f8f94"];
      const shelf = (sx, sw) => {
        c.fillStyle = "#4b2f1c"; c.beginPath(); c.roundRect(sx, H * 0.07, sw, H * 0.66, 5); c.fill();
        c.fillStyle = "#2a1a10"; c.fillRect(sx + 4, H * 0.07 + 4, sw - 8, H * 0.66 - 8);
        const rows = 4, rh = (H * 0.66 - 8) / rows;
        for (let r = 0; r < rows; r++) {
          const ry = H * 0.07 + 4 + (r + 1) * rh;
          let bx = sx + 5, i = r * 7 + Math.round(sx);
          while (bx < sx + sw - 12) {
            const bw = 6 + ((i * 7) % 6), bh = rh * (0.55 + (((i * 13) % 10) / 10) * 0.4);
            c.fillStyle = BK[(i * 5) % BK.length]; c.fillRect(bx, ry - bh - 1, bw, bh);
            c.fillStyle = "rgba(255,255,255,.18)"; c.fillRect(bx + 1, ry - bh + 2, 1.4, bh - 4);
            bx += bw + 1; i++;
          }
          c.fillStyle = "#5c3b24"; c.fillRect(sx + 3, ry - 1, sw - 6, 3);
        }
      };
      shelf(W * 0.03, W * 0.25); shelf(W * 0.72, W * 0.25);
      const awx = W * 0.36, awy = H * 0.14, aww = W * 0.28, awh = H * 0.34, sca = skyColors(light);
      c.save(); c.beginPath(); c.moveTo(awx, awy + awh); c.lineTo(awx, awy + aww / 2); c.arc(awx + aww / 2, awy + aww / 2, aww / 2, Math.PI, 0); c.lineTo(awx + aww, awy + awh); c.closePath(); c.clip();
      const ag = c.createLinearGradient(0, awy, 0, awy + awh); ag.addColorStop(0, sca.top); ag.addColorStop(1, sca.bot); c.fillStyle = ag; c.fillRect(awx, awy, aww, awh);
      if (light < 0.6) {
        for (let i = 0; i < 8; i++) { c.fillStyle = `rgba(255,255,255,${(1 - light / 0.6) * (0.4 + 0.6 * Math.abs(Math.sin(tt * 1.3 + i * 2)))})`; c.beginPath(); c.arc(awx + 6 + ((i * 29) % (aww - 12)), awy + 8 + ((i * 19) % (awh * 0.6)), 1, 0, 6.283); c.fill(); }
        c.fillStyle = `rgba(255,244,207,${1 - light / 0.6})`; c.beginPath(); c.arc(awx + aww * 0.7, awy + aww * 0.3, 7, 0, 6.283); c.fill();
      } else { c.fillStyle = `rgba(255,214,102,${wet ? 0.3 : 0.95})`; c.beginPath(); c.arc(awx + aww * 0.3, awy + aww * 0.35, 8, 0, 6.283); c.fill(); }
      drawWeather(awx, awy, aww, awh, tt, light);
      c.restore();
      c.strokeStyle = "#6a4528"; c.lineWidth = 4; c.beginPath(); c.moveTo(awx, awy + awh); c.lineTo(awx, awy + aww / 2); c.arc(awx + aww / 2, awy + aww / 2, aww / 2, Math.PI, 0); c.lineTo(awx + aww, awy + awh); c.closePath(); c.stroke();
      c.beginPath(); c.moveTo(awx + aww / 2, awy); c.lineTo(awx + aww / 2, awy + awh); c.stroke();
      c.fillStyle = "#6a4528"; c.fillRect(awx - 5, awy + awh, aww + 10, 6);
      if (!st.sleeping && light < 0.9) { c.fillStyle = `rgba(8,12,44,${0.22 * (1 - light)})`; c.fillRect(0, 0, W, H); }
      const lgx = W * 0.5, lgy = H * 0.62, lgl = c.createRadialGradient(lgx, lgy, 4, lgx, lgy, 120);
      lgl.addColorStop(0, st.sleeping ? "rgba(255,214,130,.06)" : "rgba(255,205,120,.2)"); lgl.addColorStop(1, "transparent"); c.fillStyle = lgl; c.fillRect(0, 0, W, H);
    } else {
      const wall = c.createLinearGradient(0, 0, 0, H * 0.72); wall.addColorStop(0, "#24192b"); wall.addColorStop(1, "#382529");
      c.fillStyle = wall; c.fillRect(0, 0, W, H * 0.72);
      const fl = c.createLinearGradient(0, H * 0.72, 0, H); fl.addColorStop(0, "#5c3d2e"); fl.addColorStop(1, "#3d261c");
      c.fillStyle = fl; c.fillRect(0, H * 0.72, W, H * 0.28);
      const wx0 = W * 0.08, wy0 = H * 0.14, scW = skyColors(light);
      c.save(); c.beginPath(); c.roundRect(wx0, wy0, 62, 68, 10); c.clip();
      const wgr = c.createLinearGradient(0, wy0, 0, wy0 + 68); wgr.addColorStop(0, scW.top); wgr.addColorStop(1, scW.bot);
      c.fillStyle = wgr; c.fillRect(wx0, wy0, 62, 68);
      if (light < 0.6) {                                  // ستاره‌ها و ماه
        const sa = 1 - light / 0.6;
        for (let i = 0; i < 7; i++) { c.fillStyle = `rgba(255,255,255,${sa * (0.4 + 0.6 * Math.abs(Math.sin(tt * 1.4 + i * 2.3)))})`; c.beginPath(); c.arc(wx0 + 6 + ((i * 23) % 52), wy0 + 6 + ((i * 17) % 30), 0.9 + (i % 2) * 0.4, 0, 6.283); c.fill(); }
        c.globalAlpha = sa; c.fillStyle = "#fff4cf"; c.beginPath(); c.arc(wx0 + 44, wy0 + 20, 7, 0, 6.283); c.fill();
        c.fillStyle = scW.top; c.beginPath(); c.arc(wx0 + 47, wy0 + 18, 6, 0, 6.283); c.fill(); c.globalAlpha = 1;
      }
      if (light > 0.04) {                                 // خورشید در مسیر واقعی روز
        const pr = Math.max(0, Math.min(1, (hrF - 6) / 12)), sx = wx0 + 10 + pr * 42, sy = wy0 + 54 - Math.sin(pr * Math.PI) * 40;
        c.globalAlpha = Math.min(1, light * 1.5) * (wet ? 0.35 : 1);
        c.fillStyle = "rgba(255,214,102,.28)"; c.beginPath(); c.arc(sx, sy, 12, 0, 6.283); c.fill();
        c.fillStyle = "#ffd166"; c.beginPath(); c.arc(sx, sy, 7, 0, 6.283); c.fill(); c.globalAlpha = 1;
      }
      drawWeather(wx0, wy0, 62, 68, tt, light);
      c.restore();
      c.strokeStyle = "#8c6244"; c.lineWidth = 4; c.beginPath(); c.roundRect(wx0, wy0, 62, 68, 10); c.stroke();
      c.beginPath(); c.moveTo(wx0 + 31, wy0); c.lineTo(wx0 + 31, wy0 + 68);
      c.moveTo(wx0, wy0 + 34); c.lineTo(wx0 + 62, wy0 + 34); c.stroke();
      drawClock(W * 0.5, H * 0.15, 12, dNow);
      if (light > 0.15 && !wet) {                          // پرتو نور پنجره روی زمین
        c.fillStyle = `rgba(255,236,170,${0.1 * light})`; c.beginPath();
        c.moveTo(wx0 + 6, wy0 + 68); c.lineTo(wx0 + 56, wy0 + 68); c.lineTo(wx0 + 130, H); c.lineTo(wx0 + 30, H); c.closePath(); c.fill();
        if (!LOW_END) for (let i = 0; i < 6; i++) { c.fillStyle = `rgba(255,244,200,${0.35 * light * Math.abs(Math.sin(tt * 0.9 + i))})`; c.beginPath(); c.arc(wx0 + 30 + ((i * 29 + tt * 5) % 70), H * 0.62 + Math.sin(tt * 0.7 + i * 2) * 14 + (i % 3) * 14, 1.2, 0, 6.283); c.fill(); }
      } else if (light < 0.15 && !st.sleeping) {
        c.fillStyle = "rgba(150,180,255,.07)"; c.beginPath();
        c.moveTo(wx0 + 6, wy0 + 68); c.lineTo(wx0 + 56, wy0 + 68); c.lineTo(wx0 + 130, H); c.lineTo(wx0 + 30, H); c.closePath(); c.fill();
      }
      c.fillStyle = "#2b1e24"; c.beginPath(); c.roundRect(W * 0.74, H * 0.17, 44, 34, 6); c.fill();
      c.strokeStyle = "#b88a58"; c.lineWidth = 2.5; c.stroke();
      c.fillStyle = "#ff7a98"; c.font = "15px sans-serif"; c.textAlign = "center"; c.fillText("♥", W * 0.74 + 22, H * 0.17 + 22);
      c.fillStyle = "#6e3b46"; c.beginPath(); c.roundRect(W * 0.2, H * 0.5, W * 0.6, H * 0.26, 18); c.fill();
      c.fillStyle = "#854a57"; c.beginPath(); c.roundRect(W * 0.23, H * 0.61, W * 0.54, H * 0.14, 12); c.fill();
      c.strokeStyle = "#a3825c"; c.lineWidth = 3; c.beginPath(); c.moveTo(W * 0.88, H * 0.74); c.lineTo(W * 0.88, H * 0.44); c.stroke();
      c.fillStyle = "#f4c078";
      c.beginPath(); c.moveTo(W * 0.88 - 16, H * 0.46); c.lineTo(W * 0.88 - 10, H * 0.34); c.lineTo(W * 0.88 + 10, H * 0.34); c.lineTo(W * 0.88 + 16, H * 0.46); c.closePath(); c.fill();
      {                                                    // گلدان
        const px = W * 0.085, py = H * 0.78;
        c.fillStyle = "#a0583a"; c.beginPath(); c.moveTo(px - 11, py - 16); c.lineTo(px + 11, py - 16); c.lineTo(px + 8, py); c.lineTo(px - 8, py); c.closePath(); c.fill();
        c.fillStyle = "#2f8a4f";
        for (let i = 0; i < 5; i++) { const a = -1.9 + i * 0.45 + Math.sin(tt * 1.4 + i) * 0.05; c.save(); c.translate(px, py - 16); c.rotate(a + 1.5708); c.beginPath(); c.ellipse(0, -18, 6, 17, 0, 0, 6.283); c.fill(); c.restore(); }
      }
      if (light < 0.95 && !st.sleeping) {                  // رنگ‌آمیزی اتاق با ساعت روز
        const warm = light > 0 ? Math.sin(light * Math.PI) : 0;
        c.fillStyle = `rgba(8,12,44,${0.3 * (1 - light)})`; c.fillRect(0, 0, W, H);
        if (warm > 0.2) { c.fillStyle = `rgba(255,140,70,${0.08 * warm})`; c.fillRect(0, 0, W, H); }
      }
      const lg = c.createRadialGradient(W * 0.88, H * 0.44, 4, W * 0.88, H * 0.44, 110);
      lg.addColorStop(0, st.sleeping || lampOff ? "rgba(255,214,130,0)" : `rgba(255,214,130,${0.2 + 0.2 * (1 - light)})`); lg.addColorStop(1, "transparent");
      c.fillStyle = lg; c.fillRect(0, 0, W, H);
      if (lampOff && !st.sleeping) { c.fillStyle = "rgba(6,8,30,.36)"; c.fillRect(0, 0, W, H); }
      {                                                    // ریسه‌ی نور بالای اتاق
        const on = !st.sleeping && light < 0.7, n = 9;
        c.strokeStyle = "rgba(40,30,30,.7)"; c.lineWidth = 1.2; c.beginPath();
        for (let i = 0; i <= n; i++) { const u = i / n, lx = W * 0.2 + u * W * 0.52, ly = 9 + Math.sin(u * Math.PI) * 8; i ? c.lineTo(lx, ly) : c.moveTo(lx, ly); }
        c.stroke();
        const cols = ["#ffd76a", "#ff9ec4", "#8fe0ff", "#b7f58a"];
        for (let i = 1; i < n; i++) {
          const u = i / n, lx = W * 0.2 + u * W * 0.52, ly = 9 + Math.sin(u * Math.PI) * 8, bl = on ? 0.7 + 0.3 * Math.sin(tt * 2 + i) : 0.35;
          if (on && !LOW_END) { c.fillStyle = cols[i % 4]; c.globalAlpha = 0.16 * bl; c.beginPath(); c.arc(lx, ly + 3, 8, 0, 6.283); c.fill(); }
          c.globalAlpha = on ? bl : 0.55; c.fillStyle = cols[i % 4]; c.beginPath(); c.arc(lx, ly + 3, 2.4, 0, 6.283); c.fill();
        }
        c.globalAlpha = 1;
      }
    }

    if (st.sleeping) { c.fillStyle = "rgba(6,10,26,.44)"; c.fillRect(0, 0, W, H); }
  }

  // ── لباس تن‌پوش: روی بدن می‌نشیند و با اندازه‌ی هر مرحله‌ی رشد جور می‌شود ──
  const clothCol = (id) => PALS[st.colors?.[id]] || CLOTH[id];
  const CLOTH = { tshirt: ["#4da3ff", "#2f7fd6"], hoodie: ["#9a7cff", "#6d55d1"], dress: ["#ff7aa8", "#e0507f"], sweater: ["#f0b84f", "#c98d24"], overalls: ["#4a78c2", "#2f568f"] };
  const SLEEVE = { tshirt: 0.55, hoodie: 1, sweater: 1, dress: 0.4 };
  function drawClothes(id, by, rx, ry) {
    const [col, dk] = clothCol(id), top = by - ry * 0.56, hem = id === "dress" ? by + ry * 0.12 : id === "overalls" ? by + ry * 0.8 : by + ry * 0.66;
    if (id === "dress") {                                              // دامن بلند و پفی (بیرون از بدن)
      c.fillStyle = col; c.beginPath(); c.moveTo(-rx * 0.82, by + ry * 0.06);
      c.quadraticCurveTo(-rx * 1.12, by + ry * 0.55, -rx * 1.18, by + ry * 0.98);
      for (let i = 0; i < 6; i++) c.quadraticCurveTo(-rx * 1.18 + (i + 0.5) * (rx * 2.36 / 6), by + ry * 1.1, -rx * 1.18 + (i + 1) * (rx * 2.36 / 6), by + ry * 0.98);
      c.quadraticCurveTo(rx * 1.12, by + ry * 0.55, rx * 0.82, by + ry * 0.06); c.closePath(); c.fill();
      c.fillStyle = "rgba(255,255,255,.55)"; for (const [x, y] of [[-0.6, 0.45], [-0.15, 0.7], [0.35, 0.5], [0.7, 0.78], [-0.75, 0.85], [0.05, 0.9]]) { c.beginPath(); c.arc(rx * x, by + ry * y, 2.2, 0, 6.283); c.fill(); }
    }
    c.save(); c.beginPath(); c.ellipse(0, by, rx + 1.5, ry + 1.5, 0, 0, 6.283); c.clip();
    c.fillStyle = id === "overalls" ? "#ffd9d2" : col; c.fillRect(-rx - 4, top, rx * 2 + 8, hem - top);
    if (id === "tshirt") { c.fillStyle = "rgba(255,255,255,.5)"; for (let y = top + 6; y < hem - 3; y += 11) c.fillRect(-rx - 4, y, rx * 2 + 8, 4.5); }
    if (id === "sweater") {
      c.strokeStyle = "rgba(120,70,0,.28)"; c.lineWidth = 1.4; for (let x = -rx; x <= rx; x += 6) { c.beginPath(); c.moveTo(x, top + 8); c.lineTo(x, hem - 6); c.stroke(); }
      c.strokeStyle = "#fff3d2"; c.lineWidth = 2.2; c.beginPath(); for (let x = -rx - 4; x < rx + 8; x += 8) { c.lineTo(x, by + ry * 0.05); c.lineTo(x + 4, by - ry * 0.1); } c.stroke();
      c.fillStyle = dk; c.fillRect(-rx - 4, hem - 8, rx * 2 + 8, 8);
    }
    if (id === "overalls") {
      c.fillStyle = col; c.fillRect(-rx - 4, by - ry * 0.08, rx * 2 + 8, hem - by + ry * 0.1);                     // شلوار
      c.fillStyle = dk; c.fillRect(-1.2, hem - ry * 0.34, 2.4, ry * 0.4); for (const sx of [-1, 1]) c.fillRect(sx < 0 ? -rx - 4 : 1.2, hem - 4, rx + 2.8, 4.4);   // درز وسط پاها و سرپاچه
      c.beginPath(); c.roundRect(-rx * 0.42, top + 4, rx * 0.84, by - top - ry * 0.02, [5, 5, 0, 0]); c.fill();     // پیش‌بند
      c.fillStyle = dk; c.fillRect(-rx * 0.42, by - ry * 0.1, rx * 0.84, 2.4);
      c.beginPath(); c.roundRect(-rx * 0.22, by - ry * 0.4, rx * 0.44, ry * 0.26, 3); c.fill();                       // جیب
      c.fillStyle = col; for (const sx of [-1, 1]) { c.save(); c.translate(sx * rx * 0.34, top + 4); c.rotate(-sx * 0.35); c.fillRect(-3.5, -16, 7, 22); c.restore(); }
      c.fillStyle = "#ffd23f"; for (const sx of [-1, 1]) { c.beginPath(); c.arc(sx * rx * 0.34, top + 7, 2.6, 0, 6.283); c.fill(); }
      c.strokeStyle = "rgba(255,255,255,.35)"; c.lineWidth = 1; c.setLineDash([3, 3]); c.beginPath(); c.moveTo(-rx * 0.42, top + 6); c.lineTo(-rx * 0.42, by - ry * 0.1); c.moveTo(rx * 0.42, top + 6); c.lineTo(rx * 0.42, by - ry * 0.1); c.stroke(); c.setLineDash([]);
    }
    if (id === "hoodie") {
      c.fillStyle = dk; c.beginPath(); c.roundRect(-rx * 0.48, by + ry * 0.12, rx * 0.96, ry * 0.36, [4, 4, 9, 9]); c.fill();        // جیب کانگورویی
      c.strokeStyle = "#fff"; c.lineWidth = 1.8; c.lineCap = "round"; for (const sx of [-1, 1]) { c.beginPath(); c.moveTo(sx * 6, top + 6); c.lineTo(sx * 8, top + 26); c.stroke(); c.fillStyle = "#fff"; c.beginPath(); c.arc(sx * 8, top + 27, 1.8, 0, 6.283); c.fill(); }
    }
    if (id === "dress") { c.fillStyle = dk; c.fillRect(-rx - 4, by - ry * 0.02, rx * 2 + 8, 6); c.fillStyle = "#fff"; c.beginPath(); c.ellipse(-5, by + 1, 6, 3.6, -0.3, 0, 6.283); c.ellipse(5, by + 1, 6, 3.6, 0.3, 0, 6.283); c.fill(); c.fillStyle = dk; c.beginPath(); c.arc(0, by + 1, 2.4, 0, 6.283); c.fill(); }
    if (id === "tshirt" || id === "hoodie" || id === "sweater") { c.fillStyle = dk; c.fillRect(-rx - 4, hem - 3, rx * 2 + 8, 3); }
    const g = c.createRadialGradient(-rx * 0.4, by - ry * 0.5, 4, 0, by, rx * 1.2);
    g.addColorStop(0, "rgba(255,255,255,.24)"); g.addColorStop(0.55, "rgba(255,255,255,0)"); g.addColorStop(1, "rgba(0,0,0,.2)");
    c.fillStyle = g; c.fillRect(-rx - 4, top, rx * 2 + 8, ry * 2);
    c.restore();
    c.fillStyle = dk;                                                  // یقه
    if (id === "sweater") { c.beginPath(); c.roundRect(-rx * 0.5, top - 4, rx, 11, 5); c.fill(); }
    else if (id === "hoodie") { c.beginPath(); c.ellipse(0, top + 1, rx * 0.62, 7, 0, 0, 6.283); c.fill(); c.fillStyle = col; c.beginPath(); c.ellipse(0, top - 1, rx * 0.5, 4.5, 0, 0, 6.283); c.fill(); }
    else if (id !== "overalls") { c.beginPath(); c.ellipse(0, top + 2, rx * 0.4, 5, 0, 0, 3.1416); c.fill(); }
  }
  function drawSleeve(id, x, y, paw) {                                 // آستین روی بازو
    const k = SLEEVE[id]; if (!k) return;
    const [col, dk] = clothCol(id), h = paw * (0.5 + 0.7 * k);
    c.fillStyle = col; c.beginPath(); c.ellipse(x, y - paw * 1.0 + h * 0.62, paw * 0.9, h * 0.62, 0, 0, 6.283); c.fill();
    c.fillStyle = dk; c.beginPath(); c.ellipse(x, y - paw * 1.0 + h * 1.15, paw * 0.88, 2.6, 0, 0, 6.283); c.fill();
  }

  // شنل: پشت بدن تا زمین می‌ریزد؛ یقه و بندهای جلو روی شانه و کنار بدن می‌نشینند
  function drawCape(back, spc) {
    const rx = spc.bodyRx, ry = spc.bodyRy, nk = spc.headY + spc.headR * 0.98, by = -ry + 2;
    if (back) {
      const cp = PALS[st.colors?.cape] || ["#c9384a", "#a82a3b"], g = c.createLinearGradient(0, nk, 0, 0); g.addColorStop(0, cp[0]); g.addColorStop(1, cp[1]);
      c.fillStyle = g; c.beginPath(); c.moveTo(-rx * 0.5, nk); c.lineTo(rx * 0.5, nk); c.quadraticCurveTo(rx * 1.0, by, rx * 1.3, -3);
      for (let k = 0; k < 5; k++) c.quadraticCurveTo(rx * (1.3 - (k + 0.5) * 0.52), 5, rx * (1.3 - (k + 1) * 0.52), -3);
      c.quadraticCurveTo(-rx * 1.0, by, -rx * 0.5, nk); c.closePath(); c.fill();
      c.strokeStyle = "rgba(0,0,0,.18)"; c.lineWidth = 1.5; for (const u of [-0.5, 0, 0.5]) { c.beginPath(); c.moveTo(u * rx * 0.5, nk + 4); c.lineTo(u * rx * 1.15, -6); c.stroke(); }
    } else {
      c.strokeStyle = (PALS[st.colors?.cape] || ["#c9384a"])[0]; c.lineCap = "round"; c.lineWidth = 8;
      for (const sx of [-1, 1]) { c.beginPath(); c.moveTo(sx * rx * 0.42, nk + 2); c.quadraticCurveTo(sx * rx * 0.95, by - ry * 0.2, sx * rx * 0.98, by + ry * 0.35); c.stroke(); }
    }
  }
  function drawCapeCollar(spc) {
    const rx = spc.bodyRx, nk = spc.headY + spc.headR * 0.98;
    const cp = PALS[st.colors?.cape] || ["#c9384a", "#a82a3b"];
    c.fillStyle = cp[0]; c.beginPath(); c.ellipse(0, nk + 1, rx * 0.5, 7, 0, 0, 6.283); c.fill();
    c.fillStyle = cp[1]; c.beginPath(); c.ellipse(0, nk + 3, rx * 0.42, 4.5, 0, 0, Math.PI); c.fill();
    c.fillStyle = "#ffd23f"; c.beginPath(); c.arc(0, nk + 7, 4.4, 0, 6.283); c.fill(); c.fillStyle = "#fff6b0"; c.beginPath(); c.arc(-1.2, nk + 5.8, 1.5, 0, 6.283); c.fill();
  }

  // شال: حلقه‌ای سه‌بعدی دور گردن (پشتِ چانه، بالای شانه‌ها). قوس پشتی تیره‌تر، قوس جلویی روشن با سایه و چین، یک دمِ آویزان روی سینه.
  // همه‌چیز از headR هر مرحله/حیوان می‌آید و پیش از سر کشیده می‌شود تا چانه لبه‌ی بالایی را بپوشاند.
  function drawScarf(spc) {
    const sp2 = PALS[st.colors?.scarf] || ["#ff8585", "#e85d5d"];
    const R = spc.headR, ny = spc.headY + R * 0.78, rx = R * 0.74, ry = R * 0.23, th = R * 0.3, PI = Math.PI;
    c.save(); c.translate(0, ny); c.lineCap = "round";
    c.strokeStyle = "rgba(0,0,0,.16)"; c.lineWidth = th; c.beginPath(); c.ellipse(0, 3, rx, ry, 0, 0.05, PI - 0.05); c.stroke();
    c.strokeStyle = sp2[1]; c.lineWidth = th * 0.92; c.beginPath(); c.ellipse(0, 0, rx, ry, 0, PI, 6.283); c.stroke();
    const g = c.createLinearGradient(0, ry - th * 0.5, 0, ry + th * 0.5); g.addColorStop(0, sp2[0]); g.addColorStop(1, sp2[1]);
    c.strokeStyle = g; c.lineWidth = th; c.beginPath(); c.ellipse(0, 0, rx, ry, 0, 0, PI); c.stroke();
    c.strokeStyle = "rgba(255,255,255,.3)"; c.lineWidth = th * 0.16; c.beginPath(); c.ellipse(0, -th * 0.1, rx, ry, 0, 0.3, PI - 0.3); c.stroke();
    c.strokeStyle = "rgba(0,0,0,.13)"; c.lineWidth = 1.4;
    for (const a of [0.18, 0.36, 0.64, 0.82]) { const x = rx * Math.cos(a * PI), y = ry * Math.sin(a * PI); c.beginPath(); c.moveTo(x, y - th * 0.32); c.lineTo(x, y + th * 0.32); c.stroke(); }
    c.save(); c.translate(rx * 0.42, ry * 0.9); c.rotate(0.08);
    const tl = R * 0.52, tw = th * 0.95, tg = c.createLinearGradient(0, 0, 0, tl); tg.addColorStop(0, sp2[0]); tg.addColorStop(1, sp2[1]);
    c.fillStyle = "rgba(0,0,0,.14)"; c.beginPath(); c.roundRect(-tw / 2 + 1.5, 2, tw, tl, 4); c.fill();
    c.fillStyle = tg; c.beginPath(); c.roundRect(-tw / 2, 0, tw, tl, 4); c.fill();
    c.strokeStyle = "rgba(255,255,255,.55)"; c.lineWidth = 1.3; for (const u of [-0.28, 0.28]) { c.beginPath(); c.moveTo(u * tw, tl - 4.5); c.lineTo(u * tw, tl - 0.5); c.stroke(); }
    c.restore();
    c.restore();
  }

  function drawAccessories(slot, worn, headR) {
    if (slot === "neck") {
      if (worn.includes("bowtie")) {
        const bp = PALS[st.colors?.bowtie] || ["#44507a", "#2c3550"];
        c.fillStyle = bp[1];
        c.beginPath(); c.moveTo(-3, 28); c.quadraticCurveTo(-10, 17, -21, 18); c.quadraticCurveTo(-17, 28, -21, 38); c.quadraticCurveTo(-10, 39, -3, 28); c.closePath(); c.fill();
        c.beginPath(); c.moveTo(3, 28); c.quadraticCurveTo(10, 17, 21, 18); c.quadraticCurveTo(17, 28, 21, 38); c.quadraticCurveTo(10, 39, 3, 28); c.closePath(); c.fill();
        c.fillStyle = bp[0]; c.beginPath(); c.roundRect(-4.5, 22, 9, 12, 4); c.fill();
        c.fillStyle = "rgba(255,255,255,.18)"; c.beginPath(); c.ellipse(-12, 24, 5, 2, -0.3, 0, 6.283); c.ellipse(12, 24, 5, 2, 0.3, 0, 6.283); c.fill();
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
      if (st.occasion && !st.headWorn) {
        c.fillStyle = "#ff7a98"; c.beginPath(); c.moveTo(-15, -headR + 5); c.lineTo(0, -headR - 34); c.lineTo(15, -headR + 5); c.closePath(); c.fill();
        c.fillStyle = "#ffd76a"; c.beginPath(); c.moveTo(-9, -headR - 8); c.lineTo(9, -headR - 8); c.lineTo(11.5, -headR - 1); c.lineTo(-11.5, -headR - 1); c.closePath(); c.fill();
        c.fillStyle = "#7ad7ff"; c.beginPath(); c.arc(0, -headR - 34, 4, 0, 6.283); c.fill();
      }
      if (worn.includes("halo")) {
        const hb = Math.sin(performance.now() / 420) * 1.6;
        c.strokeStyle = "rgba(255,226,122,.3)"; c.lineWidth = 9; c.beginPath(); c.ellipse(0, -headR - 12 + hb, 19, 5.6, 0, 0, 6.283); c.stroke();
        c.strokeStyle = "#ffe27a"; c.lineWidth = 3.6; c.beginPath(); c.ellipse(0, -headR - 12 + hb, 19, 5.6, 0, 0, 6.283); c.stroke();
      }
      if (worn.includes("wizard")) {               // کلاه جادوگر: مخروط بنفش با ماه و ستاره‌های روشن، نوار و سگک طلایی، لبه‌ی پهن
        const cone = () => { c.beginPath(); c.moveTo(-22, -headR + 3); c.quadraticCurveTo(-5, -headR - 20, 9, -headR - 50); c.quadraticCurveTo(15, -headR - 22, 22, -headR + 3); c.closePath(); };
        const g = c.createLinearGradient(-20, -headR - 50, 20, -headR + 4); g.addColorStop(0, "#8a6cf0"); g.addColorStop(1, "#3d2b86");
        c.fillStyle = "#2f2166"; c.beginPath(); c.ellipse(0, -headR + 4, 34, 7.5, 0, 0, 6.283); c.fill();
        c.fillStyle = "#4a37a0"; c.beginPath(); c.ellipse(0, -headR + 2.6, 32, 6, 0, Math.PI, 6.283); c.fill();
        c.fillStyle = g; cone(); c.fill();
        c.save(); cone(); c.clip();
        c.fillStyle = "#ffe27a"; c.beginPath(); c.arc(-3, -headR - 20, 6.4, 0, 6.283); c.fill();                                // هلال
        c.fillStyle = "#5b45b8"; c.beginPath(); c.arc(-0.4, -headR - 22, 5.6, 0, 6.283); c.fill();
        const star = (x, y, r) => { c.beginPath(); c.moveTo(x, y - r); c.quadraticCurveTo(x, y, x + r, y); c.quadraticCurveTo(x, y, x, y + r); c.quadraticCurveTo(x, y, x - r, y); c.quadraticCurveTo(x, y, x, y - r); c.fill(); };
        c.fillStyle = "#fff6c2"; star(6.5, -headR - 30, 4.2); star(-1, -headR - 36, 2.8); star(8, -headR - 14, 3.2); star(-9, -headR - 9, 2.4);
        c.fillStyle = "rgba(255,255,255,.18)"; c.beginPath(); c.moveTo(-14, -headR); c.quadraticCurveTo(-3, -headR - 22, 4, -headR - 44); c.lineTo(1, -headR - 44); c.quadraticCurveTo(-8, -headR - 20, -18, -headR); c.fill();
        c.restore();
        c.fillStyle = "#ffd23f"; c.fillRect(-21.5, -headR - 5, 43, 6.5);                                                         // نوار
        c.fillStyle = "#c98d24"; c.fillRect(-21.5, -headR + 0.5, 43, 1.3);
        c.fillStyle = "#fff2a6"; c.beginPath(); c.roundRect(-5, -headR - 6.6, 10, 9, 1.6); c.fill();                           // سگک
        c.fillStyle = "#5b45b8"; c.beginPath(); c.roundRect(-2.6, -headR - 4.2, 5.2, 4.4, 1); c.fill();
      }
      if (worn.includes("hat")) {
        const hp = PALS[st.colors?.hat] ? [PALS[st.colors.hat][1], PALS[st.colors.hat][0]] : ["#24222c", "#f97b22"];
        c.fillStyle = hp[0]; c.beginPath(); c.ellipse(0, -headR + 2, 34, 7, 0, 0, 6.283); c.fill();
        c.beginPath(); c.roundRect(-20, -headR - 26, 40, 28, 7); c.fill();
        c.fillStyle = hp[1]; c.fillRect(-20, -headR - 6, 40, 5);
      }
      if (worn.includes("cap")) {
        const anc = ANCHOR_MAP[st.kind] || ANCHOR_MAP.dog;
        const cp = PALS[st.colors?.cap] || ["#f97b22", "#c85a10"];
        c.save();
        c.translate(0, headR * anc.capY);
        c.rotate(anc.capTilt);
        c.scale(anc.capSc, anc.capSc);
        const cr = headR * 0.72;
        // سایه‌ی نرم کلاه روی پیشانی
        c.fillStyle = "rgba(0,0,0,0.22)";
        c.beginPath(); c.ellipse(2, 6, cr * 1.04, 6, 0, 0, 6.283); c.fill();
        // تاج کلاه با گرادیان سه‌بعدی
        const cg = c.createRadialGradient(-cr * 0.3, -cr * 0.55, 2, 0, 0, cr * 1.2);
        cg.addColorStop(0, mixHex(cp[0], "#ffffff", 0.38));
        cg.addColorStop(0.55, cp[0]);
        cg.addColorStop(1, cp[1]);
        c.fillStyle = cg;
        c.beginPath();
        c.moveTo(-cr, 3);
        c.bezierCurveTo(-cr, -cr * 0.96, cr, -cr * 0.96, cr, 3);
        c.quadraticCurveTo(0, 7, -cr, 3);
        c.closePath(); c.fill();
        // خطوط دوخت پنل‌های کلاه
        c.strokeStyle = "rgba(0,0,0,0.16)"; c.lineWidth = 1.2;
        c.beginPath(); c.moveTo(0, -cr * 0.72); c.quadraticCurveTo(-cr * 0.25, -cr * 0.2, -cr * 0.36, 4); c.stroke();
        c.beginPath(); c.moveTo(0, -cr * 0.72); c.quadraticCurveTo(cr * 0.25, -cr * 0.2, cr * 0.36, 4); c.stroke();
        // دکمه‌ی بالای کلاه
        c.fillStyle = cp[1];
        c.beginPath(); c.arc(0, -cr * 0.72, 3.2, 0, 6.283); c.fill();
        // نقاب سه‌بعدی خمیده رو به راست-جلو
        c.fillStyle = cp[1];
        c.beginPath();
        c.moveTo(-cr * 0.55, 2);
        c.quadraticCurveTo(cr * 0.35, -3, cr * 1.42, 6);
        c.quadraticCurveTo(cr * 0.78, 15, -cr * 0.35, 7);
        c.closePath(); c.fill();
        c.strokeStyle = "rgba(255,255,255,0.22)"; c.lineWidth = 1.2;
        c.beginPath(); c.moveTo(-cr * 0.2, 4); c.quadraticCurveTo(cr * 0.45, 2, cr * 1.24, 7); c.stroke();
        c.restore();
      }
      if (worn.includes("bow")) {                // پاپیون ساتن دم‌دار روی ANCHOR_MAP: جایگاه و اندازه از گونه و مرحله
        const anc = ANCHOR_MAP[st.kind] || ANCHOR_MAP.dog;
        const bsc = BOW_STAGE_SC[st.stage] || 0.92;
        const bx0 = headR * anc.bowX, by0 = headR * anc.bowY, brot = anc.bowRot + 0.52;
        c.save(); c.translate(bx0, by0); c.rotate(brot); c.scale(bsc, bsc);
        const loop = (sx) => { c.beginPath(); c.moveTo(0, 0); c.bezierCurveTo(sx * 7, -13, sx * 22, -12, sx * 21, 0); c.bezierCurveTo(sx * 22, 12, sx * 7, 13, 0, 0); c.closePath(); };
        const wp = PALS[st.colors?.bow] || ["#ff6b9d", "#e0447f"];
        c.fillStyle = wp[0]; loop(-1); c.fill(); loop(1); c.fill();
        c.fillStyle = "rgba(255,255,255,.28)"; c.beginPath(); c.ellipse(-12, -3.5, 6, 2.4, -0.25, 0, 6.283); c.ellipse(12, -3.5, 6, 2.4, 0.25, 0, 6.283); c.fill();
        c.strokeStyle = "rgba(160,30,80,.35)"; c.lineWidth = 1; loop(-1); c.stroke(); loop(1); c.stroke();
        const FAN = 0.37, cr = Math.cos(brot), sr = Math.sin(brot);
        const clear = (k) => {
          for (const a of [FAN, -FAN]) {
            const ca = Math.cos(a), sa = Math.sin(a);
            for (const [px, py] of [[4.2, 22], [-4.2, 22], [0, 18], [3.3, 11], [-3.3, 11]]) {
              const tx = px * ca - py * k * sa, ty = 2 + px * sa + py * k * ca;
              const wx = bx0 + bsc * (tx * cr - ty * sr), wy = by0 + bsc * (tx * sr + ty * cr);
              if (Math.hypot(wx - 15, wy + 3) < 15.5) return false;
            }
          }
          return true;
        };
        let tk = 1; while (tk > 0.35 && !clear(tk)) tk -= 0.02;
        for (const [ang, col] of [[FAN, wp[0]], [-FAN, wp[1]]]) {
          c.save(); c.translate(0, 2); c.rotate(ang); c.scale(1, tk); c.fillStyle = col;
          c.beginPath(); c.moveTo(-2.4, 0); c.lineTo(2.4, 0); c.lineTo(4.2, 22); c.lineTo(0, 18); c.lineTo(-4.2, 22); c.closePath(); c.fill();
          c.strokeStyle = "rgba(160,30,80,.35)"; c.lineWidth = 1; c.stroke(); c.restore();
        }
        c.fillStyle = wp[1]; c.beginPath(); c.ellipse(0, 0, 4.6, 5.4, 0, 0, 6.283); c.fill();
        c.fillStyle = "rgba(255,255,255,.35)"; c.beginPath(); c.ellipse(-1, -1.5, 1.8, 2.2, 0, 0, 6.283); c.fill();
        c.restore();
      }
      if (worn.includes("flower")) {
        const anc = ANCHOR_MAP[st.kind] || ANCHOR_MAP.dog;
        const fsc = BOW_STAGE_SC[st.stage] || 0.92;
        c.save(); c.translate(headR * anc.flowerX, headR * anc.flowerY); c.scale(fsc, fsc); c.fillStyle = "#ffb7d5";
        for (let i = 0; i < 5; i++) { const a = (i * 6.283) / 5; c.beginPath(); c.arc(Math.cos(a) * 6.5, Math.sin(a) * 6.5, 5, 0, 6.283); c.fill(); }
        c.fillStyle = "#ffd76a"; c.beginPath(); c.arc(0, 0, 4.2, 0, 6.283); c.fill(); c.restore();
      }
      if (worn.includes("headphones")) {
        c.strokeStyle = "#333847"; c.lineWidth = 5; c.beginPath(); c.arc(0, -4, headR + 4, Math.PI * 1.08, Math.PI * 1.92); c.stroke();
        c.fillStyle = "#f97b22"; c.beginPath(); c.roundRect(-headR - 9, -12, 12, 24, 6); c.fill();
        c.beginPath(); c.roundRect(headR - 3, -12, 12, 24, 6); c.fill();
      }
    }
  }

  // رفتار خودجوش بر پایه‌ی حالت واقعی پت (گرسنه، خسته، غمگین، کثیف، شاد…)
  const IDLE_POOL = {
    hungry: ["rumble", "rumble", "sniff", "look"], tired: ["yawn", "yawn", "nod", "stretch"], sad: ["sigh", "sigh", "look"],
    dirty: ["scratch", "shake", "sniff"], ecstatic: ["hop", "hum", "hop", "wiggle", "stretch"], happy: ["hum", "look", "stretch", "sniff", "wiggle", "hop"], ok: ["look", "sniff", "stretch", "yawn"],
  };
  const IDLE_DUR = { yawn: 1.9, stretch: 1.6, look: 3.2, nod: 2.4, sigh: 1.9, rumble: 2.1, scratch: 1.7, shake: 1.1, hop: 0.9, hum: 2.8, sniff: 1.9, wiggle: 1.3, toy: 9 };
  const IDLE_SAY = { yawn: "اَه‌ه‌ه… خوابم میاد 🥱", stretch: "آخیش، کش‌وقوس ✨", sigh: "دلم یه نوازش می‌خواد 🥺", rumble: "قاروقور… گرسنمه 🍖", scratch: "خارش گرفتم… بریم حموم؟ 🫧", shake: "بوو… تمیز نیستم 💨", sniff: "بوی چی میاد؟ 👃" };
  function startIdle(t, force) {
    const pool = IDLE_POOL[st.mood] || IDLE_POOL.ok;
    let kind = force || ((st.energy < 30 && Math.random() < 0.5) ? "yawn" : pool[Math.floor(Math.random() * pool.length)]);
    if (!force) {                                   // شخصیت پت روی رفتارهای خودجوش اثر می‌گذارد
      const tr = st.trait, r = Math.random();
      if (tr === "sleepy" && r < 0.3) kind = "yawn";
      else if (tr === "energetic" && r < 0.25) kind = "hop";
      else if (st.stage === "baby" && r < 0.22) kind = ["nod", "yawn", "wiggle"][Math.floor(Math.random() * 3)];        // نوزاد: زود خسته می‌شود و وول می‌خورد
      else if (st.stage === "young" && r < 0.22) kind = ["hop", "sniff", "wiggle"][Math.floor(Math.random() * 3)];        // نوجوان: شلوغ و کنجکاو
      else if (st.stage === "grown" && r < 0.18) kind = ["stretch", "look", "hum"][Math.floor(Math.random() * 3)];        // بالغ: آرام و متین
      else if (st.stage === "legend" && r < 0.2) kind = ["hum", "look", "stretch"][Math.floor(Math.random() * 3)];       // افسانه: باوقار
      else if (!toy && !LOW_END && (st.mood === "happy" || st.mood === "ecstatic") && r < (tr === "playful" ? 0.3 : 0.08)) kind = "toy";
    }
    if (!force && (kind === "yawn" || kind === "nod") && st.energy >= 20) kind = "stretch";            // خمیازه و «خوابم میاد» فقط وقتی انرژی زیر ۲۰٪ است
    if (kind === "toy") toy = { x: W * (0.3 + Math.random() * 0.4), vx: 0, until: t + IDLE_DUR.toy, kickCd: 0 };
    idle = { kind, start: t, until: t + IDLE_DUR[kind] };
    const px = W / 2 + posX, py = H * 0.4, nowMs = performance.now();
    if (kind === "rumble") thought = { e: "🍖", until: nowMs + 2600 };
    if (kind === "nod") thought = { e: "💤", until: nowMs + 2200 };
    if (kind === "sigh") spawn("💧", px - 18, py + 12, 1, 8);
    if (kind === "hop") spawn("💗", px, py, 2, 30);
    if (IDLE_SAY[kind] && !(bubble.text && nowMs < bubble.until) && Math.random() < 0.55) say(IDLE_SAY[kind], 2400);
    onInteract?.("idle:" + kind);
  }

  function frame(now) {
    if (!alive) return;
    raf = requestAnimationFrame(frame);
    if (document.hidden || !inView || !W || !H) return;
    const t = now / 1000;
    const fdt = lastFrameT ? now - lastFrameT : 16; lastFrameT = now;           // گوشی ضعیف: اگر چند ثانیه کند بود، جلوه‌ها خودکار سبک می‌شوند
    if (fdt < 250) { dtEma = dtEma * 0.95 + fdt * 0.05; if (!LOW_END) { if (dtEma > 36) { if (++slowN > 120) LOW_END = true; } else slowN = 0; } }
    const stage = st.stage || "baby";
    const spc = blendSpec(stage, st.lvl);

    const seekHide_ = !!(mini && ((mini.kind === "seek" && mini.phase === "hidden") || mini.kind === "memo"));
    if (ball) {
      tx = Math.max(-1, Math.min(1, (ball.x - (W / 2 + posX)) / (W * 0.35)));
      ty = Math.max(-1, Math.min(1, (ball.y - H * 0.48) / (H * 0.35)));
    }
    lookX += (tx - lookX) * 0.12; lookY += (ty - lookY) * 0.12;

    const dtSim = Math.min(0.035, Math.max(0.008, fdt / 1000));
    const dt60 = dtSim * 60;
    if (!st.sleeping) {
      if (t > nextBlink) { blink = 1; nextBlink = t + 2.8 + Math.random() * 3.4; }
      if (blink > 0) blink = Math.max(0, blink - dtSim * 4.2);
    } else { blink = 0; }

    let walkBob = 0, waddle = 0, stepSwing = 0, stepLift = 0, walkVelX = 0;
    if (!st.sleeping && !bath && !game && !mini) {
      if (t > nextWalk && !idle.kind) {
        const range = Math.min(spc.roam, W * 0.26);
        targetX = (Math.random() - 0.5) * range * 2;
        nextWalk = (t + (stage === "baby" ? 5.5 : stage === "young" ? 3.0 : 4.5) + Math.random() * 3.5) * 1;
        if (st.trait === "energetic") nextWalk = t + (nextWalk - t) * 0.6; else if (st.trait === "sleepy") nextWalk = t + (nextWalk - t) * 1.4;
      }
      const dx = targetX - posX;
      if (Math.abs(dx) > 1.8) {
        const spd = (stage === "baby" ? 0.011 : stage === "young" ? 0.022 : 0.017) * (st.trait === "energetic" ? 1.35 : st.trait === "sleepy" ? 0.8 : 1);
        posX += dx * Math.min(0.25, spd * dt60);
        walkPhase += (stage === "baby" ? 0.11 : stage === "young" ? 0.18 : 0.14) * dt60;
        if (stage === "baby") { walkBob = Math.abs(Math.sin(walkPhase)) * 2.2; waddle = Math.sin(walkPhase) * 0.08; stepLift = Math.sin(walkPhase) * 2.4; }
        else if (stage === "young") { walkBob = Math.abs(Math.sin(walkPhase)) * 6.5; waddle = Math.sin(walkPhase) * 0.04; stepLift = Math.sin(walkPhase) * 4.0; }
        else { walkBob = Math.abs(Math.sin(walkPhase)) * 3.0; stepLift = Math.sin(walkPhase) * 3.6; }
        if (!touch && !holdLook && !ball) tx = Math.max(-0.5, Math.min(0.5, dx * 0.01));
      }
    } else { posX *= Math.pow(0.9, dt60); }
    walkVelX = (posX - prevPosX) / dtSim; prevPosX = posX;

    const pal = stagePalette(st.kind, stage), worn = st.worn || [];
    const activeAnim = now < anim.until ? anim.kind : null;
    const ap = activeAnim ? (now - anim.start) / (anim.until - anim.start) : 0;

    const curSceneKey = sceneIdNow();
    if (lastSceneKey && curSceneKey !== lastSceneKey) triggerSceneFx(curSceneKey === "bath" ? "#e0f2fe" : curSceneKey === "sleep" ? "#060a1a" : "#0b0d1f");
    lastSceneKey = curSceneKey;
    const rim = rimStyle(t, pal.body);
    if (bath) drawBathroom(); else if (mini && mini.kind === "pen") drawPitch(t); else if (ball || game || mini) drawArena(ball ? "ball" : game ? "stars" : mini.kind, t); else if (st.sleeping) drawBedroom(t); else { drawRoom(t); if (roomKey() === "room_cozy") drawPhotoIn(W * 0.74 + 3, H * 0.17 + 3, 38, 28, 0); drawDecor(t, "back"); }

    const breathe = Math.sin(t * (st.sleeping ? 1.5 : 2.8));
    let bodyLean = 0, jumpY = -walkBob, sqX = st.sleeping ? 1.07 : 1, sqY = st.sleeping ? 0.91 : 1;
    let tilt = st.sleeping ? 0.14 : (waddle + Math.sin(t * 1.3) * 0.03 + lookX * 0.06);
    const floating = st.float !== false && roomKey() === "room_space" && !st.sleeping && !bath && !game && !ball && !mini;   // کهکشان: بی‌وزنی؛ پت معلق می‌شود و آرام می‌چرخد
    if (floating) {
      jumpY -= 40 + Math.sin(t * 1.1) * 9 + Math.sin(t * 0.43) * 5; bodyLean = Math.sin(t * 0.55) * 0.2; tilt += Math.sin(t * 0.8) * 0.07;
      if (!LOW_END && Math.random() < 0.03) spawn("✨", W / 2 + posX + (Math.random() - 0.5) * 70, H * 0.5 + Math.random() * 40, 1, 10);
    }
    if (mini && mini.kind === "jump") { jumpStep(now); posX = targetX = -W * 0.22; jumpY -= mini.h + (mini.h <= 0 && !mini.over ? Math.abs(Math.sin(now / 90)) * 4 : 0); }
    if (mini && (mini.kind === "fish")) { posX = targetX = -W * 0.2; }
    if (mini && mini.kind === "pen") { penStageUpdate(now); posX = mini.keeper.x; bodyLean = mini.keeper.tilt * 0.3; tilt += mini.keeper.tilt * 0.1; jumpY -= mini.keeper.jump; }
    if (activeAnim === "poke" || activeAnim === "play") {
      const bounce = Math.abs(Math.sin(ap * Math.PI * (activeAnim === "play" ? 2 : 1)));
      jumpY = -bounce * (activeAnim === "play" ? 30 : 24); sqY = 1 + bounce * (activeAnim === "play" ? 0.11 : 0.17); sqX = 1 - bounce * (activeAnim === "play" ? 0.07 : 0.11); if (activeAnim === "poke") tilt += Math.sin(ap * 22) * 0.1 * (1 - ap);
    } else if (activeAnim === "pet" || (!bath && rubbing)) {
      sqX = 1.05 + Math.sin(t * 12) * 0.02; sqY = 0.95; tilt = Math.sin(t * 7) * 0.08;
    } else if (activeAnim === "bath") { tilt = Math.sin(t * 20) * 0.12; }

    if (toy) {
      toy.x += toy.vx * 0.016; toy.vx *= 0.987;
      if (toy.x < W * 0.12) { toy.x = W * 0.12; toy.vx = Math.abs(toy.vx) * 0.7; } else if (toy.x > W * 0.88) { toy.x = W * 0.88; toy.vx = -Math.abs(toy.vx) * 0.7; }
      if (t > toy.until || st.sleeping || bath || ball || game) toy = null;
      else if (idle.kind === "toy") {
        const rg = Math.min(spc.roam, W * 0.26);
        targetX = Math.max(-rg, Math.min(rg, toy.x - W / 2)); nextWalk = t + 2;
        if (Math.abs(W / 2 + posX - toy.x) < 30 && t > toy.kickCd) {
          toy.vx = (toy.x >= W / 2 + posX ? 1 : -1) * (120 + Math.random() * 120); toy.kickCd = t + 0.9; hopUntil = now + 380; spawn("✨", toy.x, H * 0.82, 2, 14);
        }
      }
    }
    if (holdLook && now > holdLook) { holdLook = 0; if (!touch) { tx = 0; ty = 0; } }
    if (touch && touch.zone && !touch.stroke && !game && !ball && !bath && now - touch.t0 > 650 && lastPt && zoneAt(lastPt)) {   // نگه داشتن انگشت = ناز آرام
      rubbing = true; petProgress(2.4); if (Math.random() < 0.05) spawn("💖", lastPt.x, lastPt.y, 1, 14);
    }
    if (touch && !touch.zone && !game && !ball && !bath && !st.sleeping && now - touch.t0 > 350 && lastPt) {   // نگه داشتن انگشت در اتاق: پت دنبالش می‌آید
      const rg = Math.min(STAGE_SPEC[st.stage]?.roam || 80, W * 0.26);
      targetX = Math.max(-rg, Math.min(rg, lastPt.x - W / 2)); nextWalk = t + 3; curious = false; idle.kind = null; lookAt(lastPt);
    }
    if (rubbing && !bath && !st.sleeping) {             // خرخر هنگام نوازش
      sqY += Math.sin(now / 22) * 0.006; sqX -= Math.sin(now / 22) * 0.004;
      if (now > purrCd) { purrCd = now + 1500; onInteract?.("idle:purr"); }
    }
    if (now < tickleUntil) { const k = (tickleUntil - now) / 800; sqX += Math.sin(now / 38) * 0.035 * k; sqY -= Math.sin(now / 38) * 0.035 * k; tilt += Math.sin(now / 55) * 0.05 * k; }
    if (now < hopUntil) jumpY -= Math.abs(Math.sin((hopUntil - now) / 160)) * 14;
    const hardBusy = bath || ball || game || mini || st.sleeping || activeAnim || rubbing || now < tickleUntil;
    if (curious && Math.abs(targetX - posX) < 8 && !hardBusy) { curious = false; startIdle(t, "sniff"); }
    if (hardBusy) { if (idle.kind) { idle.kind = null; tx = 0; ty = 0; } if (t > nextIdle) nextIdle = t + 4; }
    else if (!idle.kind && t > nextIdle && Math.abs(targetX - posX) < 6) startIdle(t);
    else if (idle.kind && t > idle.until) { idle.kind = null; tx = 0; ty = 0; nextIdle = t + (LOW_END ? 9 : 6) + Math.random() * 8; }
    let ie = 0, headDrop = 0;
    if (idle.kind) {
      const ip = Math.min(1, (t - idle.start) / (idle.until - idle.start));
      ie = Math.sin(ip * Math.PI);
      switch (idle.kind) {
        case "yawn": tilt -= ie * 0.12; sqY += ie * 0.03; headDrop -= ie * 2; break;
        case "stretch": sqY += ie * 0.1; sqX -= ie * 0.06; jumpY -= ie * 2; break;
        case "look": tx = Math.sin(ip * 6.283) * 0.95; ty = -0.15; break;
        case "nod": headDrop += ie * 5; tilt += Math.sin(ip * 9.4) * 0.05; break;
        case "sigh": headDrop += ie * 4; sqY -= ie * 0.04; break;
        case "rumble": sqX += Math.sin(t * 42) * 0.012 * ie; sqY += Math.sin(t * 37) * 0.008 * ie; break;
        case "scratch": tilt += Math.sin(t * 26) * 0.05 * ie; break;
        case "shake": tilt += Math.sin(t * 34) * 0.14 * (1 - ip); break;
        case "hop": { const hb = Math.abs(Math.sin(ip * Math.PI * 2)); jumpY -= hb * 16; sqY += hb * 0.06; sqX -= hb * 0.04; break; }
        case "hum": tilt += Math.sin(t * 3) * 0.05; if (Math.random() < 0.04) spawn("🎵", W / 2 + posX + 30, H * 0.36, 1, 26); break;
        case "sniff": headDrop += ie * 5; ty = 0.7; tilt += Math.sin(t * 9) * 0.025; break;
        default: break;
      }
    }

    const sc = spc.sc * Math.min(W / 320, H / 250, 1.15);
    const cx = W / 2 + posX, baseY = H * 0.78;
    const jumpVel = (jumpY - prevJumpY) / dtSim;
    if (prevJumpY < -9 && jumpY >= -1.5 && !floating) { spSqY.kick(-2.2); spEar.kick(2.4); }
    prevJumpY = jumpY;
    const dynSqY = stillMotion() ? sqY : spSqY.step(sqY, dtSim);
    sqY = Math.max(0.76, Math.min(1.28, dynSqY));
    sqX = Math.max(0.82, Math.min(1.24, sqX * (1 / Math.sqrt(Math.max(0.76, dynSqY))) * Math.sqrt(Math.max(0.76, sqY))));
    const walkLean = Math.max(-0.11, Math.min(0.11, walkVelX * 0.0014));
    bodyLean = stillMotion() ? bodyLean : spLean.step(bodyLean + walkLean, dtSim);
    tilt = stillMotion() ? tilt : spTilt.step(tilt + walkLean * 0.55, dtSim);
    const earDyn = stillMotion() ? 0 : Math.max(-0.32, Math.min(0.32, spEar.step(Math.max(-0.22, Math.min(0.22, jumpVel * 0.0012 - walkVelX * 0.0008)), dtSim)));
    const headLagY = stillMotion() ? 0 : Math.max(-5, Math.min(5, spHeadLag.step(Math.max(-4, Math.min(4, -jumpVel * 0.012)), dtSim)));

    if (stage === "legend" && !st.sleeping) {
      const ag = c.createRadialGradient(cx, baseY - 58 * sc, 10, cx, baseY - 58 * sc, 98 * sc);
      ag.addColorStop(0, "rgba(255,215,106,.28)"); ag.addColorStop(1, "transparent");
      c.fillStyle = ag; c.beginPath(); c.arc(cx, baseY - 58 * sc, 98 * sc, 0, 6.283); c.fill();
    }

    if (bath) {
      c.fillStyle = "#d9eef7"; c.beginPath(); c.ellipse(W / 2, baseY - 20 * sc, 78 * sc, 24 * sc, 0, 0, 6.283); c.fill();
      c.fillStyle = "#7dd3fc"; c.beginPath(); c.ellipse(W / 2, baseY - 18 * sc, 70 * sc, 18 * sc, 0, 0, 6.283); c.fill();
    } else if (!st.sleeping && !seekHide_ && !floating) {
      const shScale = Math.max(0.55, 1 + jumpY / 90);
      c.fillStyle = "rgba(0,0,0,.35)";
      c.beginPath(); c.ellipse(cx, baseY + 8 * sc, 46 * sc * shScale, 11 * sc * shScale, 0, 0, 6.283); c.fill();
    }
    if (dust.length) {
      c.save();
      for (let i = dust.length - 1; i >= 0; i--) {
        const dp = dust[i]; dp.x += dp.vx * dtSim; dp.y += dp.vy * dtSim; dp.r += 4.5 * dtSim; dp.life -= 2.1 * dtSim;
        if (dp.life <= 0) { dust.splice(i, 1); continue; }
        c.fillStyle = `rgba(255,248,235,${(dp.life * 0.34).toFixed(2)})`;
        c.beginPath(); c.arc(dp.x, dp.y, dp.r, 0, 6.283); c.fill();
      }
      c.restore();
    }

    petGeo = { cx, headY: baseY + jumpY + spc.headY * sc, headR: spc.headR * sc * 1.08, bodyY: baseY + jumpY - spc.bodyRy * sc * 0.95, bodyRx: (spc.bodyRx + 10) * sc, bodyRy: (spc.bodyRy + 6) * sc, tail: st.kind !== "bird", tailX: cx + (spc.bodyRx + 12) * sc, tailY: baseY + jumpY - 34 * sc, tailR: 22 * sc };
    c.save();
    if (seekHide_) { c.beginPath(); c.rect(0, 0, 0, 0); c.clip(); }       // قایم‌باشک: پت دیده نمی‌شود
    c.translate(cx, baseY + jumpY); if (bodyLean) c.rotate(bodyLean); c.scale(sc * sqX, sc * sqY);
    if (st.aura) drawAura(t, spc);

    const wagSpeed = (now < tailBoost) ? 24 : (activeAnim === "pet" || ball || st.mood === "ecstatic" || st.mood === "happy") ? 9.5 : (st.mood === "hungry" || st.mood === "sad" ? 1.5 : 4.2);
    const wag = st.sleeping ? 0.08 : Math.sin(t * wagSpeed) * 0.35;
    if (st.kind !== "bird") {
      c.save(); c.translate(spc.bodyRx - 4, -20); c.rotate(wag);
      if (st.kind === "rabbit" || st.kind === "panda") {
        sphere(7 * spc.tailLen, 0, 10 * spc.tailLen + 2, 10 * spc.tailLen + 2, "#fff", pal.body, pal.sh);
      } else {
        const tl = spc.tailLen;
        c.strokeStyle = pal.body; c.lineWidth = (st.kind === "fox" ? 16 : 11) * (0.65 + 0.35 * tl); c.lineCap = "round";
        c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(22 * tl, -14 * tl, 28 * tl, -32 * tl); c.stroke();
        if (st.kind === "fox" && stage !== "baby") {
          c.strokeStyle = "#fff"; c.lineWidth = 11 * (0.7 + 0.3 * tl);
          c.beginPath(); c.moveTo(22 * tl, -24 * tl); c.lineTo(28 * tl, -32 * tl); c.stroke();
        }
      }
      c.restore();
    }

    const neckY = spc.headY + spc.headR * 1.02;       // محل گردن (شال/شنل/پاپیون روی گردن می‌نشینند)
    const atNeck = (id, base) => { c.save(); c.translate(0, neckY - base); drawAccessories("neck", [id], spc.headR); c.restore(); };
    if (worn.includes("cape") && !bath) drawCape(true, spc);

    const by = -spc.bodyRy + 2 - breathe * 1.6;
    sphere(0, by, spc.bodyRx + breathe * 1.1, spc.bodyRy - breathe * 0.7, pal.hi, pal.body, pal.sh);
    drawRimOn(0, by, spc.bodyRx + breathe * 1.1, spc.bodyRy - breathe * 0.7, rim);
    sphere(0, by + 5, spc.bodyRx * 0.62, spc.bodyRy * 0.62, "#ffffff", pal.belly, pal.hi);
    if (st.kind === "dog" && (stage === "grown" || stage === "legend")) {
      sphere(0, by - 10, 14, 10, "#ffffff", pal.belly, pal.hi);
    }
    if (!bath) {
      const dp = getDirtProfile(st.hygiene);
      if (dp.count > 0) {
        c.save(); c.beginPath(); c.ellipse(0, by, spc.bodyRx - 2, spc.bodyRy - 2, 0, 0, 6.283); c.clip();
        c.fillStyle = `rgba(92, 62, 36, ${dp.alpha})`;
        for (let i = 0; i < dp.count; i++) { const sp = DIRT_SPOTS[i]; c.beginPath(); c.ellipse(sp.ux * spc.bodyRx * 0.7, by + sp.uy * spc.bodyRy * 0.7, sp.r, sp.r * 0.72, i, 0, 6.283); c.fill(); }
        c.restore();
      }
    }
    const outfit = bath ? undefined : worn.find((w) => CLOTH[w]);                // در حمام لخت است
    const pawCol = st.kind === "panda" ? (stage === "baby" ? pal.ear : "#262830") : pal.body;
    const pawSh = st.kind === "panda" ? (stage === "baby" ? "#7a6670" : "#111216") : pal.sh;
    const drawFeet = (dy = 0) => {
      sphere(-20, -4 + dy + Math.min(0, stepLift), spc.paw, spc.paw * 0.78, pal.hi, pawCol, pawSh);
      sphere(20, -4 + dy + Math.min(0, -stepLift), spc.paw, spc.paw * 0.78, pal.hi, pawCol, pawSh);
    };
    if (outfit === "overalls" || outfit === "dress") drawFeet(outfit === "dress" ? 7 : 0);     // پاها زیر لبه‌ی شلوار؛ نصفشان پیدا و نصف دیگر زیر پارچه
    if (outfit) drawClothes(outfit, by, spc.bodyRx, spc.bodyRy);
    if (worn.includes("cape") && !bath) drawCape(false, spc);
    if (outfit !== "overalls" && outfit !== "dress") drawFeet();

    if (st.kind === "bird") {
      const flap = (activeAnim === "play" || activeAnim === "poke" || ball) ? Math.sin(t * 22) * 0.5 : Math.sin(t * 3) * 0.1;
      const ws = stage === "baby" ? 0.65 : stage === "young" ? 0.85 : 1.08;
      for (const s of [-1, 1]) {
        c.save(); c.translate(s * (spc.bodyRx - 2), by - 3); c.rotate(s * (0.25 + flap));
        sphere(s * 7 * ws, 7 * ws, 11 * ws, 21 * ws, pal.hi, pal.ear, pal.sh);
        c.restore();
      }
    }


    const bottleHold = activeAnim === "eat" && stage === "baby" && eatFood === "daily";
    const armWave = activeAnim === "pet" || activeAnim === "play" || ball ? Math.sin(t * 14) * 6 : 0;
    sphere(-spc.bodyRx + 8, bottleHold ? by - 12 : by + 4 - armWave, spc.paw * 0.8, spc.paw * 1.15, pal.hi, pawCol, pawSh);
    sphere(spc.bodyRx - 8, bottleHold ? by - 10 : by + 4 + armWave, spc.paw * 0.8, spc.paw * 1.15, pal.hi, pawCol, pawSh);
    if (outfit) { drawSleeve(outfit, -spc.bodyRx + 8, bottleHold ? by - 12 : by + 4 - armWave, spc.paw); drawSleeve(outfit, spc.bodyRx - 8, bottleHold ? by - 10 : by + 4 + armWave, spc.paw); }


    const headR = spc.headR;
    if (!bath && worn.includes("scarf")) drawScarf(spc);   // شال دور گردن: به بدن وصل، پشتِ چانه و پیش از سر (چانه لبه‌ی بالایش را می‌پوشاند)
    c.save(); c.translate(0, spc.headY - breathe * 2.3 + headDrop + headLagY); c.rotate(tilt);

    const earTwitch = earDyn + (Math.sin(t * 3.1) > 0.96 ? 0.16 : 0) + ((idle.kind === "scratch" || idle.kind === "wiggle") ? Math.sin(t * 28) * 0.2 * ie : 0);
    const es = spc.earSc;
    if (st.kind === "rabbit") {
      for (const s of [-1, 1]) {
        const droop = stage === "baby" ? 0.42 : 0.14;
        c.save(); c.translate(s * 17, -headR + 8); c.rotate(s * (droop + earTwitch));
        sphere(0, -24 * es, 11 * es, 28 * es, pal.hi, pal.body, pal.sh);
        sphere(0, -23 * es, 6 * es, 20 * es, "#ffe4ec", pal.ear, "#e39eb0");
        c.restore();
      }
    } else if (st.kind === "cat" || st.kind === "fox") {
      const eh = (st.kind === "fox" ? 34 : 26) * es;
      for (const s of [-1, 1]) {
        c.save(); c.translate(s * 23, -headR + 12); c.rotate(s * (0.22 + earTwitch));
        c.fillStyle = pal.body; c.beginPath(); c.moveTo(-13 * es, 10); c.lineTo(0, -eh); c.lineTo(13 * es, 10); c.closePath(); c.fill();
        c.fillStyle = st.kind === "fox" ? pal.ear : "#ffb8c6";
        c.beginPath(); c.moveTo(-7.5 * es, 6); c.lineTo(0, -eh + 8); c.lineTo(7.5 * es, 6); c.closePath(); c.fill();
        c.restore();
      }
    } else if (st.kind === "panda") {
      sphere(-27, -headR + 10, 14 * es, 14 * es, "#5b5f6e", pal.ear, "#181a20");
      sphere(27, -headR + 10, 14 * es, 14 * es, "#5b5f6e", pal.ear, "#181a20");
    } else if (st.kind === "bird" && stage !== "baby") {
      sphere(0, -headR - 4 * es, 8 * es, 12 * es, pal.hi, pal.ear, pal.sh);
      sphere(7, -headR - 1 * es, 6 * es, 10 * es, pal.hi, pal.ear, pal.sh);
    }

    sphere(0, 0, headR, headR * 0.92, pal.hi, pal.body, pal.sh);
    drawRimOn(0, 0, headR, headR * 0.92, rim);
    if (!bath) {
      const dpf = getDirtProfile(st.hygiene);
      if (dpf.face > 0) {
        c.save(); c.beginPath(); c.ellipse(0, 0, headR - 2, headR * 0.92 - 2, 0, 0, 6.283); c.clip();
        c.fillStyle = `rgba(92, 62, 36, ${dpf.alpha})`;
        for (let i = 0; i < dpf.face; i++) { const sp = DIRT_FACE[i]; c.beginPath(); c.ellipse(sp.ux * headR * 0.95, sp.uy * headR * 0.88, sp.r, sp.r * 0.72, i * 1.3, 0, 6.283); c.fill(); }
        c.restore();
      }
    }

    if (st.kind === "cat" && stage !== "baby") {
      c.strokeStyle = pal.sh; c.lineWidth = stage === "young" ? 2 : 2.8; c.lineCap = "round"; c.globalAlpha = stage === "young" ? 0.45 : 0.72;
      for (const ox of [-7, 0, 7]) { c.beginPath(); c.moveTo(ox, -headR + 6); c.lineTo(ox, -headR + 16); c.stroke(); }
      c.globalAlpha = 1;
    }

    if (st.kind === "dog") {
      const earBounce = Math.abs(jumpY) * 0.012 + earTwitch;
      for (const s of [-1, 1]) {
        c.save(); c.translate(s * (headR - 4), -12); c.rotate(s * (-0.18 - earBounce));
        sphere(s * 5, 18 * es, 13 * es, 24 * es, pal.body, pal.ear, "#5c3012");
        c.restore();
      }
    }

    if (st.kind === "panda") {
      c.fillStyle = pal.ear;
      c.beginPath(); c.ellipse(-16, -2, 12, 10, -0.25, 0, 6.283); c.fill();
      c.beginPath(); c.ellipse(16, -2, 12, 10, 0.25, 0, 6.283); c.fill();
    } else if (st.kind === "fox") {
      c.fillStyle = pal.belly;
      c.beginPath(); c.ellipse(-18, 14, 18, 12, -0.2, 0, 6.283); c.fill();
      c.beginPath(); c.ellipse(18, 14, 18, 12, 0.2, 0, 6.283); c.fill();
    }

    const cheekTarget = (activeAnim === "pet" || (!bath && rubbing) || now < tickleUntil) ? 0.56 : stage === "baby" ? 0.44 : st.mood === "ecstatic" ? 0.42 : 0.26;
    cheekAl += (cheekTarget - cheekAl) * Math.min(1, dtSim * 8);
    c.fillStyle = pal.cheek; c.globalAlpha = cheekAl;
    c.beginPath(); c.ellipse(-24, 10, 9.5, 5.6, 0, 0, 6.283); c.fill();
    c.beginPath(); c.ellipse(24, 10, 9.5, 5.6, 0, 0, 6.283); c.fill();
    c.globalAlpha = 1;

    if (stage === "young") { c.fillStyle = "rgba(150,90,60,.45)"; for (const [fx, fy] of [[-27, 6], [-22, 3], [-30, 2], [27, 6], [22, 3], [30, 2]]) { c.beginPath(); c.arc(fx, fy + 3, 1.1, 0, 6.283); c.fill(); } }   // کک‌ومک نوجوانی
    if (stage === "legend") { c.fillStyle = "#ffd76a"; c.save(); c.translate(0, -headR * 0.62); c.rotate(Math.sin(t * 0.8) * 0.15); c.beginPath(); for (let i = 0; i < 10; i++) { const rr = i % 2 ? 2.6 : 6; c.lineTo(Math.cos(i * 0.6283 - 1.5708) * rr, Math.sin(i * 0.6283 - 1.5708) * rr); } c.closePath(); c.fill(); c.restore(); }   // نشان ستاره‌ی افسانه
    const happyEyes = activeAnim === "pet" || activeAnim === "eat" || (!bath && rubbing) || now < tickleUntil;
    const wantClosed = st.sleeping || blink > 0.48 || (idle.kind === "yawn" && ie > 0.35) || (idle.kind === "nod" && ie > 0.7) || (idle.kind === "stretch" && ie > 0.45);
    const eyeTarget = wantClosed ? 0 : (st.energy < 25 ? 0.62 : 1);
    eyeOpen += (eyeTarget - eyeOpen) * Math.min(1, dtSim * (wantClosed ? 22 : 14));
    const pupTarget = (st.mood === "ecstatic" || activeAnim === "play" || ball || toy) ? 1.13 : 1.0;
    pupilSc += (pupTarget - pupilSc) * Math.min(1, dtSim * 8);
    const eyeR = (stage === "baby" ? 8.6 : stage === "young" ? 7.9 : 7.3) * pupilSc;
    for (const s of [-1, 1]) {
      const ex = s * 15, ey = -3;
      if (eyeOpen < 0.18) {
        c.strokeStyle = "#231a16"; c.lineWidth = 2.6; c.lineCap = "round";
        c.beginPath(); c.arc(ex, ey + 2, 7, 0.15 * Math.PI, 0.85 * Math.PI); c.stroke();
      } else if (happyEyes && !st.sleeping) {
        c.strokeStyle = "#231a16"; c.lineWidth = 2.8; c.lineCap = "round";
        c.beginPath(); c.arc(ex, ey + 4, 7, 1.15 * Math.PI, 1.85 * Math.PI); c.stroke();
      } else {
        c.save();
        c.translate(ex + lookX * 3.4, ey + lookY * 2.6);
        c.scale(1, Math.max(0.25, eyeOpen));
        c.fillStyle = "#1c1512"; c.beginPath(); c.arc(0, 0, eyeR, 0, 6.283); c.fill();
        c.fillStyle = "#fff"; c.beginPath(); c.arc(-2.6, -2.6, stage === "baby" ? 3.2 : 2.7, 0, 6.283); c.fill();
        c.beginPath(); c.arc(2.3, 2.2, 1.3, 0, 6.283); c.fill();
        if (st.mood === "ecstatic" || stage === "legend") {
          c.fillStyle = "#ffe89e"; c.beginPath(); c.arc(2.6, -2.6, 1.5, 0, 6.283); c.fill();
        }
        c.restore();
        const mo = st.mood;
        if (s === -1 && mo === "sad" && st.happiness < 40) {              // اشک
          const tp = (t * 0.8) % 1;
          c.fillStyle = `rgba(150,215,255,${(1 - tp).toFixed(2)})`; c.beginPath(); c.ellipse(ex - 3, ey + 9 + tp * 22, 2, 3.2, 0, 0, 6.283); c.fill();
        }
      }
    }

    if (st.kind === "bird") {
      c.fillStyle = pal.nose; c.beginPath(); c.moveTo(-7, 6); c.lineTo(7, 6); c.lineTo(0, 16); c.closePath(); c.fill();
    } else {
      sphere(0, 11, 13, 10, "#fff", pal.belly, pal.hi);
      c.fillStyle = pal.nose; c.beginPath(); c.ellipse(0, 7, 5, 3.6, 0, 0, 6.283); c.fill();
      c.strokeStyle = "#3a251c"; c.lineWidth = 2; c.lineCap = "round";
      if (activeAnim === "eat") {
        const chew = Math.abs(Math.sin(t * 16)) * 4.5;
        c.fillStyle = "#e06d7a"; c.beginPath(); c.ellipse(0, 14, 4.5, 2.2 + chew, 0, 0, 6.283); c.fill();
      } else if (idle.kind === "yawn" && ie > 0.12) {
        c.fillStyle = "#7a2a38"; c.beginPath(); c.ellipse(0, 15, 6 + ie * 2, 2.5 + ie * 8, 0, 0, 6.283); c.fill();
        c.fillStyle = "#e0707f"; c.beginPath(); c.ellipse(0, 15 + ie * 4, 4, 1.6 + ie * 2.4, 0, 0, 6.283); c.fill();
      } else if (activeAnim === "poke") {
        c.fillStyle = "#7a2a38"; c.beginPath(); c.ellipse(0, 15, 3.2, 4.2, 0, 0, 6.283); c.fill();
      } else if (st.mood === "hungry" || st.mood === "sad") {
        c.beginPath(); c.arc(0, 18, 5, 1.15 * Math.PI, 1.85 * Math.PI); c.stroke();
      } else {
        c.beginPath(); c.arc(-4, 12, 4, 0.1 * Math.PI, 0.9 * Math.PI); c.stroke();
        c.beginPath(); c.arc(4, 12, 4, 0.1 * Math.PI, 0.9 * Math.PI); c.stroke();
        if (st.mood === "ecstatic" || activeAnim === "play") {            // زبان شاد
          c.fillStyle = "#ff8fa3"; c.beginPath(); c.ellipse(0, 17.6, 3.2, 2.5 + Math.sin(t * 10) * 0.5, 0, 0, 6.283); c.fill();
        }
      }
      if (st.kind === "cat" && (stage === "grown" || stage === "legend")) {
        c.strokeStyle = "rgba(60,40,30,.5)"; c.lineWidth = 1.4;
        for (const s of [-1, 1]) {
          c.beginPath(); c.moveTo(s * 16, 10); c.lineTo(s * 34, 7); c.moveTo(s * 16, 14); c.lineTo(s * 34, 15); c.stroke();
        }
      }
    }

    if (!bath && !st.sleeping && st.hygiene < 25 && !LOW_END) {         // مگس دور سر کثیف
      c.fillStyle = "rgba(30,24,22,.8)";
      for (let i = 0; i < 2; i++) { c.beginPath(); c.arc(Math.cos(t * 5 + i * 3) * 36, -headR - 8 + Math.sin(t * 7 + i * 2) * 7, 1.7, 0, 6.283); c.fill(); }
    }
    if (activeAnim === "eat") drawFoodProp(ap, t, stage);
    if (!bath) {
      drawAccessories("face", worn, headR); drawAccessories("head", worn, headR);
    }
    c.restore();
    if (!bath) {                                   // آیتم‌های گردن به بدن وصل‌اند (با تکان سر جابه‌جا نمی‌شوند) و روی چانه/یقه می‌نشینند
      const nk = spc.headY + spc.headR * 0.98;
      if (stage === "baby" && !outfit && !worn.includes("scarf") && !worn.includes("bowtie")) { c.save(); c.translate(0, nk); c.fillStyle = "#fff"; c.beginPath(); c.moveTo(-17, -4); c.quadraticCurveTo(0, 6, 17, -4); c.quadraticCurveTo(15, 20, 0, 22); c.quadraticCurveTo(-15, 20, -17, -4); c.fill(); c.fillStyle = "#ff8fa8"; c.font = "10px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("♥", 0, 11); c.restore(); }
      if (worn.includes("cape")) drawCapeCollar(spc);
      for (const id of ["bowtie"]) if (worn.includes(id)) { c.save(); c.translate(0, nk - 28 - 2); drawAccessories("neck", [id], spc.headR); c.restore(); }
    }


    c.restore();

    if (st.sleeping && !bath && !mini && !game && !ball) drawBedBlanket(cx, baseY, sc, breathe);
    if (!bath && !mini && !game && !ball && !st.sleeping) drawDecor(t, "front");

    if (bath) {
      const dt = 0.016;
      const soapPos = { x: 42, y: H - 36 }, showerHook = { x: W - 44, y: 68 };
      const showerPos = (bath.tool === "shower" && bath.ptr && (bath.draggingTool === "shower" || bath.spraying)) ? bath.ptr : showerHook;

      for (const sp of bath.dirt) {
        if (sp.hp <= 0.05) continue;
        c.fillStyle = `rgba(92, 62, 36, ${(sp.hp * 0.72).toFixed(2)})`;
        c.beginPath(); c.ellipse(dirtX(sp), dirtY(sp), sp.r, sp.r * 0.72, 0.4, 0, 6.283); c.fill();
      }
      for (const sd of bath.suds) {
        const rr = Math.max(2, sd.r * sd.hp);
        sphere(W / 2 + sd.ox, H * 0.56 + sd.oy, rr, rr * 0.9, "#ffffff", "#eef8ff", "#cfe9fa");
      }

      const tg = c.createLinearGradient(W / 2, baseY - 22 * sc, W / 2, baseY + 26 * sc);
      tg.addColorStop(0, "#ffffff"); tg.addColorStop(1, "#cbd5e1"); c.fillStyle = tg;
      c.beginPath(); c.moveTo(W / 2 - 76 * sc, baseY - 20 * sc); c.quadraticCurveTo(W / 2, baseY - 2 * sc, W / 2 + 76 * sc, baseY - 20 * sc);
      c.lineTo(W / 2 + 62 * sc, baseY + 22 * sc); c.quadraticCurveTo(W / 2, baseY + 34 * sc, W / 2 - 62 * sc, baseY + 22 * sc); c.closePath(); c.fill();

      const nozzle = drawShower(showerPos, bath.spraying && bath.tool === "shower");

      if (bath.spraying && bath.tool === "shower") {
        for (let k = 0; k < 5; k++) {
          bath.drops.push({ x: nozzle.x + (Math.random() - 0.5) * 26, y: nozzle.y + Math.random() * 8, vx: -28 + (Math.random() - 0.5) * 20, vy: 185 + Math.random() * 75, life: 0.65 });
        }
        for (let i = bath.suds.length - 1; i >= 0; i--) {
          const sd = bath.suds[i], sx = W / 2 + sd.ox, sy = H * 0.56 + sd.oy;
          if (Math.abs(sx - (nozzle.x - 10)) < 32 && sy > nozzle.y - 10 && sy < nozzle.y + 150) {
            sd.hp -= dt * 0.5;
            if (sd.hp <= 0.12) { bath.suds.splice(i, 1); if (Math.random() < 0.35) spawn("✨", sx, sy, 1, 10); }
          }
        }
        for (const sp of bath.dirt) {
          const sx = dirtX(sp), sy = dirtY(sp);
          if (sp.hp > 0 && Math.abs(sx - (nozzle.x - 10)) < 34 && sy > nozzle.y - 10 && sy < nozzle.y + 150) {
            sp.hp = Math.max(0, sp.hp - dt * 0.45);
          }
        }
        if (!bath.done && bath.soaped >= 12 && bath.suds.length === 0 && bath.dirt.every((d) => d.hp <= 0.08)) {
            bath.done = true;
            trigger("bath");
            spawn("✨", W / 2, H * 0.48, 14, 100);
            bath.onDone?.();
          }
      }

      if (bath) {
        for (let i = bath.drops.length - 1; i >= 0; i--) {
          const dr = bath.drops[i]; dr.x += dr.vx * dt; dr.y += dr.vy * dt; dr.life -= 0.04;
          if (dr.life <= 0) { bath.drops.splice(i, 1); continue; }
          c.fillStyle = `rgba(125,211,252,${dr.life.toFixed(2)})`;
          c.beginPath(); c.ellipse(dr.x, dr.y, 2.2, 6, 0.14, 0, 6.283); c.fill();
        }
        c.globalAlpha = 1; c.fillStyle = "#ffffff";
          c.font = "28px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
          const spDraw = (bath.tool === "soap" && bath.ptr && rubbing) ? bath.ptr : soapPos;
          c.fillText("🧼", spDraw.x, spDraw.y);
        
          // نوار راهنمای بالا (با فاصله از دکمه خروج)
          c.fillStyle = "rgba(0,0,0,.64)"; c.beginPath(); c.roundRect(88, 12, W - 100, 30, 15); c.fill();
          c.fillStyle = "#fff"; c.font = "700 11.5px Vazirmatn,sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
          const msg = bath.done
            ? "✨ تمیز شد! هر وقت خواستی خارج شو"
            : bath.soaped < 12
              ? `🧼 صابون رو روی بدنش بمال (${Math.min(100, Math.round((bath.soaped / 12) * 100))}٪)`
              : bath.tool !== "shower"
                ? "🚿 حالا دوش رو بردار و کف‌ها رو بشور!"
                : `🚿 دوش رو روی کف‌ها نگه دار (باقی‌مانده: ${bath.suds.length})`;
          c.fillText(msg, 88 + (W - 100) / 2, 27);
          drawExitBtn();
      }
    }

    if (ball) {
      const b = ball, lv = ballLevel(b), hy = H * 0.3, hw2 = 30;
      const hx = lv >= 1 ? W * 0.79 + Math.sin(now / 1000 * 1.3) * W * 0.1 : W * 0.8;
      const col = b.gold ? "#ffd23f" : "#ff7a2f";
      // تخته و تور و حلقه
      c.fillStyle = "rgba(255,255,255,.88)"; c.beginPath(); c.roundRect(hx + hw2 + 3, hy - 36, 5, 46, 2); c.fill();
      c.strokeStyle = "rgba(255,255,255,.55)"; c.lineWidth = 1;
      for (let i = 0; i <= 4; i++) { c.beginPath(); c.moveTo(hx - hw2 + (i * hw2 * 2) / 4, hy); c.lineTo(hx - hw2 * 0.55 + (i * hw2 * 1.1) / 4, hy + 24); c.stroke(); }
      c.strokeStyle = col; c.lineWidth = 3.4; c.lineCap = "round"; c.beginPath(); c.ellipse(hx, hy, hw2, 5, 0, 0, 6.283); c.stroke();
      if (b.over) { if (now > b.over) { ballFinish(); } }
      else if (!b.dragging) {
        const G = ballG(), dtF = Math.min(0.034, Math.max(0.004, (now - (b.lt || now)) / 1000)); b.lt = now;
        const steps = Math.ceil(dtF / 0.008), dt = dtF / steps;
        let hit = false;
        for (let k = 0; k < steps; k++) {
          const pyBall = b.y;
          b.vy += G * dt;
          if (b.thrown && b.wind) b.vx += b.wind * dt;
          b.x += b.vx * dt; b.y += b.vy * dt;
          b.vx *= 1 - 0.12 * dt;
          b.rot += (b.vx * dt / b.r) * 0.8;
          // دیوارهای کنار: فقط یک جهش ملایم؛ سقف ندارد و توپ می‌تواند از بالای صفحه بگذرد و با قوس برگردد
          if (b.x < b.r) { b.x = b.r; b.vx = Math.abs(b.vx) * 0.5; hit = true; }
          if (b.x > W - b.r) { b.x = W - b.r; b.vx = -Math.abs(b.vx) * 0.5; hit = true; }
          if (b.y > H - b.r - 6) {
            b.y = H - b.r - 6;
            if (Math.abs(b.vy) > 70) { b.vy = -Math.abs(b.vy) * 0.58; b.vx *= 0.9; hit = true; }
            else { b.vy = 0; b.vx *= 0.94; }
          }
          // برخورد با لبه‌های حلقه و تخته
          for (const rx of [hx - hw2, hx + hw2]) {
            const ddx = b.x - rx, ddy = b.y - hy, dd = Math.hypot(ddx, ddy), rr = b.r * 0.55 + 3;
            if (dd < rr && dd > 0.01) {
              const nx = ddx / dd, ny = ddy / dd, vn = b.vx * nx + b.vy * ny;
              if (vn < 0) { b.vx = (b.vx - 1.5 * vn * nx) * 0.88; b.vy = (b.vy - 1.5 * vn * ny) * 0.88; b.rim = true; spawn("✨", rx, hy, 1, 12); onInteract?.("tap"); }
              b.x = rx + nx * rr; b.y = hy + ny * rr;
            }
          }
          if (b.x + b.r * 0.6 > hx + hw2 + 3 && b.x < hx + hw2 + 12 && b.y > hy - 36 && b.y < hy + 10 && b.vx > 0) { b.vx = -Math.abs(b.vx) * 0.45; b.rim = true; onInteract?.("tap"); }
          if (!b.scored && b.thrown && pyBall < hy && b.y >= hy && b.vy > 0 && Math.abs(b.x - hx) < hw2 - 5) {
            b.scored = true; b.scoredAt = now; b.streak++; b.made++; b.best = Math.max(b.best, b.streak);
            const swish = !b.rim, far = Math.abs(hx - b.sx) > W * 0.5;
            let pts = 2 + (swish ? 1 : 0) + (far ? 1 : 0) + Math.min(3, b.streak - 1); if (b.gold) pts *= 2;
            b.score += pts;
            b.pop = { txt: `+${pts}${swish ? " سووش!" : ""}${far ? " دور!" : ""}`, x: hx, y: hy - 24, t0: now };
            spawn("⭐", hx, hy + 10, 4, 30); spawn("💛", cx, baseY - 90 * sc, 2, 28); trigger("play"); hopUntil = now + 480; onInteract?.(swish ? "sport:swish" : "sport:goal");
          }
        }
        if (hit && Math.hypot(b.vx, b.vy) > 90) {
          trigger("play"); spawn("✨", b.x, b.y, 2, 18);
          if (Math.random() < 0.4) spawn("💛", cx, baseY - 90 * sc, 1, 28);
        }
        if (b.thrown) {                         // پایان شوت: توپ روی زمین ماند، یا گل و کمی صبر، یا خیلی طول کشید
          const rest = b.y >= H - b.r - 8 && Math.abs(b.vy) < 60;
          if (rest) { if (!b.restAt) b.restAt = now; } else b.restAt = 0;
          if ((b.restAt && now - b.restAt > 550) || (b.scored && now - b.scoredAt > 1500) || now - b.t0 > 7000) ballResolve(now);
        }
      }
      if (b.dragging && b.vy < -230) ballGuide(b.x, b.y, b.vx, b.vy);
      if (!b.over && b.y < -b.r) {   // توپ بالاتر از صفحه است: نشانگر کوچک بالای صفحه
        c.save(); c.globalAlpha = Math.max(0.35, 1 - (-b.y) / (H * 0.9)); c.fillStyle = "#fff"; c.font = "13px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("🏀", b.x, 9); c.restore();
      } else if (!b.over) {
        c.save();
        c.globalAlpha = 1; c.fillStyle = "#ffffff";
        c.translate(b.x, b.y); c.rotate(b.rot);
        c.font = `${b.r * 2}px sans-serif`; c.textAlign = "center"; c.textBaseline = "middle";
        c.fillText(b.gold ? "🌟" : "🏀", 0, 1);
        c.restore();
      }
      if (b.pop && now - b.pop.t0 < 1000) {
        const k = (now - b.pop.t0) / 1000; c.save(); c.globalAlpha = 1 - k; c.fillStyle = "#ffd76a"; c.font = "800 15px Vazirmatn,sans-serif"; c.textAlign = "center"; c.fillText(b.pop.txt, b.pop.x, b.pop.y - k * 30); c.restore();
      }
      if (b.banner && now < b.banner.until) {
        c.save(); c.globalAlpha = Math.min(1, (b.banner.until - now) / 400); c.fillStyle = "rgba(15,23,42,.78)"; c.beginPath(); c.roundRect(W / 2 - 120, H * 0.5 - 18, 240, 36, 18); c.fill();
        c.fillStyle = "#fff"; c.font = "700 13px Vazirmatn,sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(b.banner.txt, W / 2, H * 0.5); c.restore();
      }
      c.fillStyle = "rgba(0,0,0,.58)"; c.beginPath(); c.roundRect(88, 12, W - 100, 30, 15); c.fill();
      c.fillStyle = "#ffd76a"; c.font = "700 12px Vazirmatn,sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
      c.fillText(`🏀 ${b.score} · شوت ${Math.min(b.shot + 1, BALL_SHOTS)}/${BALL_SHOTS}` + (b.streak >= 2 ? ` · 🔥×${b.streak}` : "") + (b.shot === 0 && !b.thrown ? " · پرتاب کن!" : ""), 88 + (W - 100) / 2, 27);
      if (b.wind && !b.over) {
        const wl = Math.min(1, Math.abs(b.wind) / 70);
        c.fillStyle = "rgba(0,0,0,.45)"; c.beginPath(); c.roundRect(12, 48, 100, 22, 11); c.fill();
        c.fillStyle = "#bfe3ff"; c.font = "700 11px Vazirmatn,sans-serif"; c.fillText(`💨 ${b.wind > 0 ? "→" : "←"} ${"▮".repeat(1 + Math.round(wl * 3))}`, 62, 59);
      }
      drawExitBtn();
    }

    if (mini) {
      const m = mini;
      c.save(); c.globalAlpha = 1; c.fillStyle = "#fff"; c.textAlign = "center"; c.textBaseline = "middle";
      const bar = (txt) => {
        c.fillStyle = "rgba(0,0,0,.58)"; c.beginPath(); c.roundRect(88, 12, W - 100, 30, 15); c.fill();
        c.fillStyle = "#ffd76a"; c.font = "700 12px Vazirmatn,sans-serif"; c.fillText(txt, 88 + (W - 100) / 2, 27);
      };
      if (m.kind === "pen") {
        const f = m.fl;
        if (m.phase === "fly") {
          const k = Math.min(1, (now - f.t0) / f.dur);
          if (k >= 1) penFinishShot(now);
        }
        if (m.phase === "result" && now - m.resAt > 1500) {
          m.i++;
          if (m.i >= m.shots) { const cb = m.onDone, res = { score: m.score, goals: m.goals, shots: m.shots }; mini = null; cb?.(res); }
          else penReset();
        }
        if (mini) {
          if (m.phase === "aim" || m.phase === "fly") {
            let bx = m.sx, by = m.sy, bs = 1;
            if (m.phase === "fly") { const k = Math.min(1, (now - f.t0) / f.dur); bx = m.sx + (f.tx - m.sx) * k; by = m.sy + (f.ty - m.sy) * k - Math.sin(k * Math.PI) * 18; bs = 1 - 0.45 * k; }
            else if (m.drag) { const q = m.drag.h[m.drag.h.length - 1]; c.strokeStyle = "rgba(255,255,255,.55)"; c.setLineDash([4, 5]); c.lineWidth = 2; c.beginPath(); c.moveTo(m.sx, m.sy); c.lineTo(q.x, q.y); c.stroke(); c.setLineDash([]); }
            c.save(); c.translate(bx, by); c.rotate(m.phase === "fly" ? (now / 60) : 0); c.font = `${34 * bs}px sans-serif`; c.fillText("⚽", 0, 1); c.restore();
          }
          if (m.msg) { c.fillStyle = "rgba(15,23,42,.8)"; c.beginPath(); c.roundRect(W / 2 - 110, H * 0.42, 220, 34, 17); c.fill(); c.fillStyle = "#ffd76a"; c.font = "800 14px Vazirmatn,sans-serif"; c.fillText(m.msg, W / 2, H * 0.42 + 17); }
          bar(`⚽ پنالتی ${Math.min(m.i + 1, m.shots)}/${m.shots} · گل ${m.goals} · امتیاز ${m.score}` + (m.streak >= 2 ? ` · 🔥×${m.streak}` : "") + (m.i === 0 && m.phase === "aim" ? " · فلیک کن!" : ""));
        }
      } else if (m.kind === "jump") {
        const sp = Math.min(330, 170 + m.passed * 5), gy = H * 0.78;
        c.strokeStyle = "rgba(255,255,255,.35)"; c.lineWidth = 2; c.setLineDash([16, 22]); c.lineDashOffset = -(m.dist || 0); c.beginPath(); c.moveTo(0, gy + 8); c.lineTo(W, gy + 8); c.stroke(); c.setLineDash([]);
        c.font = "30px sans-serif";
        for (const o of m.obs) c.fillText(o.e, o.x, gy - 8);
        for (const q of m.coins) c.fillText("⭐", q.x, q.y);
        if (now < m.inv && Math.floor(now / 90) % 2 === 0) { c.fillStyle = "rgba(255,80,80,.18)"; c.fillRect(0, 0, W, H); }
        if (m.over && now - m.overAt > 1100) { const cb = m.onDone, r = { score: m.score }; mini = null; cb?.(r); }
        else bar(`🏃 پرش · امتیاز ${m.score} · ${"❤️".repeat(Math.max(0, m.lives))}` + (m.passed === 0 && !m.over ? " · بزن تا بپره!" : ""));
      } else if (m.kind === "memo") {
        const L = memoLayout();
                m.cards.forEach((cd, i) => {
          const x = L.gx + (i % 4) * L.cw + L.pad / 2, y = L.gy + Math.floor(i / 4) * L.cw + L.pad / 2, w = L.cw - L.pad;
          c.fillStyle = cd.done ? "rgba(120,220,140,.35)" : cd.open ? "#fff8e6" : "#5b6cff"; c.beginPath(); c.roundRect(x, y, w, w, 10); c.fill();
          c.font = `${w * 0.5}px sans-serif`; c.fillStyle = "#fff"; c.fillText(cd.open || cd.done ? cd.e : "❔", x + w / 2, y + w / 2 + 1);
        });
        if (m.over && now - m.overAt > 1200) { const cb = m.onDone, r = { score: memoScore(m) }; mini = null; cb?.(r); }
        else bar(`🧠 حافظه · جفت ${m.pairs}/6 · حرکت ${m.moves}/${MEMO_MAX}`);
      } else if (m.kind === "fish") {
        drawFishing(m, now);
        const bx = W * 0.76, wy = H * 0.64;
        if (m.phase === "wait" && now > m.biteAt) { m.phase = "bite"; m.t0 = now; spawn("❗", bx, wy - 26, 1, 10); onInteract?.("tap"); }
        if (m.phase === "bite" && now - m.t0 > 950) { m.phase = "result"; m.resAt = now; m.cast++; m.msg = "فرار کرد! 💨"; }
        if (m.phase === "result" && now - m.resAt > 1300) { if (m.cast >= m.casts) { const cb = m.onDone, r = { score: m.score }; mini = null; cb?.(r); } else { m.phase = "idle"; m.msg = null; } }
        if (mini) {
          if (m.msg) { c.fillStyle = "rgba(15,23,42,.8)"; c.beginPath(); c.roundRect(W / 2 - 80, 50, 160, 30, 15); c.fill(); c.fillStyle = "#ffd76a"; c.font = "800 14px Vazirmatn,sans-serif"; c.fillText(m.msg, W / 2, 65); }
          bar(`🎣 ماهیگیری · ${Math.min(m.cast + 1, m.casts)}/${m.casts} · امتیاز ${m.score}` + (m.phase === "idle" && m.cast === 0 ? " · بزن تا بندازی" : m.phase === "wait" ? " · صبر کن…" : m.phase === "bite" ? " · الان بزن!" : ""));
        }
      } else if (m.kind === "seek") {
        if (m.phase === "found" && now > m.next) {
          if (m.round >= m.rounds) { const cb = m.onDone, n = m.found; mini = null; cb?.(n); }
          else seekHide();
        }
        if (mini) {
          const sp = seekSpots();
          sp.forEach((s, i) => {
            if (m.phase === "found" && i === m.hide) return;
            drawSeekSpot(s.e, s.x, s.y, now / 1000, m.wrong[i] > now ? Math.sin(now / 30) * 5 : 0);
          });
          if (m.phase === "hidden" && now - m.t0 > 4000) {
            const s = sp[m.hide]; c.globalAlpha = 0.5 + 0.5 * Math.sin(now / 200); c.font = "16px sans-serif"; c.fillText("👀", s.x + 22, s.y - 24); c.globalAlpha = 1;
          }
          bar(`🙈 قایم‌باشک · دور ${m.round} از ${m.rounds} · پیدا کردی: ${m.found}`);
        }
      } else {
        const pot = cookSpot();
        c.fillStyle = "#64748b"; c.beginPath(); c.roundRect(pot.x - 36, pot.y - 20, 72, 9, 4); c.fill();
        c.fillStyle = "#475569"; c.beginPath(); c.roundRect(pot.x - 30, pot.y - 12, 60, 34, [3, 3, 16, 16]); c.fill();
        if (m.got.size && Math.random() < 0.06) spawn("💨", pot.x + (Math.random() - 0.5) * 20, pot.y - 26, 1, 10);
        for (let i = m.fly.length - 1; i >= 0; i--) {
          const f = m.fly[i], k = Math.min(1, (now - f.t0) / 450);
          if (k >= 1) { m.fly.splice(i, 1); m.got.add(f.e); spawn("✨", pot.x, pot.y - 10, 3, 18);
            if (m.got.size >= m.need.length && !m.done) { m.done = true; m.doneAt = now; trigger("eat:feast"); say("ممم، چه بویی! 🍲", 1800); } continue; }
          c.font = "30px sans-serif"; c.fillText(f.e, f.x0 + (pot.x - f.x0) * k, f.y0 + (pot.y - 14 - f.y0) * k - Math.sin(k * Math.PI) * 70);
        }
        if (m.done && now - m.doneAt > (m.fail ? 1100 : 1700)) { const cb = m.onDone, ok = !m.fail; mini = null; cb?.(ok); }
        if (mini) {
          c.font = "30px sans-serif";
          cookItems().forEach((it, i) => { if (m.got.has(it.e)) c.globalAlpha = 0.3; c.fillText(it.e, it.x + (m.wrong[i] > now ? Math.sin(now / 30) * 5 : 0), it.y); c.globalAlpha = 1; });
          bar("دستور: " + m.need.map((e) => (m.got.has(e) ? "✅" : e)).join("  ") + "   " + "❤️".repeat(Math.max(0, m.lives)));
        }
      }
      c.restore();
      if (mini) drawExitBtn();
    }

    if (st.sleeping) {
      if (Math.random() < 0.025) spawn("💤", cx + 38, baseY - 105 * sc, 1, 14);
      if (Math.random() < 0.018) spawn("⚡", cx - 34, baseY - 75 * sc, 1, 18);
    }
    if (st.mood === "ecstatic" && !st.sleeping && !bath && !ball && !game && Math.random() < 0.012) spawn("✨", cx + (Math.random() - 0.5) * 70, baseY - 70 * sc, 1, 20);
    if (!bath && st.hygiene < 25 && !st.sleeping && Math.random() < 0.03) spawn("💨", cx + (Math.random() - 0.5) * 60, baseY - 50 * sc, 1, 10);

    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i]; p.x += p.vx * dtSim; p.y += p.vy * dtSim; p.rot = (p.rot || 0) + (p.vrot || 0) * dtSim; p.life -= p.dec * dtSim;
      if (p.life <= 0) { parts.splice(i, 1); continue; }
      c.save(); c.globalAlpha = Math.max(0, Math.min(1, p.life * 1.25));
      if (!drawVecPart(p, t)) {
        const scP = p.life > 0.85 ? (1 - p.life) / 0.15 : 1;
        c.translate(p.x, p.y); c.scale(scP, scP); c.font = `${p.sz}px sans-serif`; c.textAlign = "center"; c.textBaseline = "middle";
        c.fillStyle = "#ffffff"; c.fillText(p.e, 0, 0);
      }
      c.restore();
    }

    if (toy) {
      c.fillStyle = "rgba(0,0,0,.28)"; c.beginPath(); c.ellipse(toy.x, H * 0.885, 9, 3, 0, 0, 6.283); c.fill();
      c.save(); c.translate(toy.x, H * 0.85); c.rotate(toy.x / 9);
      const tg = c.createRadialGradient(-3, -3, 1, 0, 0, 10); tg.addColorStop(0, "#ffb3c8"); tg.addColorStop(1, "#e0446f");
      c.fillStyle = tg; c.beginPath(); c.arc(0, 0, 9, 0, 6.283); c.fill();
      c.strokeStyle = "rgba(255,255,255,.7)"; c.lineWidth = 2; c.beginPath(); c.arc(0, 0, 5.5, 0.4, 2.4); c.stroke();
      c.restore();
    }
    if (st.season && !bath && !mini && OUTDOOR[roomKey()]) drawSeason(t);
    if (st.sick && !st.sleeping && !bath && !mini) {       // مریض: رنگ پریده + قطره‌ی عرق + یادآوری
      c.save(); c.globalAlpha = 0.2; c.fillStyle = "#7fcf7a"; c.beginPath(); c.ellipse(petGeo.cx, petGeo.bodyY, petGeo.bodyRx * 0.95, petGeo.bodyRy, 0, 0, 6.283); c.fill(); c.restore();
      if (Math.random() < 0.02) spawn("💧", petGeo.cx + petGeo.headR * 0.8, petGeo.headY - petGeo.headR * 0.4, 1, 14);
      if (now - sickSay > 22000) { sickSay = now; say(["حالم خوب نیست… 🤒", "یه حمام و غذا حالمو خوب می‌کنه 🥺", "سرم گیج میره 🤕"][Math.floor(Math.random() * 3)], 2800); }
    }
    if (st.occasion) {                                    // جشن مناسبت امروز
      const n = LOW_END ? 8 : 18, cols = ["#ffd76a", "#ff7a98", "#7ad7ff", "#9bf58a", "#c8a2ff"];
      for (let i = 0; i < n; i++) {
        const fx = (i * 53.7 + Math.sin(t * 0.8 + i) * 12 + W) % W, fy = ((t * 38 + i * 41) % (H + 20)) - 10;
        c.save(); c.translate(fx, fy); c.rotate(t * 2 + i); c.fillStyle = cols[i % 5]; c.fillRect(-3, -1.5, 6, 3); c.restore();
      }
    }
    if (ripples.length) {
      ripples = ripples.filter((r) => now - r.t0 < 700);
      for (const r of ripples) {
        const k = (now - r.t0) / 700;
        c.strokeStyle = `rgba(255,255,255,${0.55 * (1 - k)})`; c.lineWidth = 2; c.beginPath(); c.arc(r.x, r.y, 6 + k * 26, 0, 6.283); c.stroke();
      }
    }
    if (thought.e && now < thought.until && !game && !bath && !ball && !(bubble.text && now < bubble.until)) {
      const al = Math.min(1, (thought.until - now) / 300), bx = Math.min(W - 24, cx + 54 * sc), by3 = Math.max(26, baseY - 118 * sc);
      c.save(); c.globalAlpha = al; c.fillStyle = "rgba(255,255,255,.92)";
      c.beginPath(); c.arc(bx - 24, by3 + 24, 3, 0, 6.283); c.arc(bx - 15, by3 + 15, 4.6, 0, 6.283); c.fill();
      c.beginPath(); c.arc(bx, by3, 17, 0, 6.283); c.fill();
      c.font = "18px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = "#ffffff"; c.fillText(thought.e, bx, by3 + 1);
      c.restore();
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
      if (Math.random() < 0.055 && game.stars.length < 6) {
        const rr = Math.random(), k = rr < 0.1 ? "gold" : rr < 0.26 ? "meteor" : "star";
        game.stars.push({ x: 34 + Math.random() * (W - 68), y: -16, vy: (55 + Math.random() * 55) * (k === "gold" ? 1.35 : 1), k });
      }
      for (let i = game.stars.length - 1; i >= 0; i--) {
        const s = game.stars[i]; s.y += s.vy * 0.016;
        c.globalAlpha = 1; c.fillStyle = "#ffffff";
        c.font = (s.k === "gold" ? "32px" : "26px") + " sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(s.k === "gold" ? "🌟" : s.k === "meteor" ? "☄️" : "⭐", s.x, s.y);
        if (s.y > H + 20) game.stars.splice(i, 1);
      }
      const hud = `⭐ ${game.score}   ⏱ ${left.toFixed(1)}s` + (game.streak >= 3 ? `   🔥×${game.streak}` : ""), hw = game.streak >= 3 ? 190 : 134;
      c.fillStyle = "rgba(0,0,0,.55)"; c.beginPath(); c.roundRect(12, 12, hw, 30, 15); c.fill();
      c.fillStyle = "#ffd76a"; c.font = "700 13px Vazirmatn,sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
      c.fillText(hud, 12 + hw / 2, 27);
      if (left <= 0) { const scVal = game.score, cb = game.onDone; game = null; cb?.(scVal); }
    }
    if (sceneFx) {
      const k = (now - sceneFx.t0) / sceneFx.dur;
      if (k >= 1) { sceneFx = null; }
      else {
        const ease = 1 - Math.pow(1 - k, 3), al = (1 - ease) * 0.72;
        const rad = Math.hypot(W, H) * (0.18 + ease * 0.95);
        c.save(); c.globalAlpha = al;
        const g = c.createRadialGradient(W / 2, H / 2, rad * 0.35, W / 2, H / 2, rad);
        g.addColorStop(0, "transparent"); g.addColorStop(1, sceneFx.tint);
        c.fillStyle = g; c.fillRect(0, 0, W, H);
        c.restore();
      }
    }
  }

  raf = requestAnimationFrame(frame);
  return {
    update(next) {
      const woke = st.sleeping && next && next.sleeping === false;
      st = { ...st, ...next };
      if (st.occasion && !occShown) { occShown = true; setTimeout(() => { if (alive && !st.sleeping) say(`امروز ${st.occasion.title} ${st.occasion.emoji}`, 4200); }, 700); }
      if (next?.sleeping === true) { bath = null; ball = null; game = null; mini = null; }
      if (woke) { blink = 0; nextBlink = performance.now() / 1000 + 2.5; }
    },
    setEdit(on, onMove, onFlip) { decorEdit = on ? { onMove, onFlip, drag: null, moved: false, x0: 0, y0: 0 } : null; },
    trigger, say,
    busy() { return !!(game || ball || bath || mini); },
    // واکنش پت به کاری که شریک (یا خودش) انجام داده؛ who = اسم شریک
    react(kind, who, detail) {
      if (st.sleeping || game || ball || bath || mini) return;
      const nm = who || "";
      const L = {
        feed: [`${nm} بهم غذا داد 🥹`, "mp"], pet: [`${nm} نازم کرد 💖`, "pet"], play: [`${nm} باهام بازی کرد 🎾`, "play"],
        bath: [`${nm} حمومم کرد 🫧`, "bath"], game: [`${nm} باهام ستاره جمع کرد ⭐`, "poke"], claim: ["جایزه‌ی امروز رو گرفتید 🎁", "poke"],
        welcome: ["دلم برات تنگ شده بود! 🥹", "pet"],
      }[kind];
      if (!L) return;
      trigger(kind === "feed" && FOOD_FX.big[detail] ? "eat:" + detail : L[1] === "mp" ? "poke" : L[1]); say(L[0], 3400); hopUntil = performance.now() + 520;
      spawn(kind === "feed" ? "🍖" : "💗", W / 2 + posX, H * 0.4, 4, 40); onInteract?.("idle:hop");
    },
    startGame(onDone) { bath = null; ball = null; mini = null; game = { end: performance.now() + 15000, score: 0, streak: 0, stars: [], onDone }; },
    startBath(onDone) {
      game = null; ball = null; mini = null;
      const spc = STAGE_SPEC[st.stage] || STAGE_SPEC.grown;
      const sc0 = spc.sc * Math.min(W / 320, H / 250, 1.15);
      const dp = getDirtProfile(st.hygiene);
      bath = {
        tool: "soap", draggingTool: null, spraying: false, soaped: 0, suds: [],
        dirt: [...DIRT_SPOTS.slice(0, dp.count), ...DIRT_FACE.slice(0, dp.face).map((f) => ({ ...f, face: true }))].map((sp) => ({
          ux: sp.ux, uy: sp.uy, face: !!sp.face, r: sp.r * sc0, hp: dp.alpha / 0.76,
        })),
        drops: [], ptr: null, onDone,
      };
    },
    startBall(onDone) {
      game = null; bath = null; mini = null;
      ball = { x: 0, y: 0, vx: 0, vy: 0, r: 18, rot: 0, dragging: false, thrown: false, lastX: 0, lastY: 0, lastT: 0, shot: 0, score: 0, made: 0, streak: 0, best: 0, onDone };
      ballNewShot();
    },
    startPen(onDone) {
      game = null; bath = null; ball = null;
      mini = { kind: "pen", shots: 5, i: 0, goals: 0, score: 0, streak: 0, onDone };
      penReset();
    },
    startJump(onDone) {
      game = null; bath = null; ball = null;
      mini = { kind: "jump", lives: 3, score: 0, passed: 0, h: 0, vh: 0, obs: [], coins: [], next: performance.now() + 1400, inv: 0, last: 0, dist: 0, over: false, overAt: 0, onDone };
    },
    startMemo(onDone) {
      game = null; bath = null; ball = null;
      const em = MEMO_E.slice().sort(() => Math.random() - 0.5).slice(0, 6);
      mini = { kind: "memo", cards: em.concat(em).sort(() => Math.random() - 0.5).map((e) => ({ e, open: false, done: false })), first: -1, lock: 0, moves: 0, pairs: 0, over: false, overAt: 0, onDone };
    },
    startFish(onDone) {
      game = null; bath = null; ball = null;
      mini = { kind: "fish", phase: "idle", cast: 0, casts: 8, score: 0, biteAt: 0, t0: 0, resAt: 0, msg: null, onDone };
    },
    startSeek(onDone) {
      game = null; bath = null; ball = null;
      mini = { kind: "seek", rounds: 3, round: 0, found: 0, hide: -1, phase: "hidden", t0: 0, next: 0, wrong: {}, onDone };
      seekHide();
    },
    startCook(onDone) {
      game = null; bath = null; ball = null;
      const pool = FOODS.slice().sort(() => Math.random() - 0.5).slice(0, 6);
      mini = { kind: "cook", pool, need: pool.slice().sort(() => Math.random() - 0.5).slice(0, 3), got: new Set(), fly: [], lives: 3, wrong: {}, done: false, fail: false, doneAt: 0, onDone };
    },
    partnerTouch(nx = 0.5, ny = 0.5) {
      const px = Math.max(20, Math.min(W - 20, nx * W)), py = Math.max(20, Math.min(H - 20, ny * H));
      ripples.push({ x: px, y: py, t0: performance.now() });
      if (ripples.length > 5) ripples.shift();
      spawn("💗", px, py, 2, 24);
      if (!stillMotion()) { spSqY.kick(-0.9); spTilt.kick((nx < 0.5 ? 1 : -1) * 0.8); }
    },
    exitModes() { bath = null; ball = null; game = null; mini = null; },
    stop() { alive = false; cancelAnimationFrame(raf); ro.disconnect(); io?.disconnect(); },
  };
}
