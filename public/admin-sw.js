// Admin only (scope /admin/): shows new-order notifications sent by Web Push (lib/push.ts),
// even when no admin page is open. It caches nothing and never touches the guest menus.
// Tapping a notification opens (or focuses) that restaurant's Orders screen.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));

self.addEventListener("push", event => {
  let message = {};
  try { message = event.data ? event.data.json() : {}; } catch { message = { body: event.data ? event.data.text() : "" }; }
  const title = message.title || "New order";
  event.waitUntil(Promise.all([
    self.registration.showNotification(title, {
      body: message.body || "", tag: message.tag || "grwsure-order", renotify: true,
      icon: "/admin-icons/icon-192.png", badge: "/admin-icons/icon-192.png",
      data: { url: message.url || "/admin/" },
    }),
    // Open admin pages check for the order straight away.
    self.clients.matchAll({ type: "window", includeUncontrolled: true })
      .then(windows => windows.forEach(w => w.postMessage({ type: "new-order" }))),
  ]));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/admin/", self.location.origin).href;
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(windows => {
    const open = windows.find(w => w.url.startsWith(self.location.origin + "/admin/"));
    if (open) return open.focus().then(w => (w ?? open).navigate(url));
    return self.clients.openWindow(url);
  }));
});
