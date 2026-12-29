#!/usr/bin/env python3
"""Walk-forward MTF v10 optimizer (10-Pip Step Trailing SL + Dynamic Runner TP + Valid-Setup Continuation Re-Entry) on IS 2022-2024 -> Unseen OOS 2025-2026 (through 2026-12-26)."""
import array
from concurrent.futures import ProcessPoolExecutor
import ctypes
import datetime
import gzip
import json
import math
import os
import random
import time

ROOT = "/home/antigravity"
DATA_DIR = os.path.join(ROOT, "data")
LIB_PATH = os.path.join(ROOT, "research", "fast_bt.so")

TS_2022 = int(datetime.datetime(2022, 1, 1, tzinfo=datetime.timezone.utc).timestamp())
TS_2025 = int(datetime.datetime(2025, 1, 1, tzinfo=datetime.timezone.utc).timestamp())
TS_2026 = int(datetime.datetime(2026, 1, 1, tzinfo=datetime.timezone.utc).timestamp())
TS_END = int(datetime.datetime(2026, 12, 27, tzinfo=datetime.timezone.utc).timestamp())  # inclusive of 2026-12-26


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
        ("max_stretch_atr_m15", ctypes.c_double),
        ("range_trend_guard", ctypes.c_int32),
        ("reinvest_pct", ctypes.c_double),
        ("daily_profit_target_pct", ctypes.c_double),
        ("max_risk_dollars", ctypes.c_double),
        ("strategy_type", ctypes.c_int32),
        ("start_utc", ctypes.c_uint32),
        ("end_utc", ctypes.c_uint32),
        ("use_trailing", ctypes.c_int32),
        ("trail_start_pips", ctypes.c_double),
        ("trail_dist_pips", ctypes.c_double),
        ("trail_step_pips", ctypes.c_double),
        ("trail_extend_tp", ctypes.c_int32),
        ("use_reentry", ctypes.c_int32),
        ("reentry_window_bars", ctypes.c_int32),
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
        ("year_pips", ctypes.c_double * 5),
        ("year_trades", ctypes.c_int32 * 5),
        ("year_pf", ctypes.c_double * 5),
        ("year_gp", ctypes.c_double * 5),
        ("year_gl", ctypes.c_double * 5),
        ("year_wins", ctypes.c_int32 * 5),
        ("year_dd_pct", ctypes.c_double * 5),
        ("trading_days", ctypes.c_int32),
        ("daily_return_on_base_pct", ctypes.c_double),
        ("avg_daily_equity_pct", ctypes.c_double),
        ("trail_trades", ctypes.c_int32),
        ("reentry_trades", ctypes.c_int32),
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
    au = array.array("I")
    au.frombytes(raw)
    ai = array.array("i")
    ai.frombytes(raw)
    ts_buf = au[0::5]
    o_buf = ai[1::5]
    h_buf = ai[2::5]
    l_buf = ai[3::5]
    c_buf = ai[4::5]
    t_arr = (ctypes.c_uint32 * n).from_buffer(ts_buf)
    o_arr = (ctypes.c_int32 * n).from_buffer(o_buf)
    h_arr = (ctypes.c_int32 * n).from_buffer(h_buf)
    l_arr = (ctypes.c_int32 * n).from_buffer(l_buf)
    c_arr = (ctypes.c_int32 * n).from_buffer(c_buf)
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
    p.max_daily_loss_pct = float(cfg.get("maxDailyLossPct", 4.5))
    p.tp_pips = float(cfg.get("tpPips", 30.0))
    p.sl_pips = float(cfg.get("slPips", 20.0))
    p.use_be = int(cfg.get("useBreakEven", 0))
    p.be_trigger_pips = float(cfg.get("beTriggerPips", 20.0))
    p.be_lock_pips = float(cfg.get("beLockPips", 2.0))
    p.spread_pips = float(spread_pips)
    p.slippage_pips = float(slip_pips)
    p.risk_pct = float(cfg.get("riskPct", 1.0))
    p.initial_balance = float(cfg.get("initialBalance", 10000.0))
    p.max_positions = int(cfg.get("maxPositions", 4))
    p.min_entry_spacing_bars = int(cfg.get("minEntrySpacingBars", 2))
    p.min_slot_dist_pips = float(cfg.get("minSlotDistPips", 2.0))
    p.eval_every_m1 = int(cfg.get("evalEveryM1", 1))
    p.max_m1_range_pips = float(cfg.get("maxM1RangePips", 16.0))
    p.range_max_er_m15 = float(cfg.get("rangeMaxErM15", 0.26))
    p.range_stretch_atr_m15 = float(cfg.get("rangeStretchAtrM15", 1.6))
    p.max_atr_m3_bps = float(cfg.get("maxAtrM3Bps", 0.0))
    p.max_stretch_atr_m15 = float(cfg.get("maxStretchAtrM15", 3.2))
    p.range_trend_guard = int(cfg.get("rangeTrendGuard", 1))
    p.reinvest_pct = float(cfg.get("reinvestPct", 100.0))
    p.daily_profit_target_pct = float(cfg.get("dailyProfitTargetPct", 0.0))
    p.max_risk_dollars = float(cfg.get("maxRiskDollars", 0.0))
    p.strategy_type = int(strategy_type)
    p.start_utc = int(start_utc)
    p.end_utc = int(end_utc)
    p.use_trailing = int(cfg.get("useTrailing", 0))
    p.trail_start_pips = float(cfg.get("trailStartPips", 25.0))
    p.trail_dist_pips = float(cfg.get("trailDistPips", 10.0))
    p.trail_step_pips = float(cfg.get("trailStepPips", 10.0))
    p.trail_extend_tp = int(cfg.get("trailExtendTp", 1))
    p.use_reentry = int(cfg.get("useReEntry", 0))
    p.reentry_window_bars = int(cfg.get("reEntryWindowBars", 90))
    return p


def score_is(m: Metrics, sym: str, relaxed: bool = False) -> float:
    yp = [m.year_pips[k] for k in range(3)]
    pos_yrs = sum(1 for x in yp if x > 0)
    if pos_yrs < 2 or m.net_pips <= 0:
        return -1.0
    min_yr = min(yp)
    if sym in ("USDCAD", "GBPJPY", "EURJPY", "AUDJPY"):
        min_pf = 1.08 if relaxed else 1.13
        lim_yr = -180.0 if relaxed else -120.0
        max_dd = 920.0 if relaxed else 850.0
        min_cal = 1.50 if relaxed else 1.80
        if m.trades < 450 or m.profit_factor < min_pf or min_yr < lim_yr or m.max_dd_pips > max_dd:
            return -1.0
        cal = m.net_pips / max(160.0, m.max_dd_pips)
        if cal < min_cal:
            return -1.0
        return (m.profit_factor - 1.0) * (cal ** 1.45) * (min(m.trades, 950) ** 0.45) * (1.8 if pos_yrs == 3 else 1.0)
    min_t = 115 if sym in ("AUDUSD", "EURGBP", "NZDUSD") else (450 if sym == "EURUSD" else 240)
    min_pf = 1.08 if relaxed else 1.10
    max_dd = 620.0 if relaxed else 560.0
    if m.trades < min_t or m.profit_factor < min_pf or m.max_dd_pips > max_dd:
        return -1.0
    cal = m.net_pips / max(150.0, m.max_dd_pips)
    return (m.profit_factor - 1.0) * (cal ** 1.40) * (min(m.trades, 900) ** 0.45) * (2.0 if pos_yrs == 3 else 1.0)


def candidate_configs(sym: str):
    cfgs = []
    horizons = [(50, 200, 20, 80), (24, 96, 12, 48)]
    if sym == "XAUUSD":
        atr_pairs = [(7.8, 4.3), (8.2, 4.3)]
        min_atr, max_m1_rng = 1.0, 18.0
        slot_profiles = [(3, 4, 4.0, 1)]
        modes = [0, 3]
        bes = [(1, 16.0, 2.0), (1, 17.0, 2.0)]
        stretches = [1.0, 1.1]
        rsis = [38.0]
        tols = [0.0]
        max_ers = [0.42]
        range_er, range_delta = 0.24, 0.20
    elif sym == "EURGBP":
        atr_pairs = [(2.2, 0.0), (2.6, 0.0)]
        min_atr, max_m1_rng = 0.2, 10.0
        slot_profiles = [(2, 5, 3.5, 1)]
        modes = [0, 3]
        bes = [(1, 14.0, 1.5)]
        stretches = [1.4, 1.5, 1.7]
        rsis = [33.0, 35.0]
        tols = [0.0, 0.25]
        max_ers = [0.42]
        range_er, range_delta = 0.22, 0.20
    elif sym == "EURUSD":
        atr_pairs = [(3.0, 0.0), (3.6, 0.0)]
        min_atr, max_m1_rng = 0.4, 14.0
        slot_profiles = [(2, 5, 3.5, 1)]
        modes = [5, 0]
        bes = [(1, 18.0, 2.0), (0, 20.0, 2.0)]
        stretches = [1.1, 1.2]
        rsis = [36.0, 38.0]
        tols = [0.0, 0.25]
        max_ers = [0.42]
        range_er, range_delta = 0.24, 0.20
    elif sym in ("AUDUSD", "NZDUSD"):
        if sym == "AUDUSD":
            atr_pairs = [(3.0, 0.0), (3.2, 0.0)]
            min_atr, max_m1_rng = 0.4, 14.0
            bes = [(1, 15.0, 1.5)]
            stretches = [1.5, 1.7]
            rsis = [33.0, 37.0]
        else:
            atr_pairs = [(3.2, 0.0), (3.4, 0.0)]
            min_atr, max_m1_rng = 0.3, 12.0
            bes = [(1, 14.0, 1.5)]
            stretches = [1.5, 1.6, 1.7]
            rsis = [33.0, 36.0]
        slot_profiles = [(2, 5, 3.5, 1)]
        modes = [0, 3]
        tols = [0.0]
        max_ers = [0.42]
        range_er, range_delta = 0.22, 0.25
    elif sym in ("GBPUSD", "USDCHF"):
        atr_pairs = [(4.8, 0.0), (5.2, 0.0)]
        min_atr, max_m1_rng = 0.3, 16.0
        slot_profiles = [(2, 4, 3.5, 1)]
        modes = [3, 0]
        bes = [(0, 20.0, 2.0), (1, 15.0, 1.5), (1, 17.0, 2.0)]
        stretches = [1.4, 1.5]
        rsis = [35.0, 36.0]
        tols = [0.15, 0.25]
        max_ers = [0.45]
        range_er, range_delta = 0.24, 0.20
    elif sym == "EURCHF":
        horizons = [(50, 200, 20, 80), (24, 96, 12, 48), (12, 48, 8, 32)]
        atr_pairs = [(3.6, 0.0), (4.5, 0.0)]
        min_atr, max_m1_rng = 0.3, 16.0
        slot_profiles = [(3, 3, 2.5, 1), (2, 4, 3.0, 1)]
        modes = [0, 3]
        bes = [(0, 20.0, 2.0)]
        stretches = [1.4, 1.7]
        rsis = [35.0, 39.0]
        tols = [0.0, 0.25]
        max_ers = [0.42, 0.55]
        range_er, range_delta = 0.24, 0.20
    elif sym in ("USDJPY", "CADJPY"):
        horizons = [(50, 200, 20, 80), (24, 96, 12, 48), (12, 48, 8, 32)]
        if sym == "USDJPY":
            atr_pairs = [(4.5, 0.0), (5.5, 0.0)]
            min_atr, max_m1_rng = 0.6, 16.0
            slot_profiles = [(2, 5, 3.5, 1), (3, 3, 2.5, 1)]
            modes = [0, 3]
            stretches = [1.1, 1.4]
            rsis = [33.0, 36.0]
            max_ers = [0.45]
        else:
            atr_pairs = [(5.5, 0.0), (7.0, 4.8)]
            min_atr, max_m1_rng = 0.6, 16.0
            slot_profiles = [(2, 4, 3.0, 1)]
            modes = [0, 3, 6]
            stretches = [1.1, 1.4, 1.7]
            rsis = [35.0, 39.0]
            max_ers = [0.45, 1.0]
        bes = [(0, 20.0, 2.0), (1, 15.0, 1.5), (1, 17.0, 2.0)]
        tols = [0.0, 0.25]
        range_er, range_delta = 0.24, 0.20
    else:  # USDCAD, GBPJPY, EURJPY, AUDJPY
        horizons = [(50, 200, 20, 80), (24, 96, 12, 48), (12, 48, 8, 32)]
        if sym == "GBPJPY":
            atr_pairs = [(8.0, 0.0), (9.5, 5.2)]
            min_atr, max_ers = 0.8, [0.45, 0.58]
        elif sym in ("EURJPY", "AUDJPY"):
            atr_pairs = [(5.5, 0.0), (7.0, 4.8)]
            min_atr, max_ers = 0.6, [0.45, 1.0]
        else:
            atr_pairs = [(3.6, 0.0), (5.2, 0.0)]
            min_atr, max_ers = 0.4, [0.44, 0.52]
        max_m1_rng = 16.0
        slot_profiles = [(3, 3, 2.5, 1), (4, 2, 2.0, 1)]
        modes = [0, 3, 6, 7]
        bes = [(0, 20.0, 2.0), (1, 16.0, 2.0)]
        stretches = [0.95, 1.35, 1.65]
        rsis = [36.0, 41.0]
        tols = [0.0, 0.25]
        range_er, range_delta = 0.26, 0.15

    for (m30f, m30s, m15f, m15s) in horizons:
        for (max_pos, spacing, dist, ev) in slot_profiles:
            for (ube, bet, bel) in bes:
                for mode in modes:
                    for (max_a, max_bps) in atr_pairs:
                        for st in stretches:
                            for rsi_th in rsis:
                                for max_er in max_ers:
                                    for tol in tols:
                                        cfgs.append({
                                            "emaFastM30": m30f, "emaSlowM30": m30s, "minSlopeM30Pips": 0.0,
                                            "emaFastM15": m15f, "emaSlowM15": m15s, "m15TrendTolAtr": tol,
                                            "minErM15": 0.28, "maxErM15": max_er,
                                            "emaFastM3": 9, "emaSlowM3": 21,
                                            "minAtrM3Pips": min_atr, "maxAtrM3Pips": max_a,
                                            "maxAtrM3Bps": max_bps,
                                            "entryMode": mode, "stretchAtrM15": st, "oversoldRsiM3": rsi_th,
                                            "donchianBarsM3": 20, "maxBoxAtrM15": 3.5,
                                            "emaFastM1": 9, "minBodyRatioM1": 0.0, "requireM1MicroBreak": 0,
                                            "sessionStartUtc": 0, "sessionEndUtc": 24,
                                            "cooldownBars": 0, "maxDailyLossPct": 0.0,
                                            "tpPips": 30.0, "slPips": 20.0,
                                            "useBreakEven": ube, "beTriggerPips": bet, "beLockPips": bel,
                                            "riskPct": 1.0, "initialBalance": 10000.0,
                                            "maxPositions": max_pos, "minEntrySpacingBars": spacing,
                                            "minSlotDistPips": dist, "evalEveryM1": ev,
                                            "maxM1RangePips": max_m1_rng,
                                            "rangeMaxErM15": range_er, "rangeStretchAtrM15": round(st + range_delta, 2),
                                            "maxStretchAtrM15": 3.2,
                                            "rangeTrendGuard": 1,
                                            "reinvestPct": 100.0,
                                            "dailyProfitTargetPct": 0.0,
                                            "useTrailing": 1,
                                            "trailStartPips": 28.0,
                                            "trailDistPips": 10.0,
                                            "trailStepPips": 10.0,
                                            "trailExtendTp": 1,
                                            "useReEntry": 1,
                                            "reEntryWindowBars": 90,
                                        })
    return cfgs


def metrics_to_dict(m: Metrics) -> dict:
    years = {}
    for yi, yr in enumerate([2022, 2023, 2024, 2025, 2026]):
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
        "trailTrades": int(m.trail_trades),
        "reEntryTrades": int(m.reentry_trades),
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
        "tradingDays": int(m.trading_days),
        "tradesPerDay": round(int(m.trades) / max(1, int(m.trading_days)), 2),
        "dailyReturnOnBasePct": round(float(m.daily_return_on_base_pct), 3),
        "avgDailyEquityPct": round(float(m.avg_daily_equity_pct), 3),
        "byYear": years,
    }


def analyze_trades(trades_arr, n_trades: int, initial_balance: float = 10000.0):
    monthly = {str(y): [0.0] * 12 for y in [2022, 2023, 2024, 2025, 2026]}
    monthly_counts = {str(y): [0] * 12 for y in [2022, 2023, 2024, 2025, 2026]}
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
    reasons = ["SL", "TP", "BE", "TRAIL", "EOD"]
    kinds = ["CalmSnap", "ImpulseBO", "RangeRevert", "Baseline", "WickSnap", "TrendPull", "ReEntry"]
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
            "reason": reasons[tr.exit_reason] if 0 <= tr.exit_reason < 5 else "OTHER",
            "setup": kinds[tr.setup_kind] if 0 <= tr.setup_kind < 7 else "MTF",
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
    """Average IS PF across slight perturbations of stretchAtrM15 (+-0.15) and maxAtrM3Pips/Bps."""
    pfs = []
    m_tmp = Metrics()
    use_bps = cfg.get("maxAtrM3Bps", 0.0) > 0.0
    deltas = [-0.25, 0.25] if use_bps else [-0.5, 0.5]
    range_delta = round(cfg["rangeStretchAtrM15"] - cfg["stretchAtrM15"], 2)
    for dz in [-0.15, 0.15]:
        for da in deltas:
            nc = dict(cfg)
            nc["stretchAtrM15"] = max(0.8, round(cfg["stretchAtrM15"] + dz, 2))
            nc["rangeStretchAtrM15"] = round(nc["stretchAtrM15"] + range_delta, 2)
            if use_bps:
                nc["maxAtrM3Bps"] = max(2.5, round(cfg["maxAtrM3Bps"] + da, 2))
            else:
                nc["maxAtrM3Pips"] = max(2.5, round(cfg["maxAtrM3Pips"] + da, 2))
            p = make_params(nc, spread, slip, start_utc=TS_2022, end_utc=TS_2025, strategy_type=0)
            lib.run_backtest(ds, ctypes.byref(p), ctypes.byref(m_tmp), None, 0)
            if m_tmp.trades >= 100:
                pfs.append(m_tmp.profit_factor)
    return sum(pfs) / len(pfs) if pfs else 1.0


def select_is_winner(sym: str, meta: dict):
    """Pass 1: strictly In-Sample (2022-2024) optimization with zero OOS peeking."""
    spread = meta["defaultSpreadPips"]
    slip = meta["slippagePips"]
    ds, n_bars = load_dataset(sym, meta)
    cfgs = candidate_configs(sym)
    m_tmp = Metrics()
    viable = []
    t_opt = time.time()

    for cfg in cfgs:
        p_is = make_params(cfg, spread, slip, start_utc=TS_2022, end_utc=TS_2025, strategy_type=0)
        lib.run_backtest(ds, ctypes.byref(p_is), ctypes.byref(m_tmp), None, 0)
        sc = score_is(m_tmp, sym, relaxed=False)
        if sc > 0:
            viable.append((sc, cfg, metrics_to_dict(m_tmp)))

    if not viable:
        for cfg in cfgs:
            rc = dict(cfg)
            rc["trailStartPips"] = 22.0
            rc["trailExtendTp"] = 0
            p_is = make_params(rc, spread, slip, start_utc=TS_2022, end_utc=TS_2025, strategy_type=0)
            lib.run_backtest(ds, ctypes.byref(p_is), ctypes.byref(m_tmp), None, 0)
            sc = score_is(m_tmp, sym, relaxed=False)
            if sc > 0:
                viable.append((sc, rc, metrics_to_dict(m_tmp)))

    used_relaxed = False
    if not viable:
        used_relaxed = True
        for cfg in cfgs:
            p_is = make_params(cfg, spread, slip, start_utc=TS_2022, end_utc=TS_2025, strategy_type=0)
            lib.run_backtest(ds, ctypes.byref(p_is), ctypes.byref(m_tmp), None, 0)
            sc = score_is(m_tmp, sym, relaxed=True)
            if sc > 0:
                viable.append((sc, cfg, metrics_to_dict(m_tmp)))

    viable.sort(key=lambda x: x[0], reverse=True)

    # Pass 1a-refine: strictly IS (2022-2024) step-trail trigger & 2-step runner TP selection (dist=10, step=10, reEntry=1)
    refined = []
    refine_grid = ((22.0, 0), (25.0, 1), (28.0, 1), (29.0, 0))
    for _, base_cfg, _ in viable[:24]:
        for t_start, ext_tp in refine_grid:
            rc = dict(base_cfg)
            rc["trailStartPips"] = t_start
            rc["trailExtendTp"] = ext_tp
            p_is = make_params(rc, spread, slip, start_utc=TS_2022, end_utc=TS_2025, strategy_type=0)
            lib.run_backtest(ds, ctypes.byref(p_is), ctypes.byref(m_tmp), None, 0)
            sc = score_is(m_tmp, sym, relaxed=used_relaxed)
            if sc > 0:
                refined.append((sc, rc, metrics_to_dict(m_tmp)))
    refined.sort(key=lambda x: x[0], reverse=True)
    pool = refined if refined else viable

    rescored = []
    for sc, cfg, is_d in pool[:12]:
        nb_pf = neighbor_stability(ds, cfg, spread, slip)
        robust_sc = sc * (0.4 + 0.6 * min(nb_pf, 1.4))
        rescored.append((robust_sc, nb_pf, cfg, is_d))
    rescored.sort(key=lambda x: x[0], reverse=True)

    if not rescored:
        lib.dataset_free(ds)
        return sym, None, 0.0, None, n_bars, len(cfgs)

    _, best_nb_pf, best_cfg, best_is = rescored[0]
    print(
        f"[{sym}] Pass1 IS done in {time.time() - t_opt:.1f}s ({len(cfgs)} cfgs, viable={len(viable)}) | "
        f"mode={best_cfg['entryMode']} h=({best_cfg['emaFastM30']}/{best_cfg['emaSlowM30']}) mp={best_cfg['maxPositions']} "
        f"sp={best_cfg['minEntrySpacingBars']} d={best_cfg['minSlotDistPips']} tol={best_cfg['m15TrendTolAtr']} "
        f"maxA={best_cfg['maxAtrM3Pips']} bps={best_cfg['maxAtrM3Bps']} z={best_cfg['stretchAtrM15']} "
        f"rsi={best_cfg['oversoldRsiM3']} er<={best_cfg['maxErM15']} "
        f"be={best_cfg['useBreakEven']}@{best_cfg['beTriggerPips']}/{best_cfg['beLockPips']} "
        f"trail={best_cfg['useTrailing']}@{best_cfg['trailStartPips']}/{best_cfg['trailDistPips']}/{best_cfg['trailStepPips']} "
        f"re={best_cfg['useReEntry']} nbPF={best_nb_pf:.2f} | "
        f"IS={best_is['trades']}t (re={best_is['reEntryTrades']}, tr={best_is['trailTrades']}, {best_is['tradesPerDay']:.2f}/d) "
        f"PF={best_is['profitFactor']} {best_is['netPips']:+.0f}p DDp={best_is['maxDdPips']:.0f}p",
        flush=True,
    )
    lib.dataset_free(ds)
    return sym, best_cfg, round(float(best_nb_pf), 2), best_is, n_bars, len(cfgs)


def capture_is_trades(sym: str, meta: dict, cfg: dict):
    """Capture strictly In-Sample (2022-2024) 8-tuple trade records for Pass 1b portfolio risk calibration."""
    max_trades = 150000
    trades_buf = (TradeRec * max_trades)()
    ds, _ = load_dataset(sym, meta)
    p_is = make_params(cfg, meta["defaultSpreadPips"], meta["slippagePips"], start_utc=TS_2022, end_utc=TS_2025, strategy_type=0)
    m_is = Metrics()
    n_is = lib.run_backtest(ds, ctypes.byref(p_is), ctypes.byref(m_is), trades_buf, max_trades)
    out = []
    for i in range(min(n_is, max_trades)):
        tr = trades_buf[i]
        out.append((int(tr.entry_t), int(tr.exit_t), sym, int(tr.dir), float(tr.pips), 1.0, int(tr.exit_reason), int(tr.hold_bars)))
    lib.dataset_free(ds)
    return sym, out


def evaluate_frozen_symbol(sym: str, meta: dict, frozen_cfg: dict, best_nb_pf: float):
    """Pass 2: evaluate frozen IS-calibrated config across full 2022-2026, IS, OOS 2025-2026, OOS 2025, OOS 2026, and naive M1 baselines."""
    max_trades = 150000
    trades_buf = (TradeRec * max_trades)()
    spread = meta["defaultSpreadPips"]
    slip = meta["slippagePips"]
    ds, n_bars = load_dataset(sym, meta)

    p_full = make_params(frozen_cfg, spread, slip, start_utc=TS_2022, end_utc=TS_END, strategy_type=0)
    m_full = Metrics()
    n_full = lib.run_backtest(ds, ctypes.byref(p_full), ctypes.byref(m_full), trades_buf, max_trades)
    full_d = metrics_to_dict(m_full)
    analytics = analyze_trades(trades_buf, min(n_full, max_trades), 10000.0)

    tp_cnt = 0
    trail_cnt = 0
    be_cnt = 0
    sl_cnt = 0
    re_cnt = int(m_full.reentry_trades)
    sym_trades = []
    for i in range(min(n_full, max_trades)):
        tr = trades_buf[i]
        er = int(tr.exit_reason)
        if er == 1:
            tp_cnt += 1
        elif er == 3:
            trail_cnt += 1
        elif er == 2:
            be_cnt += 1
        elif er == 0:
            sl_cnt += 1
        sym_trades.append((int(tr.entry_t), int(tr.exit_t), sym, int(tr.dir), float(tr.pips), float(frozen_cfg["riskPct"]), er, int(tr.hold_bars)))
    full_d["tpTrades"] = tp_cnt
    full_d["trailTrades"] = trail_cnt
    full_d["beTrades"] = be_cnt
    full_d["slTrades"] = sl_cnt
    full_d["reEntryTrades"] = re_cnt

    p_is_final = make_params(frozen_cfg, spread, slip, start_utc=TS_2022, end_utc=TS_2025, strategy_type=0)
    m_is_final = Metrics()
    lib.run_backtest(ds, ctypes.byref(p_is_final), ctypes.byref(m_is_final), None, 0)

    p_oos_final = make_params(frozen_cfg, spread, slip, start_utc=TS_2025, end_utc=TS_END, strategy_type=0)
    m_oos_final = Metrics()
    lib.run_backtest(ds, ctypes.byref(p_oos_final), ctypes.byref(m_oos_final), None, 0)

    p_oos25 = make_params(frozen_cfg, spread, slip, start_utc=TS_2025, end_utc=TS_2026, strategy_type=0)
    m_oos25 = Metrics()
    lib.run_backtest(ds, ctypes.byref(p_oos25), ctypes.byref(m_oos25), None, 0)

    p_oos26 = make_params(frozen_cfg, spread, slip, start_utc=TS_2026, end_utc=TS_END, strategy_type=0)
    m_oos26 = Metrics()
    lib.run_backtest(ds, ctypes.byref(p_oos26), ctypes.byref(m_oos26), None, 0)

    # Head-to-head Baselines (same 5-year data, same spread/slip, same 30 TP / 20 SL, single slot, 1% compounded risk)
    baselines = {}
    for st_id, st_key, st_name in [
        (1, "ema_m1", "M1 EMA(9/21) Crossover (No MTF)"),
        (2, "rsi_m1", "M1 RSI(14) Mean-Reversion (30/70)"),
        (3, "m1_m15", "M1 + M15 Trend Only (Ablation)"),
    ]:
        base_cfg = dict(frozen_cfg)
        base_cfg["riskPct"] = 1.0
        base_cfg["reinvestPct"] = 100.0
        base_cfg["useTrailing"] = 0
        base_cfg["useReEntry"] = 0
        pb = make_params(base_cfg, spread, slip, start_utc=TS_2022, end_utc=TS_END, strategy_type=st_id)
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
        f"[{sym}] >> FROZEN v10 (risk={frozen_cfg['riskPct']:.2f}%, be={frozen_cfg['useBreakEven']}@{frozen_cfg['beTriggerPips']}/{frozen_cfg['beLockPips']}, "
        f"trail={frozen_cfg['useTrailing']}@{frozen_cfg['trailStartPips']}/{frozen_cfg['trailDistPips']}/{frozen_cfg['trailStepPips']}, re={frozen_cfg['useReEntry']}): "
        f"FULL={full_d['trades']}t (re={re_cnt}, {full_d['tradesPerDay']:.2f}/d, {full_d['activeHours']}/24h) WR={full_d['winRate']}% PF={full_d['profitFactor']} "
        f"Net={full_d['netPips']:+.1f}p ({full_d['netReturnPct']:+.2f}%) DailyBase={full_d['dailyReturnOnBasePct']:+.3f}% MaxDD={full_d['maxDdPct']}% "
        f"| TP/TR/BE/SL={tp_cnt}/{trail_cnt}/{be_cnt}/{sl_cnt} "
        f"| IS={m_is_final.trades}t PF={m_is_final.profit_factor:.2f} {m_is_final.net_pips:+.0f}p "
        f"| OOS25-26={m_oos_final.trades}t PF={m_oos_final.profit_factor:.2f} {m_oos_final.net_pips:+.0f}p "
        f"(25:{m_oos25.net_pips:+.0f}p, 26:{m_oos26.net_pips:+.0f}p)",
        flush=True,
    )

    alt_mode = None
    if sym == "XAUUSD":
        alt_pip = meta["altPipSize"]
        alt_spread = meta["altDefaultSpreadPips"]
        alt_slip = meta["altSlippagePips"]
        lib.dataset_set_pip_size(ds, alt_pip)
        p_alt = make_params(frozen_cfg, alt_spread, alt_slip, start_utc=TS_2022, end_utc=TS_END, strategy_type=0)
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
        "preset": frozen_cfg,
        "full": full_d,
        "inSample": metrics_to_dict(m_is_final),
        "outOfSample": metrics_to_dict(m_oos_final),
        "outOfSample2025": metrics_to_dict(m_oos25),
        "outOfSample2026": metrics_to_dict(m_oos26),
        "baselines": baselines,
        "analytics": analytics,
    }
    if alt_mode:
        sym_report["altPipMode001"] = alt_mode

    lib.dataset_free(ds)
    return sym, sym_report, sym_trades


def simulate_shared_portfolio(
    trades_all: list,
    initial_balance: float = 10000.0,
    reinvest_pct: float = 100.0,
    max_daily_loss_pct: float = 4.5,
    max_account_slots: int = 12,
    trading_days: int = 1298,
    record_curve: bool = True,
):
    """Exact chronological shared-account 14-pair simulator with 5 companion risk tiers and full equity curves."""
    trades_sorted = sorted(trades_all, key=lambda x: (x[0], x[1], x[2]))

    active_exits = []
    events = []
    for idx, tr in enumerate(trades_sorted):
        ent_t, ext_t, sym, direction, pips, risk_pct, exit_reason, hold_bars = tr
        active_exits = [et for et in active_exits if et > ent_t]
        if len(active_exits) >= max_account_slots:
            continue
        active_exits.append(ext_t)
        events.append((ent_t, ext_t, sym, direction, pips, risk_pct, exit_reason, hold_bars))

    evq = []
    for i, ev in enumerate(events):
        evq.append((ev[0], 0, i))
        evq.append((ev[1], 1, i))
    evq.sort(key=lambda x: (x[0], x[1]))

    def run_sizing_pass(eff_reinvest_pct: float, keep_curve: bool, max_risk_dollars: float = 0.0, tier_label: str = ""):
        bal = initial_balance
        pk = bal
        mdd = 0.0
        cum_pips = 0.0
        pk_pips = 0.0
        mdd_pips = 0.0
        gp = 0.0
        gl = 0.0
        wins = 0
        tp_cnt = 0
        trail_cnt = 0
        be_cnt = 0
        sl_cnt = 0
        sum_hold_mins = 0
        consec_losses = 0
        max_consec_losses = 0
        accepted = 0
        oos_trades = 0
        oos_pips = 0.0
        oos25_trades = 0
        oos25_pips = 0.0
        oos26_trades = 0
        oos26_pips = 0.0
        oos_start_bal = None
        oos26_start_bal = None
        cur_day = -1
        day_start_bal = bal
        day_pnl = 0.0
        day_end_bal = {}
        risk_dollars_map = {}
        curve_raw = []

        for ts, kind, i in evq:
            dk = ts // 86400
            if dk != cur_day:
                cur_day = dk
                day_start_bal = bal
                day_pnl = 0.0
            if oos_start_bal is None and ts >= TS_2025:
                oos_start_bal = bal
            if oos26_start_bal is None and ts >= TS_2026:
                oos26_start_bal = bal

            if kind == 0:
                if max_daily_loss_pct > 0.0 and day_start_bal > 0.0 and day_pnl <= -day_start_bal * (max_daily_loss_pct / 100.0):
                    risk_dollars_map[i] = 0.0
                    continue
                sizing_eq = bal
                if eff_reinvest_pct < 99.999 and bal > initial_balance:
                    sizing_eq = initial_balance + (max(0.0, eff_reinvest_pct) / 100.0) * (bal - initial_balance)
                rd = sizing_eq * (events[i][5] / 100.0)
                if max_risk_dollars > 0.0 and rd > max_risk_dollars:
                    rd = max_risk_dollars
                risk_dollars_map[i] = rd
            else:
                rd = risk_dollars_map.get(i, 0.0)
                if rd <= 0.0:
                    continue
                pips = events[i][4]
                er = events[i][6]
                hb = events[i][7]
                pnl = rd * (pips / 20.0)
                bal += pnl
                day_pnl += pnl
                accepted += 1
                sum_hold_mins += hb
                cum_pips += pips
                if er == 1:
                    tp_cnt += 1
                elif er == 3:
                    trail_cnt += 1
                elif er == 2:
                    be_cnt += 1
                elif er == 0:
                    sl_cnt += 1
                if pips > 0:
                    gp += pips
                    wins += 1
                    consec_losses = 0
                else:
                    gl -= pips
                    consec_losses += 1
                    if consec_losses > max_consec_losses:
                        max_consec_losses = consec_losses
                ent_ts = events[i][0]
                if ent_ts >= TS_2025:
                    oos_trades += 1
                    oos_pips += pips
                    if ent_ts < TS_2026:
                        oos25_trades += 1
                        oos25_pips += pips
                    else:
                        oos26_trades += 1
                        oos26_pips += pips
                if bal > pk:
                    pk = bal
                dd = (pk - bal) / pk * 100.0 if pk > 0 else 0.0
                if dd > mdd:
                    mdd = dd
                if cum_pips > pk_pips:
                    pk_pips = cum_pips
                ddp = pk_pips - cum_pips
                if ddp > mdd_pips:
                    mdd_pips = ddp
                day_end_bal[dk] = bal
                if keep_curve:
                    curve_raw.append((ts, bal, cum_pips, dd))

        prev_b = initial_balance
        daily_eq_rets = []
        prof_days = 0
        for dk in sorted(day_end_bal.keys()):
            r = (day_end_bal[dk] - prev_b) / prev_b * 100.0 if prev_b > 0 else 0.0
            daily_eq_rets.append(r)
            if r > 0:
                prof_days += 1
            prev_b = day_end_bal[dk]

        net_ret_pct = (bal - initial_balance) / initial_balance * 100.0
        avg_daily_profit_pct = net_ret_pct / trading_days
        avg_daily_profit_dollars = (bal - initial_balance) / trading_days
        avg_daily_eq_pct = sum(daily_eq_rets) / trading_days
        geo_daily_pct = ((bal / initial_balance) ** (1.0 / trading_days) - 1.0) * 100.0 if (bal > 0.0 and initial_balance > 0.0 and trading_days > 0) else -100.0
        oos_ret_pct = ((bal - oos_start_bal) / oos_start_bal * 100.0) if (oos_start_bal and oos_start_bal > 0) else 0.0
        oos_daily_pct = oos_ret_pct / 518.0
        oos25_ret_pct = ((oos26_start_bal - oos_start_bal) / oos_start_bal * 100.0) if (oos_start_bal and oos26_start_bal and oos_start_bal > 0) else 0.0
        oos26_ret_pct = ((bal - oos26_start_bal) / oos26_start_bal * 100.0) if (oos26_start_bal and oos26_start_bal > 0) else 0.0

        curve = [{"t": TS_2022, "eq": initial_balance, "pips": 0.0, "dd": 0.0}]
        if keep_curve and curve_raw:
            stp = max(1, len(curve_raw) // 220)
            for idx_c, (ts_c, eq_c, cp_c, dd_c) in enumerate(curve_raw):
                if idx_c % stp == 0 or idx_c == len(curve_raw) - 1:
                    curve.append({"t": ts_c, "eq": round(eq_c, 2), "pips": round(cp_c, 1), "dd": round(dd_c, 2)})

        out = {
            "trades": accepted,
            "tradesPerDay": round(accepted / max(1, trading_days), 2),
            "winRate": round(100.0 * wins / accepted, 2) if accepted > 0 else 0.0,
            "netPips": round(cum_pips, 1),
            "profitFactor": round(gp / gl, 2) if gl > 0 else 0.0,
            "tpTrades": tp_cnt,
            "trailTrades": trail_cnt,
            "beTrades": be_cnt,
            "slTrades": sl_cnt,
            "avgHoldMins": round(sum_hold_mins / accepted, 1) if accepted > 0 else 0.0,
            "maxConsecLosses": max_consec_losses,
            "initialBalance": initial_balance,
            "finalBalance": round(bal, 2),
            "netReturnPct": round(net_ret_pct, 2),
            "maxDdPct": round(mdd, 2),
            "maxDdPips": round(mdd_pips, 1),
            "tradingDays": trading_days,
            "avgDailyProfitPct": round(avg_daily_profit_pct, 3),
            "avgDailyProfitDollars": round(avg_daily_profit_dollars, 2),
            "avgDailyEquityPct": round(avg_daily_eq_pct, 3),
            "geoDailyReturnPct": round(geo_daily_pct, 4),
            "oosTrades": oos_trades,
            "oosTradesPerDay": round(oos_trades / 518.0, 2),
            "oosNetPips": round(oos_pips, 1),
            "oosReturnPct": round(oos_ret_pct, 2),
            "oosDailyProfitPct": round(oos_daily_pct, 3),
            "oos2025": {"trades": oos25_trades, "netPips": round(oos25_pips, 1), "returnPct": round(oos25_ret_pct, 2)},
            "oos2026": {"trades": oos26_trades, "netPips": round(oos26_pips, 1), "returnPct": round(oos26_ret_pct, 2)},
            "profitableActiveDaysPct": round(100.0 * prof_days / len(daily_eq_rets), 1) if daily_eq_rets else 0.0,
            "reinvestPct": eff_reinvest_pct,
            "maxRiskDollars": max_risk_dollars,
            "equityCurve": curve,
        }
        if tier_label:
            out["label"] = tier_label
        return out

    vault = run_sizing_pass(reinvest_pct, keep_curve=record_curve, max_risk_dollars=0.0, tier_label="Full Compound (100%)")
    if record_curve:
        full_t = run_sizing_pass(100.0, keep_curve=True, max_risk_dollars=0.0, tier_label="Full Compound (100%)")
        ecn_cap = run_sizing_pass(100.0, keep_curve=True, max_risk_dollars=20000.0, tier_label="ECN 100-Lot Cap ($20k/tr)")
        half50 = run_sizing_pass(50.0, keep_curve=True, max_risk_dollars=0.0, tier_label="Half-Kelly (50% Reinvest)")
        vault20 = run_sizing_pass(20.0, keep_curve=True, max_risk_dollars=0.0, tier_label="Profit-Vault (20% Reinvest)")
        fixed = run_sizing_pass(0.0, keep_curve=True, max_risk_dollars=0.0, tier_label="Fixed-Base (0% Reinvest)")

        vault["tiers"] = {
            "full100": full_t,
            "ecn100Lot": ecn_cap,
            "half50": half50,
            "vault20": vault20,
            "fixed0": fixed,
        }

        vault["ecnCappedFinalBalance"] = ecn_cap["finalBalance"]
        vault["ecnCappedReturnPct"] = ecn_cap["netReturnPct"]
        vault["ecnCappedDailyProfitPct"] = ecn_cap["avgDailyProfitPct"]
        vault["ecnCappedMaxDdPct"] = ecn_cap["maxDdPct"]

        vault["half50FinalBalance"] = half50["finalBalance"]
        vault["half50ReturnPct"] = half50["netReturnPct"]
        vault["half50DailyProfitPct"] = half50["avgDailyProfitPct"]
        vault["half50MaxDdPct"] = half50["maxDdPct"]

        vault["vault20FinalBalance"] = vault20["finalBalance"]
        vault["vault20ReturnPct"] = vault20["netReturnPct"]
        vault["vault20DailyProfitPct"] = vault20["avgDailyProfitPct"]
        vault["vault20MaxDdPct"] = vault20["maxDdPct"]

        vault["fixedBaseFinalBalance"] = fixed["finalBalance"]
        vault["fixedBaseDailyProfitPct"] = fixed["avgDailyProfitPct"]
        vault["fixedBaseReturnPct"] = fixed["netReturnPct"]
        vault["fixedBaseMaxDdPct"] = fixed["maxDdPct"]

    vault["reinvestPct"] = reinvest_pct
    vault["maxDailyLossPct"] = max_daily_loss_pct
    vault["maxAccountSlots"] = max_account_slots
    return vault


def main():
    with open(os.path.join(DATA_DIR, "manifest.json"), "r") as f:
        manifest = json.load(f)

    # Preserve v8, v9 & v10.0 presets and history rows before overwriting benchmark_report.json
    prev_report_path = os.path.join(DATA_DIR, "benchmark_report.json")
    v8_presets = {}
    v9_presets = {}
    v10_0_presets = {}
    v9_hist_row = None
    v10_0_hist_row = None
    if os.path.exists(prev_report_path):
        try:
            with open(prev_report_path, "r") as f:
                prev_rep = json.load(f)
            if "legacyPresets" in prev_rep and "v8" in prev_rep["legacyPresets"]:
                v8_presets = prev_rep["legacyPresets"]["v8"]
            if "legacyPresets" in prev_rep and "v9" in prev_rep["legacyPresets"]:
                v9_presets = prev_rep["legacyPresets"]["v9"]
            elif str(prev_rep.get("version", "")).startswith("9"):
                for s_k, s_v in prev_rep.get("symbols", {}).items():
                    p_copy = dict(s_v["preset"])
                    p_copy["useTrailing"] = 0
                    p_copy["useReEntry"] = 0
                    v9_presets[s_k] = p_copy
            if "legacyPresets" in prev_rep and "v10_0" in prev_rep["legacyPresets"]:
                v10_0_presets = prev_rep["legacyPresets"]["v10_0"]
            elif str(prev_rep.get("version", "")) == "10.0":
                for s_k, s_v in prev_rep.get("symbols", {}).items():
                    v10_0_presets[s_k] = dict(s_v["preset"])
            for row in prev_rep.get("versionHistory", []):
                if row.get("version") == "v9.0":
                    v9_hist_row = dict(row)
                elif row.get("version") == "v10.0":
                    v10_0_hist_row = dict(row)
        except Exception as exc:
            print(f"[WARN] Could not load legacy v8/v9/v10.0 presets: {exc}", flush=True)

    t0 = time.time()
    syms = list(manifest["symbols"].keys())
    n_workers = min(8, os.cpu_count() or 4)
    print(f"=== Apex MTF Scalper v10.1 Training across {len(syms)} pairs ({n_workers} workers): {syms} ===", flush=True)

    # Pass 1: Strictly In-Sample (2022-2024) optimization per symbol
    is_results = {}
    with ProcessPoolExecutor(max_workers=n_workers) as ex:
        futs = [ex.submit(select_is_winner, sym, manifest["symbols"][sym]) for sym in syms]
        for fut in futs:
            sym, cfg, nb_pf, is_d, n_bars, n_cfgs = fut.result()
            is_results[sym] = (cfg, nb_pf, is_d)

    missing = [s for s in syms if is_results[s][0] is None]
    if missing:
        raise RuntimeError(f"No viable IS candidates on: {missing}")

    # Pass 1b: Strictly In-Sample (2022-2024) James-Stein Shrinkage Risk-Parity calibration (ZERO 2025/2026 OOS peeking!)
    is_trades_all = []
    with ProcessPoolExecutor(max_workers=n_workers) as ex:
        futs = [ex.submit(capture_is_trades, sym, manifest["symbols"][sym], is_results[sym][0]) for sym in syms]
        for fut in futs:
            _, trs = fut.result()
            is_trades_all.extend(trs)

    raw_w = {}
    for sym in syms:
        is_d = is_results[sym][2]
        raw_w[sym] = math.sqrt(max(0.02, (is_d["profitFactor"] - 1.0) * (is_d["netPips"] / max(150.0, is_d["maxDdPips"]))))
    mean_w = sum(raw_w.values()) / len(raw_w)
    norm_w = {s: max(0.85, min(1.15, (raw_w[s] / mean_w) ** 0.20)) for s in syms}

    sweep_results = []
    for slots_cap in [10, 12]:
        for k in range(10):
            br = round(1.10 + 0.05 * k, 2)
            rmap = {s: round(max(0.50, min(2.00, br * norm_w[s])), 2) for s in syms}
            scaled_is = [(et, xt, s, d, p, rmap[s], er, hb) for (et, xt, s, d, p, _, er, hb) in is_trades_all]
            sim = simulate_shared_portfolio(
                scaled_is,
                initial_balance=10000.0,
                reinvest_pct=100.0,
                max_daily_loss_pct=4.5,
                max_account_slots=slots_cap,
                trading_days=780,
                record_curve=False,
            )
            sweep_results.append({
                "slots_cap": slots_cap,
                "br": br,
                "is_daily": sim["avgDailyProfitPct"],
                "is_geo": sim["geoDailyReturnPct"],
                "is_dd": sim["maxDdPct"],
                "is_trades": sim["trades"],
                "is_pips": sim["netPips"],
                "rmap": rmap,
            })

    pref = [x for x in sweep_results if x["is_daily"] >= 140.0 and x["is_dd"] <= 43.0]
    if not pref:
        pref = [x for x in sweep_results if x["is_daily"] >= 110.0 and x["is_dd"] <= 46.0]
    if not pref:
        pref = [x for x in sweep_results if x["is_dd"] <= 46.0]
    chosen = max(pref, key=lambda x: x["is_geo"] / max(20.0, x["is_dd"])) if pref else min(sweep_results, key=lambda x: x["is_dd"])

    print(
        f"\n[IS Shrinkage Risk-Parity Calibration] Chosen slots_cap={chosen['slots_cap']} base_risk={chosen['br']:.2f}% | "
        f"IS portfolio={chosen['is_trades']}t ({chosen['is_trades'] / 780.0:.2f}/d) {chosen['is_pips']:+.0f}p "
        f"Daily={chosen['is_daily']:+.3f}%/d Geo={chosen['is_geo']:+.4f}%/d MaxDD={chosen['is_dd']:.2f}% | "
        f"weights={ {s: round(v, 3) for s, v in norm_w.items()} } | risks={chosen['rmap']}",
        flush=True,
    )

    frozen_cfgs = {}
    for sym in syms:
        cfg = dict(is_results[sym][0])
        cfg["riskPct"] = chosen["rmap"][sym]
        cfg["reinvestPct"] = 100.0
        cfg["maxDailyLossPct"] = 4.5
        cfg["dailyProfitTargetPct"] = 0.0
        cfg["maxRiskDollars"] = 0.0
        frozen_cfgs[sym] = cfg

    # Pass 2: Final evaluation of frozen v10.1 presets (full 2022-2026 through 2026-12-26 + IS + unseen OOS 2025-2026 + baselines)
    report = {
        "version": "10.1",
        "generatedAtUtc": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "strategyName": "Apex MTF Scalper v10.1 (10-Pip Step Trailing SL + 2-Step Runner TP + Valid-Setup Continuation Re-Entry)",
        "pairCount": len(syms),
        "inSampleWindow": "2022-01-01 to 2024-12-31",
        "outOfSampleWindow": "2025-01-01 to 2026-12-26",
        "fullWindow": "2022-01-01 to 2026-12-26",
        "costModel": "Raw-Spread ECN (Spread + Commission + Slippage)",
        "tpPips": 30.0,
        "slPips": 20.0,
        "riskCalibration": {
            "method": "IS-Only James-Stein Shrinkage Risk-Parity (exp=0.20, clamp [0.85, 1.15], Geo-Calmar)",
            "baseRiskPct": chosen["br"],
            "slotsCap": chosen["slots_cap"],
            "weights": {s: round(v, 3) for s, v in norm_w.items()},
        },
        "symbols": {},
        "portfolio": {},
        "legacyPresets": {"v8": v8_presets, "v9": v9_presets, "v10_0": v10_0_presets},
        "versionHistory": [],
    }

    all_trades = []
    final_results = {}
    with ProcessPoolExecutor(max_workers=n_workers) as ex:
        futs = [
            ex.submit(evaluate_frozen_symbol, sym, manifest["symbols"][sym], frozen_cfgs[sym], is_results[sym][1])
            for sym in syms
        ]
        for fut in futs:
            sym, sym_report, sym_trades = fut.result()
            final_results[sym] = (sym_report, sym_trades)

    for sym in syms:
        sym_report, sym_trades = final_results[sym]
        report["symbols"][sym] = sym_report
        all_trades.extend(sym_trades)

    portfolio = simulate_shared_portfolio(
        all_trades,
        initial_balance=10000.0,
        reinvest_pct=100.0,
        max_daily_loss_pct=4.5,
        max_account_slots=chosen["slots_cap"],
        trading_days=1298,
        record_curve=True,
    )
    report["portfolio"] = portfolio

    v10_1_full_pos = sum(1 for s in syms if report["symbols"][s]["full"]["netPips"] > 0)
    v10_1_is_pos = sum(1 for s in syms if report["symbols"][s]["inSample"]["netPips"] > 0)
    v10_1_oos_pos = sum(1 for s in syms if report["symbols"][s]["outOfSample"]["netPips"] > 0)

    if v9_hist_row is None:
        v9_hist_row = {
            "version": "v9.0",
            "sizing": "100% Compound (5 Tiers)",
            "slotsCap": 12,
            "pairs5yIsOos": "14/14 · 14/14 · 14/14",
            "trades": 9320,
            "winRate": 50.47,
            "profitFactor": 1.19,
            "netPips": 17183.0,
            "finalBalance": 181735276.30,
            "avgDailyProfitPct": 1400.041,
            "geoDailyReturnPct": 0.7585,
            "maxDdPct": 75.93,
            "oos2025ReturnPct": 2519.65,
            "oos2026ReturnPct": 28.07,
            "keyUpgrade": "IS Shrinkage Risk-Parity + 5-tier .set + live optimizer & portfolio sim",
        }

    if v10_0_hist_row is None:
        v10_0_hist_row = {
            "version": "v10.0",
            "sizing": "100% Compound (5 Tiers)",
            "slotsCap": 12,
            "pairs5yIsOos": "14/14 · 14/14 · 10/14",
            "trades": 9591,
            "winRate": 49.52,
            "profitFactor": 1.15,
            "netPips": 15010.0,
            "finalBalance": 48924625.01,
            "avgDailyProfitPct": 376.846,
            "geoDailyReturnPct": 0.6566,
            "maxDdPct": 79.58,
            "oos2025ReturnPct": 388.34,
            "oos2026ReturnPct": 0.31,
            "keyUpgrade": "10-pip step trailing SL + dynamic runner TP + valid-setup continuation re-entry",
        }

    report["versionHistory"] = [
        {
            "version": "v6.0",
            "sizing": "20% Profit-Vault",
            "slotsCap": 10,
            "pairs5yIsOos": "13/14 · 14/14 · 7/14",
            "trades": 8310,
            "winRate": 42.68,
            "profitFactor": 1.12,
            "netPips": 11150.0,
            "finalBalance": 312796.71,
            "avgDailyProfitPct": 2.333,
            "maxDdPct": 30.49,
            "oos2025ReturnPct": 40.62,
            "oos2026ReturnPct": 15.40,
            "keyUpgrade": "Expanded 8 → 14 pairs through Dec 2026",
        },
        {
            "version": "v7.0",
            "sizing": "20% Profit-Vault",
            "slotsCap": 16,
            "pairs5yIsOos": "14/14 · 14/14 · 6/14",
            "trades": 15054,
            "winRate": 42.87,
            "profitFactor": 1.13,
            "netPips": 21620.0,
            "finalBalance": 166384.93,
            "avgDailyProfitPct": 1.205,
            "maxDdPct": 24.99,
            "oos2025ReturnPct": 43.76,
            "oos2026ReturnPct": 19.84,
            "keyUpgrade": "High-frequency 8-mode router (11.6t/d)",
        },
        {
            "version": "v8.0",
            "sizing": "100% Full Compound",
            "slotsCap": 12,
            "pairs5yIsOos": "14/14 · 14/14 · 14/14",
            "trades": 9199,
            "winRate": 50.56,
            "profitFactor": 1.19,
            "netPips": 17120.5,
            "finalBalance": 336025526.47,
            "avgDailyProfitPct": 2588.717,
            "geoDailyReturnPct": 0.8062,
            "maxDdPct": 77.76,
            "oos2025ReturnPct": 3865.84,
            "oos2026ReturnPct": -7.48,
            "keyUpgrade": "Per-symbol causal BE locking (OOS 2026 variance drag)",
        },
        v9_hist_row,
        v10_0_hist_row,
        {
            "version": "v10.1",
            "sizing": "100% Compound (5 Tiers)",
            "slotsCap": portfolio["maxAccountSlots"],
            "pairs5yIsOos": f"{v10_1_full_pos}/14 · {v10_1_is_pos}/14 · {v10_1_oos_pos}/14",
            "trades": portfolio["trades"],
            "winRate": portfolio["winRate"],
            "profitFactor": portfolio["profitFactor"],
            "netPips": portfolio["netPips"],
            "finalBalance": portfolio["finalBalance"],
            "avgDailyProfitPct": portfolio["avgDailyProfitPct"],
            "geoDailyReturnPct": portfolio["geoDailyReturnPct"],
            "maxDdPct": portfolio["maxDdPct"],
            "oos2025ReturnPct": portfolio["oos2025"]["returnPct"],
            "oos2026ReturnPct": portfolio["oos2026"]["returnPct"],
            "keyUpgrade": "2-step capped runner TP (+40/+50p) + MT5 tick-order parity + IS Geo-Calmar risk-parity",
        },
    ]

    sym_idx_map = {s: idx for idx, s in enumerate(syms)}
    sorted_all = sorted(all_trades, key=lambda x: (x[0], x[1], x[2]))
    pt_payload = {
        "version": "10.1",
        "tradingDays": 1298,
        "defaultSlots": chosen["slots_cap"],
        "defaultMaxDailyLossPct": 4.5,
        "symbols": syms,
        "baseRisks": [frozen_cfgs[s]["riskPct"] for s in syms],
        "trades": [
            [int(et), int(xt), sym_idx_map[s], int(d), round(float(p), 1), int(er), int(hb)]
            for (et, xt, s, d, p, _, er, hb) in sorted_all
        ],
    }
    pt_path = os.path.join(DATA_DIR, "portfolio_trades.json")
    with open(pt_path, "w") as f:
        json.dump(pt_payload, f, separators=(",", ":"))
    print(f"Saved {pt_path} ({os.path.getsize(pt_path) / 1024:.1f} KB, {len(pt_payload['trades'])} trades)", flush=True)

    print(f"\n=== APEX MTF SCALPER v10.1 — {len(syms)}-PAIR SHARED-ACCOUNT PORTFOLIO (2022-01-01 to 2026-12-26) ===", flush=True)
    print(
        f"Pairs+: {v10_1_full_pos}/14 Full · {v10_1_is_pos}/14 IS · {v10_1_oos_pos}/14 OOS | "
        f"SlotsCap={portfolio['maxAccountSlots']} | Trades={portfolio['trades']} ({portfolio['tradesPerDay']:.2f}/day) | WR={portfolio['winRate']}% | PF={portfolio['profitFactor']} | "
        f"TP/TR/BE/SL={portfolio['tpTrades']}/{portfolio['trailTrades']}/{portfolio['beTrades']}/{portfolio['slTrades']} | "
        f"NetPips={portfolio['netPips']:+.1f}p | OOS25-26={portfolio['oosTrades']}t ({portfolio['oosTradesPerDay']:.2f}/day) / {portfolio['oosNetPips']:+.1f}p / {portfolio['oosReturnPct']:+.2f}% "
        f"(2025: {portfolio['oos2025']['netPips']:+.1f}p / {portfolio['oos2025']['returnPct']:+.2f}% | "
        f"2026: {portfolio['oos2026']['netPips']:+.1f}p / {portfolio['oos2026']['returnPct']:+.2f}%)\n"
        f"Tier 1 Full Compound (100%): Final=${portfolio['finalBalance']:,.2f} ({portfolio['netReturnPct']:+.2f}%) | "
        f"AvgDaily={portfolio['avgDailyProfitPct']:+.3f}%/d (${portfolio['avgDailyProfitDollars']:+,.2f}/d) | "
        f"GeoDaily={portfolio['geoDailyReturnPct']:+.4f}%/d | MaxDD={portfolio['maxDdPct']:.2f}% ({portfolio['maxDdPips']:.0f}p)\n"
        f"Tier 2 ECN 100-Lot ($20k):   Final=${portfolio['ecnCappedFinalBalance']:,.2f} ({portfolio['ecnCappedReturnPct']:+.2f}%) | "
        f"AvgDaily={portfolio['ecnCappedDailyProfitPct']:+.3f}%/d | MaxDD={portfolio['ecnCappedMaxDdPct']:.2f}%\n"
        f"Tier 3 Half-Kelly (50%):     Final=${portfolio['half50FinalBalance']:,.2f} ({portfolio['half50ReturnPct']:+.2f}%) | "
        f"AvgDaily={portfolio['half50DailyProfitPct']:+.3f}%/d | MaxDD={portfolio['half50MaxDdPct']:.2f}%\n"
        f"Tier 4 Profit-Vault (20%):   Final=${portfolio['vault20FinalBalance']:,.2f} ({portfolio['vault20ReturnPct']:+.2f}%) | "
        f"AvgDaily={portfolio['vault20DailyProfitPct']:+.3f}%/d | MaxDD={portfolio['vault20MaxDdPct']:.2f}%\n"
        f"Tier 5 Fixed-Base (0%):      Final=${portfolio['fixedBaseFinalBalance']:,.2f} ({portfolio['fixedBaseReturnPct']:+.2f}%) | "
        f"AvgDaily={portfolio['fixedBaseDailyProfitPct']:+.3f}%/d | MaxDD={portfolio['fixedBaseMaxDdPct']:.2f}%",
        flush=True,
    )

    out_path = os.path.join(DATA_DIR, "benchmark_report.json")
    with open(out_path, "w") as f:
        json.dump(report, f)
    print(f"\nSaved {out_path} ({os.path.getsize(out_path) / 1024:.1f} KB) in {time.time() - t0:.1f}s", flush=True)


if __name__ == "__main__":
    main()
