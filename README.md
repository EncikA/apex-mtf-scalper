# Apex MTF Scalper v10.1

A **24/5 multi-timeframe (MTF) scalping Expert Advisor** for **MetaTrader 5** and **MetaTrader 4** featuring **10-pip step trailing stop loss**, **2-step capped runner TP (`+40.0p / +50.0p`)**, **exact pessimistic MT5 intra-bar tick-order parity**, **valid-setup continuation re-entry** (with risk-free free-roll slot unlock and immediate `-20p` SL disarm), and **IS Geo-Calmar James-Stein Shrinkage Risk-Parity** sizing across **14 instruments**. Paired with a strictly causal C/Node.js walk-forward backtest engine, **live IS optimizer**, **live 14-pair shared-account portfolio simulator**, and **5 built-in risk tiers**.

- **Live Online Terminal & Backtester:** https://apex-mtf-scalper.cloud.run (Cloud Run revision `apex-mtf-scalper-00011-5cw`, region `asia-east1`)
- **Execution Timeframes:** **M1 + M3** (native `PERIOD_M3` in MT5; real-time in-memory **Synthetic M3** built from `PERIOD_M1` in MT4 — no offline charts)
- **Macro Trend Reference:** **M15 + M30**
- **Stop & Trailing Architecture:** Hard **30.0-pip Take Profit / 20.0-pip Stop Loss** (`1.5R`) + **10-pip step trailing stop loss** (`trailDistPips = 10.0`, `trailStepPips = 10.0`, optional **2-step capped runner TP `+40.0p / +50.0p`** via `InpTrailExtendTP` — selected on `10/14` pairs strictly In-Sample while `4/14` keep fixed `+30.0p` TP) + pessimistic MT5 intra-bar tick-order resolution (`O→L→H→C` bull / `O→H→L→C` bear), zero martingale, zero grid doubling, zero averaging down
- **5 Built-In Risk Tiers (`ENUM_RISK_TIER`):** `Full Compound (100%)`, `ECN 100-Lot Cap ($20k/slot)`, `Half-Kelly (50%)`, `Profit-Vault (20%)`, and `Fixed-Base (0%)` — plus optional intra-day floating equity guard (`InpMaxFloatingDdPct`)
- **Dataset:** **`25,145,000` M1 bars** across **14 instruments** (`2022-01-01` through **`2026-12-26`** — last trading close `2026-12-25` FX / `2026-12-24` Gold), Raw-Spread ECN Bid/Ask + slippage, strictly causal closed-bar alignment (`openTime + period <= T`), pessimistic SL-first & MT5 tick-order intra-bar resolution

---

## v10.1 Performance Summary (Shared \$10,000 Account, 2022–2026)

In-Sample parameter selection and **IS Geo-Calmar James-Stein Shrinkage Risk-Parity** calibration (`exp = 0.20`, clamped `[0.85, 1.15]`, base risk `1.25%`, per-pair `1.06%–1.42%`, `12` max account slots) ran strictly on **`2022–2024`** (`780` weekdays, zero `2025` or `2026` peeking). Frozen v10.1 presets were then evaluated on **two full unseen Out-of-Sample years (`2025-01-01` to `2026-12-26`)**.

- **14 / 14 pairs profitable** on **Full 5Y** and **IS (`2022–2024`)**, **`9 / 14` pairs profitable** on **Unseen OOS (`2025–2026`)**.
- **More trades & net pips than v10.0 and v9.0:** `10,643` shared-account trades (`8.20/day`, `+1,052` vs `v10.0` / `+1,323` vs `v9.0`) and `11,950` standalone trades (`+21,455.5p` standalone), including **`473` valid-setup continuation re-entries** (`3,080` trailing-SL exits and `538` break-even locks).
- **2-Step Capped Runner TP Fix:** Replaced the `v10.0` unreachable `milestone + 30p` runner TP with `ext_steps = min(2.0, steps + 1.0)` (`+40.0p / +50.0p` max cap), restoring TP exits across runner pairs (e.g. `EURCHF` rose from `0` TP hits in `v10.0` to **`35` TP hits** in `v10.1`).
- **Every risk tier (`1` through `5`) stays net profitable in Full 5Y, IS, OOS 2025, AND OOS 2026**, with Tier 1 cutting MaxDD to **`73.13%`** (lowest among `v8.0–v10.1`) and jumping to **`+45.62%`** in OOS 2026 (vs `+0.31%` in `v10.0` and `+28.07%` in `v9.0`).

### Version Evolution (`v6.0` → `v10.1`)

| Version | Default Sizing | Slots | Pairs+ (5Y · IS · OOS) | Trades | WR / PF | Net Pips | Final Equity (\$10k) | Avg Daily (vs \$10k) | Max DD | OOS 2025 / 2026 |
| --- | --- | ---: | --- | ---: | --- | ---: | ---: | ---: | ---: | --- |
| **v6.0** | 20% Profit-Vault | 10 | 13/14 · 14/14 · 7/14 | 8,310 | 42.68% / 1.12 | +11,150.0p | \$312,796.71 | +2.333%/d | 30.49% | +40.62% / +15.40% |
| **v7.0** | 20% Profit-Vault | 16 | 14/14 · 14/14 · 6/14 | 15,054 | 42.87% / 1.13 | +21,620.0p | \$166,384.93 | +1.205%/d | 24.99% | +43.76% / +19.84% |
| **v8.0** | 100% Full Compound | 12 | 14/14 · 14/14 · 14/14 | 9,199 | 50.56% / 1.19 | +17,120.5p | \$336,025,526.47 | +2,588.717%/d | 77.76% | +3,865.84% / -7.48% |
| **v9.0** | 100% Compound (5 Tiers) | 12 | 14/14 · 14/14 · 14/14 | 9,320 | 50.47% / 1.19 | +17,183.0p | \$181,735,276.30 | +1,400.041%/d | 75.93% | +2,519.65% / +28.07% |
| **v10.0** | 100% Compound (5 Tiers) | 12 | 14/14 · 14/14 · 10/14 | 9,591 | 49.52% / 1.15 | +15,010.0p | \$48,924,625.01 | +376.846%/d | 79.58% | +388.34% / +0.31% |
| **v10.1** | **100% Compound (5 Tiers)** | **12** | **14/14 · 14/14 · 9/14** | **10,643** | **48.62% / 1.17** | **+18,407.5p** | **\$83,262,458.32** | **+641.390%/d** | **73.13%** | **+402.61% / +45.62%** |

### v10.1 Five Risk Tiers (Exact Same Frozen Signals)

| Risk Tier | Reinvest / Cap | Final Equity (\$10k start) | 5Y Net Return | Avg Daily Profit (vs \$10k) | Geo Daily | Max DD | OOS 2025 | OOS 2026 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Tier 1 — Full Compound (`100%`)** | 100% / Uncapped | **\$83,262,458.32** | +832,524.58% | **+641.390%/d** (+\$64,139.03/d) | +0.6979%/d | **73.13%** | +402.61% (+3,281.0p) | **+45.62%** (+1,497.0p) |
| **Tier 2 — ECN 100-Lot Cap** | 100% / \$20k risk/slot | **\$11,965,245.49** | +119,552.45% | **+92.105%/d** (+\$9,210.51/d) | +0.5475%/d | **38.61%** | +51.08% (+3,121.5p) | **+29.94%** (+2,749.0p) |
| **Tier 3 — Half-Kelly (`50%`)** | 50% / Uncapped | **\$5,185,177.83** | +51,751.78% | **+39.870%/d** (+\$3,987.04/d) | +0.4827%/d | 46.64% | +120.27% (+2,819.5p) | **+77.86%** (+2,389.0p) |
| **Tier 4 — Profit-Vault (`20%`)** | 20% / Uncapped | **\$570,854.92** | +5,608.55% | **+4.321%/d** (+\$432.09/d) | +0.3121%/d | **35.46%** | +54.80% (+3,121.5p) | **+40.19%** (+2,749.0p) |
| **Tier 5 — Fixed-Base (`0%`)** | 0% / Linear | **\$141,222.20** | +1,312.22% | **+1.011%/d** (+\$101.10/d) | +0.2042%/d | **35.13%** | +19.96% (+3,121.5p) | **+13.65%** (+2,749.0p) |

> **Compounding Reality Check & Trade Closure Anatomy:**
> - **Why `+641.390%/day` ≠ `+1,000%` in a single day:** Achieving `+1,000%` in a single day (`11×/day`) is mathematically impossible with hard `30p TP / 20p SL` and non-martingale risk. `+641.390%/day` is the **5-year cumulative net profit divided by the initial `\$10,000` deposit and `1,298` weekdays** from **`+0.6979%/day` geometric compounding** (users can explore higher risk multipliers in the live Portfolio Simulator).
> - **Trade Closure Breakdown (`TP / TRAIL / BE / SL`):** Across `10,643` shared-account v10.1 trades: **`1,557` (`14.6%`) closed at TP (`+30p`, or capped `+40p / +50p` runner TP)**, **`3,080` (`28.9%`) closed via 10-pip step trailing SL**, **`538` (`5.1%`) closed at causal Break-Even profit lock (`+1.5..+2.0p`)**, and **`5,468` (`51.4%`) closed at the capped `-20p` SL** (`48.62%` profitable exits, average hold `434.5m`, max consecutive losses `18` across 5 years, max pip drawdown `1,819.5p`). Unseen OOS `2025–2026`: `4,440t` (`8.57/d`), `+4,778.0p`, `+631.92%`. Across `11,950` standalone trades, **`473` continuation re-entries** fired after profitable exits or risk-free slot locks.

### Data Continuity Note (`2026-11-13` → `2026-12-26`)
- **`2022-01` → `2026-11-13`:** HistData.com ASCII M1 Bid quotes (annual `2022–2025` + monthly `2026-01`..`2026-11`, EST→UTC).
- **`2026-11-13` → `2026-12-26`:** Zero-gap multi-resolution Yahoo Finance bridge (`5m` base → `2m` refinement → native `1m` top layer from `2026-11-30`), basis-aligned against overlapping HistData `5m` bars.

---

## Per-Symbol Frozen v10.1 Results (`2022-01-01` → `2026-12-26`)

| Symbol | Mode | BE Lock | 10p Step-Trail | Risk / Slot | Slots | Active UTC | Full 5Y (t / t/d / re / WR / PF / Pips / Ret) | TP/TR/BE/SL | Avg Hold | Max DD | IS (2022–2024) | Unseen OOS 2025–26 (25 / 26) |
| --- | --- | --- | --- | ---: | ---: | ---: | --- | --- | ---: | ---: | --- | --- |
| **AUDJPY** | Wick+Range (m6) | OFF | ON (28/10p+Ext) | `1.22%` | 3 | 24/24h | 2,240t (1.45/d, re=36) / 44.11% / **1.14** / **+3,576.0p** / +448.64% | 241/747/0/1252 | 353m | 59.98% | 1,261t / PF 1.16 / +2,274p | 979t / PF 1.12 / **+1,302p** (+290p / +994p) |
| **USDCAD** | Wick+Range (m6) | OFF | ON (28/10p+Ext) | `1.21%` | 4 | 24/24h | 1,653t (1.07/d, re=42) / 45.07% / **1.19** / **+3,380.0p** / +410.43% | 180/565/0/908 | 513m | 48.62% | 988t / PF 1.18 / +1,964p | 665t / PF 1.20 / **+1,416p** (-362p / +1,778p) |
| **EURJPY** | CalmSnap (m0) | OFF | ON (29/10p) | `1.37%` | 3 | 24/24h | 858t (0.55/d, re=15) / 46.27% / **1.25** / **+2,316.0p** / +307.59% | 363/34/0/461 | 217m | 37.03% | 456t / PF 1.30 / +1,443p | 402t / PF 1.20 / **+873p** (+971p / -98p) |
| **GBPJPY** | Snap+Range (m3) | OFF | ON (28/10p+Ext) | `1.26%` | 3 | 24/24h | 1,028t (0.66/d, re=28) / 46.89% / **1.21** / **+2,290.0p** / +251.33% | 92/390/0/546 | 163m | 25.48% | 535t / PF 1.27 / +1,520p | 493t / PF 1.15 / **+770p** (+880p / -110p) |
| **USDJPY** | CalmSnap (m0) | OFF | ON (25/10p+Ext) | `1.42%` | 2 | 24/24h | 599t (0.39/d, re=32) / 49.75% / **1.35** / **+2,105.0p** / +295.37% | 65/233/0/301 | 361m | 26.58% | 322t / PF 1.48 / +1,505p | 277t / PF 1.21 / **+600p** (+410p / +190p) |
| **USDCHF** | CalmSnap (m0) | OFF | ON (28/10p+Ext) | `1.17%` | 2 | 24/24h | 832t (0.54/d, re=65) / 43.99% / **1.15** / **+1,356.0p** / +94.97% | 99/267/0/466 | 664m | 38.06% | 494t / PF 1.22 / +1,182p | 338t / PF 1.05 / **+174p** (+146p / -2p) |
| **NZDUSD** | Snap+Range (m3) | ON (14/1.5p) | ON (28/10p+Ext) | `1.41%` | 2 | 22/24h | 426t (0.28/d, re=50) / 63.85% / **1.39** / **+1,210.0p** / +120.21% | 37/95/140/154 | 610m | 15.89% | 243t / PF 1.59 / +988p | 183t / PF 1.16 / **+222p** (+132p / +90p) |
| **EURUSD** | WickSnap (m5) | ON (18/2.0p) | ON (25/10p+Ext) | `1.23%` | 2 | 24/24h | 1,299t (0.84/d, re=35) / 53.12% / **1.09** / **+1,126.0p** / +68.42% | 91/416/183/609 | 491m | 33.76% | 756t / PF 1.20 / +1,350p | 543t / PF 0.96 / **-224p** (+22p / -246p) |
| **AUDUSD** | Snap+Range (m3) | ON (15/1.5p) | ON (28/10p+Ext) | `1.33%` | 2 | 20/24h | 279t (0.18/d, re=41) / 61.29% / **1.48** / **+1,027.0p** / +90.03% | 27/74/70/108 | 647m | 12.07% | 133t / PF 1.52 / +548p | 146t / PF 1.44 / **+478p** (+266p / +213p) |
| **GBPUSD** | CalmSnap (m0) | OFF | ON (22/10p) | `1.23%` | 2 | 24/24h | 742t (0.48/d, re=20) / 50.54% / **1.14** / **+994.0p** / +68.40% | 213/162/0/367 | 308m | 33.90% | 408t / PF 1.26 / +1,010p | 334t / PF 1.00 / **-16p** (+530p / -546p) |
| **CADJPY** | Snap+Range (m3) | OFF | ON (22/10p) | `1.11%` | 2 | 24/24h | 649t (0.42/d, re=23) / 50.54% / **1.13** / **+810.0p** / +47.05% | 183/145/0/321 | 312m | 24.83% | 358t / PF 1.16 / +550p | 291t / PF 1.09 / **+260p** (+170p / +110p) |
| **XAUUSD** (\$0.10/pip) | CalmSnap (m0) | ON (16/2.0p) | ON (28/10p+Ext) | `1.13%` | 3 | 18/24h | 517t (0.34/d, re=29) / 53.58% / **1.13** / **+632.0p** / +34.31% | 47/127/103/240 | 68m | 23.64% | 438t / PF 1.17 / +700p | 79t / PF 0.92 / **-68p** (-152p / +84p) |
| **EURCHF** | Snap+Range (m3) | OFF | ON (28/10p+Ext) | `1.06%` | 3 | 20/24h | 429t (0.28/d, re=17) / 43.36% / **1.07** / **+348.0p** / +13.93% | 35/151/0/243 | 1233m | 23.06% | 250t / PF 1.15 / +410p | 179t / PF 0.97 / **-62p** (-44p / +2p) |
| **EURGBP** | CalmSnap (m0) | ON (14/1.5p) | ON (22/10p) | `1.07%` | 2 | 20/24h | 399t (0.26/d, re=40) / 61.15% / **1.09** / **+285.5p** / +13.56% | 82/65/97/155 | 1136m | 21.44% | 214t / PF 1.20 / +318p | 185t / PF 0.98 / **-33p** (-109p / +76p) |

> **Gold (`XAUUSD`) Pip Scale Comparison:** Always run Gold with `GOLD_PIP_010` (`1 pip = \$0.10`, TP `\$3.00`, SL `\$2.00`). Using `1 pip = \$0.01` (`TP \$0.30 / SL \$0.20`) loses **`-9,742.0p` (`-99.61%`, `PF 0.15`, `633t`, `9.64%` WR, final balance `\$38.80`)** because realistic ECN spread+slippage (`\$0.18`) consumes 60% of TP and 90% of SL immediately.

---

## MetaTrader 5 & 4 Installation (v10.10 — 10p Step-Trail + 2-Step Runner TP + Re-Entry)

1. Copy `experts/MT5/ApexMTF_Scalper.mq5` into `MQL5/Experts/` (or `experts/MT4/ApexMTF_Scalper.mq4` into `MQL4/Experts/`).
2. Copy the desired `.set` files from `presets/` into `MQL5/Presets/` (or `MQL4/Presets/`). **21 files included (all `65` inputs matched across `.mq5`, `.mq4`, `server.js`, and every `.set` file):**
   - **6 Universal Master Account presets** (`ApexMTF_Tier0_All14Pairs_Portfolio_MT5.set` for **single-chart 14-pair MT5 trading/Strategy Tester**, plus `ApexMTF_Tier1_FullCompound_100pct.set` .. `ApexMTF_Tier5_FixedBase_0pct.set`). `Tier0` also supports `?tier=` dynamic rewriting.
   - **15 per-symbol presets** (13 FX + `ApexMTF_XAUUSD_010pip.set` + `ApexMTF_XAUUSD_001pip.set`) — all v10.10 presets default to `InpMaxSpreadPips=0.0` (Auto rollover-safe cap: `4.5p` FX / `5.0p` Cross / `6.5p` Gold `010` / `65.0p` Gold `001`), enable `InpUseTrailingStop=true` & `InpUseValidSetupReEntry=true` (defaults `InpTrailStartPips=28.0`, `InpTrailExtendTP=true`), and set `InpPresetTargetSymbol` to prevent cross-symbol `.set` lockouts.
3. Open **MetaEditor** (`F4`), compile (`F7`), and verify zero errors *(Linux cannot run MetaEditor natively, so manual compile verification is required on Windows/macOS MetaTrader)*.
4. **Strategy Tester (MT5):** Set Period to **`M1`** and Spread to **`6–15` points** for realistic ECN parity (`"Spread: Current"` weekend spreads now auto-adapt when `InpMaxSpreadPips=0.0`). Use `ApexMTF_Tier0_All14Pairs_Portfolio_MT5.set` (`InpPortfolioAll14Pairs=true`) to test all 14 pairs together from one chart.
5. **Live/Demo Troubleshooting:** Enable **Algo Trading** (toolbar + EA Common tab). Optionally set `InpBrokerExecutionSelfTest=true` for a 1-shot min-lot open/close check, and read the `Diag:` HUD line (`Trail=` & `ReEnt=` counters included) or `OnDeinit()` Journal gate summary.

---

## Repository Structure

- `research/fast_bt.c` — Compiled 5-year C causal MTF backtest kernel (`-O3 -Wall -Wextra`, 8-mode router, 10-pip step trailing SL + 2-step capped runner TP `+40/+50p`, pessimistic MT5 tick-order resolution, valid-setup continuation re-entry, causal Break-Even, `max_risk_dollars` ECN cap)
- `research/optimize_and_backtest.py` — Strictly IS-only (`2022–2024`) Geo-Calmar James-Stein Shrinkage Risk-Parity walk-forward trainer & 5-tier shared-account simulator (exports `data/benchmark_report.json` + `data/portfolio_trades.json`)
- `research/mt5_trial_simulator.py` — Adversarial **12-scenario** MT5 zero-trade + trailing SL + 2-step runner TP + continuation re-entry emulator (`12/12 PASS` on `v10.10`)
- `research/verify_parity.js` — Bit-for-bit C ↔ Node.js parity check (`14/14 [PASS]`, `\$0.00` diff, `0.0p` diff)
- `engine.js` & `server.js` — Live remote backtest engine, `POST /api/optimize` (IS optimizer), `POST /api/portfolio-sim` (14-pair simulator), and dynamic 65-input `?tier=` `.set` generator
- `public/` — Web quantitative terminal (5-tier switcher, portfolio curves, 4-segment `TP / TRAIL / BE / SL` exit bar, `v6→v10.1` history table, legacy **`v10.1 / v10.0 / v9 / v8`** preset switcher, live auto-run Lab with all 7 trailing/re-entry controls, IS optimizer UI, live portfolio simulator, Tab 4 downloads & v10.10 troubleshooting guide)
- `experts/MT5/ApexMTF_Scalper.mq5` & `experts/MT4/ApexMTF_Scalper.mq4` — Production **v10.10** execution-hardened Expert Advisors (`65` inputs, `ManageTrailingAndBreakEvenForSymbol` / `ManageTrailingAndBreakEven`, `SyncClosedDealHistory` / `SyncClosedOrderHistory`, 2-step capped runner TP, risk-free free-roll slot unlock, multi-filling `FOK/IOC/RETURN`, 2-step Exchange SL/TP fallback, free-margin lot clamping, tick-size rounding, stops auto-widen, single-chart 14-pair MT5 mode, self-test, and `OnDeinit()` gate diagnostics)
- `presets/*.set` — All **21** v10.10 `.set` files (`15` per-symbol + `6` Universal Master / 14-Pair Portfolio presets, `65` inputs each, CRLF line endings)
- `data/portfolio_trades.json` — Compact `467.6 KB` `11,950`-trade dataset powering the live 14-pair portfolio simulator

*Disclaimer: Historical walk-forward backtests (2022–2026 through 26 Dec 2026) are provided for quantitative research only and do not guarantee future trading results. Always validate spreads, slippage, max lot limits, and broker stop levels on a demo account before risking live capital.*
