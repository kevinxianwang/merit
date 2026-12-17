const cacheName = 'merit-shell-2';
const shell = [
  '/', '/index.html', '/style.css', '/app.js', '/views.js', '/domain.js', '/seed.js', '/storage.js', '/study.js', '/capture.js',
  '/assets/boy.webp', '/assets/girl.webp', '/assets/fox.webp', '/assets/bunny.webp', '/assets/coin.webp',
  '/assets/twilight.webp', '/assets/flower-meadow.webp', '/assets/reverse.svg', '/assets/favicon.svg', '/assets/caprasimo.ttf',
  '/assets/goals-mountains.webp', '/assets/portrait-boy.webp', '/assets/portrait-girl.webp',
  ...['sam','mia'].flatMap(id => [0,1,2,3].map(i => '/assets/replay-' + id + '-' + i + '.webp'))
];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(shell)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('merit-shell-') && key !== cacheName)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || !shell.includes(url.pathname)) return;
  event.respondWith(fetch(event.request).then(async response => {
    if (response.ok) {
      const cache = await caches.open(cacheName);
      await cache.put(event.request,response.clone()).catch(() => {});
    }
    return response;
  }).catch(async () => (await caches.match(event.request,{ignoreSearch:true})) ??
    (event.request.mode === 'navigate' ? await caches.match('/') : Response.error())));
});
