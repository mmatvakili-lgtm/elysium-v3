import { h, icon, iconBtn, empty, sheet, toast, confirmBox, fmtDateTime } from "./ui.js";
import { t, errMsg } from "./i18n.js";
import { api, S } from "./api.js";

export async function render(el) {
  const list = h("div");
  const load = async () => {
    const { items } = await api.get("/api/vault");
    list.replaceChildren(items.length ? h("div", { class: "list" }, items.map(row)) : empty(t("vault_empty")));
  };
  const row = (v) => h("div", { class: "item" }, icon(v.opened || v.mine ? "key" : "lock"),
    h("div", { class: "grow" }, h("div", { class: "t" }, v.question), h("div", { class: "s" }, v.mine ? t("vault_mine") + (v.opened ? " · " + t("opened") : "") : v.opened ? t("opened") : v.hint ? t("hint") + ": " + v.hint : "")),
    v.mine ? h("div", { class: "row" }, iconBtn("edit", t("edit"), () => editor(v)), iconBtn("trash", t("delete"), async () => { if (await confirmBox(t("delete_q"))) { await api.del("/api/vault/" + v.id); load(); } }))
      : h("button", { class: "btn small ghost", onclick: () => open(v) }, v.opened ? t("view") : t("unlock")));

  function open(v) {
    const ans = h("input", { type: "text", autocomplete: "off" }), err = h("p", { class: "error", role: "alert" }), out = h("div");
    const show = (secret) => out.replaceChildren(h("div", { class: "secret" }, secret));
    const body = h("form", { class: "stack", onsubmit: async (e) => {
      e.preventDefault(); err.textContent = "";
      try { show((await api.post(`/api/vault/${v.id}/open`, { answer: ans.value })).secret); load(); }
      catch (x) { err.textContent = x.code === "locked" ? t("e_locked_until", { when: fmtDateTime(x.data.locked_until) }) : errMsg(x.code, x.data); }
    } }, h("p", { class: "display", style: { "font-size": "20px" } }, v.question), v.hint ? h("p", { class: "muted small" }, t("hint") + ": " + v.hint) : null,
      h("div", { class: "field" }, ans), err, h("div", { class: "actions" }, h("button", { class: "btn", type: "submit" }, t("unlock"))), out);
    sheet(null, body);
    if (v.opened) api.post(`/api/vault/${v.id}/open`, { answer: "x" }).then((r) => show(r.secret)).catch(() => {});
  }
  function editor(v) {
    const q = h("input", { type: "text", maxlength: 200, value: v?.question || "", required: true }), a = h("input", { type: "text", autocomplete: "off", placeholder: v ? t("keep_answer") : "" }),
      hint = h("input", { type: "text", maxlength: 200, value: v?.hint || "" }), sec = h("textarea", { maxlength: 5000, style: { "min-block-size": "110px" } }); sec.value = v?.secret || "";
    const err = h("p", { class: "error" });
    const s = sheet(v ? t("edit") : t("vault_new"), h("form", { class: "stack", onsubmit: async (e) => {
      e.preventDefault(); err.textContent = "";
      try { const b = { question: q.value, answer: a.value, hint: hint.value, secret: sec.value }; v ? await api.put("/api/vault/" + v.id, b) : await api.post("/api/vault", b); s.close(); load(); } catch (x) { err.textContent = errMsg(x.code); }
    } }, h("p", { class: "muted small" }, t("vault_blurb")), h("div", { class: "field" }, h("label", null, t("question")), q), h("div", { class: "field" }, h("label", null, t("answer")), a),
      h("div", { class: "field" }, h("label", null, t("hint")), hint), h("div", { class: "field" }, h("label", null, t("secret")), sec), err, h("div", { class: "actions" }, h("button", { class: "btn", type: "submit" }, t("save")))));
  }
  el.replaceChildren(h("div", { class: "row spread" }, h("p", { class: "muted small" }, t("vault_intro")), h("button", { class: "btn small", onclick: () => editor(null) }, icon("plus"), t("vault_new"))), list);
  await load();
}
