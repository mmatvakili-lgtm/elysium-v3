// پت مشترک پیشرفته: صحنه‌ی سه‌بعدی زنده، ۴ نیاز، اکشن‌ها، مینی‌بازی، رشد و سطح، کمد و اتاق، دفترچه‌ی مراقبت.
import { h, num, spinner, empty, toast, fmtDate } from "./ui.js";
import { t, errMsg } from "./i18n.js";
import { api, S } from "./api.js";
import { sfx, vibrate } from "./sfx.js";
import { burst } from "./fx.js";
import { createPetStage } from "./pet_render.js";

const KIND_EMOJI = {
  dog: "🐶",
  cat: "🐱",
  rabbit: "🐰",
  bird: "🐦",
  fox: "🦊",
  panda: "🐼",
};
const ACC_EMOJI = {
  bow: "🎀",
  hat: "🎩",
  crown: "👑",
  flower: "🌸",
  headphones: "🎧",
  glasses: "🕶️",
  scarf: "🧣",
  cape: "🧥",
  room_cozy: "🛋️",
  room_garden: "🌿",
  room_beach: "🏖️",
  room_space: "🌌",
};
const FOOD_EMOJI = {
  daily: "🥣",
  snack: "🍓",
  treat: "🍪",
  feast: "🍖",
  cake: "🎂",
};

export async function render(el) {
  el.replaceChildren(h("div", { class: "center" }, spinner()));
  let D,
    picked = "dog",
    tab = "care",
    stageCtrl = null;

  const stopStage = () => {
    stageCtrl?.stop?.();
    stageCtrl = null;
  };

  const load = async (d, anim) => {
    try {
      D = d || (await api.get("/api/pet"));
    } catch (e) {
      el.replaceChildren(
        empty(
          errMsg(e.code, e.data),
          h("button", { class: "btn", onclick: () => load() }, t("retry")),
        ),
      );
      return;
    }
    paint(anim);
  };

  const call = async (path, body, ev, fx, anim) => {
    const r = ev?.currentTarget?.getBoundingClientRect?.();
    try {
      const prevLvl = D?.pet?.level || 1;
      const d = await api.post(path, body);
      if (fx && r) {
        try {
          sfx.success?.();
          vibrate(25);
          burst(r.left + r.width / 2, r.top + r.height / 2, {
            n: 18,
            items: fx,
          });
        } catch {
          /* ignore */
        }
      }
      const lvlUp = d.pet && d.pet.level > prevLvl;
      load(d, lvlUp ? "levelup" : anim);
    } catch (x) {
      toast(errMsg(x.code, x.data), true);
    }
  };

  const statBar = (label, val, cls) =>
    h(
      "div",
      { class: "pet-vstat" },
      h(
        "div",
        { class: "pet-vtop" },
        h("span", null, label),
        h("b", null, num(val) + "٪"),
      ),
      h(
        "div",
        { class: "pet-bar " + cls },
        h("i", { style: { inlineSize: val + "%" } }),
      ),
    );

  function chooser() {
    stopStage();
    const preview = h("div", { class: "pet-canvas-wrap sm" });
    const name = h("input", {
      class: "input",
      maxlength: 24,
      placeholder: t("pet_name_ph"),
      "aria-label": t("pet_name_ph"),
    });
    const grid = h("div", { class: "pet-kinds" });
    const drawKinds = () =>
      grid.replaceChildren(
        ...D.kinds.map((k) =>
          h(
            "button",
            {
              type: "button",
              class: "pet-kind" + (picked === k ? " on" : ""),
              onclick: () => {
                picked = k;
                drawKinds();
                stageCtrl?.update({ kind: k });
                stageCtrl?.trigger("poke");
              },
            },
            h("span", null, KIND_EMOJI[k]),
            h("small", null, t("pet_k_" + k)),
          ),
        ),
      );
    drawKinds();
    setTimeout(() => {
      stageCtrl = createPetStage(preview, {
        kind: picked,
        stage: "baby",
        mood: "happy",
        worn: ["room_cozy"],
      });
    }, 0);
    return h(
      "section",
      { class: "panel glass stack reveal" },
      h("h2", null, t("pet_choose")),
      h("p", { class: "muted" }, t("pet_intro")),
      preview,
      grid,
      name,
      h(
        "button",
        {
          class: "btn",
          onclick: (e) => {
            if (!name.value.trim()) return toast(errMsg("bad_pet"), true);
            call(
              "/api/pet",
              { kind: picked, name: name.value.trim() },
              e,
              ["🐾", "💛", "✦"],
              "levelup",
            );
          },
        },
        t("pet_adopt"),
      ),
    );
  }

  function paint(anim) {
    if (!D.pet) {
      el.replaceChildren(h("div", { class: "stack" }, chooser()));
      return;
    }
    const p = D.pet;
    const xpPct = Math.min(
      100,
      Math.round((p.xp_cur / Math.max(1, p.xp_need)) * 100),
    );

    let stageBox = el.querySelector(".pet-canvas-wrap");
    if (!stageBox || !stageCtrl) {
      stopStage();
      stageBox = h("div", { class: "pet-canvas-wrap" });
      stageCtrl = createPetStage(stageBox, p, (kind) => {
        if (kind === "pet" && !p.sleeping && p.cooldowns.pet === 0) {
          call("/api/pet/act", { action: "pet" }, null, null, "pet");
        }
      });
    } else {
      stageCtrl.update(p);
    }
    if (anim) stageCtrl.trigger(anim);

    const head = h(
      "div",
      { class: "pet-head" },
      h(
        "div",
        null,
        h(
          "h2",
          { class: "pet-name" },
          p.name,
          " ",
          h(
            "span",
            { class: "chip pet-lvl" },
            t("pet_lvl", { n: num(p.level) }) + " · " + t("pet_st_" + p.stage),
          ),
        ),
        h(
          "p",
          { class: "pet-say" },
          t("pet_say_" + p.mood, { name: S.partner?.display_name || "" }),
        ),
      ),
      h(
        "span",
        { class: "chip" },
        "⭐ " + t("pet_balance", { n: num(D.balance) }),
      ),
    );

    const xpRow = h(
      "div",
      { class: "pet-xp" },
      h("small", { class: "muted" }, `XP ${num(p.xp_cur)} / ${num(p.xp_need)}`),
      h(
        "div",
        { class: "pet-bar xp" },
        h("i", { style: { inlineSize: xpPct + "%" } }),
      ),
    );

    const vitals = h(
      "div",
      { class: "pet-vitals" },
      statBar("🍖 " + t("pet_full"), p.fullness, "v-full"),
      statBar("💛 " + t("pet_happy"), p.happiness, "v-happy"),
      statBar("⚡ " + t("pet_energy"), p.energy, "v-energy"),
      statBar("🫧 " + t("pet_hygiene"), p.hygiene, "v-hyg"),
    );

    const actBtn = (id, em, cd) =>
      h(
        "button",
        {
          class: "pet-act" + (id === "sleep" && p.sleeping ? " on" : ""),
          disabled: id !== "sleep" && (p.sleeping || cd > 0),
          onclick: (e) =>
            call(
              "/api/pet/act",
              { action: id },
              e,
              [em, "✦"],
              id === "sleep" ? null : id,
            ),
        },
        h("span", { class: "em" }, em),
        h(
          "b",
          null,
          t("pet_act_" + (id === "sleep" && p.sleeping ? "wake" : id)),
        ),
        cd > 0 ? h("small", null, num(Math.ceil(cd / 60)) + "m") : null,
      );

    const gameBtn = h(
      "button",
      {
        class: "pet-act",
        disabled: p.sleeping || p.cooldowns.game > 0 || p.energy < 10,
        onclick: () => {
          toast(t("pet_game_hint"));
          stageCtrl?.startGame(async (score) => {
            try {
              const res = await api.post("/api/pet/game", { score });
              toast(
                t("pet_game_done", {
                  n: num(res.game_score),
                  xp: num(res.game_xp),
                }),
              );
              load(res, "levelup");
            } catch (x) {
              toast(errMsg(x.code, x.data), true);
            }
          });
        },
      },
      h("span", { class: "em" }, "⭐"),
      h("b", null, t("pet_act_game")),
      p.cooldowns.game > 0
        ? h("small", null, num(Math.ceil(p.cooldowns.game / 60)) + "m")
        : null,
    );

    const actions = h(
      "div",
      { class: "pet-actions" },
      actBtn("pet", "🤗", p.cooldowns.pet),
      actBtn("play", "⚽", p.cooldowns.play),
      actBtn("bath", "🛁", p.cooldowns.bath),
      gameBtn,
      actBtn("sleep", p.sleeping ? "☀️" : "🌙", 0),
    );

    const hero = h(
      "section",
      { class: "panel glass stack pet-hero" },
      head,
      stageBox,
      h("small", { class: "muted center" }, t("pet_touch_hint")),
      xpRow,
      vitals,
      actions,
    );

    const tabs = h(
      "div",
      { class: "seg" },
      ["care", "shop", "diary"].map((k) =>
        h(
          "button",
          {
            type: "button",
            "aria-selected": String(tab === k),
            onclick: () => {
              tab = k;
              paint();
            },
          },
          t("pet_tab_" + k),
        ),
      ),
    );

    let bodySec;
    if (tab === "care") {
      bodySec = h(
        "section",
        { class: "panel glass stack" },
        h("h3", null, t("pet_feed")),
        h(
          "div",
          { class: "pet-grid" },
          D.foods.map((f) => {
            const free = f.cost === 0,
              off = free ? p.fed_today : D.balance < f.cost;
            return h(
              "button",
              {
                class: "pet-card",
                disabled: off,
                onclick: (e) =>
                  call(
                    "/api/pet/feed",
                    { food: f.id },
                    e,
                    ["❤", FOOD_EMOJI[f.id], "✦"],
                    "eat",
                  ),
              },
              h("span", { class: "em" }, FOOD_EMOJI[f.id]),
              h("b", null, t("pet_food_" + f.id)),
              h(
                "small",
                null,
                free
                  ? p.fed_today
                    ? t("pet_fed_today")
                    : t("pet_free")
                  : t("pet_cost", { n: num(f.cost) }),
              ),
            );
          }),
        ),
      );
    } else if (tab === "shop") {
      const owned = new Set(p.owned),
        worn = new Set(p.worn);
      const gear = D.items.filter((i) => i.slot !== "room");
      const rooms = D.items.filter((i) => i.slot === "room");
      const mkCard = (it) => {
        const has = owned.has(it.id);
        const hasRoom = p.worn.some((w) => w.startsWith("room_"));
        const on =
          it.id === "room_cozy"
            ? !hasRoom || worn.has("room_cozy")
            : worn.has(it.id);
        return h(
          "button",
          {
            class: "pet-card" + (on ? " on" : ""),
            disabled: !has && D.balance < it.cost,
            onclick: (e) =>
              has
                ? call(
                    "/api/pet/wear",
                    { item: it.id, on: it.slot === "room" ? true : !on },
                    e,
                  )
                : call("/api/pet/buy", { item: it.id }, e, [
                    "🎁",
                    ACC_EMOJI[it.id],
                    "✦",
                  ]),
          },
          h("span", { class: "em" }, ACC_EMOJI[it.id]),
          h("b", null, t("pet_item_" + it.id)),
          h(
            "small",
            null,
            has
              ? on
                ? t("pet_take_off")
                : t("pet_wear")
              : t("pet_cost", { n: num(it.cost) }),
          ),
        );
      };
      bodySec = h(
        "div",
        { class: "stack" },
        h(
          "section",
          { class: "panel glass stack" },
          h("h3", null, t("pet_shop")),
          h("p", { class: "muted small" }, t("pet_earn_hint")),
          h("div", { class: "pet-grid" }, gear.map(mkCard)),
        ),
        h(
          "section",
          { class: "panel glass stack" },
          h("h3", null, t("pet_rooms")),
          h("div", { class: "pet-grid" }, rooms.map(mkCard)),
        ),
      );
    } else {
      bodySec = h(
        "section",
        { class: "panel glass stack" },
        h("h3", null, t("pet_tab_diary")),
        p.logs.length
          ? h(
              "div",
              { class: "list" },
              p.logs.map((lg) =>
                h(
                  "div",
                  { class: "item pet-log" },
                  h(
                    "span",
                    { class: "grow" },
                    h("b", null, lg.who),
                    " · ",
                    t("pet_log_" + lg.action),
                  ),
                  h("small", { class: "muted" }, fmtDate(lg.at)),
                ),
              ),
            )
          : h("p", { class: "muted" }, t("pet_no_logs")),
      );
    }

    const foot = h(
      "div",
      { class: "row wrap" },
      h(
        "button",
        {
          class: "btn ghost small",
          onclick: () => {
            const n = prompt(t("pet_name_ph"), p.name);
            if (n && n.trim()) call("/api/pet", { name: n.trim() });
          },
        },
        t("pet_rename"),
      ),
      h(
        "button",
        {
          class: "btn ghost small",
          onclick: () => {
            const idx = (D.kinds.indexOf(p.kind) + 1) % D.kinds.length;
            call("/api/pet", { kind: D.kinds[idx] }, null, null, "poke");
          },
        },
        t("pet_switch_kind"),
      ),
    );

    el.replaceChildren(h("div", { class: "stack" }, hero, tabs, bodySec, foot));
  }

  load();
  return () => stopStage();
}
