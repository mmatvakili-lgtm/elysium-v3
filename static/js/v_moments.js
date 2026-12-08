import { brushPicker } from "./brush.js";
import { h, icon, iconBtn, empty, toast, confirmBox, sheet, ago, fmtDateTime, pick, shrinkImage } from "./ui.js";
import { t, errMsg } from "./i18n.js";
import { api, S } from "./api.js";
import { sfx, vibrate } from "./sfx.js";

const who = (mine) => (mine ? S.user : S.partner) || S.user;
const fmtSec = (s) => { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
const D_REACTS = ["❤️", "🥰", "😍", "😂", "🔥", "🥹", "✨", "👏"];

export async function render(el, arg) {
  const tab = arg === "doodle" ? "doodle" : "echo"; let stop = null;
  const seg = h("div", { class: "seg", role: "tablist" }), body = h("div", { style: { "margin-block-start": "14px" } });
  const draw = async () => {
    stop?.(); stop = null;
    seg.replaceChildren(...["echo", "doodle"].map((k) => h("button", { role: "tab", "aria-selected": String(tab === k), onclick: () => { location.hash = "#/moments/" + k; } }, t("tab_" + k))));
    body.replaceChildren(); stop = await (tab === "echo" ? echoes(body) : doodles(body));
  };
  el.replaceChildren(seg, body); await draw();
  return () => stop?.();
}

export async function renderPane(el, kind) {
  const body = h("div"); el.replaceChildren(body);
  return await (kind === "doodle" ? doodles(body) : echoes(body));
}

// --- پلیر ویس اختصاصی هماهنگ با تم Elysium
let activeAudio = null;
function voicePlayer(url) {
  const a = h("audio", { src: url, preload: "metadata", hidden: true });
  const btn = h("button", { type: "button", class: "vp-play", "aria-label": t("play") }, icon("play"));
  const fill = h("i");
  const bar = h("div", { class: "vp-bar", onclick: (e) => {
    if (!a.duration) return;
    const r = bar.getBoundingClientRect();
    const frac = document.dir === "rtl" ? (r.right - e.clientX) / r.width : (e.clientX - r.left) / r.width;
    a.currentTime = Math.max(0, Math.min(1, frac)) * a.duration;
  } }, fill);
  const tm = h("small", { class: "vp-time ltr" }, "0:00");
  const sync = () => {
    btn.replaceChildren(icon(a.paused ? "play" : "pause"));
    const d = a.duration || 0;
    fill.style.inlineSize = d ? (a.currentTime / d) * 100 + "%" : "0%";
    tm.textContent = a.paused && !a.currentTime ? fmtSec(d) : fmtSec(a.currentTime) + (d ? " / " + fmtSec(d) : "");
  };
  btn.onclick = () => {
    if (a.paused) { if (activeAudio && activeAudio !== a) activeAudio.pause(); activeAudio = a; a.play().catch(() => {}); }
    else a.pause();
  };
  a.addEventListener("play", sync); a.addEventListener("pause", sync);
  a.addEventListener("timeupdate", sync); a.addEventListener("loadedmetadata", sync); a.addEventListener("ended", sync);
  return h("div", { class: "vp" }, a, btn, bar, tm);
}

// نشان وضعیت پیام خودم: ⏳ در حال ارسال · ✓ ارسال شد · ✓✓ رسید · ✓✓ (رنگی) دیده شد
const TICK = { sending: "⏳", sent: "✓", delivered: "✓✓", seen: "✓✓" };
const tickOf = (st) => h("span", { class: "tk tk-" + st, title: t("echo_st_" + st), "aria-label": t("echo_st_" + st) }, " " + TICK[st]);

// ---------------------------------------------------------------- گپ دونفره (پژواک)
async function echoes(box) {
  const chat = h("div", { class: "chat ec-chat", role: "log" });
  const text = h("textarea", { rows: 1, maxlength: 600, placeholder: t("echo_ph"), "aria-label": t("echo_ph") });
  const sendBtn = h("button", { class: "icon-btn", type: "button", "aria-label": t("send"), style: { color: "var(--me)" } }, icon("send"));
  const mic = h("button", { class: "icon-btn", type: "button", "aria-label": t("record") }, icon("mic"));
  const recBar = h("div", { class: "ec-recbar", hidden: true });
  const jumpBtn = h("button", { type: "button", class: "ec-jump", hidden: true, "aria-label": "↓", onclick: () => scrollEnd(true) }, "↓");

  let rec = null, chunks = [], recTimer = null, recTick = 0, recSecs = 0, sending = false, pendingBlob = null, lastCount = 0;

  const scrollEnd = (smooth = false) => {
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  };
  const onScroll = () => {
    const far = document.documentElement.scrollHeight - (window.scrollY + window.innerHeight) > 220;
    jumpBtn.hidden = !far;
  };
  window.addEventListener("scroll", onScroll, { passive: true });

  const sendText = async () => {
    if (sending) return;
    const v = text.value.trim(); if (!v) return;
    sending = true; sendBtn.disabled = true; text.value = "";
    const ghost = h("div", { class: "bubble mine ec-pending", style: { "--c": who(true).color } }, h("div", { class: "ec-txt" }, v), h("span", { class: "time" }, tickOf("sending")));   // ⏳ تا رسیدن پاسخ سرور
    chat.append(ghost); scrollEnd(false);
    try { await api.post("/api/echoes", { body: v }); await load(true); }
    catch (e) { ghost.remove(); toast(errMsg(e.code), true); text.value = v; }
    finally { sending = false; sendBtn.disabled = false; }
  };
  sendBtn.onclick = sendText;
  text.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendText(); } });

  const clearPending = () => { pendingBlob = null; recBar.hidden = true; recBar.replaceChildren(); };
  const sendVoice = async () => {
    if (!pendingBlob || sending) return;
    sending = true;
    const blob = pendingBlob;
    recBar.replaceChildren(h("span", { class: "muted small" }, t("uploading")));
    const fd = new FormData();
    fd.append("file", new File([blob], "voice." + (blob.type.includes("mp4") ? "m4a" : "webm"), { type: blob.type }));
    try { await api.form("/api/echoes", fd); sfx.success(); clearPending(); await load(true); }
    catch (e) { toast(errMsg(e.code), true); clearPending(); }
    finally { sending = false; }
  };

  mic.onclick = async () => {
    if (sending) return;
    if (rec) { rec.stop(); return; }
    clearPending();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mt = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((m) => MediaRecorder.isTypeSupported?.(m));
      rec = new MediaRecorder(stream, mt ? { mimeType: mt } : undefined); chunks = []; recSecs = 0;
      const timerEl = h("b", { class: "ltr" }, "0:00");
      recBar.hidden = false;
      recBar.replaceChildren(h("i", { class: "ec-recdot" }), h("span", null, t("recording")), timerEl,
        h("button", { type: "button", class: "btn small", onclick: () => rec?.stop() }, t("stop")));
      recTick = setInterval(() => { recSecs++; timerEl.textContent = fmtSec(recSecs); }, 1000);
      rec.ondataavailable = (e) => e.data?.size && chunks.push(e.data);
      rec.onstop = () => {
        stream.getTracks().forEach((x) => x.stop()); clearTimeout(recTimer); clearInterval(recTick);
        mic.classList.remove("rec");
        const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" }); rec = null;
        if (blob.size < 1200) { clearPending(); return; }
        pendingBlob = blob;
        const prevUrl = URL.createObjectURL(blob);
        recBar.hidden = false;
        recBar.replaceChildren(voicePlayer(prevUrl),
          h("div", { class: "row", style: { gap: "6px" } },
            h("button", { type: "button", class: "btn small", onclick: sendVoice }, icon("send"), t("send")),
            iconBtn("trash", t("cancel"), clearPending)));
      };
      rec.start(); mic.classList.add("rec"); recTimer = setTimeout(() => rec?.stop(), 120000);
    } catch { toast(t("mic_denied"), true); }
  };

  const editEcho = (e) => {
    const inp = h("textarea", { maxlength: 600, style: { "min-block-size": "90px" } }); inp.value = e.body || "";
    const s = sheet(t("edit"), h("form", { class: "stack", onsubmit: async (ev) => {
      ev.preventDefault();
      try { await api.patch("/api/echoes/" + e.id, { body: inp.value }); s.close(); load(); }
      catch (x) { toast(errMsg(x.code), true); }
    } }, inp, h("div", { class: "actions" }, h("button", { class: "btn", type: "submit" }, t("save")))));
  };

  const load = async (forceScroll = false) => {
    const { echoes: list } = await api.get("/api/echoes?mark=1");
    const nearBottom = forceScroll || !lastCount || (document.documentElement.scrollHeight - (window.scrollY + window.innerHeight) < 140);
    lastCount = list.length;
    chat.replaceChildren(...(list.length ? [...list].reverse().map((e) => h("div", { class: "bubble" + (e.mine ? " mine" : ""), style: { "--c": who(e.mine).color } },
      e.kind === "voice" ? voicePlayer(e.url) : h("div", { class: "ec-txt" }, e.body),
      h("span", { class: "time" }, ago(e.created_at), e.mine ? tickOf(e.read_at ? "seen" : e.delivered_at ? "delivered" : "sent") : null,
        e.mine && e.kind !== "voice" ? h("button", { class: "icon-btn ec-mini", "aria-label": t("edit"), onclick: () => editEcho(e) }, icon("edit")) : null,
        e.mine ? h("button", { class: "icon-btn ec-mini", "aria-label": t("delete"), onclick: async () => { if (await confirmBox(t("delete_q"))) { await api.del("/api/echoes/" + e.id); load(); } } }, icon("x")) : null)))
      : [empty(t("echo_empty"))]));
    if (nearBottom) requestAnimationFrame(() => scrollEnd(false));
  };

  const compWrap = h("div", { class: "ec-composer-wrap" }, recBar, h("div", { class: "composer" }, mic, h("div", { class: "grow" }, text), sendBtn));
  box.replaceChildren(h("div", { class: "ec-wrap" }, chat, jumpBtn, compWrap));
  await load(true);
  const timer = setInterval(() => { if (!document.hidden) load(false).catch(() => {}); }, 10000);
  return () => { clearInterval(timer); clearInterval(recTick); window.removeEventListener("scroll", onScroll); rec?.stop(); };
}

// ---------------------------------------------------------------- بوم (نقاشی، عکس، ویدیو) با نمایشگر، دانلود، ریاکشن و ویرایش
async function doodles(box) {
  let mode = "draw";
  const hist = h("div", { class: "grid" }), pane = h("div"), modes = h("div", { class: "seg", role: "tablist" });
  const drawModes = () => modes.replaceChildren(...["draw", "photo", "video"].map((k) => h("button", { role: "tab", "aria-selected": String(mode === k), onclick: () => { mode = k; drawModes(); paintPane(); } }, t("dm_" + k))));

  function openDoodle(d) {
    const rxList = h("div", { class: "fl-chips" });
    const drawRx = (rxs) => rxList.replaceChildren(...(rxs || []).map((r) => h("span", { class: "chip" }, `${r.emoji} ${r.who}${r.note ? ": " + r.note : ""}`)));
    drawRx(d.reactions);
    const rxNote = h("input", { type: "text", maxlength: 140, placeholder: t("rx_note_ph") });
    const sendRx = async (em) => {
      try { const res = await api.post(`/api/doodles/${d.id}/react`, { emoji: em, note: rxNote.value.trim() }); d.reactions = res.reactions; drawRx(d.reactions); rxNote.value = ""; toast(em); loadHist(); }
      catch (x) { toast(errMsg(x.code), true); }
    };
    const s = sheet(d.caption || t("doodle"), h("div", { class: "stack" },
      d.kind === "video" ? h("video", { src: d.url, controls: true, playsinline: true, style: { "max-block-size": "52dvh", "border-radius": "16px", margin: "auto", "inline-size": "100%" } })
        : h("img", { src: d.url, alt: d.caption || "", style: { "max-block-size": "52dvh", "border-radius": "16px", margin: "auto", "object-fit": "contain" } }),
      rxList,
      h("div", { class: "fl-chips" }, D_REACTS.map((em) => h("button", { type: "button", class: "fl-emoji", onclick: () => sendRx(em) }, em))),
      rxNote,
      h("div", { class: "row wrap", style: { gap: "8px" } },
        h("a", { class: "btn ghost small", href: d.url, download: "elysium-" + d.id }, icon("download"), t("download")),
        d.mine ? h("button", { class: "btn ghost small", onclick: () => {
          const cap = h("input", { type: "text", maxlength: 200, value: d.caption || "" });
          const es = sheet(t("edit"), h("form", { class: "stack", onsubmit: async (ev) => { ev.preventDefault(); await api.patch("/api/doodles/" + d.id, { caption: cap.value }); es.close(); s.close(); loadHist(); } }, cap, h("button", { class: "btn", type: "submit" }, t("save"))));
        } }, icon("edit"), t("edit")) : null,
        d.mine ? h("button", { class: "btn danger small", onclick: async () => { if (await confirmBox(t("delete_q"))) { await api.del("/api/doodles/" + d.id); s.close(); loadHist(); } } }, icon("trash"), t("delete")) : null)));
  }

  const loadHist = async () => {
    const { doodles: list } = await api.get("/api/doodles");
    hist.replaceChildren(...list.map((d) => h("div", { class: "tile dd-tile", style: { background: d.kind === "drawing" ? "#14122b" : "var(--glass)", cursor: "pointer" }, onclick: () => openDoodle(d) },
      d.kind === "video" ? h("video", { src: d.url, playsinline: true, preload: "metadata", muted: true }) : h("img", { src: d.url, alt: d.caption || t("doodle"), loading: "lazy" }),
      (d.reactions && d.reactions.length) ? h("span", { class: "dd-rxbadge" }, d.reactions.map((r) => r.emoji).join("")) : null,
      d.mine ? h("button", { class: "icon-btn fav", "aria-label": t("delete"), onclick: async (ev) => { ev.stopPropagation(); if (await confirmBox(t("delete_q"))) { await api.del("/api/doodles/" + d.id); loadHist(); } } }, icon("trash"))
        : h("span", { class: "dot kind", style: { "--c": S.partner?.color || "var(--them)" } }))));
  };
  const send = async (file, caption, kind) => {
    const fd = new FormData(); fd.append("file", file); fd.append("caption", caption); fd.append("kind", kind);
    try { await api.form("/api/doodles", fd); sfx.success(); toast(t("sent")); loadHist(); return true; } catch (e) { toast(errMsg(e.code), true); return false; }
  };
  function paintPane() { pane.replaceChildren(mode === "draw" ? drawPane() : mediaPane(mode)); }

  function drawPane() {
    const SIZE = 900, BG = "#14122b", cv = h("canvas", { width: SIZE, height: SIZE, "aria-label": t("canvas") }), ctx = cv.getContext("2d");
    const strokes = []; let cur = null, color = S.user.color, width = 8, erase = false;
    const palette = [S.user.color, S.partner?.color, "#FFFFFF", "#F4E9D8", "#FF5E78", "#FFC46B", "#7FE0C0", "#7CC4FF", "#B07CFF"].filter(Boolean);
    const redraw = () => { ctx.fillStyle = BG; ctx.fillRect(0, 0, SIZE, SIZE); ctx.lineCap = ctx.lineJoin = "round"; for (const s of strokes) { ctx.strokeStyle = s.c; ctx.lineWidth = s.w; ctx.beginPath(); s.p.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); if (s.p.length === 1) ctx.lineTo(s.p[0][0] + 0.1, s.p[0][1]); ctx.stroke(); } };
    const pos = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * SIZE / r.width, (e.clientY - r.top) * SIZE / r.height]; };
    cv.addEventListener("pointerdown", (e) => { cv.setPointerCapture(e.pointerId); cur = { c: erase ? BG : color, w: erase ? width * 2 : width, p: [pos(e)] }; strokes.push(cur); redraw(); });
    cv.addEventListener("pointermove", (e) => { if (!cur) return; cur.p.push(pos(e)); redraw(); });
    const up = () => { cur = null; }; cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up); redraw();
    const tools = h("div", { class: "tools fl-rail dd-rail" }), caption = h("input", { type: "text", maxlength: 200, placeholder: t("caption_ph") });
    const drawTools = () => tools.replaceChildren(...palette.map((c) => h("button", { class: "swatch", style: { "--c": c }, "aria-label": c, "aria-checked": String(!erase && c === color), role: "radio", onclick: () => { color = c; erase = false; drawTools(); } })),
      brushPicker({ value: width, min: 2, max: 64, color: () => (erase ? "#888" : color), onChange: (n) => { width = n; } }),
      iconBtn("eraser", t("eraser"), () => { erase = !erase; drawTools(); }, erase ? "rec" : ""), iconBtn("undo", t("undo"), () => { strokes.pop(); redraw(); }), iconBtn("trash", t("clear"), () => { strokes.length = 0; redraw(); }));
    drawTools();
    const sendBtn = h("button", { class: "btn", onclick: async () => {
      if (!strokes.length) return toast(t("canvas_empty"), true); sendBtn.disabled = true;
      const blob = await new Promise((r) => cv.toBlob(r, "image/png"));
      if (await send(new File([blob], "doodle.png", { type: "image/png" }), caption.value, "drawing")) { strokes.length = 0; redraw(); caption.value = ""; }
      sendBtn.disabled = false; } }, icon("send"), t("send"));
    return h("div", null, h("div", { class: "fl-studio dd-studio" }, h("div", { class: "canvas-wrap dd-board" }, cv), tools), h("div", { class: "row", style: { marginBlockStart: "14px" } }, h("div", { class: "grow" }, caption), sendBtn));
  }
  function mediaPane(kind) {
    let file = null; const prev = h("div"), caption = h("input", { type: "text", maxlength: 200, placeholder: t("caption_ph") });
    const go = h("button", { class: "btn", disabled: true, onclick: async () => { go.disabled = true; if (await send(file, caption.value, kind)) { file = null; prev.replaceChildren(); caption.value = ""; } else go.disabled = false; } }, icon("send"), t("send"));
    const choose = async () => {
      [file] = await pick(kind === "photo" ? "image/*" : "video/*"); if (!file) return;
      if (kind === "photo") { try { file = await shrinkImage(file, 1800); } catch {} }
      if (file.size > 24 * 1024 * 1024) { file = null; return toast(t("e_too_big"), true); }
      const url = URL.createObjectURL(file); prev.replaceChildren(kind === "photo" ? h("img", { src: url, alt: "", style: { "max-block-size": "46dvh", "border-radius": "18px", margin: "auto" } }) : h("video", { src: url, controls: true, playsinline: true, style: { "max-block-size": "46dvh", "border-radius": "18px", margin: "auto" } })); go.disabled = false;
    };
    return h("div", { class: "stack" }, h("button", { class: "drop", onclick: choose }, icon(kind === "photo" ? "image" : "video"), h("p", null, t(kind === "photo" ? "doodle_pick_photo" : "doodle_pick_video"))), prev, h("div", { class: "row" }, h("div", { class: "grow" }, caption), go));
  }
  drawModes(); paintPane();
  box.replaceChildren(modes, h("div", { style: { "margin-block-start": "14px" } }, pane), h("div", { class: "section-title" }, h("h3", null, t("doodle_history"))), hist);
  await loadHist();
}

export function showLiveDoodle(d) {
  const close = async (reply) => { v.remove(); try { await api.post(`/api/doodles/${d.id}/seen`); } catch {} if (reply) location.hash = "#/feelings/draw"; };
  const v = h("div", { class: "live-doodle", role: "dialog", "aria-modal": "true" }, h("p", { class: "display", style: { "font-size": "22px" } }, t("doodle_from", { name: S.partner?.display_name || "" })),
    d.kind === "video" ? h("video", { src: d.url, controls: true, autoplay: true, playsinline: true }) : h("img", { src: d.url, alt: d.caption || "" }), d.caption ? h("p", null, d.caption) : null,
    h("div", { class: "row" }, h("button", { class: "btn", onclick: () => close(true) }, icon("pen"), t("reply")), h("button", { class: "btn ghost", onclick: () => close(false) }, t("close"))));
  document.getElementById("layer").append(v); sfx.chime(); vibrate([80, 40, 80]);
}
