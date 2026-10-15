// خواننده‌ی کتابی سینمایی: ورق‌زدن سه‌بعدی، صدای کاغذ و پدِ محیطی، کلید/لمس/کشیدن (بازسازی از نسخه‌ی قبلی)
import { h, icon, iconBtn, avatar, fmtDateTime, num } from "./ui.js";
import { t } from "./i18n.js";
import { sfx } from "./sfx.js";

export function paginate(text, size = 430) {
  const out = []; let cur = "";
  for (const para of text.split(/\n/)) {
    for (const word of para.split(/(\s+)/)) { if ((cur + word).length > size && cur.trim()) { out.push(cur.trim()); cur = ""; } cur += word; }
    cur += "\n";
  }
  if (cur.trim()) out.push(cur.trim());
  return out.length ? out : [""];
}

/** letter: {title, body, created_at, edited_at}، author: کاربر، actions: دکمه‌های نوار بالا، footer(): گره‌ی واکنش‌ها */
export function openBook({ letter, author, actions = [], footer, onClose }) {
  const pages = paginate(letter.body), rtl = document.dir === "rtl"; let i = 0, busy = false;
  const leaf = h("div", { class: "book-leaf" }), dots = h("div", { class: "dots" }), foot = h("div", { class: "book-foot" }), count = h("span", { class: "small" });
  const prev = iconBtn("back", t("prev"), () => go(-1)), next = iconBtn("next", t("next"), () => go(1));
  const stage = h("div", { class: "book-stage", role: "dialog", "aria-modal": "true", "aria-label": letter.title },
    h("div", { class: "bar" }, iconBtn("x", t("close"), close), h("div", { class: "row" }, actions)), h("div", { class: "book" }, leaf), foot);
  const paint = () => {
    leaf.replaceChildren(
      h("div", { class: "head" }, h("h2", null, i === 0 ? letter.title : letter.title.slice(0, 40)), i === 0 ? h("div", { class: "by" }, avatar(author), h("span", null, author.display_name), h("span", null, "· " + fmtDateTime(letter.created_at))) : null),
      h("div", { class: "text" }, pages[i]));
    dots.replaceChildren(...pages.map((_, k) => h("i", { class: k === i ? "on" : "" })));
    count.textContent = t("page_of", { a: num(i + 1), b: num(pages.length) }); prev.disabled = i === 0; next.disabled = i === pages.length - 1;
    prev.style.opacity = i === 0 ? ".3" : "1"; next.style.opacity = i === pages.length - 1 ? ".3" : "1";
    const extra = i === pages.length - 1 ? footer?.() : null;
    foot.replaceChildren(...(extra ? [extra] : []), h("div", { class: "row" }, prev, dots, next), count);
  };
  function go(d) {
    const n = i + d; if (busy || n < 0 || n >= pages.length) return; busy = true; sfx.page();
    const dir = (d > 0 ? 1 : -1) * (rtl ? -1 : 1); leaf.style.setProperty("--flip", dir); leaf.classList.add("flip-out");
    setTimeout(() => { i = n; paint(); leaf.classList.remove("flip-out"); leaf.classList.add("flip-in"); setTimeout(() => { leaf.classList.remove("flip-in"); busy = false; }, 520); }, 360);
  }
  const key = (e) => { if (e.key === "Escape") close(); if (e.key === "ArrowRight") go(rtl ? -1 : 1); if (e.key === "ArrowLeft") go(rtl ? 1 : -1); };
  let sx = null; stage.addEventListener("pointerdown", (e) => { sx = e.clientX; }); stage.addEventListener("pointerup", (e) => { if (sx !== null && Math.abs(e.clientX - sx) > 60) go((e.clientX - sx < 0 ? 1 : -1) * (rtl ? -1 : 1)); sx = null; });
  function close() { document.removeEventListener("keydown", key); sfx.ambient(false); stage.style.transition = "opacity .4s"; stage.style.opacity = "0"; setTimeout(() => { stage.remove(); onClose?.(); }, 380); }
  document.addEventListener("keydown", key); document.body.append(stage); sfx.open(); sfx.ambient(true); paint();
  const destroy = () => { document.removeEventListener("keydown", key); sfx.ambient(false); stage.remove(); };
  return { close, repaint: paint, destroy };
}
