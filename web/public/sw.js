// Agamani's service worker: shows notifications, and lets the apps open with a weak connection.
// Menus, prices and orders are never served from here; they always come fresh from the server.
const SHELL = "agamani-shell-1", PHOTOS = "agamani-photos-1", PHOTO_LIMIT = 150;
const PAGES = { "/": "/", "/restaurant": "/restaurant", "/rider": "/rider", "/admin": "/admin" };

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", event =>
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (![SHELL, PHOTOS].includes(name)) await caches.delete(name);
      await self.clients.claim();
    })()
  )
);

async function trim(cache, limit) {
  const keys = await cache.keys();
  for (const key of keys.slice(0, Math.max(0, keys.length - limit))) await cache.delete(key);
}
/** Files whose names change with every release, and food photos: kept once fetched. */
async function keep(request, name, limit) {
  const cache = await caches.open(name), hit = await cache.match(request);
  if (hit) return hit;
  const fresh = await fetch(request);
  if (fresh.ok) {
    await cache.put(request, fresh.clone());
    if (limit) trim(cache, limit);
  }
  return fresh;
}
/** Pages: the newest when online, the last one seen when not. */
async function page(request, url) {
  const app = PAGES["/" + url.pathname.split("/")[1]] || "/", cache = await caches.open(SHELL);
  try {
    const fresh = await fetch(request);
    if (fresh.ok && url.pathname === app) cache.put(app, fresh.clone());
    return fresh;
  } catch (error) {
    const old = await cache.match(app);
    if (old) return old;
    throw error;
  }
}
self.addEventListener("fetch", event => {
  const { request } = event, url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/")) return;
  if (request.mode === "navigate") event.respondWith(page(request, url));
  else if (url.pathname.startsWith("/assets/")) event.respondWith(keep(request, SHELL));
  else if (/^\/(food|icons)\//.test(url.pathname)) event.respondWith(keep(request, PHOTOS, PHOTO_LIMIT));
});

self.addEventListener("push", event => {
  let message = {};
  try {
    message = event.data.json();
  } catch {}
  const app = PAGES["/" + (message.url || "/").split("/")[1]] || "/", icon = { "/": "customer", "/restaurant": "restaurant", "/rider": "rider", "/admin": "admin" }[app];
  event.waitUntil(
    (async () => {
      const open = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of open) client.postMessage({ type: "poke" });
      await self.registration.showNotification(message.title || "Agamani", {
        body: message.body || "", icon: `/icons/${icon}-192.png`, badge: "/icons/badge.png", tag: message.tag, renotify: !!message.tag, requireInteraction: !!message.ring, vibrate: message.ring ? [300, 120, 300, 120, 500] : [120], data: { url: message.url || "/" }
      });
    })()
  );
});
self.addEventListener("notificationclick", event => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", location.origin).href;
  event.waitUntil(
    (async () => {
      const open = await self.clients.matchAll({ type: "window", includeUncontrolled: true }), here = open.find(c => c.url === url) || open.find(c => new URL(c.url).pathname.split("/")[1] === new URL(url).pathname.split("/")[1]);
      if (!here) return self.clients.openWindow(url);
      await here.focus();
      if (here.url !== url) await here.navigate(url).catch(() => self.clients.openWindow(url));
    })()
  );
});
