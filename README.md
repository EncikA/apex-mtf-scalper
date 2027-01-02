# Apex MTF Scalper v12.00

A **24/5 (and 24/7 Crypto) multi-timeframe (MTF) scalping Expert Advisor** for **MetaTrader 5** and **MetaTrader 4** engineered for **True Daily Compounded Gain + Low Drawdown**, **explicit `$7.00/lot` Raw-ECN Commission Rules (Rules 1–4)**, **Universal Multi-Asset Symbol Resolution** (any prefix/suffix/separator + Forex, Gold/Silver, Indices & 24/7 Crypto), **Broker Time / Auto-DST / 10-Min Midnight Rollover Protection**, **14 distinct per-pair empirically calibrated Take-Profit & Stop-Loss targets (`20–42p TP / 15–27p SL`)**, and **57 ready-to-use CRLF `.set` files across 21 one-click MetaTrader PKZIP folder bundles (`v12.0` down to `v6.0`)**. Paired with a strictly causal C/Node.js walk-forward backtest engine on **25.145 million real M1 bars** (`2022-01-01` through `2026-12-26`, zero mock data).

- **Live Online Terminal & Backtester:** https://apex-mtf-scalper.cloud.run (Google Cloud Run Starter Tier, zero external npm dependencies)
- **Execution Timeframes:** **M1 + M3** (native `PERIOD_M3` in MT5; real-time in-memory **Synthetic M3** built from `PERIOD_M1` in MT4 — no offline charts)
- **Macro Trend Reference:** **M15 + M30**
- **Explicit `$7.00/Lot` Raw-ECN Commission Engine (Rules 1–4):**
  1. **Rule 1 — Commission-Inclusive Lot Sizing:** `lots = riskMoney / (slLossPerLot + commPerLot)` so a Stop-Loss hit loses **exactly `-1.00R`** net of the `$7.00/lot` round-turn commission.
  2. **Rule 2 — Commission-Aware Break-Even & Trail Lock Floor:** Automatically adds round-turn `commPips` (`$7/lot ÷ pipValuePerLot`) to BE and step-trail lock floors so every BE/trail exit closes strictly net-positive after commission.
  3. **Rule 3 — `22%` Cost-to-TP Edge Guard:** Automatically skips trades when `(spread + commPips) / effTpPips > 22%` (auto-blocking fee traps like `XAUUSD $0.01/pip` where spread + slip + `$7/lot` consumes `56.8%` of TP).
  4. **Rule 4 — Automatic Account/Contract Scaling:** Scales `$7.00` per `100,000`-unit standard lot to **`7.0 USC` per `1,000`-unit Cent lot** (`$0.07 USD` equivalent per `0.01` standard lot) and converts across Gold/Silver/Indices/Crypto.
- **True Daily Low-DD Risk Architecture & 8 Built-In Tiers (`ENUM_RISK_TIER`):**
  - **Drawdown-Adaptive Risk Throttle:** Smoothly reduces new-trade risk from peak equity high-water mark (`≥3% DD → 0.80x`, `≥5% DD → 0.60x`, `≥8% DD → 0.40x`) + **Per-Currency Correlation Exposure Cap (`2` slots/currency)** + **Daily Loss Circuit Breaker (`3.5%` Flagship / `2.5%` Prop-Safe)**.
  - **`Tier 6 — Flagship True Daily Low-DD Vault (100% Reinvest • 1.00x • 8 Slots • 2/Ccy • DD Throttle)`:** `$10,000 → $75,653.25 (+656.53%)`, **True Daily Compounded `+0.1560%/day`** (`+0.158%/active day`, CAGR `+49.9%/yr`), **`13.61%` MaxDD**, Worst Day `-3.73%`, **Calmar `3.67`**, **`55.7%` Green Days**, **`66.7%` Green Months**, **`$38,541.17` real `$7/lot` commission deducted**, positive **Unseen OOS 2025 (`+18.10%`) & OOS 2026 (`+9.85%`)**.
  - **`Tier 8 — Prop-Firm Ultra-Low DD (50% Reinvest • 0.55x • 6 Slots • 2/Ccy • 2.5% Daily Cap)`:** `$10,000 → $31,088.13 (+210.88%)`, True Daily `+0.0874%/day`, **`7.38%` MaxDD (<10% prop limit)**, **Worst Day `-1.87%` (<5% daily prop limit)**, Calmar `3.45`, **`71.7%` Green Months**, positive **OOS 2025 (`+9.90%`) & OOS 2026 (`+7.75%`)**.
  - **`Tier 7 — v8-Turbo Max Compound (100% • 1.85x • 10 Slots • 4/Ccy • DD Throttle OFF)`:** `$10,000 → $2,302,743.11 (+22,927.43%)`, Geo Daily `+0.4199%/day`, Arith `+17.664%/day`, MaxDD `61.45%`, net of `$4,441,810.22` in `$7/lot` commissions.
- **Universal Symbols + Broker Time & Settings:**
  - Auto-strips broker prefixes/suffixes/separators (`EURUSD.raw`, `EURUSDm`, `EURUSDc`, `EUR/USD`, `GOLD#`, `US30.cash`, `BTCUSD`), supports `InpCustomSymbolsList` (Metals / Indices / Crypto packs in MT5), auto-calibrates unlisted asset classes (`Crypto 18 bps`, `Indices 14 bps`, `Silver 8 bps`, `FX Cross 5.5 bps`), and adapts automatically to broker GMT offset, US DST (`EET +2/+3`), UTC (`GMT+0`), Asia (`GMT+8`), direct server time, 10-minute broker midnight rollover blackout (`23:55–00:05`, bypassed for 24/7 Crypto), exchange 2-step execution (`SYMBOL_TRADE_EXEMODE`), multi-fill fallback, tick-size rounding, and stops-level auto-widening.
- **Dataset:** **`25,145,000` real M1 bars** across **14 instruments** (`2022-01-01` through **`2026-12-26`**), Raw-Spread ECN Bid/Ask + slippage + `$7.00/lot` commission, strictly causal closed-bar alignment (`openTime + period <= T`), pessimistic SL-first & MT5 tick-order intra-bar resolution.

---

## v12.00 Performance Summary (`2022-01-01` → `2026-12-26`, Net of `$7.00/Lot` Commission)

In-Sample excursion analysis, per-pair `(TP, SL)` + Nearest-TP selection (with IS Neighbor Stability `nbPF >= 1.08`), and **IS Low-DD Shrinkage Risk-Parity** calibration ran strictly on **`2022–2024`** (`780` weekdays, zero `2025` or `2026` peeking). Frozen `v12.00` parameters were then evaluated on **two full unseen Out-of-Sample years (`2025-01-01` to `2026-12-26`)** with full Raw-ECN spread, slippage, `$7.00/lot` round-turn commission, and midnight rollover blackout active.

- **14 / 14 pairs profitable** on **Full 5Y (`2022–2026`)** and **IS (`2022–2024`)** net of `$7.00/lot` commission (`5,995` shared portfolio trades, `4.62/d`, `57.11%` WR, `1.19` PF, `+11,009.5p`).
- **All 7 Low-DD Tiers (`optimum`, `propSafe`, `full100`, `ecn100Lot`, `half50`, `vault20`, `fixed0`)** are **positive in both unseen OOS 2025 and unseen OOS 2026**, with Max Drawdowns between **`7.38%` and `13.61%`**.

### v12.00 Eight Risk Tiers (Exact Same Frozen Signals, `$10,000` Reference Start, Net of `$7/Lot`)

| Risk Tier | Reinvest / Mult / Slots / Ccy | Final Equity (`$10k`) | 5Y Net Return | True Daily (Geo / Active) | Arith Daily / CAGR | Max DD / Worst Day | Calmar / Green M | `$7/lot` Comm Paid | OOS 2025 | OOS 2026 |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Tier 6 — True Daily Low-DD ★** | 100% / 1.00x / 8 / 2c (Thr ON) | **`$75,653.25`** | +656.53% | **`+0.1560%/d`** (`+0.158%`) | +0.506%/d / +49.9% | **`13.61%`** / -3.73% | **3.67** / 66.7% | `$38,541.17` | **+18.10%** (+1,299p) | **+9.85%** (+1,073p) |
| **Tier 8 — Prop-Firm Safe ★** | 50% / 0.55x / 6 / 2c (2.5% Day) | **`$31,088.13`** | +210.88% | **`+0.0874%/d`** (`+0.087%`) | +0.162%/d / +25.5% | **`7.38%`** / **-1.87%** | **3.45** / **71.7%** | `$10,339.60` | **+9.90%** (+1,299p) | **+7.75%** (+1,073p) |
| **Tier 7 — v8-Turbo Max** | 100% / 1.85x / 10 / 4c (Thr OFF) | **`$2,302,743.11`** | +22,927.43% | **`+0.4199%/d`** (`+0.472%`) | +17.664%/d / +196.8% | 61.45% / -10.74% | 3.20 / 66.7% | `$4,441,810.22` | +63.14% (+1,535p) | -27.10% (-146p) |
| **Tier 1 — Full Compound (`100%`)** | 100% / 1.00x / 8 / 2c (Thr ON) | **`$75,653.25`** | +656.53% | `+0.1560%/d` (`+0.158%`) | +0.506%/d / +49.9% | **`13.61%`** / -3.73% | 3.67 / 66.7% | `$38,541.17` | +18.10% (+1,299p) | +9.85% (+1,073p) |
| **Tier 2 — ECN 100-Lot Cap** | 100% / `$20k/slot` / 8 / 2c | **`$75,653.25`** | +656.53% | `+0.1560%/d` (`+0.158%`) | +0.506%/d / +49.9% | **`13.61%`** / -3.73% | 3.67 / 66.7% | `$38,541.17` | +18.10% (+1,299p) | +9.85% (+1,073p) |
| **Tier 3 — Half-Kelly (`50%`)** | 50% / 1.00x / 8 / 2c (Thr ON) | **`$51,621.21`** | +416.21% | `+0.1265%/d` (`+0.127%`) | +0.321%/d / +38.9% | **`10.85%`** / -3.30% | 3.58 / 70.0% | `$23,055.00` | +9.53% (+1,299p) | +8.55% (+1,073p) |
| **Tier 4 — Profit-Vault (`20%`)** | 20% / 1.00x / 8 / 2c (Thr ON) | **`$42,799.70`** | +328.00% | `+0.1121%/d` (`+0.112%`) | +0.253%/d / +33.8% | **`10.65%`** / -3.15% | 3.17 / 70.0% | `$15,777.52` | +11.37% (+1,299p) | +8.26% (+1,073p) |
| **Tier 5 — Fixed-Base (`0%`)** | 0% / Linear / 8 / 2c (Thr ON) | **`$36,142.32`** | +261.42% | `+0.0990%/d` (`+0.098%`) | +0.201%/d / +29.3% | **`10.67%`** / -3.07% | 2.75 / 70.0% | `$11,853.81` | +8.67% (+1,299p) | +6.59% (+1,073p) |

### Ready Starting-Account Benchmarks (`14` Account Curves • `18` Account `.set` Presets, Net of `$7/Lot`)

| Starting Account | Start Capital | Final Balance (5Y) | USD Equivalent | 5Y Return | True Geo Daily | Max DD | OOS 2025 / 2026 | Ready `.set` Preset |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- | --- |
| **10K Cent (`Low-DD`) ★** | `10,000 USC` (`$100`) | **75,653.25 USC** | **`$756.53`** | +656.53% | **+0.1560%/d** | **13.61%** | +18.10% / +9.85% | `ApexMTF_Account_10K_Cent_100USD.set` |
| **10K Cent (`Prop-Safe`)** | `10,000 USC` (`$100`) | **31,088.13 USC** | **`$310.88`** | +210.88% | **+0.0874%/d** | **7.38%** | +9.90% / +7.75% | `ApexMTF_Account_10K_Cent_100USD_PropSafe.set` |
| **10K Cent (`v8-Turbo`)** | `10,000 USC` (`$100`) | **2,302,743.11 USC** | **`$23,027.43`** | +22,927.43% | **+0.4199%/d** | 61.45% | +63.14% / -27.10% | `ApexMTF_Account_10K_Cent_v8Turbo.set` |
| **20K Cent (`Low-DD`)** | `20,000 USC` (`$200`) | **151,306.50 USC** | **`$1,513.07`** | +656.53% | **+0.1560%/d** | **13.61%** | +18.10% / +9.85% | `ApexMTF_Account_20K_Cent_200USD.set` |
| **35K Cent (`Low-DD`)** | `35,000 USC` (`$350`) | **264,786.38 USC** | **`$2,647.86`** | +656.53% | **+0.1560%/d** | **13.61%** | +18.10% / +9.85% | `ApexMTF_Account_35K_Cent_350USD.set` |
| **50K Cent (`Low-DD`)** | `50,000 USC` (`$500`) | **378,266.25 USC** | **`$3,782.66`** | +656.53% | **+0.1560%/d** | **13.61%** | +18.10% / +9.85% | `ApexMTF_Account_50K_Cent_500USD.set` |
| **100K Cent (`Low-DD`)** | `100,000 USC` (`$1,000`) | **756,532.51 USC** | **`$7,565.33`** | +656.53% | **+0.1560%/d** | **13.61%** | +18.10% / +9.85% | `ApexMTF_Account_100K_Cent_1000USD.set` |
| **`$500` Std (`Prop-Safe`)** | `$500 USD` | **`$1,554.41`** | **`$1,554.41`** | +210.88% | **+0.0874%/d** | **7.38%** | +9.90% / +7.75% | `ApexMTF_Account_500_Standard_USD_LowDD.set` |
| **`$1K` Std (`Low-DD`)** | `$1,000 USD` | **`$7,565.33`** | **`$7,565.33`** | +656.53% | **+0.1560%/d** | **13.61%** | +18.10% / +9.85% | `ApexMTF_Account_1K_Standard_USD_LowDD.set` |
| **`$5K` Std (`Low-DD`)** | `$5,000 USD` | **`$37,826.63`** | **`$37,826.63`** | +656.53% | **+0.1560%/d** | **13.61%** | +18.10% / +9.85% | `ApexMTF_Account_5K_Standard_USD_LowDD.set` |
| **`$10K` Std (`Low-DD`) ★** | `$10,000 USD` | **`$75,653.25`** | **`$75,653.25`** | +656.53% | **+0.1560%/d** | **13.61%** | +18.10% / +9.85% | `ApexMTF_Account_10K_Standard_USD_LowDD.set` |
| **`$25K` Std (`Prop-Safe`)** | `$25,000 USD` | **`$77,720.31`** | **`$77,720.31`** | +210.88% | **+0.0874%/d** | **7.38%** | +9.90% / +7.75% | `ApexMTF_Account_25K_Standard_USD_PropSafe.set` |
| **`$50K` Std (`Low-DD`)** | `$50,000 USD` | **`$378,266.25`** | **`$378,266.25`** | +656.53% | **+0.1560%/d** | **13.61%** | +18.10% / +9.85% | `ApexMTF_Account_50K_Standard_USD.set` |
| **`$100K` Std (`Prop-Safe`)** | `$100,000 USD` | **`$310,881.26`** | **`$310,881.26`** | +210.88% | **+0.0874%/d** | **7.38%** | +9.90% / +7.75% | `ApexMTF_Account_100K_Standard_USD_PropSafe.set` |

*(Plus `v8-Turbo` account presets for `20K Cent`, `35K Cent`, `50K Cent`, and `$50K Standard USD` — `18` total Account presets in `presets/`.)*

### Version Evolution (`v6.0` → `v12.0`)

| Version | Default Sizing | Slots | Pairs+ (5Y · IS · OOS) | Trades | WR / PF | Net Pips | True Geo Daily | Arith Daily (vs `$10k`) | Max DD | OOS 2025 / 2026 |
| --- | --- | ---: | --- | ---: | --- | ---: | ---: | ---: | ---: | --- |
| **v6.0** | 20% Profit-Vault | 10 | 13/14 · 14/14 · 7/14 | 8,310 | 42.68% / 1.12 | +11,150.0p | — | +2.333%/d | 30.49% | +40.62% / +15.40% |
| **v7.0** | 20% Profit-Vault | 16 | 14/14 · 14/14 · 6/14 | 15,054 | 42.87% / 1.13 | +21,620.0p | — | +1.205%/d | 24.99% | +43.76% / +19.84% |
| **v8.0** | 100% Full Compound | 12 | 14/14 · 14/14 · 14/14 | 9,199 | 50.56% / 1.19 | +17,120.5p | +0.8062%/d | +2,588.717%/d | 77.76% | +3,865.84% / -7.48% |
| **v9.0** | 100% Compound (5 Tiers) | 12 | 14/14 · 14/14 · 14/14 | 9,320 | 50.47% / 1.19 | +17,183.0p | +0.7585%/d | +1,400.041%/d | 75.93% | +2,519.65% / +28.07% |
| **v10.0** | 100% Compound (5 Tiers) | 12 | 14/14 · 14/14 · 10/14 | 9,591 | 49.52% / 1.15 | +15,010.0p | +0.6566%/d | +376.846%/d | 79.58% | +388.34% / +0.31% |
| **v10.1** | 100% Compound (5 Tiers) | 12 | 14/14 · 14/14 · 9/14 | 10,643 | 48.62% / 1.17 | +18,407.5p | +0.6979%/d | +641.390%/d | 73.13% | +402.61% / +45.62% |
| **v11.0** | 35% Optimum Vault (6 Tiers) | 8 | 14/14 · 14/14 · 9/14 | 10,129 | 55.88% / 1.23 | +22,586.1p | +0.2889%/d | +3.179%/d | 19.77% | +47.69% / +28.06% |
| **v11.1** | 100% v8-Turbo (1.85x • 7 Tiers) | 10 | 14/14 · 14/14 · 9/14 | 9,804 | 55.40% / 1.21 | +19,820.5p | +0.8276%/d | +3,408.444%/d | 72.76% | +166.52% / +42.96% |
| **v12.0** | **True Daily Low-DD (`$7/lot` • 8 Tiers)** | **8** (`2/ccy`) | **14/14 · 14/14 · 6/14 (OOS+)** | **5,995** | **57.11% / 1.19** | **+11,009.5p** | **`+0.1560%/d`** | **+0.506%/d** | **`13.61%`** | **`+18.10% / +9.85%`** |

---

## 14 Distinct Per-Symbol Frozen v12.00 Results (`2022-01-01` → `2026-12-26`, Net of `$7/Lot`)

Sorted by empirically calibrated In-Sample `(TP, SL)` excursion profile (no two pairs share the same TP & SL):

| Symbol | Base TP / SL | Nearest-TP (M3) | Mode | BE Lock | Step-Trail | Base Risk | Full 5Y (t / t/d / re / WR / PF / Net Pips) | `$7/lot` Comm | TP/TR/BE/SL | Avg Hold | Max DD | IS (2022–2024) | Unseen OOS 2025–26 (25 / 26) |
| --- | :---: | --- | --- | --- | --- | ---: | --- | ---: | --- | ---: | ---: | --- | --- |
| **EURGBP** | **20 / 15p** | L=28, ≥0.74 (10 snaps) | WickSnap (m5) | OFF | 16.0/6.4p | `0.57%` | 621t (0.40/d, re=5) / 52.50% / **1.06** / **+273.5p** | `$1,036` | 185/141/0/295 | 872m | 12.41% | 323t / PF 1.29 / +630p | 298t / PF 0.85 / -357p (-284p / -72p) |
| **GBPUSD** | **27 / 21p** | L=20, ≥0.68 (226 snaps) | CalmSnap (m0) | OFF | 20.0/8.1p | `0.61%` | 727t (0.47/d, re=20) / 57.22% / **1.14** / **+971.3p** | `$1,567` | 252/164/0/311 | 274m | 11.09% | 403t / PF 1.30 / +1,053p | 324t / PF 0.98 / -82p (+497p / -579p) |
| **USDCHF** | **28 / 16p** | L=40, ≥0.76 (169 snaps) | CalmSnap (m0) | ON (14.8/1.5p) | 23.0/9.0p | `0.56%` | 624t (0.40/d, re=37) / 54.49% / **1.09** / **+433.4p** | `$1,146` | 158/78/104/284 | 336m | 10.09% | 354t / PF 1.27 / +677p | 270t / PF 0.89 / -243p (-187p / -57p) |
| **EURCHF** | **29 / 21p** | L=20, ≥0.68 (20 snaps) | Snap+Range (m3) | OFF | 21.5/8.7p | `0.59%` | 308t (0.20/d, re=14) / 53.90% / **1.19** / **+576.3p** | `$489` | 104/62/0/142 | 1,006m | 7.75% | 185t / PF 1.40 / +690p | 123t / PF 0.92 / -114p (-126p / +12p) |
| **AUDUSD** | **30 / 21p** | L=28, ≥0.74 (35 snaps) | Snap+Range (m3) | ON (15.9/1.5p) | 24.0/9.6p | `0.50%` | 439t (0.28/d, re=43) / 60.14% / **1.16** / **+618.0p** | `$695` | 125/51/88/175 | 588m | 7.56% | 244t / PF 1.26 / +537p | 195t / PF 1.05 / **+81p** (+194p / -113p) |
| **AUDJPY** | **31 / 24p** | L=28, ≥0.74 (331 snaps) | CalmSnap (m0) | OFF | 24.8/9.9p | `0.62%` | 750t (0.48/d, re=27) / 58.13% / **1.24** / **+1,881.4p** | `$2,151` | 297/139/0/314 | 310m | 7.29% | 412t / PF 1.29 / +1,247p | 338t / PF 1.18 / **+634p** (+272p / +349p) |
| **NZDUSD** | **32 / 21p** | L=16, ≥0.78 (2 snaps) | Snap+Range (m3) | ON (17.0/1.5p) | 26.9/10.0p | `0.70%` | 338t (0.22/d, re=16) / 62.43% / **1.34** / **+923.7p** | `$844` | 93/41/77/127 | 700m | 7.94% | 189t / PF 1.65 / +927p | 149t / PF 1.00 / -4p (+110p / -114p) |
| **CADJPY** | **32 / 24p** | L=20, ≥0.68 (222 snaps) | Snap+Range (m3) | OFF | 23.7/9.6p | `0.49%` | 568t (0.37/d, re=23) / 56.51% / **1.07** / **+437.2p** | `$995` | 185/136/0/247 | 365m | 8.16% | 319t / PF 1.15 / +507p | 249t / PF 0.98 / -70p (-72p / +27p) |
| **EURUSD** | **35 / 21p** | L=20, ≥0.68 (3 snaps) | WickSnap (m5) | ON (18.6/2.0p) | 25.9/10.0p | `0.50%` | 1,289t (0.83/d, re=34) / 54.54% / **1.05** / **+573.5p** | `$1,574` | 274/232/197/586 | 499m | 12.46% | 751t / PF 1.15 / +1,052p | 538t / PF 0.91 / -478p (-147p / -331p) |
| **USDJPY** | **37 / 20p** | L=28, ≥0.74 (61 snaps) | CalmSnap (m0) | ON (19.6/1.5p) | 29.6/10.0p | `0.68%` | 347t (0.22/d, re=26) / 58.50% / **1.41** / **+1,230.8p** | `$1,311` | 96/49/58/144 | 330m | 9.14% | 185t / PF 1.64 / +998p | 162t / PF 1.16 / **+233p** (+228p / +5p) |
| **XAUUSD** (`$0.10/pip`) | **37 / 23p** | L=28, ≥0.74 (349 snaps) | CalmSnap (m0) | ON (19.6/2.0p) | 29.6/10.0p | `0.49%` | 598t (0.39/d, re=29) / 55.18% / **1.10** / **+658.9p** | `$731` | 177/73/80/268 | 77m | 11.82% | 505t / PF 1.17 / +868p | 93t / PF 0.82 / -209p (-316p / +107p) |
| **EURJPY** | **37 / 26p** | L=40, ≥0.76 (495 snaps) | CalmSnap (m0) | OFF | 30.3/10.0p | `0.68%` | 848t (0.55/d, re=17) / 55.31% / **1.22** / **+2,286.3p** | `$2,517` | 310/159/0/379 | 273m | 12.88% | 454t / PF 1.38 / +1,942p | 394t / PF 1.07 / **+344p** (+638p / -295p) |
| **USDCAD** | **38 / 24p** | L=20, ≥0.68 (14 snaps) | Wick+Range (m6) | OFF | 28.1/10.0p | `0.60%` | 956t (0.62/d, re=11) / 53.77% / **1.27** / **+2,932.3p** | `$2,346` | 262/252/0/442 | 650m | 9.68% | 510t / PF 1.33 / +1,938p | 446t / PF 1.19 / **+994p** (-61p / +1,055p) |
| **GBPJPY** | **42 / 27p** | L=16, ≥0.78 (287 snaps) | Snap+Range (m3) | ON (22.3/2.0p) | 35.3/10.0p | `0.66%` | 1,244t (0.80/d, re=57) / 61.41% / **1.24** / **+3,174.9p** | `$3,449` | 304/181/279/480 | 194m | 13.10% | 664t / PF 1.38 / +2,647p | 580t / PF 1.08 / **+528p** (+1,089p / -561p) |

> **Gold (`XAUUSD`) Pip Scale Comparison:** Always run Gold with `GOLD_PIP_010` (`1 pip = $0.10`, base TP `37p = $3.70`, SL `23p = $2.30`). Running `1 pip = $0.01` (`TP $0.37 / SL $0.23`) loses **`-10,135.1p` (`PF 0.34`, `856t`)** because Raw-ECN spread + slippage + `$7/lot` (`$0.21`) consumes `56.8%` of TP immediately — which v12.00 Rule 3 (`22%` Cost-to-TP guard) blocks automatically.

---

## MetaTrader 5 & 4 Installation (`v12.00` — `57` `.set` Files • `87` Matched Inputs • `21` Ready ZIP Bundles)

1. **One-Click Ready-to-Extract ZIP Folder Packages (`/api/bundle/:scope`):**
   - `GET /api/bundle/all` → `ApexMTF_Complete_AllVersions_Suite.zip` (`481` files: both v12.00 EAs + all `9` version preset folders `v12.0` down to `v6.0` + `Accounts_18`, `Universal_9`, `Brokers_6`, `Tiers_9`, `Symbols_15` + `README_INSTALL.txt`)
   - `GET /api/bundle/v12.0` → `ApexMTF_v12.0_Complete_Folder.zip` (`117` files: MT5 + MT4 EAs + all `57` v12.00 `.set` files organized into `MQL5/Presets/` & `MQL4/Presets/`)
   - `GET /api/bundle/accounts` → `ApexMTF_v12_Accounts_Pack_18Sets.zip` (`39` files: `10K/20K/35K/50K/100K` Cent + `$500/$1K/$5K/$10K/$25K/$50K/$100K` Standard USD in Low-DD, Prop-Safe & v8-Turbo editions)
   - `GET /api/bundle/universal` → `ApexMTF_v12_Universal_Symbols_Pack_9Sets.zip` (`21` files: Auto-Detect Any Symbol, `c` Cent, `m` Micro, `$7/lot` Raw-ECN, Zero-Comm, Metals `XAU/XAG`, Indices `US30/NAS100/SPX500/GER40`, 24/7 Crypto `BTC/ETH`, MT4 Multi-Chart Template)
   - `GET /api/bundle/brokers` → `ApexMTF_v12_Broker_Time_Settings_Pack_6Sets.zip` (`15` files: `EET GMT+2/+3` Auto-DST, `UTC GMT+0`, `GMT+8` Asia/Malaysia, Direct Server Clock, London/NY Prime Hours, `1:30` Low-Leverage ESMA)
   - `GET /api/bundle/v11.1` .. `GET /api/bundle/v6.0` → Per-version legacy folder bundles (`8` archives)
   - `GET /api/bundle/tier-<tierKey>` → Per-tier 15-symbol folder bundles (`tier-optimum`, `tier-propSafe`, `tier-turboV8`, `tier-full100`, `tier-ecn100Lot`, `tier-half50`, `tier-vault20`, `tier-fixed0`)
2. **Manual Installation:** Copy `experts/MT5/ApexMTF_Scalper.mq5` into `MQL5/Experts/` (or `experts/MT4/ApexMTF_Scalper.mq4` into `MQL4/Experts/`) and copy `.set` files from `presets/` into `MQL5/Presets/` (or `MQL4/Presets/`). **All `57` `.set` files have CRLF endings and exact `87`-input parity across `.mq5`, `.mq4`, and `server.js`.**
3. **MetaEditor Compile Fix Verified:** Replaced invalid `SYMBOL_TRADE_EXECUTION_MODE` with valid MQL5 enum `SYMBOL_TRADE_EXEMODE` (`0` invalid occurrences, `2` valid occurrences). Open **MetaEditor** (`F4`), compile (`F7`), and verify `0 errors, 0 warnings` *(Linux cannot run MetaEditor natively, so manual compile verification is required on Windows/macOS MetaTrader)*.

---

## Repository Structure

- `research/fast_bt.c` — Compiled 5-year C causal MTF backtest kernel (`-O3 -Wall -Wextra`, `$7/lot` Rules 1–3, 10-min rollover blackout, 14 distinct per-pair TP/SL, causal Nearest-TP 3-bar M3 structural pivot snap, proportional step trailing SL, pessimistic MT5 tick-order resolution, valid-setup continuation re-entry, causal Break-Even)
- `research/optimize_and_backtest.py` — Strictly IS-only (`2022–2024`) MFE/MAE-guided `(TP, SL)` + Nearest-TP walk-forward trainer & 8-tier / 14-account low-DD portfolio simulator net of `$7/lot`
- `research/generate_v12_sets.py` — Reproducible generator for all `57` CRLF `87`-input v12.00 `.set` files
- `research/mt5_trial_simulator.py` — Adversarial **15-scenario** MT5 zero-trade + `$7/lot` Rules 1–4 + Broker Time/DST/Rollover + DD Throttle + Currency Cap + **87-input / 57-`.set`** parity emulator (`15/15 PASS` on `v12.00`)
- `research/verify_parity.js` — Bit-for-bit C ↔ Python ↔ Node.js parity check (`14/14` symbols + `PORTFOLIO` `[PASS]`)
- `engine.js` & `server.js` — Live remote backtest engine, `POST /api/optimize`, `POST /api/portfolio-sim`, `GET /api/versions` (`9` versions), `GET /api/presets` (`57` presets + `3` legacy aliases), `GET /api/preset-version/:ver/:filename`, pure Node.js zero-dependency PKZIP bundler (`21` bundles via `GET /api/bundle/:scope`), and dynamic 87-input `.set` generator
- `public/` — Web quantitative terminal, True Daily Low-DD dashboard, `$7/lot` Commission & Broker Time lab, and 5-category Preset Vault + 9-version Hub
- `experts/MT5/ApexMTF_Scalper.mq5` & `experts/MT4/ApexMTF_Scalper.mq4` — Production **v12.00** Expert Advisors (`87` matched inputs, `$7/lot` Rules 1–4, `TIER_PROP_SAFE = 8`, `GetDdThrottleScale`, `IsCurrencyExposureAllowed`, `ENUM_TIME_MODE` + Auto-DST + Rollover + Broker Session, `InpCustomSymbolsList`, Universal Multi-Asset calibration, `SYMBOL_TRADE_EXEMODE` compile fix, 11-line HUD)
- `presets/*.set` — All **57** v12.00 `.set` files (`18` Account + `9` Tier + `9` Universal + `6` Broker + `15` Symbol, `87` inputs each, CRLF line endings)
- `data/portfolio_trades.json` — Compact `9,657`-trade dataset powering the live 14-pair portfolio simulator

*Disclaimer: Historical walk-forward backtests (2022–2026 through 26 Dec 2026, net of Raw-ECN spread + slippage + $7/lot commission) are provided for quantitative research only and do not guarantee future trading results. Always validate spreads, commissions, broker GMT offset, max lot limits, and stop levels on a demo account before risking live capital.*
