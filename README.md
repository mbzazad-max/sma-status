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
- Sections: crosses within 7 / 14 / 30 / 90 days (newest first); "Could cross next" = the unfinished candle at the latest price already crosses ("Crossing now"), or the gap is closing fast enough to cross within 14 days / 8 weeks at the last 5 candles' pace, or the gap is under 1%; and every asset by category.
- Category chips and the search box filter this tab too. `#crosses` opens it directly.

## BTC cross forecast column (added 20 Dec 2026, owner)
- On the Golden / Death cross tab, BTC rows get a **Claude forecast (BTC)** column in "Crossed in the last N days" (its cross within 90 days) and "Could cross next" (from today's price, "if it crosses"). The column only shows when a BTC row with a forecast is in that table.
- Engine `build/gxforecast.js`: every earlier BTC cross of the same pair and direction since Dec 2014 (Market-Data `tv/COINBASE_BTCUSD_1D` before Binance starts in Aug 2017, Binance BTCUSDT 1D after), blended with an average BTC day, weight n / (n + 10). Gives 10 / 25 / 50 / 75 / 90% prices and dates at 30, 60 and 90 days, and the share of past cases that ended higher. Once a horizon passes, the cell shows the real price and whether it landed in the wide range.
- Proof test, run on every build (walk-forward, only what was known on each cross's day), is in `data.json` `gxf.proof` and summarised under the tables. On 20 Dec 2026: the wide (80%) range held 77% of 109 tests at 90 days, the likely (50%) range 49%. The up/down lean was no better than always saying up, so "% higher" is a base rate. Regime filters (bull/bear year, price vs 365D SMA, weekly 20/50 side) were tested and made it worse, so they are off. Full study: project file `knowledge/claude/BTC Golden Death Cross Study.md`.

## Data
- `config/assets.json` lists every asset and its inputs. Crypto: Market-Data binance 1D + 1H (today and the live price only). Gauges: frozen TradingView 1D history (seeded 15 Dec 2026) + days from 4H/1H; USDT.D + USDC.D is their day-by-day sum (USDC.D alone not shown, owner 15 Dec). ETHBTC, STABLE.C, MEME.C: days from 4H. S&P 500, gold, silver, DXY, US10Y, US02Y, FRED:DFII10: Market-Data tv 1D. Stocks: repo stock-data (newest file wins).
- `build/build.js md sd [--force]` writes `public/data.json` and `public/freshness.json` (with the `series` list Market-Data's Check dashboards reads). Skips when inputs are unchanged; an asset that fails keeps its last good result.
- `tests/render.js` must pass before deploy.

## Builds
Market-Data import dispatch (dashboards.json), the Refresh button (`/api/sma-status/refresh`), push, 01:25 UTC daily and 06:10 UTC weekdays (after the Daily stock data fetch; stock-data does not dispatch).
