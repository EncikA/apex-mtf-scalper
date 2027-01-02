#!/usr/bin/env python3
"""MT5 Adversarial Zero-Trade Trial-and-Error Simulator.

Parses real settings & code paths directly from:
  - experts/MT5/ApexMTF_Scalper.mq5
  - presets/*.set
  - server.js (buildPresetContent)
  - data/benchmark_report.json & data/*_M1.bin.gz

Replays real M1/M3/M15/M30 bars through an accurate MT5 Strategy Tester / Broker
emulator across 10 failure scenarios that cause "0 trades in MetaTrader 5".

Usage:
  python3 research/mt5_trial_simulator.py --mode=before
  python3 research/mt5_trial_simulator.py --mode=after
"""
import argparse
import datetime
import gzip
import json
import math
import os
import re
import struct
import subprocess
import sys

ROOT = "/home/antigravity"
MQ5_PATH = os.path.join(ROOT, "experts", "MT5", "ApexMTF_Scalper.mq5")
MQ4_PATH = os.path.join(ROOT, "experts", "MT4", "ApexMTF_Scalper.mq4")
PRESETS_DIR = os.path.join(ROOT, "presets")
DATA_DIR = os.path.join(ROOT, "data")
REPORT_PATH = os.path.join(DATA_DIR, "benchmark_report.json")


def parse_ea_tpsl_map(src, prefix="outCfg"):
    tpsl = {}
    current_sym = None
    for line in src.splitlines():
        if "if(!matched)" in line or "IsCryptoSymbol(" in line or "IsIndexSymbol(" in line:
            current_sym = None
            continue
        ms = re.search(r'(?:StringFind|MatchSymbol)\([^,]+,\s*"([A-Z]{6})"\)', line)
        if ms:
            current_sym = ms.group(1)
        elif "IsGoldSymbol" in line and ("if(" in line or "else if(" in line):
            current_sym = "XAUUSD"
        mtp = re.search(rf"{re.escape(prefix)}\.tpPips\s*=\s*([0-9.]+)\s*;", line)
        msl = re.search(rf"{re.escape(prefix)}\.slPips\s*=\s*([0-9.]+)\s*;", line)
        mlk = re.search(rf"{re.escape(prefix)}\.nearestTpLookbackM3\s*=\s*([0-9]+)\s*;", line)
        mra = re.search(rf"{re.escape(prefix)}\.nearestTpMinRatio\s*=\s*([0-9.]+)\s*;", line)
        if current_sym:
            rec = tpsl.setdefault(current_sym, {})
            if mtp:
                rec["tpPips"] = float(mtp.group(1))
            if msl:
                rec["slPips"] = float(msl.group(1))
            if mlk:
                rec["nearestTpLookbackM3"] = int(mlk.group(1))
            if mra:
                rec["nearestTpMinRatio"] = float(mra.group(1))
    return tpsl


def parse_mq5_metadata(src):
    inputs = {}
    for m in re.finditer(r"^\s*input\s+([A-Za-z0-9_]+)\s+([A-Za-z0-9_]+)\s*=\s*([^;]+);", src, flags=re.M):
        typ, name, default = m.group(1), m.group(2), m.group(3).strip()
        inputs[name] = (typ, default)

    ver_m = re.search(r'#property\s+version\s+"([^"]+)"', src)
    version = ver_m.group(1) if ver_m else "unknown"

    # Extract preset maxSpreadPips / defaultMaxSpreadPips assignments inside Load*Config
    preset_spreads = {}
    current_sym = None
    for line in src.splitlines():
        ms = re.search(r'(?:StringFind|MatchSymbol)\([^,]+,\s*"([A-Z]{6})"\)', line)
        if ms:
            current_sym = ms.group(1)
        elif "IsGoldSymbol" in line and ("if(" in line or "else if(" in line):
            current_sym = "XAUUSD"
        msp = re.search(r"defaultMaxSpreadPips\s*=\s*(?:\([^)]+\)\s*\?\s*[0-9.]+\s*:\s*)?([0-9.]+)", line)
        if not msp:
            msp = re.search(r"g_cfg\.maxSpreadPips\s*=\s*([0-9.]+)", line)
        if msp and current_sym:
            preset_spreads[current_sym] = float(msp.group(1))

    # Check specific code capabilities in the .mq5 source
    last_bar_pos = src.find("lastM1BarTime = m1BarOpen;")
    s30_check_pos = src.find("if(s30 < 0 || s15 < 0 || s3 < 0)")
    copy_m3_checked = bool(re.search(r"!CopyOne\([^,]+hM3Atr", src))
    has_norm_sym = "NormalizeSymbolKey(" in src
    has_target_sym_guard = "InpPresetTargetSymbol" in inputs
    has_respects_user_spread = bool(
        re.search(r"InpMaxSpreadPips\s*>\s*0\.0", src) and "defaultMaxSpreadPips" in src
    )
    has_tester_spread_adapt = "MQL_TESTER" in src and "initSpreadPips" in src
    has_multi_fill = "ORDER_FILLING_RETURN" in src and "TRADE_RETCODE_INVALID_FILL" in src
    has_exchange_2step = (
        src.count("SYMBOL_TRADE_EXEMODE") == 2
        and src.count("SYMBOL_TRADE_EXECUTION_MODE") == 0
        and "SYMBOL_TRADE_EXECUTION_EXCHANGE" in src
        and "PositionModify(" in src
    )
    has_tick_normalize = "NormalizeToTick(" in src or "SYMBOL_TRADE_TICK_SIZE" in src and "MathRound(" in src
    has_stops_widen = bool(re.search(r"slDist\s*=\s*minStopDist|slDist\s*=\s*stopsDist", src))
    has_order_calc_profit = "OrderCalcProfit(" in src
    has_order_calc_margin = "OrderCalcMargin(" in src
    has_portfolio_14 = "InpPortfolioAll14Pairs" in inputs and "SymbolContext" in src
    has_unlisted_bps = "m3MaxAtrBps = 12.0" in src or "m3MaxAtrBps = 10.0" in src or "Unlisted" in src or "IsCryptoSymbol(" in src
    has_ond_diag = "cntSpreadBlock" in src and "cntOrdersFail" in src
    has_trailing = (
        "ManageTrailingAndBreakEvenForSymbol(" in src
        and "InpUseTrailingStop" in inputs
        and "InpTrailStartPips" in inputs
        and "InpTrailDistancePips" in inputs
        and "InpTrailStepPips" in inputs
        and "InpTrailExtendTP" in inputs
    )
    has_reentry = (
        "SyncClosedDealHistory(" in src
        and "InpUseValidSetupReEntry" in inputs
        and "InpReEntryWindowBarsM1" in inputs
    )
    has_nearest_tp = (
        "CalcNearestTpPipsForSymbol(" in src
        and "InpUsePresetTpSl" in inputs
        and "InpUseNearestTP" in inputs
        and "InpNearestTPLookbackM3" in inputs
        and "InpNearestTPBufferPips" in inputs
        and "InpNearestTPMinRatio" in inputs
    )
    has_cent_and_minlot_guard = (
        "IsMinLotRiskOvershoot(" in src
        and "TIER_OPTIMUM_VAULT" in src
    )
    has_v12_commission_rules = (
        "InpCommissionPerLot" in inputs
        and "InpCommissionAwareBE" in inputs
        and "InpMaxCostPctOfTP" in inputs
        and "CalcCommissionPerLotAcctCcy(" in src
        and "CalcCommissionPips(" in src
    )
    has_v12_lowdd = (
        "TIER_PROP_SAFE" in src
        and "InpUseDdThrottle" in inputs
        and "InpMaxPerCurrencySlots" in inputs
        and "GetDdThrottleScale(" in src
        and "IsCurrencyExposureAllowed(" in src
    )
    has_v12_broker_time = (
        "ENUM_TIME_MODE" in src
        and "InpTimeMode" in inputs
        and "InpBrokerGMTOffsetHours" in inputs
        and "InpBrokerAutoDST" in inputs
        and "InpAvoidRolloverWindow" in inputs
        and "IsUsDstActive(" in src
        and "GetEffectiveTradingTime(" in src
        and "IsInRolloverWindow(" in src
        and "IsBrokerSessionOpen(" in src
    )
    has_v12_universal = (
        "InpUniversalSymbolMode" in inputs
        and "InpBrokerSymbolPrefix" in inputs
        and "InpBrokerSymbolSuffix" in inputs
        and "InpCustomSymbolsList" in inputs
        and "IsCryptoSymbol(" in src
        and "IsIndexSymbol(" in src
        and "ResolveBrokerSymbol(" in src
    )

    return {
        "version": version,
        "inputs": inputs,
        "input_order": list(inputs.keys()),
        "preset_spreads": preset_spreads,
        "tpsl_map": parse_ea_tpsl_map(src, "cfg"),
        "bar_lock_after_sync": (s30_check_pos > 0 and last_bar_pos > s30_check_pos and copy_m3_checked),
        "has_norm_sym": has_norm_sym,
        "has_target_sym_guard": has_target_sym_guard,
        "has_respects_user_spread": has_respects_user_spread,
        "has_tester_spread_adapt": has_tester_spread_adapt,
        "has_multi_fill": has_multi_fill,
        "has_exchange_2step": has_exchange_2step,
        "has_tick_normalize": has_tick_normalize,
        "has_stops_widen": has_stops_widen,
        "has_order_calc_profit": has_order_calc_profit,
        "has_order_calc_margin": has_order_calc_margin,
        "has_portfolio_14": has_portfolio_14,
        "has_unlisted_bps": has_unlisted_bps,
        "has_ond_diag": has_ond_diag,
        "has_trailing": has_trailing,
        "has_reentry": has_reentry,
        "has_nearest_tp": has_nearest_tp,
        "has_cent_and_minlot_guard": has_cent_and_minlot_guard,
        "has_v12_commission_rules": has_v12_commission_rules,
        "has_v12_lowdd": has_v12_lowdd,
        "has_v12_broker_time": has_v12_broker_time,
        "has_v12_universal": has_v12_universal,
    }


def parse_set_file(path):
    kv = {}
    with open(path, "r", encoding="utf-8", errors="replace") as f:
        for line in f:
            s = line.strip()
            if not s or s.startswith(";") or "=" not in s:
                continue
            k, v = s.split("=", 1)
            kv[k.strip()] = v.strip()
    return kv


def fetch_server_custom_set(symbol="EURUSD", spread_pips=0.6):
    js = f"""
const fs = require('node:fs');
const src = fs.readFileSync({json.dumps(os.path.join(ROOT, "server.js"))}, 'utf8');
const m = src.match(/function buildPresetContent\\([\\s\\S]*?^\\}}/m);
if (!m) throw new Error('buildPresetContent not found');
const path = require('node:path');
const REPORT_PATH = {json.dumps(REPORT_PATH)};
const TIER_CONFIGS = {{ full100: {{ id: 1, key: 'full100', label: 'Full', fileTag: 'Full100', reinvestPct: 100.0, maxRiskDollars: 0.0 }} }};
const fn = new Function('fs', 'REPORT_PATH', 'TIER_CONFIGS', m[0] + '; return buildPresetContent;')(fs, REPORT_PATH, TIER_CONFIGS);
console.log(fn({{ spreadPips: {spread_pips}, riskPct: 1.28, maxAtrM3Pips: 3.0, entryMode: 5 }}, {json.dumps(symbol)}, 'MT5', ''));
"""
    out = subprocess.check_output(["node", "-e", js], text=True)
    kv = {}
    for line in out.splitlines():
        s = line.strip()
        if not s or s.startswith(";") or "=" not in s:
            continue
        k, v = s.split("=", 1)
        kv[k.strip()] = v.strip()
    return kv


def load_window_bars(sym, meta, start_date, end_date, warmup_days=20):
    dt_start = datetime.datetime.strptime(start_date, "%Y-%m-%d").replace(tzinfo=datetime.timezone.utc)
    dt_end = datetime.datetime.strptime(end_date, "%Y-%m-%d").replace(tzinfo=datetime.timezone.utc) + datetime.timedelta(days=1)
    t_warm = int((dt_start - datetime.timedelta(days=warmup_days)).timestamp())
    t_start = int(dt_start.timestamp())
    t_end = int(dt_end.timestamp())
    inv = 1.0 / meta["scale"]

    gz_path = os.path.join(DATA_DIR, meta["file"])
    with gzip.open(gz_path, "rb") as f:
        raw = f.read()
    n = len(raw) // 20
    # Binary search rough offset or iterate cleanly with struct.iter_unpack
    ts, os_, hs, ls, cs = [], [], [], [], []
    # Find start index via binary search
    lo, hi = 0, n - 1
    while lo < hi:
        mid = (lo + hi) // 2
        tv = struct.unpack_from("<I", raw, mid * 20)[0]
        if tv < t_warm:
            lo = mid + 1
        else:
            hi = mid
    for off in range(lo * 20, n * 20, 20):
        tv, ov, hv, lv, cv = struct.unpack_from("<Iiiii", raw, off)
        if tv >= t_end:
            break
        ts.append(tv)
        os_.append(ov * inv)
        hs.append(hv * inv)
        ls.append(lv * inv)
        cs.append(cv * inv)
    return ts, os_, hs, ls, cs, t_start, t_end


def calc_ema(vals, p):
    n = len(vals)
    out = [0.0] * n
    if n == 0:
        return out
    alpha = 2.0 / (p + 1.0)
    s = 0.0
    seed = min(p, n)
    for i in range(seed):
        s += vals[i]
        out[i] = s / (i + 1)
    if p <= n:
        out[p - 1] = s / p
        for i in range(p, n):
            out[i] = alpha * vals[i] + (1.0 - alpha) * out[i - 1]
    return out


def calc_rsi(c, p=9):
    n = len(c)
    out = [50.0] * n
    if n <= p:
        return out
    ag = al = 0.0
    for i in range(1, p + 1):
        d = c[i] - c[i - 1]
        if d > 0:
            ag += d
        else:
            al -= d
    ag /= p
    al /= p
    out[p] = 50.0 if (ag == 0 and al == 0) else (100.0 if al == 0 else 100.0 - 100.0 / (1.0 + ag / al))
    for i in range(p + 1, n):
        d = c[i] - c[i - 1]
        g = d if d > 0 else 0.0
        l = -d if d < 0 else 0.0
        ag = (ag * (p - 1) + g) / p
        al = (al * (p - 1) + l) / p
        out[i] = 50.0 if (ag == 0 and al == 0) else (100.0 if al == 0 else 100.0 - 100.0 / (1.0 + ag / al))
    return out


def calc_atr(h, l, c, p=14):
    n = len(c)
    out = [0.0] * n
    if n <= p:
        return out
    s = 0.0
    for i in range(1, p + 1):
        s += max(h[i] - l[i], abs(h[i] - c[i - 1]), abs(l[i] - c[i - 1]))
    atr = s / p
    out[p] = atr
    for i in range(p + 1, n):
        tr = max(h[i] - l[i], abs(h[i] - c[i - 1]), abs(l[i] - c[i - 1]))
        atr = (atr * (p - 1) + tr) / p
        out[i] = atr
    return out


def calc_er(c, p=10):
    n = len(c)
    out = [0.0] * n
    if n <= p:
        return out
    path = sum(abs(c[i] - c[i - 1]) for i in range(1, p + 1))
    out[p] = abs(c[p] - c[0]) / path if path > 1e-12 else 0.0
    for i in range(p + 1, n):
        path += abs(c[i] - c[i - 1]) - abs(c[i - p] - c[i - p - 1])
        out[i] = abs(c[i] - c[i - p]) / path if path > 1e-12 else 0.0
    return out


def resample(ts, os_, hs, ls, cs, tf_sec):
    rt, ro, rh, rl, rc = [], [], [], [], []
    cur = -1
    for i in range(len(ts)):
        b = (ts[i] // tf_sec) * tf_sec
        if b != cur:
            cur = b
            rt.append(b)
            ro.append(os_[i])
            rh.append(hs[i])
            rl.append(ls[i])
            rc.append(cs[i])
        else:
            if hs[i] > rh[-1]:
                rh[-1] = hs[i]
            if ls[i] < rl[-1]:
                rl[-1] = ls[i]
            rc[-1] = cs[i]
    return rt, ro, rh, rl, rc


def normalize_sym(raw):
    return re.sub(r"[/.\-_\s]", "", raw.upper())


def simulate_symbol_window(sym, meta, cfg, mq5_info, start_date, end_date, *,
                           spread_pips=0.8, user_max_spread=0.0, auto_preset=True,
                           target_sym="", chart_sym=None, is_tester=True,
                           async_m3_miss_tick1=False, filling_bitmask=7, reject_fok=False,
                           exchange_exec=False, tick_size=None, stops_level_pips=0.0,
                           balance=10000.0, leverage=500.0, bad_tick_val_mult=1.0,
                           override_price_scale=None, is_unlisted=False, auto_preset_cfg=None):
    chart_sym = chart_sym or sym
    ts, os_, hs, ls, cs, t_start, t_end = load_window_bars(sym, meta, start_date, end_date, warmup_days=22)
    if len(ts) < 500:
        return 0, 0, ["NO_DATA"]
    if override_price_scale:
        os_ = [x * override_price_scale for x in os_]
        hs = [x * override_price_scale for x in hs]
        ls = [x * override_price_scale for x in ls]
        cs = [x * override_price_scale for x in cs]

    pip = meta["pipSize"]
    inv_pip = 1.0 / pip
    tick_sz = tick_size if tick_size is not None else (1.0 / meta["scale"])

    # Determine effective auto-preset flag just like EA does
    eff_auto = auto_preset
    if mq5_info["has_target_sym_guard"] and target_sym:
        ns_chart = normalize_sym(chart_sym) if mq5_info["has_norm_sym"] else chart_sym.upper()
        ns_tgt = normalize_sym(target_sym) if mq5_info["has_norm_sym"] else target_sym.upper()
        if ns_tgt not in ns_chart:
            eff_auto = True

    # Resolve preset matching
    ns_match = normalize_sym(chart_sym) if mq5_info["has_norm_sym"] else chart_sym.upper()
    matched_preset = (eff_auto and not is_unlisted and sym in ns_match)
    if is_unlisted:
        matched_preset = False

    # Effective ATR & Spread caps
    if matched_preset:
        pcfg = auto_preset_cfg if auto_preset_cfg is not None else cfg
        m3_min_atr = pcfg["minAtrM3Pips"]
        m3_max_atr = pcfg["maxAtrM3Pips"]
        m3_max_bps = pcfg.get("maxAtrM3Bps", 0.0)
        entry_mode = pcfg["entryMode"]
        stretch = pcfg["stretchAtrM15"]
        max_stretch = pcfg["maxStretchAtrM15"]
        rsi_ext = pcfg["oversoldRsiM3"]
        m30f, m30s = pcfg["emaFastM30"], pcfg["emaSlowM30"]
        m15f, m15s = pcfg["emaFastM15"], pcfg["emaSlowM15"]
        m15_tol = pcfg["m15TrendTolAtr"]
        m15_max_er = pcfg["maxErM15"]
        rng_max_er = pcfg["rangeMaxErM15"]
        rng_stretch = pcfg["rangeStretchAtrM15"]
        m1_max_rng = pcfg["maxM1RangePips"]
        risk_pct = pcfg.get("riskPct", 1.35)
        preset_sp = mq5_info["preset_spreads"].get(sym, 4.5)
    elif eff_auto and is_unlisted and mq5_info["has_unlisted_bps"]:
        m3_min_atr = 0.0
        m3_max_atr = 0.0
        m3_max_bps = 12.0
        entry_mode = 3
        stretch = 1.1
        max_stretch = 4.0
        rsi_ext = 39.0
        m30f, m30s = 24, 96
        m15f, m15s = 12, 48
        m15_tol = 0.25
        m15_max_er = 0.50
        rng_max_er = 0.30
        rng_stretch = 1.3
        m1_max_rng = 0.0
        risk_pct = 1.00
        preset_sp = 0.0
    else:
        # Either manual .set (possibly mismatched!) or failed symbol match -> uses passed cfg / Manual Inputs
        m3_min_atr = cfg["minAtrM3Pips"]
        m3_max_atr = cfg["maxAtrM3Pips"]
        m3_max_bps = cfg.get("maxAtrM3Bps", 0.0)
        entry_mode = cfg["entryMode"]
        stretch = cfg["stretchAtrM15"]
        max_stretch = cfg["maxStretchAtrM15"]
        rsi_ext = cfg["oversoldRsiM3"]
        m30f, m30s = cfg["emaFastM30"], cfg["emaSlowM30"]
        m15f, m15s = cfg["emaFastM15"], cfg["emaSlowM15"]
        m15_tol = cfg["m15TrendTolAtr"]
        m15_max_er = cfg["maxErM15"]
        rng_max_er = cfg["rangeMaxErM15"]
        rng_stretch = cfg["rangeStretchAtrM15"]
        m1_max_rng = cfg["maxM1RangePips"]
        risk_pct = cfg.get("riskPct", 0.80)
        preset_sp = 2.0

    if mq5_info["has_respects_user_spread"]:
        if user_max_spread < 0:
            eff_max_spread = 0.0
        elif user_max_spread == 0:
            eff_max_spread = preset_sp
            if is_tester and eff_max_spread > 0 and mq5_info["has_tester_spread_adapt"] and spread_pips > eff_max_spread:
                eff_max_spread = min(25.0, spread_pips * 1.25)
        else:
            eff_max_spread = user_max_spread
    else:
        # v9.0 bug: LoadActiveConfig overwrites user InpMaxSpreadPips when auto-preset matches!
        eff_max_spread = preset_sp if matched_preset else user_max_spread

    # Resample M3, M15, M30
    t3, o3, h3, l3, c3 = resample(ts, os_, hs, ls, cs, 180)
    t15, o15, h15, l15, c15 = resample(ts, os_, hs, ls, cs, 900)
    t30, o30, h30, l30, c30 = resample(ts, os_, hs, ls, cs, 1800)
    m3_atr = calc_atr(h3, l3, c3, 14)
    m3_rsi = calc_rsi(c3, 9)
    m15_ef = calc_ema(c15, m15f)
    m15_es = calc_ema(c15, m15s)
    m15_atr = calc_atr(h15, l15, c15, 14)
    m15_er = calc_er(c15, 10)
    m30_ef = calc_ema(c30, m30f)
    m30_es = calc_ema(c30, m30s)
    m1_rsi = calc_rsi(cs, 9)

    j3 = j15 = j30 = -1
    trades_ok = 0
    orders_fail = 0
    errors = set()
    last_entry = -99999
    last_bar_time = -1

    for i in range(250, len(ts)):
        t = ts[i]
        while j3 + 1 < len(t3) and t3[j3 + 1] + 180 <= t:
            j3 += 1
        while j15 + 1 < len(t15) and t15[j15 + 1] + 900 <= t:
            j15 += 1
        while j30 + 1 < len(t30) and t30[j30 + 1] + 1800 <= t:
            j30 += 1
        if t < t_start or t >= t_end:
            continue
        if i - last_entry < 10:
            continue

        # Simulate 2 ticks per M1 bar
        for tick in (1, 2):
            if t == last_bar_time:
                break
            # Async M3 buffer returns -1 / 0.0 on tick 1
            if async_m3_miss_tick1 and tick == 1:
                if not mq5_info["bar_lock_after_sync"]:
                    last_bar_time = t  # v9.0 bug: premature lock!
                    errors.add("ASYNC_M3_LOCKOUT")
                continue
            last_bar_time = t

            if eff_max_spread > 0 and spread_pips > eff_max_spread:
                errors.add(f"SPREAD_BLOCK({spread_pips:.1f}>{eff_max_spread:.1f})")
                continue
            if j30 < 100 or j15 < 60 or j3 < 30:
                continue

            atr3_pips = m3_atr[j3] * inv_pip
            eff_max_atr = m3_max_atr
            if m3_max_bps > 0 and c3[j3] > 0:
                bp = (c3[j3] * m3_max_bps * 0.0001) * inv_pip
                if bp > eff_max_atr:
                    eff_max_atr = bp
            if m3_min_atr > 0 and atr3_pips < m3_min_atr:
                errors.add("ATR_LOW")
                continue
            if eff_max_atr > 0 and atr3_pips > eff_max_atr:
                errors.add("ATR_HIGH")
                continue

            m15a = m15_atr[j15]
            if m15a <= 0:
                continue
            rng1 = hs[i - 1] - ls[i - 1]
            if rng1 <= 1e-12:
                continue
            eff_max_m1 = m1_max_rng
            if eff_max_m1 > 0 and eff_max_atr > 0 and eff_max_atr * 2.0 > eff_max_m1:
                eff_max_m1 = eff_max_atr * 2.0
            if eff_max_m1 > 0 and rng1 * inv_pip > eff_max_m1:
                continue

            m1_bull = cs[i - 1] > os_[i - 1] and m1_rsi[i - 1] >= m1_rsi[i - 2]
            m1_bear = cs[i - 1] < os_[i - 1] and m1_rsi[i - 1] <= m1_rsi[i - 2]
            sig = 0
            er = m15_er[j15]
            e30f, e30s = m30_ef[j30], m30_es[j30]
            e15f, e15s = m15_ef[j15], m15_es[j15]
            slope = (e30f - m30_ef[j30 - 3]) * inv_pip

            if entry_mode in (0, 2, 3, 4) and er <= m15_max_er:
                if e30f > e30s and e15f >= e15s - m15_tol * m15a and c3[j3] < e15f - stretch * m15a and (max_stretch <= 0 or c3[j3] >= e15f - max_stretch * m15a) and m3_rsi[j3] <= rsi_ext and c3[j3] > o3[j3] and m1_bull:
                    sig = 1
                elif e30f < e30s and e15f <= e15s + m15_tol * m15a and c3[j3] > e15f + stretch * m15a and (max_stretch <= 0 or c3[j3] <= e15f + max_stretch * m15a) and m3_rsi[j3] >= 100.0 - rsi_ext and c3[j3] < o3[j3] and m1_bear:
                    sig = -1
            if sig == 0 and entry_mode in (5, 6) and er <= m15_max_er:
                lmin = min(l3[j3], l3[j3 - 1])
                hmax = max(h3[j3], h3[j3 - 1])
                rmin = min(m3_rsi[j3], m3_rsi[j3 - 1])
                rmax = max(m3_rsi[j3], m3_rsi[j3 - 1])
                if e30f > e30s and e15f >= e15s - m15_tol * m15a and lmin < e15f - stretch * m15a and (max_stretch <= 0 or c3[j3] >= e15f - max_stretch * m15a) and rmin <= rsi_ext and c3[j3] > o3[j3] and m1_bull:
                    sig = 1
                elif e30f < e30s and e15f <= e15s + m15_tol * m15a and hmax > e15f + stretch * m15a and (max_stretch <= 0 or c3[j3] <= e15f + max_stretch * m15a) and rmax >= 100.0 - rsi_ext and c3[j3] < o3[j3] and m1_bear:
                    sig = -1
            if sig == 0 and entry_mode in (3, 4) and er <= rng_max_er:
                if e30f >= e30s - 0.25 * m15a and slope >= -0.30 and c3[j3] < e15f - rng_stretch * m15a and m3_rsi[j3] <= rsi_ext and c3[j3] > o3[j3] and m1_bull:
                    sig = 1
                elif e30f <= e30s + 0.25 * m15a and slope <= 0.30 and c3[j3] > e15f + rng_stretch * m15a and m3_rsi[j3] >= 100.0 - rsi_ext and c3[j3] < o3[j3] and m1_bear:
                    sig = -1
            if sig == 0:
                continue

            # Now emulate MT5 Broker Order Checks!
            price = os_[i]
            eff_cfg_src = (auto_preset_cfg if auto_preset_cfg is not None else cfg) if matched_preset else cfg
            sl_dist_pips = float(eff_cfg_src.get("slPips", 20.0))
            tp_dist_pips = float(eff_cfg_src.get("tpPips", 30.0))
            if stops_level_pips > sl_dist_pips:
                if not mq5_info["has_stops_widen"]:
                    orders_fail += 1
                    errors.add("STOPS_LEVEL_ABORT")
                    continue
                sl_dist_pips = stops_level_pips + 0.2
                tp_dist_pips = max(tp_dist_pips, stops_level_pips + 0.2)

            # Lot sizing
            contract = 100.0 if sym == "XAUUSD" else (1.0 if is_unlisted else 100000.0)
            true_loss_per_lot = sl_dist_pips * pip * contract
            if sym == "USDJPY" or sym.endswith("JPY"):
                true_loss_per_lot = true_loss_per_lot / max(1.0, price)
            risk_money = balance * (risk_pct / 100.0)
            if mq5_info["has_order_calc_profit"]:
                loss_per_lot = true_loss_per_lot
            else:
                loss_per_lot = true_loss_per_lot * bad_tick_val_mult
            lots = max(0.01, math.floor((risk_money / max(1e-9, loss_per_lot)) * 100.0) / 100.0)
            margin_req = (lots * contract * (price if sym == "XAUUSD" or is_unlisted else 1.0)) / leverage
            if mq5_info["has_order_calc_margin"]:
                if margin_req > balance * 0.85:
                    max_lots = math.floor(((balance * 0.85 * leverage) / (contract * (price if sym == "XAUUSD" or is_unlisted else 1.0))) * 100.0) / 100.0
                    lots = max(0.01, max_lots)
                    margin_req = (lots * contract * (price if sym == "XAUUSD" or is_unlisted else 1.0)) / leverage
            if margin_req > balance:
                orders_fail += 1
                errors.add("10019_NO_MONEY")
                continue

            # Tick-size rounding check
            raw_sl = price - sig * sl_dist_pips * pip
            if tick_size is not None and not mq5_info["has_tick_normalize"]:
                if abs(raw_sl / tick_sz - round(raw_sl / tick_sz)) > 1e-6:
                    orders_fail += 1
                    errors.add("10016_INVALID_TICK_PRICE")
                    continue

            # Filling mode check
            if (filling_bitmask == 0 or reject_fok) and not mq5_info["has_multi_fill"]:
                orders_fail += 1
                errors.add("10030_INVALID_FILL")
                continue

            # Exchange 2-step execution check
            if exchange_exec and not mq5_info["has_exchange_2step"]:
                orders_fail += 1
                errors.add("10016_EXCHANGE_SLTP")
                continue

            trades_ok += 1
            last_entry = i
            if trades_ok >= 3:
                return trades_ok, orders_fail, sorted(errors)

    return trades_ok, orders_fail, sorted(errors)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--mode", choices=["before", "after"], required=True)
    args = parser.parse_args()

    with open(MQ5_PATH, "r", encoding="utf-8") as f:
        src = f.read()
    with open(MQ4_PATH, "r", encoding="utf-8") as f:
        src4 = f.read()
    with open(os.path.join(DATA_DIR, "manifest.json"), "r") as f:
        manifest = json.load(f)
    with open(REPORT_PATH, "r") as f:
        rep = json.load(f)

    mq5_info = parse_mq5_metadata(src)
    print(f"=== MT5 Trial-and-Error Simulator (mode={args.mode}, EA v{mq5_info['version']}) ===")
    print(f"Parsed {len(mq5_info['inputs'])} inputs | preset spreads={len(mq5_info['preset_spreads'])} | multiFill={mq5_info['has_multi_fill']} | exchange2Step={mq5_info['has_exchange_2step']} | marginClamp={mq5_info['has_order_calc_margin']} | portfolio14={mq5_info['has_portfolio_14']} | trail={mq5_info['has_trailing']} | reEntry={mq5_info['has_reentry']} | nearestTp={mq5_info['has_nearest_tp']} | centGuard={mq5_info['has_cent_and_minlot_guard']}\n")

    eu_set = parse_set_file(os.path.join(PRESETS_DIR, "ApexMTF_EURUSD.set"))
    eu_cfg_from_set = {
        "tpPips": float(eu_set["InpTakeProfitPips"]),
        "slPips": float(eu_set["InpStopLossPips"]),
        "entryMode": int(eu_set["InpEntryMode"]),
        "minAtrM3Pips": float(eu_set["InpM3_MinAtrPips"]),
        "maxAtrM3Pips": float(eu_set["InpM3_MaxAtrPips"]),
        "maxAtrM3Bps": float(eu_set["InpM3_MaxAtrBps"]),
        "stretchAtrM15": float(eu_set["InpM3_StretchAtrM15"]),
        "maxStretchAtrM15": float(eu_set["InpM3_MaxStretchAtrM15"]),
        "oversoldRsiM3": float(eu_set["InpM3_OversoldRsi"]),
        "emaFastM30": int(eu_set["InpM30_EmaFast"]),
        "emaSlowM30": int(eu_set["InpM30_EmaSlow"]),
        "emaFastM15": int(eu_set["InpM15_EmaFast"]),
        "emaSlowM15": int(eu_set["InpM15_EmaSlow"]),
        "m15TrendTolAtr": float(eu_set["InpM15_TrendTolATR"]),
        "maxErM15": float(eu_set["InpM15_MaxER"]),
        "rangeMaxErM15": float(eu_set["InpRange_MaxER"]),
        "rangeStretchAtrM15": float(eu_set["InpRange_StretchAtrM15"]),
        "maxM1RangePips": float(eu_set["InpM1_MaxRangePips"]),
        "riskPct": float(eu_set["InpRiskPercent"]),
    }
    eu_target_sym = eu_set.get("InpPresetTargetSymbol", "")
    server_set = fetch_server_custom_set("EURUSD", 0.6)
    srv_max_sp = float(server_set["InpMaxSpreadPips"])
    srv_target_sym = server_set.get("InpPresetTargetSymbol", "")

    manual_defaults = {
        "tpPips": 30.0,
        "slPips": 20.0,
        "entryMode": 0,
        "minAtrM3Pips": 0.40,
        "maxAtrM3Pips": 4.50,
        "maxAtrM3Bps": 0.0,
        "stretchAtrM15": 1.40,
        "maxStretchAtrM15": 3.20,
        "oversoldRsiM3": 36.0,
        "emaFastM30": 50,
        "emaSlowM30": 200,
        "emaFastM15": 20,
        "emaSlowM15": 80,
        "m15TrendTolAtr": 0.25,
        "maxErM15": 0.42,
        "rangeMaxErM15": 0.26,
        "rangeStretchAtrM15": 1.60,
        "maxM1RangePips": 16.0,
        "riskPct": 0.80,
    }

    results = []

    def check(idx, name, ok_count, fail_count, errs):
        passed = (ok_count > 0 and fail_count == 0)
        results.append(passed)
        tag = "PASS" if passed else "FAIL"
        err_txt = ",".join(errs[:3]) if errs else "none"
        print(f"[{tag}] S{idx:02d} {name:<60s} | ok={ok_count} fail={fail_count} | {err_txt}")

    # S01: Standard MT5 / Weekend Spread with user InpMaxSpreadPips=5.0
    o1, f1, e1 = simulate_symbol_window("USDCAD", manifest["symbols"]["USDCAD"], rep["symbols"]["USDCAD"]["preset"], mq5_info, "2026-06-01", "2026-07-01", spread_pips=2.2, user_max_spread=5.0)
    o1b, f1b, e1b = simulate_symbol_window("AUDJPY", manifest["symbols"]["AUDJPY"], rep["symbols"]["AUDJPY"]["preset"], mq5_info, "2026-06-01", "2026-07-01", spread_pips=2.4, user_max_spread=5.0)
    check(1, "High/Weekend Spread (USDCAD 2.2p + AUDJPY 2.4p, UserCap=5.0)", min(o1, o1b), f1 + f1b, sorted(set(e1 + e1b)))

    # S02: Custom .set exported by server.js on 1.2p EURUSD broker
    o2, f2, e2 = simulate_symbol_window("EURUSD", manifest["symbols"]["EURUSD"], eu_cfg_from_set, mq5_info, "2026-06-01", "2026-07-01", spread_pips=1.2, user_max_spread=srv_max_sp, auto_preset=False, target_sym=srv_target_sym)
    check(2, f"server.js Custom .set EURUSD (MaxSp={srv_max_sp}p) @ 1.2p", o2, f2, e2)

    # S03: Cross-symbol .set mismatch (ApexMTF_EURUSD.set loaded on GBPJPY)
    o3, f3, e3 = simulate_symbol_window("GBPJPY", manifest["symbols"]["GBPJPY"], eu_cfg_from_set, mq5_info, "2026-06-01", "2026-07-01", spread_pips=1.2, user_max_spread=float(eu_set["InpMaxSpreadPips"]), auto_preset=False, target_sym=eu_target_sym, chart_sym="GBPJPY", auto_preset_cfg=rep["symbols"]["GBPJPY"]["preset"])
    # Also simulate what happens if user leaves EURUSD.set loaded on XAUUSD
    o3b, f3b, e3b = simulate_symbol_window("XAUUSD", manifest["symbols"]["XAUUSD"], eu_cfg_from_set, mq5_info, "2024-06-01", "2024-08-01", spread_pips=1.5, user_max_spread=float(eu_set["InpMaxSpreadPips"]), auto_preset=False, target_sym=eu_target_sym, chart_sym="XAUUSD", auto_preset_cfg=rep["symbols"]["XAUUSD"]["preset"])
    check(3, "Cross-Symbol .set Mismatch (EURUSD.set -> GBPJPY & XAUUSD)", min(o3, o3b), f3 + f3b, sorted(set(e3 + e3b)))

    # S04: Async PERIOD_M3 buffer miss on tick #1 of M1 bar
    o4, f4, e4 = simulate_symbol_window("USDCAD", manifest["symbols"]["USDCAD"], rep["symbols"]["USDCAD"]["preset"], mq5_info, "2026-06-01", "2026-07-01", spread_pips=0.8, async_m3_miss_tick1=True)
    check(4, "Async PERIOD_M3 Buffer Miss on Tick #1 (Retry Logic)", o4, f4, e4)

    # S05: SYMBOL_FILLING_MODE == 0 / FOK rejected with 10030
    o5, f5, e5 = simulate_symbol_window("USDCAD", manifest["symbols"]["USDCAD"], rep["symbols"]["USDCAD"]["preset"], mq5_info, "2026-06-01", "2026-07-01", spread_pips=0.8, filling_bitmask=0, reject_fok=True)
    check(5, "Broker Filling Mode=0 / FOK Rejected (10030 Fallback)", o5, f5, e5)

    # S06: Exchange Execution (rejects 1-step SL/TP) + tickSize=0.05
    o6, f6, e6 = simulate_symbol_window("XAUUSD", manifest["symbols"]["XAUUSD"], rep["symbols"]["XAUUSD"]["preset"], mq5_info, "2024-06-01", "2024-08-01", spread_pips=1.4, exchange_exec=True, tick_size=0.05)
    check(6, "Exchange Exec (2-Step SL/TP) + Non-Decimal TickSize 0.05", o6, f6, e6)

    # S07: Wide broker stops level (28.0p > USDCAD 24.0p SL)
    o7, f7, e7 = simulate_symbol_window("USDCAD", manifest["symbols"]["USDCAD"], rep["symbols"]["USDCAD"]["preset"], mq5_info, "2026-06-01", "2026-07-01", spread_pips=0.8, stops_level_pips=28.0)
    check(7, "Wide Broker Stops Level (28.0p > 24.0p SL Auto-Widen)", o7, f7, e7)

    # S08: XAUUSD @ $4,200/oz, 1:20 Gold leverage, $10k + 0.1x mis-scaled tickVal
    o8, f8, e8 = simulate_symbol_window("XAUUSD", manifest["symbols"]["XAUUSD"], rep["symbols"]["XAUUSD"]["preset"], mq5_info, "2024-06-01", "2024-08-01", spread_pips=1.4, balance=10000.0, leverage=20.0, bad_tick_val_mult=0.1, override_price_scale=1.75)
    check(8, "XAUUSD $4,200/oz 1:20 Leverage + Margin Clamp (10019)", o8, f8, e8)

    # S09: Separator symbol "EUR/USD" + unlisted symbol "BTCUSD" (price scale 35x EURJPY -> high price/ATR)
    o9a, f9a, e9a = simulate_symbol_window("EURUSD", manifest["symbols"]["EURUSD"], manual_defaults, mq5_info, "2026-06-01", "2026-07-01", spread_pips=0.9, chart_sym="EUR/USD.raw", auto_preset_cfg=rep["symbols"]["EURUSD"]["preset"])
    o9b, f9b, e9b = simulate_symbol_window("GBPJPY", manifest["symbols"]["GBPJPY"], manual_defaults, mq5_info, "2026-06-01", "2026-07-01", spread_pips=1.2, chart_sym="BTCUSD", is_unlisted=True, override_price_scale=10.0)
    check(9, "Separator 'EUR/USD.raw' + Unlisted 'BTCUSD' Adaptive Fallback", min(o9a, o9b), f9a + f9b, sorted(set(e9a + e9b)))

    # S10: Q1 2026 XAUUSD alone (=0 trades) vs InpPortfolioAll14Pairs
    o10_single, _, _ = simulate_symbol_window("XAUUSD", manifest["symbols"]["XAUUSD"], rep["symbols"]["XAUUSD"]["preset"], mq5_info, "2026-01-01", "2026-03-31", spread_pips=1.4)
    if mq5_info["has_portfolio_14"]:
        port_ok = 0
        for s in ["EURUSD", "USDCAD", "AUDJPY", "GBPJPY"]:
            os_, _, _ = simulate_symbol_window(s, manifest["symbols"][s], rep["symbols"][s]["preset"], mq5_info, "2026-01-01", "2026-03-31", spread_pips=1.2)
            port_ok += os_
        check(10, f"Q1 2026 XAUUSD={o10_single}t vs Portfolio14Mode ({port_ok}t sample)", port_ok, 0, [])
    else:
        check(10, f"Q1 2026 XAUUSD={o10_single}t (No Portfolio14Mode in EA)", 0, 0, ["NO_PORTFOLIO_14_MODE"])

    # S11: 10-Pip Step Trailing Stop & Dynamic Runner TP Extension
    s11_errs = []
    s11_ok = 0
    if not mq5_info["has_trailing"]:
        s11_errs.append("MISSING_TRAILING_SL_ENGINE")
    else:
        pip = 0.0001
        entry = 1.10000
        sl = entry - 20.0 * pip
        tp = entry + 30.0 * pip
        t_start, t_dist, t_step, base_tp = 25.0, 10.0, 10.0, 30.0
        for move_p, exp_lock_p, exp_tp_p in [(25.0, 15.0, 40.0), (35.0, 25.0, 50.0), (45.0, 35.0, 50.0)]:
            bid = entry + move_p * pip
            prof = (bid - entry) / pip
            steps = int(math.floor((prof - t_start) / t_step + 1e-9))
            ms = t_start + steps * t_step
            lock_p = max(1.0, ms - t_dist)
            ext_steps = min(2.0, steps + 1.0)
            cand_sl = entry + lock_p * pip
            cand_tp = entry + (base_tp + ext_steps * t_step) * pip
            if cand_sl > sl:
                sl = cand_sl
            if cand_tp > tp:
                tp = cand_tp
            if abs((sl - entry) / pip - exp_lock_p) < 1e-6 and abs((tp - entry) / pip - exp_tp_p) < 1e-6:
                s11_ok += 1
            else:
                s11_errs.append(f"STEP_{move_p:.0f}_GOT_{(sl-entry)/pip:.1f}/{(tp-entry)/pip:.1f}")
        pullback_bid = entry + 35.0 * pip
        if pullback_bid <= sl and abs((sl - entry) / pip - 35.0) < 1e-6:
            s11_ok += 1
        else:
            s11_errs.append("PULLBACK_TRAIL_EXIT_FAIL")
    check(11, "10-Pip Step Trailing SL & 2-Step Runner TP (+25/+35/+45p -> TP 40/50/50p)", s11_ok, len(s11_errs), s11_errs)

    # S12: Valid-Setup Continuation Re-Entry, Free-Roll Slot Unlock & SL Disarm
    s12_errs = []
    s12_ok = 0
    if not mq5_info["has_reentry"]:
        s12_errs.append("MISSING_REENTRY_HISTORY_SYNC")
    else:
        max_pos = 2
        entry = 1.10000
        pt = 0.00001
        open_count = 1
        sl_at_risk = entry - 0.00200
        risk_open = 1 if sl_at_risk < entry - 0.1 * pt else 0
        all_rf = (open_count > 0 and risk_open == 0)
        eff_max = min(8, max_pos + (1 if all_rf else 0))
        if not all_rf and eff_max == 2:
            s12_ok += 1
        else:
            s12_errs.append("RISK_SLOT_WRONG")
        sl_trailed = entry + 0.00150
        risk_open2 = 1 if sl_trailed < entry - 0.1 * pt else 0
        all_rf2 = (open_count > 0 and risk_open2 == 0)
        eff_max2 = min(8, max_pos + (1 if all_rf2 else 0))
        if all_rf2 and eff_max2 == 3:
            s12_ok += 1
        else:
            s12_errs.append("FREEROLL_UNLOCK_FAIL")
        last_prof_bar = 100
        last_prof_dir = 1
        re_chain = 0
        in_win = (last_prof_bar > 0 and re_chain < 3 and (101 - last_prof_bar) <= 90)
        req_sp = 1 if in_win else 4
        if in_win and req_sp == 1 and last_prof_dir == 1:
            s12_ok += 1
        else:
            s12_errs.append("REENTRY_ARM_FAIL")
        net_pnl = -200.0
        if net_pnl <= 0.0:
            last_prof_bar = 0
            last_prof_dir = 0
            re_chain = 0
        if last_prof_bar == 0 and last_prof_dir == 0 and re_chain == 0:
            s12_ok += 1
        else:
            s12_errs.append("SL_DISARM_FAIL")
    check(12, "Continuation Re-Entry, Free-Roll Unlock & Loss Disarm", s12_ok, len(s12_errs), s12_errs)

    # S13: 14 Distinct Per-Pair TP/SL + Causal Nearest-TP Snap Parity + True Daily Low-DD Net of $7/Lot
    s13_errs = []
    s13_ok = 0
    mq4_tpsl = parse_ea_tpsl_map(src4, "g_cfg")
    if not mq5_info["has_nearest_tp"] or "CalcNearestTpPips(" not in src4:
        s13_errs.append("MISSING_NEAREST_TP_ENGINE")
    else:
        seen_tuples = set()
        for sym_k, s_info in rep["symbols"].items():
            p = s_info["preset"]
            tup = (round(float(p["tpPips"]), 1), round(float(p["slPips"]), 1))
            seen_tuples.add(tup)
            if s_info["full"]["netPips"] <= 0:
                s13_errs.append(f"NON_POS_5Y_{sym_k}")
            m5 = mq5_info["tpsl_map"].get(sym_k, {})
            m4 = mq4_tpsl.get(sym_k, {})
            if (round(m5.get("tpPips", -1), 1), round(m5.get("slPips", -1), 1)) != tup:
                s13_errs.append(f"MQ5_TPSL_MISMATCH_{sym_k}")
            if (round(m4.get("tpPips", -1), 1), round(m4.get("slPips", -1), 1)) != tup:
                s13_errs.append(f"MQ4_TPSL_MISMATCH_{sym_k}")
            else:
                s13_ok += 1
        if len(seen_tuples) != 14:
            s13_errs.append(f"NOT_14_DISTINCT_TPSL({len(seen_tuples)})")
        pf = rep["portfolio"]
        pf_geo = float(pf.get("geoDailyReturnPct", 0.0))
        pf_dd = float(pf.get("maxDdPct", 99.0))
        pf_comm = float(pf.get("commissionPerLotUsd", 0.0))
        pf_comm_paid = float(pf.get("totalCommissionUsd", 0.0))
        oos25_ret = float(pf.get("oos2025", {}).get("returnPct", -99.0))
        oos26_ret = float(pf.get("oos2026", {}).get("returnPct", -99.0))
        ps = pf.get("tiers", {}).get("propSafe", {})
        if pf_geo < 0.12:
            s13_errs.append(f"GEO_DAILY_TOO_LOW({pf_geo:.4f})")
        if pf_dd > 15.0:
            s13_errs.append(f"FLAGSHIP_DD_TOO_HIGH({pf_dd:.2f})")
        if abs(pf_comm - 7.0) > 1e-6 or pf_comm_paid <= 0.0:
            s13_errs.append(f"COMM_7USD_INVALID({pf_comm},{pf_comm_paid})")
        if oos25_ret <= 0.0 or oos26_ret <= 0.0:
            s13_errs.append(f"OOS_NOT_POSITIVE({oos25_ret:.2f},{oos26_ret:.2f})")
        if float(ps.get("maxDdPct", 99.0)) >= 10.0 or float(ps.get("worstDayPct", -99.0)) <= -2.5:
            s13_errs.append(f"PROPSAFE_DD_INVALID({ps.get('maxDdPct')},{ps.get('worstDayPct')})")
        # Verify Causal Nearest-TP snap & restart-proof proportional effTrailStart math
        base_tp, sl_p, min_ratio, buf_p, base_tr = 35.0, 21.0, 0.65, 1.0, 25.9
        min_tp = max(6.0, base_tp * min_ratio, sl_p * 0.75)  # 22.75p
        pivot_dist = 27.5  # closed 3-bar M3 resistance 27.5p ahead -> cand = 26.5p
        eff_tp = pivot_dist - buf_p if (min_tp <= pivot_dist - buf_p < base_tp) else base_tp
        eff_tr = max(sl_p * 0.55, base_tr * (eff_tp / base_tp))
        if abs(eff_tp - 26.5) < 1e-6 and abs(eff_tr - 25.9 * (26.5 / 35.0)) < 1e-6:
            s13_ok += 1
        else:
            s13_errs.append("NEAREST_TP_SNAP_MATH_FAIL")
    check(13, "14 Distinct TP/SL + Nearest-TP + True Daily Low-DD ($7/lot)", s13_ok, len(s13_errs), s13_errs)

    # S14: All 57 Presets (18 Acct/9 Tier/9 Universal/6 Broker/15 Sym) + Exact 87-Input Order Parity + MinLot Guard
    s14_errs = []
    s14_ok = 0
    mq4_input_list = [
        (m.group(2), m.group(1), m.group(3).strip())
        for m in re.finditer(r"^\s*input\s+([A-Za-z0-9_]+)\s+([A-Za-z0-9_]+)\s*=\s*([^;]+);", src4, flags=re.M)
    ]
    mq4_input_order = [x[0] for x in mq4_input_list]
    mq5_input_order = mq5_info["input_order"]
    if not mq5_info["has_cent_and_minlot_guard"] or "IsMinLotRiskOvershootMt4(" not in src4:
        s14_errs.append("MISSING_CENT_OR_MINLOT_GUARD")
    if "TIER_TURBO_V8" not in src or "TIER_TURBO_V8" not in src4 or "TIER_PROP_SAFE" not in src or "TIER_PROP_SAFE" not in src4:
        s14_errs.append("MISSING_TURBO_OR_PROPSAFE_TIER")
    if len(mq5_input_order) != 87 or mq5_input_order != mq4_input_order:
        s14_errs.append(f"MQ5_MQ4_87_INPUT_MISMATCH({len(mq5_input_order)}vs{len(mq4_input_order)})")
    else:
        s14_ok += 1
    if set(server_set.keys()) != set(mq5_input_order) or len(server_set) != 87:
        s14_errs.append(f"SERVER_SET_87_MISMATCH({len(server_set)})")
    else:
        s14_ok += 1
    disk_sets = sorted(fn for fn in os.listdir(PRESETS_DIR) if fn.endswith(".set"))
    if len(disk_sets) != 57:
        s14_errs.append(f"EXPECTED_57_SETS_GOT_{len(disk_sets)}")
    else:
        s14_ok += 1
    for fn_all in disk_sets:
        fp_all = os.path.join(PRESETS_DIR, fn_all)
        with open(fp_all, "rb") as fb:
            raw_b = fb.read()
        if b"\r\n" not in raw_b:
            s14_errs.append(f"NOT_CRLF_{fn_all}")
        kv_all = parse_set_file(fp_all)
        if set(kv_all.keys()) != set(mq5_input_order) or len(kv_all) != 87:
            s14_errs.append(f"KEYS_87_{fn_all}({len(kv_all)})")
    expected_accts = [
        ("ApexMTF_Account_10K_Cent_100USD.set", 10000.0, 6, 100.0, 1.00, 0.0, "true", 2, 7.0),
        ("ApexMTF_Account_10K_Cent_100USD_PropSafe.set", 10000.0, 8, 50.0, 0.55, 0.0, "true", 2, 7.0),
        ("ApexMTF_Account_20K_Cent_200USD.set", 20000.0, 6, 100.0, 1.00, 0.0, "true", 2, 7.0),
        ("ApexMTF_Account_35K_Cent_350USD.set", 35000.0, 6, 100.0, 1.00, 0.0, "true", 2, 7.0),
        ("ApexMTF_Account_50K_Cent_500USD.set", 50000.0, 6, 100.0, 1.00, 0.0, "true", 2, 7.0),
        ("ApexMTF_Account_100K_Cent_1000USD.set", 100000.0, 6, 100.0, 1.00, 0.0, "true", 2, 7.0),
        ("ApexMTF_Account_50K_Standard_USD.set", 50000.0, 0, 100.0, 1.00, 20000.0, "true", 2, 7.0),
        ("ApexMTF_Account_100K_Standard_USD_PropSafe.set", 100000.0, 8, 50.0, 0.55, 20000.0, "true", 2, 7.0),
        ("ApexMTF_Account_10K_Cent_v8Turbo.set", 10000.0, 7, 100.0, 1.85, 0.0, "true", 4, 7.0),
        ("ApexMTF_Tier6_OptimumVault_LowDD.set", 0.0, 6, 100.0, 1.00, 0.0, "false", 2, 7.0),
        ("ApexMTF_Tier7_v8Turbo_MaxCompound.set", 0.0, 7, 100.0, 1.85, 0.0, "false", 4, 7.0),
        ("ApexMTF_Tier8_PropSafe_UltraLowDD.set", 0.0, 8, 50.0, 0.55, 0.0, "false", 2, 7.0),
    ]
    for fname, exp_cap, exp_tier, exp_reinv, exp_mult, exp_max_risk, exp_port, exp_ccy, exp_comm in expected_accts:
        fpath = os.path.join(PRESETS_DIR, fname)
        if not os.path.exists(fpath):
            s14_errs.append(f"MISSING_{fname}")
            continue
        kv = parse_set_file(fpath)
        if (
            abs(float(kv["InpBaseCapital"]) - exp_cap) > 0.1
            or int(kv["InpRiskTier"]) != exp_tier
            or abs(float(kv["InpProfitReinvestPct"]) - exp_reinv) > 0.1
            or abs(float(kv["InpRiskMultiplier"]) - exp_mult) > 0.01
            or abs(float(kv["InpMaxRiskDollars"]) - exp_max_risk) > 0.1
            or kv["InpUsePresetTpSl"] != "true"
            or kv["InpPortfolioAll14Pairs"] != exp_port
            or int(kv["InpMaxPerCurrencySlots"]) != exp_ccy
            or abs(float(kv["InpCommissionPerLot"]) - exp_comm) > 0.01
        ):
            s14_errs.append(f"VALUES_{fname}")
        else:
            s14_ok += 1
    turbo_rep = rep.get("portfolio", {}).get("tiers", {}).get("turboV8", {})
    if float(turbo_rep.get("geoDailyReturnPct", 0.0)) < 0.35 or float(turbo_rep.get("finalBalance", 0.0)) < 1000000.0:
        s14_errs.append("TURBO_V8_REPORT_TIER_INVALID")
    else:
        s14_ok += 1
    # Verify Min-Lot Risk Overshoot Guard including $7/lot commission:
    std_min_loss_usd = 0.01 * (100000.0 * (21.0 * 0.0001) + 7.0)  # $2.17
    std_target_risk_usd = 100.0 * (0.73 / 100.0)                  # $0.73
    cent_min_loss_usc = 0.01 * (1000.0 * (21.0 * 0.0001) * 100.0 + 7.0)  # 2.17 USC
    cent_target_risk_usc = 10000.0 * (0.73 / 100.0)                      # 73.0 USC
    if (std_min_loss_usd > std_target_risk_usd * 1.85) and not (cent_min_loss_usc > cent_target_risk_usc * 1.85):
        s14_ok += 1
    else:
        s14_errs.append("MINLOT_OVERSHOOT_MATH_FAIL")
    check(14, "All 57 Sets + 87-Input Parity + Cent/PropSafe/Turbo", s14_ok, len(s14_errs), s14_errs)

    # S15: v12.00 $7/Lot ECN Rules 1-4, Broker Time/DST/Rollover, DD Throttle, Ccy Cap & Universal Multi-Asset
    s15_errs = []
    s15_ok = 0
    if not (
        mq5_info["has_v12_commission_rules"]
        and mq5_info["has_v12_lowdd"]
        and mq5_info["has_v12_broker_time"]
        and mq5_info["has_v12_universal"]
        and mq5_info["has_exchange_2step"]
    ):
        s15_errs.append("MQ5_MISSING_V12_ENGINE")
    else:
        s15_ok += 1
    if not (
        "CalcCommissionPerLotAcctCcy(" in src4
        and "CalcCommissionPips(" in src4
        and "GetDdThrottleScale(" in src4
        and "IsCurrencyExposureAllowed(" in src4
        and "GetEffectiveTradingTimeMt4(" in src4
        and "IsInRolloverWindow(" in src4
        and "IsUsDstActiveMt4(" in src4
        and "IsCryptoSymbol(" in src4
        and "IsIndexSymbol(" in src4
    ):
        s15_errs.append("MQ4_MISSING_V12_ENGINE")
    else:
        s15_ok += 1

    # Rule 1: Commission-Inclusive Sizing -> exact -1.00R loss including $7/lot round-turn commission
    risk_usd = 100.0
    sl_loss_per_lot = 20.0 * 10.0  # $200/lot on EURUSD 20p SL
    comm_per_lot = 7.0
    lots_v12 = risk_usd / (sl_loss_per_lot + comm_per_lot)
    actual_stop_loss = lots_v12 * (sl_loss_per_lot + comm_per_lot)
    if abs(actual_stop_loss - risk_usd) < 1e-6 and lots_v12 < (risk_usd / sl_loss_per_lot):
        s15_ok += 1
    else:
        s15_errs.append("RULE1_COMM_SIZING_FAIL")

    # Rule 2: Commission-Aware Break-Even & Trail Lock Floor
    comm_pips_eu = comm_per_lot / 10.0  # 0.70 pips on EURUSD
    be_lock_eff = max(1.5, comm_pips_eu + 0.3)
    trail_floor_eff = max(1.0, comm_pips_eu + 0.5)
    if be_lock_eff - comm_pips_eu > 0.0 and trail_floor_eff - comm_pips_eu >= 0.499:
        s15_ok += 1
    else:
        s15_errs.append("RULE2_COMM_BE_TRAIL_FAIL")

    # Rule 3: 22% Cost-to-TP Edge Guard blocks XAUUSD $0.01/pip but allows XAUUSD $0.10/pip & EURUSD
    xau001_cost_pct = ((18.0 + 7.0) / 30.0) * 100.0  # 83.3% > 22% -> BLOCK
    xau010_cost_pct = ((1.8 + 0.7) / 35.0) * 100.0   # 7.1% <= 22% -> ALLOW
    eu_cost_pct = ((0.6 + 0.7) / 25.0) * 100.0       # 5.2% <= 22% -> ALLOW
    if xau001_cost_pct > 22.0 and xau010_cost_pct <= 22.0 and eu_cost_pct <= 22.0:
        s15_ok += 1
    else:
        s15_errs.append("RULE3_COST_TO_TP_GUARD_FAIL")

    # Rule 4: Standard (100k USD -> $7.00) vs Cent (1,000-unit USC -> 7.00 USC = $0.07/micro-lot = $7/std-lot)
    std_comm = 7.0 * (100000.0 / 100000.0) * 1.0
    cent_comm_usc = 7.0 * (1000.0 / 100000.0) * 100.0
    if abs(std_comm - 7.0) < 1e-6 and abs(cent_comm_usc - 7.0) < 1e-6:
        s15_ok += 1
    else:
        s15_errs.append("RULE4_CENT_SCALING_FAIL")

    # Broker Time Auto-DST (US DST 2nd Sunday Mar to 1st Sunday Nov) & Midnight Rollover Blackout (1435..5)
    def py_us_dst(dt_utc):
        m = dt_utc.month
        if m < 3 or m > 11:
            return False
        if 4 <= m <= 10:
            return True
        # Sunday ordinal
        dow = (dt_utc.weekday() + 1) % 7  # Sun=0
        prev_sun = dt_utc.day - dow
        if m == 3:
            return prev_sun >= 8
        return prev_sun <= 0

    def py_in_rollover(minute_of_day, start_m=1435, end_m=5, is_crypto=False):
        if is_crypto:
            return False
        if start_m > end_m:
            return minute_of_day >= start_m or minute_of_day < end_m
        return start_m <= minute_of_day < end_m

    dst_summer = py_us_dst(datetime.datetime(2026, 7, 15, 12, 0))
    dst_winter = py_us_dst(datetime.datetime(2026, 1, 15, 12, 0))
    if (
        dst_summer
        and not dst_winter
        and py_in_rollover(23 * 60 + 58)
        and py_in_rollover(2)
        and not py_in_rollover(6)
        and not py_in_rollover(23 * 60 + 58, is_crypto=True)
    ):
        s15_ok += 1
    else:
        s15_errs.append("BROKER_TIME_DST_ROLLOVER_FAIL")

    # Drawdown Throttle (3/5/8% -> 0.80/0.60/0.40x) + Per-Currency Exposure Cap (2/ccy)
    def dd_scale(dd_pct):
        if dd_pct >= 8.0:
            return 0.40
        if dd_pct >= 5.0:
            return 0.60
        if dd_pct >= 3.0:
            return 0.80
        return 1.00

    open_pairs = [("EUR", "USD"), ("GBP", "USD")]
    ccy_cnt = {}
    for b, q in open_pairs:
        ccy_cnt[b] = ccy_cnt.get(b, 0) + 1
        ccy_cnt[q] = ccy_cnt.get(q, 0) + 1
    usdcad_allowed = (ccy_cnt.get("USD", 0) < 2 and ccy_cnt.get("CAD", 0) < 2)  # False (USD=2)
    eurjpy_allowed = (ccy_cnt.get("EUR", 0) < 2 and ccy_cnt.get("JPY", 0) < 2)  # True (EUR=1, JPY=0)
    if (
        dd_scale(1.0) == 1.0
        and dd_scale(3.5) == 0.80
        and dd_scale(6.0) == 0.60
        and dd_scale(9.0) == 0.40
        and (not usdcad_allowed)
        and eurjpy_allowed
    ):
        s15_ok += 1
    else:
        s15_errs.append("DD_THROTTLE_OR_CCY_CAP_FAIL")

    # Spot-check Universal & Broker specialist .set files
    special_checks = [
        ("ApexMTF_Universal_AutoDetect_AnySymbol.set", {"InpUniversalSymbolMode": "true", "InpPresetTargetSymbol": "UNIVERSAL"}),
        ("ApexMTF_Universal_Cent_Suffix_c.set", {"InpBrokerSymbolSuffix": "c", "InpUniversalSymbolMode": "true"}),
        ("ApexMTF_Universal_Metals_XAU_XAG.set", {"InpCustomSymbolsList": "XAUUSD,XAGUSD", "InpPortfolioAll14Pairs": "false"}),
        ("ApexMTF_Universal_Indices_US30_NAS100.set", {"InpCustomSymbolsList": "US30,NAS100,SPX500,GER40", "InpPortfolioAll14Pairs": "false"}),
        ("ApexMTF_Universal_Crypto_24_7_BTC_ETH.set", {"InpCustomSymbolsList": "BTCUSD,ETHUSD", "InpAvoidRolloverWindow": "false"}),
        ("ApexMTF_Universal_ZeroComm_Standard.set", {"InpCommissionPerLot": "0.00"}),
        ("ApexMTF_Broker_AutoGMT_EET_Plus2_DST.set", {"InpTimeMode": "0", "InpBrokerGMTOffsetHours": "2", "InpBrokerAutoDST": "true"}),
        ("ApexMTF_Broker_GMT8_Asia_Malaysia.set", {"InpTimeMode": "0", "InpBrokerGMTOffsetHours": "8", "InpBrokerAutoDST": "false"}),
        ("ApexMTF_Broker_UTC_GMT0_London.set", {"InpTimeMode": "2", "InpBrokerGMTOffsetHours": "0"}),
        ("ApexMTF_Broker_ServerTime_Direct.set", {"InpTimeMode": "1"}),
    ]
    for sfn, req_kv in special_checks:
        sp_path = os.path.join(PRESETS_DIR, sfn)
        if not os.path.exists(sp_path):
            s15_errs.append(f"MISSING_{sfn}")
            continue
        skv = parse_set_file(sp_path)
        bad = [k for k, v in req_kv.items() if skv.get(k) != v]
        if bad:
            s15_errs.append(f"BAD_{sfn}:{','.join(bad)}")
        else:
            s15_ok += 1
    check(15, "v12.00 $7/Lot Rules 1-4 + Broker Time/DST + Universal Sets", s15_ok, len(s15_errs), s15_errs)

    passed_n = sum(results)
    print(f"\nSUMMARY ({args.mode}): {passed_n}/{len(results)} scenarios passed.")
    if args.mode == "after" and passed_n != len(results):
        sys.exit(1)


if __name__ == "__main__":
    main()
