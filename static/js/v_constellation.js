import { h, icon } from "./ui.js";
import { t } from "./i18n.js";
import { play } from "./constellation.js";

export async function render(el) {
  let stop = null;
  const arena = h("div", { class: "arena" });
  const start = () => { stop?.(); arena.replaceChildren(); stop = play(arena, { delay: 200 }); };
  el.replaceChildren(h("div", { class: "stack" }, h("p", { class: "muted" }, t("const_intro")), arena,
    h("div", { class: "row" }, h("button", { class: "btn ghost", onclick: start }, icon("sparkle"), t("const_again")))));
  requestAnimationFrame(start);
  return () => stop?.();
}
