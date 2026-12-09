# BTC Cycle Monitor

**Live:** https://0xtrvkc.github.io/btc-monitoring-dashboard/

Where is Bitcoin in its halving cycle? 17 on-chain, miner, trend and momentum
indicators (MVRV, NUPL, MVRV-Z, LTH-MVRV, CVDD, Puell, Mayer, Pi Cycle, 2Y/4Y MA,
AHR999, RSI, risk…), one composite, and an honest backtest of every one of them.

- Static site: no backend, no build step
- Desktop-first (≥ 1280 px)
- Sibling of the [MVRV dashboard](https://github.com/0xtrvkc/dynamic-btc-analytics-dashboard), with the same cycle rules:
  - **Top** = highest close ≤ 730 days after the halving
  - **Bottom** = lowest close after that top, before the next halving

---

## Views

| View | In one line |
|---|---|
| [Where am I?](#where-am-i) | Bottom / top zone right now, and how many indicators agree |
| [Valuation zone](#valuation-zone) | Cheap / overheated vs the last 4 years, and what came next |
| [Risk & dynamic DCA](#risk--dynamic-dca) | 0–1 risk metric with buy / sell bands, and a weekly buy-more / sell-some strategy vs plain DCA |
| [Top & bottom zones](#top--bottom-zones) | Weekly zone map of every indicator since 2012 |
| [Heatmaps](#heatmaps) | Eight big heat grids with written findings |
| [Cycle overlay](#cycle-overlay) | Every cycle on one x-axis, indicator above price |
| [Cycle clock](#cycle-clock) | One polar turn per cycle |
| [Cycle extremes](#cycle-extremes) | Peaks / bottoms per cycle, fitted and projected |
| [Predictions](#predictions) | 39 models for the next top / bottom, plus a Monte Carlo |
| [Backtest](#backtest) | Did each indicator actually call past turns? |
| [Indicator pages](#indicator-pages) | Everything about one indicator |

**Shortcuts:** `⌘K` jump anywhere · `1`–`9` views · `0` heatmaps · `[` `]` previous / next indicator · ↓ Summary = text export

### Where am I?
The answer first.
- Bottom / top zone, and how many indicators agree
- Timing compared with past bear markets
- Cycle position ring and Cycle Heat gauge
- CoinTH's own checklists
- Price levels that would flip each indicator
- Same day in past cycles (table)
- A tile per indicator

### Valuation zone
A port of the MVRV dashboard's tab, with the same rules.
- **Measures:** MVRV, price / 200-week average and Mayer, each ranked against its own last 4 years, plus Cycle Heat
- **Zones:** cheapest 20% = *Cheap*, cheapest 5% = *Very cheap*, dearest 20% = *Overheated*
- **Next 12 months per zone**, with episode counts
- **S1 / S2 / S3 scaled buying vs plain weekly DCA**, over rolling 4-year periods and per cycle, switchable between the four measures
- The tracked hypothesis registered on 2026-11-22
- A compact strip of the four gauges sits above every view

### Risk & dynamic DCA
A 0–1 risk metric split into ten 0.1 bands (blue = buy below 0.4, red = sell from 0.7), in the style of the risk charts in Benjamin Cowen's videos.
- **Sources:** *Price risk* — (ln price − ln 374-day average) × (days since genesis)^0.395, rescaled 0–1 (a public rebuild, not the unpublished original) · *Cycle Heat* ÷ 100 (the 13 composite indicators) · *Blend* of the two
- **Scale:** *Hindsight* (full-history min / max, like the published charts) or *Walk-forward* (only data known on each day)
- Price coloured by risk with the risk line and bands on a second axis, today's band and action, and the BTC price at each band today
- Share of days in each band and the next 12 months' return
- **Dynamic DCA:** $100 a week; buy 3× / 2× / 1.5× (plus part of the saved cash) below 0.3, 1× up to 0.6, 0.5× to 0.7, then sell 1 / 3 / 5% of the stack a week. Compared with plain DCA per cycle and over the whole history. The multiples were chosen after seeing the results, so this is in-sample.

### Top & bottom zones
- Weekly zone map of every indicator since 2012
- Breadth: how many indicators are in a zone each day
- Board showing the distance to each line

### Heatmaps
Eight large heat grids you can hover. Each one explains what it shows and how to read it, and lists findings written from today's data.

| Heatmap | What it shows |
|---|---|
| **What came next** | Indicator × its 4-year percentile decile → BTC return over the next 30d – 2y (median, % up, 10th / 90th pct). Spearman ρ per row, episode counts, today ringed. |
| **Cycle DNA** | Indicator × the 48 months after the halving. Shows the completed-cycle average, any single cycle, or live minus average. |
| **Monthly returns** | Calendar of monthly returns, plus seasonality split by halving-year type (H, H+1, H+2, H−1). |
| **Cycle months** | Drawdown from the cycle high, return, or multiple of the halving-day price. Every cycle is aligned to its halving. One column per month, week or day. |
| **Independent signals** | Clustered correlation matrix of the indicators (levels or 4-week changes) and the effective number of independent signals. |
| **Cointegration** | Engle-Granger p-value for every pair of BTC price and the anchors behind the ratio indicators (realized price, LTH realized price, CVDD, production cost, 200-day / 2-year / 4-year MA, AHR999 base), in logs, weekly. Hover for β, the half-life of the gap and today's gap in σ. |
| **Buy year × sell year** | Annualised return for every buy year / sell year pair. |
| **Daily calendar** | One row per year, one pixel per day, for any indicator. Halvings and cycle turns are ticked. |

### Cycle overlay
- Every cycle on one x-axis: % of the halving interval, or days since the halving
- Indicator panel above a BTC price panel (indexed to 1× the day before each halving, log scale)
- One crosshair reads every cycle
- ▲ peak / ▼ bottom markers for the indicator and price, plus a table of which turned first
- Hover a cycle to highlight it, click to pin it
- Also shown on every indicator page

### Cycle clock
- Polar chart per indicator: one clockwise turn per cycle, with the halving at 12 o'clock
- Radius = value or 4-year percentile
- Replay / scrub by day since the halving, focus on one cycle
- Small multiples of every indicator

### Cycle extremes
- **Lead & lag:** did each indicator peak / bottom (or first flag its zone) before or after the price top / bottom, per cycle?
- **Fits:** each indicator's ▲ peak and ▼ bottom per cycle, fitted across cycles and projected to the next one, with the BTC price that projection implies today
  - linear `y = a·cycle + b`
  - log `y = a·ln(cycle) + b` (as in the MVRV dashboard)
  - exponential, for ratio indicators
- **Honest check:** each cycle is re-predicted from earlier cycles only and compared with "same as last cycle"
- **Zone days:** share of each cycle spent in the bottom / top zone

### Predictions
Price and date of each cycle's top and bottom.
- **39 models** (cost-basis anchors, anchor trends, drawdown, diminishing returns, analog days, timing) plus naive baselines, each scored walk-forward on past cycles
- **Headline** = median of all models (no winner-picking)
- Overview chart of every forecast box vs the actual turn, model leaderboards, forest plot and day-by-day replay
- **Live track record:** the daily job appends forecasts to `data/forecasts.json`, and they are never recomputed
- **Monte Carlo:** 5,000 paths to the next halving next to a driftless random walk, with a fan chart, the probability of trading through key levels, and a walk-forward test of whether the bands held
  - Paths are a block bootstrap of past cycles (30-day blocks taken from the same point after the top, or after the halving if the top isn't final yet), scaled to today's 1-year volatility

### Backtest
- Every indicator × every completed top and bottom, with four threshold methods
- Fit map (walk-forward vs hindsight) and a verdict: **Sharp · Correct · Overfit · Underfit**
- Robustness rerun that flags fragile verdicts
- How grading works is explained [below](#how-the-backtest-grades)

### Indicator pages
- Price, indicator and percentile stacked, with one crosshair
- **Distribution:** histogram of the last 4 years (or all history) with a fitted bell curve, mean and ±1/2/3σ lines, today's z-score, and how far the real shape is from a bell (share within ±kσ, skew, kurtosis). Ratio indicators are fitted on a log scale. The zones still use percentile ranks; this card shows why
- **Relationship with price** (weekly samples):
  - Correlation of weekly changes with BTC's log return: full history (Pearson and Spearman), rolling 52 weeks, and at leads / lags of ±26 weeks with a ±1.96/√n noise band. Levels are never correlated, because two trends correlate by accident
  - Augmented Dickey-Fuller test on the indicator's level (ln level for ratios): p-value and half-life of mean reversion
  - For ratio indicators: Engle-Granger cointegration of ln price on ln anchor, with β, p-value, half-life of the spread and today's spread in σ. p-values use MacKinnon's response surfaces
- Zone bands, conventional and fitted lines
- Cycle overlay, cycle clock and per-cycle table
- Backtest by method
- Zone-days breakdown (named zones, conventional lines or 4y percentile, with average price)

---

## Two kinds of zone

| Zone | How it works |
|---|---|
| **Conventional** | Published thresholds (NUPL 0 / 0.75, MVRV 1 / 3.5 …). They were chosen with hindsight, so the backtest treats them as in-sample. |
| **Adaptive** | Today's value ranked within the indicator's own last 4 years. ≤ 10th percentile = bottom zone, ≥ 90th = top zone. Nothing is fitted, so it adapts as cycle peaks shrink. |
| **Cycle Heat** | Average 4-year percentile of 13 indicators. NUPL is left out because it is 1 − 1/MVRV, so its rank is identical to MVRV's. |

## How the backtest grades

Each completed top / bottom gets a grade from 0 to 3:

| Grade | Meaning |
|---|---|
| **Sharp** (3) | In the zone within ±30 days of the turn, and the first signal ≤ 60 days early |
| **Correct** (2) | First signal ≤ 1 year early |
| **Early** (1) | Signalled, but more than a year early |
| **Missed** (0) | Never in the zone within ±30 days of the turn |

- A false alarm (> 180 days from the turn) costs one grade
- **Methods:** conventional, adaptive, walk-forward (threshold learned from earlier cycles only) and in-sample (hindsight)
- **Overfit** = in-sample beats walk-forward by ≥ 1 point
- **Fragile** = the verdict changes when rerun with ±60 or ±90-day fitting windows
- 3 bottoms and 4 tops is anecdote, not statistics

---

## Files

| Path | Purpose |
|---|---|
| `index.html`, `css/app.css` | Shell and glass theme (light / dark) |
| `js/config.js` | Halvings and the indicator registry (add an indicator here) |
| `js/engine.js` | Pure analysis: grid, percentiles, cycles, zones, backtest |
| `js/clock.js` | Polar cycle clock (SVG) |
| `js/overlay.js` | Cycle overlay vs price (two linked Chart.js panels) |
| `js/extremes.js` | Cycle extremes, regression and zone days |
| `js/heatmaps.js` | Heatmap analytics (pure) |
| `js/valuation.js` | Valuation zone engine (mirrors the MVRV dashboard's `computeValuation`) |
| `js/stats.js` | Mean, σ, z-score, histogram and fitted normal curve for the Distribution card; Pearson / Spearman (pure) |
| `js/coint.js` | OLS, ADF and Engle-Granger tests (MacKinnon p-values), rolling / lagged correlation with price, pairwise anchor matrix (pure) |
| `js/risk.js` | Risk metric (0–1), its bands and the dynamic DCA backtest (pure) |
| `js/views/*.js` | One file per view |
| `js/data.js` | Loads `data/*.json`, falling back to the live API per series |
| `data/*.json` | Daily snapshots of the CoinTH API (column format) |
| `scripts/fetch_cointh.mjs` | Fetch and validate (never lets history go backwards or shrink) |
| `scripts/check_engine.mjs` | Headless engine run: `node scripts/check_engine.mjs [id]` |
| `scripts/check_heatmaps.mjs` | Headless heatmap run: `node scripts/check_heatmaps.mjs` |
| `scripts/check_stats.mjs` | Headless distribution run: `node scripts/check_stats.mjs [all]` |
| `scripts/check_coint.mjs` | Self-tests on simulated data, then correlation / cointegration per indicator: `node scripts/check_coint.mjs [pairs]` |
| `.github/workflows/update-data.yml` | Daily refresh at 00:00 UTC (07:00 Bangkok) |
| `vendor/` | Chart.js 4.4.1 and the annotation plugin (MIT) |

### Run locally

ES modules need `http://`, not `file://`. From the repo, run:

```bash
python3 -m http.server
```

Then open http://localhost:8000.

---

## Data & credit

- **Indicator data:** [cointh.com Bitcoin Indicators API](https://cointh.com/api-docs), free for personal and commercial use with credit. There's no SLA, so the daily snapshot keeps the site working when the API is down.
- **Halving dates** come from the blockchain (mempool.space, with blockstream.info as backup) and are written to `data/latest.json` by the same daily job. When a halving happens, the next cycle starts on its own and the following halving is estimated from recent block times. No code changes are needed for new cycles.

### If data stops
- The title-bar date turns amber when data is more than 3 days old, and red after 7
- A banner names any indicator that stopped updating
- Stale indicators drop out of Cycle Heat
- The daily job (`scripts/health_issue.mjs`) opens a `data-health` GitHub issue when a source fails or goes stale (GitHub emails you), and closes it on recovery

---

*Historical, descriptive analysis. Not financial advice.*
