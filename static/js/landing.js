// صفحه‌ی معرفی (لندینگ): برای بازدیدکننده‌ی بدون حساب. قهرمان صفحه (طرح v7): سحابی نقاشی‌شده، سیاره‌ی حلقه‌دار، و دو نفر روی تپه.
import { h, icon } from "./ui.js";
import { t, lang, setLang } from "./i18n.js";

const NS = "http://www.w3.org/2000/svg";
const svg = (html, cls, vb = "0 0 100 100") => { const s = document.createElementNS(NS, "svg"); s.setAttribute("viewBox", vb); s.setAttribute("class", cls || ""); s.setAttribute("aria-hidden", "true"); s.innerHTML = html; return s; };
let stop = null;
export const stopLanding = () => { stop?.(); stop = null; };

function skyCanvas(cv) {
  const c = cv.getContext("2d"), reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let Wd, Ht, stars = [], raf = 0;
  const fit = () => { const d = Math.min(2, devicePixelRatio || 1); Wd = cv.clientWidth; Ht = cv.clientHeight; cv.width = Wd * d; cv.height = Ht * d; c.setTransform(d, 0, 0, d, 0, 0);
    stars = Array.from({ length: Math.round(Wd * Ht / 5500) }, (_, i) => ({ x: Math.random() * Wd, y: Math.random() * Ht, r: Math.random() * 1.4 + .3, p: Math.random() * 6.28, hot: i % 23 === 0 })); };
  const frame = (now) => {
    c.clearRect(0, 0, Wd, Ht);
    const hot = stars.filter((s) => s.hot).sort((a, b) => a.x - b.x); c.strokeStyle = "rgba(254,232,176,.22)"; c.lineWidth = 1; c.beginPath(); hot.forEach((s, i) => { const q = hot[i - 1]; if (q && Math.hypot(s.x - q.x, s.y - q.y) < 280) { c.moveTo(q.x, q.y); c.lineTo(s.x, s.y); } }); c.stroke();
    for (const s of stars) { const a = reduce ? .8 : .45 + .55 * Math.sin(now / 900 + s.p) ** 2; c.fillStyle = s.hot ? `rgba(249,123,34,${a})` : `rgba(254,232,176,${a * .8})`; c.beginPath(); c.arc(s.x, s.y, s.hot ? s.r + 1.6 : s.r, 0, 6.283); c.fill(); }
    if (!reduce) raf = requestAnimationFrame(frame);
  };
  fit(); const ro = new ResizeObserver(() => { fit(); if (reduce) frame(0); }); ro.observe(cv); raf = requestAnimationFrame(frame);
  return () => { cancelAnimationFrame(raf); ro.disconnect(); };
}

/* ---- تصویرهای بزرگ فصل‌ها (SVG سبک، رنگ از متغیرهای تم) ---- */
const VIS = {
  letters: () => svg('<defs><radialGradient id="lg1" cx="50%" cy="45%" r="60%"><stop offset="0" stop-color="var(--accent)" stop-opacity=".28"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></radialGradient></defs><rect width="400" height="300" fill="url(#lg1)"/><g transform="rotate(-4 200 150)"><rect x="70" y="70" width="260" height="170" rx="12" fill="#e9cf9c"/><path d="M72 76l128 92 128-92" fill="none" stroke="#a87a3e" stroke-width="2.5"/><path d="M72 238l92-82M328 238l-92-82" fill="none" stroke="#a87a3e" stroke-width="2" opacity=".6"/></g><circle cx="200" cy="168" r="26" fill="#a3262c"/><circle cx="200" cy="168" r="26" fill="none" stroke="#ff8f8a" stroke-opacity=".5" stroke-width="2"/><path d="M200 178s-12-8-12-15a6.5 6.5 0 0112-3.4 6.5 6.5 0 0112 3.4c0 7-12 15-12 15z" fill="#ffd0d0"/><g transform="translate(312 66)"><circle r="30" fill="#0f0b08" stroke="var(--accent)" stroke-width="3"/><path d="M0 -17v17l11 7" fill="none" stroke="var(--cream,#FEE8B0)" stroke-width="3" stroke-linecap="round"/></g>', "ld-v", "0 0 400 300"),
  pigeon: () => svg('<defs><radialGradient id="pg1" cx="50%" cy="50%" r="60%"><stop offset="0" stop-color="var(--leaf)" stop-opacity=".16"/><stop offset="1" stop-color="var(--leaf)" stop-opacity="0"/></radialGradient></defs><rect width="400" height="300" fill="url(#pg1)"/><g fill="rgba(254,232,176,.18)">' + Array.from({ length: 150 }, (_, k) => { const x = 40 + (k * 53) % 330, y = 60 + (k * 37) % 190; return (Math.sin(x / 38) + Math.cos(y / 31)) > .35 ? `<circle cx="${x}" cy="${y}" r="2.4"/>` : ""; }).join("") + '</g><path d="M82 214Q210 20 330 112" fill="none" stroke="var(--accent)" stroke-width="2.6" stroke-dasharray="3 7" stroke-linecap="round"/><circle cx="82" cy="214" r="9" fill="var(--accent)"/><circle cx="330" cy="112" r="9" fill="var(--leaf)"/><g transform="translate(196 70) rotate(18)"><path d="M-16 6q12-22 32-14-8 4-10 10 10-2 16 4-12 6-22 2-6 2-16-2z" fill="#FEE8B0"/></g>', "ld-v", "0 0 400 300"),
  sky: () => svg('<rect width="400" height="300" fill="#0b0a14" opacity=".55"/>' + Array.from({ length: 70 }, (_, k) => `<circle cx="${(k * 97) % 400}" cy="${(k * 61) % 300}" r="${(k % 4) * .4 + .6}" fill="#FEE8B0" opacity="${.3 + (k % 5) * .12}"/>`).join("") + '<g stroke="rgba(254,232,176,.55)" stroke-width="1.6" fill="none"><path d="M60 230L130 160 190 190 250 90 335 120"/><path d="M190 190L215 250"/></g><g fill="#FEE8B0"><circle cx="60" cy="230" r="5"/><circle cx="130" cy="160" r="6"/><circle cx="190" cy="190" r="4.5"/><circle cx="250" cy="90" r="7"/><circle cx="335" cy="120" r="5"/><circle cx="215" cy="250" r="4"/></g><circle cx="250" cy="90" r="22" fill="var(--accent)" opacity=".25"/>', "ld-v", "0 0 400 300"),
  vault: () => svg('<defs><radialGradient id="vg1" cx="50%" cy="50%" r="55%"><stop offset="0" stop-color="var(--accent)" stop-opacity=".22"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></radialGradient></defs><rect width="400" height="300" fill="url(#vg1)"/><circle cx="200" cy="150" r="108" fill="rgba(254,232,176,.05)" stroke="rgba(254,232,176,.35)" stroke-width="3"/><circle cx="200" cy="150" r="82" fill="none" stroke="var(--accent)" stroke-width="5" stroke-dasharray="2 9" stroke-linecap="round"/><circle cx="200" cy="150" r="52" fill="#120d09" stroke="rgba(254,232,176,.4)" stroke-width="2"/><circle cx="200" cy="140" r="10" fill="var(--accent)"/><path d="M196 148h8l4 26h-16z" fill="var(--accent)"/>', "ld-v", "0 0 400 300"),
  time: () => svg('<path d="M30 190C100 90 160 250 230 150S340 90 372 120" fill="none" stroke="rgba(254,232,176,.35)" stroke-width="3"/><g fill="var(--accent)"><circle cx="48" cy="170" r="9"/><circle cx="150" cy="190" r="7"/><circle cx="262" cy="130" r="8"/></g><circle cx="372" cy="120" r="9" fill="none" stroke="var(--leaf)" stroke-width="3" stroke-dasharray="3 4"/><g fill="rgba(254,232,176,.8)" font-size="14"><rect x="26" y="204" width="46" height="8" rx="4" opacity=".5"/><rect x="128" y="108" width="46" height="8" rx="4" opacity=".5"/><rect x="238" y="152" width="46" height="8" rx="4" opacity=".5"/></g><g transform="translate(262 80)"><path d="M0 0c-14 0-22 10-22 22 0 16 22 34 22 34s22-18 22-34C22 10 14 0 0 0z" fill="var(--accent)"/><circle cy="20" r="8" fill="#120d09"/></g>', "ld-v", "0 0 400 300"),
  missions: () => svg('<circle cx="200" cy="132" r="80" fill="none" stroke="rgba(254,232,176,.12)" stroke-width="14"/><circle cx="200" cy="132" r="80" fill="none" stroke="var(--accent)" stroke-width="14" stroke-linecap="round" stroke-dasharray="302 503" transform="rotate(-90 200 132)"/><g fill="#FEE8B0" text-anchor="middle"><text x="200" y="146" font-size="40" font-weight="700">۳/۵</text></g><g>' + [0, 1, 2, 3, 4].map((k) => `<circle cx="${116 + k * 42}" cy="246" r="10" fill="${k < 3 ? "var(--accent)" : "none"}" stroke="var(--accent)" stroke-width="2.5"/>`).join("") + '</g>', "ld-v", "0 0 400 300"),
};

const revealOnScroll = (root) => {
  const els = [...root.querySelectorAll(".ld-rv")];
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) { els.forEach((e) => e.classList.add("in")); return () => {}; }
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: .12 });
  els.forEach((e) => io.observe(e)); return () => io.disconnect();
};

const growGrass = (el) => {                                          // باید بعد از افزودن به DOM صدا زده شود (getTotalLength)
  const g = el.querySelector(".ld-blades"), p = el.querySelector("path:nth-of-type(2)"), L = p.getTotalLength ? p.getTotalLength() : 0;
  for (let i = 0; L && i < 70; i++) { const pt = p.getPointAtLength((i * 37.7 % 100) / 100 * L), l = document.createElementNS(NS, "line"); l.setAttribute("x1", pt.x); l.setAttribute("y1", pt.y + 2); l.setAttribute("x2", pt.x + ((i * 3) % 6 - 3)); l.setAttribute("y2", pt.y - (8 + (i * 7 % 16))); l.style.setProperty("--d", (i % 9) * .35 + "s"); g.append(l); }
};
/* تپه‌ی پایین صفحه با دو نفر؛ تیغه‌های علف فقط یک‌بار ساخته می‌شوند و با کاهش حرکت نمی‌لرزند */
const hill = () => {
  const el = svg('<defs><linearGradient id="ldrim" x1="0" x2="1"><stop offset="0" stop-color="#ff9a3c" stop-opacity="0"/><stop offset=".45" stop-color="#ffb347" stop-opacity=".8"/><stop offset="1" stop-color="#ffd76a"/></linearGradient><linearGradient id="ldhf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0a0704"/><stop offset="1" stop-color="#020201"/></linearGradient></defs><path d="M560 380C640 300 760 268 900 246C1040 224 1200 206 1440 168L1440 380Z" fill="url(#ldhf)"/><path d="M560 380C640 300 760 268 900 246C1040 224 1200 206 1440 168" fill="none" stroke="url(#ldrim)" stroke-width="2.4"/><g class="ld-blades"></g><g transform="translate(1060 214)" fill="#020201"><circle cx="-17" cy="-66" r="11.5"/><circle cx="12" cy="-64" r="11.5"/><path d="M-34 2Q-38 -32 -24 -50Q-16 -55 -8 -50Q2 -32 6 2Z"/><path d="M-4 2Q-2 -34 6 -50Q14 -55 24 -49Q36 -30 36 2Z"/><path d="M-36 2L40 2L44 10L-38 10Z"/></g>', "ld-hill", "0 0 1440 360");
  el.setAttribute("preserveAspectRatio", "xMaxYMax slice");
  return el;
};

export function renderLanding(root, { onEnter }) {
  stopLanding();
  const fa = lang() === "fa";
  const nebEl = h("div", { class: "ld-neb", "aria-hidden": "true" }), starCv = h("canvas", { class: "ld-stars", "aria-hidden": "true" }), bigP = h("div", { class: "ld-pbig" }), smallP = h("div", { class: "ld-psm" });
  const skyCv = h("canvas", { class: "ld-skycv", "aria-hidden": "true" });
  const cta = (mode, cls = "") => h("button", { class: "btn ld-btn " + cls, onclick: () => onEnter(mode) }, mode === "register" ? t("ld_cta") : t("login"));
  const go = (id) => document.getElementById(id)?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
  const navBtn = (id, key) => h("button", { class: "ld-nav", type: "button", onclick: () => go(id) }, t(key));
  const chapter = (n, kind, rev) => h("article", { class: "ld-ch ld-rv" + (rev ? " rev" : "") },
    h("div", { class: "ld-ch-t" }, h("span", { class: "ld-eyebrow" }, h("i", null, String(n).padStart(2, "0")), t(`ld2_c${n}e`)), h("h3", null, t(`ld2_c${n}h`)), h("p", null, t(`ld2_c${n}p`)),
      h("ul", { class: "ld-pts" }, ["a", "b", "c"].map((k) => h("li", null, t(`ld2_c${n}${k}`))))),
    h("div", { class: "ld-vis", "aria-hidden": "true" }, VIS[kind]()));
  const day = (n) => h("li", { class: "ld-day-i ld-rv" }, h("time", null, t(`ld2_d${n}t`)), h("div", null, h("h3", null, t(`ld2_d${n}h`)), h("p", null, t(`ld2_d${n}p`))));
  const step = (n) => h("li", { class: "ld-step ld-rv" }, h("i", null, fa ? ["۱", "۲", "۳"][n - 1] : String(n)), h("h3", null, t(`ld2_s${n}h`)), h("p", null, t(`ld2_s${n}p`)));
  const msg = (who, text) => h("div", { class: "ld-msg " + who }, text);
  const fact = (a, b) => h("div", { class: "ld-fact ld-rv" }, h("h3", null, a), h("p", null, b));
  const faq = (n) => h("details", { class: "ld-q" }, h("summary", null, t(`ld2_q${n}`)), h("p", null, t(`ld2_a${n}`)));

  const page = h("div", { class: "ld", dir: fa ? "rtl" : "ltr" },
    h("header", { class: "ld-top" }, h("a", { class: "ld-logo", href: "#/welcome", "aria-label": "Elysium" }, svg('<circle cx="9" cy="20" r="4.5" fill="#FF8A7A"/><circle cx="23" cy="12" r="4.5" fill="#7C9070"/><path d="M9 20L23 12" stroke="#FEE8B0" stroke-width="1.6" stroke-linecap="round"/>', "", "0 0 32 32"), "Elysium"),
      h("nav", { class: "ld-navs", "aria-label": "Elysium" }, navBtn("ld-features", "ld2_nav_f"), navBtn("ld-how", "ld2_nav_h"), navBtn("ld-privacy", "ld2_nav_p"), navBtn("ld-faq", "ld2_nav_q")),
      h("div", { class: "ld-top-actions" }, h("button", { class: "btn ghost small", onclick: () => { setLang(fa ? "en" : "fa"); renderLanding(root, { onEnter }); } }, fa ? "English" : "فارسی"), cta("login", "ghost small"))),
    h("section", { class: "ld-hero" }, nebEl, starCv,
      h("div", { class: "ld-hero-t" }, h("h1", null, t("ld_h1")), h("p", { class: "ld-sub" }, t("ld_sub")), h("div", { class: "ld-cta" }, cta("register"), cta("login", "ghost")),
        h("p", { class: "ld-strip" }, [1, 2, 3, 4].map((n) => h("span", null, t(`ld2_strip${n}`))))),
      h("div", { class: "ld-planets", "aria-hidden": "true" }, bigP, smallP), hill()),
    h("section", { class: "ld-sec", id: "ld-day" }, h("h2", { class: "ld-rv" }, t("ld2_day_h")), h("p", { class: "ld-lead ld-rv" }, t("ld2_day_p")), h("ol", { class: "ld-day" }, [1, 2, 3, 4].map(day))),
    h("section", { class: "ld-sec", id: "ld-features" }, h("h2", { class: "ld-rv" }, t("ld2_ch_h")), h("p", { class: "ld-lead ld-rv" }, t("ld2_ch_p")),
      h("div", { class: "ld-chs" }, chapter(1, "letters", false), chapter(2, "pigeon", true), chapter(3, "sky", false), chapter(4, "vault", true), chapter(5, "time", false), chapter(6, "missions", true))),
    h("section", { class: "ld-sec", id: "ld-how" }, h("h2", { class: "ld-rv" }, t("ld2_how_h")), h("ol", { class: "ld-steps" }, [1, 2, 3].map(step))),
    h("section", { class: "ld-sec ld-bot" },
      h("div", { class: "ld-bot-t ld-rv" }, h("h2", null, t("ld_bot_h")), h("p", { class: "ld-lead" }, t("ld_bot_p"))),
      h("div", { class: "ld-chat ld-rv", "aria-label": "Telegram" }, msg("me", "/duo"), msg("bot", t("ld_chat_q")), msg("me", t("ld_chat_a")), msg("me", "/dream " + t("ld_chat_dream")), msg("bot", "🌠 " + t("ld_chat_ok")))),
    h("section", { class: "ld-sec ld-priv", id: "ld-privacy" }, h("h2", { class: "ld-rv" }, t("ld_p_h")),
      h("div", { class: "ld-facts" }, fact(t("ld_f1"), t("ld_f1d")), fact(t("ld_f2"), t("ld_f2d")), fact(t("ld_f3"), t("ld_f3d")), fact(t("ld_f4"), t("ld_f4d")), fact(t("ld2_f5"), t("ld2_f5d")), fact(t("ld2_f6"), t("ld2_f6d")))),
    h("section", { class: "ld-sec", id: "ld-faq" }, h("h2", { class: "ld-rv" }, t("ld2_faq_h")), h("div", { class: "ld-qs ld-rv" }, [1, 2, 3, 4, 5, 6].map(faq))),
    h("section", { class: "ld-final" }, skyCv, h("div", { class: "ld-final-t" }, h("h2", null, t("ld2_end2")), h("p", { class: "ld-lead" }, t("ld_end_p")), h("div", { class: "ld-cta" }, cta("register"), cta("login", "ghost")))),
    h("footer", { class: "ld-foot" }, h("div", { class: "ld-contact" },
      h("a", { href: "mailto:m.mat.vakili@gmail.com", class: "ld-clink" }, icon("mail"), h("span", { class: "ltr" }, "m.mat.vakili@gmail.com")),
      h("a", { href: "https://github.com/mmatvakili-lgtm", target: "_blank", rel: "noopener noreferrer", class: "ld-clink" }, icon("globe"), h("span", { class: "ltr" }, "github.com/mmatvakili-lgtm"))),
      h("span", null, t("ld_foot"))));
  root.replaceChildren(page); growGrass(page.querySelector(".ld-hill"));
  window.scrollTo(0, 0);
  const s1 = skyCanvas(starCv), s2 = skyCanvas(skyCv), s3 = revealOnScroll(page);
  let dead = false; stop = () => { dead = true; s1(); s2(); s3(); };
  import("./v7.js").then(({ Art, Cosmos }) => {                    // سحابی و سیاره‌ها بعد از اولین رسم می‌آیند؛ متن بدون انتظار دیده می‌شود
    if (dead) return;
    Art.nebula(nebEl, { seed: 3, pal: "ember", w: 480, h: 300, dens: 1, stars: 0, bright: .62 });
    bigP.append(Cosmos.planet({ kind: "ember", size: 290, ring: true, moons: 1, seed: 5, tilt: -14 })); smallP.append(Cosmos.planet({ kind: "teal", size: 70, seed: 9 }));
  }).catch(() => {});
}
