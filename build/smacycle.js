/* SMA Movement, conditions 5 and 6 (owner 31 Dec 2026, BTC only): the full wave of the 20-day SMA line.
   "20 day SMA at bottom: how many days to pass the 50, then the 100, then the 200, and at what % pump does it pull back; then from the top of all, the same on the
   way down ... full wave time frame, creating golden crosses one after another and reaching the top, then death crosses one after another."
   - The line is the 20D SMA itself, not price. An up wave (condition 5) starts at the bottom: the 20D is under the 50D, 100D and 200D, and it is the lowest 20D value
     until the 20D is above all three. A down wave (condition 6) is the mirror. The two always alternate, so together they make the full wave.
   - Each cross is the first closed day the 20D is past that SMA after the bottom (top). The order can differ: the 200D is sometimes crossed before the 100D.
   - Pullback: from the close on the 200D cross day, the first 10% fall from the highest close since (condition 6: the first 10% rise from the lowest close). Also at 20%.
     run = the highest (lowest) close from the 200D cross until the 20D is past all three SMAs the other way.
   - A bottom or top is only certain afterwards: turns = how often a turn as old as today's was the real one.
   - Closed daily candles from Market-Data, from 19 Jan 2015: Coinbase BTCUSD from TradingView to 30 Dec 2026 (tv/COINBASE_BTCUSD_1D, then tv/COINBASE_BTC-USD_1D),
     then binance/BTCUSDT_1D for every newer day (owner 31 Dec 2026: "future updated should come from github market data").
   - Dates (pred): the last year's daily moves replayed forward, as in build/smapredict.js, through this same state machine; proof = the same on past days. */
'use strict';
const fs = require('fs');
const path = require('path');
const PR = require('./smapredict');
const DAY = 86400, COINS = ['BTC'], SERIES = ['tv/COINBASE_BTCUSD/1D', 'tv/COINBASE_BTC-USD/1D', 'binance/BTCUSDT/1D'], START = Date.UTC(2015, 0, 19) / 1000 / DAY, L3 = [50, 100, 200], PULL = 0.1, PULL2 = 0.2;
const PATHS = 3000, PROOF_PATHS = 200, HORIZON = 1500, PROOF_H = 700, BLOCK = 10, STEP = 10, MIN = 3, NEW = 7;
const quant = (v, p) => { const s = v.slice().sort((a, b) => a - b), i = (s.length - 1) * p, j = Math.floor(i); return s[j] + (s[Math.min(j + 1, s.length - 1)] - s[j]) * (i - j); };
const med = v => quant(v, 0.5), r1 = x => Math.round(x * 10) / 10, day = x => Math.round(x);
const at = (v, p) => v[Math.min(v.length - 1, Math.floor(v.length * p))]; // v sorted, Infinity = not within the horizon
const rng = seed => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/* Closed days (the first file that has a day wins) as { k, c }, without gaps. */
function closes(md, now) {
  const k = [], c = [];
  for (const id of SERIES) for (const line of fs.readFileSync(path.join(md, 'data', id.replace(/\/(\w+)$/, '_$1.csv')), 'utf8').split('\n').slice(1)) {
    const p = line.split(',').map(Number), d = Math.floor(p[0] / DAY);
    if (p.length < 5 || !p.slice(0, 5).every(Number.isFinite) || d < START || (d + 1) * DAY > now || d <= k[k.length - 1]) continue;
    if (k.length && d !== k[k.length - 1] + 1) throw new Error('BTC daily: missing day after ' + new Date(k[k.length - 1] * DAY * 1000).toISOString().slice(0, 10));
    k.push(d); c.push(p[4]);
  }
  return { k, c };
}

/* The wave state. dir -1 = the 20D has been under all three and is on its way up (condition 5), 1 = the mirror (condition 6). */
const fresh = (dir, i, v) => ({ dir, start: i, ext: i, v, x50: -1, x100: -1, x200: -1 });
/* One more day: v20 and the three SMAs. Returns the finished wave when the 20D is past all three, and starts the next one. */
function step(s, i, v20, v50, v100, v200) {
  const up = v20 > v50 && v20 > v100 && v20 > v200, dn = v20 <= v50 && v20 <= v100 && v20 <= v200;
  if (!s.w) { if (up || dn) s.w = fresh(up ? 1 : -1, i, v20); return null; }
  const w = s.w, d = w.dir;
  if (d < 0 ? v20 < w.v : v20 > w.v) { w.ext = i; w.v = v20; w.x50 = w.x100 = w.x200 = -1; }
  const past = a => d < 0 ? v20 > a : v20 < a;
  if (w.x50 < 0 && past(v50)) w.x50 = i;
  if (w.x100 < 0 && past(v100)) w.x100 = i;
  if (w.x200 < 0 && past(v200)) w.x200 = i;
  if (d < 0 ? up : dn) { w.end = i; s.w = fresh(-d, i, v20); return w; }
  return null;
}
/* All finished waves and the state after the last day. */
function waves(c) {
  const P = [0]; for (const v of c) P.push(P[P.length - 1] + v);
  const s = { w: null }, out = [], m = (i, n) => (P[i + 1] - P[i + 1 - n]) / n;
  for (let i = 199; i < c.length; i++) { const w = step(s, i, m(i, 20), m(i, 50), m(i, 100), m(i, 200)); if (w) out.push(w); }
  return { done: out, live: s.w, P, m };
}
/* From day x the furthest close in the wave's direction before price turned back by `size`; end = null while that has not happened. */
function pull(c, x, dir, size) {
  let e = x;
  for (let j = x + 1; j < c.length; j++) {
    if (dir < 0 ? c[j] > c[e] : c[j] < c[e]) e = j;
    else if (dir < 0 ? c[j] <= c[e] * (1 - size) : c[j] >= c[e] * (1 + size)) return { days: e - x, pct: r1((c[e] / c[x] - 1) * 100), end: j, e };
  }
  return { days: e - x, pct: r1((c[e] / c[x] - 1) * 100), end: null, e };
}

/* Buying and selling the wave (owner 31 Dec 2026: "an idea of buying time frame as well selling"), as it could really have been traded: buy at the close of the
   day the 20D passes the `buy` SMA after a bottom, sell at the close of the day it falls under the `sell` SMA after a top, or as soon as the 20D makes a new low
   (the bottom was not real). 0.1% cost a side. Returns the trades from day `from`, the growth of 1, the deepest fall and the share of days in BTC. */
function trade(c, buy, sell, from) {
  const { m } = waves(c), s = { w: null }, rs = [];
  let eq = 1, px = 0, top = 1, dd = 0, held = 0;
  for (let i = 199; i < c.length; i++) {
    const b = s.w && { ...s.w }; step(s, i, m(i, 20), m(i, 50), m(i, 100), m(i, 200));
    if (i < from) continue;
    if (px) held++;
    const now = eq * (px ? c[i] / px : 1); top = Math.max(top, now); dd = Math.min(dd, now / top - 1);
    if (!b) continue;
    // the wave this day belongs to: `b` updated by hand, because step() has already moved on when a wave ends today
    const reset = b.dir < 0 && m(i, 20) < b.v, hit = (n, dir) => b.dir === dir && (dir < 0 ? m(i, 20) > m(i, n) : m(i, 20) < m(i, n)) && (b['x' + n] < 0 || (dir < 0 ? m(i, 20) < b.v : m(i, 20) > b.v));
    if (px && (hit(sell, 1) || reset)) { const g = c[i] * 0.999 / px; eq *= g; rs.push(g - 1); px = 0; }
    else if (!px && hit(buy, -1)) px = c[i] * 1.001;
  }
  if (px) eq *= c[c.length - 1] / px;
  return { buy, sell, n: rs.length, win: rs.filter(x => x > 0).length, med: rs.length ? r1(med(rs) * 100) : null, x: r1(eq), dd: Math.round(dd * 100), held: Math.round(held / (c.length - from) * 100) };
}
function hold(c, from) { let top = 0, dd = 0; for (let i = from; i < c.length; i++) { top = Math.max(top, c[i]); dd = Math.min(dd, c[i] / top - 1); } return { x: r1(c[c.length - 1] / c[from]), dd: Math.round(dd * 100) }; }

/* Replays past moves from day `last` through the state machine: for the wave under way and the whole next one, the days (from `last`) to the bottom / top,
   each cross and the 10% turn. st: the wave state on that day; tr: a 200D cross whose 10% turn is still open: { p0: close that day, e: extreme close since,
   ei: its index, dir, g: 0 for the wave under way, -1 for the one before it }. all = every path, held = only the paths where today's bottom / top was the real one. */
function simulate(c, P0, last, st, mv, paths, horizon, seed, legs, tr, block) {
  const L = last + 1, P = new Float64Array(L + horizon + 1), rand = rng(seed), len = Math.min(block || BLOCK, mv.length);
  for (let i = 0; i <= L; i++) P[i] = P0[i];
  const keys = ['ext', 'x50', 'x100', 'x200', 'turn'], make = () => Array.from({ length: legs }, () => Object.fromEntries([...keys, 'pct', 'px'].map(k => [k, []]))), all = make(), held = make(), prev = { turn: [], pct: [], px: [] };
  let kept = 0;
  for (let p = 0; p < paths; p++) {
    const s = { w: { ...st } }, got = [];
    let x = c[last], b = 0, tk = tr ? { ...tr } : null; const turned = {};
    for (let d = 1; d <= horizon; d++) {
      if ((d - 1) % len === 0) b = Math.floor(rand() * (mv.length - len + 1));
      x *= Math.exp(mv[b + (d - 1) % len]);
      const i = last + d; P[i + 1] = P[i] + x;
      const v = P[i + 1], cur = s.w, had = cur.x200, ex0 = cur.ext;
      const w = step(s, i, (v - P[i - 19]) / 20, (v - P[i - 49]) / 50, (v - P[i - 99]) / 100, (v - P[i - 199]) / 200);
      if (w) got.push(w);
      const g = w ? got.length - 1 : got.length; // the wave this day belongs to
      if (cur.ext !== ex0 && tk && tk.g === g) tk = null; // a new bottom / top cancels its crosses
      if (cur.x200 === i && had !== i) tk = { p0: x, e: x, ei: i, g, dir: cur.dir };
      if (tk && !tk.done) {
        if (tk.dir < 0 ? x > tk.e : x < tk.e) { tk.e = x; tk.ei = i; }
        else if (tk.dir < 0 ? x <= tk.e * (1 - PULL) : x >= tk.e * (1 + PULL)) { turned[tk.g] = { i: tk.ei, pct: (tk.e / tk.p0 - 1) * 100, px: tk.e }; tk.done = true; }
      }
      if (got.length >= legs && (!tk || tk.done)) break;
    }
    const hold = (got[0] || s.w).ext <= last; if (hold) kept++;
    if (turned[-1]) { prev.turn.push(turned[-1].i - last); prev.pct.push(turned[-1].pct); prev.px.push(turned[-1].px); }
    for (const res of hold ? [all, held] : [all]) for (let g = 0; g < legs; g++) {
      const w = got[g], R = res[g], t = turned[g];
      R.ext.push(w ? w.ext - last : Infinity);
      for (const q of ['x50', 'x100', 'x200']) R[q].push(w ? w[q] - last : Infinity);
      R.turn.push(w && t ? t.i - last : Infinity);
      if (w && t) { R.pct.push(t.pct); R.px.push(t.px); }
    }
  }
  for (const R of [...all, ...held, prev]) for (const q of Object.keys(R)) R[q].sort((a, b) => a - b);
  return { all, held, prev, kept: kept / paths };
}

const SIDE = { '-1': 'c5', 1: 'c6' };
function build(k, c) {
  const { done, live, m, P } = waves(c), last = c.length - 1, T = i => (k[0] + i) * DAY, D = d => Number.isFinite(d) ? T(last + d) : null;
  const cases = done.map((w, q) => {
    const a = pull(c, w.x200, w.dir, PULL), b = pull(c, w.x200, w.dir, PULL2), next = done[q + 1] || live, stop = next && next.end ? next.end : last;
    let e = w.x200; for (let j = w.x200; j <= stop; j++) if (w.dir < 0 ? c[j] > c[e] : c[j] < c[e]) e = j;
    return { dir: w.dir, i: w.ext, x: [w.x50, w.x100, w.x200], a, b, run: { days: e - w.x200, pct: r1((c[e] / c[w.x200] - 1) * 100), open: !(next && next.end) }, end: w.end };
  });
  const out = { t: T(last), price: c[last], from: T(199), sma: Object.fromEntries([20, 50, 100, 200].map(n => [n, m(last, n)])) };
  const stat = xs => ({ med: day(med(xs)), lo: Math.min(...xs), hi: Math.max(...xs) }), stat1 = xs => ({ med: r1(med(xs)), lo: Math.min(...xs), hi: Math.max(...xs) });
  for (const dir of [-1, 1]) {
    const xs = cases.filter(x => x.dir === dir), ys = f => xs.map(f), fin = xs.filter(x => x.a.end !== null), fin2 = xs.filter(x => x.b.end !== null), whole = xs.filter(x => !x.run.open), nxt = [], any = [];
    // bottom to top (condition 5) or top to bottom (6): the next wave's own bottom / top, once that wave is finished
    cases.forEach((x, q) => { if (x.dir === dir && cases[q + 1]) nxt.push(cases[q + 1].i - x.i); });
    for (let i = 199; i < last; i += 5) { const a = pull(c, i, dir, PULL); if (a.end !== null) any.push(a.pct); } // the same 10% rule from ordinary days, to compare
    out[SIDE[dir]] = { n: xs.length, any: r1(med(any)),
      from0: L3.map((_, j) => stat(ys(x => x.x[j] - x.i))),                                   // days from the bottom / top
      steps: [stat(ys(x => x.x[0] - x.i)), stat(ys(x => x.x[1] - x.x[0])), stat(ys(x => x.x[2] - x.x[1]))], // one cross to the next; below 0 = it came first
      pull: { n: fin.length, days: stat(fin.map(x => x.a.days)), pct: stat1(fin.map(x => x.a.pct)) },
      pull2: { n: fin2.length, days: stat(fin2.map(x => x.b.days)), pct: stat1(fin2.map(x => x.b.pct)) },
      run: { n: whole.length, days: stat(whole.map(x => x.run.days)), pct: stat1(whole.map(x => x.run.pct)) },
      wave: { n: nxt.length, ...stat(nxt) },
      list: cases.map((x, q) => ({ x, q })).filter(o => o.x.dir === dir).map(({ x, q }) => ({ t: T(x.i), px: c[x.i], x: x.x.map(T), xpx: c[x.x[2]], a: [x.a.days, x.a.pct, x.a.end === null ? null : T(x.a.end)], b: [x.b.days, x.b.pct, x.b.end === null ? null : T(x.b.end)],
        run: [x.run.days, x.run.pct, x.run.open ? 1 : 0], next: cases[q + 1] ? T(cases[q + 1].i) : null })).reverse() };
  }

  // price turns before the 20D: how many days earlier its own low (high) came, and how far price had already moved by each cross
  for (const dir of [-1, 1]) {
    const xs = cases.filter(x => x.dir === dir).map(x => { let e = Math.max(0, x.i - 60); for (let j = e; j <= Math.min(last, x.i + 30); j++) if (dir < 0 ? c[j] < c[e] : c[j] > c[e]) e = j; return { lead: x.i - e, move: x.x.map(j => (c[j] / c[e] - 1) * 100) }; });
    out[SIDE[dir]].lead = day(med(xs.map(x => x.lead))); out[SIDE[dir]].gone = L3.map((_, j) => day(med(xs.map(x => x.move[j]))));
  }
  { const y20 = Math.max(199, Date.UTC(2020, 0, 1) / 1000 / DAY - k[0]), f = from => ({ t: T(from), early: trade(c, 50, 100, from), late: trade(c, 200, 100, from), hold: hold(c, from) }); out.trade = [f(199), f(y20)]; }

  // the wave under way
  const age = last - live.ext, w = { dir: live.dir, start: T(live.start), ext: T(live.ext), v: live.v, age, x: [live.x50, live.x100, live.x200].map(i => i < 0 ? null : T(i)) };
  // turns: past bottoms (tops) of the 20D that had held for as many days as this one (at least NEW), and how many were the real one
  if (age >= 1) {
    const want = Math.max(age, 1); let n = 0, real = 0;
    for (const f of done.filter(x => x.dir === live.dir)) {
      let e = f.start, v = m(f.start, 20);
      for (let i = f.start; i < f.end; i++) { const z = m(i, 20); if (live.dir < 0 ? z < v : z > v) { e = i; v = z; } if (i - e === want) { n++; if (e === f.ext) real++; } }
    }
    w.turns = { n, real, age: want };
  }
  // what the finished waves alone say: the typical day counted from this bottom / top, among the ones not yet past at this age
  w.past = L3.map((_, j) => { const v = cases.filter(x => x.dir === live.dir).map(x => x.x[j] - x.i).filter(x => x > age); return v.length && !w.x[j] ? { t: T(live.ext + day(med(v))), n: v.length } : null; });
  // how far the 20D is from each line, today and at the same age in the finished waves
  w.gap = L3.map(n => r1((m(last, n) / m(last, 20) - 1) * 100));
  const same = cases.filter(x => x.dir === live.dir && x.i + age <= last);
  w.gap_past = L3.map(n => { const v = same.map(x => (m(x.i + age, n) / m(x.i + age, 20) - 1) * 100); return { med: r1(med(v)), far: r1(live.dir < 0 ? Math.max(...v) : Math.min(...v)) }; });
  // if price stayed at the last close, the day the 20D would pass each line
  { const s = c.slice(-200), f = [null, null, null]; for (let d = 1; d <= 200 && f.includes(null); d++) { s.push(c[last]); const q = n => s.slice(-n).reduce((a, b) => a + b, 0) / n, z = q(20); L3.forEach((n, j) => { const v = q(n); if (f[j] === null && (live.dir < 0 ? z > v * 1.0001 : z < v * 0.9999)) f[j] = d; }); } w.flat = f; }
  out.live = w;

  // the chart: from 20 days before the last wave but one began to turn (at most 400 days), closes and the four SMAs
  { const back = done.length > 1 ? done[done.length - 2].ext - 20 : 199, a = Math.max(199, last - 400, Math.min(back, last - 120)), row = f => { const v = []; for (let i = a; i <= last; i++) v.push(Math.round(f(i))); return v; };
    out.chart = { from: T(a), c: row(i => c[i]), s: Object.fromEntries([20, 50, 100, 200].map(n => [n, row(i => m(i, n))])) }; }

  // the 10% turn after the last 200D cross: known, or still open when the replay starts (it can stay open after the next wave has begun)
  const lastDone = cases[cases.length - 1], turn = x => { const a = pull(c, x, x === live.x200 ? live.dir : lastDone.dir, PULL); return { t: T(a.e), pct: a.pct, px: c[a.e], end: a.end === null ? null : T(a.end), e: a.e }; };
  w.turn = live.x200 >= 0 ? turn(live.x200) : null;
  const pt = lastDone ? turn(done[done.length - 1].x200) : null, open = w.turn && !w.turn.end ? [w.turn, live.x200, live.dir, 0] : pt && !pt.end ? [pt, done[done.length - 1].x200, lastDone.dir, -1] : null;
  if (lastDone) out.prev = { dir: lastDone.dir, ext: T(lastDone.i), px: c[lastDone.i], x: lastDone.x.map(T), turn: pt };
  const tr = open ? { e: open[0].px, ei: open[0].e, p0: c[open[1]], dir: open[2], g: open[3] } : null;
  const S = simulate(c, P, last, live, PR.moves(c, last), PATHS, HORIZON, k[last], 2, tr), win = v => ({ t: D(at(v, 0.5)), lo: D(at(v, 0.25)), hi: D(at(v, 0.75)) }), three = (v, f) => v.length ? [0.5, 0.25, 0.75].map(p => f(at(v, p))) : null;
  const legs = rs => rs.map((R, g) => ({ dir: g ? -live.dir : live.dir, ext: win(R.ext), x: [win(R.x50), win(R.x100), win(R.x200)], turn: win(R.turn), pct: three(R.pct, r1), px: three(R.px, Math.round) }));
  out.pred = { end: D(HORIZON), kept: Math.round(S.kept * 100), all: legs(S.all), held: age >= NEW && S.kept >= 0.1 ? legs(S.held) : null, prev: S.prev.turn.length ? { turn: win(S.prev.turn), pct: three(S.prev.pct, r1), px: three(S.prev.px, Math.round) } : null };
  for (const z of [w.turn, pt]) if (z) delete z.e;

  // proof: the same dates made on past days (every STEP days of every finished wave, for the crosses still ahead), against the past-cases rule
  const rec = L3.map(() => ({ n: 0, miss: [], past: [], held: 0 }));
  done.forEach((f, q) => {
    const s = { w: null }; let i = 199, wv = 0; // replay the state up to each test day
    for (; i <= f.end; i++) {
      if (step(s, i, m(i, 20), m(i, 50), m(i, 100), m(i, 200))) wv++;
      if (wv !== q || i < f.start || i >= f.end || (i - f.start) % STEP || i < 200) continue;
      const R = simulate(c, P, i, s.w, PR.moves(c, i), PROOF_PATHS, PROOF_H, k[i], 1, null).all[0], before = done.slice(0, q).filter(x => x.dir === f.dir), now = i - s.w.ext;
      ['x50', 'x100', 'x200'].forEach((key, j) => {
        if (f[key] <= i) return;
        const z = rec[j], real = f[key] - i; z.n++;
        const e = Math.abs(Math.min(at(R[key], 0.5), PROOF_H) - real); z.miss.push(e);
        if (at(R[key], 0.1) <= real && real <= at(R[key], 0.9)) z.held++;
        const v = before.map(x => x[key] - x.ext).filter(x => x > now);
        if (v.length >= MIN) z.past.push([e, Math.abs(med(v) - now - real)]);
      });
    }
  });
  out.proof = rec.map(z => ({ n: z.n, miss: day(med(z.miss)), held: Math.round(z.held / z.n * 100), both: z.past.length, miss_replay: day(med(z.past.map(x => x[0]))), miss_past: day(med(z.past.map(x => x[1]))) }));
  return out;
}
function attach(asset, md, now) { if (!COINS.includes(asset.id)) return null; const { k, c } = closes(md, now); return build(k, c); }
module.exports = { COINS, SERIES, trade, attach, build, waves, pull, step, closes, simulate, med, r1, at, rng };
