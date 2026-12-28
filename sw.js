const CACHE = 'snle-v1';
const FILES = ['./', 'index.html', 'styles.css', 'app.js', 'logic.js', 'questions.js', 'cheatsheet.js', 'whynot.js', 'motion.js', 'dialog.js', 'manifest.webmanifest', 'icon.svg', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

// Network first, so a new deploy shows at once; the saved copy is only for offline use.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(answer(e));
});

async function answer(e) {
  const saved = await caches.match(e.request, { ignoreSearch: true });
  try {
    // A stalled connection gives up only when there is a saved copy to show instead.
    const response = await fetch(e.request, { cache: 'no-cache', signal: saved ? AbortSignal.timeout(8000) : undefined });
    if (!response.ok) return saved ?? response;
    const copy = response.clone();
    e.waitUntil(caches.open(CACHE).then((cache) => cache.put(e.request, copy)));
    return response;
  } catch {
    return saved ?? Response.error();
  }
}
