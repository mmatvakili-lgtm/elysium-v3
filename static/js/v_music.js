import { h, icon, iconBtn, empty, sheet, toast, confirmBox, pick } from "./ui.js";
import { t, errMsg } from "./i18n.js";
import { api, S } from "./api.js";
import * as player from "./player.js";

const KINDS = ["night", "dusk", "city", "sunset", "dawn"];
const covers = new Map();
const hash = (s) => { let x = 2166136261; for (const c of String(s)) { x ^= c.charCodeAt(0); x = Math.imul(x, 16777619) >>> 0; } x ^= x >>> 15; return x >>> 0; };

async function coverURL(song, size) {
  const key = song.id + ":" + size; if (covers.has(key)) return covers.get(key);
  const { Art } = await import("./v7.js"), box = document.createElement("div"), x = hash(song.title + (song.artist || ""));
  Art.scene(box, { kind: KINDS[x % KINDS.length], seed: 10 + (x % 40), w: size, h: size });
  const url = box.querySelector("canvas").toDataURL("image/jpeg", .85); covers.set(key, url); return url;
}

const EQ_N = 36;
export function startEq(a, bars) {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  const cols = [...bars.children], vals = new Array(EQ_N).fill(0);
  let raf = 0, dead = false;
  const paint = () => cols.forEach((c, i) => { c.style.transform = "scaleY(" + Math.min(1, 0.06 + vals[i] * 0.94).toFixed(3) + ")"; });
  paint();
  const setup = () => {
    if (a._eq || !Ctx) return a._eq;
    try {
      const ctx = new Ctx(), src = ctx.createMediaElementSource(a), an = ctx.createAnalyser();
      an.fftSize = 512; an.smoothingTimeConstant = 0.6; src.connect(an); an.connect(ctx.destination);
      const n = an.frequencyBinCount, edges = Array.from({ length: EQ_N + 1 }, (_, i) => Math.round(2 * Math.pow(n * 0.55 / 2, i / EQ_N)));
      a._eq = { ctx, an, buf: new Uint8Array(n), edges };
    } catch { a._eq = null; }
    return a._eq;
  };
  const frame = () => {
    raf = 0; if (dead || !bars.isConnected) return;
    const e = a._eq; let busy = false;
    if (e && !a.paused) {
      e.an.getByteFrequencyData(e.buf);
      for (let i = 0; i < EQ_N; i++) {
        let m = 0; for (let k = e.edges[i]; k <= Math.max(e.edges[i], e.edges[i + 1] - 1); k++) m = Math.max(m, e.buf[k] || 0);
        const v = Math.pow(m / 255, 1.6) * (1 + i / EQ_N * 0.7);
        vals[i] = v > vals[i] ? v : vals[i] * 0.82 + v * 0.18;
      }
      busy = true;
    } else for (let i = 0; i < EQ_N; i++) { vals[i] *= 0.85; if (vals[i] > 0.01) busy = true; }
    paint();
    if (busy && !document.hidden) raf = requestAnimationFrame(frame);
  };
  const kick = () => { if (!a.paused) { const e = setup(); e?.ctx.state === "suspended" && e.ctx.resume().catch(() => {}); } if (!raf) raf = requestAnimationFrame(frame); };
  a.addEventListener("play", kick); a.addEventListener("pause", kick); document.addEventListener("visibilitychange", kick);
  kick();
  return () => { dead = true; cancelAnimationFrame(raf); a.removeEventListener("play", kick); a.removeEventListener("pause", kick); document.removeEventListener("visibilitychange", kick); };
}

const fmt = (s) => { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };

export async function render(el, arg) {
  let songs = [], sel = 0, syncOn = arg === "sync", applyingRemote = false, lastPushed = 0;
  const a = document.getElementById("player");
  document.body.classList.add("on-music");

  const list = h("div", { class: "stack", style: { gap: "10px" } });
  const bigCover = h("div", { class: "mu-cover art" }), ttl = h("h2", { class: "mu-title" }), art = h("div", { class: "muted" }), stt = h("div", { class: "small muted center" }), tc = h("span", { class: "ltr" }, "0:00"), td = h("span", { class: "ltr" }, "0:00");
  const pf = h("i"), pbar = h("div", {
    class: "mu-bar", role: "slider", "aria-label": t("seek"), tabindex: "0",
    onclick: (e) => {
      const r = pbar.getBoundingClientRect();
      if (a.duration && player.current()) {
        a.currentTime = ((document.documentElement.dir === "rtl" ? r.right - e.clientX : e.clientX - r.left) / r.width) * a.duration;
        pushSync(true);
      }
    },
  }, pf);
  const pp = h("button", { type: "button", class: "icon-btn mu-play", onclick: () => { if (!songs.length) return; player.current() ? player.toggle() : player.play(songs, sel); pushSync(true); } });

  const tag = h("span", { class: "tag mu-tag" });
  const syncBtn = h("button", {
    type: "button", class: "btn ghost small mu-sync-btn", hidden: true,
    onclick: async () => {
      syncOn = !syncOn;
      paintPresence();
      if (syncOn) {
        toast(t("mu_sync_on"));
        const cur = player.current();
        if (cur) pushSync(true);
        else pollSync();
      } else {
        api.post("/api/songs/sync", { stop: true }).catch(() => {});
      }
    },
  });
  const syncBar = h("div", { class: "mu-sync-bar" }, tag, syncBtn);

  function paintPresence() {
    const p = S.partner;
    if (!p) { tag.hidden = true; syncBtn.hidden = true; return; }
    tag.hidden = false;
    const online = !!p.online;
    tag.replaceChildren(h("i", { class: "pdot" + (online ? " on" : "") }), t(online ? "nav_p_on" : "nav_p_off", { name: p.display_name }));
    syncBtn.hidden = !online && !syncOn;
    syncBtn.classList.toggle("on", syncOn);
    syncBtn.textContent = syncOn ? "🎧 " + t("mu_sync_active", { name: p.display_name }) : "🎧 " + t("mu_sync_join");
  }
  paintPresence();
  window.addEventListener("pulse", paintPresence);

  async function pushSync(force = false) {
    if (!syncOn || applyingRemote) return;
    const cur = player.current();
    if (!cur) return;
    const now = Date.now();
    if (!force && now - lastPushed < 1500) return;
    lastPushed = now;
    api.post("/api/songs/sync", { song_id: cur.id, playing: !a.paused, position: a.currentTime || 0 }).catch(() => {});
  }

  async function pollSync() {
    if (!syncOn || document.hidden) return;
    try {
      const d = await api.get("/api/songs/sync");
      const st = d.sync;
      if (!st || st.by_id === S.user.id) return;
      const idx = songs.findIndex((s) => s.id === st.song_id);
      if (idx < 0) return;
      const elapsed = st.playing ? Math.max(0, (d.now || Date.now() / 1000) - st.updated_at) : 0;
      const targetPos = st.position + elapsed;
      applyingRemote = true;
      const cur = player.current();
      if (!cur || cur.id !== st.song_id) {
        sel = idx;
        player.play(songs, idx);
        setTimeout(() => {
          if (Math.abs((a.currentTime || 0) - targetPos) > 1.5) a.currentTime = targetPos;
          if (!st.playing) a.pause();
          applyingRemote = false;
        }, 350);
        return;
      }
      if (Math.abs((a.currentTime || 0) - targetPos) > 1.8) a.currentTime = targetPos;
      if (st.playing && a.paused) a.play().catch(() => {});
      else if (!st.playing && !a.paused) a.pause();
      setTimeout(() => { applyingRemote = false; }, 250);
    } catch {}
  }

  const bars = h("div", { class: "mu-bars", "aria-hidden": "true" }, Array.from({ length: EQ_N }, () => h("i")));
  const playerCard = h("section", { class: "panel mu-card", "aria-label": t("nav_music") }, bigCover,
    h("div", { class: "stack", style: { gap: "12px" } }, syncBar, ttl, art, bars, pbar, h("div", { class: "small muted row spread" }, tc, td),
      h("div", { class: "row", style: { "justify-content": "center", gap: "14px" } },
        iconBtn("prev", t("prev"), () => { player.step(-1); pushSync(true); }, "ring mu-sk"),
        pp,
        iconBtn("next", t("next"), () => { player.step(1); pushSync(true); }, "ring mu-sk")), stt));

  const root = h("div", { class: "split r mu" }, h("div", { class: "stack" }, playerCard), h("div", { class: "stack", style: { gap: "10px" } },
    h("div", { class: "row spread wrap" }, h("span", { class: "seg" }, h("button", { "aria-selected": "true" }, t("mu7_pl"))),
      h("div", { class: "row" },
        h("button", { class: "btn ghost small", onclick: () => { if (songs.length) { player.play(songs, Math.floor(Math.random() * songs.length)); pushSync(true); } } }, icon("play"), t("shuffle")),
        h("button", { class: "btn small", onclick: () => add(load) }, icon("plus"), t("add_song")))), list));

  const paintCard = async () => {
    const cur = player.current(), s = cur || songs[sel];
    pp.replaceChildren(icon(a.paused || !cur ? "play" : "pause")); pp.setAttribute("aria-label", t(a.paused || !cur ? "play" : "pause"));
    root.classList.toggle("playing", !!cur && !a.paused);
    stt.textContent = !s ? t("music_empty") : cur && !a.paused ? t("mu7_playing") : t("mu7_stopped");
    if (!s) { ttl.textContent = t("mu7_pick"); art.textContent = ""; bigCover.replaceChildren(); return; }
    ttl.textContent = s.title; art.textContent = s.artist || "";
    if (bigCover.dataset.id !== String(s.id)) { bigCover.dataset.id = s.id; const url = await coverURL(s, 420); if (bigCover.dataset.id === String(s.id)) bigCover.replaceChildren(h("img", { src: url, alt: "" })); }
  };

  const tick = () => { const d = a.duration || 0; pf.style.inlineSize = d && player.current() ? (a.currentTime / d) * 100 + "%" : "0"; tc.textContent = fmt(player.current() ? a.currentTime : 0); td.textContent = fmt(d); };

  const draw = () => {
    const cur = player.current();
    if (cur) sel = Math.max(0, songs.findIndex((s) => s.id === cur.id));
    list.replaceChildren(...(songs.length ? songs.map((s, i) => {
      const img = h("span", { class: "mu-th art" }); coverURL(s, 100).then((u) => img.replaceChildren(h("img", { src: u, alt: "" })));
      return h("div", { class: "mu-trk" + (i === sel ? " on" : "") },
        h("button", { type: "button", class: "mu-pick", "aria-current": String(i === sel), onclick: () => { sel = i; cur?.id === s.id ? player.toggle() : player.play(songs, i); pushSync(true); } }, img, h("span", { class: "grow" }, h("b", null, s.title), h("small", { class: "muted" }, s.artist || ""))),
        s.liked_by_partner ? h("span", { class: "dot", style: { "--c": "var(--them)" }, title: t("partner_likes") }) : null,
        h("button", { class: "icon-btn", "aria-pressed": String(s.liked), "aria-label": t("like"), onclick: async () => { Object.assign(s, (await api.post(`/api/songs/${s.id}/like`)).song); draw(); }, style: { color: s.liked ? "var(--me)" : "" } }, icon("heart")),
        s.mine ? iconBtn("edit", t("edit"), () => editSong(s, load)) : null,
        s.mine ? iconBtn("trash", t("delete"), async () => { if (await confirmBox(t("delete_song_q"))) { await api.del("/api/songs/" + s.id); load(); } }) : null);
    }) : [empty(t("music_empty"))]));
    paintCard(); tick();
  };

  const load = async () => { songs = (await api.get("/api/songs")).songs; draw(); };
  const onStateSync = () => pushSync(true);
  const off = player.onChange(() => { draw(); pushSync(true); }), offEq = startEq(a, bars);
  a.addEventListener("timeupdate", tick); a.addEventListener("loadedmetadata", tick);
  a.addEventListener("play", onStateSync); a.addEventListener("pause", onStateSync);
  const syncTimer = setInterval(pollSync, 2500);

  el.replaceChildren(root);
  await load();
  if (syncOn) { paintPresence(); pollSync(); }
  return () => {
    off(); offEq();
    clearInterval(syncTimer);
    window.removeEventListener("pulse", paintPresence);
    a.removeEventListener("timeupdate", tick); a.removeEventListener("loadedmetadata", tick);
    a.removeEventListener("play", onStateSync); a.removeEventListener("pause", onStateSync);
    document.body.classList.remove("on-music");
  };
}

function editSong(s, done) {
  const title = h("input", { type: "text", maxlength: 100, value: s.title });
  const artist = h("input", { type: "text", maxlength: 80, value: s.artist || "" });
  const sh = sheet(t("edit"), h("div", { class: "stack" },
    h("div", { class: "field" }, h("label", null, t("title")), title),
    h("div", { class: "field" }, h("label", null, t("artist")), artist),
    h("div", { class: "actions" }, h("button", {
      class: "btn",
      onclick: async () => {
        try { await api.patch("/api/songs/" + s.id, { title: title.value, artist: artist.value }); sh.close(); toast(t("saved")); done(); }
        catch (e) { toast(errMsg(e.code), true); }
      },
    }, t("save")))));
}

function add(done) {
  let file = null;
  const title = h("input", { type: "text", maxlength: 100 }), artist = h("input", { type: "text", maxlength: 80 }), fl = h("p", { class: "muted small" }), err = h("p", { class: "error" });
  const go = h("button", { class: "btn", disabled: true, onclick: async () => {
    go.disabled = true; const fd = new FormData(); fd.append("file", file); fd.append("title", title.value); fd.append("artist", artist.value);
    try { await api.form("/api/songs", fd); s.close(); done(); } catch (e) { err.textContent = errMsg(e.code); go.disabled = false; }
  } }, t("save"));
  const s = sheet(t("add_song"), h("div", { class: "stack" }, h("button", { class: "drop", onclick: async () => { [file] = await pick("audio/*"); if (file) { fl.textContent = file.name; title.value ||= file.name.replace(/\.[^.]+$/, ""); go.disabled = false; } } }, icon("music"), h("p", null, t("choose_audio"))), fl,
    h("div", { class: "field" }, h("label", null, t("title")), title), h("div", { class: "field" }, h("label", null, t("artist")), artist), err, h("div", { class: "actions" }, go)));
}
