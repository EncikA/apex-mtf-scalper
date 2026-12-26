#!/usr/bin/env python3
"""Walk-forward MTF v8 optimizer (24/5 Full-Compounding 14-Pair Multi-Slot: 8-Mode Router + Per-Pair BE) on IS 2022-2024 -> Unseen OOS 2025-2026 (through 2026-12-26)."""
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
    p.strategy_type = int(strategy_type)
    p.start_utc = int(start_utc)
    p.end_utc = int(end_utc)
    return p


def score_is(m: Metrics, sym: str) -> float:
    yp = [m.year_pips[k] for k in range(3)]
    pos_yrs = sum(1 for x in yp if x > 0)
    if pos_yrs < 2 or m.net_pips <= 0:
        return -1.0
    min_yr = min(yp)
    if sym in ("USDCAD", "GBPJPY", "EURJPY", "AUDJPY"):
        if m.trades < 450 or m.profit_factor < 1.13 or min_yr < -120.0 or m.max_dd_pips > 850.0:
            return -1.0
        cal = m.net_pips / max(160.0, m.max_dd_pips)
        if cal < 1.80:
            return -1.0
        return (m.profit_factor - 1.0) * (cal ** 1.45) * (min(m.trades, 1800) ** 0.55) * (1.8 if pos_yrs == 3 else 1.0)
    min_t = 115 if sym in ("AUDUSD", "EURGBP", "NZDUSD") else (450 if sym == "EURUSD" else 240)
    if m.trades < min_t or m.profit_factor < 1.10 or m.max_dd_pips > 520.0:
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
    reasons = ["SL", "TP", "BE", "EOD"]
    kinds = ["CalmSnap", "ImpulseBO", "RangeRevert", "Baseline", "WickSnap", "TrendPull"]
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
            "setup": kinds[tr.setup_kind] if 0 <= tr.setup_kind < 6 else "MTF",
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
        sc = score_is(m_tmp, sym)
        if sc > 0:
            viable.append((sc, cfg, metrics_to_dict(m_tmp)))

    viable.sort(key=lambda x: x[0], reverse=True)

    rescored = []
    for sc, cfg, is_d in viable[:12]:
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
        f"be={best_cfg['useBreakEven']}@{best_cfg['beTriggerPips']}/{best_cfg['beLockPips']} nbPF={best_nb_pf:.2f} | "
        f"IS={best_is['trades']}t ({best_is['tradesPerDay']:.2f}/d) PF={best_is['profitFactor']} {best_is['netPips']:+.0f}p DDp={best_is['maxDdPips']:.0f}p",
        flush=True,
    )
    lib.dataset_free(ds)
    return sym, best_cfg, round(float(best_nb_pf), 2), best_is, n_bars, len(cfgs)


def capture_is_trades(sym: str, meta: dict, cfg: dict):
    """Capture strictly In-Sample (2022-2024) trade tuples for Pass 1b portfolio risk calibration."""
    max_trades = 150000
    trades_buf = (TradeRec * max_trades)()
    ds, _ = load_dataset(sym, meta)
    p_is = make_params(cfg, meta["defaultSpreadPips"], meta["slippagePips"], start_utc=TS_2022, end_utc=TS_2025, strategy_type=0)
    m_is = Metrics()
    n_is = lib.run_backtest(ds, ctypes.byref(p_is), ctypes.byref(m_is), trades_buf, max_trades)
    out = []
    for i in range(min(n_is, max_trades)):
        tr = trades_buf[i]
        out.append((int(tr.entry_t), int(tr.exit_t), sym, int(tr.dir), float(tr.pips), 1.0))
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

    sym_trades = []
    for i in range(min(n_full, max_trades)):
        tr = trades_buf[i]
        sym_trades.append((int(tr.entry_t), int(tr.exit_t), sym, int(tr.dir), float(tr.pips), float(frozen_cfg["riskPct"])))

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
        f"[{sym}] >> FROZEN v8 (risk={frozen_cfg['riskPct']:.2f}%, reinvest={frozen_cfg['reinvestPct']:.0f}%, be={frozen_cfg['useBreakEven']}@{frozen_cfg['beTriggerPips']}/{frozen_cfg['beLockPips']}): "
        f"FULL={full_d['trades']}t ({full_d['tradesPerDay']:.2f}/d, {full_d['activeHours']}/24h) WR={full_d['winRate']}% PF={full_d['profitFactor']} "
        f"Net={full_d['netPips']:+.1f}p ({full_d['netReturnPct']:+.2f}%) DailyBase={full_d['dailyReturnOnBasePct']:+.3f}% MaxDD={full_d['maxDdPct']}% "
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
    max_account_slots: int = 10,
    trading_days: int = 1298,
    record_curve: bool = True,
):
    """Exact chronological shared-account 14-pair simulator with compounding, concurrency cap, daily loss breaker, and companion risk tiers."""
    trades_sorted = sorted(trades_all, key=lambda x: (x[0], x[1], x[2]))

    active_exits = []
    events = []
    for idx, tr in enumerate(trades_sorted):
        ent_t, ext_t, sym, direction, pips, risk_pct = tr
        active_exits = [et for et in active_exits if et > ent_t]
        if len(active_exits) >= max_account_slots:
            continue
        active_exits.append(ext_t)
        events.append((ent_t, ext_t, sym, direction, pips, risk_pct))

    evq = []
    for i, ev in enumerate(events):
        evq.append((ev[0], 0, i))
        evq.append((ev[1], 1, i))
    evq.sort(key=lambda x: (x[0], x[1]))

    def run_sizing_pass(eff_reinvest_pct: float, keep_curve: bool, max_risk_dollars: float = 0.0):
        bal = initial_balance
        pk = bal
        mdd = 0.0
        cum_pips = 0.0
        pk_pips = 0.0
        mdd_pips = 0.0
        gp = 0.0
        gl = 0.0
        wins = 0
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
                pnl = rd * (pips / 20.0)
                bal += pnl
                day_pnl += pnl
                accepted += 1
                cum_pips += pips
                if pips > 0:
                    gp += pips
                    wins += 1
                else:
                    gl -= pips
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

        return {
            "trades": accepted,
            "tradesPerDay": round(accepted / max(1, trading_days), 2),
            "winRate": round(100.0 * wins / accepted, 2) if accepted > 0 else 0.0,
            "netPips": round(cum_pips, 1),
            "profitFactor": round(gp / gl, 2) if gl > 0 else 0.0,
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
            "equityCurve": curve,
        }

    vault = run_sizing_pass(reinvest_pct, keep_curve=record_curve)
    if record_curve:
        ecn_cap = run_sizing_pass(100.0, keep_curve=False, max_risk_dollars=20000.0)
        vault["ecnCappedFinalBalance"] = ecn_cap["finalBalance"]
        vault["ecnCappedReturnPct"] = ecn_cap["netReturnPct"]
        vault["ecnCappedDailyProfitPct"] = ecn_cap["avgDailyProfitPct"]
        vault["ecnCappedMaxDdPct"] = ecn_cap["maxDdPct"]

        vault20 = run_sizing_pass(20.0, keep_curve=False)
        vault["vault20FinalBalance"] = vault20["finalBalance"]
        vault["vault20ReturnPct"] = vault20["netReturnPct"]
        vault["vault20DailyProfitPct"] = vault20["avgDailyProfitPct"]
        vault["vault20MaxDdPct"] = vault20["maxDdPct"]

        fixed = run_sizing_pass(0.0, keep_curve=False)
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

    t0 = time.time()
    syms = list(manifest["symbols"].keys())
    n_workers = min(8, os.cpu_count() or 4)
    print(f"=== Apex MTF Scalper v8 Training across {len(syms)} pairs ({n_workers} workers): {syms} ===", flush=True)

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

    # Pass 1b: Strictly In-Sample (2022-2024) shared-account risk calibration (ZERO 2025/2026 OOS peeking!)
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
    norm_w = {s: max(0.35, min(1.65, raw_w[s] / mean_w)) for s in syms}

    sweep_results = []
    for slots_cap in [8, 10, 12]:
        for k in range(14):
            br = round(1.10 + 0.05 * k, 2)
            rmap = {s: round(max(0.30, min(2.60, br * norm_w[s])), 2) for s in syms}
            scaled_is = [(et, xt, s, d, p, rmap[s]) for (et, xt, s, d, p, _) in is_trades_all]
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
                "is_dd": sim["maxDdPct"],
                "is_trades": sim["trades"],
                "is_pips": sim["netPips"],
                "rmap": rmap,
            })

    pref = [x for x in sweep_results if x["is_daily"] >= 135.0]
    chosen = min(pref, key=lambda x: (x["is_dd"], x["br"])) if pref else max(sweep_results, key=lambda x: x["is_daily"])

    print(
        f"\n[IS Risk Calibration] Chosen slots_cap={chosen['slots_cap']} base_risk={chosen['br']:.2f}% | "
        f"IS portfolio={chosen['is_trades']}t ({chosen['is_trades'] / 780.0:.2f}/d) {chosen['is_pips']:+.0f}p "
        f"Daily={chosen['is_daily']:+.3f}%/d MaxDD={chosen['is_dd']:.2f}% | "
        f"weights={ {s: round(v, 2) for s, v in norm_w.items()} } | risks={chosen['rmap']}",
        flush=True,
    )

    frozen_cfgs = {}
    for sym in syms:
        cfg = dict(is_results[sym][0])
        cfg["riskPct"] = chosen["rmap"][sym]
        cfg["reinvestPct"] = 100.0
        cfg["maxDailyLossPct"] = 4.5
        cfg["dailyProfitTargetPct"] = 0.0
        frozen_cfgs[sym] = cfg

    # Pass 2: Final evaluation of frozen v8 presets (full 2022-2026 through 2026-12-26 + IS + unseen OOS 2025-2026 + baselines)
    report = {
        "generatedAtUtc": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "strategyName": f"Apex MTF Scalper v8 (24/5 Full-Compounding {len(syms)}-Pair Multi-Slot MTF)",
        "pairCount": len(syms),
        "inSampleWindow": "2022-01-01 to 2024-12-31",
        "outOfSampleWindow": "2025-01-01 to 2026-12-26",
        "fullWindow": "2022-01-01 to 2026-12-26",
        "costModel": "Raw-Spread ECN (Spread + Commission + Slippage)",
        "tpPips": 30.0,
        "slPips": 20.0,
        "symbols": {},
        "portfolio": {},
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

    print(f"\n=== APEX MTF SCALPER v8 — {len(syms)}-PAIR SHARED-ACCOUNT PORTFOLIO (2022-01-01 to 2026-12-26) ===", flush=True)
    print(
        f"SlotsCap={portfolio['maxAccountSlots']} | Trades={portfolio['trades']} ({portfolio['tradesPerDay']:.2f}/day) | WR={portfolio['winRate']}% | PF={portfolio['profitFactor']} | "
        f"NetPips={portfolio['netPips']:+.1f}p | OOS25-26={portfolio['oosTrades']}t ({portfolio['oosTradesPerDay']:.2f}/day) / {portfolio['oosNetPips']:+.1f}p / {portfolio['oosReturnPct']:+.2f}% "
        f"(2025: {portfolio['oos2025']['netPips']:+.1f}p / {portfolio['oos2025']['returnPct']:+.2f}% | "
        f"2026: {portfolio['oos2026']['netPips']:+.1f}p / {portfolio['oos2026']['returnPct']:+.2f}%)\n"
        f"Full Compounding (100%):    Final=${portfolio['finalBalance']:,.2f} ({portfolio['netReturnPct']:+.2f}%) | "
        f"AvgDailyProfit={portfolio['avgDailyProfitPct']:+.3f}%/day (${portfolio['avgDailyProfitDollars']:+,.2f}/day) | "
        f"GeoDaily={portfolio['geoDailyReturnPct']:+.4f}%/day | MaxDD={portfolio['maxDdPct']:.2f}% ({portfolio['maxDdPips']:.0f}p)\n"
        f"ECN 100-Lot Cap ($20k/tr):  Final=${portfolio['ecnCappedFinalBalance']:,.2f} ({portfolio['ecnCappedReturnPct']:+.2f}%) | "
        f"AvgDailyProfit={portfolio['ecnCappedDailyProfitPct']:+.3f}%/day | MaxDD={portfolio['ecnCappedMaxDdPct']:.2f}%\n"
        f"Profit-Vault (20%):         Final=${portfolio['vault20FinalBalance']:,.2f} ({portfolio['vault20ReturnPct']:+.2f}%) | "
        f"AvgDailyProfit={portfolio['vault20DailyProfitPct']:+.3f}%/day | MaxDD={portfolio['vault20MaxDdPct']:.2f}%\n"
        f"Fixed-Base (0% reinvest):   Return={portfolio['fixedBaseReturnPct']:+.2f}% | "
        f"AvgDailyProfit={portfolio['fixedBaseDailyProfitPct']:+.3f}%/day | MaxDD={portfolio['fixedBaseMaxDdPct']:.2f}%",
        flush=True,
    )

    out_path = os.path.join(DATA_DIR, "benchmark_report.json")
    with open(out_path, "w") as f:
        json.dump(report, f)
    print(f"\nSaved {out_path} ({os.path.getsize(out_path) / 1024:.1f} KB) in {time.time() - t0:.1f}s", flush=True)


if __name__ == "__main__":
    main()
