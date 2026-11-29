import { brushPicker } from "./brush.js";
import { h, icon, iconBtn, empty, toast, confirmBox, ago, fmtDateTime } from "./ui.js";
import { t, errMsg } from "./i18n.js";
import { api, S } from "./api.js";
import { sfx, vibrate } from "./sfx.js";
import { pick, shrinkImage } from "./ui.js";

const who = (mine) => (mine ? S.user : S.partner) || S.user;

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

// یک پنل بدون نوار تب (برای بخش «احساس»): kind = "echo" | "doodle"
export async function renderPane(el, kind) {
  const body = h("div"); el.replaceChildren(body);
  return await (kind === "doodle" ? doodles(body) : echoes(body));
}

// ---------------------------------------------------------------- پژواک
async function echoes(box) {
  const chat = h("div", { class: "chat", role: "log" });
  const text = h("textarea", { rows: 1, maxlength: 600, placeholder: t("echo_ph"), "aria-label": t("echo_ph") });
  let rec = null, chunks = [], recTimer = null;
  const mic = h("button", { class: "icon-btn", type: "button", "aria-label": t("record") }, icon("mic"));
  const send = async () => { const v = text.value.trim(); if (!v) return; text.value = ""; try { await api.post("/api/echoes", { body: v }); load(); } catch (e) { toast(errMsg(e.code), true); text.value = v; } };
  text.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } });
  mic.onclick = async () => {
    if (rec) { rec.stop(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mt = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"].find((m) => MediaRecorder.isTypeSupported?.(m));
      rec = new MediaRecorder(stream, mt ? { mimeType: mt } : undefined); chunks = [];
      rec.ondataavailable = (e) => chunks.push(e.data);
      rec.onstop = async () => {
        stream.getTracks().forEach((x) => x.stop()); clearTimeout(recTimer); mic.classList.remove("rec");
        const blob = new Blob(chunks, { type: rec.mimeType }); rec = null;
        if (blob.size < 1500) return;
        const fd = new FormData(); fd.append("file", new File([blob], "voice." + (blob.type.includes("mp4") ? "m4a" : "webm"), { type: blob.type }));
        try { await api.form("/api/echoes", fd); load(); } catch (e) { toast(errMsg(e.code), true); }
      };
      rec.start(); mic.classList.add("rec"); recTimer = setTimeout(() => rec?.stop(), 120000);
    } catch { toast(t("mic_denied"), true); }
  };
  const load = async () => {
    const { echoes: list } = await api.get("/api/echoes?mark=1");
    const atBottom = window.innerHeight + scrollY >= document.body.scrollHeight - 80;
    chat.replaceChildren(...(list.length ? [...list].reverse().map((e) => h("div", { class: "bubble" + (e.mine ? " mine" : ""), style: { "--c": who(e.mine).color } },
      e.kind === "voice" ? h("audio", { src: e.url, controls: true, preload: "none" }) : e.body,
      h("span", { class: "time" }, ago(e.created_at) + (e.mine && e.read_at ? " ✓✓" : ""), e.mine ? h("button", { class: "icon-btn", style: { "inline-size": "22px", "block-size": "22px" }, "aria-label": t("delete"), onclick: async () => { await api.del("/api/echoes/" + e.id); load(); } }, icon("x")) : null))) : [empty(t("echo_empty"))]));
    if (atBottom) window.scrollTo(0, document.body.scrollHeight);
  };
  box.replaceChildren(chat, h("div", { class: "composer" }, mic, h("div", { class: "grow" }, text), h("button", { class: "icon-btn", "aria-label": t("send"), onclick: send, style: { color: "var(--me)" } }, icon("send"))));
  await load(); window.scrollTo(0, document.body.scrollHeight);
  const timer = setInterval(() => { if (!document.hidden) load().catch(() => {}); }, 12000);   // خطای شبکه‌ی موقت بی‌صدا
  return () => { clearInterval(timer); rec?.stop(); };
}

// ---------------------------------------------------------------- بوم (نقاشی، عکس، ویدیو)
async function doodles(box) {
  let mode = "draw";
  const hist = h("div", { class: "grid" }), pane = h("div"), modes = h("div", { class: "seg", role: "tablist" });
  const drawModes = () => modes.replaceChildren(...["draw", "photo", "video"].map((k) => h("button", { role: "tab", "aria-selected": String(mode === k), onclick: () => { mode = k; drawModes(); paintPane(); } }, t("dm_" + k))));
  const loadHist = async () => {
    const { doodles: list } = await api.get("/api/doodles");
    hist.replaceChildren(...list.map((d) => h("div", { class: "tile", style: { background: d.kind === "drawing" ? "#14122b" : "var(--glass)" } },
      d.kind === "video" ? h("video", { src: d.url, controls: true, playsinline: true, preload: "metadata" }) : h("img", { src: d.url, alt: d.caption || t("doodle"), loading: "lazy" }),
      d.mine ? h("button", { class: "icon-btn fav", "aria-label": t("delete"), onclick: async () => { if (await confirmBox(t("delete_q"))) { await api.del("/api/doodles/" + d.id); loadHist(); } } }, icon("trash")) : h("span", { class: "dot kind", style: { "--c": S.partner?.color || "var(--them)" } }))));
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
      if (kind === "photo") file = await shrinkImage(file, 1800);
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
