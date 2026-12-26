# Apex MTF Scalper v7

A **24/5 High-Frequency Profit-Vault, 14-pair multi-timeframe (MTF) scalping Expert Advisor** for **MetaTrader 5** and **MetaTrader 4**, paired with a strictly causal C/Node.js walk-forward backtest engine and live online quantitative web terminal.

- **Live Online Terminal & Backtester:** https://apex-mtf-scalper.cloud.run
- **Execution Timeframes:** **M1 + M3** (native `PERIOD_M3` in MT5; real-time in-memory **Synthetic M3** built from `PERIOD_M1` in MT4 — no offline charts)
- **Macro Trend Reference:** **M15 + M30**
- **Fixed Stop Geometry:** Hard **30.0-pip Take Profit / 20.0-pip Stop Loss** (`1.5R`), zero martingale, zero grid doubling
- **8-Mode Causal Signal Router:** `CalmSnap`, `ImpulseBO`, `Hybrid`, `Snap+Range (24/5)`, `AllWeather (24/5)`, **`WickSnap`** (2-bar M3 wick/RSI), **`Wick+Range (24/5)`**, and **`TrendPulse 24/5`** (`CloseSnap` + `RangeRevert` + active-trend M3 EMA(21) pullback)
- **Dataset:** **`25,145,000` M1 bars** across **14 instruments** (`2022-01-01` through **`2026-12-26`** — last trading close `2026-12-25` FX / `2026-12-24` Gold), Raw-Spread ECN Bid/Ask + slippage, strictly causal closed-bar alignment (`openTime + period <= T`), pessimistic SL-first intra-bar resolution

---

## v7 Performance Summary (Shared \$10,000 Account, 2022–2026)

In-Sample training and risk calibration ran strictly on **`2022–2024`** (zero `2025` or `2026` peeking). Frozen v7 presets were then evaluated on **two full unseen Out-of-Sample years (`2025-01-01` to `2026-12-26`)**.

| Metric | v6 (14 Pairs, 20% Reinvest) | **v7 High-Freq Profit-Vault (14 Pairs, 20% Reinvest)** | v7 Fixed-Base (0% Reinvest) |
| --- | ---: | ---: | ---: |
| **Instruments** | 14 | **14** (`14/14` profitable 5Y) | 14 |
| **Date Range** | `2022-01-01` → `2026-12-26` | **`2022-01-01` → `2026-12-26`** | `2022-01-01` → `2026-12-26` |
| **Trading Days (weekdays)** | 1,298 | **1,298** | 1,298 |
| **Total Trades (Trades/Day)** | 8,310 (`6.40/d`) | **15,054 (`11.60/d` — 1.81× v6)** | 15,054 (`11.60/d`) |
| **Max Account Slots** | 10 | **16** | 16 |
| **Win Rate** | 42.68% | **42.87%** | 42.87% |
| **Profit Factor** | 1.12 | **1.13** | 1.13 |
| **Net Pips** | +11,150.0p | **+21,620.0p (1.94× v6)** | +21,620.0p |
| **Avg Daily Profit (on \$10k base)** | +2.333%/day | **+1.205%/day (+\$120.48/day)** | **+0.568%/day** |
| **Net Return (\$10k start)** | +3,027.97% (\$312,796.71) | **+1,563.85% (\$166,384.93)** | +736.90% |
| **Max Drawdown** | 30.49% (2,000p) | **24.99%** (3,330p — 5.5 pts lower) | **24.40%** |
| **Profitable Active Days** | 51.7% | **53.4%** | — |
| **Unseen OOS 2025–2026** | +2,340.0p (+62.28%, 3,428t) | **+5,660.0p (+72.28%, 6,192t / `11.95/d`)** | Positive |
| **↳ OOS 2025 / OOS 2026** | +1,180.0p (+40.62%) / +1,160.0p (+15.40%) | **+2,660.0p (+43.76%) / +3,000.0p (+19.84%)** | — |

### Data Continuity Note (`2026-11-13` → `2026-12-26`)
- **`2022-01` → `2026-11-13`:** HistData.com ASCII M1 Bid quotes (annual `2022–2025` + monthly `2026-01`..`2026-11`, EST→UTC).
- **`2026-11-13` → `2026-12-26`:** Zero-gap multi-resolution Yahoo Finance bridge (`5m` base → `2m` refinement → native `1m` top layer from `2026-11-30`), basis-aligned against `1,092–1,128` overlapping HistData `5m` bars (`2026-11-10`..`2026-11-13`, seam gaps `0.002%–0.123%`, additive Bid-vs-Mid offset for 13 FX pairs, multiplicative ratio for `XAUUSD` via `GC=F`).

---

## Per-Symbol Frozen v7 Results (2022-01-01 → 2026-12-26)

| Symbol | Mode | Risk / Slot | Slots | Active UTC | Full 5Y (t / t/d / WR / PF / Pips / Ret) | Max DD | IS (2022–2024) | Unseen OOS 2025–26 (25 / 26) |
| --- | --- | ---: | ---: | ---: | --- | ---: | --- | --- |
| **USDCAD** | TrendPulse | `0.60%` | 4 | 24/24h | 3,673t (2.37/d) / 43.26% / **1.14** / **+5,990.0p** / +208.75% | 30.08% | 2,218t / PF 1.13 / +3,190p | 1,455t (2.37/d) / PF 1.17 / **+2,800p** (+100p / +2,700p) |
| **GBPJPY** | Snap+Range | `0.92%` | 4 | 24/24h | 1,198t (0.77/d) / 45.91% / **1.27** / **+3,540.0p** / +188.09% | 15.66% | 640t / PF 1.22 / +1,550p | 558t (0.91/d) / PF 1.34 / **+1,990p** (+1,760p / +230p) |
| **EURJPY** | CalmSnap | `0.99%` | 4 | 24/24h | 985t (0.64/d) / 45.69% / **1.26** / **+2,800.0p** / +156.12% | 22.18% | 529t / PF 1.30 / +1,720p | 456t (0.74/d) / PF 1.21 / **+1,080p** (+1,400p / -320p) |
| **AUDJPY** | Wick+Range | `0.45%` | 4 | 24/24h | 1,671t (1.08/d) / 43.27% / **1.14** / **+2,730.0p** / +64.07% | 13.76% | 930t / PF 1.12 / +1,250p | 741t (1.21/d) / PF 1.18 / **+1,480p** (+270p / +1,210p) |
| **USDJPY** | Snap+Range | `0.65%` | 4 | 24/24h | 1,391t (0.90/d) / 41.84% / **1.08** / **+1,280.0p** / +41.52% | 20.86% | 760t / PF 1.18 / +1,500p | 631t (1.03/d) / PF 0.97 / **-220p** (-240p / +20p) |
| **GBPUSD** | Snap+Range | `0.80%` | 4 | 23/24h | 1,018t (0.66/d) / 42.44% / **1.11** / **+1,240.0p** / +49.99% | 17.61% | 591t / PF 1.22 / +1,430p | 427t (0.70/d) / PF 0.96 / **-190p** (+280p / -470p) |
| **CADJPY** | Snap+Range | `0.56%` | 2 | 24/24h | 616t (0.40/d) / 43.02% / **1.13** / **+930.0p** / +26.28% | 9.76% | 342t / PF 1.17 / +660p | 274t (0.45/d) / PF 1.08 / **+270p** (+90p / +180p) |
| **USDCHF** | Snap+Range | `0.69%` | 4 | 24/24h | 954t (0.62/d) / 41.72% / **1.07** / **+820.0p** / +27.66% | 18.59% | 576t / PF 1.19 / +1,230p | 378t (0.62/d) / PF 0.91 / **-410p** (-160p / -250p) |
| **EURUSD** | CalmSnap | `0.51%` | 2 | 24/24h | 919t (0.59/d) / 41.35% / **1.06** / **+620.0p** / +15.35% | 13.18% | 536t / PF 1.13 / +780p | 383t (0.62/d) / PF 0.97 / **-160p** (+110p / -270p) |
| **XAUUSD** (\$0.10/pip) | CalmSnap | `0.44%` | 3 | 17/24h | 461t (0.30/d) / 42.52% / **1.11** / **+580.0p** / +12.57% | 8.65% | 417t / PF 1.13 / +610p | 44t (0.07/d) / PF 0.94 / **-30p** (-120p / +90p) |
| **EURCHF** | Snap+Range | `0.30%` | 3 | 20/24h | 459t (0.30/d) / 42.27% / **1.10** / **+520.0p** / +7.63% | 7.13% | 272t / PF 1.10 / +310p | 187t (0.30/d) / PF 1.10 / **+210p** (-20p / +230p) |
| **NZDUSD** | Snap+Range | `0.60%` | 4 | 23/24h | 792t (0.51/d) / 41.04% / **1.04** / **+410.0p** / +11.32% | 22.08% | 501t / PF 1.17 / +980p | 291t (0.47/d) / PF 0.85 / **-570p** (-150p / -420p) |
| **AUDUSD** | Snap+Range | `0.32%` | 3 | 22/24h | 470t (0.30/d) / 41.49% / **1.06** / **+350.0p** / +5.51% | 9.43% | 268t / PF 1.29 / +840p | 202t (0.33/d) / PF 0.81 / **-490p** (-320p / -170p) |
| **EURGBP** | CalmSnap | `0.30%` | 3 | 22/24h | 558t (0.36/d) / 40.14% / **1.01** / **+40.0p** / +0.41% | 11.81% | 336t / PF 1.11 / +430p | 222t (0.36/d) / PF 0.86 / **-390p** (-140p / -250p) |

> **Gold (`XAUUSD`) Pip Scale Comparison:** Always run Gold with `GOLD_PIP_010` (`1 pip = $0.10`, TP `\$3.00`, SL `\$2.00`). Using `1 pip = $0.01` (`TP $0.30 / SL $0.20`) loses `-6,210.0p` (`-74.60%`, `PF 0.14`, `393t`, `8.40%` WR) because realistic ECN spread+slippage (`\$0.18`) consumes 60% of TP and 90% of SL immediately.

---

## MetaTrader 5 & 4 Installation

1. Copy `experts/MT5/ApexMTF_Scalper.mq5` into `MQL5/Experts/` (or `experts/MT4/ApexMTF_Scalper.mq4` into `MQL4/Experts/`).
2. Copy the desired `.set` files from `presets/` (all 15 v7.0 presets) into `MQL5/Presets/` (or `MQL4/Presets/`).
3. Open **MetaEditor** (`F4`), compile (`F7`), and verify zero errors.
4. Attach the EA to an **M1** chart for any of the **14 supported pairs** with **Algo Trading** enabled (`InpAutoSymbolPreset = true` and `InpUsePresetRisk = true` load the frozen v7 settings automatically, suffix-safe for `.ecn` / `m` broker symbols).
5. Keep `InpMagicNumber` identical across all charts so `InpMaxAccountOpenTrades = 16`, `InpMaxDailyLossPct = 4.5`, and `InpDailyProfitTargetPct` coordinate across the whole account.

---

## Verification & Repository Structure

- `research/download_histdata.py` — Parallel HistData (`2022–2026-11`) + zero-gap Yahoo `5m→2m→1m` bridge (`2026-11-13..2026-12-26`)
- `research/fast_bt.c` — Compiled 5-year C causal MTF backtest kernel (`-O3 -Wall -Wextra`, 8-mode router)
- `research/optimize_and_backtest.py` — Two-pass IS-only (`2022–2024`) walk-forward trainer (pip-Calmar guard + trade-capture risk sweep) & 14-pair chronological shared-account portfolio simulator
- `research/verify_parity.js` — Bit-for-bit parity check between C kernel and live Node.js engine (`engine.js`) — verified **exact `\$0.00` diff on all 14 pairs**
- `engine.js` & `server.js` — Live remote online backtest API (lazy baseline allocation, `MAX_CACHE = 1`), EA download endpoints, and custom `.set` generator
- `public/` — Web quantitative terminal (Overview, Live Backtest Lab with 8 modes & trades/day through `2026-12-26`, MTF Architecture & Trade Ledger, EA Downloads)
- `experts/MT5/ApexMTF_Scalper.mq5` & `experts/MT4/ApexMTF_Scalper.mq4` — Production v7.00 Expert Advisors with embedded 14-pair auto-presets
- `presets/*.set` — All 15 regenerated v7.0 presets (including `ApexMTF_XAUUSD_010pip.set` and `ApexMTF_XAUUSD_001pip.set`)

*Disclaimer: Historical walk-forward backtests (2022–2026 through 26 Dec 2026) are provided for quantitative research only and do not guarantee future trading results. Always validate spreads, slippage, and broker stop levels on a demo account before risking live capital.*
