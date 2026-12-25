/* Where the low (death cross) or the high (golden cross) landed around past BTC crosses, from 30 days before to 90 days after
   (owner 22 Dec 2026, BTC only). Study: knowledge/claude/BTC Cross Window Study.md.
   Same crosses as the forecast (build/gxforecast.js crossesOf: closed candles, Coinbase BTCUSD before Binance starts), lows and highs are
   daily candle wicks, % is from the cross-day close. Only crosses with a full 90 days after them are counted.
   The last cross, while under 90 days old, also gets its low / high so far and how many past ones were already in by that day. */
'use strict';
const fs = require('fs');
const path = require('path');
const GXF = require('./gxforecast');
const DAY = 86400, BEFORE = 30, AFTER = 90;
const COINS = ['BTC'];
const FILES = { BTC: ['tv/COINBASE_BTCUSD_1D.csv', 'binance/BTCUSDT_1D.csv'], ETH: ['binance/ETHUSDT_1D.csv'], SOL: ['binance/SOLUSDT_1D.csv'], BNB: ['binance/BNBUSDT_1D.csv'] }; // later files win on the same day; ETH, SOL, BNB: for build/smamove.js

/* Closed daily candles by day number: { h, l, c }. */
function candles(md, id, now) {
  const m = new Map();
  let first = Infinity;
  for (const f of FILES[id].slice().reverse()) {
    let lo = Infinity;
    for (const line of fs.readFileSync(path.join(md, 'data', f), 'utf8').split('\n').slice(1)) {
      const p = line.split(',').map(Number);
      if (p.length < 5 || !p.slice(0, 5).every(Number.isFinite) || !(p[3] > 0)) continue;
      const k = Math.floor(p[0] / DAY);
      if (k >= first || (k + 1) * DAY > now) continue; // the newer source has it, or the candle is still open
      m.set(k, { h: p[2], l: p[3], c: p[4] }); lo = Math.min(lo, k);
    }
    first = Math.min(first, lo);
  }
  return m;
}
/* The extreme of days a..b: { off: days from the cross, v: price }. dir < 0 = low, dir > 0 = high; the first one wins a tie. */
function extreme(m, k, a, b, dir) {
  let best = null;
  for (let o = a; o <= b; o++) {
    const x = m.get(k + o); if (!x) continue;
    const v = dir < 0 ? x.l : x.h;
    if (!best || (dir < 0 ? v < best.v : v > best.v)) best = { off: o, v };
  }
  return best;
}
const quant = (v, p) => { const s = v.slice().sort((a, b) => a - b), i = (s.length - 1) * p, j = Math.floor(i); return s[j] + (s[Math.min(j + 1, s.length - 1)] - s[j]) * (i - j); };
const r1 = x => Math.round(x * 10) / 10;

/* Returns { Df: { death, golden, live }, D, Wf, W } or null. death / golden: n crosses, how many landed before (or on) the cross day,
   1-30 and 31-90 days after, and the 25 / 50 / 75% points of the distance from the cross price. */
function attach(asset, days, md, now) {
  if (!COINS.includes(asset.id)) return null;
  const m = candles(md, asset.id, now);
  if (!m.size) return null;
  const from = Math.min(...m.keys()), last = Math.max(...m.keys());
  const xs = GXF.crossesOf(GXF.history(days, md, asset.id), now, false).out.map(x => ({ key: x.key, dir: x.dir, t: x.t, c: x.c, k: Math.floor(x.t / DAY) })).filter(x => x.k - BEFORE >= from);
  const out = {};
  for (const key of ['Df', 'D', 'Wf', 'W']) {
    const o = {}, offs = {};
    for (const dir of [-1, 1]) {
      const ev = xs.filter(x => x.key === key && x.dir === dir && x.k + AFTER <= last).map(x => { const e = extreme(m, x.k, -BEFORE, AFTER, dir); return { off: e.off, pct: (e.v / x.c - 1) * 100 }; });
      offs[dir] = ev.map(e => e.off);
      const pc = ev.map(e => e.pct);
      o[dir < 0 ? 'death' : 'golden'] = ev.length ? {
        n: ev.length, before: ev.filter(e => e.off <= 0).length, d30: ev.filter(e => e.off > 0 && e.off <= 30).length, d90: ev.filter(e => e.off > 30).length,
        q25: r1(quant(pc, 0.25)), q50: r1(quant(pc, 0.5)), q75: r1(quant(pc, 0.75))
      } : { n: 0 };
    }
    const x = xs.filter(e => e.key === key).pop();
    if (x && x.k + AFTER > last && last >= x.k) {
      const e = extreme(m, x.k, -BEFORE, last - x.k, x.dir), day = last - x.k;
      o.live = { dir: x.dir, t: x.t, price: x.c, day, to: last * DAY, ext: e.v, ext_t: (x.k + e.off) * DAY, off: e.off, pct: r1((e.v / x.c - 1) * 100), in_by: offs[x.dir].filter(f => f <= day).length, n: offs[x.dir].length };
    }
    out[key] = o;
  }
  return out;
}
module.exports = { attach, candles, COINS };
