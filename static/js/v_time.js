import { h, icon, iconBtn, empty, sheet, toast, confirmBox, num, fmtDate, elapsedText } from "./ui.js";
import { t, errMsg } from "./i18n.js";
import { api, S } from "./api.js";
import { dateField } from "./cal.js";

export async function render(el) {
  const list = h("div");
  const load = async () => {
    const { events } = await api.get("/api/events");
    list.replaceChildren(events.length ? h("div", { class: "list" }, events.map(row)) : empty(t("time_empty")));
  };
  const row = (e) => h("div", { class: "item ev" + (e.today ? " today" : "") },
    h("div", { class: "big" }, e.today ? "🎉" : e.next ? num(e.next.days) : num(e.elapsed?.total_days ?? 0), h("small", null, e.today ? t("today") : e.next ? t("days_left_unit") : t("days_unit"))),
    h("div", { class: "grow" }, h("div", { class: "t" }, (e.emoji ? e.emoji + " " : "") + e.title),
      h("div", { class: "s" }, [fmtDate(e.date), e.elapsed && e.kind === 1 ? elapsedText(e.elapsed) : "", e.next && e.next.years ? t("anniv_n", { n: num(e.next.years) }) : ""].filter(Boolean).join(" · "))),
    iconBtn("edit", t("edit"), () => edit(e)), iconBtn("trash", t("delete"), async () => { if (await confirmBox(t("delete_event_q"))) { await api.del("/api/events/" + e.id); load(); } }));
  function edit(e) {
    const title = h("input", { type: "text", maxlength: 80, value: e?.title || "", required: true }), emoji = h("input", { type: "text", maxlength: 4, value: e?.emoji || "", placeholder: "💞" });
    const df = dateField(S.space.calendar, e?.date || null);
    const kind = h("select", null, [["1", "ev_kind_1"], ["2", "ev_kind_2"], ["0", "ev_kind_0"]].map(([v, k]) => h("option", { value: v, selected: e ? String(e.kind) === v : v === "1" }, t(k))));
    const err = h("p", { class: "error" });
    const s = sheet(e ? t("edit") : t("add_event"), h("form", { class: "stack", onsubmit: async (ev) => {
      ev.preventDefault(); err.textContent = "";
      const body = { title: title.value, emoji: emoji.value, date: df.value, recurring: +kind.value };
      try { e ? await api.put("/api/events/" + e.id, body) : await api.post("/api/events", body); s.close(); load(); } catch (x) { err.textContent = errMsg(x.code); }
    } }, h("div", { class: "field" }, h("label", null, t("title")), title), h("div", { class: "field" }, h("label", null, t("emoji")), emoji),
      h("div", { class: "field" }, h("label", null, t("date")), df.el), h("div", { class: "field" }, h("label", null, t("ev_kind")), kind, h("span", { class: "hint" }, t("ev_kind_hint"))),
      err, h("div", { class: "actions" }, h("button", { class: "btn", type: "submit" }, t("save")))));
  }
  el.replaceChildren(h("div", { class: "row spread" }, h("p", { class: "muted small" }, t("calendar_is", { c: t("cal_" + S.space.calendar) })), h("button", { class: "btn small", onclick: () => edit(null) }, icon("plus"), t("add_event"))), list);
  await load();
}
