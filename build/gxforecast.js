/* Golden / death cross forecast for BTC (owner 20 Dec 2026) and ETH, BNB, SOL, XRP (owner 20 Dec 2026, 18:18 Sydney), LINK, AAVE, XLM, ARB, UNI (owner 20 Dec 2026, 18:36 Sydney),
   USDT.D (Tether dominance, owner 21 Dec 2026 10:00 Sydney: a gauge in %, not a coin; a rising USDT.D is usually bearish for crypto),
   and every other crypto, stock and metal on the board (owner 20 Dec 2026, scheduled run 22 Dec 2026; market gauges other than USDT.D left out).
   Stocks and metals trade on weekdays only: their candles are trading days, a horizon of h days is the last close on or before
   the date h calendar days later, and a week closes on its last trading day.
   For a cross on one of these coins that just happened (last 90 days) or could happen next, gives price ranges 30, 60 and 90 days out.
   How: every earlier cross of that coin, same pair and direction (daily 20/50, daily 50/200, weekly 20/50, weekly 50/200),
   blended with an average day of that coin so a small sample can't swing it too far (n past crosses get weight n / (n + 10)).
   Ranges are the 10 / 25 / 50 / 75 / 90% points of what followed; "up" is the share that ended higher.
   History: the coin's Binance USDT daily from Market-Data (USDT.D: the board's own days = TradingView CRYPTOCAP 1D from Mar 2015, then 4H/1H); for BTC, Coinbase BTCUSD daily (Market-Data tv, from Dec 2014)
   before Binance starts (17 Aug 2017), and for XRP, Bitstamp XRPUSD daily (Market-Data tv) before Binance starts (May 2018).
   Proof test: walk-forward, each past cross forecast using only what was known on its day (crosses whose horizon had
   passed, days whose outcome had passed). Result on 20 Dec 2026: ranges well calibrated, no up/down edge over "always up";
   regime filters (bull/bear year, price vs 365D SMA, weekly 20/50 side) tested and made it worse, so they are off. */
'use strict';
const fs = require('fs');
const path = require('path');
const DAY = 86400;
const HZ = [30, 60, 90], QS = [0.1, 0.25, 0.5, 0.75, 0.9], K = 10, LIVE_DAYS = 90;
const COINS = ['BTC', 'ETH', 'BNB', 'SOL', 'XRP', 'LINK', 'AAVE', 'XLM', 'ARB', 'UNI', 'CRYPTOCAP_USDT.D',
  // added 22 Dec 2026, each backtested on its own history first (knowledge/claude/Cross Forecast All Assets Backtest.md)
  'ADA', 'AVAX', 'DOGE', 'ENA', 'FET', 'ICP', 'INJ', 'JUP', 'LDO', 'LTC', 'NEAR', 'ONDO', 'PEPE', 'RAY',
  'RENDER', 'SHIB', 'SUI', 'TAO', 'TRX', 'WIF', 'WLD', 'ZEC',
  'SPX', 'CBA', 'BHP', 'AAPL', 'AMZN', 'AVGO', 'BMNR', 'DELL', 'GOOGL', 'HOOD', 'IBM', 'INTC', 'META', 'MSFT', 'MSTR', 'NVDA', 'ORCL', 'TSLA',
  'TVC_GOLD', 'TVC_SILVER'];
/* Left out (22 Dec 2026): too little history to backtest a single cross. GRAM (Binance from Jul 2026), HYPE (Sep 2026), SPCX (Jun 2026),
   ASTER (Oct 2025) and PUMP (Sep 2025): no past cross with a year of history before it. Add them once they have about two years. */
/* Weekday markets (stocks, metals): no weekend candles. Everything else trades every day. */
const WEEKDAY_CATS = ['stock', 'macro'];
const weekdayOnly = asset => !!asset && WEEKDAY_CATS.includes(asset.cat);
const EXT = { BTC: 'COINBASE_BTCUSD', XRP: 'BITSTAMP_XRPUSD' }; // older daily history in Market-Data tv/, used before Binance starts
/* USDT.D starts 1 Jan 2018 (owner 21 Dec 2026): before that Tether was under 0.5% of the market and growing from nothing, which made every
   range far too wide (proof test, 90 days: wide range held 91% from 2015, 81% from 2018). */
const START = { 'CRYPTOCAP_USDT.D': Date.UTC(2018, 0, 1) / 1000 };
const PAIRS = { Df: ['D', 20, 50], D: ['D', 50, 200], Wf: ['W', 20, 50], W: ['W', 50, 200] };

function readCsv(file) {
  if (!fs.existsSync(file)) return [];
  const out = [];
  for (const line of fs.readFileSync(file, 'utf8').split('\n').slice(1)) {
    const p = line.split(',');
    const t = +p[0], c = +p[4];
    if (Number.isFinite(t) && Number.isFinite(c) && line.trim()) out.push({ t: Math.floor(t / DAY) * DAY, c });
  }
  return out.sort((a, b) => a.t - b.t);
}
function sma(v, n) {
  const o = new Array(v.length).fill(null); let s = 0;
  for (let i = 0; i < v.length; i++) { s += v[i]; if (i >= n) s -= v[i - n]; if (i >= n - 1) o[i] = s / n; }
  return o;
}
const weekStart = t => t - ((new Date(t * 1000).getUTCDay() + 6) % 7) * DAY;
/* Closed weeks (Monday to Sunday UTC, dated by their last day). The newest week also needs its Sunday close, with one day's
   grace for late data, so a lagging feed can't close a week on Saturday's price (review 20 Dec 2026). */
function closedWeeks(hist, now, wd) {
  const wm = new Map();
  hist.forEach(d => wm.set(weekStart(d.t), d));
  // weekday markets: the week's last trading day is Friday (a Friday holiday waits for the grace day)
  const lastDay = wd ? 4 : 6;
  return [...wm.entries()].filter(([w, d]) => w + 7 * DAY <= now && (d.t >= w + lastDay * DAY || w + 8 * DAY <= now)).sort((a, b) => a[0] - b[0]).map(([, d]) => d);
}
/* Side of fast vs slow; a tie (to 1e-9) keeps the previous side, so a cross needs the fast SMA strictly past the slow one. */
const sideOf = (a, b, prev) => { const d = a - b; if (Math.abs(d) <= 1e-9 * Math.abs(b)) return prev != null ? prev : 1; return d > 0 ? 1 : -1; };

/* days: the board's own BTC days ({t, c, done}); md: Market-Data dir; now: build time. */
function history(days, md, id) {
  const bin = days.filter(d => d.done && !(d.t < (START[id] || -Infinity))).map(d => ({ t: d.t, c: d.c }));
  const first = bin.length ? bin[0].t : Infinity;
  const ext = EXT[id] ? readCsv(path.join(md, 'data', 'tv', EXT[id] + '_1D.csv')).filter(r => r.t < first && r.c > 0) : [];
  return ext.concat(bin);
}
function crossesOf(hist, now, wd) {
  const C = hist.map(d => d.c), T = hist.map(d => d.t);
  // weeks: Monday to Sunday UTC, dated by their last day, closed only
  const wk = closedWeeks(hist, now, wd);
  const out = [];
  for (const [key, [tf, f, s]] of Object.entries(PAIRS)) {
    const bars = tf === 'D' ? hist : wk, v = bars.map(b => b.c), A = sma(v, f), B = sma(v, s);
    let p = null;
    for (let i = 0; i < v.length; i++) {
      if (A[i] == null || B[i] == null) continue;
      const q = sideOf(A[i], B[i], p);
      if (p !== null && p !== q) out.push({ key, dir: q, t: bars[i].t, c: bars[i].c });
      p = q;
    }
  }
  return { out: out.sort((a, b) => a.t - b.t), C, T };
}
/* wd: weekday market (stocks, metals). Needs 400 closed candles. */
function makeEngine(days, md, now, id, wd) {
  const hist = history(days, md, id);
  if (hist.length < 400) return null;
  const { out: xs, C, T } = crossesOf(hist, now, wd);
  const at = new Map(T.map((t, i) => [t, i]));
  // index of the last candle on or before t (weekday markets: a weekend or holiday target uses the close before it), within the history
  const onOrBefore = t => { if (t > T[T.length - 1] || t < T[0]) return null; let lo = 0, hi = T.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (T[m] <= t) lo = m; else hi = m - 1; } return lo; };
  const ret = (t, h) => { const i = at.get(t), j = wd ? onOrBefore(t + h * DAY) : at.get(t + h * DAY); return i == null || j == null ? null : Math.log(C[j] / C[i]); };
  xs.forEach(x => { x.r = {}; HZ.forEach(h => { x.r[h] = ret(x.t, h); }); });
  // average-day returns, every 3rd day, with the day the outcome became known
  const base = {};
  HZ.forEach(h => { base[h] = []; for (let i = 0; i < T.length; i += 3) { const r = ret(T[i], h); if (r != null) base[h].push({ known: T[i] + h * DAY, r }); } });
  function forecast(key, dir, t, price) {
    const res = { n: 0, h: {} };
    for (const h of HZ) {
      const an = xs.filter(x => x.key === key && x.dir === dir && x.t + h * DAY <= t && x.r[h] != null).map(x => x.r[h]);
      const bs = base[h].filter(b => b.known <= t).map(b => b.r);
      const n = an.length, w = bs.length ? n / (n + K) : 1;
      if (!n && !bs.length) return null;
      const pts = an.map(r => [r, w / n]).concat(bs.map(r => [r, (1 - w) / bs.length])).sort((a, b) => a[0] - b[0]);
      const q = {}; let cum = 0;
      for (const [r, wt] of pts) { cum += wt; for (const p of QS) if (q[p] == null && cum >= p - 1e-12) q[p] = r; }
      QS.forEach(p => { if (q[p] == null) q[p] = pts[pts.length - 1][0]; });
      const up = pts.reduce((s, [r, wt]) => s + (r > 0 ? wt : 0), 0);
      res.n = n;
      res.h[h] = { t: t + h * DAY, p10: price * Math.exp(q[0.1]), p25: price * Math.exp(q[0.25]), p50: price * Math.exp(q[0.5]), p75: price * Math.exp(q[0.75]), p90: price * Math.exp(q[0.9]), up: Math.round(up * 100) };
    }
    return res;
  }
  function proof() {
    const start = T[0] + 565 * DAY, s = {};
    for (const key of Object.keys(PAIRS).concat('all')) {
      s[key] = {};
      for (const h of HZ) {
        let n = 0, in80 = 0, in50 = 0, call = 0, upN = 0;
        for (const x of xs) {
          if (x.t < start || (key !== 'all' && x.key !== key) || x.r[h] == null) continue;
          const f = forecast(x.key, x.dir, x.t, x.c); if (!f) continue;
          const F = f.h[h], a = x.c * Math.exp(x.r[h]);
          n++; in80 += a >= F.p10 && a <= F.p90; in50 += a >= F.p25 && a <= F.p75; call += (F.up > 50) === (a > x.c); upN += a > x.c;
        }
        if (n) s[key][h] = { n, in80: Math.round(in80 / n * 100), in50: Math.round(in50 / n * 100), call: Math.round(call / n * 100), always_up: Math.round(upN / n * 100) };
      }
    }
    return s;
  }
  return { forecast, proof, closeOn: t => { const i = at.get(t); return i == null ? null : C[i]; }, ret, from: T[0], crosses: xs.length };
}

/* Adds a.gxf (forecasts) and a.gxp (proof test) to a coin in COINS: per pair, the forecast for its last cross if within 90 days ("cross"), and for the
   cross that could come next ("next", from the latest price, for every pair: the Claude forecast box shows it for every coin). */
function attach(asset, days, md, now) {
  if (!COINS.includes(asset.id)) return null;
  const E = makeEngine(days, md, now, asset.id, weekdayOnly(asset));
  if (!E) return null;
  const gxf = {};
  for (const key of Object.keys(PAIRS)) {
    const G = asset.gx[key]; if (!G || G.side == null) continue;
    const o = {};
    if (G.cross && now - G.cross.t <= LIVE_DAYS * DAY) {
      const t = G.cross.t; // weekly crosses are dated by their last day, like the board and the engine
      const price = E.closeOn(t);
      const f = price && E.forecast(key, G.cross.dir, t, price);
      if (f) {
        HZ.forEach(h => { const r = E.ret(t, h); f.h[h].actual = r == null ? null : price * Math.exp(r); });
        o.cross = Object.assign({ t, dir: G.cross.dir, price }, f);
      }
    }
    { // always: the combined Claude forecast box shows the next cross for every coin and pair

      const t = Math.floor(now / DAY) * DAY, f = E.forecast(key, -G.side, t, asset.price);
      if (f) o.next = Object.assign({ t, dir: -G.side, price: asset.price }, f);
    }
    if (o.cross || o.next) gxf[key] = o;
  }
  return { gxf, proof: E.proof(), from: E.from, crosses: E.crosses };
}
module.exports = { attach, makeEngine, history, crossesOf, weekStart, closedWeeks, sideOf, weekdayOnly, COINS, START };
