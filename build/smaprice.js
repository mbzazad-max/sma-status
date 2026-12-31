/* SMA Movement, conditions 7 and 8 (owner 31 Dec 2026, BTC only): price itself, step by step through the 20, 50, 100 and 200-day SMAs.
   "are we calculating how price moves from 20 day sma to 200 D sma step by step or the golden cross / death cross one after another" -> "yes pls, condition 7 and 8".
   The same idea as conditions 5 and 6 (build/smacycle.js), but the moving line is the daily close, not the 20D SMA:
   - Condition 7, way up: day 0 is the lowest close while price has been below all four SMAs, until it closes above all four. Then the first close above each SMA,
     and from the close above the 200D the furthest close before price falls back 10% (or 20%).
   - Condition 8, way down: the mirror, from the highest close. The two always alternate. A new low (high) moves day 0 and clears the steps made so far.
   - Dates: the last year's daily moves replayed forward (as in smapredict.js and smacycle.js) through this same state machine; proof = the same on past days.
   Same closes as conditions 5 and 6 (smacycle.closes). Output: assets[BTC].cp, the same shape as cy, with c7, c8 and four steps instead of three. */
'use strict';
const CY = require('./smacycle');
const PR = require('./smapredict');
const DAY = 86400, COINS = ['BTC'], N = [20, 50, 100, 200], PULL = 0.1, PULL2 = 0.2, FIRST = 199;
const PATHS = 3000, PROOF_PATHS = 200, HORIZON = 1500, PROOF_H = 700, BLOCK = 10, STEP = 10, NEW = 7;
const { med, r1, at, rng, pull } = CY, day = Math.round;

const fresh = (dir, i, p) => ({ dir, start: i, ext: i, v: p, x: [-1, -1, -1, -1] });
/* One more day: the close p and the four SMAs a. Returns the finished wave when price is past all four, and starts the next one. */
function step(s, i, p, a) {
  const up = p > a[0] && p > a[1] && p > a[2] && p > a[3], dn = p <= a[0] && p <= a[1] && p <= a[2] && p <= a[3], w = s.w;
  if (!w) { if (up || dn) s.w = fresh(up ? 1 : -1, i, p); return null; }
  const d = w.dir;
  if (d < 0 ? p < w.v : p > w.v) { w.ext = i; w.v = p; w.x = [-1, -1, -1, -1]; }
  for (let j = 0; j < 4; j++) if (w.x[j] < 0 && (d < 0 ? p > a[j] : p < a[j])) w.x[j] = i;
  if (d < 0 ? up : dn) { w.end = i; s.w = fresh(-d, i, p); return w; }
  return null;
}
function waves(c) {
  const P = [0]; for (const v of c) P.push(P[P.length - 1] + v);
  const m = (i, n) => (P[i + 1] - P[i + 1 - n]) / n, s = { w: null }, done = [];
  for (let i = FIRST; i < c.length; i++) { const w = step(s, i, c[i], N.map(n => m(i, n))); if (w) done.push(w); }
  return { done, live: s.w, P, m };
}

/* Replays past moves from day `last`: for the wave under way and the next one, the days (from `last`) to the bottom / top, each step and the 10% turn.
   tr: a close past the 200D whose 10% turn is still open: { p0, e, ei, dir, g } (g 0 = the wave under way, -1 = the one before). */
function simulate(c, P0, last, st, mv, paths, horizon, seed, legs, tr, block) {
  const L = last + 1, P = new Float64Array(L + horizon + 1), rand = rng(seed), len = Math.min(block || BLOCK, mv.length), a = [0, 0, 0, 0];
  for (let i = 0; i <= L; i++) P[i] = P0[i];
  const make = () => Array.from({ length: legs }, () => ({ ext: [], x: [[], [], [], []], turn: [], pct: [], px: [] })), all = make(), held = make(), prev = { turn: [], pct: [], px: [] };
  let kept = 0;
  for (let q = 0; q < paths; q++) {
    const s = { w: { ...st, x: st.x.slice() } }, got = [], turned = {};
    let p = c[last], b = 0, tks = tr ? [{ ...tr }] : []; // the 10% turns still open: price can start the next wave before the last one's turn
    for (let d = 1; d <= horizon; d++) {
      if ((d - 1) % len === 0) b = Math.floor(rand() * (mv.length - len + 1));
      p *= Math.exp(mv[b + (d - 1) % len]);
      const i = last + d; P[i + 1] = P[i] + p;
      for (let j = 0; j < 4; j++) a[j] = (P[i + 1] - P[i + 1 - N[j]]) / N[j];
      const cur = s.w, ex0 = cur.ext, w = step(s, i, p, a); if (w) got.push(w);
      const g = w ? got.length - 1 : got.length; // the wave this day belongs to
      if (cur.ext !== ex0) tks = tks.filter(t => t.g !== g); // a new low / high cancels its steps
      if (cur.x[3] === i && g < legs) tks.push({ p0: p, e: p, ei: i, g, dir: cur.dir });
      if (tks.length) tks = tks.filter(tk => {
        if (tk.dir < 0 ? p > tk.e : p < tk.e) { tk.e = p; tk.ei = i; }
        else if (tk.dir < 0 ? p <= tk.e * (1 - PULL) : p >= tk.e * (1 + PULL)) { turned[tk.g] = { i: tk.ei, pct: (tk.e / tk.p0 - 1) * 100, px: tk.e }; return false; }
        return true;
      });
      if (got.length >= legs && !tks.length) break;
    }
    const hold = (got[0] || s.w).ext <= last; if (hold) kept++;
    if (turned[-1]) { prev.turn.push(turned[-1].i - last); prev.pct.push(turned[-1].pct); prev.px.push(turned[-1].px); }
    for (const res of hold ? [all, held] : [all]) for (let g = 0; g < legs; g++) {
      const w = got[g], R = res[g], t = turned[g];
      R.ext.push(w ? w.ext - last : Infinity); R.x.forEach((v, j) => v.push(w ? w.x[j] - last : Infinity)); R.turn.push(w && t ? t.i - last : Infinity);
      if (w && t) { R.pct.push(t.pct); R.px.push(t.px); }
    }
  }
  const up = (x, y) => x - y;
  for (const R of [...all, ...held]) { R.x.forEach(v => v.sort(up)); for (const q of ['ext', 'turn', 'pct', 'px']) R[q].sort(up); }
  for (const q of Object.keys(prev)) prev[q].sort(up);
  return { all, held, prev, kept: kept / paths };
}

function build(k, c) {
  const { done, live, m, P } = waves(c), last = c.length - 1, T = i => (k[0] + i) * DAY, D = d => Number.isFinite(d) ? T(last + d) : null, d0 = live.dir;
  const cases = done.map((w, q) => {
    const next = done[q + 1] || live, stop = next.end || last; let e = w.x[3];
    for (let j = e; j <= stop; j++) if (w.dir < 0 ? c[j] > c[e] : c[j] < c[e]) e = j;
    return { dir: w.dir, i: w.ext, x: w.x, a: pull(c, w.x[3], w.dir, PULL), b: pull(c, w.x[3], w.dir, PULL2), run: { days: e - w.x[3], pct: r1((c[e] / c[w.x[3]] - 1) * 100), open: !next.end } };
  });
  const stat = xs => ({ med: day(med(xs)), lo: Math.min(...xs), hi: Math.max(...xs) }), r1s = v => Math.sign(v) * Math.round(Math.abs(v) * 10 + 1e-9) / 10, stat1 = xs => ({ med: r1s(med(xs)), lo: Math.min(...xs), hi: Math.max(...xs) });
  const out = { t: T(last), price: c[last], from: T(FIRST), sma: Object.fromEntries(N.map(n => [n, m(last, n)])) };
  for (const dir of [-1, 1]) {
    const xs = cases.filter(x => x.dir === dir), fin = xs.filter(x => x.a.end !== null), any = [];
    for (let i = FIRST; i < last; i += 5) { const a = pull(c, i, dir, PULL); if (a.end !== null) any.push(a.pct); } // the 10% rule from ordinary days, to compare
    out[dir < 0 ? 'c7' : 'c8'] = { n: xs.length, any: r1(med(any)), from0: N.map((_, j) => stat(xs.map(x => x.x[j] - x.i))),
      pull: { n: fin.length, days: stat(fin.map(x => x.a.days)), pct: stat1(fin.map(x => x.a.pct)) }, gone: N.map((_, j) => r1(med(xs.map(x => (c[x.x[j]] / c[x.i] - 1) * 100)))),
      list: cases.map((x, q) => ({ x, q })).filter(o => o.x.dir === dir).map(({ x, q }) => ({ t: T(x.i), px: c[x.i], x: x.x.map(T), xpx: x.x.map(j => c[j]), a: [x.a.days, x.a.pct, x.a.end === null ? null : T(x.a.end)], b: [x.b.days, x.b.pct, x.b.end === null ? null : T(x.b.end)],
        run: [x.run.days, x.run.pct, x.run.open ? 1 : 0], next: cases[q + 1] ? T(cases[q + 1].i) : null })).reverse() };
  }

  // the wave under way
  const age = last - live.ext, mine = cases.filter(x => x.dir === d0), w = { dir: d0, start: T(live.start), ext: T(live.ext), v: live.v, age, x: live.x.map(i => i < 0 ? null : T(i)), xpx: live.x.map(i => i < 0 ? null : c[i]) };
  if (age >= 1) { // past lows (highs) that had held for as many days as this one, and how many were the real one
    let n = 0, real = 0;
    for (const f of done.filter(x => x.dir === d0)) { let e = f.start; for (let i = f.start; i < f.end; i++) { if (d0 < 0 ? c[i] < c[e] : c[i] > c[e]) e = i; if (i - e === age) { n++; if (e === f.ext) real++; } } }
    w.turns = { n, real, age };
  }
  w.past = N.map((_, j) => { const v = mine.map(x => x.x[j] - x.i).filter(x => x > age); return v.length && !w.x[j] ? { t: T(live.ext + day(med(v))), n: v.length } : null; });
  const same = mine.filter(x => x.i + age <= last), gap = (i, n) => (m(i, n) / c[i] - 1) * 100;
  w.gap = N.map(n => r1(gap(last, n)));
  w.gap_past = N.map(n => ({ med: r1(med(same.map(x => gap(x.i + age, n)))) }));
  out.live = w;

  // the 10% turn after the last close past the 200D: known, or still open when the replay starts
  const turn = (x, dir) => { const a = pull(c, x, dir, PULL); return { t: T(a.e), pct: a.pct, px: c[a.e], end: a.end === null ? null : T(a.end), e: a.e }; };
  const ld = done[done.length - 1], pt = ld ? turn(ld.x[3], ld.dir) : null; w.turn = live.x[3] >= 0 ? turn(live.x[3], d0) : null;
  const o = w.turn && !w.turn.end ? [w.turn, live.x[3], d0, 0] : pt && !pt.end ? [pt, ld.x[3], ld.dir, -1] : null;
  const S = simulate(c, P, last, live, PR.moves(c, last), PATHS, HORIZON, k[last] + 7, 2, o ? { e: o[0].px, ei: o[0].e, p0: c[o[1]], dir: o[2], g: o[3] } : null);
  const win = v => ({ t: D(at(v, 0.5)), lo: D(at(v, 0.25)), hi: D(at(v, 0.75)) }), three = (v, f) => v.length ? [0.5, 0.25, 0.75].map(p => f(at(v, p))) : null;
  const legs = rs => rs.map((R, g) => ({ dir: g ? -d0 : d0, ext: win(R.ext), x: R.x.map(win), turn: win(R.turn), pct: three(R.pct, r1), px: three(R.px, Math.round) }));
  out.pred = { end: D(HORIZON), kept: day(S.kept * 100), all: legs(S.all), held: age >= NEW && S.kept >= 0.1 ? legs(S.held) : null };
  if (w.turn) delete w.turn.e;

  // proof: the same dates made on past days, for the steps still ahead (every STEP days of every finished wave)
  const rec = N.map(() => ({ n: 0, miss: [], held: 0 })), s = { w: null }; let q = 0;
  for (let i = FIRST; i < last && q < done.length; i++) {
    if (step(s, i, c[i], N.map(n => m(i, n)))) q++;
    const f = done[q]; if (!f || i < f.start || (i - f.start) % STEP || i === FIRST) continue;
    const R = simulate(c, P, i, s.w, PR.moves(c, i), PROOF_PATHS, PROOF_H, k[i], 1, null).all[0];
    f.x.forEach((x, j) => { if (x <= i) return; const z = rec[j], real = x - i; z.n++; z.miss.push(Math.abs(Math.min(at(R.x[j], 0.5), PROOF_H) - real)); if (at(R.x[j], 0.1) <= real && real <= at(R.x[j], 0.9)) z.held++; });
  }
  out.proof = rec.map(z => ({ n: z.n, miss: day(med(z.miss)), held: day(z.held / z.n * 100) }));
  return out;
}
function attach(asset, md, now) { if (!COINS.includes(asset.id)) return null; const { k, c } = CY.closes(md, now); return build(k, c); }
module.exports = { COINS, N, attach, build, waves, step, simulate };
