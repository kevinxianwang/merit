const fixture = new URL(self.location.href).searchParams.has('fixture');
const cacheName = 'merit-shell-11' + (fixture ? '-fixture' : '');
const shell = [
  '/', '/index.html', '/entry.js', '/cloud.js', '/config.js', '/style.css', '/app.js', '/views.js', '/domain.js', '/seed.js', '/storage.js', '/study.js', '/capture.js',
  '/assets/boy.webp', '/assets/girl.webp', '/assets/fox.webp', '/assets/bunny.webp', '/assets/coin.webp',
  '/assets/twilight.webp', '/assets/flower-meadow.webp', '/assets/reverse.svg', '/assets/favicon.svg', '/assets/caprasimo.ttf',
  '/assets/twilight-study.webp', '/assets/twilight-my-sessions.webp',
  '/assets/flower-meadow-study.webp', '/assets/flower-meadow-my-sessions.webp',
  '/assets/boy-seated-reading.webp', '/assets/boy-seated.webp', '/assets/girl-seated-reading.webp', '/assets/girl-seated.webp',
  '/assets/goals-mountains.webp', '/assets/portrait-boy.webp', '/assets/portrait-girl.webp',
  ...(fixture ? ['sam','mia'].flatMap(id => [0,1,2,3].map(i => '/assets/replay-' + id + '-' + i + '.webp')) : ['/vendor/supabase.js'])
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
  if (event.request.method !== 'GET' || url.search || url.origin !== self.location.origin || !shell.includes(url.pathname)) return;
  event.respondWith(fetch(event.request).then(async response => {
    if (response.ok) {
      const cache = await caches.open(cacheName);
      await cache.put(event.request,response.clone()).catch(() => {});
    }
    return response;
  }).catch(async () => (await caches.match(event.request,{ignoreSearch:true})) ??
    (event.request.mode === 'navigate' ? await caches.match('/') : Response.error())));
});
