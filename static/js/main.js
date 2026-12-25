import { h, toast, setCalendar, spinner, skeleton, confirmBox, initSegPills } from "./ui.js";
import { t, setLang, lang, errMsg } from "./i18n.js";
import { api, S, refreshMe, setUnauthHandler, ApiError } from "./api.js";
import { renderAuth, stopAuthArt } from "./auth.js";
import { renderOnboarding } from "./onboarding.js";
import * as player from "./player.js";
import { initFx, refreshPalette, reveal, rainOverlay } from "./fx.js";
import { createShell, labelFor } from "./nav.js";
import { easterEgg, keyReward, nightOwl } from "./rituals.js";
import { setAssets } from "./sfx.js";
import { sfx, vibrate } from "./sfx.js";

const VIEWS = {
  home: () => import("./v_home.js"), letters: () => import("./v_letters.js"), gallery: () => import("./v_gallery.js"),
  music: () => import("./v_music.js"), vault: () => import("./v_vault.js"),
  keepsakes: () => import("./v_keepsakes.js"), moments: () => import("./v_moments.js"), settings: () => import("./v_settings.js"),
  sky: () => import("./v_sky.js"), constellation: () => import("./v_constellation.js"), cycle: () => import("./v_cycle.js"), feelings: () => import("./v_feelings.js"),
  timeline: () => import("./v_timeline.js"), map: () => import("./v_map.js"),
  know: () => import("./v_know.js"), missions: () => import("./v_missions.js"), pet: () => import("./v_pet.js"), journal: () => import("./v_journal.js"), wrapped: () => import("./v_wrapped.js"), admin: () => import("./v_admin.js"),
  pigeon: () => import("./v_pigeon.js"),            // نامه با کبوتر
};
const BG = { ember: "#050505", gold: "#120e00", moon: "#070a13", dawn: "#F5EEE2" };
const root = document.getElementById("root");
let cleanup = null, pulseTimer = null, skyTimer = null, shell = null, lastKeys = 0, shownDoodle = 0, wasOnline = false, firstHome = true, lastFeelings = null;
const pigeonState = new Map();                      // شناسه‌ی کبوتر ← آخرین وضعیت دیده‌شده (برای اعلان رسیدن/مردن)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let musicBanner = null, dismissedSyncKey = "";
let aiChat = null;                                   // چت‌باکس دستیار هوشمند (ai_chat.js) — فقط وقتی کلید Gemini روی سرور هست

export function applyTheme(theme) {
  theme = BG[theme] ? theme : "ember";
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", BG[theme]);
  try { localStorage.setItem("theme", theme); } catch {}
  refreshPalette();
}
function applyIdentity() {
  const r = document.documentElement.style;
  r.setProperty("--me", S.user.color); r.setProperty("--them", S.partner?.color || "#A8C99A");
  applyTheme(S.user.theme); setLang(S.user.lang); setCalendar(S.space?.calendar || "gregorian");
}
setUnauthHandler(() => { stopTimers(); showAuth(); });

function serverMissing() {
  root.replaceChildren(h("div", { class: "panel", style: { "max-inline-size": "560px", margin: "10vh auto", position: "relative", "z-index": 2 } },
    h("h2", null, t("server_missing")), h("p", { class: "muted" }, t("server_missing_hint")),
    h("pre", { class: "ltr", style: { background: "rgba(0,0,0,.3)", padding: "12px", "border-radius": "12px", overflow: "auto" } }, "python manage.py run"),
    h("button", { class: "btn", onclick: start }, t("retry"))));
}
let landingDone = false, authMode = false;
window.addEventListener("hashchange", () => { if (!authMode || !landingDone) return; const h0 = location.hash.replace(/^#\/?/, ""); if (h0 === "" || h0 === "welcome") { landingDone = false; showAuth(); } });
function showAuth() {
  document.title = "Elysium"; shell = null; aiChat?.unmount(); authMode = true;
  const hs = location.hash.replace(/^#\/?/, "");
  if (!landingDone && (hs === "" || hs === "welcome")) {                  // بازدیدکننده‌ی تازه اول معرفی را می‌بیند؛ لینک دعوت (#/join/…) مستقیم به ثبت‌نام می‌رود
    import("./landing.js").then((m) => m.renderLanding(root, { onEnter: (mode) => { landingDone = true; m.stopLanding(); location.hash = "#/login"; renderAuth(root, start, mode); } })).catch(() => renderAuth(root, start));
    return;
  }
  import("./landing.js").then((m) => m.stopLanding()).catch(() => {});
  renderAuth(root, start);
}

export async function start() {
  root.replaceChildren(spinner());
  try { await refreshMe(); } catch (e) {
    if (e.status === 401) return showAuth();
    if (e.code === "network" || e.code === "bad_response" || e.status === 404) return serverMissing();
    root.replaceChildren(h("div", { class: "empty", style: { position: "relative", "z-index": 2 } }, h("p", null, errMsg(e.code)), h("button", { class: "btn", onclick: start }, t("retry"))));
    return;
  }
  authMode = false; if (location.hash === "#/login") history.replaceState(null, "", location.pathname + location.search);
  stopAuthArt(); setAssets(S.config.audio); applyIdentity();
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("/sw.js").catch(() => {});      // پوسته‌ی آفلاین + اعلان
  if (!S.space) return renderOnboarding(root, start, logout);
  lastKeys = S.space.keys; firstHome = true;
  shell = createShell({ onLogout: confirmLogout, onTheme: changeTheme, onLang: switchLang, onEgg: easterEgg });
  root.replaceChildren(shell.el); player.mountBar(root);
  shell.setKeys(S.space.keys, S.space.streak);
  if (S.config?.ai_available) import("./ai_chat.js").then((m) => { aiChat = m; m.mount(); }).catch(() => {});
  window.removeEventListener("hashchange", route); window.addEventListener("hashchange", route);
  route(); startTimers(); nightOwl(S.user);
}
async function confirmLogout() { if (await confirmBox(t("logout_q"), { danger: false })) logout(); }
export async function logout() { try { await api.post("/api/logout"); } catch {} landingDone = false; stopTimers(); rainOverlay(null); musicBanner?.remove(); musicBanner = null; S.csrf = ""; location.hash = ""; showAuth(); }
export const reload = start;
export function changeTheme(id) { applyTheme(id); S.user.theme = id; api.patch("/api/profile", { theme: id }).catch(() => {}); }
async function switchLang() { const l = lang() === "fa" ? "en" : "fa"; try { await api.patch("/api/profile", { lang: l }); } catch {} setLang(l); start(); }

async function route() {
  if (!shell) return;
  const [name = "home", arg] = location.hash.replace(/^#\/?/, "").split("/");
  if (name === "moments") { location.replace(arg === "doodle" ? "#/feelings/draw" : "#/feelings/echo"); return; }   // پژواک و بوم به بخش «احساس» رفتند
  if (name === "time") { location.replace("#/timeline/upcoming"); return; }   // صفحه‌ی زمان با تقویم یکی شد
  if (name === "timeline" && (arg === "events" || arg === "months")) { location.replace(arg === "events" ? "#/timeline/upcoming" : "#/timeline"); return; }
  if (name === "dreams" || name === "advisor") { location.replace("#/home"); return; }
  const key = VIEWS[name] ? name : "home";
  if (key === "music") { musicBanner?.remove(); musicBanner = null; }
  if (cleanup) { try { cleanup(); } catch {} cleanup = null; }
  document.getElementById("layer").replaceChildren();
  const main = shell.main, label = t(labelFor(key, arg));
  shell.setActive(key, arg); shell.setTitle(label); document.title = `${label} · ${S.space.name}`;
  const useVT = typeof document.startViewTransition === "function" && !window.ELY?.still && !matchMedia("(prefers-reduced-motion: reduce)").matches;
  const cur = main.firstElementChild;
  if (!useVT && cur && !cur.classList.contains("spinner") && !cur.classList.contains("skel")) { cur.classList.add("view-out"); await sleep(150); }
  if (!useVT) main.replaceChildren(skeleton());
  try {
    const mod = await VIEWS[key]();
    const target = h("div");
    const mountView = async () => {
      main.replaceChildren(target);
      cleanup = (await mod.render(target, arg, { go: (p) => { location.hash = "#/" + p; }, reload: start, shell })) || null;
      reveal(main); initSegPills(main);
      if (!main.contains(document.activeElement)) main.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    };
    if (useVT) { await document.startViewTransition(mountView).updateCallbackDone; }
    else { await mountView(); }
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) return;
    if (e.code !== "network") console.error(e);
    main.replaceChildren(h("div", { class: "empty" }, h("p", null, errMsg(e.code || "generic")), h("button", { class: "btn", onclick: route }, t("retry"))));
  }
}

// ---------- نبض: حضور همراه، اعلان‌ها، بوم زنده، پاداش کلید ----------
async function pulse() {
  if (document.hidden || !S.space || !shell) return;
  try {
    const d = await api.post("/api/pulse");
    S.partner = d.partner ? { ...S.partner, ...d.partner } : S.partner;
    S.space = { ...S.space, streak: d.streak, keys: d.keys };
    shell.setBadges(d.unread); shell.setKeys(d.keys, d.streak);
    if (lastFeelings !== null && d.unread.feelings > lastFeelings && !location.hash.startsWith("#/feelings")) { toast(t("fl_new_toast", { name: d.partner?.display_name || "" })); sfx.chime(); }
    lastFeelings = d.unread.feelings;
    if (d.keys > lastKeys) keyReward(d.keys); lastKeys = d.keys;
    if (d.partner) { document.documentElement.style.setProperty("--them", d.partner.color); if (d.partner.online && !wasOnline) toast(t("partner_here", { name: d.partner.display_name })); wasOnline = d.partner.online; }
    announcePigeons(d.pigeons || []);
    window.dispatchEvent(new CustomEvent("pulse", { detail: d }));
    if (d.doodle && d.doodle.id !== shownDoodle) { shownDoodle = d.doodle.id; (await import("./v_moments.js")).showLiveDoodle(d.doodle); }
  } catch { /* بی‌صدا */ }
  checkMusicSync();
}
// ---------- پخش هم‌زمان: اگر همراهت آهنگ پخش می‌کند، بنری برای پیوستن نشان بده ----------
async function checkMusicSync() {
  const hide = () => { musicBanner?.remove(); musicBanner = null; };
  if (!S.space || !S.partner?.online || location.hash.startsWith("#/music")) return hide();
  try {
    const st = (await api.get("/api/songs/sync")).sync;
    if (!st || !st.playing || st.by_id === S.user.id) return hide();
    const key = `${st.song_id}:${Math.floor(st.updated_at / 60)}`;
    if (key === dismissedSyncKey) return hide();
    if (musicBanner) return;
    musicBanner = h("div", { class: "mu-live-banner glass", role: "status" },
      h("span", { style: "flex:1" }, "🎧 " + t("mu_live_banner", { name: st.by_name, title: st.song_title || "" })),
      h("button", { class: "btn sm", onclick: () => { hide(); location.hash = "#/music/sync"; } }, t("mu_live_join")),
      h("button", { class: "btn ghost sm", "aria-label": t("close"), onclick: () => { dismissedSyncKey = key; hide(); } }, "✕"));
    document.body.append(musicBanner);
  } catch { /* بی‌صدا */ }
}
// ---------- نامه با کبوتر: وقتی کبوتری می‌رسد یا از دست می‌رود (اگر روی صفحه‌ی خودش نیستیم) ----------
function announcePigeons(list) {
  for (const x of list) {
    const prev = pigeonState.get(x.id); pigeonState.set(x.id, x.status);
    if (prev !== "flying" || x.status === "flying" || location.hash.startsWith("#/pigeon/" + x.id)) continue;
    const key = x.status === "delivered" ? (x.dir === "in" ? "pg_toast_in" : "pg_toast_out") : (x.dir === "out" ? "pg_toast_lost_out" : "pg_toast_lost_in");
    toast(t(key), x.status === "lost"); vibrate(x.status === "delivered" ? [40, 40, 80] : 120);
    if (x.status === "delivered") sfx.chime(); else sfx.shrine();
  }
}
// ---------- آیینه‌ی آسمان: اگر هوای شهر شما یا همراهتان بارانی است، باران روی صفحه می‌بارد ----------
async function checkSky() {
  try {
    if (localStorage.getItem("elysium_rain") === "0") return rainOverlay(null);
    const d = await (await import("./skyfetch.js")).skyData(); S.sky = d;
    const kinds = [d.me?.weather?.kind, d.partner?.weather?.kind].filter(Boolean);
    rainOverlay(["storm", "rain", "drizzle"].find((k) => kinds.includes(k)) || null);
  } catch { /* بی‌صدا */ }
}
function startTimers() { stopTimers(); wasOnline = !!S.partner?.online; pulseTimer = setInterval(pulse, 20000); skyTimer = setInterval(checkSky, 15 * 60 * 1000); pulse(); checkSky(); }
function stopTimers() { clearInterval(pulseTimer); clearInterval(skyTimer); pulseTimer = skyTimer = null; pigeonState.clear(); }
document.addEventListener("visibilitychange", () => { if (!document.hidden) pulse(); });
// اعلان گوشی: کلیک روی اعلان همین پنجره را به صفحه‌ی مربوط می‌برد؛ اعلان هنگام باز بودن برنامه فقط نبض را تازه می‌کند
if ("serviceWorker" in navigator) navigator.serviceWorker.addEventListener("message", (e) => {
  if (e.data?.type === "navigate") { try { const u = new URL(e.data.url); if (u.origin === location.origin) location.hash = u.hash; } catch {} } else if (e.data?.type === "push") pulse();
});
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); window.__pwa = e; });
export { checkSky };

// ---------- راه‌اندازی ----------
initFx();
import("./lock.js").then((m) => m.initLock(() => logout()));
try { setLang(localStorage.getItem("lang") || "fa"); applyTheme(localStorage.getItem("theme") || "ember"); } catch { setLang("fa"); }
if (!window.__ELYSIUM_BLOCKED) api.get("/api/config").then((c) => { S.config = c; }).catch(() => {}).finally(start);
