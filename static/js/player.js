import { h, icon, iconBtn } from "./ui.js";
import { t } from "./i18n.js";

const audio = () => document.getElementById("player");
const st = { songs: [], idx: -1, bar: null, listeners: new Set() };
const emit = () => st.listeners.forEach((f) => f());
export const onChange = (f) => { st.listeners.add(f); return () => st.listeners.delete(f); };
export const current = () => st.songs[st.idx] || null;
export const isPlaying = () => !audio().paused;

export function mountBar(parent) {
  const a = audio();
  const title = h("div", { class: "t" }), sub = h("div", { class: "small muted" });
  const prog = h("i"), pbar = h("div", { class: "progress", role: "slider", "aria-label": t("seek"), onclick: (e) => {
    const r = pbar.getBoundingClientRect(); if (a.duration) a.currentTime = ((e.clientX - r.left) / r.width) * a.duration; } }, prog);
  const playBtn = h("button", { class: "icon-btn", "aria-label": t("play"), onclick: toggle });
  const bar = h("div", { class: "player", hidden: true },
    h("span", { class: "eq", "aria-hidden": "true" }, h("i"), h("i"), h("i")), h("div", { class: "meta" }, title, sub, pbar), iconBtn("prev", t("prev"), () => step(-1)), playBtn, iconBtn("next", t("next"), () => step(1)),
    iconBtn("x", t("close"), () => { a.pause(); st.idx = -1; bar.hidden = true; emit(); }));
  const sync = () => {
    const c = current(); bar.hidden = !c; document.body.classList.toggle("has-player", !!c);
    if (c) { title.textContent = c.title; sub.textContent = c.artist || ""; }
    playBtn.replaceChildren(icon(a.paused ? "play" : "pause"));
  };
  a.ontimeupdate = () => { prog.style.inlineSize = a.duration ? (a.currentTime / a.duration) * 100 + "%" : "0"; };
  a.onplay = a.onpause = () => { sync(); emit(); };
  a.onended = () => step(1);
  st.bar = sync; parent.append(bar); sync();
}
export function play(songs, i) {
  st.songs = songs; st.idx = i;
  const a = audio(); a.src = songs[i].url; a.play().catch(() => {});
  st.bar?.(); emit();
  if ("mediaSession" in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: songs[i].title, artist: songs[i].artist || "Elysium" });
}
export function toggle() { const a = audio(); if (!current()) return; a.paused ? a.play() : a.pause(); }
export function step(d) { if (!st.songs.length) return; play(st.songs, (st.idx + d + st.songs.length) % st.songs.length); }
