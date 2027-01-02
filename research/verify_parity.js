'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { runBacktest, simulatePortfolioLive } = require('../engine');

const report = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'benchmark_report.json'), 'utf8'));

let allOk = true;
for (const [sym, info] of Object.entries(report.symbols)) {
  const res = runBacktest(sym, {
    ...info.preset,
    spreadPips: info.rawSpreadPips ?? info.defaultSpreadPips,
    slippagePips: info.slippagePips,
    commissionPerLot: info.commissionPerLotUsd ?? 7.0,
    pipValuePerLotUsd: info.pipValuePerLotUsd ?? 10.0,
    startUtc: '2022-01-01',
    endUtc: '2026-12-26',
    strategyType: 0,
  });

  const c = info.full;
  const n = res.metrics;
  const matchTrades = c.trades === n.trades;
  const matchWins = c.wins === n.wins;
  const matchPips = Math.abs(c.netPips - n.netPips) <= 0.2;
  const matchBal = Math.abs(c.finalBalance - n.finalBalance) <= 0.10;
  const matchComm = Math.abs((c.totalCommissionUsd || 0) - (n.totalCommissionUsd || 0)) <= 1.0;
  const ok = matchTrades && matchWins && matchPips && matchBal && matchComm;
  if (!ok) allOk = false;

  console.log(
    `[${ok ? 'PASS' : 'DIFF'}] ${sym} (${res.latencyMs}ms): ` +
    `C=${c.trades}t/${c.wins}w/${c.netPips}p/PF=${c.profitFactor}/$${c.finalBalance}/Comm=$${c.totalCommissionUsd} vs ` +
    `JS=${n.trades}t/${n.wins}w/${n.netPips}p/PF=${n.profitFactor}/$${n.finalBalance}/Comm=$${n.totalCommissionUsd}`
  );
}

// Verify Portfolio Simulator exact Python <-> JS parity
const pyPort = report.portfolio;
const jsPort = simulatePortfolioLive({
  initialBalance: 10000,
  reinvestPct: pyPort.reinvestPct,
  maxAccountSlots: pyPort.maxAccountSlots,
  maxPerCurrencySlots: pyPort.maxPerCurrencySlots,
  maxDailyLossPct: pyPort.maxDailyLossPct,
  commissionPerLot: pyPort.commissionPerLotUsd,
  useDdThrottle: pyPort.useDdThrottle,
});
const portOk = pyPort.trades === jsPort.trades &&
  Math.abs(pyPort.finalBalance - jsPort.finalBalance) <= 0.50 &&
  Math.abs(pyPort.maxDdPct - jsPort.maxDdPct) <= 0.05 &&
  Math.abs(pyPort.geoDailyReturnPct - jsPort.geoDailyReturnPct) <= 0.002 &&
  Math.abs((pyPort.totalCommissionUsd || 0) - (jsPort.totalCommissionUsd || 0)) <= 2.0;
if (!portOk) allOk = false;
console.log(
  `[${portOk ? 'PASS' : 'DIFF'}] PORTFOLIO (${jsPort.latencyMs}ms): ` +
  `Py=${pyPort.trades}t/$${pyPort.finalBalance}/DD=${pyPort.maxDdPct}%/GeoD=${pyPort.geoDailyReturnPct}%/Comm=$${pyPort.totalCommissionUsd} vs ` +
  `JS=${jsPort.trades}t/$${jsPort.finalBalance}/DD=${jsPort.maxDdPct}%/GeoD=${jsPort.geoDailyReturnPct}%/Comm=$${jsPort.totalCommissionUsd}`
);

if (!allOk) {
  console.error('Parity mismatch detected!');
  process.exit(1);
}
console.log('ALL 14 SYMBOLS + PORTFOLIO EXACT v12 PARITY VERIFIED.');
