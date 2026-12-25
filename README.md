# Apex MTF Scalper v5

A **24/5 Profit-Vault, multi-slot multi-timeframe (MTF) scalping Expert Advisor** for **MetaTrader 5** and **MetaTrader 4**, paired with a strictly causal C/Node.js walk-forward backtest engine and quantitative web terminal.

- **Live Terminal:** https://apex-mtf-scalper.cloud.run
- **Execution Timeframes:** **M1 + M3** (native `PERIOD_M3` in MT5; real-time in-memory **Synthetic M3** built from `PERIOD_M1` in MT4 — no offline charts)
- **Macro Trend Reference:** **M15 + M30**
- **Fixed Stop Geometry:** Hard **30.0-pip Take Profit / 20.0-pip Stop Loss** (`1.5R`), zero martingale, zero grid doubling
- **Dataset:** `11,431,424` M1 bars across **8 instruments** (`2022–2025`), Raw-Spread ECN Bid/Ask + slippage, strictly causal closed-bar alignment (`openTime + period <= T`), pessimistic SL-first intra-bar resolution

---

## v5 Performance Summary (Shared \$10,000 Account, 2022–2025)

In-Sample training ran strictly on **`2022–2024`** (zero `2025` peeking during parameter selection or risk calibration), then frozen presets were tested on unseen **`2025` Out-of-Sample**.

| Metric | v4 Baseline | **v5 Profit-Vault (20% Reinvest)** | v5 Fixed-Base (0% Reinvest) |
| --- | --- | --- | --- |
| **Trades (8-Pair)** | 7,215 | **3,844** | 3,844 |
| **Win Rate** | 42.69% | **43.65%** | 43.65% |
| **Profit Factor** | 1.12 | **1.16** | 1.16 |
| **Net Pips** | +9,700.0p | **+7,020.0p** | +7,020.0p |
| **Avg Daily Profit (1,040 weekdays)** | +0.024%/day | **+2.685%/day (+\$268.46/day)** | **+0.971%/day** |
| **4-Year Net Return (\$10k start)** | +25.51% | **+2,791.99% (\$289,198.84)** | +1,009.75% |
| **Max Drawdown** | 6.15% (0.05%/slot diluted) | **31.41%** (1,170p) | **21.84%** |
| **Unseen OOS 2025** | +100.0p (+0.13%) | **+1,380.0p (+65.02%, 976t)** | Positive |

### Key v5 Upgrades Over v4
1. **Waterfall Crash Cap (`3.2 × M15 ATR`)**: Stops `CalmSnap` and `RangeRevert` from catching falling knives during extreme macro dislocations.
2. **Trend-Guarded `RangeRevert`**: Prevents low-ER equilibrium reversion from fighting active M30 macro trends.
3. **Anti-Clustered Slot Spacing (`3.5p` min distance, `2–3` slots/pair, `8` account-wide)**: Eliminates 4× identical ticket stacking on a single signal.
4. **Two-Pass IS-Only Risk Calibration**: Allocates risk weights purely from `2022–2024` In-Sample risk-adjusted edge (`1.69%–3.80%`/slot).
5. **Profit-Vault Capital Management (`InpProfitReinvestPct = 20.0`)**: Vaults 80% of cumulative gains above initial capital while reinvesting 20%, delivering **`+2.685%/day`** average daily profit on initial capital with controlled **`31.41%`** Max Drawdown.

---

## Per-Symbol Frozen v5 Results (2022–2025)

| Symbol | Mode | Risk / Slot | Slots | Active UTC | Full 4Y (t / PF / Pips / Ret) | Max DD | IS (2022–2024) | Standalone OOS 2025 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| **EURJPY** | CalmSnap | `3.80%` | 2 | 19/24h | 386t / **1.48** / **+1,880.0p** / +499.32% | 16.33% | 282t / PF 1.34 / +1,010p | 104t / PF **1.97** / **+870p** |
| **USDJPY** | Snap+Range | `3.20%` | 2 | 24/24h | 842t / 1.14 / +1,360.0p / +245.56% | 30.73% | 617t / PF 1.18 / +1,260p | 215t / PF 0.98 / -50p |
| **GBPUSD** | CalmSnap | `3.37%` | 2 | 19/24h | 403t / **1.25** / +1,090.0p / +207.84% | 29.78% | 295t / PF 1.28 / +900p | 108t / PF **1.16** / **+190p** |
| **USDCAD** | CalmSnap | `2.23%` | 3 | 24/24h | 534t / 1.14 / +870.0p / +98.42% | 33.31% | 388t / PF 1.17 / +740p | 144t / PF **1.04** / **+70p** |
| **EURUSD** | CalmSnap | `1.69%` | 2 | 23/24h | 569t / 1.13 / +820.0p / +70.19% | 28.47% | 431t / PF 1.09 / +430p | 138t / PF **1.26** / **+390p** |
| **USDCHF** | Snap+Range | `2.27%` | 2 | 22/24h | 545t / 1.09 / +550.0p / +53.75% | 33.36% | 407t / PF 1.13 / +610p | 136t / PF 0.96 / -70p |
| **XAUUSD** (\$0.10/pip) | CalmSnap | `1.69%` | 3 | 14/24h | 240t / 1.13 / +350.0p / +27.91% | 20.59% | 222t / PF 1.10 / +260p | 18t / PF **1.50** / **+90p** |
| **AUDUSD** | Snap+Range | `1.69%` | 3 | 22/24h | 359t / 1.05 / +220.0p / +15.76% | 36.84% | 259t / PF 1.18 / +520p | 100t / PF 0.77 / -300p |

> **Gold (`XAUUSD`) Pip Scale Comparison:** Always run Gold with `GOLD_PIP_010` (`1 pip = $0.10`, TP `\$3.00`, SL `\$2.00`). Using `1 pip = $0.01` (`TP $0.30 / SL $0.20`) loses `-2,700.0p` (`-90.06%`, `PF 0.13`) because realistic ECN spread+slippage (`$0.18`) consumes 60% of TP and 90% of SL immediately.

---

## MetaTrader 5 & 4 Installation

1. Copy `experts/MT5/ApexMTF_Scalper.mq5` into `MQL5/Experts/` (or `experts/MT4/ApexMTF_Scalper.mq4` into `MQL4/Experts/`).
2. Copy the desired `.set` files from `presets/` into `MQL5/Presets/` (or `MQL4/Presets/`).
3. Open **MetaEditor** (`F4`), compile (`F7`), and verify zero errors.
4. Attach the EA to an **M1** chart for any of the 8 supported pairs with **Algo Trading** enabled (`InpAutoSymbolPreset = true` and `InpUsePresetRisk = true` load the frozen v5 settings automatically, suffix-safe for `.ecn` / `m` broker symbols).
5. Keep `InpMagicNumber` identical across all charts so `InpMaxAccountOpenTrades = 8`, `InpMaxDailyLossPct = 4.5`, and `InpDailyProfitTargetPct` coordinate across the whole account.

---

## Verification & Repository Structure

- `research/fast_bt.c` — Compiled C causal MTF backtest kernel (`-O3 -Wall -Wextra`)
- `research/optimize_and_backtest.py` — Two-pass IS-only walk-forward trainer & chronological shared-account portfolio simulator
- `research/verify_parity.js` — Bit-for-bit parity check between C kernel and live Node.js engine (`engine.js`) — verified **exact `$0.00` diff on all 8 pairs**
- `engine.js` & `server.js` — Live remote backtest API, EA download endpoints, and custom `.set` generator
- `public/` — Web quantitative terminal (Overview, Live Backtest Lab, MTF Architecture & Trade Ledger, EA Downloads)
- `experts/MT5/ApexMTF_Scalper.mq5` & `experts/MT4/ApexMTF_Scalper.mq4` — Production v5.00 Expert Advisors
- `presets/*.set` — All 9 regenerated v5.0 presets (including `XAUUSD` `\$0.10` and `\$0.01` comparison)

*Disclaimer: Historical walk-forward backtests (2022–2025) are provided for quantitative research only and do not guarantee future trading results. Always validate spreads, slippage, and broker stop levels on a demo account before risking live capital.*
