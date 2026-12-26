// アプリで使う全音声を生成（声は複数同梱でき、保護者設定で「学習の声」「褒めの声」を別々に選べる）
//   node tools/voice/generate.js --learn "春日部つむぎ/ノーマル,No.7/読み聞かせ" --cheer "もち子さん/喜び,春日部つむぎ/ノーマル"
//   （先頭がそれぞれの既定）
// 出力: voice/index.json, voice/<id>/learn.json・cheer.json, voice/<id>/<hash>.mp3
//   ファイル名は内容のハッシュ。声や文を変えると名前が変わるので、iPad に古い音声が残らない。
const fs = require('fs'), path = require('path'), crypto = require('crypto');
globalThis.EITO = {};
const D = require('../../js/data.js');
const V = require('./vv');
const ROOT = path.join(__dirname, '..', '..'), OUT = path.join(ROOT, 'voice');
const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };

// 数字はひらがなで読ませる（「1こ」を「いちこ」と読まないように）
const NUM = ['', 'いち', 'に', 'さん', 'よん', 'ご', 'ろく', 'なな', 'はち', 'きゅう'];
function num(n) { if (n < 10) return NUM[n]; const t = Math.floor(n / 10), o = n % 10; return (t === 1 ? '' : NUM[t]) + 'じゅう' + (o ? NUM[o] : ''); }
const KO = { 1: 'いっこ', 6: 'ろっこ', 8: 'はっこ', 10: 'じゅっこ', 20: 'にじゅっこ', 30: 'さんじゅっこ', 40: 'よんじゅっこ' };
const ko = n => KO[n] || (n % 10 === 1 && n > 10 ? num(n - 1) + 'いっこ' : n % 10 === 6 && n > 10 ? num(n - 6) + 'ろっこ' : n % 10 === 8 && n > 10 ? num(n - 8) + 'はっこ' : num(n) + 'こ');
const TROPHY_SAY = { s3: 'さんもん れんぞく', s5: 'ごもん れんぞく', s10: 'じゅうもん れんぞく', c30: 'さんじゅっかい せいかい', c100: 'ひゃっかい せいかい', m5: 'ごもじ おぼえた', m10: 'じゅうもじ おぼえた', m1: 'ひともじ おぼえた' };

// VOICEVOX が読み違える言葉の言い換え（読みチェックで見つけたもの）
const SAY_FIX = [[/へりこぷたー/g, 'ヘリコプター'], [/じゅうはち/g, 'じゅうハチ'], [/([ぁ-ん])行/g, (m, c) => String.fromCharCode(c.charCodeAt(0) + 0x60) + 'ぎょー']];
const fixSay = s => SAY_FIX.reduce((a, [re, to]) => a.replace(re, to), s);

function catalog() {
  const P = D.PACKS.hiragana, list = [];
  // text: 画面・端末読み上げ用 / say: VOICEVOX に読ませる文（単独の「は」「へ」を助詞の「わ」「え」と読まないようカタカナで渡す）
  // alts: 長すぎたときに使う、より短い自然な言い方（早口にはしない）
  const add = (key, text, preset, say, alts) => list.push({ key, text, preset, say: fixSay(say || text), alts: (alts || []).map(([t, s]) => ({ text: t, say: fixSay(s || t) })) });
  const kata = ch => String.fromCharCode(ch.charCodeAt(0) + 0x60);
  for (const it of P.items) {
    const K = kata(it.id) === 'ヲ' ? 'オ' : kata(it.id);
    add('k:' + it.id, it.id, 'clear', K);
    add('hint:' + it.id, it.words[0][0] + ' の ' + it.id, 'talk', it.words[0][0] + ' の ' + K);
    add('retry:' + it.id, it.id + '、 できたね！', 'cheer', K + '、 できたね！', [[it.id + '！ できた！', K + '！ できた！']]);
    add('which:' + it.id, it.id + '、 は どっち？', 'talk', K + '、 は どっち？');
  }
  const words = new Set();
  P.items.forEach(it => it.words.forEach(([w]) => words.add(w)));
  D.DEFAULT_WORDS.forEach(w => words.add(w.word));
  words.forEach(w => add('w:' + w, w, 'clear'));
  const phr = {
    intro_listen: 'おとを きいて、 タッチしてね。', intro_similar: 'よく みてね。',
    wrong1: 'おしいね！ もういっかい。', wrong2: 'だいじょうぶ。 もういちど きいてね。', wrong3: 'いいね、 もうすこし！',
    end: 'がんばったね！', more: 'もっと やる？', locked: 'ほしを あつめると、 なかまに なるよ。',
    poke1: 'こんにちは！ ぽっけだよ。', poke2: 'えいと、 いっしょに あそぼう！', poke2n: 'いっしょに あそぼう！', poke3: 'ひらがな、 たのしいね！',
    streak_any: 'れんぞく せいかい！ すごーい！',
    'mode:flash': 'もじ カード', 'mode:picture': 'え と ことば', 'mode:quiz': 'きいて タッチ', 'mode:similar': 'そっくり もじ', 'mode:words': 'みぢかな ことば', 'mode:zukan': 'なかま ずかん',
  };
  for (const [k, t] of Object.entries(phr)) add(k.includes(':') ? k : 'p:' + k, t, /^(end|poke)/.test(k) ? 'cheer' : 'talk');
  for (let n = 1; n <= 40; n++) add('stars:' + n, 'ほしが ' + ko(n) + ' ふえたよ。', 'cheer');
  D.PRAISE.forEach(([withName, noName], i) => { add('praise:' + i, withName, 'cheer'); add('praiseN:' + i, noName, 'cheer'); });
  for (const s of D.STREAKS) {
    const tail = s % 10 === 0 ? 'チャンピオン！' : s >= 10 ? 'すっごーい！' : 'すごーい！';
    add('streak:' + s, 'えいと、 ' + num(s) + 'れんぞく！ ' + tail, 'cheer', null, [[num(s) + 'れんぞく！ ' + tail], [num(s) + 'れんぞく！']]);
    add('streakN:' + s, num(s) + 'れんぞく！ ' + tail, 'cheer', null, [[num(s) + 'れんぞく！']]);
  }
  D.COLLECTION.forEach(c => { if (!words.has(c.name)) { words.add(c.name); add('w:' + c.name, c.name, 'clear'); } });
  D.TROPHIES.forEach(t => add('tn:' + t.id, t.name, 'talk'));
  for (const c of D.COLLECTION) add('unlock:' + c.id, c.name + ' が きたよ！', 'cheer', null, [[c.name + '！']]);
  for (const t of D.TROPHIES) add('trophy:' + t.id, 'トロフィー ゲット！ ' + (TROPHY_SAY[t.id] || t.name), 'cheer', null, [['トロフィー ゲット！']]);
  return list;
}

// 長さの上限（ms）：テンポ重視。超えたらごく少しだけ速く読み直し、それでも超える文は言葉を短くする
const CHEER_KEY = /^(praise|praiseN|streak|streakN|unlock|trophy|retry|stars|p:end|p:more|p:streak_any):?/;
const LIMIT = k => /^(praise|praiseN|retry):/.test(k) ? 2000 : /^streak/.test(k) ? 3000 : /^(unlock|trophy):/.test(k) ? 3000 : 0;

const known = new Map(); // 前回の目録にある長さを使い回す（毎回測り直さない）
function loadKnown(dir) {
  for (const k of ['learn', 'cheer']) { const j = path.join(dir, k + '.json'); if (fs.existsSync(j)) try { Object.values(JSON.parse(fs.readFileSync(j, 'utf8')).clips).forEach(c => known.set(path.join(dir, c.f), c.d)); } catch (e) { /* noop */ } }
}
async function renderFit(it, st, dir) {
  const opts = [{ text: it.text, say: it.say }, ...(it.alts || [])];
  for (let i = 0; i < opts.length; i++) {
    const r = await renderOne({ ...it, ...opts[i] }, st, dir);
    if (!LIMIT(it.key) || r.d <= LIMIT(it.key) || i === opts.length - 1) return { ...r, text: opts[i].text };
  }
}
// 声ごとの調整：満別花丸（元気）は話し始めの前に息の音があり、標準の前余白(0.05秒)だと息が途中から始まる
//   さらに文によっては合成の最初から息が入るので、出だしを0.04秒かけてなめらかにする
const STYLE_TWEAK = { 70: { prePhonemeLength: 0.3 } };
const STYLE_FADE = { 70: 0.04 };
async function renderOne(it, st, dir) {
  const lim = LIMIT(it.key), base = V.PRESETS[it.preset];
  // 早口にしすぎない：速めるのはごく少し（+0.1）まで。それでも長い文は、言葉そのものを短くする（下の一覧に出る）
  for (let sp = base.speedScale; ; sp = +(sp + 0.05).toFixed(2)) {
    const params = { ...base, speedScale: sp, ...(STYLE_TWEAK[st.id] || {}) };
    const h = crypto.createHash('sha1').update([V.ENC_VERSION + (STYLE_FADE[st.id] ? '-f' + STYLE_FADE[st.id] : '') + (/(^|[\s、])ヘ([\s、！？]|$)/.test(it.say) ? '-h' : ''), st.id, it.say, JSON.stringify(params), lim].join('|')).digest('hex').slice(0, 12);
    const f = h + '.mp3', fp = path.join(dir, f);
    const d = fs.existsSync(fp) && fs.statSync(fp).size > 500 ? (known.get(fp) || V.durationMs(fp)) : await V.render(it.say, st.id, params, fp, dir, STYLE_FADE[st.id]);
    if (!lim || d <= lim || sp >= base.speedScale + 0.1 - 1e-9) return { f, d, fp };
    fs.unlinkSync(fp);
  }
}

async function buildPack(st, kind, items, keepDirs) {
  const id = 'v' + st.id, dir = path.join(OUT, id);
  fs.mkdirSync(dir, { recursive: true });
  keepDirs.add(id); loadKnown(dir);
  const clips = {}; let bytes = 0, over = [];
  for (const it of items) {
    if ((kind === 'cheer') !== CHEER_KEY.test(it.key)) continue;
    const r = await renderFit(it, st, dir);
    clips[it.key] = { f: r.f, d: r.d, t: r.text };
    bytes += fs.statSync(r.fp).size;
    if (LIMIT(it.key) && r.d > LIMIT(it.key)) over.push(it.key + ' ' + r.d);
  }
  fs.writeFileSync(path.join(dir, kind + '.json'), JSON.stringify({ id, kind, clips }));
  console.log('  ' + st.name + '/' + st.style + ' ' + kind + ': ' + Object.keys(clips).length + ' 音声 ' + (bytes / 1024 / 1024).toFixed(2) + 'MB' + (over.length ? ' 上限超え: ' + over.join(', ') : ''));
  return { id, name: st.name, style: st.style, credit: 'VOICEVOX:' + st.name, bytes };
}

async function main() {
  const only = arg('--only');
  if (only) { // 並列生成用：1つの声の1種類だけ作る（目録・掃除は最後の通常実行で）
    const [kind, v] = only.split(':'); const sp0 = await V.speakers(); const [n, s] = v.split('/');
    return buildPack(V.findStyle(sp0, n, s), kind, catalog(), new Set());
  }
  const learnArg = arg('--learn'), cheerArg = arg('--cheer') || learnArg;
  if (!learnArg) { console.log('使い方: node tools/voice/generate.js --learn "春日部つむぎ/ノーマル,..." --cheer "もち子さん/喜び,..."'); process.exit(1); }
  const sp = await V.speakers();
  const pick = s => { const [n, st] = s.split('/'); const r = V.findStyle(sp, n.trim(), st.trim()); if (!r) throw new Error('声が見つかりません: ' + s); return r; };
  const learnV = learnArg.split(',').map(pick), cheerV = cheerArg.split(',').map(pick);
  fs.mkdirSync(OUT, { recursive: true });
  const items = catalog(), keepDirs = new Set();
  const learn = [], cheer = [];
  for (const v of learnV) learn.push(await buildPack(v, 'learn', items, keepDirs));
  for (const v of cheerV) cheer.push(await buildPack(v, 'cheer', items, keepDirs));
  // 使わなくなった声のフォルダ・古い音声を削除
  for (const d of fs.readdirSync(OUT)) {
    const p = path.join(OUT, d);
    if (!fs.statSync(p).isDirectory()) continue;
    if (!keepDirs.has(d)) { fs.rmSync(p, { recursive: true }); continue; }
    const used = new Set();
    for (const k of ['learn', 'cheer']) { const j = path.join(p, k + '.json'); const isUsed = (k === 'learn' ? learn : cheer).some(v => v.id === d); if (!isUsed) { if (fs.existsSync(j)) fs.unlinkSync(j); continue; } Object.values(JSON.parse(fs.readFileSync(j, 'utf8')).clips).forEach(c => used.add(c.f)); }
    for (const f of fs.readdirSync(p)) if (f.endsWith('.mp3') && !used.has(f)) fs.unlinkSync(path.join(p, f));
  }
  const credits = [...new Set([...learn, ...cheer].map(v => v.credit))];
  // 版：全パックの中身（ファイル名＝音声のハッシュ）から作る
  const packJson = [...learn.map(v => v.id + '/learn.json'), ...cheer.map(v => v.id + '/cheer.json')].map(p => fs.readFileSync(path.join(OUT, p), 'utf8')).join('');
  const version = crypto.createHash('sha1').update(packJson).digest('hex').slice(0, 10);
  fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify({ version, learn, cheer, defaults: { learn: learn[0].id, cheer: cheer[0].id }, credits }, null, 1));
  console.log('index.json version ' + version + ' / ' + credits.join('、'));
}

if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });
module.exports = { catalog, CHEER_KEY, LIMIT };
