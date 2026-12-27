// ブラウザ通しテスト（Chrome/Edge を DevTools Protocol で操作。npm依存なし）
// 使い方: node tools/serve.js 8080 を起動した状態で  node tests/e2e.js [スクリーンショット保存先]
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

  const DEVICES = [['iphone', 390, 844, 3], ['iphone-land', 844, 390, 3], ['ipad', 820, 1180, 2], ['ipad-land', 1180, 820, 2], ['ipad-mini', 744, 1133, 2]];

  console.log('起動・ホーム');
  await device(820, 1180, 2);
  await load();
  await ev('localStorage.clear()');
  await load();
  ok(await exists('.modes .mode'), 'ホーム画面が表示される');
  ok(await ev('document.querySelectorAll(".modes .mode").length') === 6, 'メニュー6つ');
  ok(await ev('document.fonts.check("600 100px \\"Klee One\\"", "あ")'), '教科書体風フォント(Klee One)が読み込まれる');
  for (const [n, w, h, d] of DEVICES) { await device(w, h, d); await sleep(500); await shot('home-' + n); ok(await ev('document.documentElement.scrollWidth <= innerWidth + 1'), n + ': 横はみ出しなし'); }

  console.log('もじカード');
  await device(1180, 820, 2);
  await tap('[data-to="flash"]'); await sleep(600);
  ok(await ev('document.querySelector("#card-count").textContent') === '1 / 46', 'カード 1/46');
  ok(await ev('document.querySelector(".bigcard .kana").textContent') === 'あ', '50音順で「あ」から');
  await click('.card-stage [data-act="next"]'); await sleep(300);
  ok(await ev('document.querySelector(".bigcard .kana").textContent') === 'い', 'つぎ → い');
  await swipe('#bigcard', -200); await sleep(400);
  ok(await ev('document.querySelector(".bigcard .kana").textContent') === 'う', '左スワイプ → う');
  await swipe('#bigcard', 200); await sleep(400);
  ok(await ev('document.querySelector(".bigcard .kana").textContent') === 'い', '右スワイプ → い');
  await click('.card-stage [data-act="prev"]'); await click('.card-stage [data-act="prev"]'); await sleep(200);
  ok(await ev('document.querySelector(".bigcard .kana").textContent') === 'ん', 'まえ（先頭から）→ 最後の「ん」へ循環');
  await shot('flash-ipad-land');
  ok(await ev('!!(EITO.audio.packs().learn && EITO.audio.packs().cheer)'), '同梱の音声パックを読み込み');
  ok(await ev('EITO.audio.hasClip("k:あ") && EITO.audio.hasClip("praise:0") && EITO.audio.hasClip("streak:3")'), 'ひらがな・褒め・連続正解の音声がある');
  ok(await ev('EITO.audio.clipMs("praise:0") <= 2000 && EITO.audio.clipMs("streak:10") <= 3000'), '褒め音声は2秒以内・連続正解は3秒以内');
  await ev('EITO.app.getState().settings.speed = 0.5');
  // 自動再生：0.5秒指定でも、音声が終わる前に次のカードへ進まない
  await ev('window.__flips=[]; window.__fp=setInterval(()=>{const p=EITO.app.getCard().pos; const l=__flips[__flips.length-1]; if(!l||l.p!==p) __flips.push({p, t:Date.now(), ms: EITO.audio.last && EITO.audio.last.clips ? EITO.audio.clipMs(EITO.audio.last.keys[0]) + (EITO.audio.last.keys[1] ? EITO.audio.clipMs(EITO.audio.last.keys[1]) + 250 : 0) : 0})},30)');
  await click('#play-btn'); await sleep(4000);
  const flips = await ev('(clearInterval(__fp), __flips)');
  const autoPos = await ev('EITO.app.getCard().pos');
  ok(autoPos >= 2, '自動再生で進む (pos=' + autoPos + ')');
  const gaps = flips.slice(1).map((f, i) => [f.t - flips[i].t, flips[i].ms]);
  ok(gaps.length >= 1 && gaps.every(([g, ms]) => g >= Math.max(500, ms) - 60), '自動再生は音声の長さと指定速度の長い方を待つ ' + JSON.stringify(gaps));
  await click('#play-btn');
  const p1 = await ev('EITO.app.getCard().pos'); await sleep(900);
  ok(await ev('EITO.app.getCard().pos') === p1, '一時停止で止まる');
  await click('[data-act="sheet"]'); await sleep(300); await shot('flash-sheet');
  await ev('(()=>{const r=document.querySelector("[data-set=speed]"); r.value="3.5"; r.dispatchEvent(new Event("input",{bubbles:true}))})()');
  ok(await ev('EITO.app.getState().settings.speed') === 3.5, '速度スライダー 3.5秒');
  await click('[data-act="order"][data-v="random"]');
  ok(await ev('EITO.app.getState().settings.order') === 'random', 'ランダム順に切替');
  await ev('(()=>{const c=document.querySelector("[data-set=showWordInFlash]"); c.checked=true; c.dispatchEvent(new Event("change",{bubbles:true}))})()');
  await click('[data-act="sheet-close"]'); await sleep(300);
  ok(await exists('.flash-word'), 'カードに絵とことばを表示');
  await shot('flash-with-word');
  await ev('(()=>{const s=EITO.app.getState().settings; s.order="ordered"; s.showWordInFlash=false})()');
  await device(390, 844, 3); await click('[data-act="home"]'); await click('[data-to="flash"]'); await sleep(500); await shot('flash-iphone');
  ok(await ev('getComputedStyle(document.querySelector(".card-foot .arrow-btn.foot")).display') !== 'none', 'iPhone縦: 下にまえ/つぎボタン');

  console.log('え と ことば');
  await click('[data-act="home"]'); await click('[data-to="picture"]'); await sleep(500);
  await shot('picture-iphone');
  ok(await ev('document.querySelector(".pic-word em").textContent') === 'あ', 'ことばの中の文字を強調');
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
  await device(1180, 820, 2); await click('[data-act="home"]'); await click('[data-to="picture"]'); await sleep(500); await shot('picture-ipad-land');

  console.log('みぢかな ことば');
  await click('[data-act="home"]'); await click('[data-to="words"]'); await sleep(500);
  ok(await ev('document.querySelectorAll(".word-tiles .tile").length') === 3, '「えいと」が3文字のタイル');
  await click('.tile'); await shot('words-ipad-land');

  console.log('音声クイズ');
  await click('[data-act="home"]'); await click('[data-to="quiz"]'); await sleep(800);
  ok(await exists('.choice'), '選択肢が表示される');
  const q0 = await ev('EITO.app.getQ().cur');
  ok(q0.choices.length === 2, '初めての文字は2択から（自動難易度） n=' + q0.choices.length);
  // 連続タップしても声が重ならない
  await ev('EITO.audio.unlock(), true');
  for (let i = 0; i < 6; i++) await click('#speaker');
  await sleep(900);
  const maxPlay = await ev('new Promise(r=>{let m=0; const t=setInterval(()=>{m=Math.max(m, EITO.audio.playingCount())},20); setTimeout(()=>{clearInterval(t); r(m)},1500)})');
  ok(maxPlay <= (await ev('EITO.audio.last.keys.length')), 'スピーカーを連続タップしても音声が重ならない（同時再生 ' + maxPlay + '）');
  ok(!(await ev('speechSynthesis.speaking && EITO.audio.playingCount() > 0')), '同梱音声と端末の読み上げが同時に鳴らない');
  await shot('quiz-ipad-land');
  // わざと間違える
  const wrong = q0.choices.find(c => c !== q0.target);
  await click('.choice[data-id="' + wrong + '"]'); await sleep(400);
  ok(await ev(`document.querySelector('.choice[data-id="${wrong}"]').classList.contains('nope')`), '不正解はやさしく揺れて薄くなる');
  ok(await ev(`EITO.app.getState().stats.hiragana["${q0.target}"].wrong`) === 1, '不正解を記録');
  ok(await ev(`document.querySelector('.choice[data-id="${q0.target}"]').classList.contains('glow')`), '残り1つになったら正解を光らせる');
  await shot('quiz-wrong');
  await click('.choice[data-id="' + q0.target + '"]'); await sleep(200);
  ok(await ev('EITO.app.getState().stars') === 0, '再回答の正解では星は増えない（学習成果のみ）');
  await sleep(2200);
  // 正解を続ける
  async function answerRight(label, shotAt) {
    await ev('new Promise(r=>{const t=setInterval(()=>{const q=EITO.app.getQ(); if(q&&q.cur&&!q.busy&&document.querySelector(".choice:not(:disabled)")){clearInterval(t);r()}},100)})');
    const t = await ev('EITO.app.getQ().cur.target');
    await tap('.choice[data-id="' + t + '"]');
    if (shotAt) { await sleep(shotAt); await shot(label); }
  }
  await answerRight('quiz-correct-1', 450);
  ok(await ev('EITO.app.getState().stars') === 1, '初回正解で星+1');
  ok(await ev('/^praiseN?:/.test(EITO.audio.last.keys[0])'), '正解で褒め音声');
  await sleep(2000);
  ok(await exists('.reveal'), '星1つで「らいおん」解放演出');
  await sleep(1200); await shot('reveal-lion');
  ok(await ev('EITO.app.getState().unlocked.includes("lion")'), 'らいおん を図鑑に登録');
  await ev('document.querySelector(".reveal").dispatchEvent(new PointerEvent("pointerup",{bubbles:true}))'); await sleep(900);
  await ev('new Promise(r=>{const t=setInterval(()=>{if(!document.querySelector(".reveal")){clearInterval(t);r()}},100)})');
  await answerRight();
  await sleep(300);
  await answerRight('quiz-streak3', 700);
  ok(await ev('EITO.app.getQ().streak') === 3, '3連続正解');
  ok(await exists('.fx-rainbow'), '3連続で虹の演出');
  ok(await ev('EITO.audio.last.keys[0]') === 'streak:3' || await ev('EITO.audio.last.keys[0]') === 'streakN:3', '3連続の特別な褒め音声');
  // 演出中でもタップで次の問題へ（前の音声は止める）
  const tSkip = await ev("Date.now()");
  await ev('document.querySelector(".quiz-stage, main, body").dispatchEvent(new PointerEvent("pointerup",{bubbles:true}))');
  await ev('document.querySelector(".scr-quiz, main, body").click()');
  // 次の問題、または「なかま ゲット」の画面（星がたまったとき）がすぐ出ればよい
  await ev('new Promise(r=>{const t=setInterval(()=>{const q=EITO.app.getQ(); if(document.querySelector(".reveal") || (q.cur && !q.pending && document.querySelector(".choice:not(:disabled)"))){clearInterval(t);r()}},30)})');
  const dt = (await ev("Date.now()")) - tSkip;
  await ev('new Promise(r=>{const t=setInterval(()=>{const q=EITO.app.getQ(); const rv=document.querySelector(".reveal.open"); if(rv) rv.dispatchEvent(new PointerEvent("pointerup",{bubbles:true})); if(q.cur && !q.pending && !document.querySelector(".reveal") && document.querySelector(".choice:not(:disabled)")){clearInterval(t);r()}},200)})');
  ok(dt < 1500, '演出中のタップですぐ次の問題へ (' + dt + 'ms)');
  await sleep(700);
  ok(!(await exists('.fx-rainbow')) && !(await exists('.fx-banner')), '前の演出を片付ける');
  ok(!/^streak/.test(await ev('EITO.audio.last.keys[0]')), '前の褒め音声は止めて次の問題の音声へ');
  ok(await ev('EITO.app.getState().stars') === 4, '3連続ボーナス（星 1+1+(1+1)=4）');
  await ev('new Promise(r=>{const t=setInterval(()=>{const q=EITO.app.getQ(); if(q.cur && !q.busy && !document.querySelector(".reveal")){clearInterval(t);r()} else { const rv=document.querySelector(".reveal.open"); if(rv) rv.dispatchEvent(new PointerEvent("pointerup",{bubbles:true})) }},300)})');
  await answerRight();
  await ev('new Promise(r=>{const t=setInterval(()=>{const q=EITO.app.getQ(); const rv=document.querySelector(".reveal.open"); if(rv) rv.dispatchEvent(new PointerEvent("pointerup",{bubbles:true})); if(q.cur && !q.busy && !document.querySelector(".reveal")){clearInterval(t);r()}},300)})');
  await answerRight(); await sleep(700);
  ok(await ev('EITO.app.getQ().streak') === 5, '5連続正解');
  ok(await exists('.fx-rays'), '5連続で光線・星の雨の演出');
  ok(await exists('.fx-mascot.big'), 'キャラクターが大きくジャンプ');
  await shot('quiz-streak5');
  // セッション終了まで
  for (let i = 0; i < 6; i++) {
    const done = await ev('!!document.querySelector(".session-end")');
    if (done) break;
    await ev('new Promise(r=>{const t=setInterval(()=>{const q=EITO.app.getQ(); const rv=document.querySelector(".reveal.open"); if(rv) rv.dispatchEvent(new PointerEvent("pointerup",{bubbles:true})); if(document.querySelector(".session-end") || (q.cur && !q.busy && !document.querySelector(".reveal") && document.querySelector(".choice:not(:disabled)"))){clearInterval(t);r()}},300)})');
    if (await ev('!!document.querySelector(".session-end")')) break;
    await answerRight();
  }
  await ev('new Promise(r=>{const t=setInterval(()=>{const rv=document.querySelector(".reveal.open"); if(rv) rv.dispatchEvent(new PointerEvent("pointerup",{bubbles:true})); if(document.querySelector(".session-end")){clearInterval(t);r()}},300)})');
  ok(await exists('.session-end'), '8問で「がんばったね」画面');
  await sleep(600); await shot('quiz-end');
  const st = await ev('EITO.app.getState()');
  ok(st.totalCorrect === 7 && st.bestStreak === 7, '累計正解7・最高連続7 (' + st.totalCorrect + ',' + st.bestStreak + ')');
  ok(st.trophies.includes('first') && st.trophies.includes('s3') && st.trophies.includes('s5'), 'トロフィー獲得（はじめて・3連続・5連続）');
  ok(st.days.length === 1, '学習日を記録');
  await click('[data-act="again"]'); await sleep(800);
  ok(await exists('.choice'), 'もっと → 新しいセッション');
  ok(await ev('EITO.app.getQ().streak') === 0 && await ev('EITO.app.getState().stars') === st.stars, '連続が途切れても星は減らない');

  console.log('4択・iPhone/iPad の配置');
  await ev('window.__mark4 = 1; EITO.app.getState().settings.choices="4"'); await click('[data-act="home"]');
  const homeInfo = await ev('new Promise(r=>{let n=0; const t=setInterval(()=>{n++; if(document.querySelector("[data-to=quiz]") || n>50){clearInterval(t); r({ok:!!document.querySelector("[data-to=quiz]"), mark: window.__mark4===1, scr: document.querySelector("main") && document.querySelector("main").className, reveal: !!document.querySelector(".reveal")})}},100)})');
  ok(homeInfo.ok && homeInfo.mark, 'おうちボタンでホームへ（再読み込みなし）' + (homeInfo.ok && homeInfo.mark ? '' : ' ' + JSON.stringify(homeInfo)));
  if (!homeInfo.ok) await click('[data-act="home"]');
  await click('[data-to="quiz"]'); await sleep(800);
  ok(await ev('EITO.app.getQ().cur.choices.length') === 4, '4択設定');
  await shot('quiz4-ipad-land');
  for (const [n, w, h, d] of DEVICES) {
    await device(w, h, d); await sleep(400);
    const fit = await ev('(()=>{const b=[...document.querySelectorAll(".choice")].map(e=>e.getBoundingClientRect()); return b.every(r=>r.bottom<=innerHeight+2 && r.right<=innerWidth+2 && r.width>60)})()');
    ok(fit, n + ': 4択が画面内に収まる'); await shot('quiz4-' + n);
  }
  await ev('EITO.app.getState().settings.choices="3"'); await click('[data-act="home"]'); await click('[data-to="quiz"]'); await sleep(800);
  for (const [n, w, h, d] of DEVICES) { await device(w, h, d); await sleep(300); ok(await ev('[...document.querySelectorAll(".choice")].every(e=>{const r=e.getBoundingClientRect(); return r.bottom<=innerHeight+2 && r.width>60})'), n + ': 3択が画面内'); await shot('quiz3-' + n); }
  await ev('EITO.app.getState().settings.choices="auto"');

  console.log('そっくり もじ');
  await device(1180, 820, 2);
  await click('[data-act="home"]'); await click('[data-to="similar"]'); await sleep(800);
  const sq = await ev('EITO.app.getQ().cur');
  const pairOK = await ev(`EITO.data.PACKS.hiragana.similarPairs.some(p=>p.includes("${sq.target}") && p.every(x=>${JSON.stringify(sq.choices)}.includes(x)))`);
  ok(pairOK, 'そっくりペアが選択肢に並ぶ: ' + sq.choices.join(' '));
  await shot('similar');

  console.log('ヒント');
  await click('[data-act="hint"]'); await sleep(300);
  ok(await exists('#hint:not([hidden]) .emoji'), 'ヒントで絵とことばを表示');
  ok(await ev(`EITO.app.getState().stats.hiragana["${sq.target}"].hints`) >= 1, 'ヒント使用を記録');

  console.log('ずかん');
  await click('[data-act="home"]'); await click('[data-to="zukan"]'); await sleep(500);
  ok(await ev('document.querySelectorAll(".z-card.open").length') === (await ev('EITO.app.getState().unlocked.length')), '解放済みだけカラー表示');
  ok(await exists('.z-card.next'), '次のなかまを表示');
  await shot('zukan');
  await click('[data-act="z-tab"][data-tab="trophy"]'); await sleep(300); await shot('zukan-trophy');
  await device(390, 844, 3); await sleep(300); await shot('zukan-iphone');

  console.log('保護者ゲート・管理画面');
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
  ok(await ev('document.querySelectorAll("[data-voice=learn] option").length') >= 2 && await ev('document.querySelectorAll("[data-voice=cheer] option").length') >= 2, '学習の声・褒めの声を個別に選べる');
  ok(await ev('/VOICEVOX:/.test(document.querySelector(".scr-parent, body").textContent)'), 'VOICEVOX のクレジット表記');
  const alt = await ev('EITO.audio.index().cheer.map(v=>v.id).find(id=>id!==EITO.audio.packs().cheer.id)');
  if (alt) {
    const learnBefore = await ev('EITO.audio.packs().learn.id');
    await ev('(()=>{const s=document.querySelector("[data-voice=cheer]"); s.value="' + alt + '"; s.dispatchEvent(new Event("change",{bubbles:true}))})()');
    await ev('new Promise(r=>{const t=setInterval(()=>{if(EITO.audio.packs().cheer && EITO.audio.packs().cheer.id==="' + alt + '"){clearInterval(t);r()}},100)})');
    ok(await ev('EITO.app.getState().settings.voiceCheer') === alt && await ev('EITO.audio.packs().learn.id') === learnBefore, '褒めの声だけを切り替え（学習の声はそのまま）');
    await ev('(()=>{const s=document.querySelector("[data-voice=cheer]"); s.value="tts"; s.dispatchEvent(new Event("change",{bubbles:true}))})()'); await sleep(400);
    ok(await ev('EITO.audio.packs().cheer === null && !EITO.audio.hasClip("praise:0") && EITO.audio.hasClip("k:あ")'), '褒めの声を端末の読み上げに');
    await ev('(()=>{const s=document.querySelector("[data-voice=cheer]"); s.value=EITO.audio.index().defaults.cheer; s.dispatchEvent(new Event("change",{bubbles:true}))})()'); await sleep(600);
  }
  await shot('parent-settings');
  await click('[data-act="test-fx"][data-t="4"]'); await sleep(900); await shot('fx-test-10streak');
  ok(await exists('.fx-trophy'), '10連続演出（トロフィー）');
  await sleep(3500);
  await click('[data-act="ptab"][data-tab="words"]'); await sleep(200);
  await click('[data-act="w-new"]'); await sleep(200);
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
  await ev('EITO.app.getState().settings.effects=0'); await click('[data-to="quiz"]'); await sleep(700);
  const t0 = await ev('EITO.app.getQ().cur.target'); await click('.choice[data-id="' + t0 + '"]'); await sleep(300);
  ok(!(await exists('.fx-banner')), '演出「なし」では紙吹雪・バナーを出さない');

  ok(navs.length === 0, '遊んでいる途中で勝手に再読み込みしない' + (navs.length ? ' ' + navs.length + '回: ' + navs.join(', ') : ''));
  ok(errors.length === 0, 'JavaScriptエラーなし' + (errors.length ? '\n    ' + errors.slice(0, 5).join('\n    ') : ''));
  console.log('\n' + pass + ' 件成功 / ' + fail + ' 件失敗  スクリーンショット: ' + OUT);
  ws.close(); chrome.kill();
  process.exit(fail ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
