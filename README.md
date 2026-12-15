# SMA Status

Board at https://dashboards.mbzazad.workers.dev/sma-status/ (owner-only, behind the home site's Cloudflare Access).

For every asset on the dashboards (36 Binance coins, 12 market gauges, 19 stocks, metals & macro), price against the
10D, 20D, 50D, 100D, 20W, 50W, 100W and 200W simple moving averages, % away, and the date of the last daily / weekly close across each one.

## Rules (match the owner's TradingView table, checked 15 Dec 2026 on CRYPTOCAP:TOTAL: all 7 values and dates identical)
- SMA = mean of the last N **closed** daily / weekly closes. "Price vs" = latest price (newest closed 1H candle) vs that SMA.
- "Last close across" = the last closed day / week whose close sat on the other side of the SMA from the one before. Weeks are Monday–Sunday UTC and dated by their last day (Sunday for crypto, the last trading day for stocks).
- When the live price is already on the other side, the row adds "Price is above/below now · day/week not closed yet".
- An asset without enough history shows "Needs N closed days/weeks".

## Data
- `config/assets.json` lists every asset and its inputs. Crypto: Market-Data binance 1D + 1H (today and the live price only). Gauges: frozen TradingView 1D history (seeded 15 Dec 2026) + days from 4H/1H; USDT.D + USDC.D is their day-by-day sum (USDC.D alone not shown, owner 15 Dec). ETHBTC, STABLE.C, MEME.C: days from 4H. S&P 500, gold, silver, DXY, US10Y, US02Y, FRED:DFII10: Market-Data tv 1D. Stocks: repo stock-data (newest file wins).
- `build/build.js md sd [--force]` writes `public/data.json` and `public/freshness.json` (with the `series` list Market-Data's Check dashboards reads). Skips when inputs are unchanged; an asset that fails keeps its last good result.
- `tests/render.js` must pass before deploy.

## Builds
Market-Data import dispatch (dashboards.json), the Refresh button (`/api/sma-status/refresh`), push, 01:25 UTC daily and 06:10 UTC weekdays (after the Daily stock data fetch; stock-data does not dispatch).
