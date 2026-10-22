// زمان: یک صفحه برای همه‌ی زمان‌بندی‌ها؛ «مسیر» (محور ماه‌به‌ماه)، «تقویم» (نقطه‌های هر روز و برنامه‌ها)، «ماه‌ها» (نمای کلی سفر شما)
// و «مناسبت‌ها» (شمارش معکوس مناسبت بعدی، فهرست و افزودن/ویرایش/حذف). داده از /api/timeline و /api/events می‌آید؛ نامه‌ی قفل‌شده و دلیل‌های آشکارنشده بدون متن هستند.
import { h, icon, iconBtn, empty, sheet, toast, confirmBox, num, fmtDate, elapsedText, spinner } from "./ui.js";
import { t, lang, errMsg } from "./i18n.js";
import { api, S } from "./api.js";
import { dateField } from "./cal.js";
import { calendarCard, dateOf, toCal, ymKey, monthLabel } from "./calview.js";
import { reveal } from "./fx.js";

const KINDS = ["memory", "letter", "event", "anniv", "milestone", "song", "reason", "keepsake", "feeling", "doodle", "pigeon"];
const TABS = ["path", "calendar", "months", "events"];
const KC = { 1: ["#ff5a8a", "heart"], 2: ["#F97B22", "gift"], 0: ["#FFD76A", "star"] };
const REMIND_DAYS = [0, 1, 2, 3, 5, 7, 10, 14, 21, 30];      // ۰ = همان روز

export async function render(el, arg) {
  const cal = S.space?.calendar || "gregorian", fa = lang() === "fa";
  let tab = TABS.includes(arg) ? arg : "path", D = null, events = [], filter = null, pickedDay = null, tick = 0;
  const seg = h("div", { class: "seg", role: "tablist" }, TABS.map((k) => h("button", { role: "tab", "aria-selected": String(tab === k), onclick: () => { location.hash = "#/timeline/" + k; } }, t("tl_tab_" + k))));
  const body = h("div", { class: "stack", style: { "margin-block-start": "14px" } });
  el.replaceChildren(seg, h("div", { class: "center" }, spinner()));
  try { [D, events] = await Promise.all([api.get("/api/timeline"), api.get("/api/events").then((r) => r.events || []).catch(() => [])]); }
  catch (e) { el.replaceChildren(empty(errMsg(e.code, e.data))); return; }
  const today = () => D.today || new Date().toISOString().slice(0, 10);
  const shown = () => D.items.filter((i) => !filter || i.kind === filter);
  async function reload() {
    try { const [d, ev] = await Promise.all([api.get("/api/timeline"), api.get("/api/events")]); D = d; events = ev.events || []; paint(); }
    catch (e) { toast(errMsg(e.code, e.data), true); }
  }

  // ---------- متن یک مورد
  const title = (i) => {
    if (i.kind === "start") return t("tl_start", { name: i.title });
    if (i.kind === "milestone") return t("tl_milestone", { n: num(i.title) });
    if (i.kind === "anniv") return i.years ? t("tl_anniv_n", { n: num(i.years), title: i.title }) : i.title;
    if (i.kind === "letter") return i.locked ? t("tl_locked") : i.unlocked ? t("tl_unlocked", { title: i.title }) : i.title;
    if (i.kind === "reason" && i.hidden) return t("tl_hidden_reason");
    return i.title || t("tl_k_" + i.kind);
  };
  const row = (i) => h("a", { class: "tl-item k-" + i.kind + (i.locked || i.hidden ? " dim" : ""), href: i.route || "#/timeline/events" },
    i.thumb ? h("img", { class: "tl-thumb", src: i.thumb, alt: "", loading: "lazy" }) : h("span", { class: "tl-dot", "aria-hidden": "true" }, i.emoji || "•"),
    h("span", { class: "tl-txt" }, h("b", null, title(i)), h("small", null, [t("tl_k_" + i.kind), i.who && i.kind !== "milestone" ? i.who : "", fmtDate(i.date, { dateStyle: "medium" })].filter(Boolean).join(" · "))));

  // ---------- بالای صفحه: آمار + پیش‌رو + فیلتر (برای همه‌ی نماها جز مناسبت‌ها)
  function top() {
    const c = D.counts, stat = (v, l) => h("div", { class: "tl-stat" }, h("b", null, num(v)), h("span", null, t(l)));
    const stats = h("section", { class: "panel glass reveal tl-stats" }, D.days_together != null ? stat(D.days_together, "tl_days_together") : null,
      stat(c.memory || 0, "tl_st_memories"), stat(c.letter || 0, "tl_st_letters"), stat(c.song || 0, "tl_st_songs"));
    const up = D.upcoming.length ? h("section", { class: "panel glass reveal" }, h("h3", null, t("tl_upcoming")),
      h("div", { class: "tl-up" }, D.upcoming.map((u) => h("a", { class: "tl-upitem", href: u.route || "#/timeline/events" }, h("span", { class: "tl-dot" }, u.emoji || "✨"),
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

  // ---------- تقویم (گذشته، برنامه‌ریزی‌شده‌ی آینده و مناسبت‌ها)
  function calendarView() {
    const by = new Map(), add = (i, future) => (by.get(i.date) || by.set(i.date, []).get(i.date)).push({ ...i, future });
    shown().forEach((i) => add(i, false));
    (D.planned || []).filter((p) => !filter || p.kind === filter).forEach((p) => add(p, true));
    const cc = calendarCard({ cal, today: D.today, markers: () => by, selected: () => pickedDay, onPick: (iso) => { pickedDay = iso; paintDay(); } });
    const dayBox = h("div", { class: "stack" });
    const paintDay = () => {
      const its = pickedDay ? by.get(pickedDay) || [] : [];
      dayBox.replaceChildren(...(pickedDay ? [h("section", { class: "panel glass" }, h("h3", null, fmtDate(pickedDay, { dateStyle: "full" })), its.length ? h("div", { class: "tl-items" }, its.map(row)) : h("p", { class: "muted" }, t("occ_day_empty")))] : []));
    };
    paintDay();
    const plan = (D.planned || []).slice(0, 8);
    const planned = plan.length ? h("section", { class: "panel glass" }, h("h3", null, t("occ_planned")), h("div", { class: "tl-items" }, plan.map((p) => h("a", { class: "tl-item k-" + p.kind, href: p.route || "#/timeline/events" },
      h("span", { class: "tl-dot", "aria-hidden": "true" }, p.emoji || "•"), h("span", { class: "tl-txt" }, h("b", null, title(p)), h("small", null, t("tl_in_days", { n: num(p.days) }) + " · " + fmtDate(p.date, { dateStyle: "medium" }))))))) : null;
    return [cc.el, dayBox, planned];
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

  // ---------- مناسبت‌ها: شمارش معکوس، فهرست، افزودن/ویرایش/حذف (همان امکانات قبلی صفحه‌ی زمان)
  const remindSummary = (e) => {
    const r = e.remind; if (!r || !r.users.length || !r.days.length) return "";
    return "🔔 " + [...r.days].sort((a, b) => b - a).map((d) => (d ? t("ev_remind_dayn", { n: num(d) }) : t("ev_remind_day0"))).join("، ");
  };
  function eventRow(e) {
    const [col, ic] = KC[e.kind] ?? KC[0], days = e.next ? e.next.days : null;
    return h("div", { class: "occ-row", style: { "--c": col } },
      h("span", { class: "occ-ic" }, icon(ic)),
      h("div", { class: "grow" }, h("div", { class: "t" }, (e.emoji ? e.emoji + " " : "") + e.title + (e.next && e.next.years ? " (" + t("anniv_n", { n: num(e.next.years) }) + ")" : "")),
        h("div", { class: "s" }, [fmtDate(e.date, { day: "numeric", month: "long" }), !e.next && e.elapsed ? elapsedText(e.elapsed) : "", remindSummary(e)].filter(Boolean).join(" · "))),
      days != null ? h("span", { class: "tag occ-tag" }, e.today ? t("today") : t("occ_left", { n: num(days) })) : null,
      iconBtn("edit", t("edit"), () => edit(e)), iconBtn("trash", t("delete"), async () => { if (await confirmBox(t("delete_event_q"))) { await api.del("/api/events/" + e.id); reload(); } }));
  }
  function nextCard() {
    const card = h("section", { class: "panel occ-next" });
    clearInterval(tick);
    const up = events.filter((e) => e.next && !e.today).sort((a, b) => a.next.days - b.next.days)[0] || events.find((e) => e.today);
    if (!up) { card.replaceChildren(h("span", { class: "tag" }, t("occ_next")), h("p", { class: "muted" }, t("occ_none"))); return card; }
    const date = up.next?.date || up.date, tgt = new Date(date + "T00:00:00");
    const cell = (u, l) => h("div", null, h("b", { "data-u": u }, num(0)), h("small", null, t(l)));
    const cnt = h("div", { class: "cnt", role: "timer" }, cell("d", "days_unit"), cell("h", "occ_h"), cell("m", "occ_m"));
    const upd = () => { let ms = Math.max(0, tgt - Date.now()); const d = Math.floor(ms / 864e5); ms -= d * 864e5; const hh = Math.floor(ms / 36e5); ms -= hh * 36e5;
      cnt.querySelector("[data-u=d]").textContent = num(d); cnt.querySelector("[data-u=h]").textContent = num(hh); cnt.querySelector("[data-u=m]").textContent = num(Math.floor(ms / 6e4)); };
    upd(); tick = setInterval(upd, 30000);
    card.replaceChildren(h("span", { class: "tag" }, t("occ_next")), h("div", { class: "occ-big" }, (up.emoji ? up.emoji + " " : "") + up.title), h("div", { class: "small muted", style: { "margin-block-end": "10px" } }, fmtDate(date, { dateStyle: "long" })), cnt);
    return card;
  }
  function eventsView() {
    const list = h("div", { class: "stack", style: { gap: "12px" } }, ...(events.length ? [...events].sort((a, b) => (a.next ? a.next.days : 1e9) - (b.next ? b.next.days : 1e9)).map(eventRow) : [empty(t("time_empty"))]));
    return [nextCard(), list, h("button", { class: "btn ghost occ-add", onclick: () => edit(null) }, icon("plus"), t("occ_new")), h("p", { class: "muted small" }, t("calendar_is", { c: t("cal_" + cal) }))];
  }
  function edit(e) {
    const title_ = h("input", { type: "text", maxlength: 80, value: e?.title || "", required: true }), emoji = h("input", { type: "text", maxlength: 4, value: e?.emoji || "", placeholder: "💞" });
    const df = dateField(S.space.calendar, e?.date || null);
    const kind = h("select", null, [["1", "ev_kind_1"], ["2", "ev_kind_2"], ["0", "ev_kind_0"]].map(([v, k]) => h("option", { value: v, selected: e ? String(e.kind) === v : v === "1" }, t(k))));
    const err = h("p", { class: "error" });
    // ---- یادآور: برای چه کسی، چند روز قبل (چندتایی)، چه ساعتی
    const me = S.user.id, pid = S.partner?.id, rm = e?.remind;
    const hasOld = !!(rm && rm.users.length && rm.days.length);
    const users = new Set(hasOld ? rm.users : (pid ? [me, pid] : [me])), days = new Set(hasOld ? rm.days : [1, 0]);
    const chips = (items, set, label) => {
      const box = h("div", { class: "tl-chips", role: "group" });
      const paint = () => box.replaceChildren(...items.map((v) => h("button", { type: "button", class: "chip" + (set.has(v) ? " on" : ""), "aria-pressed": String(set.has(v)), onclick: () => { set.has(v) ? set.delete(v) : set.add(v); paint(); } }, label(v))));
      paint(); return box;
    };
    const hour = h("select", null, [...Array(24).keys()].map((x) => h("option", { value: String(x), selected: x === (rm?.hour ?? S.user.notify_hour ?? 9) }, (x < 10 ? num(0) : "") + num(x) + ":" + num(0) + num(0))));
    const remindBox = h("div", { class: "stack occ-remind" },
      h("div", { class: "field" }, h("label", null, t("ev_remind_who")), chips(pid ? [me, pid] : [me], users, (v) => (v === me ? t("ev_remind_me") : S.partner?.display_name || t("ev_remind_partner")))),
      h("div", { class: "field" }, h("label", null, t("ev_remind_days")), chips(REMIND_DAYS, days, (d) => (d ? t("ev_remind_dayn", { n: num(d) }) : t("ev_remind_day0")))),
      h("div", { class: "field" }, h("label", null, t("ev_remind_hour")), hour), h("span", { class: "hint" }, t("ev_remind_hint")));
    const chk = h("input", { type: "checkbox", id: "ev-remind-on" }); chk.checked = e ? hasOld : true; remindBox.hidden = !chk.checked;
    chk.addEventListener("change", () => { remindBox.hidden = !chk.checked; });
    const s = sheet(e ? t("edit") : t("add_event"), h("form", { class: "stack", onsubmit: async (ev) => {
      ev.preventDefault(); err.textContent = "";
      const on = chk.checked && users.size && days.size;
      const b = { title: title_.value, emoji: emoji.value, date: df.value, recurring: +kind.value, remind: { users: on ? [...users] : [], days: on ? [...days] : [], hour: +hour.value } };
      try { e ? await api.put("/api/events/" + e.id, b) : await api.post("/api/events", b); s.close(); reload(); } catch (x) { err.textContent = errMsg(x.code); }
    } }, h("div", { class: "field" }, h("label", null, t("title")), title_), h("div", { class: "field" }, h("label", null, t("emoji")), emoji),
      h("div", { class: "field" }, h("label", null, t("date")), df.el), h("div", { class: "field" }, h("label", null, t("ev_kind")), kind, h("span", { class: "hint" }, t("ev_kind_hint"))),
      h("label", { class: "row occ-remind-on", for: "ev-remind-on" }, chk, h("b", null, t("ev_remind_on"))), remindBox,
      err, h("div", { class: "actions" }, h("button", { class: "btn", type: "submit" }, t("save")))));
  }

  function paint() {
    clearInterval(tick);
    seg.querySelectorAll("button").forEach((b, i) => b.setAttribute("aria-selected", String(TABS[i] === tab)));
    const parts = tab === "events" ? eventsView()
      : [...top(), ...(tab === "path" ? pathView() : tab === "calendar" ? calendarView() : monthsView())];
    body.replaceChildren(...parts);
    reveal(body);
  }
  el.replaceChildren(seg, body);
  paint();
  return () => clearInterval(tick);
}
