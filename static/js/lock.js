// قفل برنامه با PIN (روی همین دستگاه): PIN هرگز به سرور نمی‌رود؛ فقط هش PBKDF2 در مرورگر ذخیره می‌شود.
import { h, icon } from "./ui.js";
import { t } from "./i18n.js";

const K = { hash: "elysium_pin", salt: "elysium_pin_salt", mins: "elysium_pin_mins", fails: "elysium_pin_fails", until: "elysium_pin_until" };
const ls = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} }, del: (k) => { try { localStorage.removeItem(k); } catch {} } };
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
async function derive(pin, salt) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations: 150000 }, key, 256));
}
export const supported = () => !!(window.crypto && crypto.subtle);
export const isEnabled = () => !!ls.get(K.hash);
export const getMinutes = () => Number(ls.get(K.mins) ?? 1);
export const setMinutes = (m) => ls.set(K.mins, String(m));
export async function setPin(pin) { const salt = hex(crypto.getRandomValues(new Uint8Array(16))); ls.set(K.salt, salt); ls.set(K.hash, await derive(pin, salt)); ls.del(K.fails); ls.del(K.until); }
export const clearPin = () => Object.values(K).forEach((k) => k === K.mins || ls.del(k));
export async function checkPin(pin) { return (await derive(pin, ls.get(K.salt) || "")) === ls.get(K.hash); }

let overlay = null, hiddenAt = 0;
export const isLocked = () => !!overlay;

export function lockNow(onForgot) {
  if (!isEnabled() || overlay) return;
  let pin = "";
  const dots = h("div", { class: "lk-dots", "aria-hidden": "true" }), msg = h("p", { class: "lk-msg", role: "status" });
  const draw = () => dots.replaceChildren(...Array.from({ length: Math.max(4, pin.length) }, (_, i) => h("i", { class: i < pin.length ? "on" : "" })));
  const wait = () => Math.max(0, Math.ceil((Number(ls.get(K.until) || 0) - Date.now()) / 1000));
  async function submit() {
    if (wait() > 0 || pin.length < 4) return;
    if (await checkPin(pin)) { ls.del(K.fails); ls.del(K.until); overlay.remove(); overlay = null; document.removeEventListener("keydown", keys, true); document.documentElement.classList.remove("locked"); return; }
    const n = Number(ls.get(K.fails) || 0) + 1; ls.set(K.fails, String(n)); pin = ""; draw();
    overlay.classList.remove("shake"); void overlay.offsetWidth; overlay.classList.add("shake");
    if (n >= 5) { ls.set(K.until, String(Date.now() + 30000 * 2 ** Math.min(n - 5, 6))); tick(); } else msg.textContent = t("lk_wrong", { n: 5 - n });
  }
  function tick() { const w = wait(); if (w > 0) { msg.textContent = t("lk_wait", { n: w }); setTimeout(tick, 1000); } else if (Number(ls.get(K.fails) || 0) >= 5) msg.textContent = ""; }
  const press = (d) => { if (wait() > 0) return; if (d === "⌫") pin = pin.slice(0, -1); else if (pin.length < 8) pin += d; draw(); if (pin.length >= 6 && d !== "⌫") submit(); };
  const keys = (e) => { if (/^\d$/.test(e.key)) press(e.key); else if (e.key === "Backspace") press("⌫"); else if (e.key === "Enter") submit(); else return; e.preventDefault(); };
  const pad = h("div", { class: "lk-pad" }, ["1", "2", "3", "4", "5", "6", "7", "8", "9", "⌫", "0", "✓"].map((d) => h("button", { type: "button", class: "lk-key", "aria-label": d === "⌫" ? t("delete") : d === "✓" ? t("confirm") : d, onclick: () => (d === "✓" ? submit() : press(d)) }, d)));
  overlay = h("div", { class: "lk", role: "dialog", "aria-modal": "true", "aria-label": t("lk_title"), tabindex: -1 },
    h("div", { class: "lk-box" }, h("div", { class: "lk-ico" }, icon("lock")), h("h2", null, t("lk_title")), dots, msg, pad,
      h("button", { type: "button", class: "btn ghost small", onclick: () => { if (confirm(t("lk_forgot_q"))) { clearPin(); overlay.remove(); overlay = null; document.removeEventListener("keydown", keys, true); document.documentElement.classList.remove("locked"); (onForgot || (() => {}))(); } } }, t("lk_forgot"))));
  document.addEventListener("keydown", keys, true);
  draw(); document.body.append(overlay); document.documentElement.classList.add("locked"); overlay.focus(); tick();
}

let onForgotCb = null;
export function initLock(onForgot) {
  onForgotCb = onForgot;
  if (isEnabled()) lockNow(onForgot);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) hiddenAt = Date.now();
    else if (isEnabled() && hiddenAt && Date.now() - hiddenAt >= getMinutes() * 60000) lockNow(onForgotCb);
  });
}
export const lockNowPublic = () => lockNow(onForgotCb);
