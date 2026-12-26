// PWA・オフライン・フォント・音声・リソースの確認（Chrome/Edge を DevTools Protocol で操作。npm依存なし）
// 使い方: node tests/pwa-check.js https://<ユーザー名>.github.io/eito-app/
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const URL_ = process.argv[2] || 'http://localhost:8080/';
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find(p => p && fs.existsSync(p));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; console.log('  ✗ ' + m); } };

(async () => {
  const port = 9334, prof = fs.mkdtempSync(path.join(os.tmpdir(), 'eito-pwa-'));
  const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=' + port, '--user-data-dir=' + prof, '--no-first-run', '--disable-gpu', 'about:blank'], { stdio: 'ignore' });
  let list;
  for (let i = 0; i < 50 && !list; i++) { try { list = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json(); } catch (e) { await sleep(200); } }
  const ws = new WebSocket(list.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise(r => ws.addEventListener('open', r));
  let id = 0; const pend = new Map(), errors = [], bad = [];
  ws.addEventListener('message', e => {
    const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); return; }
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception ? m.params.exceptionDetails.exception.description : m.params.exceptionDetails.text);
    if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) bad.push(m.params.response.status + ' ' + m.params.response.url);
  });
  const send = (method, params) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
  const ev = async x => { const r = await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(x + ': ' + JSON.stringify(r.result.exceptionDetails)); return r.result.result.value; };
  const tap = async sel => {
    const r = await ev(`(()=>{const b=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return {x:b.left+b.width/2,y:b.top+b.height/2}})()`);
    for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: r.x, y: r.y, button: 'left', clickCount: 1 });
  };
  await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1180, height: 820, deviceScaleFactor: 2, mobile: true });
  await send('Network.setCacheDisabled', { cacheDisabled: false });

  console.log('URL: ' + URL_);
  console.log('読み込み・リソース');
  await send('Page.navigate', { url: URL_ }); await sleep(2500);
  ok(await ev('!!document.querySelector(".modes .mode")'), 'アプリが表示される');
  ok(await ev('location.href').then(h => h.startsWith(URL_)), 'サブディレクトリのURLのまま動作');
  const paths = ['css/app.css', 'js/app.js', 'js/data.js', 'js/learner.js', 'js/store.js', 'js/audio.js', 'js/mascot.js', 'js/celebrate.js', 'fonts/klee-one-kana.woff2', 'manifest.webmanifest', 'sw.js', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png', 'eito-hiragana.html'];
  const st = await ev(`Promise.all(${JSON.stringify(paths)}.map(p=>fetch(p,{cache:'no-store'}).then(r=>p+':'+r.status)))`);
  const notOk = st.filter(s => !s.endsWith(':200'));
  ok(notOk.length === 0, '全ファイルが取得できる（' + paths.length + '件）' + (notOk.length ? ' → ' + notOk.join(', ') : ''));
  ok(await ev('(async()=>{const r=await fetch("sw.js",{cache:"no-store"});return (r.headers.get("content-type")||"").includes("javascript")})()'), 'sw.js がJavaScriptとして配信される');

  console.log('PWA（ホーム画面に追加）');
  const man = await ev('fetch(document.querySelector("link[rel=manifest]").href).then(r=>r.json())');
  ok(man.display === 'standalone' && man.start_url === './' && man.scope === './', 'manifest: standalone / start_url・scope が相対パス');
  ok(man.icons.some(i => i.sizes === '512x512') && man.icons.some(i => i.purpose === 'maskable'), 'manifest: 512px・maskableアイコン');
  ok(await ev('new URL(document.querySelector("link[rel=manifest]").href, location.href).pathname.startsWith(new URL(".", location.href).pathname)'), 'manifest がサブディレクトリ内');
  ok(await ev('!!document.querySelector("link[rel=apple-touch-icon]") && !!document.querySelector("meta[name=apple-mobile-web-app-capable]")'), 'iOS向けアイコン・全画面設定');

  console.log('オフラインキャッシュ（Service Worker）');
  const reg = await ev('navigator.serviceWorker.ready.then(r=>({scope:r.scope, active:!!r.active}))');
  ok(reg.active && reg.scope === new URL('.', URL_).href, 'Service Worker 有効・スコープ ' + reg.scope);
  await send('Page.reload'); await sleep(2500);
  ok(await ev('!!navigator.serviceWorker.controller'), '再読み込み後はService Workerが制御');
  const cached = await ev('caches.keys().then(async ks=>{const c=await caches.open(ks.find(k=>/^tanken-v/.test(k)));return (await c.keys()).length})');
  ok(cached >= 15, 'キャッシュ済みファイル ' + cached + '件');
  // 音声は Service Worker が有効になった後、アプリが裏で取得する → 揃うまで最大60秒待つ
  await ev('(async()=>{const idx=await (await fetch("voice/index.json")).json(); const files=new Set(); for (const k of ["learn","cheer"]) { const m=await (await fetch("voice/"+idx.defaults[k]+"/"+k+".json")).json(); Object.values(m.clips).forEach(x=>files.add(new URL("voice/"+idx.defaults[k]+"/"+x.f, location.href).href)); } for (let i=0;i<120;i++) { const c=await caches.open("tanken-voice"); const have=new Set((await c.keys()).map(r=>r.url)); if ([...files].every(u=>have.has(u))) return; await new Promise(r=>setTimeout(r,500)); } })()');
  const vc = await ev('(async()=>{const idx=await (await fetch("voice/index.json")).json(); const files=new Set(); for (const k of ["learn","cheer"]) { const m=await (await fetch("voice/"+idx.defaults[k]+"/"+k+".json")).json(); Object.values(m.clips).forEach(x=>files.add(new URL("voice/"+idx.defaults[k]+"/"+x.f, location.href).href)); } const c=await caches.open("tanken-voice"); const have=new Set((await c.keys()).map(r=>r.url)); return {need:files.size, have:[...files].filter(u=>have.has(u)).length, ks:(await caches.keys()).length}})()');
  ok(vc.have >= vc.need && vc.need > 400, '既定の声を全部オフライン用に保存（' + vc.have + '/' + vc.need + '件）');
  ok(vc.ks === 2, '古い版のキャッシュが残っていない（' + vc.ks + '個）');

  console.log('フォント');
  ok(await ev('document.fonts.load("600 100px \\"Klee One\\"","あ").then(f=>f.length>0)'), 'Klee One（教科書体風）が読み込まれる');
  ok(await ev('[...document.fonts].some(f=>f.family.replace(/"/g,"")==="Klee One" && f.status==="loaded")'), 'フォントの状態 loaded');

  console.log('音声');
  await tap('[data-to="quiz"]'); await sleep(1500);
  ok(await ev('"speechSynthesis" in window && typeof SpeechSynthesisUtterance==="function"'), '読み上げAPI（speechSynthesis）が使える');
  const voices = await ev('new Promise(r=>{let v=speechSynthesis.getVoices(); if(v.length) return r(v.filter(x=>/^ja/i.test(x.lang)).length); speechSynthesis.onvoiceschanged=()=>r(speechSynthesis.getVoices().filter(x=>/^ja/i.test(x.lang)).length); setTimeout(()=>r(0),2000)})');
  console.log('    （このPCのChromeの日本語音声: ' + voices + '件。iPhone/iPadは端末内蔵の日本語音声を使用）');
  ok(await ev('(()=>{const C=window.AudioContext||window.webkitAudioContext; return !!C})()'), '効果音API（Web Audio）が使える');
  await tap('#speaker'); await sleep(400);
  ok(await ev('EITO.audio.last && EITO.audio.last.clips && /^(p:|which:|k:|hint:)/.test(EITO.audio.last.keys[0])'), 'スピーカーボタンで同梱音声（VOICEVOX）を再生（' + await ev('EITO.audio.last && EITO.audio.last.keys.join(" + ")') + '）');
  const t = await ev('EITO.app.getQ().cur.target'); await tap('.choice[data-id="' + t + '"]'); await sleep(800);
  ok(await ev('!!document.querySelector(".fx-banner")'), '正解の演出・効果音処理がエラーなく動く');

  console.log('オフラインで起動');
  await send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await send('Page.navigate', { url: URL_ }); await sleep(2500);
  ok(await ev('!!document.querySelector(".modes .mode")'), '電波なしでもホームが表示される');
  ok(await ev('document.fonts.load("600 100px \\"Klee One\\"","あ").then(f=>f.length>0)'), '電波なしでもフォントが使える');
  await tap('[data-to="flash"]'); await sleep(800);
  ok(await ev('document.querySelector(".bigcard .kana") && document.querySelector(".bigcard .kana").textContent.length===1'), '電波なしでもカードが動く');
  ok(await ev('EITO.app.getState().stars') >= 1, '電波なしでも学習記録が残っている');
  ok(await ev('EITO.audio.last && EITO.audio.last.clips && EITO.audio.last.keys[0].startsWith("k:")'), '電波なしでもひらがなの音声を再生');
  ok(await ev('(async()=>{const c=EITO.audio.packs().learn; const f=c.clips["k:あ"].f; const b=await (await fetch(c.dir+f)).arrayBuffer(); const x=new (window.AudioContext||window.webkitAudioContext)(); const buf=await x.decodeAudioData(b); return buf.duration>0.2})()'), '電波なしでも音声ファイルを読み込める（キャッシュから）');
  await send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });

  ok(errors.length === 0, 'JavaScriptエラーなし' + (errors.length ? ': ' + errors.slice(0, 3).join(' / ') : ''));
  const real404 = bad.filter(b => !/favicon\.ico/.test(b));
  ok(real404.length === 0, '404などの読み込みエラーなし' + (real404.length ? ': ' + real404.slice(0, 5).join(', ') : ''));
  console.log('\n' + pass + ' 件成功 / ' + fail + ' 件失敗');
  ws.close(); chrome.kill();
  try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) { /* noop */ }
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
