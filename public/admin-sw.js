// Admin only (scope /admin/): lets phones show "New order" notifications, which Android
// browsers allow only through a service worker. It caches nothing and never touches the
// guest menus. Tapping a notification opens (or focuses) the restaurant's Orders screen.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));
self.addEventListener("notificationclick", event => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/admin/", self.location.origin).href;
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(windows => {
    const open = windows.find(w => w.url.startsWith(self.location.origin + "/admin/"));
    if (open) return open.focus().then(w => (w ?? open).navigate(url));
    return self.clients.openWindow(url);
  }));
});
