#!/usr/bin/env python3
"""Walk-forward MTF v12.0 optimizer ($7/Lot Raw-ECN Commission Rules + Commission-Aware BE/Trail + Broker Rollover Guard + True Daily Gain Low-DD Portfolio Engine) on IS 2022-2024 -> Unseen OOS 2025-2026 (through 2026-12-26)."""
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
TS_END = int(datetime.datetime(2026, 12, 27, tzinfo=datetime.timezone.utc).timestamp())

DEFAULT_COMM_USD = 7.0

# Empirically grounded, pairwise-disjoint IS (2022-2024) (TP, SL) candidate pools per symbol
# Commission-resistant ranges so $7.00/lot round-turn (0.55p-1.01p) never exceeds 5% of TP.
PAIR_TP_SL_POOLS = {
    "EURGBP": [(20.0, 15.0), (22.0, 16.0), (25.0, 18.0), (28.0, 20.0)],
    "EURCHF": [(21.0, 16.0), (23.0, 19.0), (26.0, 20.0), (29.0, 21.0)],
    "AUDUSD": [(24.0, 19.0), (27.0, 20.0), (30.0, 21.0), (34.0, 21.0)],
    "USDCHF": [(24.0, 15.0), (28.0, 16.0), (31.0, 18.0), (36.0, 20.0)],
    "NZDUSD": [(24.0, 17.0), (26.0, 18.0), (29.0, 19.0), (32.0, 21.0)],
    "GBPUSD": [(27.0, 21.0), (27.0, 24.0), (31.0, 22.0), (34.0, 23.0)],
    "EURUSD": [(30.0, 20.0), (35.0, 21.0), (33.0, 20.0), (26.0, 19.0)],
    "CADJPY": [(28.0, 22.0), (30.0, 24.0), (32.0, 24.0), (35.0, 25.0)],
    "USDCAD": [(31.0, 21.0), (34.0, 24.0), (36.0, 25.0), (38.0, 24.0)],
    "USDJPY": [(32.0, 17.0), (33.0, 18.0), (35.0, 19.0), (37.0, 20.0)],
    "AUDJPY": [(31.0, 24.0), (33.0, 26.0), (35.0, 26.0), (38.0, 27.0)],
    "EURJPY": [(35.0, 23.0), (36.0, 24.0), (37.0, 26.0), (39.0, 27.0)],
    "GBPJPY": [(38.0, 25.0), (39.0, 26.0), (40.0, 27.0), (42.0, 27.0)],
    "XAUUSD": [(33.0, 21.0), (34.0, 22.0), (37.0, 23.0), (41.0, 24.0)],
}

_all_pool_tuples = [t for lst in PAIR_TP_SL_POOLS.values() for t in lst]
assert len(_all_pool_tuples) == len(set(_all_pool_tuples)), "PAIR_TP_SL_POOLS must be 100% pairwise disjoint!"

SYM_CURRENCIES = {
    "EURUSD": ("EUR", "USD"), "GBPUSD": ("GBP", "USD"), "USDJPY": ("USD", "JPY"),
    "XAUUSD": ("XAU", "USD"), "AUDUSD": ("AUD", "USD"), "USDCAD": ("USD", "CAD"),
    "USDCHF": ("USD", "CHF"), "NZDUSD": ("NZD", "USD"), "EURJPY": ("EUR", "JPY"),
    "GBPJPY": ("GBP", "JPY"), "AUDJPY": ("AUD", "JPY"), "CADJPY": ("CAD", "JPY"),
    "EURGBP": ("EUR", "GBP"), "EURCHF": ("EUR", "CHF"),
}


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
        ("use_nearest_tp", ctypes.c_int32),
        ("nearest_tp_lookback_m3", ctypes.c_int32),
        ("nearest_tp_buffer_pips", ctypes.c_double),
        ("nearest_tp_min_ratio", ctypes.c_double),
        ("commission_per_lot", ctypes.c_double),
        ("pip_value_per_lot", ctypes.c_double),
        ("comm_aware_be", ctypes.c_int32),
        ("max_cost_pct_of_tp", ctypes.c_double),
        ("avoid_rollover", ctypes.c_int32),
        ("rollover_start_min", ctypes.c_int32),
        ("rollover_end_min", ctypes.c_int32),
        ("use_dd_throttle", ctypes.c_int32),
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
        ("nearest_tp_snaps", ctypes.c_int32),
        ("total_commission_usd", ctypes.c_double),
        ("comm_pips_per_trade", ctypes.c_double),
        ("geo_daily_pct", ctypes.c_double),
        ("worst_day_pct", ctypes.c_double),
        ("green_days", ctypes.c_int32),
        ("active_days", ctypes.c_int32),
        ("green_days_pct", ctypes.c_double),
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


def make_params(
    cfg: dict,
    spread_pips: float,
    slip_pips: float,
    pip_val_usd: float = 10.0,
    comm_usd: float = DEFAULT_COMM_USD,
    start_utc=0,
    end_utc=0,
    strategy_type=0,
) -> Params:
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
    p.max_daily_loss_pct = float(cfg.get("maxDailyLossPct", 3.5))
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
    p.trail_extend_tp = int(cfg.get("trailExtendTp", 0))
    p.use_reentry = int(cfg.get("useReEntry", 0))
    p.reentry_window_bars = int(cfg.get("reEntryWindowBars", 90))
    p.use_nearest_tp = int(cfg.get("useNearestTp", 0))
    p.nearest_tp_lookback_m3 = int(cfg.get("nearestTpLookbackM3", 24))
    p.nearest_tp_buffer_pips = float(cfg.get("nearestTpBufferPips", 1.0))
    p.nearest_tp_min_ratio = float(cfg.get("nearestTpMinRatio", 0.65))
    p.commission_per_lot = float(cfg.get("commissionPerLot", comm_usd))
    p.pip_value_per_lot = float(cfg.get("pipValuePerLotUsd", pip_val_usd))
    p.comm_aware_be = int(cfg.get("commAwareBe", 1))
    p.max_cost_pct_of_tp = float(cfg.get("maxCostPctOfTp", 22.0))
    p.avoid_rollover = int(cfg.get("avoidRollover", 1))
    p.rollover_start_min = int(cfg.get("rolloverStartMin", 1315))
    p.rollover_end_min = int(cfg.get("rolloverEndMin", 1325))
    p.use_dd_throttle = int(cfg.get("useDdThrottle", 0))
    return p


def score_is(m: Metrics, sym: str, sl_pips: float, comm_pips: float, relaxed: bool = False) -> float:
    """Strictly In-Sample (2022-2024) R-normalized Low-DD True Daily Gain objective NET of $7/lot commission."""
    yp = [m.year_pips[k] for k in range(3)]
    pos_yrs = sum(1 for x in yp if x > 0)
    if pos_yrs < 2 or m.net_pips <= 0 or sl_pips <= 0.0:
        return -1.0
    eff_sl = sl_pips + comm_pips
    net_r = m.net_pips / eff_sl
    dd_r = m.max_dd_pips / eff_sl
    min_yr_r = min(yp) / eff_sl
    exp_pips = m.net_pips / max(1, m.trades)
    # Enforce healthy net expectancy above $7/lot commission so edge doesn't erode in live ECN trading
    min_exp = 0.60 if relaxed else 1.05
    if exp_pips < min_exp:
        return -1.0
    hold_bonus = 1.0 / (1.0 + max(0.0, m.avg_hold_mins - 240.0) / 1500.0)
    green_bonus = 0.75 + 0.50 * min(1.0, max(0.0, (m.green_days_pct - 45.0) / 25.0))

    if sym in ("USDCAD", "GBPJPY", "EURJPY", "AUDJPY"):
        min_pf = 1.09 if relaxed else 1.15
        lim_yr_r = -9.0 if relaxed else -5.5
        max_dd_r = 42.0 if relaxed else 34.0
        min_cal_r = 1.40 if relaxed else 1.85
        if m.trades < 320 or m.profit_factor < min_pf or min_yr_r < lim_yr_r or dd_r > max_dd_r:
            return -1.0
        cal_r = net_r / max(7.5, dd_r)
        if cal_r < min_cal_r:
            return -1.0
        return (m.profit_factor - 1.0) * (cal_r ** 1.48) * (min(m.trades, 900) ** 0.42) * (1.9 if pos_yrs == 3 else 1.0) * hold_bonus * green_bonus

    min_t = 90 if sym in ("AUDUSD", "EURGBP", "NZDUSD", "EURCHF") else (300 if sym == "EURUSD" else 180)
    min_pf = 1.08 if relaxed else 1.12
    max_dd_r = 30.0 if relaxed else 24.0
    if m.trades < min_t or m.profit_factor < min_pf or dd_r > max_dd_r:
        return -1.0
    cal_r = net_r / max(7.0, dd_r)
    return (m.profit_factor - 1.0) * (cal_r ** 1.48) * (min(m.trades, 850) ** 0.42) * (2.1 if pos_yrs == 3 else 1.0) * hold_bonus * green_bonus


def candidate_configs(sym: str):
    cfgs = []
    tp0, sl0 = PAIR_TP_SL_POOLS[sym][1]
    horizons = [(50, 200, 20, 80), (24, 96, 12, 48)]
    if sym == "XAUUSD":
        atr_pairs = [(7.8, 4.3), (8.2, 4.3)]
        min_atr, max_m1_rng = 1.0, 18.0
        slot_profiles = [(3, 4, 4.0, 1)]
        modes = [0, 3]
        bes = [(1, round(tp0 * 0.52, 1), 2.0), (0, 20.0, 2.0)]
        stretches = [1.0, 1.1, 1.25]
        rsis = [36.0, 38.0]
        tols = [0.0]
        max_ers = [0.42]
        range_er, range_delta = 0.24, 0.20
    elif sym == "EURGBP":
        horizons = [(50, 200, 20, 80), (24, 96, 12, 48)]
        atr_pairs = [(2.2, 0.0), (2.6, 0.0), (3.0, 0.0)]
        min_atr, max_m1_rng = 0.2, 10.0
        slot_profiles = [(2, 5, 3.0, 1), (2, 4, 2.5, 1)]
        modes = [0, 3, 5]
        bes = [(1, round(tp0 * 0.55, 1), 1.5), (0, 16.0, 1.5)]
        stretches = [1.3, 1.5, 1.7]
        rsis = [32.0, 35.0]
        tols = [0.0, 0.25]
        max_ers = [0.42]
        range_er, range_delta = 0.22, 0.20
    elif sym == "EURUSD":
        horizons = [(50, 200, 20, 80), (24, 96, 12, 48), (12, 48, 8, 32)]
        atr_pairs = [(2.6, 0.0), (3.0, 0.0), (3.6, 0.0)]
        min_atr, max_m1_rng = 0.4, 14.0
        slot_profiles = [(2, 5, 3.5, 1)]
        modes = [5, 6, 0, 3]
        bes = [(1, round(tp0 * 0.53, 1), 2.0), (0, 20.0, 2.0)]
        stretches = [1.0, 1.2, 1.4]
        rsis = [34.0, 36.0, 38.0]
        tols = [0.0]
        max_ers = [0.42]
        range_er, range_delta = 0.24, 0.20
    elif sym in ("AUDUSD", "NZDUSD"):
        if sym == "AUDUSD":
            atr_pairs = [(3.0, 0.0), (3.4, 0.0)]
            min_atr, max_m1_rng = 0.4, 14.0
            bes = [(1, round(tp0 * 0.54, 1), 1.5), (0, 16.0, 1.5)]
            stretches = [1.4, 1.55, 1.7]
            rsis = [33.0, 37.0]
        else:
            atr_pairs = [(3.2, 0.0), (3.6, 0.0)]
            min_atr, max_m1_rng = 0.3, 12.0
            bes = [(1, round(tp0 * 0.52, 1), 1.5), (0, 16.0, 1.5)]
            stretches = [1.5, 1.6, 1.75]
            rsis = [33.0, 36.0]
        slot_profiles = [(2, 5, 3.5, 1), (2, 5, 3.0, 1)]
        modes = [0, 3]
        tols = [0.0]
        max_ers = [0.42]
        range_er, range_delta = 0.22, 0.25
    elif sym == "GBPUSD":
        atr_pairs = [(4.8, 0.0), (5.2, 0.0)]
        min_atr, max_m1_rng = 0.3, 16.0
        slot_profiles = [(2, 4, 3.0, 1)]
        modes = [3, 0]
        bes = [(0, 18.0, 2.0), (1, round(tp0 * 0.54, 1), 1.5)]
        stretches = [1.4, 1.5, 1.65]
        rsis = [34.0, 36.0]
        tols = [0.15, 0.25]
        max_ers = [0.45]
        range_er, range_delta = 0.24, 0.20
    elif sym == "USDCHF":
        horizons = [(50, 200, 20, 80), (24, 96, 12, 48)]
        atr_pairs = [(4.2, 0.0), (5.0, 0.0)]
        min_atr, max_m1_rng = 0.3, 16.0
        slot_profiles = [(2, 5, 3.5, 1), (2, 4, 3.0, 1)]
        modes = [0, 3]
        bes = [(0, 18.0, 2.0), (1, round(tp0 * 0.55, 1), 1.5)]
        stretches = [1.2, 1.4, 1.6]
        rsis = [33.0, 36.0]
        tols = [0.0, 0.25]
        max_ers = [0.45]
        range_er, range_delta = 0.24, 0.20
    elif sym == "EURCHF":
        horizons = [(50, 200, 20, 80), (24, 96, 12, 48), (12, 48, 8, 32)]
        atr_pairs = [(3.4, 0.0), (4.4, 0.0)]
        min_atr, max_m1_rng = 0.3, 14.0
        slot_profiles = [(2, 5, 3.0, 1), (2, 4, 2.5, 1)]
        modes = [0, 3, 5]
        bes = [(0, 16.0, 1.5), (1, round(tp0 * 0.54, 1), 1.5)]
        stretches = [1.4, 1.6, 1.8]
        rsis = [33.0, 36.0]
        tols = [0.0, 0.25]
        max_ers = [0.42, 0.52]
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
            rsis = [34.0, 38.0]
            max_ers = [0.45, 0.70]
        bes = [(0, 20.0, 2.0), (1, round(tp0 * 0.54, 1), 1.5)]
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
        bes = [(0, 20.0, 2.0), (1, round(tp0 * 0.52, 1), 2.0)]
        stretches = [0.95, 1.35, 1.65]
        rsis = [36.0, 40.0]
        tols = [0.0, 0.25]
        range_er, range_delta = 0.26, 0.15

    t_start0 = round(max(8.0, tp0 * 0.78), 1)
    t_dist0 = round(max(5.0, min(10.0, tp0 * 0.30)), 1)
    t_step0 = 10.0 if tp0 >= 26.0 else round(max(5.0, tp0 * 0.28), 1)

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
                                            "tpPips": tp0, "slPips": sl0,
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
                                            "trailStartPips": t_start0,
                                            "trailDistPips": t_dist0,
                                            "trailStepPips": t_step0,
                                            "trailExtendTp": 0,
                                            "useReEntry": 1,
                                            "reEntryWindowBars": 90,
                                            "useNearestTp": 1,
                                            "nearestTpLookbackM3": 24,
                                            "nearestTpBufferPips": 1.0,
                                            "nearestTpMinRatio": 0.68,
                                            "commissionPerLot": DEFAULT_COMM_USD,
                                            "commAwareBe": 1,
                                            "maxCostPctOfTp": 22.0,
                                            "avoidRollover": 1,
                                            "rolloverStartMin": 1315,
                                            "rolloverEndMin": 1325,
                                            "useDdThrottle": 0,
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
        "nearestTpSnaps": int(m.nearest_tp_snaps),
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
        "geoDailyReturnPct": round(float(m.geo_daily_pct), 4),
        "worstDayPct": round(float(m.worst_day_pct), 2),
        "greenDays": int(m.green_days),
        "activeDays": int(m.active_days),
        "greenDaysPct": round(float(m.green_days_pct), 1),
        "totalCommissionUsd": round(float(m.total_commission_usd), 2),
        "commPipsPerTrade": round(float(m.comm_pips_per_trade), 3),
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


def neighbor_stability(ds, cfg: dict, spread: float, slip: float, pip_val_usd: float) -> float:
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
                nc["maxAtrM3Pips"] = max(2.0, round(cfg["maxAtrM3Pips"] + da, 2))
            p = make_params(nc, spread, slip, pip_val_usd=pip_val_usd, start_utc=TS_2022, end_utc=TS_2025, strategy_type=0)
            lib.run_backtest(ds, ctypes.byref(p), ctypes.byref(m_tmp), None, 0)
            if m_tmp.trades >= 80:
                pfs.append(m_tmp.profit_factor)
    for dtp in [-2.0, 2.0]:
        nc = dict(cfg)
        nc["tpPips"] = max(12.0, round(cfg["tpPips"] + dtp, 1))
        p = make_params(nc, spread, slip, pip_val_usd=pip_val_usd, start_utc=TS_2022, end_utc=TS_2025, strategy_type=0)
        lib.run_backtest(ds, ctypes.byref(p), ctypes.byref(m_tmp), None, 0)
        if m_tmp.trades >= 80:
            pfs.append(m_tmp.profit_factor)
    return sum(pfs) / len(pfs) if pfs else 1.0


def select_is_winner(sym: str, meta: dict):
    """Pass 1: strictly In-Sample (2022-2024) optimization NET of Raw ECN Spread + Slippage + $7.00/lot Commission."""
    spread = meta["rawSpreadPips"]
    slip = meta["slippagePips"]
    pip_val = meta["pipValuePerLotUsd"]
    comm_pips = DEFAULT_COMM_USD / pip_val
    ds, n_bars = load_dataset(sym, meta)
    cfgs = candidate_configs(sym)
    m_tmp = Metrics()
    viable = []
    t_opt = time.time()

    for cfg in cfgs:
        p_is = make_params(cfg, spread, slip, pip_val_usd=pip_val, start_utc=TS_2022, end_utc=TS_2025, strategy_type=0)
        lib.run_backtest(ds, ctypes.byref(p_is), ctypes.byref(m_tmp), None, 0)
        sc = score_is(m_tmp, sym, cfg["slPips"], comm_pips, relaxed=False)
        if sc > 0:
            viable.append((sc, cfg, metrics_to_dict(m_tmp)))

    used_relaxed = False
    if not viable:
        used_relaxed = True
        for cfg in cfgs:
            p_is = make_params(cfg, spread, slip, pip_val_usd=pip_val, start_utc=TS_2022, end_utc=TS_2025, strategy_type=0)
            lib.run_backtest(ds, ctypes.byref(p_is), ctypes.byref(m_tmp), None, 0)
            sc = score_is(m_tmp, sym, cfg["slPips"], comm_pips, relaxed=True)
            if sc > 0:
                viable.append((sc, cfg, metrics_to_dict(m_tmp)))

    viable.sort(key=lambda x: x[0], reverse=True)

    refined = []
    tp_sl_pool = PAIR_TP_SL_POOLS[sym]
    nearest_profiles = (
        (20, 1.0, 0.68, 0.74, 0.30),
        (28, 0.8, 0.74, 0.80, 0.32),
        (16, 1.0, 0.78, 0.84, 0.33),
        (40, 0.8, 0.76, 0.82, 0.32),
    )
    for _, base_cfg, _ in viable[:22]:
        for (tp_c, sl_c) in tp_sl_pool:
            for (lb_m3, buf_p, min_r, ts_r, td_r) in nearest_profiles:
                rc = dict(base_cfg)
                rc["tpPips"] = tp_c
                rc["slPips"] = sl_c
                rc["useNearestTp"] = 1
                rc["nearestTpLookbackM3"] = lb_m3
                rc["nearestTpBufferPips"] = buf_p
                rc["nearestTpMinRatio"] = min_r
                rc["trailExtendTp"] = 0
                rc["trailStartPips"] = round(max(8.0, tp_c * ts_r), 1)
                rc["trailDistPips"] = round(max(5.0, min(10.0, tp_c * td_r)), 1)
                rc["trailStepPips"] = 10.0 if tp_c >= 27.0 else round(max(5.0, tp_c * 0.28), 1)
                if rc["useBreakEven"]:
                    rc["beTriggerPips"] = round(max(8.0, tp_c * 0.53), 1)
                p_is = make_params(rc, spread, slip, pip_val_usd=pip_val, start_utc=TS_2022, end_utc=TS_2025, strategy_type=0)
                lib.run_backtest(ds, ctypes.byref(p_is), ctypes.byref(m_tmp), None, 0)
                sc = score_is(m_tmp, sym, sl_c, comm_pips, relaxed=used_relaxed)
                if sc > 0:
                    refined.append((sc, rc, metrics_to_dict(m_tmp)))

    refined.sort(key=lambda x: x[0], reverse=True)
    pool = refined if refined else viable

    rescored = []
    for sc, cfg, is_d in pool[:24]:
        nb_pf = neighbor_stability(ds, cfg, spread, slip, pip_val)
        stab_mult = (0.35 + 0.65 * min(nb_pf, 1.45)) * (0.25 if nb_pf < 1.07 else 1.0)
        robust_sc = sc * stab_mult
        rescored.append((robust_sc, nb_pf, cfg, is_d))
    rescored.sort(key=lambda x: x[0], reverse=True)

    if not rescored:
        lib.dataset_free(ds)
        return sym, None, 0.0, None, n_bars, len(cfgs)

    _, best_nb_pf, best_cfg, best_is = rescored[0]
    best_cfg["pipValuePerLotUsd"] = pip_val
    best_cfg["rawSpreadPips"] = spread
    print(
        f"[{sym}] Pass1 IS ($7/lot={comm_pips:.2f}p) in {time.time() - t_opt:.1f}s ({len(cfgs)} cfgs) | "
        f"TP/SL={best_cfg['tpPips']:.0f}/{best_cfg['slPips']:.0f}p NearTP(L={best_cfg['nearestTpLookbackM3']},r>={best_cfg['nearestTpMinRatio']:.2f}) "
        f"mode={best_cfg['entryMode']} h=({best_cfg['emaFastM30']}/{best_cfg['emaSlowM30']}) mp={best_cfg['maxPositions']} "
        f"z={best_cfg['stretchAtrM15']} rsi={best_cfg['oversoldRsiM3']} be={best_cfg['useBreakEven']} nbPF={best_nb_pf:.2f} | "
        f"IS={best_is['trades']}t WR={best_is['winRate']}% PF={best_is['profitFactor']} Net={best_is['netPips']:+.0f}p Exp={best_is['expectancyPips']:+.2f}p DDp={best_is['maxDdPips']:.0f}p GreenD={best_is['greenDaysPct']}%",
        flush=True,
    )
    lib.dataset_free(ds)
    return sym, best_cfg, round(float(best_nb_pf), 2), best_is, n_bars, len(cfgs)


def capture_is_trades(sym: str, meta: dict, cfg: dict):
    """Capture strictly In-Sample (2022-2024) trade records storing raw_pips (before $7/lot commission) + slPips + pipVal."""
    max_trades = 150000
    trades_buf = (TradeRec * max_trades)()
    spread = meta["rawSpreadPips"]
    slip = meta["slippagePips"]
    pip_val = meta["pipValuePerLotUsd"]
    comm_pips = DEFAULT_COMM_USD / pip_val
    ds, _ = load_dataset(sym, meta)
    p_is = make_params(cfg, spread, slip, pip_val_usd=pip_val, start_utc=TS_2022, end_utc=TS_2025, strategy_type=0)
    m_is = Metrics()
    n_is = lib.run_backtest(ds, ctypes.byref(p_is), ctypes.byref(m_is), trades_buf, max_trades)
    sl_p = float(cfg["slPips"])
    out = []
    for i in range(min(n_is, max_trades)):
        tr = trades_buf[i]
        raw_p = float(tr.pips) + comm_pips
        out.append((int(tr.entry_t), int(tr.exit_t), sym, int(tr.dir), raw_p, 1.0, int(tr.exit_reason), int(tr.hold_bars), sl_p, pip_val))
    lib.dataset_free(ds)
    return sym, out


def evaluate_frozen_symbol(sym: str, meta: dict, frozen_cfg: dict, best_nb_pf: float):
    """Pass 2: evaluate frozen v12.0 IS-calibrated config net of $7/lot across Full 5Y, IS, OOS 2025-26, 2025, 2026 & baselines."""
    max_trades = 150000
    trades_buf = (TradeRec * max_trades)()
    spread = meta["rawSpreadPips"]
    slip = meta["slippagePips"]
    pip_val = meta["pipValuePerLotUsd"]
    comm_pips = DEFAULT_COMM_USD / pip_val
    ds, n_bars = load_dataset(sym, meta)

    p_full = make_params(frozen_cfg, spread, slip, pip_val_usd=pip_val, start_utc=TS_2022, end_utc=TS_END, strategy_type=0)
    m_full = Metrics()
    n_full = lib.run_backtest(ds, ctypes.byref(p_full), ctypes.byref(m_full), trades_buf, max_trades)
    full_d = metrics_to_dict(m_full)
    analytics = analyze_trades(trades_buf, min(n_full, max_trades), 10000.0)

    tp_cnt = trail_cnt = be_cnt = sl_cnt = 0
    re_cnt = int(m_full.reentry_trades)
    snap_cnt = int(m_full.nearest_tp_snaps)
    sl_p = float(frozen_cfg["slPips"])
    sym_trades = []
    for i in range(min(n_full, max_trades)):
        tr = trades_buf[i]
        er = int(tr.exit_reason)
        if er == 1: tp_cnt += 1
        elif er == 3: trail_cnt += 1
        elif er == 2: be_cnt += 1
        elif er == 0: sl_cnt += 1
        raw_p = float(tr.pips) + comm_pips
        sym_trades.append((int(tr.entry_t), int(tr.exit_t), sym, int(tr.dir), raw_p, float(frozen_cfg["riskPct"]), er, int(tr.hold_bars), sl_p, pip_val))

    full_d["tpTrades"] = tp_cnt
    full_d["trailTrades"] = trail_cnt
    full_d["beTrades"] = be_cnt
    full_d["slTrades"] = sl_cnt
    full_d["reEntryTrades"] = re_cnt
    full_d["nearestTpSnaps"] = snap_cnt

    p_is_final = make_params(frozen_cfg, spread, slip, pip_val_usd=pip_val, start_utc=TS_2022, end_utc=TS_2025, strategy_type=0)
    m_is_final = Metrics()
    lib.run_backtest(ds, ctypes.byref(p_is_final), ctypes.byref(m_is_final), None, 0)

    p_oos_final = make_params(frozen_cfg, spread, slip, pip_val_usd=pip_val, start_utc=TS_2025, end_utc=TS_END, strategy_type=0)
    m_oos_final = Metrics()
    lib.run_backtest(ds, ctypes.byref(p_oos_final), ctypes.byref(m_oos_final), None, 0)

    p_oos25 = make_params(frozen_cfg, spread, slip, pip_val_usd=pip_val, start_utc=TS_2025, end_utc=TS_2026, strategy_type=0)
    m_oos25 = Metrics()
    lib.run_backtest(ds, ctypes.byref(p_oos25), ctypes.byref(m_oos25), None, 0)

    p_oos26 = make_params(frozen_cfg, spread, slip, pip_val_usd=pip_val, start_utc=TS_2026, end_utc=TS_END, strategy_type=0)
    m_oos26 = Metrics()
    lib.run_backtest(ds, ctypes.byref(p_oos26), ctypes.byref(m_oos26), None, 0)

    baselines = {}
    for st_id, st_key, st_name in [
        (1, "ema_m1", "M1 EMA(9/21) Crossover ($7/lot)"),
        (2, "rsi_m1", "M1 RSI(14) Mean-Reversion ($7/lot)"),
        (3, "m1_m15", "M1 + M15 Trend Only ($7/lot)"),
    ]:
        base_cfg = dict(frozen_cfg)
        base_cfg["riskPct"] = 1.0
        base_cfg["reinvestPct"] = float(frozen_cfg.get("reinvestPct", 35.0))
        base_cfg["useTrailing"] = 0
        base_cfg["useReEntry"] = 0
        base_cfg["useNearestTp"] = 0
        base_cfg["useDdThrottle"] = 0
        pb = make_params(base_cfg, spread, slip, pip_val_usd=pip_val, start_utc=TS_2022, end_utc=TS_END, strategy_type=st_id)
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
        f"[{sym}] >> FROZEN v12 ($7/lot={comm_pips:.2f}p | TP/SL={frozen_cfg['tpPips']:.0f}/{frozen_cfg['slPips']:.0f}p | risk={frozen_cfg['riskPct']:.2f}%): "
        f"FULL={full_d['trades']}t ({full_d['tradesPerDay']:.2f}/d) WR={full_d['winRate']}% PF={full_d['profitFactor']} "
        f"Net={full_d['netPips']:+.1f}p GeoD={full_d['geoDailyReturnPct']:+.3f}% MaxDD={full_d['maxDdPct']}% Comm=${full_d['totalCommissionUsd']:,.0f} "
        f"| IS={m_is_final.trades}t PF={m_is_final.profit_factor:.2f} {m_is_final.net_pips:+.0f}p "
        f"| OOS25-26={m_oos_final.trades}t PF={m_oos_final.profit_factor:.2f} {m_oos_final.net_pips:+.0f}p "
        f"(25:{m_oos25.net_pips:+.0f}p, 26:{m_oos26.net_pips:+.0f}p)",
        flush=True,
    )

    alt_mode = None
    if sym == "XAUUSD":
        alt_pip = meta["altPipSize"]
        alt_spread = meta.get("altRawSpreadPips", 10.0)
        alt_slip = meta["altSlippagePips"]
        alt_pip_val = meta.get("altPipValuePerLotUsd", 1.0)
        lib.dataset_set_pip_size(ds, alt_pip)
        alt_cfg = dict(frozen_cfg)
        alt_cfg["maxCostPctOfTp"] = 0.0  # let benchmark show true unguarded $0.01/pip destruction!
        p_alt = make_params(alt_cfg, alt_spread, alt_slip, pip_val_usd=alt_pip_val, start_utc=TS_2022, end_utc=TS_END, strategy_type=0)
        m_alt = Metrics()
        lib.run_backtest(ds, ctypes.byref(p_alt), ctypes.byref(m_alt), None, 0)
        alt_d = metrics_to_dict(m_alt)
        tp_d001 = round(frozen_cfg["tpPips"] * 0.01, 2)
        sl_d001 = round(frozen_cfg["slPips"] * 0.01, 2)
        alt_mode = {
            "pipSize": alt_pip,
            "tpDollars": tp_d001,
            "slDollars": sl_d001,
            "spreadPips": alt_spread,
            "slippagePips": alt_slip,
            "commissionPips": 7.0,
            "roundTripCostDollars": 0.21,
            "costToTpPct": round((0.21 / max(0.01, tp_d001)) * 100.0, 1),
            "metrics": alt_d,
            "note": f"With 1 pip = $0.01, TP is only ${tp_d001:.2f} & SL ${sl_d001:.2f}. Raw spread + slip + $7/lot ($0.21 total) consumes over half of TP instantly (which v12 Rule 3 Cost-to-TP 22% guard blocks automatically!). Always run GOLD_PIP_010 ($0.10/pip).",
        }
        lib.dataset_set_pip_size(ds, meta["pipSize"])

    sym_report = {
        "label": meta["label"],
        "assetClass": meta["assetClass"],
        "barCount": n_bars,
        "pipSize": meta["pipSize"],
        "pipPoints": meta["pipPoints"],
        "defaultSpreadPips": meta["defaultSpreadPips"],
        "rawSpreadPips": spread,
        "slippagePips": slip,
        "commissionPerLotUsd": DEFAULT_COMM_USD,
        "pipValuePerLotUsd": pip_val,
        "commissionPipsAt7Usd": round(comm_pips, 3),
        "tpPips": frozen_cfg["tpPips"],
        "slPips": frozen_cfg["slPips"],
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
    reinvest_pct: float = 35.0,
    max_daily_loss_pct: float = 3.0,
    max_account_slots: int = 8,
    max_per_ccy_slots: int = 3,
    commission_per_lot: float = DEFAULT_COMM_USD,
    use_dd_throttle: bool = True,
    trading_days: int = 1298,
    record_curve: bool = True,
):
    """Exact chronological shared-account 14-pair simulator with $7/lot commission-inclusive risk sizing, currency-exposure cap, DD-adaptive throttle, and True Daily Gain metrics."""
    trades_sorted = sorted(trades_all, key=lambda x: (x[0], x[1], x[2]))

    def build_events(slots_lim: int, ccy_lim: int):
        active = []  # list of (ext_t, base_ccy, quote_ccy)
        evs = []
        for tr in trades_sorted:
            ent_t, ext_t, sym, direction, raw_pips, risk_pct, exit_reason, hold_bars, sl_pips, pip_val = tr
            active = [a for a in active if a[0] > ent_t]
            if len(active) >= slots_lim:
                continue
            bc, qc = SYM_CURRENCIES.get(sym, (sym[:3], sym[3:6]))
            if ccy_lim > 0:
                cnt_b = sum(1 for a in active if a[1] == bc or a[2] == bc)
                cnt_q = sum(1 for a in active if a[1] == qc or a[2] == qc)
                if cnt_b >= ccy_lim or cnt_q >= ccy_lim:
                    continue
            active.append((ext_t, bc, qc))
            evs.append((ent_t, ext_t, sym, direction, raw_pips, risk_pct, exit_reason, hold_bars, sl_pips, pip_val))
        evq = []
        for i, ev in enumerate(evs):
            evq.append((ev[0], 0, i))
            evq.append((ev[1], 1, i))
        evq.sort(key=lambda x: (x[0], x[1]))
        return evs, evq

    def run_sizing_pass(
        eff_reinvest_pct: float,
        keep_curve: bool,
        max_risk_dollars: float = 0.0,
        tier_label: str = "",
        init_bal_override: float = 0.0,
        risk_mult: float = 1.0,
        slots_override: int = 0,
        ccy_override: int = -1,
        dl_override: float = -1.0,
        throttle_override=None,
        comm_override: float = -1.0,
    ):
        sl_lim = slots_override if slots_override > 0 else max_account_slots
        ccy_lim = ccy_override if ccy_override >= 0 else max_per_ccy_slots
        dl_lim = dl_override if dl_override >= 0.0 else max_daily_loss_pct
        thr = use_dd_throttle if throttle_override is None else bool(throttle_override)
        comm_usd = commission_per_lot if comm_override < 0.0 else comm_override

        evs, evq = build_events(sl_lim, ccy_lim)
        init_b = init_bal_override if init_bal_override > 0.0 else initial_balance
        bal = init_b
        pk = bal
        mdd = 0.0
        cum_pips = 0.0
        pk_pips = 0.0
        mdd_pips = 0.0
        gp = 0.0
        gl = 0.0
        wins = 0
        tp_cnt = trail_cnt = be_cnt = sl_cnt = 0
        sum_hold_mins = 0
        consec_losses = max_consec_losses = 0
        accepted = 0
        total_comm_paid = 0.0
        total_lots = 0.0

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
        month_end_bal = {}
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
                if dl_lim > 0.0 and day_start_bal > 0.0 and day_pnl <= -day_start_bal * (dl_lim / 100.0):
                    risk_dollars_map[i] = 0.0
                    continue
                sizing_eq = bal
                if eff_reinvest_pct < 99.999 and bal > init_b:
                    sizing_eq = init_b + (max(0.0, eff_reinvest_pct) / 100.0) * (bal - init_b)
                dd_scale = 1.0
                if thr and pk > 0.0:
                    cur_dd = (pk - bal) / pk * 100.0
                    if cur_dd >= 8.0: dd_scale = 0.40
                    elif cur_dd >= 5.0: dd_scale = 0.60
                    elif cur_dd >= 3.0: dd_scale = 0.80
                rd = sizing_eq * ((evs[i][5] * risk_mult * dd_scale) / 100.0)
                if max_risk_dollars > 0.0 and rd > max_risk_dollars:
                    rd = max_risk_dollars
                risk_dollars_map[i] = rd
            else:
                rd = risk_dollars_map.get(i, 0.0)
                if rd <= 0.0:
                    continue
                raw_p = evs[i][4]
                er = evs[i][6]
                hb = evs[i][7]
                sl_p = evs[i][8] if evs[i][8] > 0.0 else 20.0
                pip_val = evs[i][9] if evs[i][9] > 0.0 else 10.0
                comm_p = (comm_usd / pip_val) if comm_usd > 0.0 else 0.0
                net_p = raw_p - comm_p
                eff_sl = sl_p + comm_p
                pnl = rd * (net_p / eff_sl)
                lots_est = rd / (eff_sl * pip_val)
                total_lots += lots_est
                total_comm_paid += lots_est * comm_usd
                bal += pnl
                day_pnl += pnl
                accepted += 1
                sum_hold_mins += hb
                cum_pips += net_p
                if er == 1: tp_cnt += 1
                elif er == 3: trail_cnt += 1
                elif er == 2: be_cnt += 1
                elif er == 0: sl_cnt += 1
                if net_p > 0:
                    gp += net_p
                    wins += 1
                    consec_losses = 0
                else:
                    gl -= net_p
                    consec_losses += 1
                    if consec_losses > max_consec_losses:
                        max_consec_losses = consec_losses
                ent_ts = evs[i][0]
                if ent_ts >= TS_2025:
                    oos_trades += 1
                    oos_pips += net_p
                    if ent_ts < TS_2026:
                        oos25_trades += 1
                        oos25_pips += net_p
                    else:
                        oos26_trades += 1
                        oos26_pips += net_p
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
                dt_m = datetime.datetime.fromtimestamp(ts, tz=datetime.timezone.utc)
                month_end_bal[(dt_m.year, dt_m.month)] = bal
                if keep_curve:
                    curve_raw.append((ts, bal, cum_pips, dd))

        prev_b = init_b
        daily_eq_rets = []
        prof_days = 0
        worst_day = 0.0
        best_day = 0.0
        for dk in sorted(day_end_bal.keys()):
            r = (day_end_bal[dk] - prev_b) / prev_b * 100.0 if prev_b > 0 else 0.0
            daily_eq_rets.append(r)
            if r > 0: prof_days += 1
            if r < worst_day: worst_day = r
            if r > best_day: best_day = r
            prev_b = day_end_bal[dk]

        prev_m = init_b
        prof_months = 0
        sorted_months = sorted(month_end_bal.keys())
        for mk in sorted_months:
            if month_end_bal[mk] > prev_m:
                prof_months += 1
            prev_m = month_end_bal[mk]

        net_ret_pct = (bal - init_b) / init_b * 100.0
        avg_daily_profit_pct = net_ret_pct / trading_days
        avg_daily_profit_dollars = (bal - init_b) / trading_days
        mean_active_day_pct = sum(daily_eq_rets) / len(daily_eq_rets) if daily_eq_rets else 0.0
        sorted_dr = sorted(daily_eq_rets)
        median_active_day_pct = sorted_dr[len(sorted_dr) // 2] if sorted_dr else 0.0
        avg_daily_eq_pct = sum(daily_eq_rets) / trading_days
        geo_daily_pct = ((bal / init_b) ** (1.0 / trading_days) - 1.0) * 100.0 if (bal > 0.0 and init_b > 0.0 and trading_days > 0) else -100.0
        years_span = trading_days / 259.6
        cagr_pct = ((bal / init_b) ** (1.0 / max(0.5, years_span)) - 1.0) * 100.0 if (bal > 0.0 and init_b > 0.0) else -100.0
        calmar_ratio = cagr_pct / mdd if mdd > 0.01 else 0.0

        oos_ret_pct = ((bal - oos_start_bal) / oos_start_bal * 100.0) if (oos_start_bal and oos_start_bal > 0) else 0.0
        oos_daily_pct = oos_ret_pct / 518.0
        oos25_ret_pct = ((oos26_start_bal - oos_start_bal) / oos_start_bal * 100.0) if (oos_start_bal and oos26_start_bal and oos_start_bal > 0) else 0.0
        oos26_ret_pct = ((bal - oos26_start_bal) / oos26_start_bal * 100.0) if (oos26_start_bal and oos26_start_bal > 0) else 0.0

        curve = [{"t": TS_2022, "eq": init_b, "pips": 0.0, "dd": 0.0}]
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
            "initialBalance": init_b,
            "finalBalance": round(bal, 2),
            "netReturnPct": round(net_ret_pct, 2),
            "maxDdPct": round(mdd, 2),
            "maxDdPips": round(mdd_pips, 1),
            "tradingDays": trading_days,
            "avgDailyProfitPct": round(avg_daily_profit_pct, 3),
            "avgDailyProfitDollars": round(avg_daily_profit_dollars, 2),
            "avgDailyEquityPct": round(avg_daily_eq_pct, 3),
            "meanActiveDayPct": round(mean_active_day_pct, 3),
            "medianActiveDayPct": round(median_active_day_pct, 3),
            "geoDailyReturnPct": round(geo_daily_pct, 4),
            "cagrPct": round(cagr_pct, 2),
            "calmarRatio": round(calmar_ratio, 2),
            "worstDayPct": round(worst_day, 2),
            "bestDayPct": round(best_day, 2),
            "profitableActiveDaysPct": round(100.0 * prof_days / len(daily_eq_rets), 1) if daily_eq_rets else 0.0,
            "profitableMonths": prof_months,
            "totalMonths": len(sorted_months),
            "profitableMonthsPct": round(100.0 * prof_months / len(sorted_months), 1) if sorted_months else 0.0,
            "commissionPerLotUsd": comm_usd,
            "totalCommissionUsd": round(total_comm_paid, 2),
            "totalLotsTraded": round(total_lots, 2),
            "maxAccountSlots": sl_lim,
            "maxPerCurrencySlots": ccy_lim,
            "maxDailyLossPct": dl_lim,
            "useDdThrottle": thr,
            "riskMultiplier": risk_mult,
            "oosTrades": oos_trades,
            "oosTradesPerDay": round(oos_trades / 518.0, 2),
            "oosNetPips": round(oos_pips, 1),
            "oosReturnPct": round(oos_ret_pct, 2),
            "oosDailyProfitPct": round(oos_daily_pct, 3),
            "oos2025": {"trades": oos25_trades, "netPips": round(oos25_pips, 1), "returnPct": round(oos25_ret_pct, 2)},
            "oos2026": {"trades": oos26_trades, "netPips": round(oos26_pips, 1), "returnPct": round(oos26_ret_pct, 2)},
            "reinvestPct": eff_reinvest_pct,
            "maxRiskDollars": max_risk_dollars,
            "equityCurve": curve,
        }
        if tier_label:
            out["label"] = tier_label
        return out

    opt_label = f"True Daily Gain Low-DD Vault ({reinvest_pct:.0f}% Reinvest • $7/lot • DD Throttle)"
    vault = run_sizing_pass(reinvest_pct, keep_curve=record_curve, max_risk_dollars=0.0, tier_label=opt_label)
    if record_curve:
        opt_t = dict(vault)
        prop_t = run_sizing_pass(
            50.0, keep_curve=True, max_risk_dollars=0.0,
            tier_label="Prop-Firm Ultra-Low DD Safe (<10% DD • $7/lot)",
            risk_mult=0.55, slots_override=6, ccy_override=2, dl_override=2.5, throttle_override=True,
        )
        turbo_t = run_sizing_pass(
            100.0, keep_curve=True, max_risk_dollars=0.0,
            tier_label="v8-Turbo Max Compound (100% • 1.85x Risk • $7/lot)",
            risk_mult=1.85, slots_override=10, ccy_override=4, dl_override=5.5, throttle_override=False,
        )
        full_t = run_sizing_pass(100.0, keep_curve=True, max_risk_dollars=0.0, tier_label="Full Compound (100% • $7/lot • DD Throttle)")
        ecn_cap = run_sizing_pass(100.0, keep_curve=True, max_risk_dollars=20000.0, tier_label="ECN 100-Lot Cap ($20k/slot • $7/lot)")
        half50 = run_sizing_pass(50.0, keep_curve=True, max_risk_dollars=0.0, tier_label="Half-Kelly (50% Reinvest • $7/lot)")
        vault20 = run_sizing_pass(20.0, keep_curve=True, max_risk_dollars=0.0, tier_label="Profit-Vault (20% Reinvest • $7/lot)")
        fixed = run_sizing_pass(0.0, keep_curve=True, max_risk_dollars=0.0, tier_label="Fixed-Base (0% Linear • $7/lot)")

        vault["tiers"] = {
            "optimum": opt_t,
            "propSafe": prop_t,
            "turboV8": turbo_t,
            "full100": full_t,
            "ecn100Lot": ecn_cap,
            "half50": half50,
            "vault20": vault20,
            "fixed0": fixed,
        }

        vault["full100FinalBalance"] = full_t["finalBalance"]
        vault["full100ReturnPct"] = full_t["netReturnPct"]
        vault["full100DailyProfitPct"] = full_t["avgDailyProfitPct"]
        vault["full100MaxDdPct"] = full_t["maxDdPct"]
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

        # Expanded 14 Starting-Account Verified Benchmarks (Cent 10K-100K + Standard $500-$100K, all NET of $7/lot!)
        starting_accounts = {}
        acct_specs = [
            ("10k_cent",          "10K Cent — True Daily Low-DD ($100)",    10000.0,  "USC", 100.0,    0.0,     "optimum",  "ApexMTF_Account_10K_Cent_100USD.set"),
            ("10k_cent_prop",     "10K Cent — Prop Ultra-Low DD ($100)",    10000.0,  "USC", 100.0,    0.0,     "propSafe", "ApexMTF_Account_10K_Cent_100USD_PropSafe.set"),
            ("10k_cent_turbo",    "10K Cent — v8-Turbo Max ($100)",         10000.0,  "USC", 100.0,    0.0,     "turboV8",  "ApexMTF_Account_10K_Cent_v8Turbo.set"),
            ("20k_cent",          "20K Cent — True Daily Low-DD ($200)",    20000.0,  "USC", 200.0,    0.0,     "optimum",  "ApexMTF_Account_20K_Cent_200USD.set"),
            ("35k_cent",          "35K Cent — True Daily Low-DD ($350)",    35000.0,  "USC", 350.0,    0.0,     "optimum",  "ApexMTF_Account_35K_Cent_350USD.set"),
            ("50k_cent",          "50K Cent — True Daily Low-DD ($500)",    50000.0,  "USC", 500.0,    0.0,     "optimum",  "ApexMTF_Account_50K_Cent_500USD.set"),
            ("100k_cent",         "100K Cent — True Daily Low-DD ($1,000)", 100000.0, "USC", 1000.0,   0.0,     "optimum",  "ApexMTF_Account_100K_Cent_1000USD.set"),
            ("500_std",           "$500 Standard USD — Low-DD Safe",        500.0,    "USD", 500.0,    0.0,     "propSafe", "ApexMTF_Account_500_Standard_USD_LowDD.set"),
            ("1k_std",            "$1K Standard USD — True Daily Low-DD",   1000.0,   "USD", 1000.0,   0.0,     "optimum",  "ApexMTF_Account_1K_Standard_USD_LowDD.set"),
            ("5k_std",            "$5K Standard USD — True Daily Low-DD",   5000.0,   "USD", 5000.0,   0.0,     "optimum",  "ApexMTF_Account_5K_Standard_USD_LowDD.set"),
            ("10k_std",           "$10K Standard USD — True Daily Low-DD",  10000.0,  "USD", 10000.0,  0.0,     "optimum",  "ApexMTF_Account_10K_Standard_USD_LowDD.set"),
            ("25k_std_prop",      "$25K Standard USD — Prop-Firm Safe",     25000.0,  "USD", 25000.0,  20000.0, "propSafe", "ApexMTF_Account_25K_Standard_USD_PropSafe.set"),
            ("50k_std",           "$50K Standard USD — True Daily Low-DD",  50000.0,  "USD", 50000.0,  20000.0, "optimum",  "ApexMTF_Account_50K_Standard_USD.set"),
            ("100k_std_prop",     "$100K Standard USD — Prop-Firm Safe",    100000.0, "USD", 100000.0, 20000.0, "propSafe", "ApexMTF_Account_100K_Standard_USD_PropSafe.set"),
        ]
        for acct_key, acct_name, acct_bal, acct_unit, usd_equiv, max_r_cap, t_mode, set_file in acct_specs:
            if t_mode == "propSafe":
                sim_a = run_sizing_pass(50.0, keep_curve=False, max_risk_dollars=max_r_cap, tier_label=acct_name, init_bal_override=acct_bal, risk_mult=0.55, slots_override=6, ccy_override=2, dl_override=2.5, throttle_override=True)
                eff_re = 50.0
            elif t_mode == "turboV8":
                sim_a = run_sizing_pass(100.0, keep_curve=False, max_risk_dollars=max_r_cap, tier_label=acct_name, init_bal_override=acct_bal, risk_mult=1.85, slots_override=10, ccy_override=4, dl_override=5.5, throttle_override=False)
                eff_re = 100.0
            else:
                sim_a = run_sizing_pass(reinvest_pct, keep_curve=False, max_risk_dollars=max_r_cap, tier_label=acct_name, init_bal_override=acct_bal)
                eff_re = reinvest_pct
            conv = 0.01 if acct_unit == "USC" else 1.0
            starting_accounts[acct_key] = {
                "key": acct_key,
                "label": acct_name,
                "tierMode": t_mode,
                "unit": acct_unit,
                "presetFile": set_file,
                "initialUnits": acct_bal,
                "initialUsd": usd_equiv,
                "finalUnits": sim_a["finalBalance"],
                "finalUsd": round(sim_a["finalBalance"] * conv, 2),
                "netReturnPct": sim_a["netReturnPct"],
                "avgDailyProfitPct": sim_a["avgDailyProfitPct"],
                "avgDailyProfitUnits": sim_a["avgDailyProfitDollars"],
                "avgDailyProfitUsd": round(sim_a["avgDailyProfitDollars"] * conv, 2),
                "geoDailyReturnPct": sim_a["geoDailyReturnPct"],
                "meanActiveDayPct": sim_a["meanActiveDayPct"],
                "profitableActiveDaysPct": sim_a["profitableActiveDaysPct"],
                "profitableMonthsPct": sim_a["profitableMonthsPct"],
                "worstDayPct": sim_a["worstDayPct"],
                "cagrPct": sim_a["cagrPct"],
                "calmarRatio": sim_a["calmarRatio"],
                "maxDdPct": sim_a["maxDdPct"],
                "totalCommissionUsd": round(sim_a["totalCommissionUsd"] * conv, 2),
                "oosReturnPct": sim_a["oosReturnPct"],
                "oos2025ReturnPct": sim_a["oos2025"]["returnPct"],
                "oos2026ReturnPct": sim_a["oos2026"]["returnPct"],
                "reinvestPct": eff_re,
                "maxRiskUnits": max_r_cap,
            }
        vault["startingAccounts"] = starting_accounts

    vault["reinvestPct"] = reinvest_pct
    vault["maxDailyLossPct"] = max_daily_loss_pct
    vault["maxAccountSlots"] = max_account_slots
    vault["maxPerCurrencySlots"] = max_per_ccy_slots
    vault["commissionPerLotUsd"] = commission_per_lot
    vault["useDdThrottle"] = use_dd_throttle
    return vault


def main():
    with open(os.path.join(DATA_DIR, "manifest.json"), "r") as f:
        manifest = json.load(f)

    # Preserve all legacy presets (v8, v9, v10.0, v10.1, v11) and versionHistory rows
    prev_report_path = os.path.join(DATA_DIR, "benchmark_report.json")
    legacy_presets = {"v8": {}, "v9": {}, "v10_0": {}, "v10_1": {}, "v11": {}}
    prev_hist_map = {}
    if os.path.exists(prev_report_path):
        try:
            with open(prev_report_path, "r") as f:
                prev_rep = json.load(f)
            lp = prev_rep.get("legacyPresets", {})
            for k in ("v8", "v9", "v10_0", "v10_1", "v11"):
                if k in lp:
                    legacy_presets[k] = lp[k]
            if not legacy_presets["v11"] and str(prev_rep.get("version", "")).startswith("11"):
                for s_k, s_v in prev_rep.get("symbols", {}).items():
                    legacy_presets["v11"][s_k] = dict(s_v["preset"])
            for row in prev_rep.get("versionHistory", []):
                if row.get("version"):
                    prev_hist_map[row["version"]] = dict(row)
        except Exception as exc:
            print(f"[WARN] Could not load legacy presets: {exc}", flush=True)

    t0 = time.time()
    syms = list(manifest["symbols"].keys())
    n_workers = min(8, os.cpu_count() or 4)
    print(f"=== Apex MTF Scalper v12.0 Training ($7.00/lot ECN + Rollover Guard + Low-DD) across {len(syms)} pairs ({n_workers} workers) ===", flush=True)

    # Pass 1: Strictly In-Sample (2022-2024) joint signal + per-pair TP/SL + Nearest-TP net of $7/lot
    is_results = {}
    with ProcessPoolExecutor(max_workers=n_workers) as ex:
        futs = [ex.submit(select_is_winner, sym, manifest["symbols"][sym]) for sym in syms]
        for fut in futs:
            sym, cfg, nb_pf, is_d, n_bars, n_cfgs = fut.result()
            is_results[sym] = (cfg, nb_pf, is_d)

    missing = [s for s in syms if is_results[s][0] is None]
    if missing:
        raise RuntimeError(f"No viable IS candidates on: {missing}")

    chosen_tp_sl = {s: (is_results[s][0]["tpPips"], is_results[s][0]["slPips"]) for s in syms}
    assert len(set(chosen_tp_sl.values())) == len(syms), f"Duplicate (TP, SL) detected: {chosen_tp_sl}"
    print(f"\n[Verified 14 Distinct IS-Optimal Per-Pair (TP, SL) Levels Net of $7/Lot]: {chosen_tp_sl}", flush=True)

    # Pass 1b: Strictly In-Sample (2022-2024) James-Stein Shrinkage Risk-Parity + True Daily Gain Low-DD calibration
    is_trades_all = []
    with ProcessPoolExecutor(max_workers=n_workers) as ex:
        futs = [ex.submit(capture_is_trades, sym, manifest["symbols"][sym], is_results[sym][0]) for sym in syms]
        for fut in futs:
            _, trs = fut.result()
            is_trades_all.extend(trs)

    raw_w = {}
    for sym in syms:
        is_d = is_results[sym][2]
        sl_p = is_results[sym][0]["slPips"]
        comm_p = DEFAULT_COMM_USD / manifest["symbols"][sym]["pipValuePerLotUsd"]
        eff_sl = sl_p + comm_p
        net_r = is_d["netPips"] / eff_sl
        dd_r = max(7.0, is_d["maxDdPips"] / eff_sl)
        raw_w[sym] = math.sqrt(max(0.02, (is_d["profitFactor"] - 1.0) * (net_r / dd_r)))
    mean_w = sum(raw_w.values()) / len(raw_w)
    norm_w = {s: max(0.82, min(1.18, (raw_w[s] / mean_w) ** 0.28)) for s in syms}

    # Strictly IS (2022-2024, 780 days) sweep for True Daily Gain + Ultra-Low Drawdown (<= 13% IS MaxDD)
    sweep_results = []
    for slots_cap in [8, 10]:
        for ccy_cap in [2, 3]:
            for opt_reinv in [35.0, 50.0, 65.0, 100.0]:
                for dl_cap in [3.0, 3.5]:
                    for k in range(10):
                        br = round(0.55 + 0.05 * k, 2)
                        rmap = {s: round(max(0.42, min(1.30, br * norm_w[s])), 2) for s in syms}
                        scaled_is = [(et, xt, s, d, rp, rmap[s], er, hb, slp, pv) for (et, xt, s, d, rp, _, er, hb, slp, pv) in is_trades_all]
                        sim = simulate_shared_portfolio(
                            scaled_is,
                            initial_balance=10000.0,
                            reinvest_pct=opt_reinv,
                            max_daily_loss_pct=dl_cap,
                            max_account_slots=slots_cap,
                            max_per_ccy_slots=ccy_cap,
                            commission_per_lot=DEFAULT_COMM_USD,
                            use_dd_throttle=True,
                            trading_days=780,
                            record_curve=False,
                        )
                        sweep_results.append({
                            "slots_cap": slots_cap,
                            "ccy_cap": ccy_cap,
                            "opt_reinv": opt_reinv,
                            "dl_cap": dl_cap,
                            "br": br,
                            "is_daily": sim["avgDailyProfitPct"],
                            "is_geo": sim["geoDailyReturnPct"],
                            "is_dd": sim["maxDdPct"],
                            "is_calmar": sim["calmarRatio"],
                            "is_worst": sim["worstDayPct"],
                            "is_green_d": sim["profitableActiveDaysPct"],
                            "is_green_m": sim["profitableMonthsPct"],
                            "is_trades": sim["trades"],
                            "is_pips": sim["netPips"],
                            "rmap": rmap,
                        })

    # Strictly IS selection: MaxDD <= 12.5%, worst day >= -3.8%, high true daily compounded gain (is_geo) & Calmar!
    pref = [x for x in sweep_results if x["is_dd"] <= 12.5 and x["is_worst"] >= -3.8 and x["is_geo"] >= 0.20]
    if not pref:
        pref = [x for x in sweep_results if x["is_dd"] <= 14.5 and x["is_worst"] >= -4.5 and x["is_geo"] >= 0.16]
    if not pref:
        pref = [x for x in sweep_results if x["is_dd"] <= 17.0]
    chosen = max(pref, key=lambda x: x["is_calmar"] * (x["is_geo"] ** 0.55) * (x["is_green_m"] / 100.0)) if pref else min(sweep_results, key=lambda x: x["is_dd"])

    print(
        f"\n[IS True Daily Gain Low-DD Calibration Net of $7/lot] Chosen slots={chosen['slots_cap']} ccyCap={chosen['ccy_cap']} "
        f"reinvest={chosen['opt_reinv']:.0f}% dailyLoss={chosen['dl_cap']:.1f}% baseRisk={chosen['br']:.2f}% | "
        f"IS={chosen['is_trades']}t ({chosen['is_trades']/780.0:.2f}/d) {chosen['is_pips']:+.0f}p | "
        f"TrueGeoDaily={chosen['is_geo']:+.4f}%/d Calmar={chosen['is_calmar']:.2f} MaxDD={chosen['is_dd']:.2f}% WorstDay={chosen['is_worst']:+.2f}% "
        f"GreenD={chosen['is_green_d']:.1f}% GreenM={chosen['is_green_m']:.1f}% | risks={chosen['rmap']}",
        flush=True,
    )

    frozen_cfgs = {}
    for sym in syms:
        cfg = dict(is_results[sym][0])
        cfg["riskPct"] = chosen["rmap"][sym]
        cfg["reinvestPct"] = chosen["opt_reinv"]
        cfg["maxDailyLossPct"] = chosen["dl_cap"]
        cfg["dailyProfitTargetPct"] = 0.0
        cfg["maxRiskDollars"] = 0.0
        cfg["useDdThrottle"] = 1
        cfg["maxPerCurrencySlots"] = chosen["ccy_cap"]
        cfg["commissionPerLot"] = DEFAULT_COMM_USD
        cfg["commAwareBe"] = 1
        cfg["maxCostPctOfTp"] = 22.0
        cfg["avoidRollover"] = 1
        cfg["rolloverStartMin"] = 1315
        cfg["rolloverEndMin"] = 1325
        frozen_cfgs[sym] = cfg

    tp_vals = [frozen_cfgs[s]["tpPips"] for s in syms]
    sl_vals = [frozen_cfgs[s]["slPips"] for s in syms]

    report = {
        "version": "12.0",
        "generatedAtUtc": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "strategyName": "Apex MTF Scalper v12.0 ($7/Lot Raw-ECN + True Daily Gain Low-DD + Universal Symbols + Broker Time Sync)",
        "pairCount": len(syms),
        "inSampleWindow": "2022-01-01 to 2024-12-31",
        "outOfSampleWindow": "2025-01-01 to 2026-12-26",
        "fullWindow": "2022-01-01 to 2026-12-26",
        "costModel": "Raw-Spread ECN (0.2-1.0p Raw Spread + 0.2-0.4p Slippage + $7.00/Lot Round-Turn Commission = 1.10-2.11p All-In)",
        "commissionModel": {
            "commissionPerLotUsd": DEFAULT_COMM_USD,
            "centLotCommissionUsc": 7.0,
            "commAwareBreakEvenAndTrail": True,
            "maxCostPctOfTp": 22.0,
            "rolloverBlackoutUtc": "21:55-22:05 UTC (23:55-00:05 GMT+2 Broker Midnight)",
            "formula": "lots = riskMoney / (slLossPerLot + $7.00); netPips = rawPips - ($7.00 / pipValuePerLot)",
        },
        "tpPipsRange": f"{min(tp_vals):.0f}–{max(tp_vals):.0f}p (14 Distinct $7/Lot IS-Optimal + Nearest-TP Snap)",
        "slPipsRange": f"{min(sl_vals):.0f}–{max(sl_vals):.0f}p (14 Distinct IS-Optimal)",
        "perPairTpSl": {s: {"tpPips": frozen_cfgs[s]["tpPips"], "slPips": frozen_cfgs[s]["slPips"], "nearestTpLookbackM3": frozen_cfgs[s]["nearestTpLookbackM3"], "nearestTpMinRatio": frozen_cfgs[s]["nearestTpMinRatio"], "commPipsAt7Usd": round(DEFAULT_COMM_USD / manifest["symbols"][s]["pipValuePerLotUsd"], 3)} for s in syms},
        "riskCalibration": {
            "method": "IS-Only $7/Lot Commission-Inclusive James-Stein Shrinkage Risk-Parity + Currency-Exposure Cap + DD-Adaptive Throttle",
            "baseRiskPct": chosen["br"],
            "optimumReinvestPct": chosen["opt_reinv"],
            "maxDailyLossPct": chosen["dl_cap"],
            "slotsCap": chosen["slots_cap"],
            "maxPerCurrencySlots": chosen["ccy_cap"],
            "useDdThrottle": True,
            "commissionPerLotUsd": DEFAULT_COMM_USD,
            "weights": {s: round(v, 3) for s, v in norm_w.items()},
        },
        "symbols": {},
        "portfolio": {},
        "legacyPresets": legacy_presets,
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
        reinvest_pct=chosen["opt_reinv"],
        max_daily_loss_pct=chosen["dl_cap"],
        max_account_slots=chosen["slots_cap"],
        max_per_ccy_slots=chosen["ccy_cap"],
        commission_per_lot=DEFAULT_COMM_USD,
        use_dd_throttle=True,
        trading_days=1298,
        record_curve=True,
    )
    report["portfolio"] = portfolio

    v12_full_pos = sum(1 for s in syms if report["symbols"][s]["full"]["netPips"] > 0)
    v12_is_pos = sum(1 for s in syms if report["symbols"][s]["inSample"]["netPips"] > 0)
    v12_oos_pos = sum(1 for s in syms if report["symbols"][s]["outOfSample"]["netPips"] > 0)

    hist_rows = []
    for vkey in ["v6.0", "v7.0", "v8.0", "v9.0", "v10.0", "v10.1", "v11.0", "v11.1"]:
        if vkey in prev_hist_map:
            hist_rows.append(prev_hist_map[vkey])

    hist_rows.append({
        "version": "v12.0",
        "sizing": f"True Daily Low-DD ({chosen['opt_reinv']:.0f}% • $7/lot • DD Throttle)",
        "slotsCap": portfolio["maxAccountSlots"],
        "pairs5yIsOos": f"{v12_full_pos}/14 · {v12_is_pos}/14 · {v12_oos_pos}/14",
        "trades": portfolio["trades"],
        "winRate": portfolio["winRate"],
        "profitFactor": portfolio["profitFactor"],
        "netPips": portfolio["netPips"],
        "finalBalance": portfolio["finalBalance"],
        "avgDailyProfitPct": portfolio["avgDailyProfitPct"],
        "geoDailyReturnPct": portfolio["geoDailyReturnPct"],
        "meanActiveDayPct": portfolio["meanActiveDayPct"],
        "profitableActiveDaysPct": portfolio["profitableActiveDaysPct"],
        "profitableMonthsPct": portfolio["profitableMonthsPct"],
        "calmarRatio": portfolio["calmarRatio"],
        "maxDdPct": portfolio["maxDdPct"],
        "worstDayPct": portfolio["worstDayPct"],
        "oos2025ReturnPct": portfolio["oos2025"]["returnPct"],
        "oos2026ReturnPct": portfolio["oos2026"]["returnPct"],
        "keyUpgrade": f"$7/lot ECN rules + Broker Time/Auto-DST/Rollover guard + Universal symbols + Currency Cap ({chosen['ccy_cap']}) + DD Throttle ({portfolio['maxDdPct']:.1f}% MaxDD, Calmar {portfolio['calmarRatio']:.2f}, 57 ready .set files)",
    })
    report["versionHistory"] = hist_rows

    sym_idx_map = {s: idx for idx, s in enumerate(syms)}
    sorted_all = sorted(all_trades, key=lambda x: (x[0], x[1], x[2]))
    pt_payload = {
        "version": "12.0",
        "tradingDays": 1298,
        "defaultSlots": chosen["slots_cap"],
        "defaultMaxPerCurrencySlots": chosen["ccy_cap"],
        "defaultReinvestPct": chosen["opt_reinv"],
        "defaultMaxDailyLossPct": chosen["dl_cap"],
        "defaultCommissionPerLot": DEFAULT_COMM_USD,
        "defaultUseDdThrottle": True,
        "pipsAreRawBeforeCommission": True,
        "symbols": syms,
        "baseRisks": [frozen_cfgs[s]["riskPct"] for s in syms],
        "baseTpPips": [frozen_cfgs[s]["tpPips"] for s in syms],
        "baseSlPips": [frozen_cfgs[s]["slPips"] for s in syms],
        "pipValuesUsd": [manifest["symbols"][s]["pipValuePerLotUsd"] for s in syms],
        "trades": [
            [int(et), int(xt), sym_idx_map[s], int(d), round(float(rp), 4), int(er), int(hb), round(float(slp), 1)]
            for (et, xt, s, d, rp, _, er, hb, slp, _) in sorted_all
        ],
    }
    pt_path = os.path.join(DATA_DIR, "portfolio_trades.json")
    with open(pt_path, "w") as f:
        json.dump(pt_payload, f, separators=(",", ":"))
    print(f"Saved {pt_path} ({os.path.getsize(pt_path) / 1024:.1f} KB, {len(pt_payload['trades'])} trades)", flush=True)

    print(f"\n=== APEX MTF SCALPER v12.0 — {len(syms)}-PAIR PORTFOLIO NET OF $7.00/LOT COMMISSION (2022–2026) ===", flush=True)
    print(
        f"Pairs+: {v12_full_pos}/14 Full · {v12_is_pos}/14 IS · {v12_oos_pos}/14 OOS | "
        f"Slots={portfolio['maxAccountSlots']} CcyCap={portfolio['maxPerCurrencySlots']} | "
        f"Trades={portfolio['trades']} ({portfolio['tradesPerDay']:.2f}/d) WR={portfolio['winRate']}% PF={portfolio['profitFactor']} Net={portfolio['netPips']:+.1f}p\n"
        f"Flagship True Daily Low-DD: Final=${portfolio['finalBalance']:,.2f} ({portfolio['netReturnPct']:+.2f}%) | "
        f"TrueGeoDaily={portfolio['geoDailyReturnPct']:+.4f}%/d MeanActDay={portfolio['meanActiveDayPct']:+.3f}%/d CAGR={portfolio['cagrPct']:+.1f}%/yr | "
        f"MaxDD={portfolio['maxDdPct']:.2f}% WorstDay={portfolio['worstDayPct']:+.2f}% Calmar={portfolio['calmarRatio']:.2f} | "
        f"GreenDays={portfolio['profitableActiveDaysPct']:.1f}% GreenMonths={portfolio['profitableMonthsPct']:.1f}% | "
        f"Total$7/LotComm=${portfolio['totalCommissionUsd']:,.2f} | "
        f"OOS25={portfolio['oos2025']['returnPct']:+.2f}% ({portfolio['oos2025']['netPips']:+.0f}p) | OOS26={portfolio['oos2026']['returnPct']:+.2f}% ({portfolio['oos2026']['netPips']:+.0f}p)",
        flush=True,
    )
    for tk, tv in portfolio["tiers"].items():
        print(
            f"  Tier [{tk:10s}]: Final=${tv['finalBalance']:14,.2f} | GeoD={tv['geoDailyReturnPct']:+.4f}% MeanActD={tv['meanActiveDayPct']:+.3f}% "
            f"ArithD={tv['avgDailyProfitPct']:+9.3f}% | MaxDD={tv['maxDdPct']:5.2f}% WorstD={tv['worstDayPct']:+6.2f}% Calmar={tv['calmarRatio']:5.2f} | "
            f"GreenD={tv['profitableActiveDaysPct']:4.1f}% GreenM={tv['profitableMonthsPct']:4.1f}% | OOS25={tv['oos2025']['returnPct']:+7.2f}% OOS26={tv['oos2026']['returnPct']:+7.2f}%",
            flush=True,
        )

    out_path = os.path.join(DATA_DIR, "benchmark_report.json")
    with open(out_path, "w") as f:
        json.dump(report, f)
    print(f"\nSaved {out_path} ({os.path.getsize(out_path) / 1024:.1f} KB) in {time.time() - t0:.1f}s", flush=True)


if __name__ == "__main__":
    main()
