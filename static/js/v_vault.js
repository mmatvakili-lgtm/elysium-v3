// گاوصندوق: رازهایی که فقط با جواب درست باز می‌شوند. درِ فولادیِ انیمیشنی، قفل‌گشایی با شماره‌گیر، لرزش در جواب غلط،
// و ویزارد سه‌مرحله‌ای برای ساختن راز با راهنمای «چطور جواب بگذارم؟» و پیش‌نمایشِ زنده‌ی نحوه‌ی تطبیق جواب.
import { h, icon, iconBtn, empty, sheet, toast, confirmBox, fmtDateTime, num } from "./ui.js";
import { t, errMsg } from "./i18n.js";
import { api } from "./api.js";
import { sfx, vibrate } from "./sfx.js";
import { burst } from "./fx.js";

const NS = "http://www.w3.org/2000/svg";
const svg = (tag, attrs, ...kids) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v); kids.forEach((c) => e.append(c)); return e; };
// همان نرمال‌سازیِ سرور (util.norm_answer): بی‌حساسیت به فاصله، اعراب، ی/ک عربی و اعداد فارسی
export const normAnswer = (s) => String(s || "").toLowerCase().replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/[ۀة]/g, "ه").replace(/[ً-ٰٟ‌‍\s]/g, "")
  .replace(/[۰-۹]/g, (c) => "۰۱۲۳۴۵۶۷۸۹".indexOf(c)).replace(/[٠-٩]/g, (c) => "٠١٢٣٤٥٦٧٨٩".indexOf(c)).replace(/[^\p{L}\p{N}_]/gu, "");
const EXAMPLES = ["vlt_ex1_q", "vlt_ex2_q", "vlt_ex3_q"];

/** درِ گاوصندوق (SVG) با شماره‌گیر؛ state: "closed" | "opening" | "open" | "wrong" */
function door(state = "closed", small = false) {
  const dial = svg("g", { class: "vlt-dial" }, svg("circle", { cx: 100, cy: 100, r: 34, class: "vlt-dial-ring" }),
    ...Array.from({ length: 12 }, (_, i) => svg("line", { x1: 100, y1: 70, x2: 100, y2: i % 3 === 0 ? 78 : 74, transform: `rotate(${i * 30} 100 100)`, class: "vlt-tick" })), svg("circle", { cx: 100, cy: 100, r: 8, class: "vlt-hub" }), svg("rect", { x: 97, y: 72, width: 6, height: 16, rx: 3, class: "vlt-pointer" }));
  const bolts = [[34, 34], [166, 34], [34, 166], [166, 166]].map(([x, y]) => svg("circle", { cx: x, cy: y, r: 5, class: "vlt-bolt" }));
  const s = svg("svg", { viewBox: "0 0 200 200", class: "vlt-door " + state + (small ? " small" : ""), role: "img", "aria-hidden": "true" },
    svg("rect", { x: 14, y: 14, width: 172, height: 172, rx: 22, class: "vlt-frame" }), svg("rect", { x: 26, y: 26, width: 148, height: 148, rx: 16, class: "vlt-plate" }),
    ...bolts, svg("circle", { cx: 100, cy: 100, r: 52, class: "vlt-glow" }), dial, svg("rect", { x: 150, y: 90, width: 14, height: 34, rx: 6, class: "vlt-handle" }));
  return s;
}

export async function render(el) {
  const list = h("div");
  const hero = h("section", { class: "panel glass reveal vlt-hero" }, door("closed"), h("div", { class: "vlt-hero-t" }, h("h2", null, t("nav_vault")), h("p", { class: "muted" }, t("vault_intro")),
    h("button", { class: "btn", onclick: () => editor(null) }, icon("plus"), t("vault_new"))));
  let all = [], filter = "all";
  const seg = h("div", { class: "seg", role: "tablist" });
  const FILTERS = { all: () => true, locked: (v) => !v.opened, opened: (v) => v.opened, mine: (v) => v.mine };
  const paint = () => {
    seg.replaceChildren(...Object.keys(FILTERS).map((k) => h("button", { role: "tab", type: "button", "aria-selected": String(filter === k), onclick: () => { filter = k; paint(); } }, t("vault_f_" + k))));
    const items = all.filter(FILTERS[filter]);
    list.replaceChildren(items.length ? h("div", { class: "vlt-grid" }, items.map(card)) : empty(t("vault_empty")));
  };
  const load = async () => {
    all = (await api.get("/api/vault")).items; paint();
  };
  const card = (v) => {
    const locked = !v.mine && !v.opened && v.locked_until;
    const status = v.mine ? t("vault_mine") + (v.opened ? " · " + t("opened") : "") : v.opened ? t("opened") : locked ? t("e_locked_until", { when: fmtDateTime(v.locked_until) }) : v.hint ? t("hint") + ": " + v.hint : t("vlt_locked");
    return h("div", { class: "panel glass vlt-card reveal" + (v.opened || v.mine ? " is-open" : "") }, door(v.opened || v.mine ? "open" : "closed", true),
      h("div", { class: "grow" }, h("div", { class: "t" }, v.question), h("div", { class: "s" }, status)),
      v.mine ? h("div", { class: "row" }, iconBtn("edit", t("edit"), () => editor(v)), iconBtn("trash", t("delete"), async () => { if (await confirmBox(t("delete_q"))) { await api.del("/api/vault/" + v.id); load(); } }))
        : h("button", { class: "btn small" + (v.opened ? " ghost" : ""), onclick: () => open(v) }, v.opened ? h("span", { "aria-hidden": "true" }, "🔑") : icon("lock"), v.opened ? t("view") : t("unlock")));
  };

  // ---------- باز کردن
  function open(v) {
    const ans = h("input", { type: "text", autocomplete: "off", autocapitalize: "none", placeholder: t("vlt_answer_ph") }), err = h("p", { class: "error", role: "alert" }), out = h("div");
    let d = door(v.opened ? "open" : "closed"); const stage = h("div", { class: "vlt-stage" }, d);
    const setDoor = (st) => { const n = door(st); d.replaceWith(n); d = n; };
    const reveal = (secret) => {
      const box = h("div", { class: "secret vlt-secret" }); out.replaceChildren(box);
      let i = 0; const txt = [...secret]; const tick = () => { box.textContent = txt.slice(0, i).join(""); if (i++ < txt.length) setTimeout(tick, Math.min(40, 1800 / txt.length)); }; tick();
    };
    const open_ = (secret, fresh) => {
      if (!fresh) { setDoor("open"); return reveal(secret); }
      setDoor("opening"); sfx.tick(); vibrate([30, 40, 30]);
      setTimeout(() => { setDoor("open"); sfx.success(); sfx.chime(); vibrate([60, 40, 100]); const r = stage.getBoundingClientRect(); burst(r.left + r.width / 2, r.top + r.height / 2, { n: 36, items: ["✦", "★", "✧", "💛"] }); reveal(secret); }, 1100);
    };
    const btn = h("button", { class: "btn", type: "submit" }, icon("lock"), t("unlock"));
    const body = h("form", { class: "stack vlt-open", onsubmit: async (e) => {
      e.preventDefault(); err.textContent = ""; btn.disabled = true;
      try { const r = await api.post(`/api/vault/${v.id}/open`, { answer: ans.value }); open_(r.secret, true); load(); }
      catch (x) {
        setDoor("wrong"); sfx.tick(); vibrate([80, 40, 80]); setTimeout(() => setDoor("closed"), 700); btn.disabled = false;
        err.textContent = x.code === "locked" ? t("e_locked_until", { when: fmtDateTime(x.data.locked_until) }) : x.code === "wrong_answer" ? t("e_wrong_answer", { n: num(x.data.attempts_left ?? 0) }) + (x.data.locked_until ? " " + t("e_locked_until", { when: fmtDateTime(x.data.locked_until) }) : "") : errMsg(x.code, x.data);
      }
    } }, stage, h("p", { class: "display vlt-q" }, v.question), v.hint ? h("p", { class: "muted small" }, t("hint") + ": " + v.hint) : null,
      h("div", { class: "field" }, ans), h("p", { class: "hint" }, t("vlt_match_hint")), err, h("div", { class: "actions" }, btn), out);
    sheet(null, body);
    if (v.opened) api.post(`/api/vault/${v.id}/open`, { answer: "x" }).then((r) => open_(r.secret, false)).catch(() => {});
  }

  // ---------- ساختن / ویرایش: ویزارد سه‌مرحله‌ای
  function editor(v) {
    let step = 0;
    const q = h("input", { type: "text", maxlength: 200, value: v?.question || "", placeholder: t("vlt_q_ph") }), a = h("input", { type: "text", autocomplete: "off", placeholder: v ? t("keep_answer") : t("vlt_a_ph") }),
      hint = h("input", { type: "text", maxlength: 200, value: v?.hint || "", placeholder: t("vlt_hint_ph") }), sec = h("textarea", { maxlength: 5000, placeholder: t("vlt_secret_ph"), style: { "min-block-size": "130px" } }); sec.value = v?.secret || "";
    const err = h("p", { class: "error", role: "alert" }), preview = h("div", { class: "vlt-preview" }), tips = h("ul", { class: "vlt-tips" });
    const dots = h("div", { class: "vlt-steps" }, [0, 1, 2].map((i) => h("span", null, num(i + 1), h("small", null, t("vlt_step_" + i)))));
    const ex = h("div", { class: "vlt-ex" }, h("small", null, t("vlt_examples")), EXAMPLES.map((eq) => h("button", { type: "button", class: "chip", onclick: () => { q.value = t(eq); upd(); } }, t(eq))));
    function upd() {
      const n = normAnswer(a.value); preview.replaceChildren();
      if (a.value.trim()) preview.append(h("div", null, h("small", null, t("vlt_pv_you")), h("code", null, a.value)), h("div", null, h("small", null, t("vlt_pv_match")), h("code", null, n || "—")));
      const low = (s) => normAnswer(s), bad = [];
      if (a.value.trim() && n.length < 3) bad.push(t("vlt_tip_short"));
      if (n && (low(q.value).includes(n) || low(hint.value).includes(n))) bad.push(t("vlt_tip_inq"));
      if (n && /^(\d{1,4}|1234|0000|یک|دو|سه|abc|test)$/i.test(n)) bad.push(t("vlt_tip_weak"));
      tips.replaceChildren(...[t("vlt_tip_good1"), t("vlt_tip_good2"), t("vlt_tip_good3")].map((x) => h("li", { class: "ok" }, icon("check"), x)), ...bad.map((x) => h("li", { class: "warn" }, "⚠️ " + x)));
    }
    [q, a, hint].forEach((i) => i.addEventListener("input", upd)); upd();
    const panes = [
      h("div", { class: "stack" }, h("p", { class: "muted small" }, t("vlt_s0")), h("div", { class: "field" }, h("label", null, t("question")), q), ex, h("div", { class: "field" }, h("label", null, t("hint")), hint)),
      h("div", { class: "stack" }, h("p", { class: "muted small" }, t("vlt_s1")), h("div", { class: "field" }, h("label", null, t("answer")), a), preview, tips, h("p", { class: "hint" }, t("vlt_tries"))),
      h("div", { class: "stack" }, h("p", { class: "muted small" }, t("vlt_s2")), h("div", { class: "field" }, h("label", null, t("secret")), sec), h("p", { class: "hint" }, t("vault_blurb"))),
    ];
    const back = h("button", { type: "button", class: "btn ghost", onclick: () => go(step - 1) }, t("back")), next = h("button", { type: "button", class: "btn", onclick: () => go(step + 1) }, t("next")),
      save = h("button", { type: "submit", class: "btn" }, icon("lock"), t("vlt_seal"));
    function go(n) {
      err.textContent = "";
      if (n > step) {
        if (step === 0 && !q.value.trim()) return void (err.textContent = errMsg("bad_vault"));
        if (step === 1 && !v && !normAnswer(a.value)) return void (err.textContent = errMsg("bad_vault"));
      }
      step = Math.max(0, Math.min(2, n)); panes.forEach((p, i) => { p.hidden = i !== step; });
      [...dots.children].forEach((d, i) => d.classList.toggle("on", i <= step)); back.hidden = step === 0; next.hidden = step === 2; save.hidden = step !== 2;
    }
    const s = sheet(v ? t("edit") : t("vault_new"), h("form", { class: "stack", onsubmit: async (e) => {
      e.preventDefault(); err.textContent = ""; save.disabled = true;
      try { const b = { question: q.value, answer: a.value, hint: hint.value, secret: sec.value }; v ? await api.put("/api/vault/" + v.id, b) : await api.post("/api/vault", b); s.close(); sfx.success?.(); load(); }
      catch (x) { err.textContent = errMsg(x.code); save.disabled = false; }
    } }, dots, ...panes, err, h("div", { class: "actions" }, back, next, save)));
    go(0);
  }
  el.replaceChildren(h("div", { class: "stack" }, hero, seg, list));
  await load();
}
