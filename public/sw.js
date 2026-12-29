/* GTU Halısaha — web bildirimi servis çalışanı. Sadece bildirim gösterir ve tıklanınca sayfayı açar;
   önbellekleme yapmaz (sayfalar her zaman sunucudan güncel gelir). */

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "GTU Halısaha", body: event.data ? event.data.text() : "" };
  }
  // Yalnızca aynı site içindeki yollara gidilir.
  let url = "/";
  try {
    const u = new URL(String(data.url || "/"), self.location.origin);
    if (u.origin === self.location.origin) url = u.pathname + u.search;
  } catch {
    // bozuk adres: ana sayfa
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "GTU Halısaha", {
      body: data.body || "",
      tag: data.tag,
      icon: "/icon.png",
      badge: "/icon.png",
      data: { url },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if (client.url.startsWith(self.location.origin) && "focus" in client) {
          client.navigate(target);
          return client.focus();
        }
      }
      return self.clients.openWindow(target);
    })
  );
});
