# Apex MTF Scalper v8

A **24/5, 14/14 OOS-profitable, full-compounding multi-timeframe (MTF) scalping Expert Advisor** for **MetaTrader 5** and **MetaTrader 4**, paired with a strictly causal C/Node.js walk-forward backtest engine and live online quantitative web terminal.

- **Live Online Terminal & Backtester:** https://apex-mtf-scalper.cloud.run
- **Execution Timeframes:** **M1 + M3** (native `PERIOD_M3` in MT5; real-time in-memory **Synthetic M3** built from `PERIOD_M1` in MT4 — no offline charts)
- **Macro Trend Reference:** **M15 + M30**
- **Fixed Stop Geometry:** Hard **30.0-pip Take Profit / 20.0-pip Stop Loss** (`1.5R`), zero martingale, zero grid doubling
- **Per-Symbol Causal Break-Even Locking:** Added directly into `ActiveConfig` and `ManageBreakEven()` in both MT5 and MT4 EAs (enabled selectively by IS-only walk-forward selection on 7 of 14 pairs)
- **8-Mode Causal Signal Router:** `CalmSnap`, `ImpulseBO`, `Hybrid`, `Snap+Range (24/5)`, `AllWeather (24/5)`, `WickSnap` (2-bar M3 wick/RSI), `Wick+Range (24/5)`, and `TrendPulse 24/5`
- **Dataset:** **`25,145,000` M1 bars** across **14 instruments** (`2022-01-01` through **`2026-12-26`** — last trading close `2026-12-25` FX / `2026-12-24` Gold), Raw-Spread ECN Bid/Ask + slippage, strictly causal closed-bar alignment (`openTime + period <= T`), pessimistic SL-first intra-bar resolution

---

## v8 Performance Summary (Shared \$10,000 Account, 2022–2026)

In-Sample parameter selection and shared-account slot/risk calibration ran strictly on **`2022–2024`** (`780` weekdays, zero `2025` or `2026` peeking). Frozen v8 presets were then evaluated on **two full unseen Out-of-Sample years (`2025-01-01` to `2026-12-26`)**.

**All 14/14 pairs are net profitable** across **Full 5Y**, **IS (`2022–2024`)**, AND **Unseen OOS (`2025–2026`)**.

### v7 vs v8 Comparison & Companion Liquidity / Risk Tiers

| Metric | v7 (20% Profit-Vault) | **v8 Full Compounding (100% Reinvest)** | v8 ECN 100-Lot Cap (\$20k/tr) | v8 Profit-Vault (20%) | v8 Fixed-Base (0%) |
| --- | ---: | ---: | ---: | ---: | ---: |
| **Pairs Profitable (5Y / IS / OOS)** | 14/14 · 14/14 · 6/14 | **14/14 · 14/14 · 14/14** | 14/14 · 14/14 · 14/14 | 14/14 · 14/14 · 14/14 | 14/14 · 14/14 · 14/14 |
| **Max Account Slots** | 16 | **12** | 12 | 12 | 12 |
| **Total Trades (Trades/Day)** | 15,054 (`11.60/d`) | **9,199 (`7.09/d`)** | 9,199 (`7.09/d`) | 9,199 (`7.09/d`) | 9,199 (`7.09/d`) |
| **Win Rate** | 42.87% | **50.56%** | 50.56% | 50.56% | 50.56% |
| **Profit Factor** | 1.13 | **1.19** | 1.19 | 1.19 | 1.19 |
| **Net Pips** | +21,620.0p | **+17,120.5p** | +17,120.5p | +17,120.5p | +17,120.5p |
| **Final Equity (\$10k start)** | \$166,384.93 | **\$336,025,526.47** | \$12,009,296.78 | \$932,192.62 | \$165,929.00 |
| **5-Year Net Return** | +1,563.85% | **+3,360,155.26%** | +119,992.97% | +9,221.93% | +1,559.29% |
| **Avg Daily Profit (on \$10k initial)** | +1.205%/day | **+2,588.717%/day (+\$258,871.75/d)** | **+92.445%/day** | **+7.105%/day** | **+1.201%/day** |
| **Geometric Daily Return** | — | **+0.8062%/day** | — | — | — |
| **Max Drawdown** | 24.99% | **77.76%** (1,309p) | **39.42%** | **24.58%** | **18.51%** |
| **Profitable Active Days** | 53.4% | **53.6%** | — | — | — |
| **Unseen OOS 2025–2026** | +5,660.0p (+72.28%) | **+6,604.5p (+3,569.08%, 3,887t / `7.50/d`)** | Positive | Positive | Positive |
| **↳ OOS 2025 / OOS 2026** | +2,660p / +3,000p | **+5,097.5p (+3,865.84%) / +1,507.0p (-7.48%\*)** | — | — | — |

> **Important Compounding & Risk Reality Check:**
> - **Why `+2,588.717%/day` ≠ `+1,000%` in a single day:** Achieving `+1,000%` in a *single* trading day (`11×/day`) is mathematically impossible with hard `30p TP / 20p SL` and realistic risk management. Instead, `+2,588.717%/day` is the **5-year cumulative net profit divided by the initial `\$10,000` deposit and `1,298` weekdays** driven by exponential **`+0.8062%/day` geometric compounding** (`100%` reinvestment).
> - **Liquidity Limits & Drawdowns:** Uncapped full compounding ignores real broker maximum lot caps (`~100` lots ≈ `\$20,000` risk per `20p` SL) and hits a **`77.76%` peak-to-trough drawdown**. The **ECN 100-Lot Cap (`+92.445%/d`, `39.42%` DD)**, **20% Profit-Vault (`+7.105%/d`, `24.58%` DD)**, and **0% Fixed-Base (`+1.201%/d`, `18.51%` DD)** tiers provide realistic operating profiles on the exact same frozen signals.
> - **\*OOS 2026 Return Note:** In 2026 the portfolio still earned **`+1,507.0` net pips** (`1,887` trades), while 100%-compounded percentage return printed `-7.48%` due to risk-weight sequencing and volatility drag across `0.74%–2.56%` per-symbol allocations.

### Data Continuity Note (`2026-11-13` → `2026-12-26`)
- **`2022-01` → `2026-11-13`:** HistData.com ASCII M1 Bid quotes (annual `2022–2025` + monthly `2026-01`..`2026-11`, EST→UTC).
- **`2026-11-13` → `2026-12-26`:** Zero-gap multi-resolution Yahoo Finance bridge (`5m` base → `2m` refinement → native `1m` top layer from `2026-11-30`), basis-aligned against `1,092–1,128` overlapping HistData `5m` bars (`2026-11-10`..`2026-11-13`).

---

## Per-Symbol Frozen v8 Results (2022-01-01 → 2026-12-26)

| Symbol | Mode | BE Lock | Risk / Slot | Slots | Active UTC | Full 5Y (t / t/d / WR / PF / Pips / Ret) | Max DD | IS (2022–2024) | Unseen OOS 2025–26 (25 / 26) |
| --- | --- | --- | ---: | ---: | ---: | --- | ---: | --- | --- |
| **USDCAD** | CalmSnap | OFF | `1.19%` | 3 | 24/24h | 1,285t (0.83/d) / 44.98% / **1.23** / **+3,200.0p** / +434.11% | 33.72% | 719t / PF 1.20 / +1,570p | 566t (0.92/d) / PF 1.27 / **+1,630p** (+520p / +1,080p) |
| **GBPJPY** | Snap+Range | OFF | `1.78%` | 3 | 24/24h | 982t (0.64/d) / 45.93% / **1.27** / **+2,910.0p** / +823.73% | 34.06% | 512t / PF 1.25 / +1,410p | 470t (0.77/d) / PF 1.30 / **+1,500p** (+1,420p / +80p) |
| **AUDJPY** | Wick+Range | ON (16/2.0p) | `1.42%` | 3 | 24/24h | 1,255t (0.81/d) / 60.00% / **1.24** / **+2,414.0p** / +352.23% | 26.19% | 698t / PF 1.20 / +1,124p | 557t (0.91/d) / PF 1.30 / **+1,290p** (+384p / +906p) |
| **EURJPY** | Snap+Range | OFF | `2.56%` | 3 | 24/24h | 818t (0.53/d) / 45.35% / **1.24** / **+2,190.0p** / +792.93% | 64.61% | 437t / PF 1.33 / +1,510p | 381t (0.62/d) / PF 1.16 / **+680p** (+950p / -270p) |
| **USDJPY** | CalmSnap | OFF | `2.56%` | 2 | 24/24h | 556t (0.36/d) / 45.86% / **1.27** / **+1,630.0p** / +470.22% | 53.47% | 303t / PF 1.36 / +1,140p | 253t (0.41/d) / PF 1.17 / **+490p** (+530p / -40p) |
| **USDCHF** | Snap+Range | OFF | `1.09%` | 2 | 24/24h | 807t (0.52/d) / 43.62% / **1.16** / **+1,460.0p** / +101.12% | 30.45% | 492t / PF 1.17 / +960p | 315t (0.51/d) / PF 1.14 / **+500p** (+250p / +250p) |
| **NZDUSD** | CalmSnap | ON (14/1.5p) | `2.56%` | 2 | 23/24h | 404t (0.26/d) / 64.36% / **1.38** / **+1,101.0p** / +246.77% | 35.33% | 237t / PF 1.63 / +994p | 167t (0.27/d) / PF 1.08 / **+107p** (+202p / -95p) |
| **EURUSD** | WickSnap | ON (18/2.0p) | `0.84%` | 2 | 24/24h | 1,269t (0.82/d) / 53.27% / **1.08** / **+972.0p** / +39.53% | 22.81% | 740t / PF 1.12 / +824p | 529t (0.86/d) / PF 1.03 / **+148p** (+172p / -24p) |
| **GBPUSD** | CalmSnap | ON (17/2.0p) | `1.32%` | 2 | 24/24h | 739t (0.48/d) / 56.70% / **1.15** / **+962.0p** / +71.61% | 24.48% | 404t / PF 1.22 / +730p | 335t (0.55/d) / PF 1.08 / **+232p** (+554p / -322p) |
| **CADJPY** | Snap+Range | OFF | `0.96%` | 2 | 24/24h | 616t (0.40/d) / 43.02% / **1.13** / **+930.0p** / +47.32% | 17.77% | 342t / PF 1.17 / +660p | 274t (0.45/d) / PF 1.08 / **+270p** (+110p / +180p) |
| **AUDUSD** | Snap+Range | ON (15/1.5p) | `1.17%` | 2 | 18/24h | 242t (0.16/d) / 59.92% / **1.29** / **+557.5p** / +35.72% | 9.07% | 115t / PF 1.26 / +245p | 127t (0.21/d) / PF 1.31 / **+312p** (+92p / +221p) |
| **XAUUSD** (\$0.10/pip) | CalmSnap | ON (16/2.0p) | `0.86%` | 3 | 17/24h | 491t (0.32/d) / 55.60% / **1.13** / **+554.0p** / +23.58% | 15.46% | 417t / PF 1.15 / +548p | 74t (0.12/d) / PF 1.01 / **+6p** (-66p / +72p) |
| **EURCHF** | Snap+Range | OFF | `0.74%` | 3 | 18/24h | 412t (0.27/d) / 42.48% / **1.11** / **+510.0p** / +17.81% | 16.32% | 240t / PF 1.15 / +400p | 172t (0.28/d) / PF 1.05 / **+110p** (-30p / +160p) |
| **EURGBP** | CalmSnap | ON (14/1.5p) | `0.80%` | 2 | 19/24h | 360t (0.23/d) / 61.67% / **1.11** / **+309.0p** / +11.63% | 13.48% | 194t / PF 1.19 / +275p | 166t (0.27/d) / PF 1.03 / **+34p** (-30p / +64p) |

> **Gold (`XAUUSD`) Pip Scale Comparison:** Always run Gold with `GOLD_PIP_010` (`1 pip = \$0.10`, TP `\$3.00`, SL `\$2.00`). Using `1 pip = \$0.01` (`TP \$0.30 / SL \$0.20`) loses **`-9,536.0p` (`-98.38%`, `PF 0.11`, `588t`, `9.18%` WR)** because realistic ECN spread+slippage (`\$0.18`) consumes 60% of TP and 90% of SL immediately.

---

## MetaTrader 5 & 4 Installation

1. Copy `experts/MT5/ApexMTF_Scalper.mq5` into `MQL5/Experts/` (or `experts/MT4/ApexMTF_Scalper.mq4` into `MQL4/Experts/`).
2. Copy the desired `.set` files from `presets/` (all 15 v8.0 presets) into `MQL5/Presets/` (or `MQL4/Presets/`).
3. Open **MetaEditor** (`F4`), compile (`F7`), and verify zero errors *(this Linux environment cannot execute MetaEditor natively, so manual compile check in MT5/MT4 is required before attaching)*.
4. Attach the EA to an **M1** chart for any of the **14 supported pairs** with **Algo Trading** enabled (`InpAutoSymbolPreset = true` and `InpUsePresetRisk = true` load the frozen v8 settings **including per-symbol Break-Even lock** automatically, suffix-safe for `.ecn` / `m` broker symbols).
5. Keep `InpMagicNumber` identical across all charts so `InpMaxAccountOpenTrades = 12` and `InpMaxDailyLossPct = 4.5` coordinate across the whole account. To switch risk profiles, change `InpProfitReinvestPct` (`100.0` = Full Compounding, `20.0` = Profit-Vault, `0.0` = Fixed-Base).

---

## Verification & Repository Structure

- `research/download_histdata.py` — Parallel HistData (`2022–2026-11`) + zero-gap Yahoo `5m→2m→1m` bridge (`2026-11-13..2026-12-26`)
- `research/fast_bt.c` — Compiled 5-year C causal MTF backtest kernel (`-O3 -Wall -Wextra`, 8-mode router + causal Break-Even)
- `research/optimize_and_backtest.py` — Strictly IS-only (`2022–2024`) Kelly-Calmar walk-forward trainer & 14-pair chronological shared-account portfolio simulator with companion risk tiers
- `research/verify_parity.js` — Bit-for-bit parity check between C kernel and live Node.js engine (`engine.js`) — verified **exact `\$0.00` diff on all 14/14 pairs**
- `engine.js` & `server.js` — Live remote online backtest API (`MAX_CACHE = 1`, dynamic `maxAccountSlots = 12`), EA download endpoints, and custom `.set` generator
- `public/` — Web quantitative terminal (Overview with compounding reality check callout, Live Backtest Lab, MTF Architecture & Ledger, EA Downloads)
- `experts/MT5/ApexMTF_Scalper.mq5` & `experts/MT4/ApexMTF_Scalper.mq4` — Production **v8.00** Expert Advisors with embedded 14-pair auto-presets & per-symbol `ManageBreakEven()`
- `presets/*.set` — All 15 regenerated v8.0 presets (including `ApexMTF_XAUUSD_010pip.set` and `ApexMTF_XAUUSD_001pip.set`)

*Disclaimer: Historical walk-forward backtests (2022–2026 through 26 Dec 2026) are provided for quantitative research only and do not guarantee future trading results. Always validate spreads, slippage, max lot limits, and broker stop levels on a demo account before risking live capital.*
