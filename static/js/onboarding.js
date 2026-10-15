import { h, toast } from "./ui.js";
import { t, errMsg } from "./i18n.js";
import { api, S } from "./api.js";
import { dateField } from "./cal.js";

export function renderOnboarding(root, onDone, onLogout) {
  let mode = (location.hash.startsWith("#/join/")) ? "join" : "create";
  const box = h("div", { class: "auth-box" });
  const draw = () => box.replaceChildren(mode === "create" ? createForm() : joinForm());
  const tabs = () => h("div", { class: "seg auth-tabs", role: "tablist" },
    h("button", { role: "tab", "aria-selected": String(mode === "create"), onclick: () => { mode = "create"; draw(); } }, t("create_space")),
    h("button", { role: "tab", "aria-selected": String(mode === "join"), onclick: () => { mode = "join"; draw(); } }, t("join_space")));

  function createForm() {
    const name = h("input", { type: "text", maxlength: 60, required: true, placeholder: t("space_name_ph") });
    let cal = S.user.lang === "fa" ? "jalali" : "gregorian";
    const holder = h("div");
    const dateRow = () => { const df = dateField(cal, null); holder.replaceChildren(df.el); return df; };
    let df = dateRow();
    const calSel = h("div", { class: "seg" }, ["jalali", "gregorian"].map((c) =>
      h("button", { type: "button", "aria-selected": String(cal === c), onclick: (e) => { cal = c; calSel.querySelectorAll("button").forEach((b) => b.setAttribute("aria-selected", String(b === e.currentTarget))); df = dateRow(); } }, t("cal_" + c))));
    const err = h("p", { class: "error", role: "alert" });
    return h("div", null, h("h1", null, t("onb_title")), h("p", { class: "muted" }, t("onb_blurb")), tabs(),
      h("form", { class: "stack", onsubmit: async (e) => {
        e.preventDefault(); err.textContent = "";
        try { await api.post("/api/space", { name: name.value, started_on: df.value, calendar: cal }); onDone(); }
        catch (ex) { err.textContent = errMsg(ex.code, ex.data); }
      } },
        h("div", { class: "field" }, h("label", null, t("space_name")), name),
        h("div", { class: "field" }, h("label", null, t("calendar")), calSel),
        h("div", { class: "field" }, h("label", null, t("started_on")), holder, h("span", { class: "hint" }, t("started_on_hint"))),
        err, h("button", { class: "btn", type: "submit" }, t("create_space"))));
  }

  function joinForm() {
    const code = h("input", { type: "text", class: "ltr", required: true, placeholder: "XXXXX-XXXXX", autocapitalize: "characters", autocomplete: "off" });
    const pre = (location.hash.match(/^#\/join\/([A-Za-z0-9-]+)/) || [])[1]; if (pre) code.value = pre;
    const err = h("p", { class: "error", role: "alert" });
    return h("div", null, h("h1", null, t("join_space")), h("p", { class: "muted" }, t("join_blurb")), tabs(),
      h("form", { class: "stack", onsubmit: async (e) => {
        e.preventDefault(); err.textContent = "";
        try { await api.post("/api/space/join", { code: code.value }); location.hash = "#/home"; onDone(); }
        catch (ex) { err.textContent = errMsg(ex.code, ex.data); }
      } }, h("div", { class: "field" }, h("label", null, t("invite_code")), code), err, h("button", { class: "btn", type: "submit" }, t("join_space"))));
  }

  draw();
  root.replaceChildren(h("div", { class: "auth" }, h("div", { class: "auth-art" }, h("p", null, t("art_line"))),
    h("div", { class: "auth-form" }, h("div", { class: "auth-box" }, box, h("button", { class: "btn ghost small", style: { "margin-block-start": "24px" }, onclick: onLogout }, t("logout"))))));
}
