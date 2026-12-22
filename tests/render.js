/* Opens public/index.html in jsdom with the built data.json and checks every asset card renders with all SMA rows, the Golden / Death cross tab renders every asset, and there are no errors. */
'use strict';
const fs = require('fs'), path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const dir = path.join(__dirname, '..', 'public');
const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8').replace('<script src="cloud.js"></script>', '');
const data = JSON.parse(fs.readFileSync(path.join(dir, 'data.json'), 'utf8'));
const errs = [];
const vc = new VirtualConsole(); vc.on('jsdomError', e => errs.push(String(e.message || e))); vc.on('error', e => errs.push(String(e)));
const dom = new JSDOM(html, { runScripts: 'dangerously', virtualConsole: vc, url: 'https://example.test/sma-status/',
  beforeParse(w) { w.fetch = () => Promise.resolve({ ok: true, json: () => Promise.resolve(data) }); w.scrollTo = () => {}; } });
setTimeout(() => {
  const d = dom.window.document;
  const cards = d.querySelectorAll('.card');
  const bad = [...cards].filter(c => c.querySelectorAll('tbody tr').length !== data.smas.length);
  if (errs.length) { console.error('Page errors:', errs); process.exit(1); }
  if (cards.length !== data.assets.length) { console.error(`Cards ${cards.length} != assets ${data.assets.length}`); process.exit(1); }
  if (bad.length) { console.error('Cards without all SMA rows:', bad.map(c => c.id)); process.exit(1); }
  // category order, then alphabetical
  const names = data.categories.map(c => [...d.querySelectorAll(`.card[data-cat="${c.id}"] .nm`)].map(n => n.textContent));
  for (const xs of names) { const s = [...xs].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base', numeric: true })); if (s.join() !== xs.join()) { console.error('Not alphabetical:', xs); process.exit(1); } }
  // Golden / Death cross tab: every asset in "All assets", weekly view too
  d.querySelector('.tabs button[data-tab="x"]').click();
  const xsecs = d.querySelectorAll('#xboard .xsec');
  if (xsecs.length !== 3) { console.error('Cross tab sections:', xsecs.length); process.exit(1); }
  const allA = xsecs[2].querySelectorAll('td.a').length;
  if (allA !== data.assets.length) { console.error(`Cross tab assets ${allA} != ${data.assets.length}`); process.exit(1); }
  for (const v of ['Df', 'Wf', 'W']) {
    d.querySelector(`#xtf button[data-v="${v}"]`).click();
    if (d.querySelectorAll('#xboard .xsec')[2].querySelectorAll('td.a').length !== data.assets.length) { console.error(`Cross view ${v} incomplete`); process.exit(1); }
  }
  // low / high timing column: BTC only, in every view it has data for
  const btc = data.assets.find(a => a.id === 'BTC');
  if (btc && btc.xw) for (const v of ['Df', 'D', 'Wf', 'W']) {
    d.querySelector(`#xtf button[data-v="${v}"]`).click();
    const all = d.querySelectorAll('#xboard .xsec')[2], n = all.querySelectorAll('td.fc').length;
    if (n !== 1 || !/past|before or on the day/.test(all.querySelector('td.fc').textContent)) { console.error(`Low / high timing column in ${v}: ${n} cells`); process.exit(1); }
  }
  if (errs.length) { console.error('Page errors:', errs); process.exit(1); }
  console.log(`Render OK: ${cards.length} assets in ${names.filter(x => x.length).length} categories.`);
  process.exit(0);
}, 300);
