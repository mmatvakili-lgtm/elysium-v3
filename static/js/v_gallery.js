import { h, icon, iconBtn, empty, sheet, toast, confirmBox, fmtDate, pick, shrinkImage } from "./ui.js";
import { t, errMsg } from "./i18n.js";
import { api, S } from "./api.js";
import { dateField } from "./cal.js";
import { galaxy } from "./v_galaxy.js";
import { reveal } from "./fx.js";

const CATS = ["love", "funny", "miss", "daily"];
const CAT_EM = { love: "❤️", funny: "😂", miss: "🥺", daily: "🌟" };

export async function render(el, arg) {
  let filter = "all", mems = [], gx = null, sel = 0, selMode = false;
  const picked = new Set();
  const mode = arg === "galaxy" ? "galaxy" : "grid";
  const bar = h("div", { class: "filters", role: "toolbar" }), grid = h("div", { class: "mem-wrap" }), stage = h("div");
  const modeSeg = h("div", { class: "seg", role: "tablist" }, ["grid", "galaxy"].map((k) => h("button", { role: "tab", "aria-selected": String(mode === k), onclick: () => { location.hash = k === "galaxy" ? "#/gallery/galaxy" : "#/gallery"; } }, t("view_" + k))));
  const batch = h("div", { class: "row wrap" });
  const selBtn = h("button", { class: "btn ghost small", onclick: () => { selMode = !selMode; picked.clear(); draw(); } }, t("gal_select"));
  const load = async () => { mems = (await api.get("/api/memories")).memories; draw(); };
  const draw = () => {
    bar.replaceChildren(...["all", "favorite", ...CATS].map((k) => h("button", { "aria-pressed": String(filter === k), onclick: () => { filter = k; draw(); } }, t("cat_" + k))));
    const rows = mems.filter((m) => filter === "all" || (filter === "favorite" ? m.favorite : m.category === filter));
    gx?.stop(); gx = null;
    batch.replaceChildren(...(selMode ? [h("button", { class: "btn danger small", disabled: !picked.size, onclick: async () => {
      if (!(await confirmBox(t("gal_delete_sel_q", { n: picked.size })))) return;
      for (const id of [...picked]) { try { await api.del("/api/memories/" + id); } catch {} }
      picked.clear(); selMode = false; load();
    } }, icon("trash"), t("gal_delete_sel", { n: picked.size }))] : []));
    selBtn.textContent = selMode ? t("gal_select_done") : t("gal_select");
    if (mode === "galaxy" && rows.length) { gx = galaxy(rows, (idx) => viewer(rows, idx, load)); stage.replaceChildren(gx.el); }
    else stage.replaceChildren(grid);
    if (sel >= rows.length) sel = 0;
    const listEl = h("div", { class: "mem-list" }, rows.map((m, i) => h("button", { class: "lt-row mem-row", "aria-current": String(i === sel), "aria-label": m.story || t("memory"), onclick: () => { if (selMode) { picked.has(m.id) ? picked.delete(m.id) : picked.add(m.id); } else sel = i; draw(); } },
      selMode ? h("input", { type: "checkbox", checked: picked.has(m.id), tabindex: "-1", "aria-hidden": "true" }) : null,
      m.kind === "audio" ? h("span", { class: "mem-th empty" }, icon("mic")) : h("img", { class: "mem-th", src: m.thumb || m.url, alt: "", loading: "lazy", decoding: "async" }),
      h("span", { class: "grow" }, h("b", null, (m.story || t("memory")).slice(0, 60)), h("small", { class: "muted" }, m.memory_date ? fmtDate(m.memory_date) : CAT_EM[m.category] + " " + t("cat_" + m.category))),
      m.favorite ? h("span", { class: "fav" }, icon("heart")) : null)));
    const cur = rows[sel], big = cur ? h("div", { class: "card mem-big" },
      cur.kind === "video" ? h("video", { src: cur.url, controls: true, playsinline: true }) : cur.kind === "audio" ? h("audio", { src: cur.url, controls: true }) : h("img", { src: cur.url, alt: cur.story || "", loading: "lazy", decoding: "async", onclick: () => viewer(rows, sel, load) }),
      h("div", { class: "mem-info" }, h("h3", null, cur.story || t("memory")), h("p", { class: "muted small" }, [cur.memory_date ? fmtDate(cur.memory_date) : "", CAT_EM[cur.category] + " " + t("cat_" + cur.category)].filter(Boolean).join(" · ")),
        h("div", { class: "row wrap", style: { gap: "8px", "margin-block-start": "8px" } },
          h("button", { class: "btn ghost small", onclick: () => viewer(rows, sel, load) }, icon("image"), t("memory")),
          h("a", { class: "btn ghost small", href: cur.url, download: "memory-" + cur.id }, icon("download"), t("download")),
          h("button", { class: "btn ghost small", onclick: () => editMem(cur, load) }, icon("edit"), t("edit")),
          h("button", { class: "btn danger small", onclick: async () => { if (await confirmBox(t("delete_memory_q"))) { await api.del("/api/memories/" + cur.id); load(); } } }, icon("trash"), t("delete"))))) : null;
    grid.replaceChildren(h("div", { class: "split l mem-split" }, listEl, big));
    empt.hidden = rows.length > 0; 
  };
  const empt = h("div", null, empty(t("gallery_empty")));
  el.replaceChildren(h("div", { class: "row spread wrap" }, modeSeg, h("div", { class: "row" }, selBtn, h("button", { class: "btn small", onclick: () => upload(load) }, icon("plus"), t("add_memory")))), batch, bar, stage, empt);
  await load();
  return () => gx?.stop();
}

const aiCapBtn = (cat, story) => { const b = S.config?.ai_available ? h("button", {
    type: "button", class: "btn ghost small",
    onclick: async () => {
      b.disabled = true;
      try {
        const d = await api.post("/api/ai/caption", { category: cat.value, hint: story.value.trim().slice(0, 120) });
        story.value = d.caption;
      } catch (e) { toast(errMsg(e.code, e.data), true); }
      finally { b.disabled = false; }
    },
  }, "✨ ", t("gal_ai_caption")) : null; return b; };

function upload(done) {
  let files = [];
  const fl = h("p", { class: "muted small" }), cat = h("select", null, CATS.map((c) => h("option", { value: c }, CAT_EM[c] + " " + t("cat_" + c))));
  const story = h("textarea", { maxlength: 2000, placeholder: t("story_ph"), style: { "min-block-size": "80px" } });
  const df = dateField(S.space.calendar, null), useDate = h("input", { type: "checkbox" }); df.el.hidden = true;
  useDate.addEventListener("change", () => { df.el.hidden = !useDate.checked; });
  const err = h("p", { class: "error" });
  const go = h("button", { class: "btn", disabled: true, onclick: async () => {
    go.disabled = true; err.textContent = ""; go.textContent = t("uploading");
    const fd = new FormData();
    for (const f of files) { let out = f; try { out = await shrinkImage(f); } catch {} fd.append("files", out); }
    fd.append("category", cat.value); fd.append("story", story.value); if (useDate.checked && df.value) fd.append("memory_date", df.value);
    try { const r = await api.form("/api/memories", fd); s.close(); toast(t("saved") + (r.skipped ? ` (${r.skipped} ✗)` : "")); done(); }
    catch (e) { err.textContent = errMsg(e.code); toast(errMsg(e.code, e.data), true); go.disabled = false; go.textContent = t("save"); }
  } }, t("save"));
  const drop = h("div", { class: "drop", tabindex: "0", role: "button", onclick: choose, onkeydown: (e) => e.key === "Enter" && choose(),
    ondragover: (e) => { e.preventDefault(); drop.classList.add("over"); }, ondragleave: () => drop.classList.remove("over"),
    ondrop: (e) => { e.preventDefault(); drop.classList.remove("over"); set([...e.dataTransfer.files]); } }, icon("image"), h("p", null, t("drop_files")));
  async function choose() { set(await pick("image/*,video/*", true)); }
  function set(f) { files = f.slice(0, 20); fl.textContent = files.length ? t("n_files", { n: files.length }) : ""; go.disabled = !files.length; }
  const s = sheet(t("add_memory"), h("div", { class: "stack" }, drop, fl, h("div", { class: "field" }, h("label", null, t("category")), cat), h("div", { class: "field" }, h("label", null, t("story")), story, aiCapBtn(cat, story)),
    h("label", { class: "switch" }, h("span", null, t("set_date")), useDate), df.el, err, h("div", { class: "actions" }, go)));
}

function viewer(rows, i, reload) {
  let idx = i;
  const media = h("div", { class: "media" }), info = h("div", { class: "info" });
  const close = () => { v.remove(); document.removeEventListener("keydown", key); };
  const key = (e) => { if (e.key === "Escape") close(); if (e.key === (document.dir === "rtl" ? "ArrowLeft" : "ArrowRight")) go(1); if (e.key === (document.dir === "rtl" ? "ArrowRight" : "ArrowLeft")) go(-1); };
  const go = (d) => { idx = (idx + d + rows.length) % rows.length; draw(); };
  const draw = () => {
    const m = rows[idx];
    media.replaceChildren(m.kind === "video" ? h("video", { src: m.url, controls: true, playsinline: true, autoplay: true }) : m.kind === "audio" ? h("audio", { src: m.url, controls: true }) : h("img", { src: m.url, alt: m.story || "" }));
    info.replaceChildren(h("p", null, m.story || ""), h("p", { class: "muted small" }, [m.memory_date ? fmtDate(m.memory_date) : "", CAT_EM[m.category] + " " + t("cat_" + m.category)].filter(Boolean).join(" · ")),
      h("div", { class: "row wrap", style: { "margin-block-start": "10px" } },
        h("button", { class: "btn ghost small", onclick: async () => { const r = await api.patch("/api/memories/" + m.id, { favorite: !m.favorite }); rows[idx] = r.memory; Object.assign(m, r.memory); draw(); } }, icon("heart"), t(m.favorite ? "unfavorite" : "favorite")),
        h("button", { class: "btn ghost small", onclick: () => editMem(m, async () => { close(); reload(); }) }, icon("edit"), t("edit")),
        h("a", { class: "btn ghost small", href: m.url, download: "memory-" + m.id }, icon("download"), t("download")),
        h("button", { class: "btn danger small", onclick: async () => { if (await confirmBox(t("delete_memory_q"))) { await api.del("/api/memories/" + m.id); close(); reload(); } } }, icon("trash"), t("delete"))));
  };
  const v = h("div", { class: "viewer", role: "dialog", "aria-modal": "true" },
    h("div", { class: "row spread", style: { padding: "10px 12px" } }, iconBtn("x", t("close"), close), h("span", { class: "muted small" }, `${idx + 1} / ${rows.length}`),
      h("div", { class: "row" }, iconBtn("prev", t("prev"), () => go(document.dir === "rtl" ? 1 : -1)), iconBtn("next", t("next"), () => go(document.dir === "rtl" ? -1 : 1)))), media, info);
  document.addEventListener("keydown", key); document.getElementById("layer").append(v); draw();
}

function editMem(m, done) {
  const cat = h("select", null, CATS.map((c) => h("option", { value: c, selected: c === m.category }, CAT_EM[c] + " " + t("cat_" + c))));
  const story = h("textarea", { maxlength: 2000, style: { "min-block-size": "90px" } }); story.value = m.story;
  const df = dateField(S.space.calendar, m.memory_date);
  const s = sheet(t("edit"), h("div", { class: "stack" }, h("div", { class: "field" }, h("label", null, t("category")), cat), h("div", { class: "field" }, h("label", null, t("story")), story, aiCapBtn(cat, story)),
    h("div", { class: "field" }, h("label", null, t("date")), df.el),
    h("div", { class: "actions" }, h("button", { class: "btn", onclick: async () => { await api.patch("/api/memories/" + m.id, { category: cat.value, story: story.value, memory_date: df.value }); s.close(); done(); } }, t("save")))));
}
