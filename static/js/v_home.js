import { h, icon, empty, num, fmtDate, elapsedText, copyText, countdown } from "./ui.js";
import { t } from "./i18n.js";
import { api, S } from "./api.js";
import { startOrbit } from "./orbit.js";
import { openJar, jarSvg } from "./jar.js";
import { sceneCard } from "./v_sky.js";

const eventRow = (e) => h("div", { class: "dayrow" }, h("span", { class: "n" }, e.today ? "✦" : e.next ? num(e.next.days) : ""),
  h("span", { class: "grow" }, (e.emoji ? e.emoji + " " : "") + e.title, e.next && e.next.years ? h("span", { class: "muted small" }, " · " + t("anniv_n", { n: num(e.next.years) })) : null),
  h("span", { class: "muted small" }, e.today ? t("today") : t("days_left_unit")));

export async function render(el) {
  const [d, laneRes, sky, pg] = await Promise.all([api.get("/api/home"), api.get("/api/memories/lane"), api.get("/api/sky").catch(() => ({ me: null, partner: null })), api.get("/api/pigeons").catch(() => ({ pigeons: [] }))]);
  const lane = laneRes.memory, p = S.partner, stops = [];
  // --- صحنه‌ی سه‌بعدی
  const cv = h("canvas", { "aria-label": t("sky_label"), role: "img" });
  const caption = h("p", { class: "caption" });
  const names = h("div", { class: "names" }, h("span", null, h("i", { class: "dot", style: { "--c": S.user.color } }), S.user.display_name), p ? h("span", null, h("i", { class: "dot", style: { "--c": p.color } }), p.display_name) : h("span"));
  const hero = h("div", { class: "sky" }, cv, names, caption);
  const paint = () => { caption.textContent = !p ? t("sky_alone") : S.partner.online ? t("sky_together", { name: p.display_name }) : t("sky_apart", { name: p.display_name }); };
  paint(); const onPulse = () => paint(); window.addEventListener("pulse", onPulse);
  requestAnimationFrame(() => stops.push(startOrbit(cv, () => ({ together: !!S.partner?.online, hasPartner: !!S.partner, colors: [S.user.color, S.partner?.color || "#A8C99A"] }))));

  const parts = [hero];
  if (!p && S.invite) parts.push(h("section", { class: "panel glass rim reveal", style: { "margin-block-start": "22px" } }, h("h3", null, t("invite_waiting")), h("p", { class: "muted small" }, t("invite_blurb")), h("div", { class: "codebox" }, S.invite.code),
    h("div", { class: "row wrap", style: { "margin-block-start": "14px" } }, h("button", { class: "btn small", onclick: () => copyText(`${location.origin}/#/join/${S.invite.code}`) }, icon("copy"), t("copy_link")), h("button", { class: "btn ghost small", onclick: () => copyText(S.invite.code) }, t("copy_code")))));
  if (d.milestone) parts.push(h("div", { class: "reveal" }, h("p", { class: "since glowtext" }, t("together_for", { time: elapsedText(d.milestone.elapsed) })), h("p", { class: "muted small" }, `${d.milestone.emoji || ""} ${d.milestone.title} · ${fmtDate(d.milestone.date)}`)));
  if (S.space.streak > 0) parts.push(h("div", { class: "row wrap reveal", style: { "margin-block-start": "12px" } }, h("span", { class: "chip" }, "🔥 " + t("streak_n", { n: num(S.space.streak) })), h("span", { class: "key-badge" }, icon("key"), num(S.space.keys))));

  parts.push(h("button", { class: "jar-card glass reveal", "data-tilt": "5", onclick: openJar }, jarSvg(), h("span", { class: "grow" }, h("span", { class: "t", style: { display: "block", "font-weight": "700", "font-size": "17px" } }, t("jar_title")), h("span", { class: "muted small" }, t("jar_sub")))));

  // کبوتر در پرواز (نامه‌ی بالدار): کارت کوچک با نوار پیشرفت زنده
  for (const x of pg.pigeons.filter((v) => v.status === "flying").slice(0, 2)) {
    const skew = Date.parse(x.now) - Date.now(), span = Date.parse(x.arrive_at) - Date.parse(x.depart_at);
    const bar = h("i"), dot = h("span", { class: "pg-dot" }, "🕊"), cd = h("span", { class: "pg-count", role: "timer" });
    const upd = () => { const f = Math.min(0.999, Math.max(0, (Date.now() + skew - Date.parse(x.depart_at)) / span)); bar.style.inlineSize = f * 100 + "%"; dot.style.insetInlineStart = f * 100 + "%"; cd.textContent = countdown(new Date(Date.parse(x.arrive_at) - skew).toISOString()); };
    upd(); const iv = setInterval(upd, 1000); stops.push(() => clearInterval(iv));
    parts.push(h("a", { class: "pg-home glass reveal", href: "#/pigeon/" + x.id, "data-tilt": "4" },
      h("span", { class: "pg-home-ic" }, icon("bird")),
      h("span", { class: "grow" }, h("span", { class: "t" }, x.dir === "in" ? t("pg_home_in", { city: x.from.city }) : t("pg_home_out", { city: x.to.city })), h("div", { class: "pg-rail sm" }, bar, dot)),
      cd));
  }
  if (d.cycle) {                                   // فقط وقتی همراه صریحاً اشتراک را روشن کرده
    const ph = { period: "var(--ph-menstrual)", bright: "var(--ph-follicular)", calm: "var(--ph-luteal)", pms: "var(--ph-luteal)" }[d.cycle.state];
    const em = { period: "🌸", bright: "✨", calm: "🌿", pms: "🫧" }[d.cycle.state];
    parts.push(h("a", { class: "cy-mini glass reveal", href: "#/cycle/partner", style: { "--ph": ph } }, h("span", { class: "cy-miniemoji", "aria-hidden": "true" }, em),
      h("span", { class: "grow" }, h("span", { class: "t" }, t("cyst_" + d.cycle.state, { name: d.cycle.name })), h("span", { class: "muted small", style: { display: "block" } }, t("cy_mini_sub")))));
  }
  if (sky.me || sky.partner) parts.push(h("div", { class: "sky-mini reveal" }, sceneCard(sky.me, S.user.display_name, false, stops), sceneCard(sky.partner, p?.display_name || "—", false, stops)));
  const inbox = [];
  if (d.unread.letters) inbox.push(h("a", { class: "item", href: "#/letters" }, icon("mail"), h("span", { class: "grow" }, t("unread_letters", { n: num(d.unread.letters) }))));
  if (d.unread.echoes) inbox.push(h("a", { class: "item", href: "#/moments/echo" }, icon("pen"), h("span", { class: "grow" }, t("unread_echoes", { n: num(d.unread.echoes) }))));
  if (d.unread.feelings) inbox.push(h("a", { class: "item", href: "#/feelings/inbox" }, icon("palette"), h("span", { class: "grow" }, t("unread_feelings", { n: num(d.unread.feelings) }))));
  if (d.locked_capsules) inbox.push(h("a", { class: "item", href: "#/letters" }, icon("lock"), h("span", { class: "grow" }, t("locked_capsules", { n: num(d.locked_capsules) }))));
  if (inbox.length) parts.push(h("div", { class: "list reveal", style: { "margin-block-start": "22px" } }, inbox));
  const evs = [...d.today, ...d.upcoming];
  if (evs.length) parts.push(h("div", { class: "reveal" }, h("div", { class: "section-title" }, h("h3", null, t("coming_up")), h("a", { href: "#/time", class: "small muted" }, t("see_all"))), h("div", { class: "panel glass" }, evs.map(eventRow))));
  if (lane) parts.push(h("a", { href: "#/gallery", class: "lane reveal", "data-tilt": "4" }, h("img", { src: lane.thumb || lane.url, alt: lane.story || t("memory"), loading: "lazy" }), h("p", { class: "cap" }, [lane.on_this_day ? t("on_this_day") + " · " : "", lane.story || (lane.memory_date ? fmtDate(lane.memory_date) : "")].join(""))));
  if (!evs.length && !lane && !d.milestone) parts.push(empty(t("home_empty")));
  el.replaceChildren(...parts);
  return () => { window.removeEventListener("pulse", onPulse); stops.forEach((s) => s()); };
}
