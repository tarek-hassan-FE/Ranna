/* Only push events; private pages and responses are never cached. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));
self.addEventListener("push", event => {
  if (!event.data) return;
  event.waitUntil((async () => {
    let data;
    try { data = event.data.json(); } catch { return; }
    if (!["ticket", "guest"].includes(data.kind) || typeof data.id !== "string" || typeof data.access !== "string" || data.access.length > 1024 || typeof data.readyAt !== "number" || Date.now() - data.readyAt > 300000) return;
    // Suppress a delayed push if the order has since been collected, corrected, or noted.
    try {
      const response = await fetch(`/api/alerts?kind=${data.kind}&id=${encodeURIComponent(data.id)}&access=${encodeURIComponent(data.access)}`, { credentials: "include", cache: "no-store", signal: AbortSignal.timeout(3000) });
      if ([401,403,404].includes(response.status)) return;
      if (response.ok) {
        const current = await response.json();
        if (!current.event || current.event.readyAt !== data.readyAt) return;
      }
    } catch { /* The encrypted push still works if the ticket endpoint is temporarily offline. */ }
    await self.registration.showNotification(data.title, {
      body: data.body, icon: "/icons/ranna-192.png", badge: "/icons/ranna-192.png",
      tag: `caller:${data.kind}:${data.id}:${data.readyAt}`, data: { id: data.id, kind: data.kind, access: data.access },
      lang: data.language, dir: data.language === "ar" ? "rtl" : "ltr",
      vibrate: [200, 100, 200, 100, 400], requireInteraction: true,
    });
  })());
});
self.addEventListener("notificationclick", event => {
  event.notification.close();
  const data = event.notification.data;
  if (!data || !["ticket", "guest"].includes(data.kind) || typeof data.id !== "string" || typeof data.access !== "string" || data.access.length > 1024) return;
  const url = new URL(`/?view=${data.kind}&id=${encodeURIComponent(data.id)}&access=${encodeURIComponent(data.access)}`, self.location.origin).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const existing = windows.find(client => client.url === url);
    if (existing) return existing.focus();
    return self.clients.openWindow(url);
  })());
});
