/* Cross watch: when and at what price the next golden / death cross could print (owner 20 Dec 2026, BTC first; the other 9 forecast coins added the same evening).
   For each pair (daily 20/50, daily 50/200, weekly 20/50, weekly 50/200), on closed candles:
   - Trigger price: the close that puts the fast SMA on the slow SMA k candles ahead if price holds there,
     x = (S_slow / s - S_fast / f) / (k (1/f - 1/s)), the sums being the closes still in each window then.
     Checked on the candle before every past BTC cross: 124 of 124 closed beyond the 1-candle trigger.
   - Monte Carlo: 5,000 paths bootstrapped from the last 365 candles' log returns (seeded, so one build gives one answer);
     chance of a cross by each candle, the likely candle, and the cross price (median, 10-90%).
   Backtest 2014-2026 (knowledge/claude/BTC Cross Price Forecast.md): daily 20/50 cross price median error 1.0% (1 day
   ahead), 2.8% (3 d), 3.6% (5 d), 3.9% (7 d); daily 50/200 1.6 / 5.0 / 4.0 / 4.0%. "Chance within 7 days" is calibrated
   (said 95% -> 97% happened; said <5% -> 0%). The cross price forecast is about as good as today's close: the edge is timing.
   Alerts (history/crosswatch_alerts.json): one email when the chance of a cross within 7 days (daily) or this week
   (weekly) reaches 60%, once per episode; one when the cross prints, with the predicted vs actual price. */
'use strict';
const fs = require('fs');
const path = require('path');
const GXF = require('./gxforecast');
const DAY = 86400;
const WATCH = GXF.COINS; // BTC, ETH, BNB, SOL, XRP, LINK, AAVE, XLM, ARB, UNI
/* Backtest per coin and pair on its own Market-Data history (knowledge/claude/crossprice/multi.py, 20 Dec 2026):
   n = past crosses (the trigger matched all 908), e1 / e7 = median cross-price error 1 / 7 candles ahead (%),
   hit = how often a 60%+ "cross within 7 days" call came true (%). */
const BT = {"BTC":{"Df":{"n":94,"e1":1.0,"e7":3.9,"hit":94},"D":{"n":21,"e1":1.5,"e7":3.7,"hit":95},"Wf":{"n":7,"e1":8.4},"W":{"n":2,"e1":8.0},"from":"2014"},"ETH":{"Df":{"n":62,"e1":1.4,"e7":5.2,"hit":91},"D":{"n":19,"e1":1.7,"e7":5.6,"hit":96},"Wf":{"n":11,"e1":5.6},"W":{"n":5,"e1":1.9},"from":"2017"},"BNB":{"Df":{"n":67,"e1":1.3,"e7":3.9,"hit":93},"D":{"n":25,"e1":1.1,"e7":5.0,"hit":97},"Wf":{"n":10,"e1":6.8},"W":{"n":2,"e1":3.3},"from":"2017"},"SOL":{"Df":{"n":44,"e1":1.7,"e7":5.3,"hit":97},"D":{"n":13,"e1":1.8,"e7":7.8,"hit":95},"Wf":{"n":6,"e1":10.4},"W":{"n":1,"e1":6.9},"from":"2020"},"XRP":{"Df":{"n":99,"e1":1.9,"e7":5.0,"hit":92},"D":{"n":35,"e1":2.6,"e7":6.2,"hit":95},"Wf":{"n":14,"e1":5.2},"W":{"n":4,"e1":2.3},"from":"2013"},"LINK":{"Df":{"n":66,"e1":2.3,"e7":5.7,"hit":95},"D":{"n":17,"e1":2.3,"e7":7.3,"hit":88},"Wf":{"n":12,"e1":9.6},"W":{"n":2,"e1":14.0},"from":"2019"},"AAVE":{"Df":{"n":45,"e1":2.4,"e7":7.1,"hit":93},"D":{"n":13,"e1":1.5,"e7":9.6,"hit":100},"Wf":{"n":6,"e1":7.3},"W":{"n":2,"e1":10.2},"from":"2020"},"XLM":{"Df":{"n":70,"e1":2.5,"e7":5.6,"hit":93},"D":{"n":24,"e1":2.9,"e7":7.4,"hit":93},"Wf":{"n":6,"e1":9.2},"W":{"n":3,"e1":1.8},"from":"2018"},"ARB":{"Df":{"n":24,"e1":1.7,"e7":5.8,"hit":93},"D":{"n":7,"e1":1.6,"e7":7.9,"hit":89},"Wf":{"n":2,"e1":2.1},"W":{"n":0},"from":"2023"},"UNI":{"Df":{"n":38,"e1":2.2,"e7":4.4,"hit":85},"D":{"n":20,"e1":1.4,"e7":3.8,"hit":91},"Wf":{"n":8,"e1":7.0},"W":{"n":2,"e1":4.6},"from":"2020"}};
const PAIRS = { Df: ['D', 20, 50, 'Daily 20 / 50'], D: ['D', 50, 200, 'Daily 50 / 200'], Wf: ['W', 20, 50, 'Weekly 20 / 50'], W: ['W', 50, 200, 'Weekly 50 / 200'] };
const N = 5000, LOOK = 365, H = { D: 7, W: 4 }, ALERT_P = 60;

function rngOf(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const mean = (v, a, b) => { let s = 0; for (let i = a; i < b; i++) s += v[i]; return s / (b - a); };
function trigger(v, f, s, k) {
  const i = v.length - 1;
  let sf = 0, ss = 0;
  for (let j = i + k - f + 1; j <= i; j++) sf += v[j];
  for (let j = i + k - s + 1; j <= i; j++) ss += v[j];
  return (ss / s - sf / f) / (k * (1 / f - 1 / s));
}
function q(xs, p) { if (!xs.length) return null; const k = (xs.length - 1) * p, f = Math.floor(k), c = Math.min(f + 1, xs.length - 1); return xs[f] + (xs[c] - xs[f]) * (k - f); }

/* v: closed closes (oldest first), t: their dates (day, or the week's last day). Returns the watch for one pair. */
function watchPair(v, t, f, s, h, step, seed) {
  const i = v.length - 1;
  if (v.length < Math.max(s + 2, 60)) return null;
  const fast = mean(v, i - f + 1, i + 1), slow = mean(v, i - s + 1, i + 1), side = fast >= slow ? 1 : -1;
  const rets = []; for (let j = Math.max(1, i - LOOK + 1); j <= i; j++) rets.push(Math.log(v[j] / v[j - 1]));
  const rnd = rngOf(seed), hits = new Array(h + 1).fill(0), prices = [], steps = [];
  const win = v.slice(i - s + 1); // last s closes
  for (let n = 0; n < N; n++) {
    const w = win.slice(); let sf = 0, ss = 0;
    for (let j = w.length - f; j < w.length; j++) sf += w[j];
    for (let j = 0; j < w.length; j++) ss += w[j];
    let p = v[i];
    for (let k = 1; k <= h; k++) {
      p *= Math.exp(rets[Math.floor(rnd() * rets.length)]);
      w.push(p);
      sf += p - w[w.length - 1 - f]; ss += p - w[w.length - 1 - s];
      if ((sf / f >= ss / s ? 1 : -1) !== side) { hits[k]++; prices.push(p); steps.push(k); break; }
    }
  }
  prices.sort((a, b) => a - b); steps.sort((a, b) => a - b);
  let cum = 0; const by = [];
  for (let k = 1; k <= h; k++) { cum += hits[k]; by.push({ k, t: t[i] + k * step, p: Math.round(cum / N * 100), trig: trigger(v, f, s, k) }); }
  return {
    side, next: -side, fast, slow, gap: (fast / slow - 1) * 100, last: v[i], last_t: t[i], by,
    p_cross: Math.round(prices.length / N * 100),
    price: prices.length ? { p10: q(prices, 0.1), p50: q(prices, 0.5), p90: q(prices, 0.9) } : null,
    likely_t: steps.length ? t[i] + Math.round(q(steps, 0.5)) * step : null
  };
}

function attach(asset, days, md, now) {
  if (!WATCH.includes(asset.id)) return null;
  const hist = GXF.history(days, md, asset.id);
  const T = hist.map(d => d.t), V = hist.map(d => d.c);
  const wm = new Map(); hist.forEach(d => wm.set(GXF.weekStart(d.t), d));
  const wk = [...wm.entries()].filter(([w]) => w + 7 * DAY <= now).sort((a, b) => a[0] - b[0]).map(([, d]) => d);
  const seed = Math.floor(T[T.length - 1] / DAY);
  const out = {};
  for (const [key, [tf, f, s]] of Object.entries(PAIRS)) {
    const W = tf === 'W';
    out[key] = watchPair(W ? wk.map(d => d.c) : V, W ? wk.map(d => d.t) : T, f, s, H[tf], (W ? 7 : 1) * DAY, seed + f * 1000 + s);
  }
  return out;
}

/* Alerts for every watched asset. state: { episodes: {key: {...}}, log: [] }. Returns new alerts [{title, body}]. */
function btLine(id, key) {
  const b = (BT[id] || {})[key];
  if (!b || !b.n) return 'Backtest: too few past crosses on this pair to test.';
  return `Backtest on ${id}'s own history since ${BT[id].from} (${b.n} past crosses, trigger exact on all): cross price median error ${b.e1}% one ${key[0] === 'W' ? 'week' : 'day'} ahead` +
    (b.e7 != null ? `, ${b.e7}% at 7 days; 60%+ calls came true ${b.hit}% of the time.` : '.');
}
function alerts(assets, statePath, now, site) {
  let st = { episodes: {}, log: [] };
  try { st = JSON.parse(fs.readFileSync(statePath, 'utf8')); } catch (e) { /* first run */ }
  const fmt = v => v == null ? '–' : v >= 1000 ? '$' + Math.round(v).toLocaleString('en-US') : '$' + v.toFixed(v >= 1 ? 2 : 4);
  const dd = t => new Date(t * 1000).toISOString().slice(0, 10);
  const out = [];
  for (const a of assets) {
    if (!a.cw) continue;
    for (const [key, [tf, , , label]] of Object.entries(PAIRS)) {
      const w = a.cw[key], G = (a.gx || {})[key];
      if (!w || !G) continue;
      const name = (dir) => dir > 0 ? 'golden cross' : 'death cross';
      // the episode = the current side since its last cross
      const since = G.cross ? G.cross.t : 'start';
      const ek = `${a.id}|${key}|${since}`;
      const ep = st.episodes[ek] || (st.episodes[ek] = { side: w.side, warned: null });
      const horizon = tf === 'D' ? w.by[w.by.length - 1] : w.by[0];
      if (!ep.warned && horizon.p >= ALERT_P) {
        ep.warned = { at: now, p: horizon.p, price: w.price, likely_t: w.likely_t, by: w.by.map(b => ({ t: b.t, p: b.p, trig: b.trig })) };
        const rows = w.by.map(b => `| ${dd(b.t)} | ${b.p}% | ${fmt(b.trig)} |`).join('\n');
        out.push({ title: `${a.name} ${label}: ${name(w.next)} likely ${tf === 'D' ? 'within 7 days' : 'this week'} (${horizon.p}%)`, body:
`**${a.name} ${label} ${name(w.next)}: ${horizon.p}% chance ${tf === 'D' ? 'within 7 days' : 'at this week\'s close'}.**

Last close ${fmt(w.last)} (${dd(w.last_t)}). Fast ${fmt(w.fast)} vs slow ${fmt(w.slow)}, gap ${w.gap.toFixed(2)}%.
Likely cross: ${w.likely_t ? dd(w.likely_t) : '–'} at about ${fmt(w.price && w.price.p50)} (80% range ${fmt(w.price && w.price.p10)} – ${fmt(w.price && w.price.p90)}).

| ${tf === 'D' ? 'Day' : 'Week ending'} | Chance by then | Trigger close if price holds there |
|---|---|---|
${rows}

${btLine(a.id, key)} Not advice.
${site}/sma-status/#crosses` });
      }
      // the cross printed: compare with the warning
      if (G.cross && G.cross.t > (st.last_seen && st.last_seen[a.id + '|' + key] || 0) && now - G.cross.t <= 3 * DAY) {
        const prevKeys = Object.keys(st.episodes).filter(k => k.startsWith(`${a.id}|${key}|`) && k !== ek);
        const prev = prevKeys.length ? st.episodes[prevKeys.sort().pop()] : null;
        const W = prev && prev.warned;
        const actual = a.price;
        if (st.last_seen && st.last_seen[a.id + '|' + key] != null) out.push({ title: `${a.name} ${label}: ${name(G.cross.dir)} printed ${dd(G.cross.t)}`, body:
`**${a.name} ${label} ${name(G.cross.dir)} closed on ${dd(G.cross.t)}.**

${W ? `Warned on ${dd(W.at)} (${W.p}%): likely ${W.likely_t ? dd(W.likely_t) : '–'} at about ${fmt(W.price && W.price.p50)} (80% ${fmt(W.price && W.price.p10)} – ${fmt(W.price && W.price.p90)}).` : 'No early warning was sent for this cross (it never reached 60% within the window).'}
Price now ${fmt(actual)}. Next: the 30 / 60 / 90-day ranges are in the Claude forecast column.
${site}/sma-status/#crosses` });
      }
      st.last_seen = st.last_seen || {};
      if (G.cross) st.last_seen[a.id + '|' + key] = Math.max(st.last_seen[a.id + '|' + key] || 0, G.cross.t);
    }
  }
  st.log = (st.log || []).concat(out.map(x => ({ at: now, title: x.title }))).slice(-500);
  fs.mkdirSync(path.dirname(statePath), { recursive: true });
  fs.writeFileSync(statePath, JSON.stringify(st, null, 1));
  return out;
}
module.exports = { attach, alerts, watchPair, trigger, WATCH, PAIRS, BT };
