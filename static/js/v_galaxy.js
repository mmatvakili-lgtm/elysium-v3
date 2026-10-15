// کهکشان خاطرات: حلقه‌ی سه‌بعدی از عکس‌ها؛ با کشیدن/چرخ ماوس بچرخان، با کلیک باز کن (بازسازی «سیاره‌های خاطره»)
import { h, empty } from "./ui.js";
import { t } from "./i18n.js";

export function galaxy(mems, onOpen) {
  const photos = mems.map((m, idx) => ({ m, idx })).filter((x) => x.m.kind === "photo").slice(0, 28);
  if (!photos.length) return { el: empty(t("galaxy_empty")), stop() {} };
  const n = photos.length, step = 360 / n, cw = innerWidth < 600 ? 130 : 190, R = Math.max(cw * 1.5, (cw / 2 / Math.tan(Math.PI / Math.max(n, 3))) * 1.25);
  const ring = h("div", { class: "ring", style: { "--R": R + "px", "--step": step + "deg" } }, photos.map((p, i) => h("div", { class: "card", style: { "--i": i }, role: "button", tabindex: "0", "aria-label": p.m.story || t("memory"), "data-idx": p.idx }, h("img", { src: p.m.thumb || p.m.url, alt: "", draggable: "false" }))));
  const el = h("div", { class: "galaxy", style: { "--cw": cw + "px" } }, h("div", { class: "core" }), ring);
  let rot = 0, vel = 0.12, drag = false, lx = 0, moved = 0, raf = 0, alive = true;
  const apply = () => ring.style.setProperty("--rot", rot + "deg");
  el.addEventListener("pointerdown", (e) => { drag = true; lx = e.clientX; moved = 0; el.setPointerCapture(e.pointerId); });
  el.addEventListener("pointermove", (e) => { if (!drag) return; const dx = e.clientX - lx; lx = e.clientX; moved += Math.abs(dx); vel = dx * 0.25; rot += dx * 0.25; });
  el.addEventListener("pointerup", (e) => { drag = false; if (moved < 6) { const c = document.elementFromPoint(e.clientX, e.clientY)?.closest(".card"); if (c) onOpen(+c.dataset.idx); } });
  el.addEventListener("wheel", (e) => { e.preventDefault(); vel += e.deltaY * 0.01; }, { passive: false });
  el.addEventListener("keydown", (e) => { if (e.key === "Enter") e.target.closest?.(".card") && onOpen(+e.target.dataset.idx); });
  const loop = () => { if (!alive) return; raf = requestAnimationFrame(loop); if (!drag) { rot += vel; vel += (0.12 - vel) * 0.02; } apply(); };
  loop();
  return { el, stop() { alive = false; cancelAnimationFrame(raf); } };
}
