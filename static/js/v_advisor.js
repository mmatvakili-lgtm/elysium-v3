// مشاور رابطه: پیشنهاد مشخص برای قرار، گفت‌وگو، آشتی، عذرخواهی، قدردانی، آخر هفته، پیام عاشقانه و سورپرایز.
// امکانات: لحن، گفت‌وگوی ادامه‌دار («کم‌خرج‌تر کن»)، و ذخیره‌ی پیشنهادهای خوب برای هر دو نفر. به مدل فقط شمارش‌های کلی و متن اختیاری داده می‌شود.
import { h, icon, spinner, toast, copyText, confirmBox } from "./ui.js";
import { t, errMsg } from "./i18n.js";
import { api } from "./api.js";
import { sfx } from "./sfx.js";
import { reveal } from "./fx.js";

const KINDS = [["date", "🍷"], ["talk", "💬"], ["reconnect", "🧭"], ["conflict", "🕊"], ["apology", "🌷"], ["gratitude", "🙏"], ["weekend", "🌄"], ["love", "💌"], ["surprise", "🎁"]];
const TONES = ["warm", "playful", "calm"];
const QUICK = ["adv_q_short", "adv_q_cheaper", "adv_q_romantic", "adv_q_tonight"];   // برچسب و متن کامل هر کدام در strings

export async function render(el) {
  let kind = "date", tone = "warm", thread = [];   // thread: [{role: "ai"|"user", text, source, kind}]
  let saved = [];
  const note = h("textarea", { maxlength: 300, placeholder: t("adv_note_ph"), "aria-label": t("adv_note_ph"), style: { "min-block-size": "70px" } });
  const thr = h("div", { class: "stack adv-thread", "aria-live": "polite" });
  const follow = h("input", { type: "text", maxlength: 300, placeholder: t("adv_follow_ph"), "aria-label": t("adv_follow_ph"), onkeydown: (e) => { if (e.key === "Enter") { e.preventDefault(); ask(follow.value.trim()); } } });
  const followBar = h("div", { class: "stack", hidden: true });
  const savedBox = h("section", { class: "panel glass reveal stack" });
  const kindChips = h("div", { class: "tl-chips", role: "group", "aria-label": t("adv_kind") }, KINDS.map(([k, e]) => h("button", { type: "button", class: "chip" + (k === kind ? " on" : ""), "aria-pressed": String(k === kind), onclick: (ev) => { kind = k; kindChips.querySelectorAll(".chip").forEach((b) => { const on = b === ev.currentTarget; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); }); } }, e + " " + t("adv_k_" + k))));
  const toneSeg = h("div", { class: "seg", role: "radiogroup", "aria-label": t("adv_tone") }, TONES.map((k) => h("button", { type: "button", role: "radio", "aria-checked": String(k === tone), onclick: (ev) => { tone = k; toneSeg.querySelectorAll("button").forEach((b) => { b.setAttribute("aria-checked", String(b === ev.currentTarget)); }); } }, t("adv_tone_" + k))));

  // ---------- یک پاسخ در گفت‌وگو
  function card(m, i) {
    const ai = m.role === "ai";
    return h("section", { class: "panel glass reveal adv-card" + (ai ? "" : " adv-you") },
      ai ? h("p", { class: "adv-text" }, m.text) : h("p", { class: "adv-text muted" }, "↪ " + m.text),
      ai ? h("div", { class: "row spread" }, h("small", { class: "muted" }, m.source === "ai" ? t("adv_src_ai") : t("adv_src_curated")),
        h("div", { class: "row" }, h("button", { class: "btn ghost small", onclick: () => copyText(m.text) }, icon("copy"), t("copy")),
          h("button", { class: "btn ghost small", onclick: () => save(m) }, icon("heart"), t("adv_save")))) : null);
  }
  function paintThread() {
    thr.replaceChildren(...thread.map(card));
    followBar.hidden = !thread.length;
    if (thread.length) followBar.replaceChildren(h("div", { class: "row" }, follow, h("button", { class: "btn small", onclick: () => ask(follow.value.trim()) }, t("adv_send"))),
      h("div", { class: "tl-chips" }, QUICK.map((k) => h("button", { class: "chip", type: "button", onclick: () => ask(t(k + "_msg")) }, t(k)))),
      h("div", { class: "actions" }, h("button", { class: "btn ghost small", onclick: () => { thread = []; paintThread(); } }, t("adv_again"))));
    reveal(thr);
  }
  async function ask(followup) {
    if (followup !== undefined && !followup) return;
    const isFollow = !!followup;
    const history = thread.map(({ role, text }) => ({ role, text }));
    const pending = h("div", { class: "center" }, spinner());
    thr.append(pending);
    try {
      const body = { kind, tone, note: note.value };
      if (isFollow) Object.assign(body, { followup, history });
      const r = await api.post("/api/advisor", body);
      sfx.tick?.();
      if (!isFollow) thread = [];
      if (isFollow) thread.push({ role: "user", text: followup });
      thread.push({ role: "ai", text: r.text, source: r.source, kind: r.kind || kind });
      if (isFollow) follow.value = "";
      paintThread();
    } catch (e) { pending.remove(); toast(errMsg(e.code, e.data), true); }
  }
  async function save(m) {
    try { await api.post("/api/advisor/saved", { kind: m.kind, text: m.text, source: m.source }); sfx.success?.(); toast(t("adv_saved_ok")); loadSaved(); }
    catch (e) { toast(errMsg(e.code, e.data), true); }
  }
  async function loadSaved() {
    try { saved = (await api.get("/api/advisor/saved")).items || []; } catch { saved = []; }
    savedBox.replaceChildren(h("h3", null, t("adv_saved_title")),
      ...(saved.length ? saved.map((s) => h("div", { class: "adv-saved" },
        h("small", { class: "muted" }, t("adv_k_" + s.kind)),
        h("p", { class: "adv-text" }, s.text),
        h("div", { class: "row spread" }, h("button", { class: "btn ghost small", onclick: () => copyText(s.text) }, icon("copy"), t("copy")),
          s.mine ? h("button", { class: "btn ghost small danger", onclick: async () => { if (!(await confirmBox(t("adv_del_q")))) return; await api.del("/api/advisor/saved/" + s.id); loadSaved(); } }, icon("trash"), t("delete")) : h("small", { class: "muted" }, t("adv_by_partner")))))
        : [h("p", { class: "muted" }, t("adv_saved_empty"))]));
  }
  el.replaceChildren(h("div", { class: "stack" },
    h("section", { class: "panel glass reveal stack" }, h("h2", null, t("nav_advisor")), h("p", { class: "muted" }, t("adv_intro")), kindChips,
      h("div", { class: "field" }, h("label", null, t("adv_tone")), toneSeg), note,
      h("div", { class: "actions" }, h("button", { class: "btn", onclick: () => { thread = []; ask(); } }, icon("sparkle"), t("adv_go"))), h("p", { class: "hint" }, t("adv_privacy"))),
    thr, followBar, savedBox));
  loadSaved();
}
