'use strict';

const TIER_META = {
  optimum: { id: 6, label: 'Optimum Vault (35% • 1–10%/d Low-DD)', fileTag: 'OptVault35', reinvestPct: 35.0, maxRiskDollars: 0.0 },
  full100: { id: 1, label: 'Full Compound (100%)', fileTag: 'Full100', reinvestPct: 100.0, maxRiskDollars: 0.0 },
  ecn100Lot: { id: 2, label: 'ECN 100-Lot Cap ($20k/tr)', fileTag: 'ECN100Lot', reinvestPct: 100.0, maxRiskDollars: 20000.0 },
  half50: { id: 3, label: 'Half-Kelly (50%)', fileTag: 'Half50', reinvestPct: 50.0, maxRiskDollars: 0.0 },
  vault20: { id: 4, label: 'Profit-Vault (20%)', fileTag: 'Vault20', reinvestPct: 20.0, maxRiskDollars: 0.0 },
  fixed0: { id: 5, label: 'Fixed-Base (0%)', fileTag: 'Fixed0', reinvestPct: 0.0, maxRiskDollars: 0.0 },
};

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

const state = {
  report: null,
  manifest: null,
  selectedSym: '__PORTFOLIO__',
  selectedTier: 'optimum',
  dlTier: 'optimum',
  simUnit: 'USC',
  chartMode: 'eq',
  labChartMode: 'eq',
  codeTab: 'mq5',
  codeCache: {},
  lastLabResult: null,
  lastOptResult: null,
  lastSimResult: null,
  presetsCache: { accountPresets: [], masterTiers: [], symbolPresets: [] },
  labRunning: false,
  labPending: false,
  labTimer: null,
  simTimer: null,
  booted: false,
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
  if (abs >= 1e4) return `${sign}$${(abs / 1e3).toFixed(1)}K`;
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

function getEffectiveDark() {
  const dt = document.documentElement.dataset.theme;
  if (dt === 'dark') return true;
  if (dt === 'light') return false;
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function getActivePortfolioTier() {
  const pf = state.report && state.report.portfolio;
  if (!pf) return null;
  if (pf.tiers && pf.tiers[state.selectedTier]) return pf.tiers[state.selectedTier];
  return pf;
}

function getLedgerSymbol() {
  if (state.selectedSym && state.selectedSym !== '__PORTFOLIO__' && state.report && state.report.symbols[state.selectedSym]) {
    return state.selectedSym;
  }
  return (state.report && state.report.symbols.EURUSD) ? 'EURUSD' : Object.keys((state.report && state.report.symbols) || {})[0];
}

// ---------- Theme Toggle ----------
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

// ---------- Accessible Tabs ----------
function initTabs() {
  const tablist = $('.tablist');
  const tabs = $$('[role="tab"]');
  const panels = $$('[role="tabpanel"]');

  function selectTab(tab, focusTab = false) {
    for (const t of tabs) {
      const sel = t === tab;
      t.setAttribute('aria-selected', String(sel));
      t.toggleAttribute('focusgroupstart', sel);
      if (!('focusGroup' in HTMLElement.prototype)) t.tabIndex = sel ? 0 : -1;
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
    if (tab.id === 'tab-lab' && state.booted) {
      if (!state.lastLabResult) triggerLabRun('Initial live evaluation…');
      if (!state.lastSimResult) triggerPortfolioSim();
    }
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
  if (!('focusGroup' in HTMLElement.prototype) && tablist) {
    tablist.addEventListener('keydown', (e) => {
      const curIdx = tabs.indexOf(document.activeElement);
      if (curIdx < 0) return;
      if (e.key === 'ArrowRight') { e.preventDefault(); selectTab(tabs[(curIdx + 1) % tabs.length], true); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); selectTab(tabs[(curIdx - 1 + tabs.length) % tabs.length], true); }
      else if (e.key === 'Home') { e.preventDefault(); selectTab(tabs[0], true); }
      else if (e.key === 'End') { e.preventDefault(); selectTab(tabs[tabs.length - 1], true); }
    });
  }
}

// ---------- Sortable Tables ----------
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
    announce(`Sorted ${tableId} by ${button.textContent.trim()}, ${dir}`);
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

// ---------- Canvas HiDPI Charts ----------
function prepareCanvas(canvas) {
  if (!canvas) return null;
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
  const pad = { l: 64, r: 16, t: 18, b: 28 };
  const pw = w - pad.l - pad.r;
  const ph = h - pad.t - pad.b;

  let minT = Infinity; let maxT = -Infinity; let minY = Infinity; let maxY = -Infinity;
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
    ctx.fillText('OOS 2025–26', Math.min(ox + 6, w - 82), pad.t + 12);
  }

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

  if (minY < 0 && maxY > 0) {
    const zy = yOf(0);
    ctx.strokeStyle = dark ? 'rgba(226,232,240,0.35)' : 'rgba(15,23,42,0.28)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad.l, zy);
    ctx.lineTo(pad.l + pw, zy);
    ctx.stroke();
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillStyle = axisText;
  for (const yr of [2022, 2023, 2024, 2025, 2026, 2027]) {
    const ts = Date.UTC(yr, 0, 1) / 1000;
    if (ts >= minT && ts <= maxT) ctx.fillText(String(yr), xOf(ts), pad.t + ph + 8);
  }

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
  for (const hr of hourly) if (Math.abs(hr.netPips) > maxAbs) maxAbs = Math.abs(hr.netPips);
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
  const tier = getActivePortfolioTier() || pf;
  const tierLabel = tier.label || TIER_META[state.selectedTier]?.label || 'Optimum Vault (35% • 1–10%/d Low-DD)';

  const pfDailyEl = $('#pf-daily');
  pfDailyEl.textContent = `${fmtPctLarge(tier.avgDailyProfitPct ?? 0, 2)}/d`;
  pfDailyEl.className = `kpi-value ${(tier.avgDailyProfitPct ?? 0) >= 0.5 ? 'text-pos' : 'text-neg'}`;
  $('#pf-daily-note').textContent = `${tierLabel} • ${fmtCompactMoney(tier.avgDailyProfitDollars ?? 0)}/d • Geo ${fmtSigned(tier.geoDailyReturnPct ?? 0, '%', 3)}/d`;

  const pfRetEl = $('#pf-ret');
  pfRetEl.textContent = fmtPctLarge(tier.netReturnPct ?? 0, 1);
  pfRetEl.className = `kpi-value ${(tier.netReturnPct ?? 0) >= 0 ? 'text-pos' : 'text-neg'}`;
  $('#pf-eq').textContent = fmtCompactMoney(tier.finalBalance ?? 0);

  const pfOosEl = $('#pf-oos');
  pfOosEl.textContent = fmtPctLarge(tier.oosReturnPct ?? 0, 1);
  pfOosEl.className = `kpi-value ${(tier.oosReturnPct ?? 0) >= 0 ? 'text-pos' : 'text-neg'}`;
  const o25 = tier.oos2025 ? `25:${fmtSigned(tier.oos2025.returnPct, '%', 1)}` : '';
  const o26 = tier.oos2026 ? `26:${fmtSigned(tier.oos2026.returnPct, '%', 1)}` : '';
  $('#pf-oos-note').textContent = `${fmtSigned(tier.oosNetPips ?? 0, 'p', 0)} / ${(tier.oosTrades ?? 0).toLocaleString()}t (${o25}, ${o26})`;

  $('#pf-pf').textContent = Number(tier.profitFactor ?? pf.profitFactor).toFixed(2);
  $('#pf-wr').textContent = `${Number(tier.winRate ?? pf.winRate).toFixed(1)}%`;
  $('#pf-trades').textContent = `${Number(tier.trades ?? pf.trades).toLocaleString()} (${Number(tier.tradesPerDay ?? 0).toFixed(2)}/d)`;
  $('#pf-dd').textContent = `${Number(tier.maxDdPct ?? 0).toFixed(2)}%`;
  const pfPipsEl = $('#pf-pips');
  pfPipsEl.textContent = `Net: ${fmtSigned(tier.netPips ?? pf.netPips, 'p', 0)} • ${pf.maxAccountSlots ?? 8} acct slots`;
  pfPipsEl.className = `kpi-note ${(tier.netPips ?? 0) >= 0 ? 'text-pos' : 'text-neg'}`;

  // Headline badge & dynamic page title
  const syms = Object.keys(rep.symbols || {});
  const fullPos = syms.filter((s) => rep.symbols[s].full.netPips > 0).length;
  const oosPos = syms.filter((s) => rep.symbols[s].outOfSample.netPips > 0).length;
  const verLabel = rep.version || '11.0';
  const hb = $('#headline-badge');
  if (hb) {
    hb.textContent = `${fullPos}/${syms.length} 5Y Profitable (${oosPos}/${syms.length} OOS) • 14 Distinct TP/SL + Nearest-TP • ${fmtSigned(pf.avgDailyProfitPct ?? 0, '%/d', 2)} (${Number(pf.maxDdPct ?? 0).toFixed(2)}% DD)`;
  }
  document.title = `Apex MTF Scalper v${verLabel} — ${fullPos}/${syms.length} 5Y Profitable Quantitative Terminal & Live Lab`;

  // 1%-10%/Day Optimum Vault & Companion Risk Tiers
  const compNote = $('#compounding-note');
  if (compNote && pf.tiers) {
    const tOpt = pf.tiers.optimum || pf;
    const t1 = pf.tiers.full100 || pf;
    const t2 = pf.tiers.ecn100Lot;
    const t3 = pf.tiers.half50;
    const t4 = pf.tiers.vault20;
    const t5 = pf.tiers.fixed0;
    compNote.textContent =
      ` Flagship Optimum Vault (35% Reinvest, 65% Locked) grows $10,000 → ${fmtCompactMoney(tOpt.finalBalance)} (${fmtPctLarge(tOpt.netReturnPct, 1)}, avg ${fmtPctLarge(tOpt.avgDailyProfitPct, 2)}/day vs starting capital — right inside the 1%–10%/day target — with only ${tOpt.maxDdPct.toFixed(2)}% MaxDD and +${tOpt.oosReturnPct.toFixed(1)}% unseen OOS 2025–26). ` +
      `All 6 tiers share the exact same 14 distinct per-pair TP/SL + Causal Nearest-TP signals across ${pf.tradingDays || 1298} weekdays: ` +
      `Profit-Vault 20% → ${fmtCompactMoney(t4.finalBalance)} (${fmtPctLarge(t4.avgDailyProfitPct, 2)}/d, DD ${t4.maxDdPct.toFixed(2)}%) | ` +
      `Half-Kelly 50% → ${fmtCompactMoney(t3.finalBalance)} (${fmtPctLarge(t3.avgDailyProfitPct, 2)}/d, DD ${t3.maxDdPct.toFixed(2)}%) | ` +
      `ECN 100-Lot Cap ($20k/tr) → ${fmtCompactMoney(t2.finalBalance)} (${fmtPctLarge(t2.avgDailyProfitPct, 2)}/d, DD ${t2.maxDdPct.toFixed(2)}%) | ` +
      `Full Compound 100% → ${fmtCompactMoney(t1.finalBalance)} (${fmtPctLarge(t1.avgDailyProfitPct, 2)}/d, DD ${t1.maxDdPct.toFixed(2)}%) | ` +
      `Fixed-Base 0% → ${fmtCompactMoney(t5.finalBalance)} (${fmtPctLarge(t5.avgDailyProfitPct, 2)}/d, DD ${t5.maxDdPct.toFixed(2)}%).`;
  }

  // Cards: Portfolio card first, then all 14 symbols with distinct per-pair TP/SL
  const cardsWrap = $('#pair-cards');
  cardsWrap.innerHTML = '';

  const pBtn = document.createElement('button');
  pBtn.type = 'button';
  pBtn.className = `pair-card portfolio-card${state.selectedSym === '__PORTFOLIO__' ? ' active' : ''}`;
  pBtn.setAttribute('aria-pressed', String(state.selectedSym === '__PORTFOLIO__'));
  pBtn.innerHTML = `
    <div class="pair-top">
      <span class="pair-sym">★ 14-Pair Portfolio</span>
      <span class="pill pill-pos">PF ${Number(tier.profitFactor).toFixed(2)}</span>
    </div>
    <div class="pair-metrics">
      <div><span>Net Pips</span><strong class="text-pos">${fmtSigned(tier.netPips, 'p', 0)}</strong></div>
      <div><span>Final ($)</span><strong>${fmtCompactMoney(tier.finalBalance)}</strong></div>
      <div><span>Max DD</span><strong>${Number(tier.maxDdPct).toFixed(1)}%</strong></div>
    </div>
    <div class="pair-split">
      <span class="${tier.oos2025.returnPct >= 0 ? 'text-pos' : 'text-neg'}">2025: ${fmtSigned(tier.oos2025.returnPct, '%', 0)}</span>
      <span class="${tier.oos2026.returnPct >= 0 ? 'text-pos' : 'text-neg'}">2026: ${fmtSigned(tier.oos2026.returnPct, '%', 1)}</span>
    </div>
  `;
  pBtn.addEventListener('click', () => {
    state.selectedSym = '__PORTFOLIO__';
    renderOverview();
  });
  cardsWrap.appendChild(pBtn);

  for (const sym of syms) {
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
        <span class="pair-sym">${sym} <small class="mono" style="font-weight:500;opacity:0.84;font-size:0.72rem;">${info.preset.tpPips}/${info.preset.slPips}p</small></span>
        <span class="pill ${f.netPips >= 0 ? 'pill-pos' : 'pill-neg'}">${f.netPips >= 0 ? '▲' : '▼'} PF ${f.profitFactor.toFixed(2)}</span>
      </div>
      <div class="pair-metrics">
        <div><span>Net Pips</span><strong class="${f.netPips >= 0 ? 'text-pos' : 'text-neg'}">${fmtSigned(f.netPips, 'p', 0)}</strong></div>
        <div><span>Trades</span><strong>${f.trades.toLocaleString()} (${(f.tradesPerDay ?? 0).toFixed(2)}/d)</strong></div>
        <div><span>Risk</span><strong>${Number(info.preset.riskPct).toFixed(2)}%</strong></div>
      </div>
      <div class="pair-split">
        <span class="${is.netPips >= 0 ? 'text-pos' : 'text-neg'}">IS: ${fmtSigned(is.netPips, 'p', 0)}</span>
        <span class="${oos.netPips >= 0 ? 'text-pos' : 'text-neg'}">OOS: ${fmtSigned(oos.netPips, 'p', 0)}</span>
      </div>
    `;
    btn.addEventListener('click', () => {
      state.selectedSym = sym;
      renderOverview();
      renderArchAndLedger();
    });
    cardsWrap.appendChild(btn);
  }

  // Gold note
  const xau = rep.symbols.XAUUSD;
  if (xau && xau.altPipMode001) {
    const a = xau.altPipMode001;
    const xTpUsd = (Number(xau.preset.tpPips) * 0.1).toFixed(2);
    const xSlUsd = (Number(xau.preset.slPips) * 0.1).toFixed(2);
    const xTp001 = (Number(xau.preset.tpPips) * 0.01).toFixed(2);
    const xSl001 = (Number(xau.preset.slPips) * 0.01).toFixed(2);
    $('#gold-pip-note').textContent =
      ` On $0.10/pip (IS-optimal ${xau.preset.tpPips}p TP = $${xTpUsd} / ${xau.preset.slPips}p SL = $${xSlUsd} + Nearest-TP ${xau.full.nearestTpSnaps || 0} snaps, adaptive ${xau.preset.maxAtrM3Bps || 0} bps ATR gate), XAUUSD achieved ${xau.full.trades} trades (${(xau.full.tradesPerDay ?? 0).toFixed(2)}/d, ${xau.full.activeHours ?? 0}/24h UTC, OOS 2025–26: ${xau.outOfSample.trades}t / ${fmtSigned(xau.outOfSample.netPips, 'p', 0)}), WR ${xau.full.winRate}%, PF ${xau.full.profitFactor}, Net ${fmtSigned(xau.full.netPips, 'p', 0)}. ` +
      `On $0.01/pip (TP $${xTp001} / SL $${xSl001}), realistic ECN spread+slip ($${a.roundTripCostDollars.toFixed(2)}) consumes ${a.costToTpPct}% of TP, yielding ${a.metrics.trades} trades (${fmtSigned(a.metrics.netPips, 'p', 0)}). Always run Gold with GOLD_PIP_010.`;
  }

  renderStartingAccounts();
  renderSelectedDetails();
  renderVersionHistory();
  renderMainChart();
}

function renderStartingAccounts() {
  const tb = $('#starting-accounts-tbody');
  const accts = state.report?.portfolio?.startingAccounts;
  if (!tb || !accts) return;
  const order = ['10k_cent', '20k_cent', '35k_cent', '50k_cent', '50k_std'];
  tb.innerHTML = order.map((k) => {
    const a = accts[k];
    if (!a) return '';
    const isCent = a.unit === 'USC';
    const startTxt = isCent
      ? `${Number(a.initialUnits).toLocaleString('en-US')} USC ($${Number(a.initialUsd).toLocaleString('en-US')})`
      : `$${Number(a.initialUsd).toLocaleString('en-US')} USD`;
    const finalTxt = isCent
      ? `${Math.round(a.finalUnits).toLocaleString('en-US')} USC`
      : `$${Number(a.finalUsd).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const usdEqTxt = `$${Number(a.finalUsd).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} (+${Number(a.netReturnPct).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%)`;
    const dailyTxt = `${fmtSigned(a.avgDailyProfitPct, '%/d', 2)} (+$${Number(a.avgDailyProfitUsd).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}/d)`;
    const href = `/api/preset/${encodeURIComponent(a.presetFile)}`;
    return `<tr>
      <td><strong>${a.label}</strong></td>
      <td class="mono">${startTxt}</td>
      <td class="mono text-pos"><strong>${finalTxt}</strong></td>
      <td class="mono text-pos">${usdEqTxt}</td>
      <td class="mono text-pos">${dailyTxt}</td>
      <td class="mono">${Number(a.maxDdPct).toFixed(2)}%</td>
      <td><a class="btn btn-sm btn-primary" href="${href}" download="${a.presetFile}"><span class="mono">${a.presetFile}</span> &darr;</a></td>
    </tr>`;
  }).join('');
}

function renderVersionHistory() {
  const tb = $('#version-history-tbody');
  if (!tb || !state.report) return;
  const rows = state.report.versionHistory || [];
  const activeVer = `v${state.report.version || '11.0'}`;
  tb.innerHTML = rows.map((r) => {
    const isCur = r.version === activeVer;
    return `<tr style="${isCur ? 'background:var(--accent-soft);font-weight:600;' : ''}">
      <td class="mono"><strong>${r.version}</strong></td>
      <td>${r.sizing}</td>
      <td class="mono">${r.slotsCap}</td>
      <td class="mono">${r.pairs5yIsOos}</td>
      <td class="mono">${Number(r.trades).toLocaleString()}</td>
      <td class="mono">${Number(r.winRate).toFixed(2)}% / ${Number(r.profitFactor).toFixed(2)}</td>
      <td class="mono text-pos">${fmtSigned(r.netPips, 'p', 1)}</td>
      <td class="mono text-pos">${fmtPctLarge(r.avgDailyProfitPct, 2)}/d</td>
      <td class="mono">${Number(r.maxDdPct).toFixed(2)}%</td>
      <td class="mono"><span class="${r.oos2025ReturnPct >= 0 ? 'text-pos' : 'text-neg'}">${fmtSigned(r.oos2025ReturnPct, '%', 1)}</span> / <span class="${r.oos2026ReturnPct >= 0 ? 'text-pos' : 'text-neg'}">${fmtSigned(r.oos2026ReturnPct, '%', 1)}</span></td>
      <td style="white-space:normal;min-inline-size:210px;">${r.keyUpgrade}</td>
    </tr>`;
  }).join('');
}

function renderExitAnatomy(scopeLabel, tp, trail, be, sl, total, avgHoldMins, maxConsec, isPortfolio, reEntries = 0, nearestSnaps = 0) {
  const tot = Math.max(1, tp + trail + be + sl);
  const tpPct = (100 * tp) / tot;
  const trPct = (100 * trail) / tot;
  const bePct = (100 * be) / tot;
  const slPct = (100 * sl) / tot;
  const winProfPct = tpPct + trPct + bePct;
  const symPreset = !isPortfolio ? state.report?.symbols?.[state.selectedSym]?.preset : null;
  const slCapLabel = isPortfolio ? 'Capped 15–27p SL' : `Capped -${symPreset?.slPips ?? 20}p SL`;
  $('#exit-anatomy-scope').textContent = scopeLabel;
  $('#exit-seg-tp').style.inlineSize = `${tpPct.toFixed(1)}%`;
  const trSeg = $('#exit-seg-trail');
  if (trSeg) trSeg.style.inlineSize = `${trPct.toFixed(1)}%`;
  $('#exit-seg-be').style.inlineSize = `${bePct.toFixed(1)}%`;
  $('#exit-seg-sl').style.inlineSize = `${slPct.toFixed(1)}%`;
  $('#exit-stats').innerHTML = `
    <div class="exit-stat"><span>TP / Near-TP Wins</span><strong class="text-pos">${tp.toLocaleString()} (${tpPct.toFixed(1)}%)${nearestSnaps > 0 ? ` · ${nearestSnaps.toLocaleString()} snaps` : ''}</strong></div>
    <div class="exit-stat"><span>Step Trail Wins</span><strong class="text-accent">${trail.toLocaleString()} (${trPct.toFixed(1)}%)</strong></div>
    <div class="exit-stat"><span>Break-Even Locked</span><strong style="color:var(--warn);">${be.toLocaleString()} (${bePct.toFixed(1)}%)</strong></div>
    <div class="exit-stat"><span>${slCapLabel}</span><strong class="text-neg">${sl.toLocaleString()} (${slPct.toFixed(1)}%)</strong></div>
    <div class="exit-stat"><span>Avg Hold / ReEntry</span><strong>${Number(avgHoldMins || 0).toFixed(1)}m${reEntries > 0 ? ` · ${reEntries.toLocaleString()} re` : ''}</strong></div>
    <div class="exit-stat"><span>Max Consec. Losses</span><strong>${maxConsec ?? '—'} trades</strong></div>
  `;
  const tpSlIntro = isPortfolio
    ? `Every pair trades its own IS-calibrated empirical TP/SL (14 distinct pairs from EURGBP 17/15p up to GBPJPY 42/27p) with Causal Nearest-TP snap inside closed 3-bar M3 structural swings, zero martingale, zero averaging down, and a ${state.report?.portfolio?.maxDailyLossPct ?? 4.0}% daily loss circuit breaker.`
    : `${state.selectedSym} uses an IS-calibrated +${symPreset?.tpPips ?? 30}p base TP and -${symPreset?.slPips ?? 20}p hard SL, snapping TP inside closed M3 swing pivots (${nearestSnaps.toLocaleString()} Nearest-TP snaps, L=${symPreset?.nearestTpLookbackM3 ?? 20}, minRatio=${symPreset?.nearestTpMinRatio ?? 0.65}) with a ${symPreset?.maxDailyLossPct ?? 4.0}% daily loss circuit breaker.`;
  $('#exit-anatomy-note').textContent =
    `Does equity drop continuously while trading? No. ${tpSlIntro} ` +
    `On ${scopeLabel}, ${winProfPct.toFixed(1)}% of all ${total.toLocaleString()} closed trades finished in profit (${tp.toLocaleString()} TP/Nearest-TP + ${trail.toLocaleString()} proportional step Trailing SL + ${be.toLocaleString()} causal Break-Even locks) while ${slPct.toFixed(1)}% closed at the capped per-pair stop.`;
}

function renderSelectedDetails() {
  const rep = state.report;
  if (!rep) return;

  if (state.selectedSym === '__PORTFOLIO__') {
    const tier = getActivePortfolioTier() || rep.portfolio;
    const rc = rep.riskCalibration || {};
    $('#selected-pair-subtitle').textContent =
      `14-Pair Shared Account • ${tier.label || TIER_META[state.selectedTier].label} • 14 Distinct TP/SL (${rep.tpPipsRange || '17–42p'}) • ${rep.portfolio.maxAccountSlots} max slots`;
    const oosBadge = $('#oos-badge');
    const o26Ok = tier.oos2026 && tier.oos2026.returnPct > 0;
    oosBadge.textContent = `OOS 2025–26: ${tier.oosReturnPct >= 0 && o26Ok ? 'PASS' : 'MIXED'} (${fmtSigned(tier.oosReturnPct, '%', 1)})`;
    oosBadge.className = `pill ${tier.oosReturnPct >= 0 && o26Ok ? 'pill-pos' : 'pill-warn'}`;

    $('#walkforward-split-box').innerHTML = `
      <div class="table-scroll" tabindex="0">
        <table style="min-inline-size:320px;font-size:0.78rem;">
          <thead><tr><th>Window</th><th>Trades</th><th>Net Pips</th><th>Return</th></tr></thead>
          <tbody>
            <tr><td><strong>Full 5Y (2022–26)</strong></td><td class="mono">${tier.trades.toLocaleString()}</td><td class="mono text-pos">${fmtSigned(tier.netPips, 'p', 1)}</td><td class="mono text-pos">${fmtPctLarge(tier.netReturnPct, 1)}</td></tr>
            <tr><td><strong>OOS 2025</strong> <span class="pill pill-accent" style="padding:0.1rem 0.35rem;font-size:0.65rem;">OOS</span></td><td class="mono">${tier.oos2025.trades}</td><td class="mono ${tier.oos2025.netPips >= 0 ? 'text-pos' : 'text-neg'}">${fmtSigned(tier.oos2025.netPips, 'p', 1)}</td><td class="mono ${tier.oos2025.returnPct >= 0 ? 'text-pos' : 'text-neg'}">${fmtPctLarge(tier.oos2025.returnPct, 1)}</td></tr>
            <tr><td><strong>OOS 2026</strong> <span class="pill pill-accent" style="padding:0.1rem 0.35rem;font-size:0.65rem;">OOS</span></td><td class="mono">${tier.oos2026.trades}</td><td class="mono ${tier.oos2026.netPips >= 0 ? 'text-pos' : 'text-neg'}">${fmtSigned(tier.oos2026.netPips, 'p', 1)}</td><td class="mono ${tier.oos2026.returnPct >= 0 ? 'text-pos' : 'text-neg'}">${fmtPctLarge(tier.oos2026.returnPct, 1)}</td></tr>
          </tbody>
        </table>
      </div>
    `;
    $('#mc-heading').textContent = 'Shared-Account Risk Calibration & Stats';
    $('#mc-summary-grid').innerHTML = `
      <div class="kpi" style="padding:0.6rem 0.75rem;"><div class="kpi-label">Base Risk / Slot</div><div class="kpi-value" style="font-size:1.1rem;">${Number(rc.baseRiskPct || 0.80).toFixed(2)}%</div></div>
      <div class="kpi" style="padding:0.6rem 0.75rem;"><div class="kpi-label">Geo Daily Return</div><div class="kpi-value text-pos" style="font-size:1.1rem;">${fmtSigned(tier.geoDailyReturnPct ?? 0, '%', 3)}</div></div>
      <div class="kpi" style="padding:0.6rem 0.75rem;"><div class="kpi-label">Profitable Active Days</div><div class="kpi-value text-pos" style="font-size:1.1rem;">${Number(tier.profitableActiveDaysPct ?? 0).toFixed(1)}%</div></div>
      <div class="kpi" style="padding:0.6rem 0.75rem;"><div class="kpi-label">Max DD (Pips / %)</div><div class="kpi-value" style="font-size:1.1rem;">${Number(tier.maxDdPips ?? 0).toFixed(0)}p / ${Number(tier.maxDdPct).toFixed(1)}%</div></div>
    `;
    const totReEntries = Object.values(rep.symbols || {}).reduce((acc, s) => acc + Number(s.full?.reEntryTrades || 0), 0);
    const totSnaps = Object.values(rep.symbols || {}).reduce((acc, s) => acc + Number(s.full?.nearestTpSnaps || 0), 0);
    renderExitAnatomy(
      `Portfolio (${tier.label || 'v11.0'})`,
      tier.tpTrades ?? rep.portfolio.tpTrades ?? 0,
      tier.trailTrades ?? rep.portfolio.trailTrades ?? 0,
      tier.beTrades ?? rep.portfolio.beTrades ?? 0,
      tier.slTrades ?? rep.portfolio.slTrades ?? 0,
      tier.trades,
      tier.avgHoldMins ?? rep.portfolio.avgHoldMins ?? 0,
      tier.maxConsecLosses ?? rep.portfolio.maxConsecLosses ?? 0,
      true,
      totReEntries,
      totSnaps
    );
    // Keep baseline & heatmap populated using EURUSD reference when portfolio card selected
    const refInfo = rep.symbols[getLedgerSymbol()];
    if (refInfo) populateBaselineAndHeatmap(getLedgerSymbol(), refInfo);
    return;
  }

  const info = rep.symbols[state.selectedSym];
  if (!info) return;
  const p = info.preset;
  const mLabel = MODE_NAMES[p.entryMode] || 'MTF';
  const ntpTag = Number(p.useNearestTp) ? ` • NearTP(L=${p.nearestTpLookbackM3}, ≥${Math.round((p.nearestTpMinRatio || 0.65) * 100)}%, ${info.full.nearestTpSnaps || 0} snaps)` : '';
  const bpsTag = Number(p.maxAtrM3Bps) > 0 ? ` • Adaptive ${p.maxAtrM3Bps}bps` : '';
  const beTag = Number(p.useBreakEven) ? ` • BE ${p.beTriggerPips}/${p.beLockPips}p` : ' • BE Off';
  const trTag = Number(p.useTrailing) ? ` • Trail ${p.trailStartPips}/${p.trailDistPips}/${p.trailStepPips}p` : '';
  const reTag = Number(p.useReEntry) ? ` • ReEntry ${info.full.reEntryTrades || 0}t` : '';
  $('#selected-pair-subtitle').textContent =
    `${info.label} • TP ${p.tpPips}p / SL ${p.slPips}p${ntpTag} • ${p.maxPositions || 2} slots @ ${p.riskPct}% • Spread ${info.defaultSpreadPips}p + Slip ${info.slippagePips}p • ${mLabel}${bpsTag}${beTag}${trTag}${reTag} • ${info.full.activeHours ?? 0}/24h UTC`;
  const oosBadge = $('#oos-badge');
  oosBadge.textContent = `OOS 2025–26: ${info.outOfSample.netPips >= 0 ? 'PASS' : 'CAUTION'} (${fmtSigned(info.outOfSample.netPips, 'p', 0)})`;
  oosBadge.className = `pill ${info.outOfSample.netPips >= 0 ? 'pill-pos' : 'pill-warn'}`;

  const yrList = ['2022', '2023', '2024', '2025', '2026'];
  $('#walkforward-split-box').innerHTML = `
    <div class="table-scroll" tabindex="0">
      <table style="min-inline-size:320px;font-size:0.78rem;">
        <thead><tr><th>Year</th><th>Trades</th><th>WR</th><th>PF</th><th>Net</th></tr></thead>
        <tbody>${yrList.map((yr) => {
    const y = info.full.byYear[yr] || { trades: 0, winRate: 0, profitFactor: 0, netPips: 0 };
    const isOos = yr === '2025' || yr === '2026';
    return `<tr>
      <td><strong>${yr}</strong> ${isOos ? '<span class="pill pill-accent" style="padding:0.1rem 0.35rem;font-size:0.65rem;">OOS</span>' : ''}</td>
      <td class="mono">${y.trades}</td>
      <td class="mono">${y.winRate.toFixed(1)}%</td>
      <td class="mono">${y.profitFactor.toFixed(2)}</td>
      <td class="mono ${y.netPips >= 0 ? 'text-pos' : 'text-neg'}">${fmtSigned(y.netPips, 'p', 0)}</td>
    </tr>`;
  }).join('')}</tbody>
      </table>
    </div>
  `;
  const mc = info.analytics.monteCarlo;
  $('#mc-heading').textContent = '1,000-Trial Monte Carlo Drawdown Reshuffle';
  $('#mc-summary-grid').innerHTML = `
    <div class="kpi" style="padding:0.6rem 0.75rem;"><div class="kpi-label">Median DD (p50)</div><div class="kpi-value" style="font-size:1.1rem;">${mc.ddP50}%</div></div>
    <div class="kpi" style="padding:0.6rem 0.75rem;"><div class="kpi-label">95% Tail DD</div><div class="kpi-value" style="font-size:1.1rem;">${mc.ddP95}%</div></div>
    <div class="kpi" style="padding:0.6rem 0.75rem;"><div class="kpi-label">99% Tail DD</div><div class="kpi-value" style="font-size:1.1rem;">${mc.ddP99}%</div></div>
    <div class="kpi" style="padding:0.6rem 0.75rem;"><div class="kpi-label">Prob. Profitable</div><div class="kpi-value text-pos" style="font-size:1.1rem;">${mc.probProfitable}%</div></div>
  `;

  const f = info.full;
  renderExitAnatomy(
    `${state.selectedSym} (${p.tpPips}/${p.slPips}p)`,
    f.tpTrades ?? Math.max(0, f.wins - (f.trailTrades ?? 0) - (f.beTrades ?? 0)),
    f.trailTrades ?? 0,
    f.beTrades ?? 0,
    f.slTrades ?? f.losses,
    f.trades,
    f.avgHoldMins,
    f.maxConsecLosses,
    false,
    f.reEntryTrades ?? 0,
    f.nearestTpSnaps ?? 0
  );
  populateBaselineAndHeatmap(state.selectedSym, info);
}

function populateBaselineAndHeatmap(sym, info) {
  const verLabel = state.report?.version || '11.0';
  const bBody = $('#baseline-tbody');
  const rows = [
    { name: `★ Apex MTF Scalper v${verLabel} (${sym} • ${info.preset.tpPips}/${info.preset.slPips}p + NearTP)`, m: info.full, isApex: true },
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

  $('#heatmap-sub').textContent = `${info.label} calendar month net pips (2022–2026 through 26 Dec) — Blue/Green positive, Red negative`;
  const yrList = ['2022', '2023', '2024', '2025', '2026'];
  $('#heatmap-tbody').innerHTML = yrList.map((yr) => {
    const arr = info.analytics.monthlyPips[yr] || new Array(12).fill(0);
    const total = arr.reduce((a, b) => a + b, 0);
    const cells = arr.map((v) => {
      const cls = v >= 60 ? 'hm-pos-2' : v > 0 ? 'hm-pos-1' : v <= -60 ? 'hm-neg-2' : v < 0 ? 'hm-neg-1' : 'hm-flat';
      return `<td class="hm-cell ${cls}">${v === 0 ? '·' : fmtSigned(v, '', 0)}</td>`;
    }).join('');
    return `<tr><th scope="row" class="mono">${yr}</th>${cells}<td class="mono ${total >= 0 ? 'text-pos' : 'text-neg'}"><strong>${fmtSigned(total, 'p', 0)}</strong></td></tr>`;
  }).join('');
}

function renderMainChart() {
  const rep = state.report;
  const canvas = $('#main-equity-canvas');
  if (!rep || !canvas) return;
  const verLabel = rep.version || '11.0';
  const dark = getEffectiveDark();
  const mode = state.chartMode;
  const apexColor = dark ? '#58a6ff' : '#0f52ba';
  const refColor = dark ? '#34d399' : '#047857';
  const b1Color = dark ? '#f87171' : '#dc2626';
  const b2Color = dark ? '#fbbf24' : '#d97706';
  const b3Color = dark ? '#a78bfa' : '#7c3aed';

  let series = [];
  const yUnit = mode === 'pips' ? 'p' : mode === 'eq' ? '$' : '%';

  if (state.selectedSym === '__PORTFOLIO__') {
    const tier = getActivePortfolioTier() || rep.portfolio;
    const tLabel = tier.label || TIER_META[state.selectedTier].label;
    $('#equity-chart-title').textContent =
      mode === 'pips' ? `14-Pair Shared Portfolio — Cumulative Pips (${tLabel})`
        : mode === 'eq' ? `14-Pair Shared Portfolio — Equity Curve (${tLabel})`
          : `14-Pair Shared Portfolio — Drawdown % (${tLabel})`;

    if (mode === 'dd') {
      series = [{ name: `${tLabel} DD%`, color: b1Color, width: 2.2, points: (tier.equityCurve || []).map((pt) => ({ t: pt.t, y: -pt.dd })) }];
    } else if (mode === 'eq') {
      series = [{ name: `${tLabel}`, color: apexColor, width: 2.6, points: (tier.equityCurve || []).map((pt) => ({ t: pt.t, y: pt.eq })) }];
      const base = rep.portfolio.tiers && rep.portfolio.tiers.fixed0;
      if (base && state.selectedTier !== 'fixed0' && (tier.finalBalance || 0) < 5000000) {
        series.push({ name: 'Fixed-Base (0%)', color: refColor, width: 1.5, dash: [4, 4], points: base.equityCurve.map((pt) => ({ t: pt.t, y: pt.eq })) });
      }
    } else {
      series = [{ name: `${tLabel} Cum. Pips`, color: apexColor, width: 2.6, points: (tier.equityCurve || []).map((pt) => ({ t: pt.t, y: pt.pips })) }];
    }
  } else {
    const info = rep.symbols[state.selectedSym];
    if (!info) return;
    $('#equity-chart-title').textContent =
      mode === 'pips' ? `${state.selectedSym} Cumulative Pips — Apex v${verLabel} (${info.preset.tpPips}/${info.preset.slPips}p) vs Baselines`
        : mode === 'eq' ? `${state.selectedSym} Equity Curve ($10,000 Start, ${info.preset.tpPips}/${info.preset.slPips}p, ${info.preset.riskPct}%/Slot)`
          : `${state.selectedSym} Historical Drawdown (%)`;

    if (mode === 'dd') {
      series = [{ name: `Apex v${verLabel} ${state.selectedSym} DD%`, color: b1Color, width: 2.2, points: info.analytics.equityCurve.map((pt) => ({ t: pt.t, y: -pt.dd })) }];
    } else if (mode === 'eq') {
      series = [
        { name: `Apex v${verLabel} (${state.selectedSym})`, color: apexColor, width: 2.6, points: info.analytics.equityCurve.map((pt) => ({ t: pt.t, y: pt.eq })) },
        { name: 'M1 EMA(9/21)', color: b1Color, width: 1.4, dash: [5, 4], points: info.baselines.ema_m1.equityCurve.map((pt) => ({ t: pt.t, y: pt.eq })) },
        { name: 'M1 RSI(14)', color: b2Color, width: 1.4, dash: [3, 3], points: info.baselines.rsi_m1.equityCurve.map((pt) => ({ t: pt.t, y: pt.eq })) },
      ];
    } else {
      series = [
        { name: `Apex v${verLabel} (${state.selectedSym})`, color: apexColor, width: 2.6, points: info.analytics.equityCurve.map((pt) => ({ t: pt.t, y: pt.pips })) },
        { name: 'M1 EMA(9/21)', color: b1Color, width: 1.3, dash: [5, 4], points: info.baselines.ema_m1.equityCurve.map((pt) => ({ t: pt.t, y: pt.pips })) },
        { name: 'M1 RSI(14)', color: b2Color, width: 1.3, dash: [3, 3], points: info.baselines.rsi_m1.equityCurve.map((pt) => ({ t: pt.t, y: pt.pips })) },
        { name: 'M1+M15 Only', color: b3Color, width: 1.3, dash: [2, 4], points: info.baselines.m1_m15.equityCurve.map((pt) => ({ t: pt.t, y: pt.pips })) },
      ];
    }
  }

  drawLineChart(canvas, series, yUnit);
  $('#main-chart-legend').innerHTML = series.map((s) =>
    `<span class="legend-item"><span class="swatch" style="background:${s.color};"></span>${s.name}</span>`
  ).join('');
}

// ---------- Architecture & Ledger ----------
function renderArchAndLedger() {
  const rep = state.report;
  if (!rep) return;
  const sym = getLedgerSymbol();
  const info = rep.symbols[sym];
  if (!info) return;

  $('#hourly-sub').textContent = `Net pips by UTC entry hour — ${info.label} (2022–2026)`;
  $('#ledger-sub').textContent = `Last ${info.analytics.recentTrades.length} closed executions for ${info.label}`;
  drawHourlyBarChart($('#hourly-canvas'), info.analytics.hourly);

  $('#ledger-tbody').innerHTML = info.analytics.recentTrades.map((tr) => `
    <tr>
      <td class="mono">${tr.entryUtc}</td>
      <td><span class="pill ${tr.dir === 'BUY' ? 'pill-pos' : 'pill-neg'}" style="padding:0.12rem 0.45rem;">${tr.dir === 'BUY' ? '▲ BUY' : '▼ SELL'}</span></td>
      <td>${tr.setup}</td>
      <td class="mono" data-value="${tr.entryPrice}">${tr.entryPrice}</td>
      <td class="mono" data-value="${tr.exitPrice}">${tr.exitPrice}</td>
      <td class="mono ${tr.pips >= 0 ? 'text-pos' : 'text-neg'}" data-value="${tr.pips}">${fmtSigned(tr.pips, '', 1)}</td>
      <td class="mono ${tr.pnl >= 0 ? 'text-pos' : 'text-neg'}" data-value="${tr.pnl}">${fmtSigned(tr.pnl, '', 2)}</td>
      <td><span class="pill ${tr.reason === 'TP' ? 'pill-pos' : tr.reason === 'TRAIL' ? 'pill-accent' : tr.reason === 'SL' ? 'pill-neg' : 'pill-warn'}" style="padding:0.12rem 0.45rem;">${tr.reason}</span></td>
      <td class="mono" data-value="${tr.holdMins}">${tr.holdMins}</td>
    </tr>
  `).join('');
}

// ---------- Backtest Lab ----------
function applyPresetToLabForm(sym, p, metaInfo) {
  $('#lab-symbol').value = sym;
  $('#lab-gold-wrap').hidden = sym !== 'XAUUSD';
  $('#lab-gold-pip').value = '0.10';
  const gOpt0 = $('#lab-gold-pip')?.options?.[0];
  if (gOpt0 && sym === 'XAUUSD') {
    gOpt0.textContent = `1 pip = $0.10 (TP $${(Number(p.tpPips) * 0.1).toFixed(2)} / SL $${(Number(p.slPips) * 0.1).toFixed(2)})`;
  }
  $('#lab-init-bal').value = p.initialBalance ?? 10000;
  $('#lab-max-risk-usd').value = p.maxRiskDollars ?? 0;
  $('#lab-spread').value = metaInfo.defaultSpreadPips;
  $('#lab-slip').value = metaInfo.slippagePips;
  $('#lab-tp').value = p.tpPips;
  $('#lab-sl').value = p.slPips;
  if ($('#lab-nearest-tp')) $('#lab-nearest-tp').checked = Boolean(p.useNearestTp ?? 0);
  if ($('#lab-ntp-lookback')) $('#lab-ntp-lookback').value = p.nearestTpLookbackM3 ?? 20;
  if ($('#lab-ntp-buf')) $('#lab-ntp-buf').value = p.nearestTpBufferPips ?? 1.0;
  if ($('#lab-ntp-ratio')) $('#lab-ntp-ratio').value = p.nearestTpMinRatio ?? 0.65;
  $('#lab-risk').value = p.riskPct;
  $('#lab-reinvest').value = p.reinvestPct ?? 35;
  $('#lab-daily-loss').value = p.maxDailyLossPct;
  $('#lab-daily-target').value = p.dailyProfitTargetPct ?? 0;
  $('#lab-be').checked = Boolean(p.useBreakEven);
  $('#lab-be-trig').value = p.beTriggerPips;
  $('#lab-be-lock').value = p.beLockPips;
  $('#lab-trail').checked = Boolean(p.useTrailing ?? 0);
  $('#lab-trail-start').value = p.trailStartPips ?? 24.0;
  $('#lab-trail-dist').value = p.trailDistPips ?? 10.0;
  $('#lab-trail-step').value = p.trailStepPips ?? 10.0;
  $('#lab-trail-ext-tp').checked = Boolean(p.trailExtendTp ?? 0);
  $('#lab-reentry').checked = Boolean(p.useReEntry ?? 0);
  $('#lab-reentry-win').value = p.reEntryWindowBars ?? 90;
  $('#lab-mode').value = String(p.entryMode);
  $('#lab-max-pos').value = p.maxPositions ?? 2;
  $('#lab-slot-dist').value = p.minSlotDistPips ?? 3.5;
  $('#lab-spacing').value = p.minEntrySpacingBars ?? 5;
  $('#lab-range-er').value = p.rangeMaxErM15 ?? 0.24;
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

  // Advanced collapsible fields
  $('#lab-m30-fast').value = p.emaFastM30 ?? 50;
  $('#lab-m30-slow').value = p.emaSlowM30 ?? 200;
  $('#lab-m30-slope').value = p.minSlopeM30Pips ?? 0;
  $('#lab-m15-tol').value = p.m15TrendTolAtr ?? 0;
  $('#lab-m15-fast').value = p.emaFastM15 ?? 20;
  $('#lab-m15-slow').value = p.emaSlowM15 ?? 80;
  $('#lab-m3-fast').value = p.emaFastM3 ?? 9;
  $('#lab-m3-slow').value = p.emaSlowM3 ?? 21;
  $('#lab-min-atr').value = p.minAtrM3Pips ?? 0.4;
  $('#lab-range-stretch').value = p.rangeStretchAtrM15 ?? 1.6;
  $('#lab-box-atr').value = p.maxBoxAtrM15 ?? 3.5;
  $('#lab-m1-range').value = p.maxM1RangePips ?? 16.0;
  $('#lab-m1-fast').value = p.emaFastM1 ?? 9;
  $('#lab-m1-body').value = p.minBodyRatioM1 ?? 0;
  $('#lab-cooldown').value = p.cooldownBars ?? 0;
  $('#lab-range-guard').checked = Boolean(p.rangeTrendGuard ?? 1);
  $('#lab-micro-break').checked = Boolean(p.requireM1MicroBreak ?? 0);

  const form = $('#lab-form');
  if (form) {
    for (const el of form.querySelectorAll('[aria-invalid], .user-invalid-fallback')) {
      el.removeAttribute('aria-invalid');
      el.classList.remove('user-invalid-fallback');
    }
  }

  syncTierDropdownFromInputs();
}

function populateLabFromOptimal(sym) {
  const rep = state.report;
  if (!rep || !rep.symbols[sym]) return;
  const info = rep.symbols[sym];
  const ver = $('#lab-preset-ver')?.value || 'v11';
  const legacy = rep.legacyPresets || {};
  let p = info.preset;
  if (ver === 'v8' && legacy.v8 && legacy.v8[sym]) p = legacy.v8[sym];
  else if (ver === 'v9' && legacy.v9 && legacy.v9[sym]) p = legacy.v9[sym];
  else if (ver === 'v10_0' && legacy.v10_0 && legacy.v10_0[sym]) p = legacy.v10_0[sym];
  else if (ver === 'v10_1' && legacy.v10_1 && legacy.v10_1[sym]) p = legacy.v10_1[sym];
  applyPresetToLabForm(sym, p, info);
}

function syncTierDropdownFromInputs() {
  const reinv = Number($('#lab-reinvest').value);
  const cap = Number($('#lab-max-risk-usd').value);
  const sel = $('#lab-tier-select');
  if (!sel) return;
  if (Math.abs(reinv - 35) < 0.01 && cap === 0) sel.value = 'optimum';
  else if (Math.abs(reinv - 100) < 0.01 && cap === 0) sel.value = 'full100';
  else if (Math.abs(reinv - 100) < 0.01 && Math.abs(cap - 20000) < 1) sel.value = 'ecn100Lot';
  else if (Math.abs(reinv - 50) < 0.01 && cap === 0) sel.value = 'half50';
  else if (Math.abs(reinv - 20) < 0.01 && cap === 0) sel.value = 'vault20';
  else if (Math.abs(reinv - 0) < 0.01 && cap === 0) sel.value = 'fixed0';
  else sel.value = 'custom';
}

function readLabPayload() {
  return {
    symbol: $('#lab-symbol').value,
    goldPipMode: $('#lab-gold-pip').value,
    startUtc: $('#lab-start').value,
    endUtc: $('#lab-end').value,
    initialBalance: Number($('#lab-init-bal').value),
    maxRiskDollars: Number($('#lab-max-risk-usd').value),
    tpPips: Number($('#lab-tp').value),
    slPips: Number($('#lab-sl').value),
    useNearestTp: $('#lab-nearest-tp')?.checked ? 1 : 0,
    nearestTpLookbackM3: Number($('#lab-ntp-lookback')?.value ?? 20),
    nearestTpBufferPips: Number($('#lab-ntp-buf')?.value ?? 1.0),
    nearestTpMinRatio: Number($('#lab-ntp-ratio')?.value ?? 0.65),
    spreadPips: Number($('#lab-spread').value),
    slippagePips: Number($('#lab-slip').value),
    riskPct: Number($('#lab-risk').value),
    reinvestPct: Number($('#lab-reinvest').value),
    maxDailyLossPct: Number($('#lab-daily-loss').value),
    dailyProfitTargetPct: Number($('#lab-daily-target').value),
    useBreakEven: $('#lab-be').checked ? 1 : 0,
    beTriggerPips: Number($('#lab-be-trig').value),
    beLockPips: Number($('#lab-be-lock').value),
    useTrailing: $('#lab-trail').checked ? 1 : 0,
    trailStartPips: Number($('#lab-trail-start').value),
    trailDistPips: Number($('#lab-trail-dist').value),
    trailStepPips: Number($('#lab-trail-step').value),
    trailExtendTp: $('#lab-trail-ext-tp').checked ? 1 : 0,
    useReEntry: $('#lab-reentry').checked ? 1 : 0,
    reEntryWindowBars: Number($('#lab-reentry-win').value),
    entryMode: Number($('#lab-mode').value),
    maxPositions: Number($('#lab-max-pos').value),
    minSlotDistPips: Number($('#lab-slot-dist').value),
    minEntrySpacingBars: Number($('#lab-spacing').value),
    rangeMaxErM15: Number($('#lab-range-er').value),
    rangeStretchAtrM15: Number($('#lab-range-stretch').value),
    evalEveryM1: $('#lab-eval-m1').checked ? 1 : 0,
    sessionStartUtc: Number($('#lab-sess-start').value),
    sessionEndUtc: Number($('#lab-sess-end').value),
    maxAtrM3Pips: Number($('#lab-max-atr').value),
    maxAtrM3Bps: Number($('#lab-max-atr-bps').value),
    stretchAtrM15: Number($('#lab-stretch').value),
    maxStretchAtrM15: Number($('#lab-max-stretch').value),
    oversoldRsiM3: Number($('#lab-rsi3').value),
    maxErM15: Number($('#lab-max-er').value),
    donchianBarsM3: Number($('#lab-donchian').value),
    minErM15: Number($('#lab-min-er').value),
    emaFastM30: Number($('#lab-m30-fast').value),
    emaSlowM30: Number($('#lab-m30-slow').value),
    minSlopeM30Pips: Number($('#lab-m30-slope').value),
    m15TrendTolAtr: Number($('#lab-m15-tol').value),
    emaFastM15: Number($('#lab-m15-fast').value),
    emaSlowM15: Number($('#lab-m15-slow').value),
    emaFastM3: Number($('#lab-m3-fast').value),
    emaSlowM3: Number($('#lab-m3-slow').value),
    minAtrM3Pips: Number($('#lab-min-atr').value),
    maxBoxAtrM15: Number($('#lab-box-atr').value),
    maxM1RangePips: Number($('#lab-m1-range').value),
    emaFastM1: Number($('#lab-m1-fast').value),
    minBodyRatioM1: Number($('#lab-m1-body').value),
    cooldownBars: Number($('#lab-cooldown').value),
    rangeTrendGuard: $('#lab-range-guard').checked ? 1 : 0,
    requireM1MicroBreak: $('#lab-micro-break').checked ? 1 : 0,
  };
}

function validateLabForm(focusFirst = false) {
  const form = $('#lab-form');
  let valid = true;
  let firstInvalid = null;
  for (const el of form.querySelectorAll('input, select')) {
    const ok = el.checkValidity();
    el.classList.toggle('user-invalid-fallback', !ok);
    if (!ok) {
      el.setAttribute('aria-invalid', 'true');
      if (!firstInvalid) firstInvalid = el;
      valid = false;
    } else {
      el.removeAttribute('aria-invalid');
    }
  }
  if (!valid && focusFirst && firstInvalid) firstInvalid.focus();
  return valid;
}

function drawLabChart() {
  const res = state.lastLabResult;
  if (!res) return;
  const dark = getEffectiveDark();
  const mode = state.labChartMode;
  const curve = res.analytics.equityCurve || [];
  if (mode === 'dd') {
    drawLineChart($('#lab-equity-canvas'), [{ name: `${res.symbol} DD%`, color: dark ? '#f87171' : '#b91c1c', width: 2.2, points: curve.map((pt) => ({ t: pt.t, y: -pt.dd })) }], '%');
  } else if (mode === 'pips') {
    drawLineChart($('#lab-equity-canvas'), [{ name: `${res.symbol} Pips`, color: dark ? '#34d399' : '#047857', width: 2.3, points: curve.map((pt) => ({ t: pt.t, y: pt.pips })) }], 'p');
  } else {
    drawLineChart($('#lab-equity-canvas'), [{ name: `${res.symbol} Equity`, color: dark ? '#58a6ff' : '#0f52ba', width: 2.3, points: curve.map((pt) => ({ t: pt.t, y: pt.eq })) }], '$');
  }
}

function renderLabResult(res) {
  state.lastLabResult = res;
  const m = res.metrics;
  const mc = res.analytics.monteCarlo;
  const pCfg = res.params || {};
  $('#lab-latency').textContent = `${res.latencyMs} ms`;
  $('#lab-status').firstElementChild.textContent =
    `Live: ${res.barsEvaluated.toLocaleString()} M1 bars on ${res.symbol} (TP ${pCfg.tpPips ?? '—'}p / SL ${pCfg.slPips ?? '—'}p${pCfg.useNearestTp ? ' + NearTP' : ''}) • ${m.activeHours ?? 0}/24h UTC • ${m.tradesPerDay}/d`;

  const dEl = $('#lk-daily');
  dEl.textContent = `${fmtPctLarge(m.dailyReturnOnBasePct ?? 0, 3)}/d`;
  dEl.className = `kpi-value ${(m.dailyReturnOnBasePct ?? 0) >= 0 ? 'text-pos' : 'text-neg'}`;
  $('#lk-daily-sub').textContent = `${fmtCompactMoney(m.avgDailyProfitDollars ?? 0)}/d • Geo ${fmtSigned(m.geoDailyReturnPct ?? 0, '%', 4)}/d`;

  const pEl = $('#lk-pips');
  pEl.textContent = fmtSigned(m.netPips, 'p', 1);
  pEl.className = `kpi-value ${m.netPips >= 0 ? 'text-pos' : 'text-neg'}`;
  $('#lk-ret').textContent = fmtPctLarge(m.netReturnPct, 1);
  $('#lk-eq').textContent = fmtCompactMoney(m.finalBalance);

  $('#lk-trades').textContent = m.trades.toLocaleString();
  $('#lk-ls').textContent = `TP ${m.tpTrades ?? 0} (Snap ${m.nearestTpSnaps ?? 0}) · TR ${m.trailTrades ?? 0} · BE ${m.beTrades ?? 0} · SL ${m.slTrades ?? m.losses} · Re ${m.reEntryTrades ?? 0}`;
  $('#lk-pf').textContent = m.profitFactor.toFixed(2);
  $('#lk-wr').textContent = `${m.winRate.toFixed(1)}%`;
  $('#lk-exp').textContent = fmtSigned(m.expectancyPips, 'p', 2);
  $('#lk-dd').textContent = `${m.maxDdPct.toFixed(2)}%`;
  $('#lk-mc95').textContent = `${mc.ddP95}%`;
  $('#lk-hold').textContent = `${m.avgHoldMins}m`;

  if (m.inSample && m.outOfSample) {
    $('#lab-split-sub').textContent =
      `IS (2022–24): ${m.inSample.trades}t, PF ${m.inSample.profitFactor.toFixed(2)}, ${fmtSigned(m.inSample.netPips, 'p', 1)} | ` +
      `OOS (2025–26): ${m.outOfSample.trades}t, PF ${m.outOfSample.profitFactor.toFixed(2)}, ${fmtSigned(m.outOfSample.netPips, 'p', 1)}`;
  }

  drawLabChart();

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

  const rec = (res.analytics.recentTrades || []).slice(0, 15);
  $('#lab-recent-tbody').innerHTML = rec.map((tr) => `
    <tr>
      <td class="mono">${tr.entryUtc}</td>
      <td><span class="pill ${tr.dir === 'BUY' ? 'pill-pos' : 'pill-neg'}" style="padding:0.1rem 0.4rem;">${tr.dir}</span></td>
      <td>${tr.setup}</td>
      <td class="mono ${tr.pips >= 0 ? 'text-pos' : 'text-neg'}">${fmtSigned(tr.pips, '', 1)}</td>
      <td class="mono ${tr.pnl >= 0 ? 'text-pos' : 'text-neg'}">${fmtSigned(tr.pnl, '', 2)}</td>
      <td class="mono">${fmtCompactMoney(tr.equityAfter)}</td>
      <td><span class="pill ${tr.reason === 'TP' ? 'pill-pos' : tr.reason === 'TRAIL' ? 'pill-accent' : tr.reason === 'SL' ? 'pill-neg' : 'pill-warn'}" style="padding:0.1rem 0.4rem;">${tr.reason}</span></td>
      <td class="mono">${tr.holdMins}</td>
    </tr>
  `).join('');
}

async function triggerLabRun(statusMsg = 'Running live M1 simulation…', focusInvalid = false) {
  if (!validateLabForm(focusInvalid)) {
    $('#lab-status').firstElementChild.textContent = 'Check highlighted fields before running simulation.';
    return;
  }
  if (state.labRunning) {
    state.labPending = true;
    return;
  }
  state.labRunning = true;
  const runBtn = $('#lab-run-btn');
  runBtn.disabled = true;
  runBtn.textContent = 'Running…';
  $('#lab-status').firstElementChild.textContent = statusMsg;
  try {
    const resp = await fetch('/api/backtest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(readLabPayload()),
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || 'Backtest failed');
    renderLabResult(data);
    announce(`Live backtest complete: ${data.metrics.trades} trades, net ${data.metrics.netPips} pips.`);
  } catch (err) {
    $('#lab-status').firstElementChild.textContent = `Error: ${err.message}`;
  } finally {
    state.labRunning = false;
    runBtn.disabled = false;
    runBtn.textContent = 'Run Backtest';
    if (state.labPending) {
      state.labPending = false;
      triggerLabRun('Updating live simulation with latest changes…');
    }
  }
}

function scheduleLiveLabRun() {
  if (!$('#lab-auto-run')?.checked) return;
  clearTimeout(state.labTimer);
  state.labTimer = setTimeout(() => triggerLabRun('Live auto-updating…'), 300);
}

async function runLabOptimizer() {
  if (!validateLabForm(true)) return;
  const btn = $('#lab-optimize-btn');
  btn.disabled = true;
  btn.textContent = 'Optimizing IS…';
  $('#lab-status').firstElementChild.textContent = 'Running strictly In-Sample (2022–2024) parameter sweep across per-pair TP/SL + Nearest-TP candidates…';
  try {
    const resp = await fetch('/api/optimize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(readLabPayload()),
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || 'Optimization failed');
    state.lastOptResult = data;
    const panel = $('#lab-opt-panel');
    panel.hidden = false;
    $('#opt-title').textContent = `IS Optimizer — ${data.symbol} (${data.candidatesTested} candidates, ${data.latencyMs} ms)`;
    const bFull = data.baselineFull.metrics;
    const wFull = data.winnerFull.metrics;
    $('#opt-sub').textContent = data.improved
      ? `Found higher IS-scored candidate (${data.baselineScore} → ${data.winnerScore}). Click Apply to load into Lab.`
      : `Current parameters already rank #1 on IS 2022–2024 (${data.baselineScore}).`;
    $('#opt-summary').innerHTML =
      `<strong>Baseline 5Y:</strong> ${bFull.trades}t, PF ${bFull.profitFactor.toFixed(2)}, ${fmtSigned(bFull.netPips, 'p', 1)} (${fmtSigned(bFull.dailyReturnOnBasePct, '%/d', 3)}) &nbsp;&rarr;&nbsp; ` +
      `<strong>Winner 5Y:</strong> ${wFull.trades}t, PF ${wFull.profitFactor.toFixed(2)}, <span class="${wFull.netPips >= bFull.netPips ? 'text-pos' : 'text-neg'}">${fmtSigned(wFull.netPips, 'p', 1)}</span> (${fmtSigned(wFull.dailyReturnOnBasePct, '%/d', 3)})`;

    $('#opt-tbody').innerHTML = data.topCandidates.map((c, idx) => `
      <tr style="${idx === 0 ? 'background:var(--accent-soft);font-weight:600;' : ''}">
        <td class="mono">#${idx + 1}</td>
        <td class="mono">${c.score.toFixed(1)}</td>
        <td class="mono"><strong>${c.tpPips}/${c.slPips}p</strong> | ${MODE_NAMES[c.entryMode] || c.entryMode} | z=${c.stretchAtrM15} | ATR=${c.maxAtrM3Bps > 0 ? `${c.maxAtrM3Bps}bps` : `${c.maxAtrM3Pips}p`} | RSI=${c.oversoldRsiM3}</td>
        <td class="mono">${c.useNearestTp ? `NTP(L${c.nearestTpLookbackM3},${c.nearestTpMinRatio})` : 'NoNTP'} | ${c.useTrailing ? `TR ${c.trailStartPips}/${c.trailDistPips}p${c.trailExtendTp ? '+' : ''}` : 'NoTR'} | ${c.useBreakEven ? `BE ${c.beTriggerPips}p` : 'NoBE'}</td>
        <td class="mono">${c.isMetrics.trades}</td>
        <td class="mono">${c.isMetrics.winRate.toFixed(1)}% / ${c.isMetrics.profitFactor.toFixed(2)}</td>
        <td class="mono ${c.isMetrics.netPips >= 0 ? 'text-pos' : 'text-neg'}">${fmtSigned(c.isMetrics.netPips, 'p', 1)}</td>
      </tr>
    `).join('');
    $('#lab-status').firstElementChild.textContent = `Optimizer finished in ${data.latencyMs} ms — review candidates below.`;
  } catch (err) {
    $('#lab-status').firstElementChild.textContent = `Optimizer error: ${err.message}`;
  } finally {
    btn.disabled = false;
    btn.textContent = 'Optimize Pair (IS 2022–24)';
  }
}

async function triggerPortfolioSim() {
  const payload = {
    initialBalance: Number($('#sim-init-bal').value) || 10000,
    reinvestPct: Number($('#sim-reinv').value),
    maxRiskDollars: Number($('#sim-max-risk').value) || 0,
    riskMultiplier: Number($('#sim-risk-mult').value) || 1.0,
    maxAccountSlots: Number($('#sim-slots').value) || 8,
    maxDailyLossPct: Number($('#sim-daily-loss').value),
  };
  try {
    const resp = await fetch('/api/portfolio-sim', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const d = await resp.json();
    if (!resp.ok) throw new Error(d.error || 'Portfolio simulation failed');
    state.lastSimResult = d;
    $('#pf-sim-latency').textContent = `${d.latencyMs} ms`;
    const sd = $('#sim-daily');
    sd.textContent = `${fmtPctLarge(d.avgDailyProfitPct, 2)}/d`;
    sd.className = `kpi-value ${d.avgDailyProfitPct >= 0 ? 'text-pos' : 'text-neg'}`;
    if (state.simUnit === 'USC') {
      $('#sim-daily-sub').textContent = `+${d.avgDailyProfitDollars.toFixed(1)} USC/d (+$${(d.avgDailyProfitDollars / 100).toFixed(2)} USD/d) • Geo ${fmtSigned(d.geoDailyReturnPct, '%', 4)}/d`;
      $('#sim-eq').textContent = `${Math.round(d.finalBalance).toLocaleString('en-US')} USC`;
      $('#sim-ret').textContent = `USD Eq: ${fmtMoney(d.finalBalance / 100)} (${fmtPctLarge(d.returnPct, 1)})`;
    } else {
      $('#sim-daily-sub').textContent = `${fmtCompactMoney(d.avgDailyProfitDollars)}/d • Geo ${fmtSigned(d.geoDailyReturnPct, '%', 4)}/d`;
      $('#sim-eq').textContent = fmtCompactMoney(d.finalBalance);
      $('#sim-ret').textContent = `Return: ${fmtPctLarge(d.returnPct, 1)}`;
    }
    const o26 = $('#sim-oos26');
    o26.textContent = `${fmtSigned(d.oos2025.returnPct, '%', 0)} / ${fmtSigned(d.oos2026.returnPct, '%', 1)}`;
    o26.className = `kpi-value ${d.oos2026.returnPct >= 0 ? 'text-pos' : 'text-neg'}`;
    $('#sim-oos-sub').textContent = `25: ${fmtSigned(d.oos2025.netPips, 'p', 0)} • 26: ${fmtSigned(d.oos2026.netPips, 'p', 0)}`;
    $('#sim-dd').textContent = `${d.maxDdPct.toFixed(2)}%`;
    $('#sim-pips').textContent = `${fmtSigned(d.netPips, 'p', 0)} • ${d.trades.toLocaleString()}t (${d.tradesPerDay}/d)`;
    $('#sim-exits').textContent = `${d.tpTrades}/${d.trailTrades ?? 0}/${d.beTrades}/${d.slTrades}`;
    $('#sim-hold').textContent = `Avg ${d.avgHoldMins}m • MaxCL ${d.maxConsecLosses}`;
    drawPortfolioSimChart();
  } catch (err) {
    $('#pf-sim-latency').textContent = 'ERR';
    announce(`Portfolio simulator error: ${err.message}`);
  }
}

function drawPortfolioSimChart() {
  const d = state.lastSimResult;
  if (!d) return;
  const dark = getEffectiveDark();
  const isCent = state.simUnit === 'USC';
  drawLineChart($('#pf-sim-canvas'), [{
    name: isCent ? 'Live 14-Pair Equity (USC)' : 'Live 14-Pair Equity ($)',
    color: dark ? '#34d399' : '#047857',
    width: 2.3,
    points: (d.equityCurve || []).map((pt) => ({ t: pt.t, y: pt.eq })),
  }], isCent ? '' : '$');
}

function initLab() {
  $('#lab-symbol').addEventListener('change', (e) => {
    populateLabFromOptimal(e.target.value);
    scheduleLiveLabRun();
  });
  $('#lab-preset-ver').addEventListener('change', () => {
    populateLabFromOptimal($('#lab-symbol').value);
    scheduleLiveLabRun();
  });
  $('#lab-gold-pip').addEventListener('change', (e) => {
    const xauPreset = state.report?.symbols?.XAUUSD?.preset;
    if (e.target.value === '0.01') {
      $('#lab-spread').value = 14.0;
      $('#lab-slip').value = 4.0;
      $('#lab-max-atr').value = 85.0;
      $('#lab-min-atr').value = 10.0;
      $('#lab-m1-range').value = 160.0;
    } else {
      $('#lab-spread').value = 1.4;
      $('#lab-slip').value = 0.4;
      $('#lab-max-atr').value = xauPreset?.maxAtrM3Pips ?? 8.2;
      $('#lab-min-atr').value = xauPreset?.minAtrM3Pips ?? 1.0;
      $('#lab-m1-range').value = xauPreset?.maxM1RangePips ?? 18.0;
    }
    scheduleLiveLabRun();
  });
  $('#lab-tier-select').addEventListener('change', (e) => {
    const t = TIER_META[e.target.value];
    if (t) {
      $('#lab-reinvest').value = t.reinvestPct;
      $('#lab-max-risk-usd').value = t.maxRiskDollars;
      scheduleLiveLabRun();
    }
  });
  $('#lab-load-optimal').addEventListener('click', () => {
    populateLabFromOptimal($('#lab-symbol').value);
    triggerLabRun('Loaded optimal preset & running…');
  });

  $('#lab-form').addEventListener('input', (e) => {
    if (e.target && e.target.hasAttribute && e.target.hasAttribute('aria-invalid') && e.target.checkValidity()) {
      e.target.removeAttribute('aria-invalid');
      e.target.classList.remove('user-invalid-fallback');
    }
    if (e.target.id === 'lab-auto-run') return;
    if (e.target.id === 'lab-reinvest' || e.target.id === 'lab-max-risk-usd') syncTierDropdownFromInputs();
    scheduleLiveLabRun();
  });
  $('#lab-form').addEventListener('change', (e) => {
    if (e.target.type === 'checkbox' && e.target.id !== 'lab-auto-run') scheduleLiveLabRun();
  });
  $('#lab-form').addEventListener('submit', (e) => {
    e.preventDefault();
    triggerLabRun('Running full multi-timeframe simulation…', true);
  });
  $('#lab-optimize-btn').addEventListener('click', runLabOptimizer);
  $('#opt-apply-btn').addEventListener('click', () => {
    if (!state.lastOptResult) return;
    const sym = state.lastOptResult.symbol;
    const info = state.report.symbols[sym];
    applyPresetToLabForm(sym, state.lastOptResult.bestParams, info);
    renderLabResult(state.lastOptResult.winnerFull);
    announce('Applied optimized IS parameters to Lab.');
  });

  $('#lab-export-set').addEventListener('click', async () => {
    const payload = readLabPayload();
    const tierVal = $('#lab-tier-select').value;
    try {
      const resp = await fetch('/api/preset/custom', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbol: payload.symbol,
          platform: 'MT5',
          tier: TIER_META[tierVal] ? tierVal : '',
          params: payload,
        }),
      });
      const blob = await resp.blob();
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      const suf = TIER_META[tierVal] ? `_${TIER_META[tierVal].fileTag}` : '_custom';
      a.download = `ApexMTF_${payload.symbol}${suf}.set`;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch (err) {
      announce(`Export failed: ${err.message}`);
    }
  });

  for (const btn of $$('[data-lab-chart-mode]')) {
    btn.addEventListener('click', () => {
      state.labChartMode = btn.dataset.labChartMode;
      for (const b of $$('[data-lab-chart-mode]')) b.setAttribute('aria-pressed', String(b === btn));
      drawLabChart();
    });
  }

  // Starting-Account Quick-Select Chips (10K / 20K / 35K / 50K Cent & $50K Standard)
  for (const btn of $$('[data-sim-acct]')) {
    btn.addEventListener('click', () => {
      const [balStr, kind] = (btn.dataset.simAcct || '10000|cent').split('|');
      state.simUnit = kind === 'cent' ? 'USC' : 'USD';
      $('#sim-init-bal').value = Number(balStr) || 10000;
      $('#sim-tier').value = 'optimum';
      $('#sim-reinv').value = 35;
      $('#sim-max-risk').value = kind === 'usd' ? 20000 : 0;
      $('#sim-risk-mult').value = 1.0;
      $('#sim-slots').value = state.report?.portfolio?.maxAccountSlots || 8;
      $('#sim-daily-loss').value = state.report?.portfolio?.maxDailyLossPct || 4.0;
      for (const b of $$('[data-sim-acct]')) b.setAttribute('aria-pressed', String(b === btn));
      triggerPortfolioSim();
    });
  }

  // Portfolio simulator live controls
  $('#sim-tier').addEventListener('change', (e) => {
    const t = TIER_META[e.target.value];
    if (t) {
      $('#sim-reinv').value = t.reinvestPct;
      $('#sim-max-risk').value = t.maxRiskDollars;
      if (e.target.value === 'ecn100Lot') state.simUnit = 'USD';
    }
    for (const b of $$('[data-sim-acct]')) b.setAttribute('aria-pressed', 'false');
    triggerPortfolioSim();
  });
  for (const id of ['sim-init-bal', 'sim-reinv', 'sim-max-risk', 'sim-risk-mult', 'sim-slots', 'sim-daily-loss']) {
    const el = document.getElementById(id);
    if (el) el.addEventListener('input', () => {
      if (id === 'sim-init-bal' || id === 'sim-reinv' || id === 'sim-max-risk') {
        for (const b of $$('[data-sim-acct]')) b.setAttribute('aria-pressed', 'false');
      }
      clearTimeout(state.simTimer);
      state.simTimer = setTimeout(triggerPortfolioSim, 180);
    });
  }
}

// ---------- EA Downloads & 10K-50K Account / Tier / Symbol Presets ----------
async function loadEaCode(kind) {
  state.codeTab = kind;
  const viewer = $('#code-viewer');
  if (state.codeCache[kind]) { viewer.textContent = state.codeCache[kind]; return; }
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

function renderPresetDownloads() {
  const { accountPresets, masterTiers, symbolPresets } = state.presetsCache;
  const tier = TIER_META[state.dlTier] || TIER_META.optimum;
  const aWrap = $('#account-preset-downloads');
  if (aWrap) {
    aWrap.innerHTML = (accountPresets || []).map((name) => `
      <a class="btn btn-sm btn-primary" href="/api/preset/${encodeURIComponent(name)}" download="${name}" style="justify-content:space-between;">
        <span class="mono">${name}</span>
        <span aria-hidden="true">&darr;</span>
      </a>
    `).join('');
  }
  const mWrap = $('#master-tier-downloads');
  if (mWrap) {
    mWrap.innerHTML = (masterTiers || []).map((name) => `
      <a class="btn btn-sm" href="/api/preset/${encodeURIComponent(name)}" download="${name}" style="justify-content:space-between;">
        <span class="mono">${name}</span>
        <span aria-hidden="true">&darr;</span>
      </a>
    `).join('');
  }
  const sWrap = $('#preset-downloads');
  if (sWrap) {
    sWrap.innerHTML = (symbolPresets || []).map((name) => {
      const dlName = `${name.slice(0, -4)}_${tier.fileTag}.set`;
      const href = `/api/preset/${encodeURIComponent(name)}?tier=${encodeURIComponent(state.dlTier)}`;
      return `
        <a class="btn btn-sm" href="${href}" download="${dlName}" style="justify-content:space-between;">
          <span class="mono">${dlName}</span>
          <span aria-hidden="true">&darr;</span>
        </a>
      `;
    }).join('');
  }
}

async function initPresets() {
  for (const btn of $$('[data-dl-tier]')) {
    btn.addEventListener('click', () => {
      state.dlTier = btn.dataset.dlTier;
      for (const b of $$('[data-dl-tier]')) b.setAttribute('aria-pressed', String(b === btn));
      renderPresetDownloads();
    });
  }
  try {
    const r = await fetch('/api/presets');
    const data = await r.json();
    const all = data.presets || [];
    state.presetsCache.accountPresets = data.accountPresets || all.filter((f) => f.startsWith('ApexMTF_Account_'));
    state.presetsCache.masterTiers = data.masterTiers || all.filter((f) => f.startsWith('ApexMTF_Tier'));
    state.presetsCache.symbolPresets = data.symbolPresets || all.filter((f) => !f.startsWith('ApexMTF_Tier') && !f.startsWith('ApexMTF_Account_'));
    renderPresetDownloads();
  } catch {
    // Non-fatal
  }
}

function redrawAllCharts() {
  renderMainChart();
  const sym = getLedgerSymbol();
  if (state.report && sym && state.report.symbols[sym]) {
    drawHourlyBarChart($('#hourly-canvas'), state.report.symbols[sym].analytics.hourly);
  }
  drawLabChart();
  drawPortfolioSimChart();
}

// ---------- Bootstrap ----------
async function boot() {
  initTheme();
  initTabs();
  initSortableTable('baseline-table');
  initSortableTable('ledger-table');
  initLab();
  initPresets();

  for (const btn of $$('[data-tier-key]')) {
    btn.addEventListener('click', () => {
      state.selectedTier = btn.dataset.tierKey;
      for (const b of $$('[data-tier-key]')) b.setAttribute('aria-pressed', String(b === btn));
      renderOverview();
    });
  }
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

    const sel = $('#lab-symbol');
    if (sel && symEntries.length > 0) {
      sel.innerHTML = symEntries.map(([sym, meta]) => {
        const pSym = state.report?.symbols?.[sym]?.preset;
        const tpsl = pSym ? ` • TP ${pSym.tpPips}/${pSym.slPips}p` : '';
        const pipTxt = sym === 'XAUUSD' ? `Gold Spot${tpsl}` : `${meta.assetClass}${tpsl}`;
        return `<option value="${sym}">${sym} (${pipTxt})</option>`;
      }).join('');
    }
    const maxEnd = symEntries.reduce((acc, [, meta]) => ((meta.endUtc || '').slice(0, 10) > acc ? meta.endUtc.slice(0, 10) : acc), '2026-12-26');
    const labEnd = $('#lab-end');
    if (labEnd) {
      labEnd.max = '2026-12-26';
      labEnd.value = maxEnd >= '2026-12-25' ? '2026-12-26' : maxEnd;
    }

    if (state.report.portfolio && state.report.portfolio.maxAccountSlots) {
      $('#sim-slots').value = state.report.portfolio.maxAccountSlots;
    }

    renderOverview();
    renderArchAndLedger();
    populateLabFromOptimal('EURUSD');
    state.booted = true;
    // Warm up live portfolio simulator and initial Lab evaluation on load
    triggerPortfolioSim();
    triggerLabRun('Initial live evaluation…');
  } catch (err) {
    $('#pf-trades').textContent = 'ERR';
    announce(`Failed loading benchmark report: ${err.message}`);
  }
}

boot();
