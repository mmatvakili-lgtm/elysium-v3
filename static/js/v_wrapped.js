// مرور سال (Wrapped): اسلایدهای داستانی از آمار سال مشترک شما؛ فقط شمارش، بدون هیچ متن خصوصی.
import { h, num, spinner, empty } from "./ui.js";
import { t, lang, errMsg } from "./i18n.js";
import { api } from "./api.js";
import { sfx } from "./sfx.js";
import { burst } from "./fx.js";

const WD = { fa: ["", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه", "شنبه", "یکشنبه"], en: ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] };
const MN = (m) => new Intl.DateTimeFormat(lang() === "fa" ? "fa-IR" : "en-US", { month: "long" }).format(new Date(2024, m - 1, 15));

export async function render(el, arg) {
  let year = Number(arg) || null, D, i = 0;
  el.replaceChildren(h("div", { class: "center" }, spinner()));
  async function load() {
    try { D = await api.get("/api/wrapped" + (year ? "?year=" + year : "")); } catch (e) { el.replaceChildren(empty(errMsg(e.code, e.data))); return; }
    year = D.year; i = 0; draw();
  }
  function slides() {
    const s = [], big = (emoji, n, label, sub) => ({ emoji, n, label, sub });
    s.push({ emoji: "✨", n: String(year), label: t("wr_intro", { name: D.space }), sub: D.days_together != null ? t("wr_days", { n: num(D.days_together) }) : "" });
    if (D.memories.total) s.push(big("📸", num(D.memories.total), t("wr_memories"), ""));
    if (D.letters.total) s.push(big("💌", num(D.letters.total), t("wr_letters"), t("wr_words", { n: num(D.letters.words) })));
    if (D.pigeons.count) s.push(big("🕊️", num(D.pigeons.km) + " km", t("wr_pigeons", { n: num(D.pigeons.count) }), ""));
    if (D.places.added || D.places.been) s.push(big("🗺️", num(D.places.been), t("wr_places"), t("wr_places_sub", { n: num(D.places.added) })));
    if (D.dreams.added || D.dreams.done) s.push(big("🌠", num(D.dreams.done), t("wr_dreams"), t("wr_dreams_sub", { n: num(D.dreams.added) })));
    if (D.missions) s.push(big("🎯", num(D.missions), t("wr_missions"), ""));
    if (D.journal.total) s.push(big("📓", num(D.journal.total), t("wr_journal"), ""));
    if (D.stars) s.push(big("⭐", num(D.stars), t("wr_stars"), ""));
    if (D.top_mood) s.push(big(D.top_mood, D.moods.join(" "), t("wr_mood"), ""));
    if (D.busiest_month) s.push(big("🔥", MN(D.busiest_month), t("wr_busiest"), D.busiest_weekday ? t("wr_weekday", { d: WD[lang()][D.busiest_weekday] }) : ""));
    s.push({ chart: true, label: t("wr_months") });
    if (D.best_streak) s.push(big("🏆", num(D.best_streak), t("wr_streak"), ""));
    s.push({ emoji: "💛", n: "", label: t("wr_outro"), sub: D.names.join(" & ") });
    return s;
  }
  function draw() {
    const S = slides(), cur = S[Math.min(i, S.length - 1)], max = Math.max(1, ...D.months);
    const body = cur.chart ? h("div", { class: "wr-chart" }, D.months.map((v, k) => h("div", { class: "wr-bar" }, h("i", { style: { "--h": (v / max * 100) + "%" } }), h("small", null, num(k + 1))))) : h("div", { class: "wr-big" }, h("div", { class: "wr-emoji" }, cur.emoji), cur.n ? h("div", { class: "wr-n" }, cur.n) : null);
    const go = (d) => { const n = Math.max(0, Math.min(S.length - 1, i + d)); if (n === i) return; i = n; sfx.tick?.(); draw(); if (i === S.length - 1) { const r = card.getBoundingClientRect(); burst(r.left + r.width / 2, r.top + r.height / 3, { n: 36, items: ["💛", "✦", "★", "🎉"] }); } };
    const card = h("div", { class: "panel glass wr-card slide-" + (i % 4) , tabindex: 0, onkeydown: (e) => { if (e.key === "ArrowRight") go(lang() === "fa" ? -1 : 1); if (e.key === "ArrowLeft") go(lang() === "fa" ? 1 : -1); } },
      h("div", { class: "wr-prog" }, S.map((_, k) => h("span", { class: k <= i ? "on" : "" }))), body, h("h2", null, cur.label), cur.sub ? h("p", { class: "muted" }, cur.sub) : null,
      h("button", { class: "wr-tap prev", "aria-label": t("prev"), onclick: () => go(-1) }), h("button", { class: "wr-tap next", "aria-label": t("next"), onclick: () => go(1) }));
    const years = h("div", { class: "tl-chips" }, (D.years.length ? D.years : [year]).map((y) => h("button", { class: "chip" + (y === year ? " on" : ""), onclick: () => { year = y; load(); } }, num(y))));
    el.replaceChildren(h("div", { class: "stack" }, D.years.length > 1 ? years : null, card));
    card.focus({ preventScroll: true });
  }
  await load();
}
