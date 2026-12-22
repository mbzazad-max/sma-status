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
fs.writeFileSync(file, '{broken');
assert.throws(() => run([10, 10, 11]), 'a broken state file is reported, not overwritten');
console.log('Close alerts OK');
