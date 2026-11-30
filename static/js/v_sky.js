// آیینه‌ی آسمان: هوای شهر تو و همراهت، کنار هم (بازسازی از «sky mirror» نسخه‌ی قبلی، این‌بار برای هر شهر)
import { h, icon, empty } from "./ui.js";
import { t } from "./i18n.js";
import { api, S } from "./api.js";
import { skyData } from "./skyfetch.js";
import { weatherScene, rainOverlay } from "./fx.js";
import { checkSky } from "./main.js";

export function sceneCard(side, who, big = false, stops = []) {
  if (side && !side.weather) return h("div", { class: "scene glass" }, h("div", { class: "city row" }, icon("pin"), h("span", null, `${who} · ${side.city || ""}`)), h("div", { class: "small muted" }, t("sky_unavailable")));
  if (!side) return h("a", { class: "scene glass", href: "#/settings/profile", style: { color: "var(--text)" } }, h("div", { class: "city" }, who), h("div", { class: "small muted" }, t("sky_set_city")));
  const w = side.weather, cv = h("canvas"), el = h("div", { class: "scene" + (big ? " big" : ""), "data-tilt": "6" }, cv,
    h("div", { class: "city row" }, icon("pin"), h("span", null, `${who} · ${side.city || ""}`)), h("div", null, h("div", { class: "temp" }, `${w.temp}°`), h("div", { class: "small" }, t("w_" + w.kind))));
  requestAnimationFrame(() => stops.push(weatherScene(cv, w.kind, w.is_day)));
  return el;
}

export async function render(el) {
  const stops = []; let d;
  try { d = await skyData(); } catch { d = { me: null, partner: null }; }
  const rainOn = localStorage.getItem("elysium_rain") !== "0";
  const none = !d.me && !d.partner;
  el.replaceChildren(h("div", { class: "stack" },
    h("p", { class: "muted" }, t("sky_intro")),
    none ? h("div", { class: "panel glass" }, empty(t("sky_none"), h("a", { class: "btn", href: "#/settings/profile" }, icon("pin"), t("sky_choose")))) :
      h("div", { class: "sky-mini reveal" }, sceneCard(d.me, S.user.display_name, true, stops), sceneCard(d.partner, S.partner?.display_name || "—", true, stops)),
    none ? null : h("p", { class: "small muted" }, t("sky_source")),
    h("label", { class: "switch panel glass" }, h("span", null, t("rain_toggle"), h("span", { class: "hint", style: { display: "block" } }, t("rain_hint"))),
      (() => { const i = h("input", { type: "checkbox", checked: rainOn }); i.addEventListener("change", () => { localStorage.setItem("elysium_rain", i.checked ? "1" : "0"); checkSky(); }); return i; })())));
  return () => stops.forEach((s) => s());
}
