import { h, icon, iconBtn, empty, sheet, toast, confirmBox, pick, shrinkImage, num } from "./ui.js";
import { jarSvg } from "./jar.js";
import { t, errMsg } from "./i18n.js";
import { api, S } from "./api.js";

export async function render(el, arg) {
  let tab = arg === "reasons" ? "reasons" : "keep";
  const seg = h("div", { class: "seg", role: "tablist" }), body = h("div");
  const draw = () => {
    seg.replaceChildren(...["keep", "reasons"].map((k) => h("button", { role: "tab", "aria-selected": String(tab === k), onclick: () => { location.hash = k === "reasons" ? "#/keepsakes/reasons" : "#/keepsakes"; } }, t("tab_" + k))));
    (tab === "keep" ? keepsakes : reasons)(body).catch((e) => body.replaceChildren(empty(errMsg(e.code, e.data)), h("button", { class: "btn small", onclick: draw }, t("retry"))));
  };
  el.replaceChildren(seg, h("div", { style: { "margin-block-start": "16px" } }, body)); draw();
}

async function keepsakes(box) {
  let ks = [], kf = "all";
  const grid = h("div"), chips = h("div", { class: "tl-chips", style: { "margin-block-start": "12px" } });
  const drawGrid = () => {
    chips.hidden = ks.length < 2;
    chips.replaceChildren(...[["all", t("keep_f_all")], ["ours", t("keep_k_ours")], ["gave", t("keep_k_gave")], ["got", t("keep_k_got")]].map(([id, lb]) =>
      h("button", { type: "button", class: "chip" + (kf === id ? " on" : ""), onclick: () => { kf = id; drawGrid(); } }, lb)));
    const list = kf === "all" ? ks : ks.filter((k) => k.kind === kf);
    grid.replaceChildren(list.length ? h("div", { class: "keepsakes", style: { "margin-block-start": "14px" } }, list.map((k) =>
      h("button", { class: "keep", onclick: () => show(k) },
        k.thumb || k.url ? h("img", { class: "keep-img", src: k.thumb || k.url, alt: k.title, loading: "lazy" }) : h("span", { class: "e" }, k.emoji),
        h("span", null, k.title),
        k.kind !== "ours" ? h("small", { class: "muted" }, t("keep_k_" + k.kind)) : null))) : empty(t("keep_empty")));
  };
  const load = async () => {
    ks = (await api.get("/api/keepsakes")).keepsakes;
    box.replaceChildren(
      h("div", { class: "row spread" }, h("p", { class: "muted small" }, t("keep_intro", { name: S.partner?.display_name || "" })), h("button", { class: "btn small", onclick: () => editor(null) }, icon("plus"), t("add"))),
      chips, grid);
    drawGrid();
  };
  const show = (k) => { const s = sheet(null, h("div", { class: "stack center" }, k.url ? h("img", { class: "keep-full", src: k.url, alt: k.title }) : h("div", { style: { "font-size": "64px" } }, k.emoji), h("h2", null, k.title), k.kind !== "ours" ? h("small", { class: "muted" }, t("keep_k_" + k.kind)) : null, h("p", { style: { "white-space": "pre-wrap" } }, k.story || ""),
    k.mine ? h("div", { class: "actions" }, h("button", { class: "btn ghost small", onclick: () => { s.close(); editor(k); } }, icon("edit"), t("edit")),
      h("button", { class: "btn danger small", onclick: async () => { if (await confirmBox(t("delete_q"))) { await api.del("/api/keepsakes/" + k.id); s.close(); load(); } } }, icon("trash"), t("delete"))) : null)); };
  function editor(k) {
    let kind = k?.mine ? k.kind : "ours";
    const kinds = h("div", { class: "tl-chips" }, ["ours", "gave", "got"].map((x) => h("button", { type: "button", class: "chip" + (x === kind ? " on" : ""), onclick: (ev) => { kind = x; kinds.querySelectorAll(".chip").forEach((b) => b.classList.toggle("on", b === ev.currentTarget)); } }, t("keep_k_" + x))));
    const em = h("input", { type: "text", maxlength: 4, value: k?.emoji || "", required: true, placeholder: "🎟️" }), ti = h("input", { type: "text", maxlength: 60, value: k?.title || "", required: true }), st = h("textarea", { maxlength: 3000, style: { "min-block-size": "120px" } }); st.value = k?.story || "";
    let photo = null;
    const pLabel = h("small", { class: "muted" });
    const photoBtn = !k ? h("button", { type: "button", class: "btn ghost small", onclick: async () => { const fl = await pick("image/*", false); if (fl[0]) { photo = fl[0]; pLabel.textContent = fl[0].name; } } }, icon("image"), t("keep_photo")) : null;
    const s = sheet(k ? t("edit") : t("add"), h("form", { class: "stack", onsubmit: async (e) => { e.preventDefault(); if (!k && photo) {
        const fd = new FormData();
        let out = photo; try { out = await shrinkImage(photo); } catch {}
        fd.append("file", out); fd.append("emoji", em.value || "🎁"); fd.append("title", ti.value); fd.append("story", st.value); fd.append("kind", kind);
        await api.form("/api/keepsakes", fd);
      } else {
        const b = { emoji: em.value || "🎁", title: ti.value, story: st.value, kind };
        k ? await api.put("/api/keepsakes/" + k.id, b) : await api.post("/api/keepsakes", b);
      } s.close(); load(); } },
      h("div", { class: "field" }, h("label", null, t("emoji")), em), h("div", { class: "field" }, h("label", null, t("keep_kind")), kinds), h("div", { class: "field" }, h("label", null, t("title")), ti), h("div", { class: "field" }, h("label", null, t("story")), st), photoBtn ? h("div", { class: "row wrap" }, photoBtn, pLabel) : null, h("div", { class: "actions" }, h("button", { class: "btn", type: "submit" }, t("save")))));
  }
  await load();
}

async function reasons(box) {
  let d = { mine: [], received: [] }, filt = "all", query = "", limit = 30;
  const mineWrap = h("div"), recWrap = h("div"), filterBar = h("div", { class: "tl-chips" });
  const progBar = h("div", { class: "rs-prog" });
  const searchIn = h("input", { type: "search", placeholder: t("rs_search_ph"), oninput: (e) => { query = e.target.value.trim().toLowerCase(); limit = 30; drawLists(); } });

  const matchQ = (r) => !query || (r.title || "").toLowerCase().includes(query) || (r.body || "").toLowerCase().includes(query);
  const drawLists = () => {
    const revCount = d.mine.filter((r) => r.revealed).length;
    const waitCount = d.mine.length - revCount;
    const pct = d.mine.length ? Math.round((revCount / d.mine.length) * 100) : 0;
    progBar.hidden = !d.mine.length;
    progBar.replaceChildren(
      h("div", { class: "row spread" }, h("small", { class: "muted" }, t("rs_prog", { r: num(revCount), n: num(d.mine.length) })), h("small", { class: "muted" }, num(pct) + "٪")),
      h("div", { class: "pet-bar xp" }, h("i", { style: { "inline-size": pct + "%" } })));
    filterBar.replaceChildren(...[
      ["all", `${t("rs_f_all")} (${num(d.mine.length)})`],
      ["rev", `${t("rs_f_rev")} (${num(revCount)})`],
      ["wait", `${t("rs_f_wait")} (${num(waitCount)})`],
    ].map(([k, lb]) => h("button", { type: "button", class: "chip" + (filt === k ? " on" : ""), onclick: () => { filt = k; limit = 30; drawLists(); } }, lb)));

    const mineRows = d.mine.filter((r) => (filt === "all" || (filt === "rev" ? r.revealed : !r.revealed)) && matchQ(r));
    const shown = mineRows.slice(0, limit);
    mineWrap.replaceChildren(
      shown.length ? h("div", { class: "list" }, shown.map((r) => h("div", { class: "item" },
        h("span", null, r.emoji),
        h("div", { class: "grow" }, h("div", { class: "t" }, r.title), h("div", { class: "s" }, r.revealed ? t("revealed") : t("not_revealed"))),
        iconBtn("edit", t("edit"), () => {
          const em2 = h("input", { type: "text", maxlength: 4, value: r.emoji || "💗", style: { "max-inline-size": "70px" } });
          const ti2 = h("input", { type: "text", maxlength: 120, value: r.title, required: true });
          const bo2 = h("textarea", { maxlength: 1500, style: { "min-block-size": "80px" } }); bo2.value = r.body || "";
          const es = sheet(t("edit"), h("form", { class: "stack", onsubmit: async (ev) => { ev.preventDefault();
            try { await api.put("/api/reasons/" + r.id, { emoji: em2.value, title: ti2.value, body: bo2.value }); es.close(); load(); } catch (x) { toast(errMsg(x.code, x.data), true); } } },
            em2, ti2, bo2, h("button", { class: "btn", type: "submit" }, t("save"))));
        }),
        iconBtn("trash", t("delete"), async () => { await api.del("/api/reasons/" + r.id); load(); })))) : empty(t("reasons_empty")),
      mineRows.length > shown.length ? h("div", { class: "center", style: { "margin-block-start": "12px" } },
        h("button", { type: "button", class: "btn ghost small", onclick: () => { limit += 40; drawLists(); } }, t("rs_show_more", { n: num(mineRows.length - shown.length) }))) : null);

    const recRows = d.received.filter(matchQ);
    recWrap.replaceChildren(recRows.length ? h("div", null,
      h("div", { class: "section-title" }, h("h3", null, t("reasons_received", { name: S.partner?.display_name || "" }))),
      h("div", { class: "list" }, recRows.map((r) => h("div", { class: "item" }, h("span", null, r.emoji), h("div", { class: "grow" }, h("div", { class: "t" }, r.title), r.body ? h("div", { class: "s" }, r.body) : null))))) : document.createComment(""));
  };

  const load = async () => {
    d = await api.get("/api/reasons");
    const em = h("input", { type: "text", maxlength: 4, value: "💗", style: { "max-inline-size": "70px" } });
    const ti = h("input", { type: "text", maxlength: 120, placeholder: t("reason_ph"), required: true });
    const bo = h("input", { type: "text", maxlength: 1500, placeholder: t("reason_more_ph") });
    box.replaceChildren(
      h("div", { class: "row", style: { gap: "14px", "margin-block-end": "10px" } }, jarSvg(), h("p", { class: "muted small grow" }, t("reasons_intro", { name: S.partner?.display_name || "" }))),
      h("form", { class: "row wrap", style: { margin: "14px 0" }, onsubmit: async (e) => { e.preventDefault(); await api.post("/api/reasons", { emoji: em.value, title: ti.value, body: bo.value }); load(); } }, em, h("div", { class: "grow" }, ti), h("button", { class: "btn small", type: "submit" }, icon("plus"), t("add"))),
      h("div", { class: "row" }, bo),
      progBar,
      d.mine.length + d.received.length > 6 ? h("div", { class: "stack", style: { gap: "8px", "margin-block": "12px" } }, searchIn, d.mine.length ? filterBar : null) : null,
      h("div", { class: "section-title" }, h("h3", null, t("reasons_mine", { n: num(d.mine.length) }))),
      mineWrap, recWrap);
    drawLists();
  };
  await load();
}
