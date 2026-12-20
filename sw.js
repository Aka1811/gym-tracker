/*
  Service worker: lets the app open without internet, like a real app.
  Network first (so you get the newest version when online), the saved copy
  when offline or when the network takes longer than 3 seconds.

  When you change the app, bump VERSION so old caches are cleaned up.
  Your data isn't here: workouts are in localStorage, photos in IndexedDB.
*/
const VERSION = 'v2';
const CACHE = `gym-tracker-${VERSION}`;

const FILES = [
  './', 'index.html', 'manifest.webmanifest',
  'css/tokens.css', 'css/base.css', 'css/components.css', 'css/gym.css',
  'js/app.js', 'js/store.js', 'js/storage.js', 'js/photos.js', 'js/dates.js', 'js/format.js', 'js/nav.js',
  'js/rest.js', 'js/backup.js', 'js/pwa.js',
  'js/ui/dom.js', 'js/ui/icons.js', 'js/ui/sheet.js', 'js/ui/toast.js', 'js/ui/chart.js', 'js/ui/theme.js',
  'js/views/workout.js', 'js/views/calendar.js', 'js/views/progress.js', 'js/views/routines.js',
  'js/views/picker.js', 'js/views/photoSheets.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png', 'icons/favicon-32.png',
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.allSettled(FILES.map(f => cache.add(new Request(f, { cache: 'reload' }))));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

const timeout = ms => new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms));

self.addEventListener('fetch', event => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.includes('/tests/')) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const res = await Promise.race([fetch(req), timeout(3000)]);
      if (res.ok) cache.put(req, res.clone());
      return res;
    } catch {
      const hit = await cache.match(req, { ignoreSearch: true })
        ?? (req.mode === 'navigate' ? await cache.match('index.html') : undefined);
      return hit ?? Response.error();
    }
  })());
});
