/* Close alerts (owner 23 Dec 2026): an email when an asset in WATCH closes a day or a week on the other side of one of
   the board's nine SMAs. Closed candles only and the board's own rule (close >= SMA = above), so an email always matches
   "Last close across" on the card; a price that is only across for now ("not closed yet") sends nothing.
   State (history/close_alerts.json): per asset and SMA, the last closed candle checked and the side it closed on. Every candle
   after it is walked, so a late data upload still reports each close it brings. One email per build, all assets together.
   The workflow opens a GitHub issue per email (as for the cross watch) and GitHub emails it to the owner. */
'use strict';
const fs = require('fs');
const path = require('path');

const DOMINANCE = ['CRYPTOCAP_USDT.D', 'USDT.D_USDC.D']; // in % of the crypto market; coins and market caps are in $
const WATCH = [...DOMINANCE, 'CRYPTOCAP_TOTAL', 'CRYPTOCAP_TOTAL2ES', 'CRYPTOCAP_STABLE.C', 'BTC', 'ETH', 'SOL', 'BNB', 'SPX'];
const WEEKDAY = ['SPX']; // trades Monday to Friday, in index points
const DAY = 86400;

const candleDate = t => new Date(t * 1000).toLocaleDateString('en-GB', { timeZone: 'UTC', day: '2-digit', month: 'short', year: 'numeric' });
const sydney = t => new Date(t * 1000).toLocaleString('en-GB', { timeZone: 'Australia/Sydney', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
const usd = v => v >= 1e12 ? '$' + (v / 1e12).toFixed(3) + 'T' : v >= 1e9 ? '$' + (v / 1e9).toFixed(2) + 'B' : '$' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const points = v => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const numFor = id => DOMINANCE.includes(id) ? v => v.toFixed(3) + '%' : WEEKDAY.includes(id) ? points : usd;
const pct = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1) + '%';
const word = side => side > 0 ? 'above' : 'below';

/* Closed candles from the first one that has an n-SMA: [{ t, date, closeT, c, sma, side }] */
function sides(bars, n, tf) {
  const closed = bars.filter(b => b.done), out = [];
  let s = 0;
  for (let i = 0; i < closed.length; i++) {
    const b = closed[i];
    s += b.c;
    if (i >= n) s -= closed[i - n].c;
    if (i < n - 1) continue;
    const sma = s / n;
    out.push({ t: b.t, date: b.lastDay != null ? b.lastDay : b.t, closeT: b.t + (tf === 'W' ? 7 : 1) * DAY, c: b.c, sma, side: b.c >= sma ? 1 : -1 });
  }
  return out;
}

/* Changes of side on candles after seen.t, starting from the side last reported. */
function changesAfter(xs, seen) {
  const out = [];
  let side = seen.side;
  for (const x of xs) {
    if (x.t <= seen.t) continue;
    if (x.side !== side) out.push(x);
    side = x.side;
  }
  return out;
}

/* groups: [{ id, name, tables: [{ key, tf, xs, changes }] }], only assets with changes */
function email(groups, site) {
  const all = groups.flatMap(g => g.tables.flatMap(r => r.changes.map(x => ({ g, r, x }))));
  const short = ({ g, r, x }) => `${g.name} ${r.tf === 'D' ? 'daily' : 'weekly'} close ${word(x.side)} ${r.key} SMA`;
  const title = short(all[0]) + (all.length > 1 ? ` (+${all.length - 1} more)` : '') + `, ${candleDate(all[0].x.date)}`;
  const body = groups.map(g => {
    const num = numFor(g.id);
    const lines = g.tables.flatMap(r => r.changes.map(x =>
      `- ${x.side > 0 ? '▲' : '▼'} **${r.tf === 'D' ? 'Daily' : 'Weekly'} close ${word(x.side)} the ${r.key} SMA** · ${candleDate(x.date)}${WEEKDAY.includes(g.id) ? '' : ` (closed ${sydney(x.closeT)} Sydney)`}: close ${num(x.c)}, SMA ${num(x.sma)} (${pct((x.c / x.sma - 1) * 100)})`));
    const rows = g.tables.map(r => { const x = r.xs[r.xs.length - 1]; return `| ${r.key} | ${num(x.sma)} | ${num(x.c)} | ${pct((x.c / x.sma - 1) * 100)} | ${x.side > 0 ? '▲ above' : '▼ below'}${r.changes.length ? ' · **changed**' : ''} |`; });
    return `### ${g.name}\n\n${lines.join('\n')}\n\nAll SMAs at the last close (above ${g.tables.filter(r => r.xs[r.xs.length - 1].side > 0).length} of ${g.tables.length}):\n\n| SMA | SMA value | Last close | Close vs SMA | Side |\n|---|---|---|---|---|\n${rows.join('\n')}`;
  }).join('\n\n');
  const note = groups.some(g => DOMINANCE.includes(g.id)) ? 'Rising stablecoin dominance is usually bearish for crypto, falling is usually bullish. ' : '';
  return { title, body: `${body}\n\n${note}Not advice.\n${site}/sma-status/` };
}

/* bars: Map id -> { days, weeks } for the assets that built this run (one that failed is left for the next build). smas: config smas. */
/* A weekday market's newest week counts once it has its Friday, or a later candle (a holiday Friday): with a late upload the board
   would otherwise close the week on Thursday's price. */
function fullWeeks(id, b) {
  const last = b.days.length ? b.days[b.days.length - 1].t : 0;
  return WEEKDAY.includes(id) ? b.weeks.filter(w => w.lastDay >= w.t + 4 * DAY || last >= w.t + 7 * DAY) : b.weeks;
}
function tablesFor(a, bars, smas) {
  const b = bars.get(a.id);
  return b ? smas.map(([key, tf, n]) => ({ key, tf, xs: sides(tf === 'D' ? b.days : fullWeeks(a.id, b), n, tf), changes: [] })).filter(r => r.xs.length) : [];
}
function alerts(assets, bars, smas, statePath, site) {
  // no file = first run, which only records today's sides; a file that does not parse stops here rather than losing the state
  const st = fs.existsSync(statePath) ? JSON.parse(fs.readFileSync(statePath, 'utf8')) : {};
  const groups = [];
  for (const id of WATCH) {
    const a = assets.find(x => x.id === id);
    if (!a) continue;
    const tables = tablesFor(a, bars, smas);
    for (const r of tables) {
      const k = id + '|' + r.key, last = r.xs[r.xs.length - 1];
      if (st[k]) r.changes = changesAfter(r.xs, st[k]);
      if (!st[k] || last.t > st[k].t) st[k] = { t: last.t, side: last.side };
    }
    if (tables.some(r => r.changes.length)) groups.push({ id, name: a.name, tables });
  }
  fs.mkdirSync(path.dirname(statePath), { recursive: true });
  fs.writeFileSync(statePath, JSON.stringify(st, null, 1) + '\n');
  return groups.length ? [email(groups, site)] : [];
}

/* An email with each asset's newest real change of side: the workflow's test email. Reads and writes no state. */
function sample(assets, bars, smas, site) {
  const gs = WATCH.map(id => assets.find(x => x.id === id)).filter(Boolean).map(a => ({ id: a.id, name: a.name, tables: tablesFor(a, bars, smas) }));
  const flips = r => r.xs.filter((x, i) => i && x.side !== r.xs[i - 1].side);
  for (const g of gs) {
    const newest = Math.max(...g.tables.flatMap(r => flips(r).map(x => x.closeT)));
    for (const r of g.tables) r.changes = flips(r).filter(x => x.closeT === newest);
  }
  const e = email(gs.filter(g => g.tables.some(r => r.changes.length)), site);
  return { title: 'TEST: ' + e.title, body: '**This is a test of the close alert email.** It repeats the newest real change of each asset, so nothing new has happened.\n\n' + e.body };
}

module.exports = { alerts, sample, sides, changesAfter, WATCH };
