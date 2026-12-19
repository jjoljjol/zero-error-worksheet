const CACHE = 'aiorsi-zero-error-worksheet-v0.2.4';
const SHELL = [
  './', './index.html', './styles.css?v=0.2.4', './app.js?v=0.2.4', './app-core.js', './i18n.js',
  './rng-core.js', './wordsearch-core.js', './maze-core.js', './math-core.js', './worksheet-core.js',
  './data/themes.json', './manifest.webmanifest', './icon.svg', './icon-192.png', './icon-512.png',
  './privacy.html', './terms.html',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(
    fetch(req).then((res) => {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((cache) => cache.put(req, copy));
      }
      return res;
    }).catch(async () => {
      const cached = await caches.match(req);
      if (cached) return cached;
      if (req.mode === 'navigate') {
        const shell = await caches.match('./index.html');
        if (shell) return shell;
      }
      return Response.error();
    }),
  );
});
