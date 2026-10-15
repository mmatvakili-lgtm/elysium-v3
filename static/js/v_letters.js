import { h, icon, iconBtn, empty, avatar, sheet, toast, confirmBox, fmtDateTime, ago, countdown } from "./ui.js";
import { openBook } from "./book.js";
import { sfx, vibrate } from "./sfx.js";
import { burst } from "./fx.js";
import { t, errMsg } from "./i18n.js";
import { api, S } from "./api.js";
import { localToUtc } from "./cal.js";

const REACTS = [["heart", "💓"], ["hug", "🫂"], ["cry", "🥺"], ["smile", "😊"]];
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

async function list(el, ctx) {
  let tab = "inbox";
  const body = h("div"); const seg = h("div", { class: "seg", role: "tablist" });
  const { letters } = await api.get("/api/letters");
  const draw = () => {
    seg.replaceChildren(...["inbox", "sent"].map((k) => h("button", { role: "tab", "aria-selected": String(tab === k), onclick: () => { tab = k; draw(); } }, t("tab_" + k))));
    const rows = letters.filter((l) => (tab === "sent" ? l.mine : !l.mine));
    body.replaceChildren(rows.length ? h("div", { class: "list" }, rows.map(row)) : empty(t(tab === "inbox" ? "no_inbox" : "no_sent")));
  };
  const row = (l) => h("a", { class: "item letter-row" + (!l.mine && !l.read_at && !l.locked ? " unread" : ""), href: "#/letters/" + l.id },
    h("span", { class: "bar", style: { "--c": who(l).color } }),
    h("div", { class: "grow" }, h("div", { class: "t" }, l.locked ? icon("lock") : null, l.title),
      h("div", { class: "s" }, l.locked ? t("locked_until", { when: fmtDateTime(l.unlock_at) }) : l.scheduled_for ? t("scheduled_for", { when: fmtDateTime(l.scheduled_for) }) : l.preview)),
    l.pigeon ? h("span", { class: "pg-chip " + ({ flying: "live", lost: "bad", delivered: "ok" }[l.pigeon.status]) }, "🕊 " + t({ flying: "pg_chip_flying", lost: "pg_chip_lost", delivered: "pg_chip_arrived" }[l.pigeon.status])) : null,
    h("div", { class: "small muted" }, ago(l.created_at)),
    l.reactions.length ? h("span", null, [...new Set(l.reactions.map((r) => REACTS.find((x) => x[0] === r.kind)?.[1]))].join("")) : null);
  draw();
  el.replaceChildren(h("div", { class: "row spread wrap" }, seg, h("div", { class: "row wrap" }, h("a", { class: "btn small ghost", href: "#/pigeon/new" }, icon("bird"), t("pg_mode_pigeon")), h("a", { class: "btn small", href: "#/letters/new" }, icon("plus"), t("write_letter")))), body);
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
    if (l.mine) return l.reactions.length ? h("div", { class: "stack center", style: { "inline-size": "100%" } }, h("p", { class: "muted small" }, t("their_reaction")), h("div", { class: "reacts" }, [...new Set(l.reactions.map((r) => REACTS.find((x) => x[0] === r.kind)?.[1]))].map((e) => h("span", { class: "react" }, e))))
      : h("p", { class: "muted small" }, l.read_at ? t("seen_at", { when: fmtDateTime(l.read_at) }) : t("not_seen_yet"));
    return h("div", { class: "stack center", style: { "inline-size": "100%" } }, h("p", { class: "muted small" }, t("react_prompt")), h("div", { class: "reacts" }, REACTS.map(([k, em]) =>
      h("button", { class: "react", "aria-pressed": String(l.reactions.some((r) => r.kind === k)), "aria-label": k, onclick: async (e) => {
        try { const r = e.currentTarget.getBoundingClientRect(); l.reactions = (await api.post(`/api/letters/${id}/react`, { kind: k })).reactions; if (l.reactions.some((x) => x.kind === k)) { sfx.chime(); vibrate(30); burst(r.left + r.width / 2, r.top, { n: 14, items: [em] }); } book.repaint(); }
        catch (x) { toast(errMsg(x.code), true); } } }, em))));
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

async function compose(el, editId, ctx) {
  let l = null;
  if (editId) l = (await api.get("/api/letters/" + editId)).letter;
  const title = h("input", { type: "text", maxlength: 120, required: true, value: l?.title || "", placeholder: t("letter_title_ph") });
  const body = h("textarea", { required: true, maxlength: 20000, placeholder: t("letter_body_ph"), style: { "min-block-size": "280px" } }); body.value = l?.body || "";
  const capsule = h("input", { type: "checkbox", checked: !!l?.unlock_at && new Date(l.unlock_at) > Date.now() });
  const unlock = h("input", { type: "datetime-local", min: new Date().toISOString().slice(0, 16) });
  const delivery = h("select", null, ["now", "silent", "scheduled"].map((k) => h("option", { value: k }, t("deliv_" + k))));
  if (l?.unlock_at && new Date(l.unlock_at) > Date.now()) unlock.value = toLocalInput(l.unlock_at);
  const sched = h("input", { type: "datetime-local" });
  const renotify = h("input", { type: "checkbox" });
  const err = h("p", { class: "error", role: "alert" });
  const capBox = h("div", { class: "field", hidden: !(l?.unlock_at && new Date(l.unlock_at) > Date.now()) }, h("label", null, t("opens_at")), unlock, h("span", { class: "hint" }, t("capsule_hint")));
  const schedBox = h("div", { class: "field", hidden: true }, h("label", null, t("deliver_at")), sched);
  capsule.addEventListener("change", () => { capBox.hidden = !capsule.checked; });
  delivery.addEventListener("change", () => { schedBox.hidden = delivery.value !== "scheduled"; });
  const form = h("form", { class: "stack reader", onsubmit: async (e) => {
    e.preventDefault(); err.textContent = "";
    const payload = { title: title.value, body: body.value, delivery: delivery.value, unlock_at: capsule.checked ? localToUtc(unlock.value) : null,
      notify_at: delivery.value === "scheduled" ? localToUtc(sched.value) : null, renotify: renotify.checked };
    try { const r = editId ? await api.put("/api/letters/" + editId, payload) : await api.post("/api/letters", payload); ctx.go("letters/" + r.letter.id); toast(t("saved")); }
    catch (ex) { err.textContent = errMsg(ex.code, ex.data); }
  } },
    h("div", { class: "row spread wrap" }, h("a", { class: "btn ghost small", href: "#/letters" }, icon("back"), t("back")),
      editId ? null : h("div", { class: "seg", role: "tablist" }, h("button", { type: "button", role: "tab", "aria-selected": "true" }, t("pg_mode_normal")), h("button", { type: "button", role: "tab", "aria-selected": "false", onclick: () => ctx.go("pigeon/new") }, t("pg_mode_pigeon")))),
    h("h2", null, editId ? t("edit_letter") : t("write_letter")),
    h("div", { class: "field" }, h("label", null, t("title")), title), h("div", { class: "field" }, h("label", null, t("letter")), body),
    h("label", { class: "switch" }, h("span", null, t("make_capsule")), capsule), capBox,
    l?.pigeon ? h("p", { class: "pg-risk" }, "🕊 ", t("pg_cancel_hint")) : h("div", { class: "field" }, h("label", null, t("delivery")), delivery), l?.pigeon ? null : schedBox,
    editId ? h("label", { class: "switch" }, h("span", null, t("renotify")), renotify) : null,
    err, h("div", { class: "actions" }, h("button", { class: "btn", type: "submit" }, icon("send"), t("save"))));
  el.replaceChildren(form);
}
