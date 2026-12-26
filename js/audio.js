/* 音声読み上げ（端末の日本語音声）と効果音（Web Audioで合成したオリジナル音）
 * Safari/iOS対策:
 *  - 最初のタッチで AudioContext を resume し、無音の発話で speechSynthesis を解錠
 *  - cancel() 直後の speak() が落ちる不具合を避けるため少し待ってから話す
 *  - 音声リストは非同期に届くので voiceschanged を待つ
 */
(function (root) {
  'use strict';
  const A = {};
  let ctx = null, master = null, unlocked = false, voice = null, settings = () => ({});
  let speakSeq = 0;

  A.init = function (getSettings) { settings = getSettings; pickVoice(); };

  function pickVoice() {
    if (!('speechSynthesis' in root)) return;
    const vs = speechSynthesis.getVoices().filter(v => /^ja(-|_|$)/i.test(v.lang));
    const score = v => (/kyoko|o-ren|otoya|hattori|nanami|haruka|ayumi/i.test(v.name) ? 3 : 0) + (/enhanced|premium|拡張|プレミアム/i.test(v.name) ? 2 : 0) + (v.localService ? 1 : 0) + (/google/i.test(v.name) ? 0.5 : 0);
    vs.sort((a, b) => score(b) - score(a));
    voice = vs[0] || null;
  }
  if ('speechSynthesis' in root) {
    try { speechSynthesis.addEventListener('voiceschanged', pickVoice); } catch (e) { /* noop */ }
  }

  A.unlock = function () {
    try {
      if (!ctx) {
        const C = root.AudioContext || root.webkitAudioContext;
        if (C) { ctx = new C(); master = ctx.createGain(); master.connect(ctx.destination); }
      }
      if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {});
      if (ctx && !unlocked) {
        const b = ctx.createBuffer(1, 1, 22050), s = ctx.createBufferSource();
        s.buffer = b; s.connect(master); s.start(0);
      }
    } catch (e) { /* noop */ }
    // iOS: マナーモードでも音を出す（Safari 16.4+）
    try { if (navigator.audioSession) navigator.audioSession.type = settings().ignoreMute ? 'playback' : 'ambient'; } catch (e) { /* noop */ }
    if (!unlocked && 'speechSynthesis' in root) {
      try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; u.lang = 'ja-JP'; speechSynthesis.speak(u); } catch (e) { /* noop */ }
      pickVoice();
    }
    unlocked = true;
  };

  A.hasSpeech = () => 'speechSynthesis' in root;

  /** 話す。onend は発話終了時（またはタイムアウト時）に必ず1回呼ぶ */
  A.speak = function (text, opt) {
    opt = opt || {};
    const s = settings();
    const done = once(opt.onend);
    if (!text || !A.hasSpeech() || s.voiceVolume <= 0) { setTimeout(done, 300); return; }
    const my = ++speakSeq;
    try {
      const busy = speechSynthesis.speaking || speechSynthesis.pending;
      if (opt.queue !== true && busy) speechSynthesis.cancel();
      const go = () => {
        if (my !== speakSeq && opt.queue !== true) return done();
        const u = new SpeechSynthesisUtterance(text);
        u.lang = 'ja-JP';
        if (voice) u.voice = voice;
        u.rate = opt.rate || s.voiceRate || 0.85;
        u.pitch = opt.pitch || 1.15;
        u.volume = s.voiceVolume;
        u.onend = done; u.onerror = done;
        speechSynthesis.speak(u);
        try { speechSynthesis.resume(); } catch (e) { /* noop */ }
        // onend が来ない端末向けの保険
        setTimeout(done, 900 + text.length * 260);
      };
      if (busy && opt.queue !== true) setTimeout(go, 60); else go();
    } catch (e) { done(); }
  };
  A.stop = function () { speakSeq++; stopClips(); try { if (A.hasSpeech()) speechSynthesis.cancel(); } catch (e) { /* noop */ } };

  function once(fn) { let c = false; return () => { if (!c) { c = true; if (fn) fn(); } }; }

  // ===== 事前生成した音声（VOICEVOX）=====
  // voice/index.json に声の一覧、voice/<id>/learn.json・cheer.json に音声の対応表がある。
  // 学習の声と褒めの声は別々に選べる。どちらかの音声が無い文は端末の読み上げで代用する。
  const CHEER_KEY = /^(praise|praiseN|streak|streakN|unlock|trophy|retry|stars|p:end|p:more|p:streak_any):?/;
  let index = null, packs = { learn: null, cheer: null }, voiceGain = null, playing = [], clipSeq = 0;
  const buffers = new Map(), loading = new Map();
  const BASE = 'voice/';

  function vgain() {
    if (!ctx) return null;
    if (!voiceGain) { voiceGain = ctx.createGain(); voiceGain.connect(ctx.destination); }
    voiceGain.gain.value = settings().voiceVolume;
    return voiceGain;
  }

  A.loadIndex = async function () {
    try { index = await (await fetch(BASE + 'index.json', { cache: 'no-cache' })).json(); } catch (e) { index = null; }
    return index;
  };
  A.index = () => index;

  async function loadPack(kind, id) {
    if (!index || id === 'tts') return null;
    const list = index[kind] || [];
    const meta = list.find(v => v.id === id) || list.find(v => v.id === index.defaults[kind]) || list[0];
    if (!meta) return null;
    const m = await (await fetch(BASE + meta.id + '/' + kind + '.json')).json();
    return { id: meta.id, meta, clips: m.clips, dir: BASE + meta.id + '/' };
  }

  /** 選んだ声を読み込む。prefetch=true で全音声を取得（オフライン用にキャッシュされる） */
  A.usePacks = async function (learnId, cheerId, onProgress) {
    if (!index) await A.loadIndex();
    const [l, c] = await Promise.all([loadPack('learn', learnId).catch(() => null), loadPack('cheer', cheerId).catch(() => null)]);
    packs = { learn: learnId === 'tts' ? null : l, cheer: cheerId === 'tts' ? null : c };
    buffers.clear();
    if (onProgress) await A.prefetchAll(onProgress);
    return packs;
  };
  A.packs = () => packs;
  A.playingCount = () => playing.length; // 今鳴っている音声の数（テスト用）

  A.prefetchAll = async function (onProgress) {
    const urls = [];
    for (const p of [packs.learn, packs.cheer]) if (p) for (const k in p.clips) urls.push(p.dir + p.clips[k].f);
    let done = 0, failed = 0;
    const uniq = [...new Set(urls)];
    const worker = async () => {
      while (uniq.length) {
        const u = uniq.pop();
        try { const r = await fetch(u); if (!r.ok) failed++; } catch (e) { failed++; }
        done++; if (onProgress) onProgress(done, done + uniq.length, failed);
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    // 取りこぼしの確認：オフライン用キャッシュに入っていない音声をもう一度取得
    try {
      if (window.caches && navigator.serviceWorker && navigator.serviceWorker.controller) {
        const have = new Set((await (await caches.open('tanken-voice')).keys()).map(r => r.url));
        const miss = [...new Set(urls)].map(u => new URL(u, location.href).href).filter(u => !have.has(u));
        for (const u of miss) { try { await fetch(u); } catch (e) { /* 次回起動時に再取得 */ } }
      }
    } catch (e) { /* noop */ }
    return failed;
  };

  function clipOf(key) {
    const p = CHEER_KEY.test(key) ? packs.cheer : packs.learn;
    const c = p && p.clips[key];
    return c ? { url: p.dir + c.f, d: c.d } : null;
  }
  A.hasClip = key => !!clipOf(key);
  A.clipMs = key => { const c = clipOf(key); return c ? c.d : 0; };

  function decode(url) {
    if (buffers.has(url)) return Promise.resolve(buffers.get(url));
    if (loading.has(url)) return loading.get(url);
    const p = fetch(url).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
      .then(b => new Promise((res, rej) => { const pr = ctx.decodeAudioData(b, res, rej); if (pr && pr.catch) pr.catch(rej); }))
      .then(buf => { buffers.set(url, buf); loading.delete(url); if (buffers.size > 220) buffers.delete(buffers.keys().next().value); return buf; })
      .catch(e => { loading.delete(url); throw e; });
    loading.set(url, p);
    return p;
  }
  /** 先読み（次の問題・褒め言葉など） */
  A.preload = function (keys) {
    if (!ctx) return;
    keys.forEach(k => { const c = clipOf(k); if (c) decode(c.url).catch(() => {}); });
  };

  function stopClips() {
    clipSeq++;
    playing.forEach(s => { try { s.onended = null; s.stop(); } catch (e) { /* noop */ } });
    playing = [];
  }

  /**
   * 話す。parts は [キー, 代わりに読む文] の配列。
   * 全部の音声があれば順番に再生し、無ければ文をつなげて端末の読み上げで話す。
   * 戻り値 { ms: 予定の長さ(不明なら null), done: 終了時に解決する Promise }
   * 前の音声は必ず止める（重なり防止）。
   */
  A.say = function (parts, opt) {
    opt = opt || {};
    parts = parts.filter(Boolean);
    A.stop();
    const my = clipSeq;
    const clips = parts.map(([k]) => clipOf(k));
    A.last = { keys: parts.map(p => p[0]), clips: clips.every(Boolean), at: Date.now() }; // テスト・確認用
    const gap = opt.gap != null ? opt.gap : 0.12;
    if (!clips.length) return { ms: 0, done: Promise.resolve() };
    if (ctx && settings().voiceVolume > 0 && clips.every(Boolean)) {
      const ms = clips.reduce((a, c) => a + c.d, 0) + gap * 1000 * (clips.length - 1);
      const done = new Promise(resolve => {
        Promise.all(clips.map(c => decode(c.url))).then(bufs => {
          if (my !== clipSeq) return resolve();
          if (ctx.state !== 'running') ctx.resume().catch(() => {});
          const g = vgain();
          let t = ctx.currentTime + 0.03;
          bufs.forEach((b, i) => {
            const s = ctx.createBufferSource();
            s.buffer = b; s.connect(g); s.start(t);
            t += b.duration + gap;
            playing.push(s);
            if (i === bufs.length - 1) s.onended = () => { if (my === clipSeq) { playing = []; resolve(); } };
          });
          setTimeout(resolve, ms + 1500); // onended が来ない場合の保険
        }).catch(() => { // 読み込み失敗時は読み上げで代用
          if (my !== clipSeq) return resolve();
          A.speak(parts.map(p => p[1]).join('、 '), { onend: resolve });
        });
      });
      return { ms, done };
    }
    const text = parts.map(p => p[1]).join('、 ');
    const done = new Promise(resolve => A.speak(text, { onend: resolve }));
    return { ms: null, done };
  };

  // ===== 効果音 =====
  const NOTE = n => 440 * Math.pow(2, (n - 69) / 12); // MIDI番号→Hz

  function out() {
    if (!ctx || !master || settings().sfxVolume <= 0) return null;
    if (ctx.state !== 'running') { ctx.resume().catch(() => {}); }
    master.gain.value = settings().sfxVolume * 0.9;
    return ctx;
  }

  function tone(c, freq, t, dur, { type = 'triangle', vol = 0.25, attack = 0.01, slideTo = 0, vibrato = 0 } = {}) {
    const o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    if (vibrato) {
      const l = c.createOscillator(), lg = c.createGain();
      l.frequency.value = 6; lg.gain.value = vibrato; l.connect(lg).connect(o.frequency); l.start(t); l.stop(t + dur + 0.05);
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(master);
    o.start(t); o.stop(t + dur + 0.05);
  }

  function noise(c, t, dur, { vol = 0.15, hp = 3000 } = {}) {
    const len = Math.floor(c.sampleRate * dur), b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = b; f.type = 'highpass'; f.frequency.value = hp; g.gain.value = vol;
    s.connect(f).connect(g).connect(master); s.start(t);
  }

  function bell(c, n, t, dur, vol) {
    tone(c, NOTE(n), t, dur, { type: 'sine', vol: vol });
    tone(c, NOTE(n + 12), t, dur * 0.6, { type: 'sine', vol: vol * 0.35 });
    tone(c, NOTE(n + 19), t, dur * 0.3, { type: 'sine', vol: vol * 0.12 });
  }

  A.sfx = function (name) {
    const c = out(); if (!c) return;
    const t = c.currentTime + 0.02;
    try {
      switch (name) {
        case 'tap': tone(c, 620, t, 0.09, { type: 'sine', vol: 0.12, slideTo: 880 }); break;
        case 'page': tone(c, 420, t, 0.12, { type: 'triangle', vol: 0.1, slideTo: 640 }); break;
        case 'pop': tone(c, 300, t, 0.14, { type: 'sine', vol: 0.18, slideTo: 900 }); break;
        case 'soft': // 不正解：やさしい「ぽよん」
          tone(c, 392, t, 0.16, { type: 'sine', vol: 0.15, slideTo: 330 });
          tone(c, 330, t + 0.14, 0.22, { type: 'sine', vol: 0.12, slideTo: 349 });
          break;
        case 'correct': // キラリン
          [76, 81, 84, 88].forEach((n, i) => bell(c, n, t + i * 0.07, 0.5, 0.16));
          noise(c, t + 0.2, 0.25, { vol: 0.04, hp: 7000 });
          break;
        case 'fanfare1': fanfare(c, t, 1); break;
        case 'fanfare2': fanfare(c, t, 2); break;
        case 'fanfare3': fanfare(c, t, 3); break;
        case 'star': [88, 91, 96].forEach((n, i) => bell(c, n, t + i * 0.05, 0.35, 0.09)); break;
        case 'unlock': // ふしぎな登場音 → ジャーン
          for (let i = 0; i < 10; i++) bell(c, 72 + i * 2, t + i * 0.06, 0.3, 0.07);
          [60, 64, 67, 72].forEach(n => tone(c, NOTE(n), t + 0.7, 1.2, { type: 'triangle', vol: 0.11, vibrato: 3 }));
          [84, 88, 91].forEach(n => bell(c, n, t + 0.7, 1.2, 0.1));
          noise(c, t + 0.7, 0.8, { vol: 0.06, hp: 6000 });
          break;
      }
    } catch (e) { /* noop */ }
  };

  // オリジナルの短いファンファーレ（ハ長調、段階で長く・豪華に）
  function fanfare(c, t, level) {
    const q = 0.11;
    const lead = level === 1
      ? [[72, 1], [76, 1], [79, 1], [84, 3]]
      : level === 2
        ? [[67, 1], [72, 1], [76, 1], [79, 2], [76, 1], [79, 1], [84, 4]]
        : [[67, 1], [67, 1], [72, 1], [76, 2], [74, 1], [76, 1], [79, 2], [81, 1], [83, 1], [84, 5]];
    let x = t;
    lead.forEach(([n, len]) => {
      tone(c, NOTE(n), x, q * len + 0.08, { type: 'square', vol: 0.06, attack: 0.008 });
      tone(c, NOTE(n), x, q * len + 0.12, { type: 'triangle', vol: 0.14, attack: 0.008 });
      x += q * len;
    });
    const end = x - q * lead[lead.length - 1][1];
    const chord = [60, 64, 67, 72];
    chord.forEach(n => tone(c, NOTE(n), end, 0.9 + level * 0.25, { type: 'triangle', vol: 0.07, vibrato: 2 }));
    [84, 88, 91, 96].forEach((n, i) => bell(c, n, end + i * 0.05, 0.8, 0.08));
    // 打楽器
    const beats = level === 1 ? 2 : level === 2 ? 4 : 8;
    for (let i = 0; i < beats; i++) {
      tone(c, 140, t + i * q * 2, 0.12, { type: 'sine', vol: 0.22, slideTo: 60 });
      if (level >= 2) noise(c, t + i * q * 2 + q, 0.05, { vol: 0.05, hp: 5000 });
    }
    if (level >= 2) noise(c, end, 1.0, { vol: level === 3 ? 0.1 : 0.06, hp: 4500 });
    if (level === 3) for (let i = 0; i < 12; i++) bell(c, 84 + (i % 6) * 2, end + 0.3 + i * 0.07, 0.4, 0.05);
  }

  root.EITO = root.EITO || {};
  root.EITO.audio = A;
})(window);
