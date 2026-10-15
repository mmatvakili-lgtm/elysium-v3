// مینی‌گیم صورت فلکی (بازسازی): ستاره‌ها را به هم وصل کن؛ با کامل شدن، یک راز آسمانی باز می‌شود.
import { h, sheet } from "./ui.js";
import { t } from "./i18n.js";
import { sfx, vibrate } from "./sfx.js";
import { burst } from "./fx.js";

const PATTERNS = [
  [[.15, .38], [.3, .62], [.5, .42], [.7, .64], [.85, .34]],                                   // W
  [[.5, .78], [.22, .5], [.3, .26], [.5, .38], [.7, .26], [.78, .5]],                          // قلب
  [[.12, .55], [.28, .42], [.45, .5], [.6, .38], [.78, .3], [.84, .52], [.62, .64]],           // ملاقه
  [[.5, .2], [.28, .52], [.72, .52], [.5, .8]],                                                // الماس
  [[.2, .7], [.3, .36], [.5, .56], [.7, .36], [.8, .7]],                                       // تاج
];
const COOL = 12 * 3600 * 1000, KEY = "elysium_constellation_at";
export const constellationReady = () => { try { return Date.now() - Number(localStorage.getItem(KEY) || 0) > COOL; } catch { return true; } };

/** در ظرف `box` بازی را اجرا می‌کند. برمی‌گرداند تابع پاک‌سازی. */
export function play(box, { delay = 0, onDone } = {}) {
  const pts = PATTERNS[Math.floor(Math.random() * PATTERNS.length)].map(([x, y]) => [x + (Math.random() - 0.5) * 0.04, y + (Math.random() - 0.5) * 0.04]);
  const cv = h("canvas"); box.append(cv); const c = cv.getContext("2d"); let W = 0, H = 0, links = [], last = -1, done = 0, alive = true, raf = 0;
  const size = () => { const r = box.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2); W = r.width; H = r.height; cv.width = W * d; cv.height = H * d; c.setTransform(d, 0, 0, d, 0, 0); };
  size(); const ro = new ResizeObserver(size); ro.observe(box);
  const stars = pts.map(([x, y], i) => { const s = h("div", { class: "cstar", style: { left: x * 100 + "%", top: y * 100 + "%" }, role: "button", "aria-label": t("const_star", { n: i + 1 }), onclick: () => hit(i) }); box.append(s); setTimeout(() => alive && s.classList.add("show"), delay + i * 260); return s; });
  const draw = () => { if (!alive) return; raf = requestAnimationFrame(draw); c.clearRect(0, 0, W, H); c.lineCap = "round"; c.shadowColor = "#FFD76A"; c.shadowBlur = 14; c.lineWidth = 2.4;
    links.forEach(([a, b], k) => { const g = c.createLinearGradient(pts[a][0] * W, pts[a][1] * H, pts[b][0] * W, pts[b][1] * H); g.addColorStop(0, "rgba(249,123,34,.95)"); g.addColorStop(1, "rgba(255,215,106,.95)"); c.strokeStyle = g; c.beginPath(); c.moveTo(pts[a][0] * W, pts[a][1] * H); c.lineTo(pts[b][0] * W, pts[b][1] * H); c.stroke(); }); };
  draw();
  function hit(i) {
    if (stars[i].classList.contains("connected")) return;
    stars[i].classList.add("connected"); done++; sfx.tick(); vibrate(15); try { sfx.pop(); } catch {}
    if (last >= 0) links.push([last, i]); last = i;
    if (done === stars.length) setTimeout(() => { try { localStorage.setItem(KEY, String(Date.now())); } catch {} sfx.success(); sfx.chime(); vibrate([60, 40, 60, 40, 100]); const r = box.getBoundingClientRect(); burst(r.left + r.width / 2, r.top + r.height / 2, { n: 40, items: ["✦", "★", "✧"] }); reward(); onDone?.(); }, 700);
  }
  return () => { alive = false; cancelAnimationFrame(raf); ro.disconnect(); cv.remove(); stars.forEach((s) => s.remove()); };
}
function reward() {
  const poems = [t("const_p1"), t("const_p2"), t("const_p3")];
  const s = sheet(null, h("div", { class: "ritual" }, h("div", { class: "big-icon" }, "🌌"), h("h2", null, t("const_title")), h("p", null, poems[Math.floor(Math.random() * poems.length)]), h("button", { class: "btn", onclick: () => s.close() }, t("close"))));
}

/** حالت سراسری روی صفحه (مثل نسخه‌ی قبلی): چند ثانیه پس از ورود، ستاره‌ها ظاهر می‌شوند. */
export function overlay() {
  if (!constellationReady() || document.querySelector(".constellation-layer")) return;
  const layer = h("div", { class: "constellation-layer" }); document.body.append(layer);
  const stop = play(layer, { delay: 4200, onDone: () => setTimeout(end, 400) });
  const timer = setTimeout(end, 45000);
  function end() { clearTimeout(timer); stop(); layer.remove(); }
}
