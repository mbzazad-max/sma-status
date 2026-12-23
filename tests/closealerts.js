/* Close alerts: what sends an email and what does not. node tests/closealerts.js */
'use strict';
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const CA = require('../build/closealerts');
const DAY = 86400, T0 = 1767225600, id = CA.WATCH[0];
const smas = [['3D', 'D', 3]], assets = [{ id, name: 'USDT.D' }];
const mk = (cs, open) => cs.map((c, i) => ({ t: T0 + i * DAY, c, done: !(open && i === cs.length - 1) }));
const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ca-')), 'state.json');
const run = (cs, open) => CA.alerts(assets, new Map([[id, { days: mk(cs, open), weeks: [] }]]), smas, file, 'https://x');

assert.strictEqual(run([10, 10, 11]).length, 0, 'the first run only records the sides');
assert.strictEqual(run([10, 10, 11, 5], true).length, 0, 'an unfinished candle sends nothing');
let e = run([10, 10, 11, 5]);
assert.strictEqual(e.length, 1); assert.match(e[0].title, /USDT\.D daily close below 3D SMA, 04 Jan 2026/);
assert.strictEqual(run([10, 10, 11, 5]).length, 0, 'the same close is sent once');
assert.strictEqual(run([10, 10, 11, 5, 4]).length, 0, 'still below: nothing');
e = run([10, 10, 11, 5, 4, 12, 3]); // two closes arrive in one late upload, up and back down
assert.strictEqual(e.length, 1); assert.match(e[0].title, /above 3D SMA \(\+1 more\)/); assert.match(e[0].body, /close below the 3D SMA/);
assert.strictEqual(CA.alerts(assets, new Map(), smas, file, 'x').length, 0, 'an asset that failed to build is skipped');
assert.strictEqual(run([10, 10, 11, 5, 4, 12, 3, 20]).length, 1, 'and picked up again next time');
// units: dollars for coins and market caps, % and the dominance note for stablecoin dominance only
const one = (i, cs) => { const f = path.join(path.dirname(file), i + '.json'), go = x => CA.alerts([{ id: i, name: i }], new Map([[i, { days: mk(x), weeks: [] }]]), smas, f, 'x'); go(cs.slice(0, -1)); return go(cs)[0].body; };
const btc = one('BTC', [48000, 48000, 48000, 47000.5]), cap = one('CRYPTOCAP_TOTAL', [1.7e12, 1.7e12, 1.7e12, 1.6e12]), dom = one(id, [10, 10, 10, 9]);
assert.match(btc, /close \$47,000\.50/); assert.doesNotMatch(btc, /dominance/);
assert.match(cap, /close \$1\.600T/); assert.match(dom, /close 9\.000%/); assert.match(dom, /dominance/);
assert.match(one('SPX', [7000, 7000, 7000, 6900]), /04 Jan 2026: close 6,900\.00, SMA/);
// S&P 500 weeks: not closed on Thursday's price while Friday is missing; a holiday Friday counts once the next week has a candle
{
  const M = 1767571200, f = path.join(path.dirname(file), 'wk.json'), wsma = [['2W', 'W', 2]]; // Monday 5 Jan 2026
  const wk = (i, c, days) => ({ t: M + i * 7 * DAY, lastDay: M + (i * 7 + days - 1) * DAY, c, done: true });
  const go = (weeks, lastDay) => CA.alerts([{ id: 'SPX', name: 'S&P 500' }], new Map([['SPX', { days: [{ t: lastDay, c: 1, done: true }], weeks }]]), wsma, f, 'x').length;
  const base = [wk(0, 100, 5), wk(1, 110, 5)];
  assert.strictEqual(go(base, base[1].lastDay), 0);
  const thu = [...base, wk(2, 90, 4)];
  assert.strictEqual(go(thu, thu[2].lastDay), 0, 'Friday still missing');
  assert.strictEqual(go(thu, M + 21 * DAY), 1, 'holiday Friday, next Monday is in');
}
fs.writeFileSync(file, '{broken');
assert.throws(() => run([10, 10, 11]), 'a broken state file is reported, not overwritten');
console.log('Close alerts OK');
