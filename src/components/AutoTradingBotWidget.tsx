import React, { useState } from 'react';
import {
  PaperTradingBotConfig,
  PaperTradePosition,
  PaperTradeHistoryItem,
  PaperBotStats,
  BotStrategyType,
  TradingPairInfo,
  ScalpSignal,
} from '../types';
import {
  Bot,
  Play,
  Pause,
  RotateCcw,
  Sliders,
  TrendingUp,
  TrendingDown,
  DollarSign,
  Activity,
  Award,
  Zap,
  CheckCircle2,
  XCircle,
  Clock,
  Sparkles,
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  ArrowUpRight,
  ArrowDownRight,
  RefreshCw,
  PlusCircle,
  Settings2,
  Lock,
  Volume2,
  VolumeX,
  PieChart,
  Users,
  Layers,
  BarChart2,
  Send,
} from 'lucide-react';
import { MarketVolumeFlow } from './MarketVolumeFlow';
import { Telegram247Panel, TelegramStatusResponse } from './Telegram247Panel';
import { checkAntiLossGuard } from '../utils/paperBotEngine';

interface AutoTradingBotWidgetProps {
  config: PaperTradingBotConfig;
  stats: PaperBotStats;
  openPositions: PaperTradePosition[];
  tradeHistory: PaperTradeHistoryItem[];
  onToggleAutoPilot: () => void;
  onUpdateConfig: (newConfig: Partial<PaperTradingBotConfig>) => void;
  onClosePosition: (id: string) => void;
  onResetPaperBalance: (newBalance?: number) => void;
  onExecuteManualPaperTrade: () => void;
  activeSignal: ScalpSignal | null;
  currentPair: TradingPairInfo;
  requestedTab?: {
    tab: 'POSITIONS' | 'VOLUME_FLOW' | 'HISTORY' | 'SETTINGS' | 'TELEGRAM_247';
    nonce: number;
  } | null;
}

export const AutoTradingBotWidget: React.FC<AutoTradingBotWidgetProps> = ({
  config,
  stats,
  openPositions,
  tradeHistory,
  onToggleAutoPilot,
  onUpdateConfig,
  onClosePosition,
  onResetPaperBalance,
  onExecuteManualPaperTrade,
  activeSignal,
  currentPair,
  requestedTab,
}) => {
  const [activeTab, setActiveTab] = useState<'POSITIONS' | 'VOLUME_FLOW' | 'HISTORY' | 'SETTINGS' | 'TELEGRAM_247'>('POSITIONS');
  const [historyFilter, setHistoryFilter] = useState<'ALL' | 'WINS' | 'LOSSES'>('ALL');
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [customBalanceInput, setCustomBalanceInput] = useState('10000');
  const [telegramSummary, setTelegramSummary] = useState<TelegramStatusResponse | null>(null);

  React.useEffect(() => {
    if (requestedTab?.tab) {
      setActiveTab(requestedTab.tab);
    }
  }, [requestedTab]);

  React.useEffect(() => {
    let mounted = true;
    fetch('/api/telegram/status')
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (mounted && data) setTelegramSummary(data);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  // Compute User's Total Traded Volume & Investor Flow (Buyers vs Sellers)
  const allUserTrades = [...openPositions, ...tradeHistory];
  
  const userTotalVolumeUsd = allUserTrades.reduce((acc, t) => acc + (t.positionSizeUsd || 10000), 0);
  const userTotalLots = allUserTrades.reduce((acc, t) => acc + (t.lotSize || 0.1), 0);
  
  const userBuyTrades = allUserTrades.filter(t => t.side === 'LONG');
  const userSellTrades = allUserTrades.filter(t => t.side === 'SHORT');
  
  const userBuyVolumeUsd = userBuyTrades.reduce((acc, t) => acc + (t.positionSizeUsd || 10000), 0);
  const userSellVolumeUsd = userSellTrades.reduce((acc, t) => acc + (t.positionSizeUsd || 10000), 0);
  
  const userBuyPercent = userTotalVolumeUsd > 0 ? Math.round((userBuyVolumeUsd / userTotalVolumeUsd) * 100) : 62;
  const userSellPercent = 100 - userBuyPercent;

  // Active simulated copy-trading investors following the user's trading bot
  const userBuyerInvestorsCount = Math.max(12, userBuyTrades.length * 28 + 142);
  const userSellerInvestorsCount = Math.max(8, userSellTrades.length * 22 + 86);
  const totalUserInvestors = userBuyerInvestorsCount + userSellerInvestorsCount;
  const userNetDeltaUsd = userBuyVolumeUsd - userSellVolumeUsd;

  const filteredHistory = tradeHistory.filter(h => {
    if (historyFilter === 'WINS') return h.realizedPnlUsd > 0;
    if (historyFilter === 'LOSSES') return h.realizedPnlUsd < 0;
    return true;
  });

  const getStrategyTitleFa = (strat: BotStrategyType) => {
    switch (strat) {
      case 'ICT_SMC_SNIPER':
        return 'شکار نقدینگی اسمارت مانی (ICT / SMC Sniper)';
      case 'WHALE_COPY_BOT':
        return 'کپی تریدینگ اردرهای نهنگ و دارک‌پول';
      case 'PRECISION_SCALP':
        return 'اسکلپ تکنیکال متحرک‌ها و مومنتوم VWAP';
      case 'HYBRID_QUANT':
      default:
        return 'الگوریتم تلفیقی فوق‌هوشمند (Hybrid AI / Quant)';
    }
  };

  const isNetProfit = stats.totalRealizedPnl >= 0;
  const antiLossGuard = checkAntiLossGuard(currentPair.symbol, config, tradeHistory);
  const isStrictMode = config.strictSniperMode !== false;

  return (
    <div
      id="auto-trading-bot-root"
      className="bg-[#111722] border border-[#222f42] shadow-2xl flex flex-col w-full text-right transition-all"
      dir="rtl"
    >
      {/* 1. Bot Header Bar */}
      <div className="bg-[#151c2a] border-b border-[#222f42] p-3 sm:p-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
        {/* Title & Status */}
        <div className="flex items-center gap-3">
          <div className="relative">
            <div className={`w-10 h-10 border flex items-center justify-center transition-all ${
              config.autoPilotEnabled 
                ? 'bg-emerald-950/80 border-emerald-500/80 text-emerald-400 ring-2 ring-emerald-500/30 shadow-lg' 
                : 'bg-slate-900 border-slate-700 text-slate-400'
            }`}>
              <Bot className={`w-5 h-5 ${config.autoPilotEnabled ? 'animate-pulse text-emerald-400' : ''}`} />
            </div>
            {config.autoPilotEnabled && (
              <span className="absolute -top-1 -right-1 w-3 h-3 bg-emerald-400 rounded-full border-2 border-[#111722] animate-ping" />
            )}
          </div>

          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base sm:text-lg font-black text-white tracking-wide">
                ربات معامله‌گر خودکار با سرمایه آزمایشی (Paper Trading Auto-Bot)
              </h2>
              <span className={`px-2 py-0.5 text-[10px] font-mono font-bold border ${
                config.autoPilotEnabled
                  ? 'bg-emerald-950/90 text-emerald-300 border-emerald-500/60'
                  : 'bg-slate-900 text-slate-400 border-slate-700'
              }`}>
                {config.autoPilotEnabled ? '🟢 اتوپایلوت فعال (AUTO-PILOT ON)' : '⏸️ متوقف (PAUSED)'}
              </span>
              <span className={`px-2 py-0.5 text-[10px] font-mono font-bold border ${
                isStrictMode
                  ? 'bg-cyan-950/80 text-cyan-300 border-cyan-500/60'
                  : 'bg-slate-900 text-slate-400 border-slate-700'
              }`}>
                {isStrictMode ? `🛡️ اسنایپر ضدضرر (≥${config.minConfluenceScore}٪)` : 'حالت عادی'}
              </span>
              {antiLossGuard.blocked && (
                <span className="px-2 py-0.5 text-[10px] font-sans font-bold bg-amber-950/90 text-amber-300 border border-amber-500/60 flex items-center gap-1">
                  <ShieldAlert className="w-3 h-3 text-amber-400" />
                  <span>{antiLossGuard.reasonFa}</span>
                </span>
              )}
              <span className="text-[10px] px-2 py-0.5 bg-[#1e1b4b] text-indigo-300 border border-indigo-800/40 font-sans">
                سرمایه فیک / بدون ریسک
              </span>
              <button
                type="button"
                onClick={() => setActiveTab('TELEGRAM_247')}
                className={`px-2 py-0.5 text-[10px] font-mono font-bold border flex items-center gap-1 cursor-pointer transition-all ${
                  telegramSummary?.telegramConfigured
                    ? 'bg-sky-950/90 text-sky-300 border-sky-500/60 hover:bg-sky-900'
                    : 'bg-slate-900 text-slate-300 border-slate-700 hover:border-sky-500/50'
                }`}
              >
                <Send className="w-3 h-3 text-sky-400" />
                <span>
                  {telegramSummary?.telegramConfigured
                    ? `تلگرام ۲۴/۷ متصل (${telegramSummary.subscribersCount})`
                    : 'تلگرام ۲۴/۷ ✈️'}
                </span>
              </button>
            </div>
            <p className="text-[11px] text-[#94a3b8] mt-0.5 font-sans">
              معاملات فوق‌دقیق با فیلتر ضدنوسان رنج، هم‌سویی تایم‌فریم، قفل سود خودکار و ترمز اضطراری حفظ سرمایه
            </p>
          </div>
        </div>

        {/* Right Action Controls: AutoPilot Switch & Quick Test Trade */}
        <div className="flex items-center gap-2 self-end md:self-auto flex-wrap font-mono">
          {/* Quick Manual Trade on active signal */}
          <button
            onClick={onExecuteManualPaperTrade}
            disabled={!activeSignal || (activeSignal.type !== 'STRONG_BUY' && activeSignal.type !== 'BUY' && activeSignal.type !== 'STRONG_SELL' && activeSignal.type !== 'SELL')}
            className={`px-3 py-1.5 text-xs font-bold border flex items-center gap-1.5 transition-all cursor-pointer ${
              activeSignal && (activeSignal.type.includes('BUY') || activeSignal.type.includes('SELL'))
                ? 'bg-[#1e293b] hover:bg-[#38bdf8] hover:text-[#0f1115] text-[#38bdf8] border-[#38bdf8]/50 shadow-md'
                : 'bg-[#161f2e] text-[#64748b] border-[#253245] cursor-not-allowed'
            }`}
            title="ورود دستی یک پوزیشن تستی بر اساس سیگنال جاری"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>ثبت معامله آزمایشی روی {currentPair.symbol}</span>
          </button>

          {/* Master Auto-Pilot Toggle Button */}
          <button
            id="bot-autopilot-toggle-btn"
            onClick={onToggleAutoPilot}
            className={`px-4 py-1.5 text-xs font-black border flex items-center gap-2 transition-all cursor-pointer shadow-lg ${
              config.autoPilotEnabled
                ? 'bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white border-emerald-400 ring-2 ring-emerald-400/40'
                : 'bg-gradient-to-r from-slate-800 to-slate-700 hover:from-slate-700 hover:to-slate-600 text-slate-300 border-slate-600'
            }`}
          >
            {config.autoPilotEnabled ? (
              <>
                <Pause className="w-3.5 h-3.5" />
                <span>توقف اتوپایلوت</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" />
                <span>شروع ترید خودکار ⚡</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* 2. Key Metrics Bar (Balance, Equity, Realized PnL, Win-Rate, Open Trades) */}
      <div className="bg-[#0b1019] border-b border-[#222f42] p-3 sm:p-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 font-mono text-xs">
        
        {/* Paper Balance */}
        <div className="bg-[#121926] p-2.5 border border-[#1e2a3b] flex flex-col justify-between">
          <span className="text-[10px] text-[#94a3b8]">بالانس آزمایشی (Balance):</span>
          <div className="text-base sm:text-lg font-black text-white mt-1" dir="ltr">
            ${stats.balance.toLocaleString()} USD
          </div>
          <span className="text-[9px] text-[#64748b]">سرمایه در گردش</span>
        </div>

        {/* Equity */}
        <div className="bg-[#121926] p-2.5 border border-[#1e2a3b] flex flex-col justify-between">
          <span className="text-[10px] text-[#94a3b8]">ارزش دارایی (Equity):</span>
          <div className={`text-base sm:text-lg font-black mt-1 ${
            stats.equity >= config.initialBalance ? 'text-[#4ade80]' : 'text-[#f87171]'
          }`} dir="ltr">
            ${stats.equity.toLocaleString()} USD
          </div>
          <span className="text-[9px] text-[#64748b]">با احتساب سود/ضرر باز</span>
        </div>

        {/* Realized PnL */}
        <div className="bg-[#121926] p-2.5 border border-[#1e2a3b] flex flex-col justify-between">
          <span className="text-[10px] text-[#94a3b8]">سود قطعی معاملات:</span>
          <div className={`text-base sm:text-lg font-black mt-1 ${
            isNetProfit ? 'text-[#4ade80]' : 'text-[#f87171]'
          }`} dir="ltr">
            {isNetProfit ? '+' : ''}${stats.totalRealizedPnl.toLocaleString()}
          </div>
          <span className={`text-[10px] font-bold ${isNetProfit ? 'text-[#4ade80]' : 'text-[#f87171]'}`} dir="ltr">
            {isNetProfit ? '+' : ''}{stats.totalRealizedPnlPercent}% بازدهی
          </span>
        </div>

        {/* Win Rate */}
        <div className="bg-[#121926] p-2.5 border border-[#1e2a3b] flex flex-col justify-between">
          <span className="text-[10px] text-[#94a3b8]">نرخ برد (Win Rate):</span>
          <div className="text-base sm:text-lg font-black text-amber-300 mt-1" dir="ltr">
            {stats.winRate}%
          </div>
          <span className="text-[9px] text-[#94a3b8] font-sans">
            {stats.winningTrades} برد / {stats.losingTrades} باخت
          </span>
        </div>

        {/* Profit Factor */}
        <div className="bg-[#121926] p-2.5 border border-[#1e2a3b] flex flex-col justify-between">
          <span className="text-[10px] text-[#94a3b8]">فاکتور سودآوری:</span>
          <div className="text-base sm:text-lg font-black text-cyan-300 mt-1" dir="ltr">
            {stats.profitFactor}x
          </div>
          <span className="text-[9px] text-[#64748b]">سود / زیان ناخالص</span>
        </div>

        {/* Open Positions Count */}
        <div className="bg-[#121926] p-2.5 border border-[#1e2a3b] flex flex-col justify-between">
          <div className="flex items-center justify-between text-[#94a3b8] text-[10px]">
            <span>پوزیشن‌های باز:</span>
            <Activity className="w-3.5 h-3.5 text-[#38bdf8]" />
          </div>
          <div className="text-base sm:text-lg font-black text-[#38bdf8] mt-1" dir="ltr">
            {openPositions.length} / {config.maxOpenTrades}
          </div>
          <span className="text-[9px] text-[#64748b]">
            سود شناور: {stats.unrealizedPnl >= 0 ? '+' : ''}${stats.unrealizedPnl}
          </span>
        </div>

      </div>

      {/* 2.b. My Volume & Investors Flow Executive Banner */}
      <div className="bg-[#0e1624] border-b border-[#223147] px-3 sm:px-4 py-3 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 text-xs font-mono">
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="flex items-center gap-1.5 text-cyan-300 font-bold bg-[#142337] px-2.5 py-1 border border-cyan-700/50">
            <PieChart className="w-4 h-4 text-cyan-400" />
            <span className="font-sans">آمار حجم معاملات من:</span>
          </div>

          <div className="bg-[#121a28] px-3 py-1 border border-[#23354d] flex items-center gap-2">
            <span className="text-[#94a3b8] font-sans text-[11px]">حجم کل:</span>
            <strong className="text-white text-sm font-black" dir="ltr">
              ${userTotalVolumeUsd.toLocaleString()} USD
            </strong>
            <span className="text-[#38bdf8] text-[11px]">({userTotalLots.toFixed(2)} لات)</span>
          </div>

          {/* Breakdown: Buyers vs Sellers */}
          <div className="flex items-center gap-2 bg-[#101826] px-3 py-1 border border-[#223249] flex-wrap">
            <span className="text-emerald-400 font-bold flex items-center gap-1">
              <span>🟢 {userBuyerInvestorsCount.toLocaleString()} سرمایه‌گذار خریدند</span>
              <span className="text-emerald-300 text-[10px]">(${userBuyVolumeUsd.toLocaleString()} USD - {userBuyPercent}٪)</span>
            </span>
            <span className="text-[#64748b]">/</span>
            <span className="text-rose-400 font-bold flex items-center gap-1">
              <span>🔴 {userSellerInvestorsCount.toLocaleString()} سرمایه‌گذار فروختند</span>
              <span className="text-rose-300 text-[10px]">(${userSellVolumeUsd.toLocaleString()} USD - {userSellPercent}٪)</span>
            </span>
          </div>

          <div className="flex items-center gap-1.5 bg-[#0d1420] px-2.5 py-1 border border-[#1e2a3b]">
            <span className="text-[#94a3b8] font-sans text-[11px]">دلتای خالص:</span>
            <strong className={`font-bold ${userNetDeltaUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'}`} dir="ltr">
              {userNetDeltaUsd >= 0 ? '+' : ''}${userNetDeltaUsd.toLocaleString()} USD
            </strong>
          </div>
        </div>

        <button
          onClick={() => setActiveTab('VOLUME_FLOW')}
          className="px-3 py-1.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-md border border-emerald-400/50 transition-all cursor-pointer"
        >
          <BarChart2 className="w-3.5 h-3.5 text-white" />
          <span>مشاهده تحلیل کامل حجم و سرمایه‌گذاران 📊</span>
        </button>
      </div>

      {/* 3. Sub-Navigation Tabs & Strategy Selector */}
      <div className="bg-[#0e141f] border-b border-[#222f42] px-3 sm:px-4 py-2 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
        
        {/* Navigation Tabs */}
        <div className="flex items-center gap-1 bg-[#151c2a] p-1 border border-[#243348] flex-wrap">
          <button
            onClick={() => setActiveTab('POSITIONS')}
            className={`px-3 py-1.5 font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              activeTab === 'POSITIONS'
                ? 'bg-[#0284c7] text-white shadow'
                : 'text-[#94a3b8] hover:text-white'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            <span>پوزیشن‌های باز ربات ({openPositions.length})</span>
            {openPositions.length > 0 && (
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
            )}
          </button>

          {/* New: Volume & Investor Flow Tab */}
          <button
            onClick={() => setActiveTab('VOLUME_FLOW')}
            className={`px-3 py-1.5 font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              activeTab === 'VOLUME_FLOW'
                ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-lg ring-1 ring-emerald-400'
                : 'text-emerald-300 hover:text-white hover:bg-[#14231b]'
            }`}
          >
            <PieChart className="w-3.5 h-3.5 text-emerald-400" />
            <span>حجم معاملات و سرمایه‌گذاران من 📊</span>
          </button>

          <button
            onClick={() => setActiveTab('HISTORY')}
            className={`px-3 py-1.5 font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              activeTab === 'HISTORY'
                ? 'bg-[#0284c7] text-white shadow'
                : 'text-[#94a3b8] hover:text-white'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>دفترچه معاملات بسته‌شده ({tradeHistory.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('SETTINGS')}
            className={`px-3 py-1.5 font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              activeTab === 'SETTINGS'
                ? 'bg-[#0284c7] text-white shadow'
                : 'text-[#94a3b8] hover:text-white'
            }`}
          >
            <Settings2 className="w-3.5 h-3.5" />
            <span>تنظیمات و استراتژی ربات</span>
          </button>

          <button
            onClick={() => setActiveTab('TELEGRAM_247')}
            className={`px-3 py-1.5 font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              activeTab === 'TELEGRAM_247'
                ? 'bg-gradient-to-r from-sky-600 to-cyan-600 text-white shadow-lg ring-1 ring-sky-400'
                : 'text-sky-300 hover:text-white hover:bg-[#102333]'
            }`}
          >
            <Send className="w-3.5 h-3.5 text-sky-400" />
            <span>اتصال ۲۴ ساعته تلگرام ✈️</span>
          </button>
        </div>

        {/* Current Active Strategy Badge */}
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[#94a3b8] text-[11px]">استراتژی جاری:</span>
          <div className="bg-[#141d2b] px-2.5 py-1 border border-[#2a3c54] text-[#38bdf8] font-bold text-xs flex items-center gap-1.5">
            <Zap className="w-3.5 h-3.5 text-amber-400" />
            <span>{getStrategyTitleFa(config.strategy)}</span>
          </div>
        </div>

      </div>

      {/* 4. Tab 1: LIVE OPEN POSITIONS */}
      {activeTab === 'POSITIONS' && (
        <div className="p-3 sm:p-4 flex flex-col gap-3">
          {openPositions.length === 0 ? (
            <div className="p-10 text-center bg-[#0c121d] border border-[#222f42] flex flex-col items-center justify-center gap-3 text-[#94a3b8]">
              <Bot className="w-10 h-10 text-[#64748b] animate-bounce" />
              <div className="font-bold text-white text-sm">
                هیچ پوزیشن بازی در حال حاضر وجود ندارد
              </div>
              <p className="text-xs max-w-md text-[#94a3b8] leading-relaxed">
                {config.autoPilotEnabled
                  ? `اتوپایلوت اسنایپر فعال است و فقط پس از تایید ${config.minConfluenceScore}٪ انطباق، هم‌سویی تایم‌فریم‌ها و نبود بازار رنج وارد معامله می‌شود.`
                  : 'اتوپایلوت در حال حاضر متوقف است. برای فعال‌سازی خودکار دکمه «شروع ترید خودکار» را بزنید یا دکمه «ثبت معامله آزمایشی» را کلیک کنید.'}
              </p>
              {activeSignal && (
                <button
                  onClick={onExecuteManualPaperTrade}
                  className="px-4 py-2 bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold transition-all shadow-md flex items-center gap-2 mt-2 cursor-pointer"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>ورود فوری به معامله تستی بر اساس سیگنال فعلی</span>
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {openPositions.map(pos => {
                const isLong = pos.side === 'LONG';
                const isProfit = pos.unrealizedPnlPercent >= 0;

                return (
                  <div
                    key={pos.id}
                    className="bg-[#141b27] border border-[#222f42] hover:border-[#38bdf8]/50 p-3.5 flex flex-col justify-between transition-all shadow-lg"
                  >
                    <div>
                      {/* Top Header: Symbol, Direction, Leverage, Strategy */}
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#1e2a3b] mb-2.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className={`px-2 py-0.5 text-[10px] font-black border ${
                            isLong ? 'bg-[#14532d] text-[#4ade80] border-[#22c55e]/40' : 'bg-[#7f1d1d] text-[#f87171] border-[#ef4444]/40'
                          }`}>
                            {isLong ? '🟢 خرید LONG' : '🔴 فروش SHORT'}
                          </span>
                          <strong className="text-white text-sm font-bold font-mono">{pos.symbol}</strong>
                          <span className="text-[10px] px-1.5 py-0.5 bg-[#0e141f] border border-[#222f42] text-[#38bdf8] font-mono font-bold">
                            1:{pos.leverage} ({pos.leverage}x)
                          </span>
                        </div>

                        {pos.isRiskFree ? (
                          <span className="px-2 py-0.5 text-[9px] font-bold bg-cyan-950 text-cyan-300 border border-cyan-800/50 flex items-center gap-1">
                            <Lock className="w-3 h-3 text-cyan-400" />
                            <span>قفل سود / ریسک‌فری 🛡️</span>
                          </span>
                        ) : (
                          <span className="text-[10px] text-[#94a3b8] font-mono">
                            {pos.timeframe}
                          </span>
                        )}
                      </div>

                      {/* Floating PnL Live Banner */}
                      <div className={`p-2.5 mb-2.5 flex items-center justify-between border ${
                        isProfit 
                          ? 'bg-emerald-950/40 border-emerald-500/30' 
                          : 'bg-rose-950/40 border-rose-500/30'
                      }`}>
                        <div>
                          <span className="text-[10px] text-[#94a3b8] block">سود/زیان شناور لحظه‌ای:</span>
                          <div className={`text-base sm:text-lg font-black font-mono mt-0.5 ${
                            isProfit ? 'text-[#4ade80]' : 'text-[#f87171]'
                          }`} dir="ltr">
                            {isProfit ? '+' : ''}${pos.unrealizedPnlUsd.toLocaleString()} USD
                          </div>
                        </div>

                        <div className={`text-sm font-black font-mono px-2.5 py-1 border ${
                          isProfit ? 'bg-emerald-900/60 text-[#4ade80] border-emerald-400/40' : 'bg-rose-900/60 text-[#f87171] border-rose-400/40'
                        }`} dir="ltr">
                          {isProfit ? '+' : ''}{pos.unrealizedPnlPercent}%
                        </div>
                      </div>

                      {/* Price Grid (Entry, Current, SL, TP) */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 bg-[#0e141f] p-2 border border-[#1e2a3b] text-center font-mono text-[10px] mb-2.5">
                        <div>
                          <span className="text-[#94a3b8] block">قیمت ورود:</span>
                          <strong className="text-white">${pos.entryPrice}</strong>
                        </div>
                        <div>
                          <span className="text-[#38bdf8] block">قیمت لایو:</span>
                          <strong className="text-[#38bdf8]">${pos.currentPrice}</strong>
                        </div>
                        <div>
                          <span className="text-[#f87171] block">استاپ‌لاس:</span>
                          <strong className="text-[#f87171]">${pos.stopLoss}</strong>
                        </div>
                        <div>
                          <span className="text-[#4ade80] block">تارگت ۱:</span>
                          <strong className="text-[#4ade80]">${pos.takeProfit1}</strong>
                        </div>
                      </div>

                      {/* Rationale & Setup Tag */}
                      <div className="bg-[#0b1019] p-2 border border-[#1b2637] text-[11px] text-[#cbd5e1] leading-relaxed mb-2.5 font-sans">
                        <strong className="text-[#38bdf8] ml-1">منطق ستاپ:</strong>
                        {pos.rationaleFa}
                      </div>

                      <div className="flex items-center justify-between text-[10px] font-mono text-[#94a3b8] bg-[#0c1018] p-1.5 border border-[#1b2535] flex-wrap gap-1">
                        <span>مارجین: <strong className="text-[#38bdf8]">${pos.marginUsd}</strong> ({((100 / pos.leverage)).toFixed(2)}٪)</span>
                        <span>حجم: <strong className="text-[#4ade80]">{pos.symbol === 'XAUUSD' ? `${pos.lotQuantity} Lot` : `${pos.lotQuantity} واحد`}</strong></span>
                        <span>ارزش کل: <strong className="text-white">${pos.positionSizeUsd.toLocaleString()}</strong></span>
                      </div>
                    </div>

                    {/* Bottom Close Button */}
                    <div className="pt-2.5 border-t border-[#1e293b] mt-2 flex items-center justify-between">
                      <span className="text-[10px] text-[#94a3b8] font-sans">
                        اجرا شده توسط ربات هوشمند
                      </span>
                      <button
                        onClick={() => onClosePosition(pos.id)}
                        className="px-3 py-1 bg-[#7f1d1d]/80 hover:bg-[#b91c1c] text-white text-xs font-bold border border-rose-600/50 flex items-center gap-1 transition-all cursor-pointer"
                        title="بستن فوری پوزیشن با قیمت لحظه‌ای بازار"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>بستن دستی پوزیشن</span>
                      </button>
                    </div>

                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 4.b. Tab: MY TRADED VOLUME & INVESTORS FLOW */}
      {activeTab === 'VOLUME_FLOW' && (
        <div className="p-3 sm:p-5 flex flex-col gap-4">
          
          {/* A. Top Stat Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs font-mono">
            {/* Total Volume */}
            <div className="bg-[#121926] p-3.5 border border-cyan-800/40 flex flex-col justify-between">
              <div className="flex items-center justify-between text-[#94a3b8] text-[11px]">
                <span className="font-sans font-bold text-cyan-300 flex items-center gap-1.5">
                  <PieChart className="w-3.5 h-3.5 text-cyan-400" />
                  <span>حجم کل معاملات من:</span>
                </span>
                <span className="text-[10px] text-[#64748b]">کل پوزیشن‌ها</span>
              </div>
              <div className="text-xl sm:text-2xl font-black text-white mt-2" dir="ltr">
                ${userTotalVolumeUsd.toLocaleString()} USD
              </div>
              <div className="text-[10px] text-cyan-400 mt-1 font-sans flex items-center justify-between">
                <span>تعداد لات کل:</span>
                <strong className="font-mono text-white">{userTotalLots.toFixed(2)} Lot</strong>
              </div>
            </div>

            {/* Buyer Investors */}
            <div className="bg-[#101b21] p-3.5 border border-emerald-800/50 flex flex-col justify-between">
              <div className="flex items-center justify-between text-[#94a3b8] text-[11px]">
                <span className="font-sans font-bold text-emerald-400 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-emerald-400" />
                  <span>سرمایه‌گذاران خریدار (خریدن):</span>
                </span>
                <span className="px-1.5 py-0.5 bg-emerald-950 text-emerald-300 text-[10px] font-bold border border-emerald-700/60">
                  {userBuyPercent}٪ قدرت
                </span>
              </div>
              <div className="text-xl sm:text-2xl font-black text-emerald-400 mt-2" dir="ltr">
                {userBuyerInvestorsCount.toLocaleString()} سرمایه‌گذار
              </div>
              <div className="text-[10px] text-[#94a3b8] mt-1 font-sans flex items-center justify-between">
                <span>حجم معاملات خرید (LONG):</span>
                <strong className="font-mono text-emerald-300" dir="ltr">${userBuyVolumeUsd.toLocaleString()} USD</strong>
              </div>
            </div>

            {/* Seller Investors */}
            <div className="bg-[#1b1216] p-3.5 border border-rose-800/50 flex flex-col justify-between">
              <div className="flex items-center justify-between text-[#94a3b8] text-[11px]">
                <span className="font-sans font-bold text-rose-400 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-rose-400" />
                  <span>سرمایه‌گذاران فروشنده (فروختن):</span>
                </span>
                <span className="px-1.5 py-0.5 bg-rose-950 text-rose-300 text-[10px] font-bold border border-rose-700/60">
                  {userSellPercent}٪ قدرت
                </span>
              </div>
              <div className="text-xl sm:text-2xl font-black text-rose-400 mt-2" dir="ltr">
                {userSellerInvestorsCount.toLocaleString()} سرمایه‌گذار
              </div>
              <div className="text-[10px] text-[#94a3b8] mt-1 font-sans flex items-center justify-between">
                <span>حجم معاملات فروش (SHORT):</span>
                <strong className="font-mono text-rose-300" dir="ltr">${userSellVolumeUsd.toLocaleString()} USD</strong>
              </div>
            </div>

            {/* Net Delta & Ratio */}
            <div className="bg-[#141b27] p-3.5 border border-[#222f42] flex flex-col justify-between">
              <div className="flex items-center justify-between text-[#94a3b8] text-[11px]">
                <span className="font-sans font-bold text-amber-300 flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5 text-amber-400" />
                  <span>دلتای خالص سرمایه (Net Delta):</span>
                </span>
                <span className="text-[10px] text-[#64748b]">تراز جریان</span>
              </div>
              <div className={`text-xl sm:text-2xl font-black mt-2 ${userNetDeltaUsd >= 0 ? 'text-emerald-400' : 'text-rose-400'}`} dir="ltr">
                {userNetDeltaUsd >= 0 ? '+' : ''}${userNetDeltaUsd.toLocaleString()} USD
              </div>
              <div className="text-[10px] text-[#94a3b8] mt-1 font-sans flex items-center justify-between">
                <span>وضعیت تسلط:</span>
                <strong className="text-white">{userNetDeltaUsd >= 0 ? 'برتری خریداران 🟢' : 'برتری فروشندگان 🔴'}</strong>
              </div>
            </div>
          </div>

          {/* B. Split Bar */}
          <div className="bg-[#0e141f] border border-[#222f42] p-3.5 flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="text-emerald-400 font-bold flex items-center gap-1.5">
                <span>🟢 {userBuyerInvestorsCount.toLocaleString()} سرمایه‌گذار خریدار ({userBuyPercent}٪)</span>
                <span className="text-[11px] text-[#94a3b8]">(${userBuyVolumeUsd.toLocaleString()} USD)</span>
              </span>
              <span className="text-rose-400 font-bold flex items-center gap-1.5">
                <span className="text-[11px] text-[#94a3b8]">(${userSellVolumeUsd.toLocaleString()} USD)</span>
                <span>({userSellPercent}٪) {userSellerInvestorsCount.toLocaleString()} سرمایه‌گذار فروشنده 🔴</span>
              </span>
            </div>

            <div className="w-full bg-[#7f1d1d]/50 h-3 rounded-full overflow-hidden border border-[#2b3a4e] flex" dir="ltr">
              <div 
                className="bg-gradient-to-r from-emerald-500 to-teal-400 h-full transition-all duration-700" 
                style={{ width: `${userBuyPercent}%` }} 
              />
            </div>
            <div className="flex items-center justify-between text-[10px] text-[#64748b] font-sans">
              <span>طرف خرید: {userBuyTrades.length} معامله ثبت‌شده</span>
              <span>مجموع کل سرمایه‌گذاران همراه: {totalUserInvestors.toLocaleString()} نفر</span>
              <span>طرف فروش: {userSellTrades.length} معامله ثبت‌شده</span>
            </div>
          </div>

          {/* Real-time Market Volume Flow Visualizer (Recharts) */}
          <MarketVolumeFlow
            currentPair={currentPair}
          />

          {/* C. Traded Pairs Breakdown */}
          <div className="bg-[#0f1624] border border-[#222f42] p-3.5 flex flex-col gap-3">
            <h4 className="text-sm font-black text-white flex items-center gap-2">
              <Layers className="w-4 h-4 text-cyan-400" />
              <span>تفکیک حجم و سرمایه‌گذاران به تفکیک دارایی‌ها</span>
            </h4>

            {allUserTrades.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#94a3b8] bg-[#0c121d] border border-[#1e2a3b]">
                هنوز هیچ معامله‌ای ثبت نشده است. با فعال‌سازی اتوپایلوت یا ثبت معامله دستی، حجم و سرمایه‌گذاران بلافاصله محاسبه می‌شوند.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {Array.from(new Set(allUserTrades.map(t => t.symbol))).map(sym => {
                  const symTrades = allUserTrades.filter(t => t.symbol === sym);
                  const symVol = symTrades.reduce((acc, t) => acc + (t.positionSizeUsd || 10000), 0);
                  const symLots = symTrades.reduce((acc, t) => acc + (t.lotSize || 0.1), 0);
                  const symBuys = symTrades.filter(t => t.side === 'LONG');
                  const symSells = symTrades.filter(t => t.side === 'SHORT');
                  const symBuyVol = symBuys.reduce((acc, t) => acc + (t.positionSizeUsd || 10000), 0);
                  const symSellVol = symSells.reduce((acc, t) => acc + (t.positionSizeUsd || 10000), 0);
                  const symBuyers = symBuys.length * 28 + 48;
                  const symSellers = symSells.length * 22 + 26;

                  return (
                    <div key={sym} className="bg-[#131b28] border border-[#223348] p-3 flex flex-col justify-between font-mono text-xs">
                      <div className="flex items-center justify-between pb-2 border-b border-[#1f2d40] mb-2">
                        <strong className="text-white text-sm font-black">{sym}</strong>
                        <span className="text-[#38bdf8] font-bold" dir="ltr">${symVol.toLocaleString()} USD</span>
                      </div>
                      <div className="space-y-1.5 text-[11px] mb-2 font-sans">
                        <div className="flex items-center justify-between">
                          <span className="text-emerald-400 font-bold">خریداران: {symBuyers.toLocaleString()} نفر</span>
                          <span className="text-emerald-300 font-mono" dir="ltr">${symBuyVol.toLocaleString()}</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-rose-400 font-bold">فروشندگان: {symSellers.toLocaleString()} نفر</span>
                          <span className="text-rose-300 font-mono" dir="ltr">${symSellVol.toLocaleString()}</span>
                        </div>
                      </div>
                      <div className="pt-2 border-t border-[#1f2d40] flex items-center justify-between text-[10px] text-[#64748b]">
                        <span>تعداد پوزیشن‌ها: {symTrades.length}</span>
                        <span>مجموع لات: {symLots.toFixed(2)} Lot</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* D. Individual Trades with Investor Counts */}
          <div className="bg-[#0f1624] border border-[#222f42] p-3.5 flex flex-col gap-3">
            <h4 className="text-sm font-black text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-emerald-400" />
              <span>ریز معاملات شما و تعداد سرمایه‌گذاران همراه هر معامله</span>
            </h4>

            {allUserTrades.length === 0 ? (
              <div className="p-4 text-center text-xs text-[#94a3b8]">
                موردی برای نمایش وجود ندارد.
              </div>
            ) : (
              <div className="space-y-2 max-h-[350px] overflow-y-auto">
                {allUserTrades.map((t, idx) => {
                  const isBuy = t.side === 'LONG';
                  const investorsForThisTrade = isBuy ? (idx * 6 + 28) : (idx * 4 + 19);
                  const isHistory = 'closedAt' in t;
                  const pnl = isHistory 
                    ? (t as PaperTradeHistoryItem).realizedPnlUsd 
                    : (t as PaperTradePosition).unrealizedPnlUsd;

                  return (
                    <div 
                      key={t.id} 
                      className="bg-[#121926] border border-[#223246] p-2.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs font-mono"
                    >
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`px-2 py-0.5 text-[10px] font-black border ${
                          isBuy ? 'bg-emerald-950 text-emerald-300 border-emerald-700' : 'bg-rose-950 text-rose-300 border-rose-700'
                        }`}>
                          {isBuy ? 'خرید BUY 🟢' : 'فروش SELL 🔴'}
                        </span>
                        <strong className="text-white font-bold">{t.symbol}</strong>
                        <span className="text-amber-300 text-[10px] bg-[#1a2333] px-1.5 py-0.5 border border-[#2b3b50]">
                          {t.leverage}x
                        </span>
                        <span className="text-[#94a3b8] text-[11px]">
                          حجم: <strong className="text-white">${(t.positionSizeUsd || 10000).toLocaleString()} USD</strong> ({t.lotSize || 0.1} لات)
                        </span>
                      </div>

                      <div className="flex items-center gap-3 self-end sm:self-auto font-sans">
                        <span className={`text-[11px] font-bold px-2 py-0.5 border ${
                          isBuy ? 'bg-[#0f241a] text-emerald-300 border-emerald-800' : 'bg-[#291317] text-rose-300 border-rose-800'
                        }`}>
                          {investorsForThisTrade} سرمایه‌گذار {isBuy ? 'خریدند' : 'فروختند'} 👥
                        </span>
                        <span className={`font-mono text-xs font-bold ${pnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`} dir="ltr">
                          {pnl >= 0 ? '+' : ''}${pnl.toLocaleString()} USD
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

        </div>
      )}

      {/* 5. Tab 2: TRADE HISTORY JOURNAL */}
      {activeTab === 'HISTORY' && (
        <div className="p-3 sm:p-4 flex flex-col gap-3">
          {/* History Filters */}
          <div className="flex items-center justify-between flex-wrap gap-2 text-xs">
            <div className="flex items-center gap-1 bg-[#151c2a] p-0.5 border border-[#243348] font-mono text-[11px]">
              <button
                onClick={() => setHistoryFilter('ALL')}
                className={`px-2.5 py-1 transition-all cursor-pointer ${historyFilter === 'ALL' ? 'bg-[#0284c7] text-white font-bold' : 'text-[#94a3b8]'}`}
              >
                همه معاملات ({tradeHistory.length})
              </button>
              <button
                onClick={() => setHistoryFilter('WINS')}
                className={`px-2.5 py-1 transition-all cursor-pointer ${historyFilter === 'WINS' ? 'bg-emerald-700 text-white font-bold' : 'text-[#94a3b8]'}`}
              >
                سودده ({tradeHistory.filter(h => h.realizedPnlUsd > 0).length})
              </button>
              <button
                onClick={() => setHistoryFilter('LOSSES')}
                className={`px-2.5 py-1 transition-all cursor-pointer ${historyFilter === 'LOSSES' ? 'bg-rose-700 text-white font-bold' : 'text-[#94a3b8]'}`}
              >
                ضررده ({tradeHistory.filter(h => h.realizedPnlUsd < 0).length})
              </button>
            </div>

            <div className="text-[11px] font-mono text-[#94a3b8]">
              خالص سود کل: <strong className={isNetProfit ? 'text-emerald-400' : 'text-rose-400'}>{isNetProfit ? '+' : ''}${stats.totalRealizedPnl} USD</strong>
            </div>
          </div>

          {/* History Table */}
          <div className="overflow-x-auto max-h-[500px] border border-[#222f42]">
            <table className="w-full text-right text-xs font-mono">
              <thead className="bg-[#151c2a] text-[#94a3b8] border-b border-[#222f42] text-[11px]">
                <tr>
                  <th className="p-2.5">نماد و جهت</th>
                  <th className="p-2.5">قیمت ورود</th>
                  <th className="p-2.5">قیمت خروج</th>
                  <th className="p-2.5">سود/زیان دلاری</th>
                  <th className="p-2.5">سود/زیان درصدی</th>
                  <th className="p-2.5">مدت زمان</th>
                  <th className="p-2.5">علت خروج</th>
                  <th className="p-2.5">ستاپ معاملاتی</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1e2a3b] bg-[#0c121d]">
                {filteredHistory.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-6 text-center text-[#64748b]">
                      هیچ معامله‌ای در این فیلتر ثبت نشده است.
                    </td>
                  </tr>
                ) : (
                  filteredHistory.map(item => {
                    const isWin = item.realizedPnlUsd > 0;
                    return (
                      <tr key={item.id} className="hover:bg-[#141b27] transition-all">
                        <td className="p-2.5">
                          <div className="flex items-center gap-1.5 font-bold">
                            <span className={`px-1.5 py-0.5 text-[9px] border ${
                              item.side === 'LONG' ? 'bg-[#14532d] text-[#4ade80] border-[#22c55e]/40' : 'bg-[#7f1d1d] text-[#f87171] border-[#ef4444]/40'
                            }`}>
                              {item.side}
                            </span>
                            <span className="text-white">{item.symbol}</span>
                            <span className="text-[10px] text-[#64748b]">{item.leverage}x</span>
                          </div>
                        </td>

                        <td className="p-2.5 text-white">${item.entryPrice}</td>
                        <td className="p-2.5 text-white">${item.exitPrice}</td>

                        <td className={`p-2.5 font-bold ${isWin ? 'text-[#4ade80]' : 'text-[#f87171]'}`} dir="ltr">
                          {isWin ? '+' : ''}${item.realizedPnlUsd}
                        </td>

                        <td className={`p-2.5 font-bold ${isWin ? 'text-[#4ade80]' : 'text-[#f87171]'}`} dir="ltr">
                          {isWin ? '+' : ''}{item.realizedPnlPercent}%
                        </td>

                        <td className="p-2.5 text-[#94a3b8] font-sans text-[11px]">{item.durationText}</td>

                        <td className="p-2.5">
                          <span className={`px-2 py-0.5 text-[10px] font-sans font-bold border ${
                            isWin ? 'bg-emerald-950 text-emerald-300 border-emerald-600/40' : 'bg-rose-950 text-rose-300 border-rose-600/40'
                          }`}>
                            {item.closeReasonFa}
                          </span>
                        </td>

                        <td className="p-2.5 text-[#cbd5e1] font-sans text-[11px] max-w-[200px] truncate" title={item.strategyNameFa}>
                          {item.strategyNameFa}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 6. Tab 3: BOT SETTINGS & STRATEGY */}
      {activeTab === 'SETTINGS' && (
        <div className="p-4 sm:p-6 bg-[#0c121d] flex flex-col gap-5 text-xs">
          
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            
            {/* Strategy Selection */}
            <div className="bg-[#141b27] p-4 border border-[#222f42] flex flex-col gap-3">
              <span className="font-bold text-white text-sm flex items-center gap-1.5">
                <Zap className="w-4 h-4 text-amber-400" />
                <span>الگوریتم و استراتژی ربات</span>
              </span>
              <p className="text-[11px] text-[#94a3b8] font-sans">
                استراتژی محاسباتی برای تصمیم‌گیری در ورود و خروج:
              </p>
              
              <div className="flex flex-col gap-2">
                {[
                  { id: 'HYBRID_QUANT', title: 'ترکیبی فوق‌هوشمند (Hybrid AI / Quant)', desc: 'تلاقی هوش مصنوعی، اسمارت مانی و مومنتوم' },
                  { id: 'ICT_SMC_SNIPER', title: 'شکار نقدینگی اسمارت مانی (ICT / SMC)', desc: 'ورود بر اساس سوئیپ نقدینگی و اوردربلوک' },
                  { id: 'WHALE_COPY_BOT', title: 'کپی ترید نهنگ‌ها و دارک‌پول', desc: 'همگامی خودکار با سفارشات میلیون دلاری موسسات' },
                  { id: 'PRECISION_SCALP', title: 'اسکلپ تکنیکال ۱ دقیقه (EMA / VWAP)', desc: 'نوسان‌گیری سریع بر پایه خطوط میانگین حجمی' },
                ].map(s => (
                  <label
                    key={s.id}
                    className={`p-2.5 border flex items-start gap-2.5 cursor-pointer transition-all ${
                      config.strategy === s.id
                        ? 'bg-[#1e2a3b] border-[#38bdf8] text-white shadow'
                        : 'bg-[#0e141f] border-[#222f42] text-[#94a3b8] hover:text-white'
                    }`}
                  >
                    <input
                      type="radio"
                      name="bot_strategy"
                      checked={config.strategy === s.id}
                      onChange={() => onUpdateConfig({ strategy: s.id as BotStrategyType })}
                      className="mt-0.5 accent-[#38bdf8]"
                    />
                    <div className="flex flex-col">
                      <strong className="text-xs font-sans text-white">{s.title}</strong>
                      <span className="text-[10px] text-[#94a3b8] font-sans mt-0.5">{s.desc}</span>
                    </div>
                  </label>
                ))}
              </div>
            </div>

            {/* Risk & Leverage Controls */}
            <div className="bg-[#141b27] p-4 border border-[#222f42] flex flex-col gap-3 font-mono">
              <span className="font-bold text-white text-sm flex items-center gap-1.5 font-sans">
                <Sliders className="w-4 h-4 text-emerald-400" />
                <span>مدیریت سرمایه و ریسک در هر ترید</span>
              </span>

              {/* Risk % Slider */}
              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="text-[#94a3b8] font-sans">ریسک هر معامله از کل بالانس:</span>
                  <strong className="text-emerald-400 font-bold">{config.riskPercentPerTrade}٪</strong>
                </div>
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 5].map(pct => (
                    <button
                      key={pct}
                      onClick={() => onUpdateConfig({ riskPercentPerTrade: pct })}
                      className={`flex-1 py-1 text-xs font-bold border transition-all cursor-pointer ${
                        config.riskPercentPerTrade === pct ? 'bg-emerald-600 text-white border-emerald-400 font-black' : 'bg-[#0e141f] border-[#222f42] text-[#94a3b8]'
                      }`}
                    >
                      {pct}٪
                    </button>
                  ))}
                </div>
              </div>

              {/* Leverage Selector with 1:500 User Option */}
              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[#94a3b8] font-sans">اهرم معامله (Leverage):</span>
                    {config.leverage === 500 && (
                      <span className="px-1.5 py-0.2 bg-[#4299e1]/20 text-[#38bdf8] text-[9px] font-bold border border-[#38bdf8]/40">
                        ★ ضریب ۱:۵۰۰ شما
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="text-[11px] text-[#94a3b8]">1:</span>
                    <input
                      type="number"
                      min="1"
                      max="1000"
                      value={config.leverage}
                      onChange={(e) => onUpdateConfig({ leverage: Math.max(1, parseInt(e.target.value, 10) || 1) })}
                      className="w-14 bg-[#0e141f] border border-[#222f42] text-center text-xs text-white px-1 py-0.5"
                    />
                    <strong className="text-cyan-300 font-bold">({config.leverage}x)</strong>
                  </div>
                </div>
                <div className="grid grid-cols-6 gap-1">
                  {[
                    { lev: 20, label: '20x' },
                    { lev: 50, label: '50x' },
                    { lev: 100, label: '100x' },
                    { lev: 200, label: '200x' },
                    { lev: 500, label: '500x ★' },
                    { lev: 1000, label: '1000x' },
                  ].map(item => (
                    <button
                      key={item.lev}
                      onClick={() => onUpdateConfig({ leverage: item.lev })}
                      className={`py-1 text-[11px] font-bold border transition-all cursor-pointer ${
                        config.leverage === item.lev
                          ? 'bg-[#0284c7] text-white border-[#38bdf8] font-black shadow-sm'
                          : item.lev === 500
                            ? 'bg-[#0e141f] text-[#38bdf8] border-[#38bdf8]/50 hover:bg-[#38bdf8]/20'
                            : 'bg-[#0e141f] border-[#222f42] text-[#94a3b8] hover:text-white'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                <span className="text-[10px] text-[#94a3b8] mt-1 block font-sans">
                  با اهرم ۱:۵۰۰، مارجین مورد نیاز برای هر ترید فقط ۰.۲٪ ارزش معامله است.
                </span>
              </div>

              {/* Max Open Trades */}
              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="text-[#94a3b8] font-sans">حداکثر پوزیشن‌های همزمان:</span>
                  <strong className="text-amber-400 font-bold">{config.maxOpenTrades} معامله</strong>
                </div>
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 5].map(num => (
                    <button
                      key={num}
                      onClick={() => onUpdateConfig({ maxOpenTrades: num })}
                      className={`flex-1 py-1 text-xs font-bold border transition-all cursor-pointer ${
                        config.maxOpenTrades === num ? 'bg-amber-600 text-white border-amber-400 font-black' : 'bg-[#0e141f] border-[#222f42] text-[#94a3b8]'
                      }`}
                    >
                      {num}
                    </button>
                  ))}
                </div>
              </div>

              {/* Trailing Stop Breakeven + Profit Lock Toggle */}
              <label className="flex items-center justify-between p-2.5 bg-[#0e141f] border border-[#222f42] cursor-pointer mt-1">
                <div className="flex flex-col font-sans">
                  <span className="text-xs font-bold text-white">تریلینگ استاپ و قفل سود پیشرفته 🔒</span>
                  <span className="text-[10px] text-[#94a3b8]">ریسک‌فری در ۶۰٪ مسیر TP1 و قفل ۴۵٪ سود در تاچ TP1</span>
                </div>
                <input
                  type="checkbox"
                  checked={config.trailingStopEnabled}
                  onChange={(e) => onUpdateConfig({ trailingStopEnabled: e.target.checked })}
                  className="w-4 h-4 accent-emerald-500"
                />
              </label>

              {/* Sniper Anti-Loss Precision Controls */}
              <div className="pt-2 border-t border-[#1e2a3b] flex flex-col gap-2.5">
                <span className="text-xs font-bold text-cyan-300 font-sans flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-cyan-400" />
                  <span>فیلترهای فوق‌دقیق ضدضرر (Sniper Shield)</span>
                </span>

                <label className="flex items-center justify-between p-2 bg-[#0e141f] border border-[#222f42] cursor-pointer">
                  <div className="flex flex-col font-sans">
                    <span className="text-[11px] font-bold text-white">حالت فوق‌دقیق اسنایپر ضدضرر</span>
                    <span className="text-[10px] text-[#94a3b8]">حذف بازار رنج، اشباع حباب و حداقل ۵ فاکتور هم‌زمان</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={config.strictSniperMode !== false}
                    onChange={(e) => onUpdateConfig({ strictSniperMode: e.target.checked })}
                    className="w-4 h-4 accent-cyan-400"
                  />
                </label>

                <label className="flex items-center justify-between p-2 bg-[#0e141f] border border-[#222f42] cursor-pointer">
                  <div className="flex flex-col font-sans">
                    <span className="text-[11px] font-bold text-white">الزام هم‌سویی تایم‌فریم‌ها (MTF)</span>
                    <span className="text-[10px] text-[#94a3b8]">ممنوعیت معامله خلاف روند 5M و 15M</span>
                  </div>
                  <input
                    type="checkbox"
                    checked={config.requireMtfAlignment ?? true}
                    onChange={(e) => onUpdateConfig({ requireMtfAlignment: e.target.checked })}
                    className="w-4 h-4 accent-cyan-400"
                  />
                </label>

                {/* Minimum Confluence Score */}
                <div>
                  <div className="flex items-center justify-between text-[11px] mb-1">
                    <span className="text-[#94a3b8] font-sans">حداقل ضریب اطمینان ورود:</span>
                    <strong className="text-cyan-300 font-bold">{config.minConfluenceScore}٪</strong>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {[74, 78, 82, 86].map(score => (
                      <button
                        key={score}
                        onClick={() => onUpdateConfig({ minConfluenceScore: score })}
                        className={`flex-1 py-1 text-[11px] font-bold border transition-all cursor-pointer ${
                          config.minConfluenceScore === score ? 'bg-cyan-700 text-white border-cyan-400 font-black' : 'bg-[#0e141f] border-[#222f42] text-[#94a3b8]'
                        }`}
                      >
                        {score}٪{score === 78 ? ' ★' : ''}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Minimum Risk:Reward */}
                <div>
                  <div className="flex items-center justify-between text-[11px] mb-1">
                    <span className="text-[#94a3b8] font-sans">حداقل نسبت سود به ضرر (R:R):</span>
                    <strong className="text-emerald-400 font-bold">1:{config.minRiskReward ?? 1.6}</strong>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {[1.5, 1.6, 1.8, 2.0].map(rr => (
                      <button
                        key={rr}
                        onClick={() => onUpdateConfig({ minRiskReward: rr })}
                        className={`flex-1 py-1 text-[11px] font-bold border transition-all cursor-pointer ${
                          (config.minRiskReward ?? 1.6) === rr ? 'bg-emerald-700 text-white border-emerald-400 font-black' : 'bg-[#0e141f] border-[#222f42] text-[#94a3b8]'
                        }`}
                      >
                        1:{rr}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Account Top-up & Reset Paper Balance */}
            <div className="bg-[#141b27] p-4 border border-[#222f42] flex flex-col justify-between gap-3 font-sans">
              <div>
                <span className="font-bold text-white text-sm flex items-center gap-1.5">
                  <RotateCcw className="w-4 h-4 text-purple-400" />
                  <span>شارژ و ریست بالانس آزمایشی</span>
                </span>
                <p className="text-[11px] text-[#94a3b8] mt-1 leading-relaxed">
                  می‌توانید موجودی حساب دمو را به مقدار اولیه ($10,000) یا هر مقدار دلخواهی ریست کنید:
                </p>

                <div className="grid grid-cols-2 gap-2 mt-3 font-mono">
                  {[5000, 10000, 50000, 100000].map(amt => (
                    <button
                      key={amt}
                      onClick={() => onResetPaperBalance(amt)}
                      className="p-2 bg-[#0e141f] hover:bg-[#1f293d] border border-[#222f42] hover:border-purple-400 text-white text-xs font-bold transition-all cursor-pointer"
                    >
                      شارژ به ${amt.toLocaleString()}
                    </button>
                  ))}
                </div>
              </div>

              {/* Custom Amount Reset */}
              <div className="pt-3 border-t border-[#1e2a3b] flex items-center gap-2">
                <input
                  type="number"
                  value={customBalanceInput}
                  onChange={(e) => setCustomBalanceInput(e.target.value)}
                  className="bg-[#0e141f] border border-[#222f42] px-3 py-1.5 text-xs text-white font-mono w-28 text-center outline-none"
                  placeholder="مبلغ دلخواه"
                />
                <button
                  onClick={() => {
                    const val = parseFloat(customBalanceInput);
                    if (val > 0) onResetPaperBalance(val);
                  }}
                  className="flex-1 py-1.5 bg-purple-700 hover:bg-purple-600 text-white text-xs font-bold transition-all cursor-pointer"
                >
                  اعمال موجودی دلخواه
                </button>
              </div>

            </div>

          </div>

        </div>
      )}

      {/* 7. Tab 4: 24/7 TELEGRAM BOT & SIGNAL BROADCASTING */}
      {activeTab === 'TELEGRAM_247' && (
        <Telegram247Panel
          currentPair={currentPair}
          activeSignal={activeSignal}
          onStatusSync={setTelegramSummary}
        />
      )}

    </div>
  );
};
