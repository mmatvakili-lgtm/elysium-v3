// بوم احساسی: نقاشی آزاد + کادرهای رنگ‌آمیزی‌شونده + ایموجی، صندوق ورودی، تاریخچه، «زبان ما» و اعلان گوشی.
import { brushPicker } from "./brush.js";
import { h, icon, iconBtn, empty, toast, confirmBox, sheet, num, fmtDateTime, ago } from "./ui.js";
import { t, errMsg, lang } from "./i18n.js";
import { api, S } from "./api.js";
import { sfx } from "./sfx.js";
import { Surface, bindPointer, buildCard, EFFECTS } from "./paint.js";

const FREE = [900, 600], FR = [300, 200], MAX_FRAMES = 8, TABS = ["compose", "inbox", "history", "lang"];
const BGS = ["#12141c", "#1f2937", "#fff7ed", "#ffffff"];
const QUICK = ["❤️", "💖", "🥰", "😍", "😘", "🥺", "😢", "😡", "😴", "😂", "🤗", "✨", "🔥", "🌹"], REACT = ["❤️", "🥰", "😘", "🤗", "😍", "😂", "🥹", "😢", "🥺", "💔", "😡", "🔥", "😴", "🌙", "✨", "🌹"];
const pctText = (n) => num(Math.round(n)) + (lang() === "fa" ? "٪" : "%");
const partnerName = () => S.partner?.display_name || "";

async function renderFeel(el, arg) {
  const pal = await api.get("/api/feelings/palette");
  const st = { mine: pal.mine, partner: pal.partner, defaults: pal.defaults, tab: "compose", tool: { color: pal.mine[1]?.color || pal.mine[0].color, effect: pal.mine[1]?.effect || "solid", size: 14, erase: false },
    bg: BGS[0], emoji: "", inten: 3, replyTo: null, sending: false, frames: [], free: null, frameBrush: 18, unseen: 0, box: "all", hist: [], more: false, histBusy: false };
  const seg = h("div", { class: "seg", role: "tablist" });
  const panes = Object.fromEntries(TABS.map((k) => [k, h("div", { class: "fl-pane stack", hidden: true })]));
  const drawSeg = () => seg.replaceChildren(...TABS.map((k) => h("button", { role: "tab", type: "button", "aria-selected": String(st.tab === k), onclick: () => show(k) },
    t("fl_tab_" + k) + (k === "inbox" && st.unseen ? " · " + num(st.unseen) : ""))));
  function show(k) {
    st.tab = k; drawSeg(); TABS.forEach((n) => { panes[n].hidden = n !== k; });
    if (k === "inbox") loadInbox(); else if (k === "history") loadHistory(true); else if (k === "lang") drawLang();
  }

  // ================================================================= ارسال
  const chip = (p, on, click, small) => h("button", { type: "button", class: "fl-chip" + (on ? " on" : "") + (small ? " sm" : ""), title: p.meaning || p.name, style: { "--fc": p.color }, onclick: click },
    h("i", { class: "sw" }), h("b", null, p.emoji), p.name);

  const replyBox = h("div", { class: "fl-reply", hidden: true });
  const drawReply = () => {
    replyBox.hidden = !st.replyTo;
    if (st.replyTo) replyBox.replaceChildren(h("span", null, t("fl_replying", { name: st.replyTo.mine ? S.user.display_name : partnerName() })), iconBtn("x", t("cancel"), () => { st.replyTo = null; drawReply(); }));
  };

  // --- بوم آزاد
  const cv = h("canvas", { class: "fl-cv", width: FREE[0], height: FREE[1], role: "img", "aria-label": t("canvas") });
  const free = h("div", { class: "fl-free", style: { background: st.bg } }, cv);
  st.free = new Surface(cv, { getStyle: () => st.tool }); bindPointer(st.free);
  const palChips = h("div", { class: "fl-moods" }), toolRow = h("div", { class: "fl-rail" });
  const drawTools = () => {
    palChips.replaceChildren(...st.mine.map((p) => chip(p, !st.tool.erase && st.tool.color === p.color, () => { Object.assign(st.tool, { color: p.color, effect: p.effect, erase: false }); drawTools(); })));
    toolRow.replaceChildren(
      h("input", { type: "color", class: "fl-color", value: st.tool.color, "aria-label": t("fl_custom_color"), oninput: (e) => { st.tool.color = e.target.value; st.tool.erase = false; } }),
      h("select", { class: "fl-select", "aria-label": t("fl_effect"), onchange: (e) => { st.tool.effect = e.target.value; st.tool.erase = false; drawTools(); } },
        EFFECTS.map((k) => h("option", { value: k, selected: k === st.tool.effect }, t("fl_fx_" + k)))),
      brushPicker({ value: st.tool.size, min: 4, max: 72, color: () => (st.tool.erase ? "#888" : st.tool.color), onChange: (n) => { st.tool.size = n; } }),
      iconBtn("eraser", t("eraser"), () => { st.tool.erase = !st.tool.erase; drawTools(); }, st.tool.erase ? "rec" : ""),
      iconBtn("undo", t("undo"), () => st.free.undo()), h("button", { type: "button", class: "fl-chip sm", onclick: () => st.free.redo() }, t("fl_redo")),
      iconBtn("trash", t("clear"), () => st.free.clear()),
      ...BGS.map((b) => h("button", { type: "button", class: "fl-bg" + (b === st.bg ? " on" : ""), style: { background: b }, "aria-label": t("fl_bg"), onclick: () => { st.bg = b; free.style.background = b; drawTools(); } })));
  };

  // --- کادرهای احساسی
  function makeFrame(p) {
    const f = { key: p.key, color: p.color, name: p.name, emoji: p.emoji, effect: p.effect, intensity: 3, pct: 0 };
    const fcv = h("canvas", { class: "fl-cv", width: FR[0], height: FR[1], role: "img", "aria-label": p.name });
    const pctEl = h("span", { class: "fl-pct" }, pctText(0)), bar = h("i", { class: "fl-bar-fill", style: { background: p.color } }), dots = h("div", { class: "fl-dots", role: "radiogroup", "aria-label": t("fl_intensity") });
    f.surface = new Surface(fcv, { mask: true, getStyle: () => ({ color: f.color, size: st.frameBrush, effect: f.effect, erase: false }),
      onChange: (s) => { f.pct = s.pct; pctEl.textContent = pctText(s.pct); bar.style.inlineSize = s.pct + "%"; } });
    bindPointer(f.surface);
    const drawDots = () => dots.replaceChildren(...[1, 2, 3, 4, 5].map((i) => h("button", { type: "button", class: "fl-dot" + (i <= f.intensity ? " on" : ""), style: i <= f.intensity ? { background: f.color } : null, "aria-label": t("fl_intensity") + " " + num(i), onclick: () => { f.intensity = i; drawDots(); } })));
    drawDots();
    const level = (n) => h("button", { type: "button", class: "fl-chip sm", onclick: () => f.surface.addLevel(n, f) }, pctText(n));
    f.node = h("div", { class: "fl-frame", style: { "--fc": p.color } },
      h("div", { class: "fl-frame-head" }, h("span", { class: "grow" }, h("b", null, p.emoji + " "), p.name), pctEl, iconBtn("x", t("delete"), () => { st.frames = st.frames.filter((x) => x !== f); drawFrames(); })),
      h("div", { class: "fl-frame-box" }, fcv), h("div", { class: "fl-bar" }, bar),
      h("div", { class: "fl-chips" }, level(25), level(50), level(100), iconBtn("undo", t("undo"), () => f.surface.undo()), iconBtn("trash", t("clear"), () => f.surface.clear())),
      h("div", { class: "fl-intensity" }, h("small", { class: "muted" }, t("fl_intensity")), dots));
    return f;
  }
  const grid = h("div", { class: "fl-frames" }), addRow = h("div", { class: "fl-chips" });
  const resetFrames = () => { st.frames = st.mine.slice(0, 4).map(makeFrame); };
  const drawFrames = () => {
    grid.replaceChildren(...st.frames.map((f) => f.node));
    addRow.replaceChildren(...(st.frames.length < MAX_FRAMES ? st.mine.filter((p) => !st.frames.some((f) => f.key === p.key)).map((p) => chip(p, false, () => { st.frames.push(makeFrame(p)); drawFrames(); }, true)) : []));
  };

  // --- ایموجی، شدت کلی، یادداشت، ارسال
  const emRow = h("div", { class: "fl-chips" }), note = h("input", { type: "text", maxlength: 120, placeholder: t("fl_note_ph"), "aria-label": t("fl_note_ph") });
  const intVal = h("b", null, t("fl_overall_of", { n: num(st.inten) }));
  const drawEmoji = () => emRow.replaceChildren(...[...new Set([...QUICK, ...st.mine.map((p) => p.emoji)])].map((e) => h("button", { type: "button", class: "fl-emoji" + (st.emoji === e ? " on" : ""), onclick: () => { st.emoji = st.emoji === e ? "" : e; drawEmoji(); } }, e)));
  const sendBtn = h("button", { type: "button", class: "btn", onclick: send }, icon("send"), t("fl_send"));
  const resetCompose = () => { st.free.clear(); resetFrames(); Object.assign(st, { emoji: "", replyTo: null }); note.value = ""; drawReply(); drawFrames(); drawEmoji(); };
  async function send() {
    if (st.sending) return;
    const painted = st.frames.filter((f) => f.pct >= 1);
    if (st.free.empty && !painted.length && !st.emoji) return toast(t("fl_nothing"), true);
    st.sending = true; sendBtn.disabled = true; sendBtn.replaceChildren(t("fl_sending"));
    try {
      const cs = getComputedStyle(document.documentElement);
      const blob = await buildCard({ free: st.free, freeSize: FREE, bg: st.bg, frames: st.frames, frameSize: FR, emoji: st.emoji, title: t("fl_card_title", { name: S.user.display_name }),
        pct: pctText, accent: /^#[0-9a-f]{6}$/i.test(cs.getPropertyValue("--accent").trim()) ? cs.getPropertyValue("--accent").trim() : "#F97B22", font: getComputedStyle(document.body).fontFamily });
      const fd = new FormData();
      if (blob) fd.append("card", new File([blob], "feeling.png", { type: "image/png" }));
      fd.append("frames", JSON.stringify(painted.map((f) => ({ key: f.key, color: f.color, name: f.name, emoji: f.emoji, effect: f.effect, fill: f.pct, intensity: f.intensity }))));
      fd.append("emoji", st.emoji); fd.append("intensity", st.inten); fd.append("note", note.value);
      if (st.replyTo) fd.append("reply_to", st.replyTo.id);
      await api.form("/api/feelings", fd); sfx.success(); toast(t("fl_sent")); resetCompose(); st.hist = [];
    } catch (e) { toast(errMsg(e.code, e.data), true); }
    st.sending = false; sendBtn.disabled = false; sendBtn.replaceChildren(icon("send"), t("fl_send"));
  }
  panes.compose.append(replyBox,
    h("section", { class: "fl-studio-sec stack" }, h("h3", { class: "fl-q" }, t("fl_q")), palChips, h("div", { class: "fl-studio" }, free, toolRow)),
    h("section", { class: "panel glass stack" }, h("h3", null, t("fl_frames_title")), h("p", { class: "muted small" }, t("fl_frames_hint")),
      h("label", { class: "fl-row small muted" }, t("fl_frame_brush"), h("input", { type: "range", min: 8, max: 40, value: st.frameBrush, class: "fl-range", oninput: (e) => { st.frameBrush = +e.target.value; } })), grid, addRow),
    h("section", { class: "panel glass stack" }, h("h3", null, t("fl_emoji_title")), emRow,
      h("label", { class: "fl-row" }, h("small", { class: "muted" }, t("fl_overall")), h("input", { type: "range", min: 1, max: 5, value: st.inten, class: "fl-range", oninput: (e) => { st.inten = +e.target.value; intVal.textContent = t("fl_overall_of", { n: num(st.inten) }); } }), intVal),
      note, sendBtn));

  // ================================================================= صندوق ورودی و تاریخچه
  const thumbOf = (f) => (f.thumb || f.url ? h("img", { class: "fl-thumb", src: f.thumb || f.url, alt: "", loading: "lazy" }) : h("div", { class: "fl-thumb emoji" }, f.emoji || "💌"));
  const itemCard = (f) => h("button", { type: "button", class: "fl-item" + (!f.mine && !f.seen_at ? " unseen" : ""), onclick: () => openViewer(f) }, thumbOf(f),
    h("div", { class: "fl-item-meta" }, h("div", null, h("b", null, f.mine ? t("fl_me") : partnerName()), f.emoji ? " " + f.emoji : "", !f.mine && !f.seen_at ? h("i", { class: "fl-new" }, t("fl_new")) : null),
      h("small", { class: "muted" }, ago(f.created_at)),
      h("div", { class: "fl-mini" }, [...f.frames].sort((a, b) => b.fill - a.fill).slice(0, 3).map((x) => h("span", { class: "fl-mini-chip", style: { "--fc": x.color } }, `${x.emoji} ${pctText(x.fill)}`)))));
  async function loadInbox() {
    const box = panes.inbox; box.replaceChildren(h("div", { class: "spinner" }));
    try {
      const d = await api.get("/api/feelings?box=unseen"); st.unseen = d.unseen; drawSeg();
      box.replaceChildren(d.feelings.length ? h("div", { class: "fl-list" }, d.feelings.map(itemCard)) : empty(t("fl_inbox_empty")));
    } catch (e) { box.replaceChildren(empty(errMsg(e.code))); }
  }
  async function loadHistory(reset) {
    if (st.histBusy) return; st.histBusy = true;
    if (reset) st.hist = [];
    try {
      const before = st.hist.length ? "&before=" + st.hist[st.hist.length - 1].id : "";
      const d = await api.get(`/api/feelings?limit=18&box=${st.box}${before}`); st.hist = st.hist.concat(d.feelings); st.more = d.has_more; drawHistory();
    } catch (e) { panes.history.replaceChildren(empty(errMsg(e.code))); }
    st.histBusy = false;
  }
  function drawHistory() {
    panes.history.replaceChildren(
      h("div", { class: "fl-chips" }, ["all", "received", "sent"].map((k) => h("button", { type: "button", class: "fl-chip" + (st.box === k ? " on" : ""), onclick: () => { st.box = k; loadHistory(true); } }, t("fl_box_" + k)))),
      st.hist.length ? h("div", { class: "fl-list" }, st.hist.map(itemCard)) : empty(t("fl_history_empty")),
      st.more ? h("button", { type: "button", class: "btn ghost", onclick: () => loadHistory(false) }, t("fl_more")) : null);
  }

  function openViewer(f) {
    const meters = (f.frames || []).map((x) => h("div", { class: "fl-meter", style: { "--fc": x.color } },
      h("div", { class: "fl-meter-top" }, h("span", null, h("b", null, x.emoji + " "), x.name), h("span", { class: "fl-pct" }, pctText(x.fill))),
      h("div", { class: "fl-bar" }, h("i", { class: "fl-bar-fill", style: { background: x.color, "inline-size": x.fill + "%" } })),
      h("div", { class: "fl-dots ro" }, [1, 2, 3, 4, 5].map((i) => h("i", { class: "fl-dot" + (i <= x.intensity ? " on" : ""), style: i <= x.intensity ? { background: x.color } : null })))));
    const actions = h("div", { class: "stack" });
    const s = sheet(f.mine ? t("fl_mine") : t("fl_from", { name: partnerName() }), h("div", { class: "stack fl-viewer" },
      h("small", { class: "muted" }, fmtDateTime(f.created_at)), f.emoji ? h("div", { class: "fl-big" }, f.emoji) : null,
      f.url ? h("img", { class: "fl-viewer-img", src: f.url, alt: "" }) : null, f.note ? h("p", { class: "fl-note" }, "«" + f.note + "»") : null, ...meters, actions));
    if (!f.mine) {
      const rn = h("input", { type: "text", maxlength: 120, placeholder: t("rx_note_ph") });
      actions.append(h("div", { class: "fl-chips" }, REACT.map((e) => h("button", { type: "button", class: "fl-emoji", "aria-label": t("fl_react") + " " + e, onclick: async () => {
        const fd = new FormData(); fd.append("emoji", e); fd.append("reply_to", f.id); if (rn.value.trim()) fd.append("note", rn.value.trim());
        try { await api.form("/api/feelings", fd); toast(t("fl_react_sent", { emoji: e })); s.close(); } catch (er) { toast(errMsg(er.code), true); } } }, e))), rn,
        h("button", { type: "button", class: "btn", onclick: () => { st.replyTo = f; s.close(); drawReply(); show("compose"); window.scrollTo(0, 0); } }, icon("pen"), t("fl_reply_draw")));
      if (!f.seen_at) api.post(`/api/feelings/${f.id}/seen`).then((d) => { f.seen_at = "now"; st.unseen = d.unseen; drawSeg(); if (st.tab === "inbox") loadInbox(); }).catch(() => {});
    } else {
      actions.append(h("small", { class: "muted" }, f.seen_at ? t("fl_seen_at", { time: ago(f.seen_at) }) : t("fl_unseen")),
        h("button", { type: "button", class: "btn danger small", onclick: async () => { if (!(await confirmBox(t("fl_delete_q")))) return; try { await api.del("/api/feelings/" + f.id); s.close(); st.hist = st.hist.filter((x) => x.id !== f.id); if (st.tab === "history") drawHistory(); } catch (er) { toast(errMsg(er.code), true); } } }, icon("trash"), t("delete")));
    }
  }

  // ================================================================= زبان ما + اعلان گوشی
  function drawLang() {
    const box = panes.lang, draft = JSON.parse(JSON.stringify(st.mine)), list = h("div", { class: "stack" }), msg = h("p", { class: "muted small", role: "status" });
    const uid = () => { let k; do k = "c" + Math.random().toString(36).slice(2, 8); while (draft.some((p) => p.key === k)); return k; };
    const row = (p, i) => { const node = h("div", { class: "fl-pal-row", style: { "--fc": p.color } },
      h("input", { type: "color", class: "fl-color", value: p.color, "aria-label": t("fl_custom_color"), oninput: (e) => { p.color = e.target.value; node.style.setProperty("--fc", p.color); } }),
      h("input", { type: "text", class: "fl-emoji-in", maxlength: 8, value: p.emoji, "aria-label": t("emoji"), oninput: (e) => { p.emoji = e.target.value; } }),
      h("input", { type: "text", maxlength: 24, value: p.name, placeholder: t("fl_name_ph"), "aria-label": t("fl_name_ph"), oninput: (e) => { p.name = e.target.value; } }),
      iconBtn("x", t("delete"), () => { if (draft.length > 1) { draft.splice(i, 1); redraw(); } }),
      h("input", { type: "text", class: "wide", maxlength: 80, value: p.meaning, placeholder: t("fl_meaning_ph"), "aria-label": t("fl_meaning_ph"), oninput: (e) => { p.meaning = e.target.value; } }),
      h("select", { class: "fl-select", "aria-label": t("fl_effect"), onchange: (e) => { p.effect = e.target.value; } }, EFFECTS.map((k) => h("option", { value: k, selected: k === p.effect }, t("fl_fx_" + k)))));
      return node; };
    const redraw = () => list.replaceChildren(...draft.map(row)); redraw();
    box.replaceChildren(pushCard(),
      h("section", { class: "panel glass stack" }, h("h3", null, t("fl_lang_title")), h("p", { class: "muted small" }, t("fl_lang_blurb")), list, msg,
        h("div", { class: "row wrap" },
          h("button", { type: "button", class: "btn ghost small", onclick: () => { if (draft.length < 12) { draft.push({ key: uid(), color: "#ff9f43", name: t("fl_name_ph"), meaning: "", emoji: "💗", effect: "soft" }); redraw(); } } }, icon("plus"), t("fl_add_color")),
          h("button", { type: "button", class: "btn ghost small", onclick: () => { draft.splice(0, draft.length, ...JSON.parse(JSON.stringify(st.defaults))); redraw(); } }, t("fl_reset_palette")),
          h("button", { type: "button", class: "btn small", onclick: async () => {
            try { const d = await api.put("/api/feelings/palette", { palette: draft }); st.mine = d.palette; toast(t("fl_palette_saved")); sfx.success(); drawTools(); drawFrames(); drawEmoji(); }
            catch (e) { msg.textContent = errMsg(e.code); } } }, icon("check"), t("save")))),
      st.partner ? h("section", { class: "panel glass stack" }, h("h3", null, t("fl_partner_lang", { name: partnerName() })),
        h("div", { class: "stack" }, st.partner.map((p) => h("div", { class: "fl-pal-view", style: { "--fc": p.color } }, h("i", { class: "sw" }), h("b", null, p.emoji), h("span", null, " " + p.name), h("small", { class: "muted" }, p.meaning ? " · " + p.meaning : ""))))) : null);
  }
  function pushCard() {
    const info = h("p", { class: "muted small" }, "…"), btns = h("div", { class: "row wrap" });
    const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent), standalone = navigator.standalone || matchMedia("(display-mode: standalone)").matches;
    const b64 = (s) => { const raw = atob((s + "=".repeat((4 - s.length % 4) % 4)).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(raw, (c) => c.charCodeAt(0)); };
    async function refresh() {
      btns.replaceChildren();
      let cfg; try { cfg = await api.get("/api/push/config"); } catch { return (info.textContent = t("fl_push_off_server")); }
      if (!cfg.available) return (info.textContent = t("fl_push_off_server"));
      if (!supported) return (info.textContent = ios && !standalone ? t("fl_push_ios") : t("fl_push_unsupported"));
      if (Notification.permission === "denied") return (info.textContent = t("fl_push_denied"));
      const reg = await navigator.serviceWorker.getRegistration(), sub = reg && await reg.pushManager.getSubscription();
      if (sub && Notification.permission === "granted") {
        info.textContent = t("fl_push_on");
        btns.append(h("button", { type: "button", class: "btn ghost small", onclick: async () => { try { const d = await api.post("/api/push/test"); toast(d.result.sent ? t("fl_push_test_sent") : t("fl_push_test_none"), !d.result.sent); } catch (e) { toast(errMsg(e.code), true); } } }, t("fl_push_test")),
          h("button", { type: "button", class: "btn danger small", onclick: async () => { try { await api.post("/api/push/unsubscribe", { endpoint: sub.endpoint }); await sub.unsubscribe(); } catch {} refresh(); } }, t("fl_push_disable")));
      } else {
        info.textContent = t("fl_push_blurb");
        btns.append(h("button", { type: "button", class: "btn small", onclick: async () => {
          try {
            if ((await Notification.requestPermission()) !== "granted") return refresh();
            await navigator.serviceWorker.register("/sw.js"); const r = await navigator.serviceWorker.ready;
            const s = (await r.pushManager.getSubscription()) || await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(cfg.key) });
            await api.post("/api/push/subscribe", s.toJSON()); toast(t("fl_push_enabled_toast"));
          } catch (e) { toast(errMsg(e.code || "generic"), true); }
          refresh(); } }, icon("sparkle"), t("fl_push_enable")));
      }
    }
    refresh();
    return h("section", { class: "panel glass stack" }, h("h3", null, t("fl_push_title")), info, btns);
  }

  // ================================================================= راه‌اندازی
  drawTools(); resetFrames(); drawFrames(); drawEmoji(); drawSeg(); drawReply();
  el.replaceChildren(h("p", { class: "muted fl-intro" }, t("fl_intro")), seg, ...TABS.map((k) => panes[k]));
  const deep = /^\d+$/.test(arg || "") ? +arg : 0;
  show(TABS.includes(arg) ? arg : deep ? "inbox" : "compose");
  api.get("/api/feelings?box=unseen&limit=1").then((d) => { st.unseen = d.unseen; drawSeg(); }).catch(() => {});
  if (deep) api.get("/api/feelings/" + deep).then((d) => openViewer(d.feelings ? d.feelings[0] : d.feeling)).catch((e) => toast(errMsg(e.code), true));
  const onPulse = (e) => { const n = e.detail?.unread?.feelings ?? 0; if (n > st.unseen && st.tab === "inbox") loadInbox(); st.unseen = n; drawSeg(); };
  window.addEventListener("pulse", onPulse);
  return () => window.removeEventListener("pulse", onPulse);
}

// «احساس»: سه بخش قبلی (حس‌ها با ایموجی و اسلایدر، نقاشی/بوم، پژواک) زیر یک سقف
const SECTIONS = ["feel", "draw", "echo"];
export async function render(el, arg, ctx) {
  const sec = arg === "draw" || arg === "echo" ? arg : "feel";
  const seg = h("div", { class: "seg", role: "tablist" }, SECTIONS.map((k) => h("button", { role: "tab", type: "button", "aria-selected": String(sec === k),
    onclick: () => { location.hash = k === "feel" ? "#/feelings" : "#/feelings/" + k; } }, t("sec_" + k))));
  const holder = h("div", { style: { "margin-block-start": "14px" } });
  el.replaceChildren(seg, holder);
  if (sec === "feel") return await renderFeel(holder, arg, ctx);
  return await (await import("./v_moments.js")).renderPane(holder, sec === "draw" ? "doodle" : "echo");
}
