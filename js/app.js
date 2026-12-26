/* えいとのひらがな探検 — 画面と操作 */
(function () {
  'use strict';
  const E = window.EITO, D = E.data, L = E.learner, S = E.store, AU = E.audio, FX = E.fx, M = E.mascot;
  const PACK = D.PACKS.hiragana, ITEMS = PACK.items, ALL = ITEMS.map(i => i.id);
  const byId = id => ITEMS.find(i => i.id === id);
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => [...(root || document).querySelectorAll(sel)];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const app = document.getElementById('app');

  const loaded = S.load();
  let state = loaded.state;
  const set = () => state.settings;
  const stats = () => state.stats.hiragana;
  function save() { S.save(state); }
  if (loaded.from === 'v1') save(); // 旧版データを新形式で保存（旧データは消さない）

  AU.init(set);
  FX.init(set);
  S.requestPersist();

  let screen = 'home', params = {}, updatePending = false;
  const timers = new Set();
  function later(fn, ms) { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); return t; }
  function clearTimers() { timers.forEach(clearTimeout); timers.clear(); }

  // ===== 共通 =====
  function name() { return (set().childName || 'えいと').trim(); }
  // 名前入りの音声は「えいと」で収録。呼び名を変えたときは名前なしの音声を使う
  const useNameClip = () => set().callName && name() === 'えいと';
  function praisePart(i) {
    const [w, n] = D.PRAISE[i];
    return [(useNameClip() ? 'praise:' : 'praiseN:') + i, set().callName ? w.replace('えいと', name()) : n];
  }
  let lastPraise = -1;
  function randomPraise() {
    let i;
    do { i = Math.floor(Math.random() * D.PRAISE.length); } while (i === lastPraise || i === D.PRAISE_LEARNED);
    lastPraise = i;
    return praisePart(i);
  }
  function streakPart(s) {
    const k = (useNameClip() ? 'streak:' : 'streakN:') + s;
    const text = (set().callName ? name() + '、 ' : '') + s + 'れんぞく！ ' + (s % 10 === 0 ? 'ちゃんぴおん！' : 'すごーい！');
    return AU.hasClip(k) || !AU.packs().cheer ? [k, text] : ['p:streak_any', 'れんぞく せいかい！ すごーい！'];
  }
  // 文字1つの音声（「を」は単体だと読みが紛らわしいので「ほんを よむ の を」）
  const kanaPart = ch => (ALL.includes(ch) ? ['k:' + ch, kanaSay(ch)] : ['?', ch]);
  const promptPart = ch => (ch === 'を' ? ['hint:を', 'ほんを よむ の、 を'] : kanaPart(ch));
  const wordPart = w => ['w:' + w, w];
  function poolIds() { const r = set().range; return r && r.length ? r.filter(id => ALL.includes(id)) : ALL.slice(); }
  function st(id) { return stats()[id] || L.blank(); }
  function markDay() { const d = S.dayKey(Date.now()); if (!state.days.includes(d)) state.days.push(d); }
  function masteredIds() { return ALL.filter(id => L.level(stats()[id]) === 'mastered'); }
  function summary() {
    const m = masteredIds();
    return {
      totalCorrect: state.totalCorrect, bestStreak: state.bestStreak, mastered: m.length,
      masteredRows: PACK.rows.filter(r => ITEMS.filter(i => i.row === r.id).every(i => m.includes(i.id))).map(r => r.id),
    };
  }
  function toast(msg) {
    $$('.toast').forEach(t => t.remove());
    const t = document.createElement('div');
    t.className = 'toast'; t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 2600);
    return t;
  }
  function kanaSay(ch) { return ch === 'を' ? 'お' : ch; }

  function bar(opts) {
    opts = opts || {};
    return '<header class="bar">' +
      (opts.home ? '<button class="round-btn home-btn" data-act="home" aria-label="おうちへ"><span>🏠</span></button>' : '<div class="brand"><span class="brand-logo">' + M('mini') + '</span><span class="brand-name">' + esc(name()) + 'の<br>ひらがな探検</span></div>') +
      '<div class="bar-mid">' + (opts.mid || '') + '</div>' +
      (opts.right != null ? opts.right : '<button class="stars-pill" data-act="go" data-to="zukan" aria-label="ほし と ずかん"><span class="star-ico">⭐</span><b class="star-count">' + state.stars + '</b></button>') +
      '</header>';
  }

  // ===== 画面遷移 =====
  function go(to, p) {
    if (updatePending && to === 'home' && !window.__eitoReloaded) { window.__eitoReloaded = true; location.reload(); return; }
    stopCards(); clearTimers(); AU.stop();
    screen = to; params = p || {};
    app.className = 'scr-' + to;
    const v = VIEWS[to] || VIEWS.home;
    app.innerHTML = '<div class="screen">' + v.html() + '</div>';
    window.scrollTo(0, 0);
    if (v.after) v.after();
  }

  const VIEWS = {};

  // ===== ホーム =====
  const MODES = [
    { to: 'flash', label: 'もじ カード', say: 'もじ カード', color: 'coral', icon: '<span class="kana-font">あ</span>' },
    { to: 'picture', label: 'え と ことば', say: 'え と ことば', color: 'sun', icon: '🍎' },
    { to: 'quiz', label: 'きいて タッチ', say: 'きいて タッチ', color: 'sky', icon: '🔊' },
    { to: 'similar', label: 'そっくり もじ', say: 'そっくり もじ', color: 'grape', icon: '<span class="kana-font duo">ね<small>れ</small></span>' },
    { to: 'words', label: 'みぢかな ことば', say: 'みぢかな ことば', color: 'mint', icon: '🚅' },
    { to: 'zukan', label: 'なかま ずかん', say: 'なかま ずかん', color: 'pink', icon: '🦁' },
  ];
  VIEWS.home = {
    html() {
      const n = masteredIds().length, got = state.unlocked.length;
      return bar({ right: '<div class="bar-right"><button class="stars-pill" data-act="go" data-to="zukan" aria-label="ほし"><span class="star-ico">⭐</span><b class="star-count">' + state.stars + '</b></button><button class="round-btn lock-btn" data-act="gate" aria-label="保護者メニュー">🔒</button></div>' }) +
        '<section class="hero">' +
        '<button class="hero-mascot" data-act="poke" aria-label="ぽっけ">' + M('idle') + '</button>' +
        '<div class="hero-talk"><div class="bubble">' + esc(name()) + '、<br>なにで あそぶ？</div>' +
        '<div class="sprout-meter" aria-label="おぼえたもじ ' + n + ' / 46"><span class="sm-ico">🌱</span><div class="sm-bar"><i style="width:' + (n / 46 * 100) + '%"></i></div><b>' + n + '<small>/46</small></b></div></div>' +
        '</section>' +
        '<nav class="modes">' + MODES.map(m =>
          '<button class="mode c-' + m.color + '" data-act="mode" data-to="' + m.to + '" data-say="' + esc(m.say) + '"><span class="mode-ico">' + m.icon + '</span><span class="mode-label">' + m.label + '</span>' +
          (m.to === 'zukan' ? '<span class="mode-badge">' + got + '/' + D.COLLECTION.length + '</span>' : '') + '</button>').join('') +
        '</nav>';
    },
  };

  // ===== カード（もじ / え と ことば / みぢかな ことば） =====
  let card = null;
  function buildDeck(kind) {
    let deck;
    if (kind === 'words') deck = state.words.slice();
    else { const ids = poolIds(); deck = ITEMS.filter(i => ids.includes(i.id)); }
    if (set().order === 'random') deck = L.shuffle(deck);
    return deck;
  }
  function stopCards() { if (card && card.timer) clearTimeout(card.timer); if (card) { card.timer = null; card.playing = false; } }

  function cardHTML(kind) {
    const title = { flash: 'もじ カード', picture: 'え と ことば', words: 'みぢかな ことば' }[kind];
    return bar({ home: true, mid: '<span class="mid-title">' + title + '</span><span class="count-chip" id="card-count"></span>', right: '<button class="round-btn" data-act="sheet" aria-label="せってい">⚙️</button>' }) +
      (kind === 'picture' ? '<div class="pic-toggles"><button class="tog" data-act="pic-tog" data-k="picShowKana" aria-label="もじを だす／かくす"><span class="kana-font">あ</span></button><button class="tog" data-act="pic-tog" data-k="picShowArt" aria-label="えを だす／かくす">🖼️</button><button class="tog" data-act="pic-word" aria-label="べつの ことば">🔄</button></div>' : '') +
      '<main class="card-stage" id="stage">' +
      '<button class="arrow-btn prev" data-act="prev" aria-label="まえ">‹</button>' +
      '<div class="bigcard-wrap"><div class="bigcard" id="bigcard" role="button" aria-label="よみあげ"></div></div>' +
      '<button class="arrow-btn next" data-act="next" aria-label="つぎ">›</button>' +
      '</main>' +
      '<footer class="card-foot"><button class="arrow-btn foot" data-act="prev" aria-label="まえ">‹</button><button class="play-btn" data-act="play" id="play-btn" aria-label="じどう"></button><div class="progress-line"><i id="prog"></i></div><button class="arrow-btn foot" data-act="next" aria-label="つぎ">›</button></footer>' +
      sheetHTML(kind);
  }

  function sheetHTML(kind) {
    const s = set();
    return '<div class="sheet" id="sheet" hidden><div class="sheet-card">' +
      '<div class="sheet-row"><span>⏱ はやさ</span><input type="range" min="0.5" max="5" step="0.5" value="' + s.speed + '" data-set="speed"><b id="speed-val">' + s.speed + 'びょう</b></div>' +
      '<div class="sheet-row"><span>じゅんばん</span><div class="seg">' +
      '<button class="' + (s.order === 'ordered' ? 'on' : '') + '" data-act="order" data-v="ordered">あいう</button><button class="' + (s.order === 'random' ? 'on' : '') + '" data-act="order" data-v="random">🔀 ばらばら</button></div></div>' +
      (kind === 'flash' ? '<div class="sheet-row"><span>🖼 えも だす</span><label class="switch"><input type="checkbox" data-set="showWordInFlash" ' + (s.showWordInFlash ? 'checked' : '') + '><i></i></label></div>' : '') +
      (kind !== 'words' ? '<div class="sheet-row"><span>もじを えらぶ</span><button class="chip-btn" data-act="range-open">' + poolIds().length + 'もじ ›</button></div>' : '') +
      '<button class="sheet-close" data-act="sheet-close">とじる</button></div></div>';
  }

  function startCards(kind) {
    card = { kind, deck: buildDeck(kind), pos: 0, playing: false, timer: null, alt: {} };
    if (!card.deck.length) { card.deck = kind === 'words' ? D.DEFAULT_WORDS.slice() : ITEMS.slice(); }
    showCard(0);
    bindSwipe($('#stage'));
  }

  function showCard(dir, silent) {
    const c = card, d = c.deck[c.pos], el = $('#bigcard');
    if (!el || !d) return;
    let inner = '';
    if (c.kind === 'flash') {
      inner = '<div class="kana kana-font">' + d.char + '</div>' + (set().showWordInFlash ? '<div class="flash-word"><span class="emoji">' + wordOf(d)[1] + '</span>' + hl(wordOf(d)[0], d.char) + '</div>' : '');
    } else if (c.kind === 'picture') {
      const [w, em] = wordOf(d);
      inner = '<div class="pic-kana ' + (set().picShowKana ? '' : 'hidden-part') + '"><span class="kana-font">' + d.char + '</span></div>' +
        '<div class="pic-art ' + (set().picShowArt ? '' : 'hidden-part') + '"><span class="emoji">' + em + '</span></div>' +
        '<div class="pic-word kana-font">' + hl(w, d.char) + '</div>';
    } else {
      inner = '<div class="word-art">' + (d.photo ? '<img src="' + d.photo + '" alt="">' : '<span class="emoji">' + esc(d.emoji) + '</span>') + '</div>' +
        '<div class="word-tiles">' + [...d.word].map(ch => ch === ' ' ? '<span class="gap"></span>' : '<button class="tile kana-font" data-act="tile" data-ch="' + esc(ch) + '">' + esc(ch) + '</button>').join('') + '</div>';
    }
    el.className = 'bigcard k-' + c.kind + (dir > 0 ? ' in-r' : dir < 0 ? ' in-l' : ' in-pop');
    el.innerHTML = inner;
    const cc = $('#card-count'); if (cc) cc.textContent = (c.pos + 1) + ' / ' + c.deck.length;
    const pr = $('#prog'); if (pr) pr.style.width = ((c.pos + 1) / c.deck.length * 100) + '%';
    const pb = $('#play-btn'); if (pb) { pb.innerHTML = c.playing ? '⏸' : '▶'; pb.classList.toggle('on', c.playing); }
    $$('.pic-toggles .tog').forEach(b => { if (b.dataset.k) b.classList.toggle('off', !set()[b.dataset.k]); });
    const h = silent ? null : speakCard();
    if (c.kind !== 'words') { const s = L.norm(stats()[d.id]); s.views++; stats()[d.id] = s; markDay(); save(); }
    return h;
  }
  function wordOf(item) { const i = (card && card.alt[item.id]) || 0; return item.words[i % item.words.length]; }
  function hl(word, ch) {
    const i = word.indexOf(ch);
    if (i < 0) return esc(word);
    return esc(word.slice(0, i)) + '<em>' + esc(ch) + '</em>' + esc(word.slice(i + 1));
  }
  /** カードを読む。戻り値 { ms, done }（自動再生の待ち時間に使う） */
  function speakCard() {
    const c = card, d = c && c.deck[c.pos];
    if (!d) return { ms: 0, done: Promise.resolve() };
    if (c.kind === 'flash') return AU.say(set().showWordInFlash ? [kanaPart(d.char), wordPart(wordOf(d)[0])] : [kanaPart(d.char)], { gap: 0.25 });
    if (c.kind === 'picture') { const w = wordOf(d)[0]; return AU.say(d.char === 'を' ? [wordPart(w)] : [kanaPart(d.char), wordPart(w)], { gap: 0.25 }); }
    // 保護者が追加したことばは音声が無いので端末の読み上げ
    return AU.say([d.say ? ['?', d.say] : wordPart(d.word)]);
  }
  function moveCard(delta) {
    const c = card; if (!c) return null;
    c.pos = (c.pos + delta + c.deck.length) % c.deck.length;
    if (c.pos === 0 && delta > 0 && set().order === 'random') c.deck = L.shuffle(c.deck);
    AU.sfx('page');
    return showCard(delta);
  }
  function togglePlay() {
    const c = card;
    c.playing = !c.playing;
    if (c.playing) schedule(speakCard()); else { clearTimeout(c.timer); c.timer = null; }
    const pb = $('#play-btn'); pb.innerHTML = c.playing ? '⏸' : '▶'; pb.classList.toggle('on', c.playing);
  }
  /**
   * 自動再生：次のカードまでの時間 = max(設定の速さ, 音声の長さ + 0.25秒)。
   * 速さを短くしても声が途中で切れない。長さが分からない読み上げは終わるのを待つ。
   */
  function schedule(h) {
    const c = card; clearTimeout(c.timer);
    if (!c.playing) return;
    const my = c.tick = (c.tick || 0) + 1, t0 = Date.now(), min = set().speed * 1000;
    const advance = () => { if (card === c && c.playing && c.tick === my) schedule(moveCard(1)); };
    if (!h) { c.timer = setTimeout(advance, min); return; }
    if (h.ms != null) { c.timer = setTimeout(advance, Math.max(min, h.ms + 250)); return; }
    h.done.then(() => { if (c.tick !== my) return; c.timer = setTimeout(advance, Math.max(250, min - (Date.now() - t0))); });
  }

  let swipeLock = 0;
  function bindSwipe(el) {
    if (!el) return;
    let sx = null, sy = null;
    el.addEventListener('pointerdown', e => { sx = e.clientX; sy = e.clientY; }, { passive: true });
    el.addEventListener('pointerup', e => {
      if (sx == null) return;
      const dx = e.clientX - sx, dy = e.clientY - sy; sx = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        swipeLock = Date.now();
        const h = moveCard(dx < 0 ? 1 : -1);
        if (card.playing) schedule(h);
      }
    }, { passive: true });
    el.addEventListener('pointercancel', () => { sx = null; });
  }

  ['flash', 'picture', 'words'].forEach(k => { VIEWS[k] = { html: () => cardHTML(k), after: () => startCards(k) }; });

  // ===== クイズ =====
  let Q = null;
  function startQuiz(mode, override) {
    Q = { mode, override: override || null, log: [], retry: [], n: 0, starsEarned: 0, streak: 0, cur: null, prevIndex: null, lastPair: null, len: set().sessionLength, busy: false };
  }
  function quizPool() { return Q.override && Q.override.length ? Q.override : poolIds(); }

  VIEWS.quiz = {
    html: () => bar({ home: true, mid: '<div class="q-dots" id="q-dots"></div>' }) +
      '<section class="q-top"><div class="q-mascot" id="q-mascot">' + M('idle') + '</div>' +
      '<button class="speaker" id="speaker" data-act="replay" aria-label="もういちど きく"><span class="sp-ico">🔊</span><span class="sp-wave"></span></button>' +
      '<div class="q-side"><div class="streak" id="streak" hidden></div><button class="round-btn hint-btn" data-act="hint" aria-label="ヒント">💡</button></div></section>' +
      '<div class="hint-bubble" id="hint" hidden></div>' +
      '<section class="choices" id="choices"></section>',
    after: () => nextQuestion(true),
  };
  VIEWS.similar = VIEWS.quiz;

  function dots() {
    const el = $('#q-dots'); if (!el) return;
    if (!Q.len) { el.innerHTML = '<span class="q-count">' + (Q.n + 1) + '</span>'; return; }
    el.innerHTML = Array.from({ length: Q.len }, (_, i) => '<i class="' + (i < Q.n ? (Q.log[i] && Q.log[i].ok ? 'ok' : 'done') : i === Q.n ? 'now' : '') + '"></i>').join('');
  }

  function nextQuestion(first) {
    if (!Q) startQuiz(screen === 'similar' ? 'similar' : 'listen');
    if (Q.len && Q.n >= Q.len) return sessionEnd();
    const sts = stats(), pool = quizPool();
    let target, choices;
    if (Q.mode === 'similar') {
      const pair = L.pickSimilarPair(PACK.similarPairs, sts, pool, Q.lastPair);
      Q.lastPair = pair;
      const [a, b] = pair, wa = L.weakScore(sts[a]), wb = L.weakScore(sts[b]);
      target = Math.random() < (wa > wb ? 0.65 : wa < wb ? 0.35 : 0.5) ? a : b;
      const partner = target === a ? b : a;
      const n = set().choices === 'auto' ? (L.level(sts[target]) === 'mastered' ? 3 : 2) : Number(set().choices);
      const extra = L.shuffle((PACK.similar[target] || []).filter(x => x !== partner && !PACK.sameSound.some(g => g.includes(x) && g.includes(target))));
      const others = [partner, ...extra, ...L.shuffle(ALL.filter(x => x !== target && x !== partner && !extra.includes(x)))].slice(0, n - 1);
      choices = L.shuffle([target, ...others]);
    } else {
      target = L.pickNext({ pool, stats: sts, now: Date.now(), session: Q }).id;
      const lv = L.level(sts[target]);
      const n = L.choiceCount(set().choices, lv, Q.log);
      const useSimilar = set().similarMix && (lv === 'mastered' || L.isEasy(sts[target]));
      choices = L.makeChoices({ target, n, pool, all: ALL, similar: PACK.similar, sameSound: PACK.sameSound, useSimilar, prevIndex: Q.prevIndex });
    }
    Q.prevIndex = choices.indexOf(target);
    Q.cur = { target, choices, wrong: new Set(), hinted: false, recorded: false, answered: false, t0: 0, easy: L.isEasy(sts[target]), before: L.level(sts[target]) };
    Q.busy = false;
    renderChoices();
    dots();
    mascotMood('idle');
    ask(first);
  }

  function renderChoices() {
    const c = Q.cur, box = $('#choices');
    if (!box) return;
    box.className = 'choices n' + c.choices.length;
    box.innerHTML = c.choices.map((id, i) => '<button class="choice kana-font" data-act="answer" data-id="' + id + '" style="--i:' + i + '">' + id + '</button>').join('');
    const h = $('#hint'); if (h) h.hidden = true;
  }

  function ask(first) {
    const c = Q.cur;
    const parts = [];
    if (first) parts.push(Q.mode === 'similar' ? ['p:intro_similar', 'よく みてね。'] : ['p:intro_listen', 'おとを きいて、 タッチしてね。']);
    parts.push(Q.mode === 'similar' ? ['which:' + c.target, PACK.prompt(c.target) + '、 は どっち？'] : promptPart(c.target));
    speaking(true);
    AU.say(parts, { gap: 0.3 }).done.then(() => { if (Q && Q.cur === c) { speaking(false); if (!c.t0) c.t0 = Date.now(); } });
    // 正解したときの音声を先読みしておく（遅延なく褒められるように）
    AU.preload(['retry:' + c.target, 'k:' + c.target]);
  }
  function speaking(on) { const sp = $('#speaker'); if (sp) sp.classList.toggle('talking', on); }
  function mascotMood(m) {
    const el = $('#q-mascot .mascot'); if (!el) return;
    el.classList.remove('idle', 'happy', 'think', 'cheer');
    void el.offsetWidth;
    el.classList.add(m);
  }

  function recordOutcome(outcome) {
    const c = Q.cur;
    if (c.recorded) return;
    c.recorded = true;
    const ms = c.t0 ? Date.now() - c.t0 : 0;
    stats()[c.target] = L.record(stats()[c.target], outcome, ms, Date.now());
    markDay();
  }

  function answer(id, btn) {
    const c = Q && Q.cur;
    if (!c || c.answered || c.wrong.has(id) || Q.busy) return;
    if (!c.t0) c.t0 = Date.now() - 1500;
    if (id === c.target) return onCorrect(btn);
    // ---- 不正解：やさしく再回答をうながす ----
    if (!c.recorded) { recordOutcome('wrong'); L.scheduleRetry(Q, c.target); Q.streak = 0; save(); }
    c.wrong.add(id);
    btn.classList.add('nope'); btn.disabled = true;
    AU.sfx('soft');
    mascotMood('think');
    updateStreak();
    const left = c.choices.filter(x => !c.wrong.has(x));
    if (c.wrong.size >= 2 || left.length === 1) { const ok = $('.choice[data-id="' + c.target + '"]'); if (ok) ok.classList.add('glow'); }
    const n = Math.min(c.wrong.size, 3);
    const say = [null, 'おしいね！ もういっかい。', 'だいじょうぶ。 もういちど きいてね。', 'いいね、 もうすこし！'][n];
    speaking(true);
    AU.say([['p:wrong' + n, say], promptPart(c.target)], { gap: 0.3 }).done.then(() => { if (Q && Q.cur === c) speaking(false); });
  }

  function onCorrect(btn) {
    const c = Q.cur;
    c.answered = true; Q.busy = true;
    const firstTry = c.wrong.size === 0 && !c.hinted;
    recordOutcome(firstTry ? 'ok' : c.hinted && !c.wrong.size ? 'hint' : 'wrong');
    Q.log.push({ id: c.target, ok: firstTry, easy: c.easy });
    Q.n++;
    $$('.choice').forEach(b => { if (b !== btn) b.classList.add('fade'); b.disabled = true; });
    btn.classList.remove('glow'); btn.classList.add('yay');
    mascotMood('happy');
    const r = btn.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
    let wait, voice;
    let gained = 0;
    if (firstTry) {
      Q.streak++;
      state.totalCorrect++;
      state.bestStreak = Math.max(state.bestStreak, Q.streak);
      const s = Q.streak;
      const tier = s % 10 === 0 ? 4 : s % 5 === 0 ? 3 : s % 3 === 0 ? 2 : 1;
      gained = 1 + (tier === 4 ? 3 : tier === 3 ? 2 : tier === 2 ? 1 : 0);
      const nowLv = L.level(stats()[c.target]);
      const learnedNew = nowLv === 'mastered' && c.before !== 'mastered';
      if (learnedNew) gained += 2;
      state.stars += gained; Q.starsEarned += gained;
      const text = tier === 1 ? 'だいせいかい！' : s + 'れんぞく！';
      const sub = learnedNew ? '「' + c.target + '」を おぼえた！' : tier >= 2 ? 'すごーい！' : '';
      const part = tier >= 2 ? streakPart(s) : learnedNew ? praisePart(D.PRAISE_LEARNED) : randomPraise();
      AU.sfx(['', 'fanfare1', 'fanfare1', 'fanfare2', 'fanfare3'][tier]);
      later(() => AU.sfx('star'), 450);
      FX.correct(x, y, tier, text, sub);
      voice = AU.say([part]);
      // テンポ重視：通常 1.1〜2秒、連続正解の特別演出 2〜3秒で次へ
      wait = tier === 1 ? clamp((voice.ms || 1400) + 150, 1100, 2000) : clamp((voice.ms || 2400) + 200, 2000, 3000);
    } else {
      Q.streak = 0;
      AU.sfx('correct');
      FX.gentle(x, y);
      voice = AU.say([['retry:' + c.target, c.target + '、 できたね！']]);
      wait = clamp((voice.ms || 1400) + 150, 1100, 2000);
    }
    Q.canSkipAt = Date.now() + 400;
    updateStreak();
    if (gained) { const pill = $('.stars-pill'); FX.flyStar(btn, pill, gained); later(() => { const sc = $('.star-count'); if (sc) sc.textContent = state.stars; }, 1300); }
    const reveals = checkRewards();
    save();
    dots();
    Q.pending = { reveals, timer: null, started: false };
    if (set().autoNext) Q.pending.timer = later(proceed, wait);
    else showNextButton();
  }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /** 次の問題へ（自動、または演出中に画面をタップしたとき）。前の音声と演出はすぐ止める */
  async function proceed() {
    const p = Q && Q.pending;
    if (!p || p.started) return;
    p.started = true;
    clearTimeout(p.timer);
    AU.stop();
    FX.clearOverlays();
    for (const rv of p.reveals) await showReveal(rv);
    if (screen !== 'quiz' && screen !== 'similar') return;
    Q.pending = null;
    nextQuestion(false);
  }
  /** 演出中のタップで先へ進めるか */
  function canSkip() { return Q && Q.pending && !Q.pending.started && Date.now() >= (Q.canSkipAt || 0) && !FX.busy(); }

  function showNextButton() {
    const box = $('#choices');
    if (!box) return;
    const b = document.createElement('button');
    b.className = 'next-big'; b.dataset.act = 'next-q'; b.setAttribute('aria-label', 'つぎ'); b.textContent = '▶';
    box.appendChild(b);
  }

  function updateStreak() {
    const el = $('#streak'); if (!el) return;
    if (Q.streak >= 2) { el.hidden = false; el.innerHTML = '🔥<b>' + Q.streak + '</b>'; el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump'); }
    else el.hidden = true;
  }

  function hint() {
    const c = Q && Q.cur; if (!c || c.answered) return;
    if (!c.recorded) { c.hinted = true; recordOutcome('hint'); L.scheduleRetry(Q, c.target); Q.streak = 0; updateStreak(); save(); }
    const it = byId(c.target), [w, em] = it.words[0];
    const h = $('#hint');
    h.innerHTML = '<span class="emoji">' + em + '</span><span class="kana-font">' + hl(w, it.char) + '</span>';
    h.hidden = false;
    AU.say([['hint:' + c.target, w + ' の ' + c.target]]);
  }

  function checkRewards() {
    const out = [];
    for (const item of D.COLLECTION) {
      if (state.stars >= item.need && !state.unlocked.includes(item.id)) { state.unlocked.push(item.id); out.push({ type: 'item', item }); }
    }
    const sm = summary();
    for (const t of D.TROPHIES) {
      if (!state.trophies.includes(t.id) && t.test(sm)) { state.trophies.push(t.id); out.push({ type: 'trophy', item: t }); }
    }
    return out.slice(0, 3); // 一度に出す演出は最大3つ（残りも図鑑には入っている）
  }

  function showReveal(rv) {
    if (rv.type === 'item') {
      return FX.reveal({ kicker: 'なかま ゲット！', icon: rv.item.emoji, name: rv.item.name, onOpen: () => { AU.sfx('unlock'); AU.say([['unlock:' + rv.item.id, rv.item.name + ' が きたよ！']]); } });
    }
    return FX.reveal({ kicker: 'トロフィー ゲット！', icon: rv.item.icon, name: rv.item.name, onOpen: () => { AU.sfx('fanfare2'); AU.say([['trophy:' + rv.item.id, 'トロフィー ゲット！ ' + rv.item.name]]); } });
  }

  function sessionEnd() {
    const box = $('#choices'), top = $('.q-top');
    if (top) top.style.visibility = 'hidden';
    box.className = 'session-end';
    box.innerHTML = '<div class="end-card"><div class="end-mascot">' + M('cheer') + '</div><div class="end-title">がんばったね！</div>' +
      '<div class="end-stars">⭐ <b>+' + Q.starsEarned + '</b></div>' +
      '<div class="end-btns"><button class="big-btn c-sky" data-act="again" aria-label="もっと">🔁</button><button class="big-btn c-sun" data-act="home" aria-label="おうち">🏠</button></div></div>';
    AU.sfx('fanfare1');
    const n = Q.starsEarned;
    AU.say([['p:end', 'がんばったね！'], n > 0 && n <= 40 ? ['stars:' + n, 'ほしが ' + n + 'こ ふえたよ。'] : null, ['p:more', 'もっと やる？']], { gap: 0.35 });
  }

  // ===== なかま ずかん =====
  VIEWS.zukan = {
    html() {
      const tab = params.tab || 'items';
      const nextItem = D.COLLECTION.find(c => !state.unlocked.includes(c.id));
      const got = state.unlocked.length;
      let body;
      if (tab === 'items') {
        body = '<div class="zukan-grid">' + D.COLLECTION.map(c => {
          const open = state.unlocked.includes(c.id);
          const isNext = nextItem && nextItem.id === c.id;
          return '<button class="z-card ' + (open ? 'open' : 'locked') + (isNext ? ' next' : '') + '" ' + (open ? 'data-act="z-say" data-key="w:' + esc(c.name) + '" data-say="' + esc(c.name) + '"' : 'data-act="z-locked"') + '>' +
            '<span class="z-art">' + c.emoji + '</span><span class="z-name">' + (open ? c.name : isNext ? '⭐' + c.need : '？') + '</span></button>';
        }).join('') + '</div>';
      } else {
        body = '<div class="zukan-grid trophies">' + D.TROPHIES.map(t => {
          const open = state.trophies.includes(t.id);
          return '<button class="z-card ' + (open ? 'open' : 'locked') + '" ' + (open ? 'data-act="z-say" data-key="tn:' + t.id + '" data-say="' + esc(t.name) + '"' : 'data-act="z-locked"') + '><span class="z-art">' + t.icon + '</span><span class="z-name">' + (open ? t.name : '？') + '</span></button>';
        }).join('') + '</div>';
      }
      const toNext = nextItem ? Math.max(0, nextItem.need - state.stars) : 0;
      return bar({ home: true, mid: '<span class="mid-title">なかま ずかん</span>' }) +
        '<div class="z-head"><div class="z-tabs"><button class="' + (tab === 'items' ? 'on' : '') + '" data-act="z-tab" data-tab="items">🦁 なかま <b>' + got + '/' + D.COLLECTION.length + '</b></button><button class="' + (tab === 'trophy' ? 'on' : '') + '" data-act="z-tab" data-tab="trophy">🏆 <b>' + state.trophies.length + '/' + D.TROPHIES.length + '</b></button></div>' +
        (nextItem ? '<div class="z-next"><span class="z-next-art">' + nextItem.emoji + '</span><div class="z-next-bar"><i style="width:' + Math.min(100, state.stars / nextItem.need * 100) + '%"></i></div><b>⭐あと ' + toNext + '</b></div>' : '<div class="z-next done">🎉 ぜんぶ あつめた！</div>') + '</div>' +
        body;
    },
  };

  // ===== 保護者ゲート =====
  let gate = null;
  VIEWS.gate = {
    html() {
      const a = 6 + Math.floor(Math.random() * 9), b = 5 + Math.floor(Math.random() * 9);
      gate = { ans: String(a + b), input: '' };
      return bar({ home: true, right: '' }) +
        '<section class="gate"><h1>保護者の方へ</h1><p>管理画面を開くには、計算の答えを入力してください。</p>' +
        '<div class="gate-q">' + a + ' ＋ ' + b + ' ＝ <span id="gate-in">？</span></div>' +
        '<div class="keypad">' + [1, 2, 3, 4, 5, 6, 7, 8, 9, 'C', 0, 'OK'].map(k => '<button data-act="key" data-k="' + k + '">' + k + '</button>').join('') + '</div></section>';
    },
  };

  // ===== 保護者メニュー =====
  const PTABS = [['dash', '📊 記録'], ['range', '🔤 学習範囲'], ['settings', '⚙️ 設定'], ['words', '📝 ことば'], ['data', '💾 データ']];
  VIEWS.parent = {
    html() {
      const tab = params.tab || 'dash';
      return bar({ home: true, mid: '<span class="mid-title">保護者メニュー</span>', right: '' }) +
        '<nav class="ptabs">' + PTABS.map(([k, l]) => '<button class="' + (tab === k ? 'on' : '') + '" data-act="ptab" data-tab="' + k + '">' + l + '</button>').join('') + '</nav>' +
        '<div class="pbody">' + P[tab]() + '</div>';
    },
  };

  const P = {};
  const LV_CLASS = { new: 'lv-new', learning: 'lv-learning', weak: 'lv-weak', mastered: 'lv-mastered' };
  const pct = v => Math.round(v * 100) + '%';
  const fmtDate = t => { if (!t) return '—'; const d = new Date(t); return (d.getMonth() + 1) + '/' + d.getDate(); };
  const fmtSec = ms => (ms ? (ms / 1000).toFixed(1) + '秒' : '—');

  P.dash = function () {
    const lv = ALL.map(id => L.level(stats()[id]));
    const cnt = k => lv.filter(x => x === k).length;
    const tiles = [
      ['学習日数', state.days.length + '日'], ['累計正解数', state.totalCorrect], ['習得済み', cnt('mastered') + ' / 46'],
      ['練習中', cnt('learning')], ['苦手', cnt('weak')], ['最高連続正解', state.bestStreak],
      ['ほし', state.stars], ['なかま', state.unlocked.length + ' / ' + D.COLLECTION.length],
    ];
    const heat = PACK.grid.map(row => row.map(id => {
      if (!id) return '<span class="hm-empty"></span>';
      const s = stats()[id];
      return '<button class="hm ' + LV_CLASS[L.level(s)] + '" data-act="detail" data-id="' + id + '"><span class="kana-font">' + id + '</span><small>' + (s && s.seen ? pct(L.accuracy(s)) : '—') + '</small></button>';
    }).join('')).join('');
    const weak = ALL.filter(id => stats()[id] && stats()[id].seen).map(id => ({ id, s: stats()[id], score: L.weakScore(stats()[id]) }))
      .filter(x => x.score > 0.6 || L.level(x.s) === 'weak').sort((a, b) => b.score - a.score).slice(0, 8);
    const rows = ALL.map(id => {
      const s = st(id);
      return '<tr><td class="kana-font">' + id + '</td><td>' + s.seen + '</td><td>' + s.first + '</td><td>' + (s.wrong + s.hints) + '</td><td>' + (s.seen ? pct(L.accuracy(s)) : '—') + '</td><td>' + fmtSec(s.timeAvg) + '</td><td>' + s.streak + '</td><td>' + fmtDate(s.last) + '</td><td><span class="lv-dot ' + LV_CLASS[L.level(s)] + '"></span>' + L.LEVELS[L.level(s)].label + '</td></tr>';
    }).join('');
    return '<div class="ptiles">' + tiles.map(([k, v]) => '<div class="ptile"><b>' + v + '</b><span>' + k + '</span></div>').join('') + '</div>' +
      '<section class="panel"><h2>習熟度ヒートマップ</h2><div class="legend"><span><i class="lv-new"></i>未学習</span><span><i class="lv-learning"></i>練習中</span><span><i class="lv-weak"></i>苦手</span><span><i class="lv-mastered"></i>習得済み</span></div>' +
      '<div class="heatmap">' + heat + '</div><p class="note">数字は初回正解率。文字をタップすると詳細を表示します。習得済み＝間隔をあけた復習（1日以上）にも続けて正解し、直近の正答率が75%以上。</p></section>' +
      '<section class="panel"><h2>苦手文字ランキング</h2>' + (weak.length ? '<ol class="weak-list">' + weak.map(x => '<li><button data-act="detail" data-id="' + x.id + '"><span class="kana-font">' + x.id + '</span><span>正答率 ' + pct(L.accuracy(x.s)) + '</span><span>出題 ' + x.s.seen + '回</span><span>' + fmtSec(x.s.timeAvg) + '</span></button></li>').join('') + '</ol>' +
        '<button class="pbtn primary" data-act="weak-quiz">苦手文字だけで練習する</button>' : '<p class="note">まだ苦手な文字はありません。</p>') + '</section>' +
      '<section class="panel"><details><summary><h2>文字別の記録（一覧表）</h2></summary><div class="table-wrap"><table class="stat-table"><thead><tr><th>文字</th><th>出題</th><th>初回正解</th><th>不正解</th><th>正答率</th><th>平均時間</th><th>連続</th><th>最終</th><th>習熟度</th></tr></thead><tbody>' + rows + '</tbody></table></div></details></section>';
  };

  function detailModal(id) {
    const s = st(id), lvl = L.level(stats()[id]);
    const m = document.createElement('div');
    m.className = 'modal';
    m.innerHTML = '<div class="modal-card"><div class="md-head"><span class="kana-font md-kana">' + id + '</span><span class="lv-badge ' + LV_CLASS[lvl] + '">' + L.LEVELS[lvl].label + '</span></div><dl class="md-list">' +
      [['出題回数', s.seen], ['初回正解数', s.first], ['不正解数', s.wrong], ['ヒント使用', s.hints], ['正答率', s.seen ? pct(L.accuracy(s)) : '—'], ['直近の正答率', s.recent.length ? pct(L.recentAcc(s)) : '—'],
        ['平均回答時間', fmtSec(s.timeAvg)], ['前回の回答時間', fmtSec(s.timeLast)], ['連続正解数', s.streak], ['最高連続正解', s.best], ['カード表示', s.views + '回'],
        ['最終学習日', s.last ? new Date(s.last).toLocaleString('ja-JP') : '—'], ['復習段階', s.box + ' / ' + (L.INTERVALS.length - 1)], ['次の復習', L.nextDueText(s, Date.now())]]
        .map(([k, v]) => '<dt>' + k + '</dt><dd>' + v + '</dd>').join('') + '</dl><button class="pbtn" data-close>閉じる</button></div>';
    m.addEventListener('click', e => { if (e.target === m || e.target.hasAttribute('data-close')) m.remove(); });
    document.body.appendChild(m);
  }

  P.range = function () {
    const sel = new Set(poolIds());
    const presets = [['all', 'ぜんぶ（46文字）'], ['first', 'あ〜な行'], ['second', 'は〜わ行'], ['name', 'なまえの文字（' + esc(name()) + '）'], ['weak', '苦手・練習中だけ'], ['notyet', 'まだ覚えていない文字']];
    return '<section class="panel"><h2>学習範囲</h2><p class="note">カード・え と ことば・クイズで使う文字を選びます。（' + sel.size + '文字を選択中）</p>' +
      '<div class="presets">' + presets.map(([k, l]) => '<button class="pbtn" data-act="preset" data-p="' + k + '">' + l + '</button>').join('') + '</div>' +
      '<div class="range-grid">' + PACK.rows.map(r => {
        const ids = ITEMS.filter(i => i.row === r.id).map(i => i.id);
        const allOn = ids.every(id => sel.has(id));
        const gridRow = PACK.grid[PACK.rows.indexOf(r)];
        return '<div class="rg-row"><button class="rg-rowbtn ' + (allOn ? 'on' : '') + '" data-act="row-tog" data-row="' + r.id + '">' + r.name + '</button>' +
          gridRow.map(id => id ? '<button class="rg-cell kana-font ' + (sel.has(id) ? 'on' : '') + '" data-act="char-tog" data-id="' + id + '">' + id + '</button>' : '<span class="rg-empty"></span>').join('') + '</div>';
      }).join('') + '</div></section>';
  };

  function setRange(ids) {
    ids = [...new Set(ids)].filter(id => ALL.includes(id));
    if (!ids.length) { toast('1文字以上を選んでください'); return false; }
    set().range = ids.length === ALL.length ? null : ALL.filter(id => ids.includes(id));
    save();
    return true;
  }

  function seg(key, opts) {
    return '<div class="seg">' + opts.map(([v, l]) => '<button class="' + (String(set()[key]) === String(v) ? 'on' : '') + '" data-act="seg" data-k="' + key + '" data-v="' + v + '">' + l + '</button>').join('') + '</div>';
  }
  function sw(key) { return '<label class="switch"><input type="checkbox" data-set="' + key + '" ' + (set()[key] ? 'checked' : '') + '><i></i></label>'; }
  function slider(key, min, max, step, fmt) { return '<div class="slider"><input type="range" min="' + min + '" max="' + max + '" step="' + step + '" value="' + set()[key] + '" data-set="' + key + '"><b data-out="' + key + '">' + fmt(set()[key]) + '</b></div>'; }
  const FMT = { pct: v => Math.round(v * 100) + '%', sec: v => v + '秒', rate: v => Number(v).toFixed(2) + '倍' };

  P.settings = function () {
    const row = (label, sub, ctl) => '<div class="prow"><div class="prow-l"><b>' + label + '</b>' + (sub ? '<small>' + sub + '</small>' : '') + '</div><div class="prow-r">' + ctl + '</div></div>';
    return '<section class="panel"><h2>音</h2>' +
      row('声の音量', '学習の声・褒めの声', slider('voiceVolume', 0, 1, 0.05, FMT.pct)) +
      row('効果音の音量', 'ファンファーレ・キラキラ音', slider('sfxVolume', 0, 1, 0.05, FMT.pct)) +
      row('読み上げの速さ', '端末の読み上げを使うときのみ', slider('voiceRate', 0.6, 1.2, 0.05, FMT.rate)) +
      row('マナーモードでも音を出す', 'iPhone/iPad（iOS 16.4以降）', sw('ignoreMute')) +
      row('学習の声', 'ひらがな・ことば・クイズの指示', voiceSelect('learn')) +
      row('褒めの声', '正解・連続正解・なかま解放', voiceSelect('cheer')) +
      '<div class="pbtns"><button class="pbtn" data-act="test-sfx">🎺 効果音をためす</button></div>' +
      '<p class="note">' + creditText() + '</p><p class="note" id="voice-info"></p></section>' +
      '<section class="panel"><h2>正解の演出</h2>' +
      row('演出の強さ', '紙吹雪・星・光・虹など', seg('effects', [[0, 'なし'], [1, 'ひかえめ'], [2, 'ふつう'], [3, 'はなやか']])) +
      row('演出の長さ', '', seg('effectLength', [[0.7, 'みじかい'], [1, 'ふつう'], [1.4, 'ながい']])) +
      row('名前を呼んでほめる', '「' + esc(name()) + '、すごーい！」', sw('callName')) +
      row('子どもの呼び名', 'ひらがな推奨', '<input class="pinput" type="text" maxlength="12" value="' + esc(name()) + '" data-set="childName">') +
      '<div class="pbtns"><button class="pbtn" data-act="test-fx" data-t="1">通常の正解</button><button class="pbtn" data-act="test-fx" data-t="2">3連続</button><button class="pbtn" data-act="test-fx" data-t="3">5連続</button><button class="pbtn" data-act="test-fx" data-t="4">10連続</button><button class="pbtn" data-act="test-unlock">なかま解放</button></div></section>' +
      '<section class="panel"><h2>クイズ・難易度</h2>' +
      row('選択肢の数', '自動＝習熟度と調子に合わせて2〜4択', seg('choices', [['auto', '自動'], ['2', '2択'], ['3', '3択'], ['4', '4択']])) +
      row('似ている文字を混ぜる', '得意な文字のときだけ、形が似た文字を選択肢に入れる', sw('similarMix')) +
      row('1回の問題数', '終わると「がんばったね」画面', seg('sessionLength', [[5, '5'], [8, '8'], [10, '10'], [15, '15'], [0, '∞']])) +
      row('正解後に自動で次へ', 'オフにすると ▶ ボタンで進む', sw('autoNext')) + '</section>' +
      '<section class="panel"><h2>カード</h2>' +
      row('自動再生の間隔', '0.5〜5秒（声が言い終わるまでは次へ進みません）', slider('speed', 0.5, 5, 0.5, FMT.sec)) +
      row('順番', '', seg('order', [['ordered', '50音順'], ['random', 'ランダム']])) +
      row('もじカードに絵も表示', '', sw('showWordInFlash')) + '</section>';
  };

  function voiceSelect(kind) {
    const idx = AU.index(), cur = set()[kind === 'learn' ? 'voiceLearn' : 'voiceCheer'] || (idx && idx.defaults[kind]) || 'tts';
    const opts = ((idx && idx[kind]) || []).map(v => [v.id, v.name + '（' + v.style + '）']).concat([['tts', '端末の読み上げ（従来）']]);
    return '<div class="voice-pick"><select class="pinput" data-voice="' + kind + '" aria-label="' + (kind === 'learn' ? '学習の声' : '褒めの声') + '">' +
      opts.map(([v, l]) => '<option value="' + esc(v) + '"' + (v === cur ? ' selected' : '') + '>' + esc(l) + '</option>').join('') +
      '</select><button class="pbtn sm" data-act="voice-try" data-kind="' + kind + '" aria-label="試聴">▶</button></div>';
  }
  function creditText() {
    const idx = AU.index();
    return idx ? '音声：' + esc(idx.credits.join('、')) + '（VOICEVOX で事前に作成し、アプリに同梱）' : '';
  }
  async function applyVoices(withPrefetch) {
    const t = withPrefetch ? toast('音声を準備しています…') : null;
    let failed = 0;
    await AU.usePacks(set().voiceLearn, set().voiceCheer, withPrefetch ? (d, n, f) => { failed = f; const el = $('.toast'); if (el && n) el.textContent = '音声を準備しています… ' + Math.round(d / n * 100) + '%'; } : null);
    if (withPrefetch) toast(failed ? '一部の音声を取得できませんでした。インターネットにつないで選び直してください' : '音声の準備ができました（オフラインでも使えます）');
    return t;
  }

  let editing = null; // { id|null, word, emoji, photo, say }
  P.words = function () {
    const list = state.words.map(w => '<li class="wl-item"><span class="wl-art">' + (w.photo ? '<img src="' + w.photo + '" alt="">' : esc(w.emoji)) + '</span><span class="wl-word kana-font">' + esc(w.word) + '</span>' +
      '<button class="pbtn sm" data-act="w-edit" data-id="' + esc(w.id) + '">編集</button><button class="pbtn sm danger" data-act="w-del" data-id="' + esc(w.id) + '">削除</button></li>').join('');
    return (editing ? wordForm() : '<div class="pbtns"><button class="pbtn primary" data-act="w-new">＋ ことばを追加</button><button class="pbtn" data-act="w-default">初期のことばに戻す</button></div>') +
      '<section class="panel"><h2>みぢかな ことば（' + state.words.length + '）</h2><ul class="word-list">' + list + '</ul></section>';
  };
  function wordForm() {
    const e = editing;
    return '<section class="panel wform"><h2>' + (e.id ? 'ことばを編集' : 'ことばを追加') + '</h2>' +
      '<label class="flabel">ことば（ひらがな）<input class="pinput wide kana-font" id="wf-word" maxlength="20" value="' + esc(e.word) + '" placeholder="れい：じいじ"></label>' +
      '<label class="flabel">読み上げ（任意・読み方が違うとき）<input class="pinput wide" id="wf-say" maxlength="40" value="' + esc(e.say || '') + '" placeholder="空欄ならことばをそのまま読みます"></label>' +
      '<div class="flabel">絵（えらぶ・入力・写真）</div><div class="wf-preview" id="wf-preview">' + (e.photo ? '<img src="' + e.photo + '" alt="">' : esc(e.emoji)) + '</div>' +
      '<div class="emoji-grid">' + D.EMOJI_CHOICES.map(em => '<button data-act="wf-emoji" data-e="' + em + '">' + em + '</button>').join('') + '</div>' +
      '<label class="flabel">絵文字を直接入力<input class="pinput" id="wf-emoji" maxlength="8" value="' + esc(e.photo ? '' : e.emoji) + '"></label>' +
      '<div class="pbtns"><label class="pbtn">📷 写真をえらぶ<input type="file" accept="image/*" id="wf-photo" hidden></label>' + (e.photo ? '<button class="pbtn" data-act="wf-nophoto">写真をはずす</button>' : '') + '</div>' +
      '<div class="pbtns"><button class="pbtn primary" data-act="w-save">保存</button><button class="pbtn" data-act="w-cancel">やめる</button><button class="pbtn" data-act="w-try">🔊 読み上げ確認</button></div></section>';
  }

  P.data = function () {
    const undo = S.getUndo();
    const standalone = window.navigator.standalone || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
    return '<section class="panel"><h2>保存のしくみ</h2><p class="note">学習記録はこの端末のブラウザ内だけに保存され、外部には送信されません。' + (S.isOK() ? '' : '<b class="warn">現在この環境では保存できません（プライベートブラウズ等）。</b>') + '</p>' +
      (standalone ? '<p class="note ok">✅ ホーム画面から起動しています。</p>' : '<p class="note warn">⚠️ iPhone/iPadのSafariは、ホーム画面に追加していないサイトのデータを、7日間使わないと削除することがあります。共有ボタン →「ホーム画面に追加」から起動するのがおすすめです。定期的なバックアップも行ってください。</p>') + '</section>' +
      '<section class="panel"><h2>バックアップと復元</h2><div class="pbtns"><button class="pbtn primary" data-act="export">⬇️ バックアップを保存</button><label class="pbtn">⬆️ バックアップから復元<input type="file" accept=".json,application/json" id="import-file" hidden></label></div>' +
      '<p class="note">保存したファイル（.json）は「ファイル」アプリやiCloud Driveに置いておけば、別の端末でも復元できます。</p></section>' +
      (undo ? '<section class="panel"><h2>元に戻す</h2><p class="note">' + new Date(undo.at).toLocaleString('ja-JP') + ' の「' + esc(undo.reason) + '」の前の状態に戻せます。</p><button class="pbtn" data-act="undo">↩️ 元に戻す</button></section>' : '') +
      '<section class="panel danger-zone"><h2>学習記録のリセット</h2><p class="note">星・図鑑・文字ごとの記録をすべて消します（設定とことばは残ります）。誤操作防止のため確認の文字入力が必要です。直前の状態は「元に戻す」で復旧できます。</p><button class="pbtn danger" data-act="reset">記録をリセット…</button></section>' +
      '<p class="note center">えいとのひらがな探検 v3 ・ 文字フォント：Klee One（Fontworks, SIL OFL 1.1）' + (AU.index() ? '<br>' + creditText() : '') + '</p>';
  }

  function exportData() {
    const text = S.exportJSON(state);
    const fname = 'eito-hiragana-backup-' + S.dayKey(Date.now()) + '.json';
    try {
      const file = new File([text], fname, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] }) && /iPhone|iPad|Macintosh/.test(navigator.userAgent) && 'ontouchend' in document) {
        navigator.share({ files: [file], title: fname }).catch(() => {});
        return;
      }
    } catch (e) { /* フォールバック */ }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = fname;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
    toast('バックアップを保存しました');
  }

  function resizePhoto(file) {
    return new Promise((res, rej) => {
      const img = new Image(), url = URL.createObjectURL(file);
      img.onload = () => {
        const max = 360, k = Math.min(1, max / Math.max(img.width, img.height));
        const cv = document.createElement('canvas');
        cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        URL.revokeObjectURL(url);
        res(cv.toDataURL('image/jpeg', 0.8));
      };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('img')); };
      img.src = url;
    });
  }

  function rerenderParent() { const y = window.scrollY; go('parent', params); window.scrollTo(0, y); }

  // ===== 操作 =====
  document.addEventListener('pointerdown', () => AU.unlock(), { capture: true, passive: true });
  document.addEventListener('touchend', () => AU.unlock(), { capture: true, passive: true });

  document.addEventListener('click', e => {
    const sheet = $('#sheet');
    if (sheet && !sheet.hidden && e.target === sheet) { sheet.hidden = true; return; }
    const b = e.target.closest('[data-act]');
    // 正解の演出中は、画面のどこをタップしても次の問題へ（おうち・ヒント以外）
    if ((screen === 'quiz' || screen === 'similar') && canSkip() && !(b && ['home', 'go', 'hint'].includes(b.dataset.act))) { AU.unlock(); proceed(); return; }
    if (!b) { if (e.target.closest('#bigcard') && Date.now() - swipeLock > 400) tapCard(); return; }
    if (b.disabled) return;
    const act = b.dataset.act;
    AU.unlock();
    switch (act) {
      case 'home': go('home'); AU.sfx('tap'); break;
      case 'go': go(b.dataset.to); AU.sfx('tap'); break;
      case 'mode': {
        const to = b.dataset.to;
        AU.sfx('pop');
        b.classList.add('pressed');
        if (to === 'quiz' || to === 'similar') { startQuiz(to === 'similar' ? 'similar' : 'listen'); go(to); }
        else { go(to); if (to === 'zukan') AU.say([['mode:zukan', b.dataset.say]]); }
        break;
      }
      case 'poke': { const m = $('.hero-mascot .mascot'); m.classList.remove('idle', 'happy'); void m.offsetWidth; m.classList.add('happy'); AU.sfx('pop'); AU.say([[['p:poke1', 'こんにちは！ ぽっけだよ。'], useNameClip() ? ['p:poke2', name() + '、 いっしょに あそぼう！'] : ['p:poke2n', 'いっしょに あそぼう！'], ['p:poke3', 'ひらがな、 たのしいね！']][Math.floor(Math.random() * 3)]]); setTimeout(() => { m.classList.remove('happy'); m.classList.add('idle'); }, 1600); break; }
      case 'gate': go('gate'); break;
      // カード
      case 'prev': { const h = moveCard(-1); if (card.playing) schedule(h); break; }
      case 'next': { const h = moveCard(1); if (card.playing) schedule(h); break; }
      case 'play': togglePlay(); break;
      case 'tile': { AU.say([kanaPart(b.dataset.ch)]); b.classList.remove('boing'); void b.offsetWidth; b.classList.add('boing'); break; }
      case 'pic-tog': { const k = b.dataset.k; set()[k] = !set()[k]; save(); showCard(0, true); AU.sfx('tap'); break; }
      case 'pic-word': { const d = card.deck[card.pos]; card.alt[d.id] = ((card.alt[d.id] || 0) + 1) % d.words.length; showCard(0); break; }
      case 'sheet': $('#sheet').hidden = false; if (card && card.playing) togglePlay(); break;
      case 'sheet-close': $('#sheet').hidden = true; break;
      case 'order': set().order = b.dataset.v; save(); $$('[data-act="order"]').forEach(x => x.classList.toggle('on', x === b)); card.deck = buildDeck(card.kind); card.pos = 0; showCard(0, true); break;
      case 'range-open': if (confirm('文字の選択は保護者メニューで行います。開きますか？')) go('gate', { then: 'range' }); break;
      // クイズ
      case 'replay': if (Q && Q.cur && !Q.cur.answered) ask(false); break;
      case 'answer': answer(b.dataset.id, b); break;
      case 'hint': hint(); break;
      case 'next-q': proceed(); break;
      case 'again': startQuiz(Q ? Q.mode : 'listen', Q && Q.override); go(screen); break;
      // ずかん
      case 'z-tab': go('zukan', { tab: b.dataset.tab }); break;
      case 'z-say': AU.say([[b.dataset.key, b.dataset.say]]); b.classList.remove('boing'); void b.offsetWidth; b.classList.add('boing'); AU.sfx('pop'); break;
      case 'z-locked': AU.sfx('soft'); AU.say([['p:locked', 'ほしを あつめると、 なかまに なるよ。']]); break;
      // ゲート
      case 'key': {
        const k = b.dataset.k, out = $('#gate-in');
        if (k === 'C') gate.input = '';
        else if (k === 'OK') {
          if (gate.input === gate.ans) { go('parent', { tab: params.then || 'dash' }); return; }
          toast('答えがちがいます'); go('gate', params); return;
        } else if (gate.input.length < 3) gate.input += k;
        out.textContent = gate.input || '？';
        break;
      }
      // 保護者
      case 'ptab': editing = null; go('parent', { tab: b.dataset.tab }); break;
      case 'detail': detailModal(b.dataset.id); break;
      case 'weak-quiz': {
        const ids = ALL.filter(id => ['weak', 'learning'].includes(L.level(stats()[id])));
        startQuiz('listen', ids.length ? ids : null); go('quiz'); break;
      }
      case 'preset': {
        const p = b.dataset.p;
        const first = ITEMS.filter(i => ['あ', 'か', 'さ', 'た', 'な'].includes(i.row)).map(i => i.id);
        const map = {
          all: ALL, first, second: ALL.filter(id => !first.includes(id)),
          name: [...new Set([...name()].filter(ch => ALL.includes(ch)))],
          weak: ALL.filter(id => ['weak', 'learning'].includes(L.level(stats()[id]))),
          notyet: ALL.filter(id => L.level(stats()[id]) !== 'mastered'),
        };
        if (setRange(map[p])) rerenderParent();
        break;
      }
      case 'row-tog': {
        const ids = ITEMS.filter(i => i.row === b.dataset.row).map(i => i.id), sel = new Set(poolIds());
        const allOn = ids.every(id => sel.has(id));
        ids.forEach(id => (allOn ? sel.delete(id) : sel.add(id)));
        if (setRange([...sel])) rerenderParent();
        break;
      }
      case 'char-tog': { const sel = new Set(poolIds()); const id = b.dataset.id; sel.has(id) ? sel.delete(id) : sel.add(id); if (setRange([...sel])) rerenderParent(); break; }
      case 'seg': {
        const k = b.dataset.k; let v = b.dataset.v;
        if (['effects', 'sessionLength'].includes(k)) v = Number(v);
        if (k === 'effectLength') v = Number(v);
        set()[k] = v; save();
        $$('[data-act="seg"][data-k="' + k + '"]').forEach(x => x.classList.toggle('on', x === b));
        break;
      }
      case 'test-voice': AU.say([randomPraise()]); break;
      case 'test-sfx': AU.sfx('fanfare2'); break;
      case 'voice-try': AU.say(b.dataset.kind === 'learn' ? [kanaPart('あ'), wordPart('あり'), ['p:intro_listen', 'おとを きいて、 タッチしてね。']] : [randomPraise()], { gap: 0.3 }); break;
      case 'test-fx': {
        const t = Number(b.dataset.t), r = b.getBoundingClientRect();
        AU.sfx(['', 'fanfare1', 'fanfare1', 'fanfare2', 'fanfare3'][t]);
        FX.correct(r.left + r.width / 2, r.top + r.height / 2, t, t === 1 ? 'だいせいかい！' : [0, 0, 3, 5, 10][t] + 'れんぞく！', t > 1 ? 'すごーい！' : '');
        AU.say([t === 1 ? randomPraise() : streakPart([0, 0, 3, 5, 10][t])]);
        break;
      }
      case 'test-unlock': { const it = D.COLLECTION[Math.floor(Math.random() * D.COLLECTION.length)]; showReveal({ type: 'item', item: it }); break; }
      case 'w-new': editing = { id: null, word: '', emoji: '⭐', photo: null, say: '' }; rerenderParent(); break;
      case 'w-edit': { const w = state.words.find(x => x.id === b.dataset.id); if (w) { editing = { ...w }; go('parent', { tab: 'words' }); } break; }
      case 'w-del': {
        const w = state.words.find(x => x.id === b.dataset.id);
        if (w && confirm('「' + w.word + '」を削除しますか？')) { S.saveUndo(state, 'ことばの削除'); state.words = state.words.filter(x => x !== w); save(); rerenderParent(); }
        break;
      }
      case 'w-default': if (confirm('ことばの一覧を初期状態に戻しますか？（追加したことばは消えます）')) { S.saveUndo(state, 'ことばの初期化'); state.words = D.DEFAULT_WORDS.map(w => ({ ...w })); save(); rerenderParent(); } break;
      case 'wf-emoji': editing.emoji = b.dataset.e; editing.photo = null; $('#wf-emoji').value = b.dataset.e; $('#wf-preview').textContent = b.dataset.e; break;
      case 'wf-nophoto': syncForm(); editing.photo = null; rerenderParent(); break;
      case 'w-try': syncForm(); AU.speak(editing.say || editing.word); break;
      case 'w-cancel': editing = null; rerenderParent(); break;
      case 'w-save': {
        syncForm();
        const word = editing.word.trim();
        if (!word) { toast('ことばを入力してください'); break; }
        if (!/^[ぁ-ゖァ-ヺー\s]+$/.test(word)) { toast('ひらがな（またはカタカナ）で入力してください'); break; }
        const clean = S.cleanWord({ ...editing, id: editing.id || 'u' + Date.now(), word }, 0);
        const i = state.words.findIndex(x => x.id === editing.id);
        if (i >= 0) state.words[i] = clean; else state.words.push(clean);
        if (!save()) toast('保存できませんでした（容量不足の可能性）');
        editing = null; rerenderParent(); toast('保存しました');
        break;
      }
      case 'export': exportData(); break;
      case 'undo': {
        const u = S.getUndo();
        if (u && confirm('「' + u.reason + '」の前の状態に戻しますか？')) { const cur = state; state = S.sanitize(u.data); S.saveUndo(cur, '元に戻す'); save(); toast('元に戻しました'); rerenderParent(); }
        break;
      }
      case 'reset': {
        const ans = prompt('学習記録をリセットします。よろしければ「りせっと」と入力してください。');
        if (ans === null) break;
        if (ans.trim() !== 'りせっと') { toast('入力が一致しないため中止しました'); break; }
        S.saveUndo(state, '記録のリセット');
        const keep = { settings: state.settings, words: state.words };
        state = S.defaults(); state.settings = keep.settings; state.words = keep.words;
        save(); toast('リセットしました（元に戻すことができます）'); rerenderParent();
        break;
      }
    }
  });

  function tapCard() {
    if (!card) return;
    const el = $('#bigcard');
    el.classList.remove('boing', 'in-r', 'in-l', 'in-pop'); void el.offsetWidth; el.classList.add('boing');
    if (card.kind === 'picture' && (!set().picShowKana || !set().picShowArt)) $$('.hidden-part', el).forEach(p => p.classList.add('peek'));
    speakCard();
  }

  function syncForm() {
    if (!editing) return;
    const w = $('#wf-word'), s = $('#wf-say'), em = $('#wf-emoji');
    if (w) editing.word = w.value; if (s) editing.say = s.value;
    if (em && em.value.trim() && !editing.photo) editing.emoji = em.value.trim();
  }

  document.addEventListener('input', e => {
    const k = e.target.dataset && e.target.dataset.set;
    if (!k || e.target.type === 'checkbox') return;
    if (e.target.type === 'range') {
      set()[k] = Number(e.target.value); save();
      const out = $('[data-out="' + k + '"]');
      if (out) out.textContent = (k === 'speed' ? FMT.sec : k === 'voiceRate' ? FMT.rate : FMT.pct)(set()[k]);
      if (k === 'speed') { const sv = $('#speed-val'); if (sv) sv.textContent = set().speed + 'びょう'; }
    } else if (k === 'childName') { set().childName = e.target.value.slice(0, 12) || 'えいと'; save(); }
  });
  document.addEventListener('change', async e => {
    const t = e.target;
    if (t.dataset && t.dataset.voice) {
      set()[t.dataset.voice === 'learn' ? 'voiceLearn' : 'voiceCheer'] = t.value; save();
      await applyVoices(true);
      AU.say(t.dataset.voice === 'learn' ? [kanaPart('あ'), wordPart('あり')] : [randomPraise()], { gap: 0.3 });
      return;
    }
    if (t.dataset && t.dataset.set && t.type === 'checkbox') {
      set()[t.dataset.set] = t.checked; save();
      if (t.dataset.set === 'showWordInFlash' && card) showCard(0, true);
      if (t.dataset.set === 'ignoreMute') AU.unlock();
      return;
    }
    if (t.id === 'import-file' && t.files[0]) {
      try {
        const n = S.importJSON(await t.files[0].text());
        if (confirm('現在の記録をバックアップの内容で置き換えますか？（いまの状態は「元に戻す」で復旧できます）')) {
          S.saveUndo(state, 'バックアップから復元'); state = n; save(); toast('復元しました'); rerenderParent();
        }
      } catch (err) { toast('このファイルは読み込めませんでした'); }
      t.value = '';
    }
    if (t.id === 'wf-photo' && t.files[0]) {
      try { syncForm(); editing.photo = await resizePhoto(t.files[0]); rerenderParent(); } catch (err) { toast('写真を読み込めませんでした'); }
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { stopCards(); AU.stop(); const pb = $('#play-btn'); if (pb) { pb.innerHTML = '▶'; pb.classList.remove('on'); } }
  });

  // 保護者画面のテキスト選択以外では長押しメニュー・ダブルタップ拡大を抑止
  document.addEventListener('dblclick', e => { if (!e.target.closest('input,textarea')) e.preventDefault(); }, { passive: false });
  document.addEventListener('gesturestart', e => e.preventDefault());

  // voice info
  const vInfo = () => { const el = $('#voice-info'); if (el && 'speechSynthesis' in window) { const v = speechSynthesis.getVoices().filter(x => /^ja/i.test(x.lang)); el.textContent = v.length ? '日本語音声：' + v.map(x => x.name).slice(0, 4).join('、') + '（iPhone/iPadは「設定 → アクセシビリティ → 読み上げコンテンツ → 声」で高品質な声を追加できます）' : '日本語音声が見つかりません。端末の設定で日本語の音声を追加してください。'; } };
  const obs = new MutationObserver(vInfo);
  obs.observe(app, { childList: true });

  // テスト用フック
  window.EITO.app = { go, getState: () => state, startQuiz, getQ: () => Q, getCard: () => card };

  go('home');
  if (loaded.from === 'v1') toast('前のバージョンの記録を引きつぎました');
  // 音声パックを読み込む（Service Worker がキャッシュするのでオフラインでも使える）
  // 選んだ声の音声を裏で全部取得（Service Worker が動き出してから。取得した音声はキャッシュされ、オフラインで使える）
  const whenControlled = () => new Promise(r => {
    if (!('serviceWorker' in navigator) || !location.protocol.startsWith('http') || navigator.serviceWorker.controller) return r();
    navigator.serviceWorker.addEventListener('controllerchange', () => r(), { once: true });
    setTimeout(r, 20000);
  });
  applyVoices(false).then(async () => { if (screen === 'parent') rerenderParent(); await whenControlled(); AU.prefetchAll(); });

  // 更新：新しい版が有効になったら、ホーム画面にいるとき（または次にホームへ戻ったとき）に1回だけ再読み込み
  //       → iPad に古い音声・古いプログラムが残らない
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('sw.js').then(reg => {
      document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
    }).catch(() => {});
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || window.__eitoReloaded) return;
      if (screen === 'home') { window.__eitoReloaded = true; location.reload(); } else updatePending = true;
    });
  }
})();
