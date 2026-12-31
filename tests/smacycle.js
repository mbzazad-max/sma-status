/* The full-wave rules (build/smacycle.js, conditions 5 and 6): a slow brute-force recount on made-up prices must find the same bottoms, tops, crosses and turns. */
'use strict';
const assert = require('assert');
const CY = require('../build/smacycle');
const c = []; for (let i = 0; i < 1600; i++) c.push(100 * Math.exp(0.5 * Math.sin(i / 60) + 0.08 * Math.sin(i / 7) + i / 4000));
const avg = (i, n) => c.slice(i - n + 1, i + 1).reduce((a, b) => a + b, 0) / n, side = i => { const v = [50, 100, 200].map(n => avg(i, 20) > avg(i, n)); return v.every(Boolean) ? 1 : v.some(Boolean) ? 0 : -1; };
const legs = []; for (let i = 199; i < c.length; i++) { const s = side(i), p = legs[legs.length - 1]; if (s && (!p || p.dir !== s)) { if (p) p.end = i; legs.push({ dir: s, a: i }); } }
const slow = legs.filter(l => l.end).map(l => { let e = l.a; for (let i = l.a; i <= l.end; i++) if (l.dir < 0 ? avg(i, 20) < avg(e, 20) : avg(i, 20) > avg(e, 20)) e = i; const x = [50, 100, 200].map(n => { let i = e; while (l.dir < 0 ? avg(i, 20) <= avg(i, n) : avg(i, 20) >= avg(i, n)) i++; return i; }); return [l.dir, e, ...x]; });
const W = CY.waves(c);
assert.ok(slow.length >= 6);
assert.deepStrictEqual(W.done.map(w => [w.dir, w.ext, w.x50, w.x100, w.x200]), slow, 'waves');
// the 10% turn: up 20% to day 2, then an 11% fall on day 4
let p = CY.pull([100, 110, 120, 115, 106, 130], 0, -1, 0.1);
assert.deepStrictEqual([p.days, p.pct, p.end], [2, 20, 4]);
p = CY.pull([100, 80, 85, 87, 88.5], 0, 1, 0.1);
assert.deepStrictEqual([p.days, p.pct, p.end], [1, -20, 4]);
assert.strictEqual(CY.pull([100, 110, 105], 0, -1, 0.1).end, null, 'still open');
// predicted dates: with known future moves, the replay must give the day the waves really turn and cross once those days have happened
const cut = 700, now = c.slice(0, cut + 1), s0 = CY.waves(now), mv = c.slice(cut).slice(1).map((v, i) => Math.log(v / c[cut + i]));
// one block as long as the whole future, so the replay is exactly the real path
const S = CY.simulate(now, s0.P, cut, s0.live, mv, 1, mv.length, 1, 2, null, mv.length).all, real = W.done.filter(w => w.end > cut).slice(0, 2);
real.forEach((w, g) => assert.deepStrictEqual([S[g].ext[0], S[g].x50[0], S[g].x100[0], S[g].x200[0]], [w.ext, w.x50, w.x100, w.x200].map(i => i - cut), 'replay wave ' + g));
const a = CY.pull(c, real[1].x200, real[1].dir, 0.1); assert.strictEqual(S[1].turn[0], a.e - cut, 'replay turn');
// trades: buying and selling on the known cross days of the finished waves (no failed bottoms in these prices)
const ups = slow.filter(w => w[0] < 0), t = CY.trade(c, 200, 100, 199); let eq = 1, n = 0;
for (const w of ups) { const s = slow.find(x => x[0] > 0 && x[1] > w[1]); if (s) { eq *= c[s[3]] * 0.999 / (c[w[4]] * 1.001); n++; } }
assert.strictEqual(t.n, n, 'trades');
console.log('SMA wave rules OK (' + slow.length + ' waves).');
