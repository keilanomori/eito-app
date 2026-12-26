/* 端末内保存（localStorage）・旧データ移行・バックアップ/復元 */
(function (root) {
  'use strict';
  const L = root.EITO.learner, D = root.EITO.data;
  const KEY = 'eito-tanken-v2';
  const UNDO_KEY = 'eito-tanken-undo';
  const DAILY_KEY = 'eito-tanken-daily';
  const OLD_KEY = 'eito-hiragana-v1';
  const APP_MARK = 'eito-hiragana-tanken';

  const SETTING_RULES = {
    voiceVolume: { def: 0.9, num: [0, 1] },
    sfxVolume: { def: 0.7, num: [0, 1] },
    voiceRate: { def: 0.85, num: [0.5, 1.3] },
    effects: { def: 2, num: [0, 3], int: true },         // 0なし 1ひかえめ 2ふつう 3はなやか
    effectLength: { def: 1, num: [0.6, 1.6] },
    callName: { def: true, bool: true },
    childName: { def: 'えいと', str: 12 },
    choices: { def: 'auto', one: ['auto', '2', '3', '4'] },
    similarMix: { def: true, bool: true },
    sessionLength: { def: 8, one: [5, 8, 10, 15, 0] },
    autoNext: { def: true, bool: true },
    speed: { def: 2, num: [0.5, 5] },
    order: { def: 'ordered', one: ['ordered', 'random'] },
    showWordInFlash: { def: false, bool: true },
    picShowKana: { def: true, bool: true },
    picShowArt: { def: true, bool: true },
    ignoreMute: { def: true, bool: true },
    voiceLearn: { def: '', str: 24 },   // 学習の声（voice/index.json の id、'tts' は端末の読み上げ、空は既定）
    voiceCheer: { def: '', str: 24 },   // 褒めの声
    range: { def: null, list: true },
  };

  function defaultSettings() {
    const s = {};
    for (const [k, r] of Object.entries(SETTING_RULES)) s[k] = r.def;
    return s;
  }

  function defaults() {
    return {
      app: APP_MARK, v: 2, settings: defaultSettings(),
      stats: { hiragana: {} },
      stars: 0, totalCorrect: 0, bestStreak: 0, days: [],
      unlocked: [], trophies: [],
      words: D.DEFAULT_WORDS.map(w => ({ ...w })),
      createdAt: Date.now(),
    };
  }

  const clampNum = (v, [a, b]) => Math.max(a, Math.min(b, v));

  function cleanSettings(src) {
    const s = defaultSettings();
    if (!src || typeof src !== 'object') return s;
    const allIds = D.PACKS.hiragana.items.map(i => i.id);
    for (const [k, r] of Object.entries(SETTING_RULES)) {
      const v = src[k];
      if (v === undefined) continue;
      if (r.bool && typeof v === 'boolean') s[k] = v;
      else if (r.num && Number.isFinite(Number(v)) && v !== null && v !== '') { s[k] = clampNum(Number(v), r.num); if (r.int) s[k] = Math.round(s[k]); }
      else if (r.one) { const hit = r.one.find(x => String(x) === String(v)); if (hit !== undefined) s[k] = hit; }
      else if (r.str && typeof v === 'string') s[k] = v.slice(0, r.str);
      else if (r.list && Array.isArray(v)) { const f = v.filter(x => allIds.includes(x)); s[k] = f.length ? [...new Set(f)] : null; }
    }
    return s;
  }

  function cleanWord(w, i) {
    if (!w || typeof w !== 'object' || typeof w.word !== 'string' || !w.word.trim()) return null;
    const out = { id: typeof w.id === 'string' ? w.id.slice(0, 40) : 'w' + Date.now() + '-' + i, word: w.word.trim().slice(0, 20), emoji: typeof w.emoji === 'string' ? w.emoji.slice(0, 16) : '⭐' };
    if (typeof w.say === 'string' && w.say.trim()) out.say = w.say.trim().slice(0, 40);
    if (typeof w.photo === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(w.photo) && w.photo.length < 400000) out.photo = w.photo;
    return out;
  }

  /** 読み込んだデータを検証して安全な形にする（不正なら例外） */
  function sanitize(x) {
    if (!x || typeof x !== 'object') throw new Error('not object');
    const n = defaults();
    n.settings = cleanSettings(x.settings);
    const stats = (x.stats && x.stats.hiragana) || {};
    if (typeof stats !== 'object') throw new Error('bad stats');
    for (const it of D.PACKS.hiragana.items) if (stats[it.id]) n.stats.hiragana[it.id] = L.norm(stats[it.id]);
    const int = v => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Math.floor(Number(v)) : 0);
    n.stars = int(x.stars); n.totalCorrect = int(x.totalCorrect); n.bestStreak = int(x.bestStreak);
    n.createdAt = int(x.createdAt) || Date.now();
    if (Array.isArray(x.days)) n.days = [...new Set(x.days.filter(d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)))].sort();
    const colIds = D.COLLECTION.map(c => c.id), trIds = D.TROPHIES.map(t => t.id);
    if (Array.isArray(x.unlocked)) n.unlocked = [...new Set(x.unlocked.filter(id => colIds.includes(id)))];
    if (Array.isArray(x.trophies)) n.trophies = [...new Set(x.trophies.filter(id => trIds.includes(id)))];
    if (Array.isArray(x.words)) n.words = x.words.map(cleanWord).filter(Boolean).slice(0, 200);
    return n;
  }

  /** 旧版 eito-hiragana.html (v1) からの移行 */
  function migrateV1(old) {
    const n = defaults();
    const st = old.stats || {};
    for (const it of D.PACKS.hiragana.items) {
      const t = st[it.id];
      if (!t) continue;
      const right = Math.max(0, Math.floor(Number(t.right) || 0)), wrong = Math.max(0, Math.floor(Number(t.wrong) || 0));
      const s = L.blank();
      s.first = right; s.wrong = wrong; s.seen = right + wrong; s.streak = Math.floor(Number(t.run) || 0);
      s.last = Math.floor(Number(t.last) || 0); s.views = Math.floor(Number(t.seen) || 0);
      s.recent = s.seen ? Array(Math.min(4, s.seen)).fill(0).map((_, i) => (i < Math.round(Math.min(4, s.seen) * (right / s.seen)) ? 1 : 0)) : [];
      s.box = s.streak >= 2 && right >= 3 ? 3 : Math.min(2, s.streak);
      n.stats.hiragana[it.id] = s;
      n.totalCorrect += right;
    }
    n.stars = Math.max(0, Math.floor(Number(old.stars) || 0));
    n.bestStreak = Math.max(0, Math.floor(Number(old.best) || 0));
    const os = old.settings || {};
    if (Number.isFinite(os.volume)) n.settings.voiceVolume = clampNum(os.volume, [0, 1]);
    if (Number.isFinite(os.speed)) n.settings.speed = clampNum(os.speed, [0.5, 5]);
    if (['ordered', 'random'].includes(os.order)) n.settings.order = os.order;
    if (typeof os.animation === 'boolean' && !os.animation) n.settings.effects = 0;
    return n;
  }

  let ok = true;
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { ok = false; return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); ok = true; return true; } catch (e) { ok = false; return false; } }

  function load() {
    const raw = lsGet(KEY);
    if (raw) {
      try { return { state: sanitize(JSON.parse(raw)), from: 'v2' }; } catch (e) { /* 壊れていたら日次バックアップへ */ }
      const daily = lsGet(DAILY_KEY);
      if (daily) { try { return { state: sanitize(JSON.parse(daily).data), from: 'daily' }; } catch (e) { /* noop */ } }
    }
    const old = lsGet(OLD_KEY);
    if (old) { try { const s = migrateV1(JSON.parse(old)); return { state: s, from: 'v1' }; } catch (e) { /* noop */ } }
    return { state: defaults(), from: 'new' };
  }

  function save(state) {
    const okSave = lsSet(KEY, JSON.stringify(state));
    // 1日1回の自動スナップショット（誤操作・破損からの復旧用）
    const today = dayKey(Date.now());
    const d = lsGet(DAILY_KEY);
    let dd = null; try { dd = d && JSON.parse(d); } catch (e) { /* noop */ }
    if (!dd || dd.day !== today) lsSet(DAILY_KEY, JSON.stringify({ day: today, data: state }));
    return okSave;
  }

  function saveUndo(state, reason) { lsSet(UNDO_KEY, JSON.stringify({ at: Date.now(), reason, data: state })); }
  function getUndo() { try { const u = JSON.parse(lsGet(UNDO_KEY)); return u && u.data ? u : null; } catch (e) { return null; } }
  function clearUndo() { try { localStorage.removeItem(UNDO_KEY); } catch (e) { /* noop */ } }

  function exportJSON(state) {
    return JSON.stringify({ ...state, app: APP_MARK, exportedAt: new Date().toISOString() }, null, 1);
  }
  function importJSON(text) {
    const x = JSON.parse(text);
    if (!x || x.app !== APP_MARK) {
      // 旧版のバックアップも受け付ける
      if (x && x.stats && Number.isFinite(x.stars) && !x.stats.hiragana) return migrateV1(x);
      throw new Error('not app data');
    }
    return sanitize(x);
  }

  function dayKey(t) {
    const d = new Date(t);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function requestPersist() {
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (e) { /* noop */ }
  }

  const api = { KEY, defaults, defaultSettings, sanitize, migrateV1, load, save, saveUndo, getUndo, clearUndo, exportJSON, importJSON, dayKey, requestPersist, isOK: () => ok, cleanWord };
  root.EITO.store = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
