# Apex MTF Scalper v6

A **24/5 Profit-Vault, 14-pair multi-timeframe (MTF) scalping Expert Advisor** for **MetaTrader 5** and **MetaTrader 4**, paired with a strictly causal C/Node.js walk-forward backtest engine and live online quantitative web terminal.

- **Live Online Terminal & Backtester:** https://apex-mtf-scalper.cloud.run
- **Execution Timeframes:** **M1 + M3** (native `PERIOD_M3` in MT5; real-time in-memory **Synthetic M3** built from `PERIOD_M1` in MT4 — no offline charts)
- **Macro Trend Reference:** **M15 + M30**
- **Fixed Stop Geometry:** Hard **30.0-pip Take Profit / 20.0-pip Stop Loss** (`1.5R`), zero martingale, zero grid doubling
- **Dataset:** **`25,145,000` M1 bars** across **14 instruments** (`2022-01-01` through **`2026-12-26`** — last trading close `2026-12-25` FX / `2026-12-24` Gold), Raw-Spread ECN Bid/Ask + slippage, strictly causal closed-bar alignment (`openTime + period <= T`), pessimistic SL-first intra-bar resolution

---

## v6 Performance Summary (Shared \$10,000 Account, 2022–2026)

In-Sample training ran strictly on **`2022–2024`** (zero `2025` or `2026` peeking during parameter selection or risk calibration), then frozen presets were tested on **two full unseen Out-of-Sample years (`2025-01-01` to `2026-12-26`)**.

| Metric | v5 (8 Pairs, 2022–2025) | **v6 Profit-Vault (14 Pairs, 20% Reinvest)** | v6 Fixed-Base (0% Reinvest) |
| --- | ---: | ---: | ---: |
| **Instruments** | 8 | **14** | 14 |
| **M1 Bars Evaluated** | 11,431,424 | **25,145,000** | 25,145,000 |
| **Date Range** | `2022-01-01` → `2025-12-31` | **`2022-01-01` → `2026-12-26`** | `2022-01-01` → `2026-12-26` |
| **Total Trades** | 3,844 | **8,310** | 8,310 |
| **Win Rate** | 43.65% | **42.68%** | 42.68% |
| **Profit Factor** | 1.16 | **1.12** | 1.12 |
| **Net Pips** | +7,020.0p | **+11,150.0p** | +11,150.0p |
| **Avg Daily Profit (weekdays)** | +2.685%/day (1,040d) | **+2.333%/day (+\$233.28/day, 1,298d)** | **+0.813%/day** |
| **Net Return (\$10k start)** | +2,791.99% (\$289,198.84) | **+3,027.97% (\$312,796.71)** | +1,054.72% |
| **Max Drawdown** | 31.41% | **30.49%** (2,000p) | **23.32%** |
| **Unseen OOS 2025–2026** | +1,380.0p (`2025` only) | **+2,340.0p (+62.28%, 3,428t)** | Positive |
| **↳ OOS 2025 / OOS 2026** | +1,380.0p / — | **+1,180.0p (+40.62%) / +1,160.0p (+15.40%)** | — |

### Data Continuity Note (`2026-11-13` → `2026-12-26`)
- **`2022-01` → `2026-11-13`:** HistData.com ASCII M1 Bid quotes (annual `2022–2025` + monthly `2026-01`..`2026-11`, EST→UTC).
- **`2026-11-13` → `2026-12-26`:** Zero-gap multi-resolution Yahoo Finance bridge (`5m` base → `2m` refinement → native `1m` top layer from `2026-11-30`), simultaneously basis-aligned against `1,092–1,128` overlapping HistData `5m` bars (`2026-11-10`..`2026-11-13`, seam gaps `0.002%–0.123%`, additive Bid-vs-Mid offset for 13 FX pairs, multiplicative ratio for `XAUUSD` via `GC=F`).

---

## Per-Symbol Frozen v6 Results (2022-01-01 → 2026-12-26)

| Symbol | Mode | Risk / Slot | Slots | Active UTC | Full 5Y (t / WR / PF / Pips / Ret) | Max DD | IS (2022–2024) | Unseen OOS 2025–26 (25 / 26) |
| --- | --- | ---: | ---: | ---: | --- | ---: | --- | --- |
| **GBPJPY** | Snap+Range | `2.41%` | 2 | 24/24h | 841t / 44.83% / **1.22** / **+2,030.0p** / +299.18% | 21.22% | 473t / PF 1.21 / +1,090p | 365t / PF **1.24** / **+950p** (+630p / +280p) |
| **EURJPY** | CalmSnap | `2.59%` | 2 | 22/24h | 525t / 46.48% / **1.30** / **+1,700.0p** / +265.85% | 23.49% | 285t / PF 1.31 / +950p | 240t / PF **1.29** / **+750p** (+870p / -180p) |
| **USDCAD** | CalmSnap | `1.40%` | 3 | 24/24h | 688t / 44.04% / **1.18** / **+1,390.0p** / +103.32% | 23.28% | 388t / PF 1.17 / +740p | 300t / PF **1.19** / **+650p** (+130p / +520p) |
| **USDJPY** | Snap+Range | `2.00%` | 2 | 24/24h | 1,091t / 42.16% / 1.09 / **+1,180.0p** / +122.02% | 31.53% | 621t / PF 1.18 / +1,230p | 467t / PF 0.99 / -40p (+70p / -90p) |
| **AUDJPY** | CalmSnap | `1.23%` | 3 | 24/24h | 452t / 44.47% / **1.20** / **+1,010.0p** / +64.60% | 18.21% | 253t / PF 1.17 / +490p | 198t / PF **1.25** / **+540p** (+190p / +370p) |
| **GBPUSD** | CalmSnap | `2.11%` | 2 | 22/24h | 526t / 43.16% / 1.14 / +830.0p / +89.94% | 27.45% | 295t / PF 1.28 / +900p | 231t / PF 0.97 / -70p (+190p / -260p) |
| **NZDUSD** | CalmSnap | `2.59%` | 3 | 22/24h | 435t / 43.22% / 1.14 / +700.0p / +91.99% | 37.59% | 267t / PF 1.34 / +960p | 167t / PF 0.89 / -240p (-240p / 0p) |
| **CADJPY** | Snap+Range | `1.61%` | 3 | 23/24h | 428t / 43.22% / 1.14 / +690.0p / +56.18% | 18.98% | 240t / PF 1.19 / +500p | 188t / PF **1.09** / **+190p** (-110p / +320p) |
| **USDCHF** | Snap+Range | `1.42%` | 2 | 24/24h | 712t / 41.71% / 1.07 / +610.0p / +40.04% | 23.59% | 408t / PF 1.14 / +640p | 304t / PF 0.99 / -30p (-60p / 0p) |
| **EURUSD** | CalmSnap | `1.20%` | 2 | 23/24h | 735t / 41.63% / 1.07 / +600.0p / +34.88% | 22.06% | 431t / PF 1.09 / +430p | 304t / PF **1.05** / **+170p** (+390p / -220p) |
| **XAUUSD** (\$0.10/pip) | CalmSnap | `1.20%` | 3 | 14/24h | 241t / 43.15% / 1.14 / +380.0p / +22.06% | 15.42% | 222t / PF 1.10 / +260p | 19t / PF **1.67** / **+120p** (+90p / +30p) |
| **EURCHF** | CalmSnap | `1.20%` | 3 | 24/24h | 799t / 40.93% / 1.04 / +370.0p / +19.19% | 40.90% | 496t / PF 1.09 / +530p | 303t / PF 0.96 / -160p (-340p / +200p) |
| **EURGBP** | Snap+Range | `1.20%` | 2 | 23/24h | 545t / 40.18% / 1.01 / +50.0p / +0.42% | 32.22% | 332t / PF 1.08 / +310p | 213t / PF 0.90 / -260p (-190p / -70p) |
| **AUDUSD** | Snap+Range | `1.20%` | 3 | 22/24h | 450t / 39.78% / 0.99 / -50.0p / -5.18% | 30.87% | 259t / PF 1.18 / +520p | 191t / PF 0.77 / -570p (-300p / -270p) |

> **Gold (`XAUUSD`) Pip Scale Comparison:** Always run Gold with `GOLD_PIP_010` (`1 pip = $0.10`, TP `\$3.00`, SL `\$2.00`). Using `1 pip = $0.01` (`TP $0.30 / SL $0.20`) loses `-2,760.0p` (`-81.17%`, `PF 0.13`, `173t`, `8.09%` WR) because realistic ECN spread+slippage (`\$0.18`) consumes 60% of TP and 90% of SL immediately.

---

## MetaTrader 5 & 4 Installation

1. Copy `experts/MT5/ApexMTF_Scalper.mq5` into `MQL5/Experts/` (or `experts/MT4/ApexMTF_Scalper.mq4` into `MQL4/Experts/`).
2. Copy the desired `.set` files from `presets/` (all 15 v6.0 presets) into `MQL5/Presets/` (or `MQL4/Presets/`).
3. Open **MetaEditor** (`F4`), compile (`F7`), and verify zero errors.
4. Attach the EA to an **M1** chart for any of the **14 supported pairs** with **Algo Trading** enabled (`InpAutoSymbolPreset = true` and `InpUsePresetRisk = true` load the frozen v6 settings automatically, suffix-safe for `.ecn` / `m` broker symbols).
5. Keep `InpMagicNumber` identical across all charts so `InpMaxAccountOpenTrades = 10`, `InpMaxDailyLossPct = 4.5`, and `InpDailyProfitTargetPct` coordinate across the whole account.

---

## Verification & Repository Structure

- `research/download_histdata.py` — Parallel HistData (`2022–2026-11`) + zero-gap Yahoo `5m→2m→1m` bridge (`2026-11-13..2026-12-26`)
- `research/fast_bt.c` — Compiled 5-year C causal MTF backtest kernel (`-O3 -Wall -Wextra`)
- `research/optimize_and_backtest.py` — Two-pass IS-only (`2022–2024`) walk-forward trainer & 14-pair chronological shared-account portfolio simulator
- `research/verify_parity.js` — Bit-for-bit parity check between C kernel and live Node.js engine (`engine.js`) — verified **exact `\$0.00` diff on all 14 pairs**
- `engine.js` & `server.js` — Live remote online backtest API (lazy baseline allocation, `MAX_CACHE = 1`), EA download endpoints, and custom `.set` generator
- `public/` — Web quantitative terminal (Overview, Live Backtest Lab through `2026-12-26`, MTF Architecture & Trade Ledger, EA Downloads)
- `experts/MT5/ApexMTF_Scalper.mq5` & `experts/MT4/ApexMTF_Scalper.mq4` — Production v6.00 Expert Advisors with embedded 14-pair auto-presets
- `presets/*.set` — All 15 regenerated v6.0 presets (including `XAUUSD` `\$0.10` and `\$0.01` comparison)

*Disclaimer: Historical walk-forward backtests (2022–2026 through 26 Dec 2026) are provided for quantitative research only and do not guarantee future trading results. Always validate spreads, slippage, and broker stop levels on a demo account before risking live capital.*
