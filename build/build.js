#!/usr/bin/env node
/* SMA Status build: reads Market-Data (and repo stock-data for stocks), works out every SMA in config/assets.json
   and writes public/data.json + public/freshness.json.
   Usage: node build/build.js <market-data dir> <stock-data dir> [--force] [--now=<unix s>]
   Rules (the owner's choice, 15 Dec 2026):
   - SMAs work like TradingView: the unfinished day / week counts, at the latest price (newest closed 1H candle).
   - "Last close across" uses closed days / weeks only. If the live price is already on the other side, the row says so.
   - Days: 00:00 UTC (crypto, gauges); trading dates for stocks, metals and macro. Weeks start Monday 00:00 UTC.
   - Only closed candles are read; an asset whose inputs fail keeps its last good result. */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const GXF = require('./gxforecast');
const CW = require('./crosswatch');
const XW = require('./crosswindow');
const SM = require('./smamove');
const CY = require('./smacycle');
const CP = require('./smaprice');
const CA = require('./closealerts');

const ROOT = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const MD = path.resolve(args[0] || 'md');
const SD = path.resolve(args[1] || 'sd');
const FORCE = args.includes('--force');
const nowArg = args.find(a => a.startsWith('--now='));
const NOW = nowArg ? +nowArg.slice(6) : Math.floor(Date.now() / 1000);
const DAY = 86400, H = 3600;
const CFG = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/assets.json'), 'utf8'));
const OUT = path.join(ROOT, 'public/data.json');
const FRESH = path.join(ROOT, 'public/freshness.json');

let FROZEN = new Set();
try { const S = JSON.parse(fs.readFileSync(path.join(MD, 'series.json'), 'utf8')).series; FROZEN = new Set(Object.keys(S).filter(k => S[k].frozen)); } catch (e) { /* local test without series.json */ }
const PER = { '1H': H, '4H': 4 * H, '1D': DAY };
function seriesFile(id) { const [src, sym, tf] = id.split('/'); return path.join(MD, 'data', src, `${sym}_${tf}.csv`); }
function parse(text) {
  const out = [];
  for (const line of text.split('\n').slice(1)) {
    if (!line.trim()) continue;
    const p = line.split(',');
    const t = /^\d{4}-\d\d-\d\d/.test(p[0]) ? Date.parse(p[0].slice(0, 10) + 'T00:00:00Z') / 1000 : +p[0];
    const c = +p[4];
    if (Number.isFinite(t) && Number.isFinite(c)) out.push({ t, c });
  }
  out.sort((a, b) => a.t - b.t);
  return out;
}
const sigParts = [];
function readSeries(id) {
  const f = seriesFile(id);
  if (!fs.existsSync(f)) return null;
  const txt = fs.readFileSync(f, 'utf8');
  sigParts.push(id + ':' + crypto.createHash('sha1').update(txt.slice(-400)).digest('hex') + ':' + txt.length);
  const P = PER[id.split('/')[2]];
  return parse(txt).filter(r => r.t + P <= NOW); // closed candles only
}
function readStock(key) {
  const files = fs.readdirSync(SD).filter(f => f.startsWith(key + ', 1D') && f.endsWith('.csv')).sort();
  if (!files.length) return null;
  // merge, newest file wins: files with a _wYYYYMMDD stamp are newer than the base file; among them the date decides
  const rank = f => { const m = f.match(/_w(\d{8})\.csv$/); return m ? +m[1] : 0; };
  files.sort((a, b) => rank(a) - rank(b));
  const m = new Map();
  for (const f of files) {
    const txt = fs.readFileSync(path.join(SD, f), 'utf8');
    sigParts.push(f + ':' + txt.length + ':' + crypto.createHash('sha1').update(txt.slice(-400)).digest('hex'));
    for (const r of parse(txt)) m.set(r.t, r);
  }
  return [...m.values()].sort((a, b) => a.t - b.t);
}

/* Daily closes: [{t (day start), c, done}] and the latest price. */
function buildDays(a) {
  let days = new Map(), price = null, priceT = null, srcLast = {};
  const note = (id, rows, P) => { if (rows && rows.length) srcLast[id] = { built_from: rows[rows.length - 1].t, rows: rows.length, close: rows[rows.length - 1].t + P }; };
  if (a.kind === 'stock') {
    const rows = readStock(a.stock);
    if (!rows || !rows.length) throw new Error('no stock-data file');
    for (const r of rows) days.set(r.t, { t: r.t, c: r.c, done: true });
    note(a.stock, rows, DAY);
  } else {
    if (a.d1) {
      const d = readSeries(a.d1);
      if (d) { for (const r of d) days.set(r.t, { t: r.t, c: r.c, done: true }); note(a.d1, d, DAY); }
      else if (a.kind === 'day') throw new Error(a.d1 + ' missing');
    }
    let lastDone = days.size ? Math.max(...days.keys()) : -Infinity;
    // days after the last daily candle, from closed 4H candles (a day is complete once its 20:00 UTC candle closed)
    let cutoff = lastDone + DAY;
    if (a.h4) {
      const h4 = readSeries(a.h4);
      if (h4) {
        note(a.h4, h4, 4 * H);
        for (const r of h4) {
          if (r.t < cutoff) continue;
          const d = Math.floor(r.t / DAY) * DAY;
          const done = (r.t - d) === 20 * H;
          days.set(d, { t: d, c: r.c, done: done || (days.get(d) || {}).done || false, last: r.t + 4 * H });
        }
        if (h4.length) cutoff = Math.max(cutoff, h4[h4.length - 1].t + 4 * H);
        else if (!a.d1) throw new Error(a.h4 + ' empty');
      } else if (!a.d1) throw new Error(a.h4 + ' missing');
    }
    // newest hours (after the last 4H candle, or after the last day when there is no 4H series)
    if (a.h1) {
      const h1 = readSeries(a.h1);
      if (h1) {
        note(a.h1, h1, H);
        for (const r of h1) {
          if (r.t < cutoff) continue;
          const d = Math.floor(r.t / DAY) * DAY;
          const prev = days.get(d);
          if (prev && prev.done && a.session !== 'us') continue;
          if (prev && prev.done) continue;
          days.set(d, { t: d, c: r.c, done: (r.t - d) === 23 * H, last: r.t + H });
        }
      }
    }
  }
  const arr = [...days.values()].sort((x, y) => x.t - y.t);
  if (!arr.length) throw new Error('no data');
  // a frozen daily history extended with days from 4H: report the last full day, as Market-Data's check expects
  if (a.d1 && a.h4 && FROZEN.has(a.d1) && srcLast[a.d1]) {
    const lastDone = arr.filter(x => x.done).pop();
    srcLast[a.d1] = { built_from: lastDone ? lastDone.t : null, frozen: true, close: lastDone ? lastDone.t + DAY : null };
  }
  const last = arr[arr.length - 1];
  price = last.c;
  priceT = last.last || (last.t + DAY);
  // Stocks, metals and macro: every stored day is closed (trading dates). US S&P 500 from 1H: forming until the daily candle arrives.
  return { days: arr, price, priceT, srcLast };
}

function weekStart(t) { const d = Math.floor(t / DAY); const dow = (d + 3) % 7; return (d - dow) * DAY; } // Monday (1 Jan 1970 was a Thursday)
function buildWeeks(days, a) {
  const m = new Map();
  for (const d of days) {
    const w = weekStart(d.t);
    m.set(w, { t: w, c: d.c, lastDay: d.t, dayDone: d.done, done: false });
  }
  const arr = [...m.values()].sort((a, b) => a.t - b.t);
  const allWeek = a.cat === 'crypto' || a.cat === 'gauge'; // trade every day: the week's close is Sunday's
  for (const w of arr) {
    // a week is closed once Monday 00:00 UTC of the next week has passed and its last day is complete; for crypto and gauges
    // the newest week also needs its Sunday (one day's grace for late data), so a lagging feed can't close it on Saturday (review 20 Dec 2026)
    w.done = w.t + 7 * DAY <= NOW && (w.dayDone || w.t + 8 * DAY <= NOW) && (!allWeek || w.lastDay >= w.t + 6 * DAY || w.t + 8 * DAY <= NOW);
  }
  return arr;
}

function smaSeries(closes, n) {
  const out = new Array(closes.length).fill(null);
  let s = 0;
  for (let i = 0; i < closes.length; i++) {
    s += closes[i];
    if (i >= n) s -= closes[i - n];
    if (i >= n - 1) out[i] = s / n;
  }
  return out;
}

function analyse(bars, n, price, tf) {
  // Same rule as the owner's TradingView table (checked 15 Dec 2026 on CRYPTOCAP:TOTAL, all 7 values and dates identical):
  // the SMA uses closed candles only; "Price vs" compares the live price with it.
  const closed = bars.filter(b => b.done);
  const closes = closed.map(b => b.c);
  if (closes.length < n) return { need: n, have: closes.length };
  const s = smaSeries(closes, n);
  const sma = s[s.length - 1];
  const res = { sma, pct: (price / sma - 1) * 100, side: price >= sma ? 1 : -1 };
  let lastSide = null, cross = null;
  for (let i = n - 1; i < closes.length; i++) {
    const side = closes[i] >= s[i] ? 1 : -1;
    if (lastSide !== null && side !== lastSide) cross = { t: closed[i].lastDay != null ? closed[i].lastDay : closed[i].t, dir: side };
    lastSide = side;
  }
  res.closed_side = lastSide;
  if (cross) res.cross = cross; else res.since_start = closed[n - 1].lastDay != null ? closed[n - 1].lastDay : closed[n - 1].t;
  if (lastSide !== res.side) res.flip_now = true;
  return res;
}

/* Golden / death cross: a fast SMA against a slow SMA (20 / 50 and 50 / 200), on closed candles only, like the rest of the board.
   Returns the side now (1 = 50 above 200 = golden), the last cross, the gap in %, its change over the last 5 candles,
   an estimate of candles until a cross if the gap keeps closing at that pace, and whether the unfinished candle
   (at the latest price) already puts the 50 on the other side. */
// Pairs shown on the tab (owner 16 Dec 2026): key -> [timeframe, fast, slow]. D and W keep their 15 Dec meaning (50 / 200).
const GX_PAIRS = { Df: ['D', 20, 50], D: ['D', 50, 200], Wf: ['W', 20, 50], W: ['W', 50, 200] }, GX_RECENT_LIST = 3, GX_RECENT_DAYS = 90;
function goldenDeath(bars, price, GX_FAST, GX_SLOW) {
  const closed = bars.filter(b => b.done);
  const closes = closed.map(b => b.c);
  if (closes.length < GX_SLOW) return { need: GX_SLOW, have: closes.length };
  const F = smaSeries(closes, GX_FAST), S = smaSeries(closes, GX_SLOW);
  const at = i => closed[i].lastDay != null ? closed[i].lastDay : closed[i].t;
  const crosses = [];
  let prev = null;
  for (let i = GX_SLOW - 1; i < closes.length; i++) {
    const side = GXF.sideOf(F[i], S[i], prev); // a tie keeps the side (review 20 Dec 2026)
    if (prev !== null && side !== prev) crosses.push({ t: at(i), dir: side });
    prev = side;
  }
  const i = closes.length - 1;
  const gap = (F[i] / S[i] - 1) * 100;
  const gap5 = i - 5 >= GX_SLOW - 1 ? (F[i - 5] / S[i - 5] - 1) * 100 : null;
  const res = { fast: F[i], slow: S[i], side: prev, gap, gap5 };
  if (crosses.length) res.cross = crosses[crosses.length - 1]; else res.since_start = at(GX_SLOW - 1);
  // the last 3 crosses, and every cross of the last 90 days (the tab's longest window) if there were more
  const nRecent = Math.max(GX_RECENT_LIST, crosses.filter(c => c.t >= NOW - GX_RECENT_DAYS * DAY).length);
  res.recent = crosses.slice(-nRecent).reverse();
  // gap closing toward zero: candles to a cross at the last 5 candles' pace
  if (gap5 != null) {
    const pace = (gap - gap5) / 5;
    if (pace !== 0 && Math.sign(pace) === -Math.sign(gap)) res.eta = Math.abs(gap / pace);
  }
  // the unfinished candle at the latest price (what a live TradingView chart shows)
  const open = bars.length && !bars[bars.length - 1].done;
  if (open && price != null) {
    const sumLast = (n) => closes.slice(-(n - 1)).reduce((s, v) => s + v, 0);
    const fNow = (sumLast(GX_FAST) + price) / GX_FAST, sNow = (sumLast(GX_SLOW) + price) / GX_SLOW;
    const sideNow = GXF.sideOf(fNow, sNow, prev);
    if (sideNow !== prev) res.flip_now = sideNow;
  }
  return res;
}

function buildSum(a) {
  const parts = a.parts.map(id => buildDays(CFG.sources[id]));
  const maps = parts.map(p => new Map(p.days.map(d => [d.t, d])));
  const days = parts[0].days.filter(d => maps.every(m => m.has(d.t))).map(d => {
    const xs = maps.map(m => m.get(d.t));
    return { t: d.t, c: xs.reduce((s, x) => s + x.c, 0), done: xs.every(x => x.done), last: Math.min(...xs.map(x => x.last || x.t + DAY)) };
  });
  if (!days.length) throw new Error('no common days');
  const last = days[days.length - 1];
  return { days, price: last.c, priceT: last.last, srcLast: Object.assign({}, ...parts.map(p => p.srcLast)) };
}

const BARS = new Map(); // id -> { days, weeks } of the close-alert assets built this run
function buildAsset(a) {
  const { days, price, priceT, srcLast } = a.kind === 'sum' ? buildSum(a) : buildDays(a);
  const weeks = buildWeeks(days, a);
  if (CA.WATCH.includes(a.id)) BARS.set(a.id, { days, weeks });
  const rows = CFG.smas.map(([key, tf, n]) => Object.assign({ key, tf, n }, analyse(tf === 'D' ? days : weeks, n, price, tf)));
  const above = rows.filter(r => r.side === 1).length, have = rows.filter(r => r.side != null).length;
  const out = {
    id: a.id, name: a.name, sub: a.sub, cat: a.cat, price, price_t: priceT,
    last_day: days[days.length - 1].t, day_done: days[days.length - 1].done,
    first_day: days[0].t, above, have, rows,
    gx: Object.fromEntries(Object.entries(GX_PAIRS).map(([k, [tf, f, sl]]) => [k, goldenDeath(tf === 'D' ? days : weeks, price, f, sl)])),
    inputs: srcLast
  };
  // golden / death cross forecast for the coins in GXF.COINS (owner 20 Dec 2026, build/gxforecast.js)
  if (GXF.COINS.includes(a.id)) {
    try { const F = GXF.attach(out, days, MD, NOW); if (F) { out.gxf = F.gxf; out.gxp = { proof: F.proof, from: F.from, crosses: F.crosses }; } }
    catch (e) { console.log('::warning::' + a.id + ' cross forecast: ' + e.message); }
  }
  // cross watch: when and at what price the next cross could print (owner 20 Dec 2026, build/crosswatch.js)
  if (CW.WATCH.includes(a.id)) {
    try { const w = CW.attach(out, days, MD, NOW); if (w) out.cw = w; }
    catch (e) { console.log('::warning::' + a.id + ' cross watch: ' + e.message); }
  }
  // where the low / high landed around past crosses (owner 22 Dec 2026, build/crosswindow.js, BTC only)
  if (XW.COINS.includes(a.id)) {
    try { const w = XW.attach(out, days, MD, NOW); if (w) out.xw = w; }
    catch (e) { console.log('::warning::' + a.id + ' cross window: ' + e.message); }
  }
  // conditions 5 and 6: the full wave of the 20-day SMA on Coinbase BTCUSD (owner 31 Dec 2026, build/smacycle.js, BTC only)
  if (CY.COINS.includes(a.id)) {
    try { for (const id of CY.SERIES) if (!readSeries(id)) throw new Error(id + ' is missing'); const w = CY.attach(out, MD, NOW); if (w) out.cy = w; }
    catch (e) { console.log('::warning::' + a.id + ' SMA wave: ' + e.message); }
  }
  // conditions 7 and 8: price itself, step by step through the four daily SMAs, on the same closes (owner 31 Dec 2026, build/smaprice.js, BTC only)
  if (CP.COINS.includes(a.id)) {
    try { const w = CP.attach(out, MD, NOW); if (w) out.cp = w; }
    catch (e) { console.log('::warning::' + a.id + ' price wave: ' + e.message); }
  }
  // SMA Movement tab: days from below / above all four daily SMAs to the 50D, 100D and 200D (owner 25 Dec 2026, build/smamove.js; BTC, ETH, SOL, BNB, USDT.D, STABLE.C)
  if (SM.COINS.includes(a.id)) {
    try { const w = SM.attach(out, days, MD, NOW); if (w) out.mv = w; }
    catch (e) { console.log('::warning::' + a.id + ' SMA movement: ' + e.message); }
  }
  return out;
}

function main() {
  const prev = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : null;
  const prevById = new Map(((prev && prev.assets) || []).map(x => [x.id, x]));
  const assets = [], errors = [];
  for (const a of CFG.assets) {
    try {
      const x = buildAsset(a), old = prevById.get(a.id);
      // last good data kept: a coin whose cross forecast failed keeps the previous one
      if (GXF.COINS.includes(a.id) && !x.gxf && old && old.gxf) { x.gxf = old.gxf; x.gxp = old.gxp; x.gxf_stale = true; }
      if (XW.COINS.includes(a.id) && !x.xw && old && old.xw) x.xw = old.xw;
      if (SM.COINS.includes(a.id) && !x.mv && old && old.mv) x.mv = old.mv;
      if (CY.COINS.includes(a.id) && !x.cy && old && old.cy) x.cy = old.cy;
      if (CP.COINS.includes(a.id) && !x.cp && old && old.cp) x.cp = old.cp;
      assets.push(x);
    }
    catch (e) {
      const old = prevById.get(a.id);
      errors.push(`${a.name}: ${e.message}${old ? ' (kept the last good result)' : ''}`);
      if (old) assets.push(Object.assign({}, old, { stale_error: e.message }));
    }
  }
  const sig = crypto.createHash('sha1').update(sigParts.sort().join('\n') + JSON.stringify(CFG)).digest('hex');
  if (!FORCE && prev && prev.sig === sig) { console.log('Inputs unchanged, nothing to build.'); return 0; }
  const order = new Map(CFG.categories.map((c, i) => [c.id, i]));
  assets.sort((x, y) => (order.get(x.cat) - order.get(y.cat)) || x.name.localeCompare(y.name, 'en', { sensitivity: 'base', numeric: true }));
  const data = { generated: NOW, sig, categories: CFG.categories, smas: CFG.smas.map(s => s[0]), gx: Object.fromEntries(Object.entries(GX_PAIRS).map(([k, [tf, fast, slow]]) => [k, { tf, fast, slow }])), gxf: { coins: GXF.COINS }, cw: { coins: CW.WATCH, bt: CW.BT }, assets, errors };
  fs.writeFileSync(OUT, JSON.stringify(data));
  // freshness: newest price per category vs its limit (1H crypto 3 h; PC gauges 30 h; stocks and metals 4 days)
  const limit = { crypto: 3, gauge: 30, stock: 100, macro: 100 };
  const checks = CFG.categories.map(c => {
    const xs = assets.filter(x => x.cat === c.id);
    const oldest = xs.reduce((m, x) => Math.min(m, x.price_t), Infinity);
    return { name: c.title + ' (oldest price)', age_h: xs.length ? +((NOW - oldest) / 3600).toFixed(2) : null, limit_h: limit[c.id] };
  });
  // series list for Market-Data's Check dashboards (stock-data files are not in Market-Data, so they are left out)
  const used = new Map();
  for (const x of assets) for (const [id, v] of Object.entries(x.inputs || {})) if (id.includes('/')) used.set(id, v);
  const series = [...used.entries()].sort().map(([id, v]) => { const tf = id.split('/')[2]; return Object.assign({ series: id, tf, period_s: PER[tf], built_from: v.built_from, last_close: v.close }, v.frozen ? { frozen: true } : { rows: v.rows }); });
  const kept = assets.filter(x => x.stale_error).map(x => ({ id: x.id, why: x.stale_error }));
  fs.writeFileSync(FRESH, JSON.stringify({ generated: new Date(NOW * 1000).toISOString().replace('T', ' ').slice(0, 16) + ' UTC', checked_at: NOW, checks, series, kept }, null, 1));
  console.log(`Built ${assets.length} assets, ${errors.length} error(s).`);
  // cross watch emails: written to /tmp/crosswatch_alerts.json for the workflow's "Email the alerts" step
  try {
    const al = CW.alerts(assets, path.join(ROOT, 'history/crosswatch_alerts.json'), NOW, 'https://dashboards.mbzazad.workers.dev');
    fs.writeFileSync('/tmp/crosswatch_alerts.json', JSON.stringify(al));
    console.log(`Cross watch alerts: ${al.length}.`);
  } catch (e) { console.log('::warning::cross watch alerts: ' + e.message); }
  // close alert emails (build/closealerts.js WATCH, against their SMAs), and the test email the workflow can send on request
  try {
    const site = 'https://dashboards.mbzazad.workers.dev';
    const al = CA.alerts(assets, BARS, CFG.smas, path.join(ROOT, 'history/close_alerts.json'), site);
    fs.writeFileSync('/tmp/close_alerts.json', JSON.stringify(al));
    fs.writeFileSync('/tmp/close_alerts_test.json', JSON.stringify([CA.sample(assets, BARS, CFG.smas, site)]));
    console.log(`Close alerts: ${al.length}.`);
  } catch (e) { console.log('::warning::close alerts: ' + e.message); }
  for (const e of errors) console.log('::warning::' + e);
  return 0;
}
process.exit(main());
