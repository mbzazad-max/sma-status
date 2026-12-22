/* Cross watch: when and at what price the next golden / death cross could print (owner 20 Dec 2026, BTC first; the other 9 forecast coins added the same evening).
   For each pair (daily 20/50, daily 50/200, weekly 20/50, weekly 50/200), on closed candles:
   - Trigger price: the close that puts the fast SMA on the slow SMA k candles ahead if price holds there,
     x = (S_slow / s - S_fast / f) / (k (1/f - 1/s)), the sums being the closes still in each window then.
     It is exact by construction (checked numerically on all 216 live triggers, 20 Dec 2026).
   - Monte Carlo: 5,000 paths bootstrapped from the last 365 candles' log returns (seeded, so one build gives one answer);
     chance of a cross by each candle, the likely candle, and the cross price (median, 10-90%).
     The candle in progress (today, or this week) starts from the live price, and its random move is shrunk to the part of the
     candle still to come (return x sqrt(time left)), so a Sunday reading of the weekly odds knows Monday to Saturday (fix 20 Dec 2026).
   - Ties: fast = slow (to 1e-9) keeps the side it had, so a cross needs the fast SMA to get strictly past the slow one.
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
const WATCH = GXF.COINS; // BTC, ETH, BNB, SOL, XRP, LINK, AAVE, XLM, ARB, UNI, USDT.D (gauge, in %); from 22 Dec 2026 every other crypto, stock and metal
/* Stocks and metals (weekday markets, 22 Dec 2026): a daily candle is a trading day, so "within 7 days" is 7 trading days there and the
   dates ahead skip weekends (not holidays); the week in progress is measured in trading days (5 a week). */
/* Backtest per coin and pair on its own Market-Data history (knowledge/claude/crossprice/multi.py, 20 Dec 2026):
   n = past crosses, e1 / e7 = median cross-price error 1 / 7 candles ahead (%),
   hit = share of DAYS with a 60%+ "cross within 7 days" call that came true (%), counted every day, so it overstates an email;
   a1 / a1n = the email's own record (review 20 Dec 2026, /tmp walk-forward with this file's watchPair): the FIRST 60%+ call of each
   episode (daily: within 7 days; weekly: this week), a1n episodes, a1 % came true. Most daily misses crossed 1-4 days late.
   USDT.D (21 Dec 2026): same walk-forward with watchPair on TradingView CRYPTOCAP:USDT.D daily from 2018, script
   knowledge/claude/crossprice/usdtd_bt.js.
   The other crypto, stocks and metals (22 Dec 2026): same walk-forward with watchPair on each asset's own board history (Binance daily;
   stock-data daily; TradingView TVC gold and silver daily), script knowledge/claude/crossprice/all_assets_bt.js, summary in
   knowledge/claude/Cross Forecast All Assets Backtest.md. Stocks and metals count trading days. */
const BT = {"BTC":{"Df":{"n":94,"e1":1,"e7":3.9,"hit":94,"a1":83,"a1n":86},"D":{"n":21,"e1":1.5,"e7":3.7,"hit":95,"a1":84,"a1n":19},"Wf":{"n":7,"e1":8.4,"a1":83,"a1n":6},"W":{"n":2,"e1":8,"a1":100,"a1n":2},"from":"2014"},"ETH":{"Df":{"n":62,"e1":1.4,"e7":5.2,"hit":91,"a1":84,"a1n":55},"D":{"n":19,"e1":1.7,"e7":5.6,"hit":96,"a1":83,"a1n":18},"Wf":{"n":11,"e1":5.6,"a1":100,"a1n":9},"W":{"n":5,"e1":1.9,"a1":100,"a1n":4},"from":"2017"},"BNB":{"Df":{"n":67,"e1":1.3,"e7":3.9,"hit":93,"a1":83,"a1n":58},"D":{"n":25,"e1":1.1,"e7":5,"hit":97,"a1":87,"a1n":23},"Wf":{"n":10,"e1":6.8,"a1":88,"a1n":8},"W":{"n":2,"e1":3.3,"a1":100,"a1n":1},"from":"2017"},"SOL":{"Df":{"n":44,"e1":1.7,"e7":5.3,"hit":97,"a1":92,"a1n":39},"D":{"n":13,"e1":1.8,"e7":7.8,"hit":95,"a1":83,"a1n":12},"Wf":{"n":6,"e1":10.4,"a1":80,"a1n":5},"W":{"n":1,"e1":6.9,"a1":100,"a1n":1},"from":"2020"},"XRP":{"Df":{"n":99,"e1":1.9,"e7":5,"hit":92,"a1":80,"a1n":92},"D":{"n":35,"e1":2.6,"e7":6.2,"hit":95,"a1":82,"a1n":33},"Wf":{"n":14,"e1":5.2,"a1":100,"a1n":10},"W":{"n":4,"e1":2.3,"a1":100,"a1n":4},"from":"2013"},"LINK":{"Df":{"n":66,"e1":2.3,"e7":5.7,"hit":95,"a1":88,"a1n":58},"D":{"n":17,"e1":2.3,"e7":7.3,"hit":88,"a1":67,"a1n":15},"Wf":{"n":12,"e1":9.6,"a1":80,"a1n":10},"W":{"n":2,"e1":14,"a1":100,"a1n":1},"from":"2019"},"AAVE":{"Df":{"n":45,"e1":2.4,"e7":7.1,"hit":93,"a1":82,"a1n":38},"D":{"n":13,"e1":1.5,"e7":9.6,"hit":100,"a1":90,"a1n":10},"Wf":{"n":6,"e1":7.3,"a1":80,"a1n":5},"W":{"n":2,"e1":10.2,"a1":100,"a1n":1},"from":"2020"},"XLM":{"Df":{"n":70,"e1":2.5,"e7":5.6,"hit":93,"a1":81,"a1n":57},"D":{"n":24,"e1":2.9,"e7":7.4,"hit":93,"a1":77,"a1n":22},"Wf":{"n":6,"e1":9.2,"a1":100,"a1n":4},"W":{"n":3,"e1":1.8,"a1":100,"a1n":3},"from":"2018"},"ARB":{"Df":{"n":24,"e1":1.7,"e7":5.8,"hit":93,"a1":72,"a1n":18},"D":{"n":7,"e1":1.6,"e7":7.9,"hit":89,"a1":60,"a1n":5},"Wf":{"n":2,"e1":2.1},"W":{"n":0},"from":"2023"},"UNI":{"Df":{"n":38,"e1":2.2,"e7":4.4,"hit":85,"a1":77,"a1n":31},"D":{"n":20,"e1":1.4,"e7":3.8,"hit":91,"a1":71,"a1n":17},"Wf":{"n":8,"e1":7,"a1":83,"a1n":6},"W":{"n":2,"e1":4.6,"a1":100,"a1n":2},"from":"2020"},"CRYPTOCAP_USDT.D":{"from":"2018","Df":{"n":64,"e1":1.3,"e7":2.5,"hit":92,"a1":86,"a1n":64},"D":{"n":16,"e1":1.6,"e7":3.5,"hit":94,"a1":81,"a1n":16},"Wf":{"n":14,"e1":2.7,"a1":100,"a1n":12},"W":{"n":2,"e1":7.3,"a1":100,"a1n":1}},"AAPL":{"from":"2024","Df":{"n":8,"e1":0.6,"e7":1.9,"hit":100,"a1":100,"a1n":6},"D":{"n":0},"Wf":{"n":0},"W":{"n":0}},"ADA":{"from":"2018","Df":{"n":49,"e1":1.7,"e7":5.3,"hit":92,"a1":82,"a1n":49},"D":{"n":16,"e1":2.2,"e7":4,"hit":94,"a1":88,"a1n":16},"Wf":{"n":6,"e1":5.8,"a1":100,"a1n":5},"W":{"n":3,"e1":10.6,"a1":100,"a1n":2}},"AMZN":{"from":"2004","Df":{"n":111,"e1":0.9,"e7":2.8,"hit":93,"a1":82,"a1n":110},"D":{"n":25,"e1":0.6,"e7":2.8,"hit":95,"a1":88,"a1n":25},"Wf":{"n":18,"e1":2.3,"a1":89,"a1n":18},"W":{"n":2,"e1":0.6}},"AVAX":{"from":"2020","Df":{"n":43,"e1":2.2,"e7":4.5,"hit":92,"a1":74,"a1n":43},"D":{"n":10,"e1":4.8,"e7":4.2,"hit":98,"a1":90,"a1n":10},"Wf":{"n":5,"e1":14.6,"a1":100,"a1n":4},"W":{"n":0}},"AVGO":{"from":"2009","Df":{"n":91,"e1":1.5,"e7":2.8,"hit":91,"a1":78,"a1n":91},"D":{"n":23,"e1":1.7,"e7":2.4,"hit":94,"a1":78,"a1n":23},"Wf":{"n":13,"e1":3.4,"a1":100,"a1n":10},"W":{"n":0}},"BHP":{"from":"2008","Df":{"n":107,"e1":0.7,"e7":1.9,"hit":93,"a1":79,"a1n":106},"D":{"n":30,"e1":0.9,"e7":2.4,"hit":94,"a1":83,"a1n":30},"Wf":{"n":20,"e1":2.1,"a1":86,"a1n":14},"W":{"n":3,"e1":1.5,"a1":100,"a1n":2}},"BMNR":{"from":"1997","Df":{"n":70,"e1":7.2,"e7":34.3,"hit":92,"a1":76,"a1n":67},"D":{"n":22,"e1":10.8,"e7":28.7,"hit":84,"a1":68,"a1n":22},"Wf":{"n":26,"e1":19.4,"a1":71,"a1n":21},"W":{"n":5,"e1":10,"a1":75,"a1n":4}},"CBA":{"from":"1996","Df":{"n":174,"e1":0.8,"e7":1.7,"hit":91,"a1":80,"a1n":172},"D":{"n":45,"e1":0.5,"e7":1.7,"hit":93,"a1":80,"a1n":45},"Wf":{"n":31,"e1":1,"a1":96,"a1n":25},"W":{"n":10,"e1":1.3,"a1":78,"a1n":9}},"DELL":{"from":"2016","Df":{"n":45,"e1":1.8,"e7":3.2,"hit":93,"a1":84,"a1n":45},"D":{"n":12,"e1":1,"e7":3,"hit":92,"a1":75,"a1n":12},"Wf":{"n":8,"e1":4.5,"a1":100,"a1n":7},"W":{"n":0}},"DOGE":{"from":"2019","Df":{"n":45,"e1":2.2,"e7":7.1,"hit":93,"a1":87,"a1n":45},"D":{"n":11,"e1":3.9,"e7":7.8,"hit":95,"a1":82,"a1n":11},"Wf":{"n":7,"e1":8.2,"a1":100,"a1n":7},"W":{"n":2,"e1":13.6,"a1":100,"a1n":1}},"ENA":{"from":"2024","Df":{"n":7,"e1":3.1,"e7":7.3,"hit":87,"a1":71,"a1n":7},"D":{"n":3,"e1":6.6,"e7":10.6,"hit":100,"a1":100,"a1n":3},"Wf":{"n":3,"e1":8.9,"a1":100,"a1n":3},"W":{"n":0}},"FET":{"from":"2019","Df":{"n":44,"e1":3.2,"e7":5.9,"hit":93,"a1":80,"a1n":44},"D":{"n":17,"e1":4,"e7":8.6,"hit":93,"a1":88,"a1n":17},"Wf":{"n":5,"e1":3.8,"a1":100,"a1n":4},"W":{"n":2,"e1":22.2,"a1":100,"a1n":1}},"GOOGL":{"from":"2004","Df":{"n":107,"e1":1,"e7":2,"hit":93,"a1":80,"a1n":106},"D":{"n":25,"e1":0.8,"e7":2.5,"hit":96,"a1":84,"a1n":25},"Wf":{"n":17,"e1":3.3,"a1":100,"a1n":13},"W":{"n":2,"e1":2,"a1":100,"a1n":1}},"HOOD":{"from":"2021","Df":{"n":20,"e1":3.5,"e7":5.2,"hit":98,"a1":90,"a1n":20},"D":{"n":5,"e1":2.3,"e7":5.5,"hit":100,"a1":100,"a1n":5},"Wf":{"n":5,"e1":4.4,"a1":100,"a1n":4},"W":{"n":0}},"IBM":{"from":"2004","Df":{"n":111,"e1":0.7,"e7":1.8,"hit":90,"a1":76,"a1n":111},"D":{"n":39,"e1":0.6,"e7":1.9,"hit":93,"a1":77,"a1n":39},"Wf":{"n":30,"e1":1.6,"a1":86,"a1n":29},"W":{"n":4,"e1":1.4,"a1":100,"a1n":2}},"ICP":{"from":"2021","Df":{"n":32,"e1":2.7,"e7":5.9,"hit":86,"a1":75,"a1n":32},"D":{"n":8,"e1":2.7,"e7":2,"hit":98,"a1":86,"a1n":7},"Wf":{"n":2,"e1":10.2,"a1":100,"a1n":1},"W":{"n":0}},"INJ":{"from":"2020","Df":{"n":38,"e1":3.3,"e7":8,"hit":90,"a1":76,"a1n":38},"D":{"n":11,"e1":3,"e7":5.7,"hit":95,"a1":91,"a1n":11},"Wf":{"n":3,"e1":3.3,"a1":100,"a1n":2},"W":{"n":1,"e1":6}},"INTC":{"from":"2009","Df":{"n":92,"e1":1.2,"e7":3.2,"hit":90,"a1":84,"a1n":91},"D":{"n":31,"e1":0.7,"e7":2.8,"hit":95,"a1":84,"a1n":31},"Wf":{"n":19,"e1":1.3,"a1":89,"a1n":18},"W":{"n":3,"e1":4.7,"a1":100,"a1n":3}},"JUP":{"from":"2024","Df":{"n":16,"e1":3.2,"e7":7,"hit":98,"a1":88,"a1n":16},"D":{"n":4,"e1":3.9,"e7":7,"hit":100,"a1":100,"a1n":4},"Wf":{"n":1,"e1":9.2,"a1":100,"a1n":1},"W":{"n":0}},"LDO":{"from":"2022","Df":{"n":30,"e1":3.1,"e7":9,"hit":89,"a1":70,"a1n":30},"D":{"n":7,"e1":5.7,"e7":7.2,"hit":98,"a1":86,"a1n":7},"Wf":{"n":4,"e1":13,"a1":100,"a1n":4},"W":{"n":0}},"LTC":{"from":"2017","Df":{"n":61,"e1":2,"e7":5.3,"hit":88,"a1":79,"a1n":61},"D":{"n":21,"e1":3.4,"e7":6.4,"hit":98,"a1":90,"a1n":21},"Wf":{"n":11,"e1":4.9,"a1":89,"a1n":9},"W":{"n":3,"e1":6.1,"a1":100,"a1n":2}},"META":{"from":"2012","Df":{"n":63,"e1":1.2,"e7":3.4,"hit":88,"a1":75,"a1n":63},"D":{"n":14,"e1":1,"e7":2.9,"hit":97,"a1":79,"a1n":14},"Wf":{"n":6,"e1":5.3,"a1":100,"a1n":4},"W":{"n":2,"e1":4.6,"a1":100,"a1n":1}},"MSFT":{"from":"2004","Df":{"n":108,"e1":0.8,"e7":2.1,"hit":91,"a1":79,"a1n":107},"D":{"n":29,"e1":0.6,"e7":1.5,"hit":96,"a1":86,"a1n":29},"Wf":{"n":22,"e1":1.8,"a1":90,"a1n":20},"W":{"n":4,"e1":1.7,"a1":100,"a1n":2}},"MSTR":{"from":"2007","Df":{"n":105,"e1":1.1,"e7":3.2,"hit":90,"a1":75,"a1n":103},"D":{"n":25,"e1":1.5,"e7":4.7,"hit":97,"a1":80,"a1n":25},"Wf":{"n":18,"e1":2.6,"a1":93,"a1n":15},"W":{"n":7,"e1":1.3,"a1":100,"a1n":5}},"NEAR":{"from":"2020","Df":{"n":40,"e1":2.8,"e7":5.7,"hit":97,"a1":90,"a1n":40},"D":{"n":8,"e1":2.9,"e7":6.4,"hit":100,"a1":100,"a1n":8},"Wf":{"n":4,"e1":11.5,"a1":100,"a1n":3},"W":{"n":1,"e1":6.7,"a1":100,"a1n":1}},"NVDA":{"from":"2004","Df":{"n":109,"e1":1.6,"e7":2.8,"hit":91,"a1":77,"a1n":109},"D":{"n":20,"e1":0.8,"e7":2.6,"hit":96,"a1":75,"a1n":20},"Wf":{"n":14,"e1":6,"a1":100,"a1n":13},"W":{"n":4,"e1":7.8,"a1":100,"a1n":3}},"ONDO":{"from":"2025","Df":{"n":7,"e1":3.8,"e7":9.5,"hit":100,"a1":100,"a1n":7},"D":{"n":1,"e1":2.9,"e7":1.3,"hit":100,"a1":100,"a1n":1},"Wf":{"n":0},"W":{"n":0}},"ORCL":{"from":"2004","Df":{"n":128,"e1":0.9,"e7":2.2,"hit":94,"a1":78,"a1n":128},"D":{"n":33,"e1":1.1,"e7":2.5,"hit":95,"a1":88,"a1n":33},"Wf":{"n":25,"e1":2.4,"a1":100,"a1n":21},"W":{"n":1,"e1":19.3}},"PEPE":{"from":"2023","Df":{"n":17,"e1":3.4,"e7":4.5,"hit":86,"a1":82,"a1n":17},"D":{"n":4,"e1":5.4,"e7":11.3,"hit":81,"a1":75,"a1n":4},"Wf":{"n":2,"e1":11.5},"W":{"n":0}},"RAY":{"from":"2021","Df":{"n":30,"e1":2.8,"e7":7.1,"hit":92,"a1":73,"a1n":30},"D":{"n":9,"e1":3.6,"e7":8.2,"hit":98,"a1":88,"a1n":8},"Wf":{"n":3,"e1":11.9,"a1":100,"a1n":2},"W":{"n":1,"e1":0.2}},"RENDER":{"from":"2024","Df":{"n":10,"e1":2.2,"e7":6.5,"hit":100,"a1":100,"a1n":10},"D":{"n":4,"e1":2.9,"e7":8.7,"hit":100,"a1":100,"a1n":4},"Wf":{"n":0},"W":{"n":0}},"SHIB":{"from":"2021","Df":{"n":29,"e1":1.7,"e7":4.9,"hit":94,"a1":83,"a1n":29},"D":{"n":10,"e1":2.1,"e7":5.5,"hit":97,"a1":80,"a1n":10},"Wf":{"n":6,"e1":6.8,"a1":83,"a1n":6},"W":{"n":1,"e1":11.4}},"SPX":{"from":"2010","Df":{"n":73,"e1":0.4,"e7":1,"hit":94,"a1":84,"a1n":73},"D":{"n":12,"e1":0.7,"e7":2,"hit":92,"a1":83,"a1n":12},"Wf":{"n":10,"e1":1.3,"a1":100,"a1n":9},"W":{"n":0}},"SUI":{"from":"2023","Df":{"n":16,"e1":1.8,"e7":5.7,"hit":89,"a1":75,"a1n":16},"D":{"n":7,"e1":3.6,"e7":4.9,"hit":100,"a1":100,"a1n":7},"Wf":{"n":1,"e1":6.5,"a1":100,"a1n":1},"W":{"n":0}},"TAO":{"from":"2024","Df":{"n":13,"e1":3.7,"e7":5.8,"hit":97,"a1":85,"a1n":13},"D":{"n":6,"e1":1.2,"e7":6.2,"hit":93,"a1":83,"a1n":6},"Wf":{"n":2,"e1":9.5,"a1":100,"a1n":1},"W":{"n":0}},"TRX":{"from":"2021","Df":{"n":30,"e1":1.4,"e7":2.6,"hit":89,"a1":68,"a1n":31},"D":{"n":6,"e1":2,"e7":2.8,"hit":92,"a1":83,"a1n":6},"Wf":{"n":3,"e1":2.4,"a1":100,"a1n":2},"W":{"n":0}},"TSLA":{"from":"2010","Df":{"n":88,"e1":1.4,"e7":4.1,"hit":93,"a1":79,"a1n":86},"D":{"n":27,"e1":1.4,"e7":4.6,"hit":92,"a1":78,"a1n":27},"Wf":{"n":23,"e1":3.5,"a1":100,"a1n":19},"W":{"n":6,"e1":6.3,"a1":100,"a1n":4}},"TVC_GOLD":{"from":"2008","Df":{"n":87,"e1":0.5,"e7":1.2,"hit":94,"a1":79,"a1n":86},"D":{"n":23,"e1":0.4,"e7":0.8,"hit":93,"a1":78,"a1n":23},"Wf":{"n":15,"e1":1.4,"a1":100,"a1n":13},"W":{"n":2,"e1":1.9,"a1":100,"a1n":1}},"TVC_SILVER":{"from":"2008","Df":{"n":98,"e1":1,"e7":2.8,"hit":89,"a1":76,"a1n":97},"D":{"n":25,"e1":1,"e7":2.1,"hit":90,"a1":64,"a1n":25},"Wf":{"n":13,"e1":1.8,"a1":85,"a1n":13},"W":{"n":12,"e1":1.9,"a1":91,"a1n":11}},"WIF":{"from":"2024","Df":{"n":12,"e1":4.2,"e7":7.9,"hit":88,"a1":83,"a1n":12},"D":{"n":3,"e1":3.9,"e7":3.8,"hit":100,"a1":100,"a1n":3},"Wf":{"n":0},"W":{"n":0}},"WLD":{"from":"2023","Df":{"n":16,"e1":1.5,"e7":4.8,"hit":99,"a1":94,"a1n":16},"D":{"n":6,"e1":5.2,"e7":14.2,"hit":86,"a1":50,"a1n":6},"Wf":{"n":2,"e1":9.4,"a1":100,"a1n":2},"W":{"n":0}},"ZEC":{"from":"2019","Df":{"n":51,"e1":2.9,"e7":5.7,"hit":96,"a1":90,"a1n":51},"D":{"n":14,"e1":3.1,"e7":10.4,"hit":94,"a1":71,"a1n":14},"Wf":{"n":8,"e1":14.9,"a1":100,"a1n":6},"W":{"n":1,"e1":10}}};
const PAIRS = { Df: ['D', 20, 50, 'Daily 20 / 50'], D: ['D', 50, 200, 'Daily 50 / 200'], Wf: ['W', 20, 50, 'Weekly 20 / 50'], W: ['W', 50, 200, 'Weekly 50 / 200'] };
const N = 5000, LOOK = 365, H = { D: 7, W: 4 }, ALERT_P = 60;

function rngOf(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const sideOf = (a, b, prev) => { const d = a - b; if (Math.abs(d) <= 1e-9 * Math.abs(b)) return prev != null ? prev : 1; return d > 0 ? 1 : -1; };
const mean = (v, a, b) => { let s = 0; for (let i = a; i < b; i++) s += v[i]; return s / (b - a); };
function trigger(v, f, s, k) {
  const i = v.length - 1;
  let sf = 0, ss = 0;
  for (let j = i + k - f + 1; j <= i; j++) sf += v[j];
  for (let j = i + k - s + 1; j <= i; j++) ss += v[j];
  return (ss / s - sf / f) / (k * (1 / f - 1 / s));
}
function q(xs, p) { if (!xs.length) return null; const k = (xs.length - 1) * p, f = Math.floor(k), c = Math.min(f + 1, xs.length - 1); return xs[f] + (xs[c] - xs[f]) * (k - f); }

/* v: closed closes (oldest first), t: their dates (day, or the week's last day). Returns the watch for one pair.
   side0: the side the board shows (keeps ties consistent); live: {p, frac} = latest price and the share of the next candle already traded. */
function watchPair(v, t, f, s, h, step, seed, side0, live) {
  const i = v.length - 1;
  const at = typeof step === 'function' ? step : k => t[i] + k * step; // date of the k-th candle ahead
  if (v.length < Math.max(s + 2, 60)) return null;
  const fast = mean(v, i - f + 1, i + 1), slow = mean(v, i - s + 1, i + 1), side = side0 || sideOf(fast, slow);
  const lv = live && live.p > 0 && live.frac >= 0 && live.frac < 1 ? live : null, sc = lv ? Math.sqrt(1 - lv.frac) : 1;
  const rets = []; for (let j = Math.max(1, i - LOOK + 1); j <= i; j++) rets.push(Math.log(v[j] / v[j - 1]));
  const rnd = rngOf(seed), hits = new Array(h + 1).fill(0), prices = [], steps = [];
  const win = v.slice(i - s + 1); // last s closes
  for (let n = 0; n < N; n++) {
    const w = win.slice(); let sf = 0, ss = 0;
    for (let j = w.length - f; j < w.length; j++) sf += w[j];
    for (let j = 0; j < w.length; j++) ss += w[j];
    let p = lv ? lv.p : v[i];
    for (let k = 1; k <= h; k++) {
      p *= Math.exp(rets[Math.floor(rnd() * rets.length)] * (k === 1 ? sc : 1));
      w.push(p);
      sf += p - w[w.length - 1 - f]; ss += p - w[w.length - 1 - s];
      if (sideOf(sf / f, ss / s, side) !== side) { hits[k]++; prices.push(p); steps.push(k); break; }
    }
  }
  prices.sort((a, b) => a - b); steps.sort((a, b) => a - b);
  let cum = 0; const by = [];
  for (let k = 1; k <= h; k++) { cum += hits[k]; by.push({ k, t: at(k), p: Math.round(cum / N * 100), trig: trigger(v, f, s, k) }); }
  return {
    side, next: -side, fast, slow, gap: (fast / slow - 1) * 100, last: v[i], last_t: t[i], by,
    p_cross: Math.round(prices.length / N * 100),
    price: prices.length ? { p10: q(prices, 0.1), p50: q(prices, 0.5), p90: q(prices, 0.9) } : null,
    likely_t: steps.length ? at(Math.round(q(steps, 0.5))) : null,
    live: lv ? { p: lv.p, frac: Math.round(lv.frac * 100) / 100 } : null
  };
}

function attach(asset, days, md, now) {
  if (!WATCH.includes(asset.id)) return null;
  const hist = GXF.history(days, md, asset.id), wd = GXF.weekdayOnly(asset);
  const T = hist.map(d => d.t), V = hist.map(d => d.c);
  const wk = GXF.closedWeeks(hist, now, wd);
  const seed = Math.floor(T[T.length - 1] / DAY);
  // the candle in progress: today (the day after the last closed day) and this week (the week after the last closed week)
  const last = days[days.length - 1], pt = asset.price_t || now, price = asset.price;
  const liveD = last && !last.done && last.t === T[T.length - 1] + DAY ? { p: price, frac: Math.min(Math.max((pt - last.t) / DAY, 0), 0.999) } : null;
  const ws = wk.length ? GXF.weekStart(wk[wk.length - 1].t) + 7 * DAY : null;
  const liveW = ws != null && now < ws + 7 * DAY && pt >= ws ? { p: price, frac: Math.min(wd ? Math.min((pt - ws) / DAY, 5) / 5 : (pt - ws) / (7 * DAY), 0.999) } : null;
  // weekday markets: the days ahead skip Saturday and Sunday
  const tradingStep = k => { let d = T[T.length - 1]; while (k > 0) { d += DAY; const g = new Date(d * 1000).getUTCDay(); if (g !== 0 && g !== 6) k--; } return d; };
  const out = {};
  for (const [key, [tf, f, s]] of Object.entries(PAIRS)) {
    const W = tf === 'W', G = (asset.gx || {})[key];
    out[key] = watchPair(W ? wk.map(d => d.c) : V, W ? wk.map(d => d.t) : T, f, s, H[tf], W ? 7 * DAY : wd ? tradingStep : DAY, seed + f * 1000 + s, G && G.side, W ? liveW : liveD);
  }
  return out;
}

/* Alerts for every watched asset. state: { episodes: {key: {...}}, log: [] }. Returns new alerts [{title, body}]. */
function btLine(id, key, name) {
  const b = (BT[id] || {})[key];
  if (!b || !b.n) return 'Backtest: too few past crosses on this pair to test.';
  const W = key[0] === 'W';
  return `Backtest on ${name || id}'s own history since ${BT[id].from} (${b.n} past crosses): cross price median error ${b.e1}% one ${W ? 'week' : 'day'} ahead` +
    (b.e7 != null ? `, ${b.e7}% at 7 days.` : '.') +
    (b.a1n ? ` An email like this one (the first 60%+ call of a run) came true ${b.a1}% of the time (${b.a1n} past cases${b.a1n < 10 ? ', few' : ''})${W ? '' : '; most misses crossed 1-4 days later'}.` : ' No past email-like call to test.');
}
function alerts(assets, statePath, now, site) {
  let st = { episodes: {}, log: [] };
  try { st = JSON.parse(fs.readFileSync(statePath, 'utf8')); } catch (e) { /* first run */ }
  const fmtUsd = v => v == null || !isFinite(v) ? '–' : v >= 1000 ? '$' + Math.round(v).toLocaleString('en-US') : '$' + v.toFixed(v >= 1 ? 2 : 4);
  let fmt = fmtUsd; // gauges (USDT.D) are in %, set per asset below
  const dd = t => new Date(t * 1000).toISOString().slice(0, 10);
  const out = [];
  /* An asset new to the watch (22 Dec 2026: 42 added at once) would send one email per pair that is already at 60%+ on its first build.
     Those go out as ONE digest email instead; from the next build each asset emails on its own as usual.
     Assets already watched before this rule = those with an episode in the state file. */
  if (!st.seeded) st.seeded = [...new Set(Object.keys(st.episodes || {}).map(k => k.split('|')[0]))];
  const seeded = new Set(st.seeded), digest = [];
  for (const a of assets) {
    if (!a.cw) continue;
    const isNew = st.seeded.length > 0 && !seeded.has(a.id), sink = isNew ? digest : out;
    fmt = a.cat === 'gauge' ? (v => v == null || !isFinite(v) ? '–' : v.toFixed(2) + '%') : fmtUsd;
    const wd = GXF.weekdayOnly(a), d7 = wd ? 'within 7 trading days' : 'within 7 days';
    for (const [key, [tf, , , label]] of Object.entries(PAIRS)) {
      const w = a.cw[key], G = (a.gx || {})[key];
      if (!w || !G) continue;
      const name = (dir) => dir > 0 ? 'golden cross' : 'death cross';
      // weekday markets: a Friday cross (or a week dated Friday) is only seen after the weekend, so it gets 5 days to be reported
      // the episode = the current side since its last cross
      const since = G.cross ? G.cross.t : 'start';
      const ek = `${a.id}|${key}|${since}`;
      const ep = st.episodes[ek] || (st.episodes[ek] = { side: w.side, warned: null });
      const horizon = tf === 'D' ? w.by[w.by.length - 1] : w.by[0];
      if (!ep.warned && horizon.p >= ALERT_P) {
        ep.warned = { at: now, p: horizon.p, price: w.price, likely_t: w.likely_t, by: w.by.map(b => ({ t: b.t, p: b.p, trig: b.trig })) };
        const trigS = b => b.trig > 0 ? (w.next > 0 ? 'above ' : 'below ') + fmt(b.trig) : (w.next > 0 ? 'any close' : 'not possible');
        const rows = w.by.map(b => `| ${dd(b.t)} | ${b.p}% | ${trigS(b)} |`).join('\n');
        sink.push({ title: `${a.name} ${label}: ${name(w.next)} likely ${tf === 'D' ? d7 : 'this week'} (${horizon.p}%)`, body:
`**${a.name} ${label} ${name(w.next)}: ${horizon.p}% chance ${tf === 'D' ? d7 : 'at this week\'s close'}.**

Last close ${fmt(w.last)} (${dd(w.last_t)})${w.live ? `, price now ${fmt(w.live.p)} (${Math.round(w.live.frac * 100)}% of the ${tf === 'D' ? 'day' : 'week'} done)` : ''}. Fast ${fmt(w.fast)} vs slow ${fmt(w.slow)}, gap ${w.gap.toFixed(2)}%.
Likely cross: ${w.likely_t ? dd(w.likely_t) : '–'} at about ${fmt(w.price && w.price.p50)} (80% range ${fmt(w.price && w.price.p10)} – ${fmt(w.price && w.price.p90)}).

| ${tf === 'D' ? 'Day' : 'Week ending'} | Chance by then | Trigger close if price holds there |
|---|---|---|
${rows}

${btLine(a.id, key, a.name)}${a.id === 'CRYPTOCAP_USDT.D' ? ' A rising USDT.D is usually bearish for crypto: a golden cross here is a warning for coins, a death cross a tailwind.' : ''} Not advice.
${site}/sma-status/#crosses` });
      }
      // the cross printed: compare with the warning
      if (G.cross && G.cross.t > (st.last_seen && st.last_seen[a.id + '|' + key] || 0) && now - G.cross.t <= (wd ? 5 : 3) * DAY) {
        // the episode that just ended = the side since the cross before this one
        const before = (G.recent || [])[1], prev = st.episodes[`${a.id}|${key}|${before ? before.t : 'start'}`] || null;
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
  if (digest.length) out.push({ title: `Cross watch now covers more assets: ${digest.length} cross${digest.length === 1 ? '' : 'es'} likely soon`, body:
`**The cross watch now covers ${assets.filter(a => a.cw && !seeded.has(a.id)).length} more assets. ${digest.length} of their crosses are already likely soon:**

${digest.map(x => '- ' + x.title).join('\n')}

Each one in full (trigger prices, likely date and price, backtest):

${digest.map(x => '---\n\n' + x.body).join('\n\n')}` });
  st.seeded = [...new Set(st.seeded.concat(assets.filter(a => a.cw).map(a => a.id)))];
  st.log = (st.log || []).concat(out.map(x => ({ at: now, title: x.title }))).slice(-500);
  fs.mkdirSync(path.dirname(statePath), { recursive: true });
  fs.writeFileSync(statePath, JSON.stringify(st, null, 1));
  return out;
}
module.exports = { attach, alerts, watchPair, trigger, WATCH, PAIRS, BT };
