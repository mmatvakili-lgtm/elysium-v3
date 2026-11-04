import { h, icon, iconBtn, avatar, sheet, toast, confirmBox, fmtDateTime, copyText, pick, spinner, pwField, num } from "./ui.js";
import { t, errMsg, setLang } from "./i18n.js";
import { api, S, refreshMe } from "./api.js";
import { colorPicker, recoveryList } from "./auth.js";
import { THEMES } from "./nav.js";
import { sfx } from "./sfx.js";
import { reveal, perfPref, applyPerf } from "./fx.js";
import { dateField } from "./cal.js";
import { logout, reload, changeTheme, checkSky } from "./main.js";

const section = (title, ...kids) => h("section", { class: "panel glass reveal" }, h("h3", { style: { "margin-block-end": "12px" } }, title), ...kids);
const sw = (label, checked, onchange, hint) => { const i = h("input", { type: "checkbox", checked }); i.addEventListener("change", () => onchange(i.checked)); return h("label", { class: "switch" }, h("span", null, label, hint ? h("span", { class: "hint", style: { display: "block" } }, hint) : null), i); };

function askPassword(message = t("confirm_password")) {
  return new Promise((res) => {
    const p = h("input", { type: "password", autocomplete: "current-password", required: true });
    const s = sheet(t("security_check"), h("form", { class: "stack", onsubmit: (e) => { e.preventDefault(); res(p.value); s.close(); } },
      h("p", { class: "muted" }, message), h("div", { class: "field" }, pwField(p)), h("div", { class: "actions" }, h("button", { class: "btn ghost", type: "button", onclick: () => { res(null); s.close(); } }, t("cancel")), h("button", { class: "btn", type: "submit" }, t("confirm")))), { onclose: () => res(null) });
  });
}
async function guarded(fn) { const pw = await askPassword(); if (pw == null) return; try { return await fn(pw); } catch (e) { toast(errMsg(e.code, e.data), true); } }

export async function render(el, arg) {
  const PAGES = ["profile", "look", "security", "telegram", "space"], page = PAGES.includes(arg) ? arg : "profile";
  const root = h("div", { class: "stack" });
  const draw = async () => {
    await refreshMe();
    const make = { profile: async () => [profile(), locationSection()], look: async () => [appearance()], security: async () => [await security()], telegram: async () => [telegram(), ...(S.user.tg_linked && S.config.telegram_bot ? [await tgGroups()] : [])], space: async () => [spaceSection(), ...(S.config.ai_available ? [aboutSection()] : []), danger()] };
    root.replaceChildren(...(await make[page]())); reveal(root);
  };
  const tabs = h("div", { class: "seg tabs-nav", role: "tablist", style: { "overflow-x": "auto", "max-inline-size": "100%" } }, PAGES.map((k) => h("button", { role: "tab", "aria-selected": String(page === k), onclick: () => { location.hash = "#/settings/" + k; } }, t("nav_" + (k === "look" ? "look" : k)))));
  el.replaceChildren(tabs, root); await draw();

  // ---------- پروفایل ----------
  function profile() {
    const u = S.user, name = h("input", { type: "text", value: u.display_name, maxlength: 40 });
    const cp = colorPicker(u.color), tz = h("input", { type: "text", value: u.tz, list: "tzs", class: "ltr" });
    const tzs = h("datalist", { id: "tzs" }, (Intl.supportedValuesOf?.("timeZone") || []).map((z) => h("option", { value: z })));
    const lg = h("select", null, [["fa", "فارسی"], ["en", "English"]].map(([v, l]) => h("option", { value: v, selected: v === u.lang }, l)));
    const gn = h("select", null, [["", t("gender_none")], ["female", t("gender_female")], ["male", t("gender_male")]].map(([v, l]) => h("option", { value: v, selected: v === (u.gender || "") }, l)));
    const ava = h("div", { class: "row" }, avatar(u, true), S.config.avatar_upload ? h("button", { class: "btn ghost small", onclick: async () => {
      const [f] = await pick("image/*"); if (!f) return; const fd = new FormData(); fd.append("file", f);
      try { await api.form("/api/profile/avatar", fd); draw(); } catch (e) { toast(errMsg(e.code), true); } } }, t("change_photo")) : null);
    return section(t("profile"), ava, h("div", { class: "field", style: { "margin-block-start": "14px" } }, h("label", null, t("display_name")), name),
      h("div", { class: "field" }, h("label", null, t("star_color")), cp.el), h("div", { class: "field" }, h("label", null, t("language")), lg),
      h("div", { class: "field" }, h("label", null, t("gender")), gn, h("span", { class: "hint" }, t("gender_hint"))),
      h("div", { class: "field" }, h("label", null, t("timezone")), tz, tzs),
      h("p", { class: "hint" }, "@" + u.username), h("div", { class: "actions" }, h("button", { class: "btn", onclick: async () => {
        try { await api.patch("/api/profile", { display_name: name.value, color: cp.value, lang: lg.value, tz: tz.value, gender: gn.value }); toast(t("saved")); reload(); } catch (e) { toast(errMsg(e.code), true); } } }, t("save"))));
  }

  // ---------- شهر (برای آیینه‌ی آسمان) ----------
  function locationSection() {
    const u = S.user, q = h("input", { type: "search", placeholder: t("city_ph"), autocomplete: "off" }), res = h("div", { class: "geo-results" });
    const search = async () => { if (q.value.trim().length < 2) return; res.replaceChildren(h("p", { class: "muted small" }, "…"));
      const { results } = await api.get("/api/geo/search?q=" + encodeURIComponent(q.value.trim()));
      res.replaceChildren(...(results.length ? results.map((r) => h("button", { onclick: async () => { await api.patch("/api/profile", { city: r.name, lat: r.lat, lon: r.lon }); toast(t("saved")); checkSky(); draw(); } }, `${r.name}${r.admin ? "، " + r.admin : ""}${r.country ? " · " + r.country : ""}`)) : [h("p", { class: "muted small" }, t("city_none"))])); };
    q.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); search(); } });
    return section(t("sky_city"), h("p", { class: "muted small" }, t("sky_city_hint")), u.has_location ? h("p", null, "📍 ", S.user.city || "") : null,
      h("div", { class: "row" }, h("div", { class: "grow" }, q), h("button", { class: "btn small", onclick: search }, t("search"))), res,
      u.has_location ? h("div", { class: "actions" }, h("button", { class: "btn danger small", onclick: async () => { await api.patch("/api/profile", { city: "" }); checkSky(); draw(); } }, t("remove_city"))) : null);
  }

  // ---------- ظاهر و حال‌وهوا ----------
  function appearance() {
    const u = S.user, cp = colorPicker(u.color);
    const themes = h("div", { class: "theme-grid", role: "radiogroup" }, THEMES.map(([id, a, b]) => h("button", { class: "theme-card", role: "radio", "aria-checked": String(u.theme === id), style: { "--a": a, "--b": b }, onclick: () => { changeTheme(id); draw(); } }, h("i", { class: "th-neb", "data-th": id }), h("span", { class: "th-name" }, t("theme_" + id)))));
    import("./v7.js").then(({ Art }) => { const P = { ember: "ember", gold: "green", moon: "moon", dawn: "violet" }; themes.querySelectorAll(".th-neb").forEach((n, i) => Art.nebula(n, { seed: 3 + i * 4, pal: P[n.dataset.th], w: 320, h: 190, dens: 1, stars: 60, bright: .8 })); });
    const rain = localStorage.getItem("elysium_rain") !== "0";
    return h("div", { class: "stack" },
      section(t("theme"), themes),
      section(t("star_color"), cp.el, h("div", { class: "actions" }, h("button", { class: "btn small", onclick: async () => { await api.patch("/api/profile", { color: cp.value }); toast(t("saved")); reload(); } }, t("save")))),
      section(t("atmosphere"),
        sw(t("sound_fx"), sfx.enabled, (v) => { if (v !== sfx.enabled) sfx.toggle(); }, t("sound_hint")),
        sw(t("rain_toggle"), rain, (v) => { localStorage.setItem("elysium_rain", v ? "1" : "0"); checkSky(); }, t("rain_hint")),
        sw(t("owl_toggle"), u.night_owl, (v) => api.patch("/api/profile", { night_owl: v }), t("owl_hint"))),
      section(t("perf_mode"), h("p", { class: "muted small" }, t("perf_hint")),
        h("div", { class: "seg", role: "tablist" }, ["auto", "full", "lite"].map((k) => h("button", { role: "tab", "aria-selected": String(perfPref() === k), onclick: () => { localStorage.setItem("elysium_perf", k); applyPerf(); draw(); } }, t("perf_" + k))))));
  }

  // ---------- فضا ----------
  function spaceSection() {
    const sp = S.space, name = h("input", { type: "text", value: sp.name, maxlength: 60 });
    const cal = h("select", null, ["jalali", "gregorian"].map((c) => h("option", { value: c, selected: c === sp.calendar }, t("cal_" + c))));
    const kids = [h("div", { class: "field" }, h("label", null, t("space_name")), name), h("div", { class: "field" }, h("label", null, t("calendar")), cal)];
    if (S.config.ai_available) kids.push(sw(t("ai_toggle"), sp.ai_enabled, async (v) => { await api.patch("/api/space", { ai_enabled: v }); S.space.ai_enabled = v; }, t("ai_hint")));
    kids.push(h("div", { class: "actions" }, h("button", { class: "btn", onclick: async () => { try { await api.patch("/api/space", { name: name.value, calendar: cal.value }); toast(t("saved")); reload(); } catch (e) { toast(errMsg(e.code), true); } } }, t("save"))));
    if (!S.partner) kids.push(h("div", { class: "stack" }, h("p", { class: "muted small" }, t("invite_blurb")), h("div", { class: "codebox" }, S.invite?.code || "—"),
      h("button", { class: "btn ghost small", onclick: async () => { const r = await api.post("/api/space/invite"); S.invite = r.invite; draw(); } }, t("new_invite"))));
    kids.push(h("div", { class: "row wrap", style: { "margin-block-start": "18px" } },
      h("button", { class: "btn ghost small", onclick: () => guarded(async (pw) => { const b = await api.blobPost("/api/export", { password: pw }); const a = h("a", { href: URL.createObjectURL(b), download: "elysium-export.zip" }); a.click(); toast(t("exported")); }) }, icon("download"), t("export_data")),
      h("button", { class: "btn danger small", onclick: async () => { if (!(await confirmBox(t("leave_space_q")))) return; guarded(async (pw) => { await api.post("/api/space/leave", { password: pw }); location.hash = ""; reload(); }); } }, t("leave_space"))));
    return section(t("space"), ...kids);
  }

  // ---------- درباره‌ی ما (برای پیشنهادهای هوشمند) ----------
  function aboutSection() {
    const ab = S.space.about || {}, keys = ["likes", "places", "avoid", "notes"];
    const fields = Object.fromEntries(keys.map((k) => [k, h("textarea", { maxlength: 300, rows: 2, placeholder: t("about_" + k + "_ph") })]));
    keys.forEach((k) => { fields[k].value = ab[k] || ""; });
    return section(t("about_title"), h("p", { class: "muted small" }, t("about_hint")),
      ...keys.map((k) => h("div", { class: "field" }, h("label", null, t("about_" + k)), fields[k])),
      h("div", { class: "actions" }, h("button", { class: "btn", onclick: async () => {
        try { const r = await api.patch("/api/space", { about: Object.fromEntries(keys.map((k) => [k, fields[k].value])) }); S.space.about = r.space.about; toast(t("saved")); }
        catch (e) { toast(errMsg(e.code, e.data)); } } }, t("save"))));
  }

  // ---------- امنیت ----------
  async function pinSection() {
    const L = await import("./lock.js"), wrap = h("div", { class: "stack" });
    const row = (title, hint, ...btns) => h("div", { class: "row spread" }, h("div", null, h("div", { class: "t" }, title), h("div", { class: "hint" }, hint)), h("div", { class: "row" }, ...btns));
    function ask() {
      return new Promise((res) => {
        const a = h("input", { type: "password", inputmode: "numeric", pattern: "[0-9]*", maxlength: 8, autocomplete: "off", placeholder: t("lk_new") }), b = h("input", { type: "password", inputmode: "numeric", pattern: "[0-9]*", maxlength: 8, autocomplete: "off", placeholder: t("lk_repeat") }), m = h("p", { class: "hint" });
        const s = sheet(t("lk_set"), h("form", { class: "stack", onsubmit: async (e) => { e.preventDefault(); if (!/^\d{4,8}$/.test(a.value)) return (m.textContent = t("lk_rule")); if (a.value !== b.value) return (m.textContent = t("lk_mismatch")); await L.setPin(a.value); s.close(); res(true); } }, h("p", { class: "muted" }, t("lk_explain")), a, b, m, h("button", { class: "btn", type: "submit" }, t("lk_save"))), { onclose: () => res(false) });
      });
    }
    async function draw() {
      if (!L.supported()) return wrap.replaceChildren(h("p", { class: "hint" }, t("lk_unsupported")));
      if (!L.isEnabled()) return wrap.replaceChildren(row(t("lk_title"), t("lk_off"), h("button", { class: "btn small", onclick: async () => { if (await ask()) { toast(t("lk_on")); draw(); } } }, t("enable"))));
      const sel = h("select", { "aria-label": t("lk_after"), onchange: () => L.setMinutes(Number(sel.value)) }, [0, 1, 5, 15, 60].map((m) => h("option", { value: m, selected: m === L.getMinutes() }, m === 0 ? t("lk_always") : t("lk_min", { n: m }))));
      wrap.replaceChildren(row(t("lk_title"), t("lk_active"), h("button", { class: "btn ghost small", onclick: () => L.lockNowPublic() }, t("lk_now")), h("button", { class: "btn danger small", onclick: () => { L.clearPin(); draw(); } }, t("disable"))),
        h("div", { class: "field" }, h("label", null, t("lk_after")), sel, h("span", { class: "hint" }, t("lk_explain"))));
    }
    await draw(); return wrap;
  }
  async function security() {
    const u = S.user, box = h("div", { class: "stack" });
    const old = h("input", { type: "password", autocomplete: "current-password", placeholder: t("password"), "aria-label": t("password") }), nw = h("input", { type: "password", autocomplete: "new-password", placeholder: t("new_password"), "aria-label": t("new_password") });
    box.append(h("div", { class: "field" }, h("label", null, t("password")), pwField(old), pwField(nw), h("span", { class: "hint" }, t("password_rules"))),
      h("button", { class: "btn ghost small", onclick: async () => { try { await api.post("/api/password/change", { old_password: old.value, new_password: nw.value }); old.value = nw.value = ""; toast(t("password_changed")); } catch (e) { toast(errMsg(e.code, e.data), true); } } }, t("change_password")));
    // 2FA
    box.append(h("hr", { style: { border: 0, "border-block-start": "1px solid var(--line)" } }), h("div", { class: "row spread" }, h("div", null, h("div", { class: "t" }, t("twofa")), h("div", { class: "hint" }, u.totp_enabled ? t("twofa_on") : t("twofa_off"))),
      u.totp_enabled ? h("button", { class: "btn danger small", onclick: () => guarded(async (pw) => { await api.post("/api/2fa/disable", { password: pw }); draw(); }) }, t("disable"))
        : h("button", { class: "btn small", onclick: () => guarded(async (pw) => { const r = await api.post("/api/2fa/setup", { password: pw }); enable2fa(r.secret, r.uri); }) }, t("enable"))));
    const left = (await api.get("/api/recovery/remaining")).remaining;
    box.append(h("div", { class: "row spread" }, h("div", null, h("div", { class: "t" }, t("recovery_title")), h("div", { class: "hint" }, t("recovery_left", { n: left }))),
      h("button", { class: "btn ghost small", onclick: () => guarded(async (pw) => { const r = await api.post("/api/recovery/regenerate", { password: pw }); sheet(t("recovery_title"), h("div", { class: "stack" }, h("p", { class: "muted" }, t("recovery_blurb")), recoveryList(r.recovery_codes))); draw(); }) }, t("regenerate"))));
    if (window.__pwa) box.append(h("div", { class: "row spread" }, h("div", null, h("div", { class: "t" }, t("pwa_install")), h("div", { class: "hint" }, t("pwa_hint"))), h("button", { class: "btn small", onclick: async () => { const e = window.__pwa; window.__pwa = null; e.prompt(); await e.userChoice; draw(); } }, t("pwa_install"))));
    // قفل برنامه (PIN روی همین دستگاه)
    box.append(h("hr", { style: { border: 0, "border-block-start": "1px solid var(--line)" } }), await pinSection());
    // نشست‌ها
    const { sessions } = await api.get("/api/sessions");
    box.append(h("div", { class: "section-title" }, h("h3", null, t("devices")), sessions.length > 1 ? h("button", { class: "btn ghost small", onclick: async () => { await api.post("/api/sessions/revoke_others"); draw(); } }, t("revoke_others")) : null),
      h("div", { class: "list" }, sessions.map((s) => h("div", { class: "item" }, icon("gear"), h("div", { class: "grow" }, h("div", { class: "t" }, s.device + (s.current ? " · " + t("this_device") : "")), h("div", { class: "s" }, `${s.ip} · ${fmtDateTime(s.last_seen)}`)),
        s.current ? null : iconBtn("x", t("revoke"), async () => { await api.del("/api/sessions/" + s.id); draw(); })))));
    const { events } = await api.get("/api/audit");
    box.append(h("details", null, h("summary", { class: "muted" }, t("activity")), h("div", { class: "list" }, events.map((e) => h("div", { class: "item" }, h("div", { class: "grow" }, h("div", { class: "t" }, t("ev_" + e.event) === "ev_" + e.event ? e.event : t("ev_" + e.event)), h("div", { class: "s" }, `${e.ip || ""} · ${fmtDateTime(e.created_at)}`)))))));
    return section(t("security"), box);
  }
  function enable2fa(secret, uri) {
    const code = h("input", { type: "text", inputmode: "numeric", class: "ltr", placeholder: "123456", autocomplete: "one-time-code" }), err = h("p", { class: "error" });
    const s = sheet(t("twofa"), h("form", { class: "stack", onsubmit: async (e) => { e.preventDefault(); try { const r = await api.post("/api/2fa/enable", { code: code.value }); s.close(); sheet(t("recovery_title"), h("div", { class: "stack" }, h("p", { class: "muted" }, t("recovery_blurb")), recoveryList(r.recovery_codes))); draw(); } catch (x) { err.textContent = errMsg(x.code); } } },
      h("p", { class: "muted" }, t("twofa_blurb")), h("div", { class: "codebox", style: { "font-size": "18px", "letter-spacing": ".05em" } }, secret), h("div", { class: "row" }, h("button", { class: "btn ghost small", type: "button", onclick: () => copyText(secret) }, icon("copy"), t("copy")), h("a", { class: "btn ghost small", href: uri }, t("open_authenticator"))),
      h("div", { class: "field" }, h("label", null, t("code_2fa")), code), err, h("div", { class: "actions" }, h("button", { class: "btn", type: "submit" }, t("enable")))));
  }

  // ---------- تلگرام ----------
  function telegram() {
    const u = S.user, kids = [];
    if (!S.config.telegram_bot) return section("Telegram", h("p", { class: "muted" }, t("bot_missing")));
    if (u.tg_linked) {
      kids.push(h("p", { class: "muted" }, t("tg_linked")), sw(t("tg_notify"), u.tg_notify, (v) => api.patch("/api/profile", { tg_notify: v })));
      const hourSel = (key, label, hint) => {
        const sel = h("select", { "aria-label": label }, [...Array(24).keys()].map((x) => h("option", { value: String(x), selected: x === u[key] }, (x < 10 ? num(0) : "") + num(x) + ":" + num(0) + num(0))));
        sel.addEventListener("change", async () => { try { const r = await api.patch("/api/profile", { [key]: +sel.value }); Object.assign(S.user, r.user); toast(t("saved")); } catch (e) { toast(errMsg(e.code, e.data), true); } });
        return h("div", { class: "field" }, h("label", null, label), sel, h("span", { class: "hint" }, hint));
      };
      kids.push(hourSel("notify_hour", t("tg_hour_daily"), t("tg_hour_daily_hint")), hourSel("weekly_hour", t("tg_hour_weekly"), t("tg_hour_weekly_hint")));
      if (S.config.ai_available && S.space.ai_enabled) kids.push(sw(t("mood_alerts"), u.mood_alerts, (v) => api.patch("/api/profile", { mood_alerts: v }), t("mood_hint")));
      kids.push(h("button", { class: "btn danger small", onclick: async () => { await api.post("/api/telegram/unlink"); draw(); } }, t("disconnect")));
    } else {
      kids.push(h("p", { class: "muted" }, t("tg_blurb")), h("button", { class: "btn", onclick: async () => {
        const r = await api.post("/api/telegram/link"); window.open(r.link, "_blank", "noopener");
        const poll = setInterval(async () => { try { const d = await api.get("/api/me"); if (d.user.tg_linked) { clearInterval(poll); draw(); toast(t("tg_connected")); } } catch { clearInterval(poll); } }, 3000); setTimeout(() => clearInterval(poll), 600000);
      } }, t("connect_bot")));
    }
    return section("Telegram", ...kids);
  }

  // ---------- گروه‌های تلگرام ----------
  async function tgGroups() {
    const box = h("section", { class: "panel glass reveal" });
    let pollTimer = null;
    const stop = () => { clearInterval(pollTimer); pollTimer = null; };
    const paint = (groups) => {
      const rows = groups.map((gr) => h("div", { class: "tg-group" },
        h("div", { class: "row spread" }, h("strong", null, gr.title || String(gr.chat_id)),
          h("button", { class: "btn danger small", onclick: async () => { if (!(await confirmBox(t("tg_group_unlink_q")))) return; try { paint((await api.del("/api/tg/groups/" + gr.chat_id)).groups); } catch (e) { toast(errMsg(e.code, e.data), true); } } }, t("disconnect"))),
        sw(t("tg_group_daily"), gr.daily, async (v) => { try { await api.patch("/api/tg/groups/" + gr.chat_id, { daily: v }); } catch (e) { toast(errMsg(e.code, e.data), true); } }, t("tg_group_daily_hint")),
        h("div", { class: "row spread" }, h("span", null, t("tg_group_lang")),
          h("select", { onchange: async (e) => { try { await api.patch("/api/tg/groups/" + gr.chat_id, { lang: e.target.value }); } catch (er) { toast(errMsg(er.code, er.data), true); } } },
            [["fa", "فارسی"], ["en", "English"]].map(([v, l]) => h("option", { value: v, selected: v === gr.lang }, l))))));
      box.replaceChildren(h("h3", { style: { "margin-block-end": "12px" } }, t("tg_groups_title")), h("p", { class: "muted" }, t("tg_groups_blurb")),
        h("div", { class: "row wrap" }, h("button", { class: "btn", onclick: async () => {
          try {
            const r = await api.post("/api/tg/groups/code"); window.open(r.link, "_blank", "noopener"); stop();
            let n = 0; pollTimer = setInterval(async () => { try { const d = await api.get("/api/tg/groups"); if (d.groups.length !== groups.length) { stop(); paint(d.groups); toast(t("tg_group_connected")); } } catch { stop(); } if (++n > 100) stop(); }, 3000);
          } catch (e) { toast(errMsg(e.code, e.data), true); }
        } }, icon("plus"), t("tg_group_add")), h("button", { class: "btn ghost small", onclick: async () => { try { paint((await api.get("/api/tg/groups")).groups); } catch (e) { toast(errMsg(e.code, e.data), true); } } }, t("tg_group_refresh"))),
        groups.length ? h("div", { class: "stack", style: { "margin-block-start": "14px" } }, rows) : h("p", { class: "hint", style: { "margin-block-start": "12px" } }, t("tg_groups_empty")),
        h("p", { class: "hint" }, t("tg_groups_privacy")));
    };
    try { paint((await api.get("/api/tg/groups")).groups); } catch { paint([]); }
    return box;
  }

  // ---------- حذف حساب ----------
  function danger() {
    return section(t("danger"), h("p", { class: "muted small" }, t("delete_account_blurb")), h("div", { class: "row wrap" },
      h("button", { class: "btn ghost small", onclick: logout }, icon("logout"), t("logout")),
      h("button", { class: "btn danger small", onclick: async () => { if (!(await confirmBox(t("delete_account_q")))) return; guarded(async (pw) => { await api.post("/api/account/delete", { password: pw }); location.hash = ""; location.reload(); }); } }, t("delete_account"))));
  }
}
