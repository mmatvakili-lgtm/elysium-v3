// مشاور رابطه: پیشنهاد مشخص برای قرار، گفت‌وگو، نزدیک‌شدن دوباره، پیام عاشقانه و سورپرایز. به مدل فقط شمارش‌های کلی و متن اختیاری خودت داده می‌شود.
import { h, icon, spinner, toast, copyText } from "./ui.js";
import { t, errMsg } from "./i18n.js";
import { api } from "./api.js";
import { sfx } from "./sfx.js";

const KINDS = [["date", "🍷"], ["talk", "💬"], ["reconnect", "🧭"], ["love", "💌"], ["surprise", "🎁"]];

export async function render(el) {
  let kind = "date";
  const note = h("textarea", { maxlength: 300, placeholder: t("adv_note_ph"), "aria-label": t("adv_note_ph"), style: { "min-block-size": "70px" } });
  const out = h("div", { class: "stack", "aria-live": "polite" });
  const chips = h("div", { class: "tl-chips" }, KINDS.map(([k, e]) => h("button", { type: "button", class: "chip" + (k === kind ? " on" : ""), onclick: (ev) => { kind = k; chips.querySelectorAll(".chip").forEach((b) => b.classList.toggle("on", b === ev.currentTarget)); } }, e + " " + t("adv_k_" + k))));
  async function ask() {
    out.replaceChildren(h("div", { class: "center" }, spinner()));
    try {
      const r = await api.post("/api/advisor", { kind, note: note.value });
      sfx.tick?.();
      out.replaceChildren(h("section", { class: "panel glass reveal adv-card" }, h("p", { class: "adv-text" }, r.text),
        h("div", { class: "row spread" }, h("small", { class: "muted" }, r.source === "ai" ? t("adv_src_ai") : t("adv_src_curated")),
          h("div", { class: "row" }, h("button", { class: "btn ghost small", onclick: () => copyText(r.text) }, icon("copy"), t("copy")), h("button", { class: "btn small", onclick: ask }, t("adv_again"))))));
    } catch (e) { out.replaceChildren(); toast(errMsg(e.code, e.data), true); }
  }
  el.replaceChildren(h("div", { class: "stack" },
    h("section", { class: "panel glass reveal stack" }, h("h2", null, t("nav_advisor")), h("p", { class: "muted" }, t("adv_intro")), chips, note,
      h("div", { class: "actions" }, h("button", { class: "btn", onclick: ask }, icon("sparkle"), t("adv_go"))), h("p", { class: "hint" }, t("adv_privacy"))), out));
}
