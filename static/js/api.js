// لایه‌ی ارتباط با سرور: کوکی HttpOnly + هدر CSRF
export const S = { csrf: "", user: null, partner: null, space: null, invite: null, config: {} };

export class ApiError extends Error {
  constructor(status, data) { super(data?.error || "error"); this.status = status; this.code = data?.error || "error"; this.data = data || {}; }
}
let onUnauth = () => {};
export const setUnauthHandler = (fn) => { onUnauth = fn; };

let maintOn = false;
function showMaintenance() {                       // سایت از سمت مدیر خاموش شده: صفحه‌ی نگهداری + بررسی خودکار هر ۱۵ ثانیه
  if (maintOn) return; maintOn = true;
  const fa = (document.documentElement.lang || "fa").startsWith("fa");
  const d = document.createElement("div");
  d.style.cssText = "position:fixed;inset:0;z-index:99999;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:24px;text-align:center;background:#12101f;color:#f4efe6;font:600 16px Vazirmatn,sans-serif";
  d.dir = fa ? "rtl" : "ltr";
  d.innerHTML = `<div style="font-size:54px">🛠️</div><div style="font-size:21px;font-weight:800">${fa ? "الیزیوم در حال نگهداری است" : "Elysium is under maintenance"}</div><div style="opacity:.75;max-width:320px;line-height:1.9">${fa ? "به‌زودی برمی‌گردیم. این صفحه خودش دوباره امتحان می‌کند." : "We'll be back soon. This page retries on its own."}</div>`;
  document.body.appendChild(d);
  const iv = setInterval(async () => { try { const r = await fetch("/api/config", { credentials: "same-origin" }); if (r.status !== 503) { clearInterval(iv); location.reload(); } } catch {} }, 15000);
}

async function call(method, url, body, isForm = false) {
  const opt = { method, credentials: "same-origin", headers: {} };
  if (S.csrf) opt.headers["X-CSRF-Token"] = S.csrf;
  if (body !== undefined) {
    if (isForm) opt.body = body;
    else { opt.headers["Content-Type"] = "application/json"; opt.body = JSON.stringify(body); }
  }
  let res;
  try { res = await fetch(url, opt); } catch { throw new ApiError(0, { error: "network" }); }
  let data = {};
  try { data = await res.json(); } catch {
    if (res.ok && url.startsWith("/api/") && !(res.headers.get("content-type") || "").includes("json")) throw new ApiError(res.status, { error: "bad_response" });   // مثلاً هاست استاتیک
  }
  if (res.status === 503 && data.error === "maintenance") { showMaintenance(); throw new ApiError(503, data); }
  if (!res.ok) {
    if (res.status === 401 && !url.includes("/login") && !url.includes("/register") && !url.includes("/reset")) onUnauth();
    throw new ApiError(res.status, data);
  }
  return data;
}
export const api = {
  get: (u) => call("GET", u), post: (u, b = {}) => call("POST", u, b), put: (u, b = {}) => call("PUT", u, b),
  patch: (u, b = {}) => call("PATCH", u, b), del: (u) => call("DELETE", u), form: (u, fd) => call("POST", u, fd, true),
  async blobPost(u, b) {            // برای دانلود خروجی (zip)
    const r = await fetch(u, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", "X-CSRF-Token": S.csrf }, body: JSON.stringify(b) });
    if (!r.ok) throw new ApiError(r.status, await r.json().catch(() => ({})));
    return r.blob();
  },
};
export async function refreshMe() {
  const d = await api.get("/api/me");
  Object.assign(S, { csrf: d.csrf, user: d.user, partner: d.partner, space: d.space, invite: d.invite, config: d.config });
  return d;
}
