/* Predicted dates (build/smapredict.js) must follow the SMA Movement clocks: with known future moves, the predicted day has to be the day build/smamove.js
   counts once those days have really happened. */
'use strict';
const assert = require('assert');
const SM = require('../build/smamove'), PR = require('../build/smapredict');
const K0 = Date.UTC(2015, 0, 19) / 86400000, DAY = 86400, H = 700;
const candles = cs => new Map(cs.map((c, i) => [K0 + i, { h: c, l: c, c }]));
let checked = 0;
for (const [end, g] of [[90, 0.002], [110, -0.002]]) { // below everything then rising; above everything then falling
  const past = []; for (let i = 0; i < 400; i++) past.push(100 + Math.sin(i / 9)); for (let i = 0; i < 12; i++) past.push(end);
  const last = past.length - 1, all = past.slice(); for (let d = 1; d <= H; d++) all.push(all[all.length - 1] * Math.exp(g));
  const now = SM.build(candles(past)), later = SM.build(candles(all)), k = past.map((_, i) => K0 + i);
  for (const [c, dir, wk, ns] of [['c1', -1, false, [50, 100, 200]], ['c2', 1, false, [50, 100, 200]], ['c3', -1, true, [20, 50]], ['c4', 1, true, [20, 50]]]) for (const n of ns) {
    const live = now[c][n].live, r = PR.simulate(k, past, last, [{ dir, n, wk, running: !!live }], new Array(30).fill(g), 2, H, 1)[0];
    const at = d => (K0 + last + d) * DAY;
    if (live) { assert.strictEqual(at(r.stop[0]), later[c][n].last.end, `${c} ${n} stop`); checked++; }
    else { const x = later[c][n].live; assert.strictEqual(at(r.start[0]), x.from, `${c} ${n} start`); assert.strictEqual(r.stop[0], Infinity); checked++; }
  }
}
assert.strictEqual(checked, 20);
// moves: the average is taken out, so the paths have no built-in rise or fall
assert.ok(Math.abs(PR.moves([1, 2, 3, 5, 8], 4).reduce((a, b) => a + b, 0)) < 1e-12);
// the same day gives the same dates
const cs = []; for (let i = 0; i < 420; i++) cs.push(100 + 5 * Math.sin(i / 25) + Math.sin(i));
assert.deepStrictEqual(SM.build(candles(cs), undefined, true).pred, SM.build(candles(cs), undefined, true).pred);
console.log('Predicted date rules OK.');
