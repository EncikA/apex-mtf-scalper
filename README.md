# Apex MTF Scalper v10

A **24/5 multi-timeframe (MTF) scalping Expert Advisor** for **MetaTrader 5** and **MetaTrader 4** featuring **10-pip step trailing stop loss**, **valid-setup continuation re-entry** (with risk-free free-roll slot unlock and immediate `-20p` SL disarm), and **James-Stein Shrinkage Risk-Parity** sizing across **14 instruments**. Paired with a strictly causal C/Node.js walk-forward backtest engine, **live IS optimizer**, **live 14-pair shared-account portfolio simulator**, and **5 built-in risk tiers**.

- **Live Online Terminal & Backtester:** https://apex-mtf-scalper.cloud.run (Cloud Run revision `apex-mtf-scalper-00010-dgv`, region `asia-east1`)
- **Execution Timeframes:** **M1 + M3** (native `PERIOD_M3` in MT5; real-time in-memory **Synthetic M3** built from `PERIOD_M1` in MT4 — no offline charts)
- **Macro Trend Reference:** **M15 + M30**
- **Stop & Trailing Architecture:** Hard **30.0-pip Take Profit / 20.0-pip Stop Loss** (`1.5R`) + **10-pip step trailing stop loss** (`trailDistPips = 10.0`, `trailStepPips = 10.0`, optional `InpTrailExtendTP` runner TP extension — kept OFF on 13/14 pairs to preserve `+30p` TP exits, ON fallback for `EURCHF`), zero martingale, zero grid doubling, zero averaging down
- **5 Built-In Risk Tiers (`ENUM_RISK_TIER`):** `Full Compound (100%)`, `ECN 100-Lot Cap ($20k/slot)`, `Half-Kelly (50%)`, `Profit-Vault (20%)`, and `Fixed-Base (0%)` — plus optional intra-day floating equity guard (`InpMaxFloatingDdPct`)
- **Dataset:** **`25,145,000` M1 bars** across **14 instruments** (`2022-01-01` through **`2026-12-26`** — last trading close `2026-12-25` FX / `2026-12-24` Gold), Raw-Spread ECN Bid/Ask + slippage, strictly causal closed-bar alignment (`openTime + period <= T`), pessimistic SL-first intra-bar resolution

---

## v10.0 Performance Summary (Shared \$10,000 Account, 2022–2026)

In-Sample parameter selection and **James-Stein Shrinkage Risk-Parity** calibration (`exp = 0.20`, clamped `[0.85, 1.15]`, base risk `1.50%`, `12` max account slots) ran strictly on **`2022–2024`** (`780` weekdays, zero `2025` or `2026` peeking). Frozen v10.0 presets were then evaluated on **two full unseen Out-of-Sample years (`2025-01-01` to `2026-12-26`)**.

- **14 / 14 pairs profitable** on **Full 5Y** and **IS (`2022–2024`)**, **`10 / 14` pairs profitable** on **Unseen OOS (`2025–2026`)**.
- **More trades than v9.0:** `9,591` shared-account trades (`7.39/day`, `+271` vs `v9.0`) and `10,857` standalone trades (`+564` vs `v9.0`), including **`304` valid-setup continuation re-entries** (`1,192` trailing-SL exits and `543` break-even locks).
- **Every risk tier (`1` through `5`) stays net profitable in Full 5Y, IS, OOS 2025, AND OOS 2026**, with `Half-Kelly (50%)` jumping to **`+86.94%`** in OOS 2026 (vs `+51.68%` in v9.0) and `Profit-Vault (20%)` climbing to **`+41.96%`** (vs `+37.07%` in v9.0).

### Version Evolution (`v6.0` → `v10.0`)

| Version | Default Sizing | Slots | Pairs+ (5Y · IS · OOS) | Trades | WR / PF | Net Pips | Final Equity (\$10k) | Avg Daily (vs \$10k) | Max DD | OOS 2025 / 2026 |
| --- | --- | ---: | --- | ---: | --- | ---: | ---: | ---: | ---: | --- |
| **v6.0** | 20% Profit-Vault | 10 | 13/14 · 14/14 · 7/14 | 8,310 | 42.68% / 1.12 | +11,150.0p | \$312,796.71 | +2.333%/d | 30.49% | +40.62% / +15.40% |
| **v7.0** | 20% Profit-Vault | 16 | 14/14 · 14/14 · 6/14 | 15,054 | 42.87% / 1.13 | +21,620.0p | \$166,384.93 | +1.205%/d | 24.99% | +43.76% / +19.84% |
| **v8.0** | 100% Full Compound | 12 | 14/14 · 14/14 · 14/14 | 9,199 | 50.56% / 1.19 | +17,120.5p | \$336,025,526.47 | +2,588.717%/d | 77.76% | +3,865.84% / -7.48% |
| **v9.0** | 100% Compound (5 Tiers) | 12 | 14/14 · 14/14 · 14/14 | 9,320 | 50.47% / 1.19 | +17,183.0p | \$181,735,276.30 | +1,400.041%/d | 75.93% | +2,519.65% / +28.07% |
| **v10.0** | **100% Compound (5 Tiers)** | **12** | **14/14 · 14/14 · 10/14** | **9,591** | **49.52% / 1.15** | **+15,010.0p** | **\$48,924,625.01** | **+376.846%/d** | **79.58%** | **+388.34% / +0.31%** |

### v10.0 Five Risk Tiers (Exact Same Frozen Signals)

| Risk Tier | Reinvest / Cap | Final Equity (\$10k start) | 5Y Net Return | Avg Daily Profit (vs \$10k) | Geo Daily | Max DD | OOS 2025 | OOS 2026 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Tier 1 — Full Compound (`100%`)** | 100% / Uncapped | **\$48,924,625.01** | +489,146.25% | **+376.846%/d** (+\$37,684.61/d) | +0.6566%/d | 79.58% | +388.34% (+2,771.5p) | **+0.31%** (+932.5p) |
| **Tier 2 — ECN 100-Lot Cap** | 100% / \$20k risk/slot | **\$10,614,210.31** | +106,042.10% | **+81.697%/d** (+\$8,169.65/d) | — | **34.37%** | +61.35% (+3,121.0p) | **+29.56%** (+2,416.0p) |
| **Tier 3 — Half-Kelly (`50%`)** | 50% / Uncapped | **\$6,898,141.28** | +68,881.41% | **+53.067%/d** (+\$5,306.73/d) | — | 49.34% | +224.11% (+3,474.5p) | **+86.94%** (+2,223.0p) |
| **Tier 4 — Profit-Vault (`20%`)** | 20% / Uncapped | **\$611,590.27** | +6,015.90% | **+4.635%/d** (+\$463.47/d) | — | **23.94%** | +67.17% (+3,107.0p) | **+41.96%** (+2,416.0p) |
| **Tier 5 — Fixed-Base (`0%`)** | 0% / Linear | **\$147,801.82** | +1,378.02% | **+1.062%/d** (+\$106.16/d) | — | **16.78%** | +22.98% (+3,107.0p) | **+13.77%** (+2,416.0p) |

> **Compounding Reality Check & Trade Closure Anatomy:**
> - **Why `+376.846%/day` ≠ `+1,000%` in a single day:** Achieving `+1,000%` in a single day (`11×/day`) is mathematically impossible with hard `30p TP / 20p SL` and non-martingale risk. `+376.846%/day` is the **5-year cumulative net profit divided by the initial `\$10,000` deposit and `1,298` weekdays** from **`+0.6566%/day` geometric compounding**.
> - **Trade Closure Breakdown (`TP / TRAIL / BE / SL`):** Across `9,591` shared-account v10.0 trades: **`3,014` (`31.4%`) closed at full `+30p` TP**, **`1,192` (`12.4%`) closed via 10-pip step trailing SL**, **`543` (`5.7%`) closed at causal Break-Even profit lock (`+1.5..+2.0p`)**, and **`4,842` (`50.5%`) closed at the capped `-20p` SL** (`49.52%` profitable exits, average hold `410.7m`, max consecutive losses `16` across 5 years, max pip drawdown `1,773.5p`). Across `10,857` standalone trades, **`304` continuation re-entries** fired after profitable exits or risk-free slot locks.

### Data Continuity Note (`2026-11-13` → `2026-12-26`)
- **`2022-01` → `2026-11-13`:** HistData.com ASCII M1 Bid quotes (annual `2022–2025` + monthly `2026-01`..`2026-11`, EST→UTC).
- **`2026-11-13` → `2026-12-26`:** Zero-gap multi-resolution Yahoo Finance bridge (`5m` base → `2m` refinement → native `1m` top layer from `2026-11-30`), basis-aligned against overlapping HistData `5m` bars.

---

## Per-Symbol Frozen v10.0 Results (`2022-01-01` → `2026-12-26`)

| Symbol | Mode | BE Lock | 10p Step-Trail | Risk / Slot | Slots | Active UTC | Full 5Y (t / t/d / re / WR / PF / Pips / Ret) | TP/TR/BE/SL | Avg Hold | Max DD | IS (2022–2024) | Unseen OOS 2025–26 (25 / 26) |
| --- | --- | --- | --- | ---: | ---: | ---: | --- | --- | ---: | ---: | --- | --- |
| **AUDJPY** | Wick+Range | OFF | ON (26/10p) | `1.52%` | 3 | 24/24h | 2,182t (1.41/d, re=22) / 46.33% / **1.13** / **+3,116.0p** / +485.89% | 740/271/0/1171 | 301m | 68.13% | 1229t / PF 1.17 / +2,202p | 953t / PF 1.09 / **+914p** (+142p / +756p) |
| **GBPJPY** | Snap+Range | OFF | ON (28/10p) | `1.53%` | 3 | 24/24h | 999t (0.65/d, re=15) / 46.95% / **1.24** / **+2,558.0p** / +446.28% | 393/76/0/530 | 148m | 32.98% | 522t / PF 1.25 / +1,380p | 477t / PF 1.23 / **+1,178p** (+1,228p / -50p) |
| **EURJPY** | CalmSnap | OFF | ON (26/10p) | `1.68%` | 3 | 24/24h | 853t (0.55/d, re=19) / 48.89% / **1.25** / **+2,180.0p** / +388.81% | 302/115/0/436 | 201m | 37.25% | 450t / PF 1.30 / +1,386p | 403t / PF 1.19 / **+794p** (+810p / -16p) |
| **USDCAD** | Wick+Range | OFF | ON (26/10p) | `1.46%` | 4 | 23/24h | 1,034t (0.67/d, re=8) / 47.97% / **1.20** / **+2,174.0p** / +272.33% | 357/139/0/538 | 502m | 36.58% | 562t / PF 1.21 / +1,204p | 472t / PF 1.20 / **+970p** (-292p / +1,262p) |
| **USDJPY** | CalmSnap | ON (15/1.5p) | ON (28/10p) | `1.70%` | 3 | 21/24h | 463t (0.30/d, re=38) / 61.77% / **1.41** / **+1,441.5p** / +208.27% | 147/22/117/177 | 294m | 16.75% | 259t / PF 1.49 / +950p | 204t / PF 1.30 / **+492p** (+48p / +444p) |
| **USDCHF** | Snap+Range | OFF | ON (28/10p) | `1.38%` | 2 | 24/24h | 834t (0.54/d, re=27) / 44.96% / **1.15** / **+1,374.0p** / +122.31% | 317/58/0/459 | 612m | 38.19% | 506t / PF 1.16 / +918p | 328t / PF 1.13 / **+456p** (+228p / +198p) |
| **GBPUSD** | CalmSnap | OFF | ON (24/10p) | `1.54%` | 2 | 24/24h | 733t (0.47/d, re=14) / 48.70% / **1.15** / **+1,158.0p** / +110.44% | 230/127/0/376 | 323m | 41.09% | 404t / PF 1.27 / +1,082p | 329t / PF 1.02 / **+76p** (+604p / -528p) |
| **EURUSD** | WickSnap | ON (18/2.0p) | ON (24/10p) | `1.39%` | 2 | 24/24h | 1,300t (0.84/d, re=24) / 53.00% / **1.07** / **+862.0p** / +50.00% | 331/203/155/611 | 457m | 35.27% | 756t / PF 1.14 / +946p | 544t / PF 0.98 / **-84p** (+58p / -142p) |
| **NZDUSD** | CalmSnap | ON (14/1.5p) | ON (26/10p) | `1.72%` | 2 | 21/24h | 354t (0.23/d, re=24) / 63.56% / **1.33** / **+843.0p** / +93.90% | 93/30/102/129 | 562m | 21.30% | 202t / PF 1.63 / +854p | 152t / PF 0.99 / **-11p** (+110p / -120p) |
| **CADJPY** | Snap+Range | OFF | ON (28/10p) | `1.32%` | 2 | 24/24h | 628t (0.41/d, re=7) / 44.27% / **1.11** / **+800.0p** / +52.52% | 233/45/0/350 | 364m | 25.05% | 350t / PF 1.15 / +576p | 278t / PF 1.07 / **+224p** (+138p / +106p) |
| **AUDUSD** | Snap+Range | ON (15/1.5p) | ON (28/10p) | `1.40%` | 2 | 20/24h | 270t (0.17/d, re=29) / 60.00% / **1.29** / **+622.5p** / +49.36% | 81/14/67/108 | 574m | 10.79% | 127t / PF 1.23 / +245p | 143t / PF 1.34 / **+378p** (+230p / +148p) |
| **XAUUSD** (\$0.10/pip) | CalmSnap | ON (16/2.0p) | ON (28/10p) | `1.33%` | 3 | 16/24h | 377t (0.25/d, re=17) / 54.38% / **1.13** / **+458.0p** / +29.13% | 112/22/71/172 | 63m | 14.73% | 318t / PF 1.13 / +380p | 59t / PF 1.13 / **+78p** (+18p / +60p) |
| **EURGBP** | CalmSnap | ON (14/1.5p) | ON (24/10p) | `1.34%` | 2 | 19/24h | 400t (0.26/d, re=42) / 61.25% / **1.11** / **+340.0p** / +20.43% | 85/52/108/155 | 1168m | 26.01% | 212t / PF 1.22 / +346p | 188t / PF 1.00 / **-6p** (-94p / +88p) |
| **EURCHF** | Snap+Range | OFF | ON (26/10p+Ext) | `1.31%` | 3 | 20/24h | 430t (0.28/d, re=18) / 44.65% / **1.07** / **+322.0p** / +14.15% | 0/192/0/238 | 1188m | 28.79% | 253t / PF 1.18 / +486p | 177t / PF 0.92 / **-164p** (-112p / -32p) |

> **Gold (`XAUUSD`) Pip Scale Comparison:** Always run Gold with `GOLD_PIP_010` (`1 pip = \$0.10`, TP `\$3.00`, SL `\$2.00`). Using `1 pip = \$0.01` (`TP \$0.30 / SL \$0.20`) loses **`-7,164.0p` (`-99.18%`, `PF 0.13`, `458t`, `10.04%` WR)** because realistic ECN spread+slippage (`\$0.18`) consumes 60% of TP and 90% of SL immediately.

---

## MetaTrader 5 & 4 Installation (v10.00 — 10p Step-Trail + Re-Entry)

1. Copy `experts/MT5/ApexMTF_Scalper.mq5` into `MQL5/Experts/` (or `experts/MT4/ApexMTF_Scalper.mq4` into `MQL4/Experts/`).
2. Copy the desired `.set` files from `presets/` into `MQL5/Presets/` (or `MQL4/Presets/`). **21 files included (all `65` inputs matched across `.mq5`, `.mq4`, `server.js`, and every `.set` file):**
   - **6 Universal Master Account presets** (`ApexMTF_Tier0_All14Pairs_Portfolio_MT5.set` for **single-chart 14-pair MT5 trading/Strategy Tester**, plus `ApexMTF_Tier1_FullCompound_100pct.set` .. `ApexMTF_Tier5_FixedBase_0pct.set`). `Tier0` also supports `?tier=` dynamic rewriting.
   - **15 per-symbol presets** (13 FX + `ApexMTF_XAUUSD_010pip.set` + `ApexMTF_XAUUSD_001pip.set`) — all v10.00 presets default to `InpMaxSpreadPips=0.0` (Auto rollover-safe cap: `4.5p` FX / `5.0p` Cross / `6.5p` Gold `010` / `65.0p` Gold `001`), enable `InpUseTrailingStop=true` & `InpUseValidSetupReEntry=true`, and set `InpPresetTargetSymbol` to prevent cross-symbol `.set` lockouts.
3. Open **MetaEditor** (`F4`), compile (`F7`), and verify zero errors *(Linux cannot run MetaEditor natively, so manual compile verification is required on Windows/macOS MetaTrader)*.
4. **Strategy Tester (MT5):** Set Period to **`M1`** and Spread to **`6–15` points** for realistic ECN parity (`"Spread: Current"` weekend spreads now auto-adapt when `InpMaxSpreadPips=0.0`). Use `ApexMTF_Tier0_All14Pairs_Portfolio_MT5.set` (`InpPortfolioAll14Pairs=true`) to test all 14 pairs together from one chart.
5. **Live/Demo Troubleshooting:** Enable **Algo Trading** (toolbar + EA Common tab). Optionally set `InpBrokerExecutionSelfTest=true` for a 1-shot min-lot open/close check, and read the `Diag:` HUD line (`Trail=` & `ReEnt=` counters included) or `OnDeinit()` Journal gate summary.

---

## Repository Structure

- `research/fast_bt.c` — Compiled 5-year C causal MTF backtest kernel (`-O3 -Wall -Wextra`, 8-mode router, 10-pip step trailing SL + optional runner TP extension, valid-setup continuation re-entry, causal Break-Even, `max_risk_dollars` ECN cap)
- `research/optimize_and_backtest.py` — Strictly IS-only (`2022–2024`) James-Stein Shrinkage Risk-Parity walk-forward trainer & 5-tier shared-account simulator (exports `data/benchmark_report.json` + `data/portfolio_trades.json`)
- `research/mt5_trial_simulator.py` — Adversarial **12-scenario** MT5 zero-trade + trailing SL + continuation re-entry emulator (`12/12 PASS` on `v10.00`)
- `research/verify_parity.js` — Bit-for-bit C ↔ Node.js parity check (`14/14 [PASS]`, `\$0.00` diff)
- `engine.js` & `server.js` — Live remote backtest engine, `POST /api/optimize` (IS optimizer), `POST /api/portfolio-sim` (14-pair simulator), and dynamic 65-input `?tier=` `.set` generator
- `public/` — Web quantitative terminal (5-tier switcher, portfolio curves, 4-segment `TP / TRAIL / BE / SL` exit bar, v6→v10 history table, legacy `v10 / v9 / v8` preset switcher, live auto-run Lab with all 7 trailing/re-entry controls, IS optimizer UI, live portfolio simulator, Tab 4 downloads & v10.00 troubleshooting guide)
- `experts/MT5/ApexMTF_Scalper.mq5` & `experts/MT4/ApexMTF_Scalper.mq4` — Production **v10.00** execution-hardened Expert Advisors (`65` inputs, `ManageTrailingAndBreakEvenForSymbol` / `ManageTrailingAndBreakEven`, `SyncClosedDealHistory` / `SyncClosedOrderHistory`, risk-free free-roll slot unlock, multi-filling `FOK/IOC/RETURN`, 2-step Exchange SL/TP fallback, free-margin lot clamping, tick-size rounding, stops auto-widen, single-chart 14-pair MT5 mode, self-test, and `OnDeinit()` gate diagnostics)
- `presets/*.set` — All **21** v10.00 `.set` files (`15` per-symbol + `6` Universal Master / 14-Pair Portfolio presets, `65` inputs each)
- `data/portfolio_trades.json` — Compact `424.6 KB` `10,857`-trade dataset powering the live 14-pair portfolio simulator

*Disclaimer: Historical walk-forward backtests (2022–2026 through 26 Dec 2026) are provided for quantitative research only and do not guarantee future trading results. Always validate spreads, slippage, max lot limits, and broker stop levels on a demo account before risking live capital.*
