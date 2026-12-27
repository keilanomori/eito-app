// 更新テスト：旧版（v3・音声あり）で遊んだ iPad が新版に更新されても、学習記録・図鑑・設定が消えず、古い音声キャッシュが残らないか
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


    console.log('旧版（v3）で遊ぶ');
    await send('Page.navigate', { url: URL_ }); await sleep(2500);
    await ev('navigator.serviceWorker.ready');
    await send('Page.reload'); await sleep(2000);
    // 旧版の記録を作る：星・図鑑・トロフィー・文字の記録・ことば・設定（声の設定も）
    await ev(`(()=>{const st=EITO.app.getState(); st.stars=7; st.unlocked=['lion','shinkansen','elephant']; st.trophies=['first','s3']; st.totalCorrect=12; st.bestStreak=4; st.stats.hiragana['あ']={...(st.stats.hiragana['あ']||{}), first:5, wrong:1, seen:6, box:4}; st.words.push({id:'w-test',word:'じいじ',emoji:'👴',photo:null,say:'じいじ'}); st.settings.speed=2.5; st.settings.effects=3; st.settings.range=['あ','い','う']; localStorage.setItem('eito-tanken-v2', JSON.stringify(st)); return true})()`);
    await send('Page.reload'); await sleep(1500);
    const snap = 'JSON.stringify((s=>({stars:s.stars, unlocked:s.unlocked, trophies:s.trophies, total:s.totalCorrect, best:s.bestStreak, a:[s.stats.hiragana["あ"].first, s.stats.hiragana["あ"].wrong, s.stats.hiragana["あ"].seen], words:s.words.map(w=>w.word), speed:s.settings.speed, effects:s.settings.effects, range:s.settings.range}))(EITO.app.getState()))';
    const before = await ev(snap);
    ok(JSON.parse(before).stars === 7 && JSON.parse(before).unlocked.length === 3, '旧版：星7・なかま3・トロフィー2');
    ok(await ev('typeof EITO.audio.speak === "function"'), '旧版は音声あり（v3）');
    // 旧版の音声がキャッシュに入るのを待つ
    const vcount = await ev('new Promise(r=>{let n=0; const t=setInterval(async()=>{const c=await caches.open("tanken-voice"); const k=(await c.keys()).length; if(k>50 || ++n>100){clearInterval(t); r(k)}},300)})');
    const oldCaches = await ev('caches.keys()');
    console.log('    旧版のキャッシュ: ' + oldCaches.join(', ') + '（音声 ' + vcount + '件）');
    ok(oldCaches.includes('tanken-voice') && vcount > 50, '旧版の音声キャッシュがある状態から更新する');
    await ev('window.__marker = 1; EITO.app.go("flash"); true'); await sleep(800);

    console.log('新版（v4）に差し替え（もじカード中）');
    copyApp(NEW, site);
    await ev('navigator.serviceWorker.getRegistration().then(r=>r.update())');
    await ev('new Promise(r=>{const t=setInterval(async()=>{const ks=await caches.keys(); if(ks.length===1 && ks[0]==="tanken-v4.0.0"){clearInterval(t);r()}},300); setTimeout(r,60000)})');
    await sleep(1500);
    const ks = await ev('caches.keys()');
    ok(ks.length === 1 && ks[0] === 'tanken-v4.0.0', '古いキャッシュ（v3・音声）を全部削除（' + ks.join(', ') + '）');
    ok(await ev('window.__marker === 1 && !!document.querySelector(".bigcard .kana")'), 'もじカード中は勝手に再読み込みしない');
    await ev('document.querySelector("[data-act=home]").click()'); await sleep(3000);
    ok(await ev('window.__marker === undefined && !!document.querySelector(".modes .mode")'), 'ホームに戻ったとき新版に自動で切り替わる');
    ok(await ev('!("speak" in EITO.audio) && document.querySelectorAll(".modes .mode").length === 4'), '新版（v4・音声なし）のプログラムに切り替わった');
    const after = await ev(snap);
    const A = JSON.parse(after), B = JSON.parse(before);
    ok(A.stars === B.stars, '星が残る（' + A.stars + '）');
    ok(JSON.stringify(A.unlocked) === JSON.stringify(B.unlocked), '図鑑のなかまが残る（' + A.unlocked.join(',') + '）');
    ok(JSON.stringify(A.trophies) === JSON.stringify(B.trophies), 'トロフィーが残る');
    ok(A.total === B.total && A.best === B.best, '累計正解・最高連続が残る');
    ok(JSON.stringify(A.a) === JSON.stringify(B.a), '文字ごとの記録が残る');
    ok(JSON.stringify(A.words) === JSON.stringify(B.words), '保護者が登録したことばが残る');
    ok(A.speed === B.speed && A.effects === B.effects && JSON.stringify(A.range) === JSON.stringify(B.range), '設定（速さ・演出・学習範囲）が残る');
    ok(await ev('!("voiceLearn" in EITO.app.getState().settings) && !("voiceVolume" in EITO.app.getState().settings)'), '声の設定だけ消える');
    await ev('document.querySelector("[data-to=flash]").click()'); await sleep(800);
    ok(await ev('JSON.stringify(EITO.app.getCard().deck.map(d=>d.id))') === JSON.stringify(['あ', 'い', 'う']), '学習範囲（あ・い・う）でもじカード');
    await ev('document.querySelector(".judge.ok").click()'); await sleep(300);
    ok(await ev('EITO.app.getState().stars') === 8, '更新後も 〇 で星が増える（7→8）');
    await ev('new Promise(r=>{const t=setInterval(()=>{const rv=document.querySelector(".reveal.open"); if(rv) rv.dispatchEvent(new PointerEvent("pointerup",{bubbles:true})); const c=EITO.app.getCard(); if(c && !c.pending && !document.querySelector(".reveal")){clearInterval(t);r()}},150)})');

    console.log('v4 以降の更新：カード中はそのまま、ホームに戻ったら切り替え');
    await ev('window.__marker = 2; true');
    fs.writeFileSync(path.join(site, 'sw.js'), fs.readFileSync(path.join(site, 'sw.js'), 'utf8').replace("tanken-v4.0.0", "tanken-v4.0.0-test"));
    await ev('navigator.serviceWorker.getRegistration().then(r=>r.update())');
    await ev('new Promise(r=>{const t=setInterval(async()=>{const ks=await caches.keys(); if(ks.includes("tanken-v4.0.0-test") && !ks.includes("tanken-v4.0.0")){clearInterval(t);r()}},300); setTimeout(r,60000)})');
    await sleep(1500);
    ok(await ev('window.__marker === 2 && !!document.querySelector(".judge.ok")'), 'カード中は再読み込みしない（遊びを中断しない）');
    await ev('document.querySelector("[data-act=home]").click()'); await sleep(2500);
    ok(await ev('window.__marker === undefined && !!document.querySelector(".modes .mode")'), 'ホームに戻ったとき新しい版に自動で切り替わる');
    ok(await ev('EITO.app.getState().stars') === 8, '切り替え後も星が残る');
    ok(JSON.stringify(await ev('caches.keys()')) === JSON.stringify(['tanken-v4.0.0-test']), 'キャッシュは最新版の1つだけ');
    ok(errors.length === 0, 'JavaScriptエラーなし' + (errors.length ? ': ' + errors.slice(0, 3).join(' / ') : ''));
  } catch (e) { fail++; console.log('  ✗ ' + e.message); }
  cleanup();
  console.log('\n' + pass + ' 件成功 / ' + fail + ' 件失敗');
  process.exit(fail ? 1 : 0);
})();
