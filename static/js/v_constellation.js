// صورت فلکیِ مشترک: آسمانی ماندگار که هر دو نفر روی آن ستاره می‌گذارند (آرزو، خاطره، قول، پیام کوتاه)،
// ستاره‌ها را به هم وصل می‌کنند و به آسمانشان نام می‌دهند. ستاره‌ی تازه به همراه اعلان می‌رود. بازیِ قدیمیِ «اتصال ستاره‌ها» هم در دکمه‌ی جدا مانده است.
import { h, icon, iconBtn, sheet, toast, confirmBox, fmtDate, num, spinner, empty } from "./ui.js";
import { t, errMsg } from "./i18n.js";
import { api } from "./api.js";
import { sfx, vibrate } from "./sfx.js";
import { burst } from "./fx.js";
import { play } from "./constellation.js";

const KINDS = ["wish", "memory", "promise", "note"], EMOJIS = ["⭐", "💫", "✨", "🌙", "💖", "🕊", "🌹", "🎁", "✈️", "🏠", "💍", "🎶"];

export async function render(el) {
  let D = null, linkMode = false, from = null, raf = 0, alive = true, shoot = [];
  const arena = h("div", { class: "sky-arena", role: "application", "aria-label": t("sk2_aria") });
  const cv = h("canvas"); arena.append(cv);
  const layer = h("div", { class: "sky-stars" }); arena.append(layer);
  const title = h("h2", { class: "sky2-title" }), meta = h("p", { class: "muted small" });
  const linkBtn = h("button", { class: "btn ghost small", "aria-pressed": "false", onclick: () => { linkMode = !linkMode; from = null; sync(); } }, icon("sparkle"), t("sk2_link"));
  const hint = h("p", { class: "hint" });
  el.replaceChildren(h("div", { class: "stack" }, h("div", { class: "row spread" }, h("div", null, title, meta), h("div", { class: "row" }, iconBtn("edit", t("sk2_rename"), rename), h("button", { class: "btn ghost small", onclick: miniGame }, icon("star"), t("sk2_game")), linkBtn)), arena, hint));
  const c = cv.getContext("2d"); let W = 0, H = 0; const bg = Array.from({ length: 90 }, () => ({ x: Math.random(), y: Math.random(), r: Math.random() * 1.3 + .3, p: Math.random() * 6.28, s: .6 + Math.random() * 1.6 }));
  const size = () => { const r = arena.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2); W = r.width; H = r.height; cv.width = W * d; cv.height = H * d; c.setTransform(d, 0, 0, d, 0, 0); };
  size(); const ro = new ResizeObserver(size); ro.observe(arena);
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  function frame(ts) {
    if (!alive) return; raf = requestAnimationFrame(frame); c.clearRect(0, 0, W, H);
    bg.forEach((b) => { c.globalAlpha = .35 + .65 * (reduce ? .7 : (Math.sin(ts / 700 * b.s + b.p) + 1) / 2); c.fillStyle = "#fff"; c.beginPath(); c.arc(b.x * W, b.y * H, b.r, 0, 6.283); c.fill(); });
    c.globalAlpha = 1;
    if (D) {
      const pos = new Map(D.stars.map((s) => [s.id, s]));
      c.lineCap = "round"; c.shadowColor = "#FFD76A"; c.shadowBlur = 12; c.lineWidth = 2;
      D.links.forEach(([a, b], i) => { const A = pos.get(a), B = pos.get(b); if (!A || !B) return; const g = c.createLinearGradient(A.x * W, A.y * H, B.x * W, B.y * H); g.addColorStop(0, "rgba(249,123,34,.9)"); g.addColorStop(1, "rgba(255,215,106,.9)"); c.strokeStyle = g; c.globalAlpha = .75 + .25 * Math.sin(ts / 900 + i); c.beginPath(); c.moveTo(A.x * W, A.y * H); c.lineTo(B.x * W, B.y * H); c.stroke(); });
      if (from != null && pos.get(from)) { const A = pos.get(from); c.setLineDash([6, 6]); c.strokeStyle = "rgba(255,255,255,.6)"; c.beginPath(); c.arc(A.x * W, A.y * H, 26, 0, 6.283); c.stroke(); c.setLineDash([]); }
      c.shadowBlur = 0; c.globalAlpha = 1;
    }
    shoot = shoot.filter((s) => (s.t += 0.016) < 1);
    shoot.forEach((s) => { const x = s.x0 + (s.x1 - s.x0) * s.t, y = s.y0 + (s.y1 - s.y0) * s.t, g = c.createLinearGradient(x, y, x - (s.x1 - s.x0) * .18, y - (s.y1 - s.y0) * .18); g.addColorStop(0, "rgba(255,255,255,.95)"); g.addColorStop(1, "rgba(255,255,255,0)"); c.strokeStyle = g; c.lineWidth = 2.4; c.beginPath(); c.moveTo(x, y); c.lineTo(x - (s.x1 - s.x0) * .18, y - (s.y1 - s.y0) * .18); c.stroke(); });
  }
  raf = requestAnimationFrame(frame);
  const meteor = () => { if (reduce) return; const l = Math.random() < .5; shoot.push({ x0: (l ? .05 : .5) * W, y0: Math.random() * .3 * H, x1: (l ? .5 : .95) * W, y1: (.35 + Math.random() * .3) * H, t: 0 }); };
  const mt = setInterval(() => { if (Math.random() < .5) meteor(); }, 6000);

  async function load() {
    try { D = await api.get("/api/constellation"); } catch (e) { arena.replaceChildren(empty(errMsg(e.code, e.data))); return; }
    paintStars();
  }
  function sync() { linkBtn.setAttribute("aria-pressed", String(linkMode)); linkBtn.classList.toggle("on", linkMode); arena.classList.toggle("linking", linkMode); hint.textContent = linkMode ? (from == null ? t("sk2_link_1") : t("sk2_link_2")) : (D?.stars.length ? t("sk2_hint") : t("sk2_hint0")); }
  function paintStars() {
    title.textContent = D.name || t("sk2_default_name"); meta.textContent = t("sk2_meta", { s: num(D.stars.length), l: num(D.links.length) });
    layer.replaceChildren(...D.stars.map((s, i) => h("button", { class: "sky-star k-" + s.kind + (s.mine ? " mine" : "") + (from === s.id ? " pick" : ""), style: { left: s.x * 100 + "%", top: s.y * 100 + "%", "--d": (i % 7) * .35 + "s" }, "aria-label": s.label,
      onclick: (e) => { e.stopPropagation(); starTap(s); } }, s.emoji)));
    sync();
  }
  async function starTap(s) {
    if (!linkMode) return starSheet(s);
    if (from == null) { from = s.id; sfx.tick(); return paintStars(); }
    if (from === s.id) { from = null; return paintStars(); }
    try { const r = await api.post("/api/constellation/links", { a: from, b: s.id }); sfx.chime?.(); vibrate(20); from = null; await load(); toast(r.linked ? t("sk2_linked") : t("sk2_unlinked")); } catch (e) { toast(errMsg(e.code, e.data), true); }
  }
  arena.addEventListener("click", (e) => {
    if (e.target.closest(".sky-star") || linkMode) return;
    const r = arena.getBoundingClientRect(); addSheet(Math.min(.96, Math.max(.04, (e.clientX - r.left) / r.width)), Math.min(.94, Math.max(.06, (e.clientY - r.top) / r.height)));
  });

  function addSheet(x, y) {
    let kind = "wish", emoji = "⭐";
    const label = h("input", { type: "text", maxlength: 120, placeholder: t("sk2_ph"), required: true }), err = h("p", { class: "error", role: "alert" });
    const em = h("div", { class: "sk2-emojis" }, EMOJIS.map((e) => h("button", { type: "button", class: "chip" + (e === emoji ? " on" : ""), onclick: (ev) => { emoji = e; em.querySelectorAll(".chip").forEach((b) => b.classList.toggle("on", b === ev.currentTarget)); } }, e)));
    const kinds = h("div", { class: "tl-chips" }, KINDS.map((k) => h("button", { type: "button", class: "chip" + (k === kind ? " on" : ""), onclick: (ev) => { kind = k; kinds.querySelectorAll(".chip").forEach((b) => b.classList.toggle("on", b === ev.currentTarget)); } }, t("sk2_k_" + k))));
    const s = sheet(t("sk2_new"), h("form", { class: "stack", onsubmit: async (ev) => {
      ev.preventDefault(); err.textContent = "";
      try { await api.post("/api/constellation/stars", { x, y, label: label.value, emoji, kind }); s.close(); sfx.success?.(); const r = arena.getBoundingClientRect(); burst(r.left + x * r.width, r.top + y * r.height, { n: 18, items: ["✦", "★", "✧"] }); await load(); }
      catch (x2) { err.textContent = errMsg(x2.code, x2.data); }
    } }, h("div", { class: "field" }, h("label", null, t("sk2_label")), label), kinds, em, err, h("div", { class: "actions" }, h("button", { class: "btn", type: "submit" }, icon("sparkle"), t("sk2_place")))));
    setTimeout(() => label.focus(), 80);
  }
  function starSheet(s) {
    const mine = s.mine, label = h("input", { type: "text", maxlength: 120, value: s.label, disabled: !mine });
    const sh = sheet(s.emoji + " " + (s.who || ""), h("div", { class: "stack" }, h("p", { class: "muted small" }, t("sk2_k_" + s.kind) + " · " + fmtDate(s.created_at.slice(0, 10))), mine ? h("div", { class: "field" }, label) : h("p", { class: "display", style: { "font-size": "20px" } }, s.label),
      mine ? h("div", { class: "actions" }, h("button", { class: "btn", onclick: async () => { try { await api.put("/api/constellation/stars/" + s.id, { label: label.value }); sh.close(); load(); } catch (e) { toast(errMsg(e.code), true); } } }, t("save")),
        h("button", { class: "btn danger", onclick: async () => { if (!(await confirmBox(t("sk2_del_q")))) return; await api.del("/api/constellation/stars/" + s.id); sh.close(); load(); } }, icon("trash"), t("delete"))) : null));
  }
  function rename() {
    const n = h("input", { type: "text", maxlength: 60, value: D?.name || "", placeholder: t("sk2_default_name") });
    const s = sheet(t("sk2_rename"), h("form", { class: "stack", onsubmit: async (e) => { e.preventDefault(); await api.put("/api/constellation/name", { name: n.value }); s.close(); load(); } }, h("div", { class: "field" }, n), h("div", { class: "actions" }, h("button", { class: "btn", type: "submit" }, t("save")))));
  }
  function miniGame() { let stop; const box = h("div", { class: "arena" }); const s = sheet(t("sk2_game"), h("div", { class: "stack" }, h("p", { class: "muted small" }, t("const_intro")), box), { onclose: () => stop?.() }); requestAnimationFrame(() => { stop = play(box, { delay: 200 }); }); }
  await load();
  return () => { alive = false; cancelAnimationFrame(raf); clearInterval(mt); ro.disconnect(); };
}
