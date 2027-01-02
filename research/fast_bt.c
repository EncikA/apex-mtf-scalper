/*
 * fast_bt.c — High-speed strictly causal multi-timeframe (M1/M3/M15/M30) scalping backtest engine.
 *
 * Strategy Architecture (Apex MTF Scalper v10 — 10-Pip Step Trailing Stop + Valid-Setup Continuation Re-Entry):
 *   - Mode 0 (CalmSnap): Macro M30 + M15 + ER10 anti-waterfall + Calm M3 ATR
 *                        + Value Dislocation + RSI(9) + M3 absorption candle + M1 confirm.
 *   - Mode 1 (ImpulseBO): Macro M30 + M15 strict stack + ER10 trend efficiency
 *                        + Calm M3 ATR + Donchian M3 box breakout + M1 impulse.
 *   - Mode 2 (Hybrid): CalmSnap + ImpulseBO.
 *   - Mode 3 (Snap+Range): CalmSnap + Quiet-Session RangeRevert (low-ER equilibrium reversion).
 *   - Mode 4 (AllWeather): CalmSnap + ImpulseBO + RangeRevert (24/5 continuous multi-regime).
 *   - Mode 5 (WickSnap): 2-bar closed M3 wick & RSI extreme snapback.
 *   - Mode 6 (Wick+Range): WickSnap + trend-guarded WickRange reversion.
 *   - Mode 7 (TrendPulse): CloseSnap + RangeRevert + active-trend M3 EMA(slow) pullback.
 *   - v10.0 Upgrade: 10-pip step trailing SL with dynamic runner TP extension + valid-setup continuation re-entry.
 *
 * Compile:
 *   gcc -O3 -Wall -Wextra -shared -fPIC -o research/fast_bt.so research/fast_bt.c -lm
 */

#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>

#define NUM_YEARS 5

typedef struct {
    int32_t n;
    uint32_t *t;
    double *o, *h, *l, *c;
    double *ema_fast;
    double *ema_slow;
    double *rsi_fast;  /* RSI(9) */
    double *rsi_std;   /* RSI(14) */
    double *atr;       /* Wilder ATR(14) */
    double *adx;       /* Wilder ADX(14) */
    double *er;        /* Kaufman Efficiency Ratio(10) */
} TFData;

typedef struct {
    /* Layer 1: M30 Macro Trend */
    int32_t ema_fast_m30;
    int32_t ema_slow_m30;
    double min_slope_m30_pips;

    /* Layer 2: M15 Structure & Regime Quality */
    int32_t ema_fast_m15;
    int32_t ema_slow_m15;
    double m15_trend_tol_atr;
    double min_er_m15;
    double max_er_m15;

    /* Layer 3: M3 Calm-ATR & Setup Geometry */
    int32_t ema_fast_m3;
    int32_t ema_slow_m3;
    double min_atr_m3_pips;
    double max_atr_m3_pips;
    int32_t entry_mode;          /* 0=CalmSnap, 1=ImpulseBO, 2=Hybrid, 3=Snap+Range, 4=AllWeather, 5=WickSnap, 6=Wick+Range, 7=TrendPulse */
    double stretch_atr_m15;      /* CalmSnap: M3 close distance beyond M15 EMA_fast */
    double oversold_rsi_m3;      /* CalmSnap/RangeRevert: M3 RSI(9) threshold */
    int32_t donchian_bars_m3;    /* ImpulseBO: lookback closed M3 bars */
    double max_box_atr_m15;      /* ImpulseBO: max box height as multiple of M15 ATR(14) */

    /* Layer 4: M1 Precision Confirmation */
    int32_t ema_fast_m1;
    double min_body_ratio_m1;
    int32_t require_m1_micro_break;

    /* Risk, Session, Execution */
    int32_t session_start_utc;
    int32_t session_end_utc;
    int32_t cooldown_bars;
    double max_daily_loss_pct;

    double tp_pips;
    double sl_pips;
    int32_t use_be;
    double be_trigger_pips;
    double be_lock_pips;

    double spread_pips;
    double slippage_pips;
    double risk_pct;
    double initial_balance;

    /* v3 24/5 Continuous Multi-Slot & RangeRevert Controls */
    int32_t max_positions;
    int32_t min_entry_spacing_bars;
    double min_slot_dist_pips;
    int32_t eval_every_m1;
    double max_m1_range_pips;
    double range_max_er_m15;
    double range_stretch_atr_m15;
    double max_atr_m3_bps;

    /* v5 24/5 Profit-Vault, Waterfall Cap & RangeRevert Trend Guard Controls */
    double max_stretch_atr_m15;
    int32_t range_trend_guard;
    double reinvest_pct;
    double daily_profit_target_pct;
    double max_risk_dollars;

    /* Strategy selector: 0=Apex MTF v10, 1=Baseline EMA(9/21) M1, 2=Baseline RSI(14) M1, 3=Baseline M1+M15 */
    int32_t strategy_type;

    /* Date filter (UTC epoch seconds; 0 = unfiltered) */
    uint32_t start_utc;
    uint32_t end_utc;

    /* v10 10-Pip Step Trailing Stop & Valid-Setup Continuation Re-Entry */
    int32_t use_trailing;
    double trail_start_pips;
    double trail_dist_pips;
    double trail_step_pips;
    int32_t trail_extend_tp;
    int32_t use_reentry;
    int32_t reentry_window_bars;

    /* v11 Per-Pair TP/SL + Causal Nearest-TP Structural Adjustment */
    int32_t use_nearest_tp;
    int32_t nearest_tp_lookback_m3;
    double nearest_tp_buffer_pips;
    double nearest_tp_min_ratio;

    /* v12 $7/Lot ECN Commission Rules, Broker Rollover Blackout & Low-DD Throttle */
    double commission_per_lot;
    double pip_value_per_lot;
    int32_t comm_aware_be;
    double max_cost_pct_of_tp;
    int32_t avoid_rollover;
    int32_t rollover_start_min;
    int32_t rollover_end_min;
    int32_t use_dd_throttle;
} Params;

typedef struct {
    uint32_t entry_t;
    uint32_t exit_t;
    int32_t dir;         /* +1 long, -1 short */
    double entry_price;
    double exit_price;
    double pips;
    double pnl;
    double equity_after;
    int32_t exit_reason; /* 0=SL, 1=TP, 2=BE, 3=TRAIL, 4=EOD */
    int32_t setup_kind;  /* 0=CalmSnap, 1=ImpulseBO, 2=RangeRevert, 3=Baseline, 4=WickSnap, 5=TrendPull, 6=ReEntry */
    int32_t hold_bars;
} TradeRec;

typedef struct {
    int32_t trades;
    int32_t wins;
    int32_t losses;
    int32_t be_trades;
    int32_t longs;
    int32_t shorts;
    double net_pips;
    double gross_profit_pips;
    double gross_loss_pips;
    double profit_factor;
    double win_rate;
    double expectancy_pips;
    double avg_win_pips;
    double avg_loss_pips;
    double final_balance;
    double net_return_pct;
    double max_dd_pct;
    double max_dd_pips;
    double sharpe_approx;
    int32_t max_consec_losses;
    double avg_hold_mins;
    int32_t active_hours;
    double year_pips[NUM_YEARS];
    int32_t year_trades[NUM_YEARS];
    double year_pf[NUM_YEARS];
    double year_gp[NUM_YEARS];
    double year_gl[NUM_YEARS];
    int32_t year_wins[NUM_YEARS];
    double year_dd_pct[NUM_YEARS];
    int32_t trading_days;
    double daily_return_on_base_pct;
    double avg_daily_equity_pct;
    int32_t trail_trades;
    int32_t reentry_trades;
    int32_t nearest_tp_snaps;
    double total_commission_usd;
    double comm_pips_per_trade;
    double geo_daily_pct;
    double worst_day_pct;
    int32_t green_days;
    int32_t active_days;
    double green_days_pct;
} Metrics;

static inline void epoch_to_ymd_hw(uint32_t t, int *year, int *month, int *day, int *hour, int *wday) {
    uint32_t days = t / 86400U;
    uint32_t rem = t % 86400U;
    *hour = (int)(rem / 3600U);
    *wday = (int)((days + 4U) % 7U);
    int64_t z = (int64_t)days + 719468;
    int64_t era = (z >= 0 ? z : z - 146096) / 146097;
    uint64_t doe = (uint64_t)(z - era * 146097);
    uint64_t yoe = (doe - doe/1460 + doe/36524 - doe/146096) / 365;
    int64_t y = (int64_t)yoe + era * 400;
    uint64_t doy = doe - (365*yoe + yoe/4 - yoe/100);
    uint64_t mp = (5*doy + 2) / 153;
    uint64_t d = doy - (153*mp + 2)/5 + 1;
    uint64_t m = mp < 10 ? mp + 3 : mp - 9;
    y += (m <= 2);
    *year = (int)y;
    *month = (int)m;
    *day = (int)d;
}

static inline int is_in_session(int hour, int start_h, int end_h) {
    if (start_h == end_h || (start_h == 0 && end_h == 24)) return 1;
    if (start_h < end_h) return (hour >= start_h && hour < end_h);
    return (hour >= start_h || hour < end_h);
}

static void calc_ema(const double *src, int32_t n, int32_t period, double *out) {
    if (n <= 0 || period <= 0) return;
    double alpha = 2.0 / (period + 1.0);
    double sum = 0.0;
    int32_t seed = period < n ? period : n;
    for (int32_t i = 0; i < seed; i++) {
        sum += src[i];
        out[i] = sum / (i + 1);
    }
    if (period <= n) {
        out[period - 1] = sum / period;
        for (int32_t i = period; i < n; i++) {
            out[i] = alpha * src[i] + (1.0 - alpha) * out[i - 1];
        }
    }
}

static void calc_rsi(const double *close, int32_t n, int32_t period, double *out) {
    for (int32_t i = 0; i < n; i++) out[i] = 50.0;
    if (n <= period) return;
    double avg_g = 0.0, avg_l = 0.0;
    for (int32_t i = 1; i <= period; i++) {
        double d = close[i] - close[i - 1];
        if (d > 0.0) avg_g += d;
        else avg_l -= d;
    }
    avg_g /= period;
    avg_l /= period;
    out[period] = (avg_l == 0.0) ? (avg_g == 0.0 ? 50.0 : 100.0) : (100.0 - 100.0 / (1.0 + avg_g / avg_l));
    for (int32_t i = period + 1; i < n; i++) {
        double d = close[i] - close[i - 1];
        double g = d > 0.0 ? d : 0.0;
        double l = d < 0.0 ? -d : 0.0;
        avg_g = (avg_g * (period - 1) + g) / period;
        avg_l = (avg_l * (period - 1) + l) / period;
        out[i] = (avg_l == 0.0) ? (avg_g == 0.0 ? 50.0 : 100.0) : (100.0 - 100.0 / (1.0 + avg_g / avg_l));
    }
}

static void calc_atr(const double *h, const double *l, const double *c, int32_t n, int32_t period, double *out) {
    for (int32_t i = 0; i < n; i++) out[i] = 0.0;
    if (n <= period) return;
    double sum_tr = 0.0;
    for (int32_t i = 1; i <= period; i++) {
        double tr1 = h[i] - l[i];
        double tr2 = fabs(h[i] - c[i - 1]);
        double tr3 = fabs(l[i] - c[i - 1]);
        double tr = tr1 > tr2 ? (tr1 > tr3 ? tr1 : tr3) : (tr2 > tr3 ? tr2 : tr3);
        sum_tr += tr;
    }
    double atr = sum_tr / period;
    out[period] = atr;
    for (int32_t i = period + 1; i < n; i++) {
        double tr1 = h[i] - l[i];
        double tr2 = fabs(h[i] - c[i - 1]);
        double tr3 = fabs(l[i] - c[i - 1]);
        double tr = tr1 > tr2 ? (tr1 > tr3 ? tr1 : tr3) : (tr2 > tr3 ? tr2 : tr3);
        atr = (atr * (period - 1) + tr) / period;
        out[i] = atr;
    }
}

static void calc_er(const double *c, int32_t n, int32_t period, double *out) {
    for (int32_t i = 0; i < n; i++) out[i] = 0.0;
    if (n <= period) return;
    double path = 0.0;
    for (int32_t i = 1; i <= period; i++) path += fabs(c[i] - c[i - 1]);
    out[period] = (path > 0.0) ? fabs(c[period] - c[0]) / path : 0.0;
    for (int32_t i = period + 1; i < n; i++) {
        path += fabs(c[i] - c[i - 1]) - fabs(c[i - period] - c[i - period - 1]);
        out[i] = (path > 1e-12) ? fabs(c[i] - c[i - period]) / path : 0.0;
    }
}

static TFData *resample_tf(const TFData *m1, uint32_t tf_sec) {
    TFData *tf = (TFData *)calloc(1, sizeof(TFData));
    int32_t cap = m1->n;
    tf->t = (uint32_t *)malloc(cap * sizeof(uint32_t));
    tf->o = (double *)malloc(cap * sizeof(double));
    tf->h = (double *)malloc(cap * sizeof(double));
    tf->l = (double *)malloc(cap * sizeof(double));
    tf->c = (double *)malloc(cap * sizeof(double));
    int32_t k = -1;
    uint32_t cur_bucket = 0xFFFFFFFFU;
    for (int32_t i = 0; i < m1->n; i++) {
        uint32_t b = (m1->t[i] / tf_sec) * tf_sec;
        if (b != cur_bucket) {
            cur_bucket = b;
            k++;
            tf->t[k] = b;
            tf->o[k] = m1->o[i];
            tf->h[k] = m1->h[i];
            tf->l[k] = m1->l[i];
            tf->c[k] = m1->c[i];
        } else {
            if (m1->h[i] > tf->h[k]) tf->h[k] = m1->h[i];
            if (m1->l[i] < tf->l[k]) tf->l[k] = m1->l[i];
            tf->c[k] = m1->c[i];
        }
    }
    tf->n = k + 1;
    tf->t = (uint32_t *)realloc(tf->t, tf->n * sizeof(uint32_t));
    tf->o = (double *)realloc(tf->o, tf->n * sizeof(double));
    tf->h = (double *)realloc(tf->h, tf->n * sizeof(double));
    tf->l = (double *)realloc(tf->l, tf->n * sizeof(double));
    tf->c = (double *)realloc(tf->c, tf->n * sizeof(double));
    return tf;
}

typedef struct {
    TFData *m1, *m3, *m15, *m30;
    int32_t *map3, *map15, *map30;
    int32_t *m1_year, *m1_day, *m1_hour, *m1_wday;
    double *m1_ema9, *m1_ema21;
    int32_t cached_m1_ef;
    int32_t cached_m3_ef, cached_m3_es;
    int32_t cached_m15_ef, cached_m15_es;
    int32_t cached_m30_ef, cached_m30_es;
    double pip_size;
} Dataset;

static void build_causal_map(const TFData *m1, const TFData *htf, uint32_t tf_sec, int32_t *map_out) {
    int32_t j = -1;
    for (int32_t i = 0; i < m1->n; i++) {
        uint32_t t = m1->t[i];
        while (j + 1 < htf->n && htf->t[j + 1] + tf_sec <= t) {
            j++;
        }
        map_out[i] = j;
    }
}

void *dataset_create(const uint32_t *t, const int32_t *o, const int32_t *h, const int32_t *l, const int32_t *c,
                     int32_t n, double scale, double pip_size) {
    Dataset *ds = (Dataset *)calloc(1, sizeof(Dataset));
    ds->pip_size = pip_size;

    TFData *m1 = (TFData *)calloc(1, sizeof(TFData));
    m1->n = n;
    m1->t = (uint32_t *)malloc(n * sizeof(uint32_t));
    m1->o = (double *)malloc(n * sizeof(double));
    m1->h = (double *)malloc(n * sizeof(double));
    m1->l = (double *)malloc(n * sizeof(double));
    m1->c = (double *)malloc(n * sizeof(double));
    double inv_s = 1.0 / scale;
    for (int32_t i = 0; i < n; i++) {
        m1->t[i] = t[i];
        m1->o[i] = o[i] * inv_s;
        m1->h[i] = h[i] * inv_s;
        m1->l[i] = l[i] * inv_s;
        m1->c[i] = c[i] * inv_s;
    }
    ds->m1 = m1;
    ds->m3 = resample_tf(m1, 180);
    ds->m15 = resample_tf(m1, 900);
    ds->m30 = resample_tf(m1, 1800);

    ds->map3 = (int32_t *)malloc(n * sizeof(int32_t));
    ds->map15 = (int32_t *)malloc(n * sizeof(int32_t));
    ds->map30 = (int32_t *)malloc(n * sizeof(int32_t));
    build_causal_map(m1, ds->m3, 180, ds->map3);
    build_causal_map(m1, ds->m15, 900, ds->map15);
    build_causal_map(m1, ds->m30, 1800, ds->map30);

    ds->m1_year = (int32_t *)malloc(n * sizeof(int32_t));
    ds->m1_day = (int32_t *)malloc(n * sizeof(int32_t));
    ds->m1_hour = (int32_t *)malloc(n * sizeof(int32_t));
    ds->m1_wday = (int32_t *)malloc(n * sizeof(int32_t));
    for (int32_t i = 0; i < n; i++) {
        int y, mo, d, hr, wd;
        epoch_to_ymd_hw(t[i], &y, &mo, &d, &hr, &wd);
        ds->m1_year[i] = y;
        ds->m1_day[i] = (int32_t)(t[i] / 86400U);
        ds->m1_hour[i] = hr;
        ds->m1_wday[i] = wd;
    }

    m1->rsi_fast = (double *)malloc(m1->n * sizeof(double));
    m1->rsi_std = (double *)malloc(m1->n * sizeof(double));
    m1->ema_fast = (double *)malloc(m1->n * sizeof(double));
    ds->m1_ema9 = (double *)malloc(m1->n * sizeof(double));
    ds->m1_ema21 = (double *)malloc(m1->n * sizeof(double));
    calc_rsi(m1->c, m1->n, 9, m1->rsi_fast);
    calc_rsi(m1->c, m1->n, 14, m1->rsi_std);
    calc_ema(m1->c, m1->n, 9, ds->m1_ema9);
    calc_ema(m1->c, m1->n, 21, ds->m1_ema21);
    ds->cached_m1_ef = -1;

    TFData *m3 = ds->m3;
    m3->ema_fast = (double *)malloc(m3->n * sizeof(double));
    m3->ema_slow = (double *)malloc(m3->n * sizeof(double));
    m3->rsi_fast = (double *)malloc(m3->n * sizeof(double));
    m3->atr = (double *)malloc(m3->n * sizeof(double));
    calc_rsi(m3->c, m3->n, 9, m3->rsi_fast);
    calc_atr(m3->h, m3->l, m3->c, m3->n, 14, m3->atr);
    ds->cached_m3_ef = -1;
    ds->cached_m3_es = -1;

    TFData *m15 = ds->m15;
    m15->ema_fast = (double *)malloc(m15->n * sizeof(double));
    m15->ema_slow = (double *)malloc(m15->n * sizeof(double));
    m15->atr = (double *)malloc(m15->n * sizeof(double));
    m15->er = (double *)malloc(m15->n * sizeof(double));
    calc_atr(m15->h, m15->l, m15->c, m15->n, 14, m15->atr);
    calc_er(m15->c, m15->n, 10, m15->er);
    ds->cached_m15_ef = -1;
    ds->cached_m15_es = -1;

    TFData *m30 = ds->m30;
    m30->ema_fast = (double *)malloc(m30->n * sizeof(double));
    m30->ema_slow = (double *)malloc(m30->n * sizeof(double));
    m30->atr = (double *)malloc(m30->n * sizeof(double));
    calc_atr(m30->h, m30->l, m30->c, m30->n, 14, m30->atr);
    ds->cached_m30_ef = -1;
    ds->cached_m30_es = -1;

    return (void *)ds;
}

static void free_tf(TFData *tf) {
    if (!tf) return;
    free(tf->t); free(tf->o); free(tf->h); free(tf->l); free(tf->c);
    free(tf->ema_fast); free(tf->ema_slow); free(tf->rsi_fast); free(tf->rsi_std);
    free(tf->atr); free(tf->adx); free(tf->er);
    free(tf);
}

void dataset_free(void *ptr) {
    Dataset *ds = (Dataset *)ptr;
    if (!ds) return;
    free_tf(ds->m1); free_tf(ds->m3); free_tf(ds->m15); free_tf(ds->m30);
    free(ds->map3); free(ds->map15); free(ds->map30);
    free(ds->m1_year); free(ds->m1_day); free(ds->m1_hour); free(ds->m1_wday);
    free(ds->m1_ema9); free(ds->m1_ema21);
    free(ds);
}

void dataset_set_pip_size(void *ptr, double pip_size) {
    Dataset *ds = (Dataset *)ptr;
    ds->pip_size = pip_size;
}

static void ensure_emas(Dataset *ds, const Params *p) {
    if (ds->cached_m1_ef != p->ema_fast_m1) {
        calc_ema(ds->m1->c, ds->m1->n, p->ema_fast_m1, ds->m1->ema_fast);
        ds->cached_m1_ef = p->ema_fast_m1;
    }
    if (ds->cached_m3_ef != p->ema_fast_m3) {
        calc_ema(ds->m3->c, ds->m3->n, p->ema_fast_m3, ds->m3->ema_fast);
        ds->cached_m3_ef = p->ema_fast_m3;
    }
    if (ds->cached_m3_es != p->ema_slow_m3) {
        calc_ema(ds->m3->c, ds->m3->n, p->ema_slow_m3, ds->m3->ema_slow);
        ds->cached_m3_es = p->ema_slow_m3;
    }
    if (ds->cached_m15_ef != p->ema_fast_m15) {
        calc_ema(ds->m15->c, ds->m15->n, p->ema_fast_m15, ds->m15->ema_fast);
        ds->cached_m15_ef = p->ema_fast_m15;
    }
    if (ds->cached_m15_es != p->ema_slow_m15) {
        calc_ema(ds->m15->c, ds->m15->n, p->ema_slow_m15, ds->m15->ema_slow);
        ds->cached_m15_es = p->ema_slow_m15;
    }
    if (ds->cached_m30_ef != p->ema_fast_m30) {
        calc_ema(ds->m30->c, ds->m30->n, p->ema_fast_m30, ds->m30->ema_fast);
        ds->cached_m30_ef = p->ema_fast_m30;
    }
    if (ds->cached_m30_es != p->ema_slow_m30) {
        calc_ema(ds->m30->c, ds->m30->n, p->ema_slow_m30, ds->m30->ema_slow);
        ds->cached_m30_es = p->ema_slow_m30;
    }
}

typedef struct {
    int active;
    int dir;
    int setup;
    int be_armed;
    int trailed;
    int snapped_tp;
    int32_t entry_i;
    uint32_t entry_t;
    double entry_price;
    double sl_price;
    double tp_price;
    double sl_pips;
    double tp_pips;
    double trail_start_pips;
    double risk_dollars;
} Slot;

static inline double calc_nearest_tp_price(
    const TFData *m3, int32_t i3, int sig, double fill_price,
    double spread, double pip, double inv_pip,
    double base_tp_pips, double sl_pips,
    int32_t lookback_m3, double buffer_pips, double min_ratio,
    int *out_snapped
) {
    *out_snapped = 0;
    double base_tp_price = (sig == 1)
        ? (fill_price + base_tp_pips * pip)
        : (fill_price - base_tp_pips * pip);
    if (i3 < 2 || base_tp_pips <= 0.0) return base_tp_price;

    int32_t L = lookback_m3 < 4 ? 4 : (lookback_m3 > 120 ? 120 : lookback_m3);
    double buf = buffer_pips < 0.0 ? 0.0 : (buffer_pips > 10.0 ? 10.0 : buffer_pips);
    double mr = (min_ratio > 0.10 && min_ratio < 0.98) ? min_ratio : 0.65;
    double min_tp_pips = fmax(6.0, fmax(base_tp_pips * mr, sl_pips * 0.75));
    if (min_tp_pips >= base_tp_pips - 0.1) return base_tp_price;

    int32_t max_k = (i3 - 1 < L) ? (i3 - 1) : L;
    double best_d = base_tp_pips;
    double best_price = base_tp_price;

    /* Pass 1: Closed 3-bar local M3 swing pivots (idx-1, idx, idx+1 all <= i3, 100% closed) */
    for (int32_t k = 1; k <= max_k; k++) {
        int32_t idx = i3 - k;
        if (sig == 1) {
            double h_piv = m3->h[idx];
            if (h_piv >= m3->h[idx - 1] && h_piv >= m3->h[idx + 1]) {
                double cand = h_piv - buf * pip;
                double d = (cand - fill_price) * inv_pip;
                if (d >= min_tp_pips && d < best_d - 1e-9) {
                    best_d = d;
                    best_price = cand;
                    *out_snapped = 1;
                }
            }
        } else {
            double l_piv = m3->l[idx];
            if (l_piv <= m3->l[idx - 1] && l_piv <= m3->l[idx + 1]) {
                double cand = l_piv + spread + buf * pip;
                double d = (fill_price - cand) * inv_pip;
                if (d >= min_tp_pips && d < best_d - 1e-9) {
                    best_d = d;
                    best_price = cand;
                    *out_snapped = 1;
                }
            }
        }
    }

    /* Pass 2: Closed L-bar M3 range extreme fallback if no 3-bar pivot matched */
    if (!(*out_snapped)) {
        if (sig == 1) {
            double max_h = m3->h[i3];
            for (int32_t k = 1; k <= max_k; k++) {
                if (m3->h[i3 - k] > max_h) max_h = m3->h[i3 - k];
            }
            double cand = max_h - buf * pip;
            double d = (cand - fill_price) * inv_pip;
            if (d >= min_tp_pips && d < best_d - 1e-9) {
                best_price = cand;
                *out_snapped = 1;
            }
        } else {
            double min_l = m3->l[i3];
            for (int32_t k = 1; k <= max_k; k++) {
                if (m3->l[i3 - k] < min_l) min_l = m3->l[i3 - k];
            }
            double cand = min_l + spread + buf * pip;
            double d = (fill_price - cand) * inv_pip;
            if (d >= min_tp_pips && d < best_d - 1e-9) {
                best_price = cand;
                *out_snapped = 1;
            }
        }
    }
    return best_price;
}

static inline int is_in_rollover_window(int min_of_day, int start_min, int end_min) {
    if (start_min == end_min) return 0;
    if (start_min < end_min) return (min_of_day >= start_min && min_of_day < end_min);
    return (min_of_day >= start_min || min_of_day < end_min);
}

static inline int eval_slot_bar(
    Slot *slot, const Params *p, double pip, double inv_pip,
    double spread, double be_trig, double be_lock, double comm_pips,
    double o, double h, double l, double c,
    double *out_exit_price, int *out_exit_reason
) {
    double t_start = slot->trail_start_pips;
    double base_tp = slot->tp_pips > 0.0 ? slot->tp_pips : p->tp_pips;
    double min_trail_lock = (p->comm_aware_be && comm_pips > 0.0) ? (1.0 + comm_pips) : 1.0;
    if (slot->dir == 1) {
        if (l <= slot->sl_price) {
            *out_exit_price = slot->sl_price;
            *out_exit_reason = slot->trailed ? 3 : (slot->be_armed ? 2 : 0);
            return 1;
        }
        if (p->strategy_type == 0 && p->use_trailing && t_start > 0.0 && p->trail_dist_pips > 0.0) {
            double step_p = p->trail_step_pips > 0.1 ? p->trail_step_pips : 10.0;
            double max_fav = p->trail_extend_tp ? h : fmin(h, slot->tp_price - 1e-12);
            double fav_pips = (max_fav - slot->entry_price) * inv_pip;
            if (fav_pips >= t_start - 1e-9) {
                double steps = floor((fav_pips - t_start + 1e-9) / step_p);
                double milestone = t_start + steps * step_p;
                double lock_pips = fmax(min_trail_lock, milestone - p->trail_dist_pips);
                double cand_sl = slot->entry_price + lock_pips * pip;
                if (cand_sl > slot->sl_price + 1e-9) {
                    slot->sl_price = cand_sl;
                    slot->trailed = 1;
                }
                if (p->trail_extend_tp) {
                    double ext_steps = fmin(2.0, steps + 1.0);
                    double cand_tp = slot->entry_price + (base_tp + ext_steps * step_p) * pip;
                    if (cand_tp > slot->tp_price + 1e-9) slot->tp_price = cand_tp;
                }
            }
        }
        if (p->use_be && !slot->be_armed && !slot->trailed && h >= slot->entry_price + be_trig) {
            double new_sl = slot->entry_price + be_lock;
            if (new_sl > slot->sl_price) {
                slot->sl_price = new_sl;
                slot->be_armed = 1;
            }
        }
        if (h >= slot->tp_price) {
            *out_exit_price = slot->tp_price;
            *out_exit_reason = 1;
            return 1;
        }
        double post_high_min = (c < o) ? l : c;
        if (slot->trailed && post_high_min <= slot->sl_price) {
            *out_exit_price = slot->sl_price;
            *out_exit_reason = 3;
            return 1;
        }
    } else {
        double ask_h = h + spread;
        double ask_l = l + spread;
        double ask_c = c + spread;
        if (ask_h >= slot->sl_price) {
            *out_exit_price = slot->sl_price;
            *out_exit_reason = slot->trailed ? 3 : (slot->be_armed ? 2 : 0);
            return 1;
        }
        if (p->strategy_type == 0 && p->use_trailing && t_start > 0.0 && p->trail_dist_pips > 0.0) {
            double step_p = p->trail_step_pips > 0.1 ? p->trail_step_pips : 10.0;
            double min_fav = p->trail_extend_tp ? ask_l : fmax(ask_l, slot->tp_price + 1e-12);
            double fav_pips = (slot->entry_price - min_fav) * inv_pip;
            if (fav_pips >= t_start - 1e-9) {
                double steps = floor((fav_pips - t_start + 1e-9) / step_p);
                double milestone = t_start + steps * step_p;
                double lock_pips = fmax(min_trail_lock, milestone - p->trail_dist_pips);
                double cand_sl = slot->entry_price - lock_pips * pip;
                if (cand_sl < slot->sl_price - 1e-9) {
                    slot->sl_price = cand_sl;
                    slot->trailed = 1;
                }
                if (p->trail_extend_tp) {
                    double ext_steps = fmin(2.0, steps + 1.0);
                    double cand_tp = slot->entry_price - (base_tp + ext_steps * step_p) * pip;
                    if (cand_tp < slot->tp_price - 1e-9) slot->tp_price = cand_tp;
                }
            }
        }
        if (p->use_be && !slot->be_armed && !slot->trailed && ask_l <= slot->entry_price - be_trig) {
            double new_sl = slot->entry_price - be_lock;
            if (new_sl < slot->sl_price) {
                slot->sl_price = new_sl;
                slot->be_armed = 1;
            }
        }
        if (ask_l <= slot->tp_price) {
            *out_exit_price = slot->tp_price;
            *out_exit_reason = 1;
            return 1;
        }
        double ask_o = o + spread;
        double post_low_max = (ask_c > ask_o) ? ask_h : ask_c;
        if (slot->trailed && post_low_max >= slot->sl_price) {
            *out_exit_price = slot->sl_price;
            *out_exit_reason = 3;
            return 1;
        }
    }
    return 0;
}

int32_t run_backtest(void *ptr, const Params *p, Metrics *out_m, TradeRec *trades_buf, int32_t max_trades) {
    Dataset *ds = (Dataset *)ptr;
    ensure_emas(ds, p);
    memset(out_m, 0, sizeof(Metrics));

    const TFData *m1 = ds->m1;
    const TFData *m3 = ds->m3;
    const TFData *m15 = ds->m15;
    const TFData *m30 = ds->m30;
    const double pip = ds->pip_size;
    const double inv_pip = 1.0 / pip;
    const double spread = p->spread_pips * pip;
    const double slip = p->slippage_pips * pip;
    const double tp_dist = p->tp_pips * pip;
    const double sl_dist = p->sl_pips * pip;
    const double comm_pips = (p->commission_per_lot > 0.0 && p->pip_value_per_lot > 0.0)
        ? (p->commission_per_lot / p->pip_value_per_lot) : 0.0;
    const double be_trig = p->be_trigger_pips * pip;
    const double be_lock = ((p->comm_aware_be && comm_pips > 0.0) ? (p->be_lock_pips + comm_pips) : p->be_lock_pips) * pip;
    out_m->comm_pips_per_trade = comm_pips;

    double balance = p->initial_balance;
    double peak_bal = balance;
    double max_dd_pct = 0.0;
    double cum_pips = 0.0;
    double peak_pips = 0.0;
    double max_dd_pips = 0.0;
    double total_comm_usd = 0.0;

    double year_bal[NUM_YEARS];
    double year_peak[NUM_YEARS];
    for (int yi = 0; yi < NUM_YEARS; yi++) { year_bal[yi] = p->initial_balance; year_peak[yi] = p->initial_balance; }

    int base_max_pos = (p->strategy_type == 0) ? p->max_positions : 1;
    if (base_max_pos < 1) base_max_pos = 1;
    if (base_max_pos > 8) base_max_pos = 8;
    int max_slot_cap = (p->strategy_type == 0 && p->use_reentry) ? (base_max_pos + 1) : base_max_pos;

    Slot slots[12];
    memset(slots, 0, sizeof(slots));
    int32_t last_entry_i = -1000000;
    int32_t last_exit_i = -1000000;
    int32_t last_prof_exit_i = -999999;
    int last_prof_dir = 0;
    int reentry_chain = 0;
    int32_t hour_counts[24];
    memset(hour_counts, 0, sizeof(hour_counts));

    int32_t cur_day = -1;
    double day_start_bal = balance;
    double day_closed_pnl = 0.0;

    int32_t consec_losses = 0, max_consec_losses = 0;
    int32_t n_trades = 0;
    double sum_hold_bars = 0.0;

    double daily_ret_sum = 0.0, daily_ret_sq = 0.0;
    double worst_day_pct = 0.0;
    int32_t daily_count = 0;
    int32_t active_days = 0;
    int32_t green_days = 0;
    int32_t day_had_trade = 0;
    int32_t prev_day_for_sharpe = -1;
    double prev_day_bal = balance;

    for (int32_t i = 200; i < m1->n; i++) {
        uint32_t t = m1->t[i];
        if (p->start_utc && t < p->start_utc) continue;
        if (p->end_utc && t >= p->end_utc) break;

        int32_t day = ds->m1_day[i];
        if (day != cur_day) {
            if (prev_day_for_sharpe != -1 && prev_day_bal > 0.0) {
                double r = (balance - prev_day_bal) / prev_day_bal;
                double r_pct = r * 100.0;
                daily_ret_sum += r;
                daily_ret_sq += r * r;
                daily_count++;
                if (day_had_trade) {
                    active_days++;
                    if (r_pct > 0.0) green_days++;
                    if (r_pct < worst_day_pct) worst_day_pct = r_pct;
                }
            }
            prev_day_for_sharpe = day;
            prev_day_bal = balance;
            cur_day = day;
            day_start_bal = balance;
            day_closed_pnl = 0.0;
            day_had_trade = 0;
        }

        /* Phase A: Manage Open Slots First (strictly pessimistic SL before TP) */
        int open_count = 0;
        int risk_open_count = 0;
        int open_dir = 0;
        for (int s = 0; s < max_slot_cap; s++) {
            if (!slots[s].active) continue;
            double exit_price = 0.0;
            int exit_reason = 0;
            int exited = eval_slot_bar(&slots[s], p, pip, inv_pip, spread, be_trig, be_lock, comm_pips,
                                       m1->o[i], m1->h[i], m1->l[i], m1->c[i], &exit_price, &exit_reason);
            if (exited) {
                double raw_pips = slots[s].dir * (exit_price - slots[s].entry_price) * inv_pip;
                double trade_pips = raw_pips - comm_pips;
                double eff_sl_pips = slots[s].sl_pips + comm_pips;
                double pnl = slots[s].risk_dollars * (trade_pips / eff_sl_pips);
                if (comm_pips > 0.0 && eff_sl_pips > 0.0 && p->pip_value_per_lot > 0.0) {
                    double est_lots = slots[s].risk_dollars / (eff_sl_pips * p->pip_value_per_lot);
                    total_comm_usd += est_lots * p->commission_per_lot;
                }
                balance += pnl;
                day_closed_pnl += pnl;
                day_had_trade = 1;
                if (balance > peak_bal) peak_bal = balance;
                double dd = peak_bal > 0.0 ? (peak_bal - balance) / peak_bal * 100.0 : 0.0;
                if (dd > max_dd_pct) max_dd_pct = dd;
                cum_pips += trade_pips;
                if (cum_pips > peak_pips) peak_pips = cum_pips;
                double ddp = peak_pips - cum_pips;
                if (ddp > max_dd_pips) max_dd_pips = ddp;

                out_m->trades++;
                out_m->net_pips += trade_pips;
                sum_hold_bars += (i - slots[s].entry_i);
                hour_counts[ds->m1_hour[slots[s].entry_i]]++;
                if (slots[s].dir == 1) out_m->longs++; else out_m->shorts++;
                if (exit_reason == 2 && trade_pips >= 0.0 && trade_pips < slots[s].tp_pips * 0.5) out_m->be_trades++;
                if (exit_reason == 3) out_m->trail_trades++;
                if (slots[s].setup == 6) out_m->reentry_trades++;
                if (trade_pips > 0.0) {
                    out_m->wins++; out_m->gross_profit_pips += trade_pips; consec_losses = 0;
                    last_prof_exit_i = i;
                    last_prof_dir = slots[s].dir;
                } else {
                    out_m->losses++; out_m->gross_loss_pips -= trade_pips; consec_losses++;
                    if (consec_losses > max_consec_losses) max_consec_losses = consec_losses;
                    last_prof_exit_i = -999999;
                    last_prof_dir = 0;
                    reentry_chain = 0;
                }
                int yi = ds->m1_year[slots[s].entry_i] - 2022;
                if (yi >= 0 && yi < NUM_YEARS) {
                    out_m->year_trades[yi]++;
                    out_m->year_pips[yi] += trade_pips;
                    if (trade_pips > 0.0) { out_m->year_wins[yi]++; out_m->year_gp[yi] += trade_pips; }
                    else { out_m->year_gl[yi] -= trade_pips; }
                    year_bal[yi] += pnl;
                    if (year_bal[yi] > year_peak[yi]) year_peak[yi] = year_bal[yi];
                    double ydd = (year_peak[yi] - year_bal[yi]) / year_peak[yi] * 100.0;
                    if (ydd > out_m->year_dd_pct[yi]) out_m->year_dd_pct[yi] = ydd;
                }
                if (trades_buf && n_trades < max_trades) {
                    TradeRec *tr = &trades_buf[n_trades];
                    tr->entry_t = slots[s].entry_t; tr->exit_t = t; tr->dir = slots[s].dir;
                    tr->entry_price = slots[s].entry_price; tr->exit_price = exit_price;
                    tr->pips = trade_pips; tr->pnl = pnl; tr->equity_after = balance;
                    tr->exit_reason = exit_reason; tr->setup_kind = slots[s].setup; tr->hold_bars = i - slots[s].entry_i;
                }
                n_trades++;
                slots[s].active = 0;
                last_exit_i = i;
            } else {
                open_count++;
                open_dir = slots[s].dir;
                int locked_rf = (slots[s].dir == 1)
                    ? (slots[s].sl_price > slots[s].entry_price + comm_pips * pip + 1e-9)
                    : (slots[s].sl_price < slots[s].entry_price - comm_pips * pip - 1e-9);
                if (!locked_rf) risk_open_count++;
            }
        }

        /* Phase B: Entry Eligibility Gates (with v10 risk-free free-roll slot, rollover blackout & post-profit re-entry window) */
        int all_open_rf = (open_count > 0 && risk_open_count == 0);
        int eff_max_pos = (p->strategy_type == 0 && p->use_reentry && all_open_rf) ? (base_max_pos + 1) : base_max_pos;
        if (open_count >= eff_max_pos || risk_open_count >= base_max_pos) continue;

        int hr = ds->m1_hour[i];
        int wd = ds->m1_wday[i];
        if (wd == 6) continue;
        if (wd == 5 && hr >= 21) continue;
        if (p->strategy_type == 0 && p->avoid_rollover) {
            int min_of_day = (int)((t % 86400U) / 60U);
            int r_start = (p->rollover_start_min > 0 || p->rollover_end_min > 0) ? p->rollover_start_min : 1315;
            int r_end   = (p->rollover_start_min > 0 || p->rollover_end_min > 0) ? p->rollover_end_min   : 1325;
            if (is_in_rollover_window(min_of_day, r_start, r_end)) continue;
        }

        int re_win = p->reentry_window_bars > 0 ? p->reentry_window_bars : 90;
        int in_reentry_window = (p->strategy_type == 0 && p->use_reentry && reentry_chain < 2) &&
            (all_open_rf || (open_count == 0 && (i - last_prof_exit_i) <= re_win));

        if (p->strategy_type == 0) {
            if (!is_in_session(hr, p->session_start_utc, p->session_end_utc)) continue;
            int req_spacing = in_reentry_window ? 1 : p->min_entry_spacing_bars;
            if (i - last_entry_i < req_spacing) continue;
            if (open_count == 0 && !in_reentry_window && p->cooldown_bars > 0 && (i - last_exit_i < p->cooldown_bars)) continue;
            if (p->max_daily_loss_pct > 0.0 && day_start_bal > 0.0 &&
                day_closed_pnl <= -day_start_bal * (p->max_daily_loss_pct / 100.0)) continue;
            if (p->daily_profit_target_pct > 0.0 && day_start_bal > 0.0 &&
                day_closed_pnl >= day_start_bal * (p->daily_profit_target_pct / 100.0)) continue;
        } else {
            if (i - last_exit_i < 1) continue;
        }

        /* Phase C: 8-Mode Unified Causal MTF Signal Router */
        int sig = 0;
        int setup_kind = 3;

        if (p->strategy_type == 1) {
            double f1 = ds->m1_ema9[i - 1], s1 = ds->m1_ema21[i - 1];
            double f2 = ds->m1_ema9[i - 2], s2 = ds->m1_ema21[i - 2];
            if (f2 <= s2 && f1 > s1) sig = 1;
            else if (f2 >= s2 && f1 < s1) sig = -1;
        } else if (p->strategy_type == 2) {
            double r1 = m1->rsi_std[i - 1], r2 = m1->rsi_std[i - 2];
            if (r2 < 30.0 && r1 >= 30.0) sig = 1;
            else if (r2 > 70.0 && r1 <= 70.0) sig = -1;
        } else if (p->strategy_type == 3) {
            int32_t i15 = ds->map15[i];
            if (i15 < 50) continue;
            double f1 = ds->m1_ema9[i - 1], s1 = ds->m1_ema21[i - 1];
            double f2 = ds->m1_ema9[i - 2], s2 = ds->m1_ema21[i - 2];
            if (m15->ema_fast[i15] > m15->ema_slow[i15] && f2 <= s2 && f1 > s1) sig = 1;
            else if (m15->ema_fast[i15] < m15->ema_slow[i15] && f2 >= s2 && f1 < s1) sig = -1;
        } else {
            int32_t i3 = ds->map3[i];
            if (i3 <= 0) continue;
            if (!p->eval_every_m1 && i3 == ds->map3[i - 1]) continue;

            int32_t i15 = ds->map15[i];
            int32_t i30 = ds->map30[i];
            if (i30 < 210 || i15 < 100 || i3 < 60) continue;

            double m3_atr = m3->atr[i3];
            double m3_atr_pips = m3_atr * inv_pip;
            double eff_max_atr_pips = p->max_atr_m3_pips;
            if (p->max_atr_m3_bps > 0.0) {
                double bps_pips = (m3->c[i3] * p->max_atr_m3_bps * 0.0001) * inv_pip;
                if (bps_pips > eff_max_atr_pips) eff_max_atr_pips = bps_pips;
            }
            if (p->min_atr_m3_pips > 0.0 && m3_atr_pips < p->min_atr_m3_pips) continue;
            if (eff_max_atr_pips > 0.0 && m3_atr_pips > eff_max_atr_pips) continue;

            double m30_c = m30->c[i30];
            double m30_ef = m30->ema_fast[i30];
            double m30_es = m30->ema_slow[i30];
            double m30_slope = (m30_ef - m30->ema_fast[i30 - 3]) * inv_pip;

            double m15_c = m15->c[i15];
            double m15_ef = m15->ema_fast[i15];
            double m15_es = m15->ema_slow[i15];
            double m15_atr = m15->atr[i15];
            double m15_er = m15->er[i15];

            double m3_o = m3->o[i3];
            double m3_c = m3->c[i3];
            double m3_rsi = m3->rsi_fast[i3];

            /* M1 Confirmation bar (closed M1[i-1]) */
            double o1 = m1->o[i - 1], h1 = m1->h[i - 1], l1 = m1->l[i - 1], c1 = m1->c[i - 1];
            double rng1 = h1 - l1;
            if (rng1 <= 1e-12) continue;
            double eff_max_m1_rng = p->max_m1_range_pips;
            if (eff_max_m1_rng > 0.0 && eff_max_atr_pips > 0.0 && eff_max_atr_pips * 2.0 > eff_max_m1_rng) {
                eff_max_m1_rng = eff_max_atr_pips * 2.0;
            }
            if (eff_max_m1_rng > 0.0 && (rng1 * inv_pip) > eff_max_m1_rng) continue;
            if (p->min_body_ratio_m1 > 0.0 && (fabs(c1 - o1) / rng1) < p->min_body_ratio_m1) continue;
            double r1 = m1->rsi_fast[i - 1], r2 = m1->rsi_fast[i - 2];

            int m1_bull = (c1 > o1 && r1 >= r2 && (!p->require_m1_micro_break || c1 > m1->h[i - 2]));
            int m1_bear = (c1 < o1 && r1 <= r2 && (!p->require_m1_micro_break || c1 < m1->l[i - 2]));

            /* 1. CalmSnap (Macro-Aligned Elastic Value Snapback with Waterfall Stretch Cap) */
            if ((p->entry_mode == 0 || p->entry_mode == 2 || p->entry_mode == 3 || p->entry_mode == 4) && m15_atr > 0.0) {
                if (m15_er <= p->max_er_m15) {
                    if (m30_ef > m30_es && m30_slope >= p->min_slope_m30_pips &&
                        m15_ef >= m15_es - p->m15_trend_tol_atr * m15_atr &&
                        m3_c < m15_ef - p->stretch_atr_m15 * m15_atr &&
                        (p->max_stretch_atr_m15 <= 0.0 || m3_c >= m15_ef - p->max_stretch_atr_m15 * m15_atr) &&
                        m3_rsi <= p->oversold_rsi_m3 &&
                        m3_c > m3_o && m1_bull) {
                        sig = 1;
                        setup_kind = 0;
                    } else if (m30_ef < m30_es && m30_slope <= -p->min_slope_m30_pips &&
                               m15_ef <= m15_es + p->m15_trend_tol_atr * m15_atr &&
                               m3_c > m15_ef + p->stretch_atr_m15 * m15_atr &&
                               (p->max_stretch_atr_m15 <= 0.0 || m3_c <= m15_ef + p->max_stretch_atr_m15 * m15_atr) &&
                               m3_rsi >= (100.0 - p->oversold_rsi_m3) &&
                               m3_c < m3_o && m1_bear) {
                        sig = -1;
                        setup_kind = 0;
                    }
                }
            }

            /* 2. ImpulseBO (Macro-Aligned Calm Donchian Breakout) */
            if (sig == 0 && (p->entry_mode == 1 || p->entry_mode == 2 || p->entry_mode == 4) && m15_atr > 0.0) {
                int L = p->donchian_bars_m3 > 4 ? p->donchian_bars_m3 : 20;
                if (i3 > L + 2 && m15_er >= p->min_er_m15) {
                    double max_h = -1e18, min_l = 1e18;
                    for (int k = 1; k <= L; k++) {
                        int idx = i3 - k;
                        if (m3->h[idx] > max_h) max_h = m3->h[idx];
                        if (m3->l[idx] < min_l) min_l = m3->l[idx];
                    }
                    if (p->max_box_atr_m15 <= 0.0 || (max_h - min_l) <= p->max_box_atr_m15 * m15_atr) {
                        if (m30_c > m30_ef && m30_ef > m30_es &&
                            m15_c > m15_ef && m15_ef > m15_es &&
                            m3->c[i3 - 1] <= max_h && m3_c > max_h &&
                            (!p->eval_every_m1 || c1 > max_h) &&
                            m1_bull) {
                            sig = 1;
                            setup_kind = 1;
                        } else if (m30_c < m30_ef && m30_ef < m30_es &&
                                   m15_c < m15_ef && m15_ef < m15_es &&
                                   m3->c[i3 - 1] >= min_l && m3_c < min_l &&
                                   (!p->eval_every_m1 || c1 < min_l) &&
                                   m1_bear) {
                            sig = -1;
                            setup_kind = 1;
                        }
                    }
                }
            }

            /* 3. Trend-Guarded RangeRevert (Low-ER Quiet-Session Equilibrium Reversion) */
            if (sig == 0 && (p->entry_mode == 3 || p->entry_mode == 4) && m15_atr > 0.0) {
                if (m15_er <= p->range_max_er_m15) {
                    if ((!p->range_trend_guard || (m30_ef >= m30_es - 0.25 * m15_atr && m30_slope >= -0.30)) &&
                        m3_c < m15_ef - p->range_stretch_atr_m15 * m15_atr &&
                        (p->max_stretch_atr_m15 <= 0.0 || m3_c >= m15_ef - p->max_stretch_atr_m15 * m15_atr) &&
                        m3_rsi <= p->oversold_rsi_m3 &&
                        m3_c > m3_o && m1_bull) {
                        sig = 1;
                        setup_kind = 2;
                    } else if ((!p->range_trend_guard || (m30_ef <= m30_es + 0.25 * m15_atr && m30_slope <= 0.30)) &&
                               m3_c > m15_ef + p->range_stretch_atr_m15 * m15_atr &&
                               (p->max_stretch_atr_m15 <= 0.0 || m3_c <= m15_ef + p->max_stretch_atr_m15 * m15_atr) &&
                               m3_rsi >= (100.0 - p->oversold_rsi_m3) &&
                               m3_c < m3_o && m1_bear) {
                        sig = -1;
                        setup_kind = 2;
                    }
                }
            }

            /* 4. Mode 5 (WickSnap) & Mode 6 (Wick+Range): 2-Bar Closed M3 Wick & RSI Extremes */
            if (sig == 0 && (p->entry_mode == 5 || p->entry_mode == 6) && m15_atr > 0.0 && i3 >= 2) {
                double m3_l_min = m3->l[i3] < m3->l[i3 - 1] ? m3->l[i3] : m3->l[i3 - 1];
                double m3_h_max = m3->h[i3] > m3->h[i3 - 1] ? m3->h[i3] : m3->h[i3 - 1];
                double m3_rsi_min = m3_rsi < m3->rsi_fast[i3 - 1] ? m3_rsi : m3->rsi_fast[i3 - 1];
                double m3_rsi_max = m3_rsi > m3->rsi_fast[i3 - 1] ? m3_rsi : m3->rsi_fast[i3 - 1];
                if (m15_er <= p->max_er_m15) {
                    if (m30_ef > m30_es && m30_slope >= p->min_slope_m30_pips &&
                        m15_ef >= m15_es - p->m15_trend_tol_atr * m15_atr &&
                        m3_l_min < m15_ef - p->stretch_atr_m15 * m15_atr &&
                        (p->max_stretch_atr_m15 <= 0.0 || m3_c >= m15_ef - p->max_stretch_atr_m15 * m15_atr) &&
                        m3_rsi_min <= p->oversold_rsi_m3 &&
                        m3_c > m3_o && m1_bull) {
                        sig = 1;
                        setup_kind = 4;
                    } else if (m30_ef < m30_es && m30_slope <= -p->min_slope_m30_pips &&
                               m15_ef <= m15_es + p->m15_trend_tol_atr * m15_atr &&
                               m3_h_max > m15_ef + p->stretch_atr_m15 * m15_atr &&
                               (p->max_stretch_atr_m15 <= 0.0 || m3_c <= m15_ef + p->max_stretch_atr_m15 * m15_atr) &&
                               m3_rsi_max >= (100.0 - p->oversold_rsi_m3) &&
                               m3_c < m3_o && m1_bear) {
                        sig = -1;
                        setup_kind = 4;
                    }
                }
                if (sig == 0 && p->entry_mode == 6 && m15_er <= p->range_max_er_m15) {
                    if ((!p->range_trend_guard || (m30_ef >= m30_es - 0.25 * m15_atr && m30_slope >= -0.30)) &&
                        m3_l_min < m15_ef - p->range_stretch_atr_m15 * m15_atr &&
                        (p->max_stretch_atr_m15 <= 0.0 || m3_c >= m15_ef - p->max_stretch_atr_m15 * m15_atr) &&
                        m3_rsi_min <= p->oversold_rsi_m3 &&
                        m3_c > m3_o && m1_bull) {
                        sig = 1;
                        setup_kind = 2;
                    } else if ((!p->range_trend_guard || (m30_ef <= m30_es + 0.25 * m15_atr && m30_slope <= 0.30)) &&
                               m3_h_max > m15_ef + p->range_stretch_atr_m15 * m15_atr &&
                               (p->max_stretch_atr_m15 <= 0.0 || m3_c <= m15_ef + p->max_stretch_atr_m15 * m15_atr) &&
                               m3_rsi_max >= (100.0 - p->oversold_rsi_m3) &&
                               m3_c < m3_o && m1_bear) {
                        sig = -1;
                        setup_kind = 2;
                    }
                }
            }

            /* 5. Mode 7 (TrendPulse 24/5): CloseSnap + RangeRevert + Active-Trend M3 EMA21 Pullback */
            if (sig == 0 && p->entry_mode == 7 && m15_atr > 0.0) {
                /* 7A: CloseSnap */
                if (m15_er <= p->max_er_m15) {
                    if (m30_ef > m30_es && (p->min_slope_m30_pips <= 0.0 || m30_slope >= p->min_slope_m30_pips) &&
                        m15_ef >= m15_es - p->m15_trend_tol_atr * m15_atr &&
                        m3_c < m15_ef - p->stretch_atr_m15 * m15_atr &&
                        (p->max_stretch_atr_m15 <= 0.0 || m3_c >= m15_ef - p->max_stretch_atr_m15 * m15_atr) &&
                        m3_rsi <= p->oversold_rsi_m3 &&
                        m3_c > m3_o && m1_bull) {
                        sig = 1;
                        setup_kind = 0;
                    } else if (m30_ef < m30_es && (p->min_slope_m30_pips <= 0.0 || m30_slope <= -p->min_slope_m30_pips) &&
                               m15_ef <= m15_es + p->m15_trend_tol_atr * m15_atr &&
                               m3_c > m15_ef + p->stretch_atr_m15 * m15_atr &&
                               (p->max_stretch_atr_m15 <= 0.0 || m3_c <= m15_ef + p->max_stretch_atr_m15 * m15_atr) &&
                               m3_rsi >= (100.0 - p->oversold_rsi_m3) &&
                               m3_c < m3_o && m1_bear) {
                        sig = -1;
                        setup_kind = 0;
                    }
                }
                /* 7B: RangeRevert */
                if (sig == 0 && m15_er <= p->range_max_er_m15) {
                    if ((!p->range_trend_guard || (m30_ef >= m30_es - 0.25 * m15_atr && m30_slope >= -0.30)) &&
                        m3_c < m15_ef - p->range_stretch_atr_m15 * m15_atr &&
                        (p->max_stretch_atr_m15 <= 0.0 || m3_c >= m15_ef - p->max_stretch_atr_m15 * m15_atr) &&
                        m3_rsi <= p->oversold_rsi_m3 &&
                        m3_c > m3_o && m1_bull) {
                        sig = 1;
                        setup_kind = 2;
                    } else if ((!p->range_trend_guard || (m30_ef <= m30_es + 0.25 * m15_atr && m30_slope <= 0.30)) &&
                               m3_c > m15_ef + p->range_stretch_atr_m15 * m15_atr &&
                               (p->max_stretch_atr_m15 <= 0.0 || m3_c <= m15_ef + p->max_stretch_atr_m15 * m15_atr) &&
                               m3_rsi >= (100.0 - p->oversold_rsi_m3) &&
                               m3_c < m3_o && m1_bear) {
                        sig = -1;
                        setup_kind = 2;
                    }
                }
                /* 7C: Active-Trend M3 EMA(slow) Pullback */
                if (sig == 0 && m15_er >= 0.30 && m15_er <= 0.72) {
                    double m3_es = m3->ema_slow[i3];
                    if (m30_c > m30_ef && m30_ef > m30_es && m15_ef > m15_es &&
                        m3->l[i3] <= m3_es && m3_c > m15_es && m3_rsi <= 44.0 &&
                        m3_c > m3_o && m1_bull) {
                        sig = 1;
                        setup_kind = 5;
                    } else if (m30_c < m30_ef && m30_ef < m30_es && m15_ef < m15_es &&
                               m3->h[i3] >= m3_es && m3_c < m15_es && m3_rsi >= 56.0 &&
                               m3_c < m3_o && m1_bear) {
                        sig = -1;
                        setup_kind = 5;
                    }
                }
            }

            int used_reentry_privilege = in_reentry_window &&
                ((all_open_rf && open_count >= base_max_pos) || ((i - last_entry_i) < p->min_entry_spacing_bars));
            if (sig != 0 && used_reentry_privilege) {
                setup_kind = 6;
            }

            /* 6. Valid-Setup Continuation Re-Entry (only after profitable exit or while all open slots are risk-free) */
            if (sig == 0 && in_reentry_window && m15_atr > 0.0) {
                int allow_dir = (open_count > 0) ? open_dir : last_prof_dir;
                double z_re = p->stretch_atr_m15 * 0.85;
                double zr_re = p->range_stretch_atr_m15 * 0.85;
                double rsi_re = p->oversold_rsi_m3 + 2.0;
                double m3_l = m3->l[i3];
                double m3_h = m3->h[i3];

                if (allow_dir == 1 && m3_c > m3_o && m1_bull) {
                    if (m30_ef > m30_es && m30_slope >= p->min_slope_m30_pips &&
                        m15_ef >= m15_es - p->m15_trend_tol_atr * m15_atr &&
                        m15_er <= p->max_er_m15 &&
                        m3_l < m15_ef - z_re * m15_atr &&
                        (p->max_stretch_atr_m15 <= 0.0 || m3_c >= m15_ef - p->max_stretch_atr_m15 * m15_atr) &&
                        m3_rsi <= rsi_re) {
                        sig = 1;
                        setup_kind = 6;
                    } else if ((p->entry_mode == 3 || p->entry_mode == 4 || p->entry_mode == 6 || p->entry_mode == 7) &&
                               m15_er <= p->range_max_er_m15 &&
                               (!p->range_trend_guard || (m30_ef >= m30_es - 0.25 * m15_atr && m30_slope >= -0.30)) &&
                               m3_l < m15_ef - zr_re * m15_atr &&
                               (p->max_stretch_atr_m15 <= 0.0 || m3_c >= m15_ef - p->max_stretch_atr_m15 * m15_atr) &&
                               m3_rsi <= rsi_re) {
                        sig = 1;
                        setup_kind = 6;
                    }
                } else if (allow_dir == -1 && m3_c < m3_o && m1_bear) {
                    if (m30_ef < m30_es && m30_slope <= -p->min_slope_m30_pips &&
                        m15_ef <= m15_es + p->m15_trend_tol_atr * m15_atr &&
                        m15_er <= p->max_er_m15 &&
                        m3_h > m15_ef + z_re * m15_atr &&
                        (p->max_stretch_atr_m15 <= 0.0 || m3_c <= m15_ef + p->max_stretch_atr_m15 * m15_atr) &&
                        m3_rsi >= (100.0 - rsi_re)) {
                        sig = -1;
                        setup_kind = 6;
                    } else if ((p->entry_mode == 3 || p->entry_mode == 4 || p->entry_mode == 6 || p->entry_mode == 7) &&
                               m15_er <= p->range_max_er_m15 &&
                               (!p->range_trend_guard || (m30_ef <= m30_es + 0.25 * m15_atr && m30_slope <= 0.30)) &&
                               m3_h > m15_ef + zr_re * m15_atr &&
                               (p->max_stretch_atr_m15 <= 0.0 || m3_c <= m15_ef + p->max_stretch_atr_m15 * m15_atr) &&
                               m3_rsi >= (100.0 - rsi_re)) {
                        sig = -1;
                        setup_kind = 6;
                    }
                }
            }
        }

        /* Phase D: Same-Direction & Price-Spacing Guard + Open Slot + Same-Bar Check */
        if (sig == 0) continue;
        if (open_count > 0 && open_dir != sig) continue;

        double fill_price = (sig == 1) ? (m1->o[i] + spread + slip) : (m1->o[i] - slip);
        double eff_min_dist = (setup_kind == 6) ? (p->min_slot_dist_pips * 0.70) : p->min_slot_dist_pips;
        if (open_count > 0 && eff_min_dist > 0.0) {
            int too_close = 0;
            for (int s = 0; s < max_slot_cap; s++) {
                if (slots[s].active && fabs(fill_price - slots[s].entry_price) * inv_pip < eff_min_dist) {
                    too_close = 1;
                    break;
                }
            }
            if (too_close) continue;
        }

        for (int s = 0; s < max_slot_cap; s++) {
            if (!slots[s].active) {
                int snapped_tp = 0;
                double cand_tp_price;
                if (p->strategy_type == 0 && p->use_nearest_tp) {
                    int32_t i3_snap = ds->map3[i];
                    cand_tp_price = calc_nearest_tp_price(
                        m3, i3_snap, sig, fill_price, spread, pip, inv_pip,
                        p->tp_pips, p->sl_pips,
                        p->nearest_tp_lookback_m3, p->nearest_tp_buffer_pips, p->nearest_tp_min_ratio,
                        &snapped_tp
                    );
                } else {
                    cand_tp_price = (sig == 1) ? (fill_price + tp_dist) : (fill_price - tp_dist);
                }
                double eff_tp_pips = fabs(cand_tp_price - fill_price) * inv_pip;
                /* $7/lot Rule 3: Cost-to-TP edge guard (block entries where spread + commission consumes too much of TP) */
                if (p->strategy_type == 0 && p->max_cost_pct_of_tp > 0.0 && eff_tp_pips > 0.0) {
                    double total_cost_pips = p->spread_pips + comm_pips;
                    if (total_cost_pips > eff_tp_pips * (p->max_cost_pct_of_tp / 100.0)) {
                        break;
                    }
                }
                slots[s].active = 1;
                slots[s].dir = sig;
                slots[s].setup = setup_kind;
                slots[s].be_armed = 0;
                slots[s].trailed = 0;
                slots[s].entry_i = i;
                slots[s].entry_t = t;
                slots[s].entry_price = fill_price;
                slots[s].sl_price = (sig == 1) ? (fill_price - sl_dist) : (fill_price + sl_dist);
                slots[s].tp_price = cand_tp_price;
                slots[s].snapped_tp = snapped_tp;
                slots[s].tp_pips = eff_tp_pips;
                slots[s].sl_pips = p->sl_pips;
                double eff_t_start = p->trail_start_pips;
                if (snapped_tp && !p->trail_extend_tp && p->tp_pips > 0.0 && eff_tp_pips < p->tp_pips - 0.05) {
                    double sc_ts = p->trail_start_pips * (eff_tp_pips / p->tp_pips);
                    if (sc_ts < eff_t_start) eff_t_start = fmax(4.0, sc_ts);
                }
                slots[s].trail_start_pips = eff_t_start;
                if (snapped_tp) out_m->nearest_tp_snaps++;
                if (p->strategy_type == 0) {
                    double sizing_bal = balance;
                    if (p->reinvest_pct < 99.999 && balance > p->initial_balance) {
                        double eff_reinv = p->reinvest_pct < 0.0 ? 0.0 : p->reinvest_pct;
                        sizing_bal = p->initial_balance + (eff_reinv / 100.0) * (balance - p->initial_balance);
                    }
                    double dd_scale = 1.0;
                    if (p->use_dd_throttle && peak_bal > 0.0) {
                        double cur_dd = (peak_bal - balance) / peak_bal * 100.0;
                        if (cur_dd >= 8.0) dd_scale = 0.40;
                        else if (cur_dd >= 5.0) dd_scale = 0.60;
                        else if (cur_dd >= 3.0) dd_scale = 0.80;
                    }
                    slots[s].risk_dollars = sizing_bal * ((p->risk_pct * dd_scale) / 100.0);
                    if (p->max_risk_dollars > 0.0 && slots[s].risk_dollars > p->max_risk_dollars) {
                        slots[s].risk_dollars = p->max_risk_dollars;
                    }
                } else {
                    slots[s].risk_dollars = balance * (p->risk_pct / 100.0);
                }
                last_entry_i = i;
                if (setup_kind == 6) reentry_chain++;
                else reentry_chain = 0;

                double exit_price = 0.0;
                int exit_reason = 0;
                int exited = eval_slot_bar(&slots[s], p, pip, inv_pip, spread, be_trig, be_lock, comm_pips,
                                           m1->o[i], m1->h[i], m1->l[i], m1->c[i], &exit_price, &exit_reason);

                if (exited) {
                    double raw_pips = slots[s].dir * (exit_price - slots[s].entry_price) * inv_pip;
                    double trade_pips = raw_pips - comm_pips;
                    double eff_sl_pips = slots[s].sl_pips + comm_pips;
                    double pnl = slots[s].risk_dollars * (trade_pips / eff_sl_pips);
                    if (comm_pips > 0.0 && eff_sl_pips > 0.0 && p->pip_value_per_lot > 0.0) {
                        double est_lots = slots[s].risk_dollars / (eff_sl_pips * p->pip_value_per_lot);
                        total_comm_usd += est_lots * p->commission_per_lot;
                    }
                    balance += pnl;
                    day_closed_pnl += pnl;
                    day_had_trade = 1;
                    if (balance > peak_bal) peak_bal = balance;
                    double dd = peak_bal > 0.0 ? (peak_bal - balance) / peak_bal * 100.0 : 0.0;
                    if (dd > max_dd_pct) max_dd_pct = dd;
                    cum_pips += trade_pips;
                    if (cum_pips > peak_pips) peak_pips = cum_pips;
                    double ddp = peak_pips - cum_pips;
                    if (ddp > max_dd_pips) max_dd_pips = ddp;

                    out_m->trades++;
                    out_m->net_pips += trade_pips;
                    hour_counts[ds->m1_hour[i]]++;
                    if (slots[s].dir == 1) out_m->longs++; else out_m->shorts++;
                    if (exit_reason == 2 && trade_pips >= 0.0 && trade_pips < slots[s].tp_pips * 0.5) out_m->be_trades++;
                    if (exit_reason == 3) out_m->trail_trades++;
                    if (slots[s].setup == 6) out_m->reentry_trades++;
                    if (trade_pips > 0.0) {
                        out_m->wins++; out_m->gross_profit_pips += trade_pips; consec_losses = 0;
                        last_prof_exit_i = i;
                        last_prof_dir = slots[s].dir;
                    } else {
                        out_m->losses++; out_m->gross_loss_pips -= trade_pips; consec_losses++;
                        if (consec_losses > max_consec_losses) max_consec_losses = consec_losses;
                        last_prof_exit_i = -999999;
                        last_prof_dir = 0;
                        reentry_chain = 0;
                    }
                    int yi = ds->m1_year[i] - 2022;
                    if (yi >= 0 && yi < NUM_YEARS) {
                        out_m->year_trades[yi]++;
                        out_m->year_pips[yi] += trade_pips;
                        if (trade_pips > 0.0) { out_m->year_wins[yi]++; out_m->year_gp[yi] += trade_pips; }
                        else { out_m->year_gl[yi] -= trade_pips; }
                        year_bal[yi] += pnl;
                        if (year_bal[yi] > year_peak[yi]) year_peak[yi] = year_bal[yi];
                        double ydd = (year_peak[yi] - year_bal[yi]) / year_peak[yi] * 100.0;
                        if (ydd > out_m->year_dd_pct[yi]) out_m->year_dd_pct[yi] = ydd;
                    }
                    if (trades_buf && n_trades < max_trades) {
                        TradeRec *tr = &trades_buf[n_trades];
                        tr->entry_t = slots[s].entry_t; tr->exit_t = t; tr->dir = slots[s].dir;
                        tr->entry_price = slots[s].entry_price; tr->exit_price = exit_price;
                        tr->pips = trade_pips; tr->pnl = pnl; tr->equity_after = balance;
                        tr->exit_reason = exit_reason; tr->setup_kind = slots[s].setup; tr->hold_bars = 0;
                    }
                    n_trades++;
                    slots[s].active = 0;
                    last_exit_i = i;
                }
                break;
            }
        }
    }

    if (prev_day_for_sharpe != -1 && prev_day_bal > 0.0 && day_had_trade) {
        double r_pct = ((balance - prev_day_bal) / prev_day_bal) * 100.0;
        active_days++;
        if (r_pct > 0.0) green_days++;
        if (r_pct < worst_day_pct) worst_day_pct = r_pct;
    }

    int act_hrs = 0;
    for (int h = 0; h < 24; h++) {
        if (hour_counts[h] >= 5) act_hrs++;
    }
    out_m->active_hours = act_hrs;

    if (out_m->trades > 0) {
        out_m->win_rate = 100.0 * out_m->wins / out_m->trades;
        out_m->expectancy_pips = out_m->net_pips / out_m->trades;
        out_m->avg_win_pips = out_m->wins > 0 ? out_m->gross_profit_pips / out_m->wins : 0.0;
        out_m->avg_loss_pips = out_m->losses > 0 ? out_m->gross_loss_pips / out_m->losses : 0.0;
        out_m->profit_factor = out_m->gross_loss_pips > 0.0 ? out_m->gross_profit_pips / out_m->gross_loss_pips : (out_m->gross_profit_pips > 0.0 ? 99.9 : 0.0);
        out_m->avg_hold_mins = sum_hold_bars / out_m->trades;
    }
    out_m->final_balance = balance;
    out_m->net_return_pct = (balance - p->initial_balance) / p->initial_balance * 100.0;
    out_m->max_dd_pct = max_dd_pct;
    out_m->max_dd_pips = max_dd_pips;
    out_m->max_consec_losses = max_consec_losses;
    out_m->trading_days = daily_count;
    out_m->daily_return_on_base_pct = daily_count > 0 ? (out_m->net_return_pct / daily_count) : 0.0;
    out_m->avg_daily_equity_pct = daily_count > 0 ? ((daily_ret_sum / daily_count) * 100.0) : 0.0;
    out_m->total_commission_usd = total_comm_usd;
    out_m->geo_daily_pct = (daily_count > 0 && balance > 0.0 && p->initial_balance > 0.0)
        ? ((pow(balance / p->initial_balance, 1.0 / (double)daily_count) - 1.0) * 100.0) : 0.0;
    out_m->worst_day_pct = worst_day_pct;
    out_m->green_days = green_days;
    out_m->active_days = active_days;
    out_m->green_days_pct = active_days > 0 ? (100.0 * green_days / active_days) : 0.0;

    if (daily_count > 10) {
        double mean = daily_ret_sum / daily_count;
        double var = (daily_ret_sq / daily_count) - (mean * mean);
        if (var > 1e-16) out_m->sharpe_approx = (mean / sqrt(var)) * sqrt(252.0);
    }
    for (int yi = 0; yi < NUM_YEARS; yi++) {
        out_m->year_pf[yi] = out_m->year_gl[yi] > 0.0 ? out_m->year_gp[yi] / out_m->year_gl[yi] : (out_m->year_gp[yi] > 0.0 ? 99.9 : 0.0);
    }
    return n_trades;
}
