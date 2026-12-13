// چرخه: حلقه‌ی زنده، تقویم، بینش، همراه و تنظیمات.
// داده‌ی هر نفر مال خودش است و فقط با اجازه‌ی صریح (سطح اشتراک) به همراه می‌رسد؛ یادداشت‌ها هرگز.
import { h, icon, sheet, toast, confirmBox, empty, num, fmtDate, spinner, getCalendar, pwField } from "./ui.js";
import { t, lang, errMsg } from "./i18n.js";
import { api, S } from "./api.js";
import { dateField, g2j, j2g } from "./cal.js";
import { reveal } from "./fx.js";

const TABS = ["today", "calendar", "insights", "partner", "settings"];
const PH = ["menstrual", "follicular", "ovulation", "luteal"];
const SYMS = ["cramps", "headache", "backache", "bloating", "tender", "acne", "nausea", "fatigue", "cravings", "insomnia", "anxious", "irritable", "sad", "sensitive", "spotting", "sleepy", "dizzy"];
const MOODS = ["😖", "😔", "😐", "🙂", "😄"];
const PH_VAR = { menstrual: "var(--ph-menstrual)", follicular: "var(--ph-follicular)", ovulation: "var(--ph-ovulation)", luteal: "var(--ph-luteal)",
  period: "var(--ph-menstrual)", bright: "var(--ph-follicular)", calm: "var(--ph-luteal)", pms: "var(--ph-luteal)" };
const STATE_EMOJI = { period: "🌸", bright: "✨", calm: "🌿", pms: "🫧" };
const CARE = { period: ["hug", "tea", "rest"], pms: ["hug", "rest", "tea"], calm: ["hug", "rest"], bright: ["energy", "hug"] };
const CARE_EMOJI = { hug: "🫂", tea: "🍫", rest: "🌙", energy: "✨" };
const NS = "http://www.w3.org/2000/svg";

// ---------------------------------------------------------------- ابزارهای تاریخ و SVG
const pad = (n) => String(n).padStart(2, "0");
const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dateOf = (iso) => new Date(iso + "T12:00:00");
const addDays = (iso, n) => { const d = dateOf(iso); d.setDate(d.getDate() + n); return isoOf(d); };
const diffDays = (a, b) => Math.round((dateOf(a) - dateOf(b)) / 86400000);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const fix1 = (v) => num(Math.round(v * 10) / 10);

function svg(tag, attrs, ...kids) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) if (v != null) el.setAttribute(k, String(v));
  kids.forEach((c) => c != null && el.append(c.nodeType ? c : document.createTextNode(String(c))));
  return el;
}

// زمان محلیِ صاحب‌حساب (همان منطقه‌ای که سرور «امروز» را با آن می‌سنجد)
function nowIn(tz) {
  try {
    const o = {};
    new Intl.DateTimeFormat("en-CA", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
      .formatToParts(new Date()).forEach((p) => { o[p.type] = p.value; });
    return { iso: `${o.year}-${o.month}-${o.day}`, sec: (+o.hour % 24) * 3600 + +o.minute * 60 + +o.second };
  } catch { const d = new Date(); return { iso: isoOf(d), sec: d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds() }; }
}
const clock = (secs) => { secs = Math.max(0, Math.floor(secs)); const d = Math.floor(secs / 86400), r = secs % 86400; return (d ? `${d}d ` : "") + `${pad(Math.floor(r / 3600))}:${pad(Math.floor((r % 3600) / 60))}:${pad(r % 60)}`; };

// تقویم فضا (جلالی یا میلادی)
const toCal = (iso, cal) => { const [y, m, d] = iso.split("-").map(Number); return cal === "jalali" ? g2j(y, m, d) : [y, m, d]; };
const fromCal = (y, m, d, cal) => { if (cal !== "jalali") return `${y}-${pad(m)}-${pad(d)}`; const [gy, gm, gd] = j2g(y, m, d); return `${gy}-${pad(gm)}-${pad(gd)}`; };
function monthLen(cal, y, m) {
  if (cal !== "jalali") return new Date(y, m, 0).getDate();
  if (m <= 6) return 31;
  if (m <= 11) return 30;
  const [jy, jm, jd] = g2j(...j2g(y, 12, 30).map(Number));
  return jy === y && jm === 12 && jd === 30 ? 30 : 29;
}

// ---------------------------------------------------------------- نمای اصلی
export async function render(el, arg) {
  const male = S.user.gender === "male";          // مردها چرخه‌ی شخصی ندارند: فقط وضعیت همراه + تنظیمات یادآوری
  const tabs = male ? ["partner", "settings"] : TABS.filter((k) => k !== "partner" || S.partner);
  let tab = tabs.includes(arg) ? arg : male ? "partner" : "today";
  let D = null, PC = { shared: false }, timers = [], ym = null, busy = false;
  const mkSeg = () => h("div", { class: "seg cy-tabs", role: "tablist" }, tabs.map((k) => h("button", { role: "tab", "aria-selected": String(tab === k), onclick: () => { location.hash = "#/cycle/" + k; } }, t("cytab_" + k))));
  let seg = mkSeg();
  const body = h("div", { class: "stack", style: { "margin-block-start": "14px" } });
  const stop = () => { timers.forEach(clearInterval); timers = []; };

  async function load() {
    const [d, p] = await Promise.all([api.get("/api/cycle"), S.partner ? api.get("/api/cycle/partner").catch(() => ({ shared: false })) : Promise.resolve({ shared: false })]);
    D = d; PC = p;
  }
  const paint = () => { stop(); body.replaceChildren(...build()); reveal(body); };
  async function act(fn, okMsg) {
    if (busy) return false;
    busy = true;
    try { D = await fn(); if (okMsg) toast(okMsg); paint(); return true; } catch (e) { toast(errMsg(e.code, e.data), true); return false; } finally { busy = false; }
  }
  const save = (patch) => act(() => api.put("/api/cycle/settings", patch));
  const logDay = (day, f) => act(() => api.put("/api/cycle/log/" + day, { flow: f.flow ?? null, mood: f.mood ?? null, energy: f.energy ?? null, pain: f.pain ?? null, symptoms: [...(f.symptoms || [])], note: f.note || "" }));

  // ------------------------------------------------------------ شروع (معرفی و فعال‌سازی)
  function onboarding() {
    const cal = S.space?.calendar || "gregorian";
    const df = dateField(cal, addDays(D.today, -5));
    let cyc = [28, 28], per = [5, 5];
    const cycStep = rangeStepper(28, 28, 18, 60, (a, b) => { cyc = [a, b]; }), perStep = rangeStepper(5, 5, 2, 20, (a, b) => { per = [a, b]; });
    const go = h("button", { class: "btn", onclick: async () => {
      const day = df.value;
      if (!day || day > D.today) return toast(errMsg("bad_date"), true);
      if (!(await act(() => api.put("/api/cycle/settings", { enabled: true, cycle_min: cyc[0], cycle_max: cyc[1], period_min: per[0], period_max: per[1] })))) return;
      await act(() => api.post("/api/cycle/period", { start_day: day }));
    } }, icon("moon"), t("cy_start"));
    return h("section", { class: "panel glass reveal cy-intro" },
      h("div", { class: "cy-orb", "aria-hidden": "true" }, icon("moon")),
      h("h2", null, t("cy_intro_title")), h("p", { class: "muted" }, t("cy_intro_text")),
      h("ul", { class: "cy-points" }, ["cy_pt_private", "cy_pt_predict", "cy_pt_share"].map((k) => h("li", null, icon("check"), t(k)))),
      h("div", { class: "field" }, h("label", null, t("cy_last_start")), df.el),
      h("div", { class: "field" }, h("label", null, t("cy_typ_cycle")), cycStep, h("span", { class: "hint" }, t("cy_range_hint"))),
      h("div", { class: "field" }, h("label", null, t("cy_typ_period")), perStep),
      h("div", { class: "actions" }, ...(S.partner ? [h("a", { class: "btn", href: "#/cycle/partner" }, icon("heart"), t("cy_just_partner")), (go.classList.add("ghost"), go)] : [go])), h("p", { class: "hint" }, t("cy_disclaimer")),
      h("button", { class: "btn ghost small", onclick: async () => { try { await api.patch("/api/profile", { gender: "male" }); S.user.gender = "male"; stop(); location.hash = "#/cycle/partner"; render(el, "partner"); } catch (e) { toast(errMsg(e.code, e.data), true); } } }, t("cy_i_am_male")));
  }

  function stepper(value, min, max, onchange) {
    const val = h("b", null, num(value));
    const set = (v, silent) => { value = clamp(v, min, max); val.textContent = num(value); if (!silent) onchange(value); };
    const el = h("div", { class: "cy-step" }, h("button", { class: "icon-btn", type: "button", "aria-label": "−", onclick: () => set(value - 1) }, "−"), val,
      h("button", { class: "icon-btn", type: "button", "aria-label": "+", onclick: () => set(value + 1) }, "+"));
    el.set = set;
    return el;
  }

  // «از … تا …»: دو شمارنده که همیشه min ≤ max می‌مانند. onchange(lo, hi) فقط با دستِ کاربر صدا زده می‌شود.
  function rangeStepper(lo, hi, min, max, onchange) {
    let a, b;
    const fire = () => onchange(a.v, b.v);
    a = stepper(lo, min, max, (v) => { a.v = v; if (v > b.v) { b.v = v; b.set(v, true); } fire(); });
    b = stepper(hi, min, max, (v) => { b.v = v; if (v < a.v) { a.v = v; a.set(v, true); } fire(); });
    a.v = clamp(lo, min, max); b.v = clamp(hi, min, max);
    const el = h("div", { class: "cy-rangesteps" }, h("span", { class: "sep" }, t("cy_from")), a, h("span", { class: "sep" }, t("cy_to")), b);
    el.setBoth = (x, y) => { a.v = x; b.v = y; a.set(x, true); b.set(y, true); };
    return el;
  }

  // ------------------------------------------------------------ امروز: حلقه‌ی زنده
  function ringSvg(st) {
    const R = 118, C = 2 * Math.PI * R, L = st.cycle_len, GAP = 6;
    const root = svg("svg", { viewBox: "0 0 300 300", class: "cy-ring", role: "img", "aria-label": t("cy_ring_label", { phase: t("ph_" + st.phase), d: num(st.day), n: num(L) }) });
    root.append(svg("circle", { cx: 150, cy: 150, r: R, class: "cy-track" }));
    st.segments.forEach((s) => {
      const len = ((s.to - s.from + 1) / L) * C, from = ((s.from - 1) / L) * C, dash = Math.max(1, len - GAP);
      root.append(svg("circle", { cx: 150, cy: 150, r: R, class: `cy-arc ${s.phase}` + (s.phase === st.phase ? " on" : ""), "stroke-dasharray": `${dash} ${C - dash}`,
        "stroke-dashoffset": String(-(from + GAP / 2)), transform: "rotate(-90 150 150)" }));
    });
    if (st.ovulation_day) {                                    // فقط وقتی کاربر تخمین‌های باروری را روشن کرده
      const a = ((st.ovulation_day - 0.5) / L) * 2 * Math.PI - Math.PI / 2;
      root.append(svg("circle", { cx: 150 + R * Math.cos(a), cy: 150 + R * Math.sin(a), r: 4, class: "cy-star" }));
    }
    const marker = svg("g", { class: "cy-marker" }, svg("circle", { cx: 150, cy: 150 - R, r: 9, class: "cy-pulse" }), svg("circle", { cx: 150, cy: 150 - R, r: 9, class: "cy-dot" }));
    root.append(marker);
    const place = (frac) => marker.setAttribute("transform", `rotate(${(clamp((st.day - 1 + frac) / L, 0, 0.9985) * 360).toFixed(2)} 150 150)`);
    return { root, place };
  }

  function todayView() {
    const st = D.state;
    if (!st.has_data) return startPeriodCard();
    const tz = S.user.tz || "UTC", cal = S.space?.calendar || "gregorian";
    const { root, place } = ringSvg(st);
    const lbl = h("div", { class: "cy-phase" }, t("ph_" + st.phase));
    const nextLabel = h("div", { class: "cy-next-l" }), nextClock = h("div", { class: "cy-clock ltr" }), nextDate = h("div", { class: "hint" });
    const hero = h("section", { class: "cy-hero reveal", style: { "--ph": PH_VAR[st.phase] } },
      h("div", { class: "cy-ringwrap" }, root, h("div", { class: "cy-center" }, lbl, h("div", { class: "cy-day" }, num(st.day)), h("div", { class: "cy-sub" }, t("cy_of", { n: num(st.cycle_len) })))),
      h("div", { class: "cy-next" }, nextLabel, nextClock, nextDate),
      h("div", { class: "cy-chips" }, h("span", { class: "chip" }, t("cy_phase_day", { d: num(st.phase_day), n: num(st.phase_len) })),
        h("span", { class: "chip" }, t("cy_window", { n: num(st.spread) })), st.variable ? h("span", { class: "chip" }, t("cy_range", { a: num(st.range[0]), b: num(st.range[1]) })) : null,
        st.model?.pattern ? h("span", { class: "chip" }, t("cy_pat_" + st.model.pattern)) : null,
        h("span", { class: "chip" }, t("cy_conf_" + (st.confidence || "learning"))), st.cycles_learned ? h("span", { class: "chip" }, t("cy_learned", { n: num(st.cycles_learned) })) : null));
    let rolled = false;
    const tick = () => {
      const now = nowIn(tz), left = diffDays(st.next_start, now.iso);
      place(now.sec / 86400);
      if (now.iso !== D.today && !rolled) { rolled = true; load().then(paint).catch(() => {}); return; }     // نیمه‌شب: امروز عوض شد
      if (left > 0) { nextLabel.textContent = t("cy_next_in"); nextClock.textContent = clock((left - 1) * 86400 + (86400 - now.sec)); }
      else if (left === 0) { nextLabel.textContent = t("cy_next_today"); nextClock.textContent = ""; }
      else { nextLabel.textContent = t("cy_late_n", { n: num(-left) }); nextClock.textContent = ""; }
      nextDate.textContent = t("cy_expected", { date: fmtDate(st.next_start, { dateStyle: "full" }) });
    };
    tick();
    timers.push(setInterval(tick, 1000));

    const lg = D.logs.find((x) => x.day === D.today) || {};
    const moods = h("div", { class: "cy-moods", role: "group", "aria-label": t("cy_mood_now") }, MOODS.map((e, i) =>
      h("button", { class: "cy-mood", "aria-pressed": String(lg.mood === i + 1), "aria-label": t("cmood_" + (i + 1)), title: t("cmood_" + (i + 1)), onclick: () => logDay(D.today, { ...lg, mood: lg.mood === i + 1 ? null : i + 1 }) }, e)));
    const act1 = st.open_period_id && st.ongoing
      ? h("button", { class: "btn", onclick: () => act(() => api.post("/api/cycle/period/end", {}), t("saved")) }, icon("check"), t("cy_end_period"))
      : h("button", { class: "btn", onclick: () => act(() => api.post("/api/cycle/period", { start_day: D.today }), t("saved")) }, icon("drop"), t("cy_start_today"));
    const notes = [];
    if (st.late >= 1) notes.push(h("div", { class: "cy-note" }, icon("heart"), t("cy_late_note", { n: num(st.late) })));
    else if (st.pms) notes.push(h("div", { class: "cy-note" }, icon("sparkle"), t("cy_pms_note")));
    if (st.stale) notes.push(h("div", { class: "cy-note" }, icon("clock"), t("hint_stale")));
    const ins = D.insights?.by_phase?.[st.phase];
    const personal = ins && ins.n >= 3 ? h("p", { class: "cy-personal" }, t("cy_personal", { mood: ins.mood ? fix1(ins.mood) : "–", energy: ins.energy ? fix1(ins.energy) : "–", pain: ins.pain != null ? fix1(ins.pain) : "–" })) : null;
    return h("div", { class: "stack" }, hero, ...notes,
      h("section", { class: "panel glass reveal" }, h("h3", null, t("cy_mood_now")), moods,
        h("div", { class: "actions cy-actions" }, h("button", { class: "btn ghost", onclick: () => logSheet(D.today) }, icon("pen"), t("cy_log_full")), act1),
        S.partner ? h("p", { class: "hint" }, D.settings.share_level >= 2 ? t("cy_mood_shared", { name: S.partner.display_name || "" }) : t("cy_mood_shared_off", { name: S.partner.display_name || "" })) : null,
        h("div", { class: "actions cy-actions" }, h("button", { class: "cy-link", onclick: () => periodSheet() }, t("cy_other_date")),
          D.periods.length ? h("button", { class: "cy-link", onclick: () => periodSheet(D.periods[D.periods.length - 1]) }, t("cy_edit_period")) : null)),
      h("section", { class: "panel glass reveal", style: { "--ph": PH_VAR[st.phase] } }, h("h3", { class: "cy-h" }, h("i", { class: "cy-dotl" }), t("cy_expect_title")),
        h("p", null, t("phd_" + st.phase)), personal),
      h("p", { class: "hint" }, t("cy_disclaimer")));
  }

  function startPeriodCard() {
    return h("section", { class: "panel glass reveal" }, h("h3", null, t("cy_first_title")), h("p", { class: "muted" }, t("cy_first_text")),
      h("div", { class: "actions" }, h("button", { class: "btn", onclick: () => act(() => api.post("/api/cycle/period", { start_day: D.today }), t("saved")) }, icon("drop"), t("cy_start_today")),
        h("button", { class: "btn ghost", onclick: () => periodSheet() }, t("cy_other_date"))));
  }

  // ------------------------------------------------------------ برگه‌ها
  function periodSheet(p) {                                     // p داده شود = ویرایش همان پریود (روز شروع، روز پایان، یا «هنوز تمام نشده»)
    const cal = S.space?.calendar || "gregorian";
    const a = dateField(cal, p ? p.start : D.today), b = dateField(cal, p ? (p.end || D.today) : null);
    const useEnd = h("input", { type: "checkbox" });
    if (p && p.end) useEnd.checked = true;
    const s = sheet(p ? t("cy_edit_period") : t("cy_other_date"), h("form", { class: "stack", onsubmit: async (e) => {
      e.preventDefault();
      const body = { start_day: a.value, end_day: useEnd.checked ? b.value : null };
      if (await act(() => p ? api.patch("/api/cycle/period/" + p.id, body) : api.post("/api/cycle/period", body), t("saved"))) s.close();
    } }, h("div", { class: "field" }, h("label", null, t("cy_period_start")), a.el),
      h("label", { class: "row" }, useEnd, t("cy_period_has_end")), h("div", { class: "field" }, h("label", null, t("cy_period_end")), b.el),
      h("div", { class: "actions" }, h("button", { class: "btn", type: "submit" }, t("save")))));
  }

  function picker(values, cur, onpick, labelOf) {
    const row = h("div", { class: "cy-pick", role: "group" });
    const draw = () => row.replaceChildren(...values.map((v) => h("button", { type: "button", class: "cy-opt", "aria-pressed": String(cur === v), onclick: () => { cur = cur === v ? null : v; onpick(cur); draw(); } }, labelOf(v))));
    draw();
    return row;
  }

  function logSheet(day) {
    if (day > D.today) return futureSheet(day);
    const lg = D.logs.find((x) => x.day === day) || {};
    const f = { flow: lg.flow ?? null, mood: lg.mood ?? null, energy: lg.energy ?? null, pain: lg.pain ?? null, symptoms: new Set(lg.symptoms || []), note: lg.note || "" };
    const chips = h("div", { class: "cy-chips cy-symptoms" });
    const drawChips = () => chips.replaceChildren(...SYMS.map((k) => h("button", { type: "button", class: "cy-chip", "aria-pressed": String(f.symptoms.has(k)), onclick: () => { f.symptoms.has(k) ? f.symptoms.delete(k) : f.symptoms.add(k); drawChips(); } }, t("sym_" + k))));
    drawChips();
    const note = h("textarea", { rows: 3, maxlength: 500, placeholder: t("cy_note_ph"), "aria-label": t("cy_note_ph") }, f.note);
    const cover = D.periods.find((p) => p.start <= day && (p.end ? p.end >= day : diffDays(day, p.start) < 14));
    const extra = [];
    if (!cover) extra.push(h("button", { class: "btn ghost small", type: "button", onclick: async () => { if (await act(() => api.post("/api/cycle/period", { start_day: day }), t("saved"))) s.close(); } }, icon("drop"), t("cy_start_here")));
    if (cover) extra.push(h("button", { class: "btn ghost small", type: "button", onclick: () => { s.close(); periodSheet(cover); } }, icon("pen"), t("cy_edit_period")));
    if (cover && cover.start === day) extra.push(h("button", { class: "btn ghost small", type: "button", onclick: async () => { if (await confirmBox(t("cy_del_period_q"))) { await act(() => api.del("/api/cycle/period/" + cover.id)); s.close(); } } }, icon("trash"), t("cy_del_period")));
    if (cover && cover.start < day && cover.end !== day && diffDays(day, cover.start) < 20) extra.push(h("button", { class: "btn ghost small", type: "button", onclick: async () => { if (await act(() => api.patch("/api/cycle/period/" + cover.id, { end_day: day }), t("saved"))) s.close(); } }, icon("check"), t("cy_end_here")));
    const s = sheet(fmtDate(day, { dateStyle: "full" }), h("form", { class: "stack cy-form", onsubmit: async (e) => {
      e.preventDefault(); f.note = note.value;
      if (await logDay(day, f)) { s.close(); toast(t("saved")); }
    } },
      h("div", { class: "field" }, h("label", null, t("cy_flow")), picker([0, 1, 2, 3], f.flow, (v) => { f.flow = v; }, (v) => t("flow_" + v))),
      h("div", { class: "field" }, h("label", null, t("cy_mood")), picker([1, 2, 3, 4, 5], f.mood, (v) => { f.mood = v; }, (v) => MOODS[v - 1])),
      h("div", { class: "field" }, h("label", null, t("cy_energy")), picker([1, 2, 3, 4, 5], f.energy, (v) => { f.energy = v; }, (v) => num(v))),
      h("div", { class: "field" }, h("label", null, t("cy_pain")), picker([0, 1, 2, 3, 4, 5], f.pain, (v) => { f.pain = v; }, (v) => num(v))),
      h("div", { class: "field" }, h("label", null, t("cy_symptoms")), chips),
      h("div", { class: "field" }, h("label", null, t("cy_note")), note, h("span", { class: "hint" }, t("cy_note_private"))),
      extra.length ? h("div", { class: "actions cy-extra" }, extra) : null,
      h("div", { class: "actions" }, lg.day ? h("button", { class: "btn ghost", type: "button", onclick: async () => { if (await act(() => api.del("/api/cycle/log/" + day))) s.close(); } }, t("delete")) : null,
        h("button", { class: "btn", type: "submit" }, t("save")))));
  }

  function futureSheet(day) {
    const st = D.state;
    const inPred = (st.predictions || []).some((p) => p.start <= day && day <= p.end);
    const inWin = (st.predictions || []).some((p) => p.from <= day && day <= p.to);
    const hx = (st.heat || []).find((x) => x.d === day);
    sheet(fmtDate(day, { dateStyle: "full" }), h("div", { class: "stack" }, h("p", null, inPred ? t("cy_day_pred") : inWin ? t("cy_day_window") : t("cy_day_future")),
      hx ? h("p", null, t("cy_day_prob", { p: num(Math.round(hx.p * 100)) })) : null, h("p", { class: "hint" }, t("cy_disclaimer"))));
  }

  // ------------------------------------------------------------ تقویم
  function daySets() {
    const st = D.state, P = st.has_data ? st.period_len : D.settings.avg_period;
    const period = new Set(), pred = new Set(), soft = new Set(), heat = new Map(), fert = new Set(), peak = new Set(), logs = new Set(D.logs.map((x) => x.day));
    const range = (a, b, set) => { for (let i = 0; i <= Math.min(diffDays(b, a), 40); i++) set.add(addDays(a, i)); };
    D.periods.forEach((p) => range(p.start, p.end || addDays(p.start, Math.min(P, diffDays(D.today, p.start) + 1) - 1), period));
    (st.predictions || []).forEach((p) => { range(p.start, p.end, pred); if (p.end_hi && p.end_hi > p.end) range(addDays(p.end, 1), p.end_hi, soft); });
    (st.heat || []).forEach((x) => heat.set(x.d, x));
    (st.fertile || []).forEach((f) => { range(f.from, f.to, fert); peak.add(f.peak); });
    return { period, pred, soft, heat, fert, peak, logs };
  }

  function calendarView() {
    const cal = S.space?.calendar || "gregorian", sets = daySets();
    if (!ym) { const [y, m] = toCal(D.today, cal); ym = { y, m }; }
    const first = fromCal(ym.y, ym.m, 1, cal), len = monthLen(cal, ym.y, ym.m), fa = lang() === "fa";
    const off = fa ? (dateOf(first).getDay() + 1) % 7 : (dateOf(first).getDay() + 6) % 7;          // هفته‌ی ایرانی از شنبه، میلادی از دوشنبه
    const dowBase = fa ? "2024-01-06" : "2024-01-01";
    const dows = Array.from({ length: 7 }, (_, i) => h("div", { class: "cy-dow" }, new Intl.DateTimeFormat(fa ? "fa-IR" : "en-GB", { weekday: "narrow" }).format(dateOf(addDays(dowBase, i)))));
    const cells = Array.from({ length: off }, () => h("div", { class: "cy-cell off" }));
    for (let d = 1; d <= len; d++) {
      const iso = fromCal(ym.y, ym.m, d, cal);
      const hx = !sets.period.has(iso) ? sets.heat.get(iso) : null;
      const cls = ["cy-cell", sets.period.has(iso) ? "period" : "", sets.pred.has(iso) && !sets.period.has(iso) ? "pred" : "", sets.soft.has(iso) && !sets.period.has(iso) && !sets.pred.has(iso) ? "pred-soft" : "",
        hx ? "heat" : "", hx && hx.h >= 0.95 ? "pk" : "", sets.fert.has(iso) ? "fertile" : "", sets.peak.has(iso) ? "peak" : "",
        iso === D.today ? "is-today" : "", sets.logs.has(iso) ? "logged" : "", iso > D.today ? "future" : ""].filter(Boolean).join(" ");
      cells.push(h("button", { class: cls, style: hx ? { "--heat": hx.h } : null, "aria-label": fmtDate(iso, { dateStyle: "full" }), onclick: () => logSheet(iso) }, num(d)));
    }
    const shift = (n) => { let m = ym.m + n, y = ym.y; if (m < 1) { m = 12; y--; } if (m > 12) { m = 1; y++; } ym = { y, m }; paint(); };
    const legend = [["period", "cy_lg_period"], ["pred", "cy_lg_pred"], D.state.heat?.length ? ["heat", "cy_lg_heat"] : null, D.settings.show_fertile ? ["fertile", "cy_lg_fertile"] : null, ["logged", "cy_lg_logged"]].filter(Boolean)
      .map(([k, l]) => h("span", { class: "cy-lg" }, h("i", { class: "cy-sw " + k }), t(l)));
    return h("section", { class: "panel glass reveal" },
      h("div", { class: "row spread cy-monthbar" }, h("button", { class: "icon-btn", "aria-label": t("prev"), onclick: () => shift(-1) }, icon(fa ? "right" : "left")),
        h("strong", null, fmtDate(first, { month: "long", year: "numeric" })),
        h("button", { class: "icon-btn", "aria-label": t("next"), onclick: () => shift(1) }, icon(fa ? "left" : "right"))),
      h("div", { class: "cy-cal" }, dows, cells), h("div", { class: "cy-legend" }, legend),
      h("div", { class: "actions" }, h("button", { class: "btn ghost small", onclick: () => { ym = null; paint(); } }, t("today")), h("button", { class: "btn small", onclick: () => periodSheet() }, icon("drop"), t("cy_other_date"))),
      h("p", { class: "hint" }, t("cy_cal_hint")));
  }

  // ------------------------------------------------------------ بینش‌ها
  function curveChart(ins, st) {
    const W = 320, H = 170, X0 = 14, X1 = 8, Y0 = 12, Y1 = 26, n = ins.by_day.length;
    const x = (d) => X0 + ((d - 1) / Math.max(1, n - 1)) * (W - X0 - X1), step = (W - X0 - X1) / Math.max(1, n - 1);
    const y = (v) => Y0 + ((5 - v) / 4) * (H - Y0 - Y1);
    const root = svg("svg", { viewBox: `0 0 ${W} ${H}`, class: "cy-chart", role: "img", "aria-label": t("cy_chart_label") });
    st.segments.forEach((s) => root.append(svg("rect", { x: Math.max(0, x(s.from) - step / 2), y: Y0 - 6, width: (s.to - s.from + 1) * step, height: H - Y1 - Y0 + 6, class: "cy-band " + s.phase })));
    ins.by_day.forEach((r) => { if (r.pain) root.append(svg("rect", { x: x(r.day) - step * 0.35, y: H - Y1 - (r.pain / 5) * (H - Y0 - Y1) * 0.8, width: step * 0.7, height: (r.pain / 5) * (H - Y0 - Y1) * 0.8, class: "cy-bar" })); });
    const path = (key) => { let d = "", pen = false; ins.by_day.forEach((r) => { const v = r[key]; if (v == null) { pen = false; return; } d += `${pen ? "L" : "M"}${x(r.day).toFixed(1)} ${y(v).toFixed(1)}`; pen = true; }); return d; };
    root.append(svg("path", { d: path("energy"), class: "cy-line energy" }), svg("path", { d: path("mood"), class: "cy-line mood" }));
    [1, 7, 14, 21, n].filter((v, i, a) => v <= n && a.indexOf(v) === i).forEach((d) => root.append(svg("text", { x: x(d), y: H - 8, "text-anchor": "middle" }, num(d))));
    return root;
  }

  // «بازه‌ی چرخه»: بازه‌ی واردشده، بازه‌ی دیده‌شده، توزیع احتمال چرخه‌ی بعدی و پیشنهاد اصلاح بازه
  function rangeCard(st, s) {
    const ur = s.user_range, kids = [h("h3", null, t("cy_range_title"))];
    const line = (l, v) => h("div", { class: "row spread" }, h("span", { class: "muted" }, l), h("b", null, v));
    kids.push(line(t("cy_range_entered"), ur ? `${num(ur[0])}–${num(ur[1])}` : "–"));
    kids.push(line(t("cy_range_seen"), s.min != null ? `${num(s.min)}–${num(s.max)}` : "–"));
    kids.push(line(t("cy_range_next"), st.variable ? `${num(st.range[0])}–${num(st.range[1])}` : num(st.cycle_len)));
    const dist = st.model?.dist;
    if (st.variable && dist && dist.length > 1) {
      const W = 320, H = 96, top = Math.max(...dist.map((d) => d[1])), bw = (W - 20) / dist.length;
      const g = svg("svg", { viewBox: `0 0 ${W} ${H}`, class: "cy-dist", role: "img", "aria-label": t("cy_dist_title") });
      dist.forEach(([L, p], i) => {
        const hh = Math.max(2, (p / top) * (H - 26)), x = 10 + i * bw;
        g.append(svg("rect", { x: x + 1, y: H - 16 - hh, width: Math.max(2, bw - 2), height: hh, rx: 3, class: "bar" + (L >= st.model.q25 && L <= st.model.q75 ? " in" : "") }));
        if (dist.length <= 16 || i % 2 === 0) g.append(svg("text", { x: x + bw / 2, y: H - 4, "text-anchor": "middle" }, num(L)));
      });
      kids.push(h("h4", null, t("cy_dist_title")), g, h("p", { class: "hint" }, t("cy_dist_hint")));
    }
    const sug = s.suggest_range;
    if (sug && (!ur || ur[0] !== sug[0] || ur[1] !== sug[1]) && (!ur || (D.hints || []).includes("range_off")))
      kids.push(h("div", { class: "cy-suggest" }, h("span", null, t("cy_suggest", { a: num(sug[0]), b: num(sug[1]) })),
        h("button", { class: "btn small", onclick: () => save({ cycle_min: sug[0], cycle_max: sug[1] }) }, t("cy_suggest_apply"))));
    return h("section", { class: "panel glass reveal cy-range" }, ...kids);
  }

  function insightsView() {
    const st = D.state, s = D.stats, ins = D.insights, out = [];
    if (!st.has_data) return startPeriodCard();
    const stat = (v, l) => h("div", { class: "cy-stat" }, h("b", null, v), h("span", null, l));
    out.push(h("section", { class: "panel glass reveal" }, h("div", { class: "cy-stats" },
      stat(s.avg ? fix1(s.avg) : num(st.cycle_len), t("cy_st_len")), stat(num(s.avg_period), t("cy_st_period")),
      stat(s.regularity ? t("reg_" + s.regularity) : "–", t("cy_st_reg")), stat(num(s.total_periods), t("cy_st_count")))));
    out.push(rangeCard(st, s));
    if (s.lengths.length) {
      const W = 320, H = 110, max = Math.max(...s.lengths, st.cycle_len) + 4, bw = Math.min(34, 260 / s.lengths.length);
      const g = svg("svg", { viewBox: `0 0 ${W} ${H}`, class: "cy-chart", role: "img", "aria-label": t("cy_lens_title") });
      s.lengths.forEach((v, i) => {
        const x = 20 + i * ((W - 40) / s.lengths.length) + ((W - 40) / s.lengths.length - bw) / 2, hh = (v / max) * (H - 28);
        g.append(svg("rect", { x, y: H - 18 - hh, width: bw, height: hh, rx: 6, class: "cy-lenbar" }), svg("text", { x: x + bw / 2, y: H - 5, "text-anchor": "middle" }, num(v)));
      });
      out.push(h("section", { class: "panel glass reveal" }, h("h3", null, t("cy_lens_title")), g));
    }
    if (ins && ins.ready) {
      out.push(h("section", { class: "panel glass reveal" }, h("h3", null, t("cy_curve_title")), curveChart(ins, st),
        h("div", { class: "cy-legend" }, h("span", { class: "cy-lg" }, h("i", { class: "cy-sw mood" }), t("cy_mood")), h("span", { class: "cy-lg" }, h("i", { class: "cy-sw energy" }), t("cy_energy")), h("span", { class: "cy-lg" }, h("i", { class: "cy-sw pain" }), t("cy_pain")))));
      out.push(h("div", { class: "cy-phases" }, PH.filter((p) => ins.by_phase[p].n > 0).map((p) => {
        const v = ins.by_phase[p];
        return h("section", { class: "panel glass reveal cy-phasecard", style: { "--ph": PH_VAR[p] } }, h("h4", null, h("i", { class: "cy-dotl" }), t("ph_" + p)),
          h("div", { class: "cy-avgs" }, h("span", null, v.mood ? MOODS[clamp(Math.round(v.mood), 1, 5) - 1] + " " + fix1(v.mood) : "–"), h("span", null, "⚡ " + (v.energy ? fix1(v.energy) : "–")), h("span", null, "🌀 " + (v.pain != null ? fix1(v.pain) : "–"))),
          v.top.length ? h("div", { class: "cy-chips" }, v.top.map((k) => h("span", { class: "chip" }, t("sym_" + k)))) : null);
      })));
    } else out.push(h("section", { class: "panel glass reveal" }, h("h3", null, t("cy_curve_title")), h("p", { class: "muted" }, t("cy_need_logs", { n: num(Math.max(0, 7 - (ins ? ins.n_logs : 0))) }))));
    if (D.hints.length) out.push(h("section", { class: "panel glass reveal" }, h("h3", null, t("cy_hints_title")), h("ul", { class: "cy-hints" }, D.hints.map((k) => h("li", null, t("hint_" + k)))), h("p", { class: "hint" }, t("cy_disclaimer"))));
    return h("div", { class: "stack" }, ...out);
  }

  // ------------------------------------------------------------ همراه
  // سمتِ بیننده: «من از وضعیت همراهم یادآور می‌خوام؟» (مستقل از اینکه خودم ردیابی می‌کنم یا نه)
  function watchPanel() {
    if (!S.partner || S.partner.gender === "male" || PC.partner_is_male) return null;
    const name = S.partner.display_name || "", linked = !!S.user.tg_linked;
    const i = h("input", { type: "checkbox", checked: !!D.settings.watch_partner });
    i.addEventListener("change", () => save({ watch_partner: i.checked }));
    return h("section", { class: "panel glass reveal" }, h("h3", null, t("cy_watch_title")),
      !linked ? h("p", { class: "muted" }, t("cy_need_tg"), " ", h("a", { href: "#/settings/telegram" }, t("cy_connect_tg"))) : null,
      h("label", { class: "switch" }, h("span", null, t("cy_watch_label", { name }), h("span", { class: "hint", style: { display: "block" } }, t("cy_watch_hint", { name }))), i),
      PC.shared ? h("p", { class: "hint" }, PC.notify ? t("cy_watch_on", { name, n: num(PC.remind_days || 2) }) : t("cy_watch_off", { name })) : null);
  }

  // راهنمای رفتار: اول تحلیل محلی فوری، بعد (اگر هوش مصنوعی در دسترس باشد) نسخه‌ی دقیق‌تر جایگزین می‌شود
  function guideBox() {
    const box = h("section", { class: "panel glass reveal cy-guide" });
    const list = (title, arr, ic) => arr?.length ? h("div", { class: "cyg-sec" }, h("h4", null, ic + " " + title), h("ul", { class: "cy-points" }, arr.map((x) => h("li", null, x)))) : null;
    const paint = (gd, loading) => box.replaceChildren(
      h("div", { class: "cyg-top" }, h("span", { class: "cyg-badge cyg-" + gd.level }, t("cyg_lv_" + gd.level)),
        h("small", { class: "muted" }, loading ? t("cyg_loading") : gd.source === "ai" ? t("cyg_ai") : t("cyg_local"))),
      h("h3", null, gd.headline), gd.feel ? h("p", { class: "muted" }, gd.feel) : null,
      gd.watch ? h("p", { class: "cyg-watch" }, "⚠️ " + gd.watch) : null,
      list(t("cyg_do"), gd.do, "💗"), list(t("cyg_avoid"), gd.avoid, "🚫"), list(t("cyg_bring"), gd.bring, "🛍"),
      gd.say?.length ? h("div", { class: "cyg-sec" }, h("h4", null, "💬 " + t("cyg_say")), gd.say.map((x) => h("p", { class: "cyg-say" }, "«" + x + "»"))) : null);
    paint(PC.guide, true);
    api.get("/api/cycle/partner/guide").then((r) => paint(r.guide || PC.guide, false)).catch(() => paint(PC.guide, false));
    return box;
  }

  function partnerView() {
    const name = S.partner?.display_name || "";
    if (!PC.shared) return h("div", { class: "stack" }, h("section", { class: "panel glass reveal" }, empty(t("cy_partner_none"))), watchPanel());
    if (!PC.state) return h("div", { class: "stack" }, h("section", { class: "panel glass reveal" }, empty(t("cy_partner_nodata", { name }))), watchPanel());
    const send = async (k) => { try { await api.post("/api/echoes", { body: t("cycm_" + k) }); toast(t("sent")); } catch (e) { toast(errMsg(e.code, e.data), true); } };
    const td = PC.today;
    const careTips = [];
    if (td) { if (td.pain >= 4) careTips.push("pain_high"); td.symptoms.slice(0, 4).forEach((k) => careTips.push(k)); if (td.mood && td.mood <= 2) careTips.push("mood_low"); }
    if (td && !careTips.length) careTips.push("generic");
    return h("div", { class: "stack" }, h("section", { class: "cy-hero cy-partner reveal", style: { "--ph": PH_VAR[PC.state] } },
      h("div", { class: "cy-bigemoji", "aria-hidden": "true" }, STATE_EMOJI[PC.state]), h("h3", null, t("cyst_" + PC.state, { name })),
      PC.days_to_next > 0 ? h("p", { class: "muted" }, t("cy_partner_next", { n: num(PC.days_to_next) })) : null,
      td ? h("div", { class: "cy-chips" }, td.mood ? h("span", { class: "chip" }, MOODS[td.mood - 1] + " " + t("cmood_" + td.mood)) : null, td.energy ? h("span", { class: "chip" }, "⚡ " + num(td.energy) + "/" + num(5)) : null,
        td.pain ? h("span", { class: "chip" }, "🌀 " + num(td.pain) + "/" + num(5)) : null, td.symptoms.map((k) => h("span", { class: "chip" }, t("sym_" + k)))) : null),
    PC.guide ? guideBox() : h("section", { class: "panel glass reveal" }, h("h3", null, t("cyt_title")), h("p", { class: "muted" }, t("cyt_state_" + PC.state)),
      careTips.length ? h("ul", { class: "cy-points" }, careTips.map((k) => h("li", null, icon("heart"), t("cyt_" + k)))) : null),
    h("section", { class: "panel glass reveal" }, h("h3", null, t("cy_care_title")), h("p", { class: "muted" }, t("cy_care_text", { name })),
      h("div", { class: "cy-care" }, CARE[PC.state].map((k) => h("button", { class: "cy-carebtn", onclick: () => send(k) }, h("span", { class: "cy-careic" }, CARE_EMOJI[k]), t("cyc_" + k))))),
    watchPanel(),
    h("p", { class: "hint" }, t("cy_partner_privacy", { name })));
  }

  // ------------------------------------------------------------ تنظیمات
  function askPassword() {
    return new Promise((res) => {
      const p = h("input", { type: "password", autocomplete: "current-password", required: true });
      const s = sheet(t("security_check"), h("form", { class: "stack", onsubmit: (e) => { e.preventDefault(); res(p.value); s.close(); } },
        h("p", { class: "muted" }, t("confirm_password")), h("div", { class: "field" }, pwField(p)),
        h("div", { class: "actions" }, h("button", { class: "btn ghost", type: "button", onclick: () => { res(null); s.close(); } }, t("cancel")), h("button", { class: "btn", type: "submit" }, t("confirm")))), { onclose: () => res(null) });
    });
  }

  function settingsView() {
    const st = D.settings, linked = !!S.user.tg_linked;
    const sw = (key, label, hint, extra = {}) => {
      const i = h("input", { type: "checkbox", checked: !!st[key], disabled: extra.disabled });
      i.addEventListener("change", () => save({ [key]: i.checked }));
      return h("label", { class: "switch" }, h("span", null, label, hint ? h("span", { class: "hint", style: { display: "block" } }, hint) : null), i);
    };
    const deb = {}, later = (k, fn) => { clearTimeout(deb[k]); deb[k] = setTimeout(fn, 500); };
    const share = h("div", { class: "cy-share", role: "radiogroup", "aria-label": t("cy_share_title") }, [0, 1, 2].map((v) => h("button", { class: "cy-sharebtn", role: "radio", "aria-checked": String(st.share_level === v), disabled: !S.partner && v > 0,
      onclick: async () => { if (v > 0 && st.share_level === 0 && !(await confirmBox(t("cy_share_confirm", { name: S.partner?.display_name || "" }), { danger: false }))) return; save({ share_level: v }); } },
      h("strong", null, t("share_" + v)), h("span", null, t("sharedesc_" + v)))));
    const remindDays = h("div", { class: "row spread" }, h("span", null, t("cy_remind_days")), stepper(st.remind_days, 1, 5, (v) => later("rd", () => save({ remind_days: v }))));
    if (male) return h("div", { class: "stack" }, watchPanel());
    return h("div", { class: "stack" },
      h("section", { class: "panel glass reveal" }, h("h3", null, t("cy_track_title")), sw("enabled", t("cy_enabled"), t("cy_enabled_hint")),
        h("div", { class: "cy-rangerow" }, h("span", null, t("cy_typ_cycle")), rangeStepper(st.cycle_min || st.avg_cycle, st.cycle_max || st.avg_cycle, 18, 60, (a, b) => later("cr", () => save({ cycle_min: a, cycle_max: b })))),
        h("div", { class: "cy-rangerow" }, h("span", null, t("cy_typ_period")), rangeStepper(st.period_min || st.avg_period, st.period_max || st.avg_period, 2, 20, (a, b) => later("pr", () => save({ period_min: a, period_max: b })))),
        h("span", { class: "hint" }, t("cy_range_hint"))),
      h("section", { class: "panel glass reveal" }, h("h3", null, t("cy_remind_title")),
        !linked ? h("p", { class: "muted" }, t("cy_need_tg"), " ", h("a", { href: "#/settings/telegram" }, t("cy_connect_tg"))) : null,
        sw("remind_self", t("cy_remind_self"), t("cy_remind_self_hint")), remindDays, sw("remind_log", t("cy_remind_log"), t("cy_remind_log_hint"))),
      h("section", { class: "panel glass reveal" }, h("h3", null, t("cy_share_title")), h("p", { class: "muted" }, S.partner ? t("cy_share_text", { name: S.partner.display_name }) : t("cy_share_nopartner")), share,
        sw("remind_partner", t("cy_remind_partner"), t("cy_remind_partner_hint"), { disabled: st.share_level === 0 })),
      watchPanel(),
      h("section", { class: "panel glass reveal" }, h("h3", null, t("cy_fertile_title")), sw("show_fertile", t("cy_fertile"), t("cy_fertile_hint")), h("p", { class: "hint" }, t("cy_fertile_warn"))),
      h("section", { class: "panel glass reveal" }, h("h3", null, t("cy_privacy_title")), h("p", { class: "muted" }, t("cy_privacy_text")),
        h("div", { class: "actions" }, h("button", { class: "btn danger", onclick: async () => {
          if (!(await confirmBox(t("cy_erase_q")))) return;
          const pw = await askPassword(); if (pw == null) return;
          ym = null;
          await act(() => api.post("/api/cycle/erase", { password: pw }), t("cy_erased"));
        } }, icon("trash"), t("cy_erase")))));
  }

  // ------------------------------------------------------------ ترکیب
  function build() {
    if (tab === "settings") return [settingsView()];
    if (tab === "partner") return [partnerView()];
    if (male) return [partnerView()];
    if (!D.settings.enabled) return [onboarding()];
    return [tab === "calendar" ? calendarView() : tab === "insights" ? insightsView() : todayView()];
  }

  el.replaceChildren(seg, h("div", { class: "center" }, spinner()));
  try { await load(); } catch (e) { el.replaceChildren(seg, empty(errMsg(e.code, e.data))); return; }
  if (!arg && !D.settings.enabled && S.partner) { tab = "partner"; seg = mkSeg(); }       // کسی که برای خودش ردیابی نمی‌کند، مستقیم وضعیت همراهش را می‌بیند
  el.replaceChildren(seg, body);
  paint();
  return () => { stop(); };
}
