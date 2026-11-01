/* Only push events; private pages and responses are never cached. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));
self.addEventListener("push", event => {
  if (!event.data) return;
  let data;
  try { data = event.data.json(); } catch { return; }
  if (!["ticket", "guest"].includes(data.kind) || typeof data.id !== "string" || typeof data.access !== "string" || data.access.length > 1024) return;
  // Every push must show a notification: iPhone revokes a Home Screen app's subscription after
  // silent pushes. The server rechecks the ticket right before sending and pushes expire after 5 minutes.
  event.waitUntil(self.registration.showNotification(String(data.title || "Ranna"), {
    body: String(data.body || ""), icon: "/icons/ranna-192.png", badge: "/icons/ranna-192.png",
    tag: `caller:${data.kind}:${data.id}:${data.readyAt}`, data: { id: data.id, kind: data.kind, access: data.access },
    lang: data.language, dir: data.language === "ar" ? "rtl" : "ltr",
    // Ready/called stay on screen; progress updates (started, next, cancelled) behave like normal notifications.
    vibrate: data.urgent === 0 ? [200] : [200, 100, 200, 100, 400], requireInteraction: data.urgent !== 0,
  }));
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
    // Reuse an open Home Screen app window instead of opening the ticket in another browser.
    const open = windows[0];
    if (open && "navigate" in open) {
      try { const focused = await open.focus(); return await focused.navigate(url); } catch { /* Fall back to a new window. */ }
    }
    return self.clients.openWindow(url);
  })());
});
