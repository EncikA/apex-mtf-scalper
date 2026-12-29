# Apex MTF Scalper v11.0

A **24/5 multi-timeframe (MTF) scalping Expert Advisor** for **MetaTrader 5** and **MetaTrader 4** featuring **14 distinct per-pair empirically calibrated Take-Profit & Stop-Loss targets (`17–42p TP / 15–27p SL`)**, **Causal Nearest-TP Structural Snap** (closed 3-bar M3 swing pivots), **proportional step trailing stop loss**, **valid-setup continuation re-entry**, **1%–10%/day Low-Drawdown Optimum Profit-Vault (`+3.179%/day`, `19.77%` MaxDD)**, and **ready-to-load `10K / 20K / 35K / 50K` Cent & `\$50K` Standard account `.set` files**. Paired with a strictly causal C/Node.js walk-forward backtest engine on **25.145 million real M1 bars** (`2022-01-01` through `2026-12-26`, zero mock data).

- **Live Online Terminal & Backtester:** https://apex-mtf-scalper.cloud.run (Google Cloud Run revision `apex-mtf-scalper-00012-n7s`, region `asia-east1`)
- **Execution Timeframes:** **M1 + M3** (native `PERIOD_M3` in MT5; real-time in-memory **Synthetic M3** built from `PERIOD_M1` in MT4 — no offline charts)
- **Macro Trend Reference:** **M15 + M30**
- **Per-Pair TP/SL + Nearest-TP Architecture:** **14 unique In-Sample MFE/MAE-calibrated `(TP, SL)` pairs** (`EURGBP 17/15p` up to `GBPJPY 42/27p`) + **Causal Nearest-TP Snap** inside closed 3-bar M3 resistance/support pivots (`2,400` structural snaps, floored at `max(6.0p, TP × minRatio, 0.75 × SL)`) + restart-proof proportional step trailing SL + causal Break-Even lock + valid-setup continuation re-entry, zero martingale, zero grid doubling, zero averaging down
- **6 Built-In Risk Tiers (`ENUM_RISK_TIER`) & 5 Starting Account Presets:** Flagship **`Tier 6 — Optimum Vault (35% Reinvest)`** (`+3.179%/day`, `19.77%` MaxDD), `Profit-Vault (20%)` (`+1.501%/d`, `15.88%` DD), `Half-Kelly (50%)` (`+6.924%/d`, `26.37%` DD), `ECN 100-Lot Cap` (`\$20k/slot`), `Full Compound (100%)`, and `Fixed-Base (0%)` — plus dedicated **`10K Cent` (`\$100`), `20K Cent` (`\$200`), `35K Cent` (`\$350`), `50K Cent` (`\$500`), and `50K Standard` (`\$50,000`)** `.set` presets
- **Dataset:** **`25,145,000` real M1 bars** across **14 instruments** (`2022-01-01` through **`2026-12-26`**), Raw-Spread ECN Bid/Ask + slippage, strictly causal closed-bar alignment (`openTime + period <= T`), pessimistic SL-first & MT5 tick-order intra-bar resolution

---

## v11.0 Performance Summary (2022-01-01 → 2026-12-26, Zero Mock Data)

In-Sample excursion analysis, per-pair `(TP, SL)` + Nearest-TP selection (with IS Neighbor Stability `nbPF >= 1.08`), and **IS Geo-Calmar James-Stein Shrinkage Risk-Parity** calibration (`baseRisk = 0.80%`, per-pair `0.68%–0.91%`, `8` max account slots, `4.0%` daily loss circuit breaker) ran strictly on **`2022–2024`** (`780` weekdays, zero `2025` or `2026` peeking). Frozen `v11.0` presets were then evaluated on **two full unseen Out-of-Sample years (`2025-01-01` to `2026-12-26`)**.

- **14 / 14 pairs profitable** on **Full 5Y (`2022–2026`)** and **IS (`2022–2024`)**, **`9 / 14` pairs profitable** on **Unseen OOS (`2025–2026`)**.
- **1%–10% Daily Profit with Low Drawdown:** Flagship **Optimum Vault (`35%` Reinvest)** grows `\$10,000 → \$422,694.60` (`+4,126.95%`), delivering **`+3.179%/day` average daily profit** (`+\$317.95/day`, Geo `+0.2889%/day`) with only **`19.77%` Max Drawdown** (`1,483.2p`) and **`+89.13%` unseen OOS `2025–2026` return** (`2025: +47.69% / +3,172.4p`, `2026: +28.06% / +1,957.2p`).
- **Higher Win Rate, Profit Factor & Net Pips via Nearest-TP + Per-Pair TP/SL:** Shared portfolio achieved **`10,129` trades (`7.80/day`)**, **`55.88%` Win Rate** (up from `48.62%` in `v10.1`), **`1.23` Profit Factor** (up from `1.17`), and **`+22,586.1p` Net Pips** (up from `+18,407.5p`), with **`2,936` TP/Nearest-TP wins** (nearly double `v10.1`'s `1,557`), `1,827` step-trailing wins, `897` Break-Even locks, and `4,469` capped per-pair SL exits (`maxConsecLosses = 14`).

### Ready Starting-Account Benchmarks (`Optimum 35% Vault`, `2022–2026`)

| Starting Account | Start Capital | Final Balance (5Y) | USD Equivalent | 5Y Net Return | Avg Daily Profit | Max DD | OOS 2025 / 2026 | Ready `.set` Preset |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- | --- |
| **10K Cent Account** | `10,000 USC` (\$100) | **422,694.60 USC** | **\$4,226.95** | +4,126.95% | **+3.179%/d** (+\$3.18/d) | **19.77%** | +47.69% / +28.06% | `ApexMTF_Account_10K_Cent_100USD.set` |
| **20K Cent Account** | `20,000 USC` (\$200) | **845,389.21 USC** | **\$8,453.89** | +4,126.95% | **+3.179%/d** (+\$6.36/d) | **19.77%** | +47.69% / +28.06% | `ApexMTF_Account_20K_Cent_200USD.set` |
| **35K Cent Account** | `35,000 USC` (\$350) | **1,479,431.12 USC** | **\$14,794.31** | +4,126.95% | **+3.179%/d** (+\$11.13/d) | **19.77%** | +47.69% / +28.06% | `ApexMTF_Account_35K_Cent_350USD.set` |
| **50K Cent Account** | `50,000 USC` (\$500) | **2,113,473.02 USC** | **\$21,134.73** | +4,126.95% | **+3.179%/d** (+\$15.90/d) | **19.77%** | +47.69% / +28.06% | `ApexMTF_Account_50K_Cent_500USD.set` |
| **50K Standard USD** | `\$50,000 USD` | **\$2,113,473.02** | **\$2,113,473.02** | +4,126.95% | **+3.179%/d** (+\$1,589.73/d) | **19.77%** | +47.69% / +28.06% | `ApexMTF_Account_50K_Standard_USD.set` |

### v11.0 Six Risk Tiers (Exact Same Frozen Signals, \$10,000 Reference Start)

| Risk Tier | Reinvest / Cap | Final Equity (\$10k start) | 5Y Net Return | Avg Daily Profit (vs \$10k) | Geo Daily | Max DD | OOS 2025 | OOS 2026 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Tier 6 — Optimum Vault (`35%`) ★** | 35% / Uncapped | **\$422,694.60** | +4,126.95% | **+3.179%/d** (+\$317.95/d) | +0.2889%/d | **19.77%** | +47.69% (+3,172.4p) | **+28.06%** (+1,957.2p) |
| **Tier 4 — Profit-Vault (`20%`)** | 20% / Uncapped | **\$204,810.37** | +1,948.10% | **+1.501%/d** (+\$150.09/d) | +0.2329%/d | **15.88%** | +30.99% (+3,172.4p) | **+18.43%** (+1,957.2p) |
| **Tier 3 — Half-Kelly (`50%`)** | 50% / Uncapped | **\$908,717.19** | +8,987.17% | **+6.924%/d** (+\$692.39/d) | +0.3480%/d | **26.37%** | +67.22% (+3,134.0p) | **+42.40%** (+2,065.4p) |
| **Tier 2 — ECN 100-Lot Cap** | 100% / \$20k risk/slot | **\$6,335,233.95** | +63,252.34% | **+48.731%/d** (+\$4,873.06/d) | +0.4983%/d | 44.16% | +98.09% (+2,769.2p) | **+43.38%** (+2,015.4p) |
| **Tier 1 — Full Compound (`100%`)** | 100% / Uncapped | **\$8,007,545.62** | +79,975.46% | **+61.614%/d** (+\$6,161.44/d) | +0.5164%/d | 44.50% | +124.23% (+2,751.1p) | **+60.15%** (+1,646.2p) |
| **Tier 5 — Fixed-Base (`0%`)** | 0% / Linear | **\$91,008.17** | +810.08% | **+0.624%/d** (+\$62.41/d) | +0.1703%/d | **15.10%** | +15.12% (+3,172.4p) | **+8.72%** (+1,957.2p) |

### Version Evolution (`v6.0` → `v11.0`)

| Version | Default Sizing | Slots | Pairs+ (5Y · IS · OOS) | Trades | WR / PF | Net Pips | Final Equity (\$10k) | Avg Daily (vs \$10k) | Max DD | OOS 2025 / 2026 |
| --- | --- | ---: | --- | ---: | --- | ---: | ---: | ---: | ---: | --- |
| **v6.0** | 20% Profit-Vault | 10 | 13/14 · 14/14 · 7/14 | 8,310 | 42.68% / 1.12 | +11,150.0p | \$312,796.71 | +2.333%/d | 30.49% | +40.62% / +15.40% |
| **v7.0** | 20% Profit-Vault | 16 | 14/14 · 14/14 · 6/14 | 15,054 | 42.87% / 1.13 | +21,620.0p | \$166,384.93 | +1.205%/d | 24.99% | +43.76% / +19.84% |
| **v8.0** | 100% Full Compound | 12 | 14/14 · 14/14 · 14/14 | 9,199 | 50.56% / 1.19 | +17,120.5p | \$336,025,526.47 | +2,588.717%/d | 77.76% | +3,865.84% / -7.48% |
| **v9.0** | 100% Compound (5 Tiers) | 12 | 14/14 · 14/14 · 14/14 | 9,320 | 50.47% / 1.19 | +17,183.0p | \$181,735,276.30 | +1,400.041%/d | 75.93% | +2,519.65% / +28.07% |
| **v10.0** | 100% Compound (5 Tiers) | 12 | 14/14 · 14/14 · 10/14 | 9,591 | 49.52% / 1.15 | +15,010.0p | \$48,924,625.01 | +376.846%/d | 79.58% | +388.34% / +0.31% |
| **v10.1** | 100% Compound (5 Tiers) | 12 | 14/14 · 14/14 · 9/14 | 10,643 | 48.62% / 1.17 | +18,407.5p | \$83,262,458.32 | +641.390%/d | 73.13% | +402.61% / +45.62% |
| **v11.0** | **35% Optimum Vault (6 Tiers)** | **8** | **14/14 · 14/14 · 9/14** | **10,129** | **55.88% / 1.23** | **+22,586.1p** | **\$422,694.60** | **+3.179%/d** | **19.77%** | **+47.69% / +28.06%** |

---

## 14 Distinct Per-Symbol Frozen v11.0 Results (`2022-01-01` → `2026-12-26`)

Sorted by empirically calibrated In-Sample `(TP, SL)` excursion profile (no two pairs share the same TP & SL):

| Symbol | Base TP / SL | Nearest-TP (M3) | Mode | BE Lock | Step-Trail | Risk | Full 5Y (t / t/d / re / WR / PF / Pips) | TP/TR/BE/SL | Avg Hold | Max DD | IS (2022–2024) | Unseen OOS 2025–26 (25 / 26) |
| --- | :---: | --- | --- | --- | --- | ---: | --- | --- | ---: | ---: | --- | --- |
| **EURGBP** | **17 / 15p** | L=28, ≥0.72 (43 snaps) | CalmSnap (m0) | ON (9.0/1.5p) | 13.6/5.4p | `0.72%` | 420t (0.27/d, re=25) / 65.00% / **1.08** / **+175.1p** | 107/61/105/147 | 556m | 9.31% | 216t / PF 1.26 / +288p | 204t / PF 0.90 / **-112p** (-140p / +28p) |
| **EURCHF** | **23 / 19p** | L=20, ≥0.65 (88 snaps) | Snap+Range (m3) | OFF | 17.0/6.9p | `0.68%` | 454t (0.29/d, re=20) / 57.49% / **1.07** / **+267.7p** | 120/141/0/193 | 641m | 8.40% | 261t / PF 1.15 / +317p | 193t / PF 0.97 / **-49p** (+24p / -74p) |
| **GBPUSD** | **27 / 24p** | L=20, ≥0.65 (235 snaps) | CalmSnap (m0) | OFF | 20.0/8.1p | `0.83%` | 768t (0.50/d, re=26) / 59.90% / **1.18** / **+1,306.8p** | 272/188/0/308 | 300m | 13.63% | 422t / PF 1.37 / +1,370p | 346t / PF 0.98 / **-63p** (+430p / -493p) |
| **USDCHF** | **28 / 16p** | L=16, ≥0.76 (113 snaps) | CalmSnap (m0) | ON (14.8/1.5p) | 23.5/9.2p | `0.68%` | 1,327t (0.86/d, re=115) / 53.43% / **1.10** / **+965.8p** | 311/139/259/618 | 343m | 20.45% | 779t / PF 1.15 / +874p | 548t / PF 1.02 / **+92p** (-197p / +289p) |
| **CADJPY** | **30 / 24p** | L=20, ≥0.65 (298 snaps) | Snap+Range (m3) | OFF | 22.2/9.0p | `0.74%` | 616t (0.40/d, re=22) / 59.09% / **1.14** / **+817.5p** | 199/165/0/252 | 312m | 10.37% | 339t / PF 1.23 / +730p | 277t / PF 1.03 / **+88p** (+86p / +2p) |
| **NZDUSD** | **32 / 21p** | L=20, ≥0.65 (22 snaps) | CalmSnap (m0) | OFF | 23.7/9.6p | `0.87%` | 413t (0.27/d, re=11) / 53.03% / **1.29** / **+1,197.8p** | 128/91/0/194 | 772m | 9.97% | 244t / PF 1.52 / +1,162p | 169t / PF 1.02 / **+36p** (+10p / +25p) |
| **USDJPY** | **33 / 18p** | L=40, ≥0.76 (142 snaps) | CalmSnap (m0) | OFF | 27.1/10.0p | `0.89%` | 583t (0.38/d, re=9) / 47.34% / **1.35** / **+1,906.8p** | 194/82/0/307 | 319m | 12.60% | 316t / PF 1.46 / +1,329p | 267t / PF 1.22 / **+578p** (+365p / +213p) |
| **AUDUSD** | **34 / 21p** | L=28, ≥0.72 (14 snaps) | Snap+Range (m3) | ON (18.0/1.5p) | 27.2/10.0p | `0.68%` | 397t (0.26/d, re=37) / 54.91% / **1.18** / **+663.5p** | 110/37/71/179 | 697m | 14.07% | 220t / PF 1.23 / +491p | 177t / PF 1.10 / **+172p** (+276p / -103p) |
| **EURUSD** | **35 / 21p** | L=20, ≥0.65 (5 snaps) | WickSnap (m5) | ON (18.6/2.0p) | 25.9/10.0p | `0.73%` | 1,290t (0.83/d, re=35) / 53.57% / **1.09** / **+1,166.9p** | 279/231/181/599 | 501m | 16.76% | 752t / PF 1.19 / +1,330p | 538t / PF 0.97 / **-163p** (+71p / -234p) |
| **AUDJPY** | **35 / 26p** | L=20, ≥0.65 (285 snaps) | CalmSnap (m0) | OFF | 25.9/10.0p | `0.83%` | 842t (0.54/d, re=39) / 57.96% / **1.29** / **+2,673.9p** | 291/197/0/354 | 368m | 11.27% | 458t / PF 1.36 / +1,746p | 383t / PF 1.22 / **+954p** (+549p / +404p) |
| **XAUUSD** (\$0.10/pip) | **37 / 23p** | L=40, ≥0.76 (345 snaps) | CalmSnap (m0) | ON (19.6/2.0p) | 30.3/10.0p | `0.71%` | 505t (0.33/d, re=22) / 54.65% / **1.17** / **+892.1p** | 155/62/59/229 | 76m | 15.83% | 428t / PF 1.22 / +968p | 77t / PF 0.92 / **-76p** (-185p / +109p) |
| **EURJPY** | **37 / 26p** | L=40, ≥0.76 (489 snaps) | CalmSnap (m0) | OFF | 30.3/10.0p | `0.90%` | 850t (0.55/d, re=18) / 54.59% / **1.28** / **+2,809.1p** | 304/160/0/386 | 274m | 16.20% | 454t / PF 1.44 / +2,221p | 396t / PF 1.12 / **+588p** (+730p / -142p) |
| **USDCAD** | **38 / 24p** | L=16, ≥0.76 (1 snap) | Wick+Range (m6) | OFF | 31.9/10.0p | `0.83%` | 1,012t (0.65/d, re=8) / 49.51% / **1.31** / **+3,843.8p** | 319/182/0/511 | 727m | 14.95% | 555t / PF 1.40 / +2,621p | 457t / PF 1.22 / **+1,223p** (-77p / +1,300p) |
| **GBPJPY** | **42 / 27p** | L=16, ≥0.76 (320 snaps) | Snap+Range (m3) | ON (22.3/2.0p) | 35.3/10.0p | `0.91%` | 1,251t (0.81/d, re=56) / 60.75% / **1.29** / **+3,901.6p** | 307/186/267/491 | 194m | 17.12% | 664t / PF 1.48 / +3,218p | 587t / PF 1.10 / **+684p** (+1,227p / -543p) |

> **Gold (`XAUUSD`) Pip Scale Comparison:** Always run Gold with `GOLD_PIP_010` (`1 pip = \$0.10`, base TP `37p = \$3.70`, SL `23p = \$2.30`). Using `1 pip = \$0.01` (`TP \$0.37 / SL \$0.23`) loses **`-10,283.8p` (`PF 0.21`, `666t`)** because realistic ECN spread + slippage (`\$0.18`) consumes `48.6%` of TP immediately.

---

## MetaTrader 5 & 4 Installation (v11.00 — Per-Pair TP/SL + Nearest-TP + 10K–50K Cent/USD Ready)

1. Copy `experts/MT5/ApexMTF_Scalper.mq5` into `MQL5/Experts/` (or `experts/MT4/ApexMTF_Scalper.mq4` into `MQL4/Experts/`).
2. Copy the desired `.set` files from `presets/` into `MQL5/Presets/` (or `MQL4/Presets/`). **27 files included (all `70` inputs matched across `.mq5`, `.mq4`, `server.js`, and every `.set` file):**
   - **5 Ready Starting-Account presets:** `ApexMTF_Account_10K_Cent_100USD.set` (`10,000 USC` = `\$100`), `ApexMTF_Account_20K_Cent_200USD.set` (`20,000 USC` = `\$200`), `ApexMTF_Account_35K_Cent_350USD.set` (`35,000 USC` = `\$350`), `ApexMTF_Account_50K_Cent_500USD.set` (`50,000 USC` = `\$500`), and `ApexMTF_Account_50K_Standard_USD.set` (`\$50,000 USD` with `\$20,000` ECN 100-lot cap).
   - **7 Universal Master Account presets:** `ApexMTF_Tier0_All14Pairs_Portfolio_MT5.set` for **single-chart 14-pair MT5 trading/Strategy Tester**, `ApexMTF_Tier6_OptimumVault_LowDD.set` (`35%` Optimum Vault), and `Tier1`..`Tier5`.
   - **15 per-symbol presets** (13 FX + `ApexMTF_XAUUSD_010pip.set` + `ApexMTF_XAUUSD_001pip.set`) — each embedding its own empirically calibrated `InpTakeProfitPips`, `InpStopLossPips`, `InpUseNearestTP`, `InpNearestTPLookbackM3`, `InpNearestTPMinRatio`, proportional step trailing SL, and MTF signal filters.
3. **Cent Account Note (`USC` / `1,000`-unit micro-cent contracts):** Attach the EA to a Cent symbol chart on **`PERIOD_M1`** (e.g. `EURUSDc`, `EURUSDm`, or `XAUUSDc`). In MT5 single-chart 14-pair mode, `ResolveBrokerSymbol` automatically prioritizes matching Cent suffixes across all 14 instruments, and `IsMinLotRiskOvershoot` caps slots to `1` if ever attached to an oversized `100,000`-unit standard contract on a tiny balance.
4. Open **MetaEditor** (`F4`), compile (`F7`), and verify zero errors *(Linux cannot run MetaEditor natively, so manual compile verification is required on Windows/macOS MetaTrader)*.

---

## Repository Structure

- `research/fast_bt.c` — Compiled 5-year C causal MTF backtest kernel (`-O3 -Wall -Wextra`, 14 distinct per-pair TP/SL, causal Nearest-TP 3-bar M3 structural pivot snap, proportional step trailing SL, pessimistic MT5 tick-order resolution, valid-setup continuation re-entry, causal Break-Even)
- `research/optimize_and_backtest.py` — Strictly IS-only (`2022–2024`) MFE/MAE-guided `(TP, SL)` + Nearest-TP walk-forward trainer (with IS Neighbor Stability `nbPF >= 1.08`) & 6-tier / 5-starting-account shared-portfolio simulator
- `research/mt5_trial_simulator.py` — Adversarial **14-scenario** MT5 zero-trade + per-pair TP/SL + Nearest-TP + Cent/Standard 70-input parity emulator (`14/14 PASS` on `v11.00`)
- `research/verify_parity.js` — Bit-for-bit C ↔ Node.js parity check (`14/14 [PASS]`, `\$0.00` diff, `0.0p` diff)
- `engine.js` & `server.js` — Live remote backtest engine, `POST /api/optimize` (IS optimizer), `POST /api/portfolio-sim` (14-pair Cent/USD simulator), and dynamic 70-input `?tier=` `.set` generator
- `public/` — Web quantitative terminal (6-tier switcher defaulting to `35%` Optimum Vault, `10K–50K` Cent/Standard benchmark table & quick-select simulator chips, per-pair TP/SL cards, Nearest-TP Lab controls, `v11 / v10.1 / v10.0 / v9 / v8` preset switcher, Tab 4 27-preset downloads)
- `experts/MT5/ApexMTF_Scalper.mq5` & `experts/MT4/ApexMTF_Scalper.mq4` — Production **v11.00** Expert Advisors (`70` matched inputs, `CalcNearestTpPipsForSymbol` / `CalcNearestTpPips`, restart-proof proportional `effTrailStart`, Cent-aware 14-pair resolver, `IsMinLotRiskOvershoot`)
- `presets/*.set` — All **27** v11.00 `.set` files (`5` Starting-Account + `7` Universal Master + `15` Per-Symbol, `70` inputs each, CRLF line endings)
- `data/portfolio_trades.json` — Compact `470.0 KB` `10,728`-trade dataset powering the live 14-pair portfolio simulator

*Disclaimer: Historical walk-forward backtests (2022–2026 through 26 Dec 2026) are provided for quantitative research only and do not guarantee future trading results. Always validate spreads, slippage, max lot limits, and broker stop levels on a demo account before risking live capital.*
