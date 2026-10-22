import { h, icon, toast, sheet, copyText, pwField } from "./ui.js";
import { t, setLang, lang, errMsg } from "./i18n.js";
import { api, ApiError, S } from "./api.js";

let stopArt = null;
export const stopAuthArt = () => { stopArt?.(); stopArt = null; };

/** نوار قدرت رمز + چک‌لیست زنده زیر فیلد رمز (فقط راهنمایی؛ قانون واقعی را سرور اجرا می‌کند: حداقل ۱۰ نویسه) */
export function pwMeter(input, getName = () => "") {
  const bar = h("div", { class: "pw-bar" }, h("i")), label = h("span", { class: "pw-label" }), list = h("ul", { class: "pw-list" });
  const rules = [["pw_len", (v) => v.length >= 10], ["pw_words", (v) => /\s/.test(v) || v.length >= 16], ["pw_mix", (v) => [/[a-z\u0600-\u06ff]/, /[A-Z]/, /\d/, /[^\w\s\u0600-\u06ff]/].filter((r) => r.test(v)).length >= 2],
    ["pw_name", (v) => { const n = String(getName()).toLowerCase(); return !n || n.length < 3 || !v.toLowerCase().includes(n); }]];
  const upd = () => {
    const v = input.value, ok = rules.map(([, f]) => f(v)), score = v ? (ok[0] ? 1 : 0) + (ok[1] ? 1 : 0) + (ok[2] ? 1 : 0) + (ok[3] ? 0 : -1) + (v.length >= 14 ? 1 : 0) : 0, lvl = Math.max(0, Math.min(3, score - (ok[0] ? 0 : 1)));
    bar.firstChild.style.width = v ? [25, 50, 75, 100][lvl] + "%" : "0%"; bar.dataset.lvl = v ? lvl : ""; label.textContent = v ? t("pw_level_" + lvl) : "";
    list.replaceChildren(...rules.map(([k], i) => h("li", { class: ok[i] ? "ok" : "" }, ok[i] ? "✓ " : "○ ", t(k))));
  };
  input.addEventListener("input", upd); upd();
  return h("div", { class: "pw-meter" }, bar, label, list, h("p", { class: "hint" }, t("pw_tip")));
}

export const COLORS = ["#F97B22", "#A8C99A", "#FFD76A", "#7CC4FF", "#D79BFF", "#FF9BC2"];

export function colorPicker(value, onchange) {
  const wrap = h("div", { class: "swatches", role: "radiogroup", "aria-label": t("star_color") });
  let cur = value;
  const draw = () => { wrap.replaceChildren(...COLORS.map((c) => h("button", { type: "button", class: "swatch", role: "radio", "aria-checked": String(c === cur), "aria-label": c, style: { "--c": c },
    onclick: () => { cur = c; onchange?.(c); draw(); } }))); };
  draw();
  return { el: wrap, get value() { return cur; } };
}

function art() {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 600 700"); svg.setAttribute("preserveAspectRatio", "xMidYMid slice");
  svg.innerHTML = `<defs><linearGradient id="g" x1="0" x2="1"><stop offset="0" stop-color="#FF8A7A"/><stop offset="1" stop-color="#7CC4FF"/></linearGradient></defs>
    <path d="M150 430 Q300 250 450 300" fill="none" stroke="url(#g)" stroke-width="3" stroke-linecap="round"/>
    <circle cx="150" cy="430" r="14" fill="#FF8A7A"/><circle cx="450" cy="300" r="14" fill="#7CC4FF"/>
    <circle cx="150" cy="430" r="34" fill="#FF8A7A" opacity=".12"/><circle cx="450" cy="300" r="34" fill="#7CC4FF" opacity=".12"/>`;
  return svg;
}

export function renderAuth(root, onDone, mode0 = "login") {
  let mode = mode0 === "register" && S.config.registration_open !== false ? "register" : "login", need2fa = false;
  const box = h("div", { class: "auth-box" });
  const draw = () => { box.replaceChildren(mode === "login" ? loginForm() : registerForm()); };

  function tabs() {
    return h("div", { class: "seg auth-tabs", role: "tablist" },
      h("button", { role: "tab", "aria-selected": String(mode === "login"), onclick: () => { mode = "login"; need2fa = false; draw(); } }, t("login")),
      S.config.registration_open !== false ? h("button", { role: "tab", "aria-selected": String(mode === "register"), onclick: () => { mode = "register"; draw(); } }, t("register")) : null);
  }

  function loginForm() {
    const u = h("input", { type: "text", autocomplete: "username", autocapitalize: "none", spellcheck: "false", required: true });
    const p = h("input", { type: "password", autocomplete: "current-password", required: true });
    const code = h("input", { type: "text", inputmode: "text", autocomplete: "one-time-code", placeholder: "123456", class: "ltr" });
    const err = h("p", { class: "error", role: "alert" });
    const btn = h("button", { class: "btn", type: "submit" }, t("login"));
    const form = h("form", { class: "stack", onsubmit: async (e) => {
      e.preventDefault(); err.textContent = ""; btn.disabled = true;
      try {
        const r = await api.post("/api/login", { username: u.value, password: p.value, code: need2fa ? code.value : undefined });
        if (r.need_2fa) { need2fa = true; draw(); return; }
        S.csrf = r.csrf; onDone();
      } catch (ex) { err.textContent = errMsg(ex.code, ex.data); } finally { btn.disabled = false; }
    } },
      h("div", { class: "field" }, h("label", null, t("username")), u),
      h("div", { class: "field" }, h("label", null, t("password")), pwField(p)),
      need2fa ? h("div", { class: "field" }, h("label", null, t("code_2fa")), code, h("span", { class: "hint" }, t("code_2fa_hint"))) : null,
      err, btn,
      h("button", { type: "button", class: "btn ghost small", onclick: resetSheet }, t("forgot")));
    return h("div", null, h("h1", null, t("welcome_back")), h("p", { class: "muted" }, t("tagline")), tabs(), form);
  }

  function registerForm() {
    const u = h("input", { type: "text", autocomplete: "username", autocapitalize: "none", spellcheck: "false", required: true, class: "ltr", placeholder: "a-z 0-9 _ ." });
    const dn = h("input", { type: "text", maxlength: 40, required: true });
    const p = h("input", { type: "password", autocomplete: "new-password", required: true, minlength: 10 });
    const inv = h("input", { type: "text", class: "ltr", placeholder: "XXXXX-XXXXX", autocapitalize: "characters" });
    const hashCode = (location.hash.match(/^#\/join\/([A-Za-z0-9-]+)/) || [])[1];
    if (hashCode) inv.value = hashCode;
    const cp = colorPicker(hashCode ? COLORS[1] : COLORS[0]);       // نارنجی برای اولی، سبز برای دعوت‌شده (هویت برند)
    const err = h("p", { class: "error", role: "alert" });
    const btn = h("button", { class: "btn", type: "submit" }, t("create_account"));
    const form = h("form", { class: "stack", onsubmit: async (e) => {
      e.preventDefault(); err.textContent = ""; btn.disabled = true;
      try {
        const r = await api.post("/api/register", { username: u.value, display_name: dn.value, password: p.value, color: cp.value, lang: lang(),
          tz: Intl.DateTimeFormat().resolvedOptions().timeZone, invite_code: inv.value || undefined });
        S.csrf = r.csrf; showRecovery(r.recovery_codes, onDone);
      } catch (ex) { err.textContent = errMsg(ex.code, ex.data); } finally { btn.disabled = false; }
    } },
      h("div", { class: "field" }, h("label", null, t("display_name")), dn),
      h("div", { class: "field" }, h("label", null, t("username")), u),
      h("div", { class: "field" }, h("label", null, t("password")), pwField(p), h("span", { class: "hint" }, t("password_rules")), pwMeter(p, () => u.value)),
      h("div", { class: "field" }, h("label", null, t("star_color")), cp.el, h("span", { class: "hint" }, t("star_color_hint"))),
      h("div", { class: "field" }, h("label", null, t("invite_optional")), inv),
      err, btn);
    return h("div", null, h("h1", null, t("create_account")), h("p", { class: "muted" }, t("register_blurb")), tabs(), form);
  }

  function resetSheet() {
    const u = h("input", { type: "text", class: "ltr", autocapitalize: "none" }), rc = h("input", { type: "text", class: "ltr", placeholder: "XXXX-XXXX-XXXX" });
    const np = h("input", { type: "password", autocomplete: "new-password" }), err = h("p", { class: "error" });
    const s = sheet(t("forgot"), h("form", { class: "stack", onsubmit: async (e) => {
      e.preventDefault(); err.textContent = "";
      try { await api.post("/api/password/reset", { username: u.value, recovery_code: rc.value, new_password: np.value }); s.close(); toast(t("password_reset_ok")); }
      catch (ex) { err.textContent = errMsg(ex.code, ex.data); }
    } },
      h("p", { class: "muted small" }, t("reset_blurb")),
      h("div", { class: "field" }, h("label", null, t("username")), u),
      h("div", { class: "field" }, h("label", null, t("recovery_code")), rc),
      h("div", { class: "field" }, h("label", null, t("new_password")), pwField(np), pwMeter(np, () => u.value)), err,
      h("div", { class: "actions" }, h("button", { class: "btn", type: "submit" }, t("save")))));
  }

  draw();
  stopAuthArt();
  const nebEl = h("div", { class: "sky-neb", "aria-hidden": "true" }), planetEl = h("div", { class: "sky-planet", "aria-hidden": "true" }), slideEl = h("div", { class: "sky-slide", role: "img", "aria-label": t("sky_label") });
  const brand = h("div", { class: "auth-brand" }, icon("star"), h("span", null, "ELYSIUM"));
  root.replaceChildren(h("div", { class: "auth auth7" },
    h("div", { class: "auth-art" }, nebEl, planetEl, slideEl, h("p", { class: "auth-line" }, t("art_line"))),
    h("div", { class: "auth-form" }, brand, box,
      h("button", { class: "btn ghost small", style: { "margin-block-start": "22px" }, onclick: () => { setLang(lang() === "fa" ? "en" : "fa"); renderAuth(root, onDone, mode); } }, lang() === "fa" ? "English" : "فارسی"))));
  let dead = false;
  import("./v7.js").then(({ Art, Cosmos, Slide }) => {
    if (dead) return;
    Art.nebula(nebEl, { seed: 7, pal: "ember", w: 480, h: 300, dens: 1, stars: 0, bright: .6 });
    planetEl.append(Cosmos.planet({ kind: "ember", size: 170, seed: 5, tilt: -14 , speed: 1.5}));
    Slide(slideEl, { labels: ["ا", "س"], colors: ["249,123,34", "168,201,154"] }); slideEl.setState("together");
    stopArt = () => { dead = true; slideEl.stop?.(); };
  });
  stopArt = () => { dead = true; };
}

export function recoveryList(codes) {
  return h("div", null, h("div", { class: "recovery" }, codes.map((c) => h("span", null, c))),
    h("div", { class: "row wrap", style: { "margin-block-start": "12px" } },
      h("button", { class: "btn ghost small", type: "button", onclick: () => copyText(codes.join("\n")) }, icon("copy"), t("copy")),
      h("button", { class: "btn ghost small", type: "button", onclick: () => {
        const a = h("a", { href: URL.createObjectURL(new Blob([codes.join("\n")], { type: "text/plain" })), download: "elysium-recovery-codes.txt" }); a.click(); } }, icon("download"), t("download"))));
}

export function showRecovery(codes, done) {
  const ok = h("input", { type: "checkbox" });
  const go = h("button", { class: "btn", disabled: true, onclick: () => { s.close(); done(); } }, t("continue"));
  ok.addEventListener("change", () => { go.disabled = !ok.checked; });
  const s = sheet(t("recovery_title"), h("div", { class: "stack" }, h("p", { class: "muted" }, t("recovery_blurb")), recoveryList(codes),
    h("label", { class: "row" }, ok, t("recovery_saved")), h("div", { class: "actions" }, go)), { locked: true });   // با کلیک بیرون بسته نمی‌شود
}
