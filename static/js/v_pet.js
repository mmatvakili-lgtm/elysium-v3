// پت مشترک پیشرفته: صحنه‌ی سه‌بعدی زنده، ۴ نیاز، شارژ زنده در خواب، توتوریال ۵مرحله‌ای، حمام/توپ/ستاره‌چینی.
import { h, num, spinner, empty, toast, fmtDate, sheet } from "./ui.js";
import { t, errMsg } from "./i18n.js";
import { api, S } from "./api.js";
import { sfx, vibrate } from "./sfx.js";
import { burst } from "./fx.js";
import { createPetStage } from "./pet_render.js";
import { itemIconEl } from "./pet_icons.js";

const KIND_EMOJI = { dog: "🐶", cat: "🐱", rabbit: "🐰", bird: "🐦", fox: "🦊", panda: "🐼" };
const ACC_EMOJI = {
  bow: "🎀", hat: "🎩", crown: "👑", flower: "🌸", headphones: "🎧", glasses: "🕶️", scarf: "🧣", cape: "🦸", cap: "🧢",
  bowtie: "👔", halo: "😇", wizard: "🧙", tshirt: "👕", hoodie: "🧥", dress: "👗", sweater: "🧶", overalls: "👖",
  room_cozy: "🛋️", room_garden: "🌿", room_beach: "🏖️", room_space: "🌌", room_winter: "❄️", room_library: "📚",
};
const MISSION_EMOJI = { feed: "🍖", play: "⚽", care: "🤗", duo: "💞", stars: "⭐" };
const NEW_FOODS_EM = { sandwich: "🥪", pizza: "🍕", burger: "🍔", fries: "🍟", icecream: "🍦", donut: "🍩" };
const STAGE_FOOD_EMOJI = {
  baby:   { daily: "🍼", snack: "🍌", treat: "🥗", feast: "🥣", cake: "🎂", ...NEW_FOODS_EM },
  young:  { daily: "🥣", snack: "🍓", treat: "🍪", feast: "🍗", cake: "🧁", ...NEW_FOODS_EM },
  grown:  { daily: "🥣", snack: "🍓", treat: "🍪", feast: "🍖", cake: "🎂", ...NEW_FOODS_EM },
  legend: { daily: "🥣", snack: "🍓", treat: "🍪", feast: "🍖", cake: "🎂", ...NEW_FOODS_EM },
};
const FOOD_EMOJI = { daily: "🥣", snack: "🍓", treat: "🍪", feast: "🍖", cake: "🎂", ...NEW_FOODS_EM };
const TUT_ICONS = ["🐾", "🌱", "🫧", "🌙", "⭐"];

const TRAITS = ["playful", "shy", "energetic", "sleepy"];
// شخصیت ثابت هر پت (از اسم و نوعش ساخته می‌شود؛ نیازی به ذخیره‌ی جدید نیست)
const traitOf = (p) => { let x = 7; for (const ch of (p.name || "") + p.kind) x = (x * 31 + ch.charCodeAt(0)) >>> 0; return TRAITS[x % TRAITS.length]; };
const TRAIT_EMOJI = { playful: "😜", shy: "🙈", energetic: "⚡", sleepy: "😴" };
const REACT_ACTS = new Set(["feed", "pet", "play", "bath", "game", "claim"]);
const seasonNow = () => { const m = new Date().getMonth(); return m === 11 || m < 2 ? "winter" : m < 5 ? "spring" : m < 8 ? "summer" : "autumn"; };
const SPORT_IDS = ["ball", "pen", "jump", "memo", "fish"], SPORT_EM = { ball: "🏀", pen: "⚽", jump: "🏃", memo: "🧠", fish: "🎣" };
const COUPON_EM = { dinner: "🍽️", movie: "🎬", massage: "💆", hug: "🤗", dishes: "🧽", breakfast: "🥞", walk: "🚶", surprise: "🎁", custom: "✍️" };
const fxOn = () => { try { return localStorage.getItem("elysium_pet_fx") !== "0"; } catch { return true; } };
const ambOn = () => { try { return localStorage.getItem("elysium_pet_amb") === "1"; } catch { return false; } };
const ambModeFor = (p) => {
  const rk = (p.worn || []).find((w) => w.startsWith("room_")) || "room_cozy";
  if (["rain", "drizzle", "storm"].includes(skyKind()) && rk !== "room_space") return "rain";
  if (rk === "room_winter") return "fire";
  if (rk === "room_beach") return "beach";
  if (rk === "room_space") return "space";
  return "cozy";
};
const PATH_EMOJI = { sun: "☀️", moon: "🌙", leaf: "🍃", star: "✨" };
const DECOR_EMOJI = {
  plant: "🪴", rug: "🟫", frame: "🖼️", lamp: "🏮", toybox: "🧸", aquarium: "🐠", beanbag: "🛋️", g_basket: "🧺", g_flowers: "🌷", g_bench: "🪑", g_bird: "🐦", g_blanket: "🟥",
  b_umbrella: "⛱️", b_boat: "⛵", b_castle: "🏰", b_ball: "🏐", b_towel: "🏖️", b_bucket: "🪣", s_rocket: "🚀", s_ufo: "🛸", s_sat: "🛰️", s_planet: "🪐", s_comet: "☄️", s_moon: "🌕", s_earth: "🌍", s_flag: "🚩",
  w_rug: "🟥", w_tree: "🎄", w_wreath: "💐", w_stock: "🧦", w_chair: "🛋️", w_lamp: "🏮", w_frame: "🖼️", l_rug: "🟩", l_globe: "🌍", l_chair: "🛋️", l_plant: "🪴", l_frame: "🖼️", l_lamp: "🏮", l_scope: "🔭",
};
const SWATCH = { rose: "#ff7aa8", blue: "#4da3ff", green: "#52c47a", purple: "#9a7cff", gold: "#f0b84f", red: "#e8564a", teal: "#35c2c2", orange: "#ff9442", black: "#4a4d5a", white: "#fafafa" };
const floatPref = () => { try { return localStorage.getItem("elysium_pet_float") !== "0"; } catch { return true; } };
const skyKind = () => S.sky?.me?.weather?.kind || "clear";   // آب‌وهوای واقعی شهر (همان داده‌ی آیینه‌ی آسمان)

export async function render(el) {
  document.body.classList.add("on-pet");
  el.replaceChildren(h("div", { class: "center" }, spinner()));
  let D, picked = "dog", tab = "care", shopRoom = "", editing = false, prevSick = null, pathAsked = "", stageCtrl = null, sleepTimer = 0, fetchedAt = Date.now(), pollTimer = 0, seenLog = null, lastSig = "", welcomed = false;
  let preview = null, partnerHereGreeted = false, duoTimer = 0, lastStrokeSent = 0;
  const stageState = (p) => {
    let worn = [...(p.worn || [])];
    let decor = [...(p.decor.placed || [])];
    if (preview?.kind === "item") {
      const slot = preview.slot;
      worn = worn.filter((w) => D.items.find((i) => i.id === w)?.slot !== slot);
      worn.push(preview.id);
    } else if (preview?.kind === "decor") {
      const hasRoom = worn.some((w) => w.startsWith("room_"));
      if (preview.room && (!hasRoom || !worn.includes(preview.room))) {
        worn = worn.filter((w) => !w.startsWith("room_"));
        worn.push(preview.room);
      }
      if (!decor.some((x) => x.id === preview.id)) {
        const yDef = preview.zone === "floor" || preview.zone === "free" ? 0.86 : preview.zone === "wall" ? 0.28 : 0.3;
        decor.push({ id: preview.id, x: 0.25, y: yDef, zone: preview.zone, room: preview.room, color: "default", flip: false });
      }
    }
    return { ...p, lvl: p.level, worn, decor, weather: skyKind(), trait: traitOf(p), colors: p.colors.sel, float: floatPref(), wall: p.wall, aura: p.path.aura, sick: p.sick, season: seasonNow(), world: p.world, headWorn: worn.some((w) => D.items.find((i) => i.id === w)?.slot === "head") };
  };
  const markSeen = () => { try { localStorage.setItem("elysium_pet_seen", String(Date.now())); } catch {} };
  const sigOf = (d) => { const p = d.pet; return p ? JSON.stringify([p.logs[0]?.id, p.fullness, p.happiness, p.energy, p.hygiene, p.sleeping, p.level, p.missions.map((m) => m.done + "" + m.claimed), p.duel?.open?.score, p.duel?.last?.as, p.coupons?.map((c) => c.id + c.status).join(), p.stars_today, p.weekly?.days, p.weekly?.claimed, d.balance]) : ""; };

  const stopAll = () => { markSeen(); sfx.roomAmbient?.(null); stageCtrl?.stop?.(); stageCtrl = null; clearInterval(sleepTimer); sleepTimer = 0; clearInterval(pollTimer); pollTimer = 0; clearInterval(duoTimer); duoTimer = 0; };

  // هر ۲۰ ثانیه چک می‌کند شریک کاری برای پت کرده یا نه و پت واکنش نشان می‌دهد
  const poll = async () => {
    if (document.hidden || !D?.pet || stageCtrl?.busy?.()) return;
    try {
      const d = await api.get("/api/pet");
      const lg = d.pet?.logs?.[0];
      if (lg && seenLog != null && lg.id > seenLog && !lg.mine && REACT_ACTS.has(lg.action)) stageCtrl?.react(lg.action, lg.who, lg.detail);
      if (lg) seenLog = lg.id;
      if (sigOf(d) !== lastSig) { D = d; fetchedAt = Date.now(); paint(); }
    } catch {}
  };

  function openTutorial() {
    let step = 0;
    const box = h("div", { class: "stack pet-tut" });
    const s = sheet(t("pet_tut_title"), box);
    const draw = () => {
      const dots = h("div", { class: "dots", style: { "justify-content": "center" } },
        TUT_ICONS.map((_, i) => h("i", { class: i === step ? "on" : "" })));
      box.replaceChildren(
        h("div", { class: "pet-tut-ico" }, TUT_ICONS[step]),
        h("h3", { class: "center" }, t("pet_tut_t_" + step)),
        h("p", { class: "muted center", style: { "line-height": "2" } }, t("pet_tut_b_" + step)),
        dots,
        h("div", { class: "actions spread" },
          step > 0 ? h("button", { type: "button", class: "btn ghost small", onclick: () => { step--; draw(); } }, t("back")) : h("span"),
          step < TUT_ICONS.length - 1
            ? h("button", { type: "button", class: "btn small", onclick: () => { step++; draw(); } }, t("next"))
            : h("button", { type: "button", class: "btn small", onclick: () => { try { localStorage.setItem("elysium_pet_tut", "1"); } catch {} s.close(); } }, t("pet_tut_done"))));
    };
    draw();
  }

  function openHeartbeat() {
    let holding = false, hbTimer = 0, syncedNow = false;
    const pName = S.partner?.display_name || "";
    const statusEl = h("p", { class: "muted center hb-status" }, t("pet_hb_hint", { name: pName }));
    const pad = h("button", { type: "button", class: "hb-pad", "aria-label": t("pet_hb_title") },
      h("span", { class: "hb-ring r1" }), h("span", { class: "hb-ring r2" }), h("span", { class: "hb-ico" }, "💓"));
    const sendBeat = async (clear = false) => {
      try {
        const r = await api.post("/api/pet/presence", { mode: holding ? "beat" : "idle", clear });
        const wasSync = syncedNow;
        syncedNow = !!r.synced;
        pad.classList.toggle("synced", syncedNow);
        if (syncedNow) {
          statusEl.textContent = t("pet_hb_sync", { name: pName });
          try { vibrate([60, 120, 60, 380]); if (!wasSync) sfx.chime?.(); else sfx.pop?.(); } catch {}
          const rect = pad.getBoundingClientRect();
          try { burst(rect.left + rect.width / 2, rect.top + rect.height / 2, { n: 10, items: ["💓", "✨", "💛"] }); } catch {}
        } else if (holding) {
          statusEl.textContent = t("pet_hb_wait", { name: pName });
          try { vibrate(25); } catch {}
        } else if (r.partner_touch?.mode === "beat") {
          statusEl.textContent = t("pet_hb_partner_wait", { name: pName });
        } else {
          statusEl.textContent = t("pet_hb_hint", { name: pName });
        }
      } catch {}
    };
    const startHold = (e) => { e.preventDefault(); if (holding) return; holding = true; pad.classList.add("holding"); sendBeat(); };
    const stopHold = () => { if (!holding) return; holding = false; syncedNow = false; pad.classList.remove("holding", "synced"); sendBeat(true); };
    pad.addEventListener("pointerdown", startHold);
    pad.addEventListener("pointerup", stopHold);
    pad.addEventListener("pointercancel", stopHold);
    pad.addEventListener("pointerleave", stopHold);
    hbTimer = setInterval(() => { if (!document.hidden) sendBeat(); }, 1350);
    sendBeat();
    sheet(t("pet_hb_title"), h("div", { class: "stack hb-stage" }, pad, statusEl), {
      onclose: () => { clearInterval(hbTimer); if (holding) api.post("/api/pet/presence", { mode: "idle", clear: true }).catch(() => {}); },
    });
  }

  function openPath() {
    if (!D?.pet?.path?.open) return;
    const s = sheet(t("pet_path_title"), h("div", { class: "stack" }, h("p", { class: "muted" }, t("pet_path_intro")),
      h("div", { class: "pet-grid" }, ["sun", "moon", "leaf", "star"].map((k) => h("button", { type: "button", class: "pet-card", onclick: async () => {
        try { const d = await api.post("/api/pet/path", { choice: k }); s.close(); try { sfx.success?.(); vibrate(25); } catch {} toast(t("pet_path_done", { name: t("pet_path_" + k) })); load(d, "levelup"); }
        catch (x) { toast(errMsg(x.code, x.data), true); }
      } }, h("span", { class: "em" }, PATH_EMOJI[k]), h("b", null, t("pet_path_" + k)), h("small", null, t("pet_path_" + k + "_d")))))));
  }

  const load = async (d, anim) => {
    try { D = d || await api.get("/api/pet"); fetchedAt = Date.now(); }
    catch (e) { el.replaceChildren(empty(errMsg(e.code, e.data), h("button", { class: "btn", onclick: () => load() }, t("retry")))); return; }
    if (D.pet) { seenLog = D.pet.logs[0]?.id ?? 0; lastSig = sigOf(D); if (!pollTimer) pollTimer = setInterval(poll, 20000); }
    paint(anim);
    if (D.pet && !localStorage.getItem("elysium_pet_tut")) {
      try { localStorage.setItem("elysium_pet_tut", "1"); } catch {}
      setTimeout(openTutorial, 450);
    }
  };

  const call = async (path, body, ev, fx, anim) => {
    const r = ev?.currentTarget?.getBoundingClientRect?.();
    try {
      const prevLvl = D?.pet?.level || 1;
      const d = await api.post(path, body);
      if (fx && r) { try { sfx.success?.(); vibrate(25); burst(r.left + r.width / 2, r.top + r.height / 2, { n: 18, items: fx }); } catch {} }
      const lvlUp = d.pet && d.pet.level > prevLvl;
      load(d, lvlUp ? "levelup" : anim);
      return true;
    } catch (x) { toast(errMsg(x.code, x.data), true); if (x.code === "pet_no_points") api.get("/api/pet").then((d) => load(d)).catch(() => {}); }
  };

  const gameIntro = (game, go) => {          // راهنمای کوتاه، فقط بار اول هر بازی
    let seen = false; try { seen = !!localStorage.getItem("elysium_pet_gi_" + game); } catch {}
    if (seen) { go(); return; }
    const done = () => { try { localStorage.setItem("elysium_pet_gi_" + game, "1"); } catch {} s.close(); go(); };
    const s = sheet(t("pet_gi_title"), h("div", { class: "stack" },
      h("div", { style: { "white-space": "pre-line", "line-height": "2.1" } }, t("pet_gi_" + game)),
      h("div", { class: "actions" }, h("button", { type: "button", class: "btn", onclick: done }, t("pet_gi_go")))));
  };

  const sport = async (game, score, duel) => {
    try {
      const d = await api.post("/api/pet/sport", { game, score, ...(duel ? { duel } : {}) });
      const r = d.sport, stars = "⭐".repeat(r.stars) + "☆".repeat(3 - r.stars);
      try { sfx.success?.(); vibrate(25); } catch {}
      toast(r.rewarded ? t("pet_sport_done", { stars, n: num(r.score), pts: num(r.pts), xp: num(r.xp) }) : t("pet_sport_norew", { n: num(r.score) }));
      if (r.record) setTimeout(() => toast(t("pet_sport_record")), 1800);
      const dr = d.duel_result;
      if (dr?.started) setTimeout(() => toast(t("pet_duel_sent")), 900);
      if (dr?.done) setTimeout(() => toast(t(dr.win ? "pet_duel_win" : dr.draw ? "pet_duel_draw" : "pet_duel_lose", { pts: num(dr.pts) })), 900);
      load(d, "levelup");
    } catch (x) { toast(errMsg(x.code, x.data), true); }
  };

  // رنگ‌ها: رنگ پیش‌فرض رایگان؛ هر رنگ دیگر جدا خریده می‌شود و بعد انتخاب
  function openColors(item, label, colors, cost) {
    const p = D.pet, owned = new Set(p.colors.owned[item] || []), sel = p.colors.sel[item] || "default";
    const s = sheet(t("pet_col_title", { name: label }), h("div", { class: "stack" }, h("p", { class: "muted small" }, t("pet_col_hint")),
      h("div", { class: "pet-sw-grid" }, ["default", ...colors].map((cl) => {
        const have = cl === "default" || owned.has(cl);
        return h("button", { type: "button", class: "pet-sw" + (sel === cl ? " on" : "") + (!have && D.balance < cost ? " dim" : ""),
          onclick: async () => { if (await call("/api/pet/color", { item, color: cl, action: have ? "set" : "buy" }, null, ["🎨", "✦"])) { s.close(); openColors(item, label, colors, cost); } } },
          h("i", { style: { background: cl === "default" ? "linear-gradient(135deg,#e5e7eb 50%,#9ca3af 50%)" : SWATCH[cl] } }),
          h("b", null, t("pet_col_" + cl)), h("small", null, have ? (sel === cl ? t("pet_col_used") : "") : t("pet_col_buy", { n: num(cost) })));
      }))));
  }

  const statBar = (label, val, cls, extra = "") => {
    const numEl = h("b", null, num(val) + "٪");
    const fillEl = h("i", { style: { "inline-size": val + "%" } });
    const node = h("div", { class: "pet-vstat" },
      h("div", { class: "pet-vtop" }, h("span", null, label), numEl),
      h("div", { class: "pet-bar " + cls + (extra ? " " + extra : "") }, fillEl));
    node._set = (v) => { numEl.textContent = num(v) + "٪"; fillEl.style.inlineSize = v + "%"; };
    return node;
  };

  function chooser() {
    stopAll();
    const preview = h("div", { class: "pet-canvas-wrap sm" });
    const name = h("input", { class: "input", maxlength: 24, placeholder: t("pet_name_ph"), "aria-label": t("pet_name_ph") });
    const grid = h("div", { class: "pet-kinds" });
    const drawKinds = () => grid.replaceChildren(...D.kinds.map((k) =>
      h("button", {
        type: "button", class: "pet-kind" + (picked === k ? " on" : ""),
        onclick: () => { picked = k; drawKinds(); stageCtrl?.update({ kind: k }); stageCtrl?.trigger("poke"); },
      }, h("span", null, KIND_EMOJI[k]), h("small", null, t("pet_k_" + k)))));
    drawKinds();
    setTimeout(() => { stageCtrl = createPetStage(preview, { kind: picked, stage: "baby", mood: "happy", worn: [] }); }, 0);
    return h("section", { class: "panel glass stack reveal" },
      h("h2", null, t("pet_choose")), h("p", { class: "muted" }, t("pet_intro")),
      preview, grid, name,
      h("button", {
        class: "btn",
        onclick: (e) => {
          if (!name.value.trim()) return toast(errMsg("bad_pet"), true);
          call("/api/pet", { kind: picked, name: name.value.trim() }, e, ["🐾", "💛", "✦"], "levelup");
        },
      }, t("pet_adopt")));
  }

  function paint(anim) {
    clearInterval(sleepTimer); sleepTimer = 0;
    if (!D.pet) { el.replaceChildren(h("div", { class: "stack" }, chooser())); return; }
    const p = D.pet;
    const xpPct = Math.min(100, Math.round((p.xp_cur / Math.max(1, p.xp_need)) * 100));

    let stageBox = el.querySelector(".pet-canvas-wrap");
    if (!stageBox || !stageCtrl) {
      stageCtrl?.stop?.();
      stageBox = h("div", { class: "pet-canvas-wrap" });
      stageCtrl = createPetStage(stageBox, stageState(p), (kind, meta) => {
        if (kind === "pet" && !p.sleeping && p.cooldowns.pet === 0) { sfx.petVoice?.("purr", p.kind); call("/api/pet/act", { action: "pet" }, null, null, "pet"); }
        else if (kind === "stroke" && D?.pet?.partner_here && Date.now() - lastStrokeSent > 1100) { lastStrokeSent = Date.now(); api.post("/api/pet/presence", { mode: "pet", x: meta?.x ?? 0.5, y: meta?.y ?? 0.5 }).catch(() => {}); }
        else if (kind?.startsWith?.("idle:")) { if (fxOn()) sfx.petVoice?.(kind.slice(5), p.kind); }
        else if (kind?.startsWith?.("sport:")) { if (fxOn()) { sfx.sport?.(kind.slice(6)); vibrate(kind === "sport:goal" ? [30, 40, 30] : kind === "sport:save" ? 40 : 15); } }
        else if (kind === "tap") sfx.pop?.();
      });
    } else {
      stageCtrl.update(stageState(p));
    }
    if (!welcomed) {                                    // دلتنگی: بعد از چند ساعت غیبت پت ذوق می‌کند
      welcomed = true;
      let seen = 0; try { seen = +localStorage.getItem("elysium_pet_seen") || 0; } catch {}
      if (seen && Date.now() - seen > 6 * 3600000) setTimeout(() => stageCtrl?.react("welcome"), 1000);
      markSeen();
    }
    if (anim) stageCtrl.trigger(anim);
    stageCtrl.setEdit(editing, (id, x, y) => call("/api/pet/decor", { id, action: "place", x, y }), (id) => call("/api/pet/decor", { id, action: "flip" }));
    if (prevSick && !p.sick) { setTimeout(() => stageCtrl?.say(t("pet_cured"), 3000), 500); try { sfx.success?.(); } catch {} }
    prevSick = p.sick;
    if (p.partner_here && !partnerHereGreeted) { partnerHereGreeted = true; stageCtrl?.say?.(t("pet_partner_here", { name: S.partner?.display_name || "" }), 2600); }
    if (p.partner_here && !duoTimer) {
      duoTimer = setInterval(async () => {
        if (document.hidden || stageCtrl?.busy?.()) return;
        try {
          const r = await api.post("/api/pet/presence", { mode: "idle" });
          if (r.partner_touch?.mode === "pet") stageCtrl?.partnerTouch?.(r.partner_touch.x, r.partner_touch.y);
        } catch {}
      }, 2200);
    } else if (!p.partner_here && duoTimer) { clearInterval(duoTimer); duoTimer = 0; }
    if (ambOn()) sfx.roomAmbient?.(ambModeFor(p)); else sfx.roomAmbient?.(null);
    if (p.path.open && pathAsked !== p.stage) { pathAsked = p.stage; setTimeout(openPath, 900); }

    const head = h("div", { class: "pet-head" },
      h("div", null,
        h("h2", { class: "pet-name" }, p.name, " ", h("span", { class: "chip pet-lvl" }, t("pet_lvl", { n: num(p.level) }) + " · " + t("pet_st_" + p.stage)), " ", h("span", { class: "chip" }, TRAIT_EMOJI[traitOf(p)] + " " + t("pet_trait_" + traitOf(p)))),
        h("p", { class: "pet-say" }, t("pet_say_" + p.mood, { name: S.partner?.display_name || "" }))),
      h("div", { class: "pet-toolbar" },
        h("button", { type: "button", class: "chip pet-tut-btn", onclick: openTutorial }, "❓ " + t("pet_tut_btn")),
        h("button", { type: "button", class: "chip pet-tut-btn" + (p.partner_here ? " pet-hb-live" : ""), onclick: openHeartbeat }, "💓 " + t("pet_hb_btn")),
        p.partner_here ? h("span", { class: "chip pet-here-chip" }, "💞 " + t("pet_partner_here", { name: S.partner?.display_name || "" })) : null,
        p.sick ? h("span", { class: "chip warn" }, "🤒 " + t("pet_sick")) : null,
        p.path.open ? h("button", { type: "button", class: "chip pet-tut-btn", onclick: openPath }, "🌱 " + t("pet_path_btn")) : null,
        h("button", { type: "button", class: "chip pet-tut-btn" + (ambOn() ? " on" : ""), "aria-label": t("pet_amb"), onclick: () => { const nxt = !ambOn(); try { localStorage.setItem("elysium_pet_amb", nxt ? "1" : "0"); } catch {} sfx.roomAmbient?.(nxt ? ambModeFor(p) : null); paint(); } }, ambOn() ? "🎧" : "🎵"),
        h("button", { type: "button", class: "chip pet-tut-btn", "aria-label": t("pet_fx"), onclick: () => { try { localStorage.setItem("elysium_pet_fx", fxOn() ? "0" : "1"); } catch {} paint(); } }, fxOn() ? "🔊" : "🔇"),
        h("button", { type: "button", class: "chip pet-tut-btn", onclick: () => { editing = !editing; stageCtrl?.setEdit(editing, (id, x, y) => call("/api/pet/decor", { id, action: "place", x, y }), (id) => call("/api/pet/decor", { id, action: "flip" })); if (editing) toast(t("pet_decor_hint")); paint(); } }, editing ? "✅ " + t("pet_decor_done") : "🛠 " + t("pet_decor_edit")),
        h("span", { class: "chip" }, "⭐ " + t("pet_balance", { n: num(D.balance) }))));

    const bonusChip = p.care_mul > 1
      ? h("span", { class: "chip pet-bonus ok" }, t("pet_bonus_on"))
      : p.care_mul < 1 ? h("span", { class: "chip pet-bonus warn" }, t("pet_bonus_low")) : null;

    const xpRow = h("div", { class: "pet-xp" },
      h("div", { class: "row spread" }, h("small", { class: "muted" }, `XP ${num(p.xp_cur)} / ${num(p.xp_need)}`), bonusChip),
      h("div", { class: "pet-bar xp" }, h("i", { style: { "inline-size": xpPct + "%" } })));

    const energyStat = statBar("⚡ " + t("pet_energy"), p.energy, "v-energy", p.sleeping ? "charging" : "");
    const vitals = h("div", { class: "pet-vitals" },
      statBar("🍖 " + t("pet_full"), p.fullness, "v-full"),
      statBar("💛 " + t("pet_happy"), p.happiness, "v-happy"),
      energyStat,
      statBar("🫧 " + t("pet_hygiene"), p.hygiene, "v-hyg"));

    let sleepBanner = null;
    if (p.sleeping) {
      sleepBanner = h("div", { class: "pet-sleep-bar" });
      const rate = p.sleep_rate || 20;
      const updateSleep = () => {
        const hrs = (Date.now() - fetchedAt) / 3600000;
        const curE = Math.min(100, (p.energy_exact ?? p.energy) + hrs * rate);
        const minsLeft = Math.max(0, Math.ceil(((100 - curE) / rate) * 60));
        energyStat._set(Math.round(curE));
        sleepBanner.textContent = t("pet_sleep_charging", { rate: num(rate), mins: num(minsLeft) });
        if (curE >= 100) load();
      };
      updateSleep();
      sleepTimer = setInterval(updateSleep, 4000);
    }

    const lockReason = (id, cd) => {
      if (id !== "sleep" && p.sleeping) return t("e_pet_sleeping");
      if (id === "bath" && p.hygiene > 70) return t("e_pet_already_clean");
      if (id === "cook" && p.fullness >= 95) return t("e_pet_already_full");
      if ((id === "play" && p.energy < 8) || (id === "seek" && p.energy < 8) || (SPORT_IDS.includes(id) && p.energy < 8) || (id === "game" && p.energy < 12)) return t("e_pet_tired");
      if (cd > 0) return t("e_pet_cooldown", { seconds: num(cd) });
      return "";
    };

    const startSport = (game, duel) => {
      const reason = lockReason(game === "ball" ? "play" : "pen", 0);
      if (reason) { toast(reason, true); return; }
      gameIntro(game, () => {
        stageBox.scrollIntoView?.({ behavior: "smooth", block: "center" });
        toast(t(game === "ball" ? "pet_play_hint" : "pet_" + game + "_hint"));
        const fn = { ball: "startBall", pen: "startPen", jump: "startJump", memo: "startMemo", fish: "startFish" }[game];
        stageCtrl?.[fn]?.((r) => sport(game, r.score, duel));
      });
    };

    const actBtn = (id, em, cd, desc) => {
      const reason = lockReason(id, cd);
      return h("button", {
        class: "pet-act" + (desc ? " tile" : "") + (id === "sleep" && p.sleeping ? " on" : "") + (reason ? " is-locked" : ""),
        onclick: (e) => {
          if (reason) { toast(reason, true); return; }
          if (id === "bath") {
            toast(t("pet_bath_hint"));
            stageCtrl?.startBath(() => call("/api/pet/act", { action: "bath" }, null, ["🫧", "✨"], "bath"));
            return;
          }
          if (id === "play") {
            startSport("ball");
            return;
          }
          if (SPORT_IDS.includes(id)) {
            startSport(id);
            return;
          }
          if (id === "seek") {
            gameIntro("seek", () => { toast(t("pet_seek_hint")); stageCtrl?.startSeek((n) => call("/api/pet/act", { action: "seek" }, null, ["🙈", "💛"], "play").then((ok) => ok && toast(t("pet_seek_done", { n: num(n) })))); });
            return;
          }
          if (id === "cook") {
            gameIntro("cook", () => { toast(t("pet_cook_hint")); stageCtrl?.startCook((ok) => {
              if (!ok) { toast(t("pet_cook_fail"), true); return; }
              call("/api/pet/act", { action: "cook" }, null, ["🍲", "💛"], "eat").then((ok) => ok && toast(t("pet_cook_done")));
            }); });
            return;
          }
          if (id === "pet" && fxOn()) sfx.petVoice?.("purr", p.kind);
          if (id === "sleep") {
            stageCtrl?.exitModes?.();
          }
          call("/api/pet/act", { action: id }, e, [em, "✦"], id === "sleep" ? null : id);
        },
      }, h("span", { class: "em" }, em), h("span", { class: "tx" }, h("b", null, t("pet_act_" + (id === "sleep" && p.sleeping ? "wake" : id))),
        desc ? h("small", null, t("pet_fd_" + id)) : null, cd > 0 ? h("small", null, num(cd) + "s") : null));
    };

    const gReason = lockReason("game", p.cooldowns.game);
    const gameBtn = h("button", {
      class: "pet-act tile" + (gReason ? " is-locked" : ""),
      onclick: () => {
        if (gReason) { toast(gReason, true); return; }
        gameIntro("game", () => { toast(t("pet_game_hint"));
        stageCtrl?.startGame(async (score) => {
          try {
            const res = await api.post("/api/pet/game", { score });
            toast(t("pet_game_done", { n: num(res.game_score), xp: num(res.game_xp) }));
            load(res, "levelup");
          } catch (x) { toast(errMsg(x.code, x.data), true); }
        }); });
      },
    }, h("span", { class: "em" }, "⭐"), h("span", { class: "tx" }, h("b", null, t("pet_act_game")), h("small", null, t("pet_fd_game")),
      p.cooldowns.game > 0 ? h("small", null, num(p.cooldowns.game) + "s") : null));

    const actions = h("div", { class: "pet-actions three" },
      actBtn("pet", "🤗", p.cooldowns.pet),
      actBtn("bath", "🛁", p.cooldowns.bath),
      actBtn("sleep", p.sleeping ? "☀️" : "🌙", 0));

    const funSec = h("section", { class: "panel stack" }, h("h3", null, "🎮 " + t("pet_fun")), h("p", { class: "muted small" }, t("pet_fun_hint")),
      h("div", { class: "pet-fun" }, actBtn("play", "🏀", p.cooldowns.play, 1), actBtn("pen", "⚽", 0, 1), actBtn("jump", "🏃", 0, 1), actBtn("fish", "🎣", 0, 1),
        actBtn("memo", "🧠", 0, 1), gameBtn, actBtn("seek", "🙈", 0, 1), actBtn("cook", "🍲", 0, 1)));
    const previewBar = preview ? h("div", { class: "pet-prev-bar" },
      h("span", null, "👁️ " + t("pet_preview_on")),
      h("button", { type: "button", class: "btn ghost small", onclick: () => { preview = null; paint(); } }, t("close"))) : null;
    const floatBtn = (p.worn || []).includes("room_space")
      ? h("button", { type: "button", class: "pet-float-btn", onclick: () => { try { localStorage.setItem("elysium_pet_float", floatPref() ? "0" : "1"); } catch {} stageCtrl?.update({ float: floatPref() }); paint(); } }, floatPref() ? t("pet_float_off") : t("pet_float_on"))
      : null;
    const stageShell = h("div", { class: "pet-stage-shell" }, stageBox, floatBtn);
    const w = p.world || {};
    const wChips = [];
    if (w.unread_letters > 0) wChips.push(h("a", { href: "#/letters", class: "pet-world-chip accent" }, "💌 " + t("pet_w_letters", { n: num(w.unread_letters) })));
    if (w.pigeon_flying) wChips.push(h("a", { href: "#/pigeon", class: "pet-world-chip" }, "🕊️ " + t("pet_w_pigeon")));
    if (w.partner_low_mood) wChips.push(h("a", { href: "#/feelings/echo", class: "pet-world-chip warm" }, "🫂 " + t("pet_w_care", { name: S.partner?.display_name || "" })));
    if (w.next_event) wChips.push(h("a", { href: "#/timeline/upcoming", class: "pet-world-chip" }, (w.next_event.emoji || "📅") + " " + t("pet_w_event", { n: num(w.next_event.days), title: w.next_event.title })));
    if (!w.unread_letters && w.reason_waiting) wChips.push(h("a", { href: "#/keepsakes/reasons", class: "pet-world-chip" }, "✨ " + t("pet_w_reason")));
    const worldStrip = wChips.length ? h("div", { class: "pet-world-strip" }, ...wChips) : null;
    const hero = h("section", { class: "panel glass stack pet-hero" }, head, stageShell, worldStrip, previewBar,
      sleepBanner, h("small", { class: "muted center" }, t("pet_touch_hint")), xpRow, vitals, actions);

    const tabs = h("div", { class: "seg" }, ["care", "fun", "arena", "shop", "diary"].map((k) =>
      h("button", { type: "button", "aria-selected": String(tab === k), onclick: () => { tab = k; paint(); } }, t("pet_tab_" + k))));

    let bodySec;
    if (tab === "fun") {
      bodySec = funSec;
    } else if (tab === "care") {
      const fMap = STAGE_FOOD_EMOJI[p.stage] || FOOD_EMOJI;
      const lblKey = (fid) => (p.stage === "baby" ? "pet_bfood_" : "pet_food_") + fid;
      const claim = async (m, ev) => {
        try {
          const res = await api.post("/api/pet/mission", { id: m.id });
          try { sfx.success?.(); vibrate(25); } catch {}
          toast(t("pet_m_got", { pts: num(res.mission_pts), xp: num(res.mission_xp) }));
          load(res, "levelup");
        } catch (x) { toast(errMsg(x.code, x.data), true); }
      };
      const missionsSec = h("section", { class: "panel glass stack" },
        h("h3", null, t("pet_missions")),
        h("div", { class: "list" }, p.missions.map((m) =>
          h("div", { class: "item pet-mission" + (m.done ? " done" : "") },
            h("span", { class: "grow" }, h("b", null, MISSION_EMOJI[m.id] + " " + t("pet_m_" + m.id, { n: num(p.stars_target) })),
              h("small", { class: "muted", style: { display: "block" } }, `${num(m.pts)}⭐ + ${num(m.xp)} XP`),
              m.id === "duo" && !m.done ? h("small", { class: "muted", style: { display: "block" } }, t("pet_carers", { n: num(p.carers_today) })) : null,
              m.id === "stars" && !m.done ? h("small", { class: "muted", style: { display: "block" } }, t("pet_stars_prog", { n: num(p.stars_today), t: num(p.stars_target) })) : null),
            m.claimed
              ? h("span", { class: "chip ok" }, t("pet_m_claimed"))
              : h("button", { type: "button", class: "btn small", disabled: !m.done, onclick: (e) => claim(m, e) }, t("pet_m_claim"))))));
      const w = p.weekly;
      const claimWeek = async () => {
        try {
          const res = await api.post("/api/pet/mission", { id: "week" });
          try { sfx.success?.(); vibrate(25); } catch {}
          toast(t("pet_week_got", { pts: num(res.mission_pts), xp: num(res.mission_xp) }));
          load(res, "levelup");
        } catch (x) { toast(errMsg(x.code, x.data), true); }
      };
      const weeklySec = h("section", { class: "panel glass stack" },
        h("div", { class: "row spread" }, h("h3", null, t("pet_weekly")), h("small", { class: "muted" }, `${num(w.pts)}⭐ + ${num(w.xp)} XP`)),
        h("div", { class: "pet-bar xp" }, h("i", { style: { "inline-size": Math.min(100, Math.round(w.days / w.need * 100)) + "%" } })),
        h("div", { class: "row spread" }, h("small", { class: "muted" }, t("pet_weekly_d", { n: num(w.days), t: num(w.need) })),
          w.claimed ? h("span", { class: "chip ok" }, t("pet_m_claimed"))
            : h("button", { type: "button", class: "btn small", disabled: !w.done, onclick: claimWeek }, t("pet_m_claim"))));
      const foodCard = (f) => {
        const lockedStage = p.stage === "baby" && f.min_stage !== "baby";
        const free = f.cost === 0, off = lockedStage || (free ? p.fed_today : D.balance < f.cost);
        const key = (p.stage === "baby" && f.min_stage === "baby" ? "pet_bfood_" : "pet_food_") + f.id;
        return h("button", {
          class: "pet-card" + ((p.fullness >= 95 && !off) || lockedStage ? " is-locked" : ""),
          disabled: !lockedStage && off,
          onclick: (e) => {
            if (lockedStage) { toast(t("e_pet_food_locked"), true); return; }
            if (p.fullness >= 95) { toast(t("e_pet_already_full"), true); return; }
            call("/api/pet/feed", { food: f.id }, e, ["❤", fMap[f.id], "✦"], "eat:" + f.id);
          },
        }, h("span", { class: "em" }, fMap[f.id]),
          h("b", null, t(key)),
          h("small", null, lockedStage ? "🔒 " + t("pet_food_unlock_young") : free ? (p.fed_today ? t("pet_fed_today") : t("pet_free")) : t("pet_cost", { n: num(f.cost) })));
      };
      const mains = D.foods.filter((f) => f.cat === "main");
      const desserts = D.foods.filter((f) => f.cat !== "main");
      bodySec = h("div", { class: "stack" }, missionsSec, weeklySec,
        h("section", { class: "panel glass stack" },
          h("h3", null, p.stage === "baby" ? t("pet_feed_baby") : t("pet_feed")),
          h("small", { class: "muted" }, "🍽️ " + t("pet_food_cat_main")),
          h("div", { class: "pet-grid" }, mains.map(foodCard)),
          h("small", { class: "muted", style: { "margin-block-start": "6px" } }, "🍨 " + t("pet_food_cat_dessert")),
          h("div", { class: "pet-grid" }, desserts.map(foodCard))));
    } else if (tab === "arena") {
      const du = p.duel, gEm = (g) => SPORT_EM[g] || "🎮";
      const duelBody = du.open
        ? (du.open.mine
          ? h("p", { class: "muted" }, t("pet_duel_mine", { n: num(du.open.score), who: S.partner?.display_name || "" }))
          : h("div", { class: "stack" }, h("b", null, t("pet_duel_theirs", { who: du.open.who, g: gEm(du.open.game), n: num(du.open.score) })),
              h("button", { type: "button", class: "btn", onclick: () => startSport(du.open.game, "reply") }, t("pet_duel_accept") + " " + gEm(du.open.game))))
        : h("div", { class: "stack" }, h("p", { class: "muted" }, t("pet_duel_none")),
            h("div", { class: "row wrap" }, SPORT_IDS.map((g) => h("button", { type: "button", class: "btn small", onclick: () => startSport(g, "start") }, t("pet_rec_" + g)))));
      const wins = Object.entries(du.wins || {});
      const duelSec = h("section", { class: "panel glass stack" }, h("h3", null, t("pet_duel")), duelBody,
        du.last ? h("small", { class: "muted" }, gEm(du.last.game) + " " + t("pet_duel_last", { a: du.last.a, as: num(du.last.as), bs: num(du.last.bs), b: du.last.b })) : null,
        wins.length ? h("small", { class: "muted" }, t("pet_duel_wins") + ": " + wins.map(([n, c]) => `${n} ${num(c)}`).join(" · ")) : null);

      const bd = p.board;
      const crownClaim = async (c) => {
        try {
          const res = await api.post("/api/pet/claim", { id: "crown:" + c.game });
          try { sfx.success?.(); vibrate(25); } catch {}
          toast(t("pet_m_got", { pts: num(res.mission_pts), xp: num(res.mission_xp) })); load(res, "levelup");
        } catch (x) { toast(errMsg(x.code, x.data), true); }
      };
      const rows = SPORT_IDS.flatMap((g) => (bd.week[g] || []).map((x, i) =>
        h("div", { class: "item" }, h("span", { class: "grow" }, (i === 0 ? "🥇 " : "🥈 ") + t("pet_rec_" + g) + " · " + (x.who || "—")), h("b", null, num(x.best)))));
      const boardSec = h("section", { class: "panel glass stack" }, h("h3", null, t("pet_board")),
        rows.length ? h("div", { class: "list" }, rows) : h("p", { class: "muted" }, t("pet_board_empty")),
        bd.crowns.length ? h("div", { class: "stack" }, h("small", { class: "muted" }, t("pet_crown")), bd.crowns.map((c) =>
          h("div", { class: "item" }, h("span", { class: "grow" }, "👑 " + t("pet_rec_" + c.game) + " · " + (c.who || "—") + " (" + num(c.best) + ")"),
            c.claimed ? h("span", { class: "chip ok" }, t("pet_m_claimed"))
              : c.mine ? h("button", { type: "button", class: "btn small", onclick: () => crownClaim(c) }, t("pet_crown_claim")) : null))) : null);

      const achClaim = async (a) => {
        try {
          const res = await api.post("/api/pet/claim", { id: "ach:" + a.id });
          try { sfx.success?.(); vibrate(25); } catch {}
          toast(t("pet_m_got", { pts: num(res.mission_pts), xp: num(res.mission_xp) })); load(res, "levelup");
        } catch (x) { toast(errMsg(x.code, x.data), true); }
      };
      const achSec = h("section", { class: "panel glass stack" }, h("h3", null, t("pet_ach")),
        h("div", { class: "list" }, p.ach.map((a) => h("div", { class: "item pet-mission" + (a.done ? " done" : "") },
          h("span", { class: "grow" }, h("b", null, t("pet_ach_" + a.id)),
            h("div", { class: "pet-bar xp", style: { "margin-block-start": "6px" } }, h("i", { style: { "inline-size": Math.round(a.prog / a.goal * 100) + "%" } })),
            h("small", { class: "muted", style: { display: "block" } }, `${num(a.prog)} / ${num(a.goal)} · ${num(a.pts)}⭐ + ${num(a.xp)} XP`)),
          a.claimed ? h("span", { class: "chip ok" }, t("pet_m_claimed"))
            : h("button", { type: "button", class: "btn small", disabled: !a.done, onclick: () => achClaim(a) }, t("pet_m_claim"))))));
      const cpCall = async (body_) => {
        try { const d = await api.post("/api/pet/coupon", body_); try { sfx.success?.(); vibrate(20); } catch {} load(d); return true; }
        catch (x) { toast(errMsg(x.code, x.data), true); }
      };
      const giftSheet = (it) => {
        const inp = it.id === "custom" ? h("input", { class: "input", maxlength: 60, placeholder: t("pet_coupon_ph"), "aria-label": t("pet_coupon_ph") }) : null;
        const s2 = sheet(t("pet_coupon_" + it.id), h("div", { class: "stack" }, h("p", { class: "muted" }, t("pet_coupon_gift_q", { n: num(it.cost) })), inp,
          h("div", { class: "actions" }, h("button", { type: "button", class: "btn", onclick: async () => { if (await cpCall({ action: "gift", kind: it.id, text: inp?.value || "" })) s2.close(); } }, t("pet_coupon_gift")))));
      };
      const cpLabel = (c) => COUPON_EM[c.kind] + " " + (c.text || t("pet_coupon_" + c.kind));
      const cpSec = h("section", { class: "panel glass stack" }, h("h3", null, "🎟 " + t("pet_coupons")), h("p", { class: "muted small" }, t("pet_coupons_hint")),
        h("div", { class: "pet-grid" }, p.coupon_items.map((it) => h("button", { class: "pet-card", disabled: D.balance < it.cost, onclick: () => giftSheet(it) },
          h("span", { class: "em" }, COUPON_EM[it.id]), h("b", null, t("pet_coupon_" + it.id)), h("small", null, t("pet_cost", { n: num(it.cost) }))))),
        p.coupons.length ? h("div", { class: "list" }, p.coupons.map((c) => h("div", { class: "item pet-mission" + (c.status === "done" ? " done" : "") },
          h("span", { class: "grow" }, h("b", null, cpLabel(c)), h("small", { class: "muted", style: { display: "block" } }, (c.giver ? t("pet_coupon_from_me") : t("pet_coupon_from", { who: c.from })) + " · " + t("pet_coupon_st_" + c.status))),
          c.status === "new" && !c.giver ? h("button", { type: "button", class: "btn small", onclick: () => cpCall({ action: "use", id: c.id }) }, t("pet_coupon_use"))
            : c.status === "used" && c.giver ? h("button", { type: "button", class: "btn small", onclick: () => cpCall({ action: "done", id: c.id }) }, t("pet_coupon_done")) : null))) : null);
      bodySec = h("div", { class: "stack" }, duelSec, boardSec, cpSec, achSec);
    } else if (tab === "shop") {
      const owned = new Set(p.owned), worn = new Set(p.worn);
      const gear = D.items.filter((i) => i.slot !== "room");
      const rooms = D.items.filter((i) => i.slot === "room");
      const colBtn = (item, label, colors, cost) => h("button", { type: "button", class: "pet-col-btn", "aria-label": t("pet_col_btn"), onclick: (e) => { e.stopPropagation(); openColors(item, label, colors, cost); } }, "🎨");
      const eyeBtn = (pv) => h("button", { type: "button", class: "pet-col-btn", "aria-label": t("pet_preview_on"), onclick: (e) => { e.stopPropagation(); preview = pv; paint(); stageBox.scrollIntoView?.({ behavior: "smooth", block: "center" }); } }, "👁️");
      const mkCard = (it) => {
        const has = owned.has(it.id);
        const hasRoom = p.worn.some((w) => w.startsWith("room_"));
        const on = it.id === "room_cozy" ? (!hasRoom || worn.has("room_cozy")) : worn.has(it.id);
        const sub = it.slot === "room"
          ? (has ? (on ? t("pet_room_active") : t("pet_room_use")) : t("pet_cost", { n: num(it.cost) }))
          : (has ? (on ? t("pet_take_off") : t("pet_wear")) : t("pet_cost", { n: num(it.cost) }));
        const card = h("button", {
          class: "pet-card" + (on ? " on" : "") + (!has && D.balance < it.cost ? " dim" : ""),
          onclick: (e) => has ? call("/api/pet/wear", { item: it.id, on: it.slot === "room" ? true : !on }, e) : call("/api/pet/buy", { item: it.id }, e, ["🎁", ACC_EMOJI[it.id], "✦"]),
        }, itemIconEl(it.id, ACC_EMOJI[it.id], p.colors.sel[it.id]), h("b", null, t("pet_item_" + it.id)), h("small", null, sub));
        if (!has) return h("div", { class: "pet-card-wrap" }, card, eyeBtn({ kind: "item", id: it.id, slot: it.slot }));
        return it.colors?.length ? h("div", { class: "pet-card-wrap" }, card, colBtn(it.id, t("pet_item_" + it.id), it.colors, it.color_cost)) : card;
      };
      const curRoom = p.worn.find((w) => w.startsWith("room_")) || "room_cozy";
      const ownedRooms = rooms.filter((r) => owned.has(r.id) || r.id === "room_cozy").map((r) => r.id);
      const sr = ownedRooms.includes(shopRoom) ? shopRoom : curRoom;
      const decCard = (it) => {
        const has = p.decor.owned.includes(it.id), placed = p.decor.placed.some((x) => x.id === it.id);
        const lbl = t("pet_decor_" + it.id);
        const sub = it.builtin ? t("pet_col_btn") : has ? (placed ? t("pet_decor_remove") : t("pet_decor_place")) : t("pet_cost", { n: num(it.cost) });
        const card = h("button", { class: "pet-card" + (placed && !it.builtin ? " on" : "") + (!it.builtin && !has && D.balance < it.cost ? " dim" : ""),
          onclick: (e) => it.builtin ? openColors(it.id, lbl, it.colors, it.color_cost)
            : has ? call("/api/pet/decor", { id: it.id, action: placed ? "remove" : "place", x: it.id === "s_moon" ? 0.16 : it.id === "s_earth" ? 0.24 : (it.zone === "floor" || it.zone === "free" ? 0.22 : 0.20), y: it.id === "s_moon" ? 0.18 : (it.zone === "floor" || it.zone === "free" ? 0.86 : it.zone === "wall" ? 0.26 : 0.22) }, e)
              : call("/api/pet/decor", { id: it.id, action: "buy" }, e, ["🎁", DECOR_EMOJI[it.id], "✦"]) },
          itemIconEl(it.id, DECOR_EMOJI[it.id], p.colors.sel[it.id]), h("b", null, lbl), h("small", null, sub), h("small", { class: "pet-zone" }, t("pet_zone_" + it.zone)));
        if (!has && !it.builtin) return h("div", { class: "pet-card-wrap" }, card, eyeBtn({ kind: "decor", id: it.id, room: it.room, zone: it.zone }));
        return (has || it.builtin) && it.colors.length && !it.builtin ? h("div", { class: "pet-card-wrap" }, card, colBtn(it.id, lbl, it.colors, it.color_cost)) : card;
      };
      bodySec = h("div", { class: "stack" },
        h("section", { class: "panel glass stack" }, h("h3", null, t("pet_shop")), h("p", { class: "muted small" }, t("pet_earn_hint")), h("div", { class: "pet-grid" }, gear.map(mkCard))),
        h("section", { class: "panel glass stack" }, h("h3", null, t("pet_rooms")), h("div", { class: "pet-grid" }, rooms.map(mkCard))),
        h("section", { class: "panel glass stack" }, h("h3", null, t("pet_shop_room", { room: t("pet_item_" + sr) })), h("p", { class: "muted small" }, t("pet_decor_hint")),
          h("div", { class: "row wrap" }, ownedRooms.map((r) => h("button", { type: "button", class: "chip" + (r === sr ? " on" : ""), onclick: () => { shopRoom = r; paint(); } }, ACC_EMOJI[r] + " " + t("pet_item_" + r)))),
          h("div", { class: "pet-grid" }, p.decor.items.filter((it) => it.room === sr).map(decCard))));
    } else {
      const stt = p.stats;
      const statsSec = h("section", { class: "panel glass stack" },
        h("h3", null, t("pet_stats")),
        h("div", { class: "pet-stats" },
          h("div", null, h("b", null, "💞 " + num(stt.days)), h("small", { class: "muted" }, t("pet_stat_days"))),
          h("div", null, h("b", null, "⭐ " + num(stt.best_stars)), h("small", { class: "muted" }, t("pet_stat_best")))),
        h("div", { class: "list" }, stt.per.map((x) => h("div", { class: "item" }, h("span", { class: "grow" }, x.who || "—"), h("b", null, "🤗 " + num(x.n))))),
        h("small", { class: "muted" }, t("pet_stat_care")),
        h("h3", null, t("pet_records")),
        h("div", { class: "list" }, SPORT_IDS.flatMap((g) => (stt.records?.[g] || []).map((x) =>
          h("div", { class: "item" }, h("span", { class: "grow" }, t("pet_rec_" + g) + " · " + (x.who || "—")), h("b", null, "🏆 " + num(x.best)))))));
      const mem = p.memory, memLines = [];
      if (p.world?.days_together) memLines.push("💞 " + t("pet_w_days", { n: num(p.world.days_together) }));
      if (mem.fav_food) memLines.push("🍽 " + t("pet_mem_food", { f: t("pet_food_" + mem.fav_food) }));
      if (mem.peak_hour != null) { const d = new Date(); d.setUTCHours(mem.peak_hour, 0, 0, 0); memLines.push("🕒 " + t("pet_mem_hour", { h: num(d.getHours()) })); }
      if (mem.last) memLines.push("💭 " + t("pet_mem_last", { who: mem.last.who, act: t("pet_mem_act_" + mem.last.act) }));
      const memSec = memLines.length ? h("section", { class: "panel glass stack" }, h("h3", null, t("pet_mem_title")), memLines.map((l) => h("p", null, l))) : null;
      bodySec = h("div", { class: "stack" }, statsSec, memSec, h("section", { class: "panel glass stack" },
        h("h3", null, t("pet_tab_diary")),
        p.logs.length ? h("div", { class: "list" }, p.logs.map((lg) =>
          h("div", { class: "item pet-log" },
            h("span", { class: "grow" }, h("b", null, lg.who), " · ", t("pet_log_" + lg.action)),
            h("small", { class: "muted" }, fmtDate(lg.at))))) : h("p", { class: "muted" }, t("pet_no_logs"))));
    }

    const foot = h("div", { class: "row wrap" },
      h("button", { class: "btn ghost small", onclick: () => { const n = prompt(t("pet_name_ph"), p.name); if (n && n.trim()) call("/api/pet", { name: n.trim() }); } }, t("pet_rename")),
      h("button", { class: "btn ghost small", onclick: () => { const idx = (D.kinds.indexOf(p.kind) + 1) % D.kinds.length; call("/api/pet", { kind: D.kinds[idx] }, null, null, "poke"); } }, t("pet_switch_kind")));

    el.replaceChildren(h("div", { class: "stack" }, hero, tabs, bodySec, foot));
  }

  load();
  return () => { document.body.classList.remove("on-pet"); stopAll(); };
}
