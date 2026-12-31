/* SMA Movement: predicted dates (owner 30 Dec 2026, STABLE.C: "data is less but u still need to give predicted date based on what u had in past").
   STABLE.C has too few finished cases to date a line from cases alone, so its own past daily moves are replayed forward from the last close:
   - PATHS price paths, each made of random 10-day stretches of the last 365 daily moves, with their average taken out (no assumed rise or fall).
     Same method as the BTC outlook tab (repo dashboards, outlook/README.md), fixed before it was tested here.
   - Every path follows the tab's own clock rules (build/smamove.js cases()): a running clock stops at the first close (week close for 3 / 4) beyond its line;
     a clock that isn't running first starts, then stops. Date = the median path; window = the middle half of the paths; 80% window for the proof.
   - Seeded by the last closed day, so the dates change once a day, not on every hourly build.
   - proof: the same prediction made every 5th day of every past clock with only the data of that day, against what happened. Clocks still running count
     once their predicted date has passed (the miss is then at least the days since), so slow ones are not left out. */
'use strict';
const COINS = ['CRYPTOCAP_STABLE.C'];
const PATHS = 3000, PROOF_PATHS = 300, HORIZON = 1100, BLOCK = 10, LOOK = 365, STEP = 5, NS = [20, 50, 100, 200];
const isWeekEnd = k => (k + 3) % 7 === 6;
const rng = seed => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const quant = (v, p) => v[Math.min(v.length - 1, Math.floor(v.length * p))]; // v sorted; Infinity = not within the horizon

/* The past moves to replay: log changes of the last 365 days before day `last`, average removed. */
function moves(c, last) {
  const r = [];
  for (let i = Math.max(1, last - LOOK + 1); i <= last; i++) r.push(Math.log(c[i] / c[i - 1]));
  const m = r.reduce((a, b) => a + b, 0) / r.length;
  return r.map(x => x - m);
}
/* lines: [{ dir, n, wk, running }]. Returns per line the sorted days (from `last`) to the start and to the stop, and the closes at the stop. */
function simulate(k, c, last, lines, mv, paths, horizon, seed) {
  const L = last + 1, N = L + horizon, P = new Float64Array(N + 1), W = [0], rand = rng(seed), len = Math.min(BLOCK, mv.length);
  for (let i = 0; i < L; i++) { P[i + 1] = P[i] + c[i]; if (isWeekEnd(k[i])) W.push(W[W.length - 1] + c[i]); }
  const w0 = W.length, D = new Float64Array(NS.length);
  const side = (i, x) => { let up = true, dn = true; for (let q = 0; q < NS.length; q++) { D[q] = i + 1 >= NS[q] ? (P[i + 1] - P[i + 1 - NS[q]]) / NS[q] : NaN; if (!(x > D[q])) up = false; if (!(x < D[q])) dn = false; } return up ? 1 : dn ? -1 : 0; };
  const level = l => l.wk ? (W.length > l.n ? (W[W.length - 1] - W[W.length - 1 - l.n]) / l.n : NaN) : D[NS.indexOf(l.n)];
  const beyond = (l, x, t) => l.dir < 0 ? x < t : x > t;
  const s0 = side(last, c[last]), was0 = lines.map(l => s0 === l.dir && beyond(l, c[last], level(l))), had0 = lines.map(l => !Number.isNaN(level(l)));
  const out = lines.map(() => ({ start: [], stop: [], px: [] }));
  for (let p = 0; p < paths; p++) {
    W.length = w0;
    const st = lines.map(l => l.running ? 0 : -1), was = was0.slice(), had = had0.slice(); // st: the day the clock started, -1 = not yet
    let x = c[last], left = lines.length, b = 0;
    const done = lines.map(() => false);
    for (let d = 1; d <= horizon && left; d++) {
      if ((d - 1) % len === 0) b = Math.floor(rand() * (mv.length - len + 1));
      x *= Math.exp(mv[b + (d - 1) % len]);
      const i = last + d, we = isWeekEnd(k[last] + d);
      P[i + 1] = P[i] + x; if (we) W.push(W[W.length - 1] + x);
      const s = side(i, x);
      for (let q = 0; q < lines.length; q++) {
        if (done[q]) continue;
        const l = lines[q], t = level(l);
        if (st[q] >= 0) { if ((!l.wk || we) && (l.dir < 0 ? x > t : x < t)) { done[q] = true; left--; out[q].stop.push(d); out[q].px.push(x); } }
        else { const on = s === l.dir && beyond(l, x, t); if (on && !was[q] && had[q]) { st[q] = d; out[q].start.push(d); } was[q] = on; had[q] = !Number.isNaN(t); }
      }
    }
    for (let q = 0; q < lines.length; q++) { if (st[q] < 0) out[q].start.push(Infinity); if (!done[q]) out[q].stop.push(Infinity); }
  }
  for (const o of out) { o.start.sort((a, b) => a - b); o.stop.sort((a, b) => a - b); o.px.sort((a, b) => a - b); }
  return out;
}

/* s: the series of build/smamove.js; clocks: [{ key, dir, n, wk, running, cases }] with cases as cases() returns them (i = start index, days = null while running). */
function predict(s, clocks) {
  const { k, c } = s, last = c.length - 1, T = d => Number.isFinite(d) ? (k[last] + d) * 86400 : null;
  const win = v => ({ t: T(quant(v, 0.5)), lo: T(quant(v, 0.25)), hi: T(quant(v, 0.75)) });
  const res = simulate(k, c, last, clocks, moves(c, last), PATHS, HORIZON, k[last]), out = { end: T(HORIZON), lines: {} };
  clocks.forEach((l, q) => { const r = res[q]; out.lines[l.key] = Object.assign({ stop: win(r.stop), px: r.px.length ? quant(r.px, 0.5) : null }, l.running ? {} : { start: win(r.start) }); });
  const rec = { up: { n: 0, miss: [], held: 0, cases: 0, open: 0 }, down: { n: 0, miss: [], held: 0, cases: 0, open: 0 } };
  for (const l of clocks) for (const x of l.cases) {
    const R = l.dir < 0 ? rec.up : rec.down, till = x.days === null ? last - x.i : x.days;
    let used = false;
    for (let d = 0; d < till; d += STEP) {
      const at = x.i + d, v = simulate(k, c, at, [{ dir: l.dir, n: l.n, wk: l.wk, running: true }], moves(c, at), PROOF_PATHS, 500, k[at])[0].stop, m = Math.min(quant(v, 0.5), 500), real = till - d;
      if (x.days === null && m >= real) continue; // still open and not due yet
      R.n++; used = true; R.miss.push(Math.abs(m - real)); if (quant(v, 0.1) <= real && real <= quant(v, 0.9)) R.held++;
    }
    if (used) { if (x.days === null) R.open++; else R.cases++; }
  }
  out.proof = {};
  for (const [name, R] of Object.entries(rec)) if (R.n) out.proof[name] = { n: R.n, cases: R.cases, open: R.open, miss: Math.round(quant(R.miss.sort((a, b) => a - b), 0.5)), held: Math.round(R.held / R.n * 100) };
  return out;
}
module.exports = { COINS, predict, simulate, moves };
