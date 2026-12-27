// ブラウザ通しテスト（Chrome/Edge を DevTools Protocol で操作。npm依存なし）
// 使い方: node tools/serve.js 8080 を起動した状態で  node tests/e2e.js [スクリーンショット保存先]（BASE=URL で接続先を変更）
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path'), os = require('os');
const OUT = process.argv[2] || path.join(os.tmpdir(), 'eito-shots');
const BASE = process.env.BASE || 'http://localhost:8080/';
const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find(p => p && fs.existsSync(p));
fs.mkdirSync(OUT, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('  ✓ ' + msg); } else { fail++; console.log('  ✗ ' + msg); } };

async function main() {
  const port = 9333, prof = path.join(OUT, 'profile');
  const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=' + port, '--user-data-dir=' + prof, '--no-first-run', '--autoplay-policy=no-user-gesture-required', '--disable-gpu', 'about:blank'], { stdio: 'ignore' });
  let info;
  for (let i = 0; i < 50 && !info; i++) { try { info = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json(); } catch (e) { await sleep(200); } }
  const page = info.find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise(r => ws.addEventListener('open', r));
  let id = 0; const pending = new Map(), errors = [], navs = []; let expectNav = 0;
  ws.addEventListener('message', ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception ? m.params.exceptionDetails.exception.description : m.params.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map(a => a.value || a.description).join(' '));
    if (m.method === 'Page.frameNavigated' && !m.params.frame.parentId) { if (expectNav > 0) expectNav--; else navs.push(m.params.frame.url); }
    if (m.method === 'Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog', { accept: true, promptText: globalThis.PROMPT || '' });
  });
  const send = (method, params) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params: params || {} })); });
  const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(expr + ' => ' + JSON.stringify(r.result.exceptionDetails.exception && r.result.exceptionDetails.exception.description)); return r.result.result.value; };
  const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(r.result.data, 'base64')); };
  const device = async (w, h, dpr) => { await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile: true }); await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }); };
  // 要素が出るまで最大3秒待ってからクリック（出なければ画面の状態を添えてエラー）
  const click = sel => ev(`new Promise((res, rej)=>{let n=0; const t=setInterval(()=>{const e=document.querySelector(${JSON.stringify(sel)}); if(e){clearInterval(t); e.click(); res(true)} else if(++n>30){clearInterval(t); rej(new Error('no ${sel.replace(/'/g, '')} | screen=' + ((document.querySelector('main')||{}).className) + ' reveal=' + !!document.querySelector('.reveal') + ' nav=' + performance.getEntriesByType('navigation').length + ' t=' + Math.round(performance.now()) + ' ctrl=' + !!(navigator.serviceWorker && navigator.serviceWorker.controller)))}},100)})`);
  const exists = sel => ev(`!!document.querySelector(${JSON.stringify(sel)})`);
  const tap = async sel => { // 実際のポインター入力（pointerdown → click）
    const r = await ev(`(()=>{const b=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return {x:b.left+b.width/2,y:b.top+b.height/2}})()`);
    for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: r.x, y: r.y, button: 'left', clickCount: 1 });
  };
  const swipe = async (sel, dx) => {
    const r = await ev(`(()=>{const b=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return {x:b.left+b.width/2,y:b.top+b.height/2}})()`);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', clickCount: 1 });
    for (let i = 1; i <= 5; i++) await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x + dx * i / 5, y: r.y, button: 'left' });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x + dx, y: r.y, button: 'left', clickCount: 1 });
  };
  await send('Runtime.enable'); await send('Page.enable');
  const load = async () => { expectNav++; await send('Page.navigate', { url: BASE }); await sleep(1200); };

  // 合成音声・音声ファイルを使っていないことを見張る（ページ読み込みのたびに仕込む）
  await send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__tts=0; try{ const o=speechSynthesis.speak.bind(speechSynthesis); speechSynthesis.speak=u=>{window.__tts++; return o(u)} }catch(e){}' });
  const sfxLog = () => ev('(()=>{ if(!EITO.audio.__w){ const o=EITO.audio.sfx; EITO.audio.sfx=n=>{(window.__sfx=window.__sfx||[]).push(n); return o(n)}; EITO.audio.__w=1 } window.__sfx=[]; return true })()');
  const kana = () => ev('document.querySelector(".bigcard .kana").textContent');
  const pos = () => ev('EITO.app.getCard().pos');
  // 正解の演出・なかま発表が終わって、次のカードを判定できる状態になるまで待つ（発表はタップで閉じる）
  const ready = () => ev('new Promise(r=>{const t=setInterval(()=>{const rv=document.querySelector(".reveal.open"); if(rv) rv.dispatchEvent(new PointerEvent("pointerup",{bubbles:true})); const c=EITO.app.getCard(); if(c && !c.pending && !document.querySelector(".reveal")){clearInterval(t);r()}},120)})');

  const DEVICES = [['iphone', 390, 844, 3], ['iphone-land', 844, 390, 3], ['ipad', 820, 1180, 2], ['ipad-land', 1180, 820, 2], ['ipad-mini', 744, 1133, 2]];

  console.log('起動・ホーム');
  await device(820, 1180, 2);
  await load();
  await ev('localStorage.clear()');
  await load();
  ok(await exists('.modes .mode'), 'ホーム画面が表示される');
  ok(await ev('document.querySelectorAll(".modes .mode").length') === 4, 'メニュー4つ（もじカード・え と ことば・みぢかな ことば・ずかん）');
  ok(!(await exists('[data-to="quiz"]')) && !(await exists('[data-to="similar"]')), '音声クイズ・そっくりもじ はなくなった');
  ok(await ev('document.fonts.check("600 100px \\"Klee One\\"", "あ")'), '教科書体風フォント(Klee One)が読み込まれる');
  ok(await ev('!("speak" in EITO.audio) && !("say" in EITO.audio)'), '読み上げの機能がない（効果音だけ）');
  for (const [n, w, h, d] of DEVICES) { await device(w, h, d); await sleep(500); await shot('home-' + n); ok(await ev('document.documentElement.scrollWidth <= innerWidth + 1'), n + ': 横はみ出しなし'); }

  console.log('もじカード 〇×');
  await device(1180, 820, 2);
  await tap('[data-to="flash"]'); await sleep(600);
  await sfxLog();
  ok(await ev('document.querySelector("#card-count").textContent') === '1 / 46', 'カード 1/46');
  ok(await kana() === 'あ', '50音順で「あ」から');
  ok(await exists('.judge.ok') && await exists('.judge.ng'), '〇 と × のボタン');
  ok(await ev('getComputedStyle(document.querySelector(".judge.ok")).backgroundImage.includes("74, 222, 128") || getComputedStyle(document.querySelector(".judge.ok")).backgroundColor.includes("34, 197, 94")'), '〇 は緑');
  ok(await ev('getComputedStyle(document.querySelector(".judge.ng")).backgroundImage.includes("248, 113, 113") || getComputedStyle(document.querySelector(".judge.ng")).backgroundColor.includes("239, 68, 68")'), '× は赤');
  await shot('flash-ipad-land');
  // 〇
  await tap('.judge.ok'); await sleep(450);
  await shot('flash-correct');
  ok(await exists('.fx-banner'), '〇 で正解の演出（バナー・紙吹雪）');
  ok(await exists('#bigcard.yay'), 'カードが光る');
  ok(await ev('EITO.app.getState().stars') === 1, '〇 で星+1');
  ok(await ev('EITO.app.getState().stats.hiragana["あ"].first') === 1, '〇 を習熟度の記録に反映');
  ok(await ev('window.__sfx.includes("fanfare1")'), 'ファンファーレの効果音');
  ok(await ev('EITO.app.getCard().pending !== null') && await kana() === 'あ', '演出のあいだは同じカードのまま');
  await sleep(1400);
  ok(await exists('.reveal'), '星1つで「らいおん」解放演出');
  await sleep(1000); await shot('reveal-lion');
  ok(await ev('EITO.app.getState().unlocked.includes("lion")'), 'らいおん を図鑑に登録');
  await ready();
  ok(await kana() === 'い', '演出のあと自動で次の文字「い」へ');
  // ×
  await sfxLog();
  const p0 = await pos();
  await tap('.judge.ng'); await sleep(350);
  ok(!(await exists('.fx-banner')) && !(await exists('.fx-rainbow')), '× では演出を出さない');
  ok(await ev('JSON.stringify(window.__sfx)') === '["page"]', '× は否定的な音を出さない（ページをめくる音だけ） ' + await ev('JSON.stringify(window.__sfx)'));
  ok(await ev('EITO.app.getState().stars') === 1, '× で星は減らない');
  ok(await ev('EITO.app.getState().stats.hiragana["い"].wrong') === 1, '× を記録（習熟度に反映）');
  ok(await pos() === p0 + 1 && await kana() === 'う', '× ですぐ次の文字へ');
  // 再出題：3枚あとに「い」がもう一度
  await tap('.judge.ok'); await sleep(250); await tap('.judge.ok'); await ready(); // う 〇（演出中のタップで先へ）
  await tap('.judge.ok'); await sleep(250); await tap('.judge.ok'); await ready(); // え 〇
  ok(await kana() === 'い', '× だった「い」を3枚あとに再出題');
  ok(await ev('EITO.app.getCard().deck.length') === 47, '再出題の分だけデッキが増える');
  // 演出中のスキップ
  const st0 = await ev('(h=>JSON.stringify(h?[h.seen,h.first,h.wrong]:[0,0,0]))(EITO.app.getState().stats.hiragana["お"])');
  await tap('.judge.ok'); await sleep(300);
  const tSkip = Date.now();
  await tap('.judge.ok');
  await ev('new Promise(r=>{const t=setInterval(()=>{const c=EITO.app.getCard(); if(!c.pending || document.querySelector(".reveal")){clearInterval(t);r()}},20)})');
  const dt = Date.now() - tSkip;
  ok(dt < 400, '演出中に〇を押すとすぐ次のカードへ (' + dt + 'ms)');
  await ready();
  ok(await kana() === 'お' && await ev('(h=>JSON.stringify(h?[h.seen,h.first,h.wrong]:[0,0,0]))(EITO.app.getState().stats.hiragana["お"])') === st0, 'スキップの〇は次の文字の判定にしない');
  await sleep(200);
  ok(!(await exists('.fx-banner')), '前の演出を片付ける');
  // 連続正解（い・お の時点で連続3）
  ok(await ev('EITO.app.getCard().streak') === 3, '連続正解を数える（3）');
  ok(await ev('!document.querySelector("#streak").hidden && document.querySelector("#streak").textContent.includes("3")'), '画面上部に 🔥3');
  async function correct(shotName, wait) {
    await ready(); await tap('.judge.ok');
    if (shotName) { await sleep(wait || 700); await shot(shotName); }
  }
  // いったん × で連続を切って、3・5・10連続の演出を確かめる
  await ready(); await tap('.judge.ng'); await sleep(300);
  ok(await ev('EITO.app.getCard().streak') === 0 && await ev('document.querySelector("#streak").hidden'), '× で連続がリセット');
  await correct(); await correct(); await correct('flash-streak3', 600);
  ok(await exists('.fx-rainbow'), '3連続で虹の演出');
  ok(await ev('window.__sfx.includes("fanfare2")'), '3連続で特別なファンファーレ');
  await correct(); await correct('flash-streak5', 700);
  ok(await exists('.fx-rays'), '5連続で光線・星の雨の演出');
  ok(await exists('.fx-mascot.big'), 'キャラクターが大きくジャンプ');
  for (let i = 0; i < 4; i++) await correct();
  await correct('flash-streak10', 900);
  ok(await exists('.fx-trophy'), '10連続でトロフィー・花火の演出');
  ok(await ev('window.__sfx.includes("fanfare3")'), '10連続で特別なファンファーレ');
  await ready();
  const st = await ev('EITO.app.getState()');
  ok(st.totalCorrect === 14 && st.bestStreak === 10, '累計正解14・最高連続10 (' + st.totalCorrect + ',' + st.bestStreak + ')');
  ok(['first', 's3', 's5', 's10'].every(t => st.trophies.includes(t)), 'トロフィー獲得（はじめて・3・5・10連続）');
  ok(st.stars === 14 + 1 + (1 + 2 + 1 + 1 + 3), '星を獲得（3・5・6・9・10連続のボーナス込み 23） ' + st.stars);
  ok(st.days.length === 1, '学習日を記録');
  ok(await ev('window.__tts') === 0, '合成音声（端末の読み上げ）を一度も使わない');

  console.log('自動再生・設定');
  await ev('EITO.app.getState().settings.speed = 0.5');
  await ev('window.__flips=[]; window.__fp=setInterval(()=>{const p=EITO.app.getCard().pos; const l=__flips[__flips.length-1]; if(!l||l.p!==p) __flips.push({p, t:Date.now()})},20)');
  await click('#play-btn'); await sleep(2300);
  const flips = await ev('(clearInterval(__fp), __flips)');
  ok(flips.length >= 4, '自動再生で進む (' + (flips.length - 1) + '枚)');
  const gaps = flips.slice(1).map((f, i) => f.t - flips[i].t);
  ok(gaps.every(g => g >= 440), '指定の速さ（0.5秒）で進む ' + JSON.stringify(gaps));
  await tap('.judge.ok'); const pj = await pos(); await sleep(900);
  ok(await pos() === pj, '自動再生中でも〇の演出中は進まない');
  await ready(); await sleep(800);
  ok(await ev('EITO.app.getCard().playing') && await pos() > pj + 1, '演出のあと自動再生を再開');
  await click('#play-btn');
  const p1 = await pos(); await sleep(900);
  ok(await pos() === p1, '一時停止で止まる');
  await click('[data-act="sheet"]'); await sleep(300); await shot('flash-sheet');
  ok(!(await exists('[data-set=voiceVolume]')) && !(await exists('[data-voice]')), '設定に声の項目がない');
  await ev('(()=>{const r=document.querySelector("[data-set=speed]"); r.value="3.5"; r.dispatchEvent(new Event("input",{bubbles:true}))})()');
  ok(await ev('EITO.app.getState().settings.speed') === 3.5, '速度スライダー 3.5秒');
  await click('[data-act="order"][data-v="random"]');
  ok(await ev('EITO.app.getState().settings.order') === 'random', 'ランダム順に切替');
  await ev('(()=>{const c=document.querySelector("[data-set=showWordInFlash]"); c.checked=true; c.dispatchEvent(new Event("change",{bubbles:true}))})()');
  await click('[data-act="sheet-close"]'); await sleep(300);
  ok(await exists('.flash-word'), 'カードに絵とことばを表示');
  await shot('flash-with-word');
  await click('[data-act="home"]'); await click('[data-to="flash"]'); await sleep(500);
  const order = await ev('EITO.app.getCard().deck.map(d=>d.id).join("")');
  ok(order !== (await ev(`EITO.data.PACKS.hiragana.items.map(i=>i.id).join("")`)), 'ランダム順で出題');
  ok(await ev('new Set(EITO.app.getCard().deck.map(d=>d.id)).size') === 46, 'ランダムでも46文字すべて');
  await ev('(()=>{const s=EITO.app.getState().settings; s.order="ordered"; s.showWordInFlash=false})()');
  // 端末ごとの配置：文字が大きく、〇×が画面内で文字と重ならない
  await click('[data-act="home"]'); await click('[data-to="flash"]'); await sleep(500);
  for (const [n, w, h, d] of DEVICES) {
    await device(w, h, d); await sleep(450);
    const m = await ev('(()=>{const k=document.querySelector(".bigcard .kana").getBoundingClientRect(), o=document.querySelector(".judge.ok").getBoundingClientRect(), g=document.querySelector(".judge.ng").getBoundingClientRect(), fs=parseFloat(getComputedStyle(document.querySelector(".bigcard .kana")).fontSize); return {fs, minSide: Math.min(innerWidth, innerHeight), inView: [o,g].every(r=>r.bottom<=innerHeight+1 && r.right<=innerWidth+1 && r.left>=-1), btn: Math.min(o.width,o.height,g.width,g.height), overlap: k.bottom > Math.min(o.top,g.top)+4, sw: document.documentElement.scrollWidth<=innerWidth+1}})()');
    ok(m.inView && m.sw, n + ': 〇×が画面内に収まる');
    ok(m.btn >= 70, n + ': 〇×が大きい (' + Math.round(m.btn) + 'px)');
    ok(m.fs >= m.minSide * 0.38, n + ': ひらがなを大きく表示 (' + Math.round(m.fs) + 'px)');
    ok(!m.overlap, n + ': 文字とボタンが重ならない');
    await shot('flash-' + n);
  }
  await device(1180, 820, 2);

  console.log('え と ことば');
  await click('[data-act="home"]'); await click('[data-to="picture"]'); await sleep(500);
  ok(await ev('document.querySelector(".pic-word em").textContent') === 'あ', 'ことばの中の文字を強調');
  await click('.card-stage [data-act="next"]'); await sleep(300);
  ok(await ev('document.querySelector(".pic-kana .kana-font").textContent') === 'い', 'つぎ → い');
  await swipe('#bigcard', -200); await sleep(400);
  ok(await ev('document.querySelector(".pic-kana .kana-font").textContent') === 'う', '左スワイプ → う');
  await swipe('#bigcard', 200); await sleep(400);
  ok(await ev('document.querySelector(".pic-kana .kana-font").textContent') === 'い', '右スワイプ → い');
  await click('[data-act="pic-tog"][data-k="picShowKana"]'); await sleep(200);
  ok(await exists('.pic-kana.hidden-part'), 'ひらがなを隠す');
  await click('[data-act="pic-tog"][data-k="picShowArt"]'); await sleep(200);
  ok(await exists('.pic-art.hidden-part'), 'イラストを隠す');
  await shot('picture-hidden');
  await tap('#bigcard'); await sleep(300);
  ok(await exists('.hidden-part.peek'), 'タップで答えを見せる');
  await click('[data-act="pic-tog"][data-k="picShowKana"]'); await click('[data-act="pic-tog"][data-k="picShowArt"]');
  const w1 = await ev('document.querySelector(".pic-word").textContent');
  await click('[data-act="pic-word"]'); await sleep(200);
  ok(await ev('document.querySelector(".pic-word").textContent') !== w1, 'べつのことばに切替');
  await shot('picture-ipad-land');
  await device(390, 844, 3); await sleep(300); await shot('picture-iphone');
  await device(1180, 820, 2);

  console.log('みぢかな ことば');
  await click('[data-act="home"]'); await click('[data-to="words"]'); await sleep(500);
  ok(await ev('document.querySelectorAll(".word-tiles .tile").length') === 3, '「えいと」が3文字のタイル');
  await click('.tile'); await shot('words-ipad-land');

  console.log('ずかん');
  await click('[data-act="home"]'); await click('[data-to="zukan"]'); await sleep(500);
  ok(await ev('document.querySelectorAll(".z-card.open").length') === (await ev('EITO.app.getState().unlocked.length')), '解放済みだけカラー表示');
  ok(await exists('.z-card.next'), '次のなかまを表示');
  await click('.z-card.open'); await sleep(200);
  await shot('zukan');
  await click('[data-act="z-tab"][data-tab="trophy"]'); await sleep(300); await shot('zukan-trophy');
  ok(await ev('document.querySelectorAll(".trophies .z-card.open").length') >= 4, '獲得したトロフィーを表示');
  await device(390, 844, 3); await sleep(300); await shot('zukan-iphone');

  console.log('保護者ゲート・管理画面');
  // 苦手な文字を2つ用意（× が続いた記録）
  await ev('(()=>{const L=EITO.learner, h=EITO.app.getState().stats.hiragana; let t=Date.now()-9e6; for(const id of ["ぬ","ね"]){ let s; for(const o of ["ok","wrong","wrong"]) s=L.record(s,o,3000,t+=7e5); h[id]=s } })()');
  await device(820, 1180, 2);
  await click('[data-act="home"]'); await click('[data-act="gate"]'); await sleep(300);
  await click('[data-k="1"]'); await click('[data-k="OK"]'); await sleep(300);
  ok(await exists('.gate'), 'ゲート：間違った答えでは入れない');
  const ans = await ev('eval(document.querySelector(".gate-q").textContent.split("＝")[0].replace("＋","+"))');
  for (const ch of String(ans)) await click('[data-k="' + ch + '"]');
  await click('[data-k="OK"]'); await sleep(400);
  ok(await exists('.heatmap'), 'ゲート通過 → ヒートマップ');
  ok(await ev('document.querySelectorAll(".heatmap .hm").length') === 46, 'ヒートマップ46文字');
  await shot('parent-dash');
  await click('.hm[data-id="あ"]'); await sleep(200);
  ok(await exists('.modal .md-list'), '文字の詳細を表示'); await shot('parent-detail');
  await click('.modal [data-close]');
  await click('[data-act="weak-cards"]'); await sleep(500);
  ok(await ev('(()=>{const d=EITO.app.getCard().deck.map(x=>x.id), h=EITO.app.getState().stats.hiragana; return d.includes("ぬ") && d.includes("ね") && d.length < 46 && d.every(id=>["weak","learning"].includes(EITO.learner.level(h[id])))})()'), '苦手・練習中の文字だけで もじカード');
  await tap('.judge.ok'); await sleep(200); await tap('.judge.ok'); await ready();
  await click('[data-act="home"]'); await click('[data-act="gate"]'); await sleep(300);
  { const a2 = await ev('eval(document.querySelector(".gate-q").textContent.split("＝")[0].replace("＋","+"))'); for (const ch of String(a2)) await click('[data-k="' + ch + '"]'); await click('[data-k="OK"]'); await sleep(400); }
  await click('[data-act="ptab"][data-tab="range"]'); await sleep(200);
  await click('[data-act="preset"][data-p="name"]'); await sleep(200);
  ok(JSON.stringify(await ev('EITO.app.getState().settings.range')) === JSON.stringify(['い', 'え', 'と']), 'なまえの文字（え・い・と）を範囲指定');
  await click('[data-act="row-tog"][data-row="か"]'); await sleep(200);
  ok((await ev('EITO.app.getState().settings.range')).length === 8, '行ごとに追加（か行）');
  await click('.rg-cell[data-id="き"]'); await sleep(200);
  ok((await ev('EITO.app.getState().settings.range')).length === 7, '1文字ずつ解除');
  await shot('parent-range');
  await click('[data-act="ptab"][data-tab="settings"]'); await sleep(200);
  await click('[data-act="seg"][data-k="effects"][data-v="3"]');
  ok(await ev('EITO.app.getState().settings.effects') === 3, '演出の強さ：はなやか');
  await click('[data-act="seg"][data-k="effectLength"][data-v="1.4"]');
  ok(await ev('EITO.app.getState().settings.effectLength') === 1.4, '演出の長さ：ながい');
  await ev('(()=>{const r=document.querySelector("[data-set=sfxVolume]"); r.value="0.3"; r.dispatchEvent(new Event("input",{bubbles:true}))})()');
  ok(await ev('EITO.app.getState().settings.sfxVolume') === 0.3, '効果音の音量');
  ok(!(await exists('[data-voice]')) && !(await exists('[data-act="test-voice"]')) && !(await exists('[data-set=choices]')), '保護者設定に声・クイズの項目がない');
  ok(!/VOICEVOX/.test(await ev('document.body.textContent')), 'VOICEVOX の表記がない');
  await shot('parent-settings');
  await click('[data-act="test-fx"][data-t="4"]'); await sleep(900); await shot('fx-test-10streak');
  ok(await exists('.fx-trophy'), '10連続演出（トロフィー）');
  await sleep(3500);
  await click('[data-act="ptab"][data-tab="words"]'); await sleep(200);
  await click('[data-act="w-new"]'); await sleep(200);
  ok(!(await exists('#wf-say')) && !(await exists('[data-act="w-try"]')), 'ことばの追加に読み上げ欄がない');
  await ev('document.querySelector("#wf-word").value="じいじ"');
  await click('[data-act="wf-emoji"][data-e="👴"]');
  await click('[data-act="w-save"]'); await sleep(200);
  ok(await ev('EITO.app.getState().words.some(w=>w.word==="じいじ" && w.emoji==="👴")'), 'ことばを追加');
  await click('[data-act="w-new"]'); await ev('document.querySelector("#wf-word").value="abc"'); await click('[data-act="w-save"]');
  ok(!(await ev('EITO.app.getState().words.some(w=>w.word==="abc")')), 'ひらがな以外は追加しない');
  await click('[data-act="w-cancel"]'); await sleep(200);
  const wid = await ev('EITO.app.getState().words.find(w=>w.word==="じいじ").id');
  await click('[data-act="w-edit"][data-id="' + wid + '"]'); await sleep(200);
  await ev('document.querySelector("#wf-word").value="じーじ"'); await click('[data-act="w-save"]'); await sleep(200);
  ok(await ev('EITO.app.getState().words.some(w=>w.word==="じーじ")'), 'ことばを編集');
  await shot('parent-words');
  await click('[data-act="w-del"][data-id="' + wid + '"]'); await sleep(200);
  ok(!(await ev('EITO.app.getState().words.some(w=>w.id==="' + wid + '")')), 'ことばを削除（確認あり）');
  await click('[data-act="ptab"][data-tab="data"]'); await sleep(200); await shot('parent-data');
  const starsBefore = await ev('EITO.app.getState().stars');
  globalThis.PROMPT = 'まちがい';
  await click('[data-act="reset"]'); await sleep(300);
  ok(await ev('EITO.app.getState().stars') === starsBefore, '確認の文字が違えばリセットしない');
  globalThis.PROMPT = 'りせっと';
  await click('[data-act="reset"]'); await sleep(300);
  ok(await ev('EITO.app.getState().stars') === 0, '「りせっと」入力でリセット');
  await click('[data-act="undo"]'); await sleep(300);
  ok(await ev('EITO.app.getState().stars') === starsBefore, '元に戻すで復旧');
  // バックアップ文字列 → 復元
  const backup = await ev('EITO.store.exportJSON(EITO.app.getState())');
  ok(JSON.parse(backup).app === 'eito-hiragana-tanken', 'バックアップJSONを生成');

  console.log('永続化');
  await load();
  const after = await ev('EITO.app.getState()');
  ok(after.stars === starsBefore && after.unlocked.includes('lion') && after.settings.effects === 3, '再読み込み後も星・図鑑・設定が残る');
  ok(after.stats.hiragana && Object.keys(after.stats.hiragana).length >= 5, '文字ごとの記録が残る');

  console.log('旧版データの移行');
  await ev(`localStorage.clear(); localStorage.setItem('eito-hiragana-v1', JSON.stringify({settings:{volume:.5,speed:3},stats:{'え':{right:3,wrong:1,run:2,seen:4,last:${Date.now()}}},stars:9,best:4}))`);
  await load();
  ok(await ev('EITO.app.getState().stars') === 9 && await ev('EITO.app.getState().stats.hiragana["え"].first') === 3, '旧版の星と記録を引きつぐ');

  console.log('演出オフ');
  await ev('EITO.app.getState().settings.effects=0'); await click('[data-to="flash"]'); await sleep(700);
  const s0 = await ev('EITO.app.getState().stars');
  await tap('.judge.ok'); await sleep(300);
  ok(!(await exists('.fx-banner')) && !(await exists('.fx-confetti, .fx-rainbow')), '演出「なし」では紙吹雪・バナーを出さない');
  ok(await ev('EITO.app.getState().stars') === s0 + 1, '演出「なし」でも星は増える');
  await ready();

  console.log('通信');
  ok(await ev('performance.getEntriesByType("resource").every(e=>!/\\/voice\\/|\\.mp3/.test(e.name))'), '音声ファイルを読み込まない');
  ok(await ev('window.__tts') === 0, '合成音声を使わない');

  ok(navs.length === 0, '遊んでいる途中で勝手に再読み込みしない' + (navs.length ? ' ' + navs.length + '回: ' + navs.join(', ') : ''));
  ok(errors.length === 0, 'JavaScriptエラーなし' + (errors.length ? '\n    ' + errors.slice(0, 5).join('\n    ') : ''));
  console.log('\n' + pass + ' 件成功 / ' + fail + ' 件失敗  スクリーンショット: ' + OUT);
  ws.close(); chrome.kill();
  process.exit(fail ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
