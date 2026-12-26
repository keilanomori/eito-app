// VOICEVOX ENGINE で音声を作り、ffmpeg で無音カット・音量そろえ・MP3圧縮する共通処理（依存なし）
// 環境変数: VOICEVOX_URL（既定 http://127.0.0.1:50021）, FFMPEG（ffmpeg.exe のパス）
const fs = require('fs'), path = require('path'), { execFileSync, spawnSync } = require('child_process');
const stderrOf = args => { const r = spawnSync(FFMPEG, args, { encoding: 'utf8', maxBuffer: 1 << 24 }); if (r.error) throw r.error; return r.stderr || ''; };
const ENGINE = process.env.VOICEVOX_URL || 'http://127.0.0.1:50021';
const FFMPEG = process.env.FFMPEG || 'ffmpeg';

// 話し方のプリセット
const PRESETS = {
  clear: { speedScale: 0.9, pitchScale: 0, intonationScale: 1.15, prePhonemeLength: 0.05, postPhonemeLength: 0.12 },   // 文字・ことば：ゆっくり明瞭
  talk: { speedScale: 0.97, pitchScale: 0.01, intonationScale: 1.2, prePhonemeLength: 0.05, postPhonemeLength: 0.12 },  // 指示・会話
  cheer: { speedScale: 1.05, pitchScale: 0.04, intonationScale: 1.5, prePhonemeLength: 0.05, postPhonemeLength: 0.15 }, // 褒め：元気に感情豊か
};

async function speakers() { return (await fetch(ENGINE + '/speakers')).json(); }
async function speakerInfo(uuid) { return (await fetch(ENGINE + '/speaker_info?speaker_uuid=' + uuid)).json(); }

/** 名前とスタイル名から style id を探す */
function findStyle(list, name, style) {
  const sp = list.find(s => s.name === name);
  if (!sp) return null;
  const st = sp.styles.find(s => s.name === style) || null;
  return st && { id: st.id, uuid: sp.speaker_uuid, name: sp.name, style: st.name };
}

async function synth(text, styleId, preset) {
  for (let i = 0; ; i++) { // エンジンが混んでいて接続が切れたら少し待って再試行
    try { return await synth1(text, styleId, preset); } catch (e) { if (i >= 4) throw e; await new Promise(r => setTimeout(r, 1500 * (i + 1))); }
  }
}
async function synth1(text, styleId, preset) {
  const q = await (await fetch(ENGINE + '/audio_query?speaker=' + styleId + '&text=' + encodeURIComponent(text), { method: 'POST' })).json();
  // 単独の「ヘ」は助詞の「え」と読まれることがあるので、読み（カナ表記）を直して作り直す
  if (/(^|[\s、])ヘ([\s、！？]|$)/.test(text)) {
    const kana = q.kana.split(/([、/])/).map(t => t === "エ'" ? "ヘ'" : t).join('');
    if (kana !== q.kana) {
      const r = await fetch(ENGINE + '/accent_phrases?speaker=' + styleId + '&is_kana=true&text=' + encodeURIComponent(kana), { method: 'POST' });
      if (r.ok) q.accent_phrases = await r.json();
    }
  }
  Object.assign(q, typeof preset === 'object' ? preset : (PRESETS[preset] || PRESETS.talk), { outputSamplingRate: 24000, outputStereo: false });
  const r = await fetch(ENGINE + '/synthesis?speaker=' + styleId, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(q) });
  if (!r.ok) throw new Error('synthesis failed: ' + r.status + ' ' + text);
  return Buffer.from(await r.arrayBuffer());
}

/** 前後の無音を詰め（声の前後に余白を残す）、-16 LUFS（2パス）、モノラル24kHz MP3 にする */
function encode(wavPath, mp3Path, kbps, fadeIn) {
  // 前後の無音カット。VOICEVOX の生の出力は小さめなので、しきい値は -70dB と低くし、
  // さらに声の前50ms・後80msを残して「ふ」「ひ」などの弱い子音や語尾の余韻を欠けさせない
  // fadeIn: 息の音から始まる声で、出だしをなめらかにする（秒）
  const trim = 'silenceremove=start_periods=1:start_threshold=-70dB:start_silence=0.05,areverse,silenceremove=start_periods=1:start_threshold=-70dB:start_silence=0.08,areverse,' + (fadeIn ? 'afade=t=in:d=' + fadeIn + ',' : '') + 'adelay=20:all=1,apad=pad_dur=0.06';
  const probe = stderrOf(['-hide_banner', '-nostats', '-i', wavPath, '-af', trim + ',loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json', '-f', 'null', '-']);
  const ms = /\{[\s\S]*\}/.exec(probe.split('Parsed_loudnorm').pop());
  let ln = 'loudnorm=I=-16:TP=-1.5:LRA=11';
  if (ms) {
    const m = JSON.parse(ms[0]);
    if (isFinite(+m.input_i) && +m.input_i > -70) ln += ':measured_I=' + m.input_i + ':measured_TP=' + m.input_tp + ':measured_LRA=' + m.input_lra + ':measured_thresh=' + m.input_thresh + ':offset=' + m.target_offset + ':linear=true';
  }
  execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-i', wavPath, '-af', trim + ',afade=t=in:d=0.005,' + ln, '-ar', '24000', '-ac', '1', '-c:a', 'libmp3lame', '-b:a', (kbps || 48) + 'k', mp3Path]);
}

/** 長さ（ミリ秒）を MP3 から測る */
function durationMs(file) {
  const out = stderrOf(['-hide_banner', '-i', file, '-f', 'null', '-']);
  const m = /time=(\d+):(\d+):([\d.]+)/g; let last, x;
  while ((x = m.exec(out))) last = x;
  return last ? Math.round(((+last[1]) * 3600 + (+last[2]) * 60 + (+last[3])) * 1000) : 0;
}

async function render(text, styleId, preset, mp3Path, tmpDir, fadeIn) {
  const wav = path.join(tmpDir, 'tmp-' + process.pid + '.wav');
  fs.writeFileSync(wav, await synth(text, styleId, preset));
  encode(wav, mp3Path, 48, fadeIn);
  fs.unlinkSync(wav);
  return durationMs(mp3Path);
}

const ENC_VERSION = 'e2'; // 圧縮・カットの設定を変えたら上げる（音声を作り直す）
module.exports = { ENC_VERSION, ENGINE, PRESETS, speakers, speakerInfo, findStyle, synth, encode, render, durationMs };
