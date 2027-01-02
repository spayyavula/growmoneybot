# GrowMoneyBot — strategy builder, backtester & TradingView bridge

**Web:** React (Vite), mobile-first · **Mobile:** Expo (iOS + Android) · **API:** Express on Netlify Functions · **DB:** MongoDB Atlas

Users sign up, build trading strategies from technical indicators, backtest them on crypto or US stock
history, export them as Pine Script v6 for TradingView, receive TradingView alerts through a personal
webhook — as push notifications on their phone — and run their own Pine scripts in the web Pine Lab.

```
growmoneybot/                      npm workspaces monorepo
├── packages/core/                 shared by web + mobile (pure JS: no DOM, no React, no Node APIs)
│   └── src/  indicators · catalog · evaluate · backtest · pine · api (client) · candles · chartData · csv · format
├── apps/web/                      React + Vite, mobile-first (deployed to Netlify)
│   └── src/  pages · components/app · engine/pineRunner.js (PineTS, web-only)
├── apps/mobile/                   Expo SDK 57 app (see apps/mobile/README.md)
│   ├── app/                       expo-router screens: (tabs)/index · alerts · account, strategy/[id], login, signup
│   └── src/                       api, auth (SecureStore), push, theme, components (WebView chart, rule editor…)
├── server/                        Express API: models, routes, push.js (Expo push), auth.js
├── netlify/functions/api.js
└── netlify.toml
```

## How the pieces fit

| Feature | Where it runs |
|---|---|
| Strategy builder + backtest | On the device (browser or phone). Only the metrics summary is saved. |
| Price data | `/api/market/candles` — crypto from Binance.US (no key), US stocks from Alpaca (free key) |
| Pine export | Generated on the device from the same rules the backtester uses |
| TradingView alerts | TradingView → `POST /api/webhooks/tv/<user token>` → stored → Expo push to the user's phones |
| Pine lessons | Web only — exercises run in the browser with PineTS; finished lessons are saved to the account |
| Pine Lab | Web only — PineTS runs the user's Pine Script in the browser |

### Mobile-first web
Styles start at phone width and add layout with `min-width` breakpoints (600 / 900 / 1100px). On phones the
app has a bottom tab bar, a sticky Save / Run backtest bar, one editor view at a time (Rules · Results · Pine ·
Alerts), card-style trade and alert lists, 44px touch targets and 16px inputs (no iOS zoom). From 1100px the
builder and results sit side by side. The site is also installable as a PWA (manifest + icons).

### Backtest rules (match TradingView's strategy tester defaults)
- Rules are checked on each bar's close; orders fill at the **next bar's open**.
- Position size = equity × % ÷ signal-bar close (Pine's `percent_of_equity`). An entry is skipped if the fill would cost more than available equity.
- Stop loss / take profit are active from the bar after the fill. If both are hit in one bar, the intrabar order follows TradingView's rule (whichever extreme is closer to the open comes first). Gaps fill at the open.
- Commission is % of traded value, charged on entry and exit. Net profit counts closed trades only; open P&L is shown separately.
- **Slippage (optional):** `risk.slippagePct` makes entries, signal exits and stop losses fill that much worse; take profits are limit orders and fill at the target. It's off by default and only stored when set, so existing rules keep their `specHash`. TradingView sets slippage in ticks, so the Pine export notes it instead of copying it.
- **Not simulated:** margin calls (TradingView partially closes large shorts), funding/borrow costs.

### Describe a strategy (plain English → rules, backtest and Pine)
`/app/strategies/describe`: the user types something like *"Buy Bitcoin on the 1h chart when RSI crosses above 30 and price is above the 200 EMA. Sell when RSI goes above 70. 3% stop loss."*
- **Translation:** `POST /api/describe` sends the text to Claude (`claude-haiku-5-5` by default) with a **structured output** JSON schema (`DESCRIPTION_SCHEMA` in `packages/core/src/describe.js`), so the reply always has the rule format's shape. Set `ANTHROPIC_API_KEY` to enable it. `DESCRIBE_MODEL` and `DESCRIBE_DAILY_LIMIT` (default 50 per user per day) are optional.
- **Fallback:** without a key, over the daily limit, or if the API fails, the built-in parser (`parseStrategyText`) reads common phrasings: crossovers, RSI/MACD/Bollinger/Stochastic/ATR levels, "and/or", stop loss, take profit, position size and capital.
- **Validation:** whatever the translator returns goes through `fromDescriptionJson`. Unknown indicators and comparisons are dropped and listed, numbers are clamped to the engine's limits, and anything the text leaves open uses the starter defaults.
- **Results:** the page shows how the text was read (rules, "filled in for you", "left out"), runs the normal backtest, and generates Pine Script with the normal generator. The Pine Script therefore always matches the backtest. *Save and open in the builder* keeps it.

### Pine Script course
`/app/pine/learn`: 12 short lessons from the first `plot()` to a strategy with exits, costs and webhook alerts. Each has runnable examples and one exercise.
- **Content and checker:** `packages/core/src/pineLessons.js`. An answer passes when it draws the same values and makes the same trades as the lesson's solution on fixed practice prices, so it can be written any way. `must` patterns cover what output can't show, such as using `input.int()`.
- **Adding a lesson:** add an entry to `PINE_LESSONS`. `server/pineLessons.test.js` checks that its examples run, its solution passes and its starter doesn't. Don't change an `id`, since finished lessons are stored by id.
- **Limits:** PineTS accepts some code TradingView rejects, and snippets without `run: true` are fragments for reading only.

### Guided builder (beginners)
`/app/strategies/guided` walks a new trader through five steps and produces a complete strategy:
1. **Market:** crypto or US stocks/ETFs, the symbol, the starting amount, and (stocks) a cash or margin account. Margin needs $2,000+.
2. **Style:** follow the trend (EMA crossover), buy the dip (RSI rebound), catch breakouts (Bollinger Band), or ride momentum (MACD + trend filter). Each comes with an honest trade-off.
3. **Pace:** a few times a day (1h), once a day (1d) or once a week (1w).
4. **Risk:** careful, balanced or bold. This sets position size, a stop loss scaled to the pace, and (careful) a profit target and a long-term trend filter. Stocks can use options spreads instead of shares, sized by the same risk level.
5. **Review:** the rules in plain English, warnings (margin minimum, settlement, option affordability, costs), a backtest on past prices against buy-and-hold, and *Save and open in the builder*.

The mapping from answers to rules lives in `packages/core/src/guided.js` (`buildGuidedStrategy`), so the mobile app can reuse it.

### Options overlay (estimated prices)
For US stocks and ETFs, a strategy can **trade as options**: the entry and exit rules still run on the stock, and each trade opens an options position instead of shares.
- **Liquid names only (`packages/core/src/liquidity.js`):** options are limited to the US stocks and ETFs averaging at least 20,000 option contracts a day on Cboe's exchanges (64 stocks and 27 ETFs; 2026 year to date, as of 28 August). Backtests, saving and the guided builder all apply it. CSV data isn't checked. Refresh the list a few times a year.
- **Listed contracts (`GET /api/market/options`):** the results can look up the real Alpaca contracts the strategy would open now. It takes the first listed expiry at least *N* days out where every leg has 100+ open interest and a bid-ask gap of at most 10% (or $0.05), and says what fails if none does. If the closest contracts fail, it tries nearby ones (delta within 0.07, width within half the target). Prices over 20 minutes old are labeled as not current. Free quotes are approximate (`ALPACA_OPTIONS_FEED=indicative`); `opra` needs a paid plan. It never places orders.
- **Positions:** a bull call debit spread or long call for long strategies; a bear put debit spread or long put for short ones. All are defined-risk: a trade can lose at most the premium paid.
- **Choosing contracts:** the bought leg by delta (0.5 ≈ at the money), spreads by dollar width (default $2), and expiry as the first Friday at least *N* days out (default 30).
- **Sizing:** as many contracts as fit in *max premium per trade* (default 25% of equity). Entries where one contract costs more are skipped and counted, and the results suggest a narrower spread or cheaper stock.
- **Exits:** the exit rule (filled at the next open), take profit / stop loss as % of the premium (checked at the close), or expiry. At expiry the position settles at intrinsic value.
- **Pricing (`packages/core/src/options.js`):** Black-Scholes with implied vol = the stock's realized vol over the last 20 trading days × 1.1 (never including the current day), a 4% rate, a bid-ask spread of 2% of each leg's price (min $0.02 wide), and $0.65 per contract per leg each way. All of these are adjustable. **Results are estimates**, labeled as such: real prices also depend on implied volatility, skew and liquidity.
- **Results:** the same metrics and cost check (gain on the premium before costs vs fees + bid-ask), plus what the rules would open at the latest close, with legs, cost, max loss/profit, breakeven and a payoff-at-expiry chart.
- **Not in this version:** options strategies can't be published to the marketplace, since their results aren't verified prices. TradingView can't trade options, so the Pine export trades the stock on the same signals with a note. Mobile runs options backtests; options settings are edited on the web.

### Small-account mode
Built for retail traders with a few hundred dollars:
- **Default:** new strategies and templates start from the crypto low-fee preset ($500, 95% per trade, 0.1% fees, 0.05% slippage). Strategies saved earlier keep their own settings.
- **Presets** under *Risk & costs*: crypto low-fee (0.1%) and retail-tier (0.6%) exchanges, stock cash account ($500) and margin account ($2,000). Each sets capital, fees and 0.05% slippage and keeps stops/targets.
- **Cost check** in results: the average price move a trade captures (before costs) against the round-trip cost (fees + slippage, both sides). Under 1× the strategy loses money after costs at any account size; under 2× is flagged as thin. Fees and slippage paid are shown in dollars.
- **Cash-account settlement (stocks):** with *Cash account* selected, results flag good-faith violations — positions bought with unsettled sale proceeds (T+1) and sold the same day — and warn when three fall within 12 months, which normally restricts the account for 90 days. Trading days use US Eastern time with daylight saving.
- **Marketplace:** algorithms whose verified average trade is at least 2× a small account's round-trip cost (0.3% crypto, 0.1% stocks) get a *Small-account friendly* badge and filter (`/api/marketplace?small=1`).

The indicators and the backtester were checked against PineTS on generated data: indicator values match to
~10 decimal places, and trade entry/exit bars and prices match for long and short strategies with
stop loss and take profit.

## API

| Method | Path | Auth | Purpose |
|---|---|---|---|
| POST | `/api/auth/signup` · `/api/auth/login` | — | `{ name?, email, password }` → `{ token, user }` |
| GET | `/api/auth/me` | ✓ | Current user (includes webhook token) |
| POST | `/api/auth/webhook-token` | ✓ | Issue a new webhook URL |
| GET/POST | `/api/strategies` | ✓ | List / create |
| GET/PUT/DELETE | `/api/strategies/:id` | ✓ | Read / update / delete |
| POST | `/api/strategies/:id/backtest` | ✓ | Save latest backtest metrics |
| PUT | `/api/auth/pine-lessons` | ✓ | `{ lessonId }` — mark a Pine Script lesson as finished |
| GET/POST, PUT/DELETE | `/api/pine`, `/api/pine/:id` | ✓ | Saved Pine Lab scripts |
| PUT | `/api/auth/settings` | ✓ | `{ notifyOnSignals }` push on/off |
| DELETE | `/api/auth/account` | ✓ | `{ password }` — deletes the account and all its data |
| POST / DELETE | `/api/devices` | ✓ | Register / remove a phone's Expo push token |
| GET | `/api/market/candles?market=crypto\|stocks&symbol=&interval=15m\|1h\|4h\|1d\|1w&bars=50-5000` | ✓ | OHLCV candles |
| GET | `/api/market/options?symbol=&direction=long\|short&structure=spread\|single&delta=&spreadWidth=&dte=` | ✓ | Listed contracts for a strategy, with a liquidity check |
| POST | `/api/webhooks/tv/:token` | token in URL | TradingView alert receiver (JSON or text) → push notification |
| GET/DELETE | `/api/signals` | ✓ | Received alerts (kept 90 days) |
| GET | `/api/marketplace?sort=followers\|live\|verified\|new&market=&q=` | optional | Published algorithms (results only, never rules) |
| GET | `/api/marketplace/:id` | optional | Algorithm page; rules included for followers, the author and admins |
| POST | `/api/marketplace` | approved expert | `{ strategyId, summary, description?, tags? }` → server re-runs and publishes |
| PUT · POST | `/api/marketplace/:id` · `/:id/republish` | author | Edit listing / list-unlist · publish a new version |
| POST/DELETE | `/api/marketplace/:id/follow` | ✓ | Follow / unfollow |
| PUT | `/api/marketplace/:id/follow` | follower | `{ notify }` — trade alerts for this algorithm on/off |
| POST · GET | `/api/marketplace/:id/copy` · `/:id/dataset` | follower | Copy rules into my strategies · frozen dataset for re-checking |
| GET · POST · PUT | `/api/experts/me` · `/apply` · `/me` | ✓ | Expert program status, application, profile |
| GET | `/api/experts/:id` | — | Public expert profile + published algorithms |
| GET/POST | `/api/admin/experts…` · `/api/admin/algorithms…` | admin | Approve / reject / revoke experts; remove / restore algorithms |

## Expert marketplace

Approved expert traders publish algorithms; anyone can browse the results, and followers unlock the rules.

- **Experts are approved by hand.** Traders apply from *Account → Expert program*. Admins (emails in `ADMIN_EMAILS`) review applications at `/app/admin`.
- **Results are verified, not uploaded.** On publish the server fetches the price history itself (completed bars only), runs the shared backtest engine, and stores the frozen rules, the exact dataset and a receipt: SHA-256 fingerprints of the rules (`specHash`), the data (`dataHash`) and `{ engine, specHash, dataHash, metrics }` (`receiptHash`). CSV data can't be published, and a backtest needs at least 10 closed trades.
- **Live track record.** From the publish date, only trades the rules enter after publishing count (indicators warm up on earlier bars). It refreshes when the page is viewed and every 15 minutes via the scheduled function `netlify/functions/refresh-live.mjs` (at :02, :17, :32, :47) — but only for algorithms where a new bar should have closed since the last refresh, so nothing is fetched while no new data can exist.
- **Followers get trade alerts.** When the live refresh finds that a followed algorithm entered or exited a trade, each follower gets an entry on their Alerts page and a push notification (if *Alert notifications* is on). A rule signal is sent as soon as its bar closes ("enters at the next open"); stop loss / take profit when hit. `live.notifiedThrough` records the newest bar already alerted and is claimed atomically, so the hourly job and a page view never both send. Followers can mute one algorithm with *Alert me when it trades*. Alerts older than two bars (at least a day) are skipped. Alerts arrive within about 15 minutes of the bar closing, on every timeframe.
- **New versions don't erase history.** Publishing changed rules creates a new version, restarts live tracking, and keeps the old version's verified and live results in the algorithm's history.
- **Fair rankings.** Every algorithm also gets a risk profile: annual volatility, a 1–5 risk rating (the worse of a volatility band and a drawdown band), and its return scaled to 10% volatility (Sharpe × 10), so leverage can't buy a top spot. The default sort uses `rankScore`: the live risk-adjusted return once there are 30+ live bars and 3+ live trades, otherwise the backtest's at half weight. These stats are derived from the equity curve and are deliberately kept out of the receipt, so they can change without breaking re-checks.
- **Fact sheets.** `/marketplace/:id/factsheet` is a printable one-pager: growth of 100 vs. holding the symbol and the market (Bitcoin for crypto, SPY for stocks), monthly returns, key facts and the receipt, plus a 1200×630 share image drawn in the browser.
- **Anyone following can re-check.** The algorithm page downloads the frozen dataset and re-runs `verifyBacktest` from `@gmb/core` in the browser, then compares all fingerprints and metrics.
- **Not in this version:** paid subscriptions and revenue sharing for experts, and trade alerts for people who don't follow an algorithm.

## 1. Accounts you need

1. **MongoDB Atlas** (free M0): create a cluster, a database user, allow `0.0.0.0/0` under Network Access, copy the connection string.
2. **Alpaca** (free) for US stocks: sign up at https://alpaca.markets, open the paper-trading dashboard and generate API keys. The free plan uses the IEX feed (`ALPACA_FEED=iex`).
3. **TradingView**: webhook alerts need a paid plan with two-factor authentication on. Users bring their own account.

Crypto data needs no key.

For the mobile apps you'll also need an **Expo** account (free) for EAS builds and push, an **Apple Developer
Program** membership, a **Google Play Console** account, and a **Firebase** project for Android push.
Details in [apps/mobile/README.md](apps/mobile/README.md).

## 2. Run locally

```bash
cp .env.example .env     # fill in MONGODB_URI, JWT_SECRET, ALPACA keys
npm install              # installs every workspace (web, mobile, core, server)
npm install -g netlify-cli
npm run dev              # web + API at http://localhost:8888
npm run dev:mobile       # Expo dev server for the phone app (separate terminal)
npm test                 # unit tests (node:test)
```

## 3. Deploy to Netlify

1. Push to GitHub → Netlify **Add new site → Import an existing project**. Build settings come from `netlify.toml`.
2. **Site configuration → Environment variables**: `MONGODB_URI`, `JWT_SECRET` (48+ random bytes), `CORS_ORIGIN=https://growmoneybot.com`, `ALPACA_API_KEY`, `ALPACA_API_SECRET`, `ALPACA_FEED=iex`, and optionally `EXPO_ACCESS_TOKEN` (push security).
   `netlify.toml` installs only the web app, core and server on Netlify, so the Expo app doesn't slow web deploys.
3. Deploy, then check `https://<site>.netlify.app/api/health` and `/api/health/db`. If the second one fails, check Network Access in Atlas, and whether the free cluster is paused (Atlas pauses it after 30 idle days).
4. **Domain management → Add a domain** → `growmoneybot.com` (Netlify DNS, or `A @ 75.2.60.5` + `CNAME www <site>.netlify.app`).

## TradingView alert setup (what users do)
1. Copy the generated Pine Script → TradingView Pine Editor → **Add to chart**.
2. **Create alert** → condition: the strategy → message: `{{strategy.order.alert_message}}`.
3. **Notifications → Webhook URL**: the URL shown on the *Alerts* page (web) or *Alerts* tab (app).
4. In the mobile app, turn on **Account → Alert notifications** to get each alert as a push.

## ⚠️ Licensing: PineTS (Pine Lab)

Pine Lab uses [PineTS](https://github.com/LuxAlgo/PineTS), licensed **AGPL-3.0** (commercial licenses
available from LuxAlgo). Running AGPL code in a hosted product generally obliges you to publish your
source code to users. Before launching, either get legal advice and comply, buy a commercial license, or
remove the module:

- delete `apps/web/src/engine/pineRunner.js`, `apps/web/src/pages/PineLab.jsx`, `PineCourse.jsx`, `PineLesson.jsx` and `server/pineLessons.test.js`
- remove the `/app/pine` routes in `apps/web/src/App.jsx` and its entry in `NAV` in `AppLayout.jsx`
- `npm uninstall pinets -w @gmb/web`

The mobile app doesn't include PineTS; its Account tab links to Pine Lab on the web.

Everything else (builder, backtester, Pine export, webhooks) is independent of PineTS.
Lightweight Charts is Apache-2.0 and shows TradingView attribution on the chart, which its license requires.

## Before going live
- Rate limits cover login, sign-up, account deletion, the contact and waitlist forms, and the TradingView webhook (`server/rateLimit.js`, counters in MongoDB).
- Add password reset and email verification.
- Mobile: run `eas init`, set up APNs + FCM credentials, and test push on real phones with a development build.
- App Store / Play listing: describe GrowMoneyBot as an educational backtesting tool (it never places trades), keep the disclaimers, give reviewers a demo login. In-app account deletion is already included (Account tab).
- Have the disclaimer and terms reviewed; backtests are hypothetical and the product isn't investment advice.
