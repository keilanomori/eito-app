// 出題アルゴリズム・記録・保存のテスト（依存なし）: node tests/learner.test.js
const assert = require('assert');
globalThis.EITO = {};
const D = require('../js/data.js');
const L = require('../js/learner.js');
// store.js はブラウザの localStorage を使うので簡易モックを用意
const mem = {};
globalThis.localStorage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
globalThis.navigator = {};
const S = require('../js/store.js');

const PACK = D.PACKS.hiragana, ALL = PACK.items.map(i => i.id);
let pass = 0;
function test(name, fn) { try { fn(); pass++; console.log('  ✓ ' + name); } catch (e) { console.log('  ✗ ' + name + '\n    ' + e.message); process.exitCode = 1; } }
function seeded(seed) { return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }; }
const MIN = L.MIN, DAY = L.DAY;

console.log('データ');
test('清音46文字・重複なし', () => { assert.strictEqual(ALL.length, 46); assert.strictEqual(new Set(ALL).size, 46); });
test('各文字に2つのことばと絵があり、ことばにその文字が含まれる', () => {
  for (const it of PACK.items) {
    assert.ok(it.words.length >= 2, it.id);
    for (const [w, e] of it.words) { assert.ok(w.includes(it.char), it.id + ':' + w); assert.ok(e); }
  }
});
test('50音表に46文字すべてが1回ずつ', () => { const g = PACK.grid.flat().filter(Boolean); assert.strictEqual(g.length, 46); assert.deepStrictEqual([...g].sort(), [...ALL].sort()); });
test('似ている文字はすべて46文字の中', () => { for (const [k, v] of Object.entries(PACK.similar)) { assert.ok(ALL.includes(k)); v.forEach(x => assert.ok(ALL.includes(x), x)); } });
test('図鑑に指定の10種類を含み、50種類以上、必要な星は増加', () => {
  const names = D.COLLECTION.map(c => c.name);
  ['らいおん', 'ぞう', 'きりん', 'ぱんだ', 'きょうりゅう', 'しんかんせん', 'しょうぼうしゃ', 'ぱとかー', 'ろけっと', 'ひこうき'].forEach(n => assert.ok(names.includes(n), n));
  assert.ok(D.COLLECTION.length >= 50);
  for (let i = 1; i < D.COLLECTION.length; i++) assert.ok(D.COLLECTION[i].need > D.COLLECTION[i - 1].need);
  assert.strictEqual(new Set(D.COLLECTION.map(c => c.id)).size, D.COLLECTION.length);
});
test('褒め言葉は20種類以上・名前あり/なしの組', () => {
  assert.ok(D.PRAISE.length >= 20);
  D.PRAISE.forEach(p => { assert.strictEqual(p.length, 2); assert.ok(p[0] && p[1]); assert.ok(!p[1].includes('えいと')); });
  assert.ok(D.PRAISE.some(p => p[0] === 'えいと、すごーい！'));
});

console.log('記録と習熟度');
test('未学習 → 練習中', () => {
  assert.strictEqual(L.level(undefined), 'new');
  const s = L.record(undefined, 'ok', 2000, 1000);
  assert.strictEqual(s.seen, 1); assert.strictEqual(s.first, 1); assert.strictEqual(L.level(s), 'learning');
  assert.strictEqual(s.timeAvg, 2000); assert.strictEqual(s.last, 1000);
});
test('間違いが続くと苦手', () => {
  let s; let t = 0;
  for (const o of ['ok', 'wrong', 'wrong']) s = L.record(s, o, 3000, t += MIN);
  assert.strictEqual(L.level(s), 'weak'); assert.strictEqual(s.wrong, 2); assert.strictEqual(s.streak, 0);
});
test('ヒントは不正解数に数えないが初回正解にもならない', () => {
  const s = L.record(undefined, 'hint', 1000, 1);
  assert.strictEqual(s.wrong, 0); assert.strictEqual(s.hints, 1); assert.strictEqual(s.first, 0);
});
test('習得済みには日をまたいだ復習の正解が必要（間隔反復）', () => {
  let s, t = 0;
  for (let i = 0; i < 10; i++) s = L.record(s, 'ok', 1500, t += 5000); // 同じ日に連打
  assert.notStrictEqual(L.level(s), 'mastered', '短時間の連続正解だけでは習得にしない');
  assert.ok(s.box <= 2);
  t = s.due; s = L.record(s, 'ok', 1500, t);              // 1分後
  t = s.due; s = L.record(s, 'ok', 1500, t);              // 10分後
  assert.notStrictEqual(L.level(s), 'mastered');
  t = s.due; s = L.record(s, 'ok', 1500, t);              // 1日後
  assert.strictEqual(s.box, 4); assert.strictEqual(L.level(s), 'mastered');
});
test('不正解で復習段階が下がり、すぐ復習対象になる', () => {
  let s = { ...L.blank(), seen: 5, first: 5, box: 5, streak: 5, recent: [1, 1, 1, 1, 1], due: 10 * DAY };
  s = L.record(s, 'wrong', 2000, DAY);
  assert.strictEqual(s.box, 3); assert.strictEqual(s.due, DAY); assert.strictEqual(s.streak, 0);
});
test('壊れた記録も安全に正規化', () => {
  const s = L.norm({ seen: 'x', first: -3, box: 99, recent: 'bad' });
  assert.strictEqual(s.seen, 0); assert.strictEqual(s.first, 0); assert.strictEqual(s.box, L.INTERVALS.length - 1); assert.deepStrictEqual(s.recent, []);
});

console.log('出題アルゴリズム');
function mkStats(now) {
  const st = {};
  ALL.forEach((id, i) => {
    if (i < 10) st[id] = { ...L.blank(), seen: 8, first: 8, box: 5, streak: 8, recent: [1, 1, 1, 1, 1, 1, 1, 1], due: now + 3 * DAY, last: now - DAY }; // 得意
    else if (i < 14) st[id] = { ...L.blank(), seen: 6, first: 1, wrong: 5, box: 0, recent: [0, 1, 0, 0, 0, 0], due: now - DAY, last: now - DAY }; // 苦手
  });
  return st;
}
test('同じ文字を連続で出さない', () => {
  const rand = seeded(1), now = 100 * DAY, stats = mkStats(now), session = { log: [], retry: [] };
  let prev = null;
  for (let i = 0; i < 300; i++) {
    const { id } = L.pickNext({ pool: ALL, stats, now, session, rand });
    assert.notStrictEqual(id, prev); prev = id;
    session.log.push({ id, ok: true, easy: L.isEasy(stats[id]) });
  }
});
test('苦手な文字を優先して出す', () => {
  const rand = seeded(2), now = 100 * DAY, stats = mkStats(now), weak = ALL.slice(10, 14), count = {};
  const session = { log: [], retry: [] };
  for (let i = 0; i < 2000; i++) {
    const { id } = L.pickNext({ pool: ALL, stats, now, session, rand });
    count[id] = (count[id] || 0) + 1;
    session.log.push({ id, ok: true, easy: L.isEasy(stats[id]) });
    if (session.log.length > 4) session.log.shift();
  }
  const perWeak = weak.reduce((a, id) => a + (count[id] || 0), 0) / weak.length;
  const perStrong = ALL.slice(0, 10).reduce((a, id) => a + (count[id] || 0), 0) / 10;
  assert.ok(perWeak > perStrong * 1.5, '苦手 ' + perWeak.toFixed(0) + ' / 得意 ' + perStrong.toFixed(0));
});
test('得意な文字も混ぜる（4問に1問以上は得意な文字）', () => {
  const rand = seeded(3), now = 100 * DAY, stats = mkStats(now), session = { log: [], retry: [] };
  let easy = 0;
  for (let i = 0; i < 400; i++) {
    const { id } = L.pickNext({ pool: ALL, stats, now, session, rand });
    const e = L.isEasy(stats[id]); if (e) easy++;
    session.log.push({ id, ok: !ALL.slice(10, 14).includes(id), easy: e });
  }
  assert.ok(easy / 400 >= 0.25, '得意の割合 ' + (easy / 400).toFixed(2));
});
test('不正解の直後は得意な文字を出して成功体験を作る', () => {
  const now = 100 * DAY, stats = mkStats(now);
  for (let k = 0; k < 50; k++) {
    const session = { log: [{ id: 'さ', ok: false, easy: false }], retry: [] };
    const { id } = L.pickNext({ pool: ALL, stats, now, session, rand: seeded(k + 10) });
    assert.ok(L.isEasy(stats[id]), id);
  }
});
test('間違えた文字は2問後にもう一度出る', () => {
  const now = 100 * DAY, stats = mkStats(now), session = { log: [], retry: [] };
  session.log.push({ id: 'あ', ok: false, easy: false });
  L.scheduleRetry(session, 'あ');
  const ids = [];
  for (let i = 0; i < 3; i++) { const { id } = L.pickNext({ pool: ALL, stats, now, session, rand: seeded(i) }); ids.push(id); session.log.push({ id, ok: true, easy: true }); }
  assert.ok(ids.includes('あ')); assert.notStrictEqual(ids[0], 'あ');
});
test('学習範囲（pool）の外からは出題しない', () => {
  const pool = ['え', 'い', 'と'], session = { log: [], retry: [] };
  for (let i = 0; i < 100; i++) { const { id } = L.pickNext({ pool, stats: {}, now: 0, session, rand: seeded(i) }); assert.ok(pool.includes(id)); session.log.push({ id, ok: true, easy: false }); }
});
test('1文字だけの範囲でも動く', () => {
  const session = { log: [{ id: 'あ', ok: true, easy: true }], retry: [] };
  assert.strictEqual(L.pickNext({ pool: ['あ'], stats: {}, now: 0, session }).id, 'あ');
});

console.log('選択肢と難易度');
test('選択肢：正解を1つだけ含み、重複なし、指定数', () => {
  for (let i = 0; i < 300; i++) {
    const target = ALL[i % 46], n = 2 + (i % 3);
    const c = L.makeChoices({ target, n, all: ALL, pool: ALL, similar: PACK.similar, sameSound: PACK.sameSound, useSimilar: i % 2 === 0, rand: seeded(i) });
    assert.strictEqual(c.length, n); assert.strictEqual(c.filter(x => x === target).length, 1); assert.strictEqual(new Set(c).size, n);
  }
});
test('「お」と「を」を同時に並べない', () => {
  for (let i = 0; i < 500; i++) {
    const c = L.makeChoices({ target: ALL[i % 46], n: 4, all: ALL, pool: ALL, similar: PACK.similar, sameSound: PACK.sameSound, useSimilar: i % 2 === 0, rand: seeded(i + 7) });
    assert.ok(!(c.includes('お') && c.includes('を')), c.join(''));
  }
});
test('正解の位置はランダム', () => {
  const pos = [0, 0, 0];
  for (let i = 0; i < 900; i++) pos[L.makeChoices({ target: 'あ', n: 3, all: ALL, pool: ALL, similar: PACK.similar, rand: seeded(i + 99) }).indexOf('あ')]++;
  pos.forEach(p => assert.ok(p > 200, pos.join(',')));
});
test('難しい問題では似た文字を選択肢に入れ、易しい問題では避ける', () => {
  const hard = L.makeChoices({ target: 'ね', n: 3, all: ALL, pool: ALL, similar: PACK.similar, useSimilar: true, rand: seeded(5) });
  assert.ok(hard.includes('れ') || hard.includes('わ'));
  for (let i = 0; i < 100; i++) {
    const easy = L.makeChoices({ target: 'ね', n: 3, all: ALL, pool: ALL, similar: PACK.similar, useSimilar: false, rand: seeded(i) });
    assert.ok(!easy.includes('れ') && !easy.includes('わ'), easy.join(''));
  }
});
test('選択肢の数：自動は習熟度と調子で2〜4択', () => {
  assert.strictEqual(L.choiceCount('auto', 'new', []), 2);
  assert.strictEqual(L.choiceCount('auto', 'learning', []), 3);
  assert.strictEqual(L.choiceCount('auto', 'mastered', []), 4);
  const good = Array(6).fill({ ok: true }), bad = Array(6).fill({ ok: false });
  assert.strictEqual(L.choiceCount('auto', 'learning', good), 4);
  assert.strictEqual(L.choiceCount('auto', 'learning', bad), 2);
  assert.strictEqual(L.choiceCount('3', 'new', bad), 3);
});
test('そっくりペアは範囲内から、苦手ペアを優先', () => {
  const stats = { 'ね': { ...L.blank(), seen: 5, first: 0, wrong: 5, recent: [0, 0, 0, 0, 0] } }; let hit = 0;
  for (let i = 0; i < 300; i++) { const p = L.pickSimilarPair(PACK.similarPairs, stats, ALL, null, seeded(i)); if (p.includes('ね')) hit++; }
  assert.ok(hit / 300 > 3 / PACK.similarPairs.length * 1.5, String(hit));
  const p = L.pickSimilarPair(PACK.similarPairs, {}, ['る', 'ろ', 'あ'], null, seeded(1));
  assert.deepStrictEqual(p, ['る', 'ろ']);
});

console.log('保存・移行・バックアップ');
test('初期状態の保存と読み込み', () => {
  const s = S.defaults(); s.stars = 7; s.stats.hiragana['あ'] = L.record(undefined, 'ok', 1000, 5);
  S.save(s);
  const { state, from } = S.load();
  assert.strictEqual(from, 'v2'); assert.strictEqual(state.stars, 7); assert.strictEqual(state.stats.hiragana['あ'].first, 1);
});
test('旧版(v1)データを移行する', () => {
  for (const k of Object.keys(mem)) delete mem[k];
  mem['eito-hiragana-v1'] = JSON.stringify({ settings: { volume: 0.5, speed: 3, order: 'random' }, stats: { 'あ': { right: 4, wrong: 1, run: 3, seen: 9, last: 123 } }, stars: 12, best: 5 });
  const { state, from } = S.load();
  assert.strictEqual(from, 'v1'); assert.strictEqual(state.stars, 12); assert.strictEqual(state.bestStreak, 5);
  assert.strictEqual(state.stats.hiragana['あ'].first, 4); assert.strictEqual(state.stats.hiragana['あ'].seen, 5);
  assert.strictEqual(state.settings.speed, 3); assert.strictEqual(state.settings.order, 'random');
});
test('v3（音声あり版）のデータを引きつぐ・音声の設定だけ消える', () => {
  for (const k of Object.keys(mem)) delete mem[k];
  const s = S.defaults(); s.stars = 40; s.unlocked = ['lion', 'panda']; s.trophies = ['first', 's3'];
  s.stats.hiragana['い'] = L.record(undefined, 'ok', 1500, 7);
  s.words.push({ id: 'u9', word: 'まま', emoji: '👩' });
  Object.assign(s.settings, { voiceLearn: 'metan', voiceCheer: 'hanamaru', voiceVolume: 0.8, choices: '3', effects: 3, speed: 2.5 });
  mem[S.KEY] = JSON.stringify(s);
  const { state } = S.load();
  assert.strictEqual(state.stars, 40); assert.deepStrictEqual(state.unlocked, ['lion', 'panda']);
  assert.deepStrictEqual(state.trophies, ['first', 's3']); assert.strictEqual(state.stats.hiragana['い'].first, 1);
  assert.ok(state.words.some(w => w.word === 'まま')); assert.strictEqual(state.settings.effects, 3); assert.strictEqual(state.settings.speed, 2.5);
  for (const k of ['voiceLearn', 'voiceCheer', 'voiceVolume', 'choices']) assert.ok(!(k in state.settings), k);
});
test('破損した保存データは日次バックアップから復旧', () => {
  for (const k of Object.keys(mem)) delete mem[k];
  const s = S.defaults(); s.stars = 33; S.save(s);
  mem[S.KEY] = '{broken';
  const { state, from } = S.load();
  assert.strictEqual(from, 'daily'); assert.strictEqual(state.stars, 33);
});
test('バックアップの書き出し→読み込みで同じ内容', () => {
  const s = S.defaults(); s.stars = 21; s.unlocked = ['lion']; s.trophies = ['first']; s.days = ['2026-12-25'];
  s.stats.hiragana['か'] = L.record(undefined, 'wrong', 3000, 9);
  s.words.push({ id: 'u1', word: 'じいじ', emoji: '👴' });
  const back = S.importJSON(S.exportJSON(s));
  assert.strictEqual(back.stars, 21); assert.deepStrictEqual(back.unlocked, ['lion']); assert.strictEqual(back.stats.hiragana['か'].wrong, 1);
  assert.ok(back.words.some(w => w.word === 'じいじ'));
});
test('不正なファイルや危険な値を拒否・無害化', () => {
  assert.throws(() => S.importJSON('{"hello":1}'));
  assert.throws(() => S.importJSON('not json'));
  const evil = JSON.parse(S.exportJSON(S.defaults()));
  evil.stars = -5; evil.unlocked = ['lion', 'hack']; evil.settings.effects = 99; evil.settings.range = ['あ', '<img>'];
  evil.words = [{ word: 'ねこ', emoji: '🐱', photo: 'javascript:alert(1)' }, { word: '' }];
  const n = S.importJSON(JSON.stringify(evil));
  assert.strictEqual(n.stars, 0); assert.deepStrictEqual(n.unlocked, ['lion']); assert.strictEqual(n.settings.effects, 3);
  assert.deepStrictEqual(n.settings.range, ['あ']); assert.strictEqual(n.words.length, 1); assert.strictEqual(n.words[0].photo, undefined);
});
test('元に戻す用スナップショット', () => {
  const s = S.defaults(); s.stars = 50; S.saveUndo(s, 'テスト');
  assert.strictEqual(S.getUndo().data.stars, 50); assert.strictEqual(S.getUndo().reason, 'テスト');
});

console.log('\n' + pass + ' 件成功' + (process.exitCode ? '（失敗あり）' : ''));
