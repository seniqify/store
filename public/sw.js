/* PocketLink service worker: app install + order alerts (20 December 2026).
 *
 * It does two things and nothing else:
 *   push               show the alert the server sent (supabase/functions/push-send)
 *   notificationclick  open, or bring forward, the page the alert is about
 *
 * There is deliberately NO fetch handler: pages, the shop and the dashboard
 * load exactly as they did before this file existed, straight from the network.
 * Nothing is cached here, so a deploy is never held back by an old copy.
 */
self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', (event) => { event.waitUntil(self.clients.claim()); });

self.addEventListener('push', (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch { d = { body: event.data ? event.data.text() : '' }; }
  const title = String(d.title || 'PocketLink');
  const options = {
    body: String(d.body || ''),
    icon: d.icon || '/pocketlink-app-192.png',
    badge: '/pocketlink-badge-96.png',
    tag: d.tag || undefined,
    renotify: Boolean(d.tag),
    silent: Boolean(d.silent),
    requireInteraction: d.kind === 'order',
    timestamp: Date.now(),
    data: { url: d.url || '/' },
  };
  event.waitUntil((async () => {
    await self.registration.showNotification(title, options);
    // The number on the app icon: new orders not opened yet.
    if (typeof d.badge === 'number' && self.navigator && self.navigator.setAppBadge) {
      try { await self.navigator.setAppBadge(d.badge); } catch { /* not supported here */ }
    }
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin);
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    // The very page: bring it forward.
    for (const c of wins) {
      if (c.url === target.href && 'focus' in c) return c.focus();
    }
    // A window on the same screen (the dashboard, the order page): go there in it.
    for (const c of wins) {
      const u = new URL(c.url);
      if (u.origin === target.origin && u.pathname === target.pathname && 'navigate' in c) {
        await c.focus();
        return c.navigate(target.href);
      }
    }
    return self.clients.openWindow(target.href);
  })());
});
