// Cloudflare Pages Functions: /api/* و /hooks/* را به سرور پایتون (PythonAnywhere) می‌فرستد؛ هم‌ارز proxy نتلیفای.
// متغیر محیطی ELYSIUM_BACKEND (مثل https://USERNAME.pythonanywhere.com) در تنظیمات Cloudflare Pages گذاشته می‌شود.
export async function proxy({ request, env }) {
  const u = new URL(request.url), base = (env.ELYSIUM_BACKEND || "").replace(/\/+$/, "");
  if (!base.startsWith("https://")) return new Response("ELYSIUM_BACKEND is not set", { status: 500 });
  return fetch(new Request(base + u.pathname + u.search, request), { redirect: "manual" });
}
