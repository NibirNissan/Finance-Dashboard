// Service worker for the installable app.
//
// It only ever stores build assets (content-hashed, so never stale), icons and
// the offline page. API and Clerk responses are personal, and pages must pick
// up new deploys, so those always come from the network and are never cached.

const CACHE = "app-shell-v1";
const MAX_ENTRIES = 60;

const scopePath = new URL(self.registration.scope).pathname;
const OFFLINE_URL = `${scopePath}offline.html`;
const PRECACHE = [OFFLINE_URL, `${scopePath}icons/icon-192.png`];
const CACHEABLE_PREFIXES = [`${scopePath}assets/`, `${scopePath}icons/`];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) =>
        cache.addAll(PRECACHE.map((url) => new Request(url, { cache: "reload" }))),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith(`${scopePath}api/`)) return;

  if (request.mode === "navigate") {
    // While online, leave page loads to the browser: a fetch() from here is sent
    // without `Sec-Fetch-Dest: document`, which Clerk's server-side handshake needs.
    if (navigator.onLine) return;
    event.respondWith(
      fetch(request).catch(async () => (await caches.match(OFFLINE_URL)) ?? Response.error()),
    );
    return;
  }

  if (CACHEABLE_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))) {
    event.respondWith(cacheFirst(event));
  }
});

async function cacheFirst(event) {
  const cache = await caches.open(CACHE);
  const cached = await cache.match(event.request);
  if (cached) return cached;

  const response = await fetch(event.request);
  // After a deploy the server answers a removed asset with index.html (200).
  const isHtml = response.headers.get("content-type")?.includes("text/html");
  if (response.status === 200 && !isHtml) {
    const copy = response.clone();
    event.waitUntil(
      cache
        .put(event.request, copy)
        .then(() => trim(cache))
        .catch(() => {}),
    );
  }
  return response;
}

// Drop the oldest assets left behind by earlier deploys.
async function trim(cache) {
  const precached = new Set(PRECACHE);
  const keys = (await cache.keys()).filter(
    (request) => !precached.has(new URL(request.url).pathname),
  );
  await Promise.all(
    keys.slice(0, Math.max(0, keys.length - MAX_ENTRIES)).map((key) => cache.delete(key)),
  );
}

// ── Bill reminders ──────────────────────────────────────────────────────────

self.addEventListener("push", (event) => {
  // Browsers require every push to show something, even an unreadable one
  let message = { title: "Expense Tracker", body: "", path: "" };
  try {
    message = { ...message, ...event.data.json() };
  } catch {
    // keep the plain message
  }
  event.waitUntil(
    self.registration.showNotification(message.title, {
      body: message.body,
      icon: `${scopePath}icons/icon-192.png`,
      tag: "bill-reminder", // a newer reminder replaces one still on screen
      renotify: true,
      data: { path: message.path },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.path ?? "", self.registration.scope).href;
  event.waitUntil(openApp(url));
});

async function openApp(url) {
  const [open] = await self.clients.matchAll({ type: "window" });
  if (!open) return self.clients.openWindow(url);
  await open.focus();
  if (open.url !== url) await open.navigate(url);
}
