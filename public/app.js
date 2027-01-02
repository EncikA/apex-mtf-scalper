'use strict';

const TIER_META = {
  optimum: {
    id: 6,
    label: 'True Daily Low-DD Vault ($7/lot • DD Throttle)',
    fileTag: 'OptLowDDVault',
    reinvestPct: 65.0,
    maxRiskDollars: 0.0,
    riskMultiplier: 1.0,
    maxAccountSlots: 8,
    maxPerCurrencySlots: 3,
    maxDailyLossPct: 3.0,
    useDdThrottle: true,
  },
  propSafe: {
    id: 8,
    label: 'Prop-Safe Ultra-Low DD (<10% DD • 2/Ccy • $7/lot)',
    fileTag: 'PropSafeLowDD',
    reinvestPct: 50.0,
    maxRiskDollars: 0.0,
    riskMultiplier: 0.55,
    maxAccountSlots: 6,
    maxPerCurrencySlots: 2,
    maxDailyLossPct: 2.5,
    useDdThrottle: true,
  },
  turboV8: {
    id: 7,
    label: 'v8-Turbo Max Compound (100% • 1.85x Risk • 10 Slots)',
    fileTag: 'v8Turbo100',
    reinvestPct: 100.0,
    maxRiskDollars: 0.0,
    riskMultiplier: 1.85,
    maxAccountSlots: 10,
    maxPerCurrencySlots: 4,
    maxDailyLossPct: 5.5,
    useDdThrottle: false,
  },
  full100: { id: 1, label: 'Full Compound (100% • DD Throttle)', fileTag: 'Full100', reinvestPct: 100.0, maxRiskDollars: 0.0, riskMultiplier: 1.0, maxAccountSlots: 8, maxPerCurrencySlots: 3, maxDailyLossPct: 3.0, useDdThrottle: true },
  ecn100Lot: { id: 2, label: 'ECN 100-Lot Cap ($20k/tr)', fileTag: 'ECN100Lot', reinvestPct: 100.0, maxRiskDollars: 20000.0, riskMultiplier: 1.0, maxAccountSlots: 8, maxPerCurrencySlots: 3, maxDailyLossPct: 3.0, useDdThrottle: true },
  half50: { id: 3, label: 'Half-Kelly (50%)', fileTag: 'Half50', reinvestPct: 50.0, maxRiskDollars: 0.0, riskMultiplier: 1.0, maxAccountSlots: 8, maxPerCurrencySlots: 3, maxDailyLossPct: 3.0, useDdThrottle: true },
  vault20: { id: 4, label: 'Profit-Vault (20%)', fileTag: 'Vault20', reinvestPct: 20.0, maxRiskDollars: 0.0, riskMultiplier: 1.0, maxAccountSlots: 8, maxPerCurrencySlots: 3, maxDailyLossPct: 3.0, useDdThrottle: true },
  fixed0: { id: 5, label: 'Fixed-Base (0%)', fileTag: 'Fixed0', reinvestPct: 0.0, maxRiskDollars: 0.0, riskMultiplier: 1.0, maxAccountSlots: 8, maxPerCurrencySlots: 3, maxDailyLossPct: 3.0, useDdThrottle: true },
};

const VERSION_ORDER = ['v12.0', 'v11.1', 'v11.0', 'v10.1', 'v10.0', 'v9.0', 'v8.0', 'v7.0', 'v6.0'];
const TIER_SELECT_ORDER = ['optimum', 'propSafe', 'turboV8', 'vault20', 'half50', 'ecn100Lot', 'full100', 'fixed0'];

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
  versionsData: null,
  selectedVersionId: 'v12.0',
  versionFilesOpen: true,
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
  presetsCache: { accountPresets: [], masterTiers: [], universalPresets: [], brokerPresets: [], symbolPresets: [] },
  labRunning: false,
  labPending: false,
  labTimer: null,
  simTimer: null,
  booted: false,
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

let activateMainTab = () => {};

function escapeHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function verIdToDomId(verId) {
  return `vtab-${String(verId || '').replace(/[^a-zA-Z0-9_-]/g, '-')}`;
}

function fmtVersionTabStat(num) {
  const v = Number(num) || 0;
  const sign = v > 0 ? '+' : '';
  if (Math.abs(v) >= 100) {
    return `${sign}${new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(Math.round(v))}%/d`;
  }
  return `${sign}${v.toFixed(2)}%/d`;
}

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

// ---------- Primary Terminal Accessible Tabs ----------
function initTabs() {
  const tablist = $('#main-tablist');
  if (!tablist) return;
  const tabs = Array.from(tablist.querySelectorAll('[role="tab"]'));
  const panels = ['#panel-overview', '#panel-lab', '#panel-arch', '#panel-ea']
    .map((sel) => $(sel))
    .filter(Boolean);

  function selectTab(tab, focusTab = false) {
    if (!tab) return;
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

  activateMainTab = (tabId, focusTab = false) => {
    const target = tabs.find((t) => t.id === tabId);
    if (target) selectTab(target, focusTab);
  };

  for (const t of tabs) {
    const isSel = t.getAttribute('aria-selected') === 'true';
    if (!('focusGroup' in HTMLElement.prototype)) t.tabIndex = isSel ? 0 : -1;
    t.addEventListener('click', () => selectTab(t));
  }
  for (const p of panels) {
    p.addEventListener('beforematch', () => {
      const owner = document.getElementById(p.getAttribute('aria-labelledby'));
      if (owner && tabs.includes(owner)) selectTab(owner);
    });
  }
  tablist.addEventListener('keydown', (e) => {
    const curIdx = tabs.indexOf(document.activeElement);
    if (curIdx < 0) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); selectTab(tabs[(curIdx + 1) % tabs.length], true); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); selectTab(tabs[(curIdx - 1 + tabs.length) % tabs.length], true); }
    else if (e.key === 'Home') { e.preventDefault(); selectTab(tabs[0], true); }
    else if (e.key === 'End') { e.preventDefault(); selectTab(tabs[tabs.length - 1], true); }
  });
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
function setSelectedOverviewTier(tierKey) {
  if (!tierKey || !TIER_META[tierKey]) return;
  state.selectedTier = tierKey;
  renderOverview();
}

function syncTierMetaFromReport() {
  const pf = state.report?.portfolio;
  if (!pf) return;
  const defReinv = Number(pf.reinvestPct ?? 65);
  const defSlots = Number(pf.maxAccountSlots ?? 8);
  const defCcy = Number(pf.maxPerCurrencySlots ?? 3);
  const defDl = Number(pf.maxDailyLossPct ?? 3.0);
  TIER_META.optimum.reinvestPct = defReinv;
  TIER_META.optimum.maxAccountSlots = defSlots;
  TIER_META.optimum.maxPerCurrencySlots = defCcy;
  TIER_META.optimum.maxDailyLossPct = defDl;
  for (const k of ['full100', 'ecn100Lot', 'half50', 'vault20', 'fixed0']) {
    TIER_META[k].maxAccountSlots = defSlots;
    TIER_META[k].maxPerCurrencySlots = defCcy;
    TIER_META[k].maxDailyLossPct = defDl;
  }
}

function renderOverview() {
  const rep = state.report;
  if (!rep) return;

  const pf = rep.portfolio;
  const tier = getActivePortfolioTier() || pf;
  const tierMeta = TIER_META[state.selectedTier] || TIER_META.optimum;
  const tierLabel = tier.label || tierMeta.label || 'True Daily Low-DD Vault';
  const effSlots = tier.maxAccountSlots ?? tierMeta.maxAccountSlots ?? pf.maxAccountSlots ?? 8;
  const effCcy = tier.maxPerCurrencySlots ?? tierMeta.maxPerCurrencySlots ?? pf.maxPerCurrencySlots ?? 3;
  const commUsd = Number(tier.commissionPerLotUsd ?? pf.commissionPerLotUsd ?? 7.0);

  for (const b of $$('[data-tier-key]')) {
    b.setAttribute('aria-pressed', String(b.dataset.tierKey === state.selectedTier));
  }
  for (const b of $$('[data-activate-tier]')) {
    b.setAttribute('aria-pressed', String(b.dataset.activateTier === state.selectedTier));
  }
  const spVault = $('#spotlight-vault');
  if (spVault) spVault.classList.toggle('active', state.selectedTier === 'optimum');
  const spProp = $('#spotlight-prop');
  if (spProp) spProp.classList.toggle('active', state.selectedTier === 'propSafe');
  const spTurbo = $('#spotlight-turbo');
  if (spTurbo) spTurbo.classList.toggle('active', state.selectedTier === 'turboV8');

  // Hydrate 3-Engine True Daily Low-DD / Prop-Safe / v8-Turbo Spotlight Bridge
  const sigPill = $('#bridge-signal-pill');
  if (sigPill) {
    sigPill.textContent = `Net of $${commUsd.toFixed(2)}/Lot • ${fmtSigned(pf.netPips ?? 0, 'p', 1)} • ${Number(pf.winRate ?? 0).toFixed(2)}% WR • PF ${Number(pf.profitFactor ?? 0).toFixed(2)}`;
  }
  const tVault = (pf.tiers && pf.tiers.optimum) || pf;
  if (tVault) {
    const elVd = $('#bridge-vault-geod');
    if (elVd) elVd.textContent = `${fmtSigned(tVault.geoDailyReturnPct ?? 0, '%/d', 3)} (Arith ${fmtPctLarge(tVault.avgDailyProfitPct ?? 0, 2)}/d)`;
    const elVeq = $('#bridge-vault-eq');
    if (elVeq) elVeq.textContent = `$10k → ${fmtCompactMoney(tVault.finalBalance)}`;
    const elVdd = $('#bridge-vault-dd');
    if (elVdd) elVdd.textContent = `${Number(tVault.maxDdPct).toFixed(2)}% (Calmar ${Number(tVault.calmarRatio ?? 0).toFixed(2)})`;
    const elVgr = $('#bridge-vault-green');
    if (elVgr) elVgr.textContent = `${Number(tVault.profitableActiveDaysPct ?? 0).toFixed(1)}% D / ${Number(tVault.profitableMonthsPct ?? 0).toFixed(1)}% Mo`;
  }
  const tProp = pf.tiers && pf.tiers.propSafe;
  if (tProp) {
    const elPd = $('#bridge-prop-geod');
    if (elPd) elPd.textContent = `${fmtSigned(tProp.geoDailyReturnPct ?? 0, '%/d', 3)} (CAGR ${fmtSigned(tProp.cagrPct ?? 0, '%', 1)})`;
    const elPeq = $('#bridge-prop-eq');
    if (elPeq) elPeq.textContent = `$10k → ${fmtCompactMoney(tProp.finalBalance)}`;
    const elPdd = $('#bridge-prop-dd');
    if (elPdd) elPdd.textContent = `${Number(tProp.maxDdPct).toFixed(2)}% (<10% Prop)`;
    const elPw = $('#bridge-prop-worst');
    if (elPw) elPw.textContent = `${fmtSigned(tProp.worstDayPct ?? 0, '%', 2)} / ${Number(tProp.calmarRatio ?? 0).toFixed(2)}`;
  }
  const tTurbo = pf.tiers && pf.tiers.turboV8;
  if (tTurbo) {
    const elTd = $('#bridge-turbo-daily');
    if (elTd) elTd.textContent = `${fmtSigned(tTurbo.geoDailyReturnPct ?? 0, '%/d', 3)} (Arith ${fmtPctLarge(tTurbo.avgDailyProfitPct ?? 0, 1)}/d)`;
    const elTeq = $('#bridge-turbo-eq');
    if (elTeq) elTeq.textContent = `$10k → ${fmtCompactMoney(tTurbo.finalBalance)}`;
    const elTdd = $('#bridge-turbo-dd');
    if (elTdd) elTdd.textContent = `${Number(tTurbo.maxDdPct).toFixed(2)}% (Worst ${fmtSigned(tTurbo.worstDayPct ?? 0, '%', 1)})`;
    const elToos = $('#bridge-turbo-oos');
    if (elToos && tTurbo.oos2025 && tTurbo.oos2026) {
      elToos.textContent = `${fmtPctLarge(tTurbo.oos2025.returnPct, 1)} / ${fmtPctLarge(tTurbo.oos2026.returnPct, 1)}`;
    }
  }
  const formulaEl = $('#profit-bridge-formula');
  if (formulaEl && tVault && tProp) {
    formulaEl.innerHTML =
      `<strong>True Daily Gain vs Arithmetic Avg (Net of $${commUsd.toFixed(2)}/Lot):</strong> ` +
      `True Daily Compounded Gain = <code>(Final/Start)^(1/${pf.tradingDays || 1298}) - 1</code>. ` +
      `<strong>Tier 6 Flagship</strong> compounds <code>${fmtSigned(tVault.geoDailyReturnPct ?? 0, '%/d', 4)}</code> (<code>${fmtPctLarge(tVault.cagrPct ?? 0, 1)}</code> CAGR, MaxDD <code>${Number(tVault.maxDdPct).toFixed(2)}%</code>, <code>${Number(tVault.maxPerCurrencySlots ?? 3)}/ccy</code> cap, DD Throttle ON) | ` +
      `<strong>Tier 8 Prop-Safe</strong> caps MaxDD at <code>${Number(tProp.maxDdPct).toFixed(2)}%</code> &amp; worst day at <code>${fmtSigned(tProp.worstDayPct ?? 0, '%', 2)}</code> | ` +
      `Total <code>$${commUsd.toFixed(2)}/lot</code> ECN commission already deducted: <code>${fmtCompactMoney(tier.totalCommissionUsd ?? pf.totalCommissionUsd ?? 0)}</code> across <code>${Number(tier.totalLotsTraded ?? pf.totalLotsTraded ?? 0).toLocaleString()}</code> lots.`;
  }

  // 6 Main Portfolio KPIs
  const pfGeoEl = $('#pf-geod');
  if (pfGeoEl) {
    pfGeoEl.textContent = `${fmtSigned(tier.geoDailyReturnPct ?? 0, '%/d', 4)}`;
    pfGeoEl.className = `kpi-value ${(tier.geoDailyReturnPct ?? 0) >= 0 ? 'text-pos' : 'text-neg'}`;
  }
  const pfGeoNote = $('#pf-geod-note');
  if (pfGeoNote) {
    pfGeoNote.textContent = `Mean Active ${fmtSigned(tier.meanActiveDayPct ?? 0, '%', 3)} • Arith ${fmtPctLarge(tier.avgDailyProfitPct ?? 0, 2)}/d • CAGR ${fmtSigned(tier.cagrPct ?? 0, '%', 1)}`;
  }

  const pfRetEl = $('#pf-ret');
  if (pfRetEl) {
    pfRetEl.textContent = fmtPctLarge(tier.netReturnPct ?? tier.returnPct ?? 0, 1);
    pfRetEl.className = `kpi-value ${(tier.netReturnPct ?? tier.returnPct ?? 0) >= 0 ? 'text-pos' : 'text-neg'}`;
  }
  if ($('#pf-eq')) $('#pf-eq').textContent = fmtCompactMoney(tier.finalBalance ?? 0);

  if ($('#pf-dd')) {
    $('#pf-dd').textContent = `${Number(tier.maxDdPct ?? 0).toFixed(2)}%`;
    $('#pf-dd').className = `kpi-value ${Number(tier.maxDdPct ?? 0) <= 15 ? 'text-pos' : ''}`;
  }
  if ($('#pf-worst-calmar')) {
    $('#pf-worst-calmar').textContent = `Worst Day ${fmtSigned(tier.worstDayPct ?? 0, '%', 2)} • Calmar ${Number(tier.calmarRatio ?? 0).toFixed(2)} • ${effSlots} slots / ${effCcy} ccy`;
  }

  if ($('#pf-green')) {
    $('#pf-green').textContent = `${Number(tier.profitableActiveDaysPct ?? 0).toFixed(1)}% / ${Number(tier.profitableMonthsPct ?? 0).toFixed(1)}%`;
  }
  if ($('#pf-green-note')) {
    $('#pf-green-note').textContent = `${tier.profitableMonths ?? '—'}/${tier.totalMonths ?? 60} Green Months • Net ${fmtSigned(tier.netPips ?? pf.netPips, 'p', 0)}`;
  }

  const pfOosEl = $('#pf-oos');
  if (pfOosEl) {
    pfOosEl.textContent = fmtPctLarge(tier.oosReturnPct ?? 0, 1);
    pfOosEl.className = `kpi-value ${(tier.oosReturnPct ?? 0) >= 0 ? 'text-pos' : 'text-neg'}`;
  }
  const o25 = tier.oos2025 ? `25:${fmtPctLarge(tier.oos2025.returnPct, 1)}` : '';
  const o26 = tier.oos2026 ? `26:${fmtPctLarge(tier.oos2026.returnPct, 1)}` : '';
  if ($('#pf-oos-note')) {
    $('#pf-oos-note').textContent = `${fmtSigned(tier.oosNetPips ?? ((tier.oos2025?.netPips || 0) + (tier.oos2026?.netPips || 0)), 'p', 0)} / ${(tier.oosTrades ?? ((tier.oos2025?.trades || 0) + (tier.oos2026?.trades || 0))).toLocaleString()}t (${o25}, ${o26})`;
  }

  if ($('#pf-pf')) $('#pf-pf').textContent = Number(tier.profitFactor ?? pf.profitFactor).toFixed(2);
  if ($('#pf-wr')) $('#pf-wr').textContent = `${Number(tier.winRate ?? pf.winRate).toFixed(1)}%`;
  if ($('#pf-trades')) $('#pf-trades').textContent = `${Number(tier.trades ?? pf.trades).toLocaleString()} (${Number(tier.tradesPerDay ?? pf.tradesPerDay ?? 0).toFixed(1)}/d)`;
  if ($('#pf-comm')) $('#pf-comm').textContent = fmtCompactMoney(tier.totalCommissionUsd ?? pf.totalCommissionUsd ?? 0);

  // $7/Lot Commission Rules + Broker Time + Universal Symbols Callout
  const commNote = $('#commission-rules-note');
  if (commNote) {
    const cm = rep.commissionModel || {};
    const rc = rep.riskCalibration || {};
    commNote.textContent =
      ` Rule 1 (Exact -1.00R Sizing): lots = riskMoney / (slLossPerLot + $${Number(cm.commissionPerLotUsd ?? 7).toFixed(2)}) — auto-scales to 7.0 USC/Cent lot on Cent accounts. ` +
      `Rule 2 (Comm-Aware BE/Trail): Break-Even & Trailing SL floors automatically add $7/lot commission pips (0.55p–1.01p) so locked exits always close net-positive. ` +
      `Rule 3 (22% Edge Guard): skips any entry where (rawSpread + commission) > ${cm.maxCostPctOfTp ?? 22}% of effective TP. ` +
      `Rule 4 (Broker Time & Universal): Auto-GMT live + Tester US Auto-DST + MT5 SymbolInfoSessionTrade + ${cm.rolloverBlackoutUtc || '21:55-22:05 UTC (23:55-00:05 GMT+2)'} rollover pause + Currency Cap (${rc.maxPerCurrencySlots ?? 3}/ccy) + DD Throttle (3%/5%/8% DD) + Universal auto-symbol resolution across all 57 .set files.`;
  }

  // Headline badge & dynamic page title
  const syms = Object.keys(rep.symbols || {});
  const fullPos = syms.filter((s) => rep.symbols[s].full.netPips > 0).length;
  const oosPos = syms.filter((s) => rep.symbols[s].outOfSample.netPips > 0).length;
  const verLabel = rep.version || '12.0';
  const hb = $('#headline-badge');
  if (hb) {
    hb.textContent = `${fullPos}/${syms.length} 5Y Profitable (${oosPos}/${syms.length} OOS) • Net of $${commUsd.toFixed(0)}/Lot • True Daily ${fmtSigned(tier.geoDailyReturnPct ?? 0, '%/d', 3)} (${Number(tier.maxDdPct ?? 0).toFixed(2)}% DD)`;
  }
  document.title = `Apex MTF Scalper v${verLabel} — ${fullPos}/${syms.length} 5Y Profitable • $7/Lot ECN • True Daily Low-DD & 57 .set Hub`;

  // 8 Shared-Signal Risk Tiers Callout
  const compNote = $('#compounding-note');
  if (compNote && pf.tiers) {
    const tOpt = pf.tiers.optimum || pf;
    const tPr = pf.tiers.propSafe;
    const tTurbo7 = pf.tiers.turboV8;
    const t1 = pf.tiers.full100 || pf;
    const t2 = pf.tiers.ecn100Lot;
    const t3 = pf.tiers.half50;
    const t4 = pf.tiers.vault20;
    const t5 = pf.tiers.fixed0;
    const parts = [
      ` Tier 6 Flagship Low-DD Vault (${Number(tOpt.reinvestPct ?? 65).toFixed(0)}% Reinvest, ${tOpt.maxPerCurrencySlots ?? 3}/ccy, DD Throttle) → ${fmtCompactMoney(tOpt.finalBalance)} (Geo ${fmtSigned(tOpt.geoDailyReturnPct ?? 0, '%/d', 3)}, MaxDD ${tOpt.maxDdPct.toFixed(2)}%, Calmar ${Number(tOpt.calmarRatio ?? 0).toFixed(2)}).`,
    ];
    if (tPr) parts.push(`Tier 8 Prop-Safe (0.55×, 6 slots, 2/ccy) → ${fmtCompactMoney(tPr.finalBalance)} (Geo ${fmtSigned(tPr.geoDailyReturnPct ?? 0, '%/d', 3)}, MaxDD ${tPr.maxDdPct.toFixed(2)}%, WorstDay ${fmtSigned(tPr.worstDayPct ?? 0, '%', 2)}).`);
    if (tTurbo7) parts.push(`Tier 7 v8-Turbo (100%, 1.85×, 10 slots) → ${fmtCompactMoney(tTurbo7.finalBalance)} (Geo ${fmtSigned(tTurbo7.geoDailyReturnPct ?? 0, '%/d', 3)}, Arith ${fmtPctLarge(tTurbo7.avgDailyProfitPct, 1)}/d, MaxDD ${tTurbo7.maxDdPct.toFixed(2)}%).`);
    if (t4) parts.push(`Profit-Vault 20% → ${fmtCompactMoney(t4.finalBalance)} (DD ${t4.maxDdPct.toFixed(2)}%).`);
    if (t3) parts.push(`Half-Kelly 50% → ${fmtCompactMoney(t3.finalBalance)} (DD ${t3.maxDdPct.toFixed(2)}%).`);
    if (t2) parts.push(`ECN 100-Lot Cap → ${fmtCompactMoney(t2.finalBalance)} (DD ${t2.maxDdPct.toFixed(2)}%).`);
    if (t1) parts.push(`Full 100% → ${fmtCompactMoney(t1.finalBalance)} (DD ${t1.maxDdPct.toFixed(2)}%).`);
    if (t5) parts.push(`Fixed-Base 0% → ${fmtCompactMoney(t5.finalBalance)} (DD ${t5.maxDdPct.toFixed(2)}%).`);
    compNote.textContent = parts.join(' ');
  }

  // Cards: Portfolio card first, then all 14 symbols with distinct per-pair TP/SL & $7/lot comm pips
  const cardsWrap = $('#pair-cards');
  cardsWrap.innerHTML = '';

  const pBtn = document.createElement('button');
  pBtn.type = 'button';
  pBtn.className = `pair-card portfolio-card${state.selectedSym === '__PORTFOLIO__' ? ' active' : ''}`;
  pBtn.setAttribute('aria-pressed', String(state.selectedSym === '__PORTFOLIO__'));
  pBtn.innerHTML = `
    <div class="pair-top">
      <span class="pair-sym">★ 14-Pair Portfolio</span>
      <span class="pill pill-pos">PF ${Number(tier.profitFactor ?? pf.profitFactor).toFixed(2)}</span>
    </div>
    <div class="pair-metrics">
      <div><span>True Daily</span><strong class="${(tier.geoDailyReturnPct ?? 0) >= 0 ? 'text-pos' : 'text-neg'}">${fmtSigned(tier.geoDailyReturnPct ?? 0, '%', 3)}</strong></div>
      <div><span>Final ($)</span><strong>${fmtCompactMoney(tier.finalBalance)}</strong></div>
      <div><span>Max DD</span><strong>${Number(tier.maxDdPct).toFixed(1)}%</strong></div>
    </div>
    <div class="pair-split">
      <span class="${tier.oos2025.returnPct >= 0 ? 'text-pos' : 'text-neg'}">2025: ${fmtPctLarge(tier.oos2025.returnPct, 1)}</span>
      <span class="${tier.oos2026.returnPct >= 0 ? 'text-pos' : 'text-neg'}">2026: ${fmtPctLarge(tier.oos2026.returnPct, 1)}</span>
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
    const commP = info.commissionPipsAt7Usd !== undefined ? ` • $7=${Number(info.commissionPipsAt7Usd).toFixed(2)}p` : '';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `pair-card${state.selectedSym === sym ? ' active' : ''}`;
    btn.setAttribute('aria-pressed', String(state.selectedSym === sym));
    btn.innerHTML = `
      <div class="pair-top">
        <span class="pair-sym">${sym} <small class="mono" style="font-weight:500;opacity:0.84;font-size:0.70rem;">${info.preset.tpPips}/${info.preset.slPips}p${commP}</small></span>
        <span class="pill ${f.netPips >= 0 ? 'pill-pos' : 'pill-neg'}">${f.netPips >= 0 ? '▲' : '▼'} PF ${f.profitFactor.toFixed(2)}</span>
      </div>
      <div class="pair-metrics">
        <div><span>Net Pips</span><strong class="${f.netPips >= 0 ? 'text-pos' : 'text-neg'}">${fmtSigned(f.netPips, 'p', 0)}</strong></div>
        <div><span>Trades</span><strong>${f.trades.toLocaleString()} (${(f.tradesPerDay ?? 0).toFixed(2)}/d)</strong></div>
        <div><span>Max DD</span><strong>${Number(f.maxDdPct ?? 0).toFixed(1)}%</strong></div>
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
      ` On $0.10/pip net of $7/lot (${xau.preset.tpPips}p TP = $${xTpUsd} / ${xau.preset.slPips}p SL = $${xSlUsd} + Nearest-TP ${xau.full.nearestTpSnaps || 0} snaps, adaptive ${xau.preset.maxAtrM3Bps || 0} bps ATR gate), XAUUSD achieved ${xau.full.trades} trades (${(xau.full.tradesPerDay ?? 0).toFixed(2)}/d, ${xau.full.activeHours ?? 0}/24h UTC, OOS 2025–26: ${xau.outOfSample.trades}t / ${fmtSigned(xau.outOfSample.netPips, 'p', 0)}), WR ${xau.full.winRate}%, PF ${xau.full.profitFactor}, Net ${fmtSigned(xau.full.netPips, 'p', 0)}. ` +
      `On $0.01/pip (TP $${xTp001} / SL $${xSl001}), Raw spread + slip + $7/lot ($${a.roundTripCostDollars.toFixed(2)}) consumes ${a.costToTpPct}% of TP (which v12 Rule 3's 22% Cost-to-TP Guard blocks automatically!), yielding ${a.metrics.trades} trades (${fmtSigned(a.metrics.netPips, 'p', 0)}) when unguarded. Always run Gold with GOLD_PIP_010.`;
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
  const preferredOrder = [
    '10k_cent', '10k_cent_prop', '10k_cent_turbo', '20k_cent', '35k_cent', '50k_cent', '100k_cent',
    '500_std', '1k_std', '5k_std', '10k_std', '25k_std_prop', '50k_std', '100k_std_prop',
  ];
  const extraKeys = Object.keys(accts).filter((k) => !preferredOrder.includes(k));
  const order = [...preferredOrder, ...extraKeys];
  tb.innerHTML = order.map((k) => {
    const a = accts[k];
    if (!a) return '';
    const isCent = a.unit === 'USC';
    const startTxt = isCent
      ? `${Number(a.initialUnits).toLocaleString('en-US')} USC ($${Number(a.initialUsd).toLocaleString('en-US')})`
      : `$${Number(a.initialUsd).toLocaleString('en-US')} USD`;
    const finalTxt = isCent
      ? `${Math.round(a.finalUnits).toLocaleString('en-US')} USC (${fmtCompactMoney(a.finalUsd)})`
      : `${fmtCompactMoney(a.finalUsd)} (${fmtPctLarge(a.netReturnPct, 1)})`;
    const geoTxt = a.geoDailyReturnPct !== undefined
      ? `<strong>${fmtSigned(a.geoDailyReturnPct, '%/d', 3)}</strong> <small style="opacity:0.78;">(${fmtPctLarge(a.avgDailyProfitPct, 2)}/d)</small>`
      : `${fmtPctLarge(a.avgDailyProfitPct, 2)}/d`;
    const ddTxt = `<strong>${Number(a.maxDdPct).toFixed(2)}%</strong>` +
      (a.worstDayPct !== undefined ? ` <small style="opacity:0.78;">(${fmtSigned(a.worstDayPct, '%', 1)})</small>` : '');
    const greenTxt = a.profitableActiveDaysPct !== undefined
      ? `${Number(a.profitableActiveDaysPct).toFixed(1)}% / ${Number(a.profitableMonthsPct ?? 0).toFixed(0)}%`
      : '—';
    const commTxt = a.totalCommissionUsd !== undefined ? fmtCompactMoney(a.totalCommissionUsd) : '—';
    const href = `/api/preset/${encodeURIComponent(a.presetFile)}`;
    const btnCls = a.tierMode === 'propSafe' ? 'btn btn-sm' : a.tierMode === 'turboV8' ? 'btn btn-sm btn-gold' : 'btn btn-sm btn-primary';
    return `<tr>
      <td><strong>${escapeHtml(a.label)}</strong></td>
      <td class="mono">${startTxt}</td>
      <td class="mono text-pos"><strong>${finalTxt}</strong></td>
      <td class="mono text-pos">${geoTxt}</td>
      <td class="mono ${Number(a.maxDdPct) <= 10.0 ? 'text-pos' : ''}">${ddTxt}</td>
      <td class="mono">${greenTxt}</td>
      <td class="mono">${commTxt}</td>
      <td><a class="${btnCls}" href="${href}" download="${escapeHtml(a.presetFile)}"><span class="mono">${escapeHtml(a.presetFile)}</span> &darr;</a></td>
    </tr>`;
  }).join('');
}

function renderVersionHistory() {
  const tb = $('#version-history-tbody');
  if (!tb || !state.report) return;
  const rows = state.report.versionHistory || [];
  const activeVer = `v${state.report.version || '12.0'}`;
  tb.innerHTML = rows.map((r) => {
    const isCur = r.version === activeVer;
    const dailyCell = r.geoDailyReturnPct !== undefined
      ? `<strong>${fmtSigned(r.geoDailyReturnPct, '%/d', 3)}</strong> <small style="opacity:0.78;">(${fmtPctLarge(r.avgDailyProfitPct, 2)}/d)</small>`
      : `${fmtPctLarge(r.avgDailyProfitPct, 2)}/d`;
    return `<tr style="${isCur ? 'background:var(--accent-soft);font-weight:600;' : ''}">
      <td class="mono"><strong>${escapeHtml(r.version)}</strong></td>
      <td>${escapeHtml(r.sizing)}</td>
      <td class="mono">${r.slotsCap}</td>
      <td class="mono">${escapeHtml(r.pairs5yIsOos)}</td>
      <td class="mono">${Number(r.trades).toLocaleString()}</td>
      <td class="mono">${Number(r.winRate).toFixed(2)}% / ${Number(r.profitFactor).toFixed(2)}</td>
      <td class="mono text-pos">${fmtSigned(r.netPips, 'p', 1)}</td>
      <td class="mono text-pos">${dailyCell}</td>
      <td class="mono">${Number(r.maxDdPct).toFixed(2)}%</td>
      <td class="mono"><span class="${r.oos2025ReturnPct >= 0 ? 'text-pos' : 'text-neg'}">${fmtPctLarge(r.oos2025ReturnPct, 1)}</span> / <span class="${r.oos2026ReturnPct >= 0 ? 'text-pos' : 'text-neg'}">${fmtPctLarge(r.oos2026ReturnPct, 1)}</span></td>
      <td style="white-space:normal;min-inline-size:210px;">${escapeHtml(r.keyUpgrade)}</td>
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
  const slCapLabel = isPortfolio ? 'Capped -1.00R SL' : `Capped -${symPreset?.slPips ?? 20}p SL`;
  const pfLossCap = TIER_META[state.selectedTier]?.maxDailyLossPct ?? state.report?.portfolio?.maxDailyLossPct ?? 3.0;
  $('#exit-anatomy-scope').textContent = scopeLabel;
  $('#exit-seg-tp').style.inlineSize = `${tpPct.toFixed(1)}%`;
  const trSeg = $('#exit-seg-trail');
  if (trSeg) trSeg.style.inlineSize = `${trPct.toFixed(1)}%`;
  $('#exit-seg-be').style.inlineSize = `${bePct.toFixed(1)}%`;
  $('#exit-seg-sl').style.inlineSize = `${slPct.toFixed(1)}%`;
  $('#exit-stats').innerHTML = `
    <div class="exit-stat"><span>TP / Near-TP Wins</span><strong class="text-pos">${tp.toLocaleString()} (${tpPct.toFixed(1)}%)${nearestSnaps > 0 ? ` · ${nearestSnaps.toLocaleString()} snaps` : ''}</strong></div>
    <div class="exit-stat"><span>Comm-Aware Trail Wins</span><strong class="text-accent">${trail.toLocaleString()} (${trPct.toFixed(1)}%)</strong></div>
    <div class="exit-stat"><span>Comm-Aware BE Locked</span><strong style="color:var(--warn);">${be.toLocaleString()} (${bePct.toFixed(1)}%)</strong></div>
    <div class="exit-stat"><span>${slCapLabel}</span><strong class="text-neg">${sl.toLocaleString()} (${slPct.toFixed(1)}%)</strong></div>
    <div class="exit-stat"><span>Avg Hold / ReEntry</span><strong>${Number(avgHoldMins || 0).toFixed(1)}m${reEntries > 0 ? ` · ${reEntries.toLocaleString()} re` : ''}</strong></div>
    <div class="exit-stat"><span>Max Consec. Losses</span><strong>${maxConsec ?? '—'} trades</strong></div>
  `;
  const tpSlIntro = isPortfolio
    ? `Every pair trades its own IS-calibrated empirical TP/SL net of $7.00/lot ECN commission with Causal Nearest-TP snap, commission-aware BE/Trail floors, Currency-Exposure Cap, DD-Adaptive Risk Throttle, zero martingale, and a ${Number(pfLossCap).toFixed(1)}% daily loss circuit breaker.`
    : `${state.selectedSym} uses an IS-calibrated +${symPreset?.tpPips ?? 30}p base TP and -${symPreset?.slPips ?? 20}p hard SL net of $7.00/lot commission, snapping TP inside closed M3 swing pivots (${nearestSnaps.toLocaleString()} Nearest-TP snaps, L=${symPreset?.nearestTpLookbackM3 ?? 20}, minRatio=${symPreset?.nearestTpMinRatio ?? 0.68}) with a ${symPreset?.maxDailyLossPct ?? 3.0}% daily loss circuit breaker.`;
  $('#exit-anatomy-note').textContent =
    `Does equity drop continuously while trading? No. ${tpSlIntro} ` +
    `On ${scopeLabel}, ${winProfPct.toFixed(1)}% of all ${total.toLocaleString()} closed trades finished in profit after $7/lot commission (${tp.toLocaleString()} TP/Nearest-TP + ${trail.toLocaleString()} Comm-Aware Trailing SL + ${be.toLocaleString()} Comm-Aware Break-Even) while ${slPct.toFixed(1)}% closed at the exact -1.00R stop.`;
}

function renderSelectedDetails() {
  const rep = state.report;
  if (!rep) return;

  if (state.selectedSym === '__PORTFOLIO__') {
    const tier = getActivePortfolioTier() || rep.portfolio;
    const tierMeta = TIER_META[state.selectedTier] || TIER_META.optimum;
    const rc = rep.riskCalibration || {};
    const effSlots = tier.maxAccountSlots ?? tierMeta.maxAccountSlots ?? rep.portfolio.maxAccountSlots ?? 8;
    const effCcy = tier.maxPerCurrencySlots ?? tierMeta.maxPerCurrencySlots ?? rep.portfolio.maxPerCurrencySlots ?? 3;
    const effMult = tier.riskMultiplier ?? tierMeta.riskMultiplier ?? 1.0;
    const effBaseRisk = Number(rc.baseRiskPct || 0.85) * effMult;
    $('#selected-pair-subtitle').textContent =
      `14-Pair Shared Account • ${tier.label || tierMeta.label} • ${effSlots} max slots • ${effCcy}/ccy cap • DD Throttle ${tier.useDdThrottle === false ? 'OFF' : 'ON'}`;
    const oosBadge = $('#oos-badge');
    const o26Ok = tier.oos2026 && tier.oos2026.returnPct >= 0;
    const oosRet = tier.oosReturnPct ?? 0;
    oosBadge.textContent = `OOS 2025–26: ${oosRet >= 0 && o26Ok ? 'PASS' : 'MIXED'} (${fmtPctLarge(oosRet, 1)})`;
    oosBadge.className = `pill ${oosRet >= 0 && o26Ok ? 'pill-pos' : 'pill-warn'}`;

    $('#walkforward-split-box').innerHTML = `
      <div class="table-scroll" tabindex="0">
        <table style="min-inline-size:320px;font-size:0.78rem;">
          <thead><tr><th>Window</th><th>Trades</th><th>Net Pips</th><th>Return</th></tr></thead>
          <tbody>
            <tr><td><strong>Full 5Y (2022–26)</strong></td><td class="mono">${tier.trades.toLocaleString()}</td><td class="mono text-pos">${fmtSigned(tier.netPips, 'p', 1)}</td><td class="mono text-pos">${fmtPctLarge(tier.netReturnPct ?? tier.returnPct, 1)}</td></tr>
            <tr><td><strong>OOS 2025</strong> <span class="pill pill-accent" style="padding:0.1rem 0.35rem;font-size:0.65rem;">OOS</span></td><td class="mono">${tier.oos2025.trades}</td><td class="mono ${tier.oos2025.netPips >= 0 ? 'text-pos' : 'text-neg'}">${fmtSigned(tier.oos2025.netPips, 'p', 1)}</td><td class="mono ${tier.oos2025.returnPct >= 0 ? 'text-pos' : 'text-neg'}">${fmtPctLarge(tier.oos2025.returnPct, 1)}</td></tr>
            <tr><td><strong>OOS 2026</strong> <span class="pill pill-accent" style="padding:0.1rem 0.35rem;font-size:0.65rem;">OOS</span></td><td class="mono">${tier.oos2026.trades}</td><td class="mono ${tier.oos2026.netPips >= 0 ? 'text-pos' : 'text-neg'}">${fmtSigned(tier.oos2026.netPips, 'p', 1)}</td><td class="mono ${tier.oos2026.returnPct >= 0 ? 'text-pos' : 'text-neg'}">${fmtPctLarge(tier.oos2026.returnPct, 1)}</td></tr>
          </tbody>
        </table>
      </div>
    `;
    $('#mc-heading').textContent = 'True Daily Gain, Low-DD & $7/Lot Commission Audit';
    $('#mc-summary-grid').innerHTML = `
      <div class="kpi" style="padding:0.6rem 0.75rem;"><div class="kpi-label">Base Risk / Slot</div><div class="kpi-value" style="font-size:1.05rem;">${effBaseRisk.toFixed(2)}%${effMult !== 1 ? ` (${effMult}×)` : ''}</div></div>
      <div class="kpi" style="padding:0.6rem 0.75rem;"><div class="kpi-label">True Daily / Calmar</div><div class="kpi-value text-pos" style="font-size:1.05rem;">${fmtSigned(tier.geoDailyReturnPct ?? 0, '%', 3)} / ${Number(tier.calmarRatio ?? 0).toFixed(2)}</div></div>
      <div class="kpi" style="padding:0.6rem 0.75rem;"><div class="kpi-label">Green Days / Months</div><div class="kpi-value text-pos" style="font-size:1.05rem;">${Number(tier.profitableActiveDaysPct ?? 0).toFixed(1)}% / ${Number(tier.profitableMonthsPct ?? 0).toFixed(1)}%</div></div>
      <div class="kpi" style="padding:0.6rem 0.75rem;"><div class="kpi-label">$7/Lot Comm Paid</div><div class="kpi-value" style="font-size:1.05rem;">${fmtCompactMoney(tier.totalCommissionUsd ?? 0)}</div></div>
    `;
    const totReEntries = Object.values(rep.symbols || {}).reduce((acc, s) => acc + Number(s.full?.reEntryTrades || 0), 0);
    const totSnaps = Object.values(rep.symbols || {}).reduce((acc, s) => acc + Number(s.full?.nearestTpSnaps || 0), 0);
    renderExitAnatomy(
      `Portfolio (${tier.label || tierMeta.label || 'v12.0'})`,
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
    const refInfo = rep.symbols[getLedgerSymbol()];
    if (refInfo) populateBaselineAndHeatmap(getLedgerSymbol(), refInfo);
    return;
  }

  const info = rep.symbols[state.selectedSym];
  if (!info) return;
  const p = info.preset;
  const mLabel = MODE_NAMES[p.entryMode] || 'MTF';
  const ntpTag = Number(p.useNearestTp) ? ` • NearTP(L=${p.nearestTpLookbackM3}, ≥${Math.round((p.nearestTpMinRatio || 0.68) * 100)}%, ${info.full.nearestTpSnaps || 0} snaps)` : '';
  const bpsTag = Number(p.maxAtrM3Bps) > 0 ? ` • Adaptive ${p.maxAtrM3Bps}bps` : '';
  const beTag = Number(p.useBreakEven) ? ` • BE ${p.beTriggerPips}/${p.beLockPips}p (+comm)` : ' • BE Off';
  const trTag = Number(p.useTrailing) ? ` • Trail ${p.trailStartPips}/${p.trailDistPips}/${p.trailStepPips}p` : '';
  const reTag = Number(p.useReEntry) ? ` • ReEntry ${info.full.reEntryTrades || 0}t` : '';
  const rawSp = info.rawSpreadPips ?? info.defaultSpreadPips;
  const commP = info.commissionPipsAt7Usd !== undefined ? ` + $7/lot (${Number(info.commissionPipsAt7Usd).toFixed(2)}p)` : '';
  $('#selected-pair-subtitle').textContent =
    `${info.label} • TP ${p.tpPips}p / SL ${p.slPips}p${ntpTag} • ${p.maxPositions || 2} slots @ ${p.riskPct}% • Raw ${rawSp}p + Slip ${info.slippagePips}p${commP} • ${mLabel}${bpsTag}${beTag}${trTag}${reTag} • ${info.full.activeHours ?? 0}/24h UTC`;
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
  $('#mc-heading').textContent = '1,000-Trial Monte Carlo Drawdown & $7/Lot Audit';
  $('#mc-summary-grid').innerHTML = `
    <div class="kpi" style="padding:0.6rem 0.75rem;"><div class="kpi-label">Median DD (p50)</div><div class="kpi-value" style="font-size:1.05rem;">${mc.ddP50}%</div></div>
    <div class="kpi" style="padding:0.6rem 0.75rem;"><div class="kpi-label">95% / 99% Tail DD</div><div class="kpi-value" style="font-size:1.05rem;">${mc.ddP95}% / ${mc.ddP99}%</div></div>
    <div class="kpi" style="padding:0.6rem 0.75rem;"><div class="kpi-label">Green Days / Comm</div><div class="kpi-value text-pos" style="font-size:1.05rem;">${Number(info.full.greenDaysPct ?? 0).toFixed(1)}% • ${fmtCompactMoney(info.full.totalCommissionUsd ?? 0)}</div></div>
    <div class="kpi" style="padding:0.6rem 0.75rem;"><div class="kpi-label">Prob. Profitable</div><div class="kpi-value text-pos" style="font-size:1.05rem;">${mc.probProfitable}%</div></div>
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
  const verLabel = state.report?.version || '12.0';
  const bBody = $('#baseline-tbody');
  const rows = [
    { name: `★ Apex MTF Scalper v${verLabel} (${sym} • ${info.preset.tpPips}/${info.preset.slPips}p + NearTP • $7/lot)`, m: info.full, isApex: true },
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

  $('#heatmap-sub').textContent = `${info.label} calendar month net pips (2022–2026 through 26 Dec, net of $7.00/lot) — Blue/Green positive, Red negative`;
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
  const verLabel = rep.version || '12.0';
  const dark = getEffectiveDark();
  const mode = state.chartMode;
  const apexColor = dark ? '#58a6ff' : '#0f52ba';
  const refColor = dark ? '#34d399' : '#047857';
  const b1Color = dark ? '#f87171' : '#dc2626';
  const b2Color = dark ? '#fbbf24' : '#d97706';
  const b3Color = dark ? '#38bdf8' : '#0284c7';

  let series = [];
  const yUnit = mode === 'pips' ? 'p' : mode === 'eq' ? '$' : '%';

  if (state.selectedSym === '__PORTFOLIO__') {
    const tier = getActivePortfolioTier() || rep.portfolio;
    const tLabel = tier.label || TIER_META[state.selectedTier]?.label || 'True Daily Low-DD Vault';
    $('#equity-chart-title').textContent =
      mode === 'pips' ? `14-Pair Shared Portfolio — Cumulative Pips Net of $7/Lot (${tLabel})`
        : mode === 'eq' ? `14-Pair Shared Portfolio — Equity Curve Net of $7/Lot (${tLabel})`
          : `14-Pair Shared Portfolio — Drawdown % (${tLabel})`;

    if (mode === 'dd') {
      series = [{ name: `${tLabel} DD%`, color: b1Color, width: 2.2, points: (tier.equityCurve || []).map((pt) => ({ t: pt.t, y: -pt.dd })) }];
    } else if (mode === 'eq') {
      series = [{ name: `${tLabel}`, color: apexColor, width: 2.6, points: (tier.equityCurve || []).map((pt) => ({ t: pt.t, y: pt.eq })) }];
      const prop = rep.portfolio.tiers && rep.portfolio.tiers.propSafe;
      if (prop && state.selectedTier !== 'propSafe' && (tier.finalBalance || 0) < 500000) {
        series.push({ name: 'Tier 8 Prop-Safe (<10% DD)', color: refColor, width: 1.6, dash: [4, 4], points: prop.equityCurve.map((pt) => ({ t: pt.t, y: pt.eq })) });
      }
    } else {
      series = [{ name: `${tLabel} Cum. Pips`, color: apexColor, width: 2.6, points: (tier.equityCurve || []).map((pt) => ({ t: pt.t, y: pt.pips })) }];
    }
  } else {
    const info = rep.symbols[state.selectedSym];
    if (!info) return;
    $('#equity-chart-title').textContent =
      mode === 'pips' ? `${state.selectedSym} Cumulative Pips — Apex v${verLabel} (${info.preset.tpPips}/${info.preset.slPips}p • $7/lot) vs Baselines`
        : mode === 'eq' ? `${state.selectedSym} Equity Curve ($10,000 Start, ${info.preset.tpPips}/${info.preset.slPips}p, ${info.preset.riskPct}%/Slot • $7/lot)`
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

  $('#hourly-sub').textContent = `Net pips by UTC entry hour — ${info.label} (2022–2026, net of $7.00/lot)`;
  $('#ledger-sub').textContent = `Last ${info.analytics.recentTrades.length} closed executions for ${info.label} (net of $7.00/lot)`;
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
function applyPresetToLabForm(sym, p, metaInfo, isLegacy = false) {
  $('#lab-symbol').value = sym;
  $('#lab-gold-wrap').hidden = sym !== 'XAUUSD';
  $('#lab-gold-pip').value = '0.10';
  const gOpt0 = $('#lab-gold-pip')?.options?.[0];
  if (gOpt0 && sym === 'XAUUSD') {
    gOpt0.textContent = `1 pip = $0.10 (TP $${(Number(p.tpPips) * 0.1).toFixed(2)} / SL $${(Number(p.slPips) * 0.1).toFixed(2)})`;
  }
  $('#lab-init-bal').value = p.initialBalance ?? 10000;
  $('#lab-max-risk-usd').value = p.maxRiskDollars ?? 0;
  $('#lab-spread').value = isLegacy ? metaInfo.defaultSpreadPips : (metaInfo.rawSpreadPips ?? metaInfo.defaultSpreadPips);
  $('#lab-slip').value = metaInfo.slippagePips;
  if ($('#lab-comm')) $('#lab-comm').value = isLegacy ? 0 : (p.commissionPerLot ?? 7.0);
  if ($('#lab-max-cost')) $('#lab-max-cost').value = isLegacy ? 0 : (p.maxCostPctOfTp ?? 22.0);
  if ($('#lab-comm-be')) $('#lab-comm-be').checked = isLegacy ? false : Boolean(p.commAwareBe ?? 1);
  if ($('#lab-avoid-roll')) $('#lab-avoid-roll').checked = isLegacy ? false : Boolean(p.avoidRollover ?? 1);
  if ($('#lab-dd-throttle')) $('#lab-dd-throttle').checked = isLegacy ? false : Boolean(p.useDdThrottle ?? 1);
  $('#lab-tp').value = p.tpPips;
  $('#lab-sl').value = p.slPips;
  if ($('#lab-nearest-tp')) $('#lab-nearest-tp').checked = Boolean(p.useNearestTp ?? 0);
  if ($('#lab-ntp-lookback')) $('#lab-ntp-lookback').value = p.nearestTpLookbackM3 ?? 20;
  if ($('#lab-ntp-buf')) $('#lab-ntp-buf').value = p.nearestTpBufferPips ?? 1.0;
  if ($('#lab-ntp-ratio')) $('#lab-ntp-ratio').value = p.nearestTpMinRatio ?? 0.68;
  $('#lab-risk').value = p.riskPct;
  $('#lab-reinvest').value = p.reinvestPct ?? TIER_META.optimum.reinvestPct;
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
  const ver = $('#lab-preset-ver')?.value || 'v12';
  const legacy = rep.legacyPresets || {};
  let p = info.preset;
  let isLegacy = false;
  if (ver === 'v11_1') {
    isLegacy = true;
    const base11 = (legacy.v11 && legacy.v11[sym]) || info.preset;
    p = {
      ...base11,
      reinvestPct: 100,
      maxRiskDollars: 0,
      riskPct: Number((Number(base11.riskPct || 0.80) * 1.85).toFixed(2)),
      maxDailyLossPct: 5.5,
    };
  } else if (ver === 'v11' && legacy.v11 && legacy.v11[sym]) {
    isLegacy = true;
    p = legacy.v11[sym];
  } else if (ver === 'v8' && legacy.v8 && legacy.v8[sym]) {
    isLegacy = true;
    p = legacy.v8[sym];
  } else if (ver === 'v9' && legacy.v9 && legacy.v9[sym]) {
    isLegacy = true;
    p = legacy.v9[sym];
  } else if (ver === 'v10_0' && legacy.v10_0 && legacy.v10_0[sym]) {
    isLegacy = true;
    p = legacy.v10_0[sym];
  } else if (ver === 'v10_1' && legacy.v10_1 && legacy.v10_1[sym]) {
    isLegacy = true;
    p = legacy.v10_1[sym];
  }
  applyPresetToLabForm(sym, p, info, isLegacy);
}

function syncTierDropdownFromInputs() {
  const reinv = Number($('#lab-reinvest').value);
  const cap = Number($('#lab-max-risk-usd').value);
  const risk = Number($('#lab-risk').value);
  const sym = $('#lab-symbol')?.value || 'EURUSD';
  const baseRisk = Number(state.report?.symbols?.[sym]?.preset?.riskPct ?? 0.80);
  const turboRisk = Number((baseRisk * 1.85).toFixed(2));
  const propRisk = Number((baseRisk * 0.55).toFixed(2));
  const optReinv = TIER_META.optimum.reinvestPct;
  const sel = $('#lab-tier-select');
  if (!sel) return;
  if (Math.abs(reinv - 100) < 0.01 && cap === 0 && Math.abs(risk - turboRisk) < 0.03) sel.value = 'turboV8';
  else if (Math.abs(reinv - 50) < 0.01 && cap === 0 && Math.abs(risk - propRisk) < 0.03) sel.value = 'propSafe';
  else if (Math.abs(reinv - optReinv) < 0.01 && cap === 0) sel.value = 'optimum';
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
    nearestTpMinRatio: Number($('#lab-ntp-ratio')?.value ?? 0.68),
    spreadPips: Number($('#lab-spread').value),
    slippagePips: Number($('#lab-slip').value),
    commissionPerLot: Number($('#lab-comm')?.value ?? 7.0),
    maxCostPctOfTp: Number($('#lab-max-cost')?.value ?? 22.0),
    commAwareBe: $('#lab-comm-be')?.checked ? 1 : 0,
    avoidRollover: $('#lab-avoid-roll')?.checked ? 1 : 0,
    useDdThrottle: $('#lab-dd-throttle')?.checked ? 1 : 0,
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
  const commTag = Number(pCfg.commissionPerLot ?? 0) > 0 ? ` • $${Number(pCfg.commissionPerLot).toFixed(0)}/lot (${fmtCompactMoney(m.totalCommissionUsd ?? 0)} comm)` : '';
  $('#lab-latency').textContent = `${res.latencyMs} ms`;
  $('#lab-status').firstElementChild.textContent =
    `Live: ${res.barsEvaluated.toLocaleString()} M1 bars on ${res.symbol} (TP ${pCfg.tpPips ?? '—'}p / SL ${pCfg.slPips ?? '—'}p${pCfg.useNearestTp ? ' + NearTP' : ''}${commTag}) • ${m.activeHours ?? 0}/24h UTC • ${m.tradesPerDay}/d`;

  const dEl = $('#lk-daily');
  dEl.textContent = `${fmtSigned(m.geoDailyReturnPct ?? 0, '%/d', 4)}`;
  dEl.className = `kpi-value ${(m.geoDailyReturnPct ?? 0) >= 0 ? 'text-pos' : 'text-neg'}`;
  $('#lk-daily-sub').textContent = `Arith ${fmtPctLarge(m.dailyReturnOnBasePct ?? 0, 3)}/d • ${fmtCompactMoney(m.avgDailyProfitDollars ?? 0)}/d • GreenD ${Number(m.greenDaysPct ?? 0).toFixed(1)}%`;

  const pEl = $('#lk-pips');
  pEl.textContent = fmtSigned(m.netPips, 'p', 1);
  pEl.className = `kpi-value ${m.netPips >= 0 ? 'text-pos' : 'text-neg'}`;
  $('#lk-ret').textContent = fmtPctLarge(m.netReturnPct, 1);
  $('#lk-eq').textContent = fmtCompactMoney(m.finalBalance);

  $('#lk-trades').textContent = m.trades.toLocaleString();
  $('#lk-ls').textContent = `TP ${m.tpTrades ?? 0} (Snap ${m.nearestTpSnaps ?? 0}) · TR ${m.trailTrades ?? 0} · BE ${m.beTrades ?? 0} · SL ${m.slTrades ?? m.losses}`;
  $('#lk-pf').textContent = m.profitFactor.toFixed(2);
  $('#lk-wr').textContent = `${m.winRate.toFixed(1)}%`;
  $('#lk-exp').textContent = `${fmtSigned(m.expectancyPips, 'p', 2)} • Comm ${fmtCompactMoney(m.totalCommissionUsd ?? 0)}`;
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
    maxPerCurrencySlots: Number($('#sim-ccy')?.value ?? 2),
    maxDailyLossPct: Number($('#sim-daily-loss').value),
    commissionPerLot: Number($('#sim-comm')?.value ?? 7.0),
    useDdThrottle: $('#sim-dd-throttle') ? $('#sim-dd-throttle').checked : true,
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
    const geoD = Number(d.geoDailyReturnPct ?? 0);
    const meanAct = Number(d.meanActiveDayPct ?? d.avgDailyEquityPct ?? 0);
    sd.textContent = `${fmtSigned(geoD, '%/d', 3)}`;
    sd.className = `kpi-value ${geoD >= 0 ? 'text-pos' : 'text-neg'}`;
    if (state.simUnit === 'USC') {
      $('#sim-daily-sub').textContent = `Mean Act ${fmtSigned(meanAct, '%/d', 3)} • +${d.avgDailyProfitDollars.toFixed(1)} USC/d (+$${(d.avgDailyProfitDollars / 100).toFixed(2)}/d) • Arith ${fmtPctLarge(d.avgDailyProfitPct, 2)}/d`;
      $('#sim-eq').textContent = `${Math.round(d.finalBalance).toLocaleString('en-US')} USC`;
      $('#sim-ret').textContent = `USD Eq: ${fmtMoney(d.finalBalance / 100)} (${fmtPctLarge(d.returnPct, 1)} • CAGR ${fmtSigned(d.cagrPct ?? 0, '%', 1)})`;
    } else {
      $('#sim-daily-sub').textContent = `Mean Act ${fmtSigned(meanAct, '%/d', 3)} • ${fmtCompactMoney(d.avgDailyProfitDollars)}/d • Arith ${fmtPctLarge(d.avgDailyProfitPct, 2)}/d`;
      $('#sim-eq').textContent = fmtCompactMoney(d.finalBalance);
      $('#sim-ret').textContent = `Return: ${fmtPctLarge(d.returnPct, 1)} • CAGR ${fmtSigned(d.cagrPct ?? 0, '%', 1)}`;
    }
    const worstD = Number(d.worstDayPct ?? 0);
    const calmar = Number(d.calmarRatio ?? 0);
    $('#sim-dd').textContent = `${d.maxDdPct.toFixed(2)}% / ${worstD.toFixed(2)}%`;
    $('#sim-pips').textContent = `Calmar ${calmar.toFixed(2)} • ${fmtSigned(d.netPips, 'p', 0)} • ${d.trades.toLocaleString()}t (${d.tradesPerDay}/d)`;

    const greenD = Number(d.profitableActiveDaysPct ?? 0);
    const greenM = Number(d.profitableMonthsPct ?? 0);
    const commPaid = Number(d.totalCommissionUsd ?? 0);
    const commTxt = state.simUnit === 'USC'
      ? `${Math.round(commPaid).toLocaleString('en-US')} USC`
      : fmtCompactMoney(commPaid);
    $('#sim-exits').textContent = `${greenD.toFixed(1)}% D / ${greenM.toFixed(1)}% Mo`;
    $('#sim-hold').textContent = `$${(d.commissionPerLotUsd ?? 7).toFixed(0)}/lot Comm: ${commTxt} • TP/TR/BE/SL ${d.tpTrades}/${d.trailTrades ?? 0}/${d.beTrades}/${d.slTrades}`;

    const o26 = $('#sim-oos26');
    o26.textContent = `${fmtPctLarge(d.oos2025.returnPct, 1)} / ${fmtPctLarge(d.oos2026.returnPct, 1)}`;
    o26.className = `kpi-value ${d.oos2026.returnPct >= 0 ? 'text-pos' : 'text-neg'}`;
    $('#sim-oos-sub').textContent = `25: ${fmtSigned(d.oos2025.netPips, 'p', 0)} • 26: ${fmtSigned(d.oos2026.netPips, 'p', 0)}`;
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

function applySimTierPreset(tierKey) {
  const t = TIER_META[tierKey];
  if (!t) return;
  const pf = state.report?.portfolio || {};
  $('#sim-tier').value = tierKey;
  if (tierKey === 'propSafe') {
    $('#sim-reinv').value = 50;
    $('#sim-max-risk').value = 0;
    $('#sim-risk-mult').value = 0.55;
    $('#sim-slots').value = 6;
    if ($('#sim-ccy')) $('#sim-ccy').value = 2;
    $('#sim-daily-loss').value = 2.5;
    if ($('#sim-comm')) $('#sim-comm').value = 7.0;
    if ($('#sim-dd-throttle')) $('#sim-dd-throttle').checked = true;
  } else if (tierKey === 'turboV8') {
    $('#sim-reinv').value = 100;
    $('#sim-max-risk').value = 0;
    $('#sim-risk-mult').value = 1.85;
    $('#sim-slots').value = 10;
    if ($('#sim-ccy')) $('#sim-ccy').value = 4;
    $('#sim-daily-loss').value = 5.5;
    if ($('#sim-comm')) $('#sim-comm').value = 7.0;
    if ($('#sim-dd-throttle')) $('#sim-dd-throttle').checked = false;
    state.simUnit = 'USD';
  } else {
    $('#sim-reinv').value = t.reinvestPct;
    $('#sim-max-risk').value = t.maxRiskDollars;
    $('#sim-risk-mult').value = 1.0;
    $('#sim-slots').value = pf.maxAccountSlots || 8;
    if ($('#sim-ccy')) $('#sim-ccy').value = pf.maxPerCurrencySlots ?? 2;
    $('#sim-daily-loss').value = pf.maxDailyLossPct || 3.5;
    if ($('#sim-comm')) $('#sim-comm').value = pf.commissionPerLotUsd ?? 7.0;
    if ($('#sim-dd-throttle')) $('#sim-dd-throttle').checked = pf.useDdThrottle !== false;
    if (tierKey === 'ecn100Lot' || tierKey === 'full100') state.simUnit = 'USD';
  }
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
    const xauMeta = state.manifest?.symbols?.XAUUSD;
    if (e.target.value === '0.01') {
      $('#lab-spread').value = xauMeta?.altRawSpreadPips ?? 10.0;
      $('#lab-slip').value = xauMeta?.altSlippagePips ?? 4.0;
      $('#lab-max-atr').value = 85.0;
      $('#lab-min-atr').value = 10.0;
      $('#lab-m1-range').value = 160.0;
    } else {
      $('#lab-spread').value = xauMeta?.rawSpreadPips ?? 1.0;
      $('#lab-slip').value = xauMeta?.slippagePips ?? 0.4;
      $('#lab-max-atr').value = xauPreset?.maxAtrM3Pips ?? 8.2;
      $('#lab-min-atr').value = xauPreset?.minAtrM3Pips ?? 1.0;
      $('#lab-m1-range').value = xauPreset?.maxM1RangePips ?? 18.0;
    }
    scheduleLiveLabRun();
  });
  $('#lab-tier-select').addEventListener('change', (e) => {
    const val = e.target.value;
    const t = TIER_META[val];
    if (t) {
      const sym = $('#lab-symbol').value;
      const basePreset = state.report?.symbols?.[sym]?.preset;
      const baseRisk = Number(basePreset?.riskPct ?? 0.60);
      $('#lab-reinvest').value = t.reinvestPct;
      $('#lab-max-risk-usd').value = t.maxRiskDollars;
      if (val === 'propSafe') {
        $('#lab-risk').value = Number((baseRisk * 0.55).toFixed(2));
        $('#lab-daily-loss').value = 2.5;
        if ($('#lab-dd-throttle')) $('#lab-dd-throttle').checked = true;
      } else if (val === 'turboV8') {
        $('#lab-risk').value = Number((baseRisk * 1.85).toFixed(2));
        $('#lab-daily-loss').value = 5.5;
        if ($('#lab-dd-throttle')) $('#lab-dd-throttle').checked = false;
      } else if (basePreset && ['v12', 'v11', 'v11_1'].includes($('#lab-preset-ver').value)) {
        $('#lab-risk').value = baseRisk;
        $('#lab-daily-loss').value = basePreset.maxDailyLossPct ?? 3.5;
        if ($('#lab-dd-throttle')) $('#lab-dd-throttle').checked = true;
      }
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
    if (e.target.id === 'lab-reinvest' || e.target.id === 'lab-max-risk-usd' || e.target.id === 'lab-risk') {
      syncTierDropdownFromInputs();
    }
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

  // Starting-Account (10K–100K Cent & $1K–$100K USD), Prop-Safe & v8-Turbo Quick-Select Chips
  for (const btn of $$('[data-sim-acct]')) {
    btn.addEventListener('click', () => {
      const [balStr, kind] = (btn.dataset.simAcct || '10000|cent').split('|');
      const balVal = Number(balStr) || 10000;
      const isUsdProp = kind === 'prop' && (btn.textContent || '').includes('$');
      $('#sim-init-bal').value = balVal;
      if (kind === 'turbo') {
        applySimTierPreset('turboV8');
        state.simUnit = (btn.textContent || '').includes('$') ? 'USD' : 'USC';
      } else if (kind === 'prop') {
        applySimTierPreset('propSafe');
        state.simUnit = isUsdProp ? 'USD' : 'USC';
        $('#sim-max-risk').value = isUsdProp && balVal >= 25000 ? 20000 : 0;
      } else {
        applySimTierPreset('optimum');
        state.simUnit = kind === 'cent' ? 'USC' : 'USD';
        $('#sim-max-risk').value = kind === 'usd' && balVal >= 50000 ? 20000 : 0;
      }
      for (const b of $$('[data-sim-acct]')) b.setAttribute('aria-pressed', String(b === btn));
      triggerPortfolioSim();
    });
  }

  // Portfolio simulator live controls
  $('#sim-tier').addEventListener('change', (e) => {
    const val = e.target.value;
    applySimTierPreset(val);
    for (const b of $$('[data-sim-acct]')) {
      const matchTurbo = val === 'turboV8' && b.dataset.simAcct === '10000|turbo' && Number($('#sim-init-bal').value) === 10000;
      const matchProp = val === 'propSafe' && b.dataset.simAcct === '10000|prop' && Number($('#sim-init-bal').value) === 10000;
      b.setAttribute('aria-pressed', String(matchTurbo || matchProp));
    }
    triggerPortfolioSim();
  });
  for (const id of ['sim-init-bal', 'sim-reinv', 'sim-max-risk', 'sim-risk-mult', 'sim-slots', 'sim-ccy', 'sim-daily-loss', 'sim-comm']) {
    const el = document.getElementById(id);
    if (el) el.addEventListener('input', () => {
      for (const b of $$('[data-sim-acct]')) b.setAttribute('aria-pressed', 'false');
      clearTimeout(state.simTimer);
      state.simTimer = setTimeout(triggerPortfolioSim, 180);
    });
  }
  const simThr = $('#sim-dd-throttle');
  if (simThr) {
    simThr.addEventListener('change', () => {
      for (const b of $$('[data-sim-acct]')) b.setAttribute('aria-pressed', 'false');
      triggerPortfolioSim();
    });
  }
}

// ---------- Tab 4: Complete Version Hub (v12.0 down to v6.0) & ZIP Bundles ----------
async function loadEaCode(kind) {
  state.codeTab = kind;
  const viewer = $('#code-viewer');
  if (!viewer) return;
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

function buildFallbackVersionsData() {
  const rep = state.report;
  const histMap = new Map();
  for (const row of (rep?.versionHistory || [])) {
    histMap.set(row.version, row);
  }
  const pf = rep?.portfolio || {};
  const tOpt = pf?.tiers?.optimum || pf;
  const tTurbo = pf?.tiers?.turboV8;
  const defaults = {
    'v12.0': {
      title: 'Apex MTF Scalper v12.0 — $7/Lot Raw-ECN True Daily Low-DD & Universal Broker Suite',
      badge: `Flagship Low-DD • $7/Lot • ${Number(tOpt?.maxDdPct ?? 13.61).toFixed(2)}% DD`,
      sizing: `${Math.round(tOpt?.reinvestPct ?? 100)}% Low-DD Vault ($7/lot • 8 Tiers)`,
      slotsCap: tOpt?.maxAccountSlots ?? 8,
      pairs5yIsOos: `${pf.profitablePairsFull ?? 14}/14 · ${pf.profitablePairsIS ?? 14}/14 · ${pf.profitablePairsOOS ?? 6}/14`,
      trades: tOpt?.trades ?? 5995,
      winRate: tOpt?.winRate ?? 57.11,
      profitFactor: tOpt?.profitFactor ?? 1.19,
      netPips: tOpt?.netPips ?? 11009.5,
      finalBalance: tOpt?.finalBalance ?? 75653.25,
      avgDailyProfitPct: tOpt?.avgDailyProfitPct ?? 0.506,
      geoDailyReturnPct: tOpt?.geoDailyReturnPct ?? 0.156,
      maxDdPct: tOpt?.maxDdPct ?? 13.61,
      oos2025ReturnPct: tOpt?.oos2025?.returnPct ?? 18.1,
      oos2026ReturnPct: tOpt?.oos2026?.returnPct ?? 9.85,
      keyUpgrade: '$7.00/lot ECN commission Rules 1–4 + True Daily Gain & Low-DD (Currency Cap + 3/5/8% DD Throttle + 10-min Rollover Blackout) + Broker Auto-GMT/DST + Universal Symbols + 57 ready .set files',
    },
    'v11.1': {
      title: 'Apex MTF Scalper v11.1 — v8-Turbo & 7-Tier Dual-Engine Release',
      badge: 'Historical High-Velocity • +3,408%/d',
      sizing: '100% v8-Turbo (1.85x • 7 Tiers)',
      slotsCap: 10,
      pairs5yIsOos: '14/14 · 14/14 · 9/14',
      trades: 9804,
      winRate: 55.88,
      profitFactor: 1.23,
      netPips: 22586.1,
      finalBalance: 442430000,
      avgDailyProfitPct: 3408.44,
      maxDdPct: 72.76,
      oos2025ReturnPct: 166.5,
      oos2026ReturnPct: 43.0,
      keyUpgrade: 'Tier 7 v8-Turbo (100% compound, 1.85× risk = ~1.48%/slot, 10 slots) + zero-dependency PKZIP version folders (v6.0–v11.1)',
    },
    'v11.0': {
      title: 'Apex MTF Scalper v11.0 — Per-Pair Empirical TP/SL & Low-DD Vault',
      badge: 'Historical Vault • 19.77% DD',
      sizing: '35% Optimum Vault (1-10%/d)',
      slotsCap: 8,
      pairs5yIsOos: '14/14 · 14/14 · 9/14',
      trades: 10129,
      winRate: 55.88,
      profitFactor: 1.23,
      netPips: 22586.1,
      finalBalance: 422694.6,
      avgDailyProfitPct: 3.179,
      maxDdPct: 19.77,
      oos2025ReturnPct: 47.69,
      oos2026ReturnPct: 28.06,
      keyUpgrade: '14 distinct IS-optimal TP/SL (17-42p/15-27p) + causal Nearest-TP snap + 10K/20K/35K/50K Cent & USD sets',
    },
    'v10.1': {
      title: 'Apex MTF Scalper v10.1 — 2-Step Runner TP & Step Trail',
      badge: 'Historical Archive • +641%/d',
      sizing: '100% Compound (5 Tiers)',
      slotsCap: 12,
      pairs5yIsOos: '14/14 · 14/14 · 9/14',
      trades: 10643,
      winRate: 48.62,
      profitFactor: 1.17,
      netPips: 18407.5,
      finalBalance: 83262458.32,
      avgDailyProfitPct: 641.39,
      maxDdPct: 73.13,
      oos2025ReturnPct: 402.61,
      oos2026ReturnPct: 45.62,
      keyUpgrade: '2-step capped runner TP (+40/+50p) + MT5 tick-order parity + IS Geo-Calmar risk-parity',
    },
    'v10.0': {
      title: 'Apex MTF Scalper v10.0 — 10-Pip Step Trailing SL & Re-Entry',
      badge: 'Historical Archive • +377%/d',
      sizing: '100% Compound (5 Tiers)',
      slotsCap: 12,
      pairs5yIsOos: '14/14 · 14/14 · 10/14',
      trades: 9591,
      winRate: 49.52,
      profitFactor: 1.15,
      netPips: 15010,
      finalBalance: 48924625.01,
      avgDailyProfitPct: 376.846,
      maxDdPct: 79.58,
      oos2025ReturnPct: 388.34,
      oos2026ReturnPct: 0.31,
      keyUpgrade: '10-pip step trailing SL + dynamic runner TP + valid-setup continuation re-entry',
    },
    'v9.0': {
      title: 'Apex MTF Scalper v9.0 — IS Shrinkage Risk-Parity Suite',
      badge: 'Historical Archive • +1,400%/d',
      sizing: '100% Compound (5 Tiers)',
      slotsCap: 12,
      pairs5yIsOos: '14/14 · 14/14 · 14/14',
      trades: 9320,
      winRate: 50.47,
      profitFactor: 1.19,
      netPips: 17183,
      finalBalance: 181735276.3,
      avgDailyProfitPct: 1400.041,
      maxDdPct: 75.93,
      oos2025ReturnPct: 2519.65,
      oos2026ReturnPct: 28.07,
      keyUpgrade: 'IS Shrinkage Risk-Parity + 5-tier .set + live optimizer & portfolio sim',
    },
    'v8.0': {
      title: 'Apex MTF Scalper v8.0 — Full Compound Causal BE Baseline',
      badge: 'Historical Archive • +2,589%/d',
      sizing: '100% Full Compound',
      slotsCap: 12,
      pairs5yIsOos: '14/14 · 14/14 · 14/14',
      trades: 9199,
      winRate: 50.56,
      profitFactor: 1.19,
      netPips: 17120.5,
      finalBalance: 336025526.47,
      avgDailyProfitPct: 2588.717,
      maxDdPct: 77.76,
      oos2025ReturnPct: 3865.84,
      oos2026ReturnPct: -7.48,
      keyUpgrade: 'Per-symbol causal BE locking (OOS 2026 variance drag later resolved by v11.1 & v12.0)',
    },
    'v7.0': {
      title: 'Apex MTF Scalper v7.0 — High-Frequency 8-Mode Router',
      badge: 'Historical Archive • 20% Vault',
      sizing: '20% Profit-Vault',
      slotsCap: 16,
      pairs5yIsOos: '14/14 · 14/14 · 6/14',
      trades: 15054,
      winRate: 42.87,
      profitFactor: 1.13,
      netPips: 21620,
      finalBalance: 166384.93,
      avgDailyProfitPct: 1.205,
      maxDdPct: 24.99,
      oos2025ReturnPct: 43.76,
      oos2026ReturnPct: 19.84,
      keyUpgrade: 'High-frequency 8-mode router (11.6t/d)',
    },
    'v6.0': {
      title: 'Apex MTF Scalper v6.0 — 14-Pair Walk-Forward Foundation',
      badge: 'Historical Archive • 20% Vault',
      sizing: '20% Profit-Vault',
      slotsCap: 10,
      pairs5yIsOos: '13/14 · 14/14 · 7/14',
      trades: 8310,
      winRate: 42.68,
      profitFactor: 1.12,
      netPips: 11150,
      finalBalance: 312796.71,
      avgDailyProfitPct: 2.333,
      maxDdPct: 30.49,
      oos2025ReturnPct: 40.62,
      oos2026ReturnPct: 15.4,
      keyUpgrade: 'Expanded 8 → 14 pairs through Dec 2026',
    },
  };

  const syms = Object.keys(rep?.symbols || {
    EURUSD: 1, GBPUSD: 1, USDJPY: 1, USDCHF: 1, AUDUSD: 1, USDCAD: 1, NZDUSD: 1,
    EURJPY: 1, GBPJPY: 1, EURGBP: 1, AUDJPY: 1, CADJPY: 1, EURCHF: 1, XAUUSD: 1,
  });

  const versions = VERSION_ORDER.map((id) => {
    const h = histMap.get(id) || {};
    const d = defaults[id];
    const isModern = id === 'v12.0' || id === 'v11.1' || id === 'v11.0';
    const files = [];
    if (id === 'v12.0' && (state.presetsCache.accountPresets.length || state.presetsCache.symbolPresets.length)) {
      for (const name of state.presetsCache.accountPresets) {
        files.push({ name, category: 'account', label: name, url: `/api/preset-version/${id}/${encodeURIComponent(name)}` });
      }
      for (const name of state.presetsCache.masterTiers) {
        files.push({ name, category: 'master', label: name, url: `/api/preset-version/${id}/${encodeURIComponent(name)}` });
      }
      for (const name of (state.presetsCache.universalPresets || [])) {
        files.push({ name, category: 'universal', label: name, url: `/api/preset-version/${id}/${encodeURIComponent(name)}` });
      }
      for (const name of (state.presetsCache.brokerPresets || [])) {
        files.push({ name, category: 'broker', label: name, url: `/api/preset-version/${id}/${encodeURIComponent(name)}` });
      }
      for (const name of state.presetsCache.symbolPresets) {
        files.push({ name, category: 'symbol', label: name, url: `/api/preset-version/${id}/${encodeURIComponent(name)}` });
      }
    } else {
      for (const sym of syms) {
        const name = `ApexMTF_${sym}.set`;
        files.push({ name, category: 'symbol', label: name, url: `/api/preset-version/${id}/${encodeURIComponent(name)}` });
      }
    }
    return {
      id,
      title: d.title,
      badge: d.badge,
      sizing: h.sizing || d.sizing,
      slotsCap: h.slotsCap ?? d.slotsCap,
      pairs5yIsOos: h.pairs5yIsOos || d.pairs5yIsOos,
      trades: h.trades ?? d.trades,
      winRate: h.winRate ?? d.winRate,
      profitFactor: h.profitFactor ?? d.profitFactor,
      netPips: h.netPips ?? d.netPips,
      finalBalance: h.finalBalance ?? d.finalBalance,
      avgDailyProfitPct: h.avgDailyProfitPct ?? d.avgDailyProfitPct,
      geoDailyReturnPct: h.geoDailyReturnPct ?? d.geoDailyReturnPct ?? null,
      maxDdPct: h.maxDdPct ?? d.maxDdPct,
      oos2025ReturnPct: h.oos2025ReturnPct ?? d.oos2025ReturnPct,
      oos2026ReturnPct: h.oos2026ReturnPct ?? d.oos2026ReturnPct,
      keyUpgrade: h.keyUpgrade || d.keyUpgrade,
      bundleUrl: `/api/bundle/${id}`,
      supportsTierZip: isModern,
      files,
    };
  });

  return {
    defaultVersion: 'v12.0',
    masterBundleUrl: '/api/bundle/all',
    accountsBundleUrl: '/api/bundle/accounts',
    universalBundleUrl: '/api/bundle/universal',
    brokersBundleUrl: '/api/bundle/brokers',
    versions,
  };
}

function getOrderedVersionsList() {
  const raw = state.versionsData?.versions || [];
  const byId = new Map(raw.map((v) => [v.id, v]));
  const ordered = [];
  for (const id of VERSION_ORDER) {
    if (byId.has(id)) ordered.push(byId.get(id));
  }
  for (const v of raw) {
    if (!ordered.includes(v)) ordered.push(v);
  }
  return ordered;
}

function renderVersionTabs() {
  const tablist = $('#version-tablist');
  if (!tablist) return;
  const list = getOrderedVersionsList();
  if (!list.length) return;
  if (!list.some((v) => v.id === state.selectedVersionId)) {
    state.selectedVersionId = list[0].id;
  }
  tablist.innerHTML = list.map((ver) => {
    const isSel = ver.id === state.selectedVersionId;
    const domId = verIdToDomId(ver.id);
    const statTxt = ver.id === 'v12.0'
      ? `$7/Lot • ${Number(ver.maxDdPct ?? 13.61).toFixed(1)}% DD`
      : fmtVersionTabStat(ver.avgDailyProfitPct);
    return `<button type="button" role="tab" class="version-tab" id="${domId}" data-ver-id="${escapeHtml(ver.id)}" aria-selected="${isSel}"${isSel ? ' focusgroupstart' : ''} tabindex="${isSel ? '0' : '-1'}">` +
      `<span class="version-tab-ver">${escapeHtml(ver.id)}</span>` +
      `<span class="version-tab-stat">${escapeHtml(statTxt)}</span>` +
      `</button>`;
  }).join('');
}

function selectVersionTab(verId, focusTab = false) {
  const list = getOrderedVersionsList();
  const ver = list.find((v) => v.id === verId);
  if (!ver) return;
  state.selectedVersionId = ver.id;
  if (ver.id === 'v12.0') state.dlTier = 'optimum';
  else if (ver.id === 'v11.1') state.dlTier = 'turboV8';
  else if (ver.id === 'v11.0' && state.dlTier === 'turboV8') state.dlTier = 'optimum';

  const tablist = $('#version-tablist');
  let activeBtn = null;
  if (tablist) {
    for (const btn of tablist.querySelectorAll('.version-tab')) {
      const sel = btn.dataset.verId === ver.id;
      btn.setAttribute('aria-selected', String(sel));
      btn.toggleAttribute('focusgroupstart', sel);
      btn.tabIndex = sel ? 0 : -1;
      if (sel) activeBtn = btn;
    }
  }
  const panel = $('#version-hub-panel');
  if (panel && activeBtn) {
    panel.setAttribute('aria-labelledby', activeBtn.id);
  }
  if (activeBtn) {
    activeBtn.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (focusTab) activeBtn.focus();
  }
  renderVersionPanel();
}

function renderVersionPanel() {
  const panel = $('#version-hub-panel');
  if (!panel) return;
  const list = getOrderedVersionsList();
  const ver = list.find((v) => v.id === state.selectedVersionId) || list[0];
  if (!ver) return;

  const existingDetails = panel.querySelector('details.collapsible-files');
  if (existingDetails) state.versionFilesOpen = existingDetails.open;

  const badgeCls = ver.id === 'v12.0' ? 'pill-pos' : ver.id === 'v11.1' ? 'pill-warn' : ver.id === 'v11.0' ? 'pill-pos' : 'pill-accent';
  const bundleHref = ver.bundleUrl || `/api/bundle/${ver.id}`;
  const canLoadLab = ['v12.0', 'v11.1', 'v11.0', 'v10.1', 'v10.0', 'v9.0', 'v8.0'].includes(ver.id);
  const tierObj = TIER_META[state.dlTier] || TIER_META.optimum;

  const tierControlsHtml = ver.supportsTierZip
    ? `<select data-version-tier-select aria-label="Select Risk Tier for 15-symbol ZIP download">` +
      TIER_SELECT_ORDER.map((k) => {
        const tm = TIER_META[k];
        return `<option value="${k}"${k === state.dlTier ? ' selected' : ''}>Tier ${tm.id} — ${escapeHtml(tm.label)}</option>`;
      }).join('') +
      `</select>` +
      `<a class="btn" data-version-tier-zip href="/api/bundle/tier-${encodeURIComponent(state.dlTier)}" download="ApexMTF_${escapeHtml(ver.id)}_All15Symbols_${escapeHtml(tierObj.fileTag)}.zip">Download All 15 Symbol Sets for Selected Tier (.zip)</a>`
    : '';

  const labBtnHtml = canLoadLab
    ? `<button type="button" class="btn" data-load-ver-lab="${escapeHtml(ver.id)}">Load ${escapeHtml(ver.id)} in Live Backtest Lab &rarr;</button>`
    : '';

  const files = Array.isArray(ver.files) ? ver.files : [];
  const categories = [
    { key: 'account', title: 'Starting Account Sets (10K–100K Cent & $500–$100K USD)' },
    { key: 'master', title: 'Master Risk-Tier Sets (Tier 0–8)' },
    { key: 'universal', title: 'Universal Multi-Broker & Multi-Asset Sets' },
    { key: 'broker', title: 'Broker Time, DST & Account Profile Sets' },
    { key: 'symbol', title: 'Per-Symbol Sets' },
  ];
  const groupedHtml = categories.map((cat) => {
    const items = files.filter((f) => (f.category || 'symbol') === cat.key);
    if (!items.length) return '';
    const linksHtml = items.map((f) => {
      const applyTier = ver.supportsTierZip && (f.category || 'symbol') === 'symbol';
      const sep = (f.url || '').includes('?') ? '&' : '?';
      const href = applyTier ? `${f.url}${sep}tier=${encodeURIComponent(state.dlTier)}` : f.url;
      const dlName = applyTier && f.name.endsWith('.set')
        ? `${f.name.slice(0, -4)}_${tierObj.fileTag}.set`
        : f.name;
      const displayLabel = applyTier ? dlName : (f.label || f.name);
      const btnCls = cat.key === 'account' ? 'btn btn-sm btn-primary' : (cat.key === 'universal' || cat.key === 'broker') ? 'btn btn-sm' : 'btn btn-sm';
      return `<a class="${btnCls}" href="${escapeHtml(href)}" download="${escapeHtml(dlName)}" style="justify-content:space-between;">` +
        `<span class="mono">${escapeHtml(displayLabel)}</span>` +
        `<span aria-hidden="true">&darr;</span>` +
        `</a>`;
    }).join('');
    return `<div class="file-cat-group">` +
      `<h4 class="file-cat-title">${escapeHtml(cat.title)} (${items.length})</h4>` +
      `<div class="preset-grid">${linksHtml}</div>` +
      `</div>`;
  }).filter(Boolean).join('');

  const dailyLabel = ver.geoDailyReturnPct != null ? 'True Daily (Geo) / Arith' : 'Avg Daily Profit (vs $10k)';
  const dailyHtml = ver.geoDailyReturnPct != null
    ? `${fmtSigned(ver.geoDailyReturnPct, '%/d', 3)} <span style="font-size:0.78em;opacity:0.78;">(${fmtPctLarge(ver.avgDailyProfitPct, 2)}/d)</span>`
    : `${fmtPctLarge(ver.avgDailyProfitPct, 2)}/d`;

  panel.innerHTML = `
    <div class="card-header" style="margin-block-end:0.75rem;">
      <div>
        <div style="display:flex;align-items:center;gap:0.55rem;flex-wrap:wrap;">
          <h3 class="card-title" style="font-size:1.05rem;">${escapeHtml(ver.title || `Apex MTF Scalper ${ver.id}`)}</h3>
          <span class="pill ${badgeCls}">${escapeHtml(ver.badge || ver.sizing || ver.id)}</span>
        </div>
        <p class="card-sub" style="margin-block-start:0.25rem;">${escapeHtml(ver.keyUpgrade || '')}</p>
      </div>
    </div>

    <div class="version-meta-grid">
      <div><span>Default Sizing</span><strong>${escapeHtml(ver.sizing)}</strong></div>
      <div><span>Slots Cap</span><strong class="mono">${Number(ver.slotsCap)} slots</strong></div>
      <div><span>Pairs+ (5Y · IS · OOS)</span><strong class="mono">${escapeHtml(ver.pairs5yIsOos)}</strong></div>
      <div><span>Trades</span><strong class="mono">${Number(ver.trades).toLocaleString()}</strong></div>
      <div><span>WR / PF</span><strong class="mono">${Number(ver.winRate).toFixed(2)}% / ${Number(ver.profitFactor).toFixed(2)}</strong></div>
      <div><span>Net Pips</span><strong class="mono ${ver.netPips >= 0 ? 'text-pos' : 'text-neg'}">${fmtSigned(ver.netPips, 'p', 1)}</strong></div>
      <div><span>${dailyLabel}</span><strong class="mono ${ver.avgDailyProfitPct >= 0 ? 'text-pos' : 'text-neg'}">${dailyHtml}</strong></div>
      <div><span>Final Equity</span><strong class="mono text-pos">${fmtCompactMoney(ver.finalBalance)}</strong></div>
      <div><span>Max DD</span><strong class="mono">${Number(ver.maxDdPct).toFixed(2)}%</strong></div>
      <div><span>OOS 2025 / 2026</span><strong class="mono"><span class="${ver.oos2025ReturnPct >= 0 ? 'text-pos' : 'text-neg'}">${fmtPctLarge(ver.oos2025ReturnPct, 1)}</span> / <span class="${ver.oos2026ReturnPct >= 0 ? 'text-pos' : 'text-neg'}">${fmtPctLarge(ver.oos2026ReturnPct, 1)}</span></strong></div>
    </div>

    <div class="version-actions-bar">
      <a class="btn ${ver.id === 'v12.0' ? 'btn-primary' : ver.id === 'v11.1' ? 'btn-gold' : 'btn-primary'}" href="${escapeHtml(bundleHref)}" download="ApexMTF_${escapeHtml(ver.id)}_Complete_Folder.zip">Download Complete ${escapeHtml(ver.id)} Folder (.zip &mdash; EAs + All Presets)</a>
      ${tierControlsHtml}
      ${labBtnHtml}
    </div>

    <details class="collapsible-files"${state.versionFilesOpen ? ' open' : ''}>
      <summary>Inspect / download individual <code>.set</code> files inside <strong>${escapeHtml(ver.id)}</strong> folder (${files.length} files)</summary>
      ${groupedHtml || '<p class="card-sub">All presets are bundled in the combined .zip folder above.</p>'}
    </details>
  `;
}

function loadVersionInLab(verId) {
  const verMap = {
    'v12.0': 'v12',
    'v11.1': 'v11_1',
    'v11.0': 'v11',
    'v10.1': 'v10_1',
    'v10.0': 'v10_0',
    'v9.0': 'v9',
    'v8.0': 'v8',
  };
  const labVer = verMap[verId];
  if (!labVer) return;
  const presetSel = $('#lab-preset-ver');
  if (presetSel) presetSel.value = labVer;
  const sym = $('#lab-symbol')?.value || 'EURUSD';
  populateLabFromOptimal(sym);

  if (verId === 'v12.0') {
    $('#sim-init-bal').value = 10000;
    state.simUnit = 'USC';
    applySimTierPreset('optimum');
    for (const b of $$('[data-sim-acct]')) {
      b.setAttribute('aria-pressed', String(b.dataset.simAcct === '10000|cent'));
    }
    triggerPortfolioSim();
  } else if (verId === 'v11.1') {
    $('#sim-init-bal').value = 10000;
    applySimTierPreset('turboV8');
    for (const b of $$('[data-sim-acct]')) {
      b.setAttribute('aria-pressed', String(b.dataset.simAcct === '10000|turbo'));
    }
    triggerPortfolioSim();
  } else if (verId === 'v11.0') {
    $('#sim-init-bal').value = 10000;
    state.simUnit = 'USD';
    applySimTierPreset('optimum');
    for (const b of $$('[data-sim-acct]')) b.setAttribute('aria-pressed', 'false');
    triggerPortfolioSim();
  }

  activateMainTab('tab-lab', true);
  triggerLabRun(`Loaded ${verId} parameters in Live Backtest Lab…`);
  announce(`Loaded ${verId} into Live Backtest Lab.`);
}

async function loadVersionsArchive() {
  try {
    const r = await fetch('/api/presets');
    if (r.ok) {
      const pData = await r.json();
      const all = pData.presets || [];
      state.presetsCache.accountPresets = pData.accountPresets || all.filter((f) => f.startsWith('ApexMTF_Account_'));
      state.presetsCache.masterTiers = pData.masterTiers || all.filter((f) => f.startsWith('ApexMTF_Tier'));
      state.presetsCache.universalPresets = pData.universalPresets || all.filter((f) => f.startsWith('ApexMTF_Universal_'));
      state.presetsCache.brokerPresets = pData.brokerPresets || all.filter((f) => f.startsWith('ApexMTF_Broker_'));
      state.presetsCache.symbolPresets = pData.symbolPresets || all.filter((f) => !f.startsWith('ApexMTF_Tier') && !f.startsWith('ApexMTF_Account_') && !f.startsWith('ApexMTF_Universal_') && !f.startsWith('ApexMTF_Broker_'));
    }
  } catch {
    // Non-fatal
  }

  try {
    const resp = await fetch('/api/versions');
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    if (!data || !Array.isArray(data.versions) || data.versions.length === 0) {
      throw new Error('Empty versions payload');
    }
    state.versionsData = data;
  } catch {
    state.versionsData = buildFallbackVersionsData();
  }

  if (state.versionsData.masterBundleUrl && $('#dl-bundle-all')) {
    $('#dl-bundle-all').href = state.versionsData.masterBundleUrl;
  }
  if ($('#dl-bundle-v12')) {
    $('#dl-bundle-v12').href = '/api/bundle/v12.0';
  }
  if (state.versionsData.accountsBundleUrl && $('#dl-bundle-accounts')) {
    $('#dl-bundle-accounts').href = state.versionsData.accountsBundleUrl;
  }
  if (state.versionsData.universalBundleUrl && $('#dl-bundle-universal')) {
    $('#dl-bundle-universal').href = state.versionsData.universalBundleUrl;
  }
  if (state.versionsData.brokersBundleUrl && $('#dl-bundle-brokers')) {
    $('#dl-bundle-brokers').href = state.versionsData.brokersBundleUrl;
  }
  state.selectedVersionId = state.versionsData.defaultVersion || 'v12.0';
  renderVersionTabs();
  renderVersionPanel();
}

function initVersionHub() {
  const tablist = $('#version-tablist');
  if (tablist) {
    tablist.addEventListener('click', (e) => {
      const btn = e.target.closest('.version-tab');
      if (btn && btn.dataset.verId) {
        selectVersionTab(btn.dataset.verId, false);
      }
    });
    tablist.addEventListener('keydown', (e) => {
      const tabs = Array.from(tablist.querySelectorAll('.version-tab'));
      const curIdx = tabs.indexOf(document.activeElement);
      if (curIdx < 0 || !tabs.length) return;
      let nextIdx = -1;
      if (e.key === 'ArrowRight') nextIdx = (curIdx + 1) % tabs.length;
      else if (e.key === 'ArrowLeft') nextIdx = (curIdx - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = tabs.length - 1;
      if (nextIdx >= 0) {
        e.preventDefault();
        selectVersionTab(tabs[nextIdx].dataset.verId, true);
      }
    });
  }

  const panel = $('#version-hub-panel');
  if (panel) {
    panel.addEventListener('change', (e) => {
      if (e.target && e.target.matches('[data-version-tier-select]')) {
        state.dlTier = e.target.value;
        const details = panel.querySelector('details.collapsible-files');
        if (details) state.versionFilesOpen = details.open;
        renderVersionPanel();
        const newSel = panel.querySelector('[data-version-tier-select]');
        if (newSel) newSel.focus();
      }
    });
    panel.addEventListener('click', (e) => {
      const labBtn = e.target.closest('[data-load-ver-lab]');
      if (labBtn && labBtn.dataset.loadVerLab) {
        loadVersionInLab(labBtn.dataset.loadVerLab);
      }
    });
    panel.addEventListener('toggle', (e) => {
      if (e.target && e.target.matches('details.collapsible-files')) {
        state.versionFilesOpen = e.target.open;
      }
    }, true);
  }
}

async function ensureTurboTierInReport() {
  const pf = state.report && state.report.portfolio;
  if (!pf) return;
  if (!pf.tiers) pf.tiers = {};
  if (pf.tiers.turboV8) return;
  try {
    const resp = await fetch('/api/portfolio-sim', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        initialBalance: 10000,
        reinvestPct: 100,
        maxRiskDollars: 0,
        riskMultiplier: 1.85,
        maxAccountSlots: 10,
        maxPerCurrencySlots: 4,
        maxDailyLossPct: 5.5,
        commissionPerLot: 7.0,
        useDdThrottle: false,
      }),
    });
    if (!resp.ok) return;
    const sim = await resp.json();
    const o25Ret = sim.oos2025?.returnPct ?? 0;
    const o26Ret = sim.oos2026?.returnPct ?? 0;
    const compOosPct = ((1 + o25Ret / 100) * (1 + o26Ret / 100) - 1) * 100;
    pf.tiers.turboV8 = {
      ...sim,
      label: TIER_META.turboV8.label,
      netReturnPct: sim.returnPct,
      oosReturnPct: Number(compOosPct.toFixed(2)),
      oosTrades: (sim.oos2025?.trades || 0) + (sim.oos2026?.trades || 0),
      oosNetPips: Number(((sim.oos2025?.netPips || 0) + (sim.oos2026?.netPips || 0)).toFixed(1)),
      maxAccountSlots: 10,
      maxPerCurrencySlots: 4,
      riskMultiplier: 1.85,
    };
  } catch {
    // Non-fatal fallback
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
  initVersionHub();

  for (const btn of $$('[data-tier-key]')) {
    btn.addEventListener('click', () => setSelectedOverviewTier(btn.dataset.tierKey));
  }
  for (const btn of $$('[data-activate-tier]')) {
    btn.addEventListener('click', () => setSelectedOverviewTier(btn.dataset.activateTier));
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
    syncTierMetaFromReport();
    await ensureTurboTierInReport();

    const symEntries = Object.entries(state.manifest.symbols || {});
    const totalBars = symEntries.reduce((s, [, x]) => s + x.barCount, 0);
    $('#data-coverage-pill').textContent = `${(totalBars / 1e6).toFixed(2)}M M1 Bars • ${symEntries.length} Pairs • $7/Lot ECN (2022–2026)`;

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

    const pf = state.report.portfolio || {};
    if ($('#sim-reinv') && pf.reinvestPct != null) $('#sim-reinv').value = pf.reinvestPct;
    if ($('#sim-slots') && pf.maxAccountSlots != null) $('#sim-slots').value = pf.maxAccountSlots;
    if ($('#sim-ccy') && pf.maxPerCurrencySlots != null) $('#sim-ccy').value = pf.maxPerCurrencySlots;
    if ($('#sim-daily-loss') && pf.maxDailyLossPct != null) $('#sim-daily-loss').value = pf.maxDailyLossPct;
    if ($('#sim-comm') && pf.commissionPerLotUsd != null) $('#sim-comm').value = pf.commissionPerLotUsd;
    if ($('#sim-dd-throttle')) $('#sim-dd-throttle').checked = pf.useDdThrottle !== false;

    renderOverview();
    renderArchAndLedger();
    populateLabFromOptimal('EURUSD');
    await loadVersionsArchive();
    state.booted = true;
    // Warm up live portfolio simulator and initial Lab evaluation on load
    triggerPortfolioSim();
    triggerLabRun('Initial live evaluation…');
  } catch (err) {
    state.versionsData = buildFallbackVersionsData();
    renderVersionTabs();
    renderVersionPanel();
    $('#pf-trades').textContent = 'ERR';
    announce(`Failed loading benchmark report: ${err.message}`);
  }
}

boot();
