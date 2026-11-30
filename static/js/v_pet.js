// پت مشترک: انتخاب حیوان، غذا دادن و لباس. امتیازها از ماموریت‌ها می‌آید.
import { h, num, spinner, empty, toast } from "./ui.js";
import { t, errMsg } from "./i18n.js";
import { api, S } from "./api.js";
import { sfx, vibrate } from "./sfx.js";
import { burst } from "./fx.js";

const BODY = { dog: "🐶", cat: "🐱", rabbit: "🐰", bird: "🐦" };
const ACC = { bow: "🎀", hat: "🎩", crown: "👑", flower: "🌸", headphones: "🎧", glasses: "🕶️", scarf: "🧣", cape: "🧥" };
const FOOD_EMOJI = { daily: "🥣", treat: "🍪", feast: "🍖" };

export async function render(el) {
  el.replaceChildren(h("div", { class: "center" }, spinner()));
  let D, picked = "dog";
  const load = async (d) => {
    try { D = d || await api.get("/api/pet"); } catch (e) { el.replaceChildren(empty(errMsg(e.code, e.data) + " (" + (e.status ?? "?") + " · " + (e.code || "") + ")", h("button", { class: "btn", onclick: () => load() }, t("retry")))); return; }
    try { paint(); } catch (e) { console.error(e); el.replaceChildren(empty(errMsg("generic"))); }
  };
  const call = async (path, body, ev, fx) => {
    const r = ev?.currentTarget?.getBoundingClientRect();
    try { const d = await api.post(path, body); if (fx && r) { try { sfx.success?.(); vibrate(25); burst(r.left + r.width / 2, r.top + r.height / 2, { n: 18, items: fx }); } catch { /* جلوه‌ها نباید کار را خراب کنن */ } } load(d); } catch (x) { toast(errMsg(x.code, x.data), true); }
  };
  const balance = () => h("span", { class: "chip" }, "⭐ " + t("pet_balance", { n: num(D.balance) }));
  const stage = (kind, worn) => h("div", { class: "pet-stage", "aria-hidden": "true" }, h("div", { class: "pet-glow" }), h("span", { class: "pet-body" }, BODY[kind]), ...worn.map((w) => h("span", { class: "pet-acc " + w }, ACC[w])));

  function chooser() {
    const name = h("input", { class: "input", maxlength: 24, placeholder: t("pet_name_ph"), "aria-label": t("pet_name_ph") });
    const grid = h("div", { class: "pet-kinds", role: "radiogroup" }, D.kinds.map((k) => h("button", { type: "button", class: "pet-kind" + (picked === k ? " on" : ""), role: "radio", "aria-checked": String(picked === k), onclick: () => { picked = k; paintChooser(); } }, h("span", null, BODY[k]), h("small", null, t("pet_k_" + k)))));
    const paintChooser = () => grid.replaceChildren(...D.kinds.map((k) => h("button", { type: "button", class: "pet-kind" + (picked === k ? " on" : ""), role: "radio", "aria-checked": String(picked === k), onclick: () => { picked = k; paintChooser(); } }, h("span", null, BODY[k]), h("small", null, t("pet_k_" + k)))));
    return h("section", { class: "panel glass stack reveal" }, h("h2", null, t("pet_choose")), h("p", { class: "muted" }, t("pet_intro")), grid, name,
      h("button", { class: "btn", onclick: (e) => { if (!name.value.trim()) return toast(errMsg("bad_pet"), true); call("/api/pet", { kind: picked, name: name.value.trim() }, e, ["🐾", "💛", "✦"]); } }, t("pet_adopt")));
  }

  function paint() {
    if (!D.pet) { el.replaceChildren(h("div", { class: "stack" }, chooser())); return; }
    const p = D.pet, mood = p.fullness < 25 ? "hungry" : p.fullness < 70 ? "ok" : "happy";
    const nameEl = h("h2", { class: "pet-name" }, p.name);
    const hero = h("section", { class: "panel glass reveal pet-hero" }, stage(p.kind, p.worn), nameEl,
      h("p", { class: "pet-say" }, t("pet_say_" + mood, { name: S.partner?.display_name || "" })),
      h("div", { class: "pet-bar", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(p.fullness), "aria-label": t("pet_full") }, h("i", { style: { inlineSize: p.fullness + "%" } })),
      h("div", { class: "row wrap" }, h("small", { class: "muted" }, t("pet_full") + " " + num(p.fullness) + "٪"), balance()));
    const foods = h("section", { class: "panel glass stack reveal" }, h("h3", null, t("pet_feed")),
      h("div", { class: "pet-grid" }, D.foods.map((f) => {
        const free = f.cost === 0, off = free ? p.fed_today : D.balance < f.cost;
        return h("button", { class: "pet-card", disabled: off, onclick: (e) => call("/api/pet/feed", { food: f.id }, e, ["❤", FOOD_EMOJI[f.id], "✦"]) },
          h("span", { class: "em" }, FOOD_EMOJI[f.id]), h("b", null, t("pet_food_" + f.id)), h("small", null, free ? (p.fed_today ? t("pet_fed_today") : t("pet_free")) : t("pet_cost", { n: num(f.cost) })));
      })));
    const owned = new Set(p.owned), worn = new Set(p.worn);
    const shop = h("section", { class: "panel glass stack reveal" }, h("h3", null, t("pet_shop")), h("p", { class: "muted" }, t("pet_earn_hint")),
      h("div", { class: "pet-grid" }, D.items.map((it) => {
        const has = owned.has(it.id), on = worn.has(it.id);
        return h("button", { class: "pet-card" + (on ? " on" : ""), disabled: !has && D.balance < it.cost,
          onclick: (e) => has ? call("/api/pet/wear", { item: it.id, on: !on }, e) : call("/api/pet/buy", { item: it.id }, e, ["🎁", ACC[it.id], "✦"]) },
          h("span", { class: "em" }, ACC[it.id]), h("b", null, t("pet_item_" + it.id)), h("small", null, has ? t(on ? "pet_take_off" : "pet_wear") : t("pet_cost", { n: num(it.cost) })));
      })));
    const rename = h("button", { class: "btn ghost small", onclick: async () => { const n = prompt(t("pet_name_ph"), p.name); if (n && n.trim()) call("/api/pet", { name: n.trim() }); } }, t("pet_rename"));
    el.replaceChildren(h("div", { class: "stack" }, hero, foods, shop, h("div", { class: "row" }, rename)));
  }
  load();
}
