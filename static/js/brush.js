// انتخاب‌گر اندازه‌ی قلم: دکمه‌ی پیش‌نمایش زنده + پنل با اسلایدر بزرگ و پنج اندازه‌ی آماده
import { h } from "./ui.js";
import { t } from "./i18n.js";

const PRESETS = [4, 10, 20, 34, 52];

export function brushPicker({ value = 8, min = 2, max = 64, color = () => "#fff", onChange }) {
  let v = value, open = false;
  const dot = (size, c) => h("i", { class: "bp-dot", style: { "inline-size": Math.max(4, Math.min(44, size * 0.8)) + "px", "block-size": Math.max(4, Math.min(44, size * 0.8)) + "px", background: c } });
  const btn = h("button", { type: "button", class: "bp-btn", "aria-haspopup": "true", "aria-expanded": "false", "aria-label": t("brush") });
  const panel = h("div", { class: "bp-panel", hidden: true, role: "group", "aria-label": t("brush") });
  const root = h("div", { class: "bp" }, btn, panel);
  const range = h("input", { type: "range", min, max, value: v, class: "bp-range", "aria-label": t("brush"), oninput: (e) => set(+e.target.value) });
  const num = h("output", { class: "bp-num" }, String(v)), prev = h("div", { class: "bp-prev" });
  const draw = () => {
    btn.replaceChildren(h("span", { class: "bp-well" }, dot(v, color())), h("small", null, String(v)));
    prev.replaceChildren(dot(v * 1.6, color())); num.textContent = String(v); range.value = String(v);
    panel.querySelectorAll(".bp-pre").forEach((b) => b.setAttribute("aria-pressed", String(+b.dataset.s === v)));
  };
  const set = (n) => { v = Math.max(min, Math.min(max, Math.round(n))); onChange?.(v); draw(); };
  panel.append(prev, h("div", { class: "bp-line" }, range, num),
    h("div", { class: "bp-pres" }, PRESETS.map((s) => h("button", { type: "button", class: "bp-pre", "data-s": s, "aria-label": String(s), onclick: () => set(s) }, dot(s * 0.62, "currentColor")))));
  const toggle = (on) => { open = on; panel.hidden = !on; btn.setAttribute("aria-expanded", String(on)); };
  btn.addEventListener("click", (e) => { e.stopPropagation(); toggle(!open); draw(); });
  const away = (e) => { if (open && !root.contains(e.target)) toggle(false); };
  document.addEventListener("pointerdown", away);
  new MutationObserver(() => { if (!root.isConnected) document.removeEventListener("pointerdown", away); }).observe(document.body, { childList: true, subtree: true });
  draw();
  root.refresh = draw;
  return root;
}
