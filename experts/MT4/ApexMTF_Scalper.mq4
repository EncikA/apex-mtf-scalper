//+------------------------------------------------------------------+
//|                                              ApexMTF_Scalper.mq4 |
//|   v12.00 — $7/Lot ECN + True Daily Low-DD + Universal Broker EA  |
//|   14 Distinct TP/SL + Nearest-TP + Currency Cap + DD Throttle    |
//|   No Offline Charts Required — Real-Time In-Memory M3 Aggregator |
//+------------------------------------------------------------------+
#property copyright "Apex MTF Scalper Quantitative Research"
#property version   "12.00"
#property description "v12.00 MT4 Institutional 24/5 M1+Synthetic M3 Scalping EA ($7.00/Lot ECN Rules 1-4, True Daily Low-DD Currency Cap & 3/5/8% DD Throttle, Broker Auto-GMT/DST & Midnight Rollover Guard, Universal Symbol Prefix/Suffix & Multi-Asset Auto-Calibration, 14 Distinct IS-Optimal TP/SL, Nearest-TP Snap, 8 Built-In Risk Tiers incl. Tier 8 Prop-Safe 7.38% MaxDD, 57 Ready .set Files)."
#property strict

enum ENUM_RISK_TIER
{
   TIER_CUSTOM_INPUTS     = 0, // Custom (Use InpProfitReinvestPct & InpMaxRiskDollars)
   TIER_FULL_COMPOUND_100 = 1, // Tier 1: Full Compound (100% Reinvest, No Cap)
   TIER_ECN_100LOT_CAP    = 2, // Tier 2: ECN 100-Lot Cap (100% Reinvest, $20k max risk/slot)
   TIER_HALF_KELLY_50     = 3, // Tier 3: Half-Kelly (50% Reinvest, 50% Vaulted)
   TIER_PROFIT_VAULT_20   = 4, // Tier 4: Profit-Vault (20% Reinvest, 80% Locked)
   TIER_FIXED_BASE_0      = 5, // Tier 5: Fixed-Base (0% Reinvest, Linear Risk)
   TIER_OPTIMUM_VAULT     = 6, // Tier 6: Flagship True Daily Low-DD Vault (13.61% DD, $7/lot)
   TIER_TURBO_V8          = 7, // Tier 7: v8-Turbo Max Compound (100% Reinvest, 1.85x Risk)
   TIER_PROP_SAFE         = 8  // Tier 8: Prop-Firm Ultra-Low DD (50% Reinvest, 0.55x Risk, 7.38% DD)
};

enum ENUM_GOLD_PIP_MODE
{
   GOLD_PIP_010 = 0, // 1 pip = $0.10 (TP $3.70 / SL $2.30 - Institutional Default)
   GOLD_PIP_001 = 1  // 1 pip = $0.01 (TP $0.37 / SL $0.23 - Micro Pip)
};

enum ENUM_ENTRY_MODE
{
   MODE_CALMSNAP    = 0, // CalmSnap (Macro Value Snapback)
   MODE_IMPULSEBO   = 1, // ImpulseBO (Calm Donchian Breakout)
   MODE_HYBRID      = 2, // Hybrid (CalmSnap + ImpulseBO)
   MODE_SNAP_RANGE  = 3, // Snap+Range (24/5 Continuous: CalmSnap + RangeRevert)
   MODE_ALLWEATHER  = 4, // AllWeather (24/5 Continuous: Snap + BO + RangeRevert)
   MODE_WICKSNAP    = 5, // WickSnap (2-Bar M3 Wick & RSI Snapback)
   MODE_WICK_RANGE  = 6, // Wick+Range (24/5 WickSnap + WickRange)
   MODE_TREND_PULSE = 7  // TrendPulse 24/5 (Snap + Range + M3 EMA21 Pullback)
};

enum ENUM_TIME_MODE
{
   TIME_AUTO_BROKER_GMT      = 0, // Auto-Detect Broker GMT Offset Live (Tester uses Offset + Auto-DST)
   TIME_BROKER_SERVER_DIRECT = 1, // Use Broker Server Clock Directly (No GMT Shift)
   TIME_FORCE_UTC_GMT        = 2  // Force Platform UTC/GMT Clock (TimeGMT)
};

//--- Inputs: General, 8-Tier Risk, Per-Pair TP/SL, Nearest-TP & v12.00 Execution Controls (Exact 87 Matched Keys)
input bool               InpAutoSymbolPreset        = true;               // Auto-load v12.0 walk-forward preset by symbol name (14/14 5Y profitable)
input bool               InpUsePresetTpSl           = true;               // Use IS-calibrated per-pair distinct TP & SL (20-42p / 15-27p) when auto-preset is on
input bool               InpUsePresetRisk           = true;               // Use IS-calibrated risk % per symbol when auto-preset is on
input ENUM_GOLD_PIP_MODE InpGoldPipMode             = GOLD_PIP_010;       // Gold (XAUUSD) pip scale ($0.10/pip institutional default)
input double             InpTakeProfitPips          = 35.0;               // Manual Take Profit (pips; overridden when InpAutoSymbolPreset && InpUsePresetTpSl)
input double             InpStopLossPips            = 21.0;               // Manual Stop Loss (pips; overridden when InpAutoSymbolPreset && InpUsePresetTpSl)
input bool               InpUseNearestTP            = true;               // Snap TP to nearest closed-M3 structural swing high/low ahead of entry
input int                InpNearestTPLookbackM3     = 20;                 // Closed M3 bars lookback for Nearest-TP structural pivot scan
input double             InpNearestTPBufferPips     = 1.0;                // Front-run buffer inside M3 structural high/low (pips)
input double             InpNearestTPMinRatio       = 0.68;               // Minimum Nearest-TP distance ratio vs pair base TP (0.50-0.98)
input double             InpRiskPercent             = 0.50;               // Manual risk per slot (% sizing capital; 0 = Fixed Lots)
input double             InpRiskMultiplier          = 1.00;               // Risk multiplier across pair risk % (1.00 = Low-DD; 0.55 = Prop-Safe; 1.85 = v8-Turbo)
input double             InpFixedLots               = 0.0;                // Fixed Lots per slot (used only if RiskPercent <= 0)
input double             InpBaseCapital             = 0.0;                // Profit-Vault base capital (0 = snapshot equity on OnInit; 10K-100K for Cent/USD sets)
input ENUM_RISK_TIER     InpRiskTier                = TIER_OPTIMUM_VAULT; // Built-in risk tier (6 = True Daily Low-DD; 8 = Prop-Safe <10% DD; 7 = v8-Turbo)
input double             InpProfitReinvestPct       = 100.0;              // Reinvest % of gains above base (100 = Full/Low-DD, 50 = Half/Prop, 20 = Vault, 0 = Fixed)
input double             InpMaxRiskDollars          = 0.0;                // Max risk cap per slot in account currency (0 = uncapped, 20000 = ECN 100-lot cap)
input double             InpMaxFloatingDdPct        = 0.0;                // Optional daily closed+floating equity guard % (0 = off, closes symbol orders)
input double             InpDailyProfitTargetPct    = 0.0;                // Optional daily realized profit target lock (%, 0 = uncapped)
input int                InpMaxAccountOpenTrades    = 8;                  // Max concurrent open trades across ALL charts with this Magic
input int                InpMaxConcurrentTrades     = 2;                  // Max concurrent same-direction slots on this symbol (1-8)
input int                InpMinSlotSpacingBarsM1    = 5;                  // Min M1 bars between consecutive entries
input double             InpMinSlotDistancePips     = 3.5;                // Min price spacing between open slots (pips, 0 = off)
input bool               InpEvaluateEveryM1Bar      = true;               // Evaluate every M1 bar open (false = fresh M3 close only)
input double             InpMaxSpreadPips           = 0.0;                // Max spread in pips (0 = Auto: 4.5p FX / 5.0p Cross / 6.5p Gold; <0 = disable)
input double             InpMaxDailyLossPct         = 3.5;                // Account daily realized loss circuit breaker (%)
input bool               InpUseBreakEven            = true;               // Manual Break-Even lock (overridden when InpAutoSymbolPreset=true)
input double             InpBETriggerPips           = 18.6;               // Break-Even trigger distance (pips)
input double             InpBELockPips              = 2.0;                // Break-Even profit lock (pips, +$7/lot comm when InpCommissionAwareBE=true)
input bool               InpUseTrailingStop         = true;               // Enable step trailing stop loss (overridden when InpAutoSymbolPreset=true)
input double             InpTrailStartPips          = 25.9;               // Profit trigger to start trailing SL (pips)
input double             InpTrailDistancePips       = 10.0;               // Trailing SL distance behind profit milestone (pips)
input double             InpTrailStepPips           = 10.0;               // Profit step per trailing SL move (pips)
input bool               InpTrailExtendTP           = false;              // Extend TP in 2 steps on 10-pip runner steps (false when Nearest-TP active)
input bool               InpUseValidSetupReEntry    = true;               // Re-enter when MTF setup remains valid after profit/trail lock
input int                InpReEntryWindowBarsM1     = 90;                 // Post-profit continuation re-entry window (M1 bars)
input int                InpSlippagePoints          = 20;                 // Max slippage (points)
input int                InpMagicNumber             = 20261224;           // Magic Number
input bool               InpShowHUD                 = true;               // Show On-Chart Status HUD

//--- Inputs: Session & Entry Timing (session hours always respected when != 0..24)
input ENUM_ENTRY_MODE    InpEntryMode               = MODE_WICKSNAP;      // Signal Archetype
input int                InpSessionStartUTC         = 0;                  // Session Start Hour (0-23; 0-24 = 24/5 Continuous)
input int                InpSessionEndUTC           = 24;                 // Session End Hour (0-24; 0-24 = 24/5 Continuous)
input int                InpCooldownBarsM1          = 0;                  // Cooldown M1 bars after full flat exit

//--- Inputs: Layer 1 (M30 Macro Trend)
input int                InpM30_EmaFast             = 24;                 // M30 Fast EMA
input int                InpM30_EmaSlow             = 96;                 // M30 Slow EMA
input double             InpM30_MinSlopePips        = 0.0;                // M30 Fast EMA min 3-bar slope (pips)

//--- Inputs: Layer 2 (M15 Structure & Regime Router)
input int                InpM15_EmaFast             = 12;                 // M15 Fast EMA
input int                InpM15_EmaSlow             = 48;                 // M15 Slow EMA
input double             InpM15_TrendTolATR         = 0.00;               // M15 EMA separation tolerance (x ATR14)
input double             InpM15_MinER               = 0.28;               // ImpulseBO min Kaufman ER(10)
input double             InpM15_MaxER               = 0.42;               // CalmSnap max Kaufman ER(10)

//--- Inputs: Layer 3 (Synthetic M3 Calm-ATR & Setup Geometry)
input int                InpM3_EmaFast              = 9;                  // M3 Fast EMA
input int                InpM3_EmaSlow              = 21;                 // M3 Slow EMA
input double             InpM3_MinAtrPips           = 0.40;               // M3 min ATR(14) (pips)
input double             InpM3_MaxAtrPips           = 3.00;               // M3 max ATR(14) (pips)
input double             InpM3_MaxAtrBps            = 0.00;               // Adaptive price-scaled max M3 ATR (bps, 0 = off)
input double             InpM3_StretchAtrM15        = 1.20;               // CalmSnap stretch beyond M15 Fast EMA (x M15 ATR14)
input double             InpM3_MaxStretchAtrM15     = 3.20;               // Waterfall crash stretch cap (x M15 ATR14, 0 = off)
input double             InpM3_OversoldRsi          = 38.0;               // CalmSnap/RangeRevert M3 RSI(9) threshold
input int                InpM3_DonchianBars         = 20;                 // ImpulseBO M3 lookback bars
input double             InpM3_MaxBoxAtrM15         = 3.50;               // ImpulseBO max box height (x M15 ATR14)
input double             InpRange_MaxER             = 0.24;               // RangeRevert max Kaufman ER(10)
input double             InpRange_StretchAtrM15     = 1.40;               // RangeRevert stretch beyond M15 Fast EMA (x M15 ATR14)
input bool               InpRange_TrendGuard        = true;               // Guard RangeRevert from fighting active M30 trend

//--- Inputs: Layer 4 (M1 Confirmation & Shock Guard)
input int                InpM1_EmaFast              = 9;                  // M1 Fast EMA
input double             InpM1_MinBodyRatio         = 0.00;               // M1 min candle body/range ratio
input double             InpM1_MaxRangePips         = 14.0;               // M1 max single-bar shock range (pips, 0 = off)
input bool               InpM1_RequireMicroBreak    = false;              // M1 require close break beyond bar[2] high/low

//--- Inputs: Compatibility & Execution Diagnostics
input string             InpPresetTargetSymbol      = "UNIVERSAL";        // Target symbol ('UNIVERSAL' = auto-adapt any broker chart)
input bool               InpPortfolioAll14Pairs     = false;              // MT5-only multi-symbol flag (attach one M1 chart per pair on MT4)
input bool               InpBrokerExecutionSelfTest = false;              // Open & immediately close 1 min-lot trade on start to verify broker execution

//--- Inputs: v12.00 $7.00/Lot Raw-ECN Commission Rules & Low-DD Portfolio Guards
input double             InpCommissionPerLot        = 7.0;                // Round-turn commission per 1.00 std lot ($7.00 Raw-ECN default; 0 = zero-comm)
input bool               InpCommissionAwareBE       = true;               // Rule 2: Add round-turn commission pips to Break-Even & Trail lock floor
input double             InpMaxCostPctOfTP          = 22.0;               // Rule 3: Skip entry if (spread + $7/lot comm) > % of effective Nearest-TP (0 = off)
input bool               InpUseDdThrottle           = true;               // Drawdown-adaptive risk throttle (3%->0.80x, 5%->0.60x, 8%->0.40x)
input int                InpMaxPerCurrencySlots     = 2;                  // Max concurrent open trades sharing any single currency (USD/EUR/JPY/etc., 0 = off)

//--- Inputs: v12.00 Broker Time, Auto-DST & Midnight Rollover Settings
input ENUM_TIME_MODE     InpTimeMode                = TIME_AUTO_BROKER_GMT; // Time sync mode (0=Auto Broker GMT, 1=Direct Server Clock, 2=Force UTC)
input int                InpBrokerGMTOffsetHours    = 2;                  // Broker winter GMT offset in hours (EET=2, UTC=0, MYT/SGT=8; Tester fallback)
input bool               InpBrokerAutoDST           = true;               // Auto-add +1h during US/EET summer DST (2nd Sun Mar -> 1st Sun Nov)
input bool               InpAvoidRolloverWindow     = true;               // Pause new entries during broker midnight swap/rollover spread spike
input int                InpRolloverStartMinute     = 1435;               // Rollover pause start minute of broker day (1435 = 23:55 server time)
input int                InpRolloverEndMinute       = 5;                  // Rollover pause end minute of broker day (5 = 00:05 server time)
input bool               InpAutoAdaptBrokerSettings = true;               // Auto-adapt Cent/Mini/Standard contract scaling & broker rules

//--- Inputs: v12.00 Universal Symbol Compatibility & Multi-Asset Resolver
input bool               InpUniversalSymbolMode     = true;               // Auto-strip any broker prefix/suffix & auto-calibrate FX/Metals/Indices/Crypto
input string             InpBrokerSymbolPrefix      = "";                 // Optional explicit broker symbol prefix (e.g. '#' or 'fx.')
input string             InpBrokerSymbolSuffix      = "";                 // Optional explicit broker symbol suffix (e.g. '.raw', 'c', 'm', '.pro')
input string             InpCustomSymbolsList       = "";                 // MT5 multi-symbol list (on MT4 attach Universal .set to each desired M1 chart)

//--- Active Config Struct
struct ActiveConfig
{
   string presetName;
   ENUM_ENTRY_MODE entryMode;
   double tpPips, slPips;
   bool useNearestTp;
   int nearestTpLookbackM3;
   double nearestTpBufferPips, nearestTpMinRatio;
   double riskPct;
   int sessStartUtc, sessEndUtc, cooldownBars;
   int maxPositions, minSpacingBars;
   double minSlotDistPips;
   bool evalEveryM1;
   bool useBreakEven;
   double beTriggerPips;
   double beLockPips;
   bool useTrailing;
   double trailStartPips;
   double trailDistPips;
   double trailStepPips;
   bool trailExtendTp;
   bool useReEntry;
   int reEntryWindowBars;
   double defaultMaxSpreadPips;
   double maxSpreadPips;
   int m30Fast, m30Slow;
   double m30MinSlope;
   int m15Fast, m15Slow;
   double m15TolAtr, m15MinEr, m15MaxEr;
   int m3Fast, m3Slow;
   double m3MinAtr, m3MaxAtr, m3MaxAtrBps, m3StretchAtr, m3MaxStretchAtr, m3RsiExtreme;
   int m3Donchian;
   double m3MaxBoxAtr;
   double rangeMaxEr, rangeStretchAtr;
   bool rangeTrendGuard;
   int m1Fast;
   double m1MinBody, m1MaxRangePips;
   bool m1MicroBreak;
};

ActiveConfig g_cfg;
double   g_pipSize             = 0.0001;
double   g_baseCapital         = 0.0;
double   g_peakEquity          = 0.0;
datetime g_lastM1BarTime       = 0;
datetime g_lastM3BarTime       = 0;
datetime g_lastEntryTime       = 0;
datetime g_lastExitTime        = 0;
datetime g_initServerTime      = 0;
int      g_lastProcessedTicket = 0;
datetime g_lastProfitExitTime  = 0;
int      g_lastProfitDir       = 0;
int      g_reEntryChain        = 0;
int      g_lastDayKey          = -1;
double   g_dayStartEquity      = 0.0;
int      g_lastBrokerOffsetH   = 0;
int      g_lastBrokerMinOfDay  = 0;
string   g_lastStatus          = "Initializing";
bool     g_testerSpreadChecked = false;
bool     g_selfTestDone        = false;
bool     g_minLotWarned        = false;
long     g_cntBars             = 0;
long     g_cntSyncWait         = 0;
long     g_cntSpreadBlock      = 0;
long     g_cntCostBlock        = 0;
long     g_cntAtrBlock         = 0;
long     g_cntShockBlock       = 0;
long     g_cntSignals          = 0;
long     g_cntOrdersOk         = 0;
long     g_cntOrdersFail       = 0;
long     g_cntTrailMods        = 0;
long     g_cntReEntries        = 0;
long     g_cntNearestSnaps     = 0;
double   g_lastCommPips        = 0.0;
int      g_lastOrderErr        = 0;

//--- Synthetic M3 Bar Arrays (chronological: index 0 = oldest, count-1 = latest closed)
datetime g_m3T[];
double   g_m3O[], g_m3H[], g_m3L[], g_m3C[];
int      g_m3Count = 0;

string NormalizeSymbolKey(string raw)
{
   StringToUpper(raw);
   string out = "";
   int len = StringLen(raw);
   for(int i = 0; i < len; i++)
   {
      ushort ch = StringGetCharacter(raw, i);
      if(ch == '/' || ch == '.' || ch == '-' || ch == '_' || ch == ' ' || ch == '#' || ch == '+')
         continue;
      out += ShortToString(ch);
   }
   return out;
}

bool IsGoldSymbol(string sym)
{
   string u = NormalizeSymbolKey(sym);
   return (StringFind(u, "XAU") >= 0 || StringFind(u, "GOLD") >= 0);
}

bool IsSilverSymbol(string sym)
{
   string u = NormalizeSymbolKey(sym);
   return (StringFind(u, "XAG") >= 0 || StringFind(u, "SILVER") >= 0);
}

bool IsCryptoSymbol(string sym)
{
   string u = NormalizeSymbolKey(sym);
   return (StringFind(u, "BTC") >= 0 || StringFind(u, "ETH") >= 0 || StringFind(u, "SOL") >= 0 ||
           StringFind(u, "XRP") >= 0 || StringFind(u, "LTC") >= 0 || StringFind(u, "DOGE") >= 0 ||
           StringFind(u, "BNB") >= 0 || StringFind(u, "ADA") >= 0 || StringFind(u, "CRYPTO") >= 0);
}

bool IsIndexSymbol(string sym)
{
   string u = NormalizeSymbolKey(sym);
   return (StringFind(u, "US30") >= 0 || StringFind(u, "DJ30") >= 0 || StringFind(u, "WS30") >= 0 ||
           StringFind(u, "NAS100") >= 0 || StringFind(u, "USTEC") >= 0 || StringFind(u, "NDX") >= 0 || StringFind(u, "US100") >= 0 ||
           StringFind(u, "SPX500") >= 0 || StringFind(u, "US500") >= 0 || StringFind(u, "SP500") >= 0 ||
           StringFind(u, "GER40") >= 0 || StringFind(u, "DE40") >= 0 || StringFind(u, "DAX") >= 0 ||
           StringFind(u, "UK100") >= 0 || StringFind(u, "JP225") >= 0 || StringFind(u, "AUS200") >= 0 || StringFind(u, "HK50") >= 0);
}

bool IsCentAccount()
{
   string acctCur = AccountCurrency();
   StringToUpper(acctCur);
   return (StringFind(acctCur, "USC") >= 0 || StringFind(acctCur, "CENT") >= 0 ||
           StringFind(acctCur, "CNT") >= 0 || StringFind(acctCur, "EUC") >= 0 ||
           StringFind(acctCur, "GBC") >= 0);
}

void ExtractCurrencyPair(string sym, string &baseCcy, string &quoteCcy)
{
   string u = NormalizeSymbolKey(sym);
   if(IsGoldSymbol(sym))   { baseCcy = "XAU"; quoteCcy = "USD"; return; }
   if(IsSilverSymbol(sym)) { baseCcy = "XAG"; quoteCcy = "USD"; return; }
   if(IsCryptoSymbol(sym)) { baseCcy = StringSubstr(u, 0, MathMin(3, StringLen(u))); quoteCcy = "USD"; return; }
   if(IsIndexSymbol(sym))  { baseCcy = "IDX"; quoteCcy = "USD"; return; }
   string ccys[8] = {"USD", "EUR", "GBP", "JPY", "CHF", "AUD", "CAD", "NZD"};
   int firstPos = 999, secondPos = 999;
   string firstC = "", secondC = "";
   for(int i = 0; i < 8; i++)
   {
      int p = StringFind(u, ccys[i]);
      if(p >= 0)
      {
         if(p < firstPos)
         {
            secondPos = firstPos; secondC = firstC;
            firstPos = p; firstC = ccys[i];
         }
         else if(p < secondPos)
         {
            secondPos = p; secondC = ccys[i];
         }
      }
   }
   if(StringLen(firstC) == 3 && StringLen(secondC) == 3)
   {
      baseCcy = firstC;
      quoteCcy = secondC;
      return;
   }
   baseCcy  = (StringLen(u) >= 3) ? StringSubstr(u, 0, 3) : u;
   quoteCcy = (StringLen(u) >= 6) ? StringSubstr(u, 3, 3) : "USD";
}

double CalcPipSize(string sym)
{
   if(IsGoldSymbol(sym))
      return (InpGoldPipMode == GOLD_PIP_001) ? 0.01 : 0.10;
   if(IsIndexSymbol(sym) || IsCryptoSymbol(sym))
   {
      double pt = MarketInfo(sym, MODE_POINT);
      int dg    = (int)MarketInfo(sym, MODE_DIGITS);
      if(pt <= 0.0) pt = 0.01;
      if(dg >= 2) return 1.0;
      return MathMax(pt, 0.10);
   }
   int d = (int)MarketInfo(sym, MODE_DIGITS);
   double pt = MarketInfo(sym, MODE_POINT);
   if(pt <= 0.0) pt = 0.00001;
   if(d == 5 || d == 3) return pt * 10.0;
   return pt;
}

double NormalizeToTick(double price)
{
   double ts = MarketInfo(Symbol(), MODE_TICKSIZE);
   if(ts > 0.0)
      return NormalizeDouble(MathRound(price / ts) * ts, Digits);
   return NormalizeDouble(price, Digits);
}

int CalcLotDigits(double lotStep)
{
   int d = 0;
   double s = (lotStep > 0.0) ? lotStep : 0.01;
   while(d < 8 && MathAbs(s - MathRound(s)) > 1e-9)
   {
      s *= 10.0;
      d++;
   }
   return d;
}

//--- Rule 4: $7.00/lot Commission Auto-Scaled for Standard, Mini, Cent (USC), Metals, Indices & Crypto
double CalcCommissionPerLotAcctCcy(string sym)
{
   if(InpCommissionPerLot <= 0.0) return 0.0;
   double refContract = 100000.0;
   if(IsGoldSymbol(sym) || IsSilverSymbol(sym)) refContract = 100.0;
   else if(IsIndexSymbol(sym) || IsCryptoSymbol(sym)) refContract = 1.0;
   double contract = MarketInfo(sym, MODE_LOTSIZE);
   if(contract <= 0.0) contract = refContract;
   double scale = contract / refContract;
   if(scale <= 0.0) scale = 1.0;
   double centMult = (InpAutoAdaptBrokerSettings && IsCentAccount()) ? 100.0 : 1.0;
   return InpCommissionPerLot * scale * centMult;
}

double CalcCommissionPips(string sym, double pipSize)
{
   if(InpCommissionPerLot <= 0.0 || pipSize <= 0.0) return 0.0;
   double commPerLot = CalcCommissionPerLotAcctCcy(sym);
   if(commPerLot <= 0.0) return 0.0;
   double tickVal  = MarketInfo(sym, MODE_TICKVALUE);
   double tickSize = MarketInfo(sym, MODE_TICKSIZE);
   if(tickVal <= 0.0 || tickSize <= 0.0) return 0.0;
   double pipValPerLot = (pipSize / tickSize) * tickVal;
   if(pipValPerLot <= 1e-8) return 0.0;
   return MathMin(50.0, commPerLot / pipValPerLot);
}

//--- Drawdown-Adaptive Risk Throttle (3% -> 0.80x, 5% -> 0.60x, 8% -> 0.40x)
double GetDdThrottleScale()
{
   if(!InpUseDdThrottle || g_peakEquity <= 0.0) return 1.0;
   double eq = AccountEquity();
   if(eq <= 0.0) eq = AccountBalance();
   if(eq <= 0.0 || eq >= g_peakEquity) return 1.0;
   double curDd = ((g_peakEquity - eq) / g_peakEquity) * 100.0;
   if(curDd >= 8.0) return 0.40;
   if(curDd >= 5.0) return 0.60;
   if(curDd >= 3.0) return 0.80;
   return 1.0;
}

//--- Broker Time Sync: US/EET DST Detection, Auto-GMT Offset & Midnight Rollover
bool IsUsDstActiveMt4(datetime t)
{
   int mon = TimeMonth(t);
   if(mon < 3 || mon > 11) return false;
   if(mon > 3 && mon < 11) return true;
   int prevSun = TimeDay(t) - TimeDayOfWeek(t);
   if(mon == 3) return (prevSun >= 8);
   return (prevSun < 1);
}

void GetEffectiveTradingTimeMt4(datetime &effOut, int &outOffsetHours, int &outBrokerMinOfDay)
{
   datetime srv = TimeCurrent();
   outBrokerMinOfDay = TimeHour(srv) * 60 + TimeMinute(srv);

   if(InpTimeMode == TIME_BROKER_SERVER_DIRECT)
   {
      effOut = srv;
      outOffsetHours = 0;
      return;
   }
   if(InpTimeMode == TIME_FORCE_UTC_GMT)
   {
      effOut = TimeGMT();
      outOffsetHours = 0;
      return;
   }

   // TIME_AUTO_BROKER_GMT: Auto-detect live offset from TimeCurrent()-TimeGMT(); Tester uses InpBrokerGMTOffsetHours + Auto-DST
   if(!IsTesting())
   {
      datetime gmtLive = TimeGMT();
      long diffSec = (long)srv - (long)gmtLive;
      if(srv > 0 && gmtLive > 0 && MathAbs(diffSec) <= 54000)
      {
         outOffsetHours = (int)MathRound((double)diffSec / 3600.0);
         effOut = (datetime)((long)srv - (long)outOffsetHours * 3600);
         return;
      }
   }
   int dstAdd = (InpBrokerAutoDST && IsUsDstActiveMt4(srv)) ? 1 : 0;
   outOffsetHours = InpBrokerGMTOffsetHours + dstAdd;
   effOut = (datetime)((long)srv - (long)outOffsetHours * 3600);
}

bool IsInRolloverWindow(int brokerMinOfDay)
{
   if(!InpAvoidRolloverWindow) return false;
   int s = ((InpRolloverStartMinute % 1440) + 1440) % 1440;
   int e = ((InpRolloverEndMinute % 1440) + 1440) % 1440;
   if(s == e) return false;
   if(s < e) return (brokerMinOfDay >= s && brokerMinOfDay < e);
   return (brokerMinOfDay >= s || brokerMinOfDay < e);
}

void LoadActiveConfig()
{
   g_cfg.presetName      = "Manual Inputs";
   g_cfg.entryMode       = InpEntryMode;
   g_cfg.tpPips          = MathMax(2.0, InpTakeProfitPips);
   g_cfg.slPips          = MathMax(2.0, InpStopLossPips);
   g_cfg.useNearestTp    = InpUseNearestTP;
   g_cfg.nearestTpLookbackM3 = MathMax(5, InpNearestTPLookbackM3);
   g_cfg.nearestTpBufferPips = MathMax(0.0, InpNearestTPBufferPips);
   g_cfg.nearestTpMinRatio   = InpNearestTPMinRatio;
   g_cfg.riskPct         = InpRiskPercent;
   g_cfg.sessStartUtc    = InpSessionStartUTC;
   g_cfg.sessEndUtc      = InpSessionEndUTC;
   g_cfg.cooldownBars    = InpCooldownBarsM1;
   g_cfg.maxPositions    = MathMax(1, MathMin(8, InpMaxConcurrentTrades));
   g_cfg.minSpacingBars  = MathMax(0, InpMinSlotSpacingBarsM1);
   g_cfg.minSlotDistPips = MathMax(0.0, InpMinSlotDistancePips);
   g_cfg.evalEveryM1     = InpEvaluateEveryM1Bar;
   g_cfg.useBreakEven    = InpUseBreakEven;
   g_cfg.beTriggerPips   = InpBETriggerPips;
   g_cfg.beLockPips      = InpBELockPips;
   g_cfg.useTrailing     = InpUseTrailingStop;
   g_cfg.trailStartPips  = InpTrailStartPips;
   g_cfg.trailDistPips   = InpTrailDistancePips;
   g_cfg.trailStepPips   = InpTrailStepPips;
   g_cfg.trailExtendTp   = InpTrailExtendTP;
   g_cfg.useReEntry      = InpUseValidSetupReEntry;
   g_cfg.reEntryWindowBars = InpReEntryWindowBarsM1;
   g_cfg.defaultMaxSpreadPips = IsGoldSymbol(Symbol()) ? ((InpGoldPipMode == GOLD_PIP_001) ? 65.0 : 6.5) : 4.5;
   g_cfg.maxSpreadPips        = g_cfg.defaultMaxSpreadPips;
   g_cfg.m30Fast         = InpM30_EmaFast;
   g_cfg.m30Slow         = InpM30_EmaSlow;
   g_cfg.m30MinSlope     = InpM30_MinSlopePips;
   g_cfg.m15Fast         = InpM15_EmaFast;
   g_cfg.m15Slow         = InpM15_EmaSlow;
   g_cfg.m15TolAtr       = InpM15_TrendTolATR;
   g_cfg.m15MinEr        = InpM15_MinER;
   g_cfg.m15MaxEr        = InpM15_MaxER;
   g_cfg.m3Fast          = InpM3_EmaFast;
   g_cfg.m3Slow          = InpM3_EmaSlow;
   g_cfg.m3MinAtr        = InpM3_MinAtrPips;
   g_cfg.m3MaxAtr        = InpM3_MaxAtrPips;
   g_cfg.m3MaxAtrBps     = InpM3_MaxAtrBps;
   g_cfg.m3StretchAtr    = InpM3_StretchAtrM15;
   g_cfg.m3MaxStretchAtr = InpM3_MaxStretchAtrM15;
   g_cfg.m3RsiExtreme    = InpM3_OversoldRsi;
   g_cfg.m3Donchian      = InpM3_DonchianBars;
   g_cfg.m3MaxBoxAtr     = InpM3_MaxBoxAtrM15;
   g_cfg.rangeMaxEr      = InpRange_MaxER;
   g_cfg.rangeStretchAtr = InpRange_StretchAtrM15;
   g_cfg.rangeTrendGuard = InpRange_TrendGuard;
   g_cfg.m1Fast          = InpM1_EmaFast;
   g_cfg.m1MinBody       = InpM1_MinBodyRatio;
   g_cfg.m1MaxRangePips  = InpM1_MaxRangePips;
   g_cfg.m1MicroBreak    = InpM1_RequireMicroBreak;

   string u = NormalizeSymbolKey(Symbol());
   bool autoPreset = InpAutoSymbolPreset;
   if(!autoPreset && StringLen(InpPresetTargetSymbol) > 0)
   {
      string nt = NormalizeSymbolKey(InpPresetTargetSymbol);
      if(StringLen(nt) > 0 && nt != "UNIVERSAL" && StringFind(u, nt) < 0)
      {
         autoPreset = true;
         PrintFormat("[Apex v12.00] Universal cross-symbol guard: preset target '%s' != chart '%s' -> auto-calibrating %s.",
                     InpPresetTargetSymbol, Symbol(), Symbol());
      }
   }
   bool matched = false;
   if(autoPreset)
   {
      // v12.00 Walk-Forward Frozen 14-Pair Presets Net of $7.00/Lot ECN Commission (5Y: 5995t +11010p PF 1.19 | MaxDD 13.61% | OOS25 +18.1% OOS26 +9.9%)
      if(StringFind(u, "EURUSD") >= 0)
      {
         matched = true;
         g_cfg.presetName           = "EURUSD v12.00 (TP35/SL21p NearTP(L20,r0.68) | $7/lot: 1289t +574p PF 1.05)";
         if(InpUsePresetTpSl) { g_cfg.tpPips = 35.0; g_cfg.slPips = 21.0; }
         if(InpUsePresetRisk) g_cfg.riskPct = 0.50;
         g_cfg.useNearestTp = true; g_cfg.nearestTpLookbackM3 = 20; g_cfg.nearestTpBufferPips = 1.0; g_cfg.nearestTpMinRatio = 0.68;
         g_cfg.defaultMaxSpreadPips = 4.5;
         g_cfg.entryMode            = MODE_WICKSNAP;
         g_cfg.sessStartUtc         = 0; g_cfg.sessEndUtc = 24; g_cfg.cooldownBars = 0;
         g_cfg.maxPositions         = 2; g_cfg.minSpacingBars = 5; g_cfg.minSlotDistPips = 3.5; g_cfg.evalEveryM1 = true;
         g_cfg.useBreakEven         = true; g_cfg.beTriggerPips = 18.6; g_cfg.beLockPips = 2.0;
         g_cfg.useTrailing          = true; g_cfg.trailStartPips = 25.9; g_cfg.trailDistPips = 10.0; g_cfg.trailStepPips = 10.0; g_cfg.trailExtendTp = false;
         g_cfg.useReEntry           = true; g_cfg.reEntryWindowBars = 90;
         g_cfg.m30Fast = 24; g_cfg.m30Slow = 96; g_cfg.m30MinSlope = 0.00;
         g_cfg.m15Fast = 12; g_cfg.m15Slow = 48; g_cfg.m15TolAtr = 0.00;
         g_cfg.m15MinEr = 0.28; g_cfg.m15MaxEr = 0.42;
         g_cfg.m3MinAtr = 0.40; g_cfg.m3MaxAtr = 3.00; g_cfg.m3MaxAtrBps = 0.00;
         g_cfg.m3StretchAtr = 1.20; g_cfg.m3MaxStretchAtr = 3.20; g_cfg.m3RsiExtreme = 38.0;
         g_cfg.m3Donchian = 20; g_cfg.m3MaxBoxAtr = 3.50;
         g_cfg.rangeMaxEr = 0.24; g_cfg.rangeStretchAtr = 1.40; g_cfg.rangeTrendGuard = true;
         g_cfg.m1MinBody = 0.00; g_cfg.m1MaxRangePips = 14.0; g_cfg.m1MicroBreak = false;
      }
      else if(StringFind(u, "GBPUSD") >= 0)
      {
         matched = true;
         g_cfg.presetName           = "GBPUSD v12.00 (TP27/SL21p NearTP(L20,r0.68) | $7/lot: 727t +971p PF 1.14)";
         if(InpUsePresetTpSl) { g_cfg.tpPips = 27.0; g_cfg.slPips = 21.0; }
         if(InpUsePresetRisk) g_cfg.riskPct = 0.61;
         g_cfg.useNearestTp = true; g_cfg.nearestTpLookbackM3 = 20; g_cfg.nearestTpBufferPips = 1.0; g_cfg.nearestTpMinRatio = 0.68;
         g_cfg.defaultMaxSpreadPips = 4.5;
         g_cfg.entryMode            = MODE_CALMSNAP;
         g_cfg.sessStartUtc         = 0; g_cfg.sessEndUtc = 24; g_cfg.cooldownBars = 0;
         g_cfg.maxPositions         = 2; g_cfg.minSpacingBars = 4; g_cfg.minSlotDistPips = 3.0; g_cfg.evalEveryM1 = true;
         g_cfg.useBreakEven         = false; g_cfg.beTriggerPips = 18.0; g_cfg.beLockPips = 2.0;
         g_cfg.useTrailing          = true; g_cfg.trailStartPips = 20.0; g_cfg.trailDistPips = 8.1; g_cfg.trailStepPips = 10.0; g_cfg.trailExtendTp = false;
         g_cfg.useReEntry           = true; g_cfg.reEntryWindowBars = 90;
         g_cfg.m30Fast = 50; g_cfg.m30Slow = 200; g_cfg.m30MinSlope = 0.00;
         g_cfg.m15Fast = 20; g_cfg.m15Slow = 80; g_cfg.m15TolAtr = 0.25;
         g_cfg.m15MinEr = 0.28; g_cfg.m15MaxEr = 0.45;
         g_cfg.m3MinAtr = 0.30; g_cfg.m3MaxAtr = 4.80; g_cfg.m3MaxAtrBps = 0.00;
         g_cfg.m3StretchAtr = 1.40; g_cfg.m3MaxStretchAtr = 3.20; g_cfg.m3RsiExtreme = 34.0;
         g_cfg.m3Donchian = 20; g_cfg.m3MaxBoxAtr = 3.50;
         g_cfg.rangeMaxEr = 0.24; g_cfg.rangeStretchAtr = 1.60; g_cfg.rangeTrendGuard = true;
         g_cfg.m1MinBody = 0.00; g_cfg.m1MaxRangePips = 16.0; g_cfg.m1MicroBreak = false;
      }
      else if(StringFind(u, "USDJPY") >= 0)
      {
         matched = true;
         g_cfg.presetName           = "USDJPY v12.00 (TP37/SL20p NearTP(L28,r0.74) | $7/lot: 347t +1231p PF 1.41 | OOS+233p)";
         if(InpUsePresetTpSl) { g_cfg.tpPips = 37.0; g_cfg.slPips = 20.0; }
         if(InpUsePresetRisk) g_cfg.riskPct = 0.68;
         g_cfg.useNearestTp = true; g_cfg.nearestTpLookbackM3 = 28; g_cfg.nearestTpBufferPips = 0.8; g_cfg.nearestTpMinRatio = 0.74;
         g_cfg.defaultMaxSpreadPips = 4.5;
         g_cfg.entryMode            = MODE_CALMSNAP;
         g_cfg.sessStartUtc         = 0; g_cfg.sessEndUtc = 24; g_cfg.cooldownBars = 0;
         g_cfg.maxPositions         = 3; g_cfg.minSpacingBars = 3; g_cfg.minSlotDistPips = 2.5; g_cfg.evalEveryM1 = true;
         g_cfg.useBreakEven         = true; g_cfg.beTriggerPips = 19.6; g_cfg.beLockPips = 1.5;
         g_cfg.useTrailing          = true; g_cfg.trailStartPips = 29.6; g_cfg.trailDistPips = 10.0; g_cfg.trailStepPips = 10.0; g_cfg.trailExtendTp = false;
         g_cfg.useReEntry           = true; g_cfg.reEntryWindowBars = 90;
         g_cfg.m30Fast = 12; g_cfg.m30Slow = 48; g_cfg.m30MinSlope = 0.00;
         g_cfg.m15Fast = 8; g_cfg.m15Slow = 32; g_cfg.m15TolAtr = 0.25;
         g_cfg.m15MinEr = 0.28; g_cfg.m15MaxEr = 0.45;
         g_cfg.m3MinAtr = 0.60; g_cfg.m3MaxAtr = 4.50; g_cfg.m3MaxAtrBps = 0.00;
         g_cfg.m3StretchAtr = 1.40; g_cfg.m3MaxStretchAtr = 3.20; g_cfg.m3RsiExtreme = 36.0;
         g_cfg.m3Donchian = 20; g_cfg.m3MaxBoxAtr = 3.50;
         g_cfg.rangeMaxEr = 0.24; g_cfg.rangeStretchAtr = 1.60; g_cfg.rangeTrendGuard = true;
         g_cfg.m1MinBody = 0.00; g_cfg.m1MaxRangePips = 16.0; g_cfg.m1MicroBreak = false;
      }
      else if(IsGoldSymbol(u))
      {
         matched = true;
         g_cfg.presetName           = (InpGoldPipMode == GOLD_PIP_001)
                                    ? "XAUUSD $0.01-pip (Warning: Cost Guard blocks >22% cost/TP!)"
                                    : "XAUUSD v12.00 (TP37/SL23p NearTP(L28,r0.74) | $7/lot: 598t +659p PF 1.10)";
         if(InpUsePresetTpSl) { g_cfg.tpPips = 37.0; g_cfg.slPips = 23.0; }
         if(InpUsePresetRisk) g_cfg.riskPct = 0.49;
         g_cfg.useNearestTp = true; g_cfg.nearestTpLookbackM3 = 28; g_cfg.nearestTpBufferPips = 0.8; g_cfg.nearestTpMinRatio = 0.74;
         g_cfg.defaultMaxSpreadPips = (InpGoldPipMode == GOLD_PIP_001) ? 65.0 : 6.5;
         g_cfg.entryMode            = MODE_CALMSNAP;
         g_cfg.sessStartUtc         = 0; g_cfg.sessEndUtc = 24; g_cfg.cooldownBars = 0;
         g_cfg.maxPositions         = 3; g_cfg.minSpacingBars = 4; g_cfg.minSlotDistPips = 4.0; g_cfg.evalEveryM1 = true;
         g_cfg.useBreakEven         = true; g_cfg.beTriggerPips = 19.6; g_cfg.beLockPips = 2.0;
         g_cfg.useTrailing          = true; g_cfg.trailStartPips = 29.6; g_cfg.trailDistPips = 10.0; g_cfg.trailStepPips = 10.0; g_cfg.trailExtendTp = false;
         g_cfg.useReEntry           = true; g_cfg.reEntryWindowBars = 90;
         g_cfg.m30Fast = 50; g_cfg.m30Slow = 200; g_cfg.m30MinSlope = 0.00;
         g_cfg.m15Fast = 20; g_cfg.m15Slow = 80; g_cfg.m15TolAtr = 0.00;
         g_cfg.m15MinEr = 0.28; g_cfg.m15MaxEr = 0.42;
         g_cfg.m3MinAtr = 1.00; g_cfg.m3MaxAtr = 7.80; g_cfg.m3MaxAtrBps = 4.30;
         g_cfg.m3StretchAtr = 1.00; g_cfg.m3MaxStretchAtr = 3.20; g_cfg.m3RsiExtreme = 38.0;
         g_cfg.m3Donchian = 20; g_cfg.m3MaxBoxAtr = 3.50;
         g_cfg.rangeMaxEr = 0.24; g_cfg.rangeStretchAtr = 1.20; g_cfg.rangeTrendGuard = true;
         g_cfg.m1MinBody = 0.00; g_cfg.m1MaxRangePips = 18.0; g_cfg.m1MicroBreak = false;
      }
      else if(StringFind(u, "AUDUSD") >= 0)
      {
         matched = true;
         g_cfg.presetName           = "AUDUSD v12.00 (TP30/SL21p NearTP(L28,r0.74) | $7/lot: 439t +618p PF 1.16 | OOS+81p)";
         if(InpUsePresetTpSl) { g_cfg.tpPips = 30.0; g_cfg.slPips = 21.0; }
         if(InpUsePresetRisk) g_cfg.riskPct = 0.50;
         g_cfg.useNearestTp = true; g_cfg.nearestTpLookbackM3 = 28; g_cfg.nearestTpBufferPips = 0.8; g_cfg.nearestTpMinRatio = 0.74;
         g_cfg.defaultMaxSpreadPips = 4.5;
         g_cfg.entryMode            = MODE_SNAP_RANGE;
         g_cfg.sessStartUtc         = 0; g_cfg.sessEndUtc = 24; g_cfg.cooldownBars = 0;
         g_cfg.maxPositions         = 2; g_cfg.minSpacingBars = 5; g_cfg.minSlotDistPips = 3.0; g_cfg.evalEveryM1 = true;
         g_cfg.useBreakEven         = true; g_cfg.beTriggerPips = 15.9; g_cfg.beLockPips = 1.5;
         g_cfg.useTrailing          = true; g_cfg.trailStartPips = 24.0; g_cfg.trailDistPips = 9.6; g_cfg.trailStepPips = 10.0; g_cfg.trailExtendTp = false;
         g_cfg.useReEntry           = true; g_cfg.reEntryWindowBars = 90;
         g_cfg.m30Fast = 50; g_cfg.m30Slow = 200; g_cfg.m30MinSlope = 0.00;
         g_cfg.m15Fast = 20; g_cfg.m15Slow = 80; g_cfg.m15TolAtr = 0.00;
         g_cfg.m15MinEr = 0.28; g_cfg.m15MaxEr = 0.42;
         g_cfg.m3MinAtr = 0.40; g_cfg.m3MaxAtr = 3.40; g_cfg.m3MaxAtrBps = 0.00;
         g_cfg.m3StretchAtr = 1.70; g_cfg.m3MaxStretchAtr = 3.20; g_cfg.m3RsiExtreme = 37.0;
         g_cfg.m3Donchian = 20; g_cfg.m3MaxBoxAtr = 3.50;
         g_cfg.rangeMaxEr = 0.22; g_cfg.rangeStretchAtr = 1.95; g_cfg.rangeTrendGuard = true;
         g_cfg.m1MinBody = 0.00; g_cfg.m1MaxRangePips = 14.0; g_cfg.m1MicroBreak = false;
      }
      else if(StringFind(u, "USDCAD") >= 0)
      {
         matched = true;
         g_cfg.presetName           = "USDCAD v12.00 (TP38/SL24p NearTP(L20,r0.68) | $7/lot: 956t +2932p PF 1.27 | OOS+994p)";
         if(InpUsePresetTpSl) { g_cfg.tpPips = 38.0; g_cfg.slPips = 24.0; }
         if(InpUsePresetRisk) g_cfg.riskPct = 0.60;
         g_cfg.useNearestTp = true; g_cfg.nearestTpLookbackM3 = 20; g_cfg.nearestTpBufferPips = 1.0; g_cfg.nearestTpMinRatio = 0.68;
         g_cfg.defaultMaxSpreadPips = 4.5;
         g_cfg.entryMode            = MODE_WICK_RANGE;
         g_cfg.sessStartUtc         = 0; g_cfg.sessEndUtc = 24; g_cfg.cooldownBars = 0;
         g_cfg.maxPositions         = 4; g_cfg.minSpacingBars = 2; g_cfg.minSlotDistPips = 2.0; g_cfg.evalEveryM1 = true;
         g_cfg.useBreakEven         = false; g_cfg.beTriggerPips = 20.0; g_cfg.beLockPips = 2.0;
         g_cfg.useTrailing          = true; g_cfg.trailStartPips = 28.1; g_cfg.trailDistPips = 10.0; g_cfg.trailStepPips = 10.0; g_cfg.trailExtendTp = false;
         g_cfg.useReEntry           = true; g_cfg.reEntryWindowBars = 90;
         g_cfg.m30Fast = 12; g_cfg.m30Slow = 48; g_cfg.m30MinSlope = 0.00;
         g_cfg.m15Fast = 8; g_cfg.m15Slow = 32; g_cfg.m15TolAtr = 0.25;
         g_cfg.m15MinEr = 0.28; g_cfg.m15MaxEr = 0.44;
         g_cfg.m3MinAtr = 0.40; g_cfg.m3MaxAtr = 3.60; g_cfg.m3MaxAtrBps = 0.00;
         g_cfg.m3StretchAtr = 1.65; g_cfg.m3MaxStretchAtr = 3.20; g_cfg.m3RsiExtreme = 36.0;
         g_cfg.m3Donchian = 20; g_cfg.m3MaxBoxAtr = 3.50;
         g_cfg.rangeMaxEr = 0.26; g_cfg.rangeStretchAtr = 1.80; g_cfg.rangeTrendGuard = true;
         g_cfg.m1MinBody = 0.00; g_cfg.m1MaxRangePips = 16.0; g_cfg.m1MicroBreak = false;
      }
      else if(StringFind(u, "USDCHF") >= 0)
      {
         matched = true;
         g_cfg.presetName           = "USDCHF v12.00 (TP28/SL16p NearTP(L40,r0.76) | $7/lot: 624t +433p PF 1.09)";
         if(InpUsePresetTpSl) { g_cfg.tpPips = 28.0; g_cfg.slPips = 16.0; }
         if(InpUsePresetRisk) g_cfg.riskPct = 0.56;
         g_cfg.useNearestTp = true; g_cfg.nearestTpLookbackM3 = 40; g_cfg.nearestTpBufferPips = 0.8; g_cfg.nearestTpMinRatio = 0.76;
         g_cfg.defaultMaxSpreadPips = 4.5;
         g_cfg.entryMode            = MODE_CALMSNAP;
         g_cfg.sessStartUtc         = 0; g_cfg.sessEndUtc = 24; g_cfg.cooldownBars = 0;
         g_cfg.maxPositions         = 2; g_cfg.minSpacingBars = 4; g_cfg.minSlotDistPips = 3.0; g_cfg.evalEveryM1 = true;
         g_cfg.useBreakEven         = true; g_cfg.beTriggerPips = 14.8; g_cfg.beLockPips = 1.5;
         g_cfg.useTrailing          = true; g_cfg.trailStartPips = 23.0; g_cfg.trailDistPips = 9.0; g_cfg.trailStepPips = 10.0; g_cfg.trailExtendTp = false;
         g_cfg.useReEntry           = true; g_cfg.reEntryWindowBars = 90;
         g_cfg.m30Fast = 50; g_cfg.m30Slow = 200; g_cfg.m30MinSlope = 0.00;
         g_cfg.m15Fast = 20; g_cfg.m15Slow = 80; g_cfg.m15TolAtr = 0.00;
         g_cfg.m15MinEr = 0.28; g_cfg.m15MaxEr = 0.45;
         g_cfg.m3MinAtr = 0.30; g_cfg.m3MaxAtr = 5.00; g_cfg.m3MaxAtrBps = 0.00;
         g_cfg.m3StretchAtr = 1.60; g_cfg.m3MaxStretchAtr = 3.20; g_cfg.m3RsiExtreme = 33.0;
         g_cfg.m3Donchian = 20; g_cfg.m3MaxBoxAtr = 3.50;
         g_cfg.rangeMaxEr = 0.24; g_cfg.rangeStretchAtr = 1.80; g_cfg.rangeTrendGuard = true;
         g_cfg.m1MinBody = 0.00; g_cfg.m1MaxRangePips = 16.0; g_cfg.m1MicroBreak = false;
      }
      else if(StringFind(u, "NZDUSD") >= 0)
      {
         matched = true;
         g_cfg.presetName           = "NZDUSD v12.00 (TP32/SL21p NearTP(L16,r0.78) | $7/lot: 338t +924p PF 1.34)";
         if(InpUsePresetTpSl) { g_cfg.tpPips = 32.0; g_cfg.slPips = 21.0; }
         if(InpUsePresetRisk) g_cfg.riskPct = 0.70;
         g_cfg.useNearestTp = true; g_cfg.nearestTpLookbackM3 = 16; g_cfg.nearestTpBufferPips = 1.0; g_cfg.nearestTpMinRatio = 0.78;
         g_cfg.defaultMaxSpreadPips = 5.0;
         g_cfg.entryMode            = MODE_SNAP_RANGE;
         g_cfg.sessStartUtc         = 0; g_cfg.sessEndUtc = 24; g_cfg.cooldownBars = 0;
         g_cfg.maxPositions         = 2; g_cfg.minSpacingBars = 5; g_cfg.minSlotDistPips = 3.0; g_cfg.evalEveryM1 = true;
         g_cfg.useBreakEven         = true; g_cfg.beTriggerPips = 17.0; g_cfg.beLockPips = 1.5;
         g_cfg.useTrailing          = true; g_cfg.trailStartPips = 26.9; g_cfg.trailDistPips = 10.0; g_cfg.trailStepPips = 10.0; g_cfg.trailExtendTp = false;
         g_cfg.useReEntry           = true; g_cfg.reEntryWindowBars = 90;
         g_cfg.m30Fast = 50; g_cfg.m30Slow = 200; g_cfg.m30MinSlope = 0.00;
         g_cfg.m15Fast = 20; g_cfg.m15Slow = 80; g_cfg.m15TolAtr = 0.00;
         g_cfg.m15MinEr = 0.28; g_cfg.m15MaxEr = 0.42;
         g_cfg.m3MinAtr = 0.30; g_cfg.m3MaxAtr = 3.20; g_cfg.m3MaxAtrBps = 0.00;
         g_cfg.m3StretchAtr = 1.75; g_cfg.m3MaxStretchAtr = 3.20; g_cfg.m3RsiExtreme = 36.0;
         g_cfg.m3Donchian = 20; g_cfg.m3MaxBoxAtr = 3.50;
         g_cfg.rangeMaxEr = 0.22; g_cfg.rangeStretchAtr = 2.00; g_cfg.rangeTrendGuard = true;
         g_cfg.m1MinBody = 0.00; g_cfg.m1MaxRangePips = 12.0; g_cfg.m1MicroBreak = false;
      }
      else if(StringFind(u, "EURJPY") >= 0)
      {
         matched = true;
         g_cfg.presetName           = "EURJPY v12.00 (TP37/SL26p NearTP(L40,r0.76) | $7/lot: 848t +2286p PF 1.22 | OOS+344p)";
         if(InpUsePresetTpSl) { g_cfg.tpPips = 37.0; g_cfg.slPips = 26.0; }
         if(InpUsePresetRisk) g_cfg.riskPct = 0.68;
         g_cfg.useNearestTp = true; g_cfg.nearestTpLookbackM3 = 40; g_cfg.nearestTpBufferPips = 0.8; g_cfg.nearestTpMinRatio = 0.76;
         g_cfg.defaultMaxSpreadPips = 5.0;
         g_cfg.entryMode            = MODE_CALMSNAP;
         g_cfg.sessStartUtc         = 0; g_cfg.sessEndUtc = 24; g_cfg.cooldownBars = 0;
         g_cfg.maxPositions         = 3; g_cfg.minSpacingBars = 3; g_cfg.minSlotDistPips = 2.5; g_cfg.evalEveryM1 = true;
         g_cfg.useBreakEven         = false; g_cfg.beTriggerPips = 20.0; g_cfg.beLockPips = 2.0;
         g_cfg.useTrailing          = true; g_cfg.trailStartPips = 30.3; g_cfg.trailDistPips = 10.0; g_cfg.trailStepPips = 10.0; g_cfg.trailExtendTp = false;
         g_cfg.useReEntry           = true; g_cfg.reEntryWindowBars = 90;
         g_cfg.m30Fast = 24; g_cfg.m30Slow = 96; g_cfg.m30MinSlope = 0.00;
         g_cfg.m15Fast = 12; g_cfg.m15Slow = 48; g_cfg.m15TolAtr = 0.25;
         g_cfg.m15MinEr = 0.28; g_cfg.m15MaxEr = 1.00;
         g_cfg.m3MinAtr = 0.60; g_cfg.m3MaxAtr = 7.00; g_cfg.m3MaxAtrBps = 4.80;
         g_cfg.m3StretchAtr = 1.65; g_cfg.m3MaxStretchAtr = 3.20; g_cfg.m3RsiExtreme = 36.0;
         g_cfg.m3Donchian = 20; g_cfg.m3MaxBoxAtr = 3.50;
         g_cfg.rangeMaxEr = 0.26; g_cfg.rangeStretchAtr = 1.80; g_cfg.rangeTrendGuard = true;
         g_cfg.m1MinBody = 0.00; g_cfg.m1MaxRangePips = 16.0; g_cfg.m1MicroBreak = false;
      }
      else if(StringFind(u, "GBPJPY") >= 0)
      {
         matched = true;
         g_cfg.presetName           = "GBPJPY v12.00 (TP42/SL27p NearTP(L16,r0.78) | $7/lot: 1244t +3175p PF 1.24 | OOS+528p)";
         if(InpUsePresetTpSl) { g_cfg.tpPips = 42.0; g_cfg.slPips = 27.0; }
         if(InpUsePresetRisk) g_cfg.riskPct = 0.66;
         g_cfg.useNearestTp = true; g_cfg.nearestTpLookbackM3 = 16; g_cfg.nearestTpBufferPips = 1.0; g_cfg.nearestTpMinRatio = 0.78;
         g_cfg.defaultMaxSpreadPips = 5.0;
         g_cfg.entryMode            = MODE_SNAP_RANGE;
         g_cfg.sessStartUtc         = 0; g_cfg.sessEndUtc = 24; g_cfg.cooldownBars = 0;
         g_cfg.maxPositions         = 4; g_cfg.minSpacingBars = 2; g_cfg.minSlotDistPips = 2.0; g_cfg.evalEveryM1 = true;
         g_cfg.useBreakEven         = true; g_cfg.beTriggerPips = 22.3; g_cfg.beLockPips = 2.0;
         g_cfg.useTrailing          = true; g_cfg.trailStartPips = 35.3; g_cfg.trailDistPips = 10.0; g_cfg.trailStepPips = 10.0; g_cfg.trailExtendTp = false;
         g_cfg.useReEntry           = true; g_cfg.reEntryWindowBars = 90;
         g_cfg.m30Fast = 24; g_cfg.m30Slow = 96; g_cfg.m30MinSlope = 0.00;
         g_cfg.m15Fast = 12; g_cfg.m15Slow = 48; g_cfg.m15TolAtr = 0.00;
         g_cfg.m15MinEr = 0.28; g_cfg.m15MaxEr = 0.58;
         g_cfg.m3MinAtr = 0.80; g_cfg.m3MaxAtr = 8.00; g_cfg.m3MaxAtrBps = 0.00;
         g_cfg.m3StretchAtr = 1.35; g_cfg.m3MaxStretchAtr = 3.20; g_cfg.m3RsiExtreme = 36.0;
         g_cfg.m3Donchian = 20; g_cfg.m3MaxBoxAtr = 3.50;
         g_cfg.rangeMaxEr = 0.26; g_cfg.rangeStretchAtr = 1.50; g_cfg.rangeTrendGuard = true;
         g_cfg.m1MinBody = 0.00; g_cfg.m1MaxRangePips = 16.0; g_cfg.m1MicroBreak = false;
      }
      else if(StringFind(u, "AUDJPY") >= 0)
      {
         matched = true;
         g_cfg.presetName           = "AUDJPY v12.00 (TP31/SL24p NearTP(L28,r0.74) | $7/lot: 750t +1881p PF 1.24 | OOS+635p)";
         if(InpUsePresetTpSl) { g_cfg.tpPips = 31.0; g_cfg.slPips = 24.0; }
         if(InpUsePresetRisk) g_cfg.riskPct = 0.62;
         g_cfg.useNearestTp = true; g_cfg.nearestTpLookbackM3 = 28; g_cfg.nearestTpBufferPips = 0.8; g_cfg.nearestTpMinRatio = 0.74;
         g_cfg.defaultMaxSpreadPips = 5.0;
         g_cfg.entryMode            = MODE_CALMSNAP;
         g_cfg.sessStartUtc         = 0; g_cfg.sessEndUtc = 24; g_cfg.cooldownBars = 0;
         g_cfg.maxPositions         = 3; g_cfg.minSpacingBars = 3; g_cfg.minSlotDistPips = 2.5; g_cfg.evalEveryM1 = true;
         g_cfg.useBreakEven         = false; g_cfg.beTriggerPips = 20.0; g_cfg.beLockPips = 2.0;
         g_cfg.useTrailing          = true; g_cfg.trailStartPips = 24.8; g_cfg.trailDistPips = 9.9; g_cfg.trailStepPips = 10.0; g_cfg.trailExtendTp = false;
         g_cfg.useReEntry           = true; g_cfg.reEntryWindowBars = 90;
         g_cfg.m30Fast = 12; g_cfg.m30Slow = 48; g_cfg.m30MinSlope = 0.00;
         g_cfg.m15Fast = 8; g_cfg.m15Slow = 32; g_cfg.m15TolAtr = 0.25;
         g_cfg.m15MinEr = 0.28; g_cfg.m15MaxEr = 0.45;
         g_cfg.m3MinAtr = 0.60; g_cfg.m3MaxAtr = 5.50; g_cfg.m3MaxAtrBps = 0.00;
         g_cfg.m3StretchAtr = 1.35; g_cfg.m3MaxStretchAtr = 3.20; g_cfg.m3RsiExtreme = 36.0;
         g_cfg.m3Donchian = 20; g_cfg.m3MaxBoxAtr = 3.50;
         g_cfg.rangeMaxEr = 0.26; g_cfg.rangeStretchAtr = 1.50; g_cfg.rangeTrendGuard = true;
         g_cfg.m1MinBody = 0.00; g_cfg.m1MaxRangePips = 16.0; g_cfg.m1MicroBreak = false;
      }
      else if(StringFind(u, "CADJPY") >= 0)
      {
         matched = true;
         g_cfg.presetName           = "CADJPY v12.00 (TP32/SL24p NearTP(L20,r0.68) | $7/lot: 568t +437p PF 1.07)";
         if(InpUsePresetTpSl) { g_cfg.tpPips = 32.0; g_cfg.slPips = 24.0; }
         if(InpUsePresetRisk) g_cfg.riskPct = 0.49;
         g_cfg.useNearestTp = true; g_cfg.nearestTpLookbackM3 = 20; g_cfg.nearestTpBufferPips = 1.0; g_cfg.nearestTpMinRatio = 0.68;
         g_cfg.defaultMaxSpreadPips = 5.0;
         g_cfg.entryMode            = MODE_SNAP_RANGE;
         g_cfg.sessStartUtc         = 0; g_cfg.sessEndUtc = 24; g_cfg.cooldownBars = 0;
         g_cfg.maxPositions         = 2; g_cfg.minSpacingBars = 4; g_cfg.minSlotDistPips = 3.0; g_cfg.evalEveryM1 = true;
         g_cfg.useBreakEven         = false; g_cfg.beTriggerPips = 20.0; g_cfg.beLockPips = 2.0;
         g_cfg.useTrailing          = true; g_cfg.trailStartPips = 23.7; g_cfg.trailDistPips = 9.6; g_cfg.trailStepPips = 10.0; g_cfg.trailExtendTp = false;
         g_cfg.useReEntry           = true; g_cfg.reEntryWindowBars = 90;
         g_cfg.m30Fast = 24; g_cfg.m30Slow = 96; g_cfg.m30MinSlope = 0.00;
         g_cfg.m15Fast = 12; g_cfg.m15Slow = 48; g_cfg.m15TolAtr = 0.00;
         g_cfg.m15MinEr = 0.28; g_cfg.m15MaxEr = 0.70;
         g_cfg.m3MinAtr = 0.60; g_cfg.m3MaxAtr = 5.50; g_cfg.m3MaxAtrBps = 0.00;
         g_cfg.m3StretchAtr = 1.70; g_cfg.m3MaxStretchAtr = 3.20; g_cfg.m3RsiExtreme = 38.0;
         g_cfg.m3Donchian = 20; g_cfg.m3MaxBoxAtr = 3.50;
         g_cfg.rangeMaxEr = 0.24; g_cfg.rangeStretchAtr = 1.90; g_cfg.rangeTrendGuard = true;
         g_cfg.m1MinBody = 0.00; g_cfg.m1MaxRangePips = 16.0; g_cfg.m1MicroBreak = false;
      }
      else if(StringFind(u, "EURGBP") >= 0)
      {
         matched = true;
         g_cfg.presetName           = "EURGBP v12.00 (TP20/SL15p NearTP(L28,r0.74) | $7/lot: 621t +274p PF 1.06)";
         if(InpUsePresetTpSl) { g_cfg.tpPips = 20.0; g_cfg.slPips = 15.0; }
         if(InpUsePresetRisk) g_cfg.riskPct = 0.57;
         g_cfg.useNearestTp = true; g_cfg.nearestTpLookbackM3 = 28; g_cfg.nearestTpBufferPips = 0.8; g_cfg.nearestTpMinRatio = 0.74;
         g_cfg.defaultMaxSpreadPips = 5.0;
         g_cfg.entryMode            = MODE_WICKSNAP;
         g_cfg.sessStartUtc         = 0; g_cfg.sessEndUtc = 24; g_cfg.cooldownBars = 0;
         g_cfg.maxPositions         = 2; g_cfg.minSpacingBars = 4; g_cfg.minSlotDistPips = 2.5; g_cfg.evalEveryM1 = true;
         g_cfg.useBreakEven         = false; g_cfg.beTriggerPips = 16.0; g_cfg.beLockPips = 1.5;
         g_cfg.useTrailing          = true; g_cfg.trailStartPips = 16.0; g_cfg.trailDistPips = 6.4; g_cfg.trailStepPips = 5.6; g_cfg.trailExtendTp = false;
         g_cfg.useReEntry           = true; g_cfg.reEntryWindowBars = 90;
         g_cfg.m30Fast = 50; g_cfg.m30Slow = 200; g_cfg.m30MinSlope = 0.00;
         g_cfg.m15Fast = 20; g_cfg.m15Slow = 80; g_cfg.m15TolAtr = 0.00;
         g_cfg.m15MinEr = 0.28; g_cfg.m15MaxEr = 0.42;
         g_cfg.m3MinAtr = 0.20; g_cfg.m3MaxAtr = 2.20; g_cfg.m3MaxAtrBps = 0.00;
         g_cfg.m3StretchAtr = 1.70; g_cfg.m3MaxStretchAtr = 3.20; g_cfg.m3RsiExtreme = 32.0;
         g_cfg.m3Donchian = 20; g_cfg.m3MaxBoxAtr = 3.50;
         g_cfg.rangeMaxEr = 0.22; g_cfg.rangeStretchAtr = 1.90; g_cfg.rangeTrendGuard = true;
         g_cfg.m1MinBody = 0.00; g_cfg.m1MaxRangePips = 10.0; g_cfg.m1MicroBreak = false;
      }
      else if(StringFind(u, "EURCHF") >= 0)
      {
         matched = true;
         g_cfg.presetName           = "EURCHF v12.00 (TP29/SL21p NearTP(L20,r0.68) | $7/lot: 308t +576p PF 1.19)";
         if(InpUsePresetTpSl) { g_cfg.tpPips = 29.0; g_cfg.slPips = 21.0; }
         if(InpUsePresetRisk) g_cfg.riskPct = 0.59;
         g_cfg.useNearestTp = true; g_cfg.nearestTpLookbackM3 = 20; g_cfg.nearestTpBufferPips = 1.0; g_cfg.nearestTpMinRatio = 0.68;
         g_cfg.defaultMaxSpreadPips = 5.0;
         g_cfg.entryMode            = MODE_SNAP_RANGE;
         g_cfg.sessStartUtc         = 0; g_cfg.sessEndUtc = 24; g_cfg.cooldownBars = 0;
         g_cfg.maxPositions         = 2; g_cfg.minSpacingBars = 4; g_cfg.minSlotDistPips = 2.5; g_cfg.evalEveryM1 = true;
         g_cfg.useBreakEven         = false; g_cfg.beTriggerPips = 16.0; g_cfg.beLockPips = 1.5;
         g_cfg.useTrailing          = true; g_cfg.trailStartPips = 21.5; g_cfg.trailDistPips = 8.7; g_cfg.trailStepPips = 10.0; g_cfg.trailExtendTp = false;
         g_cfg.useReEntry           = true; g_cfg.reEntryWindowBars = 90;
         g_cfg.m30Fast = 24; g_cfg.m30Slow = 96; g_cfg.m30MinSlope = 0.00;
         g_cfg.m15Fast = 12; g_cfg.m15Slow = 48; g_cfg.m15TolAtr = 0.00;
         g_cfg.m15MinEr = 0.28; g_cfg.m15MaxEr = 0.42;
         g_cfg.m3MinAtr = 0.30; g_cfg.m3MaxAtr = 3.40; g_cfg.m3MaxAtrBps = 0.00;
         g_cfg.m3StretchAtr = 1.80; g_cfg.m3MaxStretchAtr = 3.20; g_cfg.m3RsiExtreme = 36.0;
         g_cfg.m3Donchian = 20; g_cfg.m3MaxBoxAtr = 3.50;
         g_cfg.rangeMaxEr = 0.24; g_cfg.rangeStretchAtr = 2.00; g_cfg.rangeTrendGuard = true;
         g_cfg.m1MinBody = 0.00; g_cfg.m1MaxRangePips = 14.0; g_cfg.m1MicroBreak = false;
      }
      if(!matched)
      {
         g_cfg.useNearestTp = true; g_cfg.nearestTpLookbackM3 = 24; g_cfg.nearestTpBufferPips = 1.0; g_cfg.nearestTpMinRatio = 0.70;
         g_cfg.m30Fast = 24; g_cfg.m30Slow = 96; g_cfg.m30MinSlope = 0.00;
         g_cfg.m15Fast = 12; g_cfg.m15Slow = 48; g_cfg.m15TolAtr = 0.20;
         g_cfg.m15MinEr = 0.25; g_cfg.m15MaxEr = 0.48;
         g_cfg.m3StretchAtr = 1.25; g_cfg.m3MaxStretchAtr = 3.80; g_cfg.m3RsiExtreme = 37.0;
         g_cfg.rangeMaxEr = 0.28; g_cfg.rangeStretchAtr = 1.45; g_cfg.rangeTrendGuard = true;
         g_cfg.m3Donchian = 20; g_cfg.m3MaxBoxAtr = 3.50;
         g_cfg.useBreakEven = true; g_cfg.beLockPips = 1.5;
         g_cfg.useTrailing = true; g_cfg.trailStepPips = 10.0; g_cfg.trailExtendTp = false;
         g_cfg.useReEntry = true; g_cfg.reEntryWindowBars = 90;
         g_cfg.maxPositions = 2; g_cfg.minSpacingBars = 4; g_cfg.minSlotDistPips = 3.0;

         if(IsCryptoSymbol(Symbol()))
         {
            g_cfg.presetName           = "Universal Crypto 24/7 Auto-Calibrated (18 bps ATR)";
            if(InpUsePresetTpSl) { g_cfg.tpPips = 45.0; g_cfg.slPips = 28.0; }
            if(InpUsePresetRisk) g_cfg.riskPct = 0.45;
            g_cfg.entryMode            = MODE_SNAP_RANGE;
            g_cfg.defaultMaxSpreadPips = 0.0;
            g_cfg.m3MinAtr = 0.00; g_cfg.m3MaxAtr = 0.00; g_cfg.m3MaxAtrBps = MathMax(18.0, InpM3_MaxAtrBps);
            g_cfg.m1MaxRangePips = 0.0;
            g_cfg.beTriggerPips = 24.0; g_cfg.trailStartPips = 34.0; g_cfg.trailDistPips = 12.0;
         }
         else if(IsIndexSymbol(Symbol()))
         {
            g_cfg.presetName           = "Universal Index Auto-Calibrated (14 bps ATR)";
            if(InpUsePresetTpSl) { g_cfg.tpPips = 40.0; g_cfg.slPips = 25.0; }
            if(InpUsePresetRisk) g_cfg.riskPct = 0.48;
            g_cfg.entryMode            = MODE_SNAP_RANGE;
            g_cfg.defaultMaxSpreadPips = 0.0;
            g_cfg.m3MinAtr = 0.00; g_cfg.m3MaxAtr = 0.00; g_cfg.m3MaxAtrBps = MathMax(14.0, InpM3_MaxAtrBps);
            g_cfg.m1MaxRangePips = 0.0;
            g_cfg.beTriggerPips = 21.0; g_cfg.trailStartPips = 30.0; g_cfg.trailDistPips = 10.0;
         }
         else if(IsSilverSymbol(Symbol()))
         {
            g_cfg.presetName           = "Universal Silver/Metal Auto-Calibrated (8 bps ATR)";
            if(InpUsePresetTpSl) { g_cfg.tpPips = 35.0; g_cfg.slPips = 22.0; }
            if(InpUsePresetRisk) g_cfg.riskPct = 0.50;
            g_cfg.entryMode            = MODE_CALMSNAP;
            g_cfg.defaultMaxSpreadPips = 8.0;
            g_cfg.m3MinAtr = 0.00; g_cfg.m3MaxAtr = 0.00; g_cfg.m3MaxAtrBps = MathMax(8.0, InpM3_MaxAtrBps);
            g_cfg.m1MaxRangePips = 0.0;
            g_cfg.beTriggerPips = 18.5; g_cfg.trailStartPips = 27.0; g_cfg.trailDistPips = 10.0;
         }
         else
         {
            g_cfg.presetName           = "Universal FX Cross Auto-Calibrated (5.5 bps ATR)";
            if(InpUsePresetTpSl) { g_cfg.tpPips = 32.0; g_cfg.slPips = 22.0; }
            if(InpUsePresetRisk) g_cfg.riskPct = 0.55;
            g_cfg.entryMode            = MODE_SNAP_RANGE;
            g_cfg.defaultMaxSpreadPips = 6.0;
            g_cfg.m3MinAtr = 0.00; g_cfg.m3MaxAtr = 0.00; g_cfg.m3MaxAtrBps = 5.5;
            g_cfg.m1MaxRangePips = 0.0;
            g_cfg.beTriggerPips = 17.0; g_cfg.trailStartPips = 25.0; g_cfg.trailDistPips = 9.5;
         }
         PrintFormat("[Apex v12.00] Universal Symbol Mode calibrated '%s' -> %s (TP %.1fp / SL %.1fp).", Symbol(), g_cfg.presetName, g_cfg.tpPips, g_cfg.slPips);
      }
   }

   // Always respect explicit user session window (e.g. London/NY 07-20 UTC) even when auto-preset is active!
   if(!(InpSessionStartUTC == 0 && InpSessionEndUTC == 24))
   {
      g_cfg.sessStartUtc = InpSessionStartUTC;
      g_cfg.sessEndUtc   = InpSessionEndUTC;
   }

   if(InpMaxSpreadPips < 0.0)
      g_cfg.maxSpreadPips = 0.0;
   else if(InpMaxSpreadPips == 0.0)
      g_cfg.maxSpreadPips = g_cfg.defaultMaxSpreadPips;
   else
      g_cfg.maxSpreadPips = InpMaxSpreadPips;
}

bool IsInUtcSession(int hour, int startH, int endH)
{
   if(startH == endH || (startH == 0 && endH == 24)) return true;
   if(startH < endH) return (hour >= startH && hour < endH);
   return (hour >= startH || hour < endH);
}

int GetLastClosedBarShift(int tf, datetime asOfM1Open)
{
   int tfSec = tf * 60;
   int sh = iBarShift(Symbol(), tf, asOfM1Open, false);
   if(sh < 0) return -1;
   while(sh < 500)
   {
      datetime bt = iTime(Symbol(), tf, sh);
      if(bt > 0 && bt + tfSec <= asOfM1Open)
         return sh;
      sh++;
   }
   return -1;
}

//+------------------------------------------------------------------+
//| Real-Time Synthetic M3 Aggregator from PERIOD_M1                 |
//+------------------------------------------------------------------+
bool BuildSyntheticM3(datetime asOfM1Open)
{
   int available = iBars(Symbol(), PERIOD_M1);
   int lookback  = MathMin(available - 1, 960);
   if(lookback < 180) return false;

   ArrayResize(g_m3T, 0);
   ArrayResize(g_m3O, 0);
   ArrayResize(g_m3H, 0);
   ArrayResize(g_m3L, 0);
   ArrayResize(g_m3C, 0);
   g_m3Count = 0;

   datetime curBucket = 0;
   for(int sh = lookback; sh >= 1; sh--)
   {
      datetime mt = iTime(Symbol(), PERIOD_M1, sh);
      if(mt <= 0 || mt >= asOfM1Open) continue;
      datetime bucket = (datetime)(((long)mt / 180) * 180);
      if(bucket + 180 > asOfM1Open) continue;

      double mo = iOpen(Symbol(), PERIOD_M1, sh);
      double mh = iHigh(Symbol(), PERIOD_M1, sh);
      double ml = iLow(Symbol(), PERIOD_M1, sh);
      double mc = iClose(Symbol(), PERIOD_M1, sh);

      if(bucket != curBucket || g_m3Count == 0)
      {
         curBucket = bucket;
         int idx = g_m3Count++;
         ArrayResize(g_m3T, g_m3Count, 360);
         ArrayResize(g_m3O, g_m3Count, 360);
         ArrayResize(g_m3H, g_m3Count, 360);
         ArrayResize(g_m3L, g_m3Count, 360);
         ArrayResize(g_m3C, g_m3Count, 360);
         g_m3T[idx] = bucket;
         g_m3O[idx] = mo;
         g_m3H[idx] = mh;
         g_m3L[idx] = ml;
         g_m3C[idx] = mc;
      }
      else
      {
         int idx = g_m3Count - 1;
         if(mh > g_m3H[idx]) g_m3H[idx] = mh;
         if(ml < g_m3L[idx]) g_m3L[idx] = ml;
         g_m3C[idx] = mc;
      }
   }
   return (g_m3Count >= 80);
}

double CalcWilderAtrM3(int period)
{
   if(g_m3Count <= period + 1) return 0.0;
   double sumTr = 0.0;
   for(int i = 1; i <= period; i++)
   {
      double tr1 = g_m3H[i] - g_m3L[i];
      double tr2 = MathAbs(g_m3H[i] - g_m3C[i - 1]);
      double tr3 = MathAbs(g_m3L[i] - g_m3C[i - 1]);
      sumTr += MathMax(tr1, MathMax(tr2, tr3));
   }
   double atr = sumTr / period;
   for(int i = period + 1; i < g_m3Count; i++)
   {
      double tr1 = g_m3H[i] - g_m3L[i];
      double tr2 = MathAbs(g_m3H[i] - g_m3C[i - 1]);
      double tr3 = MathAbs(g_m3L[i] - g_m3C[i - 1]);
      atr = (atr * (period - 1) + MathMax(tr1, MathMax(tr2, tr3))) / period;
   }
   return atr;
}

double CalcWilderRsiM3(int period)
{
   double rsiCurr = 50.0, rsiPrev = 50.0;
   CalcWilderRsiM3Pair(period, rsiCurr, rsiPrev);
   return rsiCurr;
}

void CalcWilderRsiM3Pair(int period, double &rsiCurr, double &rsiPrev)
{
   rsiCurr = 50.0;
   rsiPrev = 50.0;
   if(g_m3Count <= period + 1) return;
   double avgG = 0.0, avgL = 0.0;
   for(int i = 1; i <= period; i++)
   {
      double d = g_m3C[i] - g_m3C[i - 1];
      if(d > 0.0) avgG += d; else avgL -= d;
   }
   avgG /= period;
   avgL /= period;
   if(period == g_m3Count - 2)
      rsiPrev = (avgL == 0.0) ? ((avgG == 0.0) ? 50.0 : 100.0) : (100.0 - 100.0 / (1.0 + avgG / avgL));
   for(int i = period + 1; i < g_m3Count; i++)
   {
      double d = g_m3C[i] - g_m3C[i - 1];
      double g = (d > 0.0) ? d : 0.0;
      double l = (d < 0.0) ? -d : 0.0;
      avgG = (avgG * (period - 1) + g) / period;
      avgL = (avgL * (period - 1) + l) / period;
      if(i == g_m3Count - 2)
         rsiPrev = (avgL == 0.0) ? ((avgG == 0.0) ? 50.0 : 100.0) : (100.0 - 100.0 / (1.0 + avgG / avgL));
   }
   rsiCurr = (avgL == 0.0) ? ((avgG == 0.0) ? 50.0 : 100.0) : (100.0 - 100.0 / (1.0 + avgG / avgL));
}

double CalcEmaM3(int period)
{
   if(period < 1 || g_m3Count < period) return (g_m3Count > 0) ? g_m3C[g_m3Count - 1] : 0.0;
   double sum = 0.0;
   for(int i = 0; i < period; i++) sum += g_m3C[i];
   double ema = sum / period;
   double alpha = 2.0 / (period + 1.0);
   for(int i = period; i < g_m3Count; i++)
      ema = g_m3C[i] * alpha + ema * (1.0 - alpha);
   return ema;
}

double CalcEfficiencyRatioM15(int startShift, int period)
{
   double c0 = iClose(Symbol(), PERIOD_M15, startShift);
   double cp = iClose(Symbol(), PERIOD_M15, startShift + period);
   if(c0 <= 0 || cp <= 0) return 0.0;
   double path = 0.0;
   for(int i = 0; i < period; i++)
      path += MathAbs(iClose(Symbol(), PERIOD_M15, startShift + i) - iClose(Symbol(), PERIOD_M15, startShift + i + 1));
   return (path > 1e-12) ? (MathAbs(c0 - cp) / path) : 0.0;
}

double CalcAccountDailyClosedPnL(datetime dayStartServer)
{
   double pnl = 0.0;
   int total = OrdersHistoryTotal();
   for(int i = total - 1; i >= 0; i--)
   {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_HISTORY)) continue;
      if(OrderMagicNumber() != InpMagicNumber) continue;
      if(OrderType() > OP_SELL) continue;
      if(OrderCloseTime() >= dayStartServer)
         pnl += OrderProfit() + OrderSwap() + OrderCommission();
   }
   return pnl;
}

int CountAccountOpenTrades()
{
   int total = 0;
   for(int i = OrdersTotal() - 1; i >= 0; i--)
   {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_TRADES)) continue;
      if(OrderMagicNumber() != InpMagicNumber) continue;
      if(OrderType() > OP_SELL) continue;
      total++;
   }
   return total;
}

bool IsCurrencyExposureAllowed(string sym)
{
   if(InpMaxPerCurrencySlots <= 0) return true;
   string baseC = "", quoteC = "";
   ExtractCurrencyPair(sym, baseC, quoteC);
   int baseCnt = 0, quoteCnt = 0;
   for(int i = OrdersTotal() - 1; i >= 0; i--)
   {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_TRADES)) continue;
      if(OrderMagicNumber() != InpMagicNumber) continue;
      if(OrderType() > OP_SELL) continue;
      string pBase = "", pQuote = "";
      ExtractCurrencyPair(OrderSymbol(), pBase, pQuote);
      if(pBase == baseC || pQuote == baseC) baseCnt++;
      if(quoteC != baseC && (pBase == quoteC || pQuote == quoteC)) quoteCnt++;
   }
   return (baseCnt < InpMaxPerCurrencySlots && quoteCnt < InpMaxPerCurrencySlots);
}

void InspectOpenSlots(int &openCount, int &riskOpenCount, int &openDir, double candidatePrice, double minDistPrice, bool &tooClose)
{
   openCount     = 0;
   riskOpenCount = 0;
   openDir       = 0;
   tooClose      = false;
   for(int i = OrdersTotal() - 1; i >= 0; i--)
   {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_TRADES)) continue;
      if(OrderMagicNumber() != InpMagicNumber || OrderSymbol() != Symbol()) continue;
      if(OrderType() > OP_SELL) continue;
      openCount++;
      int otype     = OrderType();
      double openPx = OrderOpenPrice();
      double sl     = OrderStopLoss();
      openDir = (otype == OP_BUY) ? 1 : -1;
      bool lockedRf = (otype == OP_BUY)
                      ? (sl > openPx + 0.1 * Point)
                      : (sl > 0.0 && sl < openPx - 0.1 * Point);
      if(!lockedRf)
         riskOpenCount++;
      if(minDistPrice > 0.0 && candidatePrice > 0.0)
      {
         if(MathAbs(candidatePrice - openPx) < minDistPrice)
            tooClose = true;
      }
   }
}

void SyncClosedOrderHistory(datetime m1BarOpen)
{
   int total = OrdersHistoryTotal();
   int maxSeen = g_lastProcessedTicket;
   for(int i = 0; i < total; i++)
   {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_HISTORY)) continue;
      if(OrderMagicNumber() != InpMagicNumber || OrderSymbol() != Symbol()) continue;
      int otype = OrderType();
      if(otype > OP_SELL) continue;
      int ticket = OrderTicket();
      if(ticket <= g_lastProcessedTicket) continue;
      if(OrderCloseTime() < g_initServerTime) continue;

      if(ticket > maxSeen) maxSeen = ticket;
      g_lastExitTime = m1BarOpen;
      int closedDir = (otype == OP_BUY) ? 1 : -1;
      double netPnl = OrderProfit() + OrderSwap() + OrderCommission();
      if(netPnl > 0.0)
      {
         g_lastProfitExitTime = m1BarOpen;
         g_lastProfitDir = closedDir;
      }
      else
      {
         g_lastProfitExitTime = 0;
         g_lastProfitDir = 0;
         g_reEntryChain = 0;
      }
   }
   g_lastProcessedTicket = maxSeen;
}

double CalcNearestTpPips(int last3, int dir, double entryPrice, double spreadPrice, bool &snappedOut)
{
   snappedOut = false;
   double baseTpPips = g_cfg.tpPips;
   if(!g_cfg.useNearestTp || g_pipSize <= 0.0 || last3 < 3)
      return baseTpPips;

   int L = (g_cfg.nearestTpLookbackM3 > 4) ? g_cfg.nearestTpLookbackM3 : 24;
   int maxK = MathMin(L, last3 - 1);
   if(maxK < 2)
      return baseTpPips;

   double mr  = (g_cfg.nearestTpMinRatio > 0.30 && g_cfg.nearestTpMinRatio <= 0.98) ? g_cfg.nearestTpMinRatio : 0.65;
   double buf = (g_cfg.nearestTpBufferPips >= 0.0) ? g_cfg.nearestTpBufferPips : 1.0;
   double minTpPips  = MathMax(6.0, MathMax(baseTpPips * mr, g_cfg.slPips * 0.75));
   double bestTpPips = baseTpPips;
   bool found = false;

   // Pass 1: strictly closed 3-bar Synthetic M3 local swing pivots (idx+1 <= last3 is closed!)
   for(int k = 1; k <= maxK; k++)
   {
      int idx = last3 - k;
      if(dir == 1)
      {
         double hPiv = g_m3H[idx];
         if(hPiv >= g_m3H[idx - 1] && hPiv >= g_m3H[idx + 1])
         {
            double candPips = (hPiv - entryPrice) / g_pipSize - buf;
            if(candPips >= minTpPips && candPips < bestTpPips)
            {
               bestTpPips = candPips;
               found = true;
            }
         }
      }
      else
      {
         double lPiv = g_m3L[idx];
         if(lPiv <= g_m3L[idx - 1] && lPiv <= g_m3L[idx + 1])
         {
            double candPips = (entryPrice - (lPiv + spreadPrice)) / g_pipSize - buf;
            if(candPips >= minTpPips && candPips < bestTpPips)
            {
               bestTpPips = candPips;
               found = true;
            }
         }
      }
   }

   // Pass 2: closed L-bar Synthetic M3 range extreme fallback
   if(!found)
   {
      double maxH = -1e18, minL = 1e18;
      for(int k = 1; k <= maxK; k++)
      {
         int idx = last3 - k;
         if(g_m3H[idx] > maxH) maxH = g_m3H[idx];
         if(g_m3L[idx] < minL) minL = g_m3L[idx];
      }
      if(dir == 1 && maxH > -1e17)
      {
         double candPips = (maxH - entryPrice) / g_pipSize - buf;
         if(candPips >= minTpPips && candPips < bestTpPips)
         {
            bestTpPips = candPips;
            found = true;
         }
      }
      else if(dir == -1 && minL < 1e17)
      {
         double candPips = (entryPrice - (minL + spreadPrice)) / g_pipSize - buf;
         if(candPips >= minTpPips && candPips < bestTpPips)
         {
            bestTpPips = candPips;
            found = true;
         }
      }
   }

   if(found && bestTpPips < baseTpPips - 0.05)
   {
      snappedOut = true;
      return bestTpPips;
   }
   return baseTpPips;
}

void ManageTrailingAndBreakEven()
{
   if(!g_cfg.useTrailing && !g_cfg.useBreakEven) return;
   RefreshRates();
   double stopDist = MathMax(MarketInfo(Symbol(), MODE_STOPLEVEL), MarketInfo(Symbol(), MODE_FREEZELEVEL)) * Point;
   // Rule 2: Commission-Aware BE & Step Trail Floor ($7/lot round-trip covered before locking profit)
   double commPips = (InpCommissionAwareBE && InpCommissionPerLot > 0.0)
                     ? CalcCommissionPips(Symbol(), g_pipSize)
                     : 0.0;
   g_lastCommPips = commPips;

   for(int i = OrdersTotal() - 1; i >= 0; i--)
   {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_TRADES)) continue;
      if(OrderMagicNumber() != InpMagicNumber || OrderSymbol() != Symbol()) continue;
      int otype = OrderType();
      if(otype > OP_SELL) continue;

      double open = OrderOpenPrice();
      double sl   = OrderStopLoss();
      double tp   = OrderTakeProfit();
      bool trailedNow = false;

      if(g_cfg.useTrailing && g_cfg.trailStartPips > 0.0 && g_cfg.trailDistPips > 0.0)
      {
         double posTpPips = (tp > 0.0) ? (MathAbs(tp - open) / g_pipSize) : g_cfg.tpPips;
         double effTrailStart = g_cfg.trailStartPips;
         if(g_cfg.useNearestTp && !g_cfg.trailExtendTp && g_cfg.tpPips > 0.0 && posTpPips < g_cfg.tpPips - 0.05)
            effTrailStart = MathMin(g_cfg.trailStartPips, MathMax(4.0, g_cfg.trailStartPips * (posTpPips / g_cfg.tpPips)));
         double stepP = (g_cfg.trailStepPips > 0.1) ? g_cfg.trailStepPips : 10.0;
         if(otype == OP_BUY)
         {
            double favPips = (Bid - open) / g_pipSize;
            if(favPips >= effTrailStart - 1e-9)
            {
               double steps = MathFloor((favPips - effTrailStart + 1e-9) / stepP);
               double milestone = effTrailStart + steps * stepP;
               double lockPips = MathMax(1.0 + commPips, milestone - g_cfg.trailDistPips);
               double candSl = NormalizeToTick(open + lockPips * g_pipSize);
               double candTp = tp;
               if(g_cfg.trailExtendTp)
               {
                  double extSteps = MathMin(2.0, steps + 1.0);
                  double extTp = NormalizeToTick(open + (g_cfg.tpPips + extSteps * stepP) * g_pipSize);
                  if(tp <= 0.0 || extTp > tp + 0.5 * Point) candTp = extTp;
               }
               bool slUp = (candSl > sl + 0.5 * Point && (Bid - candSl) >= stopDist);
               bool tpUp = (g_cfg.trailExtendTp && candTp > tp + 0.5 * Point && (candTp - Ask) >= stopDist);
               if(slUp || tpUp)
               {
                  if(OrderModify(OrderTicket(), open, (slUp ? candSl : sl), (tpUp ? candTp : tp), 0, clrAqua))
                     g_cntTrailMods++;
                  else
                     Print("Trail Buy modify err: ", GetLastError());
               }
               trailedNow = (sl > open + 0.5 * Point || slUp);
            }
         }
         else if(otype == OP_SELL)
         {
            double favPips = (open - Ask) / g_pipSize;
            if(favPips >= effTrailStart - 1e-9)
            {
               double steps = MathFloor((favPips - effTrailStart + 1e-9) / stepP);
               double milestone = effTrailStart + steps * stepP;
               double lockPips = MathMax(1.0 + commPips, milestone - g_cfg.trailDistPips);
               double candSl = NormalizeToTick(open - lockPips * g_pipSize);
               double candTp = tp;
               if(g_cfg.trailExtendTp)
               {
                  double extSteps = MathMin(2.0, steps + 1.0);
                  double extTp = NormalizeToTick(open - (g_cfg.tpPips + extSteps * stepP) * g_pipSize);
                  if(tp <= 0.0 || extTp < tp - 0.5 * Point) candTp = extTp;
               }
               bool slDn = ((sl == 0.0 || candSl < sl - 0.5 * Point) && (candSl - Ask) >= stopDist);
               bool tpDn = (g_cfg.trailExtendTp && (tp == 0.0 || candTp < tp - 0.5 * Point) && (Bid - candTp) >= stopDist);
               if(slDn || tpDn)
               {
                  if(OrderModify(OrderTicket(), open, (slDn ? candSl : sl), (tpDn ? candTp : tp), 0, clrAqua))
                     g_cntTrailMods++;
                  else
                     Print("Trail Sell modify err: ", GetLastError());
               }
               trailedNow = ((sl > 0.0 && sl < open - 0.5 * Point) || slDn);
            }
         }
      }

      if(g_cfg.useBreakEven && !trailedNow)
      {
         double effBeLock = g_cfg.beLockPips + commPips;
         if(otype == OP_BUY)
         {
            double trig  = open + g_cfg.beTriggerPips * g_pipSize;
            double newSl = NormalizeToTick(open + effBeLock * g_pipSize);
            if(Bid >= trig && sl < newSl - 0.5 * Point && (Bid - newSl) >= stopDist)
               if(!OrderModify(OrderTicket(), open, newSl, tp, 0, clrDodgerBlue))
                  Print("BE Buy modify err: ", GetLastError());
         }
         else if(otype == OP_SELL)
         {
            double trig  = open - g_cfg.beTriggerPips * g_pipSize;
            double newSl = NormalizeToTick(open - effBeLock * g_pipSize);
            if(Ask <= trig && (sl == 0.0 || sl > newSl + 0.5 * Point) && (newSl - Ask) >= stopDist)
               if(!OrderModify(OrderTicket(), open, newSl, tp, 0, clrDodgerBlue))
                  Print("BE Sell modify err: ", GetLastError());
         }
      }
   }
}

void ResolveRiskTier(double &effReinv, double &effMaxRiskUsd, double &effRiskMult, string &tierTag)
{
   effRiskMult = (InpRiskMultiplier > 0.0) ? InpRiskMultiplier : 1.0;
   switch(InpRiskTier)
   {
      case TIER_PROP_SAFE:
         effReinv = 50.0;
         effMaxRiskUsd = 0.0;
         if(MathAbs(InpRiskMultiplier - 1.0) < 1e-6) effRiskMult = 0.55;
         tierTag = "PropSafe";
         break;
      case TIER_TURBO_V8:
         effReinv = 100.0;
         effMaxRiskUsd = 0.0;
         if(MathAbs(InpRiskMultiplier - 1.0) < 1e-6) effRiskMult = 1.85;
         tierTag = "v8Turbo100%";
         break;
      case TIER_OPTIMUM_VAULT:     effReinv = 100.0; effMaxRiskUsd = 0.0;     tierTag = "LowDD100%"; break;
      case TIER_FULL_COMPOUND_100: effReinv = 100.0; effMaxRiskUsd = 0.0;     tierTag = "Full100%";  break;
      case TIER_ECN_100LOT_CAP:    effReinv = 100.0; effMaxRiskUsd = 20000.0; tierTag = "ECN100Lot"; break;
      case TIER_HALF_KELLY_50:     effReinv = 50.0;  effMaxRiskUsd = 0.0;     tierTag = "Half50%";   break;
      case TIER_PROFIT_VAULT_20:   effReinv = 20.0;  effMaxRiskUsd = 0.0;     tierTag = "Vault20%";  break;
      case TIER_FIXED_BASE_0:      effReinv = 0.0;   effMaxRiskUsd = 0.0;     tierTag = "Fixed0%";   break;
      default:                     effReinv = InpProfitReinvestPct; effMaxRiskUsd = InpMaxRiskDollars; tierTag = "Custom"; break;
   }
}

bool IsMinLotRiskOvershootMt4(double slDistPrice)
{
   if(InpFixedLots > 0.0 || g_cfg.riskPct <= 0.0 || slDistPrice <= 0.0)
      return false;
   double minLot = MarketInfo(Symbol(), MODE_MINLOT);
   if(minLot <= 0.0) minLot = 0.01;
   double effReinv = InpProfitReinvestPct, effMaxRiskUsd = InpMaxRiskDollars, effRiskMult = 1.0;
   string tierTag = "";
   ResolveRiskTier(effReinv, effMaxRiskUsd, effRiskMult, tierTag);
   double ddScale = GetDdThrottleScale();
   double equity = AccountEquity();
   if(equity <= 0.0) equity = AccountBalance();
   double sizingEq = equity;
   if(effReinv < 99.999 && g_baseCapital > 0.0 && equity > g_baseCapital)
      sizingEq = g_baseCapital + (MathMax(0.0, effReinv) / 100.0) * (equity - g_baseCapital);
   double riskMoney = sizingEq * ((g_cfg.riskPct * effRiskMult * ddScale) / 100.0);
   if(effMaxRiskUsd > 0.0 && riskMoney > effMaxRiskUsd) riskMoney = effMaxRiskUsd;
   if(riskMoney <= 0.0) return false;

   double tickVal  = MarketInfo(Symbol(), MODE_TICKVALUE);
   double tickSize = MarketInfo(Symbol(), MODE_TICKSIZE);
   if(tickVal <= 0.0 || tickSize <= 0.0) return false;
   double minLotLoss = (slDistPrice / tickSize) * tickVal * minLot + CalcCommissionPerLotAcctCcy(Symbol()) * minLot;
   if(minLotLoss > riskMoney * 1.8)
   {
      if(!g_minLotWarned)
      {
         PrintFormat("[Apex v12.00] MIN-LOT RISK GUARD on %s: minLot %.2f risks %.2f (incl. $%.2f/lot comm) vs target %.2f -> capping symbol to 1 slot (on Cent accounts, attach to %sc Cent symbol).",
                     Symbol(), minLot, minLotLoss, InpCommissionPerLot, riskMoney, Symbol());
         g_minLotWarned = true;
      }
      return true;
   }
   return false;
}

bool CheckFloatingEquityGuard(double dailyClosedPnl)
{
   if(InpMaxFloatingDdPct <= 0.0 || g_dayStartEquity <= 0.0) return false;
   double floatPnl = 0.0;
   for(int i = OrdersTotal() - 1; i >= 0; i--)
   {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_TRADES)) continue;
      if(OrderMagicNumber() == InpMagicNumber && OrderType() <= OP_SELL)
         floatPnl += OrderProfit() + OrderSwap() + OrderCommission();
   }
   double totalDailyPnl = dailyClosedPnl + floatPnl;
   if(totalDailyPnl <= -g_dayStartEquity * (InpMaxFloatingDdPct / 100.0))
   {
      RefreshRates();
      for(int i = OrdersTotal() - 1; i >= 0; i--)
      {
         if(!OrderSelect(i, SELECT_BY_POS, MODE_TRADES)) continue;
         if(OrderSymbol() != Symbol() || OrderMagicNumber() != InpMagicNumber) continue;
         if(OrderType() == OP_BUY)
         {
            if(!OrderClose(OrderTicket(), OrderLots(), Bid, InpSlippagePoints, clrCrimson))
               Print("Floating guard close BUY err: ", GetLastError());
         }
         else if(OrderType() == OP_SELL)
         {
            if(!OrderClose(OrderTicket(), OrderLots(), Ask, InpSlippagePoints, clrCrimson))
               Print("Floating guard close SELL err: ", GetLastError());
         }
      }
      g_lastStatus = "Floating DD Guard Tripped";
      return true;
   }
   return false;
}

double CalculateLotSize(int cmd, double slDistPrice, double fixedOverride)
{
   double minLot  = MarketInfo(Symbol(), MODE_MINLOT);
   double maxLot  = MarketInfo(Symbol(), MODE_MAXLOT);
   double lotStep = MarketInfo(Symbol(), MODE_LOTSTEP);
   if(minLot <= 0.0) minLot = 0.01;
   if(maxLot < minLot) maxLot = minLot;
   if(lotStep <= 0.0) lotStep = 0.01;
   int lotDigits = CalcLotDigits(lotStep);

   double lots = (fixedOverride > 0.0) ? fixedOverride : InpFixedLots;
   if(fixedOverride <= 0.0 && g_cfg.riskPct > 0.0)
   {
      double effReinv = InpProfitReinvestPct;
      double effMaxRiskUsd = InpMaxRiskDollars;
      double effRiskMult = 1.0;
      string tierTag = "";
      ResolveRiskTier(effReinv, effMaxRiskUsd, effRiskMult, tierTag);
      double ddScale = GetDdThrottleScale();
      double equity = AccountEquity();
      if(equity <= 0.0) equity = AccountBalance();
      double sizingEq = equity;
      if(effReinv < 99.999 && g_baseCapital > 0.0 && equity > g_baseCapital)
      {
         double clampedReinv = MathMax(0.0, effReinv);
         sizingEq = g_baseCapital + (clampedReinv / 100.0) * (equity - g_baseCapital);
      }
      double riskMoney = sizingEq * ((g_cfg.riskPct * effRiskMult * ddScale) / 100.0);
      if(effMaxRiskUsd > 0.0 && riskMoney > effMaxRiskUsd)
         riskMoney = effMaxRiskUsd;
      double tickVal  = MarketInfo(Symbol(), MODE_TICKVALUE);
      double tickSize = MarketInfo(Symbol(), MODE_TICKSIZE);
      if(tickVal <= 0.0 || tickSize <= 0.0 || slDistPrice <= 0.0)
         lots = minLot;
      else
      {
         // Rule 1: Commission-Inclusive Sizing -> SL + $7/lot commission == exact -1.00R!
         double lossPerLot = (slDistPrice / tickSize) * tickVal;
         double commPerLot = CalcCommissionPerLotAcctCcy(Symbol());
         double totalRiskPerLot = lossPerLot + commPerLot;
         lots = (totalRiskPerLot > 0.0) ? (riskMoney / totalRiskPerLot) : minLot;
      }
   }
   lots = MathFloor(lots / lotStep) * lotStep;
   lots = MathMax(minLot, MathMin(maxLot, lots));

   // Free-margin clamp (prevents ERR_NOT_ENOUGH_MONEY 134 on 1:20 Gold, 1:30 ESMA, or small accounts)
   double freeMargin = AccountFreeMargin();
   double marginPerLot = MarketInfo(Symbol(), MODE_MARGINREQUIRED);
   if(freeMargin > 0.0 && marginPerLot > 0.0)
   {
      double marginBudget = freeMargin * 0.85;
      if(lots * marginPerLot > marginBudget)
      {
         double clamped = MathFloor((marginBudget / marginPerLot) / lotStep) * lotStep;
         clamped = MathMax(minLot, MathMin(maxLot, clamped));
         PrintFormat("[Apex v12.00] %s Margin clamp: %.2f -> %.2f lots (req=%.2f > budget=%.2f free=%.2f)",
                     Symbol(), lots, clamped, lots * marginPerLot, marginBudget, freeMargin);
         lots = clamped;
      }
   }
   while(lots > minLot && AccountFreeMarginCheck(Symbol(), cmd, lots) < 0.0)
      lots = NormalizeDouble(lots - lotStep, lotDigits);
   lots = MathMax(minLot, MathMin(maxLot, lots));
   return NormalizeDouble(lots, lotDigits);
}

bool ExecuteMt4Order(int sig, double slPipsIn, double tpPipsIn, string comment, double fixedLotOverride, int &outTicket, double &outLots)
{
   outTicket = -1;
   outLots = 0.0;
   if(!IsTradeAllowed())
   {
      g_lastStatus = "AutoTrading OFF or Trade Context Busy";
      Print("[Apex v12.00] TRADING BLOCKED: IsTradeAllowed() == false.");
      return false;
   }
   RefreshRates();
   double ts = MarketInfo(Symbol(), MODE_TICKSIZE);
   if(ts <= 0.0) ts = Point;
   double stopDist = MathMax(MarketInfo(Symbol(), MODE_STOPLEVEL), MarketInfo(Symbol(), MODE_FREEZELEVEL)) * Point + 2.0 * ts;
   double slDist = slPipsIn * g_pipSize;
   double tpDist = tpPipsIn * g_pipSize;
   if(slDist < stopDist)
   {
      PrintFormat("[Apex v12.00] %s Stops auto-widen: SL %.5f -> %.5f", Symbol(), slDist, stopDist);
      slDist = stopDist;
   }
   if(tpDist < stopDist)
   {
      PrintFormat("[Apex v12.00] %s Stops auto-widen: TP %.5f -> %.5f", Symbol(), tpDist, stopDist);
      tpDist = stopDist;
   }

   int cmd = (sig == 1) ? OP_BUY : OP_SELL;
   double px = (sig == 1) ? Ask : Bid;
   double sl = NormalizeToTick((sig == 1) ? (Ask - slDist) : (Bid + slDist));
   double tp = NormalizeToTick((sig == 1) ? (Ask + tpDist) : (Bid - tpDist));
   double lots = CalculateLotSize(cmd, slDist, fixedLotOverride);
   outLots = lots;

   int ticket = OrderSend(Symbol(), cmd, lots, px, InpSlippagePoints, sl, tp, comment, InpMagicNumber, 0, (sig == 1) ? clrDodgerBlue : clrCrimson);
   if(ticket < 0)
   {
      int err = GetLastError();
      g_lastOrderErr = err;
      if(err == 130 || err == 129 || err == 138) // INVALID_STOPS / INVALID_PRICE / REQUOTE -> retry 2-step ECN
      {
         RefreshRates();
         px = (sig == 1) ? Ask : Bid;
         ticket = OrderSend(Symbol(), cmd, lots, px, InpSlippagePoints, 0, 0, comment, InpMagicNumber, 0, (sig == 1) ? clrDodgerBlue : clrCrimson);
         if(ticket > 0)
         {
            if(!OrderModify(ticket, px, sl, tp, 0, (sig == 1) ? clrDodgerBlue : clrCrimson))
               PrintFormat("[Apex v12.00] WARN 2-step SL/TP modify failed #%d err=%d", ticket, GetLastError());
         }
         else
         {
            err = GetLastError();
            g_lastOrderErr = err;
         }
      }
      if(ticket < 0)
      {
         g_cntOrdersFail++;
         PrintFormat("[Apex v12.00] ORDER FAIL %s %s %.2f lots err=%d spread=%.2fp sl=%.5f tp=%.5f free=%.2f",
                     Symbol(), (sig == 1 ? "BUY" : "SELL"), lots, err, (Ask - Bid) / g_pipSize, sl, tp, AccountFreeMargin());
         g_lastStatus = "OrderSend Err: " + IntegerToString(err);
         return false;
      }
   }
   outTicket = ticket;
   g_cntOrdersOk++;
   PrintFormat("[Apex v12.00] ORDER OK %s %s %.2f lots #%d spread=%.2fp comm=%.2fp sl=%.5f tp=%.5f",
               Symbol(), (sig == 1 ? "BUY" : "SELL"), lots, ticket, (Ask - Bid) / g_pipSize, g_lastCommPips, sl, tp);
   return true;
}

void UpdateHUD(int openCount, int acctOpen, double todayPct, double spreadPips, double m3AtrPips, double maxAtrCap, double m15Er, string biasTxt)
{
   if(!InpShowHUD) return;
   string evalTag = g_cfg.evalEveryM1 ? "Every M1" : "Fresh M3";
   string tfWarn = (Period() != PERIOD_M1) ? (" [Chart M" + IntegerToString(Period()) + " -> Recommend M1]") : "";
   double ddScale = GetDdThrottleScale();
   int srvH = g_lastBrokerMinOfDay / 60;
   int srvM = g_lastBrokerMinOfDay % 60;
   string rollTxt = InpAvoidRolloverWindow ? (IsInRolloverWindow(g_lastBrokerMinOfDay) ? "PAUSED" : "ARMED") : "OFF";

   string lines[11];
   double hReinv = 0.0, hCap = 0.0, hMult = 1.0; string hTier = ""; ResolveRiskTier(hReinv, hCap, hMult, hTier);
   lines[0]  = "APEX MTF SCALPER v12.00 (MT4 + SynthM3 • $7/Lot ECN • Low-DD • Universal)" + tfWarn;
   lines[1]  = "Preset: " + g_cfg.presetName;
   lines[2]  = StringFormat("TP/SL: %.1fp/%.1fp (NearTP:%s) | Risk: %.2f%% (x%.2f) | %s (%.0f%%) | BE:%s TR:%s RE:%s", g_cfg.tpPips, g_cfg.slPips, g_cfg.useNearestTp ? "ON" : "OFF", g_cfg.riskPct * hMult, hMult, hTier, hReinv, g_cfg.useBreakEven ? "ON" : "OFF", g_cfg.useTrailing ? "ON" : "OFF", g_cfg.useReEntry ? "ON" : "OFF");
   lines[3]  = StringFormat("Slots: %d/%d sym | %d/%d acct | CcyCap: %d | Dist >= %.1fp | Eval: %s", openCount, g_cfg.maxPositions, acctOpen, InpMaxAccountOpenTrades, InpMaxPerCurrencySlots, g_cfg.minSlotDistPips, evalTag);
   lines[4]  = StringFormat("Today PnL: %+.2f%% (LossCap %.1f%% | Target %.1f%%) | DD Throttle: %.2fx", todayPct, InpMaxDailyLossPct, InpDailyProfitTargetPct, ddScale);
   lines[5]  = StringFormat("Spread: %.2fp (cap %.1fp%s) | Comm: $%.2f/lot (%.2fp) | SynthM3 ATR: %.2fp (cap %.1fp)", spreadPips, g_cfg.maxSpreadPips, (g_cfg.maxSpreadPips <= 0.0 ? " OFF" : ""), InpCommissionPerLot, g_lastCommPips, m3AtrPips, maxAtrCap);
   lines[6]  = StringFormat("M15 ER(10): %.2f | Stretch: %.2f-%.2fx | RGuard: %s | CostCap: %.0f%%TP", m15Er, g_cfg.m3StretchAtr, g_cfg.m3MaxStretchAtr, g_cfg.rangeTrendGuard ? "ON" : "OFF", InpMaxCostPctOfTP);
   lines[7]  = "Macro Bias: " + biasTxt;
   lines[8]  = StringFormat("Diag: Bars=%I64d SpBlk=%I64d CostBlk=%I64d Sig=%I64d OK=%I64d Snap=%I64d Trail=%I64d Re=%I64d",
                            g_cntBars, g_cntSpreadBlock, g_cntCostBlock, g_cntSignals, g_cntOrdersOk, g_cntNearestSnaps, g_cntTrailMods, g_cntReEntries);
   lines[9]  = StringFormat("Broker Clock: GMT%+dh (%02d:%02d srv) | Rollover: %s | Universal: %s | Acct: %s",
                            g_lastBrokerOffsetH, srvH, srvM, rollTxt, InpUniversalSymbolMode ? "ON" : "OFF", IsCentAccount() ? "CENT" : AccountCurrency());
   lines[10] = "Status: " + g_lastStatus;

   for(int i = 0; i < 11; i++)
   {
      string name = "ApexHUD_" + IntegerToString(i);
      if(ObjectFind(0, name) < 0)
      {
         ObjectCreate(0, name, OBJ_LABEL, 0, 0, 0);
         ObjectSetInteger(0, name, OBJPROP_CORNER, CORNER_LEFT_UPPER);
         ObjectSetInteger(0, name, OBJPROP_XDISTANCE, 12);
         ObjectSetInteger(0, name, OBJPROP_YDISTANCE, 18 + i * 16);
         ObjectSetInteger(0, name, OBJPROP_FONTSIZE, 9);
         ObjectSetString(0, name, OBJPROP_FONT, "Consolas");
         ObjectSetInteger(0, name, OBJPROP_COLOR, (i == 0) ? clrDeepSkyBlue : ((i == 9) ? clrGold : clrWhiteSmoke));
      }
      ObjectSetString(0, name, OBJPROP_TEXT, lines[i]);
   }
}

int OnInit()
{
   g_pipSize = CalcPipSize(Symbol());
   LoadActiveConfig();
   double eq = AccountEquity();
   g_baseCapital = (InpBaseCapital > 0.0) ? InpBaseCapital : (eq > 0.0 ? eq : AccountBalance());
   g_peakEquity  = (eq > 0.0) ? eq : AccountBalance();
   g_dayStartEquity = (eq > 0.0) ? eq : AccountBalance();
   g_initServerTime = TimeCurrent();
   g_lastProcessedTicket = 0;
   g_lastProfitExitTime = 0;
   g_lastProfitDir = 0;
   g_reEntryChain = 0;
   g_cntCostBlock = 0;
   g_cntTrailMods = 0;
   g_cntReEntries = 0;
   g_cntNearestSnaps = 0;
   g_lastCommPips = CalcCommissionPips(Symbol(), g_pipSize);
   g_minLotWarned = false;
   g_testerSpreadChecked = false;
   g_selfTestDone = false;

   datetime initEff = 0;
   GetEffectiveTradingTimeMt4(initEff, g_lastBrokerOffsetH, g_lastBrokerMinOfDay);

   if(Period() != PERIOD_M1)
      PrintFormat("[Apex v12.00] WARNING: Chart period is M%d! Use M1 for exact backtest parity.", Period());
   g_lastStatus = "Ready (Attach to M1 chart)";
   PrintFormat("[Apex v12.00] MT4 initialized on %s | Preset=%s | Risk=%.2f%% | Comm=$%.2f/lot (%.2fp) | CcyCap=%d | DDThrottle=%s | TimeMode=%d (GMT%+dh) | Universal=%s | Base=%.2f | PipSize=%.5f",
               Symbol(), g_cfg.presetName, g_cfg.riskPct, InpCommissionPerLot, g_lastCommPips,
               InpMaxPerCurrencySlots, (InpUseDdThrottle ? "ON" : "OFF"), (int)InpTimeMode, g_lastBrokerOffsetH,
               (InpUniversalSymbolMode ? "ON" : "OFF"), g_baseCapital, g_pipSize);
   return INIT_SUCCEEDED;
}

void OnDeinit(const int reason)
{
   PrintFormat("=== [Apex v12.00 MT4] Diagnostic Summary %s (reason=%d) === Bars=%I64d Sync=%I64d SpreadBlk=%I64d CostBlk=%I64d AtrBlk=%I64d ShockBlk=%I64d Signals=%I64d OK=%I64d Fail=%I64d TrailMods=%I64d ReEntry=%I64d LastErr=%d",
               Symbol(), reason, g_cntBars, g_cntSyncWait, g_cntSpreadBlock, g_cntCostBlock, g_cntAtrBlock, g_cntShockBlock, g_cntSignals, g_cntOrdersOk, g_cntOrdersFail, g_cntTrailMods, g_cntReEntries, g_lastOrderErr);
   ObjectsDeleteAll(0, "ApexHUD_");
}

void OnTick()
{
   double eqNow = AccountEquity();
   if(g_baseCapital <= 0.0 && eqNow > 0.0) g_baseCapital = eqNow;
   if(g_dayStartEquity <= 0.0 && eqNow > 0.0) g_dayStartEquity = eqNow;
   if(eqNow > g_peakEquity) g_peakEquity = eqNow;

   datetime effTime = 0;
   GetEffectiveTradingTimeMt4(effTime, g_lastBrokerOffsetH, g_lastBrokerMinOfDay);

   ManageTrailingAndBreakEven();
   if(InpMaxFloatingDdPct > 0.0 && g_dayStartEquity > 0.0)
   {
      datetime dsTick = TimeCurrent() - (TimeHour(effTime) * 3600 + TimeMinute(effTime) * 60 + TimeSeconds(effTime));
      if(CheckFloatingEquityGuard(CalcAccountDailyClosedPnL(dsTick))) return;
   }

   if(InpBrokerExecutionSelfTest && !g_selfTestDone)
   {
      double minLot = MarketInfo(Symbol(), MODE_MINLOT);
      if(minLot <= 0.0) minLot = 0.01;
      int stTicket = -1; double stLots = 0.0;
      g_selfTestDone = true;
      if(ExecuteMt4Order(1, g_cfg.slPips, g_cfg.tpPips, "ApexMTFv12_SelfTest", minLot, stTicket, stLots))
      {
         RefreshRates();
         if(!OrderClose(stTicket, stLots, Bid, InpSlippagePoints, clrGray))
            Print("[Apex v12.00] SELF-TEST WARN close err=", GetLastError());
         PrintFormat("[Apex v12.00] SELF-TEST PASS: ticket #%d (%.2f lots)", stTicket, stLots);
      }
   }

   datetime m1BarOpen = Time[0];
   if(m1BarOpen == 0 || m1BarOpen == g_lastM1BarTime) return;

   int yr = TimeYear(effTime);
   int dy = TimeDayOfYear(effTime);
   int hr = TimeHour(effTime);
   int mn = TimeMinute(effTime);
   int sc = TimeSeconds(effTime);
   int wd = TimeDayOfWeek(effTime);

   int dayKey = yr * 1000 + dy;
   if(dayKey != g_lastDayKey && eqNow > 0.0)
   {
      g_lastDayKey = dayKey;
      g_dayStartEquity = eqNow;
   }

   RefreshRates();
   double spreadPips = (Ask - Bid) / g_pipSize;
   if(IsTesting() && !g_testerSpreadChecked)
   {
      g_testerSpreadChecked = true;
      if(InpMaxSpreadPips == 0.0 && g_cfg.maxSpreadPips > 0.0 && spreadPips > g_cfg.maxSpreadPips)
      {
         double adapted = MathMin(25.0, spreadPips * 1.25);
         PrintFormat("[Apex v12.00] TESTER SPREAD AUTO-ADAPT %s: %.2fp -> cap %.2fp", Symbol(), spreadPips, adapted);
         g_cfg.maxSpreadPips = adapted;
      }
   }

   SyncClosedOrderHistory(m1BarOpen);
   int openCount = 0, riskOpenCount = 0, openDir = 0;
   bool dummyClose = false;
   InspectOpenSlots(openCount, riskOpenCount, openDir, 0.0, 0.0, dummyClose);
   int acctOpen = CountAccountOpenTrades();
   if(openCount == 0 && g_lastExitTime == 0) g_lastExitTime = m1BarOpen - 86400;
   int baseMaxPos = g_cfg.maxPositions;
   bool allOpenRf = (openCount > 0 && riskOpenCount == 0);
   int effMaxPos = (g_cfg.useReEntry && allOpenRf) ? MathMin(8, baseMaxPos + 1) : baseMaxPos;
   int reWin = (g_cfg.reEntryWindowBars > 0) ? g_cfg.reEntryWindowBars : 90;
   bool inReEntryWindow = (g_cfg.useReEntry && g_reEntryChain < 2) &&
                          (allOpenRf || (openCount == 0 && g_lastProfitExitTime > 0 && (int)((m1BarOpen - g_lastProfitExitTime) / 60) <= reWin));

   datetime dayStartServer = TimeCurrent() - (hr * 3600 + mn * 60 + sc);
   double dailyPnl = CalcAccountDailyClosedPnL(dayStartServer);
   double todayPct = (g_dayStartEquity > 0.0) ? (dailyPnl / g_dayStartEquity * 100.0) : 0.0;

   // Sync-safe checks BEFORE locking g_lastM1BarTime!
   if(!BuildSyntheticM3(m1BarOpen))
   {
      g_cntSyncWait++;
      g_lastStatus = "Warming Synthetic M3 from M1 history...";
      UpdateHUD(openCount, acctOpen, todayPct, spreadPips, 0, g_cfg.m3MaxAtr, 0, "WAIT");
      return;
   }
   int s30 = GetLastClosedBarShift(PERIOD_M30, m1BarOpen);
   int s15 = GetLastClosedBarShift(PERIOD_M15, m1BarOpen);
   if(s30 < 0 || s15 < 0)
   {
      g_cntSyncWait++;
      g_lastStatus = "Syncing M15/M30 history...";
      return;
   }
   double m15Atr = iATR(Symbol(), PERIOD_M15, 14, s15);
   if(m15Atr <= 0.0)
   {
      g_cntSyncWait++;
      return;
   }

   g_lastM1BarTime = m1BarOpen;
   g_cntBars++;

   double m3Atr     = CalcWilderAtrM3(14);
   double m3AtrPips = m3Atr / g_pipSize;
   double m3Rsi = 50.0, m3RsiPrev = 50.0;
   CalcWilderRsiM3Pair(9, m3Rsi, m3RsiPrev);
   double m3Es      = CalcEmaM3(g_cfg.m3Slow);
   int last3        = g_m3Count - 1;
   datetime closedM3Time = g_m3T[last3];
   double m3C       = g_m3C[last3];
   double m3H       = g_m3H[last3];
   double m3L       = g_m3L[last3];
   double effMaxAtrPips = g_cfg.m3MaxAtr;
   if(g_cfg.m3MaxAtrBps > 0.0 && m3C > 0.0)
   {
      double bpsPips = (m3C * g_cfg.m3MaxAtrBps * 0.0001) / g_pipSize;
      if(bpsPips > effMaxAtrPips) effMaxAtrPips = bpsPips;
   }

   double m15Er  = CalcEfficiencyRatioM15(s15, 10);
   double m30Ef  = iMA(Symbol(), PERIOD_M30, g_cfg.m30Fast, 0, MODE_EMA, PRICE_CLOSE, s30);
   double m30Es  = iMA(Symbol(), PERIOD_M30, g_cfg.m30Slow, 0, MODE_EMA, PRICE_CLOSE, s30);
   double m30Efp = iMA(Symbol(), PERIOD_M30, g_cfg.m30Fast, 0, MODE_EMA, PRICE_CLOSE, s30 + 3);
   string biasTxt = (m30Ef > m30Es) ? StringFormat("BULLISH (M30 EMA%d>%d)", g_cfg.m30Fast, g_cfg.m30Slow)
                    : ((m30Ef < m30Es) ? StringFormat("BEARISH (M30 EMA%d<%d)", g_cfg.m30Fast, g_cfg.m30Slow) : "NEUTRAL");

   if(!g_cfg.evalEveryM1)
   {
      if(closedM3Time == g_lastM3BarTime)
      {
         UpdateHUD(openCount, acctOpen, todayPct, spreadPips, m3AtrPips, effMaxAtrPips, m15Er, biasTxt);
         return;
      }
      g_lastM3BarTime = closedM3Time;
   }

   if(openCount >= effMaxPos || riskOpenCount >= baseMaxPos) { g_lastStatus = "Max Symbol Slots Filled"; UpdateHUD(openCount, acctOpen, todayPct, spreadPips, m3AtrPips, effMaxAtrPips, m15Er, biasTxt); return; }
   if(InpMaxAccountOpenTrades > 0 && acctOpen >= InpMaxAccountOpenTrades) { g_lastStatus = "Max Account Slots Filled"; UpdateHUD(openCount, acctOpen, todayPct, spreadPips, m3AtrPips, effMaxAtrPips, m15Er, biasTxt); return; }

   bool isCrypto = IsCryptoSymbol(Symbol());
   if(!isCrypto && (wd == 6 || (wd == 5 && hr >= 21))) { g_lastStatus = "Weekend Rollover Guard"; UpdateHUD(openCount, acctOpen, todayPct, spreadPips, m3AtrPips, effMaxAtrPips, m15Er, biasTxt); return; }
   if(!isCrypto && IsInRolloverWindow(g_lastBrokerMinOfDay)) { g_lastStatus = "Broker Rollover Pause"; UpdateHUD(openCount, acctOpen, todayPct, spreadPips, m3AtrPips, effMaxAtrPips, m15Er, biasTxt); return; }
   if(!IsInUtcSession(hr, g_cfg.sessStartUtc, g_cfg.sessEndUtc)) { g_lastStatus = "Outside Session Hours"; UpdateHUD(openCount, acctOpen, todayPct, spreadPips, m3AtrPips, effMaxAtrPips, m15Er, biasTxt); return; }
   if(!IsCurrencyExposureAllowed(Symbol())) { g_lastStatus = "Currency Exposure Cap"; UpdateHUD(openCount, acctOpen, todayPct, spreadPips, m3AtrPips, effMaxAtrPips, m15Er, biasTxt); return; }

   if(g_cfg.maxSpreadPips > 0.0 && spreadPips > g_cfg.maxSpreadPips) { g_cntSpreadBlock++; g_lastStatus = StringFormat("Spread Guard (%.2fp > %.1fp)", spreadPips, g_cfg.maxSpreadPips); UpdateHUD(openCount, acctOpen, todayPct, spreadPips, m3AtrPips, effMaxAtrPips, m15Er, biasTxt); return; }
   int reqSpacing = inReEntryWindow ? 1 : g_cfg.minSpacingBars;
   if(g_lastEntryTime > 0 && (int)((m1BarOpen - g_lastEntryTime) / 60) < reqSpacing) { g_lastStatus = "Slot Spacing Active"; UpdateHUD(openCount, acctOpen, todayPct, spreadPips, m3AtrPips, effMaxAtrPips, m15Er, biasTxt); return; }
   if(openCount == 0 && !inReEntryWindow && g_cfg.cooldownBars > 0 && g_lastExitTime > 0 && (int)((m1BarOpen - g_lastExitTime) / 60) < g_cfg.cooldownBars) { g_lastStatus = "Cooldown Active"; UpdateHUD(openCount, acctOpen, todayPct, spreadPips, m3AtrPips, effMaxAtrPips, m15Er, biasTxt); return; }

   if(CheckFloatingEquityGuard(dailyPnl))
   {
      UpdateHUD(openCount, acctOpen, todayPct, spreadPips, m3AtrPips, effMaxAtrPips, m15Er, biasTxt);
      return;
   }
   if(InpMaxDailyLossPct > 0.0 && g_dayStartEquity > 0.0 && dailyPnl <= -g_dayStartEquity * (InpMaxDailyLossPct / 100.0))
   {
      g_lastStatus = "Daily Loss Breaker Tripped";
      UpdateHUD(openCount, acctOpen, todayPct, spreadPips, m3AtrPips, effMaxAtrPips, m15Er, biasTxt);
      return;
   }
   if(InpDailyProfitTargetPct > 0.0 && g_dayStartEquity > 0.0 && dailyPnl >= g_dayStartEquity * (InpDailyProfitTargetPct / 100.0))
   {
      g_lastStatus = "Daily Profit Target Locked";
      UpdateHUD(openCount, acctOpen, todayPct, spreadPips, m3AtrPips, effMaxAtrPips, m15Er, biasTxt);
      return;
   }

   if((g_cfg.m3MinAtr > 0.0 && m3AtrPips < g_cfg.m3MinAtr) ||
      (effMaxAtrPips > 0.0 && m3AtrPips > effMaxAtrPips))
   {
      g_cntAtrBlock++;
      g_lastStatus = StringFormat("SynthM3 ATR Gate (%.2fp vs cap %.1fp)", m3AtrPips, effMaxAtrPips);
      UpdateHUD(openCount, acctOpen, todayPct, spreadPips, m3AtrPips, effMaxAtrPips, m15Er, biasTxt);
      return;
   }

   double m15Ef  = iMA(Symbol(), PERIOD_M15, g_cfg.m15Fast, 0, MODE_EMA, PRICE_CLOSE, s15);
   double m15Es  = iMA(Symbol(), PERIOD_M15, g_cfg.m15Slow, 0, MODE_EMA, PRICE_CLOSE, s15);

   double m30C  = iClose(Symbol(), PERIOD_M30, s30);
   double m15C  = iClose(Symbol(), PERIOD_M15, s15);
   double m3O   = g_m3O[last3];
   double m3Cpr = g_m3C[last3 - 1];
   double m30SlopePips = (m30Ef - m30Efp) / g_pipSize;

   double o1 = Open[1], h1 = High[1], l1 = Low[1], c1 = Close[1];
   double rng1 = h1 - l1;
   if(rng1 <= 1e-12) return;
   double effMaxM1Range = g_cfg.m1MaxRangePips;
   if(effMaxM1Range > 0.0 && effMaxAtrPips > 0.0 && effMaxAtrPips * 2.0 > effMaxM1Range)
      effMaxM1Range = effMaxAtrPips * 2.0;
   if(effMaxM1Range > 0.0 && (rng1 / g_pipSize) > effMaxM1Range)
   {
      g_cntShockBlock++;
      g_lastStatus = "M1 Shock Range Guard";
      UpdateHUD(openCount, acctOpen, todayPct, spreadPips, m3AtrPips, effMaxAtrPips, m15Er, biasTxt);
      return;
   }
   if(g_cfg.m1MinBody > 0.0 && (MathAbs(c1 - o1) / rng1) < g_cfg.m1MinBody) return;
   double r1 = iRSI(Symbol(), PERIOD_M1, 9, PRICE_CLOSE, 1);
   double r2 = iRSI(Symbol(), PERIOD_M1, 9, PRICE_CLOSE, 2);

   bool m1Bull = (c1 > o1 && r1 >= r2 && (!g_cfg.m1MicroBreak || c1 > High[2]));
   bool m1Bear = (c1 < o1 && r1 <= r2 && (!g_cfg.m1MicroBreak || c1 < Low[2]));

   int sig = 0;
   string setupTag = "";

   // 1. CalmSnap (Macro-Aligned Elastic Value Snapback with Waterfall Stretch Cap)
   if(g_cfg.entryMode == MODE_CALMSNAP || g_cfg.entryMode == MODE_HYBRID ||
      g_cfg.entryMode == MODE_SNAP_RANGE || g_cfg.entryMode == MODE_ALLWEATHER)
   {
      if(m15Er <= g_cfg.m15MaxEr)
      {
         if(m30Ef > m30Es && m30SlopePips >= g_cfg.m30MinSlope &&
            m15Ef >= m15Es - g_cfg.m15TolAtr * m15Atr &&
            m3C < m15Ef - g_cfg.m3StretchAtr * m15Atr &&
            (g_cfg.m3MaxStretchAtr <= 0.0 || m3C >= m15Ef - g_cfg.m3MaxStretchAtr * m15Atr) &&
            m3Rsi <= g_cfg.m3RsiExtreme && m3C > m3O && m1Bull)
         { sig = 1; setupTag = "CalmSnap"; }
         else if(m30Ef < m30Es && m30SlopePips <= -g_cfg.m30MinSlope &&
                 m15Ef <= m15Es + g_cfg.m15TolAtr * m15Atr &&
                 m3C > m15Ef + g_cfg.m3StretchAtr * m15Atr &&
                 (g_cfg.m3MaxStretchAtr <= 0.0 || m3C <= m15Ef + g_cfg.m3MaxStretchAtr * m15Atr) &&
                 m3Rsi >= (100.0 - g_cfg.m3RsiExtreme) && m3C < m3O && m1Bear)
         { sig = -1; setupTag = "CalmSnap"; }
      }
   }

   // 2. ImpulseBO (Macro-Aligned Calm Donchian Breakout)
   if(sig == 0 && (g_cfg.entryMode == MODE_IMPULSEBO || g_cfg.entryMode == MODE_HYBRID || g_cfg.entryMode == MODE_ALLWEATHER))
   {
      if(m15Er >= g_cfg.m15MinEr && last3 > g_cfg.m3Donchian + 1)
      {
         int L = MathMax(5, g_cfg.m3Donchian);
         double maxH = -1e18, minL = 1e18;
         for(int k = 1; k <= L; k++)
         {
            if(g_m3H[last3 - k] > maxH) maxH = g_m3H[last3 - k];
            if(g_m3L[last3 - k] < minL) minL = g_m3L[last3 - k];
         }
         if(g_cfg.m3MaxBoxAtr <= 0.0 || (maxH - minL) <= g_cfg.m3MaxBoxAtr * m15Atr)
         {
            if(m30C > m30Ef && m30Ef > m30Es && m15C > m15Ef && m15Ef > m15Es &&
               m3Cpr <= maxH && m3C > maxH && (!g_cfg.evalEveryM1 || c1 > maxH) && m1Bull)
            { sig = 1; setupTag = "ImpulseBO"; }
            else if(m30C < m30Ef && m30Ef < m30Es && m15C < m15Ef && m15Ef < m15Es &&
                    m3Cpr >= minL && m3C < minL && (!g_cfg.evalEveryM1 || c1 < minL) && m1Bear)
            { sig = -1; setupTag = "ImpulseBO"; }
         }
      }
   }

   // 3. Trend-Guarded RangeRevert (Low-ER Quiet-Session Equilibrium Reversion)
   if(sig == 0 && (g_cfg.entryMode == MODE_SNAP_RANGE || g_cfg.entryMode == MODE_ALLWEATHER))
   {
      if(m15Er <= g_cfg.rangeMaxEr)
      {
         if((!g_cfg.rangeTrendGuard || (m30Ef >= m30Es - 0.25 * m15Atr && m30SlopePips >= -0.30)) &&
            m3C < m15Ef - g_cfg.rangeStretchAtr * m15Atr &&
            (g_cfg.m3MaxStretchAtr <= 0.0 || m3C >= m15Ef - g_cfg.m3MaxStretchAtr * m15Atr) &&
            m3Rsi <= g_cfg.m3RsiExtreme && m3C > m3O && m1Bull)
         { sig = 1; setupTag = "RangeRevert"; }
         else if((!g_cfg.rangeTrendGuard || (m30Ef <= m30Es + 0.25 * m15Atr && m30SlopePips <= 0.30)) &&
                 m3C > m15Ef + g_cfg.rangeStretchAtr * m15Atr &&
                 (g_cfg.m3MaxStretchAtr <= 0.0 || m3C <= m15Ef + g_cfg.m3MaxStretchAtr * m15Atr) &&
                 m3Rsi >= (100.0 - g_cfg.m3RsiExtreme) && m3C < m3O && m1Bear)
         { sig = -1; setupTag = "RangeRevert"; }
      }
   }

   // 4. Mode 5 (WickSnap) & Mode 6 (Wick+Range): 2-Bar Closed SynthM3 Wick & RSI Extremes
   if(sig == 0 && (g_cfg.entryMode == MODE_WICKSNAP || g_cfg.entryMode == MODE_WICK_RANGE) && last3 >= 2)
   {
      double m3LMin = (m3L < g_m3L[last3 - 1]) ? m3L : g_m3L[last3 - 1];
      double m3HMax = (m3H > g_m3H[last3 - 1]) ? m3H : g_m3H[last3 - 1];
      double m3RsiMin = (m3Rsi < m3RsiPrev) ? m3Rsi : m3RsiPrev;
      double m3RsiMax = (m3Rsi > m3RsiPrev) ? m3Rsi : m3RsiPrev;
      if(m15Er <= g_cfg.m15MaxEr)
      {
         if(m30Ef > m30Es && m30SlopePips >= g_cfg.m30MinSlope &&
            m15Ef >= m15Es - g_cfg.m15TolAtr * m15Atr &&
            m3LMin < m15Ef - g_cfg.m3StretchAtr * m15Atr &&
            (g_cfg.m3MaxStretchAtr <= 0.0 || m3C >= m15Ef - g_cfg.m3MaxStretchAtr * m15Atr) &&
            m3RsiMin <= g_cfg.m3RsiExtreme && m3C > m3O && m1Bull)
         { sig = 1; setupTag = "WickSnap"; }
         else if(m30Ef < m30Es && m30SlopePips <= -g_cfg.m30MinSlope &&
                 m15Ef <= m15Es + g_cfg.m15TolAtr * m15Atr &&
                 m3HMax > m15Ef + g_cfg.m3StretchAtr * m15Atr &&
                 (g_cfg.m3MaxStretchAtr <= 0.0 || m3C <= m15Ef + g_cfg.m3MaxStretchAtr * m15Atr) &&
                 m3RsiMax >= (100.0 - g_cfg.m3RsiExtreme) && m3C < m3O && m1Bear)
         { sig = -1; setupTag = "WickSnap"; }
      }
      if(sig == 0 && g_cfg.entryMode == MODE_WICK_RANGE && m15Er <= g_cfg.rangeMaxEr)
      {
         if((!g_cfg.rangeTrendGuard || (m30Ef >= m30Es - 0.25 * m15Atr && m30SlopePips >= -0.30)) &&
            m3LMin < m15Ef - g_cfg.rangeStretchAtr * m15Atr &&
            (g_cfg.m3MaxStretchAtr <= 0.0 || m3C >= m15Ef - g_cfg.m3MaxStretchAtr * m15Atr) &&
            m3RsiMin <= g_cfg.m3RsiExtreme && m3C > m3O && m1Bull)
         { sig = 1; setupTag = "RangeRevert"; }
         else if((!g_cfg.rangeTrendGuard || (m30Ef <= m30Es + 0.25 * m15Atr && m30SlopePips <= 0.30)) &&
                 m3HMax > m15Ef + g_cfg.rangeStretchAtr * m15Atr &&
                 (g_cfg.m3MaxStretchAtr <= 0.0 || m3C <= m15Ef + g_cfg.m3MaxStretchAtr * m15Atr) &&
                 m3RsiMax >= (100.0 - g_cfg.m3RsiExtreme) && m3C < m3O && m1Bear)
         { sig = -1; setupTag = "RangeRevert"; }
      }
   }

   // 5. Mode 7 (TrendPulse 24/5): CloseSnap + RangeRevert + Active-Trend SynthM3 EMA(slow) Pullback
   if(sig == 0 && g_cfg.entryMode == MODE_TREND_PULSE)
   {
      if(m15Er <= g_cfg.m15MaxEr)
      {
         if(m30Ef > m30Es && (g_cfg.m30MinSlope <= 0.0 || m30SlopePips >= g_cfg.m30MinSlope) &&
            m15Ef >= m15Es - g_cfg.m15TolAtr * m15Atr &&
            m3C < m15Ef - g_cfg.m3StretchAtr * m15Atr &&
            (g_cfg.m3MaxStretchAtr <= 0.0 || m3C >= m15Ef - g_cfg.m3MaxStretchAtr * m15Atr) &&
            m3Rsi <= g_cfg.m3RsiExtreme && m3C > m3O && m1Bull)
         { sig = 1; setupTag = "CalmSnap"; }
         else if(m30Ef < m30Es && (g_cfg.m30MinSlope <= 0.0 || m30SlopePips <= -g_cfg.m30MinSlope) &&
                 m15Ef <= m15Es + g_cfg.m15TolAtr * m15Atr &&
                 m3C > m15Ef + g_cfg.m3StretchAtr * m15Atr &&
                 (g_cfg.m3MaxStretchAtr <= 0.0 || m3C <= m15Ef + g_cfg.m3MaxStretchAtr * m15Atr) &&
                 m3Rsi >= (100.0 - g_cfg.m3RsiExtreme) && m3C < m3O && m1Bear)
         { sig = -1; setupTag = "CalmSnap"; }
      }
      if(sig == 0 && m15Er <= g_cfg.rangeMaxEr)
      {
         if((!g_cfg.rangeTrendGuard || (m30Ef >= m30Es - 0.25 * m15Atr && m30SlopePips >= -0.30)) &&
            m3C < m15Ef - g_cfg.rangeStretchAtr * m15Atr &&
            (g_cfg.m3MaxStretchAtr <= 0.0 || m3C >= m15Ef - g_cfg.m3MaxStretchAtr * m15Atr) &&
            m3Rsi <= g_cfg.m3RsiExtreme && m3C > m3O && m1Bull)
         { sig = 1; setupTag = "RangeRevert"; }
         else if((!g_cfg.rangeTrendGuard || (m30Ef <= m30Es + 0.25 * m15Atr && m30SlopePips <= 0.30)) &&
                 m3C > m15Ef + g_cfg.rangeStretchAtr * m15Atr &&
                 (g_cfg.m3MaxStretchAtr <= 0.0 || m3C <= m15Ef + g_cfg.m3MaxStretchAtr * m15Atr) &&
                 m3Rsi >= (100.0 - g_cfg.m3RsiExtreme) && m3C < m3O && m1Bear)
         { sig = -1; setupTag = "RangeRevert"; }
      }
      if(sig == 0 && m15Er >= 0.30 && m15Er <= 0.72)
      {
         if(m30C > m30Ef && m30Ef > m30Es && m15Ef > m15Es &&
            m3L <= m3Es && m3C > m15Es && m3Rsi <= 44.0 && m3C > m3O && m1Bull)
         { sig = 1; setupTag = "TrendPull"; }
         else if(m30C < m30Ef && m30Ef < m30Es && m15Ef < m15Es &&
                 m3H >= m3Es && m3C < m15Es && m3Rsi >= 56.0 && m3C < m3O && m1Bear)
         { sig = -1; setupTag = "TrendPull"; }
      }
   }

   bool usedReEntryPrivilege = inReEntryWindow &&
      ((allOpenRf && openCount >= baseMaxPos) || (g_lastEntryTime > 0 && (int)((m1BarOpen - g_lastEntryTime) / 60) < g_cfg.minSpacingBars));
   if(sig != 0 && usedReEntryPrivilege)
      setupTag = "ReEntry";

   // 6. Valid-Setup Continuation Re-Entry (only after profitable exit or while all open slots are risk-free)
   if(sig == 0 && inReEntryWindow && m15Atr > 0.0)
   {
      int allowDir = (openCount > 0) ? openDir : g_lastProfitDir;
      double zRe   = g_cfg.m3StretchAtr * 0.85;
      double zrRe  = g_cfg.rangeStretchAtr * 0.85;
      double rsiRe = g_cfg.m3RsiExtreme + 2.0;

      if(allowDir == 1 && m3C > m3O && m1Bull)
      {
         if(m30Ef > m30Es && m30SlopePips >= g_cfg.m30MinSlope &&
            m15Ef >= m15Es - g_cfg.m15TolAtr * m15Atr &&
            m15Er <= g_cfg.m15MaxEr &&
            m3L < m15Ef - zRe * m15Atr &&
            (g_cfg.m3MaxStretchAtr <= 0.0 || m3C >= m15Ef - g_cfg.m3MaxStretchAtr * m15Atr) &&
            m3Rsi <= rsiRe)
         { sig = 1; setupTag = "ReEntry"; }
         else if((g_cfg.entryMode == MODE_SNAP_RANGE || g_cfg.entryMode == MODE_ALLWEATHER ||
                  g_cfg.entryMode == MODE_WICK_RANGE || g_cfg.entryMode == MODE_TREND_PULSE) &&
                 m15Er <= g_cfg.rangeMaxEr &&
                 (!g_cfg.rangeTrendGuard || (m30Ef >= m30Es - 0.25 * m15Atr && m30SlopePips >= -0.30)) &&
                 m3L < m15Ef - zrRe * m15Atr &&
                 (g_cfg.m3MaxStretchAtr <= 0.0 || m3C >= m15Ef - g_cfg.m3MaxStretchAtr * m15Atr) &&
                 m3Rsi <= rsiRe)
         { sig = 1; setupTag = "ReEntry"; }
      }
      else if(allowDir == -1 && m3C < m3O && m1Bear)
      {
         if(m30Ef < m30Es && m30SlopePips <= -g_cfg.m30MinSlope &&
            m15Ef <= m15Es + g_cfg.m15TolAtr * m15Atr &&
            m15Er <= g_cfg.m15MaxEr &&
            m3H > m15Ef + zRe * m15Atr &&
            (g_cfg.m3MaxStretchAtr <= 0.0 || m3C <= m15Ef + g_cfg.m3MaxStretchAtr * m15Atr) &&
            m3Rsi >= (100.0 - rsiRe))
         { sig = -1; setupTag = "ReEntry"; }
         else if((g_cfg.entryMode == MODE_SNAP_RANGE || g_cfg.entryMode == MODE_ALLWEATHER ||
                  g_cfg.entryMode == MODE_WICK_RANGE || g_cfg.entryMode == MODE_TREND_PULSE) &&
                 m15Er <= g_cfg.rangeMaxEr &&
                 (!g_cfg.rangeTrendGuard || (m30Ef <= m30Es + 0.25 * m15Atr && m30SlopePips <= 0.30)) &&
                 m3H > m15Ef + zrRe * m15Atr &&
                 (g_cfg.m3MaxStretchAtr <= 0.0 || m3C <= m15Ef + g_cfg.m3MaxStretchAtr * m15Atr) &&
                 m3Rsi >= (100.0 - rsiRe))
         { sig = -1; setupTag = "ReEntry"; }
      }
   }

   if(sig == 0)
   {
      g_lastStatus = "Scanning 24/5 M1/SynthM3/M15/M30";
      UpdateHUD(openCount, acctOpen, todayPct, spreadPips, m3AtrPips, effMaxAtrPips, m15Er, biasTxt);
      return;
   }

   g_cntSignals++;
   double entryRef = (sig == 1) ? Ask : Bid;
   double effMinDistPips = (setupTag == "ReEntry") ? (g_cfg.minSlotDistPips * 0.70) : g_cfg.minSlotDistPips;
   bool tooClose = false;
   InspectOpenSlots(openCount, riskOpenCount, openDir, entryRef, effMinDistPips * g_pipSize, tooClose);
   allOpenRf = (openCount > 0 && riskOpenCount == 0);
   effMaxPos = (g_cfg.useReEntry && allOpenRf) ? MathMin(8, baseMaxPos + 1) : baseMaxPos;
   if(openCount >= effMaxPos || riskOpenCount >= baseMaxPos || (openCount > 0 && openDir != sig) || tooClose)
   {
      g_lastStatus = (openCount > 0 && openDir != sig) ? "Blocked Opposing Slot" : "Slot Spacing/Cap Guard";
      UpdateHUD(openCount, acctOpen, todayPct, spreadPips, m3AtrPips, effMaxAtrPips, m15Er, biasTxt);
      return;
   }

   if(openCount >= 1 && IsMinLotRiskOvershootMt4(g_cfg.slPips * g_pipSize))
   {
      g_lastStatus = "Min-Lot Risk Overshoot Cap (1 Slot)";
      UpdateHUD(openCount, acctOpen, todayPct, spreadPips, m3AtrPips, effMaxAtrPips, m15Er, biasTxt);
      return;
   }

   bool snappedTp = false;
   double effTpPips = CalcNearestTpPips(last3, sig, entryRef, (Ask - Bid), snappedTp);

   // Rule 3: Cost-to-TP Edge Guard -> reject trade if (spread + $7/lot comm) > 22% of effTpPips
   double commPips = CalcCommissionPips(Symbol(), g_pipSize);
   g_lastCommPips = commPips;
   if(InpMaxCostPctOfTP > 0.0 && effTpPips > 0.0 && (spreadPips + commPips) > effTpPips * (InpMaxCostPctOfTP / 100.0))
   {
      g_cntCostBlock++;
      g_lastStatus = StringFormat("Cost-to-TP Guard (%.2fp > %.0f%% of %.1fp)", spreadPips + commPips, InpMaxCostPctOfTP, effTpPips);
      UpdateHUD(openCount, acctOpen, todayPct, spreadPips, m3AtrPips, effMaxAtrPips, m15Er, biasTxt);
      return;
   }

   string comment = "ApexMTFv12_" + setupTag + (snappedTp ? "_NTP" : "");
   int ticket = -1;
   double usedLots = 0.0;
   if(ExecuteMt4Order(sig, g_cfg.slPips, effTpPips, comment, 0.0, ticket, usedLots))
   {
      g_lastEntryTime = m1BarOpen;
      g_lastExitTime  = m1BarOpen;
      if(snappedTp) g_cntNearestSnaps++;
      if(setupTag == "ReEntry") { g_reEntryChain++; g_cntReEntries++; }
      else { g_reEntryChain = 0; }
      openCount++;
      acctOpen++;
      g_lastStatus = StringFormat("Slot %d/%d %s %.2f (#%d %s TP %.1fp)", openCount, effMaxPos, (sig == 1 ? "BUY" : "SELL"), usedLots, ticket, setupTag, effTpPips);
   }
   UpdateHUD(openCount, acctOpen, todayPct, spreadPips, m3AtrPips, effMaxAtrPips, m15Er, biasTxt);
}
//+------------------------------------------------------------------+
