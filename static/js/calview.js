// تقویم ماهانهٔ مشترک (میلادی/جلالی) با نشانهٔ رویدادها؛ در «مناسبت‌ها» و «خط زمان» استفاده می‌شود.
import { h, icon, num, fmtDate } from "./ui.js";
import { t, lang } from "./i18n.js";
import { g2j, j2g } from "./cal.js";

const pad = (n) => String(n).padStart(2, "0");
export const dateOf = (iso) => new Date(iso + "T12:00:00");
export const toCal = (iso, cal) => { const [y, m, d] = iso.split("-").map(Number); return cal === "jalali" ? g2j(y, m, d) : [y, m, d]; };
export const fromCal = (y, m, d, cal) => { if (cal !== "jalali") return `${y}-${pad(m)}-${pad(d)}`; const [gy, gm, gd] = j2g(y, m, d); return `${gy}-${pad(gm)}-${pad(gd)}`; };
export function monthLen(cal, y, m) {
  if (cal !== "jalali") return new Date(y, m, 0).getDate();
  if (m <= 6) return 31;
  if (m <= 11) return 30;
  const [jy, jm, jd] = g2j(...j2g(y, 12, 30).map(Number));
  return jy === y && jm === 12 && jd === 30 ? 30 : 29;
}
export const ymKey = (iso, cal) => { const [y, m] = toCal(iso, cal); return `${y}-${pad(m)}`; };
export const monthLabel = (key, cal) => { const [y, m] = key.split("-").map(Number); return fmtDate(fromCal(y, m, 1, cal), { month: "long", year: "numeric" }); };

/** @param {{cal:string, today:string, markers:()=>Map<string,{kind:string,future:boolean}[]>, onPick:(iso:string|null)=>void, selected:()=>string|null}} o */
export function calendarCard(o) {
  const fa = lang() === "fa", cal = o.cal;
  o = { ...o };
  let ym = null;
  const grid = h("div", { class: "cal7", role: "grid" }), title = h("h2", { class: "cal7-title", "aria-live": "polite" });
  const shift = (n) => { let m = ym.m + n, y = ym.y; if (m < 1) { m = 12; y--; } if (m > 12) { m = 1; y++; } ym = { y, m }; o.onPick(null); draw(); };
  const prev = h("button", { type: "button", class: "icon-btn ring", "aria-label": t("prev"), onclick: () => shift(-1) }, icon(fa ? "right" : "left"));
  const next = h("button", { type: "button", class: "icon-btn ring", "aria-label": t("next"), onclick: () => shift(1) }, icon(fa ? "left" : "right"));
  const todayBtn = h("button", { type: "button", class: "btn ghost small", onclick: () => { ym = null; o.onPick(o.today); draw(); } }, t("today"));
  function draw() {
    if (!o.today) return;
    if (!ym) { const [y, m] = toCal(o.today, cal); ym = { y, m }; }
    const first = fromCal(ym.y, ym.m, 1, cal), len = monthLen(cal, ym.y, ym.m), marks = o.markers(), sel = o.selected();
    const off = fa ? (dateOf(first).getDay() + 1) % 7 : (dateOf(first).getDay() + 6) % 7;
    const dowBase = fa ? "2024-01-06" : "2024-01-01";
    const dows = Array.from({ length: 7 }, (_, i) => { const d = dateOf(dowBase); d.setDate(d.getDate() + i); return h("span", { class: "dow", "aria-hidden": "true" }, new Intl.DateTimeFormat(fa ? "fa-IR" : "en-GB", { weekday: "narrow" }).format(d)); });
    const cells = Array.from({ length: off }, () => h("span", { class: "off" }));
    for (let d = 1; d <= len; d++) {
      const iso = fromCal(ym.y, ym.m, d, cal), ms = marks.get(iso) || [], kinds = [...new Set(ms.map((x) => x.kind))].slice(0, 3), fut = ms.some((x) => x.future);
      cells.push(h("button", { type: "button", role: "gridcell", class: (iso === o.today ? "td " : "") + (fut ? "ev " : "") + (ms.length ? "has" : ""), "aria-pressed": String(iso === sel), "aria-label": fmtDate(iso, { dateStyle: "full" }), onclick: () => { o.onPick(iso === sel ? null : iso); draw(); } },
        num(d), ms.length && iso !== o.today ? h("span", { class: "dots" }, kinds.map((k) => h("i", { class: "k-" + k }))) : null));
    }
    title.textContent = fmtDate(first, { month: "long", year: "numeric" });
    grid.replaceChildren(...dows, ...cells);
  }
  draw();
  const el = h("section", { class: "panel cal7-card", "aria-label": t("nav_timeline") }, h("div", { class: "cal7-head" }, prev, title, next, todayBtn), grid);
  return { el, draw, setToday: (iso) => { o.today = iso; ym = null; } };
}
