import { h, icon, iconBtn, empty, avatar, sheet, toast, confirmBox, fmtDateTime, ago, countdown, num } from "./ui.js";
import { openBook } from "./book.js";
import { sfx, vibrate } from "./sfx.js";
import { burst } from "./fx.js";
import { t, errMsg } from "./i18n.js";
import { api, S } from "./api.js";
import { localToUtc } from "./cal.js";

const REACTS = [["heart", "💓"], ["hug", "🫂"], ["kiss", "😘"], ["smile", "😊"], ["laugh", "😂"], ["shy", "🙈"], ["proud", "🥹"], ["grateful", "🙏"], ["miss", "🌙"], ["cry", "🥺"], ["sad", "💔"], ["wow", "🤩"], ["fire", "🔥"], ["sleepy", "😴"]];
const RX_LABEL = () => ({ heart: t("rx_heart"), hug: t("rx_hug"), kiss: t("rx_kiss"), smile: t("rx_smile"), laugh: t("rx_laugh"), shy: t("rx_shy"), proud: t("rx_proud"), grateful: t("rx_grateful"), miss: t("rx_miss"), cry: t("rx_cry"), sad: t("rx_sad"), wow: t("rx_wow"), fire: t("rx_fire"), sleepy: t("rx_sleepy") });
const who = (l) => (l.mine ? S.user : S.partner) || S.user;
let tickers = [];

export async function render(el, arg, ctx) {
  tickers.forEach(clearInterval); tickers = [];
  let inner = null;
  if (arg === "new") await compose(el, null, ctx);
  else if (arg && arg.startsWith("edit-")) await compose(el, +arg.slice(5), ctx);
  else if (arg) inner = await read(el, +arg, ctx);        // خواننده‌ی کتابی باید با خروج از صفحه بسته شود
  else await list(el, ctx);
  return () => { inner?.(); tickers.forEach(clearInterval); tickers = []; };
}
const toLocalInput = (iso) => { const d = new Date(iso); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };

const ROUGH = () => { const ns = "http://www.w3.org/2000/svg", s = document.createElementNS(ns, "svg"); s.setAttribute("width", "0"); s.setAttribute("height", "0"); s.style.position = "absolute"; s.setAttribute("aria-hidden", "true");
  s.innerHTML = "<defs><filter id='rough' x='-5%' y='-5%' width='110%' height='110%'><feTurbulence type='fractalNoise' baseFrequency='.02' numOctaves='3' seed='4' result='t'/><feDisplacementMap in='SourceGraphic' in2='t' scale='22' result='d'/><feTurbulence type='fractalNoise' baseFrequency='.55 .55' numOctaves='4' seed='9' result='g'/><feDiffuseLighting in='g' lighting-color='#fff1c8' surfaceScale='1.4' result='l'><feDistantLight azimuth='45' elevation='65'/></feDiffuseLighting><feComposite in='l' in2='d' operator='in' result='lc'/><feBlend in='lc' in2='d' mode='multiply'/></filter></defs>"; return s; };
const status = (l) => l.locked ? ["locked", "lt_f_locked", "lock", "var(--leaf)"] : l.scheduled_for ? ["sealed", "lt_f_sealed", "clock", "var(--gold)"]
  : l.mine ? (l.read_at ? ["read", "lt_st_read", "check", "var(--faint)"] : ["unread", "lt_st_unread", "mail", "var(--accent)"])
  : l.read_at ? ["read", "lt_st_read", "check", "var(--faint)"] : ["unread", "lt_st_unread", "mail", "var(--accent)"];

async function list(el, ctx) {
  let tab = "inbox", filt = "all", query = "", cur = null, token = 0;
  const { letters } = await api.get("/api/letters");
  const seg = h("div", { class: "seg", role: "tablist" }), fseg = h("div", { class: "seg", role: "group" }), listEl = h("div", { class: "stack", style: { gap: "10px" } });
  const searchIn = h("input", { type: "search", class: "lt-search", placeholder: t("lt_search_ph"), oninput: (e) => { query = e.target.value.trim().toLowerCase(); cur = null; draw(); } });
  const pane = h("div", { class: "lt-pane" });
  const rows = () => letters
    .filter((l) => (tab === "sent" ? l.mine : !l.mine))
    .filter((l) => filt === "all" || status(l)[0] === filt)
    .filter((l) => !query || (l.title || "").toLowerCase().includes(query) || (l.preview || "").toLowerCase().includes(query));
  const draw = () => {
    seg.replaceChildren(...["inbox", "sent"].map((k) => h("button", { role: "tab", "aria-selected": String(tab === k), onclick: () => { tab = k; cur = null; draw(); } }, t("tab_" + k))));
    fseg.replaceChildren(...[["all", t("lt_f_all")], ["unread", t("lt_f_unread")], ["sealed", t("lt_f_sealed")], ["locked", t("lt_f_locked")]].map(([f, lb]) => h("button", { type: "button", "aria-pressed": String(filt === f), onclick: () => { filt = f; cur = null; draw(); } }, lb)));
    const rs = rows();
    if (!rs.find((l) => l.id === cur)) cur = (rs.find((l) => !l.locked) || rs[0])?.id ?? null;
    listEl.replaceChildren(...(rs.length ? rs.map(row) : [empty(t(tab === "inbox" ? "no_inbox" : "no_sent"))]));
    showPane();
  };
  const row = (l) => { const [, lab, ic, col] = status(l);
    return h("button", { type: "button", class: "lt-row", "aria-current": String(l.id === cur), style: { "--sc": col }, onclick: () => { cur = l.id; draw(); }, ondblclick: () => ctx.go("letters/" + l.id) },
      h("span", { class: "lt-ic" }, icon(ic)),
      h("span", { class: "grow" }, h("b", null, l.title), h("small", { class: "muted" }, l.locked ? t("locked_until", { when: fmtDateTime(l.unlock_at) }) : l.scheduled_for ? t("scheduled_for", { when: fmtDateTime(l.scheduled_for) }) : ago(l.created_at))),
      l.pigeon ? h("span", { class: "pg-chip " + ({ flying: "live", lost: "bad", delivered: "ok" }[l.pigeon.status]) }, "🕊") : null,
      h("span", { class: "lt-st" }, h("i", { class: "dot", style: { "--c": col } }), t(lab))); };
  async function showPane() {
    const my = ++token, l = letters.find((x) => x.id === cur);
    if (!l) return pane.replaceChildren(h("div", { class: "paper" }, h("div", { class: "bgp" }), h("div", { class: "txt muted" }, t("lt_pick"))));
    if (l.locked) return pane.replaceChildren(h("div", { class: "panel lt-lock" }, h("div", { class: "lt-lockic" }, icon("lock")), h("h2", null, t("capsule_sealed")), h("p", { class: "muted" }, t("capsule_opens", { when: fmtDateTime(l.unlock_at) })), h("a", { class: "btn", href: "#/letters/" + l.id }, icon("book"), t("open_book"))));
    let d = l; try { d = (await api.get("/api/letters/" + l.id)).letter; } catch { /* همان خلاصه */ }
    if (my !== token) return;
    const heart = !l.mine ? h("button", { type: "button", class: "lt-seal", "aria-label": "❤", onclick: async (e) => { try { const r = e.currentTarget.getBoundingClientRect(); await api.post(`/api/letters/${l.id}/react`, { kind: "heart" }); sfx.chime(); burst(r.left + r.width / 2, r.top, { n: 14, items: ["💓"] }); } catch (x) { toast(errMsg(x.code), true); } } }, icon("heart")) : h("span", { class: "lt-seal", "aria-hidden": "true" }, icon("mail"));
    pane.replaceChildren(h("div", { class: "paper open" }, h("div", { class: "bgp" }), h("div", { class: "txt" }, h("h2", null, d.title), h("div", { class: "lt-body" }, d.body || l.preview || ""), h("div", { class: "lt-by" }, t("lt_by", { name: who(l).display_name }))), heart,
      h("a", { class: "lt-open", href: "#/letters/" + l.id }, icon("book"), t("open_book"))));
  }
  draw();
  el.replaceChildren(ROUGH(), h("div", { class: "split lt" },
    h("div", { class: "stack" }, h("section", { class: "panel lt-filter" }, seg, fseg, letters.length > 3 ? searchIn : null), listEl,
      h("a", { class: "btn lg", href: "#/letters/new" }, t("write_letter"), icon("edit")),
      h("a", { class: "btn ghost", href: "#/pigeon/new" }, icon("bird"), t("pg_mode_pigeon"))), pane));
}

async function read(el, id, ctx) {
  let l;
  try { l = (await api.get("/api/letters/" + id)).letter; }
  catch (e) {
    if (e.code === "locked") return lockedView(el, id, e.data.unlock_at, ctx);
    return el.replaceChildren(empty(errMsg(e.code), h("a", { class: "btn ghost", href: "#/letters" }, t("back"))));
  }
  const author = who(l); let book = null;
  const footer = () => {
    const lab = RX_LABEL();
    if (l.mine) return l.reactions.length ? h("div", { class: "stack center rx-got", style: { "inline-size": "100%" } }, h("p", { class: "muted small" }, t("their_reaction")),
      h("div", { class: "rx-list" }, l.reactions.map((r) => { const em = REACTS.find((x) => x[0] === r.kind)?.[1]; return h("div", { class: "rx-bub" }, h("span", { class: "rx-em" }, em), h("span", null, h("b", null, lab[r.kind]), r.note ? h("small", null, "«" + r.note + "»") : null)); })))
      : h("p", { class: "muted small" }, l.read_at ? t("seen_at", { when: fmtDateTime(l.read_at) }) : t("not_seen_yet"));
    const mineSet = () => l.reactions.filter((r) => r.user_id === S.user.id);
    const note = h("input", { type: "text", maxlength: 140, placeholder: t("rx_note_ph"), class: "rx-note" });
    let kind = mineSet()[0]?.kind || null; if (kind) note.value = mineSet()[0].note || "";
    const send = async (k, em, el) => {
      try { const r = el.getBoundingClientRect(); l.reactions = (await api.post(`/api/letters/${id}/react`, { kind: k, note: note.value.trim() })).reactions; if (l.reactions.some((x) => x.user_id === S.user.id && x.kind === k)) { sfx.chime(); vibrate(30); burst(r.left + r.width / 2, r.top, { n: 14, items: [em] }); } book.repaint(); }
      catch (x) { toast(errMsg(x.code), true); } };
    return h("div", { class: "stack center rx-panel", style: { "inline-size": "100%" } }, h("p", { class: "muted small" }, t("react_prompt")),
      h("div", { class: "rx-grid" }, REACTS.map(([k, em]) => h("button", { type: "button", class: "rx-btn", "aria-pressed": String(l.reactions.some((r) => r.user_id === S.user.id && r.kind === k)), onclick: (e) => { kind = k; send(k, em, e.currentTarget); } }, h("span", null, em), h("small", null, lab[k])))),
      h("div", { class: "row rx-row" }, h("div", { class: "grow" }, note), h("button", { type: "button", class: "btn small", onclick: (e) => { const k = kind || "heart"; const em = REACTS.find((x) => x[0] === k)[1]; if (!note.value.trim()) return toast(t("rx_note_ph"), true); send(k, em, e.currentTarget); } }, icon("send"), t("rx_send"))));
  };
  const actions = l.mine ? [...(l.pigeon ? [iconBtn("bird", t("pg_track"), () => ctx.go("pigeon/" + l.pigeon.id))] : []), iconBtn("edit", t("edit"), () => ctx.go("letters/edit-" + id)), iconBtn("trash", t("delete"), async () => { if (await confirmBox(t("delete_letter_q"))) { await api.del("/api/letters/" + id); book.destroy(); ctx.go("letters"); } })] : [];
  const open = () => { book = openBook({ letter: l, author, actions, footer, onClose: () => ctx.go("letters") }); };
  el.replaceChildren(h("div", { class: "empty" }, h("p", { class: "muted" }, t("book_hint")), h("button", { class: "btn", onclick: open }, icon("book"), t("open_book"))));
  open();
  return () => { book?.destroy(); };
}

function lockedView(el, id, unlockAt, ctx) {
  const cd = h("div", { class: "countdown", role: "timer" }, countdown(unlockAt));
  tickers.push(setInterval(() => { cd.textContent = countdown(unlockAt); if (new Date(unlockAt) <= Date.now()) { tickers.forEach(clearInterval); ctx.reload(); } }, 1000));
  const keyBtn = h("button", { class: "btn", disabled: S.space.keys < 1, onclick: async () => {
    try { await api.post(`/api/letters/${id}/use_key`); S.space.keys--; sfx.key(); toast(t("key_used")); ctx.reload(); } catch (e) { toast(errMsg(e.code), true); } } }, icon("key"), t("use_key", { n: S.space.keys }));
  el.replaceChildren(h("div", { class: "capsule panel glass rim" }, h("div", { class: "seal" }, icon("lock")), h("h2", null, t("capsule_sealed")), h("p", { class: "muted" }, t("capsule_opens", { when: fmtDateTime(unlockAt) })), cd,
    keyBtn, S.space.keys < 1 ? h("p", { class: "hint" }, t("keys_hint")) : null, h("a", { class: "btn ghost", href: "#/letters" }, t("back"))));
}

// «بهتر کن»: پیش‌نویس را (فقط با زدن همین دکمه) برای بازنویسی می‌فرستد و نتیجه را پیش‌نمایش می‌دهد؛ تا کاربر «جایگزین کن» نزند متن او عوض نمی‌شود
function polishSheet(body) {
  const text = body.value.trim();
  if (text.length < 10) { toast(t("polish_short_err")); return; }
  let mode = "warm", busy = false, seq = 0;
  const out = h("div", { class: "lt-body", style: { "white-space": "pre-wrap", "min-block-size": "90px" } });
  const useBtn = h("button", { class: "btn", type: "button", disabled: true, onclick: () => { body.value = out.textContent; s.close(); toast(t("polish_done")); } }, t("polish_use"));
  const seg = h("div", { class: "seg", role: "tablist" }, ["warm", "short", "poetic", "clear"].map((k) => h("button", { type: "button", role: "tab", "aria-selected": String(k === mode),
    onclick: (e) => { mode = k; seg.querySelectorAll("button").forEach((b) => b.setAttribute("aria-selected", String(b === e.currentTarget))); run(); } }, t("polish_" + k))));
  async function run() {
    const my = ++seq; useBtn.disabled = true; out.textContent = t("polish_wait"); busy = true;
    try { const r = await api.post("/api/ai/polish", { text, mode }); if (my !== seq) return; out.textContent = r.text; useBtn.disabled = false; }
    catch (e) { if (my === seq) out.textContent = errMsg(e.code, e.data); }
    finally { if (my === seq) busy = false; }
  }
  const s = sheet(t("polish_title"), h("div", { class: "stack" }, seg, out, h("p", { class: "muted small" }, t("polish_privacy")),
    h("div", { class: "actions" }, useBtn, h("button", { class: "btn ghost", type: "button", onclick: () => s.close() }, t("cancel")))));
  run();
}

const DRAFT_KEY = "elysium_letter_draft";

async function compose(el, editId, ctx) {
  let l = null, draftRestored = false, submitting = false;
  if (editId) l = (await api.get("/api/letters/" + editId)).letter;
  let savedDraft = null;
  if (!editId) {
    try { savedDraft = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null"); } catch {}
    if (savedDraft && (savedDraft.title || savedDraft.body)) draftRestored = true;
  }
  const title = h("input", { type: "text", maxlength: 120, required: true, value: l?.title || savedDraft?.title || "", placeholder: t("letter_title_ph") });
  const body = h("textarea", { required: true, maxlength: 20000, placeholder: t("letter_body_ph"), style: { "min-block-size": "280px" } });
  body.value = l?.body || savedDraft?.body || "";
  const counter = h("small", { class: "muted lt-counter" });
  const updateMeta = () => {
    const txt = body.value.trim();
    const words = txt ? txt.split(/\s+/).length : 0;
    counter.textContent = t("lt_words", { w: num(words), c: num(body.value.length) });
    if (!editId) {
      try {
        if (title.value.trim() || body.value.trim()) localStorage.setItem(DRAFT_KEY, JSON.stringify({ title: title.value, body: body.value }));
        else localStorage.removeItem(DRAFT_KEY);
      } catch {}
    }
  };
  title.addEventListener("input", updateMeta);
  body.addEventListener("input", updateMeta);
  updateMeta();
  const draftBar = draftRestored ? h("div", { class: "row spread lt-draft-bar" },
    h("small", { class: "muted" }, "📝 " + t("lt_draft_restored")),
    h("button", { type: "button", class: "btn ghost small", onclick: () => {
      title.value = ""; body.value = "";
      try { localStorage.removeItem(DRAFT_KEY); } catch {}
      draftBar.remove(); updateMeta();
    } }, t("lt_draft_clear"))) : null;
  const capsule = h("input", { type: "checkbox", checked: !!l?.unlock_at && new Date(l.unlock_at) > Date.now() });
  const unlock = h("input", { type: "datetime-local", min: new Date().toISOString().slice(0, 16) });
  const delivery = h("select", null, ["now", "silent", "scheduled"].map((k) => h("option", { value: k }, t("deliv_" + k))));
  if (l?.unlock_at && new Date(l.unlock_at) > Date.now()) unlock.value = toLocalInput(l.unlock_at);
  const sched = h("input", { type: "datetime-local" });
  const renotify = h("input", { type: "checkbox" });
  const err = h("p", { class: "error", role: "alert" });
  const submitBtn = h("button", { class: "btn", type: "submit" }, icon("send"), t("save"));
  const capBox = h("div", { class: "field", hidden: !(l?.unlock_at && new Date(l.unlock_at) > Date.now()) }, h("label", null, t("opens_at")), unlock, h("span", { class: "hint" }, t("capsule_hint")));
  const schedBox = h("div", { class: "field", hidden: true }, h("label", null, t("deliver_at")), sched);
  capsule.addEventListener("change", () => { capBox.hidden = !capsule.checked; });
  delivery.addEventListener("change", () => { schedBox.hidden = delivery.value !== "scheduled"; });
  const form = h("form", { class: "stack reader", onsubmit: async (e) => {
    e.preventDefault(); if (submitting) return;
    submitting = true; submitBtn.disabled = true; err.textContent = "";
    const payload = { title: title.value, body: body.value, delivery: delivery.value, unlock_at: capsule.checked ? localToUtc(unlock.value) : null,
      notify_at: delivery.value === "scheduled" ? localToUtc(sched.value) : null, renotify: renotify.checked };
    try {
      const r = editId ? await api.put("/api/letters/" + editId, payload) : await api.post("/api/letters", payload);
      if (!editId) { try { localStorage.removeItem(DRAFT_KEY); } catch {} }
      ctx.go("letters/" + r.letter.id); toast(t("saved"));
    } catch (ex) { err.textContent = errMsg(ex.code, ex.data); submitting = false; submitBtn.disabled = false; }
  } },
    h("div", { class: "row spread wrap" }, h("a", { class: "btn ghost small", href: "#/letters" }, icon("back"), t("back")),
      editId ? null : h("div", { class: "seg", role: "tablist" }, h("button", { type: "button", role: "tab", "aria-selected": "true" }, t("pg_mode_normal")), h("button", { type: "button", role: "tab", "aria-selected": "false", onclick: () => ctx.go("pigeon/new") }, t("pg_mode_pigeon")))),
    h("h2", null, editId ? t("edit_letter") : t("write_letter")),
    draftBar,
    h("div", { class: "field" }, h("label", null, t("title")), title),
    h("div", { class: "field" }, h("label", null, t("letter")), body,
      h("div", { class: "row spread wrap", style: { "margin-block-start": "8px" } },
        counter,
        S.config?.ai_available ? h("button", { type: "button", class: "btn ghost small", onclick: () => polishSheet(body) }, icon("sparkle"), t("polish_btn")) : null)),
    h("label", { class: "switch" }, h("span", null, t("make_capsule")), capsule), capBox,
    l?.pigeon ? h("p", { class: "pg-risk" }, "🕊 ", t("pg_cancel_hint")) : h("div", { class: "field" }, h("label", null, t("delivery")), delivery), l?.pigeon ? null : schedBox,
    editId ? h("label", { class: "switch" }, h("span", null, t("renotify")), renotify) : null,
    err, h("div", { class: "actions" }, submitBtn));
  el.replaceChildren(form);
}
