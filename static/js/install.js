// راهنمای نصب Elysium به‌عنوان برنامه (PWA): اندروید/دسکتاپ با دکمه‌ی نصب مرورگر، آیفون با مراحل Safari
import { h, icon, sheet } from "./ui.js";
import { t } from "./i18n.js";

const DISMISS = "elysium_pwa_dismiss";
export const isStandalone = () => !!(navigator.standalone || matchMedia("(display-mode: standalone)").matches);
const platform = () => {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) return "ios";
  return /Android/.test(ua) ? "android" : "desktop";
};
const steps = (keys) => h("ol", { class: "pwa-steps" }, keys.map((k) => h("li", null, t(k))));

export function installGuide() {
  const pf = platform(); let sh;
  const body = h("div", { class: "stack" }, h("p", { class: "muted" }, t("pwa_g_why")));
  if (isStandalone()) body.append(h("p", { class: "chip" }, "✓ " + t("pwa_g_done")));
  else {
    if (window.__pwa) body.append(h("button", { class: "btn", onclick: async () => { const e = window.__pwa; window.__pwa = null; e.prompt(); await e.userChoice; sh?.close(); } }, icon("download"), t("pwa_g_now")));
    if (pf === "ios") body.append(steps(["pwa_g_ios1", "pwa_g_ios2", "pwa_g_ios3"]), h("p", { class: "muted small" }, t("pwa_g_ios_note")));
    else if (pf === "android") body.append(steps(["pwa_g_and1", "pwa_g_and2", "pwa_g_and3"]));
    else body.append(steps(["pwa_g_dsk1", "pwa_g_dsk2"]));
  }
  sh = sheet(t("pwa_g_title"), body);
}

/** کارت کوچک و قابل‌بستن روی صفحه‌ی خانه (فقط گوشی، فقط وقتی هنوز نصب نشده) */
export function installBanner() {
  let hide = false; try { hide = localStorage.getItem(DISMISS) === "1"; } catch {}
  if (hide || isStandalone() || !matchMedia("(pointer: coarse)").matches) return null;
  const card = h("div", { class: "glass pwa-banner reveal" },
    h("span", { class: "pwa-ic", "aria-hidden": "true" }, icon("download")),
    h("button", { type: "button", class: "grow pwa-go", onclick: installGuide }, h("b", null, t("pwa_banner_t")), h("span", { class: "muted small" }, t("pwa_banner_s"))),
    h("button", { type: "button", class: "icon-btn", "aria-label": t("close"), onclick: () => { try { localStorage.setItem(DISMISS, "1"); } catch {} card.remove(); } }, icon("x")));
  return card;
}
