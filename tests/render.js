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
  // SMA Movement tab: every coin in the picker shows all four conditions with its own numbers, and no blanks from missing fields
  if (btc && btc.mv) {
    d.querySelector('.tabs button[data-tab="m"]').click();
    const coins = data.assets.filter(a => a.mv), el = d.getElementById('mbody');
    if (d.getElementById('mboard').classList.contains('hide') || d.querySelectorAll('#mcoin button').length !== coins.length) { console.error('SMA Movement coin picker:', d.getElementById('mcoin').textContent); process.exit(1); }
    for (const a of coins) {
      d.querySelector(`#mcoin button[data-v="${a.id}"]`).click();
      const txt = el.textContent, fail = why => { console.error(`SMA Movement ${a.name}: ${why}`); process.exit(1); };
      if (!txt.startsWith(a.name + ' now') || /undefined|NaN|null|Infinity/.test(txt)) fail(txt.slice(0, 600));
      if (a.mv.pred) { // predicted dates: a row for every running clock, each with a date
        const run = [1, 2, 3, 4].reduce((s, c) => s + Object.values(a.mv['c' + c]).filter(x => x.live).length, 0), tr = [...d.querySelectorAll('#mpred tbody tr')];
        if (tr.length < run || tr.some(r => !/\d\d \w{3} 20\d\d/.test(r.children[2].textContent))) fail(`predicted dates: ${tr.length} rows for ${run} clocks`);
      } else if (a.id === 'CRYPTOCAP_STABLE.C') fail('no predicted dates');
      for (const c of [1, 2, 3, 4]) {
        if (!txt.includes('Condition ' + c)) fail('no condition ' + c);
        for (const n of Object.keys(a.mv['c' + c])) {
          const o = a.mv['c' + c][n].all;
          if (o.n && !txt.includes(o.days + ' day')) fail(`c${c} ${n} missing`);
          if (c > 2 && o.n && !txt.includes(`${n}-week: every past case with dates (${o.n})`)) fail(`c${c} ${n}W list missing`);
        }
      }
    }
    // conditions 5 and 6 (BTC): the wave box with a chart and a date on every step, and both records
    if (btc.cy) {
      d.querySelector('#mcoin button[data-v="BTC"]').click();
      const txt = el.textContent, tr = [...d.querySelectorAll('#mwave .wt tbody tr')];
      for (const n of btc.cp ? [5, 6, 7, 8] : [5, 6]) { // the record split by market, the clock with a date on every step, every past wave
        const c = d.getElementById('mc' + n), tb = c ? [...c.querySelectorAll('table')] : [], Y = n < 7 ? btc.cy : btc.cp, run = n < 7 ? (Y.live.dir < 0 ? 5 : 6) : Y.live.dir < 0 ? 7 : 8, C = Y['c' + n], now = tb[1] ? [...tb[1].querySelectorAll('tbody tr')] : [];
        const all = tb[0] ? [...tb[0].querySelectorAll('tbody tr')].filter(r => r.children[1].textContent === 'All').map(r => +r.children[3].textContent) : [];
        if (n === run && (!/clocks? started \d\d \w{3} 20\d\d \(day \d+\)/.test(c.textContent) || Y.live.past.some((x, j) => x && +[...now[j].children].slice(-2)[0].textContent.split(' ')[0] !== x.n))) { console.error('SMA condition ' + n + ' clock wrong'); process.exit(1); }
        const plan = c && c.querySelector('.mdate');
        if (!plan || (plan.textContent.match(/\d\d \w{3} 20\d\d/g) || []).length < 4 || (n === run) !== /In play now/.test(plan.textContent)) { console.error('SMA condition ' + n + ' has no dates on top'); process.exit(1); }
        if (tb.length !== 3 || now.length < 4 || now.some(r => !/\d\d \w{3} 20\d\d/.test(r.textContent)) || tb[2].querySelectorAll('tbody tr').length !== C.list.length || C.from0.some((x, j) => all[j] !== x.med) || /undefined|NaN|null|Infinity|Invalid/.test(c.innerHTML)) { console.error('SMA condition ' + n + ' layout:', tb.length, now.length, all, C.from0.map(x => x.med)); process.exit(1); }
      }
      if (d.querySelectorAll('.mjump button').length !== (btc.cp ? 10 : 8) || [...d.querySelectorAll('.mjump button')].some(b => !d.getElementById(b.getAttribute('data-go')))) { console.error('SMA jump links broken'); process.exit(1); }
      if (!txt.includes('Condition 5') || !txt.includes('Condition 6') || d.querySelectorAll('#wch polyline').length !== 5 || !/Confirmed buy[\s\S]*Confirmed sell/.test(txt)) { console.error('SMA wave incomplete'); process.exit(1); }
      if (tr.length < 10 || tr.some(r => !/\d\d \w{3} 20\d\d/.test(r.children[1].textContent)) || /undefined|NaN|null|Infinity|Invalid/.test(d.getElementById('mwave').innerHTML)) { console.error('SMA wave steps:', tr.map(r => r.textContent)); process.exit(1); }
    } else console.log('::warning::No SMA wave numbers in data.json.');
    if (!btc.cp) console.log('::warning::No price wave numbers in data.json.');
  } else console.log('::warning::No SMA Movement numbers in data.json.');
  if (errs.length) { console.error('Page errors:', errs); process.exit(1); }
  console.log(`Render OK: ${cards.length} assets in ${names.filter(x => x.length).length} categories.`);
  process.exit(0);
}, 300);
