// Shows bridge alerts, even when the site is closed.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let msg = {};
  try { msg = event.data.json(); } catch { /* show the default text */ }
  event.waitUntil(self.registration.showNotification(msg.title || "Little River Swing Bridge", {
    body: msg.body || "The bridge gates changed.",
    icon: "/icons/icon-192.png",
    tag: msg.tag || "bridge", // a new alert replaces the old one
    renotify: true, // and still makes a sound
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    return open ? open.focus() : self.clients.openWindow("/");
  })());
});
