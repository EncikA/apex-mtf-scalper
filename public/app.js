'use strict';

const state = {
  report: null,
  manifest: null,
  selectedSym: 'EURUSD',
  chartMode: 'pips',
  codeTab: 'mq5',
  codeCache: {},
  lastLabResult: null,
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

function announce(msg) {
  const el = $('#sr-status');
  if (!el) return;
  el.textContent = '';
  requestAnimationFrame(() => { el.textContent = msg; });
}

function fmtSigned(num, suffix = '', digits = 1) {
  const v = Number(num) || 0;
  const sign = v > 0 ? '+' : '';
  return `${sign}${v.toFixed(digits)}${suffix}`;
}

function fmtMoney(num) {
  const v = Number(num) || 0;
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(v);
}

function fmtCompactMoney(num) {
  const v = Number(num) || 0;
  const abs = Math.abs(v);
  const sign = v < 0 ? '-' : '';
  if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(2)}M`;
  if (abs >= 1e4) return `${sign}$${(abs / 1e3).toFixed(0)}K`;
  return fmtMoney(v);
}

function fmtPctLarge(num, digits = 1) {
  const v = Number(num) || 0;
  const sign = v > 0 ? '+' : '';
  if (Math.abs(v) >= 1000) {
    return `${sign}${new Intl.NumberFormat('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v)}%`;
  }
  return `${sign}${v.toFixed(digits)}%`;
}

function cssVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

function getEffectiveDark() {
  const dt = document.documentElement.dataset.theme;
  if (dt === 'dark') return true;
  if (dt === 'light') return false;
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
}

// ---------- Theme Toggle (Modern Web Guidance color-scheme) ----------
function initTheme() {
  const btn = $('#theme-toggle');
  const modes = ['auto', 'dark', 'light'];
  let idx = 0;
  function apply() {
    const mode = modes[idx];
    if (mode === 'auto') {
      delete document.documentElement.dataset.theme;
      btn.textContent = 'Theme: Auto';
      btn.setAttribute('aria-pressed', 'false');
    } else {
      document.documentElement.dataset.theme = mode;
      btn.textContent = `Theme: ${mode === 'dark' ? 'Dark' : 'Light'}`;
      btn.setAttribute('aria-pressed', mode === 'dark' ? 'true' : 'false');
    }
    redrawAllCharts();
  }
  btn.addEventListener('click', () => {
    idx = (idx + 1) % modes.length;
    apply();
  });
  if (window.matchMedia) {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      if (!document.documentElement.dataset.theme) redrawAllCharts();
    });
  }
}

// ---------- Accessible Tabs (focusgroup + hidden="until-found" + beforematch) ----------
function initTabs() {
  const tablist = $('.tablist');
  const tabs = $$('[role="tab"]');
  const panels = $$('[role="tabpanel"]');

  function selectTab(tab, focusTab = false) {
    for (const t of tabs) {
      const sel = t === tab;
      t.setAttribute('aria-selected', String(sel));
      t.toggleAttribute('focusgroupstart', sel);
      if (!('focusGroup' in HTMLElement.prototype)) {
        t.tabIndex = sel ? 0 : -1;
      }
    }
    for (const p of panels) {
      const match = p.getAttribute('aria-labelledby') === tab.id;
      if (match) {
        p.hidden = false;
        p.tabIndex = 0;
      } else {
        p.hidden = 'until-found';
        p.removeAttribute('tabindex');
      }
    }
    tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (focusTab) tab.focus();
    if (tab.id === 'tab-ea') loadEaCode(state.codeTab);
    requestAnimationFrame(redrawAllCharts);
  }

  for (const t of tabs) {
    t.addEventListener('click', () => selectTab(t));
  }

  for (const p of panels) {
    p.addEventListener('beforematch', () => {
      const owner = document.getElementById(p.getAttribute('aria-labelledby'));
      if (owner) selectTab(owner);
    });
  }

  // Keyboard arrow fallback for browsers without native focusgroup
  if (!('focusGroup' in HTMLElement.prototype) && tablist) {
    tablist.addEventListener('keydown', (e) => {
      const curIdx = tabs.indexOf(document.activeElement);
      if (curIdx < 0) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        selectTab(tabs[(curIdx + 1) % tabs.length], true);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        selectTab(tabs[(curIdx - 1 + tabs.length) % tabs.length], true);
      } else if (e.key === 'Home') {
        e.preventDefault();
        selectTab(tabs[0], true);
      } else if (e.key === 'End') {
        e.preventDefault();
        selectTab(tabs[tabs.length - 1], true);
      }
    });
  }
}

// ---------- Accessible Sortable Tables (Invoker commands + moveBefore fallback) ----------
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

function initSortableTable(tableId) {
  const table = document.getElementById(tableId);
  if (!table) return;
  const tbody = table.tBodies[0];

  function sortBy(button) {
    const th = button.closest('th');
    const colIdx = th.cellIndex;
    const type = th.dataset.type || 'text';
    const dir = th.getAttribute('aria-sort') === 'ascending' ? 'descending' : 'ascending';
    for (const h of table.tHead.rows[0].cells) h.removeAttribute('aria-sort');
    th.setAttribute('aria-sort', dir);

    const factor = dir === 'ascending' ? 1 : -1;
    const rows = Array.from(tbody.rows);
    rows.sort((a, b) => {
      const av = a.cells[colIdx]?.dataset.value ?? a.cells[colIdx]?.textContent.trim() ?? '';
      const bv = b.cells[colIdx]?.dataset.value ?? b.cells[colIdx]?.textContent.trim() ?? '';
      if (type === 'number') return factor * (Number(av) - Number(bv));
      return factor * collator.compare(String(av), String(bv));
    });
    for (const r of rows) {
      if (typeof tbody.moveBefore === 'function') tbody.moveBefore(r, null);
      else tbody.appendChild(r);
    }
    announce(`Sorted ${tableId} by ${button.textContent.trim()}, ${dir}, ${rows.length} rows`);
  }

  table.addEventListener('command', (ev) => {
    if (ev.command === '--sort' && ev.source) sortBy(ev.source);
  });

  if (!('commandForElement' in HTMLButtonElement.prototype)) {
    for (const btn of table.tHead.querySelectorAll('button[command="--sort"]')) {
      btn.addEventListener('click', () => sortBy(btn));
    }
  }
}

// ---------- Canvas HiDPI Chart Engine ----------
function prepareCanvas(canvas) {
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w: rect.width, h: rect.height };
}

function drawLineChart(canvas, seriesList, yUnit = '', oosStartSec = 1735689600) {
  const prep = prepareCanvas(canvas);
  if (!prep) return;
  const { ctx, w, h } = prep;
  const dark = getEffectiveDark();
  const gridCol = dark ? 'rgba(148,163,184,0.16)' : 'rgba(71,85,105,0.14)';
  const axisText = dark ? '#94a3b8' : '#475569';
  const oosBg = dark ? 'rgba(88,166,255,0.08)' : 'rgba(15,82,186,0.06)';
  const oosLine = dark ? 'rgba(88,166,255,0.55)' : 'rgba(15,82,186,0.45)';

  ctx.clearRect(0, 0, w, h);
  const pad = { l: 58, r: 16, t: 18, b: 28 };
  const pw = w - pad.l - pad.r;
  const ph = h - pad.t - pad.b;

  let minT = Infinity, maxT = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const s of seriesList) {
    for (const pt of s.points) {
      if (pt.t < minT) minT = pt.t;
      if (pt.t > maxT) maxT = pt.t;
      if (pt.y < minY) minY = pt.y;
      if (pt.y > maxY) maxY = pt.y;
    }
  }
  if (!Number.isFinite(minT) || minT >= maxT) {
    ctx.fillStyle = axisText;
    ctx.font = '13px system-ui';
    ctx.fillText('No trade data in selected range.', pad.l, h / 2);
    return;
  }
  if (minY === maxY) { minY -= 10; maxY += 10; }
  const yPad = (maxY - minY) * 0.08;
  minY -= yPad;
  maxY += yPad;

  const xOf = (t) => pad.l + ((t - minT) / (maxT - minT)) * pw;
  const yOf = (y) => pad.t + (1 - (y - minY) / (maxY - minY)) * ph;

  // Out-of-Sample 2025 shaded region
  if (oosStartSec > minT && oosStartSec < maxT) {
    const ox = xOf(oosStartSec);
    ctx.fillStyle = oosBg;
    ctx.fillRect(ox, pad.t, pad.l + pw - ox, ph);
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = oosLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(ox, pad.t);
    ctx.lineTo(ox, pad.t + ph);
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = oosLine;
    ctx.font = '600 10px ui-monospace, monospace';
    ctx.fillText('OOS 2025–26', Math.min(ox + 6, w - 76), pad.t + 12);
  }

  // Horizontal grid + Y labels
  ctx.font = '11px ui-monospace, monospace';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  const yTicks = 5;
  for (let i = 0; i <= yTicks; i++) {
    const val = minY + ((maxY - minY) * i) / yTicks;
    const py = yOf(val);
    ctx.strokeStyle = gridCol;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad.l, py);
    ctx.lineTo(pad.l + pw, py);
    ctx.stroke();
    ctx.fillStyle = axisText;
    const label = yUnit === '$' ? fmtCompactMoney(val) : `${val.toFixed(yUnit === '%' ? 1 : 0)}${yUnit}`;
    ctx.fillText(label, pad.l - 8, py);
  }

  // Zero reference line
  if (minY < 0 && maxY > 0) {
    const zy = yOf(0);
    ctx.strokeStyle = dark ? 'rgba(226,232,240,0.35)' : 'rgba(15,23,42,0.28)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad.l, zy);
    ctx.lineTo(pad.l + pw, zy);
    ctx.stroke();
  }

  // X labels (years)
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = axisText;
  for (const yr of [2022, 2023, 2024, 2025, 2026, 2027]) {
    const ts = Date.UTC(yr, 0, 1) / 1000;
    if (ts >= minT && ts <= maxT) {
      const px = xOf(ts);
      ctx.fillText(String(yr), px, pad.t + ph + 8);
    }
  }

  // Draw series lines
  for (const s of seriesList) {
    if (s.points.length < 2) continue;
    ctx.save();
    ctx.strokeStyle = s.color;
    ctx.lineWidth = s.width || 2;
    if (s.dash) ctx.setLineDash(s.dash);
    ctx.beginPath();
    s.points.forEach((pt, idx) => {
      const px = xOf(pt.t);
      const py = yOf(pt.y);
      if (idx === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
    ctx.restore();
  }
}

function drawHourlyBarChart(canvas, hourly) {
  const prep = prepareCanvas(canvas);
  if (!prep || !hourly) return;
  const { ctx, w, h } = prep;
  const dark = getEffectiveDark();
  const axisText = dark ? '#94a3b8' : '#475569';
  const posCol = dark ? '#34d399' : '#047857';
  const negCol = dark ? '#f87171' : '#b91c1c';
  const pad = { l: 48, r: 12, t: 16, b: 26 };
  const pw = w - pad.l - pad.r;
  const ph = h - pad.t - pad.b;

  let maxAbs = 20;
  for (const hr of hourly) {
    if (Math.abs(hr.netPips) > maxAbs) maxAbs = Math.abs(hr.netPips);
  }
  maxAbs *= 1.15;

  const zeroY = pad.t + ph / 2;
  ctx.clearRect(0, 0, w, h);

  ctx.strokeStyle = dark ? 'rgba(148,163,184,0.3)' : 'rgba(71,85,105,0.28)';
  ctx.beginPath();
  ctx.moveTo(pad.l, zeroY);
  ctx.lineTo(pad.l + pw, zeroY);
  ctx.stroke();

  ctx.fillStyle = axisText;
  ctx.font = '10px ui-monospace, monospace';
  ctx.textAlign = 'right';
  ctx.fillText(`+${maxAbs.toFixed(0)}p`, pad.l - 6, pad.t + 8);
  ctx.fillText('0', pad.l - 6, zeroY + 3);
  ctx.fillText(`-${maxAbs.toFixed(0)}p`, pad.l - 6, pad.t + ph - 2);

  const slotW = pw / 24;
  ctx.textAlign = 'center';
  for (const hr of hourly) {
    const x = pad.l + hr.hour * slotW + 3;
    const bw = Math.max(4, slotW - 6);
    const barH = (Math.abs(hr.netPips) / maxAbs) * (ph / 2 - 4);
    if (hr.trades > 0 && Math.abs(hr.netPips) > 0) {
      ctx.fillStyle = hr.netPips >= 0 ? posCol : negCol;
      ctx.fillRect(x, hr.netPips >= 0 ? zeroY - barH : zeroY, bw, Math.max(2, barH));
    }
    if (hr.hour % 2 === 0) {
      ctx.fillStyle = axisText;
      ctx.fillText(String(hr.hour).padStart(2, '0'), x + bw / 2, pad.t + ph + 14);
    }
  }
}

// ---------- Render Overview ----------
function renderOverview() {
  const rep = state.report;
  if (!rep) return;

  const pf = rep.portfolio;
  const pfDailyEl = $('#pf-daily');
  if (pfDailyEl) {
    pfDailyEl.textContent = `${fmtPctLarge(pf.avgDailyProfitPct ?? 0, 1)}/d`;
    pfDailyEl.className = `kpi-value ${(pf.avgDailyProfitPct ?? 0) >= 1.0 ? 'text-pos' : 'text-neg'}`;
  }
  const pfDailyNoteEl = $('#pf-daily-note');
  if (pfDailyNoteEl) {
    pfDailyNoteEl.textContent = `Geo: ${fmtSigned(pf.geoDailyReturnPct ?? 0, '%', 2)}/d • Vault 20%: ${fmtPctLarge(pf.vault20DailyProfitPct ?? 0, 2)}/d • Base 0%: ${fmtPctLarge(pf.fixedBaseDailyProfitPct ?? 0, 2)}/d`;
  }
  const pfOosEl = $('#pf-oos');
  if (pfOosEl) {
    pfOosEl.textContent = fmtPctLarge(pf.oosReturnPct ?? 0, 1);
    pfOosEl.className = `kpi-value ${(pf.oosNetPips ?? 0) >= 0 ? 'text-pos' : 'text-neg'}`;
  }
  const pfOosNoteEl = $('#pf-oos-note');
  if (pfOosNoteEl) {
    const o25 = pf.oos2025 ? `25:${fmtSigned(pf.oos2025.netPips, 'p', 0)}` : '';
    const o26 = pf.oos2026 ? `26:${fmtSigned(pf.oos2026.netPips, 'p', 0)}` : '';
    const splitStr = o25 && o26 ? ` (${o25}, ${o26})` : '';
    pfOosNoteEl.textContent = `${fmtSigned(pf.oosNetPips ?? 0, 'p', 0)} / ${(pf.oosTrades ?? 0).toLocaleString()}t${splitStr}`;
  }
  $('#pf-trades').textContent = `${pf.trades.toLocaleString()} (${(pf.tradesPerDay ?? (pf.trades / (pf.tradingDays || 1298))).toFixed(2)}/d)`;
  const pfPipsEl = $('#pf-pips');
  pfPipsEl.textContent = `Net: ${fmtSigned(pf.netPips, 'p', 0)} (${pf.maxAccountSlots ?? 12} acct slots • Base DD ${Number(pf.fixedBaseMaxDdPct ?? pf.maxDdPct).toFixed(1)}%)`;
  pfPipsEl.className = `kpi-note ${pf.netPips >= 0 ? 'text-pos' : 'text-neg'}`;
  $('#pf-pf').textContent = pf.profitFactor.toFixed(2);
  $('#pf-wr').textContent = `${pf.winRate.toFixed(1)}%`;
  const pfRetEl = $('#pf-ret');
  pfRetEl.textContent = fmtPctLarge(pf.netReturnPct, 0);
  pfRetEl.className = `kpi-value ${pf.netReturnPct >= 0 ? 'text-pos' : 'text-neg'}`;
  $('#pf-eq').textContent = fmtCompactMoney(pf.finalBalance);
  $('#pf-dd').textContent = `${pf.maxDdPct.toFixed(2)}%`;

  // Compounding reality check & companion risk tiers
  const compNote = $('#compounding-note');
  if (compNote) {
    const o26Note = pf.oos2026 && pf.oos2026.returnPct < 0
      ? ` Note: OOS 2026 earned ${fmtSigned(pf.oos2026.netPips, 'p', 0)} net pips (${fmtSigned(pf.oos2026.returnPct, '%', 2)} compounded due to variance drag across risk weights).`
      : '';
    compNote.textContent =
      ` Full 100% Compounding grows $10,000 → ${fmtCompactMoney(pf.finalBalance)} (${fmtPctLarge(pf.netReturnPct, 0)}, avg ${fmtPctLarge(pf.avgDailyProfitPct ?? 0, 1)}/day vs initial $10k, MaxDD ${pf.maxDdPct.toFixed(2)}%). ` +
      `Mathematically, this comes from compounding ~${fmtSigned(pf.geoDailyReturnPct ?? 0, '%', 4)}/day geometrically across ${pf.tradingDays || 1298} weekdays — NOT +1,000% in a single day (11×/day is impossible with hard 30p TP / 20p SL). ` +
      `Realistic liquidity tiers on the exact same trades: ` +
      `ECN 100-Lot Cap ($20k max risk/tr) → ${fmtCompactMoney(pf.ecnCappedFinalBalance ?? 0)} (${fmtPctLarge(pf.ecnCappedDailyProfitPct ?? 0, 2)}/d, DD ${(pf.ecnCappedMaxDdPct ?? 0).toFixed(2)}%) | ` +
      `Profit-Vault 20% → ${fmtCompactMoney(pf.vault20FinalBalance ?? 0)} (${fmtPctLarge(pf.vault20DailyProfitPct ?? 0, 2)}/d, DD ${(pf.vault20MaxDdPct ?? 0).toFixed(2)}%) | ` +
      `Fixed-Base 0% → ${fmtPctLarge(pf.fixedBaseReturnPct ?? 0, 1)} (${fmtPctLarge(pf.fixedBaseDailyProfitPct ?? 0, 2)}/d, DD ${(pf.fixedBaseMaxDdPct ?? 0).toFixed(2)}%).` +
      o26Note;
  }

  // Instrument cards
  const MODE_NAMES = [
    'CalmSnap',
    'ImpulseBO',
    'Hybrid',
    'Snap+Range (24/5)',
    'AllWeather (24/5)',
    'WickSnap',
    'Wick+Range (24/5)',
    'TrendPulse (24/5)',
  ];
  const cardsWrap = $('#pair-cards');
  cardsWrap.innerHTML = '';
  for (const sym of Object.keys(rep.symbols)) {
    const info = rep.symbols[sym];
    if (!info) continue;
    const f = info.full;
    const is = info.inSample;
    const oos = info.outOfSample;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `pair-card${state.selectedSym === sym ? ' active' : ''}`;
    btn.setAttribute('aria-pressed', String(state.selectedSym === sym));
    btn.innerHTML = `
      <div class="pair-top">
        <span class="pair-sym">${sym}</span>
        <span class="pill ${f.netPips >= 0 ? 'pill-pos' : 'pill-neg'}">${f.netPips >= 0 ? '▲' : '▼'} PF ${f.profitFactor.toFixed(2)}</span>
      </div>
      <div class="pair-metrics">
        <div><span>Net Pips</span><strong class="${f.netPips >= 0 ? 'text-pos' : 'text-neg'}">${fmtSigned(f.netPips, 'p', 0)}</strong></div>
        <div><span>Trades</span><strong>${f.trades.toLocaleString()} (${(f.tradesPerDay ?? 0).toFixed(2)}/d)</strong></div>
        <div><span>Active</span><strong>${f.activeHours ?? 0}/24h</strong></div>
      </div>
      <div class="pair-split">
        <span class="${is.netPips >= 0 ? 'text-pos' : 'text-neg'}">IS: ${fmtSigned(is.netPips, 'p', 0)} (${is.trades}t)</span>
        <span class="${oos.netPips >= 0 ? 'text-pos' : 'text-neg'}">OOS 25–26: ${fmtSigned(oos.netPips, 'p', 0)} (${oos.trades}t)</span>
      </div>
    `;
    btn.addEventListener('click', () => {
      state.selectedSym = sym;
      renderOverview();
      renderArchAndLedger();
    });
    cardsWrap.appendChild(btn);
  }

  // Gold $0.10 vs $0.01 note
  const xau = rep.symbols.XAUUSD;
  if (xau && xau.altPipMode001) {
    const a = xau.altPipMode001;
    $('#gold-pip-note').textContent =
      ` On $0.10/pip (TP $3.00 / SL $2.00, adaptive ${xau.preset.maxAtrM3Bps || 0} bps ATR gate), XAUUSD achieved ${xau.full.trades} trades (${(xau.full.tradesPerDay ?? 0).toFixed(2)}/d, ${xau.full.activeHours ?? 0}/24h UTC, OOS 2025–26: ${xau.outOfSample.trades}t / ${fmtSigned(xau.outOfSample.netPips, 'p', 0)}), WR ${xau.full.winRate}%, PF ${xau.full.profitFactor}, Net ${fmtSigned(xau.full.netPips, 'p', 0)}. ` +
      `On $0.01/pip (TP $0.30 / SL $0.20), realistic ECN spread+slip ($${a.roundTripCostDollars.toFixed(2)}) consumes ${a.costToTpPct}% of TP and 90% of SL, yielding ${a.metrics.trades} trades (${fmtSigned(a.metrics.netPips, 'p', 0)}) under the Calm-ATR gate. Always run Gold with GOLD_PIP_010.`;
  }

  renderSelectedPairDetails(MODE_NAMES);
  renderMainChart();
}

function renderSelectedPairDetails(modeNames = ['CalmSnap', 'ImpulseBO', 'Hybrid', 'Snap+Range (24/5)', 'AllWeather (24/5)', 'WickSnap', 'Wick+Range (24/5)', 'TrendPulse (24/5)']) {
  const rep = state.report;
  if (!rep) return;
  const info = rep.symbols[state.selectedSym];
  if (!info) return;

  const p = info.preset;
  const mLabel = modeNames[p.entryMode] || 'MTF';
  const bpsTag = Number(p.maxAtrM3Bps) > 0 ? ` • Adaptive ${p.maxAtrM3Bps}bps` : '';
  const beTag = Number(p.useBreakEven) ? ` • BE ${p.beTriggerPips}/${p.beLockPips}p` : ' • BE Off';
  $('#selected-pair-subtitle').textContent =
    `${info.label} • ${info.barCount.toLocaleString()} M1 bars • ${p.maxPositions || 2} slots @ ${p.riskPct}% • Spread ${info.defaultSpreadPips}p + Slip ${info.slippagePips}p • ${mLabel}${bpsTag}${beTag} • ${info.full.activeHours ?? 0}/24h UTC`;
  const oosBadge = $('#oos-badge');
  oosBadge.textContent = `OOS 2025–26: ${info.outOfSample.netPips >= 0 ? 'PASS' : 'CAUTION'} (${fmtSigned(info.outOfSample.netPips, 'p', 0)})`;
  oosBadge.className = `pill ${info.outOfSample.netPips >= 0 ? 'pill-pos' : 'pill-warn'}`;

  const splitBox = $('#walkforward-split-box');
  const yrList = ['2022', '2023', '2024', '2025', '2026'];
  const yrRows = yrList.map((yr) => {
    const y = info.full.byYear[yr] || { trades: 0, winRate: 0, profitFactor: 0, netPips: 0 };
    const isOos = yr === '2025' || yr === '2026';
    return `<tr>
      <td><strong>${yr}</strong> ${isOos ? '<span class="pill pill-accent" style="padding:0.1rem 0.35rem;font-size:0.65rem;">OOS</span>' : ''}</td>
      <td class="mono">${y.trades}</td>
      <td class="mono">${y.winRate.toFixed(1)}%</td>
      <td class="mono">${y.profitFactor.toFixed(2)}</td>
      <td class="mono ${y.netPips >= 0 ? 'text-pos' : 'text-neg'}">${fmtSigned(y.netPips, 'p', 0)}</td>
    </tr>`;
  }).join('');
  splitBox.innerHTML = `
    <div class="table-scroll" tabindex="0">
      <table style="min-inline-size:320px;font-size:0.78rem;">
        <thead><tr><th>Year</th><th>Trades</th><th>WR</th><th>PF</th><th>Net</th></tr></thead>
        <tbody>${yrRows}</tbody>
      </table>
    </div>
  `;

  const mc = info.analytics.monteCarlo;
  $('#mc-summary-grid').innerHTML = `
    <div class="kpi" style="padding:0.6rem 0.75rem;"><div class="kpi-label">Median DD (p50)</div><div class="kpi-value" style="font-size:1.1rem;">${mc.ddP50}%</div></div>
    <div class="kpi" style="padding:0.6rem 0.75rem;"><div class="kpi-label">95% Tail DD</div><div class="kpi-value" style="font-size:1.1rem;">${mc.ddP95}%</div></div>
    <div class="kpi" style="padding:0.6rem 0.75rem;"><div class="kpi-label">99% Tail DD</div><div class="kpi-value" style="font-size:1.1rem;">${mc.ddP99}%</div></div>
    <div class="kpi" style="padding:0.6rem 0.75rem;"><div class="kpi-label">Prob. Profitable</div><div class="kpi-value text-pos" style="font-size:1.1rem;">${mc.probProfitable}%</div></div>
  `;

  // Baseline comparison table
  const bBody = $('#baseline-tbody');
  const rows = [
    { name: `★ Apex MTF Scalper v8 (${state.selectedSym})`, m: info.full, isApex: true },
    { name: info.baselines.ema_m1.name, m: info.baselines.ema_m1, isApex: false },
    { name: info.baselines.rsi_m1.name, m: info.baselines.rsi_m1, isApex: false },
    { name: info.baselines.m1_m15.name, m: info.baselines.m1_m15, isApex: false },
  ];
  bBody.innerHTML = rows.map((r) => `
    <tr style="${r.isApex ? 'background: var(--accent-soft); font-weight: 600;' : ''}">
      <td>${r.name}</td>
      <td class="mono" data-value="${r.m.trades}">${r.m.trades.toLocaleString()}</td>
      <td class="mono" data-value="${r.m.winRate}">${r.m.winRate.toFixed(2)}%</td>
      <td class="mono ${r.m.profitFactor >= 1 ? 'text-pos' : 'text-neg'}" data-value="${r.m.profitFactor}">${r.m.profitFactor.toFixed(2)}</td>
      <td class="mono ${r.m.netPips >= 0 ? 'text-pos' : 'text-neg'}" data-value="${r.m.netPips}">${fmtSigned(r.m.netPips, 'p', 1)}</td>
      <td class="mono ${r.m.expectancyPips >= 0 ? 'text-pos' : 'text-neg'}" data-value="${r.m.expectancyPips}">${fmtSigned(r.m.expectancyPips, 'p', 2)}</td>
      <td class="mono ${r.m.netReturnPct >= 0 ? 'text-pos' : 'text-neg'}" data-value="${r.m.netReturnPct}">${fmtSigned(r.m.netReturnPct, '%', 2)}</td>
      <td class="mono" data-value="${r.m.maxDdPct}">${r.m.maxDdPct.toFixed(2)}%</td>
    </tr>
  `).join('');

  // Monthly Heatmap
  $('#heatmap-sub').textContent = `${info.label} calendar month net pips (2022–2026 through 26 Dec) — Blue/Green positive, Red negative`;
  const hmBody = $('#heatmap-tbody');
  hmBody.innerHTML = yrList.map((yr) => {
    const arr = info.analytics.monthlyPips[yr] || new Array(12).fill(0);
    const total = arr.reduce((a, b) => a + b, 0);
    const cells = arr.map((v) => {
      const cls = v >= 60 ? 'hm-pos-2' : v > 0 ? 'hm-pos-1' : v <= -60 ? 'hm-neg-2' : v < 0 ? 'hm-neg-1' : 'hm-flat';
      return `<td class="hm-cell ${cls}">${v === 0 ? '·' : fmtSigned(v, '', 0)}</td>`;
    }).join('');
    const tCls = total >= 0 ? 'text-pos' : 'text-neg';
    return `<tr><th scope="row" class="mono">${yr}</th>${cells}<td class="mono ${tCls}"><strong>${fmtSigned(total, 'p', 0)}</strong></td></tr>`;
  }).join('');
}

function renderMainChart() {
  const rep = state.report;
  const canvas = $('#main-equity-canvas');
  if (!rep || !canvas) return;
  const info = rep.symbols[state.selectedSym];
  if (!info) return;

  const dark = getEffectiveDark();
  const mode = state.chartMode;
  $('#equity-chart-title').textContent =
    mode === 'pips' ? `${state.selectedSym} Cumulative Pips — Apex v8 vs Baselines`
      : mode === 'eq' ? `${state.selectedSym} Equity Curve ($10,000 Start, ${info.preset.riskPct}%/Slot, ${info.preset.reinvestPct ?? 100}% Reinv)`
        : `${state.selectedSym} Historical Drawdown (%)`;

  const apexColor = dark ? '#58a6ff' : '#0f52ba';
  const b1Color = dark ? '#f87171' : '#dc2626';
  const b2Color = dark ? '#fbbf24' : '#d97706';
  const b3Color = dark ? '#a78bfa' : '#7c3aed';

  let series = [];
  let yUnit = mode === 'pips' ? 'p' : mode === 'eq' ? '$' : '%';
  if (mode === 'dd') {
    series = [{
      name: `Apex MTF v8 ${state.selectedSym} DD%`,
      color: dark ? '#f87171' : '#b91c1c',
      width: 2.2,
      points: info.analytics.equityCurve.map((pt) => ({ t: pt.t, y: -pt.dd })),
    }];
  } else if (mode === 'eq') {
    series = [
      { name: `Apex MTF v8 (${state.selectedSym})`, color: apexColor, width: 2.6, points: info.analytics.equityCurve.map((pt) => ({ t: pt.t, y: pt.eq })) },
      { name: 'M1 EMA(9/21)', color: b1Color, width: 1.4, dash: [5, 4], points: info.baselines.ema_m1.equityCurve.map((pt) => ({ t: pt.t, y: pt.eq })) },
      { name: 'M1 RSI(14)', color: b2Color, width: 1.4, dash: [3, 3], points: info.baselines.rsi_m1.equityCurve.map((pt) => ({ t: pt.t, y: pt.eq })) },
    ];
  } else {
    series = [
      { name: `Apex MTF v8 (${state.selectedSym})`, color: apexColor, width: 2.6, points: info.analytics.equityCurve.map((pt) => ({ t: pt.t, y: pt.pips })) },
      { name: 'M1 EMA(9/21)', color: b1Color, width: 1.3, dash: [5, 4], points: info.baselines.ema_m1.equityCurve.map((pt) => ({ t: pt.t, y: pt.pips })) },
      { name: 'M1 RSI(14)', color: b2Color, width: 1.3, dash: [3, 3], points: info.baselines.rsi_m1.equityCurve.map((pt) => ({ t: pt.t, y: pt.pips })) },
      { name: 'M1+M15 Only', color: b3Color, width: 1.3, dash: [2, 4], points: info.baselines.m1_m15.equityCurve.map((pt) => ({ t: pt.t, y: pt.pips })) },
    ];
  }

  drawLineChart(canvas, series, yUnit);
  $('#main-chart-legend').innerHTML = series.map((s) =>
    `<span class="legend-item"><span class="swatch" style="background:${s.color};"></span>${s.name}</span>`
  ).join('');
}

// ---------- Render Architecture & Trade Ledger ----------
function renderArchAndLedger() {
  const rep = state.report;
  if (!rep) return;
  const info = rep.symbols[state.selectedSym];
  if (!info) return;

  $('#hourly-sub').textContent = `Net pips by UTC entry hour — ${info.label} (2022–2026)`;
  $('#ledger-sub').textContent = `Last ${info.analytics.recentTrades.length} closed executions for ${info.label}`;

  drawHourlyBarChart($('#hourly-canvas'), info.analytics.hourly);

  const tb = $('#ledger-tbody');
  tb.innerHTML = info.analytics.recentTrades.map((tr) => `
    <tr>
      <td class="mono">${tr.entryUtc}</td>
      <td><span class="pill ${tr.dir === 'BUY' ? 'pill-pos' : 'pill-neg'}" style="padding:0.12rem 0.45rem;">${tr.dir === 'BUY' ? '▲ BUY' : '▼ SELL'}</span></td>
      <td>${tr.setup}</td>
      <td class="mono" data-value="${tr.entryPrice}">${tr.entryPrice}</td>
      <td class="mono" data-value="${tr.exitPrice}">${tr.exitPrice}</td>
      <td class="mono ${tr.pips >= 0 ? 'text-pos' : 'text-neg'}" data-value="${tr.pips}">${fmtSigned(tr.pips, '', 1)}</td>
      <td class="mono ${tr.pnl >= 0 ? 'text-pos' : 'text-neg'}" data-value="${tr.pnl}">${fmtSigned(tr.pnl, '', 2)}</td>
      <td><span class="pill ${tr.reason === 'TP' ? 'pill-pos' : tr.reason === 'SL' ? 'pill-neg' : 'pill-warn'}" style="padding:0.12rem 0.45rem;">${tr.reason}</span></td>
      <td class="mono" data-value="${tr.holdMins}">${tr.holdMins}</td>
    </tr>
  `).join('');
}

// ---------- Backtest Lab ----------
function populateLabFromOptimal(sym) {
  const rep = state.report;
  if (!rep || !rep.symbols[sym]) return;
  const info = rep.symbols[sym];
  const p = info.preset;
  const rangeOffset = Number((Number(p.rangeStretchAtrM15 ?? (p.stretchAtrM15 + 0.15)) - Number(p.stretchAtrM15)).toFixed(2));
  state.labHiddenPreset = {
    emaFastM30: p.emaFastM30,
    emaSlowM30: p.emaSlowM30,
    minSlopeM30Pips: p.minSlopeM30Pips,
    emaFastM15: p.emaFastM15,
    emaSlowM15: p.emaSlowM15,
    m15TrendTolAtr: p.m15TrendTolAtr,
    emaFastM3: p.emaFastM3,
    emaSlowM3: p.emaSlowM3,
    minAtrM3Pips: p.minAtrM3Pips,
    maxBoxAtrM15: p.maxBoxAtrM15,
    emaFastM1: p.emaFastM1,
    minBodyRatioM1: p.minBodyRatioM1,
    requireM1MicroBreak: p.requireM1MicroBreak,
    cooldownBars: p.cooldownBars,
    maxM1RangePips: p.maxM1RangePips,
    rangeStretchAtrM15: p.rangeStretchAtrM15,
    rangeOffset,
    rangeTrendGuard: p.rangeTrendGuard ?? 1,
  };
  $('#lab-symbol').value = sym;
  $('#lab-gold-wrap').hidden = sym !== 'XAUUSD';
  $('#lab-gold-pip').value = '0.10';
  $('#lab-spread').value = info.defaultSpreadPips;
  $('#lab-slip').value = info.slippagePips;
  $('#lab-tp').value = p.tpPips;
  $('#lab-sl').value = p.slPips;
  $('#lab-risk').value = p.riskPct;
  $('#lab-reinvest').value = p.reinvestPct ?? 100;
  $('#lab-daily-loss').value = p.maxDailyLossPct;
  $('#lab-daily-target').value = p.dailyProfitTargetPct ?? 0;
  $('#lab-be').checked = Boolean(p.useBreakEven);
  $('#lab-be-trig').value = p.beTriggerPips;
  $('#lab-be-lock').value = p.beLockPips;
  $('#lab-mode').value = String(p.entryMode);
  $('#lab-max-pos').value = p.maxPositions ?? 4;
  $('#lab-slot-dist').value = p.minSlotDistPips ?? 2.0;
  $('#lab-spacing').value = p.minEntrySpacingBars ?? 2;
  $('#lab-range-er').value = p.rangeMaxErM15 ?? 0.26;
  $('#lab-eval-m1').checked = Boolean(p.evalEveryM1);
  $('#lab-sess-start').value = p.sessionStartUtc;
  $('#lab-sess-end').value = p.sessionEndUtc;
  $('#lab-max-atr').value = p.maxAtrM3Pips;
  $('#lab-max-atr-bps').value = p.maxAtrM3Bps ?? 0;
  $('#lab-stretch').value = p.stretchAtrM15;
  $('#lab-max-stretch').value = p.maxStretchAtrM15 ?? 3.2;
  $('#lab-rsi3').value = p.oversoldRsiM3;
  $('#lab-max-er').value = p.maxErM15;
  $('#lab-donchian').value = p.donchianBarsM3;
  $('#lab-min-er').value = p.minErM15;
}

function readLabPayload() {
  const stretch = Number($('#lab-stretch').value);
  const hidden = state.labHiddenPreset || {};
  return {
    ...hidden,
    symbol: $('#lab-symbol').value,
    goldPipMode: $('#lab-gold-pip').value,
    startUtc: $('#lab-start').value,
    endUtc: $('#lab-end').value,
    tpPips: Number($('#lab-tp').value),
    slPips: Number($('#lab-sl').value),
    spreadPips: Number($('#lab-spread').value),
    slippagePips: Number($('#lab-slip').value),
    riskPct: Number($('#lab-risk').value),
    reinvestPct: Number($('#lab-reinvest').value),
    maxDailyLossPct: Number($('#lab-daily-loss').value),
    dailyProfitTargetPct: Number($('#lab-daily-target').value),
    useBreakEven: $('#lab-be').checked ? 1 : 0,
    beTriggerPips: Number($('#lab-be-trig').value),
    beLockPips: Number($('#lab-be-lock').value),
    entryMode: Number($('#lab-mode').value),
    maxPositions: Number($('#lab-max-pos').value),
    minSlotDistPips: Number($('#lab-slot-dist').value),
    minEntrySpacingBars: Number($('#lab-spacing').value),
    rangeMaxErM15: Number($('#lab-range-er').value),
    rangeStretchAtrM15: Number((stretch + (hidden.rangeOffset ?? 0.15)).toFixed(2)),
    evalEveryM1: $('#lab-eval-m1').checked ? 1 : 0,
    sessionStartUtc: Number($('#lab-sess-start').value),
    sessionEndUtc: Number($('#lab-sess-end').value),
    maxAtrM3Pips: Number($('#lab-max-atr').value),
    maxAtrM3Bps: Number($('#lab-max-atr-bps').value),
    stretchAtrM15: stretch,
    maxStretchAtrM15: Number($('#lab-max-stretch').value),
    oversoldRsiM3: Number($('#lab-rsi3').value),
    maxErM15: Number($('#lab-max-er').value),
    donchianBarsM3: Number($('#lab-donchian').value),
    minErM15: Number($('#lab-min-er').value),
  };
}

function renderLabResult(res) {
  state.lastLabResult = res;
  const m = res.metrics;
  const mc = res.analytics.monteCarlo;
  $('#lab-latency').textContent = `${res.latencyMs} ms`;
  $('#lab-status').firstElementChild.textContent =
    `Evaluated ${res.barsEvaluated.toLocaleString()} M1 bars on ${res.symbol} (Pip $${res.pipSize}) • ${m.activeHours ?? 0}/24h UTC active.`;

  $('#lk-trades').textContent = m.trades.toLocaleString();
  $('#lk-ls').textContent = `${(m.tradesPerDay ?? 0).toFixed(2)}/day • Long ${m.longs} / Short ${m.shorts} • ${m.activeHours ?? 0}/24h`;
  $('#lk-wr').textContent = `${m.winRate.toFixed(1)}%`;
  $('#lk-hold').textContent = `${m.avgHoldMins}m`;
  $('#lk-pf').textContent = m.profitFactor.toFixed(2);
  $('#lk-exp').textContent = fmtSigned(m.expectancyPips, 'p', 2);
  const pEl = $('#lk-pips');
  pEl.textContent = fmtSigned(m.netPips, 'p', 1);
  pEl.className = `kpi-value ${m.netPips >= 0 ? 'text-pos' : 'text-neg'}`;
  $('#lk-ret').textContent = fmtSigned(m.netReturnPct, '%', 1);
  const lkDaily = $('#lk-daily');
  if (lkDaily) lkDaily.textContent = `${fmtSigned(m.dailyReturnOnBasePct ?? 0, '%', 3)}/d`;
  $('#lk-dd').textContent = `${m.maxDdPct.toFixed(2)}%`;
  $('#lk-mc95').textContent = `${mc.ddP95}%`;

  const dark = getEffectiveDark();
  drawLineChart($('#lab-equity-canvas'), [{
    name: `${res.symbol} Equity`,
    color: dark ? '#58a6ff' : '#0f52ba',
    width: 2.3,
    points: res.analytics.equityCurve.map((pt) => ({ t: pt.t, y: pt.eq })),
  }], '$');

  $('#lab-year-tbody').innerHTML = Object.entries(m.byYear).map(([yr, y]) => `
    <tr>
      <td class="mono"><strong>${yr}</strong></td>
      <td class="mono">${y.trades}</td>
      <td class="mono">${y.winRate.toFixed(1)}%</td>
      <td class="mono">${y.profitFactor.toFixed(2)}</td>
      <td class="mono ${y.netPips >= 0 ? 'text-pos' : 'text-neg'}">${fmtSigned(y.netPips, 'p', 1)}</td>
      <td class="mono">${y.maxDdPct.toFixed(2)}%</td>
    </tr>
  `).join('');
}

function initLab() {
  $('#lab-symbol').addEventListener('change', (e) => {
    const sym = e.target.value;
    $('#lab-gold-wrap').hidden = sym !== 'XAUUSD';
    populateLabFromOptimal(sym);
  });
  $('#lab-gold-pip').addEventListener('change', (e) => {
    if (e.target.value === '0.01') {
      $('#lab-spread').value = 14.0;
      $('#lab-slip').value = 4.0;
      $('#lab-max-atr').value = 85.0;
      if (state.labHiddenPreset) {
        state.labHiddenPreset.minAtrM3Pips = 10.0;
        state.labHiddenPreset.maxM1RangePips = 160.0;
      }
    } else {
      $('#lab-spread').value = 1.4;
      $('#lab-slip').value = 0.4;
      $('#lab-max-atr').value = 8.5;
      if (state.labHiddenPreset) {
        state.labHiddenPreset.minAtrM3Pips = 1.0;
        state.labHiddenPreset.maxM1RangePips = 16.0;
      }
    }
  });
  $('#lab-load-optimal').addEventListener('click', () => {
    populateLabFromOptimal($('#lab-symbol').value);
    announce('Loaded walk-forward v8 optimal parameters.');
  });

  $('#lab-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const runBtn = $('#lab-run-btn');
    runBtn.disabled = true;
    runBtn.textContent = 'Running…';
    $('#lab-status').firstElementChild.textContent = 'Running full multi-timeframe simulation…';
    try {
      const resp = await fetch('/api/backtest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(readLabPayload()),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Backtest failed');
      renderLabResult(data);
      announce(`Backtest finished: ${data.metrics.trades} trades, net ${data.metrics.netPips} pips.`);
    } catch (err) {
      $('#lab-status').firstElementChild.textContent = `Error: ${err.message}`;
    } finally {
      runBtn.disabled = false;
      runBtn.textContent = 'Run Backtest';
    }
  });

  $('#lab-export-set').addEventListener('click', async () => {
    const payload = readLabPayload();
    try {
      const resp = await fetch('/api/preset/custom', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ symbol: payload.symbol, platform: 'MT5', params: payload }),
      });
      const blob = await resp.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `ApexMTF_${payload.symbol}_custom.set`;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (err) {
      announce(`Export failed: ${err.message}`);
    }
  });
}

// ---------- EA Downloads & Code Viewer ----------
async function loadEaCode(kind) {
  state.codeTab = kind;
  const viewer = $('#code-viewer');
  if (state.codeCache[kind]) {
    viewer.textContent = state.codeCache[kind];
    return;
  }
  viewer.textContent = `Loading ApexMTF_Scalper.${kind}…`;
  try {
    const r = await fetch(`/api/ea/${kind}`);
    const txt = await r.text();
    state.codeCache[kind] = txt;
    if (state.codeTab === kind) viewer.textContent = txt;
  } catch (err) {
    viewer.textContent = `Failed to load source: ${err.message}`;
  }
}

async function initPresets() {
  try {
    const r = await fetch('/api/presets');
    const data = await r.json();
    const wrap = $('#preset-downloads');
    wrap.innerHTML = (data.presets || []).map((name) => `
      <a class="btn btn-sm" href="/api/preset/${encodeURIComponent(name)}" download="${name}" style="justify-content:space-between;">
        <span class="mono">${name}</span>
        <span aria-hidden="true">&darr;</span>
      </a>
    `).join('');
  } catch {
    // Non-fatal
  }
}

function redrawAllCharts() {
  renderMainChart();
  if (state.report && state.report.symbols[state.selectedSym]) {
    drawHourlyBarChart($('#hourly-canvas'), state.report.symbols[state.selectedSym].analytics.hourly);
  }
  if (state.lastLabResult) {
    const dark = getEffectiveDark();
    drawLineChart($('#lab-equity-canvas'), [{
      name: `${state.lastLabResult.symbol} Equity`,
      color: dark ? '#58a6ff' : '#0f52ba',
      width: 2.3,
      points: state.lastLabResult.analytics.equityCurve.map((pt) => ({ t: pt.t, y: pt.eq })),
    }], '$');
  }
}

// ---------- Bootstrap ----------
async function boot() {
  initTheme();
  initTabs();
  initSortableTable('baseline-table');
  initSortableTable('ledger-table');
  initLab();
  initPresets();

  for (const btn of $$('[data-chart-mode]')) {
    btn.addEventListener('click', () => {
      state.chartMode = btn.dataset.chartMode;
      for (const b of $$('[data-chart-mode]')) b.setAttribute('aria-pressed', String(b === btn));
      renderMainChart();
    });
  }

  for (const btn of $$('[data-code-tab]')) {
    btn.addEventListener('click', () => {
      for (const b of $$('[data-code-tab]')) b.setAttribute('aria-pressed', String(b === btn));
      loadEaCode(btn.dataset.codeTab);
    });
  }

  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(redrawAllCharts, 100);
  });

  try {
    const [repResp, manResp] = await Promise.all([fetch('/api/report'), fetch('/api/manifest')]);
    state.report = await repResp.json();
    state.manifest = await manResp.json();
    const symEntries = Object.entries(state.manifest.symbols || {});
    const totalBars = symEntries.reduce((s, [, x]) => s + x.barCount, 0);
    $('#data-coverage-pill').textContent = `${(totalBars / 1e6).toFixed(2)}M M1 Bars • ${symEntries.length} Pairs (2022–2026)`;

    // Sync #lab-symbol dropdown dynamically from manifest
    const sel = $('#lab-symbol');
    if (sel && symEntries.length > 0) {
      sel.innerHTML = symEntries.map(([sym, meta]) => {
        const pipTxt = sym === 'XAUUSD' ? 'Gold Spot' : `${meta.assetClass} • 1 pip = ${meta.pipSize}`;
        return `<option value="${sym}">${sym} (${pipTxt})</option>`;
      }).join('');
    }
    const maxEnd = symEntries.reduce((acc, [, meta]) => {
      const d = (meta.endUtc || '').slice(0, 10);
      return d > acc ? d : acc;
    }, '2026-12-26');
    const labEnd = $('#lab-end');
    if (labEnd) {
      labEnd.max = '2026-12-26';
      labEnd.value = maxEnd >= '2026-12-25' ? '2026-12-26' : maxEnd;
    }

    renderOverview();
    renderArchAndLedger();
    populateLabFromOptimal('EURUSD');
  } catch (err) {
    $('#pf-trades').textContent = 'ERR';
    announce(`Failed loading benchmark report: ${err.message}`);
  }
}

boot();
