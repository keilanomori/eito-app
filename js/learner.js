/* 個別最適化エンジン（生成AIは使わない、純粋なアルゴリズム）
 * - 文字ごとの記録・習熟度判定（未学習 / 練習中 / 苦手 / 習得済み）
 * - 間隔反復（Leitner箱）: 正解した時点で復習期限が来ていれば箱が上がる
 * - 出題選択: 苦手・期限切れを優先しつつ、得意な文字を必ず混ぜる
 */
(function (root) {
  'use strict';

  const MIN = 60 * 1000, DAY = 24 * 60 * MIN;
  // 箱ごとの次回復習までの間隔
  const INTERVALS = [0, 1 * MIN, 10 * MIN, 1 * DAY, 3 * DAY, 7 * DAY, 14 * DAY, 30 * DAY];
  const MASTER_BOX = 4; // 1日以上空けた復習に正解して到達

  const LEVELS = {
    new: { label: '未学習', short: 'みがくしゅう' },
    learning: { label: '練習中', short: 'れんしゅう' },
    weak: { label: '苦手', short: 'にがて' },
    mastered: { label: '習得済み', short: 'おぼえた' },
  };

  function blank() {
    return { seen: 0, first: 0, wrong: 0, hints: 0, streak: 0, best: 0, box: 0, due: 0, last: 0, firstAt: 0, timeAvg: 0, timeLast: 0, recent: [], views: 0 };
  }

  function norm(st) {
    const b = blank();
    if (!st || typeof st !== 'object') return b;
    for (const k of Object.keys(b)) {
      if (k === 'recent') continue;
      const v = Number(st[k]);
      b[k] = Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0;
    }
    b.box = Math.min(b.box, INTERVALS.length - 1);
    b.recent = Array.isArray(st.recent) ? st.recent.slice(-8).map(x => (x ? 1 : 0)) : [];
    return b;
  }

  /** 1問の「最初の回答」を記録する。outcome: 'ok' | 'wrong' | 'hint' */
  function record(st, outcome, ms, now) {
    st = norm(st);
    const ok = outcome === 'ok';
    st.seen++;
    st.last = now;
    if (!st.firstAt) st.firstAt = now;
    if (ms > 0 && ms < 60000) {
      st.timeLast = Math.round(ms);
      st.timeAvg = st.timeAvg ? Math.round(st.timeAvg * 0.7 + ms * 0.3) : Math.round(ms);
    }
    st.recent.push(ok ? 1 : 0);
    if (st.recent.length > 8) st.recent.shift();
    if (ok) {
      st.first++;
      st.streak++;
      st.best = Math.max(st.best, st.streak);
      if (now >= st.due) st.box = Math.min(st.box + 1, INTERVALS.length - 1);
      st.due = now + INTERVALS[st.box];
    } else {
      if (outcome === 'hint') st.hints++; else st.wrong++;
      st.streak = 0;
      st.box = Math.max(0, st.box - 2);
      st.due = now;
    }
    return st;
  }

  function recentAcc(st) {
    const r = (st && st.recent) || [];
    return r.length ? r.reduce((a, b) => a + b, 0) / r.length : 0;
  }
  function accuracy(st) { return st && st.seen ? st.first / st.seen : 0; }

  function level(st) {
    if (!st || !st.seen) return 'new';
    const r = st.recent || [];
    const ra = recentAcc(st);
    if (st.box >= MASTER_BOX && ra >= 0.75 && st.streak >= 2) return 'mastered';
    const last3wrong = r.slice(-3).filter(x => !x).length;
    if (st.seen >= 2 && (ra < 0.5 || last3wrong >= 2)) return 'weak';
    return 'learning';
  }

  function isEasy(st) {
    const lv = level(st);
    if (lv === 'mastered') return true;
    const r = (st && st.recent) || [];
    return lv === 'learning' && r.length >= 2 && r[r.length - 1] === 1 && recentAcc(st) >= 0.67;
  }

  /** 苦手度（ランキング用、高いほど苦手） */
  function weakScore(st) {
    if (!st || !st.seen) return -1;
    return (1 - recentAcc(st)) * 2 + (1 - accuracy(st)) + Math.min(st.wrong + st.hints, 10) * 0.08 + (st.timeAvg > 6000 ? 0.2 : 0);
  }

  /**
   * 次の問題を選ぶ
   * opts: { pool:[id], stats:{id:st}, now, session:{log:[{id,ok,easy}], retry:[{id,at}]}, rand }
   * 戻り値: { id, reason }
   */
  function pickNext(opts) {
    const { pool, stats, now } = opts;
    const rand = opts.rand || Math.random;
    const session = opts.session || { log: [], retry: [] };
    const log = session.log || [];
    if (!pool.length) return null;
    const lastId = log.length ? log[log.length - 1].id : null;
    const recentIds = log.slice(-3).map(x => x.id);
    const idx = log.length;

    // 1) 間違えた文字は 2〜3 問あとにもう一度（直前と同じにはしない）
    const retry = (session.retry || []).find(r => r.at <= idx && r.id !== lastId && pool.includes(r.id));
    if (retry) {
      session.retry = session.retry.filter(r => r !== retry);
      return { id: retry.id, reason: 'retry' };
    }

    // 2) 成功体験の維持：直前に失敗した／得意でない問題が3問続いたら、得意な文字を出す（4問に1問以上は得意）
    const last = log[log.length - 1], last3 = log.slice(-3);
    const needEasy = (last && !last.ok) || (last3.length === 3 && last3.every(x => !x.easy));

    const learningCount = pool.filter(id => ['learning', 'weak'].includes(level(stats[id]))).length;
    let cands = pool.map(id => {
      const st = stats[id];
      const lv = level(st);
      let w = { weak: 8, learning: 4, new: 3, mastered: 1.2 }[lv];
      if (st && st.seen && now >= st.due) {
        const overdue = Math.min(3, 1 + (now - st.due) / DAY);
        w += (lv === 'mastered' ? 1.5 : 2) * overdue;
      }
      // 新しい文字は、練習中の文字が多いときは控えめに
      if (lv === 'new' && learningCount >= 8) w *= 0.35;
      if (id === lastId) w = 0;
      else if (recentIds.includes(id)) w *= 0.25;
      return { id, w, easy: isEasy(st), lv };
    });
    if (pool.length === 1) cands[0].w = 1;

    if (needEasy) {
      const easy = cands.filter(c => c.easy && c.w > 0);
      if (easy.length) cands = easy;
      else {
        // 得意な文字がまだ無いときは、苦手以外を優先
        const notWeak = cands.filter(c => c.lv !== 'weak' && c.w > 0);
        if (notWeak.length) cands = notWeak;
      }
    }
    const total = cands.reduce((a, c) => a + c.w, 0);
    if (total <= 0) return { id: cands[Math.floor(rand() * cands.length)].id, reason: 'fallback' };
    let r = rand() * total;
    for (const c of cands) {
      r -= c.w;
      if (r <= 0) return { id: c.id, reason: needEasy ? 'easy' : c.lv };
    }
    return { id: cands[cands.length - 1].id, reason: 'last' };
  }

  /** 間違えたときに再出題を予約 */
  function scheduleRetry(session, id) {
    session.retry = session.retry || [];
    if (!session.retry.some(r => r.id === id)) session.retry.push({ id, at: session.log.length + 2 });
  }

  /** 習熟度とセッションの調子から選択肢の数を決める */
  function choiceCount(setting, lv, log) {
    if (setting !== 'auto') return Math.max(2, Math.min(4, Number(setting) || 3));
    let n = { new: 2, weak: 2, learning: 3, mastered: 4 }[lv] || 3;
    const recent = (log || []).slice(-6);
    if (recent.length >= 4) {
      const acc = recent.filter(x => x.ok).length / recent.length;
      if (acc < 0.5) n--;
      else if (acc >= 0.84) n++;
    }
    return Math.max(2, Math.min(4, n));
  }

  function shuffle(a, rand) {
    rand = rand || Math.random;
    a = a.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  /**
   * 選択肢を作る
   * opts: { target, n, pool, all, similar:{id:[id]}, sameSound:[[a,b]], useSimilar, rand, prevOrder }
   */
  function makeChoices(opts) {
    const { target, n, all } = opts;
    const rand = opts.rand || Math.random;
    const pool = opts.pool || all;
    const similar = (opts.similar && opts.similar[target]) || [];
    const banned = new Set([target]);
    (opts.sameSound || []).forEach(g => { if (g.includes(target)) g.forEach(x => banned.add(x)); });
    const picked = [];
    const add = list => {
      for (const id of list) {
        if (picked.length >= n - 1) return;
        if (banned.has(id) || picked.includes(id)) continue;
        // 同じ音同士を同時に並べない
        if ((opts.sameSound || []).some(g => g.includes(id) && g.some(x => x !== id && picked.includes(x)))) continue;
        picked.push(id);
      }
    };
    if (opts.useSimilar) add(shuffle(similar, rand));
    else {
      // 易しくする: 似ている文字を避ける
      const notSimilar = id => !similar.includes(id);
      add(shuffle(pool.filter(notSimilar), rand));
      add(shuffle(all.filter(notSimilar), rand));
    }
    add(shuffle(pool, rand));
    add(shuffle(all, rand));
    let choices = shuffle([target, ...picked], rand);
    // 前回と同じ位置に正解が来すぎないよう一度だけ振り直す
    if (opts.prevIndex != null && choices.length > 1 && choices.indexOf(target) === opts.prevIndex && rand() < 0.6) {
      choices = shuffle(choices, rand);
    }
    return choices;
  }

  /** そっくり練習用のペアを選ぶ（どちらかが苦手なペアを優先） */
  function pickSimilarPair(pairs, stats, pool, lastPair, rand) {
    rand = rand || Math.random;
    const ok = pairs.filter(p => p.every(id => pool.includes(id)));
    const list = ok.length ? ok : pairs;
    const ws = list.map(p => {
      let w = 1 + p.reduce((a, id) => a + Math.max(0, weakScore(stats[id])), 0);
      if (lastPair && p[0] === lastPair[0] && p[1] === lastPair[1]) w *= 0.1;
      return w;
    });
    let r = rand() * ws.reduce((a, b) => a + b, 0);
    for (let i = 0; i < list.length; i++) { r -= ws[i]; if (r <= 0) return list[i]; }
    return list[list.length - 1];
  }

  function nextDueText(st, now) {
    if (!st || !st.seen) return '—';
    const d = st.due - now;
    if (d <= 0) return '復習どき';
    if (d < 60 * MIN) return Math.ceil(d / MIN) + '分後';
    if (d < DAY) return Math.ceil(d / (60 * MIN)) + '時間後';
    return Math.ceil(d / DAY) + '日後';
  }

  const api = { INTERVALS, MASTER_BOX, LEVELS, blank, norm, record, level, isEasy, recentAcc, accuracy, weakScore, pickNext, scheduleRetry, choiceCount, makeChoices, pickSimilarPair, shuffle, nextDueText, MIN, DAY };
  root.EITO = root.EITO || {};
  root.EITO.learner = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
