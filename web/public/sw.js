// Agamani's service worker: shows notifications, and lets the apps open with a weak connection.
// Menus, prices and orders are never served from here; they always come fresh from the server.

// Raise the number to throw away what phones have kept, for example after new icons or photos.
const KEPT = 4;
const PAGES = `agamani-pages-${KEPT}`,
  FILES = `agamani-files-${KEPT}`,
  PHOTOS = `agamani-photos-${KEPT}`;
const APPS = { restaurant: "/restaurant", rider: "/rider", admin: "/admin" };
/** The app an address belongs to: "/restaurant", "/rider", "/admin", or "/" for customers. */
const appOf = path => APPS[path.split("/")[1]] || "/";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", event =>
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (![PAGES, FILES, PHOTOS].includes(name)) await caches.delete(name);
      await self.clients.claim();
    })()
  )
);

async function trim(cache, limit) {
  const keys = await cache.keys();
  for (const key of keys.slice(0, Math.max(0, keys.length - limit))) await cache.delete(key);
}
/** Files whose names change with every release, and food photos: kept once fetched, the oldest dropped first. */
async function keep(request, name, limit) {
  const cache = await caches.open(name),
    hit = await cache.match(request);
  if (hit) return hit;
  const fresh = await fetch(request);
  if (fresh.ok) {
    await cache.put(request, fresh.clone());
    trim(cache, limit);
  }
  return fresh;
}
/** Pages: the newest when online, the last one seen when not. */
async function page(request, path) {
  const app = appOf(path),
    cache = await caches.open(PAGES);
  try {
    const fresh = await fetch(request);
    if (fresh.ok && path === app) cache.put(app, fresh.clone());
    return fresh;
  } catch (error) {
    const old = await cache.match(app);
    if (old) return old;
    throw error;
  }
}
self.addEventListener("fetch", event => {
  const { request } = event,
    url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/")) return;
  if (request.mode === "navigate") event.respondWith(page(request, url.pathname));
  else if (/^\/(assets|fonts)\//.test(url.pathname)) event.respondWith(keep(request, FILES, 120));
  else if (/^\/(food|icons)\//.test(url.pathname)) event.respondWith(keep(request, PHOTOS, 150));
});

const windows = () => self.clients.matchAll({ type: "window", includeUncontrolled: true });
self.addEventListener("push", event => {
  let message = {};
  try {
    message = event.data.json();
  } catch {}
  const url = message.url || "/",
    icon = { "/restaurant": "pot-ink", "/rider": "pot-leaf", "/admin": "pot-plain" }[appOf(url)] || "pot";
  event.waitUntil(
    (async () => {
      for (const client of await windows()) client.postMessage({ type: "poke" });
      await self.registration.showNotification(message.title || "Agamani", {
        body: message.body || "",
        icon: `/icons/${icon}-192.png`,
        badge: "/icons/pot-badge.png",
        tag: message.tag,
        renotify: !!message.tag,
        requireInteraction: !!message.ring,
        vibrate: message.ring ? [300, 120, 300, 120, 500] : [120],
        data: { url }
      });
    })()
  );
});
self.addEventListener("notificationclick", event => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", location.origin);
  event.waitUntil(
    (async () => {
      const open = await windows(),
        here =
          open.find(c => c.url === url.href) ||
          open.find(c => appOf(new URL(c.url).pathname) === appOf(url.pathname));
      if (!here) return self.clients.openWindow(url.href);
      await here.focus();
      if (here.url !== url.href) await here.navigate(url.href).catch(() => self.clients.openWindow(url.href));
    })()
  );
});
