// «چقدر منو می‌شناسی؟»: یکی به سؤال‌های درباره‌ی خودش جواب می‌دهد، دیگری حدس می‌زند؛ نتیجه برای جواب‌دهنده نمایش داده می‌شود.
import { h, icon, iconBtn, empty, toast, confirmBox, num, sheet } from "./ui.js";
import { t, errMsg } from "./i18n.js";
import { api, S } from "./api.js";
import { burst } from "./fx.js";

const LETTERS = ["A", "B", "C", "D"];
const CAT_EM = {"food": "🍽️", "taste": "🎨", "daily": "☀️", "love": "💞", "social": "🎉", "dreams": "✨", "fun": "🎲", "values": "🧭"};

export async function render(el) {
  let D = null, tab = "play", draft = null, customOpts = ["", ""];
  const tabs = h("div", { class: "seg kn-tabs", role: "tablist" });
  const hero = h("section", { class: "panel glass reveal kn-hero" });
  const body = h("div", { class: "stack kn-body", style: { "margin-block-start": "14px" } });
  el.replaceChildren(h("div", { class: "stack" }, hero, tabs, body));

  const partnerName = () => S.partner?.display_name || "—";
  const nameOf = (uid) => (uid === S.user.id ? S.user.display_name : partnerName());

  async function load() {
    try { D = await api.get("/api/know"); } catch (e) { body.replaceChildren(empty(errMsg(e.code, e.data))); return; }
    if (!draft || draft.id !== D.open) draft = null;
    paintHero(); paintTabs(); paint();
  }

  function paintHero() {
    const avg = D.avg == null ? "—" : num(D.avg) + "٪";
    hero.replaceChildren(h("div", { class: "kn-hero-t" },
      h("div", { class: "kn-orb", "aria-hidden": "true" }, h("span", null, "🧩")),
      h("div", null, h("h2", null, t("know_title")), h("p", { class: "muted" }, t("know_intro")))),
      h("div", { class: "kn-stats" },
        h("div", { class: "kn-stat" }, h("b", null, avg), h("span", null, t("know_avg"))),
        h("div", { class: "kn-stat" }, h("b", null, num(D.rounds.filter((r) => r.status === "done").length)), h("span", null, t("know_rounds"))),
        h("div", { class: "kn-stat" }, h("b", null, num(D.custom.length + D.pool_size)), h("span", null, t("know_bank")))));
  }

  function paintTabs() {
    const items = [["play", t("know_tab_play")], ["custom", t("know_tab_custom")], ["history", t("know_tab_history")]];
    tabs.replaceChildren(...items.map(([k, label]) => h("button", { role: "tab", "aria-selected": String(tab === k), onclick: () => { tab = k; paint(); paintTabs(); } }, label)));
  }

  function paint() {
    body.replaceChildren(tab === "play" ? playView() : tab === "custom" ? customView() : historyView());
  }

  // ---------- بازی
  function playView() {
    if (!D.partner) return h("div", { class: "panel glass kn-card" }, empty(t("know_no_partner")));
    const open = D.rounds.find((r) => r.id === D.open);
    if (!open) {
      return h("div", { class: "panel glass kn-card kn-start" },
        h("div", { class: "kn-big" }, "🧩"),
        h("p", { class: "muted" }, t("know_start_hint", { n: D.round_len })),
        h("button", { class: "btn lg", onclick: startRound }, icon("sparkle"), t("know_start")));
    }
    if (open.mine_role === "subject" && open.status === "answer") return answerForm(open);
    if (open.mine_role === "guesser" && open.status === "guess") return guessForm(open);
    const who = partnerName();
    return h("div", { class: "panel glass kn-card kn-wait" },
      h("div", { class: "kn-pulse", "aria-hidden": "true" }),
      h("h3", null, open.mine_role === "subject" ? t("know_wait_guess", { name: who }) : t("know_wait_answer", { name: who })),
      h("p", { class: "muted small" }, t("know_wait_hint")),
      open.mine_role === "subject" ? h("button", { class: "btn ghost small", onclick: () => removeRound(open.id) }, icon("trash"), t("know_delete")) : null);
  }

  async function startRound() {
    try { const r = await api.post("/api/know/rounds", {}); D.open = r.round.id; tab = "play"; await load(); }
    catch (e) { toast(errMsg(e.code, e.data), true); }
  }

  async function removeRound(id) {
    if (!(await confirmBox(t("know_delete_q")))) return;
    try { await api.del("/api/know/rounds/" + id); await load(); } catch (e) { toast(errMsg(e.code, e.data), true); }
  }

  function questionCards(r, picks, onPick, locked = false) {
    return r.questions.map((q, qi) => h("article", { class: "kn-q" + (picks[qi] != null ? " done" : "") },
      h("div", { class: "kn-q-n" }, num(qi + 1)),
      q.c ? h("span", { class: "tag" }, (CAT_EM[q.c] || "") + " " + t("know_cat_" + q.c)) : null,
      h("h4", null, q.t[S.user.lang] || q.t.fa),
      h("div", { class: "kn-opts" }, q.o[S.user.lang]?.map((o, oi) => h("button", {
        type: "button", class: "kn-opt", "aria-pressed": String(picks[qi] === oi), disabled: locked || null,
        onclick: (e) => { onPick(qi, oi); const b = e.currentTarget.parentElement; b.querySelectorAll(".kn-opt").forEach((x) => x.setAttribute("aria-pressed", String(x === e.currentTarget))); e.currentTarget.closest(".kn-q")?.classList.add("done"); },
      }, h("span", { class: "kn-letter" }, LETTERS[oi] || oi + 1), h("span", null, o))) || [])));
  }

  function answerForm(r) {
    const picks = Array(r.questions.length).fill(null);
    const progress = h("div", { class: "kn-bar" }, h("i", { style: { inlineSize: "0%" } })), count = h("span", { class: "muted small" });
    const submit = h("button", { class: "btn", disabled: true, onclick: async () => {
      submit.disabled = true;
      try { await api.post(`/api/know/rounds/${r.id}/answer`, { answers: picks }); toast(t("saved")); await load(); }
      catch (e) { toast(errMsg(e.code, e.data), true); submit.disabled = false; } } }, icon("check"), t("know_submit"));
    const update = () => {
      const n = picks.filter((x) => x != null).length;
      count.textContent = t("know_progress", { n, total: r.questions.length });
      progress.firstChild.style.inlineSize = (n / r.questions.length) * 100 + "%";
      submit.disabled = n !== r.questions.length;
    };
    const cards = questionCards(r, picks, (qi, oi) => { picks[qi] = oi; update(); });
    update();
    return h("div", { class: "stack" },
      h("section", { class: "panel glass kn-card" }, h("div", { class: "kn-head" }, h("div", null, h("h3", null, t("know_answer_title")), h("p", { class: "muted small" }, t("know_answer_sub"))), count), progress),
      h("div", { class: "kn-grid" }, cards),
      h("div", { class: "kn-submit" }, submit));
  }

  function guessForm(r) {
    const picks = Array(r.questions.length).fill(null);
    const progress = h("div", { class: "kn-bar" }, h("i", { style: { inlineSize: "0%" } })), count = h("span", { class: "muted small" });
    const submit = h("button", { class: "btn", disabled: true, onclick: async () => {
      submit.disabled = true;
      try {
        const res = await api.post(`/api/know/rounds/${r.id}/guess`, { guesses: picks });
        burst(innerWidth / 2, innerHeight / 3, { n: 26 });
        D.open = null; await load(); tab = "history"; paint(); paintTabs();
        toast(t("know_score", { score: res.round.score, total: res.round.total }));
      } catch (e) { toast(errMsg(e.code, e.data), true); submit.disabled = false; } } }, icon("check"), t("know_submit"));
    const update = () => {
      const n = picks.filter((x) => x != null).length;
      count.textContent = t("know_progress", { n, total: r.questions.length });
      progress.firstChild.style.inlineSize = (n / r.questions.length) * 100 + "%";
      submit.disabled = n !== r.questions.length;
    };
    const cards = questionCards(r, picks, (qi, oi) => { picks[qi] = oi; update(); });
    update();
    return h("div", { class: "stack" },
      h("section", { class: "panel glass kn-card" }, h("div", { class: "kn-head" }, h("div", null, h("h3", null, t("know_guess_title")), h("p", { class: "muted small" }, t("know_guess_sub", { name: partnerName() }))), count), progress),
      h("div", { class: "kn-grid" }, cards),
      h("div", { class: "kn-submit" }, submit));
  }

  // ---------- سؤال‌های سفارشی
  function customView() {
    const text = h("input", { type: "text", maxlength: 200, placeholder: t("know_custom_text_ph"), "aria-label": t("know_custom_title") });
    const optsBox = h("div", { class: "kn-optin" });
    const drawOpts = () => optsBox.replaceChildren(...customOpts.map((v, i) => h("div", { class: "row" },
      h("input", { type: "text", maxlength: 80, value: v, placeholder: t("know_custom_opt_ph", { n: i + 1 }), "aria-label": t("know_custom_opt_ph", { n: i + 1 }), oninput: (e) => { customOpts[i] = e.target.value; } }),
      customOpts.length > 2 ? iconBtn("x", t("know_opt_remove"), () => { customOpts.splice(i, 1); drawOpts(); }) : null)));
    drawOpts();
    const add = async (e) => {
      e.preventDefault();
      try { await api.post("/api/know/custom", { text: text.value, options: customOpts.map((x) => x.trim()).filter(Boolean) }); text.value = ""; customOpts = ["", ""]; drawOpts(); await load(); tab = "custom"; paint(); }
      catch (x) { toast(errMsg(x.code, x.data), true); }
    };
    const list = D.custom.length ? h("div", { class: "kn-grid" }, D.custom.map((c) => h("article", { class: "kn-q" },
      h("span", { class: "tag" }, c.mine ? t("know_custom_mine") : t("know_custom_theirs")),
      h("h4", null, c.text),
      h("div", { class: "kn-opts" }, c.options.map((o, i) => h("span", { class: "kn-opt static" }, h("span", { class: "kn-letter" }, LETTERS[i] || i + 1), h("span", null, o)))),
      c.mine ? h("button", { class: "btn ghost small", onclick: () => {
        const tx = h("input", { type: "text", maxlength: 200, value: c.text });
        const ins = c.options.map((o, i) => h("input", { type: "text", maxlength: 80, value: o, placeholder: t("know_custom_opt_ph", { n: i + 1 }) }));
        const es = sheet(t("edit"), h("form", { class: "stack", onsubmit: async (ev) => { ev.preventDefault();
          try { await api.put("/api/know/custom/" + c.id, { text: tx.value, options: ins.map((x) => x.value.trim()).filter(Boolean) }); es.close(); await load(); tab = "custom"; paint(); } catch (x) { toast(errMsg(x.code, x.data), true); } } },
          tx, ...ins, h("button", { class: "btn", type: "submit" }, t("save"))));
      } }, icon("edit"), t("edit")) : null,
      c.mine ? h("button", { class: "btn ghost small", onclick: async () => { if (await confirmBox(t("know_custom_delete_q"))) { await api.del("/api/know/custom/" + c.id); await load(); tab = "custom"; paint(); } } }, icon("trash"), t("delete")) : null)))
      : empty(t("know_custom_none"));
    return h("div", { class: "stack" },
      h("section", { class: "panel glass kn-card" }, h("h3", null, t("know_custom_title")), h("p", { class: "muted small" }, t("know_custom_hint")),
        h("form", { class: "stack", onsubmit: add }, text, optsBox,
          h("div", { class: "row wrap" }, customOpts.length < 4 ? h("button", { type: "button", class: "btn ghost small", onclick: () => { customOpts.push(""); drawOpts(); } }, icon("plus"), t("know_opt_add")) : null,
            h("button", { class: "btn", type: "submit" }, icon("plus"), t("know_custom_add"))))),
      list);
  }

  // ---------- تاریخچه
  function historyView() {
    const done = D.rounds.filter((r) => r.status === "done");
    if (!done.length) return h("div", { class: "panel glass kn-card" }, empty(t("know_history_empty")));
    const cats = Object.entries(D.cats || {}).sort((a, b) => b[1].pct - a[1].pct);
    const insight = cats.length ? h("section", { class: "panel glass kn-card" }, h("h3", null, t("know_cat_title")),
      h("p", { class: "muted small" }, t("know_bank_progress", { n: D.asked, total: D.pool_size })),
      cats.map(([c, v]) => h("div", { class: "kn-cat" }, h("span", null, (CAT_EM[c] || "") + " " + t("know_cat_" + c)), h("div", { class: "kn-bar" }, h("i", { style: { inlineSize: v.pct + "%" } })), h("b", null, num(v.pct) + "٪")))) : null;
    return h("div", { class: "stack" }, insight, done.map((r) => {
      const pct = Math.round((r.score / r.total) * 100);
      const subj = r.mine_role === "subject";
      const ansLabel = subj ? t("know_ans_me") : t("know_ans_them", { name: nameOf(r.subject_id) });
      const gessLabel = subj ? t("know_guess_of", { name: partnerName() }) : t("know_guess_me");
      return h("article", { class: "panel glass kn-card kn-hist" },
        h("div", { class: "kn-head" },
          h("div", { class: "kn-ring", style: { "--p": pct } }, h("b", null, pct + "٪")),
          h("div", { class: "grow" }, h("h3", null, t("know_done_title")), h("p", { class: "muted small" }, t("know_score", { score: r.score, total: r.total }))),
          subj ? iconBtn("trash", t("know_delete"), () => removeRound(r.id)) : null),
        h("div", { class: "kn-rev" }, r.questions.map((q, i) => {
          const a = r.answers?.[i], g = r.guesses?.[i], ok = a === g;
          return h("div", { class: "kn-rev-row " + (ok ? "ok" : "bad") },
            h("b", null, q.t[S.user.lang] || q.t.fa),
            h("div", { class: "kn-rev-pick" }, h("span", null, ansLabel + ": ", h("u", null, q.o[S.user.lang]?.[a] ?? "—")), h("span", null, gessLabel + ": ", h("u", null, q.o[S.user.lang]?.[g] ?? "—")),
              h("em", null, ok ? t("know_correct") : t("know_wrong"))));
        })));
    }));
  }

  await load();
}
