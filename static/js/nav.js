// قاب برنامه: منوی شیشه‌ای با زیرمنوهای انیمیشنی، نوار پایین موبایل، منوی کاربر
import { h, icon, iconBtn, avatar, sheet } from "./ui.js";
import { t } from "./i18n.js";
import { S } from "./api.js";
import { sfx } from "./sfx.js";

export const GROUPS = [
  { id: "home", single: true, icon: "home", route: "home", label: "nav_home" },
  { id: "talk", icon: "mail", label: "grp_talk", items: [["letters", "mail", "nav_letters"], ["pigeon", "bird", "nav_pigeon"], ["feelings", "palette", "nav_feelings"], ["vault", "lock", "nav_vault"]] },
  { id: "mem", icon: "image", label: "grp_mem", items: [["gallery", "image", "nav_gallery"], ["gallery/galaxy", "sparkle", "nav_galaxy"], ["music", "music", "nav_music"]] },
  { id: "us", icon: "heart", label: "grp_us", items: [["timeline", "calendar", "nav_timeline"], ["map", "pin", "nav_map"], ["sky", "cloud", "nav_sky"], ["keepsakes", "gem", "nav_keepsakes"], ["keepsakes/reasons", "heart", "nav_reasons"], ["constellation", "star", "nav_constellation"]] },
  { id: "together", icon: "star", label: "grp_together", items: [["know", "heart", "nav_know"], ["missions", "check", "nav_missions"], ["journal", "book", "nav_journal"], ["wrapped", "gem", "nav_wrapped"]] },
  { id: "pet", single: true, icon: "heart", route: "pet", label: "nav_pet" },
  { id: "cycle", single: true, icon: "moon", route: "cycle", label: "nav_cycle" },
  { id: "me", icon: "gear", label: "grp_me", items: [["settings/profile", "user", "nav_profile"], ["settings/look", "palette", "nav_look"], ["settings/security", "shield", "nav_security"], ["settings/telegram", "send", "nav_telegram"], ["settings/space", "home", "nav_space"], ["admin", "shield", "nav_admin"]] },
];
const DOCK = [["home", "home", "nav_home"], ["letters", "mail", "nav_letters"], ["gallery", "image", "nav_gallery"], ["music", "music", "nav_music"]];
const SUBS = {};                                       // برای هر صفحه، زیرمسیرهایی که آیتم جدا دارند
GROUPS.forEach((g) => (g.items || []).forEach(([r]) => { const [n, a] = r.split("/"); if (a) (SUBS[n] ||= new Set()).add(a); }));
export const THEMES = [["ember", "#F97B22", "#7C9070"], ["gold", "#FFD700", "#FFCC00"], ["moon", "#A3BFFA", "#5D77A2"], ["dawn", "#E2620C", "#F5EEE2"]];

const isActive = (route, name, arg) => { const [n, a] = route.split("/"); return n === name && (a ? arg === a : !(SUBS[n]?.has(arg))); };
export function labelFor(name, arg) {
  for (const g of GROUPS) {
    if (g.single && g.route === name) return g.label;
    const it = g.items?.find(([r]) => isActive(r, name, arg)); if (it) return it[2];
  }
  return "nav_" + name;
}

export function createShell({ onLogout, onTheme, onLang, onEgg }) {
  const els = { links: {}, groups: {}, dock: {}, badges: [] };

  // ---------- منوی کناری ----------
  const nav = h("nav", { class: "nav", "aria-label": t("nav_label") });
  GROUPS.forEach((g) => {
    if (g.single) { const a = h("a", { class: "nav-single", href: "#/" + g.route }, icon(g.icon), h("span", null, t(g.label))); els.links[g.route] = a; nav.append(a); return; }
    const head = h("button", { class: "nav-head", "aria-expanded": "false", onclick: () => toggle(g.id) }, icon(g.icon), h("span", null, t(g.label)), h("span", { class: "chev" }, icon("chev")), h("span", { class: "badge", hidden: true }));
    const subs = g.items.filter(([r]) => r !== "admin" || S.user.is_admin).map(([r, ic, lb], i) => { const a = h("a", { class: "nav-sub", href: "#/" + r, style: { "--i": i } }, icon(ic), h("span", null, t(lb)), h("span", { class: "badge", hidden: true })); els.links[r] = a; return a; });
    const grp = h("div", { class: "nav-group", "data-open": "false" }, head, h("div", { class: "nav-panel" }, h("div", null, subs)));
    els.groups[g.id] = { el: grp, head, badge: head.querySelector(".badge") }; nav.append(grp);
  });
  function toggle(id, force) {
    Object.entries(els.groups).forEach(([k, g]) => { const open = k === id ? (force ?? g.el.dataset.open !== "true") : false; g.el.dataset.open = open; g.head.setAttribute("aria-expanded", String(open)); });
  }
  let eggClicks = 0, eggTimer = 0;
  const brand = h("div", { class: "brand", onclick: () => { eggClicks++; clearTimeout(eggTimer); eggTimer = setTimeout(() => (eggClicks = 0), 3500); if (eggClicks >= 7) { eggClicks = 0; onEgg(); } else sfx.tick(); } }, icon("star"), h("span", null, "ELYSIUM"));
  const presence = h("small", { class: "presence" });
  const paintPresence = () => { const p = S.partner; presence.replaceChildren(h("i", { class: "pdot" + (p?.online ? " on" : "") }), p ? t(p.online ? "nav_p_on" : "nav_p_off", { name: p.display_name }) : t("nav_p_none")); };
  paintPresence(); window.addEventListener("pulse", paintPresence);
  const side = h("aside", { class: "side", id: "side" }, brand, nav,
    h("div", { class: "side-foot" }, avatar(S.user), h("div", { class: "grow" }, h("b", null, S.user.display_name), presence), iconBtn("logout", t("logout"), onLogout)));
  const scrim = h("div", { class: "scrim-nav", onclick: () => setDrawer(false) });
  const setDrawer = (open) => { side.classList.toggle("open", open); scrim.classList.toggle("open", open); document.documentElement.classList.toggle("drawer-open", open); };
  side.addEventListener("click", (e) => { if (e.target.closest(".nav-sub,.nav-single")) setDrawer(false); });

  // ---------- نوار بالا + منوی کاربر ----------
  const title = h("h2");
  const kbNum = h("b"), kbFire = h("small");
  const keySvg = h("span", { class: "kb-ico", "aria-hidden": "true" });
  keySvg.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.5" cy="15.5" r="4.5"/><path d="m11 12 9-9"/><path d="m17 6 2 2"/><path d="m14 9 2 2"/></svg>`;
  const keyBadge = h("button", { type: "button", class: "key-badge", hidden: true, "aria-label": t("key_info_title"), onclick: () => keyInfo() }, keySvg, kbNum, kbFire);
  const keyInfo = () => {
    const n = S.space?.keys || 0, st = S.space?.streak || 0, step = st % 3, dots = [0, 1, 2].map((i) => h("i", { class: i < step ? "on" : "" }));
    sheet(t("key_info_title"), h("div", { class: "stack key-info" },
      h("p", null, t("key_info_what")),
      h("div", { class: "ki-stats" }, h("div", null, h("b", null, "🔥 " + st), h("span", null, t("key_info_streak"))), h("div", null, h("b", null, "🗝 " + n), h("span", null, t("key_info_keys")))),
      h("div", { class: "ki-prog" }, h("div", { class: "ki-dots" }, ...dots), h("small", { class: "muted" }, t("key_info_next", { n: 3 - step }))),
      h("p", null, t("key_info_use")), h("p", { class: "hint" }, t("key_info_reset"))));
  };
  const sound = h("button", { class: "icon-btn", "aria-label": t("sound"), onclick: () => { const on = sfx.toggle(); sound.replaceChildren(icon(on ? "volume" : "mute")); } }, icon(sfx.enabled ? "volume" : "mute"));
  const pop = h("div", { class: "menu-pop", role: "menu" });
  const buildPop = () => {
    let i = 0; const st = () => ({ "--i": i++ });
    pop.replaceChildren(
      h("a", { href: "#/settings/profile", style: st(), onclick: closePop }, avatar(S.user), h("span", null, S.user.display_name)),
      h("hr"),
      h("div", { class: "themes", style: st() }, THEMES.map(([id, a, b]) => h("button", { class: "swatch", role: "radio", "aria-checked": String(S.user.theme === id), "aria-label": id, style: { "--c": id === "dawn" ? b : a }, onclick: () => { onTheme(id); buildPop(); pop.classList.add("open"); } }))),
      h("button", { style: st(), onclick: () => { onLang(); } }, icon("globe"), t("switch_lang")),
      h("a", { href: "#/settings/security", style: st(), onclick: closePop }, icon("shield"), t("nav_security")),
      h("hr"),
      h("button", { style: st(), onclick: () => { closePop(); onLogout(); } }, icon("logout"), t("logout")));
  };
  const closePop = () => pop.classList.remove("open");
  const avBtn = h("button", { class: "icon-btn", "aria-label": t("account"), "aria-haspopup": "menu", onclick: (e) => { e.stopPropagation(); buildPop(); pop.classList.toggle("open"); } }, avatar(S.user));
  document.addEventListener("click", (e) => { if (!pop.contains(e.target)) closePop(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { closePop(); setDrawer(false); } });
  window.addEventListener("hashchange", () => { closePop(); setDrawer(false); });
  const mailBtn = h("a", { class: "icon-btn mailb", href: "#/letters", "aria-label": t("nav_letters") }, icon("mail"), h("span", { class: "badge", hidden: true }));
  const bar = h("header", { class: "top-bar" }, title, keyBadge, mailBtn, sound, h("div", { class: "menu-wrap" }, avBtn, pop));

  // ---------- نوار پایین موبایل ----------
  const pill = h("span", { class: "pill" });
  const dock = h("nav", { class: "dock", "aria-label": t("nav_label") }, pill, ...DOCK.map(([r, ic, lb]) => { const a = h("a", { href: "#/" + r }, icon(ic), h("span", null, t(lb)), h("span", { class: "badge", hidden: true })); els.dock[r] = a; return a; }),
    h("button", { onclick: () => setDrawer(true), "aria-label": t("menu") }, icon("menu"), h("span", null, t("more"))));

  const main = h("main", { class: "main", id: "main", tabindex: "-1" });
  const shell = h("div", { class: "shell" }, side, h("div", { class: "stage" }, bar, main), scrim, dock);

  return {
    el: shell, main,
    setTitle: (s) => { title.textContent = s; },
    setActive(name, arg) {
      Object.entries(els.links).forEach(([r, a]) => (isActive(r, name, arg) ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
      const g = GROUPS.find((x) => x.items?.some(([r]) => isActive(r, name, arg)));
      toggle(g ? g.id : "", !!g);
      Object.entries(els.groups).forEach(([k, x]) => x.head.classList.toggle("cur", !!g && g.id === k));
      let idx = -1; DOCK.forEach(([r], i) => { const on = isActive(r, name, arg); if (on) idx = i; els.dock[r][on ? "setAttribute" : "removeAttribute"]("aria-current", "page"); });
      pill.style.opacity = idx < 0 ? "0" : "1"; if (idx >= 0) { const was = pill.dataset.i; pill.style.insetInlineStart = `calc(6px + ${idx} * (100% - 12px) / 5 + ((100% - 12px) / 5 - 56px) / 2)`; if (was != null && was !== String(idx)) pill.animate([{ transform: "scale(1,1)" }, { transform: "scale(1.45,.86)", offset: 0.4 }, { transform: "scale(1,1)" }], { duration: 520, easing: "ease-out" }); pill.dataset.i = idx; }
    },
    setBadges({ letters = 0, echoes = 0, doodles = 0, feelings = 0 }) {
      const set = (el, n) => { if (!el) return; el.hidden = !n; el.textContent = n > 9 ? "9+" : n; };
      set(els.links["letters"]?.querySelector(".badge"), letters); set(els.links["feelings"]?.querySelector(".badge"), feelings + echoes + doodles);
      set(mailBtn.querySelector(".badge"), letters); set(els.groups.talk?.badge, letters + echoes + doodles + feelings); set(els.dock["letters"]?.querySelector(".badge"), letters); 
    },
    setKeys(n, streak) { keyBadge.hidden = !n && !streak; kbNum.textContent = n || 0; kbFire.textContent = streak ? "🔥" + streak : ""; },
  };
}
