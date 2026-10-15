import { h, icon, iconBtn, empty, sheet, toast, confirmBox, pick } from "./ui.js";
import { t, errMsg } from "./i18n.js";
import { api, S } from "./api.js";
import * as player from "./player.js";

export async function render(el) {
  let songs = [];
  const list = h("div");
  const load = async () => { songs = (await api.get("/api/songs")).songs; draw(); };
  const draw = () => {
    const cur = player.current();
    list.replaceChildren(songs.length ? h("div", { class: "list" }, songs.map((s, i) => h("div", { class: "item" + (cur?.id === s.id ? " playing" : "") },
      h("button", { class: "icon-btn", "aria-label": t("play"), onclick: () => (cur?.id === s.id ? player.toggle() : player.play(songs, i)) }, icon(cur?.id === s.id && player.isPlaying() ? "pause" : "play")),
      h("div", { class: "grow" }, h("div", { class: "t" }, s.title), h("div", { class: "s" }, s.artist || "")),
      s.liked_by_partner ? h("span", { class: "dot", style: { "--c": "var(--them)" }, title: t("partner_likes") }) : null,
      h("button", { class: "icon-btn", "aria-pressed": String(s.liked), "aria-label": t("like"), onclick: async () => { Object.assign(s, (await api.post(`/api/songs/${s.id}/like`)).song); draw(); }, style: { color: s.liked ? "var(--me)" : "" } }, icon("heart")),
      s.mine ? iconBtn("trash", t("delete"), async () => { if (await confirmBox(t("delete_song_q"))) { await api.del("/api/songs/" + s.id); load(); } }) : null))) : empty(t("music_empty")));
  };
  const off = player.onChange(draw);
  el.replaceChildren(h("div", { class: "row spread wrap" }, h("button", { class: "btn ghost small", onclick: () => songs.length && player.play(songs, Math.floor(Math.random() * songs.length)) }, icon("play"), t("shuffle")),
    h("button", { class: "btn small", onclick: () => add(load) }, icon("plus"), t("add_song"))), list);
  await load();
  return off;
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
