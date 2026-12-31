/* The price-wave rules (build/smaprice.js, conditions 7 and 8): a slow brute-force recount on made-up prices must find the same lows, highs and steps. */
'use strict';
const assert = require('assert');
const X = require('../build/smaprice'), CY = require('../build/smacycle');
const c = []; for (let i = 0; i < 1600; i++) c.push(100 * Math.exp(0.5 * Math.sin(i / 60) + 0.1 * Math.sin(i / 9) + i / 4000));
const avg = (i, n) => c.slice(i - n + 1, i + 1).reduce((a, b) => a + b, 0) / n, side = i => { const v = X.N.map(n => c[i] > avg(i, n)); return v.every(Boolean) ? 1 : v.some(Boolean) ? 0 : -1; };
const legs = []; for (let i = 199; i < c.length; i++) { const s = side(i), p = legs[legs.length - 1]; if (s && (!p || p.dir !== s)) { if (p) p.end = i; legs.push({ dir: s, a: i }); } }
const slow = legs.filter(l => l.end).map(l => { let e = l.a; for (let i = l.a; i <= l.end; i++) if (l.dir < 0 ? c[i] < c[e] : c[i] > c[e]) e = i; return [l.dir, e, X.N.map(n => { let i = e; while (l.dir < 0 ? c[i] <= avg(i, n) : c[i] >= avg(i, n)) i++; return i; })]; });
const W = X.waves(c);
assert.ok(slow.length >= 6);
assert.deepStrictEqual(W.done.map(w => [w.dir, w.ext, w.x]), slow, 'waves');
// with known future moves the replay must give the days price really turned and passed each line
const cut = 700, now = c.slice(0, cut + 1), s0 = X.waves(now), mv = c.slice(cut + 1).map((v, i) => Math.log(v / c[cut + i]));
const S = X.simulate(now, s0.P, cut, s0.live, mv, 1, mv.length, 1, 2, null, mv.length).all, real = W.done.filter(w => w.end > cut).slice(0, 2);
real.forEach((w, g) => { assert.deepStrictEqual([S[g].ext[0], S[g].x.map(v => v[0])], [w.ext - cut, w.x.map(i => i - cut)], 'replay wave ' + g); assert.strictEqual(S[g].turn[0], CY.pull(c, w.x[3], w.dir, 0.1).e - cut, 'replay turn ' + g); });
console.log('Price wave rules OK (' + slow.length + ' waves).');
