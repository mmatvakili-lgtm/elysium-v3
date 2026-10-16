// Elysium — Service Worker: فقط برای اعلان گوشی (Web Push). هیچ کشی انجام نمی‌دهد.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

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
