// Elysium — Service Worker: اعلان گوشی (Web Push) + پوسته‌ی آفلاین. فقط فایل‌های ثابت سایت (صفحه و /static/) کش می‌شوند، «network-first»؛
// هیچ پاسخ API، نامه، عکس یا داده‌ی کاربر کش نمی‌شود، پس بعد از خروج چیز خصوصی‌ای در کش نمی‌ماند.
const CACHE = "elysium-shell-v5-5";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE && k.startsWith("elysium-shell-")) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener("fetch", (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== self.location.origin) return;
  const shell = u.pathname === "/" || u.pathname === "/index.html" || u.pathname.startsWith("/static/");
  if (!shell) return;
  e.respondWith((async () => {
    try { const net = await fetch(r); if (net.ok) (await caches.open(CACHE)).put(r, net.clone()); return net; }
    catch { return (await caches.match(r)) || (r.mode === "navigate" ? await caches.match("/") || await caches.match("/index.html") : null) || new Response("Offline", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } }); }
  })());
});

self.addEventListener("push", (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch { d = { title: "Elysium", body: event.data ? event.data.text() : "" }; }
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    // اگر برنامه همین حالا جلوی چشم کاربر است، خودش اعلان درون‌برنامه نشان می‌دهد
    if (d.tag !== "feelings-test" && wins.some((w) => w.visibilityState === "visible" && w.focused)) {
      wins.forEach((w) => w.postMessage({ type: "push", id: d.id || 0 }));
      return;
    }
    await self.registration.showNotification(d.title || "Elysium", {
      body: d.body || "", tag: d.tag || "elysium", renotify: true, vibrate: [120, 60, 120],
      data: { url: d.url || "/", id: d.id || 0 },
    });
  })());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || "/", self.location.origin).href;
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const w of wins) {
      if (new URL(w.url).origin === self.location.origin && "focus" in w) {
        await w.focus(); w.postMessage({ type: "navigate", url }); return;
      }
    }
    await self.clients.openWindow(url);
  })());
});
