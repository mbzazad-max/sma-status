# SMA Status

Board at https://dashboards.mbzazad.workers.dev/sma-status/ (owner-only, behind the home site's Cloudflare Access).

For every asset on the dashboards (36 Binance coins, 12 market gauges, 19 stocks, metals & macro), price against the
10D, 20D, 50D, 100D, 200D, 20W, 50W, 100W and 200W simple moving averages, % away, and the date of the last daily / weekly close across each one.
A second tab, **Golden / Death cross**, shows 20 / 50 and 50 / 200 SMA crosses (daily and weekly), filtered by category.

## Rules (match the owner's TradingView table, checked 15 Dec 2026 on CRYPTOCAP:TOTAL: all 7 values and dates identical)
- SMA = mean of the last N **closed** daily / weekly closes. "Price vs" = latest price (newest closed 1H candle) vs that SMA.
- "Last close across" = the last closed day / week whose close sat on the other side of the SMA from the one before. Weeks are Monday–Sunday UTC and dated by their last day (Sunday for crypto, the last trading day for stocks).
- When the live price is already on the other side, the row adds "Price is above/below now · day/week not closed yet".
- An asset without enough history shows "Needs N closed days/weeks".

## Golden / Death cross tab (added 16 Dec 2026, owner)
- Golden cross = the 50 SMA closes above the 200 SMA; death cross = below. Closed candles only. data.json per asset: `gx.Df` daily 20/50, `gx.D` daily 50/200, `gx.Wf` weekly 20/50, `gx.W` weekly 50/200 (20/50 added 16 Dec 2026, owner).
- Sections: crosses within 7 / 14 / 30 / 90 days (newest first; `recent` keeps the last 3 crosses and every cross of the last 90 days); "Could cross next" = the unfinished candle at the latest price already crosses ("Crossing now"), or the gap is closing fast enough to cross within 14 days / 8 weeks at the last 5 candles' pace, or the gap is under 1%; and every asset by category.
- Category chips and the search box filter this tab too. `#crosses` opens it directly.

## Cross forecast column: BTC (20 Dec 2026), ETH, BNB, SOL, XRP (18:18 Sydney), LINK, AAVE, XLM, ARB, UNI (18:36 Sydney) (owner)
- On the Golden / Death cross tab, rows for these coins get a **Claude forecast** column. It shows in "Crossed in the last N days" when the coin's cross is within 90 days, and in "Could cross next" (from today's price, marked "if it crosses"). The column only appears when one of those rows is in the table. The list of coins is `COINS` in `build/gxforecast.js`.
- Engine `build/gxforecast.js`: every earlier cross of that coin, same pair and direction, blended with an average day of that coin, weight n / (n + 10). History is Market-Data Binance USDT 1D; BTC adds `tv/COINBASE_BTCUSD_1D` before Aug 2017, XRP adds `tv/BITSTAMP_XRPUSD_1D` before May 2018. It gives 10 / 25 / 50 / 75 / 90% prices and dates at 30, 60 and 90 days, plus the share of past cases that ended higher. After a horizon passes, the cell shows the real price.
- Proof test, walk-forward, runs on every build and is stored per coin in `data.json` `assets[].gxp.proof`. It is summarised under the tables. At 90 days on 20 Dec 2026, the wide (80%) range held: BTC 77% of 109 tests, ETH 89% of 84, BNB 91% of 87, SOL 94% of 54, XRP 86% of 133, LINK 80% of 83, AAVE 77% of 48, XLM 82% of 84, ARB 74% of 19, UNI 87% of 53. Above 80% means the ranges are wider than needed for the alts. The up/down lean shows no edge over "always up". Regime filters were tested and are off. Study: project file `knowledge/claude/BTC Golden Death Cross Study.md`.

## USDT.D added to the Claude forecast box (21 Dec 2026, 10:00 Sydney, owner)
- `CRYPTOCAP_USDT.D` is in `COINS` (`build/gxforecast.js`), so it gets the same cross watch, 30/60/90-day ranges, proof test and emails as the 10 coins. It is a gauge in % of the crypto market: the box, the forecast column and the emails show its values as % (not $).
- A rising USDT.D is usually bearish for crypto, so its row and emails say that a golden cross here is a warning for coins and a death cross a tailwind.
- History: the board's own USDT.D days (TradingView CRYPTOCAP 1D, then 4H / 1H), **from 1 Jan 2018** (`START` in `build/gxforecast.js`). Before 2018 Tether was under 0.5% of the market and growing from nothing, which made every range far too wide: at 90 days the wide (80%) range held 91% of tests from 2015 and 81% (90 tests) from 2018.
- Backtest (`BT` in `build/crosswatch.js`, walk-forward with `watchPair`, script `knowledge/claude/crossprice/usdtd_bt.js`): daily 20/50 64 crosses, cross price off by a median 1.3% one day ahead and 2.5% at 7 days, first 60%+ call came true 86% (64 runs); daily 50/200 16 crosses, 1.6% / 3.5%, 81% (16); weekly 20/50 14 crosses, 2.7% one week ahead, 100% (12, few); weekly 50/200 only 2 crosses.

## Claude forecast box (20 Dec 2026, owner)
- The cross forecast column and the Cross watch are one box at the top of the Golden / Death cross tab, for each of the four views. One row per coin, sorted by chance of the next cross, with two columns: **when it crosses, and at what price** (Cross watch below) and **where price goes after** (the 30/60/90-day ranges for that next cross, scaled to its likely price and date; the last cross's forecast folds underneath). The lower tables keep their columns; the separate forecast column there is gone. `gxf[pair].next` is now built for every pair.

## Low / high timing column (22 Dec 2026, owner; BTC only)
- "All assets" table on the Golden / Death cross tab, last column, in all four views. `build/crosswindow.js` writes `assets[].xw` on every build: for each past cross with a full 90 days after it, when the low (death) or high (golden) landed between 30 days before and 90 days after, and how far from the cross-day close. Wicks, closed days only.
- While the last cross is under 90 days old it also shows the low / high so far and how many past ones were already in by that day. The column hides when BTC is filtered out.
- Few cases: 10 daily 50/200 each way, 3–4 weekly 20/50, 1 weekly 50/200. Study: `knowledge/claude/BTC Cross Window Study.md`.

## Cross watch (BTC added 20 Dec 2026; ETH, BNB, SOL, XRP, LINK, AAVE, XLM, ARB, UNI added the same evening; owner)
- A box at the top of the Golden / Death cross tab for the pair in view, built by `build/crosswatch.js` (`assets[].cw`, for every coin in the forecast list). One row per coin, sorted by chance, then a day-by-day table for each coin with a chance above 0. It answers when the next cross could print and at what price.
- **Trigger price:** the close that puts the fast SMA on the slow SMA by each of the next 7 days (or 4 weeks) if price holds there. It is exact by construction (so the old "checked on 908 crosses" proved nothing and is gone). "Not possible yet" means no price can do it by then (a death cross); for a golden cross the same case reads "any close".
- **Chance and price:** 5,000 seeded paths of the last 365 candles' moves give the chance of a cross by each day or week, the likely date, and the cross price (median, 10–90%). The candle in progress starts from the live price and its random move is shrunk to the time left (return × √(time left)), so the weekly odds on a Sunday know the week so far (review 20 Dec 2026; before, it restarted from last week's close and the weekly numbers stayed frozen all week).
- **Labels:** the first row is the candle in progress, named by its date ("The 20 Dec candle", closing 00:00 UTC = 11:00 Sydney the next day), not "Tomorrow".
- **Ties:** fast = slow (to 1e-9) keeps the previous side, so a cross needs the fast SMA strictly past the slow one (fixed JUP weekly 20/50 and PEPE daily 50/200 dates, 20 Dec 2026). The board, forecast and watch use one rule (`sideOf` in `build/gxforecast.js`).
- **Backtest per coin** (`BT` in `build/crosswatch.js`, also `data.json` `cw.bt`; script knowledge/claude/crossprice/multi.py): every coin's own history. One day ahead the cross price was off by a median 1.0–2.9% (daily pairs). `hit` counts every day with a 60%+ call (85–100% came true), which overstates an email. `a1` is the email's own record, the first 60%+ call of each run: daily 60–92% came true (BTC 83% / 84%, LINK 50/200 67%, ARB 50/200 60%), most misses crossing 1–4 days late; weekly 80–100% on 1–10 cases. Emails, the box and this file now quote `a1`.
- **Ranges:** the box flags a coin whose wide (80%) range held under 78% in the proof test (now BTC 77%, ARB 74%), and weekly pairs with under 15 tested crosses.
- **BTC backtest since 2014:** the chance of a cross within 7 days was calibrated (95% said, 97% happened; under 5% said, none happened). The cross price was off by about 1% one day ahead and 3–4% at 3–7 days, which is about as good as today's close. The edge is timing.
- **Emails:** these are GitHub issues that mention the owner, opened by the workflow step "Email the cross watch alerts" with `issues: write`. One is sent when the chance reaches 60% within 7 days (daily) or for this week (weekly), once per episode. Another is sent when the cross prints, comparing the warning with what happened. State is in `history/crosswatch_alerts.json`, saved with the build. Coins are `WATCH` in `build/crosswatch.js` (= the forecast `COINS`). Each email carries that coin's own backtest line, with the email's own record (`a1`). The "cross printed" email pairs with the warning of the run that just ended (keyed by the cross before it). Trigger prices of 0 or below show as "not possible" / "any close", not as negative dollars. A crypto or gauge week only counts as closed once its Sunday is in (one day's grace).

## Close alert emails: USDT.D, USDT.D + USDC.D, TOTAL, TOTAL2ES, BTC, ETH and S&P 500 (23 Dec 2026, owner)
- An email when any of them **closes** a day (10D–200D) or a week (20W–200W) on the other side of an SMA, up or down. Same rule as "Last close across", closed candles only, so "not closed yet" sends nothing. One email per build covers every change, then lists all nine SMAs for each asset that changed.
- `build/closealerts.js` (`WATCH` = the assets). State: `history/close_alerts.json`, the last closed candle checked and its side per SMA, saved with the build. A late upload still reports every close it brings. If the file is deleted the next build records the sides and sends nothing.
- **Timing:** BTC and ETH come from the hourly Binance fetch, so their email follows the first build after the close. The four gauges come from the PC upload, usually about 11:20 Sydney after the 11:00 close (10:00 in winter), so their email follows that upload. No upload, no gauge email until the next one. The S&P 500 daily candle comes in the same upload, about 3 hours after New York closes; its weekly emails come Monday about 11:10 Sydney, when the week closes on this board, and wait for Friday's candle.
- Sent like the cross watch emails: `build/send_alerts.sh` opens a GitHub issue that mentions the owner. **Test email:** Actions → Build and deploy → Run workflow → `test_email`; it repeats each asset's newest real change and saves or deploys nothing. Rules test: `tests/closealerts.js`.

## Data
- `config/assets.json` lists every asset and its inputs. Crypto: Market-Data binance 1D + 1H (today and the live price only). Gauges: frozen TradingView 1D history (seeded 15 Dec 2026) + days from 4H/1H; USDT.D + USDC.D is their day-by-day sum (USDC.D alone not shown, owner 15 Dec). ETHBTC, STABLE.C, MEME.C: days from 4H. S&P 500, gold, silver, DXY, US10Y, US02Y, FRED:DFII10: Market-Data tv 1D. Stocks: repo stock-data (newest file wins).
- `build/build.js md sd [--force]` writes `public/data.json` and `public/freshness.json` (with the `series` list Market-Data's Check dashboards reads). Skips when inputs are unchanged; an asset that fails keeps its last good result.
- `tests/render.js` must pass before deploy.

## SMA Movement tab (25 Dec 2026, owner; BTC only)
- Third tab, `#movement`. `build/smamove.js` writes `assets[].mv` on every build from closed daily candles, so the counts and the "My read" comments move with each new day.
- **Condition 1**: BTC closes below its 20, 50, 100 and 200D SMAs; days until it closes back above the 50D, the 100D and the 200D (200D added 25 Dec 2026, owner). **Condition 2**: BTC closes above all four; days until it closes below the 50D, the 100D and the 200D. Day 0 is the first close beyond all four; the clock stops at the first close on the other side of its target, and only then can the next case start.
- **Conditions 3 and 4** (25 Dec 2026, owner): the same against the weekly SMAs. 3: BTC is below all four daily SMAs and below the 20 / 50 / 100 / 200W; days until a **weekly close** above it. 4: the mirror, until a weekly close below. Day 0 is the first daily close where both are true, against the last closed week's SMA; days are calendar days. Each line has its own clock, so 3 and 4 can run at the same time on different lines. `mv.c3` / `mv.c4`; `list` holds every past case (start, end, days, bear, % and day of the low / peak), shown in fold-outs.
- Tables: number of cases, first touch (wick), close, longest, and the low / peak close, all medians, split into bull and bear, plus "lasted 10+ days". While a clock runs, its day is compared with the past cases that had lasted as long; the date needs at least 5 of them.
- Bear markets are found by rule (all-time-high close followed by a 60% fall, ending at the lowest close once price doubled), so they are only known afterwards. The header also shows the weekly close against the 50-week SMA, which is known live.
- History from 19 Jan 2015 (Coinbase has missing days before that); a missing day fails this part and keeps the last good numbers. Rules: `tests/smamove.js`. Study: project file `knowledge/claude/BTC SMA Trend Shift Time Study.md`.

## Builds
Market-Data import dispatch (dashboards.json), the Refresh button (`/api/sma-status/refresh`), push, 01:25 UTC daily and 06:10 UTC weekdays (after the Daily stock data fetch; stock-data does not dispatch).
