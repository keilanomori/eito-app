/* オフライン対応：一度開けば電波がなくても使える。
 * 更新を出すときは VERSION を変える → iPad では次にホーム画面へ戻ったとき自動で新しい版に切り替わる。
 *
 * キャッシュは2つ：
 *   tanken-v…   … プログラム・画面・フォント（版ごとに作り直し、古い版は削除）
 *   tanken-voice … 音声 mp3（ファイル名が内容のハッシュなので不変）。
 *                  今の voice/*.json に載っていない古い音声は、更新時に削除する。 */
const VERSION = 'tanken-v3.0.0';
const VOICE = 'tanken-voice';
const FILES = [
  './', 'index.html', 'css/app.css', 'manifest.webmanifest',
  'js/data.js', 'js/learner.js', 'js/store.js', 'js/audio.js', 'js/mascot.js', 'js/celebrate.js', 'js/app.js',
  'fonts/klee-one-kana.woff2', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];

const fresh = url => fetch(new Request(url, { cache: 'reload' }));

/** 音声の目録を取り、今使う mp3 の一覧を返す（既定の声だけ / 全部） */
async function voiceLists(cache) {
  const res = await fresh('voice/index.json');
  if (!res.ok) throw new Error('index');
  await cache.put('voice/index.json', res.clone());
  const idx = await res.json();
  const all = new Set(), defaults = new Set();
  for (const kind of ['learn', 'cheer']) {
    for (const v of idx[kind] || []) {
      const url = 'voice/' + v.id + '/' + kind + '.json';
      const r = await fresh(url);
      if (!r.ok) continue;
      await cache.put(url, r.clone());
      const m = await r.json();
      for (const k in m.clips) {
        const f = new URL('voice/' + v.id + '/' + m.clips[k].f, self.registration.scope).href;
        all.add(f);
        if (v.id === idx.defaults[kind]) defaults.add(f);
      }
    }
  }
  return { all, defaults };
}

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const app = await caches.open(VERSION);
    await Promise.all(FILES.map(f => fresh(f).then(r => { if (!r.ok) throw new Error(f); return app.put(f, r); })));
    // 既定の声はインストール時に全部入れる（失敗してもアプリ自体は動く。足りない音声は端末の読み上げで補う）
    try {
      const { defaults } = await voiceLists(app);
      const vc = await caches.open(VOICE);
      const have = new Set((await vc.keys()).map(r => r.url));
      const need = [...defaults].filter(u => !have.has(u));
      const worker = async () => { while (need.length) { const u = need.pop(); try { const r = await fetch(u); if (r.ok) await vc.put(u, r); } catch (err) { /* 後で取得 */ } } };
      await Promise.all([worker(), worker(), worker(), worker()]);
    } catch (err) { /* 音声なしでも続行 */ }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VERSION && k !== VOICE) await caches.delete(k);
    // 古い声・作り直した音声を消す（iPad に旧音声が残らないように）
    try {
      const app = await caches.open(VERSION);
      const idx = await (await app.match('voice/index.json')).json();
      const keep = new Set();
      for (const kind of ['learn', 'cheer']) for (const v of idx[kind] || []) {
        const r = await app.match('voice/' + v.id + '/' + kind + '.json');
        if (!r) continue;
        const m = await r.json();
        for (const k in m.clips) keep.add(new URL('voice/' + v.id + '/' + m.clips[k].f, self.registration.scope).href);
      }
      const vc = await caches.open(VOICE);
      for (const req of await vc.keys()) if (!keep.has(req.url)) await vc.delete(req);
    } catch (err) { /* noop */ }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;

  // 音声 mp3：キャッシュ優先（不変ファイル）
  if (url.pathname.includes('/voice/') && url.pathname.endsWith('.mp3')) {
    e.respondWith(caches.open(VOICE).then(async c => {
      const hit = await c.match(req, { ignoreSearch: true });
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) c.put(req, res.clone());
      return res;
    }));
    return;
  }

  // 画面と音声の目録：ネット優先（つながらなければキャッシュ）
  if (req.mode === 'navigate' || url.pathname.endsWith('.json')) {
    e.respondWith(caches.open(VERSION).then(async c => {
      try {
        const res = await fetch(req, { cache: 'no-cache' });
        if (res.ok) c.put(req.mode === 'navigate' ? 'index.html' : req, res.clone());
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
