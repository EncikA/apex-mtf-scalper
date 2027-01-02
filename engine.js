'use strict';

const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const DATA_DIR = path.join(__dirname, 'data');
const MANIFEST_PATH = path.join(DATA_DIR, 'manifest.json');

let manifestCache = null;
function getManifest() {
  if (!manifestCache) {
    manifestCache = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  }
  return manifestCache;
}

// ---------- Indicator Kernels (exact parity with research/fast_bt.c) ----------

function calcEma(src, n, period, out) {
  if (n <= 0 || period <= 0) return out;
  const alpha = 2.0 / (period + 1.0);
  let sum = 0.0;
  const seed = period < n ? period : n;
  for (let i = 0; i < seed; i++) {
    sum += src[i];
    out[i] = sum / (i + 1);
  }
  if (period <= n) {
    out[period - 1] = sum / period;
    for (let i = period; i < n; i++) {
      out[i] = alpha * src[i] + (1.0 - alpha) * out[i - 1];
    }
  }
  return out;
}

function calcRsi(close, n, period, out) {
  out.fill(50.0);
  if (n <= period) return out;
  let avgG = 0.0;
  let avgL = 0.0;
  for (let i = 1; i <= period; i++) {
    const d = close[i] - close[i - 1];
    if (d > 0.0) avgG += d;
    else avgL -= d;
  }
  avgG /= period;
  avgL /= period;
  out[period] = avgL === 0.0 ? (avgG === 0.0 ? 50.0 : 100.0) : 100.0 - 100.0 / (1.0 + avgG / avgL);
  for (let i = period + 1; i < n; i++) {
    const d = close[i] - close[i - 1];
    const g = d > 0.0 ? d : 0.0;
    const l = d < 0.0 ? -d : 0.0;
    avgG = (avgG * (period - 1) + g) / period;
    avgL = (avgL * (period - 1) + l) / period;
    out[i] = avgL === 0.0 ? (avgG === 0.0 ? 50.0 : 100.0) : 100.0 - 100.0 / (1.0 + avgG / avgL);
  }
  return out;
}

function calcAtr(h, l, c, n, period, out) {
  out.fill(0.0);
  if (n <= period) return out;
  let sumTr = 0.0;
  for (let i = 1; i <= period; i++) {
    const tr1 = h[i] - l[i];
    const tr2 = Math.abs(h[i] - c[i - 1]);
    const tr3 = Math.abs(l[i] - c[i - 1]);
    const tr = tr1 > tr2 ? (tr1 > tr3 ? tr1 : tr3) : (tr2 > tr3 ? tr2 : tr3);
    sumTr += tr;
  }
  let atr = sumTr / period;
  out[period] = atr;
  for (let i = period + 1; i < n; i++) {
    const tr1 = h[i] - l[i];
    const tr2 = Math.abs(h[i] - c[i - 1]);
    const tr3 = Math.abs(l[i] - c[i - 1]);
    const tr = tr1 > tr2 ? (tr1 > tr3 ? tr1 : tr3) : (tr2 > tr3 ? tr2 : tr3);
    atr = (atr * (period - 1) + tr) / period;
    out[i] = atr;
  }
  return out;
}

function calcEr(c, n, period, out) {
  out.fill(0.0);
  if (n <= period) return out;
  let pathLen = 0.0;
  for (let i = 1; i <= period; i++) {
    pathLen += Math.abs(c[i] - c[i - 1]);
  }
  out[period] = pathLen > 0.0 ? Math.abs(c[period] - c[0]) / pathLen : 0.0;
  for (let i = period + 1; i < n; i++) {
    pathLen += Math.abs(c[i] - c[i - 1]) - Math.abs(c[i - period] - c[i - period - 1]);
    out[i] = pathLen > 1e-12 ? Math.abs(c[i] - c[i - period]) / pathLen : 0.0;
  }
  return out;
}

function resampleTf(m1, tfSec) {
  const n = m1.n;
  let buckets = 0;
  let curB = -1;
  for (let i = 0; i < n; i++) {
    const b = Math.floor(m1.t[i] / tfSec) * tfSec;
    if (b !== curB) {
      curB = b;
      buckets++;
    }
  }
  const t = new Uint32Array(buckets);
  const o = new Float64Array(buckets);
  const h = new Float64Array(buckets);
  const l = new Float64Array(buckets);
  const c = new Float64Array(buckets);

  let k = -1;
  curB = -1;
  for (let i = 0; i < n; i++) {
    const b = Math.floor(m1.t[i] / tfSec) * tfSec;
    if (b !== curB) {
      curB = b;
      k++;
      t[k] = b;
      o[k] = m1.o[i];
      h[k] = m1.h[i];
      l[k] = m1.l[i];
      c[k] = m1.c[i];
    } else {
      if (m1.h[i] > h[k]) h[k] = m1.h[i];
      if (m1.l[i] < l[k]) l[k] = m1.l[i];
      c[k] = m1.c[i];
    }
  }
  return { n: buckets, t, o, h, l, c };
}

function buildCausalMap(m1, htf, tfSec) {
  const map = new Int32Array(m1.n);
  let j = -1;
  for (let i = 0; i < m1.n; i++) {
    const t = m1.t[i];
    while (j + 1 < htf.n && htf.t[j + 1] + tfSec <= t) {
      j++;
    }
    map[i] = j;
  }
  return map;
}

function epochToYearMonthHourWday(t) {
  const days = Math.floor(t / 86400);
  const rem = t % 86400;
  const hour = Math.floor(rem / 3600);
  const wday = (days + 4) % 7;
  const z = days + 719468;
  const era = Math.floor((z >= 0 ? z : z - 146096) / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  let y = yoe + era * 400;
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const m = mp < 10 ? mp + 3 : mp - 9;
  if (m <= 2) y += 1;
  return { year: y, month: m, hour, wday, day: days };
}

function formatUtc(t) {
  return new Date(t * 1000).toISOString().slice(0, 16).replace('T', ' ');
}

function isInSession(hour, startH, endH) {
  if (startH === endH || (startH === 0 && endH === 24)) return true;
  if (startH < endH) return hour >= startH && hour < endH;
  return hour >= startH || hour < endH;
}

function isInRolloverWindow(minOfDay, startMin, endMin) {
  if (startMin === endMin) return false;
  if (startMin < endMin) return minOfDay >= startMin && minOfDay < endMin;
  return minOfDay >= startMin || minOfDay < endMin;
}

const SYM_CURRENCIES = {
  EURUSD: ['EUR', 'USD'], GBPUSD: ['GBP', 'USD'], USDJPY: ['USD', 'JPY'],
  XAUUSD: ['XAU', 'USD'], AUDUSD: ['AUD', 'USD'], USDCAD: ['USD', 'CAD'],
  USDCHF: ['USD', 'CHF'], NZDUSD: ['NZD', 'USD'], EURJPY: ['EUR', 'JPY'],
  GBPJPY: ['GBP', 'JPY'], AUDJPY: ['AUD', 'JPY'], CADJPY: ['CAD', 'JPY'],
  EURGBP: ['EUR', 'GBP'], EURCHF: ['EUR', 'CHF'],
};

// ---------- LRU Binary Dataset Cache (max 1 symbol to keep RSS slim on Cloud Run) ----------
const MAX_CACHE = 1;
const lruCache = new Map();

function loadDataset(symbol) {
  const sym = String(symbol || 'EURUSD').toUpperCase();
  const manifest = getManifest();
  const meta = manifest.symbols[sym];
  if (!meta) throw new Error(`Unsupported symbol: ${sym}`);

  if (lruCache.has(sym)) {
    const ds = lruCache.get(sym);
    lruCache.delete(sym);
    lruCache.set(sym, ds);
    return ds;
  }

  while (lruCache.size >= MAX_CACHE) {
    const oldestKey = lruCache.keys().next().value;
    lruCache.delete(oldestKey);
  }

  const filePath = path.join(DATA_DIR, meta.file);
  const raw = zlib.gunzipSync(fs.readFileSync(filePath));
  const n = Math.floor(raw.byteLength / 20);
  const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
  const invScale = 1.0 / meta.scale;

  const t = new Uint32Array(n);
  const o = new Float64Array(n);
  const h = new Float64Array(n);
  const l = new Float64Array(n);
  const c = new Float64Array(n);

  for (let i = 0; i < n; i++) {
    const off = i * 20;
    t[i] = dv.getUint32(off, true);
    o[i] = dv.getInt32(off + 4, true) * invScale;
    h[i] = dv.getInt32(off + 8, true) * invScale;
    l[i] = dv.getInt32(off + 12, true) * invScale;
    c[i] = dv.getInt32(off + 16, true) * invScale;
  }

  const m1 = {
    n, t, o, h, l, c,
    rsiFast: calcRsi(c, n, 9, new Float64Array(n)),
    rsiStd: null,
    emaFast: new Float64Array(n),
    ema9: null,
    ema21: null,
  };

  const m3 = resampleTf(m1, 180);
  m3.emaFast = new Float64Array(m3.n);
  m3.emaSlow = new Float64Array(m3.n);
  m3.rsiFast = calcRsi(m3.c, m3.n, 9, new Float64Array(m3.n));
  m3.atr = calcAtr(m3.h, m3.l, m3.c, m3.n, 14, new Float64Array(m3.n));

  const m15 = resampleTf(m1, 900);
  m15.emaFast = new Float64Array(m15.n);
  m15.emaSlow = new Float64Array(m15.n);
  m15.atr = calcAtr(m15.h, m15.l, m15.c, m15.n, 14, new Float64Array(m15.n));
  m15.er = calcEr(m15.c, m15.n, 10, new Float64Array(m15.n));

  const m30 = resampleTf(m1, 1800);
  m30.emaFast = new Float64Array(m30.n);
  m30.emaSlow = new Float64Array(m30.n);
  m30.atr = calcAtr(m30.h, m30.l, m30.c, m30.n, 14, new Float64Array(m30.n));

  const map3 = buildCausalMap(m1, m3, 180);
  const map15 = buildCausalMap(m1, m15, 900);
  const map30 = buildCausalMap(m1, m30, 1800);

  const m1Year = new Int16Array(n);
  const m1Day = new Int32Array(n);
  const m1Hour = new Uint8Array(n);
  const m1Wday = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const info = epochToYearMonthHourWday(t[i]);
    m1Year[i] = info.year;
    m1Day[i] = info.day;
    m1Hour[i] = info.hour;
    m1Wday[i] = info.wday;
  }

  const ds = {
    sym, meta, m1, m3, m15, m30, map3, map15, map30,
    m1Year, m1Day, m1Hour, m1Wday,
    cached: { m1Ef: -1, m3Ef: -1, m3Es: -1, m15Ef: -1, m15Es: -1, m30Ef: -1, m30Es: -1 },
  };
  lruCache.set(sym, ds);
  return ds;
}

function ensureEmas(ds, p) {
  if (ds.cached.m1Ef !== p.emaFastM1) {
    calcEma(ds.m1.c, ds.m1.n, p.emaFastM1, ds.m1.emaFast);
    ds.cached.m1Ef = p.emaFastM1;
  }
  if (ds.cached.m3Ef !== p.emaFastM3) {
    calcEma(ds.m3.c, ds.m3.n, p.emaFastM3, ds.m3.emaFast);
    ds.cached.m3Ef = p.emaFastM3;
  }
  if (ds.cached.m3Es !== p.emaSlowM3) {
    calcEma(ds.m3.c, ds.m3.n, p.emaSlowM3, ds.m3.emaSlow);
    ds.cached.m3Es = p.emaSlowM3;
  }
  if (ds.cached.m15Ef !== p.emaFastM15) {
    calcEma(ds.m15.c, ds.m15.n, p.emaFastM15, ds.m15.emaFast);
    ds.cached.m15Ef = p.emaFastM15;
  }
  if (ds.cached.m15Es !== p.emaSlowM15) {
    calcEma(ds.m15.c, ds.m15.n, p.emaSlowM15, ds.m15.emaSlow);
    ds.cached.m15Es = p.emaSlowM15;
  }
  if (ds.cached.m30Ef !== p.emaFastM30) {
    calcEma(ds.m30.c, ds.m30.n, p.emaFastM30, ds.m30.emaFast);
    ds.cached.m30Ef = p.emaFastM30;
  }
  if (ds.cached.m30Es !== p.emaSlowM30) {
    calcEma(ds.m30.c, ds.m30.n, p.emaSlowM30, ds.m30.emaSlow);
    ds.cached.m30Es = p.emaSlowM30;
  }
  if (p.strategyType === 1 || p.strategyType === 3) {
    if (!ds.m1.ema9) ds.m1.ema9 = calcEma(ds.m1.c, ds.m1.n, 9, new Float64Array(ds.m1.n));
    if (!ds.m1.ema21) ds.m1.ema21 = calcEma(ds.m1.c, ds.m1.n, 21, new Float64Array(ds.m1.n));
  }
  if (p.strategyType === 2) {
    if (!ds.m1.rsiStd) ds.m1.rsiStd = calcRsi(ds.m1.c, ds.m1.n, 14, new Float64Array(ds.m1.n));
  }
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clampNum(val, fallback, minV, maxV) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(maxV, Math.max(minV, n));
}

function parseDateToUtcSec(str, isEnd) {
  if (!str) return 0;
  if (typeof str === 'number') return str;
  const s = String(str).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const ms = Date.parse(`${s}T00:00:00Z`);
    if (Number.isFinite(ms)) return Math.floor(ms / 1000) + (isEnd ? 86400 : 0);
  }
  const ms = Date.parse(s);
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : 0;
}

function runBacktest(symbol, rawParams = {}) {
  const tStart = process.hrtime.bigint();
  const ds = loadDataset(symbol);
  const meta = ds.meta;

  const isGold = ds.sym === 'XAUUSD';
  const goldPipMode = String(rawParams.goldPipMode || '0.10');
  const pipSize = isGold && goldPipMode === '0.01' ? meta.altPipSize : meta.pipSize;
  const invPip = 1.0 / pipSize;

  const defaultPipVal = isGold && goldPipMode === '0.01'
    ? (meta.altPipValuePerLotUsd ?? 1.0)
    : (meta.pipValuePerLotUsd ?? 10.0);
  const defaultCommUsd = rawParams.commissionPerLot !== undefined
    ? clampNum(rawParams.commissionPerLot, 7.0, 0, 50)
    : (meta.commissionPerLotUsd ?? 7.0);
  const defaultSpread = isGold && goldPipMode === '0.01'
    ? (defaultCommUsd > 0 && meta.altRawSpreadPips !== undefined ? meta.altRawSpreadPips : meta.altDefaultSpreadPips)
    : (defaultCommUsd > 0 && meta.rawSpreadPips !== undefined ? meta.rawSpreadPips : meta.defaultSpreadPips);
  const defaultSlip = isGold && goldPipMode === '0.01' ? meta.altSlippagePips : meta.slippagePips;

  const p = {
    emaFastM30: Math.round(clampNum(rawParams.emaFastM30, 50, 5, 250)),
    emaSlowM30: Math.round(clampNum(rawParams.emaSlowM30, 200, 20, 400)),
    minSlopeM30Pips: clampNum(rawParams.minSlopeM30Pips, 0.0, 0, 50),

    emaFastM15: Math.round(clampNum(rawParams.emaFastM15, 20, 5, 200)),
    emaSlowM15: Math.round(clampNum(rawParams.emaSlowM15, 80, 15, 300)),
    m15TrendTolAtr: clampNum(rawParams.m15TrendTolAtr, 0.5, 0, 5),
    minErM15: clampNum(rawParams.minErM15, 0.0, 0, 1),
    maxErM15: clampNum(rawParams.maxErM15, 1.0, 0, 1),

    emaFastM3: Math.round(clampNum(rawParams.emaFastM3, 9, 2, 100)),
    emaSlowM3: Math.round(clampNum(rawParams.emaSlowM3, 21, 5, 200)),
    minAtrM3Pips: clampNum(rawParams.minAtrM3Pips, 0.5, 0, 200),
    maxAtrM3Pips: clampNum(rawParams.maxAtrM3Pips, 7.5, 0, 500),
    entryMode: Math.round(clampNum(rawParams.entryMode, 3, 0, 7)),
    stretchAtrM15: clampNum(rawParams.stretchAtrM15, 1.7, 0, 8),
    oversoldRsiM3: clampNum(rawParams.oversoldRsiM3, 36.0, 5, 60),
    donchianBarsM3: Math.round(clampNum(rawParams.donchianBarsM3, 20, 5, 120)),
    maxBoxAtrM15: clampNum(rawParams.maxBoxAtrM15, 4.0, 0, 20),

    emaFastM1: Math.round(clampNum(rawParams.emaFastM1, 9, 2, 100)),
    minBodyRatioM1: clampNum(rawParams.minBodyRatioM1, 0.0, 0, 1),
    requireM1MicroBreak: rawParams.requireM1MicroBreak === true || Number(rawParams.requireM1MicroBreak) === 1 ? 1 : 0,

    sessionStartUtc: Math.round(clampNum(rawParams.sessionStartUtc, 0, 0, 24)),
    sessionEndUtc: Math.round(clampNum(rawParams.sessionEndUtc, 24, 0, 24)),
    cooldownBars: Math.round(clampNum(rawParams.cooldownBars, 0, 0, 240)),
    maxDailyLossPct: clampNum(rawParams.maxDailyLossPct, 3.0, 0, 25),

    tpPips: clampNum(rawParams.tpPips, 30.0, 1, 500),
    slPips: clampNum(rawParams.slPips, 20.0, 1, 500),
    useBreakEven: rawParams.useBreakEven === true || Number(rawParams.useBreakEven) === 1 ? 1 : 0,
    beTriggerPips: clampNum(rawParams.beTriggerPips, 20.0, 1, 400),
    beLockPips: clampNum(rawParams.beLockPips, 2.0, 0, 100),

    spreadPips: clampNum(rawParams.spreadPips, defaultSpread, 0, 100),
    slippagePips: clampNum(rawParams.slippagePips, defaultSlip, 0, 50),
    riskPct: clampNum(rawParams.riskPct, 0.4, 0.1, 10),
    initialBalance: clampNum(rawParams.initialBalance, 10000.0, 100, 10000000),

    maxPositions: Math.round(clampNum(rawParams.maxPositions, 3, 1, 8)),
    minEntrySpacingBars: Math.round(clampNum(rawParams.minEntrySpacingBars, 5, 0, 240)),
    minSlotDistPips: clampNum(rawParams.minSlotDistPips, 0.0, 0, 100),
    evalEveryM1: rawParams.evalEveryM1 === undefined ? 1 : (rawParams.evalEveryM1 === true || Number(rawParams.evalEveryM1) === 1 ? 1 : 0),
    maxM1RangePips: clampNum(rawParams.maxM1RangePips, 17.0, 0, 500),
    rangeMaxErM15: clampNum(rawParams.rangeMaxErM15, 0.24, 0, 1),
    rangeStretchAtrM15: clampNum(rawParams.rangeStretchAtrM15, 1.9, 0, 10),
    maxAtrM3Bps: clampNum(rawParams.maxAtrM3Bps, 0.0, 0, 100),

    maxStretchAtrM15: clampNum(rawParams.maxStretchAtrM15, 3.2, 0, 20),
    rangeTrendGuard: rawParams.rangeTrendGuard === undefined ? 1 : (rawParams.rangeTrendGuard === true || Number(rawParams.rangeTrendGuard) === 1 ? 1 : 0),
    reinvestPct: clampNum(rawParams.reinvestPct, 100.0, 0, 100),
    dailyProfitTargetPct: clampNum(rawParams.dailyProfitTargetPct, 0.0, 0, 50),
    maxRiskDollars: clampNum(rawParams.maxRiskDollars, 0.0, 0, 100000000),

    // v10.0 10-Pip Step Trailing Stop & Valid-Setup Continuation Re-Entry
    // Default useTrailing/useReEntry/useNearestTp to 0 when omitted so legacy v8/v9/v10 presets reproduce historical curves accurately.
    useTrailing: rawParams.useTrailing === undefined ? 0 : (rawParams.useTrailing === true || Number(rawParams.useTrailing) === 1 ? 1 : 0),
    trailStartPips: clampNum(rawParams.trailStartPips, 25.0, 0, 400),
    trailDistPips: clampNum(rawParams.trailDistPips, 10.0, 0.5, 200),
    trailStepPips: clampNum(rawParams.trailStepPips, 10.0, 0.5, 100),
    trailExtendTp: rawParams.trailExtendTp === undefined ? 1 : (rawParams.trailExtendTp === true || Number(rawParams.trailExtendTp) === 1 ? 1 : 0),
    useReEntry: rawParams.useReEntry === undefined ? 0 : (rawParams.useReEntry === true || Number(rawParams.useReEntry) === 1 ? 1 : 0),
    reEntryWindowBars: Math.round(clampNum(rawParams.reEntryWindowBars, 90, 5, 480)),

    // v11.0 Per-Pair TP/SL + Causal Nearest-TP Structural Adjustment
    useNearestTp: rawParams.useNearestTp === undefined ? 0 : (rawParams.useNearestTp === true || Number(rawParams.useNearestTp) === 1 ? 1 : 0),
    nearestTpLookbackM3: Math.round(clampNum(rawParams.nearestTpLookbackM3, 24, 4, 120)),
    nearestTpBufferPips: clampNum(rawParams.nearestTpBufferPips, 1.0, 0, 10),
    nearestTpMinRatio: clampNum(rawParams.nearestTpMinRatio, 0.65, 0.25, 0.95),

    // v12.0 $7/Lot ECN Commission Rules, Broker Rollover Blackout & Low-DD Throttle
    commissionPerLot: defaultCommUsd,
    pipValuePerLotUsd: clampNum(rawParams.pipValuePerLotUsd, defaultPipVal, 0.1, 1000),
    commAwareBe: rawParams.commAwareBe === undefined ? 1 : (rawParams.commAwareBe === true || Number(rawParams.commAwareBe) === 1 ? 1 : 0),
    maxCostPctOfTp: clampNum(rawParams.maxCostPctOfTp, 22.0, 0, 100),
    avoidRollover: rawParams.avoidRollover === undefined ? 1 : (rawParams.avoidRollover === true || Number(rawParams.avoidRollover) === 1 ? 1 : 0),
    rolloverStartMin: Math.round(clampNum(rawParams.rolloverStartMin, 1315, 0, 1439)),
    rolloverEndMin: Math.round(clampNum(rawParams.rolloverEndMin, 1325, 0, 1439)),
    useDdThrottle: rawParams.useDdThrottle === undefined ? 0 : (rawParams.useDdThrottle === true || Number(rawParams.useDdThrottle) === 1 ? 1 : 0),

    strategyType: Math.round(clampNum(rawParams.strategyType, 0, 0, 3)),

    startUtc: parseDateToUtcSec(rawParams.startUtc || rawParams.startDate, false),
    endUtc: parseDateToUtcSec(rawParams.endUtc || rawParams.endDate, true),
  };

  const fastMode = Boolean(rawParams.fastMode);
  const TS_OOS = 1735689600; // 2025-01-01T00:00:00Z

  ensureEmas(ds, p);

  const { m1, m3, m15, m30, map3, map15, map30, m1Year, m1Day, m1Hour, m1Wday } = ds;
  const spread = p.spreadPips * pipSize;
  const slip = p.slippagePips * pipSize;
  const tpDist = p.tpPips * pipSize;
  const slDist = p.slPips * pipSize;
  const commPips = (p.commissionPerLot > 0.0 && p.pipValuePerLotUsd > 0.0)
    ? (p.commissionPerLot / p.pipValuePerLotUsd) : 0.0;
  const beTrig = p.beTriggerPips * pipSize;
  const beLock = ((p.commAwareBe && commPips > 0.0) ? (p.beLockPips + commPips) : p.beLockPips) * pipSize;

  let balance = p.initialBalance;
  let peakBal = balance;
  let maxDdPct = 0.0;
  let cumPips = 0.0;
  let peakPips = 0.0;
  let maxDdPips = 0.0;
  let totalCommUsd = 0.0;

  let trades = 0;
  let wins = 0;
  let losses = 0;
  let beTrades = 0;
  let tpTrades = 0;
  let slTrades = 0;
  let trailTrades = 0;
  let reEntryTrades = 0;
  let nearestTpSnaps = 0;
  let longs = 0;
  let shorts = 0;
  let gpPips = 0.0;
  let glPips = 0.0;
  let sumHoldBars = 0.0;
  let consecLosses = 0;
  let maxConsecLosses = 0;

  let isTrades = 0, isWins = 0, isPips = 0.0, isGp = 0.0, isGl = 0.0;
  let oosTrades = 0, oosWins = 0, oosPips = 0.0, oosGp = 0.0, oosGl = 0.0;

  const byYear = {};
  const yearBal = {};
  const yearPeak = {};
  const monthlyPips = {};
  const monthlyTrades = {};
  for (const yr of [2022, 2023, 2024, 2025, 2026]) {
    byYear[yr] = { trades: 0, wins: 0, netPips: 0, gp: 0, gl: 0, maxDdPct: 0 };
    yearBal[yr] = p.initialBalance;
    yearPeak[yr] = p.initialBalance;
    monthlyPips[yr] = new Array(12).fill(0);
    monthlyTrades[yr] = new Array(12).fill(0);
  }
  const hourly = Array.from({ length: 24 }, (_, hour) => ({ hour, trades: 0, wins: 0, netPips: 0 }));

  const recordedTrades = [];
  const pctRets = [];
  const equityRaw = [];

  const baseMaxPos = p.strategyType === 0 ? Math.min(8, Math.max(1, p.maxPositions)) : 1;
  const maxSlotCap = (p.strategyType === 0 && p.useReEntry) ? (baseMaxPos + 1) : baseMaxPos;
  const slots = Array.from({ length: maxSlotCap }, () => ({
    active: false,
    dir: 0,
    setup: 0,
    beArmed: false,
    trailed: false,
    snappedTp: false,
    entryI: 0,
    entryT: 0,
    entryPrice: 0,
    slPrice: 0,
    tpPrice: 0,
    slPips: p.slPips,
    tpPips: p.tpPips,
    trailStartPips: p.trailStartPips,
    riskDollars: 0,
  }));

  let lastEntryI = -1000000;
  let lastExitI = -1000000;
  let lastProfExitI = -999999;
  let lastProfDir = 0;
  let reEntryChain = 0;
  let curDay = -1;
  let dayStartBal = balance;
  let dayClosedPnl = 0;

  let dailyRetSum = 0;
  let dailyRetSq = 0;
  let worstDayPct = 0.0;
  let dailyCount = 0;
  let activeDays = 0;
  let greenDays = 0;
  let dayHadTrade = false;
  let prevDayForSharpe = -1;
  let prevDayBal = balance;

  const reasons = ['SL', 'TP', 'BE', 'TRAIL', 'EOD'];
  const kinds = ['CalmSnap', 'ImpulseBO', 'RangeRevert', 'Baseline', 'WickSnap', 'TrendPull', 'ReEntry'];

  function calcNearestTpPrice(i3, sig, fillPrice) {
    const baseTpPrice = sig === 1 ? fillPrice + p.tpPips * pipSize : fillPrice - p.tpPips * pipSize;
    if (i3 < 2 || p.tpPips <= 0) return { tpPrice: baseTpPrice, snapped: false };

    const L = p.nearestTpLookbackM3 < 4 ? 4 : (p.nearestTpLookbackM3 > 120 ? 120 : p.nearestTpLookbackM3);
    const buf = p.nearestTpBufferPips < 0 ? 0 : (p.nearestTpBufferPips > 10 ? 10 : p.nearestTpBufferPips);
    const mr = (p.nearestTpMinRatio > 0.10 && p.nearestTpMinRatio < 0.98) ? p.nearestTpMinRatio : 0.65;
    const minTpPips = Math.max(6.0, Math.max(p.tpPips * mr, p.slPips * 0.75));
    if (minTpPips >= p.tpPips - 0.1) return { tpPrice: baseTpPrice, snapped: false };

    const maxK = (i3 - 1 < L) ? (i3 - 1) : L;
    let bestD = p.tpPips;
    let bestPrice = baseTpPrice;
    let snapped = false;

    for (let k = 1; k <= maxK; k++) {
      const idx = i3 - k;
      if (sig === 1) {
        const hPiv = m3.h[idx];
        if (hPiv >= m3.h[idx - 1] && hPiv >= m3.h[idx + 1]) {
          const cand = hPiv - buf * pipSize;
          const d = (cand - fillPrice) * invPip;
          if (d >= minTpPips && d < bestD - 1e-9) {
            bestD = d;
            bestPrice = cand;
            snapped = true;
          }
        }
      } else {
        const lPiv = m3.l[idx];
        if (lPiv <= m3.l[idx - 1] && lPiv <= m3.l[idx + 1]) {
          const cand = lPiv + spread + buf * pipSize;
          const d = (fillPrice - cand) * invPip;
          if (d >= minTpPips && d < bestD - 1e-9) {
            bestD = d;
            bestPrice = cand;
            snapped = true;
          }
        }
      }
    }

    if (!snapped) {
      if (sig === 1) {
        let maxH = m3.h[i3];
        for (let k = 1; k <= maxK; k++) {
          if (m3.h[i3 - k] > maxH) maxH = m3.h[i3 - k];
        }
        const cand = maxH - buf * pipSize;
        const d = (cand - fillPrice) * invPip;
        if (d >= minTpPips && d < bestD - 1e-9) {
          bestPrice = cand;
          snapped = true;
        }
      } else {
        let minL = m3.l[i3];
        for (let k = 1; k <= maxK; k++) {
          if (m3.l[i3 - k] < minL) minL = m3.l[i3 - k];
        }
        const cand = minL + spread + buf * pipSize;
        const d = (fillPrice - cand) * invPip;
        if (d >= minTpPips && d < bestD - 1e-9) {
          bestPrice = cand;
          snapped = true;
        }
      }
    }
    return { tpPrice: bestPrice, snapped };
  }

  function evalSlotOnBar(slot, o, h, l, c) {
    const tStart = slot.trailStartPips;
    const baseTp = slot.tpPips > 0 ? slot.tpPips : p.tpPips;
    const minTrailLock = (p.commAwareBe && commPips > 0.0) ? (1.0 + commPips) : 1.0;
    if (slot.dir === 1) {
      if (l <= slot.slPrice) {
        return { exited: true, exitPrice: slot.slPrice, exitReason: slot.trailed ? 3 : (slot.beArmed ? 2 : 0) };
      }
      if (p.strategyType === 0 && p.useTrailing && tStart > 0 && p.trailDistPips > 0) {
        const stepP = p.trailStepPips > 0.1 ? p.trailStepPips : 10.0;
        const maxFav = p.trailExtendTp ? h : Math.min(h, slot.tpPrice - 1e-12);
        const favPips = (maxFav - slot.entryPrice) * invPip;
        if (favPips >= tStart - 1e-9) {
          const steps = Math.floor((favPips - tStart + 1e-9) / stepP);
          const milestone = tStart + steps * stepP;
          const lockPips = Math.max(minTrailLock, milestone - p.trailDistPips);
          const candSl = slot.entryPrice + lockPips * pipSize;
          if (candSl > slot.slPrice + 1e-9) {
            slot.slPrice = candSl;
            slot.trailed = true;
          }
          if (p.trailExtendTp) {
            const extSteps = Math.min(2.0, steps + 1.0);
            const candTp = slot.entryPrice + (baseTp + extSteps * stepP) * pipSize;
            if (candTp > slot.tpPrice + 1e-9) slot.tpPrice = candTp;
          }
        }
      }
      if (p.useBreakEven && !slot.beArmed && !slot.trailed && h >= slot.entryPrice + beTrig) {
        const newSl = slot.entryPrice + beLock;
        if (newSl > slot.slPrice) {
          slot.slPrice = newSl;
          slot.beArmed = true;
        }
      }
      if (h >= slot.tpPrice) {
        return { exited: true, exitPrice: slot.tpPrice, exitReason: 1 };
      }
      const postHighMin = c < o ? l : c;
      if (slot.trailed && postHighMin <= slot.slPrice) {
        return { exited: true, exitPrice: slot.slPrice, exitReason: 3 };
      }
    } else {
      const askH = h + spread;
      const askL = l + spread;
      const askC = c + spread;
      if (askH >= slot.slPrice) {
        return { exited: true, exitPrice: slot.slPrice, exitReason: slot.trailed ? 3 : (slot.beArmed ? 2 : 0) };
      }
      if (p.strategyType === 0 && p.useTrailing && tStart > 0 && p.trailDistPips > 0) {
        const stepP = p.trailStepPips > 0.1 ? p.trailStepPips : 10.0;
        const minFav = p.trailExtendTp ? askL : Math.max(askL, slot.tpPrice + 1e-12);
        const favPips = (slot.entryPrice - minFav) * invPip;
        if (favPips >= tStart - 1e-9) {
          const steps = Math.floor((favPips - tStart + 1e-9) / stepP);
          const milestone = tStart + steps * stepP;
          const lockPips = Math.max(minTrailLock, milestone - p.trailDistPips);
          const candSl = slot.entryPrice - lockPips * pipSize;
          if (candSl < slot.slPrice - 1e-9) {
            slot.slPrice = candSl;
            slot.trailed = true;
          }
          if (p.trailExtendTp) {
            const extSteps = Math.min(2.0, steps + 1.0);
            const candTp = slot.entryPrice - (baseTp + extSteps * stepP) * pipSize;
            if (candTp < slot.tpPrice - 1e-9) slot.tpPrice = candTp;
          }
        }
      }
      if (p.useBreakEven && !slot.beArmed && !slot.trailed && askL <= slot.entryPrice - beTrig) {
        const newSl = slot.entryPrice - beLock;
        if (newSl < slot.slPrice) {
          slot.slPrice = newSl;
          slot.beArmed = true;
        }
      }
      if (askL <= slot.tpPrice) {
        return { exited: true, exitPrice: slot.tpPrice, exitReason: 1 };
      }
      const askO = o + spread;
      const postLowMax = askC > askO ? askH : askC;
      if (slot.trailed && postLowMax >= slot.slPrice) {
        return { exited: true, exitPrice: slot.slPrice, exitReason: 3 };
      }
    }
    return { exited: false, exitPrice: 0, exitReason: 0 };
  }

  function recordExit(slot, i, exitPrice, exitReason) {
    const rawPips = slot.dir * (exitPrice - slot.entryPrice) * invPip;
    const tradePips = rawPips - commPips;
    const effSlPips = slot.slPips + commPips;
    const pnl = slot.riskDollars * (tradePips / effSlPips);
    if (commPips > 0.0 && effSlPips > 0.0 && p.pipValuePerLotUsd > 0.0) {
      const estLots = slot.riskDollars / (effSlPips * p.pipValuePerLotUsd);
      totalCommUsd += estLots * p.commissionPerLot;
    }
    const prevEq = balance;
    balance += pnl;
    dayClosedPnl += pnl;
    dayHadTrade = true;
    if (!fastMode && prevEq > 0) pctRets.push((balance - prevEq) / prevEq);
    if (balance > peakBal) peakBal = balance;
    const dd = peakBal > 0 ? ((peakBal - balance) / peakBal) * 100.0 : 0.0;
    if (dd > maxDdPct) maxDdPct = dd;

    cumPips += tradePips;
    if (cumPips > peakPips) peakPips = cumPips;
    const ddp = peakPips - cumPips;
    if (ddp > maxDdPips) maxDdPips = ddp;

    trades++;
    sumHoldBars += i - slot.entryI;
    if (slot.dir === 1) longs++;
    else shorts++;
    if (exitReason === 1) tpTrades++;
    else if (exitReason === 0) slTrades++;
    else if (exitReason === 2 && tradePips >= 0 && tradePips < slot.tpPips * 0.5) beTrades++;
    else if (exitReason === 3) trailTrades++;
    if (slot.setup === 6) reEntryTrades++;

    if (tradePips > 0) {
      wins++;
      gpPips += tradePips;
      consecLosses = 0;
      lastProfExitI = i;
      lastProfDir = slot.dir;
    } else {
      losses++;
      glPips -= tradePips;
      consecLosses++;
      if (consecLosses > maxConsecLosses) maxConsecLosses = consecLosses;
      lastProfExitI = -999999;
      lastProfDir = 0;
      reEntryChain = 0;
    }

    if (slot.entryT < TS_OOS) {
      isTrades++;
      isPips += tradePips;
      if (tradePips > 0) { isWins++; isGp += tradePips; }
      else isGl -= tradePips;
    } else {
      oosTrades++;
      oosPips += tradePips;
      if (tradePips > 0) { oosWins++; oosGp += tradePips; }
      else oosGl -= tradePips;
    }

    const yr = m1Year[slot.entryI];
    const info = epochToYearMonthHourWday(slot.entryT);
    if (byYear[yr]) {
      byYear[yr].trades++;
      byYear[yr].netPips += tradePips;
      if (tradePips > 0) {
        byYear[yr].wins++;
        byYear[yr].gp += tradePips;
      } else {
        byYear[yr].gl -= tradePips;
      }
      yearBal[yr] += pnl;
      if (yearBal[yr] > yearPeak[yr]) yearPeak[yr] = yearBal[yr];
      const ydd = ((yearPeak[yr] - yearBal[yr]) / yearPeak[yr]) * 100.0;
      if (ydd > byYear[yr].maxDdPct) byYear[yr].maxDdPct = ydd;

      monthlyPips[yr][info.month - 1] += tradePips;
      monthlyTrades[yr][info.month - 1] += 1;
    }
    const hrSlot = hourly[m1Hour[slot.entryI]];
    hrSlot.trades++;
    if (tradePips > 0) hrSlot.wins++;
    hrSlot.netPips += tradePips;

    if (!fastMode) {
      equityRaw.push({ t: m1.t[i], eq: balance, pips: cumPips, dd });
      recordedTrades.push({
        entryUtc: formatUtc(slot.entryT),
        exitUtc: formatUtc(m1.t[i]),
        dir: slot.dir === 1 ? 'BUY' : 'SELL',
        entryPrice: Number(slot.entryPrice.toFixed(meta.digits)),
        exitPrice: Number(exitPrice.toFixed(meta.digits)),
        pips: Number(tradePips.toFixed(1)),
        pnl: Number(pnl.toFixed(2)),
        equityAfter: Number(balance.toFixed(2)),
        reason: reasons[exitReason] || 'OTHER',
        setup: kinds[slot.setup] || 'MTF',
        holdMins: i - slot.entryI,
      });
    }

    slot.active = false;
    lastExitI = i;
  }

  for (let i = 200; i < m1.n; i++) {
    const t = m1.t[i];
    if (p.startUtc && t < p.startUtc) continue;
    if (p.endUtc && t >= p.endUtc) break;

    const day = m1Day[i];
    if (day !== curDay) {
      if (prevDayForSharpe !== -1 && prevDayBal > 0) {
        const r = (balance - prevDayBal) / prevDayBal;
        const rPct = r * 100.0;
        dailyRetSum += r;
        dailyRetSq += r * r;
        dailyCount++;
        if (dayHadTrade) {
          activeDays++;
          if (rPct > 0.0) greenDays++;
          if (rPct < worstDayPct) worstDayPct = rPct;
        }
      }
      prevDayForSharpe = day;
      prevDayBal = balance;
      curDay = day;
      dayStartBal = balance;
      dayClosedPnl = 0;
      dayHadTrade = false;
    }

    // Phase A: Manage Open Slots First (strictly pessimistic SL before TP)
    let openCount = 0;
    let riskOpenCount = 0;
    let openDir = 0;
    for (let s = 0; s < maxSlotCap; s++) {
      const slot = slots[s];
      if (!slot.active) continue;
      const ev = evalSlotOnBar(slot, m1.o[i], m1.h[i], m1.l[i], m1.c[i]);
      if (ev.exited) {
        recordExit(slot, i, ev.exitPrice, ev.exitReason);
      } else {
        openCount++;
        openDir = slot.dir;
        const lockedRf = slot.dir === 1
          ? slot.slPrice > slot.entryPrice + commPips * pipSize + 1e-9
          : slot.slPrice < slot.entryPrice - commPips * pipSize - 1e-9;
        if (!lockedRf) riskOpenCount++;
      }
    }

    // Phase B: Entry Eligibility Gates (with v10 risk-free free-roll slot, rollover blackout & post-profit re-entry window)
    const allOpenRf = openCount > 0 && riskOpenCount === 0;
    const effMaxPos = (p.strategyType === 0 && p.useReEntry && allOpenRf) ? (baseMaxPos + 1) : baseMaxPos;
    if (openCount >= effMaxPos || riskOpenCount >= baseMaxPos) continue;

    const hr = m1Hour[i];
    const wd = m1Wday[i];
    if (wd === 6) continue;
    if (wd === 5 && hr >= 21) continue;
    if (p.strategyType === 0 && p.avoidRollover) {
      const minOfDay = Math.floor((t % 86400) / 60);
      const rStart = (p.rolloverStartMin > 0 || p.rolloverEndMin > 0) ? p.rolloverStartMin : 1315;
      const rEnd = (p.rolloverStartMin > 0 || p.rolloverEndMin > 0) ? p.rolloverEndMin : 1325;
      if (isInRolloverWindow(minOfDay, rStart, rEnd)) continue;
    }

    const reWin = p.reEntryWindowBars > 0 ? p.reEntryWindowBars : 90;
    const inReEntryWindow = (p.strategyType === 0 && p.useReEntry && reEntryChain < 2) &&
      (allOpenRf || (openCount === 0 && (i - lastProfExitI) <= reWin));

    if (p.strategyType === 0) {
      if (!isInSession(hr, p.sessionStartUtc, p.sessionEndUtc)) continue;
      const reqSpacing = inReEntryWindow ? 1 : p.minEntrySpacingBars;
      if (i - lastEntryI < reqSpacing) continue;
      if (openCount === 0 && !inReEntryWindow && p.cooldownBars > 0 && i - lastExitI < p.cooldownBars) continue;
      if (p.maxDailyLossPct > 0 && dayStartBal > 0 && dayClosedPnl <= -dayStartBal * (p.maxDailyLossPct / 100.0)) continue;
      if (p.dailyProfitTargetPct > 0 && dayStartBal > 0 && dayClosedPnl >= dayStartBal * (p.dailyProfitTargetPct / 100.0)) continue;
    } else {
      if (i - lastExitI < 1) continue;
    }

    // Phase C: 8-Mode Unified Causal MTF Signal Router
    let sig = 0;
    let setupKind = 3;

    if (p.strategyType === 1) {
      const f1 = m1.ema9[i - 1], s1 = m1.ema21[i - 1];
      const f2 = m1.ema9[i - 2], s2 = m1.ema21[i - 2];
      if (f2 <= s2 && f1 > s1) sig = 1;
      else if (f2 >= s2 && f1 < s1) sig = -1;
    } else if (p.strategyType === 2) {
      const r1 = m1.rsiStd[i - 1], r2 = m1.rsiStd[i - 2];
      if (r2 < 30.0 && r1 >= 30.0) sig = 1;
      else if (r2 > 70.0 && r1 <= 70.0) sig = -1;
    } else if (p.strategyType === 3) {
      const i15 = map15[i];
      if (i15 < 50) continue;
      const f1 = m1.ema9[i - 1], s1 = m1.ema21[i - 1];
      const f2 = m1.ema9[i - 2], s2 = m1.ema21[i - 2];
      if (m15.emaFast[i15] > m15.emaSlow[i15] && f2 <= s2 && f1 > s1) sig = 1;
      else if (m15.emaFast[i15] < m15.emaSlow[i15] && f2 >= s2 && f1 < s1) sig = -1;
    } else {
      const i3 = map3[i];
      if (i3 <= 0) continue;
      if (!p.evalEveryM1 && i3 === map3[i - 1]) continue;

      const i15 = map15[i];
      const i30 = map30[i];
      if (i30 < 210 || i15 < 100 || i3 < 60) continue;

      const m3Atr = m3.atr[i3];
      const m3AtrPips = m3Atr * invPip;
      let effMaxAtrPips = p.maxAtrM3Pips;
      if (p.maxAtrM3Bps > 0) {
        const bpsPips = (m3.c[i3] * p.maxAtrM3Bps * 0.0001) * invPip;
        if (bpsPips > effMaxAtrPips) effMaxAtrPips = bpsPips;
      }
      if (p.minAtrM3Pips > 0 && m3AtrPips < p.minAtrM3Pips) continue;
      if (effMaxAtrPips > 0 && m3AtrPips > effMaxAtrPips) continue;

      const m30C = m30.c[i30];
      const m30Ef = m30.emaFast[i30];
      const m30Es = m30.emaSlow[i30];
      const m30Slope = (m30Ef - m30.emaFast[i30 - 3]) * invPip;

      const m15C = m15.c[i15];
      const m15Ef = m15.emaFast[i15];
      const m15Es = m15.emaSlow[i15];
      const m15Atr = m15.atr[i15];
      const m15Er = m15.er[i15];

      const m3O = m3.o[i3];
      const m3C = m3.c[i3];
      const m3Rsi = m3.rsiFast[i3];

      const o1 = m1.o[i - 1], h1 = m1.h[i - 1], l1 = m1.l[i - 1], c1 = m1.c[i - 1];
      const rng1 = h1 - l1;
      if (rng1 <= 1e-12) continue;
      let effMaxM1Rng = p.maxM1RangePips;
      if (effMaxM1Rng > 0 && effMaxAtrPips > 0 && effMaxAtrPips * 2.0 > effMaxM1Rng) {
        effMaxM1Rng = effMaxAtrPips * 2.0;
      }
      if (effMaxM1Rng > 0 && rng1 * invPip > effMaxM1Rng) continue;
      if (p.minBodyRatioM1 > 0 && Math.abs(c1 - o1) / rng1 < p.minBodyRatioM1) continue;
      const r1 = m1.rsiFast[i - 1];
      const r2 = m1.rsiFast[i - 2];

      const m1Bull = c1 > o1 && r1 >= r2 && (!p.requireM1MicroBreak || c1 > m1.h[i - 2]);
      const m1Bear = c1 < o1 && r1 <= r2 && (!p.requireM1MicroBreak || c1 < m1.l[i - 2]);

      // 1. CalmSnap (Macro-Aligned Elastic Value Snapback with Waterfall Stretch Cap)
      if ((p.entryMode === 0 || p.entryMode === 2 || p.entryMode === 3 || p.entryMode === 4) && m15Atr > 0) {
        if (m15Er <= p.maxErM15) {
          if (m30Ef > m30Es && m30Slope >= p.minSlopeM30Pips &&
              m15Ef >= m15Es - p.m15TrendTolAtr * m15Atr &&
              m3C < m15Ef - p.stretchAtrM15 * m15Atr &&
              (p.maxStretchAtrM15 <= 0 || m3C >= m15Ef - p.maxStretchAtrM15 * m15Atr) &&
              m3Rsi <= p.oversoldRsiM3 &&
              m3C > m3O && m1Bull) {
            sig = 1;
            setupKind = 0;
          } else if (m30Ef < m30Es && m30Slope <= -p.minSlopeM30Pips &&
                     m15Ef <= m15Es + p.m15TrendTolAtr * m15Atr &&
                     m3C > m15Ef + p.stretchAtrM15 * m15Atr &&
                     (p.maxStretchAtrM15 <= 0 || m3C <= m15Ef + p.maxStretchAtrM15 * m15Atr) &&
                     m3Rsi >= 100.0 - p.oversoldRsiM3 &&
                     m3C < m3O && m1Bear) {
            sig = -1;
            setupKind = 0;
          }
        }
      }

      // 2. ImpulseBO (Macro-Aligned Calm Donchian Breakout)
      if (sig === 0 && (p.entryMode === 1 || p.entryMode === 2 || p.entryMode === 4) && m15Atr > 0) {
        const L = p.donchianBarsM3 > 4 ? p.donchianBarsM3 : 20;
        if (i3 > L + 2 && m15Er >= p.minErM15) {
          let maxH = -1e18;
          let minL = 1e18;
          for (let k = 1; k <= L; k++) {
            const idx = i3 - k;
            if (m3.h[idx] > maxH) maxH = m3.h[idx];
            if (m3.l[idx] < minL) minL = m3.l[idx];
          }
          if (p.maxBoxAtrM15 <= 0 || maxH - minL <= p.maxBoxAtrM15 * m15Atr) {
            if (m30C > m30Ef && m30Ef > m30Es &&
                m15C > m15Ef && m15Ef > m15Es &&
                m3.c[i3 - 1] <= maxH && m3C > maxH &&
                (!p.evalEveryM1 || c1 > maxH) &&
                m1Bull) {
              sig = 1;
              setupKind = 1;
            } else if (m30C < m30Ef && m30Ef < m30Es &&
                       m15C < m15Ef && m15Ef < m15Es &&
                       m3.c[i3 - 1] >= minL && m3C < minL &&
                       (!p.evalEveryM1 || c1 < minL) &&
                       m1Bear) {
              sig = -1;
              setupKind = 1;
            }
          }
        }
      }

      // 3. Trend-Guarded RangeRevert (Low-ER Quiet-Session Equilibrium Reversion)
      if (sig === 0 && (p.entryMode === 3 || p.entryMode === 4) && m15Atr > 0) {
        if (m15Er <= p.rangeMaxErM15) {
          if ((!p.rangeTrendGuard || (m30Ef >= m30Es - 0.25 * m15Atr && m30Slope >= -0.30)) &&
              m3C < m15Ef - p.rangeStretchAtrM15 * m15Atr &&
              (p.maxStretchAtrM15 <= 0 || m3C >= m15Ef - p.maxStretchAtrM15 * m15Atr) &&
              m3Rsi <= p.oversoldRsiM3 &&
              m3C > m3O && m1Bull) {
            sig = 1;
            setupKind = 2;
          } else if ((!p.rangeTrendGuard || (m30Ef <= m30Es + 0.25 * m15Atr && m30Slope <= 0.30)) &&
                     m3C > m15Ef + p.rangeStretchAtrM15 * m15Atr &&
                     (p.maxStretchAtrM15 <= 0 || m3C <= m15Ef + p.maxStretchAtrM15 * m15Atr) &&
                     m3Rsi >= 100.0 - p.oversoldRsiM3 &&
                     m3C < m3O && m1Bear) {
            sig = -1;
            setupKind = 2;
          }
        }
      }

      // 4. Mode 5 (WickSnap) & Mode 6 (Wick+Range): 2-Bar Closed M3 Wick & RSI Extremes
      if (sig === 0 && (p.entryMode === 5 || p.entryMode === 6) && m15Atr > 0 && i3 >= 2) {
        const m3LMin = m3.l[i3] < m3.l[i3 - 1] ? m3.l[i3] : m3.l[i3 - 1];
        const m3HMax = m3.h[i3] > m3.h[i3 - 1] ? m3.h[i3] : m3.h[i3 - 1];
        const m3RsiMin = m3Rsi < m3.rsiFast[i3 - 1] ? m3Rsi : m3.rsiFast[i3 - 1];
        const m3RsiMax = m3Rsi > m3.rsiFast[i3 - 1] ? m3Rsi : m3.rsiFast[i3 - 1];
        if (m15Er <= p.maxErM15) {
          if (m30Ef > m30Es && m30Slope >= p.minSlopeM30Pips &&
              m15Ef >= m15Es - p.m15TrendTolAtr * m15Atr &&
              m3LMin < m15Ef - p.stretchAtrM15 * m15Atr &&
              (p.maxStretchAtrM15 <= 0 || m3C >= m15Ef - p.maxStretchAtrM15 * m15Atr) &&
              m3RsiMin <= p.oversoldRsiM3 &&
              m3C > m3O && m1Bull) {
            sig = 1;
            setupKind = 4;
          } else if (m30Ef < m30Es && m30Slope <= -p.minSlopeM30Pips &&
                     m15Ef <= m15Es + p.m15TrendTolAtr * m15Atr &&
                     m3HMax > m15Ef + p.stretchAtrM15 * m15Atr &&
                     (p.maxStretchAtrM15 <= 0 || m3C <= m15Ef + p.maxStretchAtrM15 * m15Atr) &&
                     m3RsiMax >= 100.0 - p.oversoldRsiM3 &&
                     m3C < m3O && m1Bear) {
            sig = -1;
            setupKind = 4;
          }
        }
        if (sig === 0 && p.entryMode === 6 && m15Er <= p.rangeMaxErM15) {
          if ((!p.rangeTrendGuard || (m30Ef >= m30Es - 0.25 * m15Atr && m30Slope >= -0.30)) &&
              m3LMin < m15Ef - p.rangeStretchAtrM15 * m15Atr &&
              (p.maxStretchAtrM15 <= 0 || m3C >= m15Ef - p.maxStretchAtrM15 * m15Atr) &&
              m3RsiMin <= p.oversoldRsiM3 &&
              m3C > m3O && m1Bull) {
            sig = 1;
            setupKind = 2;
          } else if ((!p.rangeTrendGuard || (m30Ef <= m30Es + 0.25 * m15Atr && m30Slope <= 0.30)) &&
                     m3HMax > m15Ef + p.rangeStretchAtrM15 * m15Atr &&
                     (p.maxStretchAtrM15 <= 0 || m3C <= m15Ef + p.maxStretchAtrM15 * m15Atr) &&
                     m3RsiMax >= 100.0 - p.oversoldRsiM3 &&
                     m3C < m3O && m1Bear) {
            sig = -1;
            setupKind = 2;
          }
        }
      }

      // 5. Mode 7 (TrendPulse 24/5): CloseSnap + RangeRevert + Active-Trend M3 EMA21 Pullback
      if (sig === 0 && p.entryMode === 7 && m15Atr > 0) {
        // 7A: CloseSnap
        if (m15Er <= p.maxErM15) {
          if (m30Ef > m30Es && (p.minSlopeM30Pips <= 0 || m30Slope >= p.minSlopeM30Pips) &&
              m15Ef >= m15Es - p.m15TrendTolAtr * m15Atr &&
              m3C < m15Ef - p.stretchAtrM15 * m15Atr &&
              (p.maxStretchAtrM15 <= 0 || m3C >= m15Ef - p.maxStretchAtrM15 * m15Atr) &&
              m3Rsi <= p.oversoldRsiM3 &&
              m3C > m3O && m1Bull) {
            sig = 1;
            setupKind = 0;
          } else if (m30Ef < m30Es && (p.minSlopeM30Pips <= 0 || m30Slope <= -p.minSlopeM30Pips) &&
                     m15Ef <= m15Es + p.m15TrendTolAtr * m15Atr &&
                     m3C > m15Ef + p.stretchAtrM15 * m15Atr &&
                     (p.maxStretchAtrM15 <= 0 || m3C <= m15Ef + p.maxStretchAtrM15 * m15Atr) &&
                     m3Rsi >= 100.0 - p.oversoldRsiM3 &&
                     m3C < m3O && m1Bear) {
            sig = -1;
            setupKind = 0;
          }
        }
        // 7B: RangeRevert
        if (sig === 0 && m15Er <= p.rangeMaxErM15) {
          if ((!p.rangeTrendGuard || (m30Ef >= m30Es - 0.25 * m15Atr && m30Slope >= -0.30)) &&
              m3C < m15Ef - p.rangeStretchAtrM15 * m15Atr &&
              (p.maxStretchAtrM15 <= 0 || m3C >= m15Ef - p.maxStretchAtrM15 * m15Atr) &&
              m3Rsi <= p.oversoldRsiM3 &&
              m3C > m3O && m1Bull) {
            sig = 1;
            setupKind = 2;
          } else if ((!p.rangeTrendGuard || (m30Ef <= m30Es + 0.25 * m15Atr && m30Slope <= 0.30)) &&
                     m3C > m15Ef + p.rangeStretchAtrM15 * m15Atr &&
                     (p.maxStretchAtrM15 <= 0 || m3C <= m15Ef + p.maxStretchAtrM15 * m15Atr) &&
                     m3Rsi >= 100.0 - p.oversoldRsiM3 &&
                     m3C < m3O && m1Bear) {
            sig = -1;
            setupKind = 2;
          }
        }
        // 7C: Active-Trend M3 EMA(slow) Pullback
        if (sig === 0 && m15Er >= 0.30 && m15Er <= 0.72) {
          const m3Es = m3.emaSlow[i3];
          if (m30C > m30Ef && m30Ef > m30Es && m15Ef > m15Es &&
              m3.l[i3] <= m3Es && m3C > m15Es && m3Rsi <= 44.0 &&
              m3C > m3O && m1Bull) {
            sig = 1;
            setupKind = 5;
          } else if (m30C < m30Ef && m30Ef < m30Es && m15Ef < m15Es &&
                     m3.h[i3] >= m3Es && m3C < m15Es && m3Rsi >= 56.0 &&
                     m3C < m3O && m1Bear) {
            sig = -1;
            setupKind = 5;
          }
        }
      }

      const usedReEntryPrivilege = inReEntryWindow &&
        ((allOpenRf && openCount >= baseMaxPos) || ((i - lastEntryI) < p.minEntrySpacingBars));
      if (sig !== 0 && usedReEntryPrivilege) {
        setupKind = 6;
      }

      // 6. Valid-Setup Continuation Re-Entry (only after profitable exit or while all open slots are risk-free)
      if (sig === 0 && inReEntryWindow && m15Atr > 0) {
        const allowDir = openCount > 0 ? openDir : lastProfDir;
        const zRe = p.stretchAtrM15 * 0.85;
        const zrRe = p.rangeStretchAtrM15 * 0.85;
        const rsiRe = p.oversoldRsiM3 + 2.0;
        const m3L = m3.l[i3];
        const m3H = m3.h[i3];

        if (allowDir === 1 && m3C > m3O && m1Bull) {
          if (m30Ef > m30Es && m30Slope >= p.minSlopeM30Pips &&
              m15Ef >= m15Es - p.m15TrendTolAtr * m15Atr &&
              m15Er <= p.maxErM15 &&
              m3L < m15Ef - zRe * m15Atr &&
              (p.maxStretchAtrM15 <= 0 || m3C >= m15Ef - p.maxStretchAtrM15 * m15Atr) &&
              m3Rsi <= rsiRe) {
            sig = 1;
            setupKind = 6;
          } else if ((p.entryMode === 3 || p.entryMode === 4 || p.entryMode === 6 || p.entryMode === 7) &&
                     m15Er <= p.rangeMaxErM15 &&
                     (!p.rangeTrendGuard || (m30Ef >= m30Es - 0.25 * m15Atr && m30Slope >= -0.30)) &&
                     m3L < m15Ef - zrRe * m15Atr &&
                     (p.maxStretchAtrM15 <= 0 || m3C >= m15Ef - p.maxStretchAtrM15 * m15Atr) &&
                     m3Rsi <= rsiRe) {
            sig = 1;
            setupKind = 6;
          }
        } else if (allowDir === -1 && m3C < m3O && m1Bear) {
          if (m30Ef < m30Es && m30Slope <= -p.minSlopeM30Pips &&
              m15Ef <= m15Es + p.m15TrendTolAtr * m15Atr &&
              m15Er <= p.maxErM15 &&
              m3H > m15Ef + zRe * m15Atr &&
              (p.maxStretchAtrM15 <= 0 || m3C <= m15Ef + p.maxStretchAtrM15 * m15Atr) &&
              m3Rsi >= 100.0 - rsiRe) {
            sig = -1;
            setupKind = 6;
          } else if ((p.entryMode === 3 || p.entryMode === 4 || p.entryMode === 6 || p.entryMode === 7) &&
                     m15Er <= p.rangeMaxErM15 &&
                     (!p.rangeTrendGuard || (m30Ef <= m30Es + 0.25 * m15Atr && m30Slope <= 0.30)) &&
                     m3H > m15Ef + zrRe * m15Atr &&
                     (p.maxStretchAtrM15 <= 0 || m3C <= m15Ef + p.maxStretchAtrM15 * m15Atr) &&
                     m3Rsi >= 100.0 - rsiRe) {
            sig = -1;
            setupKind = 6;
          }
        }
      }
    }

    // Phase D: Same-Direction & Price-Spacing Guard + Open Slot + Same-Bar Check
    if (sig === 0) continue;
    if (openCount > 0 && openDir !== sig) continue;

    const fillPrice = sig === 1 ? m1.o[i] + spread + slip : m1.o[i] - slip;
    const effMinDist = setupKind === 6 ? p.minSlotDistPips * 0.70 : p.minSlotDistPips;
    if (openCount > 0 && effMinDist > 0) {
      let tooClose = false;
      for (let s = 0; s < maxSlotCap; s++) {
        if (slots[s].active && Math.abs(fillPrice - slots[s].entryPrice) * invPip < effMinDist) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;
    }

    for (let s = 0; s < maxSlotCap; s++) {
      const slot = slots[s];
      if (!slot.active) {
        let snappedTp = false;
        let candTpPrice;
        if (p.strategyType === 0 && p.useNearestTp) {
          const snapRes = calcNearestTpPrice(map3[i], sig, fillPrice);
          candTpPrice = snapRes.tpPrice;
          snappedTp = snapRes.snapped;
        } else {
          candTpPrice = sig === 1 ? fillPrice + tpDist : fillPrice - tpDist;
        }
        const effTpPips = Math.abs(candTpPrice - fillPrice) * invPip;
        // $7/lot Rule 3: Cost-to-TP edge guard
        if (p.strategyType === 0 && p.maxCostPctOfTp > 0.0 && effTpPips > 0.0) {
          const totalCostPips = p.spreadPips + commPips;
          if (totalCostPips > effTpPips * (p.maxCostPctOfTp / 100.0)) {
            break;
          }
        }
        slot.active = true;
        slot.dir = sig;
        slot.setup = setupKind;
        slot.beArmed = false;
        slot.trailed = false;
        slot.entryI = i;
        slot.entryT = t;
        slot.entryPrice = fillPrice;
        slot.slPrice = sig === 1 ? fillPrice - slDist : fillPrice + slDist;
        slot.tpPrice = candTpPrice;
        slot.snappedTp = snappedTp;
        slot.tpPips = effTpPips;
        slot.slPips = p.slPips;
        let effTStart = p.trailStartPips;
        if (snappedTp && !p.trailExtendTp && p.tpPips > 0 && effTpPips < p.tpPips - 0.05) {
          const scTs = p.trailStartPips * (effTpPips / p.tpPips);
          if (scTs < effTStart) effTStart = Math.max(4.0, scTs);
        }
        slot.trailStartPips = effTStart;
        if (snappedTp) nearestTpSnaps++;
        if (p.strategyType === 0) {
          let sizingBal = balance;
          if (p.reinvestPct < 99.999 && balance > p.initialBalance) {
            const effReinv = p.reinvestPct < 0 ? 0 : p.reinvestPct;
            sizingBal = p.initialBalance + (effReinv / 100.0) * (balance - p.initialBalance);
          }
          let ddScale = 1.0;
          if (p.useDdThrottle && peakBal > 0.0) {
            const curDd = ((peakBal - balance) / peakBal) * 100.0;
            if (curDd >= 8.0) ddScale = 0.40;
            else if (curDd >= 5.0) ddScale = 0.60;
            else if (curDd >= 3.0) ddScale = 0.80;
          }
          slot.riskDollars = sizingBal * ((p.riskPct * ddScale) / 100.0);
          if (p.maxRiskDollars > 0 && slot.riskDollars > p.maxRiskDollars) {
            slot.riskDollars = p.maxRiskDollars;
          }
        } else {
          slot.riskDollars = balance * (p.riskPct / 100.0);
        }
        lastEntryI = i;
        if (setupKind === 6) reEntryChain++;
        else reEntryChain = 0;

        const ev = evalSlotOnBar(slot, m1.o[i], m1.h[i], m1.l[i], m1.c[i]);
        if (ev.exited) recordExit(slot, i, ev.exitPrice, ev.exitReason);
        break;
      }
    }
  }

  if (prevDayForSharpe !== -1 && prevDayBal > 0.0 && dayHadTrade) {
    const rPct = ((balance - prevDayBal) / prevDayBal) * 100.0;
    activeDays++;
    if (rPct > 0.0) greenDays++;
    if (rPct < worstDayPct) worstDayPct = rPct;
  }

  let sharpe = 0.0;
  if (dailyCount > 10) {
    const mean = dailyRetSum / dailyCount;
    const variance = dailyRetSq / dailyCount - mean * mean;
    if (variance > 1e-16) sharpe = (mean / Math.sqrt(variance)) * Math.sqrt(252.0);
  }

  const byYearOut = {};
  for (const yr of [2022, 2023, 2024, 2025, 2026]) {
    const y = byYear[yr];
    byYearOut[String(yr)] = {
      trades: y.trades,
      wins: y.wins,
      winRate: y.trades > 0 ? Number(((100.0 * y.wins) / y.trades).toFixed(2)) : 0,
      netPips: Number(y.netPips.toFixed(1)),
      profitFactor: y.gl > 0 ? Number((y.gp / y.gl).toFixed(2)) : y.gp > 0 ? 99.9 : 0,
      maxDdPct: Number(y.maxDdPct.toFixed(2)),
    };
    monthlyPips[yr] = monthlyPips[yr].map((v) => Number(v.toFixed(1)));
  }

  const hourlyOut = hourly.map((h) => ({
    hour: h.hour,
    trades: h.trades,
    wins: h.wins,
    netPips: Number(h.netPips.toFixed(1)),
    winRate: h.trades > 0 ? Number(((100.0 * h.wins) / h.trades).toFixed(1)) : 0,
  }));

  const curve = [{ t: p.startUtc || meta.startUtcSec, eq: p.initialBalance, pips: 0, dd: 0 }];
  if (!fastMode) {
    const step = Math.max(1, Math.floor(equityRaw.length / 180));
    for (let i = 0; i < equityRaw.length; i++) {
      if (i % step === 0 || i === equityRaw.length - 1) {
        const pt = equityRaw[i];
        curve.push({
          t: pt.t,
          eq: Number(pt.eq.toFixed(2)),
          pips: Number(pt.pips.toFixed(1)),
          dd: Number(pt.dd.toFixed(2)),
        });
      }
    }
  }

  let monteCarlo = { trials: 0, ddP50: 0, ddP95: 0, ddP99: 0, finalEqP05: p.initialBalance, finalEqP50: p.initialBalance, finalEqP95: p.initialBalance, probProfitable: 0 };
  if (!fastMode && pctRets.length >= 10) {
    const rng = mulberry32(42);
    const trials = 500;
    const dds = new Array(trials);
    const eqs = new Array(trials);
    const arr = pctRets.slice();
    let prof = 0;
    for (let tr = 0; tr < trials; tr++) {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const tmp = arr[i];
        arr[i] = arr[j];
        arr[j] = tmp;
      }
      let eq = p.initialBalance;
      let pk = eq;
      let mdd = 0;
      for (let i = 0; i < arr.length; i++) {
        eq *= 1.0 + arr[i];
        if (eq > pk) pk = eq;
        const d = pk > 0 ? ((pk - eq) / pk) * 100.0 : 0;
        if (d > mdd) mdd = d;
      }
      dds[tr] = mdd;
      eqs[tr] = eq;
      if (eq > p.initialBalance) prof++;
    }
    dds.sort((a, b) => a - b);
    eqs.sort((a, b) => a - b);
    monteCarlo = {
      trials,
      ddP50: Number(dds[Math.floor(trials * 0.5)].toFixed(2)),
      ddP95: Number(dds[Math.floor(trials * 0.95)].toFixed(2)),
      ddP99: Number(dds[Math.floor(trials * 0.99)].toFixed(2)),
      finalEqP05: Number(eqs[Math.floor(trials * 0.05)].toFixed(2)),
      finalEqP50: Number(eqs[Math.floor(trials * 0.5)].toFixed(2)),
      finalEqP95: Number(eqs[Math.floor(trials * 0.95)].toFixed(2)),
      probProfitable: Number(((100.0 * prof) / trials).toFixed(1)),
    };
  }

  const elapsedMs = Number(process.hrtime.bigint() - tStart) / 1e6;
  const activeHours = hourlyOut.filter((h) => h.trades >= 5).length;
  const netReturnPct = ((balance - p.initialBalance) / p.initialBalance) * 100.0;
  const geoDailyReturnPct = (dailyCount > 0 && balance > 0 && p.initialBalance > 0)
    ? (Math.pow(balance / p.initialBalance, 1.0 / dailyCount) - 1.0) * 100.0
    : 0.0;

  return {
    symbol: ds.sym,
    label: meta.label,
    barsEvaluated: m1.n,
    pipSize,
    params: p,
    latencyMs: Number(elapsedMs.toFixed(1)),
    metrics: {
      trades,
      wins,
      losses,
      beTrades,
      trailTrades,
      reEntryTrades,
      nearestTpSnaps,
      tpTrades,
      slTrades,
      longs,
      shorts,
      netPips: Number(cumPips.toFixed(1)),
      grossProfitPips: Number(gpPips.toFixed(1)),
      grossLossPips: Number(glPips.toFixed(1)),
      profitFactor: glPips > 0 ? Number((gpPips / glPips).toFixed(2)) : gpPips > 0 ? 99.9 : 0,
      winRate: trades > 0 ? Number(((100.0 * wins) / trades).toFixed(2)) : 0,
      expectancyPips: trades > 0 ? Number((cumPips / trades).toFixed(2)) : 0,
      avgWinPips: wins > 0 ? Number((gpPips / wins).toFixed(2)) : 0,
      avgLossPips: losses > 0 ? Number((glPips / losses).toFixed(2)) : 0,
      finalBalance: Number(balance.toFixed(2)),
      netReturnPct: Number(netReturnPct.toFixed(2)),
      maxDdPct: Number(maxDdPct.toFixed(2)),
      maxDdPips: Number(maxDdPips.toFixed(1)),
      sharpe: Number(sharpe.toFixed(2)),
      maxConsecLosses,
      avgHoldMins: trades > 0 ? Number((sumHoldBars / trades).toFixed(1)) : 0,
      activeHours,
      tradingDays: dailyCount,
      tradesPerDay: dailyCount > 0 ? Number((trades / dailyCount).toFixed(2)) : 0,
      dailyReturnOnBasePct: dailyCount > 0 ? Number((netReturnPct / dailyCount).toFixed(3)) : 0,
      avgDailyProfitDollars: dailyCount > 0 ? Number(((balance - p.initialBalance) / dailyCount).toFixed(2)) : 0,
      geoDailyReturnPct: Number(geoDailyReturnPct.toFixed(4)),
      avgDailyEquityPct: dailyCount > 0 ? Number(((dailyRetSum / dailyCount) * 100.0).toFixed(3)) : 0,
      totalCommissionUsd: Number(totalCommUsd.toFixed(2)),
      commPipsPerTrade: Number(commPips.toFixed(3)),
      worstDayPct: Number(worstDayPct.toFixed(2)),
      greenDays,
      activeDays,
      greenDaysPct: activeDays > 0 ? Number(((100.0 * greenDays) / activeDays).toFixed(1)) : 0,
      inSample: {
        trades: isTrades,
        wins: isWins,
        winRate: isTrades > 0 ? Number(((100.0 * isWins) / isTrades).toFixed(2)) : 0,
        netPips: Number(isPips.toFixed(1)),
        profitFactor: isGl > 0 ? Number((isGp / isGl).toFixed(2)) : isGp > 0 ? 99.9 : 0,
      },
      outOfSample: {
        trades: oosTrades,
        wins: oosWins,
        winRate: oosTrades > 0 ? Number(((100.0 * oosWins) / oosTrades).toFixed(2)) : 0,
        netPips: Number(oosPips.toFixed(1)),
        profitFactor: oosGl > 0 ? Number((oosGp / oosGl).toFixed(2)) : oosGp > 0 ? 99.9 : 0,
      },
      byYear: byYearOut,
    },
    analytics: {
      equityCurve: curve,
      monthlyPips,
      monthlyTrades,
      hourly: hourlyOut,
      monteCarlo,
      recentTrades: fastMode ? [] : recordedTrades.slice(-200).reverse(),
    },
  };
}

// ---------- Live In-Sample (2022-2024) Interactive Optimizer ----------

function optimizeSymbolIS(symbol, baseParams = {}) {
  const t0 = process.hrtime.bigint();
  const base = { ...baseParams, strategyType: 0 };
  const cleanBase = {
    ...base,
    startDate: '2022-01-01',
    endDate: '2024-12-31',
    fastMode: true,
  };

  // Evaluate baseline first strictly on IS
  const baseIsRes = runBacktest(symbol, cleanBase);
  const bp = baseIsRes.params;

  const candidates = [];
  const seen = new Set();
  function addCand(overrides) {
    const c = { ...bp, ...overrides, startDate: '2022-01-01', endDate: '2024-12-31', fastMode: true, strategyType: 0 };
    const key = [
      c.entryMode,
      Number(c.tpPips).toFixed(1),
      Number(c.slPips).toFixed(1),
      c.useNearestTp,
      Number(c.stretchAtrM15).toFixed(2),
      Number(c.maxAtrM3Pips).toFixed(2),
      Number(c.maxAtrM3Bps).toFixed(2),
      Number(c.oversoldRsiM3).toFixed(1),
      c.useBreakEven,
      Number(c.beTriggerPips).toFixed(1),
      Number(c.beLockPips).toFixed(1),
      c.useTrailing,
      Number(c.trailStartPips).toFixed(1),
      Number(c.trailDistPips).toFixed(1),
      Number(c.trailStepPips).toFixed(1),
      c.trailExtendTp,
      c.useReEntry,
      c.minEntrySpacingBars,
      c.maxPositions,
    ].join('|');
    if (seen.has(key)) return;
    seen.add(key);
    candidates.push(c);
  }

  // Baseline + up to 17 targeted local/structural perturbations (total <= 18 runs)
  addCand({});
  addCand({ useNearestTp: bp.useNearestTp ? 0 : 1, trailExtendTp: 0 });
  for (const [dtp, dsl] of [[-3.0, -2.0], [3.0, 2.0], [-4.0, 0.0], [4.0, 2.0]]) {
    const ntp = Math.max(10.0, Number((bp.tpPips + dtp).toFixed(1)));
    const nsl = Math.max(9.0, Number((bp.slPips + dsl).toFixed(1)));
    addCand({
      tpPips: ntp,
      slPips: nsl,
      useNearestTp: 1,
      trailExtendTp: 0,
      trailStartPips: Number(Math.max(7.0, ntp * 0.72).toFixed(1)),
      trailDistPips: Number(Math.max(4.0, Math.min(10.0, ntp * 0.32)).toFixed(1)),
      trailStepPips: Number(Math.max(4.0, Math.min(10.0, ntp * 0.28)).toFixed(1)),
    });
  }
  const useBps = bp.maxAtrM3Bps > 0;
  const rDelta = Number((bp.rangeStretchAtrM15 - bp.stretchAtrM15).toFixed(2));
  for (const dz of [-0.20, 0.20]) {
    const ns = Math.max(0.7, Number((bp.stretchAtrM15 + dz).toFixed(2)));
    addCand({ stretchAtrM15: ns, rangeStretchAtrM15: Math.max(0.8, Number((ns + rDelta).toFixed(2))) });
  }
  if (useBps) {
    for (const db of [-0.4, 0.4]) {
      addCand({ maxAtrM3Bps: Math.max(2.0, Number((bp.maxAtrM3Bps + db).toFixed(2))) });
    }
  } else {
    for (const da of [-0.6, 0.8]) {
      addCand({ maxAtrM3Pips: Math.max(1.5, Number((bp.maxAtrM3Pips + da).toFixed(2))) });
    }
  }
  for (const dr of [-3.0, 3.0]) {
    addCand({ oversoldRsiM3: Math.max(20.0, Math.min(48.0, Number((bp.oversoldRsiM3 + dr).toFixed(1)))) });
  }
  addCand({ useBreakEven: 0, beTriggerPips: 20.0, beLockPips: 2.0 });
  addCand({ useBreakEven: 1, beTriggerPips: Number(Math.max(7.0, bp.tpPips * 0.55).toFixed(1)), beLockPips: 1.5 });
  for (const sp of [2, 4, 5]) {
    addCand({ minEntrySpacingBars: sp });
  }
  for (const em of [bp.entryMode, 0, 3, 5, 6]) {
    if (candidates.length >= 18) break;
    addCand({ entryMode: em });
  }
  const evalList = candidates.slice(0, 18);

  function scoreIsMetrics(m) {
    if (m.trades < 40) return -1e9;
    const cal = m.netPips / Math.max(120.0, m.maxDdPips);
    const yrPos = ['2022', '2023', '2024'].reduce((acc, yr) => acc + ((m.byYear[yr]?.netPips || 0) > 0 ? 1 : 0), 0);
    const sign = m.netPips >= 0 ? 1 : -1;
    const baseScore = (m.profitFactor - 1.0) * 100.0 + cal * 15.0 + yrPos * 12.0 + Math.min(m.trades, 1200) * 0.01;
    return sign > 0 ? baseScore : baseScore - 150.0;
  }

  const scored = evalList.map((cand, idx) => {
    const res = idx === 0 ? baseIsRes : runBacktest(symbol, cand);
    const m = res.metrics;
    return {
      score: Number(scoreIsMetrics(m).toFixed(2)),
      params: res.params,
      isMetrics: {
        trades: m.trades,
        winRate: m.winRate,
        profitFactor: m.profitFactor,
        netPips: m.netPips,
        maxDdPips: m.maxDdPips,
        maxDdPct: m.maxDdPct,
        tradesPerDay: m.tradesPerDay,
        trailTrades: m.trailTrades,
        reEntryTrades: m.reEntryTrades,
        nearestTpSnaps: m.nearestTpSnaps,
        dailyReturnOnBasePct: m.dailyReturnOnBasePct,
        avgDailyProfitDollars: m.avgDailyProfitDollars,
      },
      summary: {
        entryMode: res.params.entryMode,
        tpPips: res.params.tpPips,
        slPips: res.params.slPips,
        useNearestTp: res.params.useNearestTp,
        stretchAtrM15: res.params.stretchAtrM15,
        maxAtrM3Pips: res.params.maxAtrM3Pips,
        maxAtrM3Bps: res.params.maxAtrM3Bps,
        oversoldRsiM3: res.params.oversoldRsiM3,
        useBreakEven: res.params.useBreakEven,
        beTriggerPips: res.params.beTriggerPips,
        beLockPips: res.params.beLockPips,
        useTrailing: res.params.useTrailing,
        trailStartPips: res.params.trailStartPips,
        trailDistPips: res.params.trailDistPips,
        trailStepPips: res.params.trailStepPips,
        trailExtendTp: res.params.trailExtendTp,
        useReEntry: res.params.useReEntry,
        reEntryWindowBars: res.params.reEntryWindowBars,
        minEntrySpacingBars: res.params.minEntrySpacingBars,
        maxPositions: res.params.maxPositions,
      },
    };
  });

  scored.sort((a, b) => b.score - a.score);
  const winner = scored[0];

  const fullStart = baseParams.startDate || '2022-01-01';
  const fullEnd = baseParams.endDate || '2026-12-26';
  const baselineFull = runBacktest(symbol, {
    ...bp,
    goldPipMode: baseParams.goldPipMode,
    startDate: fullStart,
    endDate: fullEnd,
    fastMode: false,
  });
  const winnerFull = runBacktest(symbol, {
    ...winner.params,
    goldPipMode: baseParams.goldPipMode,
    startDate: fullStart,
    endDate: fullEnd,
    fastMode: false,
  });

  const elapsedMs = Number(process.hrtime.bigint() - t0) / 1e6;
  return {
    symbol: winnerFull.symbol,
    candidatesTested: evalList.length,
    latencyMs: Number(elapsedMs.toFixed(1)),
    baselineScore: Number(scoreIsMetrics(baseIsRes.metrics).toFixed(2)),
    winnerScore: winner.score,
    improved: winner.score > scoreIsMetrics(baseIsRes.metrics),
    bestParams: winner.params,
    topCandidates: scored.slice(0, 6).map(({ summary, score, isMetrics }) => ({ score, ...summary, isMetrics })),
    baselineFull,
    winnerFull,
  };
}

// ---------- Live 14-Pair Shared-Account Portfolio Simulator ----------

const PORTFOLIO_TRADES_PATH = path.join(DATA_DIR, 'portfolio_trades.json');
let portfolioDataCache = null;
let portfolioDataMtime = 0;

function loadPortfolioTrades() {
  const st = fs.statSync(PORTFOLIO_TRADES_PATH);
  if (!portfolioDataCache || st.mtimeMs !== portfolioDataMtime) {
    portfolioDataCache = JSON.parse(fs.readFileSync(PORTFOLIO_TRADES_PATH, 'utf8'));
    portfolioDataMtime = st.mtimeMs;
  }
  return portfolioDataCache;
}

function simulatePortfolioLive(opts = {}) {
  const t0 = process.hrtime.bigint();
  const data = loadPortfolioTrades();
  const {
    symbols,
    baseRisks,
    baseSlPips,
    pipValuesUsd,
    defaultSlots = 8,
    defaultMaxPerCurrencySlots = 3,
    defaultReinvestPct = 35.0,
    defaultMaxDailyLossPct = 3.0,
    defaultCommissionPerLot = 7.0,
    defaultUseDdThrottle = true,
    pipsAreRawBeforeCommission = false,
    trades,
  } = data;

  const initialBalance = clampNum(opts.initialBalance, 10000.0, 100, 100000000);
  const reinvestPct = clampNum(opts.reinvestPct, defaultReinvestPct, 0, 100);
  const maxRiskDollars = clampNum(opts.maxRiskDollars, 0.0, 0, 100000000);
  const riskMultiplier = clampNum(opts.riskMultiplier, 1.0, 0.1, 3.0);
  const maxAccountSlots = Math.round(clampNum(opts.maxAccountSlots, defaultSlots, 1, 28));
  const maxPerCurrencySlots = Math.round(clampNum(opts.maxPerCurrencySlots, defaultMaxPerCurrencySlots, 0, 14));
  const maxDailyLossPct = clampNum(opts.maxDailyLossPct, defaultMaxDailyLossPct, 0, 30);
  const commissionPerLot = clampNum(opts.commissionPerLot, defaultCommissionPerLot, 0, 50);
  const useDdThrottle = opts.useDdThrottle === undefined
    ? Boolean(defaultUseDdThrottle)
    : (opts.useDdThrottle === true || Number(opts.useDdThrottle) === 1);
  const tradingDays = Math.round(clampNum(opts.tradingDays, data.tradingDays || 1298, 1, 5000));

  const TS_2025 = 1735689600;
  const TS_2026 = 1767225600;

  // Match Python chronological concurrency + currency-exposure filter & per-symbol slPips/pipVal scaling exactly
  let active = []; // [extT, bc, qc]
  const events = [];
  for (let idx = 0; idx < trades.length; idx++) {
    const tr = trades[idx];
    const entT = tr[0];
    const extT = tr[1];
    const symIdx = tr[2];
    const dir = tr[3];
    const rawPips = tr[4];
    const reason = tr[5]; // 0=SL, 1=TP, 2=BE, 3=TRAIL, 4=EOD
    const holdBars = tr[6] || 0;
    const slPips = tr[7] || (baseSlPips && baseSlPips[symIdx]) || 20.0;
    const pipVal = (pipValuesUsd && pipValuesUsd[symIdx]) || 10.0;

    active = active.filter((a) => a[0] > entT);
    if (active.length >= maxAccountSlots) continue;
    const symName = symbols[symIdx] || '';
    const ccys = SYM_CURRENCIES[symName] || [symName.slice(0, 3), symName.slice(3, 6)];
    const bc = ccys[0];
    const qc = ccys[1];
    if (maxPerCurrencySlots > 0) {
      let cntB = 0;
      let cntQ = 0;
      for (let a = 0; a < active.length; a++) {
        if (active[a][1] === bc || active[a][2] === bc) cntB++;
        if (active[a][1] === qc || active[a][2] === qc) cntQ++;
      }
      if (cntB >= maxPerCurrencySlots || cntQ >= maxPerCurrencySlots) continue;
    }
    active.push([extT, bc, qc]);
    const riskPct = (baseRisks[symIdx] || 1.0) * riskMultiplier;
    events.push([entT, extT, symIdx, dir, rawPips, riskPct, reason, holdBars, slPips, pipVal]);
  }

  const evq = new Array(events.length * 2);
  for (let i = 0; i < events.length; i++) {
    evq[i * 2] = [events[i][0], 0, i];
    evq[i * 2 + 1] = [events[i][1], 1, i];
  }
  evq.sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]));

  let bal = initialBalance;
  let pk = bal;
  let mdd = 0.0;
  let cumPips = 0.0;
  let pkPips = 0.0;
  let mddPips = 0.0;
  let gp = 0.0;
  let gl = 0.0;
  let wins = 0;
  let tpTrades = 0;
  let trailTrades = 0;
  let beTrades = 0;
  let slTrades = 0;
  let accepted = 0;
  let sumHoldMins = 0;
  let consecLosses = 0;
  let maxConsecLosses = 0;
  let totalCommPaid = 0.0;
  let totalLots = 0.0;

  let oosTrades = 0;
  let oosPips = 0.0;
  let oos25Trades = 0;
  let oos25Pips = 0.0;
  let oos26Trades = 0;
  let oos26Pips = 0.0;
  let oosStartBal = null;
  let oos26StartBal = null;

  let curDay = -1;
  let dayStartBal = bal;
  let dayPnl = 0.0;
  const dayEndBal = new Map();
  const monthEndBal = new Map();
  const riskDollarsArr = new Float64Array(events.length);
  const curveRaw = [];

  for (let k = 0; k < evq.length; k++) {
    const ts = evq[k][0];
    const kind = evq[k][1];
    const i = evq[k][2];
    const dk = Math.floor(ts / 86400);
    if (dk !== curDay) {
      curDay = dk;
      dayStartBal = bal;
      dayPnl = 0.0;
    }
    if (oosStartBal === null && ts >= TS_2025) oosStartBal = bal;
    if (oos26StartBal === null && ts >= TS_2026) oos26StartBal = bal;

    if (kind === 0) {
      if (maxDailyLossPct > 0 && dayStartBal > 0 && dayPnl <= -dayStartBal * (maxDailyLossPct / 100.0)) {
        riskDollarsArr[i] = 0.0;
        continue;
      }
      let sizingEq = bal;
      if (reinvestPct < 99.999 && bal > initialBalance) {
        sizingEq = initialBalance + (Math.max(0.0, reinvestPct) / 100.0) * (bal - initialBalance);
      }
      let ddScale = 1.0;
      if (useDdThrottle && pk > 0.0) {
        const curDd = ((pk - bal) / pk) * 100.0;
        if (curDd >= 8.0) ddScale = 0.40;
        else if (curDd >= 5.0) ddScale = 0.60;
        else if (curDd >= 3.0) ddScale = 0.80;
      }
      let rd = sizingEq * ((events[i][5] * ddScale) / 100.0);
      if (maxRiskDollars > 0 && rd > maxRiskDollars) rd = maxRiskDollars;
      riskDollarsArr[i] = rd;
    } else {
      const rd = riskDollarsArr[i];
      if (rd <= 0.0) continue;
      const ev = events[i];
      const rawPips = ev[4];
      const reason = ev[6];
      const slPips = ev[8] > 0 ? ev[8] : 20.0;
      const pipVal = ev[9] > 0 ? ev[9] : 10.0;
      const commPips = pipsAreRawBeforeCommission && commissionPerLot > 0.0 ? (commissionPerLot / pipVal) : 0.0;
      const netPips = rawPips - commPips;
      const effSl = slPips + commPips;
      const pnl = rd * (netPips / effSl);
      const lotsEst = rd / (effSl * pipVal);
      totalLots += lotsEst;
      if (pipsAreRawBeforeCommission) totalCommPaid += lotsEst * commissionPerLot;

      bal += pnl;
      dayPnl += pnl;
      accepted++;
      sumHoldMins += ev[7];
      cumPips += netPips;
      if (reason === 1) tpTrades++;
      else if (reason === 3) trailTrades++;
      else if (reason === 2) beTrades++;
      else if (reason === 0) slTrades++;

      if (netPips > 0) {
        gp += netPips;
        wins++;
        consecLosses = 0;
      } else {
        gl -= netPips;
        consecLosses++;
        if (consecLosses > maxConsecLosses) maxConsecLosses = consecLosses;
      }

      const entTs = ev[0];
      if (entTs >= TS_2025) {
        oosTrades++;
        oosPips += netPips;
        if (entTs < TS_2026) {
          oos25Trades++;
          oos25Pips += netPips;
        } else {
          oos26Trades++;
          oos26Pips += netPips;
        }
      }
      if (bal > pk) pk = bal;
      const dd = pk > 0 ? ((pk - bal) / pk) * 100.0 : 0.0;
      if (dd > mdd) mdd = dd;
      if (cumPips > pkPips) pkPips = cumPips;
      const ddp = pkPips - cumPips;
      if (ddp > mddPips) mddPips = ddp;
      dayEndBal.set(dk, bal);
      const mInfo = epochToYearMonthHourWday(ts);
      monthEndBal.set(mInfo.year * 100 + mInfo.month, bal);
      curveRaw.push([ts, bal, cumPips, dd]);
    }
  }

  let prevB = initialBalance;
  const sortedDays = Array.from(dayEndBal.keys()).sort((a, b) => a - b);
  const dailyEqRets = [];
  let profDays = 0;
  let dailySum = 0.0;
  let worstDay = 0.0;
  let bestDay = 0.0;
  for (let d = 0; d < sortedDays.length; d++) {
    const b = dayEndBal.get(sortedDays[d]);
    const r = prevB > 0 ? ((b - prevB) / prevB) * 100.0 : 0.0;
    dailyEqRets.push(r);
    dailySum += r;
    if (r > 0) profDays++;
    if (r < worstDay) worstDay = r;
    if (r > bestDay) bestDay = r;
    prevB = b;
  }

  let prevM = initialBalance;
  const sortedMonths = Array.from(monthEndBal.keys()).sort((a, b) => a - b);
  let profMonths = 0;
  for (let m = 0; m < sortedMonths.length; m++) {
    const mb = monthEndBal.get(sortedMonths[m]);
    if (mb > prevM) profMonths++;
    prevM = mb;
  }

  const sortedDr = dailyEqRets.slice().sort((a, b) => a - b);
  const medianActiveDayPct = sortedDr.length > 0 ? sortedDr[Math.floor(sortedDr.length / 2)] : 0.0;

  const netRetPct = ((bal - initialBalance) / initialBalance) * 100.0;
  const avgDailyPct = netRetPct / Math.max(1, tradingDays);
  const avgDailyDollars = (bal - initialBalance) / Math.max(1, tradingDays);
  const geoDailyPct = bal > 0 && initialBalance > 0
    ? (Math.pow(bal / initialBalance, 1.0 / Math.max(1, tradingDays)) - 1.0) * 100.0
    : -100.0;
  const yearsSpan = tradingDays / 259.6;
  const cagrPct = bal > 0 && initialBalance > 0
    ? (Math.pow(bal / initialBalance, 1.0 / Math.max(0.5, yearsSpan)) - 1.0) * 100.0
    : -100.0;
  const calmarRatio = mdd > 0.01 ? (cagrPct / mdd) : 0.0;

  const oos25Ret = oosStartBal && oos26StartBal ? ((oos26StartBal - oosStartBal) / oosStartBal) * 100.0 : 0.0;
  const oos26Ret = oos26StartBal ? ((bal - oos26StartBal) / oos26StartBal) * 100.0 : 0.0;
  const oosRet = oosStartBal ? ((bal - oosStartBal) / oosStartBal) * 100.0 : 0.0;

  const curve = [{ t: 1640995200, eq: initialBalance, pips: 0, dd: 0 }];
  const step = Math.max(1, Math.floor(curveRaw.length / 220));
  for (let i = 0; i < curveRaw.length; i++) {
    if (i % step === 0 || i === curveRaw.length - 1) {
      const c = curveRaw[i];
      curve.push({
        t: c[0],
        eq: Number(c[1].toFixed(2)),
        pips: Number(c[2].toFixed(1)),
        dd: Number(c[3].toFixed(2)),
      });
    }
  }

  const profDayPct = sortedDays.length > 0 ? Number(((100.0 * profDays) / sortedDays.length).toFixed(1)) : 0;
  const profMonthPct = sortedMonths.length > 0 ? Number(((100.0 * profMonths) / sortedMonths.length).toFixed(1)) : 0;
  const elapsedMs = Number(process.hrtime.bigint() - t0) / 1e6;
  return {
    params: {
      initialBalance,
      reinvestPct,
      maxRiskDollars,
      riskMultiplier,
      maxAccountSlots,
      maxPerCurrencySlots,
      maxDailyLossPct,
      commissionPerLot,
      useDdThrottle,
      tradingDays,
    },
    latencyMs: Number(elapsedMs.toFixed(1)),
    symbolsCount: symbols.length,
    trades: accepted,
    tradesPerDay: Number((accepted / Math.max(1, tradingDays)).toFixed(2)),
    winRate: accepted > 0 ? Number(((100.0 * wins) / accepted).toFixed(2)) : 0,
    profitFactor: gl > 0 ? Number((gp / gl).toFixed(2)) : gp > 0 ? 99.9 : 0,
    netPips: Number(cumPips.toFixed(1)),
    tpTrades,
    trailTrades,
    beTrades,
    slTrades,
    avgHoldMins: accepted > 0 ? Number((sumHoldMins / accepted).toFixed(1)) : 0,
    maxConsecLosses,
    initialBalance,
    finalBalance: Number(bal.toFixed(2)),
    returnPct: Number(netRetPct.toFixed(2)),
    avgDailyProfitPct: Number(avgDailyPct.toFixed(3)),
    avgDailyProfitDollars: Number(avgDailyDollars.toFixed(2)),
    geoDailyReturnPct: Number(geoDailyPct.toFixed(4)),
    meanActiveDayPct: sortedDays.length > 0 ? Number((dailySum / sortedDays.length).toFixed(3)) : 0,
    medianActiveDayPct: Number(medianActiveDayPct.toFixed(3)),
    cagrPct: Number(cagrPct.toFixed(2)),
    calmarRatio: Number(calmarRatio.toFixed(2)),
    worstDayPct: Number(worstDay.toFixed(2)),
    bestDayPct: Number(bestDay.toFixed(2)),
    profitableDays: profDays,
    activeTradingDays: sortedDays.length,
    profitableDayPct: profDayPct,
    profitableActiveDaysPct: profDayPct,
    profitableMonths: profMonths,
    totalMonths: sortedMonths.length,
    profitableMonthsPct: profMonthPct,
    commissionPerLotUsd: commissionPerLot,
    totalCommissionUsd: Number(totalCommPaid.toFixed(2)),
    totalLotsTraded: Number(totalLots.toFixed(2)),
    maxAccountSlots,
    maxPerCurrencySlots,
    useDdThrottle,
    maxDdPct: Number(mdd.toFixed(2)),
    maxDdPips: Number(mddPips.toFixed(1)),
    outOfSample: { trades: oosTrades, netPips: Number(oosPips.toFixed(1)), returnPct: Number(oosRet.toFixed(2)) },
    oos2025: { trades: oos25Trades, netPips: Number(oos25Pips.toFixed(1)), returnPct: Number(oos25Ret.toFixed(2)) },
    oos2026: { trades: oos26Trades, netPips: Number(oos26Pips.toFixed(1)), returnPct: Number(oos26Ret.toFixed(2)) },
    equityCurve: curve,
  };
}

module.exports = { getManifest, loadDataset, runBacktest, optimizeSymbolIS, simulatePortfolioLive };

