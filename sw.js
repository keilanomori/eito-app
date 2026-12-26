/* オフライン対応：一度開けば電波がなくても使える。
 * 更新を出すときは VERSION を変える（変えなくても、ネット接続時は裏で最新を取得する）。 */
const VERSION = 'tanken-v2.0.0';
const FILES = [
  './', 'index.html', 'css/app.css', 'manifest.webmanifest',
  'js/data.js', 'js/learner.js', 'js/store.js', 'js/audio.js', 'js/mascot.js', 'js/celebrate.js', 'js/app.js',
  'fonts/klee-one-kana.woff2', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// stale-while-revalidate：キャッシュを即返し、裏で最新に更新
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then(async cache => {
    const hit = await cache.match(req, { ignoreSearch: true });
    const net = fetch(req).then(res => { if (res && res.ok) cache.put(req, res.clone()); return res; }).catch(() => hit);
    return hit || net;
  }));
});
