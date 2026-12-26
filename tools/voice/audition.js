// 声の試聴ページを作る: node tools/voice/audition.js [出力先]
const fs = require('fs'), path = require('path');
const V = require('./vv');
const OUT = process.argv[2] || path.join(__dirname, '..', '..', 'voice-audition');

// 候補：幼児が聞き取りやすい明瞭な女性の声（VOICEVOX 標準キャラクター）
const CANDIDATES = [
  // [名前, スタイル, 特徴, 褒め言葉に使うスタイル（省略時は同じ）]
  ['春日部つむぎ', 'ノーマル', '明るく元気。はきはき聞き取りやすい'],
  ['もち子さん', 'ノーマル', 'ほんわか、あたたかい。褒めは「喜び」スタイル', '喜び'],
  ['No.7', '読み聞かせ', '絵本の読み聞かせ風。ゆったり明瞭'],
  ['四国めたん', 'ノーマル', '落ち着いたお姉さん'],
  ['四国めたん', 'あまあま', 'やさしく甘い話し方'],
  ['冥鳴ひまり', 'ノーマル', 'やわらかく穏やか'],
  ['九州そら', 'あまあま', 'やさしいお姉さん'],
  ['雨晴はう', 'ノーマル', '明瞭で親しみやすい'],
  ['WhiteCUL', 'たのしい', '元気いっぱい'],
  ['満別花丸', '元気', 'ハキハキ元気'],
  ['東北ずん子', 'ノーマル', '素直で聞き取りやすい'],
  ['東北イタコ', 'ノーマル', '落ち着いて丁寧'],
  ['小夜/SAYO', 'ノーマル', 'かわいらしい'],
  ['春歌ナナ', 'ノーマル', '明るく軽やか'],
  ['櫻歌ミコ', 'ノーマル', 'さわやか'],
  ['ずんだもん', 'ノーマル', '子どもに人気（参考）'],
];
// [ラベル, テキスト, 話し方]
const SAMPLES = [
  ['文字「あ」', 'あ', 'clear'],
  ['文字「ね」', 'ね', 'clear'],
  ['ことば', 'しんかんせん', 'clear'],
  ['クイズの指示', 'おとを きいて、タッチしてね。', 'talk'],
  ['褒め', 'えいと、すごーい！', 'cheer'],
  ['褒め', 'だいせいかーい！', 'cheer'],
  ['連続正解', '3もん れんぞく！ やったね！', 'cheer'],
];

(async () => {
  fs.mkdirSync(path.join(OUT, 'a'), { recursive: true });
  const list = await V.speakers();
  const cards = [];
  for (const [name, style, desc, cheerStyle] of CANDIDATES) {
    const st = V.findStyle(list, name, style), stC = V.findStyle(list, name, cheerStyle || style);
    if (!st) { console.log('見つからない: ' + name + ' / ' + style); continue; }
    const clips = [];
    for (let i = 0; i < SAMPLES.length; i++) {
      const [label, text, preset] = SAMPLES[i];
      const f = 'a/s' + st.id + '-' + i + '.mp3';
      const ms = await V.render(text, preset === 'cheer' ? stC.id : st.id, preset, path.join(OUT, f), OUT);
      clips.push({ label, text, f, ms });
    }
    cards.push({ id: st.id, name, style: style + (cheerStyle ? '＋褒めは' + cheerStyle : ''), desc, clips });
    console.log('✓ ' + name + '（' + style + '）');
  }
  fs.writeFileSync(path.join(OUT, 'index.html'), page(cards));
  const bytes = fs.readdirSync(path.join(OUT, 'a')).reduce((a, f) => a + fs.statSync(path.join(OUT, 'a', f)).size, 0);
  console.log(cards.length + ' 候補 / ' + cards.length * SAMPLES.length + ' 音声 / ' + (bytes / 1024).toFixed(0) + 'KB → ' + OUT);
})().catch(e => { console.error(e); process.exit(1); });

function page(cards) {
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const data = JSON.stringify(cards);
  return `<!DOCTYPE html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>声の試聴（ひらがな探検）</title>
<meta name="claude:search" content="ひらがな学習アプリ用の音声候補を聞き比べる試聴ページ。VOICEVOXの女性キャラクター16種の声で、ひらがな・ことば・クイズの指示・褒め言葉を再生し、気に入った声に印をつけられる。カラフルなカード型の音声サンプル集。">
<style>
:root{color-scheme:light dark;--bg:light-dark(#EAF6FF,#10202E);--card:light-dark(#fff,#18314A);--ink:light-dark(#22303C,#EAF2F8);--sub:light-dark(#5C6B78,#A9BBCB);--sky:#2F8FEA;--coral:#FF6B5B;--sun:#FFC23C}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.6 "Hiragino Maru Gothic ProN","Zen Maru Gothic","BIZ UDPGothic",system-ui,sans-serif;overflow-x:clip}
header{background:var(--sky);color:#fff;padding:28px 20px 34px}
header div,main{max-width:1240px;margin:0 auto}
h1{font-size:clamp(32px,6vw,48px);line-height:1.1;margin:0 0 10px}
header p{margin:0;max-width:62ch;opacity:.95}
.tools{display:flex;flex-wrap:wrap;gap:10px;margin-top:18px}
button{font:inherit;cursor:pointer;border:0;border-radius:14px;min-height:44px}
button:focus-visible{outline:3px solid var(--sun);outline-offset:2px}
.tools button{background:#fff;color:#1d5fa0;padding:10px 16px;font-weight:700}
.tools select{font:inherit;font-size:16px;border-radius:14px;border:0;padding:10px 12px;min-height:44px}
main{padding:20px 16px 40px}
.pick{background:var(--sun);color:#3a2a00;border-radius:18px;padding:14px 18px;margin-bottom:18px;font-weight:700;display:none}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,330px),1fr));gap:16px}
.card{background:var(--card);border-radius:22px;padding:18px;box-shadow:0 6px 0 light-dark(#D3E3F2,#0B1824)}
.card.on{outline:4px solid var(--coral)}
.card h2{font-size:22px;margin:0;line-height:1.2}
.card .st{color:var(--sub);font-size:14px;margin:2px 0 4px}
.card .d{font-size:15px;margin:0 0 12px}
.clips{display:grid;gap:8px}
.clip{display:flex;align-items:center;gap:10px;width:100%;text-align:left;background:light-dark(#F1F7FD,#21405E);color:var(--ink);padding:8px 12px}
.clip b{flex:none;width:44px;height:44px;border-radius:50%;background:var(--sky);color:#fff;display:grid;place-items:center;font-size:18px}
.clip.play b{background:var(--coral)}
.clip span{display:block}.clip small{color:var(--sub);font-size:13px;display:block}
.row{display:flex;gap:8px;margin-top:12px}
.row button{flex:1;padding:10px;font-weight:700}
.all{background:light-dark(#E2F0FF,#26496B);color:light-dark(#1d5fa0,#CFE6FF)}
.choose{background:var(--coral);color:#fff}
.card.on .choose{background:#2DB37B}
footer{max-width:1240px;margin:0 auto;padding:0 16px 40px;color:var(--sub);font-size:13px}
@media(prefers-reduced-motion:reduce){*{transition:none!important}}
</style></head><body>
<header><div><h1>声の試聴</h1><p>ひらがな探検で使う声の候補です。同じ文を16種類の声で聞き比べて、気に入った声に「これにする」を押してください（複数選べます）。褒め言葉は元気で感情豊かな話し方で作っています。</p>
<div class="tools"><select id="phrase" aria-label="聞き比べる文"></select><button id="cmp">▶ 全員で聞き比べ</button><button id="stop">■ 止める</button></div></div></header>
<main><div class="pick" id="pick"></div><div class="grid" id="grid"></div></main>
<footer>音声：VOICEVOX（各キャラクターの利用規約に従って使用します。採用した声のクレジットをアプリ内に表示します）。この試聴ページの音声は試聴用です。</footer>
<script>
{
const cards=${data};
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const grid=document.getElementById('grid'),pick=document.getElementById('pick'),sel=document.getElementById('phrase');
let chosen=[];try{chosen=JSON.parse(localStorage.getItem('voice-pick')||'[]')}catch(e){}
const audio=new Audio();let queue=[],playing=null;
function stop(){queue=[];audio.pause();mark(null)}
function mark(btn){document.querySelectorAll('.clip.play').forEach(b=>b.classList.remove('play'));if(btn)btn.classList.add('play')}
function next(){const it=queue.shift();if(!it){mark(null);return}audio.src=it.f;mark(it.btn);audio.play().catch(()=>{});it.btn&&it.btn.scrollIntoView({block:'nearest',behavior:'smooth'})}
audio.onended=()=>setTimeout(next,350);
function play(list){stop();queue=list;next()}
grid.innerHTML=cards.map(c=>'<section class="card" data-id="'+c.id+'"><h2>'+esc(c.name)+'</h2><p class="st">'+esc(c.style)+'（ID '+c.id+'）</p><p class="d">'+esc(c.desc)+'</p><div class="clips">'+c.clips.map((k,i)=>'<button class="clip" data-c="'+c.id+'" data-i="'+i+'"><b>▶</b><span>'+esc(k.text)+'<small>'+esc(k.label)+'・'+(k.ms/1000).toFixed(1)+'秒</small></span></button>').join('')+'</div><div class="row"><button class="all" data-all="'+c.id+'">続けて聞く</button><button class="choose" data-pick="'+c.id+'">これにする</button></div></section>').join('');
sel.innerHTML=cards[0].clips.map((k,i)=>'<option value="'+i+'">'+esc(k.label)+'：'+esc(k.text)+'</option>').join('');
const btnOf=(id,i)=>grid.querySelector('.clip[data-c="'+id+'"][data-i="'+i+'"]');
function showPick(){document.querySelectorAll('.card').forEach(el=>el.classList.toggle('on',chosen.includes(+el.dataset.id)));const names=cards.filter(c=>chosen.includes(c.id)).map(c=>c.name+'（'+c.style+'）');pick.style.display=names.length?'block':'none';pick.textContent='選んだ声：'+names.join('、')+' — この名前をClaudeに伝えてください';try{localStorage.setItem('voice-pick',JSON.stringify(chosen))}catch(e){}}
grid.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;
 if(b.dataset.c){const c=cards.find(x=>x.id==b.dataset.c);play([{f:c.clips[b.dataset.i].f,btn:b}])}
 else if(b.dataset.all){const c=cards.find(x=>x.id==b.dataset.all);play(c.clips.map((k,i)=>({f:k.f,btn:btnOf(c.id,i)})))}
 else if(b.dataset.pick){const id=+b.dataset.pick;chosen=chosen.includes(id)?chosen.filter(x=>x!==id):[...chosen,id];showPick()}});
document.getElementById('cmp').onclick=()=>{const i=+sel.value;play(cards.map(c=>({f:c.clips[i].f,btn:btnOf(c.id,i)})))};
document.getElementById('stop').onclick=stop;
showPick();
}
</script></body></html>`;
}
