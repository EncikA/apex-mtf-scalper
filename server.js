'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { getManifest, runBacktest, optimizeSymbolIS, simulatePortfolioLive } = require('./engine');

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_DIR = path.join(ROOT, 'data');
const PRESETS_DIR = path.join(ROOT, 'presets');
const MQ5_PATH = path.join(ROOT, 'experts', 'MT5', 'ApexMTF_Scalper.mq5');
const MQ4_PATH = path.join(ROOT, 'experts', 'MT4', 'ApexMTF_Scalper.mq4');
const REPORT_PATH = path.join(DATA_DIR, 'benchmark_report.json');

const TIER_CONFIGS = {
  optimum: { id: 6, key: 'optimum', label: 'Optimum Vault (35% • 1-10%/d Low-DD)', fileTag: 'OptVault35', reinvestPct: 35.0, maxRiskDollars: 0.0, riskMultiplier: 1.0, maxAccountSlots: 8, maxDailyLossPct: 4.0 },
  turboV8: { id: 7, key: 'turboV8', label: 'v8-Turbo Compound (100% • 1.85x Risk • +3,408%/d)', fileTag: 'v8Turbo100', reinvestPct: 100.0, maxRiskDollars: 0.0, riskMultiplier: 1.85, maxAccountSlots: 10, maxDailyLossPct: 5.5 },
  full100: { id: 1, key: 'full100', label: 'Full Compound (100%)', fileTag: 'Full100', reinvestPct: 100.0, maxRiskDollars: 0.0, riskMultiplier: 1.0, maxAccountSlots: 8, maxDailyLossPct: 4.0 },
  ecn100Lot: { id: 2, key: 'ecn100Lot', label: 'ECN 100-Lot Cap ($20k/tr)', fileTag: 'ECN100Lot', reinvestPct: 100.0, maxRiskDollars: 20000.0, riskMultiplier: 1.0, maxAccountSlots: 8, maxDailyLossPct: 4.0 },
  half50: { id: 3, key: 'half50', label: 'Half-Kelly (50%)', fileTag: 'Half50', reinvestPct: 50.0, maxRiskDollars: 0.0, riskMultiplier: 1.0, maxAccountSlots: 8, maxDailyLossPct: 4.0 },
  vault20: { id: 4, key: 'vault20', label: 'Profit-Vault (20%)', fileTag: 'Vault20', reinvestPct: 20.0, maxRiskDollars: 0.0, riskMultiplier: 1.0, maxAccountSlots: 8, maxDailyLossPct: 4.0 },
  fixed0: { id: 5, key: 'fixed0', label: 'Fixed-Base (0%)', fileTag: 'Fixed0', reinvestPct: 0.0, maxRiskDollars: 0.0, riskMultiplier: 1.0, maxAccountSlots: 8, maxDailyLossPct: 4.0 },
};

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.set': 'text/plain; charset=utf-8',
  '.mq5': 'text/plain; charset=utf-8',
  '.mq4': 'text/plain; charset=utf-8',
  '.zip': 'application/zip',
};

const VERSION_ORDER = ['v11.1', 'v11.0', 'v10.1', 'v10.0', 'v9.0', 'v8.0', 'v7.0', 'v6.0'];

const VERSION_META = {
  'v11.1': { title: 'v11.1 — v8-Turbo +3,408%/d + Low-DD Vault Dual Suite', badge: 'RECOMMENDED • LATEST' },
  'v11.0': { title: 'v11.0 — 35% Optimum Low-DD Vault & 14 Distinct TP/SL', badge: 'LOW-DD VAULT' },
  'v10.1': { title: 'v10.1 — 2-Step Capped Runner TP (+40/+50p) & Tick Parity', badge: 'STEP-TRAIL V2' },
  'v10.0': { title: 'v10.0 — 10-Pip Step Trailing SL & Continuation Re-Entry', badge: 'STEP-TRAIL V1' },
  'v9.0': { title: 'v9.0 — IS Shrinkage Risk-Parity & 5-Tier Compounding', badge: 'RISK-PARITY' },
  'v8.0': { title: 'v8.0 — Per-Symbol Causal Break-Even Full Compound', badge: 'CLASSIC TURBO' },
  'v7.0': { title: 'v7.0 — High-Frequency 8-Mode MTF Router (11.6t/d)', badge: 'HIGH-FREQ' },
  'v6.0': { title: 'v6.0 — 14-Pair Multi-Timeframe Foundation', badge: 'BASELINE' },
};

const CANON_SYMBOLS = [
  'EURUSD', 'GBPUSD', 'USDJPY', 'XAUUSD', 'AUDUSD', 'USDCAD', 'USDCHF',
  'NZDUSD', 'EURJPY', 'GBPJPY', 'AUDJPY', 'CADJPY', 'EURGBP', 'EURCHF',
];

// ---------- Pure Node.js Zero-Dependency PKZIP Builder ----------

const CRC32_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    tbl[n] = c >>> 0;
  }
  return tbl;
})();

function crc32Buffer(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC32_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function createZipBuffer(entries) {
  const localParts = [];
  const cdParts = [];
  let localOffset = 0;
  const dosTime = (12 << 11) | (0 << 5) | 0; // 12:00:00
  const dosDate = ((2026 - 1980) << 9) | (12 << 5) | 29; // 2026-12-29

  for (const entry of entries) {
    const cleanPath = String(entry.path || '').replace(/\\/g, '/').replace(/^\/+/, '');
    const nameBuf = Buffer.from(cleanPath, 'utf8');
    const rawBuf = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(String(entry.data || ''), 'utf8');
    const crc = crc32Buffer(rawBuf);
    const useDeflate = rawBuf.length > 0;
    const method = useDeflate ? 8 : 0;
    const compBuf = useDeflate ? zlib.deflateRawSync(rawBuf, { level: 6 }) : rawBuf;

    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(0x0800, 6); // UTF-8 filename flag
    lfh.writeUInt16LE(method, 8);
    lfh.writeUInt16LE(dosTime, 10);
    lfh.writeUInt16LE(dosDate, 12);
    lfh.writeUInt32LE(crc, 14);
    lfh.writeUInt32LE(compBuf.length, 18);
    lfh.writeUInt32LE(rawBuf.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28);

    const cdfh = Buffer.alloc(46);
    cdfh.writeUInt32LE(0x02014b50, 0);
    cdfh.writeUInt16LE(20, 4);
    cdfh.writeUInt16LE(20, 6);
    cdfh.writeUInt16LE(0x0800, 8);
    cdfh.writeUInt16LE(method, 10);
    cdfh.writeUInt16LE(dosTime, 12);
    cdfh.writeUInt16LE(dosDate, 14);
    cdfh.writeUInt32LE(crc, 16);
    cdfh.writeUInt32LE(compBuf.length, 20);
    cdfh.writeUInt32LE(rawBuf.length, 24);
    cdfh.writeUInt16LE(nameBuf.length, 28);
    cdfh.writeUInt16LE(0, 30);
    cdfh.writeUInt16LE(0, 32);
    cdfh.writeUInt16LE(0, 34);
    cdfh.writeUInt16LE(0, 36);
    cdfh.writeUInt32LE(0, 38);
    cdfh.writeUInt32LE(localOffset, 42);

    localParts.push(lfh, nameBuf, compBuf);
    cdParts.push(cdfh, nameBuf);
    localOffset += lfh.length + nameBuf.length + compBuf.length;
  }

  const cdBuf = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(localOffset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, cdBuf, eocd]);
}

function sendZip(res, zipBuf, downloadName) {
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Length', zipBuf.byteLength);
  res.end(zipBuf);
}

function sendJson(req, res, statusCode, obj) {
  const raw = Buffer.from(JSON.stringify(obj), 'utf8');
  const acceptEnc = req.headers['accept-encoding'] || '';
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  if (raw.byteLength > 2048 && acceptEnc.includes('gzip')) {
    const gz = zlib.gzipSync(raw);
    res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Content-Length', gz.byteLength);
    res.end(gz);
    return;
  }
  res.setHeader('Content-Length', raw.byteLength);
  res.end(raw);
}

function sendTextContent(req, res, textOrBuf, downloadName) {
  const buf = Buffer.isBuffer(textOrBuf) ? textOrBuf : Buffer.from(String(textOrBuf), 'utf8');
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  if (downloadName) {
    res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
  }
  const acceptEnc = req.headers['accept-encoding'] || '';
  if (buf.byteLength > 2048 && acceptEnc.includes('gzip')) {
    const gz = zlib.gzipSync(buf);
    res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Content-Length', gz.byteLength);
    res.end(gz);
    return;
  }
  res.setHeader('Content-Length', buf.byteLength);
  res.end(buf);
}

function sendTextFile(req, res, filePath, downloadName) {
  if (!fs.existsSync(filePath)) {
    sendJson(req, res, 404, { error: 'File not found' });
    return;
  }
  const content = fs.readFileSync(filePath);
  const ext = path.extname(filePath).toLowerCase();
  res.statusCode = 200;
  res.setHeader('Content-Type', MIME_TYPES[ext] || 'text/plain; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (downloadName) {
    res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
  }
  const acceptEnc = req.headers['accept-encoding'] || '';
  if (content.byteLength > 2048 && acceptEnc.includes('gzip')) {
    const gz = zlib.gzipSync(content);
    res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Content-Length', gz.byteLength);
    res.end(gz);
    return;
  }
  res.setHeader('Content-Length', content.byteLength);
  res.end(content);
}

function readJsonBody(req, maxBytes = 65536) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        req.destroy();
        reject(new Error('Payload too large'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (total === 0) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

function applyTierToSetText(rawText, tierObj) {
  if (!tierObj) return rawText;
  const eol = rawText.includes('\r\n') ? '\r\n' : '\n';
  const lines = rawText.split(/\r?\n/);
  const updates = {
    InpRiskTier: String(tierObj.id),
    InpRiskMultiplier: Number(tierObj.riskMultiplier ?? 1.0).toFixed(2),
    InpProfitReinvestPct: Number(tierObj.reinvestPct).toFixed(1),
    InpMaxRiskDollars: Number(tierObj.maxRiskDollars).toFixed(1),
  };
  if (tierObj.maxAccountSlots) {
    updates.InpMaxAccountOpenTrades = String(Math.round(Number(tierObj.maxAccountSlots)));
  }
  if (tierObj.maxDailyLossPct) {
    updates.InpMaxDailyLossPct = Number(tierObj.maxDailyLossPct).toFixed(1);
  }
  const seen = new Set();
  const out = lines.map((line, idx) => {
    if (idx === 0 && line.startsWith(';')) {
      return `${line.replace(/\s+—\s+Tier:.*$/, '')} — Tier: ${tierObj.label}`;
    }
    const eqIdx = line.indexOf('=');
    if (eqIdx > 0) {
      const k = line.slice(0, eqIdx).trim();
      if (Object.prototype.hasOwnProperty.call(updates, k)) {
        seen.add(k);
        return `${k}=${updates[k]}`;
      }
    }
    return line;
  });
  for (const [k, v] of Object.entries(updates)) {
    if (!seen.has(k)) {
      const insertAt = Math.min(4, out.length);
      out.splice(insertAt, 0, `${k}=${v}`);
    }
  }
  return out.join(eol);
}

function buildPresetContent(p = {}, symbol = 'EURUSD', platform = 'MT5', tierKey = '') {
  const isGold001 = symbol === 'XAUUSD' && String(p.goldPipMode) === '0.01';
  const tierObj = tierKey && TIER_CONFIGS[tierKey] ? TIER_CONFIGS[tierKey] : null;
  let maxAcctSlots = 8;
  try {
    if (fs.existsSync(REPORT_PATH)) {
      const rep = JSON.parse(fs.readFileSync(REPORT_PATH, 'utf8'));
      const slots = Number(rep && rep.portfolio && rep.portfolio.maxAccountSlots);
      if (Number.isFinite(slots) && slots > 0) maxAcctSlots = Math.round(slots);
    }
  } catch {
    maxAcctSlots = 8;
  }
  if (Number.isFinite(Number(p.maxAccountSlots)) && Number(p.maxAccountSlots) > 0) {
    maxAcctSlots = Math.round(Number(p.maxAccountSlots));
  } else if (tierObj && Number.isFinite(Number(tierObj.maxAccountSlots)) && Number(tierObj.maxAccountSlots) > 0) {
    maxAcctSlots = Math.round(Number(tierObj.maxAccountSlots));
  }
  const effTierId = tierObj ? tierObj.id : Math.round(Number(p.riskTier ?? 0));
  const effReinv = tierObj ? tierObj.reinvestPct : Number(p.reinvestPct ?? 35.0);
  const effMaxRiskUsd = tierObj ? tierObj.maxRiskDollars : Number(p.maxRiskDollars ?? 0.0);
  const effRiskMult = tierObj ? Number(tierObj.riskMultiplier ?? 1.0) : Number(p.riskMultiplier ?? 1.0);
  const effDailyLoss = tierObj && tierObj.maxDailyLossPct ? Number(tierObj.maxDailyLossPct) : Number(p.maxDailyLossPct ?? 4.0);
  const verTag = p.versionLabel ? String(p.versionLabel) : 'v11.10';
  const tierSuffix = tierObj ? ` — Tier: ${tierObj.label}` : '';
  const headerComment = p.headerComment
    ? `; ${p.headerComment}`
    : `; Apex MTF Scalper ${verTag} (${platform}) Preset — ${symbol}${tierSuffix}`;
  const subComment = p.subComment
    ? `; ${p.subComment}`
    : `; Generated by Apex MTF Scalper Backtest Lab`;
  const lines = [
    headerComment,
    subComment,
    `InpAutoSymbolPreset=${p.autoSymbolPreset ? 'true' : 'false'}`,
    `InpUsePresetTpSl=${p.usePresetTpSl ? 'true' : 'false'}`,
    `InpUsePresetRisk=${p.usePresetRisk ? 'true' : 'false'}`,
    `InpRiskTier=${effTierId}`,
    `InpGoldPipMode=${isGold001 ? 1 : 0}`,
    `InpTakeProfitPips=${Number(p.tpPips ?? 30.0).toFixed(1)}`,
    `InpStopLossPips=${Number(p.slPips ?? 20.0).toFixed(1)}`,
    `InpUseNearestTP=${Number(p.useNearestTp ?? 1) ? 'true' : 'false'}`,
    `InpNearestTPLookbackM3=${Math.round(Number(p.nearestTpLookbackM3 ?? 24))}`,
    `InpNearestTPBufferPips=${Number(p.nearestTpBufferPips ?? 1.0).toFixed(1)}`,
    `InpNearestTPMinRatio=${Number(p.nearestTpMinRatio ?? 0.68).toFixed(2)}`,
    `InpRiskPercent=${Number(p.riskPct ?? 0.80).toFixed(2)}`,
    `InpRiskMultiplier=${Number(effRiskMult).toFixed(2)}`,
    `InpFixedLots=0.00`,
    `InpBaseCapital=${Number(p.baseCapital ?? 0.0).toFixed(1)}`,
    `InpProfitReinvestPct=${Number(effReinv).toFixed(1)}`,
    `InpMaxRiskDollars=${Number(effMaxRiskUsd).toFixed(1)}`,
    `InpMaxFloatingDdPct=${Number(p.maxFloatingDdPct ?? 0.0).toFixed(1)}`,
    `InpDailyProfitTargetPct=${Number(p.dailyProfitTargetPct ?? 0.0).toFixed(2)}`,
    `InpMaxAccountOpenTrades=${maxAcctSlots}`,
    `InpMaxConcurrentTrades=${Math.round(Number(p.maxPositions ?? 2))}`,
    `InpMinSlotSpacingBarsM1=${Math.round(Number(p.minEntrySpacingBars ?? 5))}`,
    `InpMinSlotDistancePips=${Number(p.minSlotDistPips ?? 3.5).toFixed(1)}`,
    `InpEvaluateEveryM1Bar=${Number(p.evalEveryM1 ?? 1) ? 'true' : 'false'}`,
    `InpMaxSpreadPips=0.0`,
    `InpMaxDailyLossPct=${Number(effDailyLoss).toFixed(1)}`,
    `InpUseBreakEven=${Number(p.useBreakEven) ? 'true' : 'false'}`,
    `InpBETriggerPips=${Number(p.beTriggerPips ?? 18.0).toFixed(1)}`,
    `InpBELockPips=${Number(p.beLockPips ?? 1.5).toFixed(1)}`,
    `InpUseTrailingStop=${Number(p.useTrailing ?? 1) ? 'true' : 'false'}`,
    `InpTrailStartPips=${Number(p.trailStartPips ?? 25.0).toFixed(1)}`,
    `InpTrailDistancePips=${Number(p.trailDistPips ?? 10.0).toFixed(1)}`,
    `InpTrailStepPips=${Number(p.trailStepPips ?? 10.0).toFixed(1)}`,
    `InpTrailExtendTP=${Number(p.trailExtendTp ?? 0) ? 'true' : 'false'}`,
    `InpUseValidSetupReEntry=${Number(p.useReEntry ?? 1) ? 'true' : 'false'}`,
    `InpReEntryWindowBarsM1=${Math.round(Number(p.reEntryWindowBars ?? 90))}`,
    `InpSlippagePoints=20`,
    `InpMagicNumber=20261224`,
    `InpShowHUD=true`,
    `InpEntryMode=${Math.round(Number(p.entryMode ?? 0))}`,
    `InpSessionStartUTC=${Math.round(Number(p.sessionStartUtc ?? 0))}`,
    `InpSessionEndUTC=${Math.round(Number(p.sessionEndUtc ?? 24))}`,
    `InpCooldownBarsM1=${Math.round(Number(p.cooldownBars ?? 0))}`,
    `InpM30_EmaFast=${Math.round(Number(p.emaFastM30 ?? 50))}`,
    `InpM30_EmaSlow=${Math.round(Number(p.emaSlowM30 ?? 200))}`,
    `InpM30_MinSlopePips=${Number(p.minSlopeM30Pips ?? 0.0).toFixed(2)}`,
    `InpM15_EmaFast=${Math.round(Number(p.emaFastM15 ?? 20))}`,
    `InpM15_EmaSlow=${Math.round(Number(p.emaSlowM15 ?? 80))}`,
    `InpM15_TrendTolATR=${Number(p.m15TrendTolAtr ?? 0.0).toFixed(2)}`,
    `InpM15_MinER=${Number(p.minErM15 ?? 0.28).toFixed(2)}`,
    `InpM15_MaxER=${Number(p.maxErM15 ?? 0.42).toFixed(2)}`,
    `InpM3_EmaFast=${Math.round(Number(p.emaFastM3 ?? 9))}`,
    `InpM3_EmaSlow=${Math.round(Number(p.emaSlowM3 ?? 21))}`,
    `InpM3_MinAtrPips=${Number(p.minAtrM3Pips ?? 0.4).toFixed(2)}`,
    `InpM3_MaxAtrPips=${Number(p.maxAtrM3Pips ?? 4.5).toFixed(2)}`,
    `InpM3_MaxAtrBps=${Number(p.maxAtrM3Bps ?? 0.0).toFixed(2)}`,
    `InpM3_StretchAtrM15=${Number(p.stretchAtrM15 ?? 1.4).toFixed(2)}`,
    `InpM3_MaxStretchAtrM15=${Number(p.maxStretchAtrM15 ?? 3.2).toFixed(2)}`,
    `InpM3_OversoldRsi=${Number(p.oversoldRsiM3 ?? 34.0).toFixed(1)}`,
    `InpM3_DonchianBars=${Math.round(Number(p.donchianBarsM3 ?? 20))}`,
    `InpM3_MaxBoxAtrM15=${Number(p.maxBoxAtrM15 ?? 3.5).toFixed(2)}`,
    `InpRange_MaxER=${Number(p.rangeMaxErM15 ?? 0.24).toFixed(2)}`,
    `InpRange_StretchAtrM15=${Number(p.rangeStretchAtrM15 ?? 1.6).toFixed(2)}`,
    `InpRange_TrendGuard=${Number(p.rangeTrendGuard ?? 1) ? 'true' : 'false'}`,
    `InpM1_EmaFast=${Math.round(Number(p.emaFastM1 ?? 9))}`,
    `InpM1_MinBodyRatio=${Number(p.minBodyRatioM1 ?? 0.0).toFixed(2)}`,
    `InpM1_MaxRangePips=${Number(p.maxM1RangePips ?? 16.0).toFixed(1)}`,
    `InpM1_RequireMicroBreak=${Number(p.requireM1MicroBreak ?? 0) ? 'true' : 'false'}`,
    `InpPresetTargetSymbol=${p.presetTargetSymbol !== undefined ? p.presetTargetSymbol : symbol}`,
    `InpPortfolioAll14Pairs=${p.portfolioAll14Pairs ? 'true' : 'false'}`,
    `InpBrokerExecutionSelfTest=false`,
  ];
  return lines.join('\r\n') + '\r\n';
}

// ---------- Per-Version Preset Archive & Accounts Suite Builder ----------

let cachedReport = null;
let cachedReportMtime = 0;

function loadReportCached() {
  if (!fs.existsSync(REPORT_PATH)) return null;
  const st = fs.statSync(REPORT_PATH);
  if (!cachedReport || st.mtimeMs !== cachedReportMtime) {
    cachedReport = JSON.parse(fs.readFileSync(REPORT_PATH, 'utf8'));
    cachedReportMtime = st.mtimeMs;
  }
  return cachedReport;
}

function describeDiskPreset(name, rep) {
  const LABELS = {
    'ApexMTF_Account_10K_Cent_v8Turbo.set': { category: 'account', label: '10K Cent ($100) • v8-Turbo (+3,408%/d)' },
    'ApexMTF_Account_20K_Cent_v8Turbo.set': { category: 'account', label: '20K Cent ($200) • v8-Turbo (+3,408%/d)' },
    'ApexMTF_Account_35K_Cent_v8Turbo.set': { category: 'account', label: '35K Cent ($350) • v8-Turbo (+3,408%/d)' },
    'ApexMTF_Account_50K_Cent_v8Turbo.set': { category: 'account', label: '50K Cent ($500) • v8-Turbo (+3,408%/d)' },
    'ApexMTF_Account_50K_Standard_v8Turbo.set': { category: 'account', label: '50K Standard ($50k) • v8-Turbo (+3,408%/d)' },
    'ApexMTF_Account_10K_Cent_100USD.set': { category: 'account', label: '10K Cent ($100) • Low-DD 35% Vault (+3.18%/d)' },
    'ApexMTF_Account_20K_Cent_200USD.set': { category: 'account', label: '20K Cent ($200) • Low-DD 35% Vault (+3.18%/d)' },
    'ApexMTF_Account_35K_Cent_350USD.set': { category: 'account', label: '35K Cent ($350) • Low-DD 35% Vault (+3.18%/d)' },
    'ApexMTF_Account_50K_Cent_500USD.set': { category: 'account', label: '50K Cent ($500) • Low-DD 35% Vault (+3.18%/d)' },
    'ApexMTF_Account_50K_Standard_USD.set': { category: 'account', label: '50K Standard ($50k) • Low-DD Vault ($20k Cap)' },
    'ApexMTF_Tier7_v8Turbo_3408pctDay.set': { category: 'master', label: 'Tier 7: v8-Turbo Compound (100% • 1.85x • +3,408%/d)' },
    'ApexMTF_Tier6_OptimumVault_LowDD.set': { category: 'master', label: 'Tier 6: Optimum Vault (35% • +3.18%/d • 19.8% DD)' },
    'ApexMTF_Tier0_All14Pairs_Portfolio_MT5.set': { category: 'master', label: 'MT5 Single-Chart All 14 Pairs Portfolio' },
    'ApexMTF_Tier1_FullCompound_100pct.set': { category: 'master', label: 'Tier 1: Full Compound (100% • +61.6%/d)' },
    'ApexMTF_Tier2_ECN_100LotCap_20kRisk.set': { category: 'master', label: 'Tier 2: ECN 100-Lot Cap ($20k/slot)' },
    'ApexMTF_Tier3_HalfKelly_50pct.set': { category: 'master', label: 'Tier 3: Half-Kelly (50% • +6.92%/d)' },
    'ApexMTF_Tier4_ProfitVault_20pct.set': { category: 'master', label: 'Tier 4: Profit-Vault (20% • +1.50%/d)' },
    'ApexMTF_Tier5_FixedBase_0pct.set': { category: 'master', label: 'Tier 5: Fixed-Base (0% • Linear)' },
    'ApexMTF_XAUUSD_010pip.set': { category: 'symbol', label: 'XAUUSD ($0.10/pip • 37p TP / 23p SL • Near-TP)' },
    'ApexMTF_XAUUSD_001pip.set': { category: 'symbol', label: 'XAUUSD ($0.01 micro-pip comparison)' },
  };
  if (LABELS[name]) return LABELS[name];
  if (name.startsWith('ApexMTF_Account_')) return { category: 'account', label: name.slice(0, -4) };
  if (name.startsWith('ApexMTF_Tier')) return { category: 'master', label: name.slice(0, -4) };
  const sym = name.replace(/^ApexMTF_/, '').replace(/\.set$/, '');
  const p = rep && rep.symbols && rep.symbols[sym] && rep.symbols[sym].preset;
  if (p) {
    return { category: 'symbol', label: `${sym} (${p.tpPips}p TP / ${p.slPips}p SL • Near-TP)` };
  }
  return { category: 'symbol', label: sym };
}

function buildExtraTurboAccountFiles() {
  const basePath = path.join(PRESETS_DIR, 'ApexMTF_Account_10K_Cent_v8Turbo.set');
  if (!fs.existsSync(basePath)) return [];
  const tpl = fs.readFileSync(basePath, 'utf8');
  const specs = [
    {
      name: 'ApexMTF_Account_20K_Cent_v8Turbo.set',
      cap: '20000.0',
      maxRisk: '0.0',
      label: '20K Cent ($200) • v8-Turbo (+3,408%/d)',
      c0: '; Apex MTF Scalper v11.10 — 20K Cent Account v8-Turbo Edition (20,000 USC = $200 USD Start • 1.85x Risk)',
      c1: '; 5Y Walk-Forward (2022-2026): 20,000 -> 884,852,012.60 USC ($200 -> $8,848,520.13 USD | +3,408.44%/day)',
    },
    {
      name: 'ApexMTF_Account_35K_Cent_v8Turbo.set',
      cap: '35000.0',
      maxRisk: '0.0',
      label: '35K Cent ($350) • v8-Turbo (+3,408%/d)',
      c0: '; Apex MTF Scalper v11.10 — 35K Cent Account v8-Turbo Edition (35,000 USC = $350 USD Start • 1.85x Risk)',
      c1: '; 5Y Walk-Forward (2022-2026): 35,000 -> 1,548,491,022.05 USC ($350 -> $15,484,910.22 USD | +3,408.44%/day)',
    },
    {
      name: 'ApexMTF_Account_50K_Cent_v8Turbo.set',
      cap: '50000.0',
      maxRisk: '0.0',
      label: '50K Cent ($500) • v8-Turbo (+3,408%/d)',
      c0: '; Apex MTF Scalper v11.10 — 50K Cent Account v8-Turbo Edition (50,000 USC = $500 USD Start • 1.85x Risk)',
      c1: '; 5Y Walk-Forward (2022-2026): 50,000 -> 2,212,130,031.50 USC ($500 -> $22,121,300.32 USD | +3,408.44%/day)',
    },
    {
      name: 'ApexMTF_Account_50K_Standard_v8Turbo.set',
      cap: '50000.0',
      maxRisk: '0.0',
      label: '50K Standard ($50k) • v8-Turbo (+3,408%/d)',
      c0: '; Apex MTF Scalper v11.10 — 50K Standard Account v8-Turbo Edition ($50,000 USD Start • 1.85x Risk)',
      c1: '; 5Y Walk-Forward (2022-2026): $50,000 USD Compounded w/ 1.85x IS Risk-Parity (+3,408.44%/day | MaxDD 72.76%)',
    },
  ];
  return specs.map((sp) => {
    const lines = tpl.replace(/\r\n/g, '\n').split('\n').filter(Boolean).map((l, idx) => {
      if (idx === 0) return sp.c0;
      if (idx === 1) return sp.c1;
      if (l.startsWith('InpBaseCapital=')) return `InpBaseCapital=${sp.cap}`;
      if (l.startsWith('InpMaxRiskDollars=')) return `InpMaxRiskDollars=${sp.maxRisk}`;
      return l;
    });
    return {
      name: sp.name,
      category: 'account',
      label: sp.label,
      content: lines.join('\r\n') + '\r\n',
    };
  });
}

function buildAccountsPackFiles(rep) {
  const names = [
    'ApexMTF_Account_10K_Cent_100USD.set',
    'ApexMTF_Account_20K_Cent_200USD.set',
    'ApexMTF_Account_35K_Cent_350USD.set',
    'ApexMTF_Account_50K_Cent_500USD.set',
    'ApexMTF_Account_50K_Standard_USD.set',
    'ApexMTF_Account_10K_Cent_v8Turbo.set',
  ];
  const out = [];
  for (const name of names) {
    const fp = path.join(PRESETS_DIR, name);
    if (fs.existsSync(fp)) {
      const meta = describeDiskPreset(name, rep);
      out.push({ name, category: 'account', label: meta.label, content: fs.readFileSync(fp, 'utf8') });
    }
  }
  out.push(...buildExtraTurboAccountFiles());
  return out;
}

function sortPresetEntries(list) {
  const catRank = { account: 0, master: 1, symbol: 2 };
  const prio = {
    'ApexMTF_Account_10K_Cent_v8Turbo.set': 0,
    'ApexMTF_Account_10K_Cent_100USD.set': 1,
    'ApexMTF_Account_20K_Cent_200USD.set': 2,
    'ApexMTF_Account_35K_Cent_350USD.set': 3,
    'ApexMTF_Account_50K_Cent_500USD.set': 4,
    'ApexMTF_Account_50K_Standard_USD.set': 5,
    'ApexMTF_Tier7_v8Turbo_3408pctDay.set': 0,
    'ApexMTF_Tier6_OptimumVault_LowDD.set': 1,
    'ApexMTF_Tier0_All14Pairs_Portfolio_MT5.set': 2,
  };
  return list.slice().sort((a, b) => {
    const ca = catRank[a.category] ?? 9;
    const cb = catRank[b.category] ?? 9;
    if (ca !== cb) return ca - cb;
    const pa = prio[a.name] ?? 99;
    const pb = prio[b.name] ?? 99;
    if (pa !== pb) return pa - pb;
    return a.name.localeCompare(b.name);
  });
}

function buildVersionFiles(verId, rep) {
  const legacy = (rep && rep.legacyPresets) || {};
  if (verId === 'v11.1' || verId === 'v11.0') {
    const diskNames = fs.existsSync(PRESETS_DIR)
      ? fs.readdirSync(PRESETS_DIR).filter((f) => f.endsWith('.set')).sort()
      : [];
    const items = [];
    for (const name of diskNames) {
      if (verId === 'v11.0' && (name === 'ApexMTF_Tier7_v8Turbo_3408pctDay.set' || name === 'ApexMTF_Account_10K_Cent_v8Turbo.set')) {
        continue;
      }
      let content = fs.readFileSync(path.join(PRESETS_DIR, name), 'utf8');
      if (verId === 'v11.0') {
        content = content.replace('; Apex MTF Scalper v11.10', '; Apex MTF Scalper v11.00');
      }
      const meta = describeDiskPreset(name, rep);
      items.push({ name, category: meta.category, label: meta.label, content });
    }
    return sortPresetEntries(items);
  }

  if (verId === 'v10.1' || verId === 'v10.0' || verId === 'v9.0' || verId === 'v8.0') {
    const legKey = verId === 'v10.1' ? 'v10_1' : verId === 'v10.0' ? 'v10_0' : verId === 'v9.0' ? 'v9' : 'v8';
    const srcMap = legacy[legKey] || {};
    const hasStepTrail = verId === 'v10.1' || verId === 'v10.0';
    const hasRunnerTp = verId === 'v10.1';
    const hasFiveTiers = verId === 'v10.1' || verId === 'v10.0' || verId === 'v9.0';
    const items = [];
    const euBase = srcMap.EURUSD || {};

    // Universal MT5 14-pair portfolio master for this historical version
    items.push({
      name: `ApexMTF_${verId}_All14Pairs_Portfolio_MT5.set`,
      category: 'master',
      label: `${verId} MT5 Single-Chart All 14 Pairs Portfolio (100% Compound • 12 Slots)`,
      content: buildPresetContent({
        ...euBase,
        versionLabel: verId,
        headerComment: `Apex MTF Scalper ${verId} — Single-Chart 14-Pair Portfolio Master (100% Compound • 12 Slots • 30p TP / 20p SL)`,
        subComment: `Historical ${verId} archive preset (Nearest-TP OFF, ${hasRunnerTp ? '10p Step-Trail + Runner TP ON' : (hasStepTrail ? '10p Step-Trail ON' : 'Per-Symbol Causal BE Only')})`,
        autoSymbolPreset: true,
        usePresetTpSl: false,
        usePresetRisk: false,
        portfolioAll14Pairs: true,
        presetTargetSymbol: '',
        riskTier: 1,
        reinvestPct: 100.0,
        maxRiskDollars: 0.0,
        riskMultiplier: 1.0,
        riskPct: Number(euBase.riskPct ?? 1.35),
        tpPips: 30.0,
        slPips: 20.0,
        useNearestTp: 0,
        useTrailing: hasStepTrail ? 1 : 0,
        trailStartPips: 25.0,
        trailDistPips: 10.0,
        trailStepPips: 10.0,
        trailExtendTp: hasRunnerTp ? 1 : 0,
        useReEntry: hasStepTrail ? 1 : 0,
        reEntryWindowBars: 90,
        maxAccountSlots: 12,
        maxDailyLossPct: 4.5,
      }, 'EURUSD', 'MT5', ''),
    });

    if (hasFiveTiers) {
      const histTiers = [
        { id: 1, tag: 'Tier1_FullCompound_100pct', label: `${verId} Tier 1: Full Compound (100%)`, reinv: 100.0, cap: 0.0 },
        { id: 2, tag: 'Tier2_ECN_100LotCap_20k', label: `${verId} Tier 2: ECN 100-Lot Cap ($20k/slot)`, reinv: 100.0, cap: 20000.0 },
        { id: 3, tag: 'Tier3_HalfKelly_50pct', label: `${verId} Tier 3: Half-Kelly (50% Reinvest)`, reinv: 50.0, cap: 0.0 },
        { id: 4, tag: 'Tier4_ProfitVault_20pct', label: `${verId} Tier 4: Profit-Vault (20% Reinvest)`, reinv: 20.0, cap: 0.0 },
        { id: 5, tag: 'Tier5_FixedBase_0pct', label: `${verId} Tier 5: Fixed-Base (0% Linear)`, reinv: 0.0, cap: 0.0 },
      ];
      for (const ht of histTiers) {
        items.push({
          name: `ApexMTF_${verId}_${ht.tag}.set`,
          category: 'master',
          label: ht.label,
          content: buildPresetContent({
            ...euBase,
            versionLabel: verId,
            headerComment: `Apex MTF Scalper ${verId} — ${ht.label}`,
            subComment: `Historical ${verId} master tier preset (30p TP / 20p SL • 12 Slots)`,
            autoSymbolPreset: true,
            usePresetTpSl: false,
            usePresetRisk: false,
            portfolioAll14Pairs: false,
            presetTargetSymbol: '',
            riskTier: ht.id,
            reinvestPct: ht.reinv,
            maxRiskDollars: ht.cap,
            riskMultiplier: 1.0,
            riskPct: Number(euBase.riskPct ?? 1.35),
            tpPips: 30.0,
            slPips: 20.0,
            useNearestTp: 0,
            useTrailing: hasStepTrail ? 1 : 0,
            trailStartPips: 25.0,
            trailDistPips: 10.0,
            trailStepPips: 10.0,
            trailExtendTp: hasRunnerTp ? 1 : 0,
            useReEntry: hasStepTrail ? 1 : 0,
            reEntryWindowBars: 90,
            maxAccountSlots: 12,
            maxDailyLossPct: 4.5,
          }, 'EURUSD', 'MT5', ''),
        });
      }
    }

    for (const sym of CANON_SYMBOLS) {
      const p = srcMap[sym] || euBase;
      const suffix = sym === 'XAUUSD' ? '_010pip' : '';
      const fname = `ApexMTF_${sym}${suffix}.set`;
      const trailNote = hasRunnerTp ? 'Step-Trail + Runner TP' : (hasStepTrail ? 'Step-Trail' : (p.useBreakEven ? 'Causal BE Lock' : 'Fixed 30/20'));
      items.push({
        name: fname,
        category: 'symbol',
        label: `${sym} (${verId} • 30p TP / 20p SL • ${Number(p.riskPct ?? 1.0).toFixed(2)}% Risk • ${trailNote})`,
        content: buildPresetContent({
          ...p,
          versionLabel: verId,
          headerComment: `Apex MTF Scalper ${verId} — ${sym} Historical Frozen Preset (30p TP / 20p SL • Risk ${Number(p.riskPct ?? 1.0).toFixed(2)}%)`,
          subComment: `Reconstructed from ${verId} walk-forward benchmark (${trailNote})`,
          riskTier: 1,
          reinvestPct: 100.0,
          maxRiskDollars: 0.0,
          riskMultiplier: 1.0,
          tpPips: Number(p.tpPips ?? 30.0),
          slPips: Number(p.slPips ?? 20.0),
          useNearestTp: 0,
          useTrailing: hasStepTrail ? 1 : 0,
          trailStartPips: 25.0,
          trailDistPips: 10.0,
          trailStepPips: 10.0,
          trailExtendTp: hasRunnerTp ? 1 : 0,
          useReEntry: hasStepTrail ? 1 : 0,
          reEntryWindowBars: 90,
          maxAccountSlots: 12,
          maxDailyLossPct: Number(p.maxDailyLossPct ?? 4.5),
        }, sym, 'MT5', ''),
      });
    }
    return items;
  }

  // v7.0 and v6.0: 20% Profit-Vault, 30p TP / 20p SL, no BE, no trailing, no nearest-TP
  const v8Map = legacy.v8 || {};
  const isV7 = verId === 'v7.0';
  const slotsCap = isV7 ? 16 : 10;
  const items = [];
  const euRef = v8Map.EURUSD || {};

  items.push({
    name: `ApexMTF_${verId}_All14Pairs_ProfitVault20.set`,
    category: 'master',
    label: `${verId} All 14 Pairs Master (20% Profit-Vault • ${slotsCap} Slots • 30p TP / 20p SL)`,
    content: buildPresetContent({
      ...euRef,
      versionLabel: verId,
      headerComment: `Apex MTF Scalper ${verId} — All 14 Pairs Master (20% Profit-Vault • ${slotsCap} Slots • 30p TP / 20p SL)`,
      subComment: `Historical ${verId} archive preset (Fixed 30p TP / 20p SL, no BE, no step-trail, no Nearest-TP)`,
      autoSymbolPreset: true,
      usePresetTpSl: false,
      usePresetRisk: false,
      portfolioAll14Pairs: true,
      presetTargetSymbol: '',
      riskTier: 4,
      reinvestPct: 20.0,
      maxRiskDollars: 0.0,
      riskMultiplier: 1.0,
      riskPct: 1.00,
      tpPips: 30.0,
      slPips: 20.0,
      useNearestTp: 0,
      useBreakEven: 0,
      useTrailing: 0,
      trailExtendTp: 0,
      useReEntry: 0,
      maxAccountSlots: slotsCap,
      maxPositions: isV7 ? 3 : 2,
      minEntrySpacingBars: isV7 ? 3 : 5,
      minSlotDistPips: isV7 ? 2.0 : 3.5,
      maxDailyLossPct: 4.0,
    }, 'EURUSD', 'MT5', ''),
  });

  for (const sym of CANON_SYMBOLS) {
    const baseP = v8Map[sym] || euRef;
    const suffix = sym === 'XAUUSD' ? '_010pip' : '';
    const entryMode = isV7 ? Number(baseP.entryMode ?? 3) : (Number(baseP.entryMode ?? 0) >= 5 ? 3 : Number(baseP.entryMode ?? 0));
    items.push({
      name: `ApexMTF_${sym}${suffix}.set`,
      category: 'symbol',
      label: `${sym} (${verId} • 20% Profit-Vault • 30p TP / 20p SL)`,
      content: buildPresetContent({
        ...baseP,
        entryMode,
        versionLabel: verId,
        headerComment: `Apex MTF Scalper ${verId} — ${sym} Historical Preset (20% Profit-Vault • 30p TP / 20p SL)`,
        subComment: `Historical ${verId} configuration (${slotsCap} account slots, fixed 30p TP / 20p SL, no trailing/Nearest-TP)`,
        riskTier: 4,
        reinvestPct: 20.0,
        maxRiskDollars: 0.0,
        riskMultiplier: 1.0,
        riskPct: 1.00,
        tpPips: 30.0,
        slPips: 20.0,
        useNearestTp: 0,
        useBreakEven: 0,
        useTrailing: 0,
        trailExtendTp: 0,
        useReEntry: 0,
        maxAccountSlots: slotsCap,
        maxPositions: isV7 ? 3 : 2,
        minEntrySpacingBars: isV7 ? 3 : 5,
        minSlotDistPips: isV7 ? 2.0 : 3.5,
        maxDailyLossPct: 4.0,
      }, sym, 'MT5', ''),
    });
  }
  return items;
}

function buildVersionsCatalog() {
  const rep = loadReportCached() || {};
  const histMap = new Map();
  for (const row of (rep.versionHistory || [])) {
    histMap.set(row.version, row);
  }
  const versions = VERSION_ORDER.map((id) => {
    const row = histMap.get(id) || {};
    const meta = VERSION_META[id] || { title: id, badge: 'ARCHIVE' };
    const rawFiles = buildVersionFiles(id, rep);
    return {
      id,
      title: meta.title,
      badge: meta.badge,
      sizing: row.sizing || '',
      slotsCap: row.slotsCap || 8,
      pairs5yIsOos: row.pairs5yIsOos || '14/14 · 14/14 · 9/14',
      trades: row.trades || 0,
      winRate: row.winRate || 0,
      profitFactor: row.profitFactor || 0,
      netPips: row.netPips || 0,
      finalBalance: row.finalBalance || 0,
      avgDailyProfitPct: row.avgDailyProfitPct || 0,
      maxDdPct: row.maxDdPct || 0,
      oos2025ReturnPct: row.oos2025ReturnPct ?? 0,
      oos2026ReturnPct: row.oos2026ReturnPct ?? 0,
      keyUpgrade: row.keyUpgrade || '',
      bundleUrl: `/api/bundle/${id}`,
      supportsTierZip: id === 'v11.1' || id === 'v11.0',
      files: rawFiles.map((f) => ({
        name: f.name,
        category: f.category,
        label: f.label,
        url: `/api/preset-version/${id}/${encodeURIComponent(f.name)}`,
      })),
    };
  });

  return {
    defaultVersion: 'v11.1',
    masterBundleUrl: '/api/bundle/all',
    accountsBundleUrl: '/api/bundle/accounts',
    tiers: Object.values(TIER_CONFIGS),
    versions,
  };
}

function buildInstallReadme(scopeTitle, folderSummary) {
  const lines = [
    '========================================================================',
    `  APEX MTF SCALPER v11.10 — READY-TO-EXTRACT METATRADER PACKAGE`,
    `  Bundle: ${scopeTitle}`,
    '========================================================================',
    '',
    '1. QUICK EXTRACT INTO METATRADER 5 OR METATRADER 4',
    '   - Open MetaTrader 5 (or MetaTrader 4) -> File -> Open Data Folder.',
    '   - Copy the MQL5/ folder from this ZIP directly into your MT5 Data Folder',
    '     (or copy the MQL4/ folder directly into your MT4 Data Folder).',
    '   - Open MetaEditor (F4), compile ApexMTF_Scalper.mq5 / .mq4 (F7), and verify 0 errors.',
    '',
    '2. INCLUDED FOLDERS IN THIS ARCHIVE',
    '   - MQL5/Experts/ApexMTF_Scalper.mq5   (v11.10 Production MT5 Multi-Symbol & Per-Chart EA)',
    '   - MQL4/Experts/ApexMTF_Scalper.mq4   (v11.10 Production MT4 Synthetic-M3 EA)',
    ...folderSummary.map((s) => `   - ${s}`),
    '',
    '3. CHOOSING YOUR RISK EDITION (71 MATCHED INPUTS)',
    '   - Low-DD Optimum Vault (Tier 6 • 35% Reinvest • 1.00x Risk):',
    '     +3.179%/day avg daily profit ($10k -> $422.7k), 19.77% MaxDD, OOS 2025 +47.7% / 2026 +28.1%.',
    '   - v8-Turbo Compound (Tier 7 • 100% Reinvest • 1.85x IS-Calibrated Risk • 10 Slots):',
    '     +3,408.44%/day avg daily profit ($10k -> $442.43M), 72.76% MaxDD (< v8.0 77.76%),',
    '     OOS 2025 +166.52% & OOS 2026 +42.96% (beats v8.0 +2,588.72%/d and eliminates -7.48% OOS 2026).',
    '',
    '4. CENT & STANDARD ACCOUNT USAGE',
    '   - Always attach the EA to a PERIOD_M1 chart (enable Algo Trading / AutoTrading).',
    '   - On Cent accounts (10K/20K/35K/50K USC = $100-$500 USD), attach to a Cent symbol',
    '     such as EURUSDc or XAUUSDc. MT5 single-chart 14-pair mode auto-resolves all 14 Cent symbols.',
    '   - Always run Gold (XAUUSD) with InpGoldPipMode = GOLD_PIP_010 ($0.10/pip institutional scale).',
    '',
    'Disclaimer: Historical walk-forward backtests (2022-01-01 to 2026-12-26) are for quantitative',
    'research only and do not guarantee future performance. Validate on a demo account before live use.',
    '',
  ];
  return lines.join('\r\n');
}

function buildBundleArchive(scope) {
  const rep = loadReportCached() || {};
  const entries = [];
  if (fs.existsSync(MQ5_PATH)) {
    entries.push({ path: 'MQL5/Experts/ApexMTF_Scalper.mq5', data: fs.readFileSync(MQ5_PATH) });
  }
  if (fs.existsSync(MQ4_PATH)) {
    entries.push({ path: 'MQL4/Experts/ApexMTF_Scalper.mq4', data: fs.readFileSync(MQ4_PATH) });
  }

  const addPresetFolder = (folderName, files) => {
    for (const f of files) {
      const buf = Buffer.from(f.content, 'utf8');
      entries.push({ path: `MQL5/Presets/${folderName}/${f.name}`, data: buf });
      entries.push({ path: `MQL4/Presets/${folderName}/${f.name}`, data: buf });
    }
  };

  const VERSION_FOLDER_MAP = {
    'v11.1': 'v11.1_v8Turbo',
    'v11.0': 'v11.0_OptimumVault',
  };
  const folderForVer = (v) => VERSION_FOLDER_MAP[v] || v;

  if (scope === 'all') {
    const summary = [];
    for (const verId of VERSION_ORDER) {
      const vFiles = buildVersionFiles(verId, rep);
      const folderName = folderForVer(verId);
      addPresetFolder(folderName, vFiles);
      summary.push(`MQL5/Presets/${folderName}/ & MQL4/Presets/${folderName}/ (${vFiles.length} .set files)`);
    }
    const acctFiles = buildAccountsPackFiles(rep);
    addPresetFolder('10K_to_50K_Accounts', acctFiles);
    summary.push(`MQL5/Presets/10K_to_50K_Accounts/ & MQL4/Presets/10K_to_50K_Accounts/ (${acctFiles.length} Low-DD & v8-Turbo account .set files)`);
    entries.push({
      path: 'README_INSTALL.txt',
      data: buildInstallReadme('Complete All-Versions Master Suite (v11.1 down to v6.0 + 10K-50K Accounts)', summary),
    });
    return { filename: 'ApexMTF_Complete_AllVersions_Suite.zip', zip: createZipBuffer(entries) };
  }

  if (scope === 'accounts') {
    const acctFiles = buildAccountsPackFiles(rep);
    addPresetFolder('10K_to_50K_Accounts', acctFiles);
    entries.push({
      path: 'README_INSTALL.txt',
      data: buildInstallReadme('v11.1 10K to 50K Cent & Standard Accounts Pack (Low-DD Vault + v8-Turbo Editions)', [
        `MQL5/Presets/10K_to_50K_Accounts/ & MQL4/Presets/10K_to_50K_Accounts/ (${acctFiles.length} ready .set files)`,
      ]),
    });
    return { filename: 'ApexMTF_v11_10K_to_50K_Accounts_Pack.zip', zip: createZipBuffer(entries) };
  }

  const normVer = VERSION_ORDER.includes(scope)
    ? scope
    : (VERSION_ORDER.includes(`v${scope}`) ? `v${scope}` : null);
  if (normVer) {
    const vFiles = buildVersionFiles(normVer, rep);
    const folderName = folderForVer(normVer);
    addPresetFolder(folderName, vFiles);
    const meta = VERSION_META[normVer] || { title: normVer };
    entries.push({
      path: 'README_INSTALL.txt',
      data: buildInstallReadme(`${meta.title} Complete Folder`, [
        `MQL5/Presets/${folderName}/ & MQL4/Presets/${folderName}/ (${vFiles.length} .set files)`,
      ]),
    });
    return { filename: `ApexMTF_${normVer}_Complete_Folder.zip`, zip: createZipBuffer(entries) };
  }

  if (scope.startsWith('tier-')) {
    const tierKey = scope.slice('tier-'.length);
    const tierObj = TIER_CONFIGS[tierKey];
    if (!tierObj) return null;
    const baseV11 = buildVersionFiles('v11.1', rep);
    const patchedFiles = [];
    for (const f of baseV11) {
      if (f.category === 'symbol' || f.name === 'ApexMTF_Tier0_All14Pairs_Portfolio_MT5.set') {
        const dlName = `${f.name.slice(0, -4)}_${tierObj.fileTag}.set`;
        patchedFiles.push({
          name: dlName,
          content: applyTierToSetText(f.content, tierObj),
        });
      }
    }
    const folderName = `v11.1_${tierObj.fileTag}`;
    addPresetFolder(folderName, patchedFiles);
    entries.push({
      path: 'README_INSTALL.txt',
      data: buildInstallReadme(`v11.1 All 15 Symbols + Portfolio Master — ${tierObj.label}`, [
        `MQL5/Presets/${folderName}/ & MQL4/Presets/${folderName}/ (${patchedFiles.length} tier-configured .set files)`,
      ]),
    });
    return { filename: `ApexMTF_v11_All15Symbols_${tierObj.fileTag}.zip`, zip: createZipBuffer(entries) };
  }

  return null;
}

let btBusy = false;

const server = http.createServer(async (req, res) => {
  try {
    const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = reqUrl.pathname;

    if (req.method === 'GET' && pathname === '/api/health') {
      sendJson(req, res, 200, { ok: true, memMB: Number((process.memoryUsage().rss / 1048576).toFixed(1)) });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/manifest') {
      sendJson(req, res, 200, getManifest());
      return;
    }

    if (req.method === 'GET' && pathname === '/api/report') {
      if (!fs.existsSync(REPORT_PATH)) {
        sendJson(req, res, 503, { error: 'Benchmark report not generated yet' });
        return;
      }
      const raw = fs.readFileSync(REPORT_PATH);
      const acceptEnc = req.headers['accept-encoding'] || '';
      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-cache');
      if (acceptEnc.includes('gzip')) {
        const gz = zlib.gzipSync(raw);
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Content-Length', gz.byteLength);
        res.end(gz);
        return;
      }
      res.setHeader('Content-Length', raw.byteLength);
      res.end(raw);
      return;
    }

    if (req.method === 'POST' && pathname === '/api/backtest') {
      if (btBusy) {
        sendJson(req, res, 429, { error: 'Backtest engine is busy with another simulation. Please retry in a moment.' });
        return;
      }
      const body = await readJsonBody(req);
      const symbol = String(body.symbol || 'EURUSD').toUpperCase();
      let mergedBody = body;
      if (body.entryMode === undefined && fs.existsSync(REPORT_PATH)) {
        try {
          const rep = loadReportCached();
          const symInfo = rep && rep.symbols ? rep.symbols[symbol] : null;
          if (symInfo && symInfo.preset) {
            mergedBody = {
              ...symInfo.preset,
              spreadPips: symInfo.defaultSpreadPips,
              slippagePips: symInfo.slippagePips,
              startUtc: '2022-01-01',
              endUtc: '2026-12-26',
              ...body,
            };
          }
        } catch {
          mergedBody = body;
        }
      }
      btBusy = true;
      try {
        const result = runBacktest(symbol, mergedBody);
        sendJson(req, res, 200, result);
      } finally {
        btBusy = false;
      }
      return;
    }

    if (req.method === 'POST' && pathname === '/api/optimize') {
      if (btBusy) {
        sendJson(req, res, 429, { error: 'Engine is busy with another simulation. Please retry in a moment.' });
        return;
      }
      const body = await readJsonBody(req);
      const symbol = String(body.symbol || 'EURUSD').toUpperCase();
      let mergedBody = body;
      if (body.entryMode === undefined && fs.existsSync(REPORT_PATH)) {
        try {
          const rep = loadReportCached();
          const symInfo = rep && rep.symbols ? rep.symbols[symbol] : null;
          if (symInfo && symInfo.preset) {
            mergedBody = {
              ...symInfo.preset,
              spreadPips: symInfo.defaultSpreadPips,
              slippagePips: symInfo.slippagePips,
              ...body,
            };
          }
        } catch {
          mergedBody = body;
        }
      }
      btBusy = true;
      try {
        const result = optimizeSymbolIS(symbol, mergedBody);
        sendJson(req, res, 200, result);
      } finally {
        btBusy = false;
      }
      return;
    }

    if (req.method === 'POST' && pathname === '/api/portfolio-sim') {
      const body = await readJsonBody(req);
      const result = simulatePortfolioLive(body || {});
      sendJson(req, res, 200, result);
      return;
    }

    if (req.method === 'GET' && pathname === '/api/ea/mq5') {
      const dl = reqUrl.searchParams.get('download') === '1';
      sendTextFile(req, res, MQ5_PATH, dl ? 'ApexMTF_Scalper.mq5' : null);
      return;
    }

    if (req.method === 'GET' && pathname === '/api/ea/mq4') {
      const dl = reqUrl.searchParams.get('download') === '1';
      sendTextFile(req, res, MQ4_PATH, dl ? 'ApexMTF_Scalper.mq4' : null);
      return;
    }

    if (req.method === 'GET' && pathname === '/api/versions') {
      sendJson(req, res, 200, buildVersionsCatalog());
      return;
    }

    if (req.method === 'GET' && pathname.startsWith('/api/preset-version/')) {
      const rest = pathname.slice('/api/preset-version/'.length);
      const slashIdx = rest.indexOf('/');
      if (slashIdx <= 0) {
        sendJson(req, res, 400, { error: 'Expected /api/preset-version/:ver/:filename' });
        return;
      }
      const rawVer = decodeURIComponent(rest.slice(0, slashIdx));
      const verId = VERSION_ORDER.includes(rawVer)
        ? rawVer
        : (VERSION_ORDER.includes(`v${rawVer}`) ? `v${rawVer}` : '');
      const name = decodeURIComponent(rest.slice(slashIdx + 1));
      if (!verId) {
        sendJson(req, res, 404, { error: 'Unknown version' });
        return;
      }
      if (!/^[A-Za-z0-9_.-]+\.set$/.test(name) || name.includes('..')) {
        sendJson(req, res, 400, { error: 'Invalid preset filename' });
        return;
      }
      const rep = loadReportCached() || {};
      const vFiles = buildVersionFiles(verId, rep);
      let found = vFiles.find((f) => f.name === name);
      if (!found) {
        const stripped = name.replace(`ApexMTF_${verId}_`, 'ApexMTF_');
        found = vFiles.find((f) => f.name === stripped)
          || (stripped === 'ApexMTF_XAUUSD.set' ? vFiles.find((f) => f.name === 'ApexMTF_XAUUSD_010pip.set') : null);
      }
      if (!found && verId === 'v11.1') {
        found = buildExtraTurboAccountFiles().find((f) => f.name === name);
      }
      if (!found) {
        sendJson(req, res, 404, { error: 'Preset file not found for version' });
        return;
      }
      const tierParam = reqUrl.searchParams.get('tier') || '';
      const tierObj = TIER_CONFIGS[tierParam] || null;
      if (tierObj && (found.category === 'symbol' || found.name.includes('All14Pairs_Portfolio'))) {
        const patched = applyTierToSetText(found.content, tierObj);
        const dlName = `${found.name.slice(0, -4)}_${tierObj.fileTag}.set`;
        sendTextContent(req, res, patched, dlName);
        return;
      }
      sendTextContent(req, res, found.content, found.name);
      return;
    }

    if (req.method === 'GET' && pathname.startsWith('/api/bundle/')) {
      const scope = decodeURIComponent(pathname.slice('/api/bundle/'.length)).replace(/\/+$/, '');
      if (!scope || !/^[A-Za-z0-9_.-]+$/.test(scope)) {
        sendJson(req, res, 400, { error: 'Invalid bundle scope' });
        return;
      }
      const archive = buildBundleArchive(scope);
      if (!archive) {
        sendJson(req, res, 404, { error: `Unknown bundle scope: ${scope}` });
        return;
      }
      sendZip(res, archive.zip, archive.filename);
      return;
    }

    if (req.method === 'GET' && pathname === '/api/presets') {
      const files = fs.existsSync(PRESETS_DIR)
        ? fs.readdirSync(PRESETS_DIR).filter((f) => f.endsWith('.set')).sort()
        : [];
      const accountPresets = files.filter((f) => f.startsWith('ApexMTF_Account_'));
      const masterTiers = files.filter((f) => f.startsWith('ApexMTF_Tier'));
      const symbolPresets = files.filter((f) => !f.startsWith('ApexMTF_Tier') && !f.startsWith('ApexMTF_Account_'));
      sendJson(req, res, 200, { presets: files, accountPresets, masterTiers, symbolPresets, tiers: Object.values(TIER_CONFIGS) });
      return;
    }

    if (req.method === 'GET' && pathname.startsWith('/api/preset/')) {
      const name = decodeURIComponent(pathname.slice('/api/preset/'.length));
      if (!/^[A-Za-z0-9_.-]+\.set$/.test(name) || name.includes('..')) {
        sendJson(req, res, 400, { error: 'Invalid preset filename' });
        return;
      }
      const filePath = path.join(PRESETS_DIR, name);
      if (!fs.existsSync(filePath)) {
        const extraTurbo = buildExtraTurboAccountFiles().find((f) => f.name === name);
        if (extraTurbo) {
          sendTextContent(req, res, extraTurbo.content, extraTurbo.name);
          return;
        }
        sendJson(req, res, 404, { error: 'File not found' });
        return;
      }
      const tierParam = reqUrl.searchParams.get('tier') || '';
      const tierObj = TIER_CONFIGS[tierParam] || null;
      if (tierObj && (!name.startsWith('ApexMTF_Tier') || name.startsWith('ApexMTF_Tier0_'))) {
        const raw = fs.readFileSync(filePath, 'utf8');
        const patched = applyTierToSetText(raw, tierObj);
        const dlName = `${name.slice(0, -4)}_${tierObj.fileTag}.set`;
        sendTextContent(req, res, patched, dlName);
        return;
      }
      sendTextFile(req, res, filePath, name);
      return;
    }

    if (req.method === 'POST' && pathname === '/api/preset/custom') {
      const body = await readJsonBody(req);
      const sym = String(body.symbol || 'EURUSD').toUpperCase().replace(/[^A-Z0-9]/g, '');
      const platform = body.platform === 'MT4' ? 'MT4' : 'MT5';
      const tierKey = String(body.tier || '');
      const tierObj = TIER_CONFIGS[tierKey] || null;
      const setText = buildPresetContent(body.params || body, sym, platform, tierKey);
      const fileName = `ApexMTF_${sym}_${platform}${tierObj ? `_${tierObj.fileTag}` : '_custom'}.set`;
      sendTextContent(req, res, setText, fileName);
      return;
    }

    // Static assets under public/
    if (req.method === 'GET' || req.method === 'HEAD') {
      const relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      const safePath = path.resolve(PUBLIC_DIR, relPath);
      if (!safePath.startsWith(PUBLIC_DIR + path.sep) && safePath !== path.join(PUBLIC_DIR, 'index.html')) {
        res.statusCode = 403;
        res.end('Forbidden');
        return;
      }
      if (fs.existsSync(safePath) && fs.statSync(safePath).isFile()) {
        const ext = path.extname(safePath).toLowerCase();
        const content = fs.readFileSync(safePath);
        res.statusCode = 200;
        res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', ext === '.html' ? 'no-cache' : 'public, max-age=3600');
        const acceptEnc = req.headers['accept-encoding'] || '';
        if (req.method === 'HEAD') {
          res.setHeader('Content-Length', content.byteLength);
          res.end();
          return;
        }
        if (content.byteLength > 2048 && acceptEnc.includes('gzip') && /\.(html|css|js|svg|json)$/.test(ext)) {
          const gz = zlib.gzipSync(content);
          res.setHeader('Content-Encoding', 'gzip');
          res.setHeader('Content-Length', gz.byteLength);
          res.end(gz);
          return;
        }
        res.setHeader('Content-Length', content.byteLength);
        res.end(content);
        return;
      }
    }

    sendJson(req, res, 404, { error: 'Not found' });
  } catch (err) {
    console.error('Request error:', err && err.message ? err.message : err);
    sendJson(req, res, 400, { error: err && err.message ? err.message : 'Request failed' });
  }
});

const port = Number(process.env.PORT) || 8080;
const host = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';
server.listen(port, host, () => {
  console.log(`Apex MTF Scalper listening on http://localhost:${port}`);
});
