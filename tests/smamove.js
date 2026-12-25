/* The SMA Movement rules (build/smamove.js) on made-up candles: when a clock starts and stops, touches, bull / bear turns, the running case and missing days. */
'use strict';
const assert = require('assert');
const SM = require('../build/smamove');
const K0 = Date.UTC(2015, 0, 19) / 86400000;
const candles = cs => new Map(cs.map((c, i) => [K0 + i, { h: c, l: c, c }]));
const flat = (n, v) => new Array(n).fill(v);
const DAY = 86400, day = i => (K0 + i) * DAY;

// 250 days at 100 (not above or below anything), 5 at 90, then back to 101: below all four from day 250, above every SMA again on day 255
let m = candles([...flat(250, 100), ...flat(5, 90), ...flat(19, 101)]), r = SM.build(m);
for (const n of [50, 100]) {
  assert.deepStrictEqual([r.c1[n].all.n, r.c1[n].all.days, r.c1[n].all.touch, r.c1[n].live], [1, 5, 5, undefined], 'condition 1 clock ' + n);
  assert.strictEqual(r.c1[n].last.from, day(250));
  assert.deepStrictEqual([r.c2[n].all.n, r.c2[n].live.day, r.c2[n].live.from], [0, 18, day(255)], 'condition 2 is running ' + n);
}
assert.strictEqual(r.side, 1);

// a wick that reaches the SMA is a touch, not a close
m = candles([...flat(250, 100), ...flat(5, 90), ...flat(19, 101)]); m.get(K0 + 252).h = 100;
r = SM.build(m);
assert.deepStrictEqual([r.c1[50].all.touch, r.c1[50].all.days], [2, 5], 'touch by the high');

// still below at the end: running, on day 9, and it is not counted as a finished case
r = SM.build(candles([...flat(250, 100), ...flat(10, 90)]));
assert.deepStrictEqual([r.side, r.c1[50].all.n, r.c1[50].live.day, r.c1[50].live.n, r.c1[50].live.of], [-1, 0, 9, 0, 0], 'running case');

// bears: only after a new all-time high and a 60% fall; over once price doubled from the low; a deep fall below an old high is not a new bear
assert.deepStrictEqual(SM.bears([10, 100, 60, 30, 20, 45, 80, 25, 90]), [[1, 4]]);
assert.deepStrictEqual(SM.bears([10, 100, 30, 70, 200, 90, 79, 60]), [[1, 2], [4, null]]);
assert.deepStrictEqual(SM.bears([10, 100, 45, 90]), []);

// a missing day would shift every count, so the build must fail and keep the last good numbers
m = candles(flat(260, 100)); m.delete(K0 + 230);
assert.throws(() => SM.build(m), /missing day/);
console.log('SMA movement rules OK.');
