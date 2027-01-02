//+------------------------------------------------------------------+
//|                                              ApexMTF_Scalper.mq5 |
//|   v12.00 — $7/Lot ECN + True Daily Low-DD + Universal Broker EA  |
//|   14 Distinct TP/SL + Nearest-TP + Currency Cap + DD Throttle    |
//|   Walk-Forward 2022-2026 Net of $7/Lot (+11010p | MaxDD 13.61%)  |
//+------------------------------------------------------------------+
#property copyright "Apex MTF Scalper Quantitative Research"
#property version   "12.00"
#property description "v12.00 MT5 Institutional 24/5 Multi-Symbol M1+M3 Scalping EA ($7.00/Lot ECN Rules 1-4, True Daily Low-DD Currency Cap & 3/5/8% DD Throttle, Broker Auto-GMT/DST & Midnight Rollover Guard, Universal Symbol Prefix/Suffix & Multi-Asset Auto-Calibration, 14 Distinct IS-Optimal TP/SL, Nearest-TP Snap, 8 Built-In Risk Tiers incl. Tier 8 Prop-Safe 7.38% MaxDD, 57 Ready .set Files)."
#property strict

#include <Trade\Trade.mqh>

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

//--- Inputs: General, 8-Tier Risk, Per-Pair TP/SL, Nearest-TP & v12.00 Execution Controls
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
input double             InpMaxFloatingDdPct        = 0.0;                // Optional daily closed+floating equity guard % (0 = off, closes managed positions)
input double             InpDailyProfitTargetPct    = 0.0;                // Optional daily realized profit target lock (%, 0 = uncapped)
input int                InpMaxAccountOpenTrades    = 8;                  // Max concurrent open trades across ALL charts with this Magic
input int                InpMaxConcurrentTrades     = 2;                  // Max concurrent same-direction slots per symbol (1-8)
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
input int                InpSlippagePoints          = 20;                 // Max slippage deviation (points)
input ulong              InpMagicNumber             = 20261224;           // Magic Number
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

//--- Inputs: Layer 3 (M3 Calm-ATR & Setup Geometry)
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

//--- Inputs: Multi-Symbol Portfolio & Execution Diagnostics
input string             InpPresetTargetSymbol      = "UNIVERSAL";        // Target symbol ("UNIVERSAL" = works on any symbol/broker)
input bool               InpPortfolioAll14Pairs     = false;              // Trade ALL 14 pairs from this single M1 chart (MT5 Multi-Symbol Mode)
input bool               InpBrokerExecutionSelfTest = false;              // Open & immediately close 1 min-lot trade on start to verify broker execution

//--- Inputs: v12.00 $7/Lot ECN Commission Rules & Low-DD Controls
input double             InpCommissionPerLot        = 7.00;               // ECN round-turn commission per 1.00 std lot ($7.00 USD / 7.0 USC Cent)
input bool               InpCommissionAwareBE       = true;               // Rule 2: Lift BE & Trailing SL floors by +$7/lot commission pips
input double             InpMaxCostPctOfTP          = 22.0;               // Rule 3: Skip entry if (spread + comm) > X% of effTP (0 = off)
input bool               InpUseDdThrottle           = true;               // Drawdown-Adaptive Risk Throttle (3%->0.80x, 5%->0.60x, 8%->0.40x)
input int                InpMaxPerCurrencySlots     = 2;                  // Max simultaneous open slots sharing any base/quote currency (0 = off)

//--- Inputs: v12.00 Broker Time Sync, Auto-DST & Automatic Broker Settings
input ENUM_TIME_MODE     InpTimeMode                = TIME_AUTO_BROKER_GMT; // Broker Time Synchronization Mode
input int                InpBrokerGMTOffsetHours    = 2;                  // Broker Winter GMT Offset (hours: +2 EET, 0 UTC, +8 Asia/MY)
input bool               InpBrokerAutoDST           = true;               // Auto-add +1h during US/EET Summer DST (2nd Sun Mar -> 1st Sun Nov)
input bool               InpAvoidRolloverWindow     = true;               // Pause entries during broker midnight rollover swap window
input int                InpRolloverStartMinute     = 1435;               // Rollover pause start minute of broker day (1435 = 23:55)
input int                InpRolloverEndMinute       = 5;                  // Rollover pause end minute of broker day (5 = 00:05)
input bool               InpAutoAdaptBrokerSettings = true;               // Auto-adapt broker trade sessions, execution mode, stops, margin & Cent scale

//--- Inputs: v12.00 Universal Multi-Broker & Multi-Asset Symbol Controls
input bool               InpUniversalSymbolMode     = true;               // Auto-detect broker prefix/suffix & calibrate unlisted FX/Metals/Indices/Crypto
input string             InpBrokerSymbolPrefix      = "";                 // Explicit broker symbol prefix (leave blank for auto-detect)
input string             InpBrokerSymbolSuffix      = "";                 // Explicit broker symbol suffix (e.g. ".raw", "c", "m", ".pro")
input string             InpCustomSymbolsList       = "";                 // Optional comma-separated symbols (e.g. "XAUUSD,XAGUSD,US30,BTCUSD")

//--- Active Resolved Configuration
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
   double m3MinAtr, m3MaxAtr, m3MaxAtrBps;
   double m3StretchAtr, m3MaxStretchAtr, m3RsiExtreme;
   int m3Donchian;
   double m3MaxBoxAtr;
   double rangeMaxEr, rangeStretchAtr;
   bool rangeTrendGuard;
   int m1Fast;
   double m1MinBody, m1MaxRangePips;
   bool m1MicroBreak;
   bool isUnlistedFallback;
};

struct SymbolContext
{
   string sym;
   double pipSize;
   ActiveConfig cfg;
   int hM30Fast, hM30Slow;
   int hM15Fast, hM15Slow, hM15Atr;
   int hM3Atr, hM3Rsi, hM3Slow;
   int hM1Rsi;
   datetime lastM1BarTime;
   datetime lastM3BarTime;
   datetime lastEntryTime;
   datetime lastExitTime;
   datetime initServerTime;
   ulong lastProcessedDeal;
   datetime lastProfitExitTime;
   int lastProfitDir;
   int reEntryChain;
   bool testerSpreadChecked;
   bool permWarned;
   bool minLotWarned;
   // Diagnostics
   long cntBars;
   long cntSyncWait;
   long cntSpreadBlock;
   long cntCostBlock;
   long cntAtrBlock;
   long cntShockBlock;
   long cntSignals;
   long cntOrdersOk;
   long cntOrdersFail;
   long cntTrailMods;
   long cntReEntries;
   long cntNearestSnaps;
   uint lastRetcode;
   string lastRetDesc;
   string lastBias;
   double lastSpreadPips;
   double lastCommPips;
   double lastAtrPips;
   double lastMaxAtrCap;
   double lastEr;
};

SymbolContext g_ctx[];
int           g_ctxCount           = 0;
CTrade        g_trade;
double        g_baseCapital        = 0.0;
double        g_peakEquity         = 0.0;
int           g_lastDayKey         = -1;
double        g_dayStartEquity     = 0.0;
int           g_lastBrokerOffsetH  = 0;
int           g_lastBrokerMinOfDay = 0;
string        g_lastStatus         = "Initializing";
bool          g_selfTestDone       = false;
bool          g_timerActive        = false;

string g_canonSymbols[14] = {
   "EURUSD", "GBPUSD", "USDJPY", "XAUUSD", "AUDUSD", "USDCAD", "USDCHF",
   "NZDUSD", "EURJPY", "GBPJPY", "AUDJPY", "CADJPY", "EURGBP", "EURCHF"
};

//+------------------------------------------------------------------+
//| Helpers: Universal Symbol Classification, Commission & Time      |
//+------------------------------------------------------------------+
string NormalizeSymbolKey(const string raw)
{
   string u = raw;
   StringToUpper(u);
   string out = "";
   int len = StringLen(u);
   for(int i = 0; i < len; i++)
   {
      ushort ch = StringGetCharacter(u, i);
      if(ch == '/' || ch == '.' || ch == '-' || ch == '_' || ch == ' ' || ch == '#' || ch == '+')
         continue;
      out += ShortToString(ch);
   }
   return out;
}

bool IsGoldSymbol(const string sym)
{
   string u = NormalizeSymbolKey(sym);
   return (StringFind(u, "XAU") >= 0 || StringFind(u, "GOLD") >= 0);
}

bool IsSilverSymbol(const string sym)
{
   string u = NormalizeSymbolKey(sym);
   return (StringFind(u, "XAG") >= 0 || StringFind(u, "SILVER") >= 0);
}

bool IsCryptoSymbol(const string sym)
{
   string u = NormalizeSymbolKey(sym);
   return (StringFind(u, "BTC") >= 0 || StringFind(u, "ETH") >= 0 || StringFind(u, "SOL") >= 0 ||
           StringFind(u, "XRP") >= 0 || StringFind(u, "LTC") >= 0 || StringFind(u, "DOGE") >= 0 ||
           StringFind(u, "BNB") >= 0 || StringFind(u, "ADA") >= 0 || StringFind(u, "CRYPTO") >= 0);
}

bool IsIndexSymbol(const string sym)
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
   string acctCur = AccountInfoString(ACCOUNT_CURRENCY);
   StringToUpper(acctCur);
   return (StringFind(acctCur, "USC") >= 0 || StringFind(acctCur, "CENT") >= 0 ||
           StringFind(acctCur, "CNT") >= 0 || StringFind(acctCur, "EUC") >= 0 ||
           StringFind(acctCur, "GBC") >= 0);
}

void ExtractCurrencyPair(const string sym, string &baseCcy, string &quoteCcy)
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

double CalcPipSize(const string sym)
{
   if(IsGoldSymbol(sym))
      return (InpGoldPipMode == GOLD_PIP_001) ? 0.01 : 0.10;
   if(IsIndexSymbol(sym) || IsCryptoSymbol(sym))
   {
      double pt = SymbolInfoDouble(sym, SYMBOL_POINT);
      int dg    = (int)SymbolInfoInteger(sym, SYMBOL_DIGITS);
      if(pt <= 0.0) pt = 0.01;
      if(dg >= 2) return 1.0; // $1.00 = 1 index/crypto point pip
      return MathMax(pt, 0.10);
   }
   int digits = (int)SymbolInfoInteger(sym, SYMBOL_DIGITS);
   double pt  = SymbolInfoDouble(sym, SYMBOL_POINT);
   if(pt <= 0.0) pt = 0.00001;
   if(digits == 5 || digits == 3)
      return pt * 10.0;
   return pt;
}

double NormalizeToTick(const string sym, double price)
{
   double tickSize = SymbolInfoDouble(sym, SYMBOL_TRADE_TICK_SIZE);
   int digits      = (int)SymbolInfoInteger(sym, SYMBOL_DIGITS);
   if(tickSize > 0.0)
      return NormalizeDouble(MathRound(price / tickSize) * tickSize, digits);
   return NormalizeDouble(price, digits);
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
double CalcCommissionPerLotAcctCcy(const string sym)
{
   if(InpCommissionPerLot <= 0.0) return 0.0;
   double refContract = 100000.0;
   if(IsGoldSymbol(sym) || IsSilverSymbol(sym)) refContract = 100.0;
   else if(IsIndexSymbol(sym) || IsCryptoSymbol(sym)) refContract = 1.0;
   double contract = SymbolInfoDouble(sym, SYMBOL_TRADE_CONTRACT_SIZE);
   if(contract <= 0.0) contract = refContract;
   double scale = contract / refContract;
   if(scale <= 0.0) scale = 1.0;
   double centMult = (InpAutoAdaptBrokerSettings && IsCentAccount()) ? 100.0 : 1.0;
   return InpCommissionPerLot * scale * centMult;
}

double CalcCommissionPips(const string sym, double pipSize, double entryRef)
{
   if(InpCommissionPerLot <= 0.0 || pipSize <= 0.0 || entryRef <= 0.0) return 0.0;
   double commPerLot = CalcCommissionPerLotAcctCcy(sym);
   if(commPerLot <= 0.0) return 0.0;
   double pipValPerLot = 0.0;
   double calcProf = 0.0;
   if(OrderCalcProfit(ORDER_TYPE_BUY, sym, 1.0, entryRef, entryRef + pipSize, calcProf) && MathAbs(calcProf) > 1e-8)
      pipValPerLot = MathAbs(calcProf);
   else
   {
      double tickVal  = SymbolInfoDouble(sym, SYMBOL_TRADE_TICK_VALUE);
      double tickSize = SymbolInfoDouble(sym, SYMBOL_TRADE_TICK_SIZE);
      if(tickVal > 0.0 && tickSize > 0.0)
         pipValPerLot = (pipSize / tickSize) * tickVal;
   }
   if(pipValPerLot <= 1e-8) return 0.0;
   return MathMin(50.0, commPerLot / pipValPerLot);
}

//--- Drawdown-Adaptive Risk Throttle (3% -> 0.80x, 5% -> 0.60x, 8% -> 0.40x)
double GetDdThrottleScale()
{
   if(!InpUseDdThrottle || g_peakEquity <= 0.0) return 1.0;
   double eq = AccountInfoDouble(ACCOUNT_EQUITY);
   if(eq <= 0.0) eq = AccountInfoDouble(ACCOUNT_BALANCE);
   if(eq <= 0.0 || eq >= g_peakEquity) return 1.0;
   double curDd = ((g_peakEquity - eq) / g_peakEquity) * 100.0;
   if(curDd >= 8.0) return 0.40;
   if(curDd >= 5.0) return 0.60;
   if(curDd >= 3.0) return 0.80;
   return 1.0;
}

//--- Broker Time Sync: US/EET DST Detection, Auto-GMT Offset, Midnight Rollover & Trade Sessions
bool IsUsDstActive(const MqlDateTime &dt)
{
   if(dt.mon < 3 || dt.mon > 11) return false;
   if(dt.mon > 3 && dt.mon < 11) return true;
   int prevSun = dt.day - dt.day_of_week;
   if(dt.mon == 3) return (prevSun >= 8);  // 2nd Sunday of March
   return (prevSun < 1);                    // Before 1st Sunday of November
}

void GetEffectiveTradingTime(MqlDateTime &effOut, int &outOffsetHours, int &outBrokerMinOfDay)
{
   datetime srv = TimeTradeServer();
   if(srv <= 0) srv = TimeCurrent();
   MqlDateTime srvDt;
   TimeToStruct(srv, srvDt);
   outBrokerMinOfDay = srvDt.hour * 60 + srvDt.min;

   if(InpTimeMode == TIME_BROKER_SERVER_DIRECT)
   {
      effOut = srvDt;
      outOffsetHours = 0;
      return;
   }
   if(InpTimeMode == TIME_FORCE_UTC_GMT)
   {
      TimeGMT(effOut);
      outOffsetHours = 0;
      return;
   }

   // TIME_AUTO_BROKER_GMT: Auto-detect live offset from TimeTradeServer()-TimeGMT(); Tester uses InpBrokerGMTOffsetHours + Auto-DST
   bool isTester = (bool)MQLInfoInteger(MQL_TESTER);
   if(!isTester)
   {
      datetime gmtLive = TimeGMT();
      long diffSec = (long)srv - (long)gmtLive;
      if(srv > 0 && gmtLive > 0 && MathAbs(diffSec) <= 54000)
      {
         outOffsetHours = (int)MathRound((double)diffSec / 3600.0);
         TimeToStruct(srv - outOffsetHours * 3600, effOut);
         return;
      }
   }
   int dstAdd = (InpBrokerAutoDST && IsUsDstActive(srvDt)) ? 1 : 0;
   outOffsetHours = InpBrokerGMTOffsetHours + dstAdd;
   TimeToStruct(srv - outOffsetHours * 3600, effOut);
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

bool IsBrokerSessionOpen(const string sym, datetime srvNow)
{
   if(!InpAutoAdaptBrokerSettings || srvNow <= 0) return true;
   MqlDateTime dt;
   TimeToStruct(srvNow, dt);
   int secOfDay = dt.hour * 3600 + dt.min * 60 + dt.sec;
   datetime sFrom = 0, sTo = 0;
   bool hasAnySession = false;
   for(uint idx = 0; idx < 8; idx++)
   {
      if(!SymbolInfoSessionTrade(sym, (ENUM_DAY_OF_WEEK)dt.day_of_week, idx, sFrom, sTo))
         break;
      hasAnySession = true;
      int fSec = (int)(sFrom % 86400);
      int tSec = (int)(sTo % 86400);
      if(tSec == 0 && sTo > sFrom) tSec = 86400;
      if(secOfDay >= fSec && secOfDay < tSec)
         return true;
   }
   return !hasAnySession;
}

bool IsInUtcSession(int hour, int startH, int endH)
{
   if(startH == endH || (startH == 0 && endH == 24)) return true;
   if(startH < endH) return (hour >= startH && hour < endH);
   return (hour >= startH || hour < endH);
}

//+------------------------------------------------------------------+
//| Universal Multi-Broker Symbol Resolution                         |
//+------------------------------------------------------------------+
string ResolveBrokerSymbol(const string canonRaw)
{
   string canon = canonRaw;
   StringTrimLeft(canon);
   StringTrimRight(canon);
   if(StringLen(canon) == 0) return "";
   string canonKey = NormalizeSymbolKey(canon);

   // 0. Explicit user prefix/suffix override (InpBrokerSymbolPrefix / InpBrokerSymbolSuffix)
   if(StringLen(InpBrokerSymbolPrefix) > 0 || StringLen(InpBrokerSymbolSuffix) > 0)
   {
      string explicitCand = InpBrokerSymbolPrefix + canon + InpBrokerSymbolSuffix;
      if(SymbolSelect(explicitCand, true) && SymbolInfoInteger(explicitCand, SYMBOL_TRADE_MODE) != SYMBOL_TRADE_MODE_DISABLED)
         return explicitCand;
      if(canonKey == "XAUUSD")
      {
         string gExplicit = InpBrokerSymbolPrefix + "GOLD" + InpBrokerSymbolSuffix;
         if(SymbolSelect(gExplicit, true) && SymbolInfoInteger(gExplicit, SYMBOL_TRADE_MODE) != SYMBOL_TRADE_MODE_DISABLED)
            return gExplicit;
      }
   }

   string normChart = NormalizeSymbolKey(_Symbol);
   string upChart   = _Symbol;
   StringToUpper(upChart);
   bool isCentAcct = IsCentAccount();

   // 1. Direct match against chart symbol
   if(StringFind(normChart, canonKey) >= 0)
      return _Symbol;
   if(canonKey == "XAUUSD" && IsGoldSymbol(_Symbol))
      return _Symbol;

   // 2. Auto-extract broker prefix/suffix from chart symbol (GOLDc / EURUSD.raw / GBPUSDm / #US30)
   string anchors[19] = {
      "EURUSD", "GBPUSD", "USDJPY", "XAUUSD", "GOLD", "XAGUSD", "AUDUSD", "USDCAD", "USDCHF",
      "NZDUSD", "EURJPY", "GBPJPY", "AUDJPY", "CADJPY", "EURGBP", "EURCHF", "BTCUSD", "ETHUSD", "US30"
   };
   for(int i = 0; i < 19; i++)
   {
      int pos = StringFind(upChart, anchors[i]);
      if(pos >= 0)
      {
         string prefix = StringSubstr(_Symbol, 0, pos);
         string suffix = StringSubstr(_Symbol, pos + StringLen(anchors[i]));
         string cand   = prefix + canon + suffix;
         if(SymbolSelect(cand, true) && SymbolInfoInteger(cand, SYMBOL_TRADE_MODE) != SYMBOL_TRADE_MODE_DISABLED)
            return cand;
         if(canonKey == "XAUUSD")
         {
            string goldCand = prefix + "GOLD" + suffix;
            if(SymbolSelect(goldCand, true) && SymbolInfoInteger(goldCand, SYMBOL_TRADE_MODE) != SYMBOL_TRADE_MODE_DISABLED)
               return goldCand;
         }
      }
   }

   // 3. On USC/Cent accounts, prefer Cent-suffixed symbols (EURUSDc, EURUSDm, EURUSD.c) before standard 100k contract
   if(isCentAcct)
   {
      string centSuf[4] = {"c", "m", ".c", "_c"};
      for(int c = 0; c < 4; c++)
      {
         string cc = canon + centSuf[c];
         if(SymbolSelect(cc, true) && SymbolInfoInteger(cc, SYMBOL_TRADE_MODE) != SYMBOL_TRADE_MODE_DISABLED)
            return cc;
      }
   }

   // 4. Exact canonical name
   if(SymbolSelect(canon, true) && SymbolInfoInteger(canon, SYMBOL_TRADE_MODE) != SYMBOL_TRADE_MODE_DISABLED)
      return canon;

   // 5. Scan all broker symbols (prefer enabled symbol & shortest normalized match)
   int total = SymbolsTotal(false);
   string best = "";
   int bestScore = 99999;
   for(int k = 0; k < total; k++)
   {
      string name = SymbolName(k, false);
      string nkey = NormalizeSymbolKey(name);
      bool matched = (StringFind(nkey, canonKey) >= 0);
      if(!matched && canonKey == "XAUUSD" && StringFind(nkey, "GOLD") >= 0 && StringFind(nkey, "XAG") < 0)
         matched = true;
      if(matched)
      {
         long tm = SymbolInfoInteger(name, SYMBOL_TRADE_MODE);
         if(tm == SYMBOL_TRADE_MODE_DISABLED) continue;
         int score = StringLen(nkey) * 10;
         if(isCentAcct && (StringFind(name, "c") >= 0 || StringFind(name, "C") >= 0 || StringFind(name, "m") >= 0))
            score -= 25;
         if(score < bestScore)
         {
            bestScore = score;
            best = name;
         }
      }
   }
   if(StringLen(best) > 0 && SymbolSelect(best, true))
      return best;
   return "";
}

//+------------------------------------------------------------------+
//| Load Per-Symbol Preset (Auto + Universal + Session Preservation) |
//+------------------------------------------------------------------+
void LoadSymbolConfig(const string sym, ActiveConfig &cfg)
{
   cfg.presetName           = "Manual Inputs";
   cfg.entryMode            = InpEntryMode;
   cfg.tpPips               = MathMax(2.0, InpTakeProfitPips);
   cfg.slPips               = MathMax(2.0, InpStopLossPips);
   cfg.useNearestTp         = InpUseNearestTP;
   cfg.nearestTpLookbackM3  = MathMax(5, InpNearestTPLookbackM3);
   cfg.nearestTpBufferPips  = MathMax(0.0, InpNearestTPBufferPips);
   cfg.nearestTpMinRatio    = InpNearestTPMinRatio;
   cfg.riskPct              = InpRiskPercent;
   cfg.sessStartUtc         = InpSessionStartUTC;
   cfg.sessEndUtc           = InpSessionEndUTC;
   cfg.cooldownBars         = InpCooldownBarsM1;
   cfg.maxPositions         = MathMax(1, MathMin(8, InpMaxConcurrentTrades));
   cfg.minSpacingBars       = MathMax(0, InpMinSlotSpacingBarsM1);
   cfg.minSlotDistPips      = MathMax(0.0, InpMinSlotDistancePips);
   cfg.evalEveryM1          = InpEvaluateEveryM1Bar;
   cfg.useBreakEven         = InpUseBreakEven;
   cfg.beTriggerPips        = InpBETriggerPips;
   cfg.beLockPips           = InpBELockPips;
   cfg.useTrailing          = InpUseTrailingStop;
   cfg.trailStartPips       = InpTrailStartPips;
   cfg.trailDistPips        = InpTrailDistancePips;
   cfg.trailStepPips        = InpTrailStepPips;
   cfg.trailExtendTp        = InpTrailExtendTP;
   cfg.useReEntry           = InpUseValidSetupReEntry;
   cfg.reEntryWindowBars    = InpReEntryWindowBarsM1;
   cfg.defaultMaxSpreadPips = IsGoldSymbol(sym) ? ((InpGoldPipMode == GOLD_PIP_001) ? 65.0 : 6.5) : 4.5;
   cfg.maxSpreadPips        = cfg.defaultMaxSpreadPips;
   cfg.m30Fast              = InpM30_EmaFast;
   cfg.m30Slow              = InpM30_EmaSlow;
   cfg.m30MinSlope          = InpM30_MinSlopePips;
   cfg.m15Fast              = InpM15_EmaFast;
   cfg.m15Slow              = InpM15_EmaSlow;
   cfg.m15TolAtr            = InpM15_TrendTolATR;
   cfg.m15MinEr             = InpM15_MinER;
   cfg.m15MaxEr             = InpM15_MaxER;
   cfg.m3Fast               = InpM3_EmaFast;
   cfg.m3Slow               = InpM3_EmaSlow;
   cfg.m3MinAtr             = InpM3_MinAtrPips;
   cfg.m3MaxAtr             = InpM3_MaxAtrPips;
   cfg.m3MaxAtrBps          = InpM3_MaxAtrBps;
   cfg.m3StretchAtr         = InpM3_StretchAtrM15;
   cfg.m3MaxStretchAtr      = InpM3_MaxStretchAtrM15;
   cfg.m3RsiExtreme         = InpM3_OversoldRsi;
   cfg.m3Donchian           = InpM3_DonchianBars;
   cfg.m3MaxBoxAtr          = InpM3_MaxBoxAtrM15;
   cfg.rangeMaxEr           = InpRange_MaxER;
   cfg.rangeStretchAtr      = InpRange_StretchAtrM15;
   cfg.rangeTrendGuard      = InpRange_TrendGuard;
   cfg.m1Fast               = InpM1_EmaFast;
   cfg.m1MinBody            = InpM1_MinBodyRatio;
   cfg.m1MaxRangePips       = InpM1_MaxRangePips;
   cfg.m1MicroBreak         = InpM1_RequireMicroBreak;
   cfg.isUnlistedFallback   = false;

   string u = NormalizeSymbolKey(sym);
   bool autoPreset = InpAutoSymbolPreset || InpPortfolioAll14Pairs || (StringLen(InpCustomSymbolsList) > 0);
   if(!autoPreset && StringLen(InpPresetTargetSymbol) > 0)
   {
      string nt = NormalizeSymbolKey(InpPresetTargetSymbol);
      if(StringLen(nt) > 0 && nt != "UNIVERSAL" && StringFind(u, nt) < 0)
      {
         autoPreset = true;
         PrintFormat("[Apex v12.00] Universal cross-symbol guard: preset target '%s' != chart '%s' -> auto-calibrating %s.",
                     InpPresetTargetSymbol, sym, sym);
      }
   }

   bool matched = false;
   if(autoPreset)
   {
      // v12.00 24/5 Per-Pair Empirical TP/SL + Nearest-TP Snap + Step-Trail + Re-Entry 14-Pair Frozen Presets (Net of $7.00/lot ECN | 5Y: 14/14 +11010p PF 1.19 | MaxDD 13.61% | OOS25 +18.10% | OOS26 +9.85%)
      if(StringFind(u, "EURUSD") >= 0)
      {
         matched = true;
         cfg.presetName           = "EURUSD v12.00 $7/lot (TP35/SL21p NearTP(L20,r0.68) | 1289t +574p PF 1.05 | BE18.6/2.0 TR25.9/10.0)";
         if(InpUsePresetTpSl || InpPortfolioAll14Pairs) { cfg.tpPips = 35.0; cfg.slPips = 21.0; }
         if(InpUsePresetRisk || InpPortfolioAll14Pairs) cfg.riskPct = 0.50;
         cfg.useNearestTp = true; cfg.nearestTpLookbackM3 = 20; cfg.nearestTpBufferPips = 1.0; cfg.nearestTpMinRatio = 0.68;
         cfg.defaultMaxSpreadPips = 4.5;
         cfg.entryMode            = MODE_WICKSNAP;
         cfg.sessStartUtc         = 0; cfg.sessEndUtc = 24; cfg.cooldownBars = 0;
         cfg.maxPositions         = 2; cfg.minSpacingBars = 5; cfg.minSlotDistPips = 3.5; cfg.evalEveryM1 = true;
         cfg.useBreakEven         = true; cfg.beTriggerPips = 18.6; cfg.beLockPips = 2.0;
         cfg.useTrailing          = true; cfg.trailStartPips = 25.9; cfg.trailDistPips = 10.0; cfg.trailStepPips = 10.0; cfg.trailExtendTp = false;
         cfg.useReEntry           = true; cfg.reEntryWindowBars = 90;
         cfg.m30Fast = 24; cfg.m30Slow = 96; cfg.m30MinSlope = 0.00;
         cfg.m15Fast = 12; cfg.m15Slow = 48; cfg.m15TolAtr = 0.00;
         cfg.m15MinEr = 0.28; cfg.m15MaxEr = 0.42;
         cfg.m3MinAtr = 0.40; cfg.m3MaxAtr = 3.00; cfg.m3MaxAtrBps = 0.00;
         cfg.m3StretchAtr = 1.20; cfg.m3MaxStretchAtr = 3.20; cfg.m3RsiExtreme = 38.0;
         cfg.m3Donchian = 20; cfg.m3MaxBoxAtr = 3.50;
         cfg.rangeMaxEr = 0.24; cfg.rangeStretchAtr = 1.40; cfg.rangeTrendGuard = true;
         cfg.m1MinBody = 0.00; cfg.m1MaxRangePips = 14.0; cfg.m1MicroBreak = false;
      }
      else if(StringFind(u, "GBPUSD") >= 0)
      {
         matched = true;
         cfg.presetName           = "GBPUSD v12.00 $7/lot (TP27/SL21p NearTP(L20,r0.68) | 727t +971p PF 1.14 | NoBE TR20.0/8.1)";
         if(InpUsePresetTpSl || InpPortfolioAll14Pairs) { cfg.tpPips = 27.0; cfg.slPips = 21.0; }
         if(InpUsePresetRisk || InpPortfolioAll14Pairs) cfg.riskPct = 0.61;
         cfg.useNearestTp = true; cfg.nearestTpLookbackM3 = 20; cfg.nearestTpBufferPips = 1.0; cfg.nearestTpMinRatio = 0.68;
         cfg.defaultMaxSpreadPips = 4.5;
         cfg.entryMode            = MODE_CALMSNAP;
         cfg.sessStartUtc         = 0; cfg.sessEndUtc = 24; cfg.cooldownBars = 0;
         cfg.maxPositions         = 2; cfg.minSpacingBars = 4; cfg.minSlotDistPips = 3.0; cfg.evalEveryM1 = true;
         cfg.useBreakEven         = false; cfg.beTriggerPips = 18.0; cfg.beLockPips = 2.0;
         cfg.useTrailing          = true; cfg.trailStartPips = 20.0; cfg.trailDistPips = 8.1; cfg.trailStepPips = 10.0; cfg.trailExtendTp = false;
         cfg.useReEntry           = true; cfg.reEntryWindowBars = 90;
         cfg.m30Fast = 50; cfg.m30Slow = 200; cfg.m30MinSlope = 0.00;
         cfg.m15Fast = 20; cfg.m15Slow = 80; cfg.m15TolAtr = 0.25;
         cfg.m15MinEr = 0.28; cfg.m15MaxEr = 0.45;
         cfg.m3MinAtr = 0.30; cfg.m3MaxAtr = 4.80; cfg.m3MaxAtrBps = 0.00;
         cfg.m3StretchAtr = 1.40; cfg.m3MaxStretchAtr = 3.20; cfg.m3RsiExtreme = 34.0;
         cfg.m3Donchian = 20; cfg.m3MaxBoxAtr = 3.50;
         cfg.rangeMaxEr = 0.24; cfg.rangeStretchAtr = 1.60; cfg.rangeTrendGuard = true;
         cfg.m1MinBody = 0.00; cfg.m1MaxRangePips = 16.0; cfg.m1MicroBreak = false;
      }
      else if(StringFind(u, "USDJPY") >= 0)
      {
         matched = true;
         cfg.presetName           = "USDJPY v12.00 $7/lot (TP37/SL20p NearTP(L28,r0.74) | 347t +1231p PF 1.41 | OOS+233p | BE19.6/1.5 TR29.6/10.0)";
         if(InpUsePresetTpSl || InpPortfolioAll14Pairs) { cfg.tpPips = 37.0; cfg.slPips = 20.0; }
         if(InpUsePresetRisk || InpPortfolioAll14Pairs) cfg.riskPct = 0.68;
         cfg.useNearestTp = true; cfg.nearestTpLookbackM3 = 28; cfg.nearestTpBufferPips = 0.8; cfg.nearestTpMinRatio = 0.74;
         cfg.defaultMaxSpreadPips = 4.5;
         cfg.entryMode            = MODE_CALMSNAP;
         cfg.sessStartUtc         = 0; cfg.sessEndUtc = 24; cfg.cooldownBars = 0;
         cfg.maxPositions         = 3; cfg.minSpacingBars = 3; cfg.minSlotDistPips = 2.5; cfg.evalEveryM1 = true;
         cfg.useBreakEven         = true; cfg.beTriggerPips = 19.6; cfg.beLockPips = 1.5;
         cfg.useTrailing          = true; cfg.trailStartPips = 29.6; cfg.trailDistPips = 10.0; cfg.trailStepPips = 10.0; cfg.trailExtendTp = false;
         cfg.useReEntry           = true; cfg.reEntryWindowBars = 90;
         cfg.m30Fast = 12; cfg.m30Slow = 48; cfg.m30MinSlope = 0.00;
         cfg.m15Fast = 8; cfg.m15Slow = 32; cfg.m15TolAtr = 0.25;
         cfg.m15MinEr = 0.28; cfg.m15MaxEr = 0.45;
         cfg.m3MinAtr = 0.60; cfg.m3MaxAtr = 4.50; cfg.m3MaxAtrBps = 0.00;
         cfg.m3StretchAtr = 1.40; cfg.m3MaxStretchAtr = 3.20; cfg.m3RsiExtreme = 36.0;
         cfg.m3Donchian = 20; cfg.m3MaxBoxAtr = 3.50;
         cfg.rangeMaxEr = 0.24; cfg.rangeStretchAtr = 1.60; cfg.rangeTrendGuard = true;
         cfg.m1MinBody = 0.00; cfg.m1MaxRangePips = 16.0; cfg.m1MicroBreak = false;
      }
      else if(IsGoldSymbol(u))
      {
         matched = true;
         cfg.presetName           = (InpGoldPipMode == GOLD_PIP_001)
                                    ? "XAUUSD $0.01-pip (Warning: Rule 3 Cost Guard blocks >22% TP cost!)"
                                    : "XAUUSD v12.00 $7/lot (TP37/SL23p NearTP(L28,r0.74) | 598t +659p PF 1.10 | BE19.6/2.0 TR29.6/10.0)";
         if(InpUsePresetTpSl || InpPortfolioAll14Pairs) { cfg.tpPips = 37.0; cfg.slPips = 23.0; }
         if(InpUsePresetRisk || InpPortfolioAll14Pairs) cfg.riskPct = 0.49;
         cfg.useNearestTp = true; cfg.nearestTpLookbackM3 = 28; cfg.nearestTpBufferPips = 0.8; cfg.nearestTpMinRatio = 0.74;
         cfg.defaultMaxSpreadPips = (InpGoldPipMode == GOLD_PIP_001) ? 65.0 : 6.5;
         cfg.entryMode            = MODE_CALMSNAP;
         cfg.sessStartUtc         = 0; cfg.sessEndUtc = 24; cfg.cooldownBars = 0;
         cfg.maxPositions         = 3; cfg.minSpacingBars = 4; cfg.minSlotDistPips = 4.0; cfg.evalEveryM1 = true;
         cfg.useBreakEven         = true; cfg.beTriggerPips = 19.6; cfg.beLockPips = 2.0;
         cfg.useTrailing          = true; cfg.trailStartPips = 29.6; cfg.trailDistPips = 10.0; cfg.trailStepPips = 10.0; cfg.trailExtendTp = false;
         cfg.useReEntry           = true; cfg.reEntryWindowBars = 90;
         cfg.m30Fast = 50; cfg.m30Slow = 200; cfg.m30MinSlope = 0.00;
         cfg.m15Fast = 20; cfg.m15Slow = 80; cfg.m15TolAtr = 0.00;
         cfg.m15MinEr = 0.28; cfg.m15MaxEr = 0.42;
         cfg.m3MinAtr = 1.00; cfg.m3MaxAtr = 7.80; cfg.m3MaxAtrBps = 4.30;
         cfg.m3StretchAtr = 1.00; cfg.m3MaxStretchAtr = 3.20; cfg.m3RsiExtreme = 38.0;
         cfg.m3Donchian = 20; cfg.m3MaxBoxAtr = 3.50;
         cfg.rangeMaxEr = 0.24; cfg.rangeStretchAtr = 1.20; cfg.rangeTrendGuard = true;
         cfg.m1MinBody = 0.00; cfg.m1MaxRangePips = 18.0; cfg.m1MicroBreak = false;
      }
      else if(StringFind(u, "AUDUSD") >= 0)
      {
         matched = true;
         cfg.presetName           = "AUDUSD v12.00 $7/lot (TP30/SL21p NearTP(L28,r0.74) | 439t +618p PF 1.16 | OOS+81p | BE15.9/1.5 TR24.0/9.6)";
         if(InpUsePresetTpSl || InpPortfolioAll14Pairs) { cfg.tpPips = 30.0; cfg.slPips = 21.0; }
         if(InpUsePresetRisk || InpPortfolioAll14Pairs) cfg.riskPct = 0.50;
         cfg.useNearestTp = true; cfg.nearestTpLookbackM3 = 28; cfg.nearestTpBufferPips = 0.8; cfg.nearestTpMinRatio = 0.74;
         cfg.defaultMaxSpreadPips = 4.5;
         cfg.entryMode            = MODE_SNAP_RANGE;
         cfg.sessStartUtc         = 0; cfg.sessEndUtc = 24; cfg.cooldownBars = 0;
         cfg.maxPositions         = 2; cfg.minSpacingBars = 5; cfg.minSlotDistPips = 3.0; cfg.evalEveryM1 = true;
         cfg.useBreakEven         = true; cfg.beTriggerPips = 15.9; cfg.beLockPips = 1.5;
         cfg.useTrailing          = true; cfg.trailStartPips = 24.0; cfg.trailDistPips = 9.6; cfg.trailStepPips = 10.0; cfg.trailExtendTp = false;
         cfg.useReEntry           = true; cfg.reEntryWindowBars = 90;
         cfg.m30Fast = 50; cfg.m30Slow = 200; cfg.m30MinSlope = 0.00;
         cfg.m15Fast = 20; cfg.m15Slow = 80; cfg.m15TolAtr = 0.00;
         cfg.m15MinEr = 0.28; cfg.m15MaxEr = 0.42;
         cfg.m3MinAtr = 0.40; cfg.m3MaxAtr = 3.40; cfg.m3MaxAtrBps = 0.00;
         cfg.m3StretchAtr = 1.70; cfg.m3MaxStretchAtr = 3.20; cfg.m3RsiExtreme = 37.0;
         cfg.m3Donchian = 20; cfg.m3MaxBoxAtr = 3.50;
         cfg.rangeMaxEr = 0.22; cfg.rangeStretchAtr = 1.95; cfg.rangeTrendGuard = true;
         cfg.m1MinBody = 0.00; cfg.m1MaxRangePips = 14.0; cfg.m1MicroBreak = false;
      }
      else if(StringFind(u, "USDCAD") >= 0)
      {
         matched = true;
         cfg.presetName           = "USDCAD v12.00 $7/lot (TP38/SL24p NearTP(L20,r0.68) | 956t +2932p PF 1.27 | OOS+994p | NoBE TR28.1/10.0)";
         if(InpUsePresetTpSl || InpPortfolioAll14Pairs) { cfg.tpPips = 38.0; cfg.slPips = 24.0; }
         if(InpUsePresetRisk || InpPortfolioAll14Pairs) cfg.riskPct = 0.60;
         cfg.useNearestTp = true; cfg.nearestTpLookbackM3 = 20; cfg.nearestTpBufferPips = 1.0; cfg.nearestTpMinRatio = 0.68;
         cfg.defaultMaxSpreadPips = 4.5;
         cfg.entryMode            = MODE_WICK_RANGE;
         cfg.sessStartUtc         = 0; cfg.sessEndUtc = 24; cfg.cooldownBars = 0;
         cfg.maxPositions         = 4; cfg.minSpacingBars = 2; cfg.minSlotDistPips = 2.0; cfg.evalEveryM1 = true;
         cfg.useBreakEven         = false; cfg.beTriggerPips = 20.0; cfg.beLockPips = 2.0;
         cfg.useTrailing          = true; cfg.trailStartPips = 28.1; cfg.trailDistPips = 10.0; cfg.trailStepPips = 10.0; cfg.trailExtendTp = false;
         cfg.useReEntry           = true; cfg.reEntryWindowBars = 90;
         cfg.m30Fast = 12; cfg.m30Slow = 48; cfg.m30MinSlope = 0.00;
         cfg.m15Fast = 8; cfg.m15Slow = 32; cfg.m15TolAtr = 0.25;
         cfg.m15MinEr = 0.28; cfg.m15MaxEr = 0.44;
         cfg.m3MinAtr = 0.40; cfg.m3MaxAtr = 3.60; cfg.m3MaxAtrBps = 0.00;
         cfg.m3StretchAtr = 1.65; cfg.m3MaxStretchAtr = 3.20; cfg.m3RsiExtreme = 36.0;
         cfg.m3Donchian = 20; cfg.m3MaxBoxAtr = 3.50;
         cfg.rangeMaxEr = 0.26; cfg.rangeStretchAtr = 1.80; cfg.rangeTrendGuard = true;
         cfg.m1MinBody = 0.00; cfg.m1MaxRangePips = 16.0; cfg.m1MicroBreak = false;
      }
      else if(StringFind(u, "USDCHF") >= 0)
      {
         matched = true;
         cfg.presetName           = "USDCHF v12.00 $7/lot (TP28/SL16p NearTP(L40,r0.76) | 624t +433p PF 1.09 | BE14.8/1.5 TR23.0/9.0)";
         if(InpUsePresetTpSl || InpPortfolioAll14Pairs) { cfg.tpPips = 28.0; cfg.slPips = 16.0; }
         if(InpUsePresetRisk || InpPortfolioAll14Pairs) cfg.riskPct = 0.56;
         cfg.useNearestTp = true; cfg.nearestTpLookbackM3 = 40; cfg.nearestTpBufferPips = 0.8; cfg.nearestTpMinRatio = 0.76;
         cfg.defaultMaxSpreadPips = 4.5;
         cfg.entryMode            = MODE_CALMSNAP;
         cfg.sessStartUtc         = 0; cfg.sessEndUtc = 24; cfg.cooldownBars = 0;
         cfg.maxPositions         = 2; cfg.minSpacingBars = 4; cfg.minSlotDistPips = 3.0; cfg.evalEveryM1 = true;
         cfg.useBreakEven         = true; cfg.beTriggerPips = 14.8; cfg.beLockPips = 1.5;
         cfg.useTrailing          = true; cfg.trailStartPips = 23.0; cfg.trailDistPips = 9.0; cfg.trailStepPips = 10.0; cfg.trailExtendTp = false;
         cfg.useReEntry           = true; cfg.reEntryWindowBars = 90;
         cfg.m30Fast = 50; cfg.m30Slow = 200; cfg.m30MinSlope = 0.00;
         cfg.m15Fast = 20; cfg.m15Slow = 80; cfg.m15TolAtr = 0.00;
         cfg.m15MinEr = 0.28; cfg.m15MaxEr = 0.45;
         cfg.m3MinAtr = 0.30; cfg.m3MaxAtr = 5.00; cfg.m3MaxAtrBps = 0.00;
         cfg.m3StretchAtr = 1.60; cfg.m3MaxStretchAtr = 3.20; cfg.m3RsiExtreme = 33.0;
         cfg.m3Donchian = 20; cfg.m3MaxBoxAtr = 3.50;
         cfg.rangeMaxEr = 0.24; cfg.rangeStretchAtr = 1.80; cfg.rangeTrendGuard = true;
         cfg.m1MinBody = 0.00; cfg.m1MaxRangePips = 16.0; cfg.m1MicroBreak = false;
      }
      else if(StringFind(u, "NZDUSD") >= 0)
      {
         matched = true;
         cfg.presetName           = "NZDUSD v12.00 $7/lot (TP32/SL21p NearTP(L16,r0.78) | 338t +924p PF 1.34 | BE17.0/1.5 TR26.9/10.0)";
         if(InpUsePresetTpSl || InpPortfolioAll14Pairs) { cfg.tpPips = 32.0; cfg.slPips = 21.0; }
         if(InpUsePresetRisk || InpPortfolioAll14Pairs) cfg.riskPct = 0.70;
         cfg.useNearestTp = true; cfg.nearestTpLookbackM3 = 16; cfg.nearestTpBufferPips = 1.0; cfg.nearestTpMinRatio = 0.78;
         cfg.defaultMaxSpreadPips = 5.0;
         cfg.entryMode            = MODE_SNAP_RANGE;
         cfg.sessStartUtc         = 0; cfg.sessEndUtc = 24; cfg.cooldownBars = 0;
         cfg.maxPositions         = 2; cfg.minSpacingBars = 5; cfg.minSlotDistPips = 3.0; cfg.evalEveryM1 = true;
         cfg.useBreakEven         = true; cfg.beTriggerPips = 17.0; cfg.beLockPips = 1.5;
         cfg.useTrailing          = true; cfg.trailStartPips = 26.9; cfg.trailDistPips = 10.0; cfg.trailStepPips = 10.0; cfg.trailExtendTp = false;
         cfg.useReEntry           = true; cfg.reEntryWindowBars = 90;
         cfg.m30Fast = 50; cfg.m30Slow = 200; cfg.m30MinSlope = 0.00;
         cfg.m15Fast = 20; cfg.m15Slow = 80; cfg.m15TolAtr = 0.00;
         cfg.m15MinEr = 0.28; cfg.m15MaxEr = 0.42;
         cfg.m3MinAtr = 0.30; cfg.m3MaxAtr = 3.20; cfg.m3MaxAtrBps = 0.00;
         cfg.m3StretchAtr = 1.75; cfg.m3MaxStretchAtr = 3.20; cfg.m3RsiExtreme = 36.0;
         cfg.m3Donchian = 20; cfg.m3MaxBoxAtr = 3.50;
         cfg.rangeMaxEr = 0.22; cfg.rangeStretchAtr = 2.00; cfg.rangeTrendGuard = true;
         cfg.m1MinBody = 0.00; cfg.m1MaxRangePips = 12.0; cfg.m1MicroBreak = false;
      }
      else if(StringFind(u, "EURJPY") >= 0)
      {
         matched = true;
         cfg.presetName           = "EURJPY v12.00 $7/lot (TP37/SL26p NearTP(L40,r0.76) | 848t +2286p PF 1.22 | OOS+344p | NoBE TR30.3/10.0)";
         if(InpUsePresetTpSl || InpPortfolioAll14Pairs) { cfg.tpPips = 37.0; cfg.slPips = 26.0; }
         if(InpUsePresetRisk || InpPortfolioAll14Pairs) cfg.riskPct = 0.68;
         cfg.useNearestTp = true; cfg.nearestTpLookbackM3 = 40; cfg.nearestTpBufferPips = 0.8; cfg.nearestTpMinRatio = 0.76;
         cfg.defaultMaxSpreadPips = 5.0;
         cfg.entryMode            = MODE_CALMSNAP;
         cfg.sessStartUtc         = 0; cfg.sessEndUtc = 24; cfg.cooldownBars = 0;
         cfg.maxPositions         = 3; cfg.minSpacingBars = 3; cfg.minSlotDistPips = 2.5; cfg.evalEveryM1 = true;
         cfg.useBreakEven         = false; cfg.beTriggerPips = 20.0; cfg.beLockPips = 2.0;
         cfg.useTrailing          = true; cfg.trailStartPips = 30.3; cfg.trailDistPips = 10.0; cfg.trailStepPips = 10.0; cfg.trailExtendTp = false;
         cfg.useReEntry           = true; cfg.reEntryWindowBars = 90;
         cfg.m30Fast = 24; cfg.m30Slow = 96; cfg.m30MinSlope = 0.00;
         cfg.m15Fast = 12; cfg.m15Slow = 48; cfg.m15TolAtr = 0.25;
         cfg.m15MinEr = 0.28; cfg.m15MaxEr = 1.00;
         cfg.m3MinAtr = 0.60; cfg.m3MaxAtr = 7.00; cfg.m3MaxAtrBps = 4.80;
         cfg.m3StretchAtr = 1.65; cfg.m3MaxStretchAtr = 3.20; cfg.m3RsiExtreme = 36.0;
         cfg.m3Donchian = 20; cfg.m3MaxBoxAtr = 3.50;
         cfg.rangeMaxEr = 0.26; cfg.rangeStretchAtr = 1.80; cfg.rangeTrendGuard = true;
         cfg.m1MinBody = 0.00; cfg.m1MaxRangePips = 16.0; cfg.m1MicroBreak = false;
      }
      else if(StringFind(u, "GBPJPY") >= 0)
      {
         matched = true;
         cfg.presetName           = "GBPJPY v12.00 $7/lot (TP42/SL27p NearTP(L16,r0.78) | 1244t +3175p PF 1.24 | OOS+528p | BE22.3/2.0 TR35.3/10.0)";
         if(InpUsePresetTpSl || InpPortfolioAll14Pairs) { cfg.tpPips = 42.0; cfg.slPips = 27.0; }
         if(InpUsePresetRisk || InpPortfolioAll14Pairs) cfg.riskPct = 0.66;
         cfg.useNearestTp = true; cfg.nearestTpLookbackM3 = 16; cfg.nearestTpBufferPips = 1.0; cfg.nearestTpMinRatio = 0.78;
         cfg.defaultMaxSpreadPips = 5.0;
         cfg.entryMode            = MODE_SNAP_RANGE;
         cfg.sessStartUtc         = 0; cfg.sessEndUtc = 24; cfg.cooldownBars = 0;
         cfg.maxPositions         = 4; cfg.minSpacingBars = 2; cfg.minSlotDistPips = 2.0; cfg.evalEveryM1 = true;
         cfg.useBreakEven         = true; cfg.beTriggerPips = 22.3; cfg.beLockPips = 2.0;
         cfg.useTrailing          = true; cfg.trailStartPips = 35.3; cfg.trailDistPips = 10.0; cfg.trailStepPips = 10.0; cfg.trailExtendTp = false;
         cfg.useReEntry           = true; cfg.reEntryWindowBars = 90;
         cfg.m30Fast = 24; cfg.m30Slow = 96; cfg.m30MinSlope = 0.00;
         cfg.m15Fast = 12; cfg.m15Slow = 48; cfg.m15TolAtr = 0.00;
         cfg.m15MinEr = 0.28; cfg.m15MaxEr = 0.58;
         cfg.m3MinAtr = 0.80; cfg.m3MaxAtr = 8.00; cfg.m3MaxAtrBps = 0.00;
         cfg.m3StretchAtr = 1.35; cfg.m3MaxStretchAtr = 3.20; cfg.m3RsiExtreme = 36.0;
         cfg.m3Donchian = 20; cfg.m3MaxBoxAtr = 3.50;
         cfg.rangeMaxEr = 0.26; cfg.rangeStretchAtr = 1.50; cfg.rangeTrendGuard = true;
         cfg.m1MinBody = 0.00; cfg.m1MaxRangePips = 16.0; cfg.m1MicroBreak = false;
      }
      else if(StringFind(u, "AUDJPY") >= 0)
      {
         matched = true;
         cfg.presetName           = "AUDJPY v12.00 $7/lot (TP31/SL24p NearTP(L28,r0.74) | 750t +1881p PF 1.24 | OOS+635p | NoBE TR24.8/9.9)";
         if(InpUsePresetTpSl || InpPortfolioAll14Pairs) { cfg.tpPips = 31.0; cfg.slPips = 24.0; }
         if(InpUsePresetRisk || InpPortfolioAll14Pairs) cfg.riskPct = 0.62;
         cfg.useNearestTp = true; cfg.nearestTpLookbackM3 = 28; cfg.nearestTpBufferPips = 0.8; cfg.nearestTpMinRatio = 0.74;
         cfg.defaultMaxSpreadPips = 5.0;
         cfg.entryMode            = MODE_CALMSNAP;
         cfg.sessStartUtc         = 0; cfg.sessEndUtc = 24; cfg.cooldownBars = 0;
         cfg.maxPositions         = 3; cfg.minSpacingBars = 3; cfg.minSlotDistPips = 2.5; cfg.evalEveryM1 = true;
         cfg.useBreakEven         = false; cfg.beTriggerPips = 20.0; cfg.beLockPips = 2.0;
         cfg.useTrailing          = true; cfg.trailStartPips = 24.8; cfg.trailDistPips = 9.9; cfg.trailStepPips = 10.0; cfg.trailExtendTp = false;
         cfg.useReEntry           = true; cfg.reEntryWindowBars = 90;
         cfg.m30Fast = 12; cfg.m30Slow = 48; cfg.m30MinSlope = 0.00;
         cfg.m15Fast = 8; cfg.m15Slow = 32; cfg.m15TolAtr = 0.25;
         cfg.m15MinEr = 0.28; cfg.m15MaxEr = 0.45;
         cfg.m3MinAtr = 0.60; cfg.m3MaxAtr = 5.50; cfg.m3MaxAtrBps = 0.00;
         cfg.m3StretchAtr = 1.35; cfg.m3MaxStretchAtr = 3.20; cfg.m3RsiExtreme = 36.0;
         cfg.m3Donchian = 20; cfg.m3MaxBoxAtr = 3.50;
         cfg.rangeMaxEr = 0.26; cfg.rangeStretchAtr = 1.50; cfg.rangeTrendGuard = true;
         cfg.m1MinBody = 0.00; cfg.m1MaxRangePips = 16.0; cfg.m1MicroBreak = false;
      }
      else if(StringFind(u, "CADJPY") >= 0)
      {
         matched = true;
         cfg.presetName           = "CADJPY v12.00 $7/lot (TP32/SL24p NearTP(L20,r0.68) | 568t +437p PF 1.07 | NoBE TR23.7/9.6)";
         if(InpUsePresetTpSl || InpPortfolioAll14Pairs) { cfg.tpPips = 32.0; cfg.slPips = 24.0; }
         if(InpUsePresetRisk || InpPortfolioAll14Pairs) cfg.riskPct = 0.49;
         cfg.useNearestTp = true; cfg.nearestTpLookbackM3 = 20; cfg.nearestTpBufferPips = 1.0; cfg.nearestTpMinRatio = 0.68;
         cfg.defaultMaxSpreadPips = 5.0;
         cfg.entryMode            = MODE_SNAP_RANGE;
         cfg.sessStartUtc         = 0; cfg.sessEndUtc = 24; cfg.cooldownBars = 0;
         cfg.maxPositions         = 2; cfg.minSpacingBars = 4; cfg.minSlotDistPips = 3.0; cfg.evalEveryM1 = true;
         cfg.useBreakEven         = false; cfg.beTriggerPips = 20.0; cfg.beLockPips = 2.0;
         cfg.useTrailing          = true; cfg.trailStartPips = 23.7; cfg.trailDistPips = 9.6; cfg.trailStepPips = 10.0; cfg.trailExtendTp = false;
         cfg.useReEntry           = true; cfg.reEntryWindowBars = 90;
         cfg.m30Fast = 24; cfg.m30Slow = 96; cfg.m30MinSlope = 0.00;
         cfg.m15Fast = 12; cfg.m15Slow = 48; cfg.m15TolAtr = 0.00;
         cfg.m15MinEr = 0.28; cfg.m15MaxEr = 0.70;
         cfg.m3MinAtr = 0.60; cfg.m3MaxAtr = 5.50; cfg.m3MaxAtrBps = 0.00;
         cfg.m3StretchAtr = 1.70; cfg.m3MaxStretchAtr = 3.20; cfg.m3RsiExtreme = 38.0;
         cfg.m3Donchian = 20; cfg.m3MaxBoxAtr = 3.50;
         cfg.rangeMaxEr = 0.24; cfg.rangeStretchAtr = 1.90; cfg.rangeTrendGuard = true;
         cfg.m1MinBody = 0.00; cfg.m1MaxRangePips = 16.0; cfg.m1MicroBreak = false;
      }
      else if(StringFind(u, "EURGBP") >= 0)
      {
         matched = true;
         cfg.presetName           = "EURGBP v12.00 $7/lot (TP20/SL15p NearTP(L28,r0.74) | 621t +274p PF 1.06 | NoBE TR16.0/6.4)";
         if(InpUsePresetTpSl || InpPortfolioAll14Pairs) { cfg.tpPips = 20.0; cfg.slPips = 15.0; }
         if(InpUsePresetRisk || InpPortfolioAll14Pairs) cfg.riskPct = 0.57;
         cfg.useNearestTp = true; cfg.nearestTpLookbackM3 = 28; cfg.nearestTpBufferPips = 0.8; cfg.nearestTpMinRatio = 0.74;
         cfg.defaultMaxSpreadPips = 5.0;
         cfg.entryMode            = MODE_WICKSNAP;
         cfg.sessStartUtc         = 0; cfg.sessEndUtc = 24; cfg.cooldownBars = 0;
         cfg.maxPositions         = 2; cfg.minSpacingBars = 4; cfg.minSlotDistPips = 2.5; cfg.evalEveryM1 = true;
         cfg.useBreakEven         = false; cfg.beTriggerPips = 16.0; cfg.beLockPips = 1.5;
         cfg.useTrailing          = true; cfg.trailStartPips = 16.0; cfg.trailDistPips = 6.4; cfg.trailStepPips = 5.6; cfg.trailExtendTp = false;
         cfg.useReEntry           = true; cfg.reEntryWindowBars = 90;
         cfg.m30Fast = 50; cfg.m30Slow = 200; cfg.m30MinSlope = 0.00;
         cfg.m15Fast = 20; cfg.m15Slow = 80; cfg.m15TolAtr = 0.00;
         cfg.m15MinEr = 0.28; cfg.m15MaxEr = 0.42;
         cfg.m3MinAtr = 0.20; cfg.m3MaxAtr = 2.20; cfg.m3MaxAtrBps = 0.00;
         cfg.m3StretchAtr = 1.70; cfg.m3MaxStretchAtr = 3.20; cfg.m3RsiExtreme = 32.0;
         cfg.m3Donchian = 20; cfg.m3MaxBoxAtr = 3.50;
         cfg.rangeMaxEr = 0.22; cfg.rangeStretchAtr = 1.90; cfg.rangeTrendGuard = true;
         cfg.m1MinBody = 0.00; cfg.m1MaxRangePips = 10.0; cfg.m1MicroBreak = false;
      }
      else if(StringFind(u, "EURCHF") >= 0)
      {
         matched = true;
         cfg.presetName           = "EURCHF v12.00 $7/lot (TP29/SL21p NearTP(L20,r0.68) | 308t +576p PF 1.19 | NoBE TR21.5/8.7)";
         if(InpUsePresetTpSl || InpPortfolioAll14Pairs) { cfg.tpPips = 29.0; cfg.slPips = 21.0; }
         if(InpUsePresetRisk || InpPortfolioAll14Pairs) cfg.riskPct = 0.59;
         cfg.useNearestTp = true; cfg.nearestTpLookbackM3 = 20; cfg.nearestTpBufferPips = 1.0; cfg.nearestTpMinRatio = 0.68;
         cfg.defaultMaxSpreadPips = 5.0;
         cfg.entryMode            = MODE_SNAP_RANGE;
         cfg.sessStartUtc         = 0; cfg.sessEndUtc = 24; cfg.cooldownBars = 0;
         cfg.maxPositions         = 2; cfg.minSpacingBars = 4; cfg.minSlotDistPips = 2.5; cfg.evalEveryM1 = true;
         cfg.useBreakEven         = false; cfg.beTriggerPips = 16.0; cfg.beLockPips = 1.5;
         cfg.useTrailing          = true; cfg.trailStartPips = 21.5; cfg.trailDistPips = 8.7; cfg.trailStepPips = 10.0; cfg.trailExtendTp = false;
         cfg.useReEntry           = true; cfg.reEntryWindowBars = 90;
         cfg.m30Fast = 24; cfg.m30Slow = 96; cfg.m30MinSlope = 0.00;
         cfg.m15Fast = 12; cfg.m15Slow = 48; cfg.m15TolAtr = 0.00;
         cfg.m15MinEr = 0.28; cfg.m15MaxEr = 0.42;
         cfg.m3MinAtr = 0.30; cfg.m3MaxAtr = 3.40; cfg.m3MaxAtrBps = 0.00;
         cfg.m3StretchAtr = 1.80; cfg.m3MaxStretchAtr = 3.20; cfg.m3RsiExtreme = 36.0;
         cfg.m3Donchian = 20; cfg.m3MaxBoxAtr = 3.50;
         cfg.rangeMaxEr = 0.24; cfg.rangeStretchAtr = 2.00; cfg.rangeTrendGuard = true;
         cfg.m1MinBody = 0.00; cfg.m1MaxRangePips = 14.0; cfg.m1MicroBreak = false;
      }

      // Universal Multi-Asset Auto-Calibration for unlisted FX Crosses, Metals, Indices & 24/7 Crypto
      if(!matched)
      {
         cfg.isUnlistedFallback = true;
         cfg.sessStartUtc = 0; cfg.sessEndUtc = 24; cfg.cooldownBars = 0;
         cfg.evalEveryM1 = true; cfg.useNearestTp = true;
         cfg.nearestTpLookbackM3 = 24; cfg.nearestTpBufferPips = 1.0; cfg.nearestTpMinRatio = 0.70;
         cfg.m30Fast = 24; cfg.m30Slow = 96; cfg.m30MinSlope = 0.00;
         cfg.m15Fast = 12; cfg.m15Slow = 48; cfg.m15TolAtr = 0.20;
         cfg.m15MinEr = 0.25; cfg.m15MaxEr = 0.48;
         cfg.m3StretchAtr = 1.25; cfg.m3MaxStretchAtr = 3.80; cfg.m3RsiExtreme = 37.0;
         cfg.rangeMaxEr = 0.28; cfg.rangeStretchAtr = 1.45; cfg.rangeTrendGuard = true;
         cfg.m3Donchian = 20; cfg.m3MaxBoxAtr = 3.50;
         cfg.useBreakEven = true; cfg.beLockPips = 1.5;
         cfg.useTrailing = true; cfg.trailStepPips = 10.0; cfg.trailExtendTp = false;
         cfg.useReEntry = true; cfg.reEntryWindowBars = 90;
         cfg.maxPositions = 2; cfg.minSpacingBars = 4; cfg.minSlotDistPips = 3.0;

         if(IsCryptoSymbol(sym))
         {
            cfg.presetName           = "Universal Crypto 24/7 Auto-Calibrated (18 bps ATR)";
            if(InpUsePresetTpSl) { cfg.tpPips = 45.0; cfg.slPips = 28.0; }
            if(InpUsePresetRisk) cfg.riskPct = 0.45;
            cfg.entryMode            = MODE_SNAP_RANGE;
            cfg.defaultMaxSpreadPips = 0.0; // Rule 3 Cost-to-TP 22% guard scales automatically
            cfg.m3MinAtr = 0.00; cfg.m3MaxAtr = 0.00; cfg.m3MaxAtrBps = MathMax(18.0, InpM3_MaxAtrBps);
            cfg.m1MaxRangePips = 0.0;
            cfg.beTriggerPips = 24.0; cfg.trailStartPips = 34.0; cfg.trailDistPips = 12.0;
         }
         else if(IsIndexSymbol(sym))
         {
            cfg.presetName           = "Universal Index Auto-Calibrated (14 bps ATR)";
            if(InpUsePresetTpSl) { cfg.tpPips = 40.0; cfg.slPips = 25.0; }
            if(InpUsePresetRisk) cfg.riskPct = 0.48;
            cfg.entryMode            = MODE_SNAP_RANGE;
            cfg.defaultMaxSpreadPips = 0.0;
            cfg.m3MinAtr = 0.00; cfg.m3MaxAtr = 0.00; cfg.m3MaxAtrBps = MathMax(14.0, InpM3_MaxAtrBps);
            cfg.m1MaxRangePips = 0.0;
            cfg.beTriggerPips = 21.0; cfg.trailStartPips = 30.0; cfg.trailDistPips = 10.0;
         }
         else if(IsSilverSymbol(sym))
         {
            cfg.presetName           = "Universal Silver/Metal Auto-Calibrated (8 bps ATR)";
            if(InpUsePresetTpSl) { cfg.tpPips = 35.0; cfg.slPips = 22.0; }
            if(InpUsePresetRisk) cfg.riskPct = 0.50;
            cfg.entryMode            = MODE_CALMSNAP;
            cfg.defaultMaxSpreadPips = 8.0;
            cfg.m3MinAtr = 0.00; cfg.m3MaxAtr = 0.00; cfg.m3MaxAtrBps = MathMax(8.0, InpM3_MaxAtrBps);
            cfg.m1MaxRangePips = 0.0;
            cfg.beTriggerPips = 18.5; cfg.trailStartPips = 27.0; cfg.trailDistPips = 10.0;
         }
         else
         {
            cfg.presetName           = "Universal FX Cross Auto-Calibrated (5.5 bps ATR)";
            if(InpUsePresetTpSl) { cfg.tpPips = 32.0; cfg.slPips = 22.0; }
            if(InpUsePresetRisk) cfg.riskPct = 0.55;
            cfg.entryMode            = MODE_SNAP_RANGE;
            cfg.defaultMaxSpreadPips = 6.0;
            cfg.m3MinAtr = 0.00; cfg.m3MaxAtr = 0.00; cfg.m3MaxAtrBps = 5.5;
            cfg.m1MaxRangePips = 0.0;
            cfg.beTriggerPips = 17.0; cfg.trailStartPips = 25.0; cfg.trailDistPips = 9.5;
         }
         PrintFormat("[Apex v12.00] Universal Symbol Mode calibrated '%s' -> %s (TP %.1fp / SL %.1fp).", sym, cfg.presetName, cfg.tpPips, cfg.slPips);
      }
   }

   // Always respect explicit user session window (e.g. London/NY 07-20 UTC) even when auto-preset is active!
   if(!(InpSessionStartUTC == 0 && InpSessionEndUTC == 24))
   {
      cfg.sessStartUtc = InpSessionStartUTC;
      cfg.sessEndUtc   = InpSessionEndUTC;
   }

   // Always respect user's InpMaxSpreadPips! (0 = Auto rollover-safe cap, <0 = disabled, >0 = exact user cap)
   if(InpMaxSpreadPips < 0.0)
      cfg.maxSpreadPips = 0.0;
   else if(InpMaxSpreadPips == 0.0)
      cfg.maxSpreadPips = cfg.defaultMaxSpreadPips;
   else
      cfg.maxSpreadPips = InpMaxSpreadPips;
}

//+------------------------------------------------------------------+
//| Indicator & Market Data Utilities (Sync-Safe)                    |
//+------------------------------------------------------------------+
int GetLastClosedBarShiftForSymbol(const string sym, ENUM_TIMEFRAMES tf, datetime asOfM1Open)
{
   int tfSec = PeriodSeconds(tf);
   if(tfSec <= 0) return -1;
   int shift = iBarShift(sym, tf, asOfM1Open, false);
   if(shift < 0) return -1;
   int maxScan = MathMin(500, Bars(sym, tf));
   while(shift < maxScan)
   {
      datetime bt = iTime(sym, tf, shift);
      if(bt > 0 && bt + tfSec <= asOfM1Open)
         return shift;
      shift++;
   }
   return -1;
}

bool CopyOne(int handle, int buffer, int shift, double &val)
{
   if(handle == INVALID_HANDLE) return false;
   if(BarsCalculated(handle) <= shift) return false;
   double buf[];
   ArraySetAsSeries(buf, true);
   if(CopyBuffer(handle, buffer, shift, 1, buf) != 1) return false;
   val = buf[0];
   if(!MathIsValidNumber(val)) return false;
   return true;
}

bool CalcEfficiencyRatioForSymbol(const string sym, ENUM_TIMEFRAMES tf, int startShift, int period, double &erOut)
{
   double c[];
   ArraySetAsSeries(c, true);
   if(CopyClose(sym, tf, startShift, period + 1, c) != period + 1)
      return false;
   double net = MathAbs(c[0] - c[period]);
   double path = 0.0;
   for(int i = 0; i < period; i++)
      path += MathAbs(c[i] - c[i + 1]);
   erOut = (path > 1e-12) ? (net / path) : 0.0;
   return true;
}

double CalcAccountDailyClosedPnL(datetime dayStartServer)
{
   if(!HistorySelect(dayStartServer, TimeCurrent() + 60))
      return 0.0;
   double pnl = 0.0;
   int total = HistoryDealsTotal();
   for(int i = 0; i < total; i++)
   {
      ulong ticket = HistoryDealGetTicket(i);
      if(ticket == 0) continue;
      if((ulong)HistoryDealGetInteger(ticket, DEAL_MAGIC) != InpMagicNumber) continue;
      long entry = HistoryDealGetInteger(ticket, DEAL_ENTRY);
      if(entry == DEAL_ENTRY_OUT || entry == DEAL_ENTRY_OUT_BY)
         pnl += HistoryDealGetDouble(ticket, DEAL_PROFIT)
              + HistoryDealGetDouble(ticket, DEAL_SWAP)
              + HistoryDealGetDouble(ticket, DEAL_COMMISSION);
   }
   return pnl;
}

int CountAccountOpenTrades()
{
   int total = 0;
   for(int i = PositionsTotal() - 1; i >= 0; i--)
   {
      ulong ticket = PositionGetTicket(i);
      if(ticket == 0) continue;
      if((ulong)PositionGetInteger(POSITION_MAGIC) == InpMagicNumber)
         total++;
   }
   return total;
}

bool IsCurrencyExposureAllowed(const string sym)
{
   if(InpMaxPerCurrencySlots <= 0) return true;
   string baseC = "", quoteC = "";
   ExtractCurrencyPair(sym, baseC, quoteC);
   int baseCnt = 0, quoteCnt = 0;
   for(int i = PositionsTotal() - 1; i >= 0; i--)
   {
      ulong ticket = PositionGetTicket(i);
      if(ticket == 0) continue;
      if((ulong)PositionGetInteger(POSITION_MAGIC) != InpMagicNumber) continue;
      string posSym = PositionGetString(POSITION_SYMBOL);
      string pBase = "", pQuote = "";
      ExtractCurrencyPair(posSym, pBase, pQuote);
      if(pBase == baseC || pQuote == baseC) baseCnt++;
      if(quoteC != baseC && (pBase == quoteC || pQuote == quoteC)) quoteCnt++;
   }
   return (baseCnt < InpMaxPerCurrencySlots && quoteCnt < InpMaxPerCurrencySlots);
}

void InspectOpenSlotsForSymbol(const string sym, int &openCount, int &riskOpenCount, int &openDir, double candidatePrice, double minDistPrice, bool &tooClose)
{
   openCount     = 0;
   riskOpenCount = 0;
   openDir       = 0;
   tooClose      = false;
   double pt = SymbolInfoDouble(sym, SYMBOL_POINT);
   if(pt <= 0.0) pt = 0.00001;
   for(int i = PositionsTotal() - 1; i >= 0; i--)
   {
      ulong ticket = PositionGetTicket(i);
      if(ticket == 0) continue;
      if(PositionGetString(POSITION_SYMBOL) != sym ||
         (ulong)PositionGetInteger(POSITION_MAGIC) != InpMagicNumber)
         continue;
      openCount++;
      long ptype    = PositionGetInteger(POSITION_TYPE);
      double openPx = PositionGetDouble(POSITION_PRICE_OPEN);
      double sl     = PositionGetDouble(POSITION_SL);
      openDir = (ptype == POSITION_TYPE_BUY) ? 1 : -1;
      bool lockedRf = (ptype == POSITION_TYPE_BUY)
                      ? (sl > openPx + 0.1 * pt)
                      : (sl > 0.0 && sl < openPx - 0.1 * pt);
      if(!lockedRf)
         riskOpenCount++;
      if(minDistPrice > 0.0 && candidatePrice > 0.0)
      {
         if(MathAbs(candidatePrice - openPx) < minDistPrice)
            tooClose = true;
      }
   }
}

void SyncClosedDealHistory(SymbolContext &ctx, datetime m1BarOpen)
{
   if(!HistorySelect(ctx.initServerTime - 60, TimeCurrent() + 60))
      return;
   int total = HistoryDealsTotal();
   for(int i = 0; i < total; i++)
   {
      ulong ticket = HistoryDealGetTicket(i);
      if(ticket == 0 || ticket <= ctx.lastProcessedDeal) continue;
      if((ulong)HistoryDealGetInteger(ticket, DEAL_MAGIC) != InpMagicNumber) continue;
      if(HistoryDealGetString(ticket, DEAL_SYMBOL) != ctx.sym) continue;
      long entry = HistoryDealGetInteger(ticket, DEAL_ENTRY);
      if(entry != DEAL_ENTRY_OUT && entry != DEAL_ENTRY_OUT_BY) continue;
      datetime dealTime = (datetime)HistoryDealGetInteger(ticket, DEAL_TIME);
      if(dealTime < ctx.initServerTime) continue;

      ctx.lastProcessedDeal = ticket;
      ctx.lastExitTime = m1BarOpen;
      long dtype = HistoryDealGetInteger(ticket, DEAL_TYPE);
      int closedDir = (dtype == DEAL_TYPE_SELL) ? 1 : ((dtype == DEAL_TYPE_BUY) ? -1 : 0);
      double netPnl = HistoryDealGetDouble(ticket, DEAL_PROFIT)
                    + HistoryDealGetDouble(ticket, DEAL_SWAP)
                    + HistoryDealGetDouble(ticket, DEAL_COMMISSION);
      if(netPnl > 0.0 && closedDir != 0)
      {
         ctx.lastProfitExitTime = m1BarOpen;
         ctx.lastProfitDir = closedDir;
      }
      else
      {
         ctx.lastProfitExitTime = 0;
         ctx.lastProfitDir = 0;
         ctx.reEntryChain = 0;
      }
   }
}

double CalcNearestTpPipsForSymbol(const SymbolContext &ctx, int s3, int dir, double entryPrice, double spreadPrice, bool &snappedOut)
{
   snappedOut = false;
   double baseTpPips = ctx.cfg.tpPips;
   if(!ctx.cfg.useNearestTp || ctx.pipSize <= 0.0 || s3 < 1)
      return baseTpPips;

   int barsM3 = Bars(ctx.sym, PERIOD_M3);
   if(barsM3 <= s3 + 3)
      return baseTpPips;

   int L = (ctx.cfg.nearestTpLookbackM3 > 4) ? ctx.cfg.nearestTpLookbackM3 : 24;
   int maxK = MathMin(L, barsM3 - s3 - 2);
   if(maxK < 2)
      return baseTpPips;

   double hLoc[], lLoc[];
   ArrayResize(hLoc, maxK + 2);
   ArrayResize(lLoc, maxK + 2);
   for(int q = 0; q <= maxK + 1; q++)
   {
      hLoc[q] = iHigh(ctx.sym, PERIOD_M3, s3 + q);
      lLoc[q] = iLow(ctx.sym, PERIOD_M3, s3 + q);
      if(hLoc[q] <= 0.0 || lLoc[q] <= 0.0)
         return baseTpPips;
   }

   double mr  = (ctx.cfg.nearestTpMinRatio > 0.30 && ctx.cfg.nearestTpMinRatio <= 0.98) ? ctx.cfg.nearestTpMinRatio : 0.65;
   double buf = (ctx.cfg.nearestTpBufferPips >= 0.0) ? ctx.cfg.nearestTpBufferPips : 1.0;
   double minTpPips  = MathMax(6.0, MathMax(baseTpPips * mr, ctx.cfg.slPips * 0.75));
   double bestTpPips = baseTpPips;
   bool found = false;

   // Pass 1: strictly closed 3-bar M3 local swing resistance/support pivots (s3+k-1 >= s3 >= 1 is closed!)
   for(int k = 1; k <= maxK; k++)
   {
      if(dir == 1)
      {
         double hPiv = hLoc[k];
         if(hPiv >= hLoc[k - 1] && hPiv >= hLoc[k + 1])
         {
            double candPips = (hPiv - entryPrice) / ctx.pipSize - buf;
            if(candPips >= minTpPips && candPips < bestTpPips)
            {
               bestTpPips = candPips;
               found = true;
            }
         }
      }
      else
      {
         double lPiv = lLoc[k];
         if(lPiv <= lLoc[k - 1] && lPiv <= lLoc[k + 1])
         {
            double candPips = (entryPrice - (lPiv + spreadPrice)) / ctx.pipSize - buf;
            if(candPips >= minTpPips && candPips < bestTpPips)
            {
               bestTpPips = candPips;
               found = true;
            }
         }
      }
   }

   // Pass 2: closed L-bar M3 range extreme fallback
   if(!found)
   {
      double maxH = -1e18, minL = 1e18;
      for(int k = 1; k <= maxK; k++)
      {
         if(hLoc[k] > maxH) maxH = hLoc[k];
         if(lLoc[k] < minL) minL = lLoc[k];
      }
      if(dir == 1 && maxH > -1e17)
      {
         double candPips = (maxH - entryPrice) / ctx.pipSize - buf;
         if(candPips >= minTpPips && candPips < bestTpPips)
         {
            bestTpPips = candPips;
            found = true;
         }
      }
      else if(dir == -1 && minL < 1e17)
      {
         double candPips = (entryPrice - (minL + spreadPrice)) / ctx.pipSize - buf;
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

void ManageTrailingAndBreakEvenForSymbol(SymbolContext &ctx)
{
   if(!ctx.cfg.useTrailing && !ctx.cfg.useBreakEven) return;
   double bid = SymbolInfoDouble(ctx.sym, SYMBOL_BID);
   double ask = SymbolInfoDouble(ctx.sym, SYMBOL_ASK);
   double pt  = SymbolInfoDouble(ctx.sym, SYMBOL_POINT);
   if(bid <= 0.0 || ask <= 0.0 || pt <= 0.0 || ctx.pipSize <= 0.0) return;
   double stopsDist = (double)MathMax(SymbolInfoInteger(ctx.sym, SYMBOL_TRADE_STOPS_LEVEL),
                                      SymbolInfoInteger(ctx.sym, SYMBOL_TRADE_FREEZE_LEVEL)) * pt;
   // Rule 2: Commission-Aware BE & Step Trail Floor ($7/lot round-trip covered before locking profit)
   double commPips = (InpCommissionAwareBE && InpCommissionPerLot > 0.0)
                     ? CalcCommissionPips(ctx.sym, ctx.pipSize, bid)
                     : 0.0;
   ctx.lastCommPips = commPips;

   for(int i = PositionsTotal() - 1; i >= 0; i--)
   {
      ulong ticket = PositionGetTicket(i);
      if(ticket == 0) continue;
      if(PositionGetString(POSITION_SYMBOL) != ctx.sym ||
         (ulong)PositionGetInteger(POSITION_MAGIC) != InpMagicNumber)
         continue;

      long ptype  = PositionGetInteger(POSITION_TYPE);
      double open = PositionGetDouble(POSITION_PRICE_OPEN);
      double sl   = PositionGetDouble(POSITION_SL);
      double tp   = PositionGetDouble(POSITION_TP);
      bool trailedNow = false;

      if(ctx.cfg.useTrailing && ctx.cfg.trailStartPips > 0.0 && ctx.cfg.trailDistPips > 0.0)
      {
         double posTpPips = (tp > 0.0) ? (MathAbs(tp - open) / ctx.pipSize) : ctx.cfg.tpPips;
         double effTrailStart = ctx.cfg.trailStartPips;
         if(ctx.cfg.useNearestTp && !ctx.cfg.trailExtendTp && ctx.cfg.tpPips > 0.0 && posTpPips < ctx.cfg.tpPips - 0.05)
            effTrailStart = MathMin(ctx.cfg.trailStartPips, MathMax(4.0, ctx.cfg.trailStartPips * (posTpPips / ctx.cfg.tpPips)));
         double stepP = (ctx.cfg.trailStepPips > 0.1) ? ctx.cfg.trailStepPips : 10.0;
         if(ptype == POSITION_TYPE_BUY)
         {
            double favPips = (bid - open) / ctx.pipSize;
            if(favPips >= effTrailStart - 1e-9)
            {
               double steps = MathFloor((favPips - effTrailStart + 1e-9) / stepP);
               double milestone = effTrailStart + steps * stepP;
               double lockPips = MathMax(1.0 + commPips, milestone - ctx.cfg.trailDistPips);
               double candSl = NormalizeToTick(ctx.sym, open + lockPips * ctx.pipSize);
               double candTp = tp;
               if(ctx.cfg.trailExtendTp)
               {
                  double extSteps = MathMin(2.0, steps + 1.0);
                  double extTp = NormalizeToTick(ctx.sym, open + (ctx.cfg.tpPips + extSteps * stepP) * ctx.pipSize);
                  if(tp <= 0.0 || extTp > tp + 0.5 * pt) candTp = extTp;
               }
               bool slUp = (candSl > sl + 0.5 * pt && (bid - candSl) >= stopsDist);
               bool tpUp = (ctx.cfg.trailExtendTp && candTp > tp + 0.5 * pt && (candTp - ask) >= stopsDist);
               if(slUp || tpUp)
               {
                  if(g_trade.PositionModify(ticket, (slUp ? candSl : sl), (tpUp ? candTp : tp)))
                     ctx.cntTrailMods++;
               }
               trailedNow = (sl > open + 0.5 * pt || slUp);
            }
         }
         else if(ptype == POSITION_TYPE_SELL)
         {
            double favPips = (open - ask) / ctx.pipSize;
            if(favPips >= effTrailStart - 1e-9)
            {
               double steps = MathFloor((favPips - effTrailStart + 1e-9) / stepP);
               double milestone = effTrailStart + steps * stepP;
               double lockPips = MathMax(1.0 + commPips, milestone - ctx.cfg.trailDistPips);
               double candSl = NormalizeToTick(ctx.sym, open - lockPips * ctx.pipSize);
               double candTp = tp;
               if(ctx.cfg.trailExtendTp)
               {
                  double extSteps = MathMin(2.0, steps + 1.0);
                  double extTp = NormalizeToTick(ctx.sym, open - (ctx.cfg.tpPips + extSteps * stepP) * ctx.pipSize);
                  if(tp <= 0.0 || extTp < tp - 0.5 * pt) candTp = extTp;
               }
               bool slDn = ((sl == 0.0 || candSl < sl - 0.5 * pt) && (candSl - ask) >= stopsDist);
               bool tpDn = (ctx.cfg.trailExtendTp && (tp == 0.0 || candTp < tp - 0.5 * pt) && (bid - candTp) >= stopsDist);
               if(slDn || tpDn)
               {
                  if(g_trade.PositionModify(ticket, (slDn ? candSl : sl), (tpDn ? candTp : tp)))
                     ctx.cntTrailMods++;
               }
               trailedNow = ((sl > 0.0 && sl < open - 0.5 * pt) || slDn);
            }
         }
      }

      if(ctx.cfg.useBreakEven && !trailedNow)
      {
         double effBeLock = ctx.cfg.beLockPips + commPips;
         if(ptype == POSITION_TYPE_BUY)
         {
            double trig  = open + ctx.cfg.beTriggerPips * ctx.pipSize;
            double newSl = NormalizeToTick(ctx.sym, open + effBeLock * ctx.pipSize);
            if(bid >= trig && sl < newSl - 0.5 * pt && (bid - newSl) >= stopsDist)
               g_trade.PositionModify(ticket, newSl, tp);
         }
         else if(ptype == POSITION_TYPE_SELL)
         {
            double trig  = open - ctx.cfg.beTriggerPips * ctx.pipSize;
            double newSl = NormalizeToTick(ctx.sym, open - effBeLock * ctx.pipSize);
            if(ask <= trig && (sl == 0.0 || sl > newSl + 0.5 * pt) && (newSl - ask) >= stopsDist)
               g_trade.PositionModify(ticket, newSl, tp);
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

bool IsMinLotRiskOvershoot(SymbolContext &ctx, ENUM_ORDER_TYPE orderType, double entryRef, double slDistancePrice)
{
   if(InpFixedLots > 0.0 || ctx.cfg.riskPct <= 0.0 || entryRef <= 0.0 || slDistancePrice <= 0.0)
      return false;
   double minLot = SymbolInfoDouble(ctx.sym, SYMBOL_VOLUME_MIN);
   if(minLot <= 0.0) minLot = 0.01;
   double effReinv = InpProfitReinvestPct, effMaxRiskUsd = InpMaxRiskDollars, effRiskMult = 1.0;
   string tierTag = "";
   ResolveRiskTier(effReinv, effMaxRiskUsd, effRiskMult, tierTag);
   double ddScale = GetDdThrottleScale();
   double equity = AccountInfoDouble(ACCOUNT_EQUITY);
   if(equity <= 0.0) equity = AccountInfoDouble(ACCOUNT_BALANCE);
   double sizingEq = equity;
   if(effReinv < 99.999 && g_baseCapital > 0.0 && equity > g_baseCapital)
      sizingEq = g_baseCapital + (MathMax(0.0, effReinv) / 100.0) * (equity - g_baseCapital);
   double riskMoney = sizingEq * ((ctx.cfg.riskPct * effRiskMult * ddScale) / 100.0);
   if(effMaxRiskUsd > 0.0 && riskMoney > effMaxRiskUsd) riskMoney = effMaxRiskUsd;
   if(riskMoney <= 0.0) return false;

   double slCand = (orderType == ORDER_TYPE_BUY) ? (entryRef - slDistancePrice) : (entryRef + slDistancePrice);
   double minLotLoss = 0.0;
   double calcProfit = 0.0;
   if(OrderCalcProfit(orderType, ctx.sym, minLot, entryRef, slCand, calcProfit) && MathAbs(calcProfit) > 1e-8)
      minLotLoss = MathAbs(calcProfit);
   else
   {
      double tickVal  = SymbolInfoDouble(ctx.sym, SYMBOL_TRADE_TICK_VALUE_LOSS);
      if(tickVal <= 0.0) tickVal = SymbolInfoDouble(ctx.sym, SYMBOL_TRADE_TICK_VALUE);
      double tickSize = SymbolInfoDouble(ctx.sym, SYMBOL_TRADE_TICK_SIZE);
      if(tickVal > 0.0 && tickSize > 0.0)
         minLotLoss = (slDistancePrice / tickSize) * tickVal * minLot;
   }
   minLotLoss += CalcCommissionPerLotAcctCcy(ctx.sym) * minLot;
   if(minLotLoss > riskMoney * 1.8)
   {
      if(!ctx.minLotWarned)
      {
         PrintFormat("[Apex v12.00] MIN-LOT RISK GUARD on %s: minLot %.2f risks %.2f (incl. $%.2f/lot comm) vs target %.2f -> capping symbol to 1 slot (on Cent accounts, attach to %sc Cent symbol).",
                     ctx.sym, minLot, minLotLoss, InpCommissionPerLot, riskMoney, ctx.sym);
         ctx.minLotWarned = true;
      }
      return true;
   }
   return false;
}

bool CheckFloatingEquityGuard(double dailyClosedPnl)
{
   if(InpMaxFloatingDdPct <= 0.0 || g_dayStartEquity <= 0.0) return false;
   double floatPnl = 0.0;
   for(int i = PositionsTotal() - 1; i >= 0; i--)
   {
      ulong ticket = PositionGetTicket(i);
      if(ticket == 0) continue;
      if((ulong)PositionGetInteger(POSITION_MAGIC) == InpMagicNumber)
         floatPnl += PositionGetDouble(POSITION_PROFIT) + PositionGetDouble(POSITION_SWAP);
   }
   double totalDailyPnl = dailyClosedPnl + floatPnl;
   if(totalDailyPnl <= -g_dayStartEquity * (InpMaxFloatingDdPct / 100.0))
   {
      for(int i = PositionsTotal() - 1; i >= 0; i--)
      {
         ulong ticket = PositionGetTicket(i);
         if(ticket == 0) continue;
         if((ulong)PositionGetInteger(POSITION_MAGIC) == InpMagicNumber)
            g_trade.PositionClose(ticket);
      }
      g_lastStatus = "Floating DD Guard Tripped";
      return true;
   }
   return false;
}

//+------------------------------------------------------------------+
//| Execution Hardening: Margin-Clamped Lot Sizing & Multi-Fill      |
//+------------------------------------------------------------------+
double CalculateLotSizeForSymbol(const SymbolContext &ctx, ENUM_ORDER_TYPE orderType, double entryRef, double slDistancePrice, double fixedOverride)
{
   double minLot  = SymbolInfoDouble(ctx.sym, SYMBOL_VOLUME_MIN);
   double maxLot  = SymbolInfoDouble(ctx.sym, SYMBOL_VOLUME_MAX);
   double lotStep = SymbolInfoDouble(ctx.sym, SYMBOL_VOLUME_STEP);
   if(minLot <= 0.0) minLot = 0.01;
   if(maxLot < minLot) maxLot = minLot;
   if(lotStep <= 0.0) lotStep = 0.01;
   int lotDigits = CalcLotDigits(lotStep);

   double lots = (fixedOverride > 0.0) ? fixedOverride : InpFixedLots;
   if(fixedOverride <= 0.0 && ctx.cfg.riskPct > 0.0)
   {
      double effReinv = InpProfitReinvestPct;
      double effMaxRiskUsd = InpMaxRiskDollars;
      double effRiskMult = 1.0;
      string tierTag = "";
      ResolveRiskTier(effReinv, effMaxRiskUsd, effRiskMult, tierTag);
      double ddScale = GetDdThrottleScale();

      double equity = AccountInfoDouble(ACCOUNT_EQUITY);
      if(equity <= 0.0) equity = AccountInfoDouble(ACCOUNT_BALANCE);
      double sizingEq = equity;
      if(effReinv < 99.999 && g_baseCapital > 0.0 && equity > g_baseCapital)
      {
         double clampedReinv = MathMax(0.0, effReinv);
         sizingEq = g_baseCapital + (clampedReinv / 100.0) * (equity - g_baseCapital);
      }
      double riskMoney = sizingEq * ((ctx.cfg.riskPct * effRiskMult * ddScale) / 100.0);
      if(effMaxRiskUsd > 0.0 && riskMoney > effMaxRiskUsd)
         riskMoney = effMaxRiskUsd;

      double slCandidate = (orderType == ORDER_TYPE_BUY) ? (entryRef - slDistancePrice) : (entryRef + slDistancePrice);
      double lossPerLot  = 0.0;
      double calcProfit  = 0.0;
      if(entryRef > 0.0 && slDistancePrice > 0.0 && OrderCalcProfit(orderType, ctx.sym, 1.0, entryRef, slCandidate, calcProfit) && MathAbs(calcProfit) > 1e-8)
      {
         lossPerLot = MathAbs(calcProfit);
      }
      else
      {
         double tickVal  = SymbolInfoDouble(ctx.sym, SYMBOL_TRADE_TICK_VALUE_LOSS);
         if(tickVal <= 0.0) tickVal = SymbolInfoDouble(ctx.sym, SYMBOL_TRADE_TICK_VALUE);
         double tickSize = SymbolInfoDouble(ctx.sym, SYMBOL_TRADE_TICK_SIZE);
         if(tickVal <= 0.0 || tickSize <= 0.0)
         {
            double contract = SymbolInfoDouble(ctx.sym, SYMBOL_TRADE_CONTRACT_SIZE);
            tickSize = SymbolInfoDouble(ctx.sym, SYMBOL_POINT);
            if(contract > 0.0 && tickSize > 0.0) tickVal = contract * tickSize;
         }
         if(tickVal > 0.0 && tickSize > 0.0 && slDistancePrice > 0.0)
            lossPerLot = (slDistancePrice / tickSize) * tickVal;
      }

      // Rule 1: Commission-Inclusive Sizing -> SL + $7/lot commission == exact -1.00R!
      double commPerLot = CalcCommissionPerLotAcctCcy(ctx.sym);
      double totalRiskPerLot = lossPerLot + commPerLot;
      if(totalRiskPerLot > 0.0)
         lots = riskMoney / totalRiskPerLot;
      else
         lots = minLot;
   }

   lots = MathFloor(lots / lotStep) * lotStep;
   lots = MathMax(minLot, MathMin(maxLot, lots));

   // Free-margin clamp (prevents 10019 NO_MONEY on 1:20 Gold, 1:30 ESMA, or small accounts)
   double freeMargin = AccountInfoDouble(ACCOUNT_MARGIN_FREE);
   double marginReq  = 0.0;
   if(freeMargin > 0.0 && entryRef > 0.0 && OrderCalcMargin(orderType, ctx.sym, lots, entryRef, marginReq))
   {
      double marginBudget = freeMargin * 0.85;
      if(marginReq > marginBudget && marginReq > 0.0)
      {
         double clampedLots = MathFloor((lots * (marginBudget / marginReq)) / lotStep) * lotStep;
         clampedLots = MathMax(minLot, MathMin(maxLot, clampedLots));
         PrintFormat("[Apex v12.00] %s Margin clamp: %.2f -> %.2f lots (req=%.2f > budget=%.2f free=%.2f)",
                     ctx.sym, lots, clampedLots, marginReq, marginBudget, freeMargin);
         lots = clampedLots;
      }
   }
   return NormalizeDouble(lots, lotDigits);
}

void BuildFillingModes(const string sym, ENUM_ORDER_TYPE_FILLING &fills[], int &fillCount)
{
   ArrayResize(fills, 3);
   fillCount = 0;
   long fm = SymbolInfoInteger(sym, SYMBOL_FILLING_MODE);

   bool hasFok = ((fm & SYMBOL_FILLING_FOK) == SYMBOL_FILLING_FOK);
   bool hasIoc = ((fm & SYMBOL_FILLING_IOC) == SYMBOL_FILLING_IOC);

   if(fm == 0)
   {
      fills[fillCount++] = ORDER_FILLING_RETURN;
      fills[fillCount++] = ORDER_FILLING_IOC;
      fills[fillCount++] = ORDER_FILLING_FOK;
   }
   else
   {
      if(hasIoc) fills[fillCount++] = ORDER_FILLING_IOC;
      if(hasFok) fills[fillCount++] = ORDER_FILLING_FOK;
      fills[fillCount++] = ORDER_FILLING_RETURN;
      if(!hasIoc) fills[fillCount++] = ORDER_FILLING_IOC;
      if(!hasFok) fills[fillCount++] = ORDER_FILLING_FOK;
   }
   // Deduplicate just in case (keep max 3)
   ENUM_ORDER_TYPE_FILLING uniq[3];
   int uCnt = 0;
   for(int i = 0; i < fillCount && uCnt < 3; i++)
   {
      bool seen = false;
      for(int j = 0; j < uCnt; j++)
         if(uniq[j] == fills[i]) { seen = true; break; }
      if(!seen) uniq[uCnt++] = fills[i];
   }
   for(int i = 0; i < uCnt; i++) fills[i] = uniq[i];
   fillCount = uCnt;
}

bool CheckTradingPermissions(SymbolContext &ctx)
{
   string reason = "";
   if(!TerminalInfoInteger(TERMINAL_TRADE_ALLOWED))
      reason = "Algo Trading button OFF in MT5 toolbar";
   else if(!MQLInfoInteger(MQL_TRADE_ALLOWED))
      reason = "Allow Algo Trading unchecked in EA Inputs/Common";
   else if(!AccountInfoInteger(ACCOUNT_TRADE_EXPERT))
      reason = "Broker disabled Expert Advisors on this account";
   else
   {
      long tm = SymbolInfoInteger(ctx.sym, SYMBOL_TRADE_MODE);
      if(tm == SYMBOL_TRADE_MODE_DISABLED || tm == SYMBOL_TRADE_MODE_CLOSEONLY)
         reason = "Symbol trade mode disabled/close-only";
   }
   if(StringLen(reason) > 0)
   {
      if(!ctx.permWarned)
      {
         PrintFormat("[Apex v12.00] TRADING BLOCKED on %s: %s", ctx.sym, reason);
         ctx.permWarned = true;
      }
      g_lastStatus = reason;
      return false;
   }
   ctx.permWarned = false;
   return true;
}

ulong FindOpenedPositionTicket(const string sym, ulong dealTicket, ulong orderTicket)
{
   if(dealTicket > 0 && HistoryDealSelect(dealTicket))
   {
      ulong pid = (ulong)HistoryDealGetInteger(dealTicket, DEAL_POSITION_ID);
      if(pid > 0 && PositionSelectByTicket(pid))
         return pid;
   }
   if(orderTicket > 0 && PositionSelectByTicket(orderTicket))
      return orderTicket;

   ulong bestTicket = 0;
   long bestTimeMsc = -1;
   for(int i = PositionsTotal() - 1; i >= 0; i--)
   {
      ulong t = PositionGetTicket(i);
      if(t == 0) continue;
      if(PositionGetString(POSITION_SYMBOL) == sym &&
         (ulong)PositionGetInteger(POSITION_MAGIC) == InpMagicNumber)
      {
         long tm = PositionGetInteger(POSITION_TIME_MSC);
         if(tm > bestTimeMsc)
         {
            bestTimeMsc = tm;
            bestTicket = t;
         }
      }
   }
   return bestTicket;
}

bool ExecuteMarketOrder(SymbolContext &ctx, int sig, double slPipsIn, double tpPipsIn, string comment, double fixedLotOverride, ulong &outPosTicket, double &outLots)
{
   outPosTicket = 0;
   outLots = 0.0;
   if(!CheckTradingPermissions(ctx))
      return false;

   double ask = SymbolInfoDouble(ctx.sym, SYMBOL_ASK);
   double bid = SymbolInfoDouble(ctx.sym, SYMBOL_BID);
   double pt  = SymbolInfoDouble(ctx.sym, SYMBOL_POINT);
   double ts  = SymbolInfoDouble(ctx.sym, SYMBOL_TRADE_TICK_SIZE);
   if(ask <= 0.0 || bid <= 0.0 || pt <= 0.0)
      return false;
   if(ts <= 0.0) ts = pt;

   double minStopDist = (double)MathMax(SymbolInfoInteger(ctx.sym, SYMBOL_TRADE_STOPS_LEVEL),
                                        SymbolInfoInteger(ctx.sym, SYMBOL_TRADE_FREEZE_LEVEL)) * pt + 2.0 * ts;
   double slDist = slPipsIn * ctx.pipSize;
   double tpDist = tpPipsIn * ctx.pipSize;
   if(slDist < minStopDist)
   {
      PrintFormat("[Apex v12.00] %s Stops auto-widen: SL %.5f -> %.5f (broker stops/freeze)", ctx.sym, slDist, minStopDist);
      slDist = minStopDist;
   }
   if(tpDist < minStopDist)
   {
      PrintFormat("[Apex v12.00] %s Stops auto-widen: TP %.5f -> %.5f (broker stops/freeze)", ctx.sym, tpDist, minStopDist);
      tpDist = minStopDist;
   }

   ENUM_ORDER_TYPE orderType = (sig == 1) ? ORDER_TYPE_BUY : ORDER_TYPE_SELL;
   double entryRef = (sig == 1) ? ask : bid;
   double sl = NormalizeToTick(ctx.sym, (sig == 1) ? (ask - slDist) : (bid + slDist));
   double tp = NormalizeToTick(ctx.sym, (sig == 1) ? (ask + tpDist) : (bid - tpDist));
   double lots = CalculateLotSizeForSymbol(ctx, orderType, entryRef, slDist, fixedLotOverride);
   outLots = lots;

   ENUM_ORDER_TYPE_FILLING fills[];
   int fillCount = 0;
   BuildFillingModes(ctx.sym, fills, fillCount);

   long execMode = SymbolInfoInteger(ctx.sym, SYMBOL_TRADE_EXEMODE);
   bool forceTwoStep = (execMode == SYMBOL_TRADE_EXECUTION_EXCHANGE);

   bool ok = false;
   bool usedTwoStep = false;
   uint rc = 0;
   string rcDesc = "";
   ENUM_ORDER_TYPE_FILLING usedFill = ORDER_FILLING_FOK;

   for(int pass = (forceTwoStep ? 1 : 0); pass <= 1 && !ok; pass++)
   {
      bool twoStep = (pass == 1);
      double reqSl = twoStep ? 0.0 : sl;
      double reqTp = twoStep ? 0.0 : tp;

      for(int f = 0; f < fillCount; f++)
      {
         usedFill = fills[f];
         g_trade.SetTypeFilling(usedFill);
         g_trade.SetDeviationInPoints(InpSlippagePoints);
         g_trade.SetExpertMagicNumber(InpMagicNumber);

         if(sig == 1)
            ok = g_trade.Buy(lots, ctx.sym, ask, reqSl, reqTp, comment);
         else
            ok = g_trade.Sell(lots, ctx.sym, bid, reqSl, reqTp, comment);

         rc = g_trade.ResultRetcode();
         rcDesc = g_trade.ResultRetcodeDescription();
         if(ok && (rc == TRADE_RETCODE_DONE || rc == TRADE_RETCODE_PLACED || rc == TRADE_RETCODE_DONE_PARTIAL))
         {
            usedTwoStep = twoStep;
            break;
         }
         ok = false;
         if(rc == TRADE_RETCODE_INVALID_FILL)
            continue;
         if(rc == TRADE_RETCODE_INVALID_STOPS || rc == TRADE_RETCODE_INVALID)
            break; // escalate to 2-step pass
         break;
      }
      if(!ok && rc != TRADE_RETCODE_INVALID_STOPS && rc != TRADE_RETCODE_INVALID && rc != TRADE_RETCODE_INVALID_FILL)
         break;
   }

   ctx.lastRetcode = rc;
   ctx.lastRetDesc = rcDesc;

   if(!ok)
   {
      ctx.cntOrdersFail++;
      PrintFormat("[Apex v12.00] ORDER FAIL %s %s %.2f lots | retcode=%u (%s) | fill=%d | spread=%.2fp | sl=%.5f tp=%.5f | freeMargin=%.2f",
                  ctx.sym, (sig == 1 ? "BUY" : "SELL"), lots, rc, rcDesc, (int)usedFill,
                  (ask - bid) / ctx.pipSize, sl, tp, AccountInfoDouble(ACCOUNT_MARGIN_FREE));
      g_lastStatus = StringFormat("Order Error %u: %s", rc, rcDesc);
      return false;
   }

   outPosTicket = FindOpenedPositionTicket(ctx.sym, g_trade.ResultDeal(), g_trade.ResultOrder());
   if(usedTwoStep && outPosTicket > 0)
   {
      if(!g_trade.PositionModify(outPosTicket, sl, tp))
      {
         PrintFormat("[Apex v12.00] WARN 2-step SL/TP modify failed on %s ticket #%I64u | retcode=%u (%s)",
                     ctx.sym, outPosTicket, g_trade.ResultRetcode(), g_trade.ResultRetcodeDescription());
      }
   }

   ctx.cntOrdersOk++;
   PrintFormat("[Apex v12.00] ORDER OK %s %s %.2f lots | ticket=#%I64u | mode=%s | fill=%d | spread=%.2fp | comm=%.2fp | sl=%.5f tp=%.5f",
               ctx.sym, (sig == 1 ? "BUY" : "SELL"), lots, outPosTicket,
               (usedTwoStep ? "2-step" : "1-step"), (int)usedFill, (ask - bid) / ctx.pipSize, ctx.lastCommPips, sl, tp);
   return true;
}

//+------------------------------------------------------------------+
//| On-Chart HUD (11 Lines — v12.00 Institutional Telemetry)         |
//+------------------------------------------------------------------+
void UpdateHUD(int acctOpen, double todayPct)
{
   if(!InpShowHUD || g_ctxCount <= 0) return;
   string lines[11];
   double hReinv = 0.0, hCap = 0.0, hMult = 1.0; string hTier = ""; ResolveRiskTier(hReinv, hCap, hMult, hTier);
   double ddScale = GetDdThrottleScale();
   int srvH = g_lastBrokerMinOfDay / 60;
   int srvM = g_lastBrokerMinOfDay % 60;
   string rollTxt = InpAvoidRolloverWindow ? (IsInRolloverWindow(g_lastBrokerMinOfDay) ? "PAUSED" : "ARMED") : "OFF";

   string tfWarn = (_Period != PERIOD_M1) ? (" [Chart " + EnumToString(_Period) + " -> Recommend M1]") : "";
   lines[0] = "APEX MTF SCALPER v12.00 (MT5 • $7/Lot ECN • Low-DD • Universal Broker)" + tfWarn;

   if(g_ctxCount == 1)
   {
      lines[1] = "Preset: " + g_ctx[0].cfg.presetName;
      lines[2] = StringFormat("TP/SL: %.1fp/%.1fp (NearTP:%s) | Risk: %.2f%% (x%.2f) | %s (%.0f%%) | BE:%s TR:%s RE:%s",
                              g_ctx[0].cfg.tpPips, g_ctx[0].cfg.slPips, g_ctx[0].cfg.useNearestTp ? "ON" : "OFF", g_ctx[0].cfg.riskPct * hMult, hMult, hTier, hReinv,
                              g_ctx[0].cfg.useBreakEven ? "ON" : "OFF", g_ctx[0].cfg.useTrailing ? "ON" : "OFF", g_ctx[0].cfg.useReEntry ? "ON" : "OFF");
      lines[3] = StringFormat("Acct Slots: %d/%d | Sym Cap: %d | Ccy Cap: %d | Dist >= %.1fp | Eval: %s",
                              acctOpen, InpMaxAccountOpenTrades, g_ctx[0].cfg.maxPositions, InpMaxPerCurrencySlots, g_ctx[0].cfg.minSlotDistPips, g_ctx[0].cfg.evalEveryM1 ? "Every M1" : "Fresh M3");
      lines[4] = StringFormat("Today PnL: %+.2f%% (LossCap %.1f%% | Target %.1f%%) | DD Throttle: %.2fx", todayPct, InpMaxDailyLossPct, InpDailyProfitTargetPct, ddScale);
      lines[5] = StringFormat("Spread: %.2fp (cap %.1fp%s) | Comm: $%.2f/lot (%.2fp) | M3 ATR: %.2fp (cap %.1fp)",
                              g_ctx[0].lastSpreadPips, g_ctx[0].cfg.maxSpreadPips, (g_ctx[0].cfg.maxSpreadPips <= 0.0 ? " OFF" : ""),
                              InpCommissionPerLot, g_ctx[0].lastCommPips, g_ctx[0].lastAtrPips, g_ctx[0].lastMaxAtrCap);
      lines[6] = StringFormat("M15 ER(10): %.2f | Stretch: %.2f-%.2fx | RGuard: %s | CostCap: %.0f%%TP",
                              g_ctx[0].lastEr, g_ctx[0].cfg.m3StretchAtr, g_ctx[0].cfg.m3MaxStretchAtr, g_ctx[0].cfg.rangeTrendGuard ? "ON" : "OFF", InpMaxCostPctOfTP);
      lines[7] = "Macro Bias: " + g_ctx[0].lastBias;
      lines[8] = StringFormat("Diag: Bars=%I64d SpBlk=%I64d CostBlk=%I64d Sig=%I64d OK=%I64d Snap=%I64d Trail=%I64d Re=%I64d",
                              g_ctx[0].cntBars, g_ctx[0].cntSpreadBlock, g_ctx[0].cntCostBlock, g_ctx[0].cntSignals,
                              g_ctx[0].cntOrdersOk, g_ctx[0].cntNearestSnaps, g_ctx[0].cntTrailMods, g_ctx[0].cntReEntries);
   }
   else
   {
      long totBars = 0, totSync = 0, totSp = 0, totCost = 0, totSig = 0, totOk = 0, totFail = 0, totTr = 0, totRe = 0, totSnap = 0;
      for(int i = 0; i < g_ctxCount; i++)
      {
         totBars += g_ctx[i].cntBars; totSync += g_ctx[i].cntSyncWait;
         totSp += g_ctx[i].cntSpreadBlock; totCost += g_ctx[i].cntCostBlock;
         totSig += g_ctx[i].cntSignals; totOk += g_ctx[i].cntOrdersOk; totFail += g_ctx[i].cntOrdersFail;
         totTr += g_ctx[i].cntTrailMods; totRe += g_ctx[i].cntReEntries; totSnap += g_ctx[i].cntNearestSnaps;
      }
      lines[1] = StringFormat("Portfolio Universal Mode: %d Active Symbols | Tier: %s (%.0f%%) | Mult: x%.2f", g_ctxCount, hTier, hReinv, hMult);
      lines[2] = StringFormat("Per-Pair TP/SL + NearTP | $%.2f/lot Rules 1-4 | Acct Cap: %d | Ccy Cap: %d", InpCommissionPerLot, InpMaxAccountOpenTrades, InpMaxPerCurrencySlots);
      lines[3] = StringFormat("Open Account Slots: %d/%d | Daily Loss Cap: %.1f%% | Target: %.1f%% | DD Throttle: %.2fx", acctOpen, InpMaxAccountOpenTrades, InpMaxDailyLossPct, InpDailyProfitTargetPct, ddScale);
      lines[4] = StringFormat("Today PnL: %+.2f%% | Equity: %.2f | Peak: %.2f | Free Margin: %.2f", todayPct, AccountInfoDouble(ACCOUNT_EQUITY), g_peakEquity, AccountInfoDouble(ACCOUNT_MARGIN_FREE));
      lines[5] = StringFormat("Chart (%s): Spread=%.2fp | Comm=%.2fp | ATR=%.2fp (cap %.1fp)", g_ctx[0].sym, g_ctx[0].lastSpreadPips, g_ctx[0].lastCommPips, g_ctx[0].lastAtrPips, g_ctx[0].lastMaxAtrCap);
      lines[6] = StringFormat("Totals: Bars=%I64d Sync=%I64d SpBlk=%I64d CostBlk=%I64d", totBars, totSync, totSp, totCost);
      lines[7] = StringFormat("Sig=%I64d OK=%I64d Fail=%I64d Snap=%I64d Trail=%I64d ReEnt=%I64d", totSig, totOk, totFail, totSnap, totTr, totRe);
      lines[8] = "Chart Bias: " + g_ctx[0].lastBias;
   }
   lines[9]  = StringFormat("Broker Clock: GMT%+dh (%02d:%02d srv) | Rollover: %s | Universal: %s | Acct: %s",
                            g_lastBrokerOffsetH, srvH, srvM, rollTxt, InpUniversalSymbolMode ? "ON" : "OFF", IsCentAccount() ? "CENT" : AccountInfoString(ACCOUNT_CURRENCY));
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

//+------------------------------------------------------------------+
//| Initialization & Deinitialization                                |
//+------------------------------------------------------------------+
bool InitContext(SymbolContext &ctx, const string sym)
{
   ctx.sym = sym;
   ctx.pipSize = CalcPipSize(sym);
   LoadSymbolConfig(sym, ctx.cfg);

   // Pre-warm MTF series caches
   iTime(sym, PERIOD_M1, 0);
   iTime(sym, PERIOD_M3, 0);
   iTime(sym, PERIOD_M15, 0);
   iTime(sym, PERIOD_M30, 0);

   ctx.hM30Fast = iMA(sym, PERIOD_M30, ctx.cfg.m30Fast, 0, MODE_EMA, PRICE_CLOSE);
   ctx.hM30Slow = iMA(sym, PERIOD_M30, ctx.cfg.m30Slow, 0, MODE_EMA, PRICE_CLOSE);
   ctx.hM15Fast = iMA(sym, PERIOD_M15, ctx.cfg.m15Fast, 0, MODE_EMA, PRICE_CLOSE);
   ctx.hM15Slow = iMA(sym, PERIOD_M15, ctx.cfg.m15Slow, 0, MODE_EMA, PRICE_CLOSE);
   ctx.hM15Atr  = iATR(sym, PERIOD_M15, 14);
   ctx.hM3Atr   = iATR(sym, PERIOD_M3, 14);
   ctx.hM3Rsi   = iRSI(sym, PERIOD_M3, 9, PRICE_CLOSE);
   ctx.hM3Slow  = iMA(sym, PERIOD_M3, ctx.cfg.m3Slow, 0, MODE_EMA, PRICE_CLOSE);
   ctx.hM1Rsi   = iRSI(sym, PERIOD_M1, 9, PRICE_CLOSE);

   ctx.lastM1BarTime = 0; ctx.lastM3BarTime = 0; ctx.lastEntryTime = 0; ctx.lastExitTime = 0;
   ctx.initServerTime = TimeCurrent(); ctx.lastProcessedDeal = 0; ctx.lastProfitExitTime = 0; ctx.lastProfitDir = 0; ctx.reEntryChain = 0;
   ctx.testerSpreadChecked = false; ctx.permWarned = false; ctx.minLotWarned = false;
   ctx.cntBars = 0; ctx.cntSyncWait = 0; ctx.cntSpreadBlock = 0; ctx.cntCostBlock = 0; ctx.cntAtrBlock = 0; ctx.cntShockBlock = 0;
   ctx.cntSignals = 0; ctx.cntOrdersOk = 0; ctx.cntOrdersFail = 0; ctx.cntTrailMods = 0; ctx.cntReEntries = 0; ctx.cntNearestSnaps = 0;
   ctx.lastRetcode = 0; ctx.lastRetDesc = ""; ctx.lastBias = "Syncing...";
   ctx.lastSpreadPips = 0.0; ctx.lastCommPips = 0.0; ctx.lastAtrPips = 0.0; ctx.lastMaxAtrCap = ctx.cfg.m3MaxAtr; ctx.lastEr = 0.0;

   if(ctx.hM30Fast == INVALID_HANDLE || ctx.hM30Slow == INVALID_HANDLE ||
      ctx.hM15Fast == INVALID_HANDLE || ctx.hM15Slow == INVALID_HANDLE ||
      ctx.hM15Atr  == INVALID_HANDLE || ctx.hM3Atr   == INVALID_HANDLE ||
      ctx.hM3Rsi   == INVALID_HANDLE || ctx.hM3Slow  == INVALID_HANDLE ||
      ctx.hM1Rsi   == INVALID_HANDLE)
   {
      PrintFormat("[Apex v12.00] Failed to create indicator handles for %s (err=%d).", sym, GetLastError());
      return false;
   }
   return true;
}

int OnInit()
{
   g_trade.SetExpertMagicNumber(InpMagicNumber);
   g_trade.SetDeviationInPoints(InpSlippagePoints);
   g_trade.SetTypeFillingBySymbol(_Symbol);

   if(_Period != PERIOD_M1)
      PrintFormat("[Apex v12.00] WARNING: Chart timeframe is %s! Attach/run Strategy Tester on PERIOD_M1 for exact backtest parity.", EnumToString(_Period));

   ArrayResize(g_ctx, 0);
   g_ctxCount = 0;

   string customList = InpCustomSymbolsList;
   StringTrimLeft(customList);
   StringTrimRight(customList);

   if(StringLen(customList) > 0)
   {
      string rawSyms[];
      int nRaw = StringSplit(customList, ',', rawSyms);
      if(nRaw > 0)
      {
         ArrayResize(g_ctx, nRaw);
         for(int i = 0; i < nRaw; i++)
         {
            string tok = rawSyms[i];
            StringTrimLeft(tok);
            StringTrimRight(tok);
            if(StringLen(tok) == 0) continue;
            string resolved = ResolveBrokerSymbol(tok);
            if(StringLen(resolved) == 0)
            {
               PrintFormat("[Apex v12.00] Custom symbol skip: '%s' not found on broker.", tok);
               continue;
            }
            bool dup = false;
            for(int j = 0; j < g_ctxCount; j++)
               if(g_ctx[j].sym == resolved) { dup = true; break; }
            if(dup) continue;
            if(InitContext(g_ctx[g_ctxCount], resolved))
               g_ctxCount++;
         }
         ArrayResize(g_ctx, g_ctxCount);
      }
      if(g_ctxCount == 0)
      {
         Print("[Apex v12.00] Custom symbol list matched 0 broker symbols; falling back to chart symbol.");
         ArrayResize(g_ctx, 1);
         if(!InitContext(g_ctx[0], _Symbol)) return INIT_FAILED;
         g_ctxCount = 1;
      }
   }
   else if(InpPortfolioAll14Pairs)
   {
      ArrayResize(g_ctx, 14);
      for(int i = 0; i < 14; i++)
      {
         string resolved = ResolveBrokerSymbol(g_canonSymbols[i]);
         if(StringLen(resolved) == 0)
         {
            PrintFormat("[Apex v12.00] Portfolio skip: canonical pair %s not found on broker.", g_canonSymbols[i]);
            continue;
         }
         // Avoid duplicates
         bool dup = false;
         for(int j = 0; j < g_ctxCount; j++)
            if(g_ctx[j].sym == resolved) { dup = true; break; }
         if(dup) continue;
         if(InitContext(g_ctx[g_ctxCount], resolved))
            g_ctxCount++;
      }
      ArrayResize(g_ctx, g_ctxCount);
      if(g_ctxCount == 0)
      {
         Print("[Apex v12.00] Portfolio mode failed to initialize any symbols; falling back to chart symbol.");
         ArrayResize(g_ctx, 1);
         if(!InitContext(g_ctx[0], _Symbol)) return INIT_FAILED;
         g_ctxCount = 1;
      }
   }
   else
   {
      ArrayResize(g_ctx, 1);
      if(!InitContext(g_ctx[0], _Symbol)) return INIT_FAILED;
      g_ctxCount = 1;
   }

   double eq = AccountInfoDouble(ACCOUNT_EQUITY);
   g_baseCapital = (InpBaseCapital > 0.0) ? InpBaseCapital : (eq > 0.0 ? eq : AccountInfoDouble(ACCOUNT_BALANCE));
   g_peakEquity  = (eq > 0.0) ? eq : AccountInfoDouble(ACCOUNT_BALANCE);
   g_dayStartEquity = (eq > 0.0) ? eq : AccountInfoDouble(ACCOUNT_BALANCE);
   g_selfTestDone = false;

   MqlDateTime initEff;
   GetEffectiveTradingTime(initEff, g_lastBrokerOffsetH, g_lastBrokerMinOfDay);

   if(!MQLInfoInteger(MQL_TESTER))
   {
      EventSetTimer(1);
      g_timerActive = true;
   }

   g_lastStatus = StringFormat("Ready (%d symbol%s active)", g_ctxCount, (g_ctxCount > 1 ? "s" : ""));
   PrintFormat("[Apex v12.00] Initialized | Symbols=%d | Primary=%s | Preset=%s | Risk=%.2f%% | Comm=$%.2f/lot | CcyCap=%d | DDThrottle=%s | TimeMode=%d (GMT%+dh) | Universal=%s | Base=%.2f | ExecMode=%d | FillMask=%d | PipSize=%.5f",
               g_ctxCount, g_ctx[0].sym, g_ctx[0].cfg.presetName, g_ctx[0].cfg.riskPct, InpCommissionPerLot,
               InpMaxPerCurrencySlots, (InpUseDdThrottle ? "ON" : "OFF"), (int)InpTimeMode, g_lastBrokerOffsetH,
               (InpUniversalSymbolMode ? "ON" : "OFF"), g_baseCapital,
               (int)SymbolInfoInteger(g_ctx[0].sym, SYMBOL_TRADE_EXEMODE),
               (int)SymbolInfoInteger(g_ctx[0].sym, SYMBOL_FILLING_MODE), g_ctx[0].pipSize);
   return INIT_SUCCEEDED;
}

void OnDeinit(const int reason)
{
   if(g_timerActive) { EventKillTimer(); g_timerActive = false; }

   PrintFormat("=== [Apex v12.00] Diagnostic Summary (reason=%d, symbols=%d) ===", reason, g_ctxCount);
   for(int i = 0; i < g_ctxCount; i++)
   {
      PrintFormat("  %s | Bars=%I64d SyncWait=%I64d SpreadBlk=%I64d CostBlk=%I64d AtrBlk=%I64d ShockBlk=%I64d Signals=%I64d OrdersOK=%I64d OrdersFail=%I64d TrailMods=%I64d ReEntry=%I64d LastRC=%u (%s)",
                  g_ctx[i].sym, g_ctx[i].cntBars, g_ctx[i].cntSyncWait, g_ctx[i].cntSpreadBlock, g_ctx[i].cntCostBlock,
                  g_ctx[i].cntAtrBlock, g_ctx[i].cntShockBlock, g_ctx[i].cntSignals,
                  g_ctx[i].cntOrdersOk, g_ctx[i].cntOrdersFail, g_ctx[i].cntTrailMods, g_ctx[i].cntReEntries,
                  g_ctx[i].lastRetcode, g_ctx[i].lastRetDesc);
      if(g_ctx[i].hM30Fast != INVALID_HANDLE) IndicatorRelease(g_ctx[i].hM30Fast);
      if(g_ctx[i].hM30Slow != INVALID_HANDLE) IndicatorRelease(g_ctx[i].hM30Slow);
      if(g_ctx[i].hM15Fast != INVALID_HANDLE) IndicatorRelease(g_ctx[i].hM15Fast);
      if(g_ctx[i].hM15Slow != INVALID_HANDLE) IndicatorRelease(g_ctx[i].hM15Slow);
      if(g_ctx[i].hM15Atr  != INVALID_HANDLE) IndicatorRelease(g_ctx[i].hM15Atr);
      if(g_ctx[i].hM3Atr   != INVALID_HANDLE) IndicatorRelease(g_ctx[i].hM3Atr);
      if(g_ctx[i].hM3Rsi   != INVALID_HANDLE) IndicatorRelease(g_ctx[i].hM3Rsi);
      if(g_ctx[i].hM3Slow  != INVALID_HANDLE) IndicatorRelease(g_ctx[i].hM3Slow);
      if(g_ctx[i].hM1Rsi   != INVALID_HANDLE) IndicatorRelease(g_ctx[i].hM1Rsi);
   }
   ObjectsDeleteAll(0, "ApexHUD_");
}

//+------------------------------------------------------------------+
//| Per-Symbol Evaluation Engine (Sync-Safe, Zero Lookahead)         |
//+------------------------------------------------------------------+
void EvaluateSymbol(SymbolContext &ctx, const MqlDateTime &effTime, int brokerMinOfDay, double dailyPnl, double todayPct)
{
   datetime m1BarOpen = iTime(ctx.sym, PERIOD_M1, 0);
   if(m1BarOpen == 0 || m1BarOpen == ctx.lastM1BarTime) return;

   double ask = SymbolInfoDouble(ctx.sym, SYMBOL_ASK);
   double bid = SymbolInfoDouble(ctx.sym, SYMBOL_BID);
   if(ask <= 0.0 || bid <= 0.0 || ctx.pipSize <= 0.0)
   {
      ctx.cntSyncWait++;
      return;
   }
   double spreadPips = (ask - bid) / ctx.pipSize;
   ctx.lastSpreadPips = spreadPips;

   // Tester weekend "Spread: Current" auto-adapt (only when user leaves InpMaxSpreadPips = 0 Auto)
   if(MQLInfoInteger(MQL_TESTER) && !ctx.testerSpreadChecked)
   {
      ctx.testerSpreadChecked = true;
      if(InpMaxSpreadPips == 0.0 && ctx.cfg.maxSpreadPips > 0.0 && spreadPips > ctx.cfg.maxSpreadPips)
      {
         double initSpreadPips = spreadPips;
         double adapted = MathMin(25.0, initSpreadPips * 1.25);
         PrintFormat("[Apex v12.00] TESTER SPREAD AUTO-ADAPT %s: initial spread %.2fp > auto cap %.2fp -> raised cap to %.2fp (Tip: use fixed 6-15 pts ECN spread in Tester for realistic results).",
                     ctx.sym, initSpreadPips, ctx.cfg.maxSpreadPips, adapted);
         ctx.cfg.maxSpreadPips = adapted;
      }
   }

   // Sync-safe MTF indicator verification BEFORE locking ctx.lastM1BarTime!
   int s30 = GetLastClosedBarShiftForSymbol(ctx.sym, PERIOD_M30, m1BarOpen);
   int s15 = GetLastClosedBarShiftForSymbol(ctx.sym, PERIOD_M15, m1BarOpen);
   int s3  = GetLastClosedBarShiftForSymbol(ctx.sym, PERIOD_M3,  m1BarOpen);
   if(s30 < 0 || s15 < 0 || s3 < 0)
   {
      ctx.cntSyncWait++;
      g_lastStatus = "Syncing MTF History (" + ctx.sym + ")...";
      return;
   }

   double m3Atr = 0.0, m30Ef = 0.0, m30Es = 0.0, m30EfPrev = 0.0;
   double m15Ef = 0.0, m15Es = 0.0, m15Atr = 0.0, m15Er = 0.0;
   double m3Rsi = 50.0, m3RsiPrev = 50.0, m1Rsi1 = 50.0, m1Rsi2 = 50.0;

   if(!CopyOne(ctx.hM3Atr,   0, s3, m3Atr)     ||
      !CopyOne(ctx.hM30Fast, 0, s30, m30Ef)    ||
      !CopyOne(ctx.hM30Slow, 0, s30, m30Es)    ||
      !CopyOne(ctx.hM30Fast, 0, s30 + 3, m30EfPrev) ||
      !CopyOne(ctx.hM15Fast, 0, s15, m15Ef)    ||
      !CopyOne(ctx.hM15Slow, 0, s15, m15Es)    ||
      !CopyOne(ctx.hM15Atr,  0, s15, m15Atr)   ||
      !CopyOne(ctx.hM3Rsi,   0, s3, m3Rsi)     ||
      !CopyOne(ctx.hM3Rsi,   0, s3 + 1, m3RsiPrev) ||
      !CopyOne(ctx.hM1Rsi,   0, 1, m1Rsi1)     ||
      !CopyOne(ctx.hM1Rsi,   0, 2, m1Rsi2)     ||
      !CalcEfficiencyRatioForSymbol(ctx.sym, PERIOD_M15, s15, 10, m15Er) ||
      m15Atr <= 0.0)
   {
      ctx.cntSyncWait++;
      g_lastStatus = "Syncing Indicators (" + ctx.sym + ")...";
      return; // Do NOT lock lastM1BarTime; retry on next tick or OnTimer!
   }

   // All MTF data ready -> lock this M1 bar now
   ctx.lastM1BarTime = m1BarOpen;
   ctx.cntBars++;
   SyncClosedDealHistory(ctx, m1BarOpen);

   double m3AtrPips = m3Atr / ctx.pipSize;
   double m3C       = iClose(ctx.sym, PERIOD_M3, s3);
   double effMaxAtrPips = ctx.cfg.m3MaxAtr;
   if(ctx.cfg.m3MaxAtrBps > 0.0 && m3C > 0.0)
   {
      double bpsPips = (m3C * ctx.cfg.m3MaxAtrBps * 0.0001) / ctx.pipSize;
      if(bpsPips > effMaxAtrPips) effMaxAtrPips = bpsPips;
   }
   ctx.lastAtrPips   = m3AtrPips;
   ctx.lastMaxAtrCap = effMaxAtrPips;
   ctx.lastEr        = m15Er;
   ctx.lastBias      = (m30Ef > m30Es) ? StringFormat("BULLISH (M30 EMA%d>%d)", ctx.cfg.m30Fast, ctx.cfg.m30Slow)
                       : ((m30Ef < m30Es) ? StringFormat("BEARISH (M30 EMA%d<%d)", ctx.cfg.m30Fast, ctx.cfg.m30Slow) : "NEUTRAL");

   int openCount = 0, riskOpenCount = 0, openDir = 0;
   bool dummyClose = false;
   InspectOpenSlotsForSymbol(ctx.sym, openCount, riskOpenCount, openDir, 0.0, 0.0, dummyClose);
   int acctOpen = CountAccountOpenTrades();
   if(openCount == 0 && ctx.lastExitTime == 0) ctx.lastExitTime = m1BarOpen - 86400;

   int baseMaxPos = ctx.cfg.maxPositions;
   bool allOpenRf = (openCount > 0 && riskOpenCount == 0);
   int effMaxPos = (ctx.cfg.useReEntry && allOpenRf) ? MathMin(8, baseMaxPos + 1) : baseMaxPos;
   int reWin = (ctx.cfg.reEntryWindowBars > 0) ? ctx.cfg.reEntryWindowBars : 90;
   bool inReEntryWindow = (ctx.cfg.useReEntry && ctx.reEntryChain < 2) &&
                          (allOpenRf || (openCount == 0 && ctx.lastProfitExitTime > 0 && (int)((m1BarOpen - ctx.lastProfitExitTime) / 60) <= reWin));

   datetime closedM3Time = iTime(ctx.sym, PERIOD_M3, s3);
   if(!ctx.cfg.evalEveryM1)
   {
      if(closedM3Time == ctx.lastM3BarTime) return;
      ctx.lastM3BarTime = closedM3Time;
   }

   if(openCount >= effMaxPos || riskOpenCount >= baseMaxPos) { g_lastStatus = "Max Symbol Slots Filled"; return; }
   if(InpMaxAccountOpenTrades > 0 && acctOpen >= InpMaxAccountOpenTrades) { g_lastStatus = "Max Account Slots Filled"; return; }

   bool isCrypto = IsCryptoSymbol(ctx.sym);
   if(!isCrypto && (effTime.day_of_week == 6 || (effTime.day_of_week == 5 && effTime.hour >= 21)))
   { g_lastStatus = "Weekend Rollover Guard"; return; }
   if(!isCrypto && IsInRolloverWindow(brokerMinOfDay))
   { g_lastStatus = "Broker Rollover Pause"; return; }
   if(!isCrypto && !IsBrokerSessionOpen(ctx.sym, TimeCurrent()))
   { g_lastStatus = "Broker Market Closed"; return; }
   if(!IsInUtcSession(effTime.hour, ctx.cfg.sessStartUtc, ctx.cfg.sessEndUtc))
   { g_lastStatus = "Outside Session Hours"; return; }
   if(!IsCurrencyExposureAllowed(ctx.sym))
   { g_lastStatus = "Currency Exposure Cap"; return; }

   if(ctx.cfg.maxSpreadPips > 0.0 && spreadPips > ctx.cfg.maxSpreadPips)
   {
      ctx.cntSpreadBlock++;
      g_lastStatus = StringFormat("Spread Guard (%s %.2fp > %.1fp)", ctx.sym, spreadPips, ctx.cfg.maxSpreadPips);
      return;
   }
   int reqSpacing = inReEntryWindow ? 1 : ctx.cfg.minSpacingBars;
   if(ctx.lastEntryTime > 0 && (int)((m1BarOpen - ctx.lastEntryTime) / 60) < reqSpacing) { g_lastStatus = "Slot Spacing Active"; return; }
   if(openCount == 0 && !inReEntryWindow && ctx.cfg.cooldownBars > 0 && ctx.lastExitTime > 0 && (int)((m1BarOpen - ctx.lastExitTime) / 60) < ctx.cfg.cooldownBars) { g_lastStatus = "Cooldown Active"; return; }

   if(InpMaxDailyLossPct > 0.0 && g_dayStartEquity > 0.0 && dailyPnl <= -g_dayStartEquity * (InpMaxDailyLossPct / 100.0))
   { g_lastStatus = "Daily Loss Breaker Tripped"; return; }
   if(InpDailyProfitTargetPct > 0.0 && g_dayStartEquity > 0.0 && dailyPnl >= g_dayStartEquity * (InpDailyProfitTargetPct / 100.0))
   { g_lastStatus = "Daily Profit Target Locked"; return; }

   if((ctx.cfg.m3MinAtr > 0.0 && m3AtrPips < ctx.cfg.m3MinAtr) ||
      (effMaxAtrPips > 0.0 && m3AtrPips > effMaxAtrPips))
   {
      ctx.cntAtrBlock++;
      g_lastStatus = StringFormat("M3 ATR Gate (%s %.2fp vs cap %.1fp)", ctx.sym, m3AtrPips, effMaxAtrPips);
      return;
   }

   double m30C  = iClose(ctx.sym, PERIOD_M30, s30);
   double m15C  = iClose(ctx.sym, PERIOD_M15, s15);
   double m3O   = iOpen(ctx.sym, PERIOD_M3, s3);
   double m3H   = iHigh(ctx.sym, PERIOD_M3, s3);
   double m3L   = iLow(ctx.sym, PERIOD_M3, s3);
   double m3Cpr = iClose(ctx.sym, PERIOD_M3, s3 + 1);
   double m30SlopePips = (m30Ef - m30EfPrev) / ctx.pipSize;

   double o1 = iOpen(ctx.sym, PERIOD_M1, 1);
   double h1 = iHigh(ctx.sym, PERIOD_M1, 1);
   double l1 = iLow(ctx.sym, PERIOD_M1, 1);
   double c1 = iClose(ctx.sym, PERIOD_M1, 1);
   double rng1 = h1 - l1;
   if(rng1 <= 1e-12) return;
   double effMaxM1Range = ctx.cfg.m1MaxRangePips;
   if(effMaxM1Range > 0.0 && effMaxAtrPips > 0.0 && effMaxAtrPips * 2.0 > effMaxM1Range)
      effMaxM1Range = effMaxAtrPips * 2.0;
   if(effMaxM1Range > 0.0 && (rng1 / ctx.pipSize) > effMaxM1Range)
   {
      ctx.cntShockBlock++;
      g_lastStatus = "M1 Shock Range Guard";
      return;
   }
   if(ctx.cfg.m1MinBody > 0.0 && (MathAbs(c1 - o1) / rng1) < ctx.cfg.m1MinBody) return;

   bool m1Bull = (c1 > o1 && m1Rsi1 >= m1Rsi2 && (!ctx.cfg.m1MicroBreak || c1 > iHigh(ctx.sym, PERIOD_M1, 2)));
   bool m1Bear = (c1 < o1 && m1Rsi1 <= m1Rsi2 && (!ctx.cfg.m1MicroBreak || c1 < iLow(ctx.sym, PERIOD_M1, 2)));

   int sig = 0;
   string setupTag = "";

   // 1. CalmSnap
   if(ctx.cfg.entryMode == MODE_CALMSNAP || ctx.cfg.entryMode == MODE_HYBRID ||
      ctx.cfg.entryMode == MODE_SNAP_RANGE || ctx.cfg.entryMode == MODE_ALLWEATHER)
   {
      if(m15Er <= ctx.cfg.m15MaxEr)
      {
         if(m30Ef > m30Es && m30SlopePips >= ctx.cfg.m30MinSlope &&
            m15Ef >= m15Es - ctx.cfg.m15TolAtr * m15Atr &&
            m3C < m15Ef - ctx.cfg.m3StretchAtr * m15Atr &&
            (ctx.cfg.m3MaxStretchAtr <= 0.0 || m3C >= m15Ef - ctx.cfg.m3MaxStretchAtr * m15Atr) &&
            m3Rsi <= ctx.cfg.m3RsiExtreme && m3C > m3O && m1Bull)
         { sig = 1; setupTag = "CalmSnap"; }
         else if(m30Ef < m30Es && m30SlopePips <= -ctx.cfg.m30MinSlope &&
                 m15Ef <= m15Es + ctx.cfg.m15TolAtr * m15Atr &&
                 m3C > m15Ef + ctx.cfg.m3StretchAtr * m15Atr &&
                 (ctx.cfg.m3MaxStretchAtr <= 0.0 || m3C <= m15Ef + ctx.cfg.m3MaxStretchAtr * m15Atr) &&
                 m3Rsi >= (100.0 - ctx.cfg.m3RsiExtreme) && m3C < m3O && m1Bear)
         { sig = -1; setupTag = "CalmSnap"; }
      }
   }

   // 2. ImpulseBO
   if(sig == 0 && (ctx.cfg.entryMode == MODE_IMPULSEBO || ctx.cfg.entryMode == MODE_HYBRID || ctx.cfg.entryMode == MODE_ALLWEATHER))
   {
      if(m15Er >= ctx.cfg.m15MinEr)
      {
         int L = MathMax(5, ctx.cfg.m3Donchian);
         double maxH = -1e18, minL = 1e18;
         for(int k = 1; k <= L; k++)
         {
            double kh = iHigh(ctx.sym, PERIOD_M3, s3 + k);
            double kl = iLow(ctx.sym, PERIOD_M3, s3 + k);
            if(kh > maxH) maxH = kh;
            if(kl < minL) minL = kl;
         }
         if(ctx.cfg.m3MaxBoxAtr <= 0.0 || (maxH - minL) <= ctx.cfg.m3MaxBoxAtr * m15Atr)
         {
            if(m30C > m30Ef && m30Ef > m30Es && m15C > m15Ef && m15Ef > m15Es &&
               m3Cpr <= maxH && m3C > maxH && (!ctx.cfg.evalEveryM1 || c1 > maxH) && m1Bull)
            { sig = 1; setupTag = "ImpulseBO"; }
            else if(m30C < m30Ef && m30Ef < m30Es && m15C < m15Ef && m15Ef < m15Es &&
                    m3Cpr >= minL && m3C < minL && (!ctx.cfg.evalEveryM1 || c1 < minL) && m1Bear)
            { sig = -1; setupTag = "ImpulseBO"; }
         }
      }
   }

   // 3. Trend-Guarded RangeRevert
   if(sig == 0 && (ctx.cfg.entryMode == MODE_SNAP_RANGE || ctx.cfg.entryMode == MODE_ALLWEATHER))
   {
      if(m15Er <= ctx.cfg.rangeMaxEr)
      {
         if((!ctx.cfg.rangeTrendGuard || (m30Ef >= m30Es - 0.25 * m15Atr && m30SlopePips >= -0.30)) &&
            m3C < m15Ef - ctx.cfg.rangeStretchAtr * m15Atr &&
            (ctx.cfg.m3MaxStretchAtr <= 0.0 || m3C >= m15Ef - ctx.cfg.m3MaxStretchAtr * m15Atr) &&
            m3Rsi <= ctx.cfg.m3RsiExtreme && m3C > m3O && m1Bull)
         { sig = 1; setupTag = "RangeRevert"; }
         else if((!ctx.cfg.rangeTrendGuard || (m30Ef <= m30Es + 0.25 * m15Atr && m30SlopePips <= 0.30)) &&
                 m3C > m15Ef + ctx.cfg.rangeStretchAtr * m15Atr &&
                 (ctx.cfg.m3MaxStretchAtr <= 0.0 || m3C <= m15Ef + ctx.cfg.m3MaxStretchAtr * m15Atr) &&
                 m3Rsi >= (100.0 - ctx.cfg.m3RsiExtreme) && m3C < m3O && m1Bear)
         { sig = -1; setupTag = "RangeRevert"; }
      }
   }

   // 4. WickSnap & Wick+Range
   if(sig == 0 && (ctx.cfg.entryMode == MODE_WICKSNAP || ctx.cfg.entryMode == MODE_WICK_RANGE))
   {
      double m3LPrev = iLow(ctx.sym, PERIOD_M3, s3 + 1);
      double m3HPrev = iHigh(ctx.sym, PERIOD_M3, s3 + 1);
      double m3LMin  = (m3L < m3LPrev) ? m3L : m3LPrev;
      double m3HMax  = (m3H > m3HPrev) ? m3H : m3HPrev;
      double m3RsiMin = (m3Rsi < m3RsiPrev) ? m3Rsi : m3RsiPrev;
      double m3RsiMax = (m3Rsi > m3RsiPrev) ? m3Rsi : m3RsiPrev;
      if(m15Er <= ctx.cfg.m15MaxEr)
      {
         if(m30Ef > m30Es && m30SlopePips >= ctx.cfg.m30MinSlope &&
            m15Ef >= m15Es - ctx.cfg.m15TolAtr * m15Atr &&
            m3LMin < m15Ef - ctx.cfg.m3StretchAtr * m15Atr &&
            (ctx.cfg.m3MaxStretchAtr <= 0.0 || m3C >= m15Ef - ctx.cfg.m3MaxStretchAtr * m15Atr) &&
            m3RsiMin <= ctx.cfg.m3RsiExtreme && m3C > m3O && m1Bull)
         { sig = 1; setupTag = "WickSnap"; }
         else if(m30Ef < m30Es && m30SlopePips <= -ctx.cfg.m30MinSlope &&
                 m15Ef <= m15Es + ctx.cfg.m15TolAtr * m15Atr &&
                 m3HMax > m15Ef + ctx.cfg.m3StretchAtr * m15Atr &&
                 (ctx.cfg.m3MaxStretchAtr <= 0.0 || m3C <= m15Ef + ctx.cfg.m3MaxStretchAtr * m15Atr) &&
                 m3RsiMax >= (100.0 - ctx.cfg.m3RsiExtreme) && m3C < m3O && m1Bear)
         { sig = -1; setupTag = "WickSnap"; }
      }
      if(sig == 0 && ctx.cfg.entryMode == MODE_WICK_RANGE && m15Er <= ctx.cfg.rangeMaxEr)
      {
         if((!ctx.cfg.rangeTrendGuard || (m30Ef >= m30Es - 0.25 * m15Atr && m30SlopePips >= -0.30)) &&
            m3LMin < m15Ef - ctx.cfg.rangeStretchAtr * m15Atr &&
            (ctx.cfg.m3MaxStretchAtr <= 0.0 || m3C >= m15Ef - ctx.cfg.m3MaxStretchAtr * m15Atr) &&
            m3RsiMin <= ctx.cfg.m3RsiExtreme && m3C > m3O && m1Bull)
         { sig = 1; setupTag = "RangeRevert"; }
         else if((!ctx.cfg.rangeTrendGuard || (m30Ef <= m30Es + 0.25 * m15Atr && m30SlopePips <= 0.30)) &&
                 m3HMax > m15Ef + ctx.cfg.rangeStretchAtr * m15Atr &&
                 (ctx.cfg.m3MaxStretchAtr <= 0.0 || m3C <= m15Ef + ctx.cfg.m3MaxStretchAtr * m15Atr) &&
                 m3RsiMax >= (100.0 - ctx.cfg.m3RsiExtreme) && m3C < m3O && m1Bear)
         { sig = -1; setupTag = "RangeRevert"; }
      }
   }

   // 5. TrendPulse 24/5
   if(sig == 0 && ctx.cfg.entryMode == MODE_TREND_PULSE)
   {
      if(m15Er <= ctx.cfg.m15MaxEr)
      {
         if(m30Ef > m30Es && (ctx.cfg.m30MinSlope <= 0.0 || m30SlopePips >= ctx.cfg.m30MinSlope) &&
            m15Ef >= m15Es - ctx.cfg.m15TolAtr * m15Atr &&
            m3C < m15Ef - ctx.cfg.m3StretchAtr * m15Atr &&
            (ctx.cfg.m3MaxStretchAtr <= 0.0 || m3C >= m15Ef - ctx.cfg.m3MaxStretchAtr * m15Atr) &&
            m3Rsi <= ctx.cfg.m3RsiExtreme && m3C > m3O && m1Bull)
         { sig = 1; setupTag = "CalmSnap"; }
         else if(m30Ef < m30Es && (ctx.cfg.m30MinSlope <= 0.0 || m30SlopePips <= -ctx.cfg.m30MinSlope) &&
                 m15Ef <= m15Es + ctx.cfg.m15TolAtr * m15Atr &&
                 m3C > m15Ef + ctx.cfg.m3StretchAtr * m15Atr &&
                 (ctx.cfg.m3MaxStretchAtr <= 0.0 || m3C <= m15Ef + ctx.cfg.m3MaxStretchAtr * m15Atr) &&
                 m3Rsi >= (100.0 - ctx.cfg.m3RsiExtreme) && m3C < m3O && m1Bear)
         { sig = -1; setupTag = "CalmSnap"; }
      }
      if(sig == 0 && m15Er <= ctx.cfg.rangeMaxEr)
      {
         if((!ctx.cfg.rangeTrendGuard || (m30Ef >= m30Es - 0.25 * m15Atr && m30SlopePips >= -0.30)) &&
            m3C < m15Ef - ctx.cfg.rangeStretchAtr * m15Atr &&
            (ctx.cfg.m3MaxStretchAtr <= 0.0 || m3C >= m15Ef - ctx.cfg.m3MaxStretchAtr * m15Atr) &&
            m3Rsi <= ctx.cfg.m3RsiExtreme && m3C > m3O && m1Bull)
         { sig = 1; setupTag = "RangeRevert"; }
         else if((!ctx.cfg.rangeTrendGuard || (m30Ef <= m30Es + 0.25 * m15Atr && m30SlopePips <= 0.30)) &&
                 m3C > m15Ef + ctx.cfg.rangeStretchAtr * m15Atr &&
                 (ctx.cfg.m3MaxStretchAtr <= 0.0 || m3C <= m15Ef + ctx.cfg.m3MaxStretchAtr * m15Atr) &&
                 m3Rsi >= (100.0 - ctx.cfg.m3RsiExtreme) && m3C < m3O && m1Bear)
         { sig = -1; setupTag = "RangeRevert"; }
      }
      if(sig == 0 && m15Er >= 0.30 && m15Er <= 0.72)
      {
         double m3Es = 0.0;
         if(CopyOne(ctx.hM3Slow, 0, s3, m3Es))
         {
            if(m30C > m30Ef && m30Ef > m30Es && m15Ef > m15Es &&
               m3L <= m3Es && m3C > m15Es && m3Rsi <= 44.0 && m3C > m3O && m1Bull)
            { sig = 1; setupTag = "TrendPull"; }
            else if(m30C < m30Ef && m30Ef < m30Es && m15Ef < m15Es &&
                    m3H >= m3Es && m3C < m15Es && m3Rsi >= 56.0 && m3C < m3O && m1Bear)
            { sig = -1; setupTag = "TrendPull"; }
         }
      }
   }

   bool usedReEntryPrivilege = inReEntryWindow &&
      ((allOpenRf && openCount >= baseMaxPos) || (ctx.lastEntryTime > 0 && (int)((m1BarOpen - ctx.lastEntryTime) / 60) < ctx.cfg.minSpacingBars));
   if(sig != 0 && usedReEntryPrivilege)
      setupTag = "ReEntry";

   // 6. Valid-Setup Continuation Re-Entry (only after profitable exit or while all open slots are risk-free)
   if(sig == 0 && inReEntryWindow && m15Atr > 0.0)
   {
      int allowDir = (openCount > 0) ? openDir : ctx.lastProfitDir;
      double zRe   = ctx.cfg.m3StretchAtr * 0.85;
      double zrRe  = ctx.cfg.rangeStretchAtr * 0.85;
      double rsiRe = ctx.cfg.m3RsiExtreme + 2.0;

      if(allowDir == 1 && m3C > m3O && m1Bull)
      {
         if(m30Ef > m30Es && m30SlopePips >= ctx.cfg.m30MinSlope &&
            m15Ef >= m15Es - ctx.cfg.m15TolAtr * m15Atr &&
            m15Er <= ctx.cfg.m15MaxEr &&
            m3L < m15Ef - zRe * m15Atr &&
            (ctx.cfg.m3MaxStretchAtr <= 0.0 || m3C >= m15Ef - ctx.cfg.m3MaxStretchAtr * m15Atr) &&
            m3Rsi <= rsiRe)
         { sig = 1; setupTag = "ReEntry"; }
         else if((ctx.cfg.entryMode == MODE_SNAP_RANGE || ctx.cfg.entryMode == MODE_ALLWEATHER ||
                  ctx.cfg.entryMode == MODE_WICK_RANGE || ctx.cfg.entryMode == MODE_TREND_PULSE) &&
                 m15Er <= ctx.cfg.rangeMaxEr &&
                 (!ctx.cfg.rangeTrendGuard || (m30Ef >= m30Es - 0.25 * m15Atr && m30SlopePips >= -0.30)) &&
                 m3L < m15Ef - zrRe * m15Atr &&
                 (ctx.cfg.m3MaxStretchAtr <= 0.0 || m3C >= m15Ef - ctx.cfg.m3MaxStretchAtr * m15Atr) &&
                 m3Rsi <= rsiRe)
         { sig = 1; setupTag = "ReEntry"; }
      }
      else if(allowDir == -1 && m3C < m3O && m1Bear)
      {
         if(m30Ef < m30Es && m30SlopePips <= -ctx.cfg.m30MinSlope &&
            m15Ef <= m15Es + ctx.cfg.m15TolAtr * m15Atr &&
            m15Er <= ctx.cfg.m15MaxEr &&
            m3H > m15Ef + zRe * m15Atr &&
            (ctx.cfg.m3MaxStretchAtr <= 0.0 || m3C <= m15Ef + ctx.cfg.m3MaxStretchAtr * m15Atr) &&
            m3Rsi >= (100.0 - rsiRe))
         { sig = -1; setupTag = "ReEntry"; }
         else if((ctx.cfg.entryMode == MODE_SNAP_RANGE || ctx.cfg.entryMode == MODE_ALLWEATHER ||
                  ctx.cfg.entryMode == MODE_WICK_RANGE || ctx.cfg.entryMode == MODE_TREND_PULSE) &&
                 m15Er <= ctx.cfg.rangeMaxEr &&
                 (!ctx.cfg.rangeTrendGuard || (m30Ef <= m30Es + 0.25 * m15Atr && m30SlopePips <= 0.30)) &&
                 m3H > m15Ef + zrRe * m15Atr &&
                 (ctx.cfg.m3MaxStretchAtr <= 0.0 || m3C <= m15Ef + ctx.cfg.m3MaxStretchAtr * m15Atr) &&
                 m3Rsi >= (100.0 - rsiRe))
         { sig = -1; setupTag = "ReEntry"; }
      }
   }

   if(sig == 0)
   {
      g_lastStatus = "Scanning 24/5 M1/M3/M15/M30";
      return;
   }

   ctx.cntSignals++;
   double entryRef = (sig == 1) ? ask : bid;
   double effMinDistPips = (setupTag == "ReEntry") ? (ctx.cfg.minSlotDistPips * 0.70) : ctx.cfg.minSlotDistPips;
   bool tooClose = false;
   InspectOpenSlotsForSymbol(ctx.sym, openCount, riskOpenCount, openDir, entryRef, effMinDistPips * ctx.pipSize, tooClose);
   allOpenRf = (openCount > 0 && riskOpenCount == 0);
   effMaxPos = (ctx.cfg.useReEntry && allOpenRf) ? MathMin(8, baseMaxPos + 1) : baseMaxPos;
   if(openCount >= effMaxPos || riskOpenCount >= baseMaxPos || (openCount > 0 && openDir != sig) || tooClose)
   {
      g_lastStatus = (openCount > 0 && openDir != sig) ? "Blocked Opposing Slot" : "Slot Spacing/Cap Guard";
      return;
   }

   ENUM_ORDER_TYPE ordTypeCheck = (sig == 1) ? ORDER_TYPE_BUY : ORDER_TYPE_SELL;
   if(openCount >= 1 && IsMinLotRiskOvershoot(ctx, ordTypeCheck, entryRef, ctx.cfg.slPips * ctx.pipSize))
   {
      g_lastStatus = "Min-Lot Risk Overshoot Cap (1 Slot)";
      return;
   }

   bool snappedTp = false;
   double effTpPips = CalcNearestTpPipsForSymbol(ctx, s3, sig, entryRef, (ask - bid), snappedTp);

   // Rule 3: Cost-to-TP Edge Guard -> reject trade if (spread + $7/lot comm) > 22% of effTpPips
   double commPips = CalcCommissionPips(ctx.sym, ctx.pipSize, entryRef);
   ctx.lastCommPips = commPips;
   if(InpMaxCostPctOfTP > 0.0 && effTpPips > 0.0 && (spreadPips + commPips) > effTpPips * (InpMaxCostPctOfTP / 100.0))
   {
      ctx.cntCostBlock++;
      g_lastStatus = StringFormat("Cost-to-TP Guard (%s %.2fp > %.0f%% of %.1fp)", ctx.sym, spreadPips + commPips, InpMaxCostPctOfTP, effTpPips);
      return;
   }

   ulong posTicket = 0;
   double usedLots = 0.0;
   string comment = "ApexMTFv12_" + setupTag + (snappedTp ? "_NTP" : "");
   if(ExecuteMarketOrder(ctx, sig, ctx.cfg.slPips, effTpPips, comment, 0.0, posTicket, usedLots))
   {
      ctx.lastEntryTime = m1BarOpen;
      ctx.lastExitTime  = m1BarOpen;
      if(snappedTp) ctx.cntNearestSnaps++;
      if(setupTag == "ReEntry") { ctx.reEntryChain++; ctx.cntReEntries++; }
      else { ctx.reEntryChain = 0; }
      g_lastStatus = StringFormat("%s Slot %d/%d %s %.2f (%s TP %.1fp)", ctx.sym, openCount + 1, effMaxPos, (sig == 1 ? "BUY" : "SELL"), usedLots, setupTag, effTpPips);
   }
}

//+------------------------------------------------------------------+
//| Main Engine Loop (Shared by OnTick & OnTimer)                    |
//+------------------------------------------------------------------+
void ProcessCycle()
{
   if(g_ctxCount <= 0) return;

   double eq = AccountInfoDouble(ACCOUNT_EQUITY);
   if(g_baseCapital <= 0.0 && eq > 0.0) g_baseCapital = eq;
   if(g_dayStartEquity <= 0.0 && eq > 0.0) g_dayStartEquity = eq;
   if(eq > g_peakEquity) g_peakEquity = eq;

   MqlDateTime effTime;
   GetEffectiveTradingTime(effTime, g_lastBrokerOffsetH, g_lastBrokerMinOfDay);
   int dayKey = effTime.year * 1000 + effTime.day_of_year;
   if(dayKey != g_lastDayKey && eq > 0.0)
   {
      g_lastDayKey = dayKey;
      g_dayStartEquity = eq;
   }

   datetime dayStartServer = TimeCurrent() - (effTime.hour * 3600 + effTime.min * 60 + effTime.sec);
   double dailyPnl = CalcAccountDailyClosedPnL(dayStartServer);
   double todayPct = (g_dayStartEquity > 0.0) ? (dailyPnl / g_dayStartEquity * 100.0) : 0.0;

   // Optional 1-shot broker execution self-test
   if(InpBrokerExecutionSelfTest && !g_selfTestDone)
   {
      double minLot = SymbolInfoDouble(g_ctx[0].sym, SYMBOL_VOLUME_MIN);
      if(minLot <= 0.0) minLot = 0.01;
      ulong stTicket = 0; double stLots = 0.0;
      g_selfTestDone = true;
      if(ExecuteMarketOrder(g_ctx[0], 1, g_ctx[0].cfg.slPips, g_ctx[0].cfg.tpPips, "ApexMTFv12_SelfTest", minLot, stTicket, stLots))
      {
         PrintFormat("[Apex v12.00] SELF-TEST PASS: Opened ticket #%I64u (%.2f lots) on %s — closing immediately.", stTicket, stLots, g_ctx[0].sym);
         if(stTicket > 0) g_trade.PositionClose(stTicket);
         g_lastStatus = "Broker Self-Test PASSED";
      }
      else
      {
         PrintFormat("[Apex v12.00] SELF-TEST FAIL on %s — check retcode above!", g_ctx[0].sym);
      }
   }

   // Intra-tick Commission-Aware 10-Pip Step Trailing SL, Break-Even & optional Floating DD Guard across all active contexts
   for(int i = 0; i < g_ctxCount; i++)
      ManageTrailingAndBreakEvenForSymbol(g_ctx[i]);

   if(CheckFloatingEquityGuard(dailyPnl))
   {
      UpdateHUD(CountAccountOpenTrades(), todayPct);
      return;
   }

   for(int i = 0; i < g_ctxCount; i++)
      EvaluateSymbol(g_ctx[i], effTime, g_lastBrokerMinOfDay, dailyPnl, todayPct);

   UpdateHUD(CountAccountOpenTrades(), todayPct);
}

void OnTick()
{
   ProcessCycle();
}

void OnTimer()
{
   ProcessCycle();
}
//+------------------------------------------------------------------+
