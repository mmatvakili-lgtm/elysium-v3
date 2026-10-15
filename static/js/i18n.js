import { STR } from "./strings.js";
let L = "fa";
export const lang = () => L;
export function setLang(l) {
  L = STR[l] ? l : "fa";
  const r = document.documentElement;
  r.lang = L; r.dir = L === "fa" ? "rtl" : "ltr";
  try { localStorage.setItem("lang", L); } catch {}
}
export function t(key, vars) {
  let s = STR[L]?.[key] ?? STR.fa[key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, v);
  return s;
}
export function errMsg(code, data = {}) {
  const k = "e_" + code;
  const m = STR[L]?.[k] ?? STR.fa[k];
  return m ? m.replaceAll("{n}", data.retry_minutes ?? data.attempts_left ?? "") : t("e_generic");
}
