#!/usr/bin/env python3
"""Generate all 57 v12.00 CRLF MetaTrader (.set) preset files in presets/ directly from data/benchmark_report.json.

All 57 files strictly contain the exact 87 matched v12.00 inputs across MT5, MT4, and server.js:
  - 18 Starting-Account Sets (10K-100K Cent + $500-$100K Standard USD • Low-DD, Prop-Safe & v8-Turbo)
  - 9 Master Risk-Tier Sets (Tier 0 Portfolio Master + Tiers 1-8 including Tier 8 Prop-Safe Ultra-Low DD)
  - 9 Universal Symbol & Multi-Asset Sets (Any Broker Suffix, Cent c, Micro m, Raw-ECN $7/lot, ZeroComm, Metals, Indices, Crypto 24/7, MT4 Template)
  - 6 Broker-Time & Broker-Profile Sets (Auto-GMT EET+2/DST, UTC/GMT0, GMT+8 Asia/MYT, Direct Server Clock, London/NY Prime, 1:30 ESMA)
  - 15 Per-Symbol v12.00 Frozen Sets (13 FX + XAUUSD_010pip + XAUUSD_001pip, Universal Symbol Mode enabled)
"""
import json
import os

ROOT = "/home/antigravity"
REPORT_PATH = os.path.join(ROOT, "data", "benchmark_report.json")
PRESETS_DIR = os.path.join(ROOT, "presets")


def bstr(val) -> str:
    return "true" if bool(val) else "false"


def format_set(comment0: str, comment1: str, cfg: dict) -> str:
    """Emit all 87 matched v12.00 inputs with Windows CRLF line endings for MT5 & MT4."""
    lines = [
        f"; {comment0}",
        f"; {comment1}",
        f"InpAutoSymbolPreset={bstr(cfg.get('autoSymbolPreset', True))}",
        f"InpUsePresetTpSl={bstr(cfg.get('usePresetTpSl', True))}",
        f"InpUsePresetRisk={bstr(cfg.get('usePresetRisk', True))}",
        f"InpRiskTier={int(cfg.get('riskTier', 6))}",
        f"InpGoldPipMode={int(cfg.get('goldPipMode', 0))}",
        f"InpTakeProfitPips={float(cfg.get('tpPips', 30.0)):.1f}",
        f"InpStopLossPips={float(cfg.get('slPips', 20.0)):.1f}",
        f"InpUseNearestTP={bstr(cfg.get('useNearestTp', True))}",
        f"InpNearestTPLookbackM3={int(cfg.get('nearestTpLookbackM3', 24))}",
        f"InpNearestTPBufferPips={float(cfg.get('nearestTpBufferPips', 1.0)):.1f}",
        f"InpNearestTPMinRatio={float(cfg.get('nearestTpMinRatio', 0.74)):.2f}",
        f"InpRiskPercent={float(cfg.get('riskPct', 0.80)):.2f}",
        f"InpRiskMultiplier={float(cfg.get('riskMultiplier', 1.00)):.2f}",
        f"InpFixedLots={float(cfg.get('fixedLots', 0.00)):.2f}",
        f"InpBaseCapital={float(cfg.get('baseCapital', 0.0)):.1f}",
        f"InpProfitReinvestPct={float(cfg.get('reinvestPct', 35.0)):.1f}",
        f"InpMaxRiskDollars={float(cfg.get('maxRiskDollars', 0.0)):.1f}",
        f"InpMaxFloatingDdPct={float(cfg.get('maxFloatingDdPct', 0.0)):.1f}",
        f"InpDailyProfitTargetPct={float(cfg.get('dailyProfitTargetPct', 0.0)):.2f}",
        f"InpMaxAccountOpenTrades={int(cfg.get('maxAccountSlots', 8))}",
        f"InpMaxConcurrentTrades={int(cfg.get('maxPositions', 2))}",
        f"InpMinSlotSpacingBarsM1={int(cfg.get('minEntrySpacingBars', 4))}",
        f"InpMinSlotDistancePips={float(cfg.get('minSlotDistPips', 3.0)):.1f}",
        f"InpEvaluateEveryM1Bar={bstr(cfg.get('evalEveryM1', True))}",
        f"InpMaxSpreadPips={float(cfg.get('maxSpreadPips', 0.0)):.1f}",
        f"InpMaxDailyLossPct={float(cfg.get('maxDailyLossPct', 3.0)):.1f}",
        f"InpUseBreakEven={bstr(cfg.get('useBreakEven', False))}",
        f"InpBETriggerPips={float(cfg.get('beTriggerPips', 18.0)):.1f}",
        f"InpBELockPips={float(cfg.get('beLockPips', 1.5)):.1f}",
        f"InpUseTrailingStop={bstr(cfg.get('useTrailing', True))}",
        f"InpTrailStartPips={float(cfg.get('trailStartPips', 25.0)):.1f}",
        f"InpTrailDistancePips={float(cfg.get('trailDistPips', 10.0)):.1f}",
        f"InpTrailStepPips={float(cfg.get('trailStepPips', 10.0)):.1f}",
        f"InpTrailExtendTP={bstr(cfg.get('trailExtendTp', False))}",
        f"InpUseValidSetupReEntry={bstr(cfg.get('useReEntry', True))}",
        f"InpReEntryWindowBarsM1={int(cfg.get('reEntryWindowBars', 90))}",
        f"InpSlippagePoints={int(cfg.get('slippagePoints', 20))}",
        f"InpMagicNumber={int(cfg.get('magicNumber', 20261224))}",
        f"InpShowHUD={bstr(cfg.get('showHud', True))}",
        f"InpEntryMode={int(cfg.get('entryMode', 0))}",
        f"InpSessionStartUTC={int(cfg.get('sessionStartUtc', 0))}",
        f"InpSessionEndUTC={int(cfg.get('sessionEndUtc', 24))}",
        f"InpCooldownBarsM1={int(cfg.get('cooldownBars', 0))}",
        f"InpM30_EmaFast={int(cfg.get('emaFastM30', 50))}",
        f"InpM30_EmaSlow={int(cfg.get('emaSlowM30', 200))}",
        f"InpM30_MinSlopePips={float(cfg.get('minSlopeM30Pips', 0.0)):.2f}",
        f"InpM15_EmaFast={int(cfg.get('emaFastM15', 20))}",
        f"InpM15_EmaSlow={int(cfg.get('emaSlowM15', 80))}",
        f"InpM15_TrendTolATR={float(cfg.get('m15TrendTolAtr', 0.0)):.2f}",
        f"InpM15_MinER={float(cfg.get('minErM15', 0.28)):.2f}",
        f"InpM15_MaxER={float(cfg.get('maxErM15', 0.42)):.2f}",
        f"InpM3_EmaFast={int(cfg.get('emaFastM3', 9))}",
        f"InpM3_EmaSlow={int(cfg.get('emaSlowM3', 21))}",
        f"InpM3_MinAtrPips={float(cfg.get('minAtrM3Pips', 0.40)):.2f}",
        f"InpM3_MaxAtrPips={float(cfg.get('maxAtrM3Pips', 4.50)):.2f}",
        f"InpM3_MaxAtrBps={float(cfg.get('maxAtrM3Bps', 0.00)):.2f}",
        f"InpM3_StretchAtrM15={float(cfg.get('stretchAtrM15', 1.40)):.2f}",
        f"InpM3_MaxStretchAtrM15={float(cfg.get('maxStretchAtrM15', 3.20)):.2f}",
        f"InpM3_OversoldRsi={float(cfg.get('oversoldRsiM3', 36.0)):.1f}",
        f"InpM3_DonchianBars={int(cfg.get('donchianBarsM3', 20))}",
        f"InpM3_MaxBoxAtrM15={float(cfg.get('maxBoxAtrM15', 3.50)):.2f}",
        f"InpRange_MaxER={float(cfg.get('rangeMaxErM15', 0.24)):.2f}",
        f"InpRange_StretchAtrM15={float(cfg.get('rangeStretchAtrM15', 1.60)):.2f}",
        f"InpRange_TrendGuard={bstr(cfg.get('rangeTrendGuard', True))}",
        f"InpM1_EmaFast={int(cfg.get('emaFastM1', 9))}",
        f"InpM1_MinBodyRatio={float(cfg.get('minBodyRatioM1', 0.00)):.2f}",
        f"InpM1_MaxRangePips={float(cfg.get('maxM1RangePips', 16.0)):.1f}",
        f"InpM1_RequireMicroBreak={bstr(cfg.get('requireM1MicroBreak', False))}",
        f"InpPresetTargetSymbol={str(cfg.get('presetTargetSymbol', 'UNIVERSAL'))}",
        f"InpPortfolioAll14Pairs={bstr(cfg.get('portfolioAll14Pairs', False))}",
        f"InpBrokerExecutionSelfTest=false",
        # --- v12.00: $7/Lot ECN Commission Rules + Low-DD Portfolio Guards (5) ---
        f"InpCommissionPerLot={float(cfg.get('commissionPerLot', 7.0)):.2f}",
        f"InpCommissionAwareBE={bstr(cfg.get('commAwareBe', True))}",
        f"InpMaxCostPctOfTP={float(cfg.get('maxCostPctOfTp', 22.0)):.1f}",
        f"InpUseDdThrottle={bstr(cfg.get('useDdThrottle', True))}",
        f"InpMaxPerCurrencySlots={int(cfg.get('maxPerCurrencySlots', 3))}",
        # --- v12.00: Broker Time, Auto-DST, Rollover Blackout & Auto-Broker Settings (7) ---
        f"InpTimeMode={int(cfg.get('timeMode', 0))}",
        f"InpBrokerGMTOffsetHours={int(cfg.get('brokerGmtOffsetHours', 2))}",
        f"InpBrokerAutoDST={bstr(cfg.get('brokerAutoDst', True))}",
        f"InpAvoidRolloverWindow={bstr(cfg.get('avoidRollover', True))}",
        f"InpRolloverStartMinute={int(cfg.get('rolloverStartMin', 1435))}",
        f"InpRolloverEndMinute={int(cfg.get('rolloverEndMin', 5))}",
        f"InpAutoAdaptBrokerSettings={bstr(cfg.get('autoAdaptBrokerSettings', True))}",
        # --- v12.00: Universal Symbol Compatibility & Multi-Asset Resolver (4) ---
        f"InpUniversalSymbolMode={bstr(cfg.get('universalSymbolMode', True))}",
        f"InpBrokerSymbolPrefix={str(cfg.get('brokerSymbolPrefix', ''))}",
        f"InpBrokerSymbolSuffix={str(cfg.get('brokerSymbolSuffix', ''))}",
        f"InpCustomSymbolsList={str(cfg.get('customSymbolsList', ''))}",
    ]
    return "\r\n".join(lines) + "\r\n"


def write_set(filename: str, comment0: str, comment1: str, cfg: dict):
    os.makedirs(PRESETS_DIR, exist_ok=True)
    path = os.path.join(PRESETS_DIR, filename)
    text = format_set(comment0, comment1, cfg)
    with open(path, "wb") as f:
        f.write(text.encode("utf-8"))
    return filename


def main():
    with open(REPORT_PATH, "r", encoding="utf-8") as f:
        rep = json.load(f)

    # Clean old presets to eliminate stale legacy files, then write all 57 v12.00 presets
    if os.path.isdir(PRESETS_DIR):
        for fn in os.listdir(PRESETS_DIR):
            if fn.endswith(".set"):
                os.remove(os.path.join(PRESETS_DIR, fn))

    pf = rep["portfolio"]
    tiers = pf["tiers"]
    opt = tiers["optimum"]
    prop = tiers["propSafe"]
    turbo = tiers["turboV8"]
    full100 = tiers["full100"]
    ecn = tiers["ecn100Lot"]
    half50 = tiers["half50"]
    vault20 = tiers["vault20"]
    fixed0 = tiers["fixed0"]

    def_slots = int(pf.get("maxAccountSlots", 8))
    def_ccy = int(pf.get("maxPerCurrencySlots", 3))
    def_reinv = float(pf.get("reinvestPct", 35.0))
    def_dl = float(pf.get("maxDailyLossPct", 3.0))
    eu = dict(rep["symbols"]["EURUSD"]["preset"])

    written = []

    def base_master(**overrides):
        d = dict(eu)
        d.update({
            "autoSymbolPreset": True,
            "usePresetTpSl": True,
            "usePresetRisk": True,
            "riskTier": 6,
            "reinvestPct": def_reinv,
            "maxRiskDollars": 0.0,
            "riskMultiplier": 1.00,
            "baseCapital": 0.0,
            "maxAccountSlots": def_slots,
            "maxPerCurrencySlots": def_ccy,
            "maxDailyLossPct": def_dl,
            "useDdThrottle": True,
            "commissionPerLot": 7.0,
            "commAwareBe": True,
            "maxCostPctOfTp": 22.0,
            "timeMode": 0,
            "brokerGmtOffsetHours": 2,
            "brokerAutoDst": True,
            "avoidRollover": True,
            "rolloverStartMin": 1435,
            "rolloverEndMin": 5,
            "autoAdaptBrokerSettings": True,
            "universalSymbolMode": True,
            "brokerSymbolPrefix": "",
            "brokerSymbolSuffix": "",
            "customSymbolsList": "",
            "presetTargetSymbol": "UNIVERSAL",
            "portfolioAll14Pairs": False,
        })
        d.update(overrides)
        return d

    # 1. Starting-Account Sets (18 files: Cent 10K-100K + Standard $500-$100K, Low-DD / Prop-Safe / v8-Turbo)
    acct_defs = [
        ("ApexMTF_Account_10K_Cent_100USD.set", 10000.0, 6, def_reinv, 1.00, 0.0, def_slots, def_ccy, def_dl, True,
         f"Apex MTF Scalper v12.00 — 10K Cent Account ($100 USD Start • True Daily Low-DD Vault • $7/lot ECN)",
         f"5Y Net of $7/lot: GeoDaily {opt['geoDailyReturnPct']:+.4f}%/d | Arith {opt['avgDailyProfitPct']:+.2f}%/d | MaxDD {opt['maxDdPct']:.2f}% | GreenDays {opt['profitableActiveDaysPct']:.1f}% | Calmar {opt['calmarRatio']:.2f}"),
        ("ApexMTF_Account_10K_Cent_100USD_PropSafe.set", 10000.0, 8, 50.0, 0.55, 0.0, 6, 2, 2.5, True,
         f"Apex MTF Scalper v12.00 — 10K Cent Account ($100 USD Start • Tier 8 Prop-Safe Ultra-Low DD • $7/lot ECN)",
         f"5Y Net of $7/lot: GeoDaily {prop['geoDailyReturnPct']:+.4f}%/d | MaxDD {prop['maxDdPct']:.2f}% | WorstDay {prop['worstDayPct']:+.2f}% | GreenMonths {prop['profitableMonthsPct']:.1f}%"),
        ("ApexMTF_Account_10K_Cent_v8Turbo.set", 10000.0, 7, 100.0, 1.85, 0.0, 10, 4, 5.5, False,
         f"Apex MTF Scalper v12.00 — 10K Cent Account ($100 USD Start • Tier 7 v8-Turbo Max Compound • $7/lot ECN)",
         f"5Y Net of $7/lot: Arith {turbo['avgDailyProfitPct']:+.2f}%/d | GeoDaily {turbo['geoDailyReturnPct']:+.4f}%/d | MaxDD {turbo['maxDdPct']:.2f}% | OOS26 {turbo['oos2026']['returnPct']:+.1f}%"),
        ("ApexMTF_Account_20K_Cent_200USD.set", 20000.0, 6, def_reinv, 1.00, 0.0, def_slots, def_ccy, def_dl, True,
         f"Apex MTF Scalper v12.00 — 20K Cent Account ($200 USD Start • True Daily Low-DD Vault • $7/lot ECN)",
         f"5Y Net of $7/lot: GeoDaily {opt['geoDailyReturnPct']:+.4f}%/d | MaxDD {opt['maxDdPct']:.2f}% | GreenDays {opt['profitableActiveDaysPct']:.1f}% | Universal Cent Auto-Resolve"),
        ("ApexMTF_Account_20K_Cent_v8Turbo.set", 20000.0, 7, 100.0, 1.85, 0.0, 10, 4, 5.5, False,
         f"Apex MTF Scalper v12.00 — 20K Cent Account ($200 USD Start • Tier 7 v8-Turbo Max Compound • $7/lot ECN)",
         f"5Y Net of $7/lot: Arith {turbo['avgDailyProfitPct']:+.2f}%/d | GeoDaily {turbo['geoDailyReturnPct']:+.4f}%/d | MaxDD {turbo['maxDdPct']:.2f}%"),
        ("ApexMTF_Account_35K_Cent_350USD.set", 35000.0, 6, def_reinv, 1.00, 0.0, def_slots, def_ccy, def_dl, True,
         f"Apex MTF Scalper v12.00 — 35K Cent Account ($350 USD Start • True Daily Low-DD Vault • $7/lot ECN)",
         f"5Y Net of $7/lot: GeoDaily {opt['geoDailyReturnPct']:+.4f}%/d | MaxDD {opt['maxDdPct']:.2f}% | GreenDays {opt['profitableActiveDaysPct']:.1f}% | Universal Cent Auto-Resolve"),
        ("ApexMTF_Account_35K_Cent_v8Turbo.set", 35000.0, 7, 100.0, 1.85, 0.0, 10, 4, 5.5, False,
         f"Apex MTF Scalper v12.00 — 35K Cent Account ($350 USD Start • Tier 7 v8-Turbo Max Compound • $7/lot ECN)",
         f"5Y Net of $7/lot: Arith {turbo['avgDailyProfitPct']:+.2f}%/d | GeoDaily {turbo['geoDailyReturnPct']:+.4f}%/d | MaxDD {turbo['maxDdPct']:.2f}%"),
        ("ApexMTF_Account_50K_Cent_500USD.set", 50000.0, 6, def_reinv, 1.00, 0.0, def_slots, def_ccy, def_dl, True,
         f"Apex MTF Scalper v12.00 — 50K Cent Account ($500 USD Start • True Daily Low-DD Vault • $7/lot ECN)",
         f"5Y Net of $7/lot: GeoDaily {opt['geoDailyReturnPct']:+.4f}%/d | MaxDD {opt['maxDdPct']:.2f}% | GreenDays {opt['profitableActiveDaysPct']:.1f}% | Universal Cent Auto-Resolve"),
        ("ApexMTF_Account_50K_Cent_v8Turbo.set", 50000.0, 7, 100.0, 1.85, 0.0, 10, 4, 5.5, False,
         f"Apex MTF Scalper v12.00 — 50K Cent Account ($500 USD Start • Tier 7 v8-Turbo Max Compound • $7/lot ECN)",
         f"5Y Net of $7/lot: Arith {turbo['avgDailyProfitPct']:+.2f}%/d | GeoDaily {turbo['geoDailyReturnPct']:+.4f}%/d | MaxDD {turbo['maxDdPct']:.2f}%"),
        ("ApexMTF_Account_100K_Cent_1000USD.set", 100000.0, 6, def_reinv, 1.00, 0.0, def_slots, def_ccy, def_dl, True,
         f"Apex MTF Scalper v12.00 — 100K Cent Account ($1,000 USD Start • True Daily Low-DD Vault • $7/lot ECN)",
         f"5Y Net of $7/lot: GeoDaily {opt['geoDailyReturnPct']:+.4f}%/d | MaxDD {opt['maxDdPct']:.2f}% | GreenMonths {opt['profitableMonthsPct']:.1f}%"),
        ("ApexMTF_Account_500_Standard_USD_LowDD.set", 500.0, 8, 50.0, 0.55, 0.0, 6, 2, 2.5, True,
         f"Apex MTF Scalper v12.00 — $500 Standard USD Account (Tier 8 Prop-Safe Low-DD + Min-Lot Guard • $7/lot ECN)",
         f"Small standard USD account: Prop-Safe 0.55x risk + automatic Min-Lot Risk Overshoot Guard + $7/lot commission sizing"),
        ("ApexMTF_Account_1K_Standard_USD_LowDD.set", 1000.0, 6, def_reinv, 1.00, 0.0, def_slots, def_ccy, def_dl, True,
         f"Apex MTF Scalper v12.00 — $1,000 Standard USD Account (True Daily Low-DD Vault • $7/lot ECN)",
         f"5Y Net of $7/lot: GeoDaily {opt['geoDailyReturnPct']:+.4f}%/d | MaxDD {opt['maxDdPct']:.2f}% | Currency Cap {def_ccy} + DD Throttle ON"),
        ("ApexMTF_Account_5K_Standard_USD_LowDD.set", 5000.0, 6, def_reinv, 1.00, 0.0, def_slots, def_ccy, def_dl, True,
         f"Apex MTF Scalper v12.00 — $5,000 Standard USD Account (True Daily Low-DD Vault • $7/lot ECN)",
         f"5Y Net of $7/lot: GeoDaily {opt['geoDailyReturnPct']:+.4f}%/d | MaxDD {opt['maxDdPct']:.2f}% | Currency Cap {def_ccy} + DD Throttle ON"),
        ("ApexMTF_Account_10K_Standard_USD_LowDD.set", 10000.0, 6, def_reinv, 1.00, 0.0, def_slots, def_ccy, def_dl, True,
         f"Apex MTF Scalper v12.00 — $10,000 Standard USD Account (True Daily Low-DD Flagship • $7/lot ECN)",
         f"5Y Net of $7/lot: $10k -> ${opt['finalBalance']:,.0f} | GeoDaily {opt['geoDailyReturnPct']:+.4f}%/d | MaxDD {opt['maxDdPct']:.2f}% | Calmar {opt['calmarRatio']:.2f}"),
        ("ApexMTF_Account_25K_Standard_USD_PropSafe.set", 25000.0, 8, 50.0, 0.55, 20000.0, 6, 2, 2.5, True,
         f"Apex MTF Scalper v12.00 — $25,000 Standard USD Prop-Firm Safe (<10% MaxDD • 2.5% Daily Cap • $7/lot ECN)",
         f"Prop-Firm Compliant: MaxDD {prop['maxDdPct']:.2f}% | WorstDay {prop['worstDayPct']:+.2f}% | GeoDaily {prop['geoDailyReturnPct']:+.4f}%/d | $20k ECN lot cap"),
        ("ApexMTF_Account_50K_Standard_USD.set", 50000.0, 0, def_reinv, 1.00, 20000.0, def_slots, def_ccy, def_dl, True,
         f"Apex MTF Scalper v12.00 — $50,000 Standard USD Account (True Daily Low-DD Vault • $20k ECN Cap • $7/lot)",
         f"5Y Net of $7/lot: MaxDD {opt['maxDdPct']:.2f}% | GeoDaily {opt['geoDailyReturnPct']:+.4f}%/d | Currency Cap {def_ccy} + DD Throttle ON"),
        ("ApexMTF_Account_50K_Standard_v8Turbo.set", 50000.0, 7, 100.0, 1.85, 0.0, 10, 4, 5.5, False,
         f"Apex MTF Scalper v12.00 — $50,000 Standard USD Account (Tier 7 v8-Turbo Max Compound • $7/lot ECN)",
         f"5Y Net of $7/lot: Arith {turbo['avgDailyProfitPct']:+.2f}%/d | GeoDaily {turbo['geoDailyReturnPct']:+.4f}%/d | MaxDD {turbo['maxDdPct']:.2f}%"),
        ("ApexMTF_Account_100K_Standard_USD_PropSafe.set", 100000.0, 8, 50.0, 0.55, 20000.0, 6, 2, 2.5, True,
         f"Apex MTF Scalper v12.00 — $100,000 Standard USD Prop-Firm Safe (<10% MaxDD • 2.5% Daily Cap • $7/lot ECN)",
         f"Institutional / $100K Prop-Firm: MaxDD {prop['maxDdPct']:.2f}% | WorstDay {prop['worstDayPct']:+.2f}% | Calmar {prop['calmarRatio']:.2f} | $20k ECN lot cap"),
    ]
    for fn, cap, tid, reinv, mult, maxr, sls, ccy, dl, thr, c0, c1 in acct_defs:
        written.append(write_set(fn, c0, c1, base_master(
            baseCapital=cap, riskTier=tid, reinvestPct=reinv, riskMultiplier=mult,
            maxRiskDollars=maxr, maxAccountSlots=sls, maxPerCurrencySlots=ccy,
            maxDailyLossPct=dl, useDdThrottle=thr, portfolioAll14Pairs=True,
        )))

    # 2. Master Risk Tier Sets (9 files: Tier 0..8)
    tier_defs = [
        ("ApexMTF_Tier0_All14Pairs_Portfolio_MT5.set", 6, def_reinv, 1.00, 0.0, def_slots, def_ccy, def_dl, True, True,
         f"Apex MTF Scalper v12.00 — Tier 0: MT5 Single-Chart All 14 Pairs Portfolio Master ($7/lot • Low-DD)",
         f"Attach to ONE M1 chart -> auto-resolves all 14 pairs on ANY broker | GeoDaily {opt['geoDailyReturnPct']:+.4f}%/d | MaxDD {opt['maxDdPct']:.2f}%"),
        ("ApexMTF_Tier1_FullCompound_100pct.set", 1, 100.0, 1.00, 0.0, def_slots, def_ccy, def_dl, True, False,
         f"Apex MTF Scalper v12.00 — Tier 1: Full Compound 100% + DD Throttle ($7/lot ECN)",
         f"5Y Net of $7/lot: $10k -> ${full100['finalBalance']:,.0f} | GeoDaily {full100['geoDailyReturnPct']:+.4f}%/d | MaxDD {full100['maxDdPct']:.2f}%"),
        ("ApexMTF_Tier2_ECN_100LotCap_20kRisk.set", 2, 100.0, 1.00, 20000.0, def_slots, def_ccy, def_dl, True, False,
         f"Apex MTF Scalper v12.00 — Tier 2: ECN 100-Lot Cap ($20,000 Max Risk/Slot • $7/lot ECN)",
         f"5Y Net of $7/lot: $10k -> ${ecn['finalBalance']:,.0f} | GeoDaily {ecn['geoDailyReturnPct']:+.4f}%/d | MaxDD {ecn['maxDdPct']:.2f}%"),
        ("ApexMTF_Tier3_HalfKelly_50pct.set", 3, 50.0, 1.00, 0.0, def_slots, def_ccy, def_dl, True, False,
         f"Apex MTF Scalper v12.00 — Tier 3: Half-Kelly 50% Reinvest ($7/lot ECN)",
         f"5Y Net of $7/lot: $10k -> ${half50['finalBalance']:,.0f} | GeoDaily {half50['geoDailyReturnPct']:+.4f}%/d | MaxDD {half50['maxDdPct']:.2f}%"),
        ("ApexMTF_Tier4_ProfitVault_20pct.set", 4, 20.0, 1.00, 0.0, def_slots, def_ccy, def_dl, True, False,
         f"Apex MTF Scalper v12.00 — Tier 4: Profit-Vault 20% Reinvest ($7/lot ECN)",
         f"5Y Net of $7/lot: $10k -> ${vault20['finalBalance']:,.0f} | GeoDaily {vault20['geoDailyReturnPct']:+.4f}%/d | MaxDD {vault20['maxDdPct']:.2f}%"),
        ("ApexMTF_Tier5_FixedBase_0pct.set", 5, 0.0, 1.00, 0.0, def_slots, def_ccy, def_dl, True, False,
         f"Apex MTF Scalper v12.00 — Tier 5: Fixed-Base 0% Linear Risk ($7/lot ECN)",
         f"5Y Net of $7/lot: $10k -> ${fixed0['finalBalance']:,.0f} | NetRet {fixed0['netReturnPct']:+.1f}% | MaxDD {fixed0['maxDdPct']:.2f}%"),
        ("ApexMTF_Tier6_OptimumVault_LowDD.set", 6, def_reinv, 1.00, 0.0, def_slots, def_ccy, def_dl, True, False,
         f"Apex MTF Scalper v12.00 — Tier 6: Flagship True Daily Gain Low-DD Vault ({def_reinv:.0f}% Reinvest • $7/lot ECN)",
         f"5Y Net of $7/lot: $10k -> ${opt['finalBalance']:,.0f} | GeoDaily {opt['geoDailyReturnPct']:+.4f}%/d | MaxDD {opt['maxDdPct']:.2f}% | Calmar {opt['calmarRatio']:.2f}"),
        ("ApexMTF_Tier7_v8Turbo_MaxCompound.set", 7, 100.0, 1.85, 0.0, 10, 4, 5.5, False, False,
         f"Apex MTF Scalper v12.00 — Tier 7: v8-Turbo Max Compound (100% • 1.85x Risk • 10 Slots • $7/lot ECN)",
         f"5Y Net of $7/lot: Arith {turbo['avgDailyProfitPct']:+.2f}%/d | GeoDaily {turbo['geoDailyReturnPct']:+.4f}%/d | MaxDD {turbo['maxDdPct']:.2f}% | OOS26 {turbo['oos2026']['returnPct']:+.1f}%"),
        ("ApexMTF_Tier8_PropSafe_UltraLowDD.set", 8, 50.0, 0.55, 0.0, 6, 2, 2.5, True, False,
         f"Apex MTF Scalper v12.00 — Tier 8: Prop-Firm Ultra-Low DD (<10% DD • 2.5% Daily Loss • 6 Slots • 2/Ccy • $7/lot)",
         f"5Y Net of $7/lot: MaxDD {prop['maxDdPct']:.2f}% | WorstDay {prop['worstDayPct']:+.2f}% | GeoDaily {prop['geoDailyReturnPct']:+.4f}%/d | Calmar {prop['calmarRatio']:.2f}"),
    ]
    for fn, tid, reinv, mult, maxr, sls, ccy, dl, thr, port14, c0, c1 in tier_defs:
        written.append(write_set(fn, c0, c1, base_master(
            riskTier=tid, reinvestPct=reinv, riskMultiplier=mult, maxRiskDollars=maxr,
            maxAccountSlots=sls, maxPerCurrencySlots=ccy, maxDailyLossPct=dl,
            useDdThrottle=thr, portfolioAll14Pairs=port14,
        )))

    # 3. Universal Symbol & Multi-Asset Sets (9 files)
    univ_defs = [
        ("ApexMTF_Universal_AutoDetect_AnySymbol.set",
         "Apex MTF Scalper v12.00 — Universal Auto-Detect Any Symbol & Any Broker (.raw/.pro/c/m/#/GOLD)",
         "Drop on ANY M1 chart: auto-detects broker prefix/suffix, asset class, broker GMT/DST, rollover blackout & $7/lot ECN rules",
         base_master(portfolioAll14Pairs=True, brokerSymbolPrefix="", brokerSymbolSuffix="")),
        ("ApexMTF_Universal_Cent_Suffix_c.set",
         "Apex MTF Scalper v12.00 — Universal Cent Broker Preset (Explicit 'c' Suffix • EURUSDc / XAUUSDc)",
         "Built for Exness/FBS/RoboForex Cent accounts: auto-scales $7/std lot -> 7.0 USC/Cent lot + Min-Lot Guard",
         base_master(portfolioAll14Pairs=True, brokerSymbolSuffix="c", baseCapital=10000.0)),
        ("ApexMTF_Universal_Micro_Suffix_m.set",
         "Apex MTF Scalper v12.00 — Universal Micro/Standard Broker Preset (Explicit 'm' Suffix • EURUSDm / XAUUSDm)",
         "Built for Exness Standard/Raw/Cent 'm'-suffix symbols: single-chart 14-pair universal resolution + $7/lot rules",
         base_master(portfolioAll14Pairs=True, brokerSymbolSuffix="m")),
        ("ApexMTF_Universal_RawECN_7USD_Lot.set",
         "Apex MTF Scalper v12.00 — Universal Raw-ECN $7.00/Lot Preset (IC Markets / Pepperstone / FP Markets / Tickmill)",
         "Enforces all 4 $7.00/lot rules: Commission-Inclusive Sizing, Comm-Aware BE/Trail, 22% Cost-to-TP Guard, Rollover Blackout",
         base_master(portfolioAll14Pairs=True, commissionPerLot=7.0, commAwareBe=True, maxCostPctOfTp=22.0)),
        ("ApexMTF_Universal_ZeroComm_Standard.set",
         "Apex MTF Scalper v12.00 — Universal Zero-Commission Standard Spread Account (Commission = $0.00/lot)",
         "For spread-only Standard/Cent accounts with $0 commission: wider auto-spread tolerance + 22% spread-to-TP edge guard",
         base_master(portfolioAll14Pairs=True, commissionPerLot=0.0, commAwareBe=False, maxCostPctOfTp=22.0)),
        ("ApexMTF_Universal_Metals_XAU_XAG.set",
         "Apex MTF Scalper v12.00 — Universal Metals Specialist (XAUUSD / GOLD / XAGUSD • $0.10/pip Scale)",
         "Adaptive 4.3 bps ATR gate + $7/lot commission rules + Broker Session & Rollover Guard for Gold & Silver",
         base_master(portfolioAll14Pairs=False, goldPipMode=0, maxAtrM3Bps=4.3, customSymbolsList="XAUUSD,XAGUSD")),
        ("ApexMTF_Universal_Indices_US30_NAS100.set",
         "Apex MTF Scalper v12.00 — Universal Stock Indices Specialist (US30 / NAS100 / SPX500 / GER40 • 15 bps ATR)",
         "Auto-calibrates index tick/contract scaling + 15 bps adaptive ATR + London/NY active hours + DD Throttle",
         base_master(portfolioAll14Pairs=False, sessionStartUtc=7, sessionEndUtc=21, maxAtrM3Bps=15.0, maxSpreadPips=0.0,
                     maxAccountSlots=4, maxPerCurrencySlots=2, customSymbolsList="US30,NAS100,SPX500,GER40")),
        ("ApexMTF_Universal_Crypto_24_7_BTC_ETH.set",
         "Apex MTF Scalper v12.00 — Universal 24/7 Crypto Specialist (BTCUSD / ETHUSD • Weekend Guard Auto-Bypass)",
         "Auto-detects BTC/ETH/SOL/XRP crypto pairs for 24/7 trading + 25 bps ATR gate + Prop-Safe 0.55x risk + DD Throttle",
         base_master(portfolioAll14Pairs=False, riskTier=8, reinvestPct=50.0, riskMultiplier=0.55, maxAtrM3Bps=25.0,
                     maxSpreadPips=0.0, avoidRollover=False, maxAccountSlots=4, maxPerCurrencySlots=2, customSymbolsList="BTCUSD,ETHUSD")),
        ("ApexMTF_Universal_MT4_MultiChart_Template.set",
         "Apex MTF Scalper v12.00 — Universal MT4 Per-Chart Template (Drop on ANY M1 Chart • Auto-Loads Pair Preset)",
         "Single reusable .set for all 14 MT4 M1 charts: Universal Symbol Mode + Synthetic M3 + $7/lot + Broker Time Sync",
         base_master(portfolioAll14Pairs=False, presetTargetSymbol="UNIVERSAL")),
    ]
    for fn, c0, c1, cfg in univ_defs:
        written.append(write_set(fn, c0, c1, cfg))

    # 4. Broker-Time & Broker-Profile Sets (6 files)
    broker_defs = [
        ("ApexMTF_Broker_AutoGMT_EET_Plus2_DST.set",
         "Apex MTF Scalper v12.00 — Broker Profile: NY-Close EET GMT+2 Winter / GMT+3 Summer Auto-DST",
         "Matches IC Markets, Pepperstone, FTMO, Eightcap, XM, FP Markets: Auto-GMT live, GMT+2+DST in Tester, 23:55-00:05 rollover pause",
         base_master(portfolioAll14Pairs=True, timeMode=0, brokerGmtOffsetHours=2, brokerAutoDst=True, avoidRollover=True, rolloverStartMin=1435, rolloverEndMin=5)),
        ("ApexMTF_Broker_UTC_GMT0_London.set",
         "Apex MTF Scalper v12.00 — Broker Profile: UTC / GMT+0 Server (Exness / OANDA / Darwinex / LMAX)",
         "Server clock = UTC+0 (no DST shift): rollover pause set to 21:55-22:05 UTC (1315-1325 min) matching NY 5pm swap rollover",
         base_master(portfolioAll14Pairs=True, timeMode=2, brokerGmtOffsetHours=0, brokerAutoDst=False, avoidRollover=True, rolloverStartMin=1315, rolloverEndMin=1325)),
        ("ApexMTF_Broker_GMT8_Asia_Malaysia.set",
         "Apex MTF Scalper v12.00 — Broker Profile: GMT+8 Asia / Malaysia / Singapore Server Time Sync",
         "Converts GMT+8 server clock to UTC automatically (no DST) + pauses NY 5pm rollover (05:55-06:05 GMT+8 = 355-365 min)",
         base_master(portfolioAll14Pairs=True, timeMode=0, brokerGmtOffsetHours=8, brokerAutoDst=False, avoidRollover=True, rolloverStartMin=355, rolloverEndMin=365)),
        ("ApexMTF_Broker_ServerTime_Direct.set",
         "Apex MTF Scalper v12.00 — Broker Profile: Direct Broker Server Clock Mode (InpTimeMode=1)",
         "Evaluates session & rollover directly on Broker TimeCurrent() with zero timezone conversion (23:55-00:05 server rollover pause)",
         base_master(portfolioAll14Pairs=True, timeMode=1, brokerGmtOffsetHours=0, brokerAutoDst=False, avoidRollover=True, rolloverStartMin=1435, rolloverEndMin=5)),
        ("ApexMTF_Broker_London_NY_Prime_Hours.set",
         "Apex MTF Scalper v12.00 — Broker Profile: London + New York Prime Liquidity Window (07:00-20:00 UTC)",
         "Restricts entries to peak institutional liquidity hours (07-20 UTC) for tightest raw ECN spreads + $7/lot rules + Auto-GMT",
         base_master(portfolioAll14Pairs=True, autoSymbolPreset=True, sessionStartUtc=7, sessionEndUtc=20, timeMode=0, brokerGmtOffsetHours=2, brokerAutoDst=True)),
        ("ApexMTF_Broker_LowLeverage_1to30_ESMA.set",
         "Apex MTF Scalper v12.00 — Broker Profile: Low Leverage 1:30 ESMA/UK/AU Margin-Safe (Prop-Safe • 4 Slots)",
         "Engineered for 1:30 FX / 1:20 Gold regulated brokers: 4 acct slots, 2/ccy cap, 0.55x Prop-Safe risk, free-margin auto-clamp",
         base_master(portfolioAll14Pairs=True, riskTier=8, reinvestPct=50.0, riskMultiplier=0.55, maxAccountSlots=4, maxPerCurrencySlots=2, maxDailyLossPct=2.5, useDdThrottle=True)),
    ]
    for fn, c0, c1, cfg in broker_defs:
        written.append(write_set(fn, c0, c1, cfg))

    # 5. Per-Symbol v12.00 Frozen Sets (15 files: 13 FX + XAUUSD_010pip + XAUUSD_001pip)
    for sym, info in rep["symbols"].items():
        p = dict(info["preset"])
        f_m = info["full"]
        oos_m = info["outOfSample"]
        comm_p = info.get("commissionPipsAt7Usd", 0.70)
        sym_overrides = dict(p)
        sym_overrides.update({
            "autoSymbolPreset": False,
            "usePresetTpSl": False,
            "usePresetRisk": False,
            "riskTier": 6,
            "reinvestPct": def_reinv,
            "maxRiskDollars": 0.0,
            "riskMultiplier": 1.00,
            "maxAccountSlots": def_slots,
            "maxPerCurrencySlots": def_ccy,
            "maxDailyLossPct": def_dl,
            "useDdThrottle": True,
            "commissionPerLot": 7.0,
            "commAwareBe": True,
            "maxCostPctOfTp": 22.0,
            "avoidRollover": True,
            "rolloverStartMin": 1435,
            "rolloverEndMin": 5,
            "universalSymbolMode": True,
            "presetTargetSymbol": sym,
            "portfolioAll14Pairs": False,
        })
        base_sym_cfg = base_master(**sym_overrides)
        if sym == "XAUUSD":
            written.append(write_set(
                "ApexMTF_XAUUSD_010pip.set",
                f"Apex MTF Scalper v12.00 — XAUUSD ($0.10/pip Institutional • TP {p['tpPips']:.0f}p / SL {p['slPips']:.0f}p • $7/lot={comm_p:.2f}p)",
                f"5Y Net of $7/lot: {f_m['trades']}t | WR {f_m['winRate']}% | PF {f_m['profitFactor']} | Net {f_m['netPips']:+.1f}p | OOS25-26 {oos_m['netPips']:+.1f}p | Universal GOLD/XAUUSD Match",
                {**base_sym_cfg, "goldPipMode": 0},
            ))
            alt = info.get("altPipMode001", {})
            alt_m = alt.get("metrics", {})
            written.append(write_set(
                "ApexMTF_XAUUSD_001pip.set",
                f"Apex MTF Scalper v12.00 — XAUUSD ($0.01 Micro-Pip Comparison — NOT Recommended; Use GOLD_PIP_010)",
                f"Benchmark Proof: spread+slip+$7/lot ($0.21) eats {alt.get('costToTpPct', 56.8)}% of TP -> {alt_m.get('trades', 0)}t ({alt_m.get('netPips', 0):+.0f}p). Rule 3 Cost Guard protects live accounts.",
                {**base_sym_cfg, "goldPipMode": 1},
            ))
        else:
            written.append(write_set(
                f"ApexMTF_{sym}.set",
                f"Apex MTF Scalper v12.00 — {sym} Frozen Preset (TP {p['tpPips']:.0f}p / SL {p['slPips']:.0f}p + NearTP • $7/lot={comm_p:.2f}p)",
                f"5Y Net of $7/lot: {f_m['trades']}t ({f_m['tradesPerDay']:.2f}/d) | WR {f_m['winRate']}% | PF {f_m['profitFactor']} | Net {f_m['netPips']:+.1f}p | OOS25-26 {oos_m['netPips']:+.1f}p | Universal Match",
                base_sym_cfg,
            ))

    print(f"Generated {len(written)} v12.00 CRLF .set files (87 matched inputs each) in {PRESETS_DIR}:")
    cats = {"Account": 0, "Tier": 0, "Universal": 0, "Broker": 0, "Symbol": 0}
    for fn in written:
        if fn.startswith("ApexMTF_Account_"): cats["Account"] += 1
        elif fn.startswith("ApexMTF_Tier"): cats["Tier"] += 1
        elif fn.startswith("ApexMTF_Universal_"): cats["Universal"] += 1
        elif fn.startswith("ApexMTF_Broker_"): cats["Broker"] += 1
        else: cats["Symbol"] += 1
    print("  Breakdown:", cats)


if __name__ == "__main__":
    main()
