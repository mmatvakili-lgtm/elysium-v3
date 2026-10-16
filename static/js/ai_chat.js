// چت‌باکس دستیار هوشمند: دکمه‌ی شناور + پنل گفتگو (راهنمای سایت، کمک در نوشتن، گپ و ایده).
// تاریخچه فقط در sessionStorage/localStorage همین مرورگر می‌ماند؛ هیچ متنی روی سرور ذخیره نمی‌شود.
import { h, icon, toast, confirmBox } from "./ui.js";
import { t, errMsg } from "./i18n.js";
import { api, S } from "./api.js";

const KEY = "elysium_ai_chat";
const SUGGEST = [["aic_s1", "aic_q1"], ["aic_s2", "aic_q2"], ["aic_s3", "aic_q3"], ["aic_s4", "aic_q4"]];
let root = null, msgs = [], busy = false;

const load = () => { try { const v = JSON.parse(localStorage.getItem(KEY + ":" + S.user.id) || "[]"); return Array.isArray(v) ? v.slice(-40) : []; } catch { return []; } };
const save = () => { try { localStorage.setItem(KEY + ":" + S.user.id, JSON.stringify(msgs.slice(-40))); } catch { /* حالت خصوصی یا بسته */ } };

export function unmount() { root?.remove(); root = null; msgs = []; busy = false; document.removeEventListener("keydown", onKey); }
function onKey(e) { if (e.key === "Escape" && root?.classList.contains("open")) toggle(false); }
function toggle(open) {
  if (!root) return;
  root.classList.toggle("open", open);
  root.querySelector(".aic-fab").setAttribute("aria-expanded", String(open));
  if (open) setTimeout(() => { root.querySelector(".aic-input")?.focus({ preventScroll: true }); scrollEnd(); }, 60);
}
const scrollEnd = () => { const l = root?.querySelector(".aic-list"); if (l) l.scrollTop = l.scrollHeight; };

export function mount() {
  unmount();
  if (!S.config?.ai_available || !S.space) return;
  msgs = load();
  const list = h("div", { class: "aic-list", role: "log", "aria-live": "polite" });
  const input = h("textarea", { class: "aic-input", rows: "1", maxlength: "1500", placeholder: t("aic_ph"), "aria-label": t("aic_ph") });
  const sendBtn = h("button", { class: "aic-send", type: "button", "aria-label": t("aic_send"), onclick: () => send(input.value) }, icon("send"));
  const grow = () => { input.style.blockSize = "auto"; input.style.blockSize = Math.min(input.scrollHeight, 120) + "px"; };
  input.addEventListener("input", grow);
  input.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(input.value); } });

  const bubble = (m) => h("div", { class: "aic-msg " + (m.role === "user" ? "me" : "bot") }, h("div", { class: "aic-bubble" }, m.text));
  function paint() {
    const kids = [h("div", { class: "aic-msg bot" }, h("div", { class: "aic-bubble" }, t("aic_hello")))];
    if (!msgs.length) kids.push(h("div", { class: "aic-chips" }, SUGGEST.map(([s, q]) => h("button", { class: "chip", type: "button", onclick: () => send(t(q)) }, t(s)))));
    msgs.forEach((m) => kids.push(bubble(m)));
    if (busy) kids.push(h("div", { class: "aic-msg bot" }, h("div", { class: "aic-bubble aic-typing", "aria-label": t("aic_typing") }, h("i"), h("i"), h("i"))));
    list.replaceChildren(...kids); scrollEnd();
  }
  async function send(raw) {
    const text = String(raw || "").trim().slice(0, 1500);
    if (!text || busy) return;
    const history = msgs.slice(-10);
    msgs.push({ role: "user", text }); busy = true; input.value = ""; grow(); sendBtn.disabled = true; paint();
    try {
      const d = await api.post("/api/ai/chat", { text, history });
      msgs.push({ role: "model", text: d.reply });
    } catch (e) {
      msgs.pop();                                         // پیام ناموفق را برمی‌گردانیم تا کاربر دوباره بفرستد
      input.value = text; grow(); toast(errMsg(e.code, e.data), true);
    } finally { busy = false; sendBtn.disabled = false; save(); paint(); input.focus({ preventScroll: true }); }
  }
  const clear = async () => { if (!msgs.length || !(await confirmBox(t("aic_clear_q")))) return; msgs = []; save(); paint(); };

  const panel = h("section", { class: "aic-panel glass", role: "dialog", "aria-label": t("aic_title") },
    h("header", { class: "aic-head" }, h("span", { class: "aic-logo", "aria-hidden": "true" }, icon("sparkle")),
      h("div", { class: "grow" }, h("strong", null, t("aic_title")), h("span", { class: "small muted" }, t("aic_sub"))),
      h("button", { class: "icon-btn", type: "button", "aria-label": t("aic_clear"), title: t("aic_clear"), onclick: clear }, icon("trash")),
      h("button", { class: "icon-btn", type: "button", "aria-label": t("close"), onclick: () => toggle(false) }, icon("x"))),
    list, h("p", { class: "aic-note small muted" }, t("aic_note")),
    h("div", { class: "aic-compose" }, input, sendBtn));
  const fab = h("button", { class: "aic-fab glass", type: "button", "aria-label": t("aic_open"), "aria-expanded": "false", onclick: () => toggle(!root.classList.contains("open")) }, icon("sparkle"));
  root = h("div", { class: "aic" }, panel, fab);
  document.body.append(root);
  document.addEventListener("keydown", onKey);
  paint();
}
