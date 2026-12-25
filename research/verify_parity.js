'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { runBacktest } = require('../engine');

const report = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'benchmark_report.json'), 'utf8'));

let allOk = true;
for (const [sym, info] of Object.entries(report.symbols)) {
  const res = runBacktest(sym, {
    ...info.preset,
    spreadPips: info.defaultSpreadPips,
    slippagePips: info.slippagePips,
    startUtc: '2022-01-01',
    endUtc: '2025-12-31',
    strategyType: 0,
  });

  const c = info.full;
  const n = res.metrics;
  const matchTrades = c.trades === n.trades;
  const matchWins = c.wins === n.wins;
  const matchPips = Math.abs(c.netPips - n.netPips) <= 0.2;
  const matchBal = Math.abs(c.finalBalance - n.finalBalance) <= 0.10;
  const ok = matchTrades && matchWins && matchPips && matchBal;
  if (!ok) allOk = false;

  console.log(
    `[${ok ? 'PASS' : 'DIFF'}] ${sym} (${res.latencyMs}ms): ` +
    `C=${c.trades}t/${c.wins}w/${c.netPips}p/PF=${c.profitFactor}/$${c.finalBalance} vs ` +
    `JS=${n.trades}t/${n.wins}w/${n.netPips}p/PF=${n.profitFactor}/$${n.finalBalance}`
  );
}

if (!allOk) {
  console.error('Parity mismatch detected!');
  process.exit(1);
}
console.log('ALL SYMBOLS EXACT PARITY VERIFIED.');
