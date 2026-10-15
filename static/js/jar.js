// شیشه‌ی جادویی: نمایش «دلیل امروز» با انیمیشن کیهانی (بازسازی از نسخه‌ی قبلی)
import { h, sheet, spinner } from "./ui.js";
import { t } from "./i18n.js";
import { api, S } from "./api.js";
import { sfx, vibrate } from "./sfx.js";
import { burst } from "./fx.js";

export function jarSvg() {
  const w = h("div", { class: "magic-jar" });
  w.innerHTML = `<svg viewBox="0 0 74 92" aria-hidden="true"><defs><linearGradient id="jg" x1="0" x2="1"><stop offset="0" stop-color="rgba(255,255,255,.5)"/><stop offset="1" stop-color="rgba(255,255,255,.08)"/></linearGradient></defs>
    <rect x="18" y="4" width="38" height="12" rx="4" fill="rgb(var(--accent-rgb))"/><path d="M14 16h46v8c8 6 10 14 10 26 0 24-6 38-33 38S4 74 4 50c0-12 2-20 10-26z" fill="url(#jg)" stroke="rgba(255,255,255,.55)" stroke-width="1.6"/>
    <circle class="orb" cx="28" cy="62" r="6" fill="rgb(var(--accent-rgb))"/><circle class="orb" cx="46" cy="52" r="5" fill="var(--gold)"/><circle class="orb" cx="37" cy="72" r="4" fill="var(--leaf)"/></svg>`;
  return w;
}

export function openJar() {
  const body = h("div", { class: "ritual" }), s = sheet(null, body);
  const stage1 = () => { const j = jarSvg(); j.style.transform = "scale(1.7)"; j.style.margin = "30px"; body.replaceChildren(j, h("p", { class: "muted" }, t("jar_tap")), h("button", { class: "btn lg", onclick: reveal }, t("jar_open"))); };
  async function reveal(e) {
    const r = e.target.getBoundingClientRect(); sfx.open(); vibrate(40); body.replaceChildren(spinner(), h("p", { class: "muted" }, t("jar_loading")));
    let data; try { data = await api.get("/api/reasons/today"); } catch { data = { reason: null }; }
    await new Promise((res) => setTimeout(res, 900));
    if (!data.reason) { body.replaceChildren(h("div", { class: "magic-reason-card" }, h("p", { class: "r" }, t("jar_empty")), h("a", { class: "btn", href: "#/keepsakes/reasons", onclick: () => s.close() }, t("jar_write"))), h("button", { class: "btn ghost", onclick: () => s.close() }, t("close"))); return; }
    sfx.chime(); vibrate([50, 30, 50]);
    body.replaceChildren(h("div", { class: "magic-reason-card" }, h("div", { style: { "font-size": "58px" } }, data.reason.emoji), h("p", { class: "muted small" }, t("reason_today", { name: S.partner?.display_name || "" })), h("p", { class: "r glowtext" }, data.reason.title), data.reason.body ? h("p", { class: "muted" }, data.reason.body) : null),
      h("p", { class: "hint" }, t("jar_tomorrow")), h("button", { class: "btn ghost", onclick: () => s.close() }, t("close")));
    burst(innerWidth / 2, innerHeight / 2.6, { n: 30 });
  }
  stage1();
}
