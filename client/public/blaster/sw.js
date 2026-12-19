/* A11y-blaster offline support: keeps the game, its art and its fonts so it plays without a connection. */
const CACHE = 'a11yblaster-arcade-v1';
const CORE = [
  './', 'index.html', 'manifest.webmanifest', 'arcade-net.js',
  'assets/fountain.png', 'assets/mall_fountain.png', 'assets/mall_plant.png', 'assets/overlay.png',
  'assets/popup.png', 'assets/remediator.png', 'assets/skyline.jpg', 'assets/tree.png',
  'assets/door_city.png', 'assets/door_indoor.png', 'assets/mall_bench.png', 'assets/office_desk.png', 'assets/reading_table.png',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png'
];
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('a11yblaster-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // The page itself: try the network first so updates arrive, fall back to the saved copy offline.
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(res => {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put('index.html', copy));
      return res;
    }).catch(() => caches.match('index.html')));
    return;
  }
  // Fonts: keep a copy the first time they load.
  if (FONT_HOSTS.includes(url.hostname)) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(req, copy));
      return res;
    })));
    return;
  }
  // Game files: saved copy first. Only files inside the game's own folder: the Arcade's
  // live server traffic (/socket.io/, /api/) must always go to the network.
  if (url.origin === self.location.origin && req.url.startsWith(self.registration.scope)) {
    e.respondWith(caches.match(req, {ignoreSearch: true}).then(hit => hit || fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    })));
  }
});
