/* Hero: one planet, a delicate translucent white spiral orbit. Decorative; state from html[data-presence]. */
window.Slide = function (root, opts) {
  opts = opts || {};
  const LB = opts.labels || ["ا", "س"],
    CL = opts.colors || ["249,123,34", "168,201,154"];
  const q = (c) => {
    const e = document.createElement("canvas");
    e.style.cssText =
      "position:absolute;inset:0;width:100%;height:100%;pointer-events:none";
    e.className = c;
    root.appendChild(e);
    return e;
  };
  const cb = q("sb"),
    cf = q("sf");
  cb.style.zIndex = 1;
  cf.style.zIndex = 3;
  const xb = cb.getContext("2d"),
    xf = cf.getContext("2d");
  const rb = document.createElement("canvas"),
    rf = document.createElement("canvas");
  let W,
    Hh,
    m,
    cx,
    cy,
    R,
    r,
    drop,
    P,
    T = 6.2832 * 2.6,
    tilt = -0.2,
    D = Math.min(2, devicePixelRatio || 1);
  let st = document.documentElement.dataset.presence || "offline",
    raf = 0,
    visible = true;

  const motes = Array.from({ length: 28 }, (_, i) => ({
    t: ((i + 0.5) / 28) * T,
    off: Math.sin(i * 12.7) * 0.5 * 8,
    sp: 0.04 + (i % 5) * 0.012,
    ph: i * 1.9,
    rad: 0.65 + (i % 3) * 0.45,
  }));

  function layout() {
    W = root.clientWidth;
    Hh = root.clientHeight;
    if (!W || !Hh) return;
    m = W < 560;
    [cb, cf, rb, rf].forEach((c) => {
      c.width = W * D;
      c.height = Hh * D;
    });
    cx = W / 2;
    cy = Hh * 0.5;
    R = Math.min(W * (m ? 0.41 : 0.32), Hh * 1.25);
    r = R * (m ? 0.22 : 0.2);
    drop = Hh * (m ? 0.36 : 0.4);
    P = (t) => {
      const x0 = R * Math.cos(t),
        y0 = r * Math.sin(t) + (t / T - 0.5) * drop;
      return {
        x: cx + x0 * Math.cos(tilt) - y0 * Math.sin(tilt),
        y: cy + x0 * Math.sin(tilt) + y0 * Math.cos(tilt),
        f: Math.sin(t) > 0,
        s: 0.82 + 0.24 * Math.sin(t),
      };
    };

    const a = rb.getContext("2d"),
      b = rf.getContext("2d");
    [a, b].forEach((x) => {
      x.setTransform(D, 0, 0, D, 0, 0);
      x.clearRect(0, 0, W, Hh);
      x.lineCap = "round";
    });

    const step = 0.025;
    for (let t0 = 0; t0 < T; t0 += step) {
      const p = P(t0),
        q2 = P(Math.min(T, t0 + step * 1.15));
      const edge = Math.min(1, t0 / 0.55, (T - t0) / 0.55);
      const x = p.f ? b : a,
        f = p.f;

      x.strokeStyle = `rgba(255,255,255,${(f ? 0.055 : 0.02) * edge})`;
      x.lineWidth = (f ? 5.2 : 3.2) * p.s * (m ? 0.85 : 1);
      x.beginPath();
      x.moveTo(p.x, p.y);
      x.lineTo(q2.x, q2.y);
      x.stroke();

      x.strokeStyle = `rgba(255,255,255,${(f ? 0.34 : 0.11) * edge})`;
      x.lineWidth = (f ? 1.15 : 0.72) * p.s;
      x.beginPath();
      x.moveTo(p.x, p.y);
      x.lineTo(q2.x, q2.y);
      x.stroke();
    }
    draw(performance.now());
  }

  const orb = (x, xx, yy, rad, c, l, al) => {
    let g = x.createRadialGradient(xx, yy, 0, xx, yy, rad * 3.4);
    g.addColorStop(0, `rgba(${c},${0.42 * al})`);
    g.addColorStop(0.45, `rgba(255,255,255,${0.12 * al})`);
    g.addColorStop(1, `rgba(${c},0)`);
    x.fillStyle = g;
    x.beginPath();
    x.arc(xx, yy, rad * 3.4, 0, 6.3);
    x.fill();

    g = x.createRadialGradient(
      xx - rad * 0.3,
      yy - rad * 0.35,
      0.8,
      xx,
      yy,
      rad,
    );
    g.addColorStop(0, `rgba(255,255,255,${al})`);
    g.addColorStop(0.42, `rgba(${c},${al})`);
    g.addColorStop(1, `rgba(${c.split(",").map((v) => (v * 0.52) | 0)},${al})`);
    x.fillStyle = g;
    x.beginPath();
    x.arc(xx, yy, rad, 0, 6.3);
    x.fill();

    x.strokeStyle = `rgba(255,255,255,${0.55 * al})`;
    x.lineWidth = 0.8;
    x.beginPath();
    x.arc(xx, yy, rad, 0, 6.3);
    x.stroke();

    x.fillStyle = `rgba(20,10,4,${al})`;
    x.font = `700 ${rad * 1.02}px Vazirmatn,sans-serif`;
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.fillText(l, xx, yy + rad * 0.06);
  };

  function draw(now) {
    if (!W) return;
    const sec = ELY.still ? 0 : now / 1000;
    [xb, xf].forEach((x, i) => {
      x.setTransform(1, 0, 0, 1, 0, 0);
      x.clearRect(0, 0, x.canvas.width, x.canvas.height);
      x.drawImage(i ? rf : rb, 0, 0);
      x.setTransform(D, 0, 0, D, 0, 0);
    });

    for (const mt of motes) {
      const t = (mt.t + sec * mt.sp) % T;
      const edge = Math.min(1, t / 0.5, (T - t) / 0.5);
      const p = P(t),
        x = p.f ? xf : xb;
      const tw = 0.35 + 0.65 * Math.abs(Math.sin(sec * 1.4 + mt.ph));
      x.fillStyle = `rgba(255,255,255,${(p.f ? 0.42 : 0.16) * tw * edge})`;
      x.beginPath();
      x.arc(p.x, p.y + mt.off * 0.4, mt.rad * p.s, 0, 6.3);
      x.fill();
    }

    const together = st === "together",
      base = ((sec * 0.45) % (T + 1.2)) - 0.6;
    const tA = ELY.still ? T * 0.46 : base;
    const rd = [{ t: tA, c: CL[0], l: LB[0] }];
    if (together) rd.push({ t: tA - 0.48, c: CL[1], l: LB[1] });

    rd.forEach((o) => {
      const t = o.t;
      if (t < 0 || t > T) return;
      const al = Math.min(1, t / 0.4, (T - t) / 0.4),
        p = P(t),
        x = p.f ? xf : xb;
      for (let k = 1; k < 20; k++) {
        const tt = t - k * 0.036;
        if (tt < 0) break;
        const q2 = P(tt),
          xx = q2.f ? xf : xb,
          fade = 1 - k / 20;
        xx.fillStyle = `rgba(255,255,255,${fade * 0.28 * al})`;
        xx.beginPath();
        xx.arc(q2.x, q2.y, 2.6 * fade * q2.s, 0, 6.3);
        xx.fill();
      }
      orb(x, p.x, p.y, (m ? 8 : 10) * p.s, o.c, o.l, al);
    });

    if (
      together &&
      rd.length === 2 &&
      rd[0].t > 0 &&
      rd[1].t > 0 &&
      rd[0].t < T &&
      rd[1].t < T
    ) {
      const a = P(rd[0].t),
        b = P(rd[1].t),
        mx = (a.x + b.x) / 2,
        my = (a.y + b.y) / 2 + (m ? 10 : 16);
      const x = a.f || b.f ? xf : xb;
      const g = x.createLinearGradient(a.x, a.y, b.x, b.y);
      g.addColorStop(0, `rgba(${CL[0]},0.85)`);
      g.addColorStop(0.5, "rgba(255,255,255,0.9)");
      g.addColorStop(1, `rgba(${CL[1]},0.85)`);
      x.strokeStyle = g;
      x.lineWidth = 1.6;
      x.shadowColor = "rgba(255,255,255,0.8)";
      x.shadowBlur = 10;
      x.beginPath();
      x.moveTo(a.x, a.y);
      x.quadraticCurveTo(mx, my, b.x, b.y);
      x.stroke();
      x.shadowBlur = 0;
      const pl = 1 + 0.14 * Math.sin(sec * 5);
      x.fillStyle = "#ff8a9b";
      x.font = `${(m ? 12 : 15) * pl}px sans-serif`;
      x.textAlign = "center";
      x.textBaseline = "middle";
      x.fillText("♥", mx, my - (m ? 6 : 9));
    } else if (!together) {
      const p = P(0.24),
        x = p.f ? xf : xb,
        ph = (sec * 0.55) % 1;
      orb(
        x,
        p.x,
        p.y,
        (m ? 7 : 8.5) * p.s,
        CL[1],
        LB[1],
        0.38 + 0.1 * Math.sin(sec * 2),
      );
      x.strokeStyle = `rgba(255,255,255,${0.22 * (1 - ph)})`;
      x.lineWidth = 1;
      x.beginPath();
      x.arc(p.x, p.y, 10 + ph * 24, 0, 6.3);
      x.stroke();
    }
  }

  function loop(now) {
    raf = 0;
    draw(now);
    if (!ELY.still && visible && !document.hidden)
      raf = requestAnimationFrame(loop);
  }
  const kick = () => {
    if (!raf) raf = requestAnimationFrame(loop);
  };
  const ro = new ResizeObserver(() => {
    layout();
    kick();
  });
  ro.observe(root);
  const io = new IntersectionObserver((e) => {
    visible = e[0].isIntersecting;
    if (visible) kick();
  });
  io.observe(root);
  document.addEventListener("visibilitychange", kick);
  document.addEventListener("ely:motion", kick);
  root.setState = (s) => {
    st = s;
    draw(performance.now());
    kick();
  };
  const onP = (e) => root.setState(e.detail);
  document.addEventListener("ely:presence", onP);
  root.stop = () => {
    ro.disconnect();
    io.disconnect();
    cancelAnimationFrame(raf);
    raf = 0;
    visible = false;
    document.removeEventListener("visibilitychange", kick);
    document.removeEventListener("ely:motion", kick);
    document.removeEventListener("ely:presence", onP);
  };
  layout();
  kick();
  return root;
};
