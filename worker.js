// Cloudflare Workers: /api/* و /hooks/* را به سرور پایتون (ELYSIUM_BACKEND) می‌فرستد؛ بقیه فایل‌های ثابت dist/ هستند.
export default {
  async fetch(request, env) {
    const u = new URL(request.url), base = (env.ELYSIUM_BACKEND || "").replace(/\/+$/, "");
    if (u.pathname.startsWith("/api/") || u.pathname.startsWith("/hooks/")) {
      if (!base.startsWith("https://")) return new Response("ELYSIUM_BACKEND is not set", { status: 500 });
      return fetch(new Request(base + u.pathname + u.search, request), { redirect: "manual" });
    }
    return env.ASSETS.fetch(request);
  },
};
