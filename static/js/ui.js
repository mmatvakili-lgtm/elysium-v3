// ابزارهای رابط: ساخت DOM امن (بدون innerHTML برای داده‌ی کاربر)، آیکون، پنجره، اعلان
import { t, lang } from "./i18n.js";

export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else if (k === "style" && typeof v === "object") for (const [p, val] of Object.entries(v)) el.style.setProperty(p, val);
    else if (k === "value") el.value = v;
    else if (v === true) el.setAttribute(k, "");
    else el.setAttribute(k, v);
  }
  if (tag === "img") { if (!el.hasAttribute("loading")) el.loading = "lazy"; el.decoding = "async"; }   // تصاویر خارج از دید دیرتر لود شوند
  const add = (c) => {
    if (c == null || c === false) return;
    if (Array.isArray(c)) return c.forEach(add);
    el.append(c.nodeType ? c : document.createTextNode(String(c)));
  };
  kids.forEach(add);
  return el;
}

const ICONS = {
  gift: "M3 8h18v4H3zM5 12v9h14v-9M12 8v13M12 8C9 8 8 3.5 10.5 3.5S12 8 12 8zM12 8c3 0 4-4.5 1.5-4.5S12 8 12 8",
  eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6",
  eyeoff: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6M3 3l18 18",
  home: "M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10",
  mail: "M3 6h18v12H3zM3 7l9 7 9-7",
  image: "M3 5h18v14H3zM8 11a2 2 0 100-4 2 2 0 000 4M21 16l-5-5-8 8",
  clock: "M12 3a9 9 0 100 18 9 9 0 000-18M12 7v5l3 2",
  music: "M9 18V5l11-2v13M9 18a3 3 0 11-6 0 3 3 0 016 0M20 16a3 3 0 11-6 0 3 3 0 016 0",
  lock: "M5 11h14v10H5zM8 11V8a4 4 0 018 0v3",
  gem: "M6 3h12l4 6-10 12L2 9zM2 9h20M9 3l3 6 3-6",
  pen: "M4 20h4L19 9l-4-4L4 16zM14 6l4 4",
  gear: "M12 15a3 3 0 100-6 3 3 0 000 6M19 12a7 7 0 00-.1-1.2l2-1.5-2-3.4-2.3 1a7 7 0 00-2-1.2L14.2 3h-4l-.4 2.7a7 7 0 00-2 1.2l-2.3-1-2 3.4 2 1.5a7 7 0 000 2.4l-2 1.5 2 3.4 2.3-1a7 7 0 002 1.2l.4 2.7h4l.4-2.7a7 7 0 002-1.2l2.3 1 2-3.4-2-1.5c.1-.4.1-.8.1-1.2",
  plus: "M12 5v14M5 12h14",
  refresh: "M20 11a8 8 0 10-2.3 5.7M20 4v7h-7",
  minus: "M5 12h14",
  x: "M6 6l12 12M18 6L6 18",
  check: "M5 13l4 4L19 7",
  trash: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3",
  edit: "M4 20h4L19 9l-4-4L4 16z",
  heart: "M12 20s-8-5-8-11a4.5 4.5 0 018-2.8A4.5 4.5 0 0120 9c0 6-8 11-8 11z",
  play: "M7 4l13 8-13 8z",
  pause: "M8 4v16M16 4v16",
  next: "M5 4l10 8-10 8zM19 4v16",
  prev: "M19 4L9 12l10 8zM5 4v16",
  mic: "M12 3a3 3 0 013 3v6a3 3 0 01-6 0V6a3 3 0 013-3M5 11a7 7 0 0014 0M12 18v3",
  menu: "M4 6h16M4 12h16M4 18h16",
  back: "M15 5l-7 7 7 7",
  send: "M3 11l18-8-8 18-2-8z",
  video: "M3 6h13v12H3zM16 10l5-3v10l-5-3",
  star: "M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z",
  key: "M14 10a5 5 0 11-4 2l-7 7v-3h3v-3h3l1-1",
  eraser: "M4 16l9-10 7 6-6 8H8zM9 20h11",
  undo: "M9 14L4 9l5-5M4 9h11a5 5 0 010 10h-3",
  download: "M12 4v12M7 11l5 5 5-5M5 20h14",
  copy: "M8 8h12v12H8zM4 16V4h12",
  logout: "M10 4H4v16h6M15 8l4 4-4 4M19 12H9",
  brush: "M20 4l-9 9M11 13c-3 0-4 2-4 4s-2 3-4 3c3 2 9 1 9-4 0-1-.5-3-1-3z",
  sun: "M12 8a4 4 0 100 8 4 4 0 000-8M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
  user: "M12 12a4 4 0 100-8 4 4 0 000 8M4 21a8 8 0 0116 0",
  shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4",
  volume: "M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 010 6",
  mute: "M4 9v6h4l5 4V5L8 9zM17 9l4 6M21 9l-4 6",
  chev: "M6 9l6 6 6-6",
  moon: "M20 14A8 8 0 1110 4a6 6 0 0010 10z",
  cloud: "M7 18a4 4 0 010-8 5 5 0 019.6-1A4.5 4.5 0 0117 18z",
  sparkle: "M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z",
  palette: "M12 3a9 9 0 100 18c1.5 0 2-1 1.5-2s0-2 1.5-2h2a3 3 0 003-3c0-6-4-11-8-11M7.5 12a1 1 0 100-2 1 1 0 000 2M10 8a1 1 0 100-2 1 1 0 000 2M15 8a1 1 0 100-2 1 1 0 000 2",
  globe: "M12 3a9 9 0 100 18 9 9 0 000-18M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18",
  book: "M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2zM4 19a2 2 0 012-2h13",
  bird: "M21 5c-1.5 2-3.5 3-6 3-1.2-2-3.4-3-5.5-2C6.5 7.2 6 11 8 13c-3 0-5.5 2-7 5 4-2 7.5-2.5 11-1.5 5 1.5 9-2 9-8.5l-2-1 2-2zM15 8l-4 4",
  pin: "M12 21s-7-6-7-11a7 7 0 0114 0c0 5-7 11-7 11zM12 12a2 2 0 100-4 2 2 0 000 4",
  drop: "M12 3s6 6.5 6 11a6 6 0 01-12 0c0-4.5 6-11 6-11z",
  calendar: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  chart: "M4 20V4M4 20h16M8 16v-4M12 16V8M16 16v-6",
  left: "M15 5l-7 7 7 7",
  right: "M9 5l7 7-7 7",
};
export function icon(name) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", "icon" + (["back", "next", "prev", "send"].includes(name) ? " dir" : "")); s.setAttribute("aria-hidden", "true");
  const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
  p.setAttribute("d", ICONS[name] || ICONS.star); s.append(p);
  return s;
}
/** فیلد رمز با دکمهٔ نمایش/پنهان کردن */
export function pwField(input) {
  const eye = h("button", { type: "button", class: "eye", "aria-pressed": "false", "aria-label": t("pw_show"), title: t("pw_show") }, icon("eye"));
  eye.addEventListener("click", () => {
    const show = input.type === "password"; input.type = show ? "text" : "password";
    eye.setAttribute("aria-pressed", String(show)); const l = t(show ? "pw_hide" : "pw_show"); eye.setAttribute("aria-label", l); eye.title = l; eye.replaceChildren(icon(show ? "eyeoff" : "eye"));
  });
  return h("div", { class: "pwf" }, input, eye);
}
export const iconBtn = (name, label, onclick, extra = "") => h("button", { class: "icon-btn " + extra, "aria-label": label, title: label, onclick }, icon(name));

// ---------- اعداد و تاریخ ----------
export const num = (n) => Number(n).toLocaleString(lang() === "fa" ? "fa-IR" : "en-US", { useGrouping: false });
const cache = {};
function fmt(opts, cal) {
  const key = lang() + cal + JSON.stringify(opts);
  return (cache[key] ||= new Intl.DateTimeFormat(lang() === "fa" ? `fa-IR${cal === "jalali" ? "-u-ca-persian" : ""}` : (cal === "jalali" ? "en-US-u-ca-persian" : "en-GB"), opts));
}
let CAL = "gregorian";
export const setCalendar = (c) => { CAL = c; };
export const getCalendar = () => CAL;
export const fmtDate = (iso, opts = { dateStyle: "long" }) => iso ? fmt(opts, CAL).format(new Date(iso.length === 10 ? iso + "T12:00:00" : iso)) : "";
export const fmtDateTime = (iso) => iso ? fmt({ dateStyle: "medium", timeStyle: "short" }, CAL).format(new Date(iso)) : "";
export function ago(iso) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  const rtf = new Intl.RelativeTimeFormat(lang() === "fa" ? "fa" : "en", { numeric: "auto" });
  if (s < 60) return rtf.format(0, "second");
  if (s < 3600) return rtf.format(-Math.floor(s / 60), "minute");
  if (s < 86400) return rtf.format(-Math.floor(s / 3600), "hour");
  return rtf.format(-Math.floor(s / 86400), "day");
}
export function elapsedText(e) {
  const p = [];
  if (e.years) p.push(t("u_years", { n: num(e.years) }));
  if (e.months) p.push(t("u_months", { n: num(e.months) }));
  if (e.days || !p.length) p.push(t("u_days", { n: num(e.days) }));
  return p.join(t("and"));
}
export function countdown(untilIso) {
  let s = Math.max(0, Math.floor((new Date(untilIso).getTime() - Date.now()) / 1000));
  const d = Math.floor(s / 86400), hh = Math.floor((s % 86400) / 3600), mm = Math.floor((s % 3600) / 60), ss = s % 60;
  const pad = (x) => String(x).padStart(2, "0");
  return (d ? `${d}d ` : "") + `${pad(hh)}:${pad(mm)}:${pad(ss)}`;
}

// ---------- لایه‌ها ----------
const layer = () => document.getElementById("layer");
export function sheet(title, content, { onclose, locked = false } = {}) {
  const close = () => { scrim.remove(); document.removeEventListener("keydown", esc); onclose?.(); };
  const esc = (e) => !locked && e.key === "Escape" && close();
  const scrim = h("div", { class: "scrim", onclick: (e) => !locked && e.target === scrim && close() },
    h("div", { class: "sheet", role: "dialog", "aria-modal": "true", "aria-label": title }, title ? h("h2", null, title) : null, content));
  document.addEventListener("keydown", esc);
  layer().append(scrim);
  scrim.querySelector("input,textarea,select,button")?.focus?.();
  return { close, el: scrim };
}
export function confirmBox(message, { danger = true, ok = t("confirm") } = {}) {
  return new Promise((res) => {
    const s = sheet(null, h("div", { class: "stack" }, h("p", null, message),
      h("div", { class: "actions" },
        h("button", { class: "btn ghost", onclick: () => { res(false); s.close(); } }, t("cancel")),
        h("button", { class: "btn " + (danger ? "danger" : ""), onclick: () => { res(true); s.close(); } }, ok))), { onclose: () => res(false) });
  });
}
export function toast(msg, isErr = false) {
  const el = h("div", { class: "toast" + (isErr ? " err" : ""), role: "status" }, msg);
  document.getElementById("toasts").append(el);
  setTimeout(() => el.remove(), 3200);
}
export const spinner = () => h("div", { class: "spinner", role: "progressbar" });
// اسکلت بارگذاری برای تعویض صفحه (به‌جای چرخنده‌ی وسط صفحه)؛ همان نقش progressbar را دارد
export const skeleton = () => h("div", { class: "skel", role: "progressbar", "aria-busy": "true" }, h("i", { class: "tall" }), h("i"), h("i"));
const EMPTY_KINDS = ["night", "dusk", "sunset", "dawn", "flower", "city"], emptyCache = new Map();
export function empty(text, action) {
  const art = h("div", { class: "em-art", "aria-hidden": "true" }), root = h("div", { class: "empty v7" }, art, h("p", null, text), action || null);
  const k = EMPTY_KINDS[[...String(text)].reduce((a, c) => a + c.charCodeAt(0), 0) % EMPTY_KINDS.length];
  import("./v7.js").then(({ Art }) => {
    let src = emptyCache.get(k); if (!src) { const tmp = document.createElement("div"); Art.scene(tmp, { kind: k, seed: 4, w: 320, h: 170 }); src = tmp.firstChild; emptyCache.set(k, src); }
    const c = document.createElement("canvas"); c.width = 320; c.height = 170; c.getContext("2d").drawImage(src, 0, 0); art.append(c);
  }).catch(() => {});
  return root;
}
export function avatar(user, big = false) {
  const el = h("span", { class: "avatar" + (big ? " lg" : ""), style: { "--c": user.color || "var(--panel-2)" } });
  if (user.avatar) el.style.backgroundImage = `url("${user.avatar}")`;
  else el.textContent = (user.display_name || "?").trim().slice(0, 1).toUpperCase();
  return el;
}
export async function copyText(s) { try { await navigator.clipboard.writeText(s); toast(t("copied")); } catch { toast(s); } }
export function pick(accept, multiple = false) {
  return new Promise((res) => {
    const i = h("input", { type: "file", accept, multiple, hidden: true });
    i.addEventListener("change", () => res([...i.files]));
    document.body.append(i); i.click(); setTimeout(() => i.remove(), 60000);
  });
}
// کوچک‌کردن عکس پیش از ارسال (کاهش حجم + حذف متادیتا از سمت کلاینت)
export async function shrinkImage(file, max = 2000) {
  if (!file.type.startsWith("image/") || file.type === "image/gif") return file;
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = Object.assign(document.createElement("canvas"), { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.88));
    return blob ? new File([blob], "photo.jpg", { type: "image/jpeg" }) : file;
  } catch { return file; }
}
// ---------- کپسول لغزنده روی تمام نوارهای تب (.seg) ----------
function placeSegPill(seg) {
  if (!seg || !seg.isConnected) return;
  const active = seg.querySelector('button[aria-selected="true"], button[aria-pressed="true"]');
  let pill = seg.querySelector(":scope > .seg-pill");
  if (!active) { if (pill) pill.style.opacity = "0"; return; }
  if (!pill) {
    pill = document.createElement("span");
    pill.className = "seg-pill";
    pill.setAttribute("aria-hidden", "true");
    seg.prepend(pill);
  }
  const w = active.offsetWidth, h0 = active.offsetHeight;
  if (!w || !h0) return;
  pill.style.width = w + "px";
  pill.style.height = h0 + "px";
  pill.style.transform = `translate3d(${active.offsetLeft}px, ${active.offsetTop}px, 0)`;
  pill.style.opacity = "1";
}

let segObs = null;
export function initSegPills(rootEl = document.body) {
  const scan = (node) => {
    if (!node || node.nodeType !== 1) return;
    if (node.classList?.contains("seg")) placeSegPill(node);
    node.querySelectorAll?.(".seg").forEach(placeSegPill);
  };
  scan(rootEl);
  if (segObs) return;
  const rafScan = () => requestAnimationFrame(() => document.querySelectorAll(".seg").forEach(placeSegPill));
  segObs = new MutationObserver((muts) => {
    for (const m of muts) {
      if (m.type === "attributes") {
        const seg = m.target.closest?.(".seg");
        if (seg) requestAnimationFrame(() => placeSegPill(seg));
      } else if (m.addedNodes.length) {
        rafScan();
        break;
      }
    }
  });
  segObs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-selected", "aria-pressed"] });
  window.addEventListener("resize", rafScan, { passive: true });
}
