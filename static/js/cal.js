import { h } from "./ui.js";
import { t, lang } from "./i18n.js";

export function g2j(gy, gm, gd) {
  const gdm = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  let jy; if (gy > 1600) { jy = 979; gy -= 1600; } else { jy = 0; gy -= 621; }
  const gy2 = gm > 2 ? gy + 1 : gy;
  let days = 365 * gy + Math.floor((gy2 + 3) / 4) - Math.floor((gy2 + 99) / 100) + Math.floor((gy2 + 399) / 400) - 80 + gd + gdm[gm - 1];
  jy += 33 * Math.floor(days / 12053); days %= 12053;
  jy += 4 * Math.floor(days / 1461); days %= 1461;
  if (days > 365) { jy += Math.floor((days - 1) / 365); days = (days - 1) % 365; }
  return days < 186 ? [jy, 1 + Math.floor(days / 31), 1 + (days % 31)] : [jy, 7 + Math.floor((days - 186) / 30), 1 + ((days - 186) % 30)];
}
export function j2g(jy, jm, jd) {
  let gy; if (jy > 979) { gy = 1600; jy -= 979; } else { gy = 621; }
  let days = 365 * jy + Math.floor(jy / 33) * 8 + Math.floor(((jy % 33) + 3) / 4) + 78 + jd + (jm < 7 ? (jm - 1) * 31 : (jm - 7) * 30 + 186);
  gy += 400 * Math.floor(days / 146097); days %= 146097;
  if (days > 36524) { days--; gy += 100 * Math.floor(days / 36524); days %= 36524; if (days >= 365) days++; }
  gy += 4 * Math.floor(days / 1461); days %= 1461;
  if (days > 365) { gy += Math.floor((days - 1) / 365); days = (days - 1) % 365; }
  let gd = days + 1;
  const leap = (gy % 4 === 0 && gy % 100 !== 0) || gy % 400 === 0;
  const sal = [0, 31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let gm = 0; while (gm < 13 && gd > sal[gm]) { gd -= sal[gm]; gm++; }
  return [gy, gm, gd];
}
const pad = (n) => String(n).padStart(2, "0");
const FA_M = ["فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور", "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند"];
const EN_M = ["Farvardin", "Ordibehesht", "Khordad", "Tir", "Mordad", "Shahrivar", "Mehr", "Aban", "Azar", "Dey", "Bahman", "Esfand"];

/** فیلد تاریخ سازگار با تقویم فضا؛ مقدار همیشه ISO میلادی است. */
export function dateField(cal, iso) {
  const init = iso ? new Date(iso + "T12:00:00") : new Date();
  if (cal !== "jalali") {
    const i = h("input", { type: "date", value: iso || "" });
    return { el: i, get value() { return i.value || null; } };
  }
  const [jy0, jm0, jd0] = g2j(init.getFullYear(), init.getMonth() + 1, init.getDate());
  const nowY = g2j(new Date().getFullYear(), 1, 1)[0];
  const y = h("select", { "aria-label": t("year") }, Array.from({ length: 120 }, (_, i) => nowY + 6 - i).map((v) => h("option", { value: v, selected: v === jy0 }, String(v))));
  const m = h("select", { "aria-label": t("month") }, (lang() === "fa" ? FA_M : EN_M).map((n, i) => h("option", { value: i + 1, selected: i + 1 === jm0 }, n)));
  const d = h("select", { "aria-label": t("day") }, Array.from({ length: 31 }, (_, i) => h("option", { value: i + 1, selected: i + 1 === jd0 }, String(i + 1))));
  const el = h("div", { class: "datefield" }, d, m, y);
  return {
    el,
    get value() { try { const [gy, gm, gd] = j2g(+y.value, +m.value, +d.value); return `${gy}-${pad(gm)}-${pad(gd)}`; } catch { return null; } },
  };
}
export const localToUtc = (v) => (v ? new Date(v).toISOString().replace(/\.\d+Z$/, "Z") : null);
