// آیین‌ها: تخم‌مرغ عیدی (۷ کلیک روی لوگو)، پاداش کلید طلایی، حالت شب‌زنده‌دار — بازسازی از نسخه‌ی قبلی
import { h, sheet, icon } from "./ui.js";
import { t } from "./i18n.js";
import { sfx, vibrate } from "./sfx.js";
import { burst, starRain, refreshPalette } from "./fx.js";

const center = () => [innerWidth / 2, innerHeight / 2.4];

export function easterEgg() {
  const root = document.documentElement, prev = root.dataset.theme;
  const flash = h("div", { class: "golden-flash" }); document.body.append(flash); setTimeout(() => flash.remove(), 2300);
  root.dataset.theme = "gold"; refreshPalette(); sfx.shrine(); starRain(4600); vibrate([60, 40, 60, 40, 120]);
  const s = sheet(null, h("div", { class: "ritual" }, h("div", { class: "big-icon" }, "✨"), h("h2", null, t("egg_title")), h("p", null, t("egg_text")),
    h("button", { class: "btn", onclick: () => s.close() }, t("close"))),
    { onclose: () => { setTimeout(() => { root.dataset.theme = prev; refreshPalette(); }, 400); } });
}

export function keyReward(n) {
  sfx.key(); vibrate([80, 50, 80]); const [x, y] = center(); burst(x, y, { n: 36, items: ["✦", "🗝", "★", "✧"], colors: ["#FFD700", "#FFE27A", "#fff3d4"] });
  const s = sheet(null, h("div", { class: "ritual" }, h("div", { class: "big-icon" }, "🗝"), h("h2", null, t("key_title")), h("p", null, t("key_text", { n })),
    h("div", { class: "row" }, h("a", { class: "btn", href: "#/letters", onclick: () => s.close() }, icon("mail"), t("nav_letters")), h("button", { class: "btn ghost", onclick: () => s.close() }, t("close")))));
}

export function nightOwl(user) {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone: user.tz }).format(new Date())) % 24;
  document.documentElement.classList.toggle("night-owl", user.night_owl && hour >= 0 && hour < 5);
  if (!user.night_owl || hour < 2 || hour >= 5) return;
  try { if (sessionStorage.getItem("elysium_owl")) return; sessionStorage.setItem("elysium_owl", "1"); } catch {}
  setTimeout(() => { sfx.shrine(); const s = sheet(null, h("div", { class: "ritual" }, h("div", { class: "moon-icon" }, "🌙"), h("h2", null, t("owl_title")), h("p", null, t("owl_text")),
    h("div", { class: "row wrap" }, h("a", { class: "btn", href: "#/music", onclick: () => s.close() }, icon("music"), t("owl_song")), h("button", { class: "btn ghost", onclick: () => s.close() }, t("owl_ok"))))); }, 1500);
}
