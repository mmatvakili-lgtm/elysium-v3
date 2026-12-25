// احساسات: فقط شیشه‌های جادویی با شیر ریزش رنگی، یک یادداشت کوتاه اختیاری، صندوق ورودی، تاریخچه و «زبان ما».
import { h, icon, iconBtn, empty, toast, confirmBox, sheet, num, fmtDateTime, ago } from "./ui.js";
import { t, errMsg, lang } from "./i18n.js";
import { api, S } from "./api.js";
import { sfx, vibrate } from "./sfx.js";
import { EFFECTS } from "./paint.js";

const MAX_FRAMES = 8, TABS = ["compose", "inbox", "history", "lang"];
const REACT = ["❤️", "🥰", "😘", "🤗", "😍", "😂", "🥹", "😢", "🥺", "💔", "😡", "🔥", "😴", "🌙", "✨", "🌹"];
const pctText = (n) => num(Math.round(n)) + (lang() === "fa" ? "٪" : "%");
const partnerName = () => S.partner?.display_name || "";

async function renderFeel(el, arg) {
  const pal = await api.get("/api/feelings/palette");
  const st = {
    mine: pal.mine, partner: pal.partner, defaults: pal.defaults,
    tab: "compose", replyTo: null, sending: false, frames: [],
    unseen: 0, box: "all", hist: [], more: false, histBusy: false,
  };
  const seg = h("div", { class: "seg", role: "tablist" });
  const panes = Object.fromEntries(TABS.map((k) => [k, h("div", { class: "fl-pane stack", hidden: true })]));
  const drawSeg = () => seg.replaceChildren(...TABS.map((k) => h("button", {
    role: "tab", type: "button", "aria-selected": String(st.tab === k), onclick: () => show(k),
  }, t("fl_tab_" + k) + (k === "inbox" && st.unseen ? " · " + num(st.unseen) : ""))));

  function show(k) {
    st.tab = k; drawSeg(); TABS.forEach((n) => { panes[n].hidden = n !== k; });
    if (k === "inbox") loadInbox(); else if (k === "history") loadHistory(true); else if (k === "lang") drawLang();
  }

  const chip = (p, on, click, small) => h("button", {
    type: "button", class: "fl-chip" + (on ? " on" : "") + (small ? " sm" : ""),
    title: p.meaning || p.name, style: { "--fc": p.color }, onclick: click,
  }, h("i", { class: "sw" }), h("b", null, p.emoji), p.name);

  const replyBox = h("div", { class: "fl-reply", hidden: true });
  const drawReply = () => {
    replyBox.hidden = !st.replyTo;
    if (st.replyTo) replyBox.replaceChildren(
      h("span", null, t("fl_replying", { name: st.replyTo.mine ? S.user.display_name : partnerName() })),
      iconBtn("x", t("cancel"), () => { st.replyTo = null; drawReply(); }),
    );
  };

  // --- سازنده‌ی SVG شیشه‌ی جادویی + شیر ریزش مایع رنگی
  let jarSeq = 0;
  function createJarSvg(color, emoji, initPct = 0, withTap = false) {
    const NS = "http://www.w3.org/2000/svg";
    const s = (tag, attrs, ...kids) => {
      const node = document.createElementNS(NS, tag);
      for (const [k, v] of Object.entries(attrs || {})) if (v != null) node.setAttribute(k, String(v));
      kids.forEach((k) => k != null && node.append(k.nodeType ? k : document.createTextNode(String(k))));
      return node;
    };
    const cid = "fljar-" + (++jarSeq) + "-" + Math.random().toString(36).slice(2, 6);
    const bodyPath = "M28 50 Q14 56 14 76 L14 126 Q14 142 30 142 L70 142 Q86 142 86 126 L86 76 Q86 56 72 50 Z";
    const liqRect = s("rect", { x: 10, y: 142, width: 80, height: 0, fill: color, opacity: "0.86" });
    const waveA = s("path", { d: "M-60 0 Q-40 -5 -20 0 T20 0 T60 0 T100 0 T140 0 T180 0 L180 18 L-60 18 Z", fill: color, class: "fl-jar-wave a", opacity: "0.92" });
    const waveB = s("path", { d: "M-60 0 Q-40 4 -20 0 T20 0 T60 0 T100 0 T140 0 T180 0 L180 18 L-60 18 Z", fill: "#ffffff", class: "fl-jar-wave b", opacity: "0.28" });
    const wave = s("g", { transform: "translate(0, 142)", opacity: "0" }, waveA, waveB);
    const stream = s("rect", { x: 46.5, y: 20, width: 7, height: 0, rx: 3.5, fill: color, class: "fl-jar-stream", opacity: "0" });
    const splash = s("ellipse", { cx: 50, cy: 142, rx: 12, ry: 3, fill: "#ffffff", class: "fl-jar-splash", opacity: "0" });
    const cork = s("g", { class: "fl-jar-cork" },
      s("rect", { x: 35, y: 26, width: 30, height: 14, rx: 4, fill: "#c68e53" }),
      s("rect", { x: 37, y: 28, width: 9, height: 10, rx: 2, fill: "#e6b984", opacity: "0.55" }));
    const tap = withTap ? s("g", { class: "fl-jar-tap" },
      s("rect", { x: 44, y: 0, width: 12, height: 13, rx: 3, fill: "rgba(255,255,255,.26)", stroke: "rgba(255,255,255,.45)", "stroke-width": "1.2" }),
      s("path", { d: "M41 13 L59 13 L55 21 L45 21 Z", fill: "rgba(255,255,255,.35)" }),
      s("circle", { cx: 50, cy: 7, r: 2.5, fill: color })) : null;
    const orbs = [
      s("circle", { cx: 36, cy: 116, r: 4, fill: "#fff", class: "fl-jar-orb", opacity: "0" }),
      s("circle", { cx: 62, cy: 104, r: 3, fill: "#fff", class: "fl-jar-orb", opacity: "0" }),
      s("circle", { cx: 48, cy: 128, r: 2.5, fill: "#fff", class: "fl-jar-orb", opacity: "0" }),
    ];

    const vb = withTap ? "0 0 100 150" : "0 22 100 128";
    const root = s("svg", { viewBox: vb, width: withTap ? "96" : "84", height: withTap ? "144" : "108", class: "fl-jar-svg", "aria-hidden": "true" },
      s("defs", null,
        s("clipPath", { id: cid }, s("path", { d: bodyPath })),
        s("linearGradient", { id: cid + "g", x1: "0", y1: "0", x2: "1", y2: "1" },
          s("stop", { offset: "0%", "stop-color": "#ffffff", "stop-opacity": "0.24" }),
          s("stop", { offset: "55%", "stop-color": "#ffffff", "stop-opacity": "0.04" }),
          s("stop", { offset: "100%", "stop-color": "#000000", "stop-opacity": "0.2" }))),
      tap,
      stream,
      cork,
      s("rect", { x: 27, y: 38, width: 46, height: 10, rx: 5, fill: "rgba(255,255,255,.22)", stroke: "rgba(255,255,255,.45)", "stroke-width": "1.5" }),
      s("path", { d: bodyPath, fill: `url(#${cid}g)` }),
      s("g", { "clip-path": `url(#${cid})` }, liqRect, wave, splash, ...orbs),
      s("path", { d: bodyPath, fill: "none", stroke: "rgba(255,255,255,.45)", "stroke-width": "2.2" }),
      s("path", { d: "M24 66 Q21 92 24 122", fill: "none", stroke: "rgba(255,255,255,.35)", "stroke-width": "3.2", "stroke-linecap": "round" }),
      s("circle", { cx: 24, cy: 58, r: 2, fill: "rgba(255,255,255,.48)" }),
      s("text", { x: 50, y: 98, "text-anchor": "middle", "dominant-baseline": "middle", class: "fl-jar-svg-em" }, emoji || "💗"));

    let curY = 142;
    const setLevel = (pct) => {
      const p = Math.max(0, Math.min(100, pct));
      const hh = (p / 100) * 90;
      curY = 142 - hh;
      liqRect.setAttribute("y", curY.toFixed(1));
      liqRect.setAttribute("height", (hh + 2).toFixed(1));
      wave.setAttribute("transform", `translate(0, ${curY.toFixed(1)})`);
      wave.setAttribute("opacity", p > 2 ? "1" : "0");
      splash.setAttribute("cy", curY.toFixed(1));
      stream.setAttribute("height", Math.max(0, curY - 19).toFixed(1));
      orbs.forEach((o, i) => {
        const show = p > 18 + i * 16;
        o.setAttribute("opacity", show ? "0.55" : "0");
        o.setAttribute("cy", Math.min(134, curY + 14 + i * 14).toFixed(1));
      });
    };
    const setPouring = (on) => {
      root.classList.toggle("pouring", !!on);
      stream.setAttribute("opacity", on ? "0.9" : "0");
      splash.setAttribute("opacity", on ? "0.5" : "0");
    };
    setLevel(initPct);
    return { svg: root, setLevel, setPouring };
  }

  // --- کارت هر شیشه‌ی احساسی
  function makeFrame(p) {
    const f = { key: p.key, color: p.color, name: p.name, emoji: p.emoji, effect: p.effect, intensity: 3, pct: 0 };
    const pctEl = h("span", { class: "fl-pct" }, pctText(0)), lvEl = h("span", { class: "fl-jar-lv" }, "");
    const jar = createJarSvg(p.color, p.emoji, 0, true);
    const stage = h("div", {
      class: "fl-jar-stage", role: "slider", tabindex: "0",
      "aria-label": p.name, "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": "0",
    }, jar.svg);
    const slider = h("input", { type: "range", min: 0, max: 100, value: 0, class: "fl-range fl-jar-range", "aria-label": p.name });
    let pourTimer = 0;

    const triggerPour = (active) => {
      clearTimeout(pourTimer);
      jar.setPouring(active && f.pct > 0);
      if (active) pourTimer = setTimeout(() => jar.setPouring(false), 480);
    };

    const setPct = (val, pouring = false) => {
      const prevLv = f.pct ? f.intensity : 0;
      f.pct = Math.max(0, Math.min(100, Math.round(val)));
      f.intensity = Math.max(1, Math.min(5, Math.ceil(f.pct / 20)));
      const curLv = f.pct ? f.intensity : 0;
      if (pouring && curLv !== prevLv && curLv > 0) { sfx.tick?.(); vibrate(10); }
      jar.setLevel(f.pct);
      pctEl.textContent = pctText(f.pct); lvEl.textContent = f.pct ? t("fl_lv_" + f.intensity) : "";
      slider.value = f.pct;
      stage.setAttribute("aria-valuenow", String(f.pct));
      f.node.classList.toggle("filled", f.pct > 0);
      f.node.style.setProperty("--p", String(f.pct / 100));
      if (pouring) triggerPour(true);
      updateClearBtn();
    };
    stage.addEventListener("keydown", (e) => {
      if (e.key === "ArrowUp" || e.key === "ArrowRight") { e.preventDefault(); setPct(f.pct + 10, true); }
      else if (e.key === "ArrowDown" || e.key === "ArrowLeft") { e.preventDefault(); setPct(f.pct - 10, true); }
      else if (e.key === "0" || e.key === "Backspace") { setPct(0, false); }
    });

    const fromPointer = (e) => {
      const r = stage.getBoundingClientRect();
      const ratio = (r.bottom - 10 - e.clientY) / Math.max(1, r.height - 54);
      setPct(ratio * 100, true);
    };
    let down = false;
    stage.addEventListener("pointerdown", (e) => { down = true; stage.setPointerCapture(e.pointerId); fromPointer(e); });
    stage.addEventListener("pointermove", (e) => { if (down) fromPointer(e); });
    const stopPour = () => { down = false; jar.setPouring(false); };
    stage.addEventListener("pointerup", stopPour);
    stage.addEventListener("pointercancel", stopPour);
    slider.addEventListener("input", (e) => setPct(+e.target.value, true));
    slider.addEventListener("change", () => jar.setPouring(false));

    f.clear = () => { setPct(0, false); jar.setPouring(false); };
    f.node = h("div", { class: "fl-jar-card", style: { "--fc": p.color, "--p": "0" } },
      h("div", { class: "fl-jar-top" }, h("b", { class: "fl-jar-name" }, p.name), pctEl),
      stage, lvEl,
      slider);
    return f;
  }

  const grid = h("div", { class: "fl-frames" }), addRow = h("div", { class: "fl-chips" });
  const resetFrames = () => { st.frames = st.mine.slice(0, 6).map(makeFrame); };
  const drawFrames = () => {
    grid.replaceChildren(...st.frames.map((f) => f.node));
    addRow.replaceChildren(...(st.frames.length < MAX_FRAMES
      ? st.mine.filter((p) => !st.frames.some((f) => f.key === p.key)).map((p) => chip(p, false, () => { st.frames.push(makeFrame(p)); drawFrames(); }, true))
      : []));
  };

  // --- یادداشت کوتاه اختیاری و دکمه‌ی ارسال
  const note = h("input", { type: "text", maxlength: 120, placeholder: t("fl_note_ph"), "aria-label": t("fl_note_ph"), onkeydown: (e) => { if (e.key === "Enter") { e.preventDefault(); send(); } } });
  const clearBtn = h("button", { type: "button", class: "btn ghost small", hidden: true, onclick: () => { st.frames.forEach((f) => f.clear()); updateClearBtn(); } }, t("fl_clear_all"));
  function updateClearBtn() { clearBtn.hidden = !st.frames.some((f) => f.pct > 0); }
  const sendBtn = h("button", { type: "button", class: "btn", onclick: send }, icon("send"), t("fl_send"));
  const resetCompose = () => { resetFrames(); st.replyTo = null; note.value = ""; drawReply(); drawFrames(); updateClearBtn(); };

  async function send() {
    if (st.sending) return;
    const painted = st.frames.filter((f) => f.pct >= 1);
    if (!painted.length) return toast(t("fl_nothing"), true);
    st.sending = true; sendBtn.disabled = true; sendBtn.replaceChildren(t("fl_sending"));
    try {
      const top = [...painted].sort((a, b) => b.pct - a.pct)[0];
      const fd = new FormData();
      fd.append("frames", JSON.stringify(painted.map((f) => ({
        key: f.key, color: f.color, name: f.name, emoji: f.emoji, effect: f.effect, fill: f.pct, intensity: f.intensity,
      }))));
      fd.append("emoji", top.emoji || "💗");
      fd.append("intensity", top.intensity);
      fd.append("note", note.value);
      if (st.replyTo) fd.append("reply_to", st.replyTo.id);
      await api.form("/api/feelings", fd);
      sfx.success(); toast(t("fl_sent")); resetCompose(); st.hist = [];
    } catch (e) { toast(errMsg(e.code, e.data), true); }
    st.sending = false; sendBtn.disabled = false; sendBtn.replaceChildren(icon("send"), t("fl_send"));
  }

  panes.compose.append(
    replyBox,
    h("section", { class: "panel glass stack" },
      h("h3", null, t("fl_frames_title")),
      h("p", { class: "muted small" }, t("fl_frames_hint")),
      grid, addRow,
      h("div", { class: "row wrap", style: { "margin-block-start": "6px" } }, h("div", { class: "grow" }, note), clearBtn, sendBtn)),
  );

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
    const meters = (f.frames && f.frames.length)
      ? [h("div", { class: "fl-viewer-jars" }, f.frames.map((x) => {
          const j = createJarSvg(x.color, x.emoji, x.fill, false);
          return h("div", { class: "fl-jar-card filled ro", style: { "--fc": x.color, "--p": String(x.fill / 100) } },
            h("div", { class: "fl-jar-top" }, h("b", { class: "fl-jar-name" }, x.name), h("span", { class: "fl-pct" }, pctText(x.fill))),
            h("div", { class: "fl-jar-stage ro" }, j.svg));
        }))]
      : [];
    const actions = h("div", { class: "stack" });
    const s = sheet(f.mine ? t("fl_mine") : t("fl_from", { name: partnerName() }), h("div", { class: "stack fl-viewer" },
      h("small", { class: "muted" }, fmtDateTime(f.created_at)),
      !meters.length && f.emoji ? h("div", { class: "fl-big" }, f.emoji) : null,
      f.url ? h("img", { class: "fl-viewer-img", src: f.url, alt: "" }) : null,
      f.note ? h("p", { class: "fl-note" }, "«" + f.note + "»") : null,
      ...meters, actions));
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
            try { const d = await api.put("/api/feelings/palette", { palette: draft }); st.mine = d.palette; toast(t("fl_palette_saved")); sfx.success(); resetFrames(); drawFrames(); }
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

  resetFrames(); drawFrames(); drawSeg(); drawReply();
  el.replaceChildren(h("p", { class: "muted fl-intro" }, t("fl_intro")), seg, ...TABS.map((k) => panes[k]));
  const deep = /^\d+$/.test(arg || "") ? +arg : 0;
  show(TABS.includes(arg) ? arg : deep ? "inbox" : "compose");
  api.get("/api/feelings?box=unseen&limit=1").then((d) => { st.unseen = d.unseen; drawSeg(); }).catch(() => {});
  if (deep) api.get("/api/feelings/" + deep).then((d) => openViewer(d.feelings ? d.feelings[0] : d.feeling)).catch((e) => toast(errMsg(e.code), true));
  const onPulse = (e) => { const n = e.detail?.unread?.feelings ?? 0; if (n > st.unseen && st.tab === "inbox") loadInbox(); st.unseen = n; drawSeg(); };
  window.addEventListener("pulse", onPulse);
  return () => window.removeEventListener("pulse", onPulse);
}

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
