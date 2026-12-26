// افکت‌های صوتی ساخته‌شده با WebAudio (بدون فایل صوتی). نیاز به تعامل کاربر دارد؛ با دکمه‌ی صدا قابل خاموش‌کردن است.
let ctx = null, master = null, pad = null, roomAmb = null, assets = {}, relaxEl = null;
export const setAssets = (a) => { assets = a || {}; };          // فایل‌های صوتی اختیاری static/audio/*.mp3
function file(name, vol = 0.7) {
  if (!assets[name]) return false;
  const a = new Audio(`static/audio/${name}.mp3`); a.volume = vol; a.play().catch(() => {}); return true;
}
let enabled = true;
try { enabled = localStorage.getItem("elysium_sfx") !== "0"; } catch {}

function ac() {
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    ctx = new C(); master = ctx.createGain(); master.gain.value = 0.55; master.connect(ctx.destination);
  }
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}
function tone(freq, t0, dur, { type = "sine", gain = 0.18, attack = 0.01, to = null } = {}) {
  const c = ac(); if (!c) return;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, c.currentTime + t0);
  if (to) o.frequency.exponentialRampToValueAtTime(to, c.currentTime + t0 + dur);
  g.gain.setValueAtTime(0.0001, c.currentTime + t0);
  g.gain.exponentialRampToValueAtTime(gain, c.currentTime + t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + t0 + dur);
  o.connect(g); g.connect(master); o.start(c.currentTime + t0); o.stop(c.currentTime + t0 + dur + 0.05);
}
function noise(dur, { freq = 1800, q = 0.8, gain = 0.12, sweepTo = null } = {}) {
  const c = ac(); if (!c) return;
  const buf = c.createBuffer(1, Math.floor(c.sampleRate * dur), c.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const s = c.createBufferSource(); s.buffer = buf;
  const f = c.createBiquadFilter(); f.type = "bandpass"; f.frequency.setValueAtTime(freq, c.currentTime); f.Q.value = q;
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, c.currentTime + dur);
  const g = c.createGain(); g.gain.value = gain;
  s.connect(f); f.connect(g); g.connect(master); s.start();
}
const play = (fn) => { if (enabled) { try { fn(); } catch { /* مرورگر بدون WebAudio */ } } };

export const sfx = {
  get enabled() { return enabled; },
  toggle() {
    enabled = !enabled;
    try { localStorage.setItem("elysium_sfx", enabled ? "1" : "0"); } catch {}
    if (!enabled) { this.ambient(false); this.roomAmbient(null); } else play(() => tone(660, 0, 0.25, { gain: 0.12 }));
    return enabled;
  },
  chime() { if (enabled && file("magic")) return; play(() => [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => { tone(f, i * 0.09, 1.4, { type: "triangle", gain: 0.12 }); tone(f * 2, i * 0.09, 0.9, { gain: 0.04 }); })); },
  pop() { play(() => tone(420, 0, 0.14, { gain: 0.14, to: 880 })); },
  tick() { play(() => tone(1400, 0, 0.05, { gain: 0.05 })); },
  page() { play(() => noise(0.22, { freq: 2200, q: 0.7, gain: 0.1, sweepTo: 700 })); },
  open() { play(() => noise(0.7, { freq: 300, q: 0.6, gain: 0.1, sweepTo: 2600 })); },
  key() { if (enabled && file("magic")) return; play(() => { [392, 523.25, 659.25, 783.99, 1046.5, 1568].forEach((f, i) => tone(f, i * 0.11, 1.8, { type: "triangle", gain: 0.13 })); tone(130.8, 0, 2.4, { gain: 0.1 }); }); },
  shrine() { if (enabled && file("shrine")) return; play(() => { tone(196, 0, 3, { gain: 0.16 }); tone(392.7, 0, 2.4, { gain: 0.07 }); tone(588, 0.02, 1.8, { gain: 0.04 }); }); },
  // صدای حالت‌های پت (خیلی ملایم؛ فقط بعد از اولین تعامل کاربر پخش می‌شود)
  petVoice(kind, species) {
    if (kind !== "purr" && !ctx) return;
    play(() => {
      if (kind === "yawn") tone(320, 0, 0.9, { gain: 0.05, to: 150 });
      else if (kind === "rumble") tone(72, 0, 0.7, { type: "triangle", gain: 0.1, to: 52 });
      else if (kind === "hop") tone(420, 0, 0.12, { gain: 0.07, to: 760 });
      else if (kind === "sigh") tone(260, 0, 0.8, { gain: 0.045, to: 190 });
      else if (kind === "hum") [523.25, 587.33, 659.25].forEach((f, i) => tone(f, i * 0.28, 0.4, { gain: 0.035 }));
      else if (kind === "purr") {                 // ۶ پروفایل صوتی لطیف و اختصاصی برای هر گونه (بدون ویبراتوی خشن)
        const V = {
          dog: () => {
            tone(390, 0, 0.08, { type: "triangle", gain: 0.16, attack: 0.012, to: 520 });
            tone(460, 0.07, 0.09, { type: "sine", gain: 0.14, attack: 0.01, to: 290 });
            tone(430, 0.21, 0.085, { type: "triangle", gain: 0.15, attack: 0.012, to: 560 });
            tone(490, 0.28, 0.095, { type: "sine", gain: 0.12, attack: 0.01, to: 310 });
          },
          cat: () => {
            const k = Math.random() < 0.5;
            tone(k ? 540 : 610, 0, 0.16, { type: "sine", gain: 0.16, attack: 0.025, to: k ? 740 : 810 });
            tone(k ? 740 : 810, 0.14, 0.24, { type: "sine", gain: 0.14, attack: 0.015, to: k ? 510 : 570 });
            tone(k ? 1080 : 1220, 0.08, 0.18, { type: "triangle", gain: 0.04, attack: 0.02, to: k ? 940 : 1060 });
          },
          rabbit: () => {
            tone(1120, 0, 0.06, { type: "sine", gain: 0.12, attack: 0.01, to: 1380 });
            tone(1260, 0.095, 0.065, { type: "sine", gain: 0.11, attack: 0.01, to: 1520 });
          },
          bird: () => {
            [0, 0.11, 0.23].forEach((d, i) => tone(1720 + i * 210, d, 0.08, { type: "sine", gain: 0.11, attack: 0.01, to: 2180 + i * 180 }));
          },
          fox: () => {
            tone(580, 0, 0.095, { type: "sine", gain: 0.15, attack: 0.012, to: 920 });
            tone(740, 0.13, 0.15, { type: "sine", gain: 0.13, attack: 0.015, to: 620 });
          },
          panda: () => {
            tone(349.23, 0, 0.22, { type: "sine", gain: 0.18, attack: 0.035, to: 392.0 });
            tone(440.0, 0.19, 0.28, { type: "sine", gain: 0.16, attack: 0.035, to: 466.16 });
          },
        };
        (V[species] || V.cat)();
      }
    });
  },
  // صدای بازی‌ها (گل، سووش، مهار، تیر دروازه، سکه)؛ مثل petVoice فقط بعد از اولین تعامل
  sport(kind) {
    if (!ctx) return;
    play(() => {
      if (kind === "goal") { [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, i * 0.09, 0.35, { type: "triangle", gain: 0.1 })); tone(130.8, 0, 0.5, { gain: 0.08 }); }
      else if (kind === "swish") { tone(1200, 0, 0.25, { gain: 0.05, to: 500 }); [880, 1174.7].forEach((f, i) => tone(f, 0.12 + i * 0.09, 0.3, { type: "triangle", gain: 0.09 })); }
      else if (kind === "save") { tone(150, 0, 0.18, { type: "triangle", gain: 0.12, to: 90 }); tone(300, 0.03, 0.1, { gain: 0.05 }); }
      else if (kind === "post") { tone(1568, 0, 0.5, { gain: 0.07 }); tone(2093, 0, 0.35, { gain: 0.04 }); }
      else if (kind === "coin") { tone(988, 0, 0.1, { type: "square", gain: 0.04 }); tone(1319, 0.08, 0.2, { type: "square", gain: 0.04 }); }
    });
  },
  success() { play(() => [659.25, 880, 1174.7].forEach((f, i) => tone(f, i * 0.12, 0.6, { type: "triangle", gain: 0.12 }))); },
  ambient(on) {                                  // پدِ گرم و آرام برای خواندن نامه (یا relax.mp3 اگر گذاشته باشی)
    if (assets.relax) {
      if (on && enabled && !relaxEl) { relaxEl = new Audio("static/audio/relax.mp3"); relaxEl.loop = true; relaxEl.volume = 0.3; relaxEl.play().catch(() => {}); }
      if (!on && relaxEl) { const r = relaxEl; relaxEl = null; let v = r.volume; const f = setInterval(() => { v -= 0.03; if (v <= 0) { clearInterval(f); r.pause(); } else r.volume = v; }, 60); }
      return;
    }
    const c = on && enabled ? ac() : ctx;
    if (!c) return;
    if (!on) { if (pad) { const p = pad; pad = null; p.g.gain.cancelScheduledValues(c.currentTime); p.g.gain.linearRampToValueAtTime(0.0001, c.currentTime + 1.2); setTimeout(() => p.os.forEach((o) => o.stop()), 1400); } return; }
    if (pad) return;
    const g = c.createGain(); g.gain.value = 0.0001; g.gain.linearRampToValueAtTime(0.045, c.currentTime + 2);
    const f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 520; f.connect(g); g.connect(master);
    const os = [110, 164.81, 220.5].map((fr, i) => { const o = c.createOscillator(); o.type = i === 2 ? "sine" : "sawtooth"; o.frequency.value = fr; o.detune.value = (i - 1) * 7; o.connect(f); o.start(); return o; });
    const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 0.12; lg.gain.value = 180; lfo.connect(lg); lg.connect(f.frequency); lfo.start(); os.push(lfo);
    pad = { g, os };
  },
  // اتمسفر صوتی ملایم مخصوص هر اتاق پت (شومینه، موج دریا، کهکشان، باران، شب آرام)
  roomAmbient(mode) {
    const stopCur = () => {
      if (!roomAmb) return;
      const cur = roomAmb; roomAmb = null;
      if (cur.tmr) clearInterval(cur.tmr);
      try {
        const now = ctx.currentTime;
        cur.g.gain.cancelScheduledValues(now);
        cur.g.gain.linearRampToValueAtTime(0.0001, now + 0.6);
        setTimeout(() => cur.nodes.forEach((n) => { try { n.stop?.(); n.disconnect?.(); } catch {} }), 700);
      } catch {}
    };
    if (!mode || !enabled) { stopCur(); return; }
    if (roomAmb && roomAmb.mode === mode) return;
    stopCur();
    const c = ac(); if (!c) return;
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, c.currentTime); g.connect(master);
    const nodes = []; let tmr = 0;
    const mkNoise = (sec = 2) => {
      const buf = c.createBuffer(1, Math.floor(c.sampleRate * sec), c.sampleRate), d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < d.length; i++) { last = (last + 0.04 * (Math.random() * 2 - 1)) / 1.04; d[i] = last * 3.2; }
      const s = c.createBufferSource(); s.buffer = buf; s.loop = true; return s;
    };
    if (mode === "fire") {
      const n = mkNoise(2.5), f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 340;
      n.connect(f); f.connect(g); n.start(); nodes.push(n, f);
      g.gain.linearRampToValueAtTime(0.11, c.currentTime + 1.2);
      tmr = setInterval(() => { if (enabled && !document.hidden && Math.random() < 0.65) noise(0.045, { freq: 2400 + Math.random() * 1800, q: 2.2, gain: 0.028 }); }, 420);
    } else if (mode === "beach") {
      const n = mkNoise(3), f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 520;
      const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 0.14; lg.gain.value = 260;
      lfo.connect(lg); lg.connect(f.frequency); n.connect(f); f.connect(g); n.start(); lfo.start(); nodes.push(n, f, lfo, lg);
      g.gain.linearRampToValueAtTime(0.09, c.currentTime + 1.4);
    } else if (mode === "space") {
      const f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 420; f.connect(g); nodes.push(f);
      [98, 146.83, 196].forEach((fr, i) => {
        const o = c.createOscillator(); o.type = i === 1 ? "triangle" : "sine"; o.frequency.value = fr; o.detune.value = (i - 1) * 5;
        o.connect(f); o.start(); nodes.push(o);
      });
      g.gain.linearRampToValueAtTime(0.036, c.currentTime + 1.6);
    } else if (mode === "rain") {
      const n = mkNoise(2), f = c.createBiquadFilter(); f.type = "bandpass"; f.frequency.value = 1150; f.Q.value = 0.5;
      n.connect(f); f.connect(g); n.start(); nodes.push(n, f);
      g.gain.linearRampToValueAtTime(0.075, c.currentTime + 1.2);
    } else {
      const n = mkNoise(3), f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 280;
      n.connect(f); f.connect(g); n.start(); nodes.push(n, f);
      g.gain.linearRampToValueAtTime(0.055, c.currentTime + 1.4);
    }
    roomAmb = { mode, g, nodes, tmr };
  },
};
export function vibrate(p) { try { navigator.vibrate?.(p); } catch {} }
