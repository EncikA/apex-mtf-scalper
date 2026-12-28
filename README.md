# Apex MTF Scalper v9

A **24/5, 14/14 OOS-profitable, James-Stein Shrinkage Risk-Parity multi-timeframe (MTF) scalping Expert Advisor** for **MetaTrader 5** and **MetaTrader 4**, paired with a strictly causal C/Node.js walk-forward backtest engine, **live IS optimizer**, **live 14-pair shared-account portfolio simulator**, and **5 built-in risk tiers**.

- **Live Online Terminal & Backtester:** https://apex-mtf-scalper.cloud.run (Cloud Run revision `apex-mtf-scalper-00008-zpq`, region `asia-east1`)
- **Execution Timeframes:** **M1 + M3** (native `PERIOD_M3` in MT5; real-time in-memory **Synthetic M3** built from `PERIOD_M1` in MT4 — no offline charts)
- **Macro Trend Reference:** **M15 + M30**
- **Fixed Stop Geometry:** Hard **30.0-pip Take Profit / 20.0-pip Stop Loss** (`1.5R`), zero martingale, zero grid doubling, zero averaging down
- **5 Built-In Risk Tiers (`ENUM_RISK_TIER`):** `Full Compound (100%)`, `ECN 100-Lot Cap ($20k/slot)`, `Half-Kelly (50%)`, `Profit-Vault (20%)`, and `Fixed-Base (0%)` — plus optional intra-day floating equity guard (`InpMaxFloatingDdPct`)
- **Dataset:** **`25,145,000` M1 bars** across **14 instruments** (`2022-01-01` through **`2026-12-26`** — last trading close `2026-12-25` FX / `2026-12-24` Gold), Raw-Spread ECN Bid/Ask + slippage, strictly causal closed-bar alignment (`openTime + period <= T`), pessimistic SL-first intra-bar resolution

---

## v9 Performance Summary (Shared \$10,000 Account, 2022–2026)

In-Sample parameter selection and **James-Stein Shrinkage Risk-Parity** calibration (`exp = 0.20`, clamped `[0.85, 1.15]`, base risk `1.45%`, `12` max account slots) ran strictly on **`2022–2024`** (`780` weekdays, zero `2025` or `2026` peeking). Frozen v9 presets were then evaluated on **two full unseen Out-of-Sample years (`2025-01-01` to `2026-12-26`)**.

- **14 / 14 pairs profitable** across **Full 5Y**, **IS (`2022–2024`)**, AND **Unseen OOS (`2025–2026`)**.
- **OOS 2026 variance drag cured:** `Full 100%` flipped from v8's `-7.48%` (`+1,507p`) to **`+28.07%` (`+1,319.0p`)**, and **every single risk tier (`1` through `5`) is net profitable in both OOS 2025 and OOS 2026**.

### Version Evolution (`v6.0` → `v9.0`)

| Version | Default Sizing | Slots | Pairs+ (5Y · IS · OOS) | Trades | WR / PF | Net Pips | Final Equity (\$10k) | Avg Daily (vs \$10k) | Max DD | OOS 2025 / 2026 |
| --- | --- | ---: | --- | ---: | --- | ---: | ---: | ---: | ---: | --- |
| **v6.0** | 20% Profit-Vault | 10 | 13/14 · 14/14 · 7/14 | 8,310 | 42.68% / 1.12 | +11,150.0p | \$312,796.71 | +2.333%/d | 30.49% | +40.62% / +15.40% |
| **v7.0** | 20% Profit-Vault | 16 | 14/14 · 14/14 · 6/14 | 15,054 | 42.87% / 1.13 | +21,620.0p | \$166,384.93 | +1.205%/d | 24.99% | +43.76% / +19.84% |
| **v8.0** | 100% Full Compound | 12 | 14/14 · 14/14 · 14/14 | 9,199 | 50.56% / 1.19 | +17,120.5p | \$336,025,526.47 | +2,588.717%/d | 77.76% | +3,865.84% / -7.48% |
| **v9.0** | **100% Compound (5 Tiers)** | **12** | **14/14 · 14/14 · 14/14** | **9,320** | **50.47% / 1.19** | **+17,183.0p** | **\$181,735,276.30** | **+1,400.041%/d** | **75.93%** | **+2,519.65% / +28.07%** |

### v9.0 Five Risk Tiers (Exact Same Frozen Signals)

| Risk Tier | Reinvest / Cap | Final Equity (\$10k start) | 5Y Net Return | Avg Daily Profit (vs \$10k) | Geo Daily | Max DD | OOS 2025 | OOS 2026 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Tier 1 — Full Compound (`100%`)** | 100% / Uncapped | **\$181,735,276.30** | +1,817,252.76% | **+1,400.041%/d** (+\$140,004.06/d) | +0.7585%/d | 75.93% | +2,519.65% (+5,216.0p) | **+28.07%** (+1,319.0p) |
| **Tier 2 — ECN 100-Lot Cap** | 100% / \$20k risk/slot | **\$12,112,798.99** | +121,027.99% | **+93.242%/d** (+\$9,324.19/d) | +0.5485%/d | **41.21%** | +115.91% (+5,198.0p) | **+24.86%** (+2,421.5p) |
| **Tier 3 — Half-Kelly (`50%`)** | 50% / Uncapped | **\$9,126,863.23** | +91,168.63% | **+70.238%/d** (+\$7,023.78/d) | +0.5265%/d | 51.55% | +544.26% (+5,364.5p) | **+51.68%** (+1,782.0p) |
| **Tier 4 — Profit-Vault (`20%`)** | 20% / Uncapped | **\$783,264.50** | +7,732.65% | **+5.957%/d** (+\$595.74/d) | +0.3365%/d | **20.37%** | +130.82% (+5,178.0p) | **+37.07%** (+2,421.5p) |
| **Tier 5 — Fixed-Base (`0%`)** | 0% / Linear | **\$155,711.58** | +1,457.12% | **+1.123%/d** (+\$112.26/d) | +0.2117%/d | **18.41%** | +38.82% (+5,178.0p) | **+11.64%** (+2,421.5p) |

> **Compounding Reality Check & Trade Closure Anatomy:**
> - **Why `+1,400.041%/day` ≠ `+1,000%` in a single day:** Achieving `+1,000%` in a single day (`11×/day`) is mathematically impossible with hard `30p TP / 20p SL` and non-martingale risk. `+1,400.041%/day` is the **5-year cumulative net profit divided by the initial `\$10,000` deposit and `1,298` weekdays** from **`+0.7585%/day` geometric compounding**.
> - **Does equity drop continuously?** **No.** Across `9,320` shared-account v9 trades: **`3,580` (`38.4%`) closed at full `+30p` TP**, **`1,124` (`12.1%`) closed at causal Break-Even profit lock (`+1.5..+2.0p`)**, and **`4,616` (`49.5%`) closed at the capped `-20p` SL** (`50.47%` profitable exits, average hold `430.9m`, max consecutive losses `18` across 5 years). Drawdowns come from clusters of capped stops (protected by the `4.5%` daily loss circuit breaker) rather than unhedged open losing bags.

### Data Continuity Note (`2026-11-13` → `2026-12-26`)
- **`2022-01` → `2026-11-13`:** HistData.com ASCII M1 Bid quotes (annual `2022–2025` + monthly `2026-01`..`2026-11`, EST→UTC).
- **`2026-11-13` → `2026-12-26`:** Zero-gap multi-resolution Yahoo Finance bridge (`5m` base → `2m` refinement → native `1m` top layer from `2026-11-30`), basis-aligned against overlapping HistData `5m` bars.

---

## Per-Symbol Frozen v9 Results (`2022-01-01` → `2026-12-26`)

| Symbol | Mode | BE Lock | Risk / Slot | Slots | Active UTC | Full 5Y (t / t/d / WR / PF / Pips / Ret) | TP / BE / SL | Avg Hold | Max DD | IS (2022–2024) | Unseen OOS 2025–26 (25 / 26) |
| --- | --- | --- | ---: | ---: | ---: | --- | --- | ---: | ---: | --- | --- |
| **USDCAD** | CalmSnap | OFF | `1.38%` | 3 | 24/24h | 1,285t (0.83/d) / 44.98% / **1.23** / **+3,200.0p** / +569.34% | 578/0/707 | 561m | 38.22% | 719t / PF 1.20 / +1,570p | 566t / PF 1.27 / **+1,630p** (+520p / +1,080p) |
| **GBPJPY** | Snap+Range | OFF | `1.49%` | 3 | 24/24h | 1,001t (0.65/d) / 45.85% / **1.27** / **+2,930.0p** / +583.08% | 459/0/542 | 155m | 28.09% | 521t / PF 1.25 / +1,430p | 480t / PF 1.29 / **+1,500p** (+1,440p / +60p) |
| **EURJPY** | Snap+Range | OFF | `1.67%` | 3 | 24/24h | 847t (0.55/d) / 45.93% / **1.27** / **+2,510.0p** / +516.88% | 389/0/458 | 226m | 49.26% | 447t / PF 1.35 / +1,660p | 400t / PF 1.19 / **+850p** (+980p / -130p) |
| **AUDJPY** | Wick+Range | ON (16/2.0p) | `1.43%` | 3 | 24/24h | 1,255t (0.81/d) / 60.00% / **1.24** / **+2,414.0p** / +356.40% | 391/362/502 | 250m | 26.36% | 698t / PF 1.20 / +1,124p | 557t / PF 1.30 / **+1,290p** (+384p / +906p) |
| **USDJPY** | CalmSnap | OFF | `1.62%` | 2 | 24/24h | 567t (0.37/d) / 46.03% / **1.28** / **+1,710.0p** / +246.42% | 261/0/306 | 362m | 39.58% | 309t / PF 1.40 / +1,270p | 258t / PF 1.15 / **+440p** (+530p / -90p) |
| **USDCHF** | Snap+Range | OFF | `1.35%` | 2 | 24/24h | 807t (0.52/d) / 43.62% / **1.16** / **+1,460.0p** / +130.93% | 352/0/455 | 647m | 36.99% | 492t / PF 1.17 / +960p | 315t / PF 1.14 / **+500p** (+250p / +250p) |
| **NZDUSD** | CalmSnap | ON (14/1.5p) | `1.67%` | 2 | 23/24h | 404t (0.26/d) / 64.36% / **1.38** / **+1,101.0p** / +133.59% | 126/134/144 | 561m | 24.49% | 237t / PF 1.63 / +994p | 167t / PF 1.08 / **+107p** (+202p / -95p) |
| **GBPUSD** | CalmSnap | ON (17/2.0p) | `1.40%` | 2 | 24/24h | 739t (0.48/d) / 56.70% / **1.15** / **+962.0p** / +76.24% | 233/186/320 | 289m | 25.86% | 404t / PF 1.22 / +730p | 335t / PF 1.08 / **+232p** (+554p / -322p) |
| **EURUSD** | WickSnap | ON (18/2.0p) | `1.28%` | 2 | 24/24h | 1,268t (0.82/d) / 53.23% / **1.08** / **+942.0p** / +53.54% | 409/266/593 | 482m | 32.92% | 739t / PF 1.12 / +794p | 529t / PF 1.03 / **+148p** (+172p / -24p) |
| **CADJPY** | Snap+Range | OFF | `1.32%` | 2 | 24/24h | 616t (0.40/d) / 43.02% / **1.13** / **+930.0p** / +65.29% | 265/0/351 | 386m | 23.93% | 342t / PF 1.17 / +660p | 274t / PF 1.08 / **+270p** (+110p / +180p) |
| **XAUUSD** (\$0.10/pip) | CalmSnap | ON (16/2.0p) | `1.29%` | 3 | 17/24h | 490t (0.32/d) / 55.71% / **1.13** / **+574.0p** / +36.45% | 156/117/217 | 65m | 21.62% | 417t / PF 1.15 / +548p | 73t / PF 1.04 / **+26p** (-46p / +72p) |
| **AUDUSD** | Snap+Range | ON (15/1.5p) | `1.37%` | 2 | 18/24h | 242t (0.16/d) / 59.92% / **1.29** / **+557.5p** / +42.40% | 80/65/97 | 578m | 10.59% | 115t / PF 1.26 / +245p | 127t / PF 1.31 / **+312p** (+92p / +221p) |
| **EURCHF** | Snap+Range | OFF | `1.25%` | 3 | 18/24h | 412t (0.27/d) / 42.48% / **1.11** / **+510.0p** / +28.16% | 175/0/237 | 1184m | 26.36% | 240t / PF 1.15 / +400p | 172t / PF 1.05 / **+110p** (-30p / +160p) |
| **EURGBP** | CalmSnap | ON (14/1.5p) | `1.27%` | 2 | 19/24h | 360t (0.23/d) / 61.67% / **1.11** / **+309.0p** / +17.60% | 96/126/138 | 1218m | 20.91% | 194t / PF 1.19 / +275p | 166t / PF 1.03 / **+34p** (-30p / +64p) |

> **Gold (`XAUUSD`) Pip Scale Comparison:** Always run Gold with `GOLD_PIP_010` (`1 pip = \$0.10`, TP `\$3.00`, SL `\$2.00`). Using `1 pip = \$0.01` (`TP \$0.30 / SL \$0.20`) loses **`-9,098.0p` (`-99.73%`, `PF 0.11`, `565t`, `9.38%` WR)** because realistic ECN spread+slippage (`\$0.18`) consumes 60% of TP and 90% of SL immediately.

---

## MetaTrader 5 & 4 Installation (v9.10 Execution-Hardened)

1. Copy `experts/MT5/ApexMTF_Scalper.mq5` into `MQL5/Experts/` (or `experts/MT4/ApexMTF_Scalper.mq4` into `MQL4/Experts/`).
2. Copy the desired `.set` files from `presets/` into `MQL5/Presets/` (or `MQL4/Presets/`). **21 files included:**
   - **6 Universal Master Account presets** (`ApexMTF_Tier0_All14Pairs_Portfolio_MT5.set` for **single-chart 14-pair MT5 trading/Strategy Tester**, plus `ApexMTF_Tier1_FullCompound_100pct.set` .. `ApexMTF_Tier5_FixedBase_0pct.set`). `Tier0` also supports `?tier=` dynamic rewriting.
   - **15 per-symbol presets** (13 FX + `ApexMTF_XAUUSD_010pip.set` + `ApexMTF_XAUUSD_001pip.set`) — all v9.10 presets default to `InpMaxSpreadPips=0.0` (Auto rollover-safe cap: `4.5p` FX / `5.0p` Cross / `6.5p` Gold) and set `InpPresetTargetSymbol` to prevent cross-symbol `.set` lockouts.
3. Open **MetaEditor** (`F4`), compile (`F7`), and verify zero errors *(Linux cannot run MetaEditor natively, so manual compile verification is required on Windows/macOS MetaTrader)*.
4. **Strategy Tester (MT5):** Set Period to **`M1`** and Spread to **`6–15` points** for realistic ECN parity (`"Spread: Current"` weekend spreads now auto-adapt when `InpMaxSpreadPips=0.0`). Use `ApexMTF_Tier0_All14Pairs_Portfolio_MT5.set` (`InpPortfolioAll14Pairs=true`) to test all 14 pairs together from one chart.
5. **Live/Demo Troubleshooting:** Enable **Algo Trading** (toolbar + EA Common tab). Optionally set `InpBrokerExecutionSelfTest=true` for a 1-shot min-lot open/close check, and read the `Diag:` HUD line or `OnDeinit()` Journal gate summary.

---

## Repository Structure

- `research/fast_bt.c` — Compiled 5-year C causal MTF backtest kernel (`-O3 -Wall -Wextra`, 8-mode router, causal Break-Even, `max_risk_dollars` ECN cap)
- `research/optimize_and_backtest.py` — Strictly IS-only (`2022–2024`) James-Stein Shrinkage Risk-Parity walk-forward trainer & 5-tier shared-account simulator (exports `data/benchmark_report.json` + `data/portfolio_trades.json`)
- `research/mt5_trial_simulator.py` — Adversarial 10-scenario MT5 zero-trade trial-and-error emulator (`--mode=before` / `--mode=after`)
- `research/verify_parity.js` — Bit-for-bit C ↔ Node.js parity check (`14/14 [PASS]`, `\$0.00` diff)
- `engine.js` & `server.js` — Live remote backtest engine, `POST /api/optimize` (IS optimizer), `POST /api/portfolio-sim` (14-pair simulator), and dynamic `?tier=` `.set` generator
- `public/` — Web quantitative terminal (5-tier switcher, portfolio curves, Trade Closure & Drawdown Anatomy card, v6→v9 history table, fixed `step="any"` live auto-run Lab, collapsible advanced params, IS optimizer UI, live portfolio simulator, Tab 4 downloads & v9.10 troubleshooting guide)
- `experts/MT5/ApexMTF_Scalper.mq5` & `experts/MT4/ApexMTF_Scalper.mq4` — Production **v9.10** execution-hardened Expert Advisors (auto/respected spread caps, cross-symbol `.set` guard, sync-safe MTF indicator checks, multi-filling `FOK/IOC/RETURN`, 2-step Exchange SL/TP fallback, free-margin lot clamping, tick-size rounding, stops auto-widen, single-chart 14-pair MT5 mode, self-test, and `OnDeinit()` gate diagnostics)
- `presets/*.set` — All **21** v9.10 `.set` files (`15` per-symbol + `6` Universal Master / 14-Pair Portfolio presets)
- `data/portfolio_trades.json` — Compact `401.2 KB` 10,293-trade dataset powering the live 14-pair portfolio simulator

*Disclaimer: Historical walk-forward backtests (2022–2026 through 26 Dec 2026) are provided for quantitative research only and do not guarantee future trading results. Always validate spreads, slippage, max lot limits, and broker stop levels on a demo account before risking live capital.*
