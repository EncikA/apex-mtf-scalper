# Apex MTF Scalper v4 — 24/5 Adaptive 8-Pair Edition

**Causal multi-timeframe scalping Expert Advisor for MetaTrader 5 (`.mq5`) and MetaTrader 4 (`.mq4` with real-time in-memory Synthetic M3 from `PERIOD_M1`) + cloud walk-forward backtesting lab.**

- **Live Terminal & Backtest Lab:** [https://apex-mtf-scalper.cloud.run](https://apex-mtf-scalper.cloud.run)
- **Backup Service URL:** [https://apex-mtf-scalper-658531078619.asia-east1.run.app](https://apex-mtf-scalper-658531078619.asia-east1.run.app)
- **Public Repository:** [https://github.com/EncikA/apex-mtf-scalper](https://github.com/EncikA/apex-mtf-scalper)

---

## Strategy Overview

Every entry decision at M1 bar open `T` strictly reads only closed candles where `openTime + period <= T` across all four timeframes (zero lookahead):

1. **Layer 1 — M30 Macro Regime Bias:** Fast/Slow EMA stack (`50/200` or `24/96` per pair walk-forward optimum) filters counter-trend exposure.
2. **Layer 2 — M15 Structure & Regime Router:** Structural EMA alignment (`20/80` or `12/48`) with ATR(14) tolerance and Kaufman Efficiency Ratio `ER(10)` routing between trend snapbacks and quiet-hour range reversion.
3. **Layer 3 — M3 Triple-Regime Setup & Adaptive Calm-ATR Gate:** Supports `CalmSnap`, `ImpulseBO`, and `RangeRevert` setups with Wilder ATR(14) and RSI(9). Version 4 adds a **price-scaled adaptive Calm-ATR gate**:
   ```text
   effMaxAtrPips = max(maxAtrM3Pips, m3Close * maxAtrM3Bps * 0.0001 / pipSize)
   effMaxM1Range = max(maxM1RangePips, effMaxAtrPips * 2.0)
   ```
   This keeps volatility selectivity proportional to price level when instruments experience major nominal repricing (e.g., XAUUSD moving from `~$1,615` in 2022 to `~$4,550` in 2025).
4. **Layer 4 — M1 Confirmation & Multi-Slot Risk Engine:** M1 directional candle + RSI(9) slope confirmation, single-bar range shock guard, hard **`30.0`-pip TP / `20.0`-pip SL** on every ticket, up to `3–4` equal-risk non-blocking slots (`0.40%` risk per slot, **zero martingale**), `5`-bar M1 spacing, same-direction guard, and `3.0%` daily realized loss circuit breaker.

All simulations enforce realistic ECN Bid/Ask raw spreads plus slippage and strictly pessimistic SL-first intra-bar fill resolution.

---

## 8-Pair Walk-Forward Results (2022–2025)

Dataset: **`11,431,424` M1 bars** (`2022–2025`, In-Sample optimization `2022–2024`, unseen Out-of-Sample `2025`). Source: HistData 1-minute history. Parameters were frozen from In-Sample `2022–2024` only with zero OOS peeking.

| Instrument | Mode | Active | Full Trades | WR | PF | Net Pips | Return % | Max DD % | IS `2022–24` | OOS `2025` |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **8-Pair Portfolio** | Equal-Weight | **24/5** | **7,215** | **42.69%** | **1.12** | **+9,700.0p** | **+25.51%** | **6.15%** | 5,460t / +9,600p | 1,755t / +100.0p |
| `EURJPY` | CalmSnap | 24/24h | 680 | 45.59% | 1.26 | +1,900.0p | +44.21% | 7.78% | 480t / +1,200p (PF 1.23) | 200t / +700p (PF 1.33) |
| `GBPUSD` | CalmSnap | 24/24h | 1,120 | 43.66% | 1.16 | +2,050.0p | +46.10% | 15.07% | 822t / +1,410p (PF 1.15) | 298t / +640p (PF 1.19) |
| `USDJPY` | CalmSnap | 24/24h | 1,022 | 42.66% | 1.12 | +1,360.0p | +28.29% | 9.98% | 763t / +1,140p (PF 1.13) | 259t / +220p (PF 1.07) |
| `USDCAD` | CalmSnap | 24/24h | 742 | 42.99% | 1.13 | +1,110.0p | +22.99% | 10.10% | 543t / +840p (PF 1.14) | 199t / +270p (PF 1.12) |
| `EURUSD` | CalmSnap | 24/24h | 1,492 | 41.42% | 1.06 | +1,060.0p | +19.41% | 23.99% | 1,141t / +1,530p (PF 1.12) | 351t / -470p (PF 0.89) |
| `AUDUSD` | Snap+Range | 24/24h | 1,099 | 41.67% | 1.07 | +920.0p | +17.26% | 21.70% | 845t / +1,850p (PF 1.20) | 254t / -930p (PF 0.73) |
| `USDCHF` | Snap+Range | 24/24h | 608 | 42.93% | 1.13 | +890.0p | +18.09% | 7.56% | 458t / +1,090p (PF 1.22) | 150t / -200p (PF 0.89) |
| `XAUUSD` (`$0.10/pip`, `4.40 bps`) | Snap+Range | 20/24h | 452 | 41.81% | 1.08 | +410.0p | +7.70% | 9.28% | 408t / +540p (PF 1.12) | 44t / -130p (PF 0.78) |

*Portfolio final equity: `$10,000.00 → $12,550.68` (equal-weight across all 8 pairs). On `XAUUSD`, the adaptive `4.40 bps` Calm-ATR gate quadrupled unseen 2025 activity (`44t` vs v3's `11t` under a static `8.5p` cap), though 2025 spot volatility (`p50 = 6.10 bps`) still filtered most entries. Always run Gold on `GOLD_PIP_010` (`$0.10/pip`, TP `$3.00` / SL `$2.00`); under `$0.01/pip` micro-pip scaling, ECN round-trip cost (`$0.18`) consumes `60%` of TP.*

---

## Repository Structure

```text
├── experts/
│   ├── MT5/ApexMTF_Scalper.mq5     # MT5 v4.00 EA (native M3 + suffix-safe 8-pair presets)
│   └── MT4/ApexMTF_Scalper.mq4     # MT4 v4.00 EA (in-memory Synthetic M3 from PERIOD_M1)
├── presets/                        # 9 ready-to-load CRLF MetaTrader .set preset files
│   ├── ApexMTF_AUDUSD.set
│   ├── ApexMTF_EURJPY.set
│   ├── ApexMTF_EURUSD.set
│   ├── ApexMTF_GBPUSD.set
│   ├── ApexMTF_USDCAD.set
│   ├── ApexMTF_USDCHF.set
│   ├── ApexMTF_USDJPY.set
│   ├── ApexMTF_XAUUSD_010pip.set   # Recommended Gold scale (1 pip = $0.10)
│   └── ApexMTF_XAUUSD_001pip.set   # Micro-pip comparison preset (1 pip = $0.01)
├── research/
│   ├── download_histdata.py        # 8-pair HistData M1 downloader & binary packer
│   ├── fast_bt.c                   # High-speed C backtesting kernel (shared library)
│   ├── optimize_and_backtest.py    # Walk-forward IS optimizer & benchmark generator
│   └── verify_parity.js            # Exact trade-by-trade C <-> JS parity verifier
├── data/
│   ├── manifest.json               # Dataset metadata & ECN cost model
│   └── benchmark_report.json       # Full 8-pair walk-forward & baseline report
├── engine.js                       # Pure JS MTF backtest engine (exact C parity)
├── server.js                       # HTTP API & static dashboard server
├── public/                         # Interactive quantitative terminal UI
└── package.json
```

---

## MetaTrader 5 & MetaTrader 4 Installation

1. Open MetaTrader → **File → Open Data Folder**.
2. Copy `experts/MT5/ApexMTF_Scalper.mq5` into `MQL5/Experts/` (or `experts/MT4/ApexMTF_Scalper.mq4` into `MQL4/Experts/`).
3. Copy `presets/*.set` into `MQL5/Presets/` (or `MQL4/Presets/`).
4. Open **MetaEditor** (`F4`), open `ApexMTF_Scalper`, and press **Compile** (`F7`). Confirm zero errors.
5. Attach the EA to an **M1** chart for any of the 8 supported instruments (`EURUSD`, `GBPUSD`, `USDJPY`, `XAUUSD`, `AUDUSD`, `USDCAD`, `USDCHF`, `EURJPY`).
6. Enable **Algo Trading**. Keep `InpAutoSymbolPreset = true` for automatic suffix-safe preset detection (e.g., `EURUSD.ecn`, `XAUUSDm`), or set `InpAutoSymbolPreset = false` and load the matching `.set` file.
7. On Gold (`XAUUSD`), verify `InpGoldPipMode = GOLD_PIP_010` (`1 pip = $0.10`, `TP = $3.00`, `SL = $2.00`). Confirm your broker's server-to-GMT offset matches `TimeGMT()`.

---

## Reproducing Research & Running Locally

Raw `.bin.gz` M1 binary files (`~94.3 MB`) and compiled `.so` artifacts are excluded from Git. To download the dataset, rebuild the C kernel, re-run the walk-forward benchmark, verify parity, and launch the dashboard locally:

```bash
python3 research/download_histdata.py
gcc -O3 -Wall -Wextra -shared -fPIC -o research/fast_bt.so research/fast_bt.c -lm
python3 research/optimize_and_backtest.py
node research/verify_parity.js
npm start
```

---

## Risk Disclaimer

Historical walk-forward backtests (2022–2025) are provided solely for quantitative research and do not guarantee future trading results. Always validate broker spreads, slippage, commissions, and stop levels on a demo account before committing live capital.
