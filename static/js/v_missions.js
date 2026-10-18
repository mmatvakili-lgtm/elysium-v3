// ماموریت‌های هفتگی: هر هفته ۵ ماموریت مشترک؛ هر انجام ۱ امتیاز و اگر هر دو انجام دهید ۱ امتیاز جایزه. سطح، هفته‌ی کامل و نشان‌ها.
import { h, icon, num, spinner, empty, toast } from "./ui.js";
import { t, errMsg } from "./i18n.js";
import { api } from "./api.js";
import { sfx, vibrate } from "./sfx.js";
import { burst } from "./fx.js";

const NS = "http://www.w3.org/2000/svg";
const BADGES = [["first", "🌱", (d) => d.points >= 1], ["p10", "🔥", (d) => d.points >= 10], ["p50", "💎", (d) => d.points >= 50], ["p100", "👑", (d) => d.points >= 100], ["w1", "🏅", (d) => d.perfect_weeks >= 1], ["w5", "🏆", (d) => d.perfect_weeks >= 5]];

function ring(frac, label, sub) {
  const R = 52, C = 2 * Math.PI * R, s = document.createElementNS(NS, "svg"); s.setAttribute("viewBox", "0 0 120 120"); s.setAttribute("class", "ms-ring");
  s.innerHTML = `<circle cx="60" cy="60" r="${R}" class="bg"/><circle cx="60" cy="60" r="${R}" class="fg" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - Math.min(1, frac))}" transform="rotate(-90 60 60)"/>`;
  return h("div", { class: "ms-ringwrap" }, s, h("div", { class: "ms-ringtxt" }, h("b", null, label), h("small", null, sub)));
}

export async function render(el) {
  const root = h("div", { class: "stack" }); el.replaceChildren(h("div", { class: "center" }, spinner()));
  async function load(d) {
    try { d = d || await api.get("/api/missions"); } catch (e) { el.replaceChildren(empty(errMsg(e.code, e.data))); return; }
    try { paint(d); } catch (e) { console.error(e); el.replaceChildren(empty(errMsg("generic"), h("button", { class: "btn", onclick: () => load() }, t("retry")))); }
  }
  function paint(d) {
    const need = d.next_at;
    const hero = h("section", { class: "panel glass reveal ms-hero" }, ring(need ? (d.points - prevLevel(d)) / (need - prevLevel(d)) : 1, t("ms_level", { n: num(d.level) }), need ? t("ms_to_next", { n: num(need - d.points) }) : t("ms_max")),
      h("div", { class: "ms-hero-t" }, h("h2", null, t("nav_missions")), h("p", { class: "muted" }, t("ms_intro")), h("div", { class: "row" }, h("span", { class: "chip" }, "⭐ " + t("ms_points", { n: num(d.points) })), h("span", { class: "chip" }, "🏅 " + t("ms_perfect", { n: num(d.perfect_weeks) })), h("span", { class: "chip" }, "⏳ " + t("ms_days_left", { n: num(d.days_left) })))));
    const allDone = d.missions.every((m) => m.me && m.partner);
    const cards = d.missions.map((m) => h("div", { class: "panel glass ms-card reveal" + (m.me && m.partner ? " both" : "") },
      h("button", { class: "ms-check" + (m.me ? " on" : ""), "aria-pressed": String(m.me), "aria-label": t("ms_done"), onclick: async (e) => {
        const r = e.currentTarget.getBoundingClientRect(); const was = m.me;
        try { await api.post(`/api/missions/${m.id}/done`, { done: !was }); } catch (x) { return toast(errMsg(x.code, x.data), true); }
        try { if (!was) { sfx.success?.(); vibrate(25); burst(r.left + r.width / 2, r.top + r.height / 2, { n: 16, items: ["✦", "★", "🎯"] }); } } catch { /* جلوه‌ها نباید صفحه را خراب کنند */ }
        load(); } }, icon("check")),
      h("div", { class: "grow" }, h("div", { class: "t" }, m.text), h("div", { class: "s" }, [m.me ? "✅ " + t("ms_you") : "○ " + t("ms_you"), d.partner ? (m.partner ? "✅ " : "○ ") + d.partner : "", m.me && m.partner ? "🎉 +1" : ""].filter(Boolean).join("   ")))));
    const badges = h("section", { class: "panel glass reveal" }, h("h3", null, t("ms_badges")), h("div", { class: "ms-badges" }, BADGES.map(([k, e, f]) => h("div", { class: "ms-badge" + (f(d) ? " on" : ""), title: t("ms_b_" + k) }, h("span", null, f(d) ? e : "🔒"), h("small", null, t("ms_b_" + k))))));
    root.replaceChildren(...[hero, allDone ? h("p", { class: "ms-win" }, "🎉 " + t("ms_week_done")) : null, ...cards, badges].filter(Boolean));
    el.replaceChildren(root);
  }
  const LV = [0, 5, 15, 30, 60, 100, 160, 240, 350, 500];
  const prevLevel = (d) => LV[Math.max(0, d.level - 1)] || 0;
  await load();
}
