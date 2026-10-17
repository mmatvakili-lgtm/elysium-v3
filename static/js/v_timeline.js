// خط زمانی مشترک: «مسیر» (محور عمودی ماه‌به‌ماه)، «تقویم» (نقطه‌های هر روز) و «ماه‌ها» (نمای کلی سفر شما).
// داده از /api/timeline می‌آید؛ نامه‌ی قفل‌شده و دلیل‌های آشکارنشده بدون متن هستند و گاوصندوق و چرخه اصلاً نیستند.
import { h, icon, empty, num, fmtDate, spinner } from "./ui.js";
import { t, lang, errMsg } from "./i18n.js";
import { api, S } from "./api.js";
import { g2j, j2g } from "./cal.js";
import { reveal } from "./fx.js";

const KINDS = ["memory", "letter", "event", "anniv", "milestone", "song", "reason", "keepsake", "feeling", "doodle", "pigeon"];
const pad = (n) => String(n).padStart(2, "0");
const dateOf = (iso) => new Date(iso + "T12:00:00");
const toCal = (iso, cal) => { const [y, m, d] = iso.split("-").map(Number); return cal === "jalali" ? g2j(y, m, d) : [y, m, d]; };
const fromCal = (y, m, d, cal) => { if (cal !== "jalali") return `${y}-${pad(m)}-${pad(d)}`; const [gy, gm, gd] = j2g(y, m, d); return `${gy}-${pad(gm)}-${pad(gd)}`; };
function monthLen(cal, y, m) {
  if (cal !== "jalali") return new Date(y, m, 0).getDate();
  if (m <= 6) return 31;
  if (m <= 11) return 30;
  const [jy, jm, jd] = g2j(...j2g(y, 12, 30).map(Number));
  return jy === y && jm === 12 && jd === 30 ? 30 : 29;
}
const ymKey = (iso, cal) => { const [y, m] = toCal(iso, cal); return `${y}-${pad(m)}`; };
const monthLabel = (key, cal) => { const [y, m] = key.split("-").map(Number); return fmtDate(fromCal(y, m, 1, cal), { month: "long", year: "numeric" }); };

export async function render(el, arg) {
  const cal = S.space?.calendar || "gregorian", fa = lang() === "fa";
  const TABS = ["path", "calendar", "months"];
  let tab = TABS.includes(arg) ? arg : "path", D = null, filter = null, ym = null, pickedDay = null;
  const seg = h("div", { class: "seg", role: "tablist" }, TABS.map((k) => h("button", { role: "tab", "aria-selected": String(tab === k), onclick: () => { location.hash = "#/timeline/" + k; } }, t("tl_tab_" + k))));
  const body = h("div", { class: "stack", style: { "margin-block-start": "14px" } });
  el.replaceChildren(seg, h("div", { class: "center" }, spinner()));
  try { D = await api.get("/api/timeline"); } catch (e) { el.replaceChildren(empty(errMsg(e.code, e.data))); return; }
  const shown = () => D.items.filter((i) => !filter || i.kind === filter);

  // ---------- متن یک مورد
  const title = (i) => {
    if (i.kind === "start") return t("tl_start", { name: i.title });
    if (i.kind === "milestone") return t("tl_milestone", { n: num(i.title) });
    if (i.kind === "anniv") return i.years ? t("tl_anniv_n", { n: num(i.years), title: i.title }) : i.title;
    if (i.kind === "letter") return i.locked ? t("tl_locked") : i.unlocked ? t("tl_unlocked", { title: i.title }) : i.title;
    if (i.kind === "reason" && i.hidden) return t("tl_hidden_reason");
    return i.title || t("tl_k_" + i.kind);
  };
  const row = (i) => h("a", { class: "tl-item k-" + i.kind + (i.locked || i.hidden ? " dim" : ""), href: i.route || "#/home" },
    i.thumb ? h("img", { class: "tl-thumb", src: i.thumb, alt: "", loading: "lazy" }) : h("span", { class: "tl-dot", "aria-hidden": "true" }, i.emoji || "•"),
    h("span", { class: "tl-txt" }, h("b", null, title(i)), h("small", null, [t("tl_k_" + i.kind), i.who && i.kind !== "milestone" ? i.who : "", fmtDate(i.date, { dateStyle: "medium" })].filter(Boolean).join(" · "))));

  // ---------- بالای صفحه: آمار + پیش‌رو + فیلتر
  function top() {
    const c = D.counts, stat = (v, l) => h("div", { class: "tl-stat" }, h("b", null, num(v)), h("span", null, t(l)));
    const stats = h("section", { class: "panel glass reveal tl-stats" }, D.days_together != null ? stat(D.days_together, "tl_days_together") : null,
      stat(c.memory || 0, "tl_st_memories"), stat(c.letter || 0, "tl_st_letters"), stat(c.song || 0, "tl_st_songs"));
    const up = D.upcoming.length ? h("section", { class: "panel glass reveal" }, h("h3", null, t("tl_upcoming")),
      h("div", { class: "tl-up" }, D.upcoming.map((u) => h("a", { class: "tl-upitem", href: u.route || "#/time" }, h("span", { class: "tl-dot" }, u.emoji || "✨"),
        h("span", { class: "tl-txt" }, h("b", null, u.kind === "milestone" ? t("tl_milestone", { n: num(u.title) }) : u.years ? t("tl_anniv_n", { n: num(u.years), title: u.title }) : u.title),
          h("small", null, t("tl_in_days", { n: num(u.days) }) + " · " + fmtDate(u.date, { dateStyle: "medium" })))))) ) : null;
    const chips = h("div", { class: "tl-chips", role: "group", "aria-label": t("tl_filter") }, [null, ...KINDS.filter((k) => c[k])].map((k) =>
      h("button", { class: "chip" + (filter === k ? " on" : ""), "aria-pressed": String(filter === k), onclick: () => { filter = k; paint(); } }, k ? t("tl_k_" + k) + " " + num(c[k]) : t("tl_filter_all"))));
    return [stats, up, chips];
  }

  // ---------- مسیر: محور عمودی گروه‌بندی‌شده به ماه و روز
  function pathView() {
    const list = shown();
    if (!list.length) return [empty(t("tl_empty"))];
    const months = new Map();
    list.forEach((i) => { const k = ymKey(i.date, cal); (months.get(k) || months.set(k, new Map()).get(k)); const days = months.get(k); (days.get(i.date) || days.set(i.date, []).get(i.date)).push(i); });
    return [...months].map(([k, days]) => h("section", { class: "panel glass reveal tl-month", id: "tl-" + k },
      h("h3", { class: "tl-mhead" }, monthLabel(k, cal), h("span", { class: "tl-mcount" }, num([...days.values()].reduce((a, b) => a + b.length, 0)))),
      h("div", { class: "tl-line" }, [...days].map(([d, its]) => h("div", { class: "tl-day" }, h("div", { class: "tl-dnum" }, num(toCal(d, cal)[2]), h("small", null, new Intl.DateTimeFormat(fa ? "fa-IR" : "en-GB", { weekday: "short" }).format(dateOf(d)))),
        h("div", { class: "tl-items" }, its.map(row)))))));
  }

  // ---------- تقویم
  function calendarView() {
    const by = new Map();
    shown().forEach((i) => (by.get(i.date) || by.set(i.date, []).get(i.date)).push(i));
    if (!ym) { const [y, m] = toCal(D.today, cal); ym = { y, m }; }
    const first = fromCal(ym.y, ym.m, 1, cal), len = monthLen(cal, ym.y, ym.m);
    const off = fa ? (dateOf(first).getDay() + 1) % 7 : (dateOf(first).getDay() + 6) % 7;
    const dowBase = fa ? "2024-01-06" : "2024-01-01";
    const dows = Array.from({ length: 7 }, (_, i) => { const d = dateOf(dowBase); d.setDate(d.getDate() + i); return h("div", { class: "cy-dow" }, new Intl.DateTimeFormat(fa ? "fa-IR" : "en-GB", { weekday: "narrow" }).format(d)); });
    const cells = Array.from({ length: off }, () => h("div", { class: "cy-cell off" }));
    for (let d = 1; d <= len; d++) {
      const iso = fromCal(ym.y, ym.m, d, cal), its = by.get(iso) || [], kinds = [...new Set(its.map((x) => x.kind))].slice(0, 3);
      cells.push(h("button", { class: "cy-cell tl-cell" + (its.length ? " has" : "") + (iso === D.today ? " today" : "") + (iso === pickedDay ? " sel" : "") + (iso > D.today ? " future" : ""), "aria-label": fmtDate(iso, { dateStyle: "full" }),
        onclick: () => { pickedDay = iso === pickedDay ? null : iso; paint(); } }, num(d), its.length ? h("span", { class: "tl-dots" }, kinds.map((k) => h("i", { class: "k-" + k }))) : null));
    }
    const shift = (n) => { let m = ym.m + n, y = ym.y; if (m < 1) { m = 12; y--; } if (m > 12) { m = 1; y++; } ym = { y, m }; pickedDay = null; paint(); };
    const dayList = pickedDay ? h("section", { class: "panel glass reveal" }, h("h3", null, fmtDate(pickedDay, { dateStyle: "full" })), (by.get(pickedDay) || []).length ? h("div", { class: "tl-items" }, by.get(pickedDay).map(row)) : h("p", { class: "muted" }, t("tl_day_empty"))) : null;
    return [h("section", { class: "panel glass reveal" },
      h("div", { class: "row spread cy-monthbar" }, h("button", { class: "icon-btn", "aria-label": t("prev"), onclick: () => shift(-1) }, icon(fa ? "right" : "left")),
        h("strong", null, fmtDate(first, { month: "long", year: "numeric" })), h("button", { class: "icon-btn", "aria-label": t("next"), onclick: () => shift(1) }, icon(fa ? "left" : "right"))),
      h("div", { class: "cy-cal" }, dows, cells),
      h("div", { class: "actions" }, h("button", { class: "btn ghost small", onclick: () => { ym = null; pickedDay = D.today; paint(); } }, t("today")))), dayList];
  }

  // ---------- ماه‌ها: کارت هر ماه با شمار و تصویر
  function monthsView() {
    const list = shown();
    if (!list.length) return [empty(t("tl_empty"))];
    const months = new Map();
    list.forEach((i) => { const k = ymKey(i.date, cal); (months.get(k) || months.set(k, []).get(k)).push(i); });
    const max = Math.max(...[...months.values()].map((v) => v.length));
    return [h("div", { class: "tl-months" }, [...months].map(([k, its]) => {
      const thumbs = its.filter((i) => i.thumb).slice(0, 3), kinds = {};
      its.forEach((i) => { kinds[i.kind] = (kinds[i.kind] || 0) + 1; });
      return h("a", { class: "panel glass tl-mcard reveal", href: "#/timeline/path", onclick: () => { filter = null; setTimeout(() => document.getElementById("tl-" + k)?.scrollIntoView({ behavior: "smooth", block: "start" }), 120); } },
        h("strong", null, monthLabel(k, cal)), h("div", { class: "tl-bar" }, h("i", { style: { width: Math.max(8, (its.length / max) * 100) + "%" } })),
        h("div", { class: "tl-mk" }, Object.entries(kinds).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([kk, n]) => h("span", null, (its.find((i) => i.kind === kk)?.emoji || "•") + " " + num(n)))),
        thumbs.length ? h("div", { class: "tl-thumbs" }, thumbs.map((i) => h("img", { src: i.thumb, alt: "", loading: "lazy" }))) : null);
    }))];
  }

  function paint() {
    seg.querySelectorAll("button").forEach((b, i) => b.setAttribute("aria-selected", String(TABS[i] === tab)));
    body.replaceChildren(...(tab === "path" ? [...top(), ...pathView()] : tab === "calendar" ? [...top(), ...calendarView()] : [...top(), ...monthsView()]));
    reveal(body);
  }
  el.replaceChildren(seg, body);
  paint();
}
