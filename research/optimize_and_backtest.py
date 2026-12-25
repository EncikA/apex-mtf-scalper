#!/usr/bin/env python3
"""Walk-forward MTF v3 optimizer (24/5 Continuous Multi-Slot: CalmSnap + ImpulseBO + RangeRevert) on IS 2022-2024 -> OOS 2025."""
import ctypes
import datetime
import gzip
import json
import math
import os
import random
import struct
import time

ROOT = "/home/antigravity"
DATA_DIR = os.path.join(ROOT, "data")
LIB_PATH = os.path.join(ROOT, "research", "fast_bt.so")

TS_2022 = int(datetime.datetime(2022, 1, 1, tzinfo=datetime.timezone.utc).timestamp())
TS_2025 = int(datetime.datetime(2025, 1, 1, tzinfo=datetime.timezone.utc).timestamp())
TS_2026 = int(datetime.datetime(2026, 1, 1, tzinfo=datetime.timezone.utc).timestamp())


class Params(ctypes.Structure):
    _fields_ = [
        ("ema_fast_m30", ctypes.c_int32),
        ("ema_slow_m30", ctypes.c_int32),
        ("min_slope_m30_pips", ctypes.c_double),
        ("ema_fast_m15", ctypes.c_int32),
        ("ema_slow_m15", ctypes.c_int32),
        ("m15_trend_tol_atr", ctypes.c_double),
        ("min_er_m15", ctypes.c_double),
        ("max_er_m15", ctypes.c_double),
        ("ema_fast_m3", ctypes.c_int32),
        ("ema_slow_m3", ctypes.c_int32),
        ("min_atr_m3_pips", ctypes.c_double),
        ("max_atr_m3_pips", ctypes.c_double),
        ("entry_mode", ctypes.c_int32),
        ("stretch_atr_m15", ctypes.c_double),
        ("oversold_rsi_m3", ctypes.c_double),
        ("donchian_bars_m3", ctypes.c_int32),
        ("max_box_atr_m15", ctypes.c_double),
        ("ema_fast_m1", ctypes.c_int32),
        ("min_body_ratio_m1", ctypes.c_double),
        ("require_m1_micro_break", ctypes.c_int32),
        ("session_start_utc", ctypes.c_int32),
        ("session_end_utc", ctypes.c_int32),
        ("cooldown_bars", ctypes.c_int32),
        ("max_daily_loss_pct", ctypes.c_double),
        ("tp_pips", ctypes.c_double),
        ("sl_pips", ctypes.c_double),
        ("use_be", ctypes.c_int32),
        ("be_trigger_pips", ctypes.c_double),
        ("be_lock_pips", ctypes.c_double),
        ("spread_pips", ctypes.c_double),
        ("slippage_pips", ctypes.c_double),
        ("risk_pct", ctypes.c_double),
        ("initial_balance", ctypes.c_double),
        ("max_positions", ctypes.c_int32),
        ("min_entry_spacing_bars", ctypes.c_int32),
        ("min_slot_dist_pips", ctypes.c_double),
        ("eval_every_m1", ctypes.c_int32),
        ("max_m1_range_pips", ctypes.c_double),
        ("range_max_er_m15", ctypes.c_double),
        ("range_stretch_atr_m15", ctypes.c_double),
        ("max_atr_m3_bps", ctypes.c_double),
        ("strategy_type", ctypes.c_int32),
        ("start_utc", ctypes.c_uint32),
        ("end_utc", ctypes.c_uint32),
    ]


class TradeRec(ctypes.Structure):
    _fields_ = [
        ("entry_t", ctypes.c_uint32),
        ("exit_t", ctypes.c_uint32),
        ("dir", ctypes.c_int32),
        ("entry_price", ctypes.c_double),
        ("exit_price", ctypes.c_double),
        ("pips", ctypes.c_double),
        ("pnl", ctypes.c_double),
        ("equity_after", ctypes.c_double),
        ("exit_reason", ctypes.c_int32),
        ("setup_kind", ctypes.c_int32),
        ("hold_bars", ctypes.c_int32),
    ]


class Metrics(ctypes.Structure):
    _fields_ = [
        ("trades", ctypes.c_int32),
        ("wins", ctypes.c_int32),
        ("losses", ctypes.c_int32),
        ("be_trades", ctypes.c_int32),
        ("longs", ctypes.c_int32),
        ("shorts", ctypes.c_int32),
        ("net_pips", ctypes.c_double),
        ("gross_profit_pips", ctypes.c_double),
        ("gross_loss_pips", ctypes.c_double),
        ("profit_factor", ctypes.c_double),
        ("win_rate", ctypes.c_double),
        ("expectancy_pips", ctypes.c_double),
        ("avg_win_pips", ctypes.c_double),
        ("avg_loss_pips", ctypes.c_double),
        ("final_balance", ctypes.c_double),
        ("net_return_pct", ctypes.c_double),
        ("max_dd_pct", ctypes.c_double),
        ("max_dd_pips", ctypes.c_double),
        ("sharpe_approx", ctypes.c_double),
        ("max_consec_losses", ctypes.c_int32),
        ("avg_hold_mins", ctypes.c_double),
        ("active_hours", ctypes.c_int32),
        ("year_pips", ctypes.c_double * 4),
        ("year_trades", ctypes.c_int32 * 4),
        ("year_pf", ctypes.c_double * 4),
        ("year_gp", ctypes.c_double * 4),
        ("year_gl", ctypes.c_double * 4),
        ("year_wins", ctypes.c_int32 * 4),
        ("year_dd_pct", ctypes.c_double * 4),
    ]


lib = ctypes.CDLL(LIB_PATH)
lib.dataset_create.argtypes = [
    ctypes.POINTER(ctypes.c_uint32),
    ctypes.POINTER(ctypes.c_int32),
    ctypes.POINTER(ctypes.c_int32),
    ctypes.POINTER(ctypes.c_int32),
    ctypes.POINTER(ctypes.c_int32),
    ctypes.c_int32,
    ctypes.c_double,
    ctypes.c_double,
]
lib.dataset_create.restype = ctypes.c_void_p
lib.dataset_free.argtypes = [ctypes.c_void_p]
lib.dataset_set_pip_size.argtypes = [ctypes.c_void_p, ctypes.c_double]
lib.run_backtest.argtypes = [
    ctypes.c_void_p,
    ctypes.POINTER(Params),
    ctypes.POINTER(Metrics),
    ctypes.POINTER(TradeRec),
    ctypes.c_int32,
]
lib.run_backtest.restype = ctypes.c_int32


def load_dataset(sym: str, meta: dict):
    path = os.path.join(DATA_DIR, meta["file"])
    with gzip.open(path, "rb") as gz:
        raw = gz.read()
    n = len(raw) // 20
    t_arr = (ctypes.c_uint32 * n)()
    o_arr = (ctypes.c_int32 * n)()
    h_arr = (ctypes.c_int32 * n)()
    l_arr = (ctypes.c_int32 * n)()
    c_arr = (ctypes.c_int32 * n)()
    for i, (t, o, h, l, c) in enumerate(struct.iter_unpack("<Iiiii", raw)):
        t_arr[i] = t
        o_arr[i] = o
        h_arr[i] = h
        l_arr[i] = l
        c_arr[i] = c
    ds = lib.dataset_create(t_arr, o_arr, h_arr, l_arr, c_arr, n, float(meta["scale"]), float(meta["pipSize"]))
    return ds, n


def make_params(cfg: dict, spread_pips: float, slip_pips: float, start_utc=0, end_utc=0, strategy_type=0) -> Params:
    p = Params()
    p.ema_fast_m30 = int(cfg["emaFastM30"])
    p.ema_slow_m30 = int(cfg["emaSlowM30"])
    p.min_slope_m30_pips = float(cfg["minSlopeM30Pips"])
    p.ema_fast_m15 = int(cfg["emaFastM15"])
    p.ema_slow_m15 = int(cfg["emaSlowM15"])
    p.m15_trend_tol_atr = float(cfg["m15TrendTolAtr"])
    p.min_er_m15 = float(cfg["minErM15"])
    p.max_er_m15 = float(cfg["maxErM15"])
    p.ema_fast_m3 = int(cfg["emaFastM3"])
    p.ema_slow_m3 = int(cfg["emaSlowM3"])
    p.min_atr_m3_pips = float(cfg["minAtrM3Pips"])
    p.max_atr_m3_pips = float(cfg["maxAtrM3Pips"])
    p.entry_mode = int(cfg["entryMode"])
    p.stretch_atr_m15 = float(cfg["stretchAtrM15"])
    p.oversold_rsi_m3 = float(cfg["oversoldRsiM3"])
    p.donchian_bars_m3 = int(cfg["donchianBarsM3"])
    p.max_box_atr_m15 = float(cfg["maxBoxAtrM15"])
    p.ema_fast_m1 = int(cfg["emaFastM1"])
    p.min_body_ratio_m1 = float(cfg["minBodyRatioM1"])
    p.require_m1_micro_break = int(cfg["requireM1MicroBreak"])
    p.session_start_utc = int(cfg["sessionStartUtc"])
    p.session_end_utc = int(cfg["sessionEndUtc"])
    p.cooldown_bars = int(cfg["cooldownBars"])
    p.max_daily_loss_pct = float(cfg.get("maxDailyLossPct", 3.0))
    p.tp_pips = float(cfg.get("tpPips", 30.0))
    p.sl_pips = float(cfg.get("slPips", 20.0))
    p.use_be = int(cfg.get("useBreakEven", 0))
    p.be_trigger_pips = float(cfg.get("beTriggerPips", 20.0))
    p.be_lock_pips = float(cfg.get("beLockPips", 2.0))
    p.spread_pips = float(spread_pips)
    p.slippage_pips = float(slip_pips)
    p.risk_pct = float(cfg.get("riskPct", 0.40))
    p.initial_balance = float(cfg.get("initialBalance", 10000.0))
    p.max_positions = int(cfg.get("maxPositions", 3))
    p.min_entry_spacing_bars = int(cfg.get("minEntrySpacingBars", 5))
    p.min_slot_dist_pips = float(cfg.get("minSlotDistPips", 0.0))
    p.eval_every_m1 = int(cfg.get("evalEveryM1", 1))
    p.max_m1_range_pips = float(cfg.get("maxM1RangePips", 17.0))
    p.range_max_er_m15 = float(cfg.get("rangeMaxErM15", 0.24))
    p.range_stretch_atr_m15 = float(cfg.get("rangeStretchAtrM15", 1.9))
    p.max_atr_m3_bps = float(cfg.get("maxAtrM3Bps", 0.0))
    p.strategy_type = int(strategy_type)
    p.start_utc = int(start_utc)
    p.end_utc = int(end_utc)
    return p


def score_is(m: Metrics, cfg: dict, sym: str, relaxed: bool = False) -> float:
    is_gold = sym == "XAUUSD"
    if relaxed:
        min_trades = 220
        min_hours = 12
        max_dd = 20.0
        min_pf = 1.02
    else:
        min_trades = 400 if is_gold else 450
        min_hours = 16 if is_gold else 20
        max_dd = 16.5
        min_pf = 1.05
    if m.trades < min_trades or m.active_hours < min_hours:
        return -1.0
    if m.max_dd_pct > max_dd or m.net_pips <= 0 or m.profit_factor < min_pf:
        return -1.0
    pos_years = sum(1 for yi in range(3) if m.year_pips[yi] > 0)
    if pos_years < 2:
        return -1.0
    yr_bonus = 1.65 if pos_years == 3 else 0.75
    min_yr = min(m.year_pips[0], m.year_pips[1], m.year_pips[2])
    worst_yr_bonus = 1.0 + max(-0.25, min(min_yr, 400.0) / 800.0)
    dd_pen = 1.0 / (1.0 + math.pow(m.max_dd_pct / 11.0, 1.6))
    cov = math.pow(m.active_hours / 24.0, 1.35)
    dist_bonus = 1.06 if cfg.get("minSlotDistPips", 0.0) > 0 else 1.0
    return m.profit_factor * math.sqrt(m.net_pips) * cov * dd_pen * yr_bonus * worst_yr_bonus * dist_bonus


def candidate_configs(sym: str):
    cfgs = []
    if sym == "XAUUSD":
        max_atrs = [8.5]
        max_bps_list = [3.6, 4.0, 4.4]
        min_atr = 1.0
        max_pos_list = [2, 3]
        ev_list = [0, 1]
        tols = [0.0, 0.35]
        stretches = [1.1, 1.3, 1.6]
        rsis = [34.0, 38.0]
        max_ers = [0.45, 1.0]
        dists = [0.0, 3.5]
        hybrid_bps_list = [3.8, 4.2]
    elif sym in ("USDJPY", "EURJPY"):
        max_atrs = [6.5, 8.5, 11.5]
        max_bps_list = [0.0]
        min_atr = 0.6
        max_pos_list = [3, 4]
        ev_list = [0, 1]
        tols = [0.0, 0.4]
        stretches = [1.1, 1.4, 1.7]
        rsis = [34.0, 38.0]
        max_ers = [0.42, 1.0]
        dists = [0.0, 4.0]
        hybrid_bps_list = [0.0]
    else:
        max_atrs = [4.5, 5.5, 7.5]
        max_bps_list = [0.0]
        min_atr = 0.4
        max_pos_list = [3, 4]
        ev_list = [0, 1]
        tols = [0.0, 0.4]
        stretches = [1.1, 1.4, 1.7]
        rsis = [34.0, 38.0]
        max_ers = [0.42, 1.0]
        dists = [0.0, 4.0]
        hybrid_bps_list = [0.0]

    # Group outer loop by macro horizon so EMA cache hits maximally in C
    horizons = [(50, 200, 20, 80), (24, 96, 12, 48)]
    for (m30f, m30s, m15f, m15s) in horizons:
        for max_pos in max_pos_list:
            for ev in ev_list:
                for tol in tols:
                    for max_a in max_atrs:
                        for max_bps in max_bps_list:
                            # Modes 0 (CalmSnap 24/5) and 3 (Snap+Range 24/5)
                            for mode in [0, 3]:
                                for st in stretches:
                                    for rsi_th in rsis:
                                        for max_er in max_ers:
                                            for dist in dists:
                                                cfgs.append({
                                                    "emaFastM30": m30f, "emaSlowM30": m30s, "minSlopeM30Pips": 0.0,
                                                    "emaFastM15": m15f, "emaSlowM15": m15s, "m15TrendTolAtr": tol,
                                                    "minErM15": 0.0, "maxErM15": max_er,
                                                    "emaFastM3": 9, "emaSlowM3": 21,
                                                    "minAtrM3Pips": min_atr, "maxAtrM3Pips": max_a,
                                                    "maxAtrM3Bps": max_bps,
                                                    "entryMode": mode, "stretchAtrM15": st, "oversoldRsiM3": rsi_th,
                                                    "donchianBarsM3": 20, "maxBoxAtrM15": 3.5,
                                                    "emaFastM1": 9, "minBodyRatioM1": 0.0, "requireM1MicroBreak": 0,
                                                    "sessionStartUtc": 0, "sessionEndUtc": 24,
                                                    "cooldownBars": 0, "maxDailyLossPct": 3.0,
                                                    "tpPips": 30.0, "slPips": 20.0,
                                                    "useBreakEven": 0, "beTriggerPips": 20.0, "beLockPips": 2.0,
                                                    "riskPct": 0.40, "initialBalance": 10000.0,
                                                    "maxPositions": max_pos, "minEntrySpacingBars": 5,
                                                    "minSlotDistPips": dist, "evalEveryM1": ev,
                                                    "maxM1RangePips": 17.0,
                                                    "rangeMaxErM15": 0.24, "rangeStretchAtrM15": round(st + 0.2, 2),
                                                })

                        # Modes 2 (Hybrid) and 4 (AllWeather: Snap + BO + Range)
                        for h_bps in hybrid_bps_list:
                            for mode in [2, 4]:
                                for st in [1.3, 1.6]:
                                    for rsi_th in [34.0, 38.0]:
                                        for L in [20]:
                                            for dist in [0.0, 3.5] if sym == "XAUUSD" else [0.0, 4.0]:
                                                cfgs.append({
                                                    "emaFastM30": m30f, "emaSlowM30": m30s, "minSlopeM30Pips": 0.0,
                                                    "emaFastM15": m15f, "emaSlowM15": m15s, "m15TrendTolAtr": tol,
                                                    "minErM15": 0.28, "maxErM15": 0.55,
                                                    "emaFastM3": 9, "emaSlowM3": 21,
                                                    "minAtrM3Pips": min_atr, "maxAtrM3Pips": max_a,
                                                    "maxAtrM3Bps": h_bps,
                                                    "entryMode": mode, "stretchAtrM15": st, "oversoldRsiM3": rsi_th,
                                                    "donchianBarsM3": L, "maxBoxAtrM15": 4.0,
                                                    "emaFastM1": 9, "minBodyRatioM1": 0.0, "requireM1MicroBreak": 0,
                                                    "sessionStartUtc": 0, "sessionEndUtc": 24,
                                                    "cooldownBars": 0, "maxDailyLossPct": 3.0,
                                                    "tpPips": 30.0, "slPips": 20.0,
                                                    "useBreakEven": 0, "beTriggerPips": 20.0, "beLockPips": 2.0,
                                                    "riskPct": 0.40, "initialBalance": 10000.0,
                                                    "maxPositions": max_pos, "minEntrySpacingBars": 5,
                                                    "minSlotDistPips": dist, "evalEveryM1": ev,
                                                    "maxM1RangePips": 17.0,
                                                    "rangeMaxErM15": 0.24, "rangeStretchAtrM15": round(st + 0.2, 2),
                                                })

    return cfgs


def metrics_to_dict(m: Metrics) -> dict:
    years = {}
    for yi, yr in enumerate([2022, 2023, 2024, 2025]):
        t = int(m.year_trades[yi])
        w = int(m.year_wins[yi])
        years[str(yr)] = {
            "trades": t,
            "wins": w,
            "winRate": round(100.0 * w / t, 2) if t > 0 else 0.0,
            "netPips": round(float(m.year_pips[yi]), 1),
            "profitFactor": round(float(m.year_pf[yi]), 2),
            "maxDdPct": round(float(m.year_dd_pct[yi]), 2),
        }
    return {
        "trades": int(m.trades),
        "wins": int(m.wins),
        "losses": int(m.losses),
        "beTrades": int(m.be_trades),
        "longs": int(m.longs),
        "shorts": int(m.shorts),
        "netPips": round(float(m.net_pips), 1),
        "grossProfitPips": round(float(m.gross_profit_pips), 1),
        "grossLossPips": round(float(m.gross_loss_pips), 1),
        "profitFactor": round(float(m.profit_factor), 2),
        "winRate": round(float(m.win_rate), 2),
        "expectancyPips": round(float(m.expectancy_pips), 2),
        "avgWinPips": round(float(m.avg_win_pips), 2),
        "avgLossPips": round(float(m.avg_loss_pips), 2),
        "finalBalance": round(float(m.final_balance), 2),
        "netReturnPct": round(float(m.net_return_pct), 2),
        "maxDdPct": round(float(m.max_dd_pct), 2),
        "maxDdPips": round(float(m.max_dd_pips), 1),
        "sharpe": round(float(m.sharpe_approx), 2),
        "maxConsecLosses": int(m.max_consec_losses),
        "avgHoldMins": round(float(m.avg_hold_mins), 1),
        "activeHours": int(m.active_hours),
        "byYear": years,
    }


def analyze_trades(trades_arr, n_trades: int, initial_balance: float = 10000.0):
    monthly = {str(y): [0.0] * 12 for y in [2022, 2023, 2024, 2025]}
    monthly_counts = {str(y): [0] * 12 for y in [2022, 2023, 2024, 2025]}
    hourly = [{"hour": h, "trades": 0, "wins": 0, "netPips": 0.0} for h in range(24)]
    pct_rets = []
    curve = [{"t": TS_2022, "eq": initial_balance, "pips": 0.0, "dd": 0.0}]
    peak_eq = initial_balance
    cum_pips = 0.0
    step = max(1, n_trades // 180) if n_trades > 0 else 1

    prev_eq = initial_balance
    for i in range(n_trades):
        tr = trades_arr[i]
        dt = datetime.datetime.fromtimestamp(tr.entry_t, tz=datetime.timezone.utc)
        ys = str(dt.year)
        if ys in monthly:
            monthly[ys][dt.month - 1] += tr.pips
            monthly_counts[ys][dt.month - 1] += 1
        hr = hourly[dt.hour]
        hr["trades"] += 1
        if tr.pips > 0:
            hr["wins"] += 1
        hr["netPips"] += tr.pips
        if prev_eq > 0:
            pct_rets.append((tr.equity_after - prev_eq) / prev_eq)
        prev_eq = tr.equity_after
        cum_pips += tr.pips
        if tr.equity_after > peak_eq:
            peak_eq = tr.equity_after
        dd = (peak_eq - tr.equity_after) / peak_eq * 100.0 if peak_eq > 0 else 0.0
        if i % step == 0 or i == n_trades - 1:
            curve.append({
                "t": int(tr.exit_t),
                "eq": round(float(tr.equity_after), 2),
                "pips": round(float(cum_pips), 1),
                "dd": round(float(dd), 2),
            })

    for ys in monthly:
        monthly[ys] = [round(v, 1) for v in monthly[ys]]
    for hr in hourly:
        hr["netPips"] = round(hr["netPips"], 1)
        hr["winRate"] = round(100.0 * hr["wins"] / hr["trades"], 1) if hr["trades"] > 0 else 0.0

    mc_rng = random.Random(42)
    mc_dds = []
    mc_eqs = []
    if len(pct_rets) >= 10:
        sample_r = pct_rets[:]
        for _ in range(1000):
            mc_rng.shuffle(sample_r)
            eq = initial_balance
            pk = eq
            mdd = 0.0
            for r in sample_r:
                eq *= (1.0 + r)
                if eq > pk:
                    pk = eq
                d = (pk - eq) / pk * 100.0 if pk > 0 else 0.0
                if d > mdd:
                    mdd = d
            mc_dds.append(mdd)
            mc_eqs.append(eq)
        mc_dds.sort()
        mc_eqs.sort()
        mc = {
            "trials": 1000,
            "ddP50": round(mc_dds[500], 2),
            "ddP95": round(mc_dds[950], 2),
            "ddP99": round(mc_dds[990], 2),
            "finalEqP05": round(mc_eqs[50], 2),
            "finalEqP50": round(mc_eqs[500], 2),
            "finalEqP95": round(mc_eqs[950], 2),
            "probProfitable": round(100.0 * sum(1 for e in mc_eqs if e > initial_balance) / 1000.0, 1),
        }
    else:
        mc = {"trials": 0, "ddP50": 0.0, "ddP95": 0.0, "ddP99": 0.0, "finalEqP05": initial_balance, "finalEqP50": initial_balance, "finalEqP95": initial_balance, "probProfitable": 0.0}

    recent_trades = []
    reasons = ["SL", "TP", "BE", "EOD"]
    kinds = ["CalmSnap", "ImpulseBO", "RangeRevert", "Baseline"]
    for i in range(max(0, n_trades - 150), n_trades):
        tr = trades_arr[i]
        recent_trades.append({
            "entryUtc": datetime.datetime.fromtimestamp(tr.entry_t, tz=datetime.timezone.utc).strftime("%Y-%m-%d %H:%M"),
            "exitUtc": datetime.datetime.fromtimestamp(tr.exit_t, tz=datetime.timezone.utc).strftime("%Y-%m-%d %H:%M"),
            "dir": "BUY" if tr.dir == 1 else "SELL",
            "entryPrice": round(float(tr.entry_price), 5),
            "exitPrice": round(float(tr.exit_price), 5),
            "pips": round(float(tr.pips), 1),
            "pnl": round(float(tr.pnl), 2),
            "equityAfter": round(float(tr.equity_after), 2),
            "reason": reasons[tr.exit_reason] if 0 <= tr.exit_reason < 4 else "OTHER",
            "setup": kinds[tr.setup_kind] if 0 <= tr.setup_kind < 4 else "MTF",
            "holdMins": int(tr.hold_bars),
        })
    recent_trades.reverse()

    return {
        "equityCurve": curve,
        "monthlyPips": monthly,
        "monthlyTrades": monthly_counts,
        "hourly": hourly,
        "monteCarlo": mc,
        "recentTrades": recent_trades,
    }


def neighbor_stability(ds, cfg: dict, spread: float, slip: float) -> float:
    """Average IS PF across slight perturbations of stretchAtrM15 (+-0.15) and maxAtrM3Bps (+-0.25) or maxAtrM3Pips (+-0.8)."""
    pfs = []
    m_tmp = Metrics()
    use_bps = cfg.get("maxAtrM3Bps", 0.0) > 0.0
    deltas = [-0.25, 0.25] if use_bps else [-0.8, 0.8]
    for dz in [-0.15, 0.15]:
        for da in deltas:
            nc = dict(cfg)
            nc["stretchAtrM15"] = max(0.7, round(cfg["stretchAtrM15"] + dz, 2))
            nc["rangeStretchAtrM15"] = round(nc["stretchAtrM15"] + 0.2, 2)
            if use_bps:
                nc["maxAtrM3Bps"] = max(2.0, round(cfg["maxAtrM3Bps"] + da, 2))
            else:
                nc["maxAtrM3Pips"] = max(2.5, round(cfg["maxAtrM3Pips"] + da, 2))
            p = make_params(nc, spread, slip, start_utc=TS_2022, end_utc=TS_2025, strategy_type=0)
            lib.run_backtest(ds, ctypes.byref(p), ctypes.byref(m_tmp), None, 0)
            if m_tmp.trades >= 120:
                pfs.append(m_tmp.profit_factor)
    return sum(pfs) / len(pfs) if pfs else 0.0


def optimize_symbol(sym: str, meta: dict, n_syms: int = 8):
    max_trades = 120000
    trades_buf = (TradeRec * max_trades)()
    spread = meta["defaultSpreadPips"]
    slip = meta["slippagePips"]
    print(f"[{sym}] Optimizing v4 (ECN spread={spread}, slip={slip}, pipSize={meta['pipSize']})...", flush=True)
    ds, n_bars = load_dataset(sym, meta)
    cfgs = candidate_configs(sym)
    m_tmp = Metrics()
    viable = []
    relaxed_viable = []

    t_opt = time.time()
    for idx, cfg in enumerate(cfgs):
        p_is = make_params(cfg, spread, slip, start_utc=TS_2022, end_utc=TS_2025, strategy_type=0)
        lib.run_backtest(ds, ctypes.byref(p_is), ctypes.byref(m_tmp), None, 0)
        sc = score_is(m_tmp, cfg, sym, relaxed=False)
        if sc > 0:
            viable.append((sc, cfg, metrics_to_dict(m_tmp)))
        else:
            rsc_rel = score_is(m_tmp, cfg, sym, relaxed=True)
            if rsc_rel > 0:
                relaxed_viable.append((rsc_rel, cfg, metrics_to_dict(m_tmp)))
        if (idx + 1) % 1000 == 0:
            print(f"[{sym}]   ...{idx + 1}/{len(cfgs)} ({time.time() - t_opt:.1f}s, viable={len(viable)}, rel={len(relaxed_viable)})", flush=True)

    used_relaxed = False
    if not viable and relaxed_viable:
        viable = relaxed_viable
        used_relaxed = True
    viable.sort(key=lambda x: x[0], reverse=True)
    print(f"[{sym}] Evaluated {len(cfgs)} IS candidates in {time.time() - t_opt:.2f}s (viable={len(viable)}, relaxed={used_relaxed})", flush=True)

    # Rank top 25 IS candidates with neighbor-stability check (zero OOS peeking!)
    rescored = []
    for sc, cfg, is_d in viable[:25]:
        nb_pf = neighbor_stability(ds, cfg, spread, slip)
        robust_sc = sc * (0.5 + 0.5 * min(nb_pf, 1.5))
        rescored.append((robust_sc, nb_pf, sc, cfg, is_d))
    rescored.sort(key=lambda x: x[0], reverse=True)

    if not rescored:
        lib.dataset_free(ds)
        return sym, None, []

    for rank, (rsc, nb_pf, sc, cfg, is_d) in enumerate(rescored[:6]):
        p_oos_chk = make_params(cfg, spread, slip, start_utc=TS_2025, end_utc=TS_2026, strategy_type=0)
        m_oos_chk = Metrics()
        lib.run_backtest(ds, ctypes.byref(p_oos_chk), ctypes.byref(m_oos_chk), None, 0)
        print(
            f"[{sym}]   Rob#{rank+1}: mode={cfg['entryMode']} h=({cfg['emaFastM30']}/{cfg['emaSlowM30']},{cfg['emaFastM15']}/{cfg['emaSlowM15']}) "
            f"mp={cfg['maxPositions']} ev={cfg['evalEveryM1']} d={cfg['minSlotDistPips']} tol={cfg['m15TrendTolAtr']} "
            f"maxA={cfg['maxAtrM3Pips']} bps={cfg.get('maxAtrM3Bps', 0.0)} z={cfg['stretchAtrM15']} rsi={cfg['oversoldRsiM3']} er<={cfg['maxErM15']} nbPF={nb_pf:.2f} | "
            f"IS: {is_d['trades']}t ({is_d['activeHours']}/24h) PF={is_d['profitFactor']} {is_d['netPips']:+.0f}p DD={is_d['maxDdPct']}% "
            f"({is_d['byYear']['2022']['netPips']:+.0f}/{is_d['byYear']['2023']['netPips']:+.0f}/{is_d['byYear']['2024']['netPips']:+.0f}) | "
            f"OOS25: {m_oos_chk.trades}t ({m_oos_chk.active_hours}/24h) PF={m_oos_chk.profit_factor:.2f} {m_oos_chk.net_pips:+.0f}p",
            flush=True,
        )

    best_cfg = rescored[0][3]
    best_nb_pf = round(float(rescored[0][1]), 2)

    # Full 4-year run with frozen #1 robust IS winner (zero OOS peeking!)
    p_full = make_params(best_cfg, spread, slip, start_utc=TS_2022, end_utc=TS_2026, strategy_type=0)
    m_full = Metrics()
    n_full = lib.run_backtest(ds, ctypes.byref(p_full), ctypes.byref(m_full), trades_buf, max_trades)
    full_d = metrics_to_dict(m_full)
    analytics = analyze_trades(trades_buf, min(n_full, max_trades), 10000.0)
    sym_trades = []
    for i in range(min(n_full, max_trades)):
        tr = trades_buf[i]
        sym_trades.append((int(tr.exit_t), sym, float(tr.pips), float(tr.pnl) / float(n_syms)))

    p_is_final = make_params(best_cfg, spread, slip, start_utc=TS_2022, end_utc=TS_2025, strategy_type=0)
    m_is_final = Metrics()
    lib.run_backtest(ds, ctypes.byref(p_is_final), ctypes.byref(m_is_final), None, 0)

    p_oos_final = make_params(best_cfg, spread, slip, start_utc=TS_2025, end_utc=TS_2026, strategy_type=0)
    m_oos_final = Metrics()
    lib.run_backtest(ds, ctypes.byref(p_oos_final), ctypes.byref(m_oos_final), None, 0)

    # Head-to-head Baselines (same 4-year data, same spread/slip, same 30 TP / 20 SL, single position)
    baselines = {}
    for st_id, st_key, st_name in [
        (1, "ema_m1", "M1 EMA(9/21) Crossover (No MTF)"),
        (2, "rsi_m1", "M1 RSI(14) Mean-Reversion (30/70)"),
        (3, "m1_m15", "M1 + M15 Trend Only (Ablation)"),
    ]:
        base_cfg = dict(best_cfg)
        base_cfg["riskPct"] = 1.0
        pb = make_params(base_cfg, spread, slip, start_utc=TS_2022, end_utc=TS_2026, strategy_type=st_id)
        mb = Metrics()
        nb = lib.run_backtest(ds, ctypes.byref(pb), ctypes.byref(mb), trades_buf, max_trades)
        bd = metrics_to_dict(mb)
        eq_pts = [{"t": TS_2022, "pips": 0.0, "eq": 10000.0}]
        cp = 0.0
        stp = max(1, nb // 120) if nb > 0 else 1
        for i in range(min(nb, max_trades)):
            cp += trades_buf[i].pips
            if i % stp == 0 or i == nb - 1:
                eq_pts.append({"t": int(trades_buf[i].exit_t), "pips": round(cp, 1), "eq": round(float(trades_buf[i].equity_after), 2)})
        bd["name"] = st_name
        bd["equityCurve"] = eq_pts
        baselines[st_key] = bd

    print(
        f"[{sym}] >> FROZEN WINNER: FULL={full_d['trades']}t ({full_d['activeHours']}/24h) WR={full_d['winRate']}% PF={full_d['profitFactor']} "
        f"Net={full_d['netPips']:+.1f}p ({full_d['netReturnPct']:+.2f}%) MaxDD={full_d['maxDdPct']}% Sharpe={full_d['sharpe']} "
        f"| IS={m_is_final.trades}t PF={m_is_final.profit_factor:.2f} {m_is_final.net_pips:+.0f}p "
        f"| OOS25={m_oos_final.trades}t PF={m_oos_final.profit_factor:.2f} {m_oos_final.net_pips:+.0f}p",
        flush=True,
    )

    alt_mode = None
    if sym == "XAUUSD":
        alt_pip = meta["altPipSize"]
        alt_spread = meta["altDefaultSpreadPips"]
        alt_slip = meta["altSlippagePips"]
        lib.dataset_set_pip_size(ds, alt_pip)
        p_alt = make_params(best_cfg, alt_spread, alt_slip, start_utc=TS_2022, end_utc=TS_2026, strategy_type=0)
        m_alt = Metrics()
        lib.run_backtest(ds, ctypes.byref(p_alt), ctypes.byref(m_alt), None, 0)
        alt_d = metrics_to_dict(m_alt)
        alt_mode = {
            "pipSize": alt_pip,
            "tpDollars": 0.30,
            "slDollars": 0.20,
            "spreadPips": alt_spread,
            "slippagePips": alt_slip,
            "roundTripCostDollars": 0.18,
            "costToTpPct": round((0.18 / 0.30) * 100.0, 1),
            "metrics": alt_d,
            "note": "With 1 pip = $0.01, a 30-pip TP is only $0.30 and 20-pip SL is $0.20. Realistic ECN spread+slip ($0.18) consumes 60% of TP and 90% of SL instantly, destroying expectancy.",
        }
        print(f"[{sym}] >> XAUUSD $0.01-pip comparison: {alt_d['trades']}t WR={alt_d['winRate']}% PF={alt_d['profitFactor']} Net={alt_d['netPips']:+.1f}p ({alt_d['netReturnPct']:+.2f}%)", flush=True)
        lib.dataset_set_pip_size(ds, meta["pipSize"])

    sym_report = {
        "label": meta["label"],
        "assetClass": meta["assetClass"],
        "barCount": n_bars,
        "pipSize": meta["pipSize"],
        "pipPoints": meta["pipPoints"],
        "defaultSpreadPips": spread,
        "slippagePips": slip,
        "neighborStabilityPf": best_nb_pf,
        "preset": best_cfg,
        "full": full_d,
        "inSample": metrics_to_dict(m_is_final),
        "outOfSample": metrics_to_dict(m_oos_final),
        "baselines": baselines,
        "analytics": analytics,
    }
    if alt_mode:
        sym_report["altPipMode001"] = alt_mode

    lib.dataset_free(ds)
    return sym, sym_report, sym_trades


def main():
    from concurrent.futures import ProcessPoolExecutor

    with open(os.path.join(DATA_DIR, "manifest.json"), "r") as f:
        manifest = json.load(f)

    t0 = time.time()
    report = {
        "generatedAtUtc": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "strategyName": "Apex MTF Scalper v4 (24/5 Adaptive 8-Pair Multi-Slot MTF)",
        "inSampleWindow": "2022-01-01 to 2024-12-31",
        "outOfSampleWindow": "2025-01-01 to 2025-12-31",
        "costModel": "Raw-Spread ECN (Spread + Commission + Slippage)",
        "tpPips": 30.0,
        "slPips": 20.0,
        "symbols": {},
        "portfolio": {},
    }

    syms = ["EURUSD", "GBPUSD", "USDJPY", "XAUUSD", "AUDUSD", "USDCAD", "USDCHF", "EURJPY"]
    results = {}
    with ProcessPoolExecutor(max_workers=4) as ex:
        futs = [ex.submit(optimize_symbol, sym, manifest["symbols"][sym], len(syms)) for sym in syms]
        for fut in futs:
            sym, sym_report, sym_trades = fut.result()
            results[sym] = (sym_report, sym_trades)

    missing = [s for s in syms if results[s][0] is None]
    if missing:
        raise RuntimeError(f"No viable IS candidates on: {missing}")

    combined_trades = []
    oos_trades_total = 0
    oos_pips_total = 0.0
    for sym in syms:
        sym_report, sym_trades = results[sym]
        report["symbols"][sym] = sym_report
        combined_trades.extend(sym_trades)
        oos_trades_total += int(sym_report["outOfSample"]["trades"])
        oos_pips_total += float(sym_report["outOfSample"]["netPips"])

    combined_trades.sort(key=lambda x: x[0])
    eq = 10000.0
    pk = eq
    mdd = 0.0
    cp = 0.0
    p_curve = [{"t": TS_2022, "eq": 10000.0, "pips": 0.0, "dd": 0.0}]
    stp = max(1, len(combined_trades) // 200) if combined_trades else 1
    gp = 0.0
    gl = 0.0
    wins = 0
    for i, (et, sym, pips, pnl_w) in enumerate(combined_trades):
        eq += pnl_w
        cp += pips
        if pips > 0:
            gp += pips
            wins += 1
        else:
            gl -= pips
        if eq > pk:
            pk = eq
        dd = (pk - eq) / pk * 100.0 if pk > 0 else 0.0
        if dd > mdd:
            mdd = dd
        if i % stp == 0 or i == len(combined_trades) - 1:
            p_curve.append({"t": et, "eq": round(eq, 2), "pips": round(cp, 1), "dd": round(dd, 2)})

    report["portfolio"] = {
        "trades": len(combined_trades),
        "winRate": round(100.0 * wins / len(combined_trades), 2) if combined_trades else 0.0,
        "netPips": round(cp, 1),
        "profitFactor": round(gp / gl, 2) if gl > 0 else 0.0,
        "finalBalance": round(eq, 2),
        "netReturnPct": round((eq - 10000.0) / 100.0, 2),
        "maxDdPct": round(mdd, 2),
        "oosTrades": oos_trades_total,
        "oosNetPips": round(oos_pips_total, 1),
        "equityCurve": p_curve,
    }

    out_path = os.path.join(DATA_DIR, "benchmark_report.json")
    with open(out_path, "w") as f:
        json.dump(report, f)
    print(f"\nSaved {out_path} ({os.path.getsize(out_path)/1024:.1f} KB) in {time.time() - t0:.1f}s", flush=True)


if __name__ == "__main__":
    main()
