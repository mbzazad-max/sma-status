/* SMA Movement tab (owner 25 Dec 2026: BTC, then ETH, SOL, BNB and USDT.D the same day; STABLE.C 30 Dec 2026; the text below says BTC for any of them). Study: knowledge/claude/BTC SMA Trend Shift Time Study.md.
   Condition 1: BTC closes below its 20, 50, 100 and 200-day SMAs. How many days until it closes back above the 50D / 100D / 200D (200D added 25 Dec 2026, owner)?
   Condition 2: BTC closes above all four. How many days until it closes below the 50D / 100D / 200D?
   Condition 3 (owner 25 Dec 2026): BTC is below all four daily SMAs and below a weekly SMA. How many days until a weekly close above the 20W / 50W / 100W / 200W?
   Condition 4: BTC is above all four daily SMAs and above a weekly SMA. How many days until a weekly close below it?
   - Conditions 3 / 4: day 0 is the first daily close where both are true (the weekly SMA is the last closed week's, Monday-Sunday UTC), the clock stops
     only at a weekly close, and days are calendar days. A clock can't start on the first day a weekly SMA exists, because its real start is unknown.
   - Closed daily candles only (Coinbase BTCUSD before Binance starts, from 19 Jan 2015: earlier days have gaps).
   - Day 0 = the first close beyond all four SMAs. A clock stops at the first close on the other side of its target, and only then can the next case
     start, so each line has its own cases. Touch = the first later day whose high (condition 1) or low (condition 2) reaches the SMA.
   - ETH from 17 Aug 2017, BNB from 6 Nov 2017, SOL from 11 Aug 2020 (Binance), USDT.D from 1 Jan 2018 (the board's own days; see START in gxforecast.js),
     STABLE.C from 19 May 2025 (the board's own days; TradingView has nothing older, so there is no 100W or 200W yet and few cases).
   - Bull / bear is the crypto market's, taken from BTC, for every coin: a coin's own 60% falls also happen inside bull markets (SOL and BNB in May 2021),
     and USDT.D usually rises when crypto falls. It = cycle tops and lows on daily closes, so only known afterwards: a bear starts at an all-time-high close that is followed by a fall
     of 60%, and ends at its lowest close once price has doubled from it. The same rule finds every turn by itself. */
'use strict';
const fs = require('fs');
const path = require('path');
const XW = require('./crosswindow');
const GXF = require('./gxforecast');
const PR = require('./smapredict');
const DAY = 86400, GAUGES = ['CRYPTOCAP_USDT.D', 'CRYPTOCAP_STABLE.C'], COINS = ['BTC', 'ETH', 'SOL', 'BNB', ...GAUGES], START = Date.UTC(2015, 0, 19) / 1000 / DAY;
const NS = [20, 50, 100, 200], TARGETS = [50, 100, 200], WEEKLY = [20, 50, 100, 200], REAL = 10, MIN = 3; // REAL: days a move must last to count as "lasted"; MIN: fewest cases for a date
const FALL = 0.6, RISE = 2;

const sma = (c, n) => { const o = new Array(c.length).fill(NaN); let s = 0; for (let i = 0; i < c.length; i++) { s += c[i]; if (i >= n) s -= c[i - n]; if (i >= n - 1) o[i] = s / n; } return o; };
const quant = (v, p) => { const s = v.slice().sort((a, b) => a - b), i = (s.length - 1) * p, j = Math.floor(i); return s[j] + (s[Math.min(j + 1, s.length - 1)] - s[j]) * (i - j); };
const med = v => quant(v, 0.5);
const whole = x => { const f = Math.floor(x); return x - f === 0.5 ? f + f % 2 : Math.round(x); }; // a half goes to the even day, like the study's script
const r1 = x => Math.round(x * 10) / 10;

/* Bear markets as [top index, low index or null while it runs]. */
function bears(c) {
  const out = [];
  let top = 0, low = null, fresh = true; // low: lowest close since the top once the 60% fall has confirmed a bear; fresh: this top has had no bear yet
  for (let i = 1; i < c.length; i++) {
    if (low === null) {
      if (c[i] > c[top]) { top = i; fresh = true; }
      else if (fresh && c[i] <= c[top] * (1 - FALL)) low = i;
    } else {
      if (c[i] < c[low]) low = i;
      else if (c[i] >= c[low] * RISE) { out.push([top, low]); low = null; fresh = false; } // the next bear needs a new all-time high first
    }
  }
  if (low !== null) out.push([top, null]);
  return out;
}
const cycle = (k, c) => bears(c).map(([a, b]) => [k[a], b === null ? null : k[b]]);
/* For every day: is it a week's last day (Sunday UTC), and each weekly SMA at the last closed week (NaN before it exists). */
const isWeekEnd = k => (k + 3) % 7 === 6;
function weekly(k, c) {
  const ends = k.map((_, i) => i).filter(i => isWeekEnd(k[i])), wc = ends.map(i => c[i]), w = {};
  for (const n of WEEKLY) { const v = sma(wc, n); let p = -1; w[n] = k.map((_, i) => { if (isWeekEnd(k[i])) p++; return p < 0 ? NaN : v[p]; }); }
  return { ends, wc, w };
}

/* Cases for one target line. t = the line for every day, stops(i) = can the clock stop on day i (every day, or week ends only).
   dir -1 = below all four daily SMAs and the line, waiting for a close above it; 1 = above them, waiting for a close below it. */
function cases(s, dir, t, stops) {
  const { c, h, l, all, bear, u50 } = s, out = [], on = i => all[i] === dir && (dir < 0 ? c[i] < t[i] : c[i] > t[i]);
  for (let i = NS[NS.length - 1]; i < c.length; i++) {
    if (!on(i) || on(i - 1) || Number.isNaN(t[i - 1])) continue;
    let touch = null, j = i + 1, e = i;
    for (; j < c.length; j++) {
      if (touch === null && (dir < 0 ? h[j] >= t[j] : l[j] <= t[j])) touch = j - i;
      if (dir < 0 ? c[j] < c[e] : c[j] > c[e]) e = j; // low / peak on closes
      if (stops(j) && (dir < 0 ? c[j] > t[j] : c[j] < t[j])) break;
    }
    const done = j < c.length;
    out.push({ i, days: done ? j - i : null, touch, ext: e - i, pct: (c[e] / c[i] - 1) * 100, bear: bear[i], u50: u50[i] });
    if (!done) break;
    i = j; // the next case can start the day after the clock stopped
  }
  return out;
}
const stat = xs => xs.length ? { n: xs.length, touch: whole(med(xs.map(x => x.touch))), days: whole(med(xs.map(x => x.days))), max: Math.max(...xs.map(x => x.days)), ext: whole(med(xs.map(x => x.ext))), pct: r1(med(xs.map(x => x.pct))) } : { n: 0 };

/* Days from a close below all four to the next close above all four: the finished waits, and the one still running. */
function flips(s) {
  const done = []; let open = null;
  for (let i = NS[NS.length - 1]; i < s.all.length; i++) {
    if (open === null && s.all[i] === -1 && s.all[i - 1] !== -1) open = i;
    else if (open !== null && s.all[i] === 1) { done.push({ days: i - open, bear: s.bear[open] }); open = null; }
  }
  return { done, open };
}

/* cyc: the bear markets as [top day, low day or null] day numbers; left out, they come from the series itself (BTC). */
function series(m, cyc) {
  const k = [...m.keys()].filter(x => x >= START).sort((a, b) => a - b);
  for (let i = 1; i < k.length; i++) if (k[i] !== k[i - 1] + 1) throw new Error('missing day ' + new Date((k[i] - 1) * DAY * 1000).toISOString().slice(0, 10));
  const c = k.map(x => m.get(x).c), s = { k, c, h: k.map(x => m.get(x).h), l: k.map(x => m.get(x).l), m: {} };
  for (const n of NS) s.m[n] = sma(c, n);
  s.all = c.map((v, i) => NS.every(n => v < s.m[n][i]) ? -1 : NS.every(n => v > s.m[n][i]) ? 1 : 0); // 0 before the 200D exists (NaN)
  s.turns = cyc || cycle(k, c);
  s.bear = k.map(x => s.turns.some(([a, b]) => x > a && (b === null || x <= b)));
  Object.assign(s, weekly(k, c));
  // was the last week closed before this day under its 50-week SMA? null while there is no 50W yet
  const under = i => Number.isNaN(s.w[50][i]) ? null : c[s.ends.filter(e => e <= i).pop()] < s.w[50][i];
  s.u50 = c.map((_, i) => i ? under(i - 1) : null);
  return s;
}

/* Everything the tab shows for one condition and one line. */
function target(s, k, dir, n, wk) {
  const { c } = s, last = c.length - 1, T = i => k[i] * DAY, t = wk ? s.w[n] : s.m[n], stops = wk ? j => isWeekEnd(k[j]) : () => true;
  const all = cases(s, dir, t, stops), done = all.filter(x => x.days !== null), run = all.length && all[all.length - 1].days === null ? all[all.length - 1] : null;
  const o = { all: stat(done), bull: stat(done.filter(x => !x.bear)), bear: stat(done.filter(x => x.bear)), real: stat(done.filter(x => x.days >= REAL)), real_bear: stat(done.filter(x => x.days >= REAL && x.bear)) };
  if (run) {
    const day = last - run.i, wait = done.filter(x => x.days > day).map(x => x.days - day);
    o.live = { from: T(run.i), day, n: wait.length, of: done.length, ext_t: T(run.i + run.ext), ext: run.ext, pct: r1(run.pct) };
    if (wait.length) Object.assign(o.live, { lo: Math.min(...wait), hi: Math.max(...wait), med: whole(med(wait)) });
  }
  const p = done[done.length - 1];
  if (p) o.last = { from: T(p.i), days: p.days, end: T(p.i + p.days), ext: p.ext, ext_t: T(p.i + p.ext), pct: r1(p.pct), bear: p.bear };
  if (wk) o.list = done.map(x => [T(x.i), T(x.i + x.days), x.days, x.bear ? 1 : 0, r1(x.pct), x.ext]).reverse(); // newest first
  if (run) {
    // past days about as far from the line, on the clock's side of it (0.8 to 1.25 times today's distance), on the same side of the 20D and 200D; one per wait
    const g = i => -dir * (t[i] / c[i] - 1), side = (i, q) => c[i] > s.m[q][i], near = [];
    for (let i = NS[NS.length - 1]; i < last; i++) {
      if (!(g(last) > 0) || !(g(i) >= g(last) * 0.8 && g(i) <= g(last) * 1.25) || side(i, 20) !== side(last, 20) || side(i, 200) !== side(last, 200)) continue;
      let j = i + 1; while (j <= last && !(stops(j) && (dir < 0 ? c[j] > t[j] : c[j] < t[j]))) j++;
      if (j > last) break;
      near.push(j - i); i = j;
    }
    if (near.length >= MIN) o.live.near = { n: near.length, lo: Math.min(...near), hi: Math.max(...near) };
    // if price stayed at the last close, the day (or week end) the line has reached it (0.01% tolerance)
    const x = (wk ? s.wc : c).slice(-n), first = wk ? 7 - (k[last] + 3) % 7 - 1 || 7 : 1, step = wk ? 7 : 1;
    for (let d = 0; d < n; d++) { x.push(c[last]); const v = x.slice(-n).reduce((a, b) => a + b, 0) / n; if (dir < 0 ? v <= c[last] * 1.0001 : v >= c[last] * 0.9999) { o.live.flat = first + d * step; break; } }
  }
  if (dir > 0) { const w = done.filter(x => x.u50 === true).map(x => x.days); if (w.length) o.weak = { n: w.length, lo: Math.min(...w), hi: Math.max(...w) }; }
  return o;
}

/* cyc: see series(); dates: also work out predicted dates (build/smapredict.js). */
function build(m, cyc, dates) {
  const s = series(m, cyc), { k, c } = s, last = c.length - 1, T = i => k[i] * DAY, lines = (xs, f) => Object.fromEntries(xs.map(n => [n, f(n)]));
  const wfrom = n => { const i = s.w[n].findIndex(v => !Number.isNaN(v)); return i < 0 ? null : T(i); };
  const out = { t: T(last), price: c[last], side: s.all[last], sma: lines(NS, n => s.m[n][last]), smaw: lines(WEEKLY, n => Number.isNaN(s.w[n][last]) ? null : s.w[n][last]), wfrom: lines(WEEKLY, wfrom), from: T(NS[NS.length - 1]),
    bears: s.turns.filter(([, b]) => b === null || b >= k[0]).map(([a, b]) => [a * DAY, b === null ? null : b * DAY]), bear_now: s.bear[last], under50w: s.u50[last], real: REAL,
    c1: lines(TARGETS, n => target(s, k, -1, n, false)), c2: lines(TARGETS, n => target(s, k, 1, n, false)),
    c3: lines(WEEKLY, n => target(s, k, -1, n, true)), c4: lines(WEEKLY, n => target(s, k, 1, n, true)) };
  const f = flips(s), bull = f.done.filter(x => !x.bear).map(x => x.days), bear = f.done.filter(x => x.bear).map(x => x.days).sort((a, b) => a - b);
  out.flip = { bull: bull.length ? whole(med(bull)) : null, bull_n: bull.length, bear, bear_med: bear.length ? whole(med(bear)) : null, day: f.open === null ? null : last - f.open };
  if (dates) {
    const clocks = [];
    for (const [c4, dir, wk, xs] of [['c1', -1, false, TARGETS], ['c2', 1, false, TARGETS], ['c3', -1, true, WEEKLY], ['c4', 1, true, WEEKLY]]) for (const n of xs) {
      const t = wk ? s.w[n] : s.m[n];
      if (!Number.isNaN(t[last])) clocks.push({ key: c4 + '_' + n, dir, n, wk, running: !!out[c4][n].live, cases: cases(s, dir, t, wk ? j => isWeekEnd(k[j]) : () => true) });
    }
    out.pred = PR.predict(s, clocks);
  }
  return out;
}
/* A gauge's closed days: the board's own closes, with each day's high and low from the first file that has the day (daily if there is one, then 4H, then 1H). */
function gauge(id, days, md) {
  const hl = new Map();
  let from = -Infinity; // first second not covered by the files read so far
  for (const [tf, len] of [['1D', DAY], ['4H', 4 * 3600], ['1H', 3600]]) {
    const file = path.join(md, 'data', 'tv', id + '_' + tf + '.csv');
    if (tf === '1D' && !fs.existsSync(file)) continue; // STABLE.C has no daily file
    let end = from;
    for (const line of fs.readFileSync(file, 'utf8').split('\n').slice(1)) {
      const p = line.split(',').map(Number);
      if (p.length < 5 || !p.slice(0, 5).every(Number.isFinite) || p[0] < from) continue;
      const d = Math.floor(p[0] / DAY), x = hl.get(d);
      hl.set(d, x ? { h: Math.max(x.h, p[2]), l: Math.min(x.l, p[3]) } : { h: p[2], l: p[3] });
      end = Math.max(end, p[0] + len);
    }
    from = end;
  }
  return new Map(days.filter(x => x.done && x.t >= (GXF.START[id] || -Infinity)).map(x => { const d = Math.floor(x.t / DAY); return [d, Object.assign({ c: x.c }, hl.get(d))]; }));
}
/* The tab's data for a coin, or null when the coin is not on the tab. */
function attach(asset, days, md, now) {
  if (!COINS.includes(asset.id)) return null;
  const btc = XW.candles(md, 'BTC', now);
  if (asset.id === 'BTC') return build(btc);
  const k = [...btc.keys()].filter(x => x >= START).sort((a, b) => a - b);
  return build(GAUGES.includes(asset.id) ? gauge(asset.id, days, md) : XW.candles(md, asset.id, now), cycle(k, k.map(x => btc.get(x).c)), PR.COINS.includes(asset.id));
}
module.exports = { attach, build, bears, COINS };
