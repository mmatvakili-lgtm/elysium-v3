// مرور سال (Wrapped): تجربه‌ی داستانی تعاملی با شمارشگر متحرک، سوایپ لمسی، آمار پت و دلایل عشق، و خروجی پوستر یادگاری PNG.
import { h, num, spinner, empty, toast } from "./ui.js";
import { t, lang, errMsg } from "./i18n.js";
import { api } from "./api.js";
import { sfx } from "./sfx.js";
import { burst } from "./fx.js";

const WD = {
  fa: ["", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه", "شنبه", "یکشنبه"],
  en: ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
};
const PET_EM = { dog: "🐶", cat: "🐱", rabbit: "🐰", bird: "🐦", fox: "🦊", panda: "🐼" };
const MN = (m) => new Intl.DateTimeFormat(lang() === "fa" ? "fa-IR" : "en-US", { month: "long" }).format(new Date(2024, m - 1, 15));

function downloadPoster(D, year) {
  const cv = document.createElement("canvas");
  cv.width = 1080;
  cv.height = 1350;
  const c = cv.getContext("2d");

  // پس‌زمینه‌ی کیهانی
  const bg = c.createLinearGradient(0, 0, 1080, 1350);
  bg.addColorStop(0, "#0b0d1f");
  bg.addColorStop(0.5, "#1b1433");
  bg.addColorStop(1, "#2a1728");
  c.fillStyle = bg;
  c.fillRect(0, 0, 1080, 1350);

  // هاله‌های نورانی نرم
  for (const [x, y, r, col] of [
    [220, 260, 360, "rgba(249,123,34,0.22)"],
    [880, 980, 420, "rgba(163,191,250,0.20)"],
    [540, 680, 320, "rgba(236,106,156,0.14)"],
  ]) {
    const g = c.createRadialGradient(x, y, 10, x, y, r);
    g.addColorStop(0, col);
    g.addColorStop(1, "transparent");
    c.fillStyle = g;
    c.beginPath();
    c.arc(x, y, r, 0, 6.283);
    c.fill();
  }

  // ستاره‌های ظریف پس‌زمینه
  for (let k = 0; k < 70; k++) {
    const sx = ((k * 173 + 47) % 1040) + 20;
    const sy = ((k * 293 + 83) % 1310) + 20;
    c.fillStyle = `rgba(255,255,255,${0.25 + (k % 5) * 0.14})`;
    c.beginPath();
    c.arc(sx, sy, 1.2 + (k % 3) * 0.8, 0, 6.283);
    c.fill();
  }

  // قاب شیشه‌ای مرکزی
  c.fillStyle = "rgba(255,255,255,0.06)";
  c.strokeStyle = "rgba(255,255,255,0.16)";
  c.lineWidth = 2;
  c.beginPath();
  c.roundRect(72, 86, 936, 1178, 44);
  c.fill();
  c.stroke();

  const font = "Vazirmatn, system-ui, sans-serif";
  c.textAlign = "center";
  c.fillStyle = "#ffd76a";
  c.font = `700 32px ${font}`;
  c.fillText(`✦  ELYSIUM WRAPPED · ${num(year)}  ✦`, 540, 185);

  c.fillStyle = "#ffffff";
  c.font = `800 62px ${font}`;
  c.fillText(D.space || "Elysium", 540, 275);

  c.fillStyle = "rgba(255,255,255,0.78)";
  c.font = `500 30px ${font}`;
  c.fillText((D.names || []).join("  ♥  "), 540, 338);

  if (D.days_together != null) {
    c.fillStyle = "rgba(249,123,34,0.22)";
    c.beginPath();
    c.roundRect(310, 382, 460, 66, 33);
    c.fill();
    c.fillStyle = "#ffd76a";
    c.font = `700 28px ${font}`;
    c.fillText(t("wr_days", { n: num(D.days_together) }), 540, 425);
  }

  // شبکه‌ی ۶ آمار کلیدی
  const items = [];
  if (D.memories?.total) items.push(["📸", num(D.memories.total), t("wr_memories")]);
  if (D.letters?.total) items.push(["💌", num(D.letters.total), t("wr_letters")]);
  if (D.reasons_revealed || D.reasons) items.push(["💗", num(D.reasons_revealed || D.reasons), t("wr_reasons", { n: num(D.reasons_total || D.reasons) })]);
  if (D.songs) items.push(["🎵", num(D.songs), t("wr_songs")]);
  if (D.pet) items.push([PET_EM[D.pet.kind] || "🐾", `Lv ${num(D.pet.level)}`, D.pet.name]);
  if (D.best_streak) items.push(["🔥", num(D.best_streak), t("wr_streak")]);
  if (items.length < 6 && D.places?.been) items.push(["🗺️", num(D.places.been), t("wr_places")]);
  if (items.length < 6 && D.stars) items.push(["⭐", num(D.stars), t("wr_stars")]);

  const show = items.slice(0, 6);
  const startY = 500, cardW = 408, cardH = 190, gapX = 32, gapY = 28;
  show.forEach(([em, val, lbl], idx) => {
    const col = idx % 2, row = Math.floor(idx / 2);
    const x = 116 + col * (cardW + gapX);
    const y = startY + row * (cardH + gapY);
    c.fillStyle = "rgba(255,255,255,0.07)";
    c.strokeStyle = "rgba(255,255,255,0.12)";
    c.lineWidth = 1.5;
    c.beginPath();
    c.roundRect(x, y, cardW, cardH, 28);
    c.fill();
    c.stroke();

    c.fillStyle = "#ffffff";
    c.font = `44px sans-serif`;
    c.fillText(em, x + cardW / 2, y + 66);
    c.fillStyle = "#ffd76a";
    c.font = `800 44px ${font}`;
    c.fillText(String(val), x + cardW / 2, y + 124);
    c.fillStyle = "rgba(255,255,255,0.82)";
    c.font = `500 22px ${font}`;
    c.fillText(String(lbl).slice(0, 26), x + cardW / 2, y + 165);
  });

  c.fillStyle = "rgba(255,255,255,0.68)";
  c.font = `600 28px ${font}`;
  c.fillText(t("wr_outro"), 540, 1208);

  const a = document.createElement("a");
  a.href = cv.toDataURL("image/png");
  a.download = `elysium-wrapped-${year}.png`;
  a.click();
  toast(t("wr_poster_ok"));
}

export async function render(el, arg) {
  let year = Number(arg) || null, D, i = 0, raf = 0;
  el.replaceChildren(h("div", { class: "center" }, spinner()));

  async function load() {
    try {
      D = await api.get("/api/wrapped" + (year ? "?year=" + year : ""));
    } catch (e) {
      el.replaceChildren(empty(errMsg(e.code, e.data)));
      return;
    }
    year = D.year;
    i = 0;
    draw();
  }

  function slides() {
    const s = [];
    const big = (emoji, rawN, label, sub, suffix = "") => ({ emoji, rawN, n: rawN != null ? num(rawN) + suffix : "", suffix, label, sub });
    s.push({
      emoji: "✨",
      n: num(year),
      label: t("wr_intro", { name: D.space }),
      sub: D.days_together != null ? t("wr_days", { n: num(D.days_together) }) : "",
      photo: D.top_photo || null,
    });
    if (D.memories.total) s.push(big("📸", D.memories.total, t("wr_memories"), ""));
    if (D.letters.total) s.push(big("💌", D.letters.total, t("wr_letters"), t("wr_words", { n: num(D.letters.words) })));
    if (D.reasons || D.reasons_revealed) {
      s.push(big("💗", D.reasons_total || D.reasons, t("wr_reasons", { n: num(D.reasons_total || D.reasons) }),
        D.reasons_revealed ? t("wr_reasons_sub", { n: num(D.reasons_revealed) }) : ""));
    }
    if (D.songs) s.push(big("🎵", D.songs, t("wr_songs"), ""));
    if (D.pet) {
      s.push({
        emoji: PET_EM[D.pet.kind] || "🐾",
        rawN: D.pet.cares || null,
        n: D.pet.cares ? num(D.pet.cares) : `Lv ${num(D.pet.level)}`,
        label: t("wr_pet", { name: D.pet.name, lvl: num(D.pet.level) }),
        sub: D.pet.cares ? t("wr_pet_sub", { n: num(D.pet.cares) }) : t("pet_st_" + D.pet.stage),
      });
    }
    if (D.pigeons.count) s.push(big("🕊️", D.pigeons.km, t("wr_pigeons", { n: num(D.pigeons.count) }), "", " km"));
    if (D.places.added || D.places.been) s.push(big("🗺️", D.places.been, t("wr_places"), t("wr_places_sub", { n: num(D.places.added) })));
    if (D.dreams.added || D.dreams.done) s.push(big("🌠", D.dreams.done, t("wr_dreams"), t("wr_dreams_sub", { n: num(D.dreams.added) })));
    if (D.missions) s.push(big("🎯", D.missions, t("wr_missions"), ""));
    if (D.journal.total) s.push(big("📓", D.journal.total, t("wr_journal"), ""));
    if (D.stars) s.push(big("⭐", D.stars, t("wr_stars"), ""));
    if (D.top_mood) s.push({ emoji: D.top_mood, n: D.moods.join(" "), label: t("wr_mood"), sub: "" });
    if (D.busiest_month) s.push({ emoji: "🔥", n: MN(D.busiest_month), label: t("wr_busiest"), sub: D.busiest_weekday ? t("wr_weekday", { d: WD[lang()][D.busiest_weekday] }) : "" });
    s.push({ chart: true, label: t("wr_months") });
    if (D.best_streak) s.push(big("🏆", D.best_streak, t("wr_streak"), ""));
    s.push({ finale: true, emoji: "💛", n: "", label: t("wr_outro"), sub: D.names.join(" & ") });
    return s;
  }

  function animateCount(node, target, suffix = "") {
    cancelAnimationFrame(raf);
    const t0 = performance.now(), dur = 580;
    const step = (now) => {
      const k = Math.min(1, (now - t0) / dur);
      const eased = 1 - Math.pow(1 - k, 3);
      node.textContent = num(Math.round(target * eased)) + suffix;
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }

  function draw() {
    cancelAnimationFrame(raf);
    const S = slides();
    const cur = S[Math.min(i, S.length - 1)];
    const max = Math.max(1, ...D.months);

    let body;
    let numEl = null;
    if (cur.chart) {
      body = h("div", { class: "wr-chart" }, D.months.map((v, k) =>
        h("div", { class: "wr-bar" },
          v ? h("b", null, num(v)) : null,
          h("i", { style: { "--h": (v / max * 100) + "%" } }),
          h("small", null, num(k + 1)))));
    } else if (cur.finale) {
      const pills = [];
      if (D.memories?.total) pills.push(["📸", num(D.memories.total)]);
      if (D.letters?.total) pills.push(["💌", num(D.letters.total)]);
      if (D.reasons_total || D.reasons) pills.push(["💗", num(D.reasons_total || D.reasons)]);
      if (D.pet) pills.push([PET_EM[D.pet.kind] || "🐾", `Lv ${num(D.pet.level)}`]);
      if (D.best_streak) pills.push(["🔥", num(D.best_streak)]);
      body = h("div", { class: "wr-big wr-finale" },
        h("div", { class: "wr-emoji" }, cur.emoji),
        pills.length ? h("div", { class: "wr-summary" }, pills.map(([em, v]) => h("span", { class: "chip" }, em + " " + v))) : null);
    } else {
      numEl = cur.n ? h("div", { class: "wr-n" }, cur.n) : null;
      body = h("div", { class: "wr-big" },
        cur.photo ? h("img", { class: "wr-cover-img", src: cur.photo, alt: "" }) : h("div", { class: "wr-emoji" }, cur.emoji),
        numEl);
    }

    const go = (d) => {
      const n = Math.max(0, Math.min(S.length - 1, i + d));
      if (n === i) return;
      i = n;
      sfx.tick?.();
      draw();
      if (i === S.length - 1) {
        const r = card.getBoundingClientRect();
        burst(r.left + r.width / 2, r.top + r.height / 3, { n: 36, items: ["💛", "✦", "★", "🎉"] });
      }
    };

    let swipeX = 0;
    const posterBtn = cur.finale
      ? h("button", {
        type: "button",
        class: "btn small wr-poster-btn",
        onclick: (e) => { e.stopPropagation(); downloadPoster(D, year); },
      }, "🖼️ " + t("wr_save_poster"))
      : null;

    const card = h("div", {
      class: "panel glass wr-card slide-" + (i % 4),
      tabindex: 0,
      onpointerdown: (e) => { swipeX = e.clientX; },
      onpointerup: (e) => {
        const dx = e.clientX - swipeX;
        if (Math.abs(dx) > 44) go(dx < 0 ? (lang() === "fa" ? -1 : 1) : (lang() === "fa" ? 1 : -1));
      },
      onkeydown: (e) => {
        if (e.key === "ArrowRight") go(lang() === "fa" ? -1 : 1);
        if (e.key === "ArrowLeft") go(lang() === "fa" ? 1 : -1);
      },
    },
      h("div", { class: "wr-prog" }, S.map((_, k) => h("span", { class: k <= i ? "on" : "" }))),
      body,
      h("h2", null, cur.label),
      cur.sub ? h("p", { class: "muted" }, cur.sub) : null,
      posterBtn,
      i === 0 ? h("small", { class: "muted wr-hint" }, t("wr_swipe_hint")) : null,
      h("button", { class: "wr-tap prev", "aria-label": t("prev"), onclick: () => go(-1) }),
      h("button", { class: "wr-tap next", "aria-label": t("next"), onclick: () => go(1) }));

    const years = h("div", { class: "tl-chips" }, (D.years.length ? D.years : [year]).map((y) =>
      h("button", { class: "chip" + (y === year ? " on" : ""), onclick: () => { year = y; load(); } }, num(y))));

    el.replaceChildren(h("div", { class: "stack" }, D.years.length > 1 ? years : null, card));
    if (numEl && typeof cur.rawN === "number" && cur.rawN > 0) animateCount(numEl, cur.rawN, cur.suffix || "");
    card.focus({ preventScroll: true });
  }

  await load();
  return () => cancelAnimationFrame(raf);
}
