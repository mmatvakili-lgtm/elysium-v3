// صفحه‌ی مدیریت: فقط شمارش و وضعیت سرور. هیچ نام، متن، فایل، IP یا داده‌ی خصوصی کاربران اینجا نیست (سرور هم نمی‌فرستد).
import { h, icon, num, spinner, empty, toast, sheet, fmtDateTime, pwField } from "./ui.js";
import { t, errMsg } from "./i18n.js";
import { api } from "./api.js";

const KB = (b) => (b >= 1048576 ? num(Math.round(b / 104857.6) / 10) + " MB" : num(Math.max(1, Math.round(b / 1024))) + " KB");
const dur = (s) => (s == null ? "—" : s < 3600 ? t("adm_min", { n: num(Math.round(s / 60)) }) : s < 172800 ? t("adm_hour", { n: num(Math.round(s / 3600)) }) : t("adm_day", { n: num(Math.round(s / 86400)) }));

function bars(values, labels, cls) {
  const max = Math.max(1, ...values), W = 300, H = 70, bw = W / values.length;
  const ns = "http://www.w3.org/2000/svg", s = document.createElementNS(ns, "svg"); s.setAttribute("viewBox", `0 0 ${W} ${H}`); s.setAttribute("class", "adm-bars " + cls); s.setAttribute("role", "img");
  s.setAttribute("aria-label", `${values.reduce((a, b) => a + b, 0)}`);
  s.innerHTML = values.map((v, i) => `<rect x="${i * bw + 1}" y="${H - Math.max(v ? 3 : 1, (v / max) * (H - 4))}" width="${bw - 2}" height="${Math.max(v ? 3 : 1, (v / max) * (H - 4))}" rx="2"><title>${labels[i]}: ${v}</title></rect>`).join("");
  return s;
}
const stat = (label, value, sub, tone) => h("div", { class: "adm-stat" + (tone ? " " + tone : "") }, h("b", null, value), h("span", null, label), sub ? h("small", null, sub) : null);
const kv = (k, v) => h("div", { class: "adm-kv" }, h("span", null, k), h("b", null, v));
const dist = (obj, labelFn) => { const tot = Object.values(obj).reduce((a, b) => a + b, 0) || 1; return h("div", { class: "adm-dist" }, Object.entries(obj).map(([k, v]) => h("div", { class: "adm-distrow" }, h("span", null, labelFn(k)), h("i", { style: { "--w": (v / tot * 100) + "%" } }), h("b", null, num(v))))); };

function confirmSheet(title, run) {
  const p = h("input", { type: "password", autocomplete: "current-password", required: true });
  const s = sheet(title, h("form", { class: "stack", onsubmit: async (e) => { e.preventDefault(); try { await run(p.value); s.close(); } catch (x) { toast(errMsg(x.code, x.data), true); } } },
    h("p", { class: "muted" }, t("confirm_password")), h("div", { class: "field" }, pwField(p)), h("div", { class: "actions" }, h("button", { class: "btn", type: "submit" }, t("confirm")))));
}

export async function render(el) {
  el.replaceChildren(h("div", { class: "center" }, spinner()));
  async function load() {
    let d;
    try { d = await api.get("/api/admin/stats"); } catch (e) {
      el.replaceChildren(empty(errMsg(e.code, e.data), e.code === "admin_needs_2fa" ? h("a", { class: "btn", href: "#/settings/security" }, t("adm_go_2fa")) : null)); return;
    }
    const u = d.users, sp = d.spaces, sy = d.system, hl = sy.health, se = d.security;
    const health = h("div", { class: "adm-health " + (hl.ok ? "ok" : "bad"), role: "status" }, icon(hl.ok ? "check" : "x"), h("div", null, h("b", null, hl.ok ? t("adm_ok") : t("adm_problem")), hl.ok ? null : h("small", null, hl.problems.join(" · "))));
    const kpis = h("div", { class: "adm-grid" }, stat(t("adm_users"), num(u.total), t("adm_new7", { n: num(u.new_7d) })), stat(t("adm_couples"), num(sp.couples), t("adm_single", { n: num(sp.single) })),
      stat(t("adm_active7"), num(u.active_7d), t("adm_active24", { n: num(u.active_24h) })), stat(t("adm_online"), num(u.online_now), t("adm_active30", { n: num(u.active_30d) })),
      stat(t("adm_streak"), num(sp.avg_streak), t("adm_best", { n: num(sp.best_streak) })), stat(t("adm_pigeons"), num(d.pigeons.delivered), t("adm_km", { n: num(d.pigeons.km) })));
    const lbls = d.series.days;
    const charts = h("section", { class: "panel glass reveal stack" }, h("h3", null, t("adm_30d")),
      h("div", null, h("small", { class: "muted" }, t("adm_signups") + " · " + num(u.new_30d)), bars(d.series.signups, lbls, "a")),
      h("div", null, h("small", { class: "muted" }, t("adm_content30") + " · " + num(d.series.content.reduce((a, b) => a + b, 0))), bars(d.series.content, lbls, "b")));
    const feat = h("section", { class: "panel glass reveal" }, h("h3", null, t("adm_features")), h("div", { class: "adm-table" }, h("div", { class: "adm-th" }, h("span", null, ""), h("span", null, t("adm_total")), h("span", null, t("adm_last7"))),
      d.content.map((c) => h("div", { class: "adm-tr" }, h("span", null, t("adm_c_" + c.key)), h("b", null, num(c.total)), h("span", { class: c.last7 ? "up" : "" }, c.last7 ? "+" + num(c.last7) : "—")))));
    const who = h("section", { class: "panel glass reveal stack" }, h("h3", null, t("adm_audience")),
      kv(t("adm_twofa"), `${num(u.twofa)} / ${num(u.total)}`), kv(t("adm_tg"), `${num(u.tg_linked)} / ${num(u.total)}`), kv(t("adm_groups"), num(sp.tg_groups)), kv(t("adm_ai_spaces"), num(sp.ai_enabled)), kv(t("adm_nospace"), num(u.no_space)),
      h("small", { class: "muted" }, t("adm_lang")), dist(u.lang, (k) => (k === "fa" ? "فارسی" : k === "en" ? "English" : k)), h("small", { class: "muted" }, t("adm_cal")), dist(sp.calendar, (k) => t("adm_cal_" + k)));
    const secu = h("section", { class: "panel glass reveal stack" }, h("h3", null, t("adm_security")), kv(t("adm_logins"), num(se.logins_24h)), kv(t("adm_failed"), num(se.failed_logins_24h)), kv(t("adm_failed2fa"), num(se.failed_2fa_24h)),
      kv(t("adm_resets"), num(se.resets_24h)), kv(t("adm_recovery"), num(se.recovery_used_24h)), kv(t("adm_locked"), num(se.locked_now)), kv(t("adm_sessions"), num(se.sessions)));
    const sys = h("section", { class: "panel glass reveal stack" }, h("h3", null, t("adm_system")), health,
      kv(t("adm_db"), KB(sy.sizes.db)), kv(t("adm_uploads"), KB(sy.sizes.uploads)), kv(t("adm_backups_size"), KB(sy.sizes.backups)), sy.sizes.quota ? kv(t("adm_quota"), KB(sy.sizes.db + sy.sizes.uploads + sy.sizes.backups) + " / " + KB(sy.sizes.quota)) : null, kv(t("adm_free"), hl.free_mb == null ? "—" : num(hl.free_mb) + " MB"),
      kv(t("adm_cron"), dur(sy.cron_age_s)), kv(t("adm_uptime"), dur(sy.uptime_s)), kv(t("adm_schema"), "v" + num(sy.schema) + " · Python " + sy.python),
      kv(t("adm_bot"), sy.bot ? "✅" : "—"), kv(t("adm_ai"), sy.ai ? "✅" : "—"), kv(t("adm_alerts"), sy.admin_tg ? "✅" : "—"), kv(t("adm_offsite"), sy.offsite_backup ? "✅" : "—"));
    const errs = h("section", { class: "panel glass reveal stack" }, h("h3", null, t("adm_errors")),
      d.errors && d.errors.length ? h("div", { class: "adm-table" }, d.errors.map((x) => h("div", { class: "adm-tr", style: { "flex-direction": "column", "align-items": "flex-start", gap: "2px" } },
        h("small", { class: "muted ltr" }, fmtDateTime(x.at) + " · " + x.logger), h("span", { class: "ltr" }, x.exc || x.msg), x.where ? h("small", { class: "muted ltr" }, x.where) : null))) : h("p", { class: "muted" }, t("adm_errors_none")),
      h("small", { class: "muted" }, t("adm_errors_hint")));
    const back = h("section", { class: "panel glass reveal stack" }, h("h3", null, t("adm_backups")),
      d.system.backups.length ? h("div", { class: "adm-table" }, d.system.backups.map((b) => h("div", { class: "adm-tr" }, h("span", { class: "ltr" }, b.name.replace("elysium-", "").replace(".db.gz", "")), h("b", null, KB(b.size)), h("span", null, dur(b.age_h * 3600))))) : h("p", { class: "muted" }, t("adm_no_backup")),
      h("div", { class: "actions" }, h("button", { class: "btn small", onclick: () => confirmSheet(t("adm_backup_now"), async (pw) => { const r = await api.post("/api/admin/backup", { password: pw }); toast(t("adm_backup_ok", { n: r.name })); load(); }) }, icon("download"), t("adm_backup_now")),
        h("button", { class: "btn ghost small", onclick: () => confirmSheet(t("adm_test_alert"), async (pw) => { const r = await api.post("/api/admin/test_alert", { password: pw }); toast(r.sent ? t("adm_alert_sent") : t("adm_alert_none")); }) }, icon("send"), t("adm_test_alert"))));
    el.replaceChildren(h("div", { class: "stack" },
      h("section", { class: "panel glass reveal adm-head" }, h("div", null, h("h2", null, t("nav_admin")), h("p", { class: "muted" }, t("adm_privacy")), h("small", { class: "muted" }, t("adm_updated", { t: fmtDateTime(d.generated_at) }))),
        h("button", { class: "btn ghost small", onclick: load }, icon("refresh"), t("adm_refresh"))), kpis, charts, h("div", { class: "adm-cols" }, feat, h("div", { class: "stack" }, who, secu)), h("div", { class: "adm-cols" }, sys, back), errs));
  }
  await load();
}
