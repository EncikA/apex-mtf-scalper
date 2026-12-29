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
  optimum: { id: 6, key: 'optimum', label: 'Optimum Vault (35% • 1-10%/d Low-DD)', fileTag: 'OptVault35', reinvestPct: 35.0, maxRiskDollars: 0.0 },
  full100: { id: 1, key: 'full100', label: 'Full Compound (100%)', fileTag: 'Full100', reinvestPct: 100.0, maxRiskDollars: 0.0 },
  ecn100Lot: { id: 2, key: 'ecn100Lot', label: 'ECN 100-Lot Cap ($20k/tr)', fileTag: 'ECN100Lot', reinvestPct: 100.0, maxRiskDollars: 20000.0 },
  half50: { id: 3, key: 'half50', label: 'Half-Kelly (50%)', fileTag: 'Half50', reinvestPct: 50.0, maxRiskDollars: 0.0 },
  vault20: { id: 4, key: 'vault20', label: 'Profit-Vault (20%)', fileTag: 'Vault20', reinvestPct: 20.0, maxRiskDollars: 0.0 },
  fixed0: { id: 5, key: 'fixed0', label: 'Fixed-Base (0%)', fileTag: 'Fixed0', reinvestPct: 0.0, maxRiskDollars: 0.0 },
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
};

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
    InpProfitReinvestPct: Number(tierObj.reinvestPct).toFixed(1),
    InpMaxRiskDollars: Number(tierObj.maxRiskDollars).toFixed(1),
  };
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
  const effTierId = tierObj ? tierObj.id : Math.round(Number(p.riskTier ?? 0));
  const effReinv = tierObj ? tierObj.reinvestPct : Number(p.reinvestPct ?? 35.0);
  const effMaxRiskUsd = tierObj ? tierObj.maxRiskDollars : Number(p.maxRiskDollars ?? 0.0);
  const tierSuffix = tierObj ? ` — Tier: ${tierObj.label}` : '';
  const lines = [
    `; Apex MTF Scalper v11.00 (${platform}) Preset — ${symbol}${tierSuffix}`,
    `; Generated by Apex MTF Scalper Backtest Lab`,
    `InpAutoSymbolPreset=false`,
    `InpUsePresetTpSl=false`,
    `InpUsePresetRisk=false`,
    `InpRiskTier=${effTierId}`,
    `InpGoldPipMode=${isGold001 ? 1 : 0}`,
    `InpTakeProfitPips=${Number(p.tpPips ?? 30.0).toFixed(1)}`,
    `InpStopLossPips=${Number(p.slPips ?? 20.0).toFixed(1)}`,
    `InpUseNearestTP=${Number(p.useNearestTp ?? 1) ? 'true' : 'false'}`,
    `InpNearestTPLookbackM3=${Math.round(Number(p.nearestTpLookbackM3 ?? 24))}`,
    `InpNearestTPBufferPips=${Number(p.nearestTpBufferPips ?? 1.0).toFixed(1)}`,
    `InpNearestTPMinRatio=${Number(p.nearestTpMinRatio ?? 0.68).toFixed(2)}`,
    `InpRiskPercent=${Number(p.riskPct ?? 0.80).toFixed(2)}`,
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
    `InpMaxDailyLossPct=${Number(p.maxDailyLossPct ?? 4.0).toFixed(1)}`,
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
    `InpPresetTargetSymbol=${symbol}`,
    `InpPortfolioAll14Pairs=false`,
    `InpBrokerExecutionSelfTest=false`,
  ];
  return lines.join('\r\n') + '\r\n';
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
          const rep = JSON.parse(fs.readFileSync(REPORT_PATH, 'utf8'));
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
          const rep = JSON.parse(fs.readFileSync(REPORT_PATH, 'utf8'));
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
      if (!/^[A-Za-z0-9_.-]+\.set$/.test(name)) {
        sendJson(req, res, 400, { error: 'Invalid preset filename' });
        return;
      }
      const filePath = path.join(PRESETS_DIR, name);
      if (!fs.existsSync(filePath)) {
        sendJson(req, res, 404, { error: 'File not found' });
        return;
      }
      const tierParam = reqUrl.searchParams.get('tier') || '';
      const tierObj = TIER_CONFIGS[tierParam] || null;
      if (tierObj && (!name.startsWith('ApexMTF_Tier') || name.startsWith('ApexMTF_Tier0_'))) {
        const raw = fs.readFileSync(filePath, 'utf8');
        const patched = applyTierToSetText(raw, tierObj);
        const dlName = `${name.slice(0, -4)}_${tierObj.fileTag}.set`;
        res.statusCode = 200;
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${dlName}"`);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'no-store');
        res.end(patched);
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
      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.end(setText);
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
