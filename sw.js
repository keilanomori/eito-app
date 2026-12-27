/* オフライン対応：一度開けば電波がなくても使える。
 * 更新を出すときは VERSION を変える → iPad では次にホーム画面へ戻ったとき自動で新しい版に切り替わる。
 * 古い版のキャッシュ（v3 までの音声キャッシュ tanken-voice を含む）は、有効になったときに削除する。 */
const VERSION = 'tanken-v4.0.0';
const FILES = [
  './', 'index.html', 'css/app.css', 'manifest.webmanifest',
  'js/data.js', 'js/learner.js', 'js/store.js', 'js/audio.js', 'js/mascot.js', 'js/celebrate.js', 'js/app.js',
  'fonts/klee-one-kana.woff2', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(VERSION);
    await Promise.all(FILES.map(f => fetch(new Request(f, { cache: 'reload' })).then(r => { if (!r.ok) throw new Error(f); return c.put(f, r); })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VERSION) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;

  // 画面：ネット優先（つながらなければキャッシュ）
  if (req.mode === 'navigate') {
    e.respondWith(caches.open(VERSION).then(async c => {
      try {
        const res = await fetch(req, { cache: 'no-cache' });
        if (res.ok) c.put('index.html', res.clone());
        return res;
      } catch (err) {
        return (await c.match(req, { ignoreSearch: true })) || (await c.match('index.html')) || Response.error();
      }
    }));
    return;
  }

  // それ以外：キャッシュを即返し、裏で最新に更新
  e.respondWith(caches.open(VERSION).then(async cache => {
    const hit = await cache.match(req, { ignoreSearch: true });
    const net = fetch(req).then(res => { if (res && res.ok) cache.put(req, res.clone()); return res; }).catch(() => hit);
    return hit || net;
  }));
});
