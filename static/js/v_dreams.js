// فهرست رؤیاهای مشترک (Bucket list): هر دو اضافه می‌کنید، با هم تیک می‌زنید، پیشرفت‌تان را می‌بینید.
import { h, icon, iconBtn, num, empty, spinner, toast, confirmBox } from "./ui.js";
import { t, errMsg } from "./i18n.js";
import { api } from "./api.js";
import { sfx, vibrate } from "./sfx.js";
import { burst } from "./fx.js";

const CATS = ["travel", "home", "food", "fun", "learn", "love", "other"], CE = { travel: "✈️", home: "🏡", food: "🍝", fun: "🎡", learn: "📚", love: "💞", other: "🌠" };

export async function render(el) {
  let D = null, filter = null, cat = "other";
  const list = h("div", { class: "stack" }), top = h("section", { class: "panel glass reveal dr-top" });
  const title = h("input", { type: "text", maxlength: 140, placeholder: t("dr_ph"), "aria-label": t("dr_ph") });
  const catSel = h("div", { class: "tl-chips" }, CATS.map((c) => h("button", { type: "button", class: "chip" + (c === cat ? " on" : ""), onclick: (e) => { cat = c; catSel.querySelectorAll(".chip").forEach((b) => b.classList.toggle("on", b === e.currentTarget)); } }, CE[c] + " " + t("dr_c_" + c))));
  const add = async (e) => { e.preventDefault(); if (!title.value.trim()) return; try { await api.post("/api/dreams", { title: title.value, category: cat, emoji: CE[cat] }); title.value = ""; sfx.tick?.(); await load(); } catch (x) { toast(errMsg(x.code, x.data), true); } };
  const form = h("form", { class: "panel glass reveal stack", onsubmit: add }, h("div", { class: "row" }, title, h("button", { class: "btn", type: "submit" }, icon("plus"), t("add"))), catSel);
  el.replaceChildren(h("div", { class: "stack" }, top, form, list));
  async function load() {
    try { D = await api.get("/api/dreams"); } catch (e) { list.replaceChildren(empty(errMsg(e.code, e.data))); return; }
    const frac = D.total ? D.done / D.total : 0, C = 2 * Math.PI * 30;
    top.innerHTML = ""; top.append(h("div", { class: "dr-ring" }, (() => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("viewBox", "0 0 72 72"); s.innerHTML = `<circle cx="36" cy="36" r="30" class="bg"/><circle cx="36" cy="36" r="30" class="fg" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - frac)}" transform="rotate(-90 36 36)"/>`; return s; })(), h("b", null, num(Math.round(frac * 100)) + "٪".replace("٪", "%"))),
      h("div", null, h("h2", null, t("nav_dreams")), h("p", { class: "muted" }, t("dr_progress", { d: num(D.done), t: num(D.total) }))));
    const chips = h("div", { class: "tl-chips" }, [null, ...CATS.filter((c) => D.dreams.some((x) => x.category === c))].map((c) => h("button", { class: "chip" + (filter === c ? " on" : ""), onclick: () => { filter = c; paint(); } }, c ? CE[c] + " " + t("dr_c_" + c) : t("tl_filter_all"))));
    list.replaceChildren(D.dreams.length ? chips : empty(t("dr_empty")), h("div", { class: "stack", id: "dr-items" }));
    paint();
  }
  function paint() {
    const box = list.querySelector("#dr-items"); if (!box) return;
    list.querySelectorAll(".tl-chips .chip").forEach((b, i) => { const c = [null, ...CATS.filter((c2) => D.dreams.some((x) => x.category === c2))][i]; b.classList.toggle("on", filter === c); });
    box.replaceChildren(...D.dreams.filter((d) => !filter || d.category === filter).map((d) => h("div", { class: "panel glass dr-item" + (d.done ? " done" : "") },
      h("button", { class: "ms-check" + (d.done ? " on" : ""), "aria-pressed": String(d.done), "aria-label": t("ms_done"), onclick: async (e) => { const r = e.currentTarget.getBoundingClientRect(); try { await api.put("/api/dreams/" + d.id, { done: !d.done }); if (!d.done) { sfx.success?.(); vibrate(30); burst(r.left + r.width / 2, r.top + r.height / 2, { n: 28, items: ["🎉", "✦", "★", "💛"] }); } load(); } catch (x) { toast(errMsg(x.code), true); } } }, icon("check")),
      h("div", { class: "grow" }, h("div", { class: "t" }, (d.emoji ? d.emoji + " " : "") + d.title), h("div", { class: "s" }, d.done ? t("dr_done_by", { name: d.done_by || "" }) : d.who)),
      d.mine ? iconBtn("trash", t("delete"), async () => { if (await confirmBox(t("dr_del_q"))) { await api.del("/api/dreams/" + d.id); load(); } }) : null)));
  }
  await load();
}
