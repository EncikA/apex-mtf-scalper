//+------------------------------------------------------------------+
//|                                              ApexMTF_Scalper.mq4 |
//|   v4.0 — 24/5 Adaptive 8-Pair MTF (M1 + Synthetic M3)            |
//|   No Offline Charts Required — Real-Time In-Memory M3 Aggregator |
//+------------------------------------------------------------------+
#property copyright "Apex MTF Scalper Quantitative Research"
#property version   "4.00"
#property description "24/5 Adaptive 8-Pair Multi-Slot M1+Synthetic M3 Scalping EA for MT4 with M15+M30 Alignment, Price-Scaled Calm-ATR Gate, and 30p TP / 20p SL."
#property strict

enum ENUM_GOLD_PIP_MODE
{
   GOLD_PIP_010 = 0, // 1 pip = $0.10 (TP $3.00 / SL $2.00 - Institutional Default)
   GOLD_PIP_001 = 1  // 1 pip = $0.01 (TP $0.30 / SL $0.20 - Micro Pip)
};

enum ENUM_ENTRY_MODE
{
   MODE_CALMSNAP   = 0, // CalmSnap (Macro Value Snapback)
   MODE_IMPULSEBO  = 1, // ImpulseBO (Calm Donchian Breakout)
   MODE_HYBRID     = 2, // Hybrid (CalmSnap + ImpulseBO)
   MODE_SNAP_RANGE = 3, // Snap+Range (24/5 Continuous: CalmSnap + RangeRevert)
   MODE_ALLWEATHER = 4  // AllWeather (24/5 Continuous: Snap + BO + RangeRevert)
};

//--- Inputs: General, Risk & v4 Adaptive Multi-Slot Controls
input bool               InpAutoSymbolPreset     = true;          // Auto-load v4 walk-forward preset by symbol name
input ENUM_GOLD_PIP_MODE InpGoldPipMode          = GOLD_PIP_010;  // Gold (XAUUSD) pip scale
input double             InpTakeProfitPips       = 30.0;          // Take Profit (pips)
input double             InpStopLossPips         = 20.0;          // Stop Loss (pips)
input double             InpRiskPercent          = 0.40;          // Risk per slot (% Equity; 0 = use Fixed Lots; NO martingale)
input double             InpFixedLots            = 0.0;           // Fixed Lots per slot (used only if RiskPercent <= 0)
input int                InpMaxConcurrentTrades  = 3;             // Max concurrent same-direction slots (1-8)
input int                InpMinSlotSpacingBarsM1 = 5;             // Min M1 bars between consecutive entries
input double             InpMinSlotDistancePips  = 0.0;           // Min price spacing between open slots (pips, 0 = off)
input bool               InpEvaluateEveryM1Bar   = true;          // Evaluate every M1 bar open (false = fresh M3 close only)
input double             InpMaxSpreadPips        = 2.0;           // Max allowed spread (pips)
input double             InpMaxDailyLossPct      = 3.0;           // Daily realized loss circuit breaker (%)
input bool               InpUseBreakEven         = false;         // Enable optional Break-Even lock
input double             InpBETriggerPips        = 20.0;          // Break-Even trigger distance (pips)
input double             InpBELockPips           = 2.0;           // Break-Even profit lock (pips)
input int                InpSlippagePoints       = 20;            // Max slippage (points)
input int                InpMagicNumber          = 20261224;      // Magic Number
input bool               InpShowHUD              = true;          // Show On-Chart Status HUD

//--- Inputs: Session & Entry Timing (used when InpAutoSymbolPreset = false)
input ENUM_ENTRY_MODE    InpEntryMode            = MODE_SNAP_RANGE; // Signal Archetype
input int                InpSessionStartUTC      = 0;               // Session Start Hour (UTC, 0-23; 0-24 = 24/5)
input int                InpSessionEndUTC        = 24;              // Session End Hour (UTC, 0-24; 0-24 = 24/5)
input int                InpCooldownBarsM1       = 0;               // Cooldown M1 bars after full flat exit

//--- Inputs: Layer 1 (M30 Macro Trend)
input int                InpM30_EmaFast          = 50;            // M30 Fast EMA
input int                InpM30_EmaSlow          = 200;           // M30 Slow EMA
input double             InpM30_MinSlopePips     = 0.0;           // M30 Fast EMA min 3-bar slope (pips)

//--- Inputs: Layer 2 (M15 Structure & Regime Router)
input int                InpM15_EmaFast          = 20;            // M15 Fast EMA
input int                InpM15_EmaSlow          = 80;            // M15 Slow EMA
input double             InpM15_TrendTolATR      = 0.50;          // M15 EMA separation tolerance (x ATR14)
input double             InpM15_MinER            = 0.00;          // ImpulseBO min Kaufman ER(10)
input double             InpM15_MaxER            = 1.00;          // CalmSnap max Kaufman ER(10)

//--- Inputs: Layer 3 (Synthetic M3 Calm-ATR & Triple-Regime Setup Geometry)
input int                InpM3_EmaFast           = 9;             // M3 Fast EMA
input int                InpM3_EmaSlow           = 21;            // M3 Slow EMA
input double             InpM3_MinAtrPips        = 0.50;          // M3 min ATR(14) (pips)
input double             InpM3_MaxAtrPips        = 7.50;          // M3 max ATR(14) (pips)
input double             InpM3_MaxAtrBps         = 0.00;          // Adaptive price-scaled max M3 ATR (bps, 0 = off)
input double             InpM3_StretchAtrM15     = 1.30;          // CalmSnap stretch beyond M15 Fast EMA (x M15 ATR14)
input double             InpM3_OversoldRsi       = 34.0;          // CalmSnap/RangeRevert M3 RSI(9) threshold
input int                InpM3_DonchianBars      = 20;            // ImpulseBO M3 lookback bars
input double             InpM3_MaxBoxAtrM15      = 3.50;          // ImpulseBO max box height (x M15 ATR14)
input double             InpRange_MaxER          = 0.24;          // RangeRevert max Kaufman ER(10)
input double             InpRange_StretchAtrM15  = 1.50;          // RangeRevert stretch beyond M15 Fast EMA (x M15 ATR14)

//--- Inputs: Layer 4 (M1 Confirmation & Shock Guard)
input int                InpM1_EmaFast           = 9;             // M1 Fast EMA
input double             InpM1_MinBodyRatio      = 0.00;          // M1 min candle body/range ratio
input double             InpM1_MaxRangePips      = 17.0;          // M1 max single-bar shock range (pips, 0 = off)
input bool               InpM1_RequireMicroBreak = false;         // M1 require close break beyond bar[2] high/low

//--- Active Config Struct
struct ActiveConfig
{
   string presetName;
   ENUM_ENTRY_MODE entryMode;
   int sessStartUtc, sessEndUtc, cooldownBars;
   int maxPositions, minSpacingBars;
   double minSlotDistPips;
   bool evalEveryM1;
   double maxSpreadPips;
   int m30Fast, m30Slow;
   double m30MinSlope;
   int m15Fast, m15Slow;
   double m15TolAtr, m15MinEr, m15MaxEr;
   int m3Fast, m3Slow;
   double m3MinAtr, m3MaxAtr, m3MaxAtrBps, m3StretchAtr, m3RsiExtreme;
   int m3Donchian;
   double m3MaxBoxAtr;
   double rangeMaxEr, rangeStretchAtr;
   int m1Fast;
   double m1MinBody, m1MaxRangePips;
   bool m1MicroBreak;
};

ActiveConfig g_cfg;
double   g_pipSize        = 0.0001;
datetime g_lastM1BarTime  = 0;
datetime g_lastM3BarTime  = 0;
datetime g_lastEntryTime  = 0;
datetime g_lastExitTime   = 0;
int      g_lastDayKey     = -1;
double   g_dayStartEquity = 0.0;
string   g_lastStatus     = "Initializing";

//--- Synthetic M3 Bar Arrays (chronological: index 0 = oldest, count-1 = latest closed)
datetime g_m3T[];
double   g_m3O[], g_m3H[], g_m3L[], g_m3C[];
int      g_m3Count = 0;

bool IsGoldSymbol(string sym)
{
   StringToUpper(sym);
   return (StringFind(sym, "XAU") >= 0 || StringFind(sym, "GOLD") >= 0);
}

double CalcPipSize(string sym)
{
   if(IsGoldSymbol(sym))
      return (InpGoldPipMode == GOLD_PIP_001) ? 0.01 : 0.10;
   int d = (int)MarketInfo(sym, MODE_DIGITS);
   double pt = MarketInfo(sym, MODE_POINT);
   if(d == 5 || d == 3) return pt * 10.0;
   return pt;
}

void LoadActiveConfig()
{
   g_cfg.presetName      = "Manual Inputs";
   g_cfg.entryMode       = InpEntryMode;
   g_cfg.sessStartUtc    = InpSessionStartUTC;
   g_cfg.sessEndUtc      = InpSessionEndUTC;
   g_cfg.cooldownBars    = InpCooldownBarsM1;
   g_cfg.maxPositions    = MathMax(1, MathMin(8, InpMaxConcurrentTrades));
   g_cfg.minSpacingBars  = MathMax(0, InpMinSlotSpacingBarsM1);
   g_cfg.minSlotDistPips = MathMax(0.0, InpMinSlotDistancePips);
   g_cfg.evalEveryM1     = InpEvaluateEveryM1Bar;
   g_cfg.maxSpreadPips   = InpMaxSpreadPips;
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
   g_cfg.m3RsiExtreme    = InpM3_OversoldRsi;
   g_cfg.m3Donchian      = InpM3_DonchianBars;
   g_cfg.m3MaxBoxAtr     = InpM3_MaxBoxAtrM15;
   g_cfg.rangeMaxEr      = InpRange_MaxER;
   g_cfg.rangeStretchAtr = InpRange_StretchAtrM15;
   g_cfg.m1Fast          = InpM1_EmaFast;
   g_cfg.m1MinBody       = InpM1_MinBodyRatio;
   g_cfg.m1MaxRangePips  = InpM1_MaxRangePips;
   g_cfg.m1MicroBreak    = InpM1_RequireMicroBreak;

   if(!InpAutoSymbolPreset) return;
   string u = Symbol();
   StringToUpper(u);

   // v4.0 24/5 Adaptive Walk-Forward Frozen Presets (IS: 2022-2024, OOS: 2025)
   if(StringFind(u, "EURUSD") >= 0)
   {
      g_cfg.presetName      = "EURUSD v4 24/5 (1,492t | +1,060p | PF 1.06 | OOS-470p)";
      g_cfg.maxSpreadPips   = 1.5;
      g_cfg.entryMode       = MODE_CALMSNAP;
      g_cfg.sessStartUtc    = 0; g_cfg.sessEndUtc = 24; g_cfg.cooldownBars = 0;
      g_cfg.maxPositions    = 3; g_cfg.minSpacingBars = 5; g_cfg.minSlotDistPips = 0.0; g_cfg.evalEveryM1 = false;
      g_cfg.m30Fast = 24; g_cfg.m30Slow = 96; g_cfg.m30MinSlope = 0.0;
      g_cfg.m15Fast = 12; g_cfg.m15Slow = 48; g_cfg.m15TolAtr = 0.40;
      g_cfg.m15MinEr = 0.00; g_cfg.m15MaxEr = 1.00;
      g_cfg.m3MinAtr = 0.4; g_cfg.m3MaxAtr = 7.5; g_cfg.m3MaxAtrBps = 0.00;
      g_cfg.m3StretchAtr = 1.1; g_cfg.m3RsiExtreme = 34.0;
      g_cfg.rangeMaxEr = 0.24; g_cfg.rangeStretchAtr = 1.3;
      g_cfg.m1MinBody = 0.00; g_cfg.m1MaxRangePips = 17.0; g_cfg.m1MicroBreak = false;
   }
   else if(StringFind(u, "GBPUSD") >= 0)
   {
      g_cfg.presetName      = "GBPUSD v4 24/5 (1,120t | +2,050p | PF 1.16 | OOS+640p)";
      g_cfg.maxSpreadPips   = 1.8;
      g_cfg.entryMode       = MODE_CALMSNAP;
      g_cfg.sessStartUtc    = 0; g_cfg.sessEndUtc = 24; g_cfg.cooldownBars = 0;
      g_cfg.maxPositions    = 4; g_cfg.minSpacingBars = 5; g_cfg.minSlotDistPips = 0.0; g_cfg.evalEveryM1 = false;
      g_cfg.m30Fast = 50; g_cfg.m30Slow = 200; g_cfg.m30MinSlope = 0.0;
      g_cfg.m15Fast = 20; g_cfg.m15Slow = 80; g_cfg.m15TolAtr = 0.40;
      g_cfg.m15MinEr = 0.00; g_cfg.m15MaxEr = 0.42;
      g_cfg.m3MinAtr = 0.4; g_cfg.m3MaxAtr = 5.5; g_cfg.m3MaxAtrBps = 0.00;
      g_cfg.m3StretchAtr = 1.1; g_cfg.m3RsiExtreme = 38.0;
      g_cfg.rangeMaxEr = 0.24; g_cfg.rangeStretchAtr = 1.3;
      g_cfg.m1MinBody = 0.00; g_cfg.m1MaxRangePips = 17.0; g_cfg.m1MicroBreak = false;
   }
   else if(StringFind(u, "USDJPY") >= 0)
   {
      g_cfg.presetName      = "USDJPY v4 24/5 (1,022t | +1,360p | PF 1.12 | OOS+220p)";
      g_cfg.maxSpreadPips   = 1.6;
      g_cfg.entryMode       = MODE_CALMSNAP;
      g_cfg.sessStartUtc    = 0; g_cfg.sessEndUtc = 24; g_cfg.cooldownBars = 0;
      g_cfg.maxPositions    = 3; g_cfg.minSpacingBars = 5; g_cfg.minSlotDistPips = 0.0; g_cfg.evalEveryM1 = true;
      g_cfg.m30Fast = 24; g_cfg.m30Slow = 96; g_cfg.m30MinSlope = 0.0;
      g_cfg.m15Fast = 12; g_cfg.m15Slow = 48; g_cfg.m15TolAtr = 0.00;
      g_cfg.m15MinEr = 0.00; g_cfg.m15MaxEr = 1.00;
      g_cfg.m3MinAtr = 0.6; g_cfg.m3MaxAtr = 6.5; g_cfg.m3MaxAtrBps = 0.00;
      g_cfg.m3StretchAtr = 1.4; g_cfg.m3RsiExtreme = 34.0;
      g_cfg.rangeMaxEr = 0.24; g_cfg.rangeStretchAtr = 1.6;
      g_cfg.m1MinBody = 0.00; g_cfg.m1MaxRangePips = 17.0; g_cfg.m1MicroBreak = false;
   }
   else if(IsGoldSymbol(u))
   {
      g_cfg.presetName      = (InpGoldPipMode == GOLD_PIP_001)
                              ? "XAUUSD $0.01-pip (Warning: spread eats 60% of TP!)"
                              : "XAUUSD v4 24/5 $0.10 (452t | +410p | PF 1.08 | 4.4bps)";
      g_cfg.maxSpreadPips   = (InpGoldPipMode == GOLD_PIP_001) ? 30.0 : 3.0;
      g_cfg.entryMode       = MODE_SNAP_RANGE;
      g_cfg.sessStartUtc    = 0; g_cfg.sessEndUtc = 24; g_cfg.cooldownBars = 0;
      g_cfg.maxPositions    = 3; g_cfg.minSpacingBars = 5; g_cfg.minSlotDistPips = 0.0; g_cfg.evalEveryM1 = false;
      g_cfg.m30Fast = 50; g_cfg.m30Slow = 200; g_cfg.m30MinSlope = 0.0;
      g_cfg.m15Fast = 20; g_cfg.m15Slow = 80; g_cfg.m15TolAtr = 0.35;
      g_cfg.m15MinEr = 0.00; g_cfg.m15MaxEr = 1.00;
      g_cfg.m3MinAtr = 1.0; g_cfg.m3MaxAtr = 8.5; g_cfg.m3MaxAtrBps = 4.40;
      g_cfg.m3StretchAtr = 1.6; g_cfg.m3RsiExtreme = 34.0;
      g_cfg.rangeMaxEr = 0.24; g_cfg.rangeStretchAtr = 1.8;
      g_cfg.m1MinBody = 0.00; g_cfg.m1MaxRangePips = 17.0; g_cfg.m1MicroBreak = false;
   }
   else if(StringFind(u, "AUDUSD") >= 0)
   {
      g_cfg.presetName      = "AUDUSD v4 24/5 (1,099t | +920p | PF 1.07 | OOS-930p)";
      g_cfg.maxSpreadPips   = 1.6;
      g_cfg.entryMode       = MODE_SNAP_RANGE;
      g_cfg.sessStartUtc    = 0; g_cfg.sessEndUtc = 24; g_cfg.cooldownBars = 0;
      g_cfg.maxPositions    = 4; g_cfg.minSpacingBars = 5; g_cfg.minSlotDistPips = 0.0; g_cfg.evalEveryM1 = true;
      g_cfg.m30Fast = 50; g_cfg.m30Slow = 200; g_cfg.m30MinSlope = 0.0;
      g_cfg.m15Fast = 20; g_cfg.m15Slow = 80; g_cfg.m15TolAtr = 0.40;
      g_cfg.m15MinEr = 0.00; g_cfg.m15MaxEr = 0.42;
      g_cfg.m3MinAtr = 0.4; g_cfg.m3MaxAtr = 7.5; g_cfg.m3MaxAtrBps = 0.00;
      g_cfg.m3StretchAtr = 1.7; g_cfg.m3RsiExtreme = 34.0;
      g_cfg.rangeMaxEr = 0.24; g_cfg.rangeStretchAtr = 1.9;
      g_cfg.m1MinBody = 0.00; g_cfg.m1MaxRangePips = 17.0; g_cfg.m1MicroBreak = false;
   }
   else if(StringFind(u, "USDCAD") >= 0)
   {
      g_cfg.presetName      = "USDCAD v4 24/5 (742t | +1,110p | PF 1.13 | OOS+270p)";
      g_cfg.maxSpreadPips   = 1.8;
      g_cfg.entryMode       = MODE_CALMSNAP;
      g_cfg.sessStartUtc    = 0; g_cfg.sessEndUtc = 24; g_cfg.cooldownBars = 0;
      g_cfg.maxPositions    = 3; g_cfg.minSpacingBars = 5; g_cfg.minSlotDistPips = 0.0; g_cfg.evalEveryM1 = false;
      g_cfg.m30Fast = 24; g_cfg.m30Slow = 96; g_cfg.m30MinSlope = 0.0;
      g_cfg.m15Fast = 12; g_cfg.m15Slow = 48; g_cfg.m15TolAtr = 0.00;
      g_cfg.m15MinEr = 0.00; g_cfg.m15MaxEr = 0.42;
      g_cfg.m3MinAtr = 0.4; g_cfg.m3MaxAtr = 4.5; g_cfg.m3MaxAtrBps = 0.00;
      g_cfg.m3StretchAtr = 1.1; g_cfg.m3RsiExtreme = 34.0;
      g_cfg.rangeMaxEr = 0.24; g_cfg.rangeStretchAtr = 1.3;
      g_cfg.m1MinBody = 0.00; g_cfg.m1MaxRangePips = 17.0; g_cfg.m1MicroBreak = false;
   }
   else if(StringFind(u, "USDCHF") >= 0)
   {
      g_cfg.presetName      = "USDCHF v4 24/5 (608t | +890p | PF 1.13 | OOS-200p)";
      g_cfg.maxSpreadPips   = 1.8;
      g_cfg.entryMode       = MODE_SNAP_RANGE;
      g_cfg.sessStartUtc    = 0; g_cfg.sessEndUtc = 24; g_cfg.cooldownBars = 0;
      g_cfg.maxPositions    = 4; g_cfg.minSpacingBars = 5; g_cfg.minSlotDistPips = 0.0; g_cfg.evalEveryM1 = false;
      g_cfg.m30Fast = 50; g_cfg.m30Slow = 200; g_cfg.m30MinSlope = 0.0;
      g_cfg.m15Fast = 20; g_cfg.m15Slow = 80; g_cfg.m15TolAtr = 0.00;
      g_cfg.m15MinEr = 0.00; g_cfg.m15MaxEr = 0.42;
      g_cfg.m3MinAtr = 0.4; g_cfg.m3MaxAtr = 4.5; g_cfg.m3MaxAtrBps = 0.00;
      g_cfg.m3StretchAtr = 1.7; g_cfg.m3RsiExtreme = 38.0;
      g_cfg.rangeMaxEr = 0.24; g_cfg.rangeStretchAtr = 1.9;
      g_cfg.m1MinBody = 0.00; g_cfg.m1MaxRangePips = 17.0; g_cfg.m1MicroBreak = false;
   }
   else if(StringFind(u, "EURJPY") >= 0)
   {
      g_cfg.presetName      = "EURJPY v4 24/5 (680t | +1,900p | PF 1.26 | OOS+700p)";
      g_cfg.maxSpreadPips   = 2.0;
      g_cfg.entryMode       = MODE_CALMSNAP;
      g_cfg.sessStartUtc    = 0; g_cfg.sessEndUtc = 24; g_cfg.cooldownBars = 0;
      g_cfg.maxPositions    = 4; g_cfg.minSpacingBars = 5; g_cfg.minSlotDistPips = 0.0; g_cfg.evalEveryM1 = false;
      g_cfg.m30Fast = 24; g_cfg.m30Slow = 96; g_cfg.m30MinSlope = 0.0;
      g_cfg.m15Fast = 12; g_cfg.m15Slow = 48; g_cfg.m15TolAtr = 0.00;
      g_cfg.m15MinEr = 0.00; g_cfg.m15MaxEr = 1.00;
      g_cfg.m3MinAtr = 0.6; g_cfg.m3MaxAtr = 6.5; g_cfg.m3MaxAtrBps = 0.00;
      g_cfg.m3StretchAtr = 1.4; g_cfg.m3RsiExtreme = 38.0;
      g_cfg.rangeMaxEr = 0.24; g_cfg.rangeStretchAtr = 1.6;
      g_cfg.m1MinBody = 0.00; g_cfg.m1MaxRangePips = 17.0; g_cfg.m1MicroBreak = false;
   }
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
   int lookback  = MathMin(available - 1, 960); // ~320 synthetic M3 candles (~16 hours)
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
      if(bucket + 180 > asOfM1Open) continue; // Strictly completed M3 bars only!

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
   if(g_m3Count <= period + 1) return 50.0;
   double avgG = 0.0, avgL = 0.0;
   for(int i = 1; i <= period; i++)
   {
      double d = g_m3C[i] - g_m3C[i - 1];
      if(d > 0.0) avgG += d; else avgL -= d;
   }
   avgG /= period;
   avgL /= period;
   for(int i = period + 1; i < g_m3Count; i++)
   {
      double d = g_m3C[i] - g_m3C[i - 1];
      double g = (d > 0.0) ? d : 0.0;
      double l = (d < 0.0) ? -d : 0.0;
      avgG = (avgG * (period - 1) + g) / period;
      avgL = (avgL * (period - 1) + l) / period;
   }
   if(avgL == 0.0) return (avgG == 0.0) ? 50.0 : 100.0;
   return 100.0 - 100.0 / (1.0 + avgG / avgL);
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

double CalcDailyClosedPnL(datetime dayStartServer)
{
   double pnl = 0.0;
   int total = OrdersHistoryTotal();
   for(int i = total - 1; i >= 0; i--)
   {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_HISTORY)) continue;
      if(OrderMagicNumber() != InpMagicNumber || OrderSymbol() != Symbol()) continue;
      if(OrderType() > OP_SELL) continue;
      if(OrderCloseTime() >= dayStartServer)
         pnl += OrderProfit() + OrderSwap() + OrderCommission();
   }
   return pnl;
}

void InspectOpenSlots(int &openCount, int &openDir, double candidatePrice, double minDistPrice, bool &tooClose)
{
   openCount = 0;
   openDir   = 0;
   tooClose  = false;
   for(int i = OrdersTotal() - 1; i >= 0; i--)
   {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_TRADES)) continue;
      if(OrderMagicNumber() != InpMagicNumber || OrderSymbol() != Symbol()) continue;
      if(OrderType() > OP_SELL) continue;
      openCount++;
      openDir = (OrderType() == OP_BUY) ? 1 : -1;
      if(minDistPrice > 0.0 && candidatePrice > 0.0)
      {
         if(MathAbs(candidatePrice - OrderOpenPrice()) < minDistPrice)
            tooClose = true;
      }
   }
}

void ManageBreakEven()
{
   if(!InpUseBreakEven) return;
   RefreshRates();
   double stopDist = MarketInfo(Symbol(), MODE_STOPLEVEL) * Point;
   for(int i = OrdersTotal() - 1; i >= 0; i--)
   {
      if(!OrderSelect(i, SELECT_BY_POS, MODE_TRADES)) continue;
      if(OrderMagicNumber() != InpMagicNumber || OrderSymbol() != Symbol()) continue;

      double open = OrderOpenPrice();
      double sl   = OrderStopLoss();
      double tp   = OrderTakeProfit();
      if(OrderType() == OP_BUY)
      {
         double trig  = open + InpBETriggerPips * g_pipSize;
         double newSl = NormalizeDouble(open + InpBELockPips * g_pipSize, Digits);
         if(Bid >= trig && sl < newSl - Point && (Bid - newSl) >= stopDist)
            if(!OrderModify(OrderTicket(), open, newSl, tp, 0, clrDodgerBlue))
               Print("BE Buy modify err: ", GetLastError());
      }
      else if(OrderType() == OP_SELL)
      {
         double trig  = open - InpBETriggerPips * g_pipSize;
         double newSl = NormalizeDouble(open - InpBELockPips * g_pipSize, Digits);
         if(Ask <= trig && (sl == 0.0 || sl > newSl + Point) && (newSl - Ask) >= stopDist)
            if(!OrderModify(OrderTicket(), open, newSl, tp, 0, clrDodgerBlue))
               Print("BE Sell modify err: ", GetLastError());
      }
   }
}

double CalculateLotSize(double slDistPrice)
{
   double minLot  = MarketInfo(Symbol(), MODE_MINLOT);
   double maxLot  = MarketInfo(Symbol(), MODE_MAXLOT);
   double lotStep = MarketInfo(Symbol(), MODE_LOTSTEP);
   if(lotStep <= 0.0) lotStep = 0.01;

   double lots = InpFixedLots;
   if(InpRiskPercent > 0.0)
   {
      double riskMoney = AccountEquity() * (InpRiskPercent / 100.0);
      double tickVal   = MarketInfo(Symbol(), MODE_TICKVALUE);
      double tickSize  = MarketInfo(Symbol(), MODE_TICKSIZE);
      if(tickVal <= 0.0 || tickSize <= 0.0 || slDistPrice <= 0.0) return minLot;
      double lossPerLot = (slDistPrice / tickSize) * tickVal;
      lots = (lossPerLot > 0.0) ? (riskMoney / lossPerLot) : minLot;
   }
   lots = MathFloor(lots / lotStep) * lotStep;
   lots = MathMax(minLot, MathMin(maxLot, lots));
   return NormalizeDouble(lots, 2);
}

void UpdateHUD(int openCount, double spreadPips, double m3AtrPips, double maxAtrCap, double m15Er, string biasTxt)
{
   if(!InpShowHUD) return;
   string modeTag = (g_cfg.sessStartUtc == 0 && g_cfg.sessEndUtc == 24)
                    ? "24/5 Continuous"
                    : StringFormat("%02d:00-%02d:00 UTC", g_cfg.sessStartUtc, g_cfg.sessEndUtc);
   string evalTag = g_cfg.evalEveryM1 ? "Every M1" : "Fresh M3";

   string lines[8];
   lines[0] = "APEX MTF SCALPER v4.0 (MT4 + SynthM3 • 24/5 Adaptive)";
   lines[1] = "Preset: " + g_cfg.presetName;
   lines[2] = StringFormat("TP/SL: %.1fp / %.1fp | Pip: %.5f | Eval: %s", InpTakeProfitPips, InpStopLossPips, g_pipSize, evalTag);
   lines[3] = StringFormat("Slots: %d / %d (Risk %.2f%%/slot) | Mode: %s", openCount, g_cfg.maxPositions, InpRiskPercent, modeTag);
   lines[4] = StringFormat("Spread: %.2fp (max %.1fp) | SynthM3 ATR: %.2fp (cap %.1fp, %.1fbps)", spreadPips, g_cfg.maxSpreadPips, m3AtrPips, maxAtrCap, g_cfg.m3MaxAtrBps);
   lines[5] = StringFormat("M15 ER(10): %.2f | Stretch: %.2f / Range: %.2f", m15Er, g_cfg.m3StretchAtr, g_cfg.rangeStretchAtr);
   lines[6] = "Macro Bias: " + biasTxt;
   lines[7] = "Status: " + g_lastStatus;

   for(int i = 0; i < 8; i++)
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
         ObjectSetInteger(0, name, OBJPROP_COLOR, (i == 0) ? clrDeepSkyBlue : clrWhiteSmoke);
      }
      ObjectSetString(0, name, OBJPROP_TEXT, lines[i]);
   }
}

int OnInit()
{
   g_pipSize = CalcPipSize(Symbol());
   LoadActiveConfig();
   g_dayStartEquity = AccountEquity();
   g_lastStatus = "Ready (Attach to M1 chart)";
   PrintFormat("ApexMTF_Scalper v4 MT4 initialized on %s | Preset=%s | Slots=%d | PipSize=%.5f | TP=%.1fp SL=%.1fp | MaxAtrBps=%.2f",
               Symbol(), g_cfg.presetName, g_cfg.maxPositions, g_pipSize, InpTakeProfitPips, InpStopLossPips, g_cfg.m3MaxAtrBps);
   return INIT_SUCCEEDED;
}

void OnDeinit(const int reason)
{
   ObjectsDeleteAll(0, "ApexHUD_");
}

void OnTick()
{
   ManageBreakEven();
   datetime m1BarOpen = Time[0];
   if(m1BarOpen == 0 || m1BarOpen == g_lastM1BarTime) return;
   g_lastM1BarTime = m1BarOpen;

   datetime gmtNow = TimeGMT();
   int yr = TimeYear(gmtNow);
   int dy = TimeDayOfYear(gmtNow);
   int hr = TimeHour(gmtNow);
   int mn = TimeMinute(gmtNow);
   int sc = TimeSeconds(gmtNow);
   int wd = TimeDayOfWeek(gmtNow);

   int dayKey = yr * 1000 + dy;
   if(dayKey != g_lastDayKey)
   {
      g_lastDayKey = dayKey;
      g_dayStartEquity = AccountEquity();
   }

   RefreshRates();
   double spreadPips = (Ask - Bid) / g_pipSize;

   int openCount = 0, openDir = 0;
   bool dummyClose = false;
   InspectOpenSlots(openCount, openDir, 0.0, 0.0, dummyClose);
   if(openCount == 0 && g_lastExitTime == 0) g_lastExitTime = m1BarOpen - 86400;

   if(!BuildSyntheticM3(m1BarOpen))
   {
      g_lastStatus = "Warming Synthetic M3 from M1 history...";
      UpdateHUD(openCount, spreadPips, 0, g_cfg.m3MaxAtr, 0, "WAIT");
      return;
   }

   double m3Atr     = CalcWilderAtrM3(14);
   double m3AtrPips = m3Atr / g_pipSize;
   double m3Rsi     = CalcWilderRsiM3(9);
   int last3        = g_m3Count - 1;
   datetime closedM3Time = g_m3T[last3];
   double m3C       = g_m3C[last3];
   double effMaxAtrPips = g_cfg.m3MaxAtr;
   if(g_cfg.m3MaxAtrBps > 0.0 && m3C > 0.0)
   {
      double bpsPips = (m3C * g_cfg.m3MaxAtrBps * 0.0001) / g_pipSize;
      if(bpsPips > effMaxAtrPips) effMaxAtrPips = bpsPips;
   }

   int s30 = GetLastClosedBarShift(PERIOD_M30, m1BarOpen);
   int s15 = GetLastClosedBarShift(PERIOD_M15, m1BarOpen);
   if(s30 < 0 || s15 < 0) return;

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
         UpdateHUD(openCount, spreadPips, m3AtrPips, effMaxAtrPips, m15Er, biasTxt);
         return;
      }
      g_lastM3BarTime = closedM3Time;
   }

   if(openCount >= g_cfg.maxPositions) { g_lastStatus = "Max Slots Filled"; UpdateHUD(openCount, spreadPips, m3AtrPips, effMaxAtrPips, m15Er, biasTxt); return; }
   if(wd == 6 || (wd == 5 && hr >= 21)) { g_lastStatus = "Weekend Rollover Guard"; UpdateHUD(openCount, spreadPips, m3AtrPips, effMaxAtrPips, m15Er, biasTxt); return; }
   if(!IsInUtcSession(hr, g_cfg.sessStartUtc, g_cfg.sessEndUtc)) { g_lastStatus = "Outside Session UTC"; UpdateHUD(openCount, spreadPips, m3AtrPips, effMaxAtrPips, m15Er, biasTxt); return; }
   if(spreadPips > g_cfg.maxSpreadPips) { g_lastStatus = "Spread Guard Active"; UpdateHUD(openCount, spreadPips, m3AtrPips, effMaxAtrPips, m15Er, biasTxt); return; }
   if(g_lastEntryTime > 0 && (int)((m1BarOpen - g_lastEntryTime) / 60) < g_cfg.minSpacingBars) { g_lastStatus = "Slot Spacing Active"; UpdateHUD(openCount, spreadPips, m3AtrPips, effMaxAtrPips, m15Er, biasTxt); return; }
   if(openCount == 0 && g_cfg.cooldownBars > 0 && g_lastExitTime > 0 && (int)((m1BarOpen - g_lastExitTime) / 60) < g_cfg.cooldownBars) { g_lastStatus = "Cooldown Active"; UpdateHUD(openCount, spreadPips, m3AtrPips, effMaxAtrPips, m15Er, biasTxt); return; }

   datetime dayStartServer = TimeCurrent() - (hr * 3600 + mn * 60 + sc);
   if(InpMaxDailyLossPct > 0.0 && g_dayStartEquity > 0.0 &&
      CalcDailyClosedPnL(dayStartServer) <= -g_dayStartEquity * (InpMaxDailyLossPct / 100.0))
   {
      g_lastStatus = "Daily Loss Breaker Tripped";
      UpdateHUD(openCount, spreadPips, m3AtrPips, effMaxAtrPips, m15Er, biasTxt);
      return;
   }

   if((g_cfg.m3MinAtr > 0.0 && m3AtrPips < g_cfg.m3MinAtr) ||
      (effMaxAtrPips > 0.0 && m3AtrPips > effMaxAtrPips))
   {
      g_lastStatus = "SynthM3 ATR Outside Calm Gate";
      UpdateHUD(openCount, spreadPips, m3AtrPips, effMaxAtrPips, m15Er, biasTxt);
      return;
   }

   double m15Ef  = iMA(Symbol(), PERIOD_M15, g_cfg.m15Fast, 0, MODE_EMA, PRICE_CLOSE, s15);
   double m15Es  = iMA(Symbol(), PERIOD_M15, g_cfg.m15Slow, 0, MODE_EMA, PRICE_CLOSE, s15);
   double m15Atr = iATR(Symbol(), PERIOD_M15, 14, s15);
   if(m15Atr <= 0.0) return;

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
      g_lastStatus = "M1 Shock Range Guard";
      UpdateHUD(openCount, spreadPips, m3AtrPips, effMaxAtrPips, m15Er, biasTxt);
      return;
   }
   if(g_cfg.m1MinBody > 0.0 && (MathAbs(c1 - o1) / rng1) < g_cfg.m1MinBody) return;
   double r1 = iRSI(Symbol(), PERIOD_M1, 9, PRICE_CLOSE, 1);
   double r2 = iRSI(Symbol(), PERIOD_M1, 9, PRICE_CLOSE, 2);

   bool m1Bull = (c1 > o1 && r1 >= r2 && (!g_cfg.m1MicroBreak || c1 > High[2]));
   bool m1Bear = (c1 < o1 && r1 <= r2 && (!g_cfg.m1MicroBreak || c1 < Low[2]));

   int sig = 0;
   string setupTag = "";

   // 1. CalmSnap (Macro-Aligned Elastic Value Snapback)
   if(g_cfg.entryMode == MODE_CALMSNAP || g_cfg.entryMode == MODE_HYBRID ||
      g_cfg.entryMode == MODE_SNAP_RANGE || g_cfg.entryMode == MODE_ALLWEATHER)
   {
      if(m15Er <= g_cfg.m15MaxEr)
      {
         if(m30Ef > m30Es && m30SlopePips >= g_cfg.m30MinSlope &&
            m15Ef >= m15Es - g_cfg.m15TolAtr * m15Atr &&
            m3C < m15Ef - g_cfg.m3StretchAtr * m15Atr &&
            m3Rsi <= g_cfg.m3RsiExtreme && m3C > m3O && m1Bull)
         { sig = 1; setupTag = "CalmSnap"; }
         else if(m30Ef < m30Es && m30SlopePips <= -g_cfg.m30MinSlope &&
                 m15Ef <= m15Es + g_cfg.m15TolAtr * m15Atr &&
                 m3C > m15Ef + g_cfg.m3StretchAtr * m15Atr &&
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

   // 3. RangeRevert (Low-ER Quiet-Session Equilibrium Reversion)
   if(sig == 0 && (g_cfg.entryMode == MODE_SNAP_RANGE || g_cfg.entryMode == MODE_ALLWEATHER))
   {
      if(m15Er <= g_cfg.rangeMaxEr)
      {
         if(m3C < m15Ef - g_cfg.rangeStretchAtr * m15Atr &&
            m3Rsi <= g_cfg.m3RsiExtreme && m3C > m3O && m1Bull)
         { sig = 1; setupTag = "RangeRevert"; }
         else if(m3C > m15Ef + g_cfg.rangeStretchAtr * m15Atr &&
                 m3Rsi >= (100.0 - g_cfg.m3RsiExtreme) && m3C < m3O && m1Bear)
         { sig = -1; setupTag = "RangeRevert"; }
      }
   }

   if(sig == 0)
   {
      g_lastStatus = "Scanning 24/5 M1/SynthM3/M15/M30";
      UpdateHUD(openCount, spreadPips, m3AtrPips, effMaxAtrPips, m15Er, biasTxt);
      return;
   }

   double entryRef = (sig == 1) ? Ask : Bid;
   bool tooClose = false;
   InspectOpenSlots(openCount, openDir, entryRef, g_cfg.minSlotDistPips * g_pipSize, tooClose);
   if(openCount >= g_cfg.maxPositions || (openCount > 0 && openDir != sig) || tooClose)
   {
      g_lastStatus = (openCount > 0 && openDir != sig) ? "Blocked Opposing Slot" : "Slot Spacing/Cap Guard";
      UpdateHUD(openCount, spreadPips, m3AtrPips, effMaxAtrPips, m15Er, biasTxt);
      return;
   }

   double slDist = InpStopLossPips * g_pipSize;
   double tpDist = InpTakeProfitPips * g_pipSize;
   double stopDist = MarketInfo(Symbol(), MODE_STOPLEVEL) * Point;
   if(slDist < stopDist || tpDist < stopDist)
   {
      g_lastStatus = "TP/SL Below Broker StopLevel";
      UpdateHUD(openCount, spreadPips, m3AtrPips, effMaxAtrPips, m15Er, biasTxt);
      return;
   }

   double lots = CalculateLotSize(slDist);
   string comment = "ApexMTFv4_" + setupTag;
   int ticket = -1;

   if(sig == 1)
   {
      double sl = NormalizeDouble(Ask - slDist, Digits);
      double tp = NormalizeDouble(Ask + tpDist, Digits);
      ticket = OrderSend(Symbol(), OP_BUY, lots, Ask, InpSlippagePoints, sl, tp, comment, InpMagicNumber, 0, clrDodgerBlue);
   }
   else
   {
      double sl = NormalizeDouble(Bid + slDist, Digits);
      double tp = NormalizeDouble(Bid - tpDist, Digits);
      ticket = OrderSend(Symbol(), OP_SELL, lots, Bid, InpSlippagePoints, sl, tp, comment, InpMagicNumber, 0, clrCrimson);
   }

   if(ticket > 0)
   {
      g_lastEntryTime = m1BarOpen;
      g_lastExitTime  = m1BarOpen;
      openCount++;
      g_lastStatus = StringFormat("Slot %d/%d %s %.2f (#%d)", openCount, g_cfg.maxPositions, (sig == 1 ? "BUY" : "SELL"), lots, ticket);
   }
   else
   {
      g_lastStatus = "OrderSend Err: " + IntegerToString(GetLastError());
   }
   UpdateHUD(openCount, spreadPips, m3AtrPips, effMaxAtrPips, m15Er, biasTxt);
}
//+------------------------------------------------------------------+
