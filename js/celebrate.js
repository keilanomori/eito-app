/* 正解演出：紙吹雪・星・光・虹・キャラクタージャンプ・トロフィー・なかま解放
 * 強さ(0〜3)と長さ(倍率)は保護者設定で調整。Canvas 1枚で描画し、iPadでも軽く動かす。
 */
(function (root) {
  'use strict';
  const C = {};
  let settings = () => ({ effects: 2, effectLength: 1 });
  let layer, canvas, g, W = 0, H = 0, dpr = 1, parts = [], raf = 0;
  const COLORS = ['#FF5E78', '#FFB830', '#FFE14D', '#3DDC97', '#3FA7FF', '#9B6BFF', '#FF8FCB', '#36E0E0'];
  const reduced = () => root.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  C.init = function (getSettings) {
    settings = getSettings;
    layer = document.createElement('div');
    layer.className = 'fx-layer';
    canvas = document.createElement('canvas');
    canvas.className = 'fx-canvas';
    layer.appendChild(canvas);
    document.body.appendChild(layer);
    g = canvas.getContext('2d');
    resize();
    root.addEventListener('resize', resize);
  };

  function resize() {
    dpr = Math.min(2, root.devicePixelRatio || 1);
    W = root.innerWidth; H = root.innerHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
  }

  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const strength = () => (reduced() ? Math.min(1, settings().effects) : settings().effects);
  const len = () => settings().effectLength || 1;

  // ===== パーティクル =====
  function confetti(x, y, n, spread) {
    for (let i = 0; i < n; i++) {
      const a = rnd(-Math.PI, 0) + rnd(-0.3, 0.3), sp = rnd(6, 15) * spread;
      parts.push({ t: 'c', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - rnd(2, 5), w: rnd(7, 13), h: rnd(10, 18), rot: rnd(0, 6), vr: rnd(-0.25, 0.25), flip: rnd(0, 6), vf: rnd(0.1, 0.3), color: pick(COLORS), life: 1, decay: rnd(0.004, 0.008) / len() });
    }
  }
  function stars(x, y, n, speed) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rnd(-0.2, 0.2), sp = rnd(5, 13) * speed;
      parts.push({ t: 's', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: rnd(9, 20), rot: rnd(0, 6), vr: rnd(-0.12, 0.12), color: pick(['#FFD93D', '#FFC300', '#FFE873', '#FFFFFF', '#FFB830']), life: 1, decay: rnd(0.010, 0.016) / len(), drag: 0.955 });
    }
  }
  function sparkles(x, y, n, radius) {
    for (let i = 0; i < n; i++) {
      const a = rnd(0, Math.PI * 2), d = rnd(0, radius);
      parts.push({ t: 'k', x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, vx: rnd(-0.5, 0.5), vy: rnd(-1.2, 0), r: rnd(2, 5), life: 1, decay: rnd(0.012, 0.025) / len(), ph: rnd(0, 6) });
    }
  }
  function starRain(n) {
    for (let i = 0; i < n; i++) {
      parts.push({ t: 's', x: rnd(0, W), y: rnd(-H * 0.6, -20), vx: rnd(-1, 1), vy: rnd(3, 7), r: rnd(10, 24), rot: rnd(0, 6), vr: rnd(-0.1, 0.1), color: pick(['#FFD93D', '#FFC300', '#FFFFFF', '#FF8FCB', '#7FD8FF']), life: 1, decay: 0.004 / len(), drag: 1, fall: true });
    }
  }
  function confettiRain(n) {
    for (let i = 0; i < n; i++) {
      parts.push({ t: 'c', x: rnd(0, W), y: rnd(-H * 0.5, -10), vx: rnd(-1.5, 1.5), vy: rnd(1, 4), w: rnd(7, 13), h: rnd(10, 18), rot: rnd(0, 6), vr: rnd(-0.2, 0.2), flip: rnd(0, 6), vf: rnd(0.1, 0.3), color: pick(COLORS), life: 1, decay: 0.0035 / len() });
    }
  }
  function firework(x, y) {
    const col = pick(COLORS);
    for (let i = 0; i < 46; i++) {
      const a = (i / 46) * Math.PI * 2, sp = rnd(4, 8);
      parts.push({ t: 'f', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: rnd(2.5, 4), color: Math.random() < 0.3 ? '#fff' : col, life: 1, decay: rnd(0.014, 0.022) / len(), drag: 0.95 });
    }
  }

  function starPath(r) {
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const rr = i % 2 ? r * 0.45 : r, a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    g.closePath();
  }

  function tick() {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    parts = parts.filter(p => p.life > 0 && p.y < H + 60);
    for (const p of parts) {
      p.life -= p.decay;
      const a = Math.max(0, Math.min(1, p.life * 2.2));
      g.globalAlpha = a;
      if (p.t === 'c') {
        p.vx *= 0.985; p.vy = p.vy * 0.985 + 0.22; p.x += p.vx + Math.sin(p.flip) * 0.6; p.y += p.vy; p.rot += p.vr; p.flip += p.vf;
        g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.scale(Math.cos(p.flip), 1);
        g.fillStyle = p.color; g.beginPath();
        if (g.roundRect) g.roundRect(-p.w / 2, -p.h / 2, p.w, p.h, 3); else g.rect(-p.w / 2, -p.h / 2, p.w, p.h);
        g.fill(); g.restore();
      } else if (p.t === 's') {
        if (p.fall) { p.y += p.vy; p.x += p.vx + Math.sin(p.y / 40); } else { p.vx *= p.drag; p.vy = p.vy * p.drag + 0.08; p.x += p.vx; p.y += p.vy; }
        p.rot += p.vr;
        g.save(); g.translate(p.x, p.y); g.rotate(p.rot);
        g.shadowColor = '#FFE873'; g.shadowBlur = 12;
        g.fillStyle = p.color; starPath(p.r); g.fill();
        g.shadowBlur = 0; g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,.7)'; g.stroke();
        g.restore();
      } else if (p.t === 'k') {
        p.x += p.vx; p.y += p.vy; p.ph += 0.3;
        const r = p.r * (0.6 + 0.4 * Math.sin(p.ph));
        g.fillStyle = '#fff'; g.save(); g.translate(p.x, p.y); g.rotate(Math.PI / 4);
        g.fillRect(-r * 2, -r / 4, r * 4, r / 2); g.fillRect(-r / 4, -r * 2, r / 2, r * 4); g.restore();
      } else if (p.t === 'f') {
        p.vx *= p.drag; p.vy = p.vy * p.drag + 0.06; p.x += p.vx; p.y += p.vy;
        g.fillStyle = p.color; g.beginPath(); g.arc(p.x, p.y, p.r, 0, Math.PI * 2); g.fill();
      }
    }
    g.globalAlpha = 1;
    raf = parts.length ? requestAnimationFrame(tick) : 0;
    if (!parts.length) g.clearRect(0, 0, W, H);
  }
  function run() { if (!raf) raf = requestAnimationFrame(tick); }

  // ===== DOM 演出 =====
  function el(cls, html) { const e = document.createElement('div'); e.className = cls; if (html) e.innerHTML = html; layer.appendChild(e); return e; }
  function later(fn, ms) { setTimeout(fn, ms * len()); }
  function remove(e, ms) { later(() => e.remove(), ms); }

  function flash(x, y, big) {
    const f = el('fx-flash');
    f.style.setProperty('--x', x + 'px'); f.style.setProperty('--y', y + 'px');
    if (big) f.classList.add('big');
    remove(f, 900);
  }
  function rays() { const r = el('fx-rays'); remove(r, 2200); }
  function rainbow() {
    const cols = ['#FF5E78', '#FFA43A', '#FFE14D', '#3DDC97', '#3FA7FF', '#9B6BFF'];
    const arcs = cols.map((c, i) => '<path d="M' + (20 + i * 14) + ' 220 A' + (180 - i * 14) + ' ' + (180 - i * 14) + ' 0 0 1 ' + (380 - i * 14) + ' 220" stroke="' + c + '" style="animation-delay:' + i * 0.06 + 's"/>').join('');
    const r = el('fx-rainbow', '<svg viewBox="0 0 400 230">' + arcs + '<g class="cloud l"><circle cx="40" cy="214" r="22"/><circle cx="66" cy="220" r="18"/><circle cx="18" cy="222" r="14"/></g><g class="cloud r"><circle cx="360" cy="214" r="22"/><circle cx="334" cy="220" r="18"/><circle cx="382" cy="222" r="14"/></g></svg>');
    remove(r, 2600);
  }
  function jumper(big) {
    const m = el('fx-mascot' + (big ? ' big' : ''), root.EITO.mascot('happy'));
    remove(m, big ? 2300 : 1700);
  }
  function banner(text, sub, tier) {
    const chars = [...text].map((c, i) => '<span style="animation-delay:' + i * 0.05 + 's">' + c + '</span>').join('');
    const b = el('fx-banner tier' + tier, '<div class="t">' + chars + '</div>' + (sub ? '<div class="s">' + sub + '</div>' : ''));
    remove(b, tier >= 3 ? 2300 : 1600);
  }
  function trophyPop() {
    const t = el('fx-trophy', '<div class="shine"></div><div class="cup">🏆</div>');
    remove(t, 2600);
  }

  /** 星がスター数表示へ飛んでいく */
  C.flyStar = function (fromEl, toEl, n) {
    if (!fromEl || !toEl || strength() === 0) return;
    const a = fromEl.getBoundingClientRect(), b = toEl.getBoundingClientRect();
    for (let i = 0; i < Math.min(n || 1, 4); i++) {
      const s = el('fx-flystar', '⭐');
      const x0 = a.left + a.width / 2, y0 = a.top + a.height / 2, x1 = b.left + b.width / 2, y1 = b.top + b.height / 2;
      s.style.left = x0 + 'px'; s.style.top = y0 + 'px';
      const anim = s.animate([
        { transform: 'translate(-50%,-50%) scale(.6)', opacity: 0 },
        { transform: 'translate(calc(-50% + ' + (x1 - x0) * 0.3 + 'px), calc(-50% + ' + ((y1 - y0) * 0.2 - 120) + 'px)) scale(1.6)', opacity: 1, offset: 0.35 },
        { transform: 'translate(calc(-50% + ' + (x1 - x0) + 'px), calc(-50% + ' + (y1 - y0) + 'px)) scale(.7)', opacity: 1 },
      ], { duration: 900, delay: 350 + i * 140, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'both' });
      anim.onfinish = () => { s.remove(); toEl.classList.remove('bump'); void toEl.offsetWidth; toEl.classList.add('bump'); };
    }
  };

  /** 正解演出。tier: 1=通常 2=3連続 3=5連続 4=10連続 */
  C.correct = function (x, y, tier, text, sub) {
    const s = strength();
    if (s === 0) return;
    const k = [0, 0.45, 1, 1.6][s];
    confetti(x, y, Math.round((40 + tier * 25) * k), 1);
    stars(x, y, Math.round((14 + tier * 6) * k), 1);
    sparkles(x, y, Math.round(20 * k), 120);
    if (s >= 2) flash(x, y, tier >= 3);
    jumper(tier >= 3 || s === 3);
    banner(text, sub, tier);
    if (tier >= 2 && s >= 1) rainbow();
    if (tier >= 3) { rays(); starRain(Math.round(40 * k)); confettiRain(Math.round(60 * k)); }
    if (tier >= 4) {
      trophyPop();
      for (let i = 0; i < 6; i++) later(() => { firework(rnd(W * 0.15, W * 0.85), rnd(H * 0.12, H * 0.5)); run(); }, 250 + i * 320);
    }
    run();
  };

  /** 次の問題へ進むとき：文字バナー・キャラクター・虹などをすぐ消す（紙吹雪は背景で自然に消える） */
  C.clearOverlays = function () {
    if (!layer) return;
    layer.querySelectorAll('.fx-banner,.fx-mascot,.fx-rainbow,.fx-rays,.fx-trophy,.fx-flash').forEach(e => {
      e.style.transition = 'opacity .18s'; e.style.opacity = '0'; e.style.animation = 'none';
      setTimeout(() => e.remove(), 200);
    });
    // 残りのパーティクルは早めに消す
    parts.forEach(p => { p.decay = Math.max(p.decay, 0.03); });
  };

  /** 弱めの正解（2回目以降で正解できたとき） */
  C.gentle = function (x, y) {
    if (strength() === 0) return;
    sparkles(x, y, 24, 90); stars(x, y, 8, 0.6); run();
  };

  // ===== 解放・トロフィーのモーダル（タップで閉じる） =====
  const queue = [];
  let showing = false;
  C.reveal = function (opts) {
    return new Promise(res => { queue.push({ opts, res }); next(); });
  };
  C.busy = () => showing || queue.length > 0;
  function next() {
    if (showing || !queue.length) return;
    showing = true;
    const { opts, res } = queue.shift();
    const s = strength();
    const m = document.createElement('div');
    m.className = 'reveal' + (s === 0 ? ' calm' : '');
    m.innerHTML = '<div class="reveal-rays"></div><div class="reveal-card"><div class="reveal-kicker">' + opts.kicker + '</div><div class="reveal-art">' + opts.icon + '</div><div class="reveal-name">' + opts.name + '</div><div class="reveal-tap">👆</div></div>';
    document.body.appendChild(m);
    let canClose = false, closed = false;
    const close = () => {
      if (!canClose || closed) return;
      closed = true;
      m.classList.add('out');
      setTimeout(() => { m.remove(); showing = false; res(); next(); }, 350);
    };
    setTimeout(() => {
      m.classList.add('open');
      if (s > 0) {
        const r = m.querySelector('.reveal-art').getBoundingClientRect();
        confetti(r.left + r.width / 2, r.top + r.height / 2, 90, 1.1);
        stars(r.left + r.width / 2, r.top + r.height / 2, 26, 1.2);
        run();
      }
      if (opts.onOpen) opts.onOpen();
    }, s === 0 ? 50 : 1100);
    setTimeout(() => { canClose = true; }, s === 0 ? 600 : 1900);
    setTimeout(() => { canClose = true; close(); }, 5200 * len());
    m.addEventListener('pointerup', close);
  }

  root.EITO = root.EITO || {};
  root.EITO.fx = C;
})(window);
