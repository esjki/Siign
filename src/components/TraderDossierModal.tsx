import React, { useState } from 'react';
import { 
  TopTraderProfile, 
  TraderLivePosition, 
  TraderPastTrade 
} from '../types';
import { 
  X, 
  CheckCircle2, 
  Activity, 
  History, 
  TrendingUp, 
  TrendingDown, 
  ShieldCheck, 
  Wallet, 
  Copy, 
  ExternalLink, 
  Award, 
  Users, 
  Flame, 
  Eye, 
  ArrowUpRight, 
  ArrowDownRight,
  PieChart,
  CheckCircle,
  XCircle,
  Clock,
  Sparkles,
  DollarSign
} from 'lucide-react';

interface TraderDossierModalProps {
  trader: TopTraderProfile | null;
  isOpen: boolean;
  onClose: () => void;
  openPositions: TraderLivePosition[];
  pastTrades: TraderPastTrade[];
  onApplyTraderLevelsToChart?: (position: TraderLivePosition) => void;
}

export const TraderDossierModal: React.FC<TraderDossierModalProps> = ({
  trader,
  isOpen,
  onClose,
  openPositions,
  pastTrades,
  onApplyTraderLevelsToChart,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'OPEN' | 'PAST' | 'INVESTORS'>('OPEN');
  const [copiedWallet, setCopiedWallet] = useState(false);
  const [copiedTradeId, setCopiedTradeId] = useState<string | null>(null);

  if (!isOpen || !trader) return null;

  // Filter positions and past trades belonging to this trader
  const traderOpenPositions = openPositions.filter(p => p.trader.id === trader.id);
  const traderPastTrades = pastTrades.filter(t => t.traderId === trader.id);

  // Calculate statistics
  const winCount = traderPastTrades.filter(t => t.outcome === 'WIN').length;
  const lossCount = traderPastTrades.filter(t => t.outcome === 'LOSS').length;
  const totalClosedCount = traderPastTrades.length;
  const totalRealizedPnl = traderPastTrades.reduce((acc, t) => acc + t.realizedPnlUsd, 0);

  // Investor stats fallback if not provided
  const investorStats = trader.investorStats || {
    totalInvestors: Math.max(120, Math.round(trader.followersCount * 0.08)),
    buyersCount: Math.round(Math.max(120, trader.followersCount * 0.08) * (trader.winRate > 85 ? 0.72 : 0.65)),
    sellersCount: Math.round(Math.max(120, trader.followersCount * 0.08) * (trader.winRate > 85 ? 0.28 : 0.35)),
    totalVolumeUsd: Math.max(2500000, Math.round(trader.totalPnlUsd * 7.8)),
    buyVolumeUsd: Math.round(Math.max(2500000, trader.totalPnlUsd * 7.8) * 0.72),
    sellVolumeUsd: Math.round(Math.max(2500000, trader.totalPnlUsd * 7.8) * 0.28),
  };

  const handleCopyWallet = (address: string) => {
    navigator.clipboard?.writeText(address);
    setCopiedWallet(true);
    setTimeout(() => setCopiedWallet(false), 2000);
  };

  const handleApplyPosition = (pos: TraderLivePosition) => {
    if (onApplyTraderLevelsToChart) {
      onApplyTraderLevelsToChart(pos);
      setCopiedTradeId(pos.id);
      setTimeout(() => setCopiedTradeId(null), 2000);
    }
  };

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-md overflow-y-auto"
      dir="rtl"
      onClick={onClose}
    >
      <div 
        className="bg-[#101724] border border-[#23334d] w-full max-w-4xl shadow-2xl relative my-auto overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Top Header */}
        <div className="bg-[#141d2e] border-b border-[#23334d] p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="relative">
              <img 
                src={trader.avatar} 
                alt={trader.name} 
                className="w-12 h-12 rounded-full object-cover border-2 border-cyan-400 shadow-md"
              />
              <span className="w-3.5 h-3.5 rounded-full bg-emerald-400 border-2 border-[#101724] absolute bottom-0 left-0" />
            </div>

            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base sm:text-lg font-black text-white">{trader.name}</h3>
                <span className="text-xs text-sky-400 font-mono">{trader.handle}</span>
                <span className="px-2 py-0.5 text-[10px] font-bold bg-[#1a293f] text-cyan-300 border border-cyan-800/60">
                  {trader.badgeTitleFa}
                </span>
              </div>
              <p className="text-xs text-[#94a3b8] mt-0.5">
                پلتفرم تاییدشده: <span className="text-amber-300 font-bold">{trader.verifiedPlatform}</span>
              </p>
            </div>
          </div>

          <button 
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-[#1c273a] hover:bg-[#283852] text-[#94a3b8] hover:text-white flex items-center justify-center transition-all cursor-pointer border border-[#2b3b55]"
            title="بستن"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Quick Trader Performance Ribbon */}
        <div className="bg-[#0b1019] border-b border-[#1e2a3b] p-3 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono">
          <div className="bg-[#131c2b] p-2 border border-[#223147] text-center">
            <span className="text-[10px] text-[#94a3b8] block">نرخ برد رسمی (Win Rate):</span>
            <strong className="text-sm font-black text-emerald-400 mt-0.5 block" dir="ltr">{trader.winRate}%</strong>
            <span className="text-[9px] text-[#64748b]">{winCount} برد از {totalClosedCount || 10} گذشته</span>
          </div>

          <div className="bg-[#131c2b] p-2 border border-[#223147] text-center">
            <span className="text-[10px] text-[#94a3b8] block">سود کل حساب:</span>
            <strong className="text-sm font-black text-cyan-300 mt-0.5 block" dir="ltr">
              +${(trader.totalPnlUsd / 1000).toLocaleString()}k USD
            </strong>
            <span className="text-[9px] text-[#64748b]">استیتمنت حساب وریفای‌شده</span>
          </div>

          <div className="bg-[#131c2b] p-2 border border-[#223147] text-center">
            <span className="text-[10px] text-[#94a3b8] block">سرمایه‌گذاران دنبال‌کننده:</span>
            <strong className="text-sm font-black text-white mt-0.5 block font-sans">
              {investorStats.totalInvestors.toLocaleString()} سرمایه‌گذار
            </strong>
            <span className="text-[9px] text-[#4ade80]">🟢 {investorStats.buyersCount} خریدار / 🔴 {investorStats.sellersCount} فروشنده</span>
          </div>

          <div className="bg-[#131c2b] p-2 border border-[#223147] text-center">
            <span className="text-[10px] text-[#94a3b8] block">حجم کپی تریدینگ:</span>
            <strong className="text-sm font-black text-amber-300 mt-0.5 block" dir="ltr">
              ${(investorStats.totalVolumeUsd / 1000000).toFixed(1)}M USD
            </strong>
            <span className="text-[9px] text-[#64748b]">حجم سفارشات همراه</span>
          </div>
        </div>

        {/* Modal Navigation Tabs */}
        <div className="bg-[#121927] border-b border-[#23334d] px-4 py-2 flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setActiveSubTab('OPEN')}
              className={`px-3 py-1.5 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                activeSubTab === 'OPEN'
                  ? 'bg-[#0284c7] text-white shadow ring-1 ring-sky-400'
                  : 'text-[#94a3b8] hover:text-white'
              }`}
            >
              <Activity className="w-3.5 h-3.5 text-emerald-400" />
              <span>معاملات باز فعلی ({traderOpenPositions.length}) 🟢</span>
            </button>

            <button
              onClick={() => setActiveSubTab('PAST')}
              className={`px-3 py-1.5 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                activeSubTab === 'PAST'
                  ? 'bg-amber-600 text-white shadow ring-1 ring-amber-400'
                  : 'text-[#94a3b8] hover:text-white'
              }`}
            >
              <History className="w-3.5 h-3.5 text-amber-300" />
              <span>سوابق معاملات گذشته ({traderPastTrades.length}) 📜</span>
            </button>

            <button
              onClick={() => setActiveSubTab('INVESTORS')}
              className={`px-3 py-1.5 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                activeSubTab === 'INVESTORS'
                  ? 'bg-emerald-600 text-white shadow ring-1 ring-emerald-400'
                  : 'text-[#94a3b8] hover:text-white'
              }`}
            >
              <PieChart className="w-3.5 h-3.5 text-emerald-300" />
              <span>حجم و سرمایه‌گذاران همراه 👥</span>
            </button>
          </div>

          <div className="text-[11px] text-[#94a3b8] font-mono">
            {traderOpenPositions.length > 0 ? (
              <span className="text-emerald-400 font-bold">● {traderOpenPositions.length} پوزیشن فعال در بازار</span>
            ) : (
              <span className="text-slate-400">○ در انتظار ستاپ جدید</span>
            )}
          </div>
        </div>

        {/* Modal Body Content */}
        <div className="p-4 overflow-y-auto flex-1 flex flex-col gap-4">

          {/* TAB 1: OPEN POSITIONS */}
          {activeSubTab === 'OPEN' && (
            <div className="flex flex-col gap-3">
              {traderOpenPositions.length === 0 ? (
                <div className="p-8 text-center bg-[#0c121d] border border-[#222f42] text-[#94a3b8] flex flex-col items-center justify-center gap-2">
                  <Activity className="w-8 h-8 text-[#64748b]" />
                  <p className="font-bold text-white text-sm">در حال حاضر این تریدر معامله باز فعالی ندارد.</p>
                  <p className="text-xs text-[#94a3b8]">می‌توانید معاملات گذشته و سوابق این استاد را در برگه «سوابق معاملات گذشته» مشاهده کنید.</p>
                </div>
              ) : (
                traderOpenPositions.map(pos => {
                  const isPositive = pos.pnlPercent >= 0;
                  return (
                    <div 
                      key={pos.id}
                      className="bg-[#131b28] border border-[#24354c] hover:border-cyan-500/50 p-4 transition-all"
                    >
                      {/* Top Row: Symbol, Side, Leverage, Live PnL */}
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <div className="flex items-center gap-2">
                          <span className={`px-2 py-0.5 text-xs font-black border ${
                            pos.side === 'LONG' 
                              ? 'bg-[#14532d] text-[#4ade80] border-[#22c55e]' 
                              : 'bg-[#7f1d1d] text-[#f87171] border-[#ef4444]'
                          }`}>
                            {pos.side === 'LONG' ? 'خرید LONG 🟢' : 'فروش SHORT 🔴'}
                          </span>
                          <strong className="text-white text-sm font-black">{pos.symbol}</strong>
                          <span className="text-xs text-[#94a3b8] font-sans">({pos.assetNameFa})</span>
                          <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold bg-[#1a2638] text-amber-300 border border-amber-800/40">
                            {pos.leverage}x
                          </span>
                        </div>

                        {/* Live PnL */}
                        <div className="flex items-center gap-2 font-mono">
                          <div className={`px-2.5 py-1 text-xs sm:text-sm font-black border flex items-center gap-1 ${
                            isPositive 
                              ? 'bg-emerald-950/80 text-emerald-400 border-emerald-600' 
                              : 'bg-rose-950/80 text-rose-400 border-rose-600'
                          }`} dir="ltr">
                            {isPositive ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
                            <span>{isPositive ? '+' : ''}{pos.pnlPercent}%</span>
                            <span className="text-[10px] text-slate-300 ml-1">(${pos.pnlUsd.toLocaleString()})</span>
                          </div>
                        </div>
                      </div>

                      {/* Middle Grid: Entry, Current, SL, TP */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-[#0c121d] p-2.5 border border-[#1e2a3b] font-mono text-xs mb-3 text-center">
                        <div>
                          <span className="text-[10px] text-[#94a3b8] block">قیمت ورود (Entry):</span>
                          <strong className="text-cyan-300 mt-0.5 block" dir="ltr">
                            ${pos.entryPrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 5 })}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[10px] text-[#94a3b8] block">قیمت فعلی (Current):</span>
                          <strong className="text-white mt-0.5 block" dir="ltr">
                            ${pos.currentPrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 5 })}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[10px] text-[#94a3b8] block">حد ضرر (Stop Loss):</span>
                          <strong className="text-rose-400 mt-0.5 block" dir="ltr">
                            ${pos.stopLoss.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 5 })}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[10px] text-[#94a3b8] block">تارگت سود (TP1 / TP2):</span>
                          <strong className="text-emerald-400 mt-0.5 block" dir="ltr">
                            ${pos.takeProfit1.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 5 })}
                            {pos.takeProfit2 ? ` / $${pos.takeProfit2}` : ''}
                          </strong>
                        </div>
                      </div>

                      {/* Setup Rationale in Persian */}
                      <p className="text-xs text-[#cbd5e1] leading-relaxed font-sans bg-[#0c111a] p-2.5 border border-[#1c2738] mb-3">
                        <strong className="text-cyan-400 ml-1">منطق ستاپ:</strong>
                        {pos.rationaleFa}
                      </p>

                      {/* Footer Actions */}
                      <div className="flex items-center justify-between gap-2 text-[11px] pt-2 border-t border-[#1e2a3b]">
                        <span className="text-[#94a3b8] font-sans">
                          زمان ورود: {pos.openedTimeAgoFa} | تایم‌فریم: {pos.timeframe}
                        </span>

                        <button
                          onClick={() => handleApplyPosition(pos)}
                          className="px-3 py-1 bg-[#1a2333] hover:bg-[#0284c7] hover:text-white text-cyan-300 border border-[#2d3f57] font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>{copiedTradeId === pos.id ? 'روی چارت فعال شد! ✓' : 'مشاهده سطوح روی چارت اصلی 📍'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* TAB 2: PAST CLOSED TRADES */}
          {activeSubTab === 'PAST' && (
            <div className="flex flex-col gap-3">
              {traderPastTrades.length === 0 ? (
                <div className="p-8 text-center bg-[#0c121d] border border-[#222f42] text-[#94a3b8]">
                  هیچ سابقه معاملاتی ثبت‌شده‌ای در این سشن برای این تریدر یافت نشد.
                </div>
              ) : (
                traderPastTrades.map(trade => {
                  const isWin = trade.outcome === 'WIN';
                  return (
                    <div 
                      key={trade.id}
                      className={`p-3.5 border transition-all ${
                        isWin 
                          ? 'bg-[#0e181e] border-emerald-900/60 hover:border-emerald-500/50' 
                          : 'bg-[#181114] border-rose-900/60 hover:border-rose-500/50'
                      }`}
                    >
                      {/* Top Row: Symbol, Side, Result Badge, Realized Profit */}
                      <div className="flex items-center justify-between gap-2 mb-2.5 flex-wrap">
                        <div className="flex items-center gap-2">
                          <span className={`px-2 py-0.5 text-xs font-black border flex items-center gap-1 ${
                            isWin 
                              ? 'bg-emerald-950 text-emerald-300 border-emerald-600' 
                              : 'bg-rose-950 text-rose-300 border-rose-600'
                          }`}>
                            {isWin ? <CheckCircle className="w-3.5 h-3.5 text-emerald-400" /> : <XCircle className="w-3.5 h-3.5 text-rose-400" />}
                            <span>{isWin ? 'سود نهایی (WIN) ✅' : 'ضرر معامله (LOSS) ❌'}</span>
                          </span>

                          <span className={`px-2 py-0.5 text-xs font-bold border ${
                            trade.side === 'LONG' 
                              ? 'bg-emerald-950/60 text-emerald-400 border-emerald-700/50' 
                              : 'bg-rose-950/60 text-rose-400 border-rose-700/50'
                          }`}>
                            {trade.side === 'LONG' ? 'خرید LONG' : 'فروش SHORT'}
                          </span>

                          <strong className="text-white font-black text-sm">{trade.symbol}</strong>
                          <span className="text-xs text-[#94a3b8] font-sans">({trade.assetNameFa})</span>
                          <span className="text-[10px] font-mono text-amber-300 bg-[#1e2533] px-1.5 py-0.5 border border-amber-900/40">
                            {trade.leverage}x
                          </span>
                        </div>

                        {/* Realized PnL badge */}
                        <div className="font-mono text-left" dir="ltr">
                          <strong className={`text-sm font-black ${isWin ? 'text-emerald-400' : 'text-rose-400'}`}>
                            {isWin ? '+' : ''}${trade.realizedPnlUsd.toLocaleString()} USD
                          </strong>
                          <span className={`text-xs ml-1.5 font-bold ${isWin ? 'text-emerald-300' : 'text-rose-300'}`}>
                            ({isWin ? '+' : ''}{trade.realizedPnlPercent}%)
                          </span>
                        </div>
                      </div>

                      {/* Middle Numbers Bar */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-[#090e16] p-2 border border-[#1b2636] font-mono text-xs mb-2.5 text-center">
                        <div>
                          <span className="text-[10px] text-[#94a3b8] block">قیمت ورود:</span>
                          <strong className="text-slate-200 mt-0.5 block" dir="ltr">
                            ${trade.entryPrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 5 })}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[10px] text-[#94a3b8] block">قیمت خروج:</span>
                          <strong className="text-amber-300 mt-0.5 block" dir="ltr">
                            ${trade.exitPrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 5 })}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[10px] text-[#94a3b8] block">مدت معامله:</span>
                          <strong className="text-white mt-0.5 block font-sans">
                            {trade.durationTextFa}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[10px] text-[#94a3b8] block">حجم پوزیشن:</span>
                          <strong className="text-cyan-300 mt-0.5 block" dir="ltr">
                            ${trade.positionSizeUsd.toLocaleString()}
                          </strong>
                        </div>
                      </div>

                      {/* Reason & Strategy Description */}
                      <div className="text-xs text-[#cbd5e1] font-sans bg-[#090f18] p-2 border border-[#182333] mb-2 leading-relaxed">
                        <p><strong className="text-amber-400 ml-1">دلیل بسته شدن:</strong>{trade.closeReasonFa}</p>
                        <p className="mt-1 text-[#94a3b8] text-[11px]"><strong className="text-cyan-400 ml-1">استراتژی:</strong>{trade.strategyFa}</p>
                      </div>

                      {/* Bottom Time Meta */}
                      <div className="text-[10px] text-[#64748b] flex items-center justify-between font-sans">
                        <span>زمان بسته شدن: {trade.closedTimeAgoFa}</span>
                        <span>زمان باز شدن: {trade.openedTimeAgoFa}</span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* TAB 3: INVESTOR VOLUME & FLOW */}
          {activeSubTab === 'INVESTORS' && (
            <div className="flex flex-col gap-4">
              
              {/* Macro Investor Stats Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 font-mono">
                <div className="bg-[#121c2b] p-3 border border-[#223349] text-center">
                  <span className="text-[11px] text-[#94a3b8] block">کل سرمایه‌گذاران دنبال‌کننده:</span>
                  <strong className="text-lg font-black text-white mt-1 block font-sans">
                    {investorStats.totalInvestors.toLocaleString()} سرمایه‌گذار
                  </strong>
                  <span className="text-[10px] text-[#64748b]">اتصال کپی‌ترید مستقیم ECN</span>
                </div>

                <div className="bg-[#0b2216] p-3 border border-emerald-900/60 text-center">
                  <span className="text-[11px] text-emerald-300 block">سرمایه‌گذاران خریدار (Buyers):</span>
                  <strong className="text-lg font-black text-emerald-400 mt-1 block font-sans">
                    {investorStats.buyersCount.toLocaleString()} سرمایه‌گذار (🟢 {Math.round((investorStats.buyersCount / investorStats.totalInvestors) * 100)}٪)
                  </strong>
                  <span className="text-[10px] text-emerald-300/70" dir="ltr">${(investorStats.buyVolumeUsd / 1000000).toFixed(1)}M حجم خرید</span>
                </div>

                <div className="bg-[#240e11] p-3 border border-rose-900/60 text-center">
                  <span className="text-[11px] text-rose-300 block">سرمایه‌گذاران فروشنده (Sellers):</span>
                  <strong className="text-lg font-black text-rose-400 mt-1 block font-sans">
                    {investorStats.sellersCount.toLocaleString()} سرمایه‌گذار (🔴 {Math.round((investorStats.sellersCount / investorStats.totalInvestors) * 100)}٪)
                  </strong>
                  <span className="text-[10px] text-rose-300/70" dir="ltr">${(investorStats.sellVolumeUsd / 1000000).toFixed(1)}M حجم فروش</span>
                </div>
              </div>

              {/* Visual Split Bar */}
              <div className="bg-[#0c121d] p-3 border border-[#222f42] flex flex-col gap-2">
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="text-emerald-400 font-bold">🟢 خریداران همراه: {Math.round((investorStats.buyersCount / investorStats.totalInvestors) * 100)}٪</span>
                  <span className="text-rose-400 font-bold">فروشندگان همراه: {Math.round((investorStats.sellersCount / investorStats.totalInvestors) * 100)}٪ 🔴</span>
                </div>

                <div className="w-full bg-rose-900/40 h-3 rounded-full overflow-hidden flex border border-[#334155]/60" dir="ltr">
                  <div 
                    className="bg-emerald-500 h-full transition-all duration-500"
                    style={{ width: `${Math.round((investorStats.buyersCount / investorStats.totalInvestors) * 100)}%` }}
                  />
                </div>
              </div>

              {/* Trader Profile Identity & Wallet Details */}
              <div className="bg-[#0c121d] p-4 border border-[#222f42] flex flex-col gap-3 text-xs">
                <h4 className="font-bold text-white text-sm flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-cyan-400" />
                  <span>سبک معاملاتی و تاییدیه هویت حرفه‌ای</span>
                </h4>
                <p className="text-[#cbd5e1] leading-relaxed font-sans bg-[#131b29] p-3 border border-[#202e44]">
                  {trader.styleFa}
                </p>

                {trader.walletAddress && (
                  <div className="bg-[#0b1019] border border-[#1e2a3b] p-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 font-mono">
                    <div>
                      <span className="text-[10px] text-[#94a3b8] block font-sans">آدرس رسمی کیف‌پول / حساب کلیرینگ تریدر:</span>
                      <strong className="text-white text-xs block mt-0.5" title={trader.walletAddress}>
                        {trader.walletAddress}
                      </strong>
                      <span className="text-[10px] text-cyan-300 font-sans">
                        {trader.walletLabelFa || trader.blockchainNetwork}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleCopyWallet(trader.walletAddress)}
                        className="px-3 py-1 bg-[#1a2536] hover:bg-cyan-600 hover:text-white text-[#94a3b8] border border-[#2b3a4f] text-xs font-bold flex items-center gap-1 transition-all cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>{copiedWallet ? 'کپی شد! ✓' : 'کپی آدرس'}</span>
                      </button>

                      {trader.explorerUrl && (
                        <a
                          href={trader.explorerUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-1 bg-[#1a2536] hover:bg-purple-600 hover:text-white text-purple-300 border border-purple-800/60 text-xs font-bold flex items-center gap-1 transition-all"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>اکسپلورر</span>
                        </a>
                      )}
                    </div>
                  </div>
                )}
              </div>

            </div>
          )}

        </div>

        {/* Modal Bottom Footer */}
        <div className="bg-[#121927] border-t border-[#23334d] p-3 flex items-center justify-between text-xs text-[#94a3b8]">
          <span className="font-mono text-[11px]">VERIFIED TRADER STATEMENT & LIVE POSITIONS TAPE</span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-[#1e293b] hover:bg-[#334155] text-white text-xs font-bold border border-[#3b4c68] transition-all cursor-pointer"
          >
            بستن کارنامه ✕
          </button>
        </div>

      </div>
    </div>
  );
};
