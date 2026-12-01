// ژورنال مشترک: هر شب یک یادداشت از هر نفر. یادداشت همراه تا وقتی خودت ننوشته‌ای قفل است. کتابچه‌ی ماه برای چاپ.
import { h, icon, num, empty, spinner, toast, fmtDate } from "./ui.js";
import { t, lang, errMsg } from "./i18n.js";
import { api, S } from "./api.js";
import { sfx } from "./sfx.js";

const MOODS = ["😍", "🙂", "😌", "😴", "😔", "😤", "🤒", "🥳"];
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export async function render(el) {
  let D = null, month = null, mood = null;
  const root = h("div", { class: "stack" }); el.replaceChildren(h("div", { class: "center" }, spinner()));
  const shiftMonth = (m, n) => { const [y, mo] = m.split("-").map(Number), d = new Date(y, mo - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
  async function load() {
    try { D = await api.get("/api/journal" + (month ? "?month=" + month : "")); } catch (e) { el.replaceChildren(empty(errMsg(e.code, e.data))); return; }
    month = D.month; draw();
  }
  function draw() {
    const todayEntry = D.days.find((d) => d.day === D.today)?.mine;
    const text = h("textarea", { maxlength: 3000, placeholder: t("jr_ph"), style: { "min-block-size": "120px" } }); text.value = todayEntry?.body || ""; mood = todayEntry?.mood || mood;
    const moods = h("div", { class: "sk2-emojis jr-moods" }, MOODS.map((m) => h("button", { type: "button", class: "chip" + (m === mood ? " on" : ""), onclick: (e) => { mood = m === mood ? null : m; moods.querySelectorAll(".chip").forEach((b) => b.classList.toggle("on", b === e.currentTarget && mood === m)); } }, m)));
    const save = h("button", { class: "btn", onclick: async () => { if (!text.value.trim()) return; try { await api.put("/api/journal/" + D.today, { body: text.value, mood }); sfx.success?.(); toast(t("saved")); load(); } catch (x) { toast(errMsg(x.code, x.data), true); } } }, icon("pen"), t("jr_save"));
    const intro = h("p", { class: "muted small" }, t("jr_intro"));
    const stats = h("section", { class: "panel glass reveal tl-stats" },
      h("div", { class: "tl-stat" }, h("b", null, "🔥 " + num(D.streak)), h("span", null, t("jr_streak_me"))),
      D.partner ? h("div", { class: "tl-stat" }, h("b", null, "🔥 " + num(D.partner_streak)), h("span", null, t("jr_streak_them", { name: D.partner }))) : null,
      h("div", { class: "tl-stat" }, h("b", null, num(D.total)), h("span", null, t("jr_total"))));
    const composer = h("section", { class: "panel glass reveal stack" }, h("h3", null, t("jr_today") + " · " + fmtDate(D.today, { dateStyle: "long" })), moods, text, h("div", { class: "actions" }, save),
      D.partner && !D.wrote_today ? h("p", { class: "hint" }, "🔒 " + t("jr_lock_hint", { name: D.partner })) : null);
    const nav = h("div", { class: "row spread cy-monthbar" }, h("button", { class: "icon-btn", "aria-label": t("prev"), onclick: () => { month = shiftMonth(month, -1); load(); } }, icon(lang() === "fa" ? "right" : "left")),
      h("strong", null, fmtDate(month + "-01", { month: "long", year: "numeric" })), h("button", { class: "icon-btn", "aria-label": t("next"), onclick: () => { month = shiftMonth(month, 1); load(); } }, icon(lang() === "fa" ? "left" : "right")));
    const days = D.days.filter((d) => d.day !== D.today || d.partner).map((d) => h("div", { class: "panel glass jr-day" }, h("h4", null, fmtDate(d.day, { dateStyle: "full" })),
      d.mine ? h("div", { class: "jr-note mine" }, h("small", null, (d.mine.mood ? d.mine.mood + " " : "") + t("jr_you")), h("p", null, d.mine.body)) : h("div", { class: "jr-note empty" }, h("small", null, t("jr_you")), h("p", { class: "muted" }, t("jr_none"))),
      d.partner ? (d.partner.locked ? h("div", { class: "jr-note locked" }, h("small", null, d.partner.who), h("p", null, "🔒 " + t("jr_locked"))) : h("div", { class: "jr-note" }, h("small", null, (d.partner.mood ? d.partner.mood + " " : "") + d.partner.who), h("p", null, d.partner.body))) : null));
    const book = D.days.some((d) => d.mine || (d.partner && !d.partner.locked)) ? h("button", { class: "btn ghost small", onclick: printBook }, icon("book"), t("jr_book")) : null;
    root.replaceChildren(...[intro, stats, composer, nav, ...(days.length ? days : [empty(t("jr_empty"))]), book ? h("div", { class: "actions" }, book) : null].filter(Boolean));
    el.replaceChildren(root);
  }
  function printBook() {
    const w = window.open("", "_blank"); if (!w) return toast(t("jr_popup"), true);
    const fa = lang() === "fa", title = fmtDate(month + "-01", { month: "long", year: "numeric" });
    const body = [...D.days].reverse().map((d) => `<section><h3>${esc(fmtDate(d.day, { dateStyle: "full" }))}</h3>${d.mine ? `<p><b>${esc(d.mine.mood || "")} ${esc(t("jr_you"))}:</b> ${esc(d.mine.body).replace(/\n/g, "<br>")}</p>` : ""}${d.partner && !d.partner.locked ? `<p><b>${esc(d.partner.mood || "")} ${esc(d.partner.who)}:</b> ${esc(d.partner.body).replace(/\n/g, "<br>")}</p>` : ""}</section>`).join("");
    w.document.write(`<!doctype html><html dir="${fa ? "rtl" : "ltr"}" lang="${lang()}"><meta charset="utf-8"><title>${esc(title)}</title><style>body{font-family:Vazirmatn,Tahoma,serif;max-width:680px;margin:40px auto;padding:0 20px;line-height:1.9;color:#222}h1{text-align:center}section{break-inside:avoid;border-bottom:1px solid #ddd;padding:10px 0}h3{margin:0;color:#b4531a}</style><h1>${esc(S.space?.name || "")}<br><small>${esc(title)}</small></h1>${body}<script>setTimeout(()=>print(),400)</script></html>`);
    w.document.close();
  }
  await load();
}
