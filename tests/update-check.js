// 更新テスト：旧版で遊んだ iPad が新版に更新されても、学習記録・図鑑が消えず、古いキャッシュ（旧音声）が残らないか
// 使い方: node tests/update-check.js <旧版のフォルダ>
//   例) git archive HEAD | tar -x -C ../old  →  node tests/update-check.js ../old
// 同じURLで旧版→新版にファイルを差し替えて確認する（npm依存なし）
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const OLD = path.resolve(process.argv[2] || ''), NEW = path.join(__dirname, '..');
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find(p => p && fs.existsSync(p));
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; console.log('  ✗ ' + m); } };
const SERVED = ['index.html', 'sw.js', 'manifest.webmanifest', 'eito-hiragana.html', 'css', 'js', 'fonts', 'icons', 'voice'];

function copyApp(from, to) {
  fs.rmSync(to, { recursive: true, force: true }); fs.mkdirSync(to, { recursive: true });
  for (const f of SERVED) if (fs.existsSync(path.join(from, f))) fs.cpSync(path.join(from, f), path.join(to, f), { recursive: true });
}

(async () => {
  if (!fs.existsSync(path.join(OLD, 'index.html'))) { console.log('旧版のフォルダを指定してください'); process.exit(1); }
  const site = fs.mkdtempSync(path.join(os.tmpdir(), 'eito-upd-'));
  copyApp(OLD, site);
  const sport = 8093, port = 9335;
  const server = spawn(process.execPath, [path.join(NEW, 'tools', 'serve.js'), String(sport), 'eito-app'], { env: { ...process.env, SERVE_ROOT: site }, stdio: 'ignore' });
  const URL_ = 'http://localhost:' + sport + '/eito-app/';
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'eito-updp-'));
  const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=' + port, '--user-data-dir=' + prof, '--no-first-run', '--disable-gpu', '--autoplay-policy=no-user-gesture-required', 'about:blank'], { stdio: 'ignore' });
  const cleanup = () => { try { chrome.kill(); } catch (e) { /* noop */ } try { server.kill(); } catch (e) { /* noop */ } };
  try {
    let list;
    for (let i = 0; i < 50 && !list; i++) { try { list = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json(); } catch (e) { await sleep(200); } }
    const ws = new WebSocket(list.find(t => t.type === 'page').webSocketDebuggerUrl);
    await new Promise(r => ws.addEventListener('open', r));
    let id = 0; const pend = new Map(), errors = [];
    ws.addEventListener('message', e => {
      const m = JSON.parse(e.data);
      if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); return; }
      if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception ? m.params.exceptionDetails.exception.description : m.params.exceptionDetails.text);
    });
    const send = (method, params) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
    const ev = async x => { const r = await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(x + ': ' + JSON.stringify(r.result.exceptionDetails)); return r.result.result.value; };
    await send('Runtime.enable'); await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1180, height: 820, deviceScaleFactor: 2, mobile: true });

    console.log('旧版で遊ぶ');
    await send('Page.navigate', { url: URL_ }); await sleep(2500);
    await ev('navigator.serviceWorker.ready');
    await send('Page.reload'); await sleep(2000);
    // 旧版の記録を作る：星・図鑑・文字の記録・ことば・設定
    await ev(`(()=>{const st=EITO.app.getState(); st.stars=7; st.unlocked=['lion','shinkansen','elephant']; st.stats.hiragana['あ']={...(st.stats.hiragana['あ']||{}), right:5, wrong:1, first:5, seen:6, box:4}; st.words.push({id:'w-test',word:'じいじ',emoji:'👴',photo:null,say:''}); st.settings.speed=2.5; localStorage.setItem('eito-tanken-v2', JSON.stringify(st)); return true})()`);
    await send('Page.reload'); await sleep(1500);
    const before = await ev('(()=>{const s=EITO.app.getState(); return {stars:s.stars, unlocked:s.unlocked.slice(), a:s.stats.hiragana["あ"].right, words:s.words.length, speed:s.settings.speed}})()');
    ok(before.stars === 7 && before.unlocked.length === 3, '旧版：星7・なかま3');
    const oldCaches = await ev('caches.keys()');
    console.log('    旧版のキャッシュ: ' + oldCaches.join(', '));
    await ev('(async()=>{const st=EITO.app.getState(); EITO.app.go("quiz"); return true})()'); await sleep(800);

    console.log('新版に差し替え（クイズ中）');
    copyApp(NEW, site);
    await ev('navigator.serviceWorker.getRegistration().then(r=>r.update())');
    await ev('new Promise(r=>{const t=setInterval(async()=>{const ks=await caches.keys(); if(ks.includes("tanken-v3.0.1") && !ks.some(k=>/^tanken-v2/.test(k))){clearInterval(t);r()}},300); setTimeout(r,60000)})');
    await sleep(1500);
    ok(await ev('!!document.querySelector(".choice")'), 'クイズ中は勝手に再読み込みしない');
    // 旧版(v2)には自動切り替えの仕組みがないので、次にアプリを開いたときに新版になる
    await send('Page.navigate', { url: URL_ }); await sleep(3000);
    ok(await ev('!!document.querySelector(".modes .mode")'), '次に開いたとき新版で表示');
    ok(await ev('!!(EITO.audio && EITO.audio.packs)'), '新版のプログラムに切り替わった');
    const after = await ev('(()=>{const s=EITO.app.getState(); return {stars:s.stars, unlocked:s.unlocked.slice(), a:s.stats.hiragana["あ"].right, words:s.words.length, speed:s.settings.speed}})()');
    ok(after.stars === before.stars, '星が残る（' + after.stars + '）');
    ok(JSON.stringify(after.unlocked) === JSON.stringify(before.unlocked), '図鑑のなかまが残る（' + after.unlocked.join(',') + '）');
    ok(after.a === before.a, '文字ごとの記録が残る');
    ok(after.words === before.words, '保護者が登録したことばが残る');
    ok(after.speed === before.speed, '設定が残る');
    const ks = await ev('caches.keys()');
    ok(ks.length === 2 && ks.includes('tanken-v3.0.1') && ks.includes('tanken-voice'), '古い版のキャッシュを削除（' + ks.join(', ') + '）');
    await ev('new Promise(r=>{const t=setInterval(()=>{if(EITO.audio.packs().learn){clearInterval(t);r()}},200); setTimeout(r,8000)})');
    ok(await ev('EITO.audio.hasClip("k:あ") && EITO.audio.hasClip("praise:0")'), '新しい音声が使える');

    console.log('v3 以降の更新：クイズ中はそのまま、ホームに戻ったら切り替え。古い音声は削除');
    const stale = await ev('(async()=>{const c=await caches.open("tanken-voice"); const u=new URL("voice/old/stale.mp3", location.href).href; await c.put(u, new Response("x")); return (await c.keys()).length})()');
    await ev('window.__marker = 1; EITO.app.go("quiz"); true'); await sleep(800);
    fs.writeFileSync(path.join(site, 'sw.js'), fs.readFileSync(path.join(site, 'sw.js'), 'utf8').replace("tanken-v3.0.1", "tanken-v3.0.1-test"));
    await ev('navigator.serviceWorker.getRegistration().then(r=>r.update())');
    await ev('new Promise(r=>{const t=setInterval(async()=>{const ks=await caches.keys(); if(ks.includes("tanken-v3.0.1-test") && !ks.includes("tanken-v3.0.1")){clearInterval(t);r()}},300); setTimeout(r,60000)})');
    await sleep(1500);
    ok(await ev('window.__marker === 1 && !!document.querySelector(".choice")'), 'クイズ中は再読み込みしない（遊びを中断しない）');
    await ev('document.querySelector("[data-act=home]").click()'); await sleep(2500);
    ok(await ev('window.__marker === undefined && !!document.querySelector(".modes .mode")'), 'ホームに戻ったとき新しい版に自動で切り替わる');
    ok(await ev('EITO.app.getState().stars') === 7, '切り替え後も星が残る');
    const left = await ev('(async()=>{const c=await caches.open("tanken-voice"); return (await c.keys()).some(r=>r.url.includes("stale.mp3"))})()');
    ok(!left, '目録にない古い音声はキャッシュから消える（' + stale + '件中）');
    ok(errors.length === 0, 'JavaScriptエラーなし' + (errors.length ? ': ' + errors.slice(0, 3).join(' / ') : ''));
  } catch (e) { fail++; console.log('  ✗ ' + e.message); }
  cleanup();
  console.log('\n' + pass + ' 件成功 / ' + fail + ' 件失敗');
  process.exit(fail ? 1 : 0);
})();
