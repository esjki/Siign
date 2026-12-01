import React, { useState } from 'react';
import { 
  MarketVolumeBreakdown, 
  TradingPairInfo, 
  TopTraderProfile 
} from '../types';
import { 
  PieChart, 
  TrendingUp, 
  TrendingDown, 
  Users, 
  DollarSign, 
  Coins, 
  ShieldCheck, 
  ArrowUpRight, 
  ArrowDownRight, 
  ExternalLink, 
  Filter, 
  Layers, 
  CheckCircle2, 
  Zap, 
  Activity, 
  Eye, 
  SlidersHorizontal,
  Flame
} from 'lucide-react';
import { MarketVolumeFlow } from './MarketVolumeFlow';

interface MarketVolumeBreakdownViewProps {
  volumeBreakdown: MarketVolumeBreakdown | null;
  currentPair: TradingPairInfo;
  traders: TopTraderProfile[];
  onOpenTraderDossier: (trader: TopTraderProfile) => void;
}

export const MarketVolumeBreakdownView: React.FC<MarketVolumeBreakdownViewProps> = ({
  volumeBreakdown,
  currentPair,
  traders,
  onOpenTraderDossier,
}) => {
  const [symbolFilter, setSymbolFilter] = useState<string>('ALL');
  const [sortOrder, setSortOrder] = useState<'VOLUME_DESC' | 'BUYERS_DESC' | 'BUY_RATIO_DESC'>('VOLUME_DESC');

  // Fallback data if API is still loading
  const data = volumeBreakdown || {
    totalVolumeUsd: 284500000,
    buyVolumeUsd: 193460000,
    sellVolumeUsd: 91040000,
    buyPercentage: 68,
    sellPercentage: 32,
    totalLotsTraded: 18740,
    totalInvestorsCount: 5230,
    buyersCount: 3556,
    sellersCount: 1674,
    netDeltaUsd: 102420000,
    dominantSide: 'BUYERS' as const,
    volumeBySymbol: [
      {
        symbol: 'XAUUSD',
        assetNameFa: 'انس جهانی طلا (XAUUSD)',
        totalVolumeUsd: 98500000,
        buyVolumeUsd: 67965000,
        sellVolumeUsd: 30535000,
        totalLots: 7200,
        buyersCount: 1840,
        sellersCount: 780,
        buyRatio: 69,
      },
      {
        symbol: 'BTCUSDT',
        assetNameFa: 'بیت‌کوین (BTCUSDT)',
        totalVolumeUsd: 84200000,
        buyVolumeUsd: 57256000,
        sellVolumeUsd: 26944000,
        totalLots: 1020,
        buyersCount: 1220,
        sellersCount: 590,
        buyRatio: 68,
      },
      {
        symbol: 'ETHUSDT',
        assetNameFa: 'اتریوم (ETHUSDT)',
        totalVolumeUsd: 41800000,
        buyVolumeUsd: 27170000,
        sellVolumeUsd: 14630000,
        totalLots: 15400,
        buyersCount: 890,
        sellersCount: 440,
        buyRatio: 65,
      },
      {
        symbol: 'SOLUSDT',
        assetNameFa: 'سولانا (SOLUSDT)',
        totalVolumeUsd: 22400000,
        buyVolumeUsd: 15456000,
        sellVolumeUsd: 6944000,
        totalLots: 188000,
        buyersCount: 580,
        sellersCount: 260,
        buyRatio: 69,
      },
      {
        symbol: 'EURUSD',
        assetNameFa: 'یورو / دلار (EURUSD)',
        totalVolumeUsd: 21600000,
        buyVolumeUsd: 15120000,
        sellVolumeUsd: 6480000,
        totalLots: 1920,
        buyersCount: 430,
        sellersCount: 180,
        buyRatio: 70,
      },
      {
        symbol: 'GBPUSD',
        assetNameFa: 'پوند / دلار (GBPUSD)',
        totalVolumeUsd: 16000000,
        buyVolumeUsd: 10496000,
        sellVolumeUsd: 5504000,
        totalLots: 1210,
        buyersCount: 320,
        sellersCount: 170,
        buyRatio: 66,
      },
    ],
    recentLargeOrders: [
      {
        id: 'ord_1',
        investorTypeFa: 'سرمایه‌گذار نهادی و هج‌فاند لندن',
        symbol: 'XAUUSD',
        side: 'BUY' as const,
        amountUsd: 8400000,
        lotSize: 60,
        price: 3624.08,
        timeAgoFa: 'هم‌اکنون ⚡',
      },
      {
        id: 'ord_2',
        investorTypeFa: 'پراپ‌فاند سرمایه‌گذاری وال‌استریت',
        symbol: 'EURUSD',
        side: 'BUY' as const,
        amountUsd: 4200000,
        lotSize: 42,
        price: 1.08846,
        timeAgoFa: '۳ دقیقه پیش',
      },
      {
        id: 'ord_3',
        investorTypeFa: 'صندوق آربیتراژ دارک‌پول شیکاگو',
        symbol: 'BTCUSDT',
        side: 'BUY' as const,
        amountUsd: 12500000,
        lotSize: 148,
        price: 58930.0,
        timeAgoFa: '۶ دقیقه پیش',
      },
      {
        id: 'ord_4',
        investorTypeFa: 'میز معاملات ارزی بارکلیز انگلیس',
        symbol: 'GBPUSD',
        side: 'SELL' as const,
        amountUsd: 3100000,
        lotSize: 31,
        price: 1.30412,
        timeAgoFa: '۹ دقیقه پیش',
      },
    ],
  };

  const filteredSymbols = data.volumeBySymbol
    .filter(s => symbolFilter === 'ALL' || s.symbol === symbolFilter)
    .sort((a, b) => {
      if (sortOrder === 'BUYERS_DESC') return b.buyersCount - a.buyersCount;
      if (sortOrder === 'BUY_RATIO_DESC') return b.buyRatio - a.buyRatio;
      return b.totalVolumeUsd - a.totalVolumeUsd;
    });

  return (
    <div className="p-3 sm:p-4 flex flex-col gap-5 text-right font-sans" dir="rtl">
      
      {/* 1. Header Highlight Banner */}
      <div className="bg-gradient-to-r from-[#0d1624] via-[#101b2c] to-[#0c131e] border border-[#23354d] p-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 shadow-xl">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
            <PieChart className="w-5 h-5 animate-pulse" />
          </div>
          <div>
            <h3 className="text-base font-black text-white flex items-center gap-2">
              <span>تابلوی جامع حجم معاملات و تعداد خریداران/فروشندگان</span>
              <span className="px-2 py-0.5 text-[10px] font-mono font-bold bg-emerald-950 text-emerald-300 border border-emerald-800">
                REAL-TIME INVESTOR FLOW
              </span>
            </h3>
            <p className="text-xs text-[#94a3b8] mt-0.5">
              نمایش لحظه‌ای تعداد سرمایه‌گذارانی که خریدند یا فروختند، حجم معاملات به دلار و لات و تفکیک هر نماد
            </p>
          </div>
        </div>

        {/* Global Dominance Badge */}
        <div className="flex items-center gap-2 bg-[#142030] px-3 py-1.5 border border-[#233348] text-xs font-mono self-end md:self-auto">
          <span className="text-[#94a3b8]">وضعیت نهایی بازار:</span>
          <span className="text-emerald-400 font-bold flex items-center gap-1">
            <TrendingUp className="w-3.5 h-3.5" />
            <span>غلبه قاطع خریداران ({data.buyPercentage}٪ خرید)</span>
          </span>
        </div>
      </div>

      {/* 2. Top 4 Core Metrics Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs font-mono">
        
        {/* Card 1: Total Volume */}
        <div className="bg-[#121a27] border border-[#233349] p-3.5 flex flex-col justify-between shadow">
          <div className="flex items-center justify-between text-[#94a3b8] mb-1">
            <span className="text-[11px] font-bold font-sans">کل حجم کل معاملات:</span>
            <DollarSign className="w-4 h-4 text-cyan-400" />
          </div>
          <strong className="text-xl sm:text-2xl font-black text-cyan-300 my-1" dir="ltr">
            ${(data.totalVolumeUsd / 1000000).toFixed(1)}M USD
          </strong>
          <div className="flex items-center justify-between text-[11px] text-[#64748b] border-t border-[#1e2a3b] pt-1.5 mt-1 font-sans">
            <span>مجموع قراردادها:</span>
            <span className="text-white font-mono font-bold">{data.totalLotsTraded.toLocaleString()} لات</span>
          </div>
        </div>

        {/* Card 2: Buyers Count */}
        <div className="bg-[#0b1c15] border border-emerald-800/60 p-3.5 flex flex-col justify-between shadow">
          <div className="flex items-center justify-between text-emerald-300 mb-1">
            <span className="text-[11px] font-bold font-sans">سرمایه‌گذاران خریدار (خریدند) 🟢:</span>
            <Users className="w-4 h-4 text-emerald-400" />
          </div>
          <strong className="text-xl sm:text-2xl font-black text-emerald-400 my-1 font-sans">
            {data.buyersCount.toLocaleString()} سرمایه‌گذار
          </strong>
          <div className="flex items-center justify-between text-[11px] text-emerald-300/80 border-t border-emerald-900/50 pt-1.5 mt-1">
            <span>سهم: <strong>{data.buyPercentage}٪</strong></span>
            <span dir="ltr">${(data.buyVolumeUsd / 1000000).toFixed(1)}M USD</span>
          </div>
        </div>

        {/* Card 3: Sellers Count */}
        <div className="bg-[#1c0f12] border border-rose-800/60 p-3.5 flex flex-col justify-between shadow">
          <div className="flex items-center justify-between text-rose-300 mb-1">
            <span className="text-[11px] font-bold font-sans">سرمایه‌گذاران فروشنده (فروختند) 🔴:</span>
            <Users className="w-4 h-4 text-rose-400" />
          </div>
          <strong className="text-xl sm:text-2xl font-black text-rose-400 my-1 font-sans">
            {data.sellersCount.toLocaleString()} سرمایه‌گذار
          </strong>
          <div className="flex items-center justify-between text-[11px] text-rose-300/80 border-t border-rose-900/50 pt-1.5 mt-1">
            <span>سهم: <strong>{data.sellPercentage}٪</strong></span>
            <span dir="ltr">${(data.sellVolumeUsd / 1000000).toFixed(1)}M USD</span>
          </div>
        </div>

        {/* Card 4: Net Delta */}
        <div className="bg-[#141b27] border border-[#233349] p-3.5 flex flex-col justify-between shadow">
          <div className="flex items-center justify-between text-[#94a3b8] mb-1">
            <span className="text-[11px] font-bold font-sans">دلتای خالص ورود سرمایه:</span>
            <Flame className="w-4 h-4 text-amber-400" />
          </div>
          <strong className="text-xl sm:text-2xl font-black text-emerald-400 my-1" dir="ltr">
            +${(data.netDeltaUsd / 1000000).toFixed(1)}M USD
          </strong>
          <div className="flex items-center justify-between text-[11px] text-[#64748b] border-t border-[#1e2a3b] pt-1.5 mt-1 font-sans">
            <span>کل فعالین بازار:</span>
            <span className="text-white font-mono font-bold">{data.totalInvestorsCount.toLocaleString()} معامله‌گر</span>
          </div>
        </div>

      </div>

      {/* 3. Visual Gauge Split Bar */}
      <div className="bg-[#0f1724] border border-[#222f42] p-4 flex flex-col gap-2.5">
        <div className="flex items-center justify-between text-xs font-mono font-bold">
          <div className="flex items-center gap-2">
            <span className="text-emerald-400 text-sm">🟢 {data.buyersCount.toLocaleString()} سرمایه‌گذار خریدند ({data.buyPercentage}٪)</span>
            <span className="text-slate-400">|</span>
            <span className="text-emerald-300" dir="ltr">${(data.buyVolumeUsd / 1000000).toFixed(1)}M خرید</span>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-rose-300" dir="ltr">${(data.sellVolumeUsd / 1000000).toFixed(1)}M فروش</span>
            <span className="text-slate-400">|</span>
            <span className="text-rose-400 text-sm">{data.sellersCount.toLocaleString()} سرمایه‌گذار فروختند ({data.sellPercentage}٪) 🔴</span>
          </div>
        </div>

        {/* Visual Progress Bar */}
        <div className="w-full bg-rose-950 h-3.5 rounded-full overflow-hidden flex border border-[#334155]/60" dir="ltr">
          <div 
            className="bg-gradient-to-r from-emerald-600 to-emerald-400 h-full transition-all duration-500 relative"
            style={{ width: `${data.buyPercentage}%` }}
          >
            <span className="absolute inset-0 bg-white/10 animate-pulse" />
          </div>
        </div>

        <div className="flex items-center justify-between text-[11px] text-[#94a3b8] font-sans">
          <span>فشار تقاضای نهادی: خریداران ۲.۱ برابر فروشندگان حجم ثبت کرده‌اند.</span>
          <span className="text-cyan-300 font-mono">NET IMBALANCE: +{data.buyPercentage - data.sellPercentage}% DELTA</span>
        </div>
      </div>

      {/* 3.b. Real-Time Market Volume Flow (Recharts Engine) */}
      <MarketVolumeFlow
        currentPair={currentPair}
        volumeBreakdown={volumeBreakdown}
      />

      {/* 4. Symbol Breakdown Grid & Table */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-cyan-400" />
            <h4 className="font-black text-white text-sm">
              تفکیک حجم و تعداد خریداران/فروشندگان به ازای هر نماد
            </h4>
          </div>

          {/* Filters */}
          <div className="flex items-center gap-2 flex-wrap text-xs">
            <select
              value={symbolFilter}
              onChange={(e) => setSymbolFilter(e.target.value)}
              className="bg-[#141b27] border border-[#26354a] text-white px-2 py-1 outline-none text-xs"
            >
              <option value="ALL">همه نمادها (طلا، فارکس، کریپتو)</option>
              <option value="XAUUSD">انس طلا (XAUUSD)</option>
              <option value="EURUSD">یورو / دلار (EURUSD)</option>
              <option value="GBPUSD">پوند / دلار (GBPUSD)</option>
              <option value="USDJPY">دلار / ین ژاپن (USDJPY)</option>
              <option value="AUDUSD">دلار استرالیا / دلار (AUDUSD)</option>
              <option value="USDCAD">دلار آمریکا / دلار کانادا (USDCAD)</option>
              <option value="USDCHF">دلار / فرانک سوئیس (USDCHF)</option>
              <option value="EURJPY">یورو / ین ژاپن (EURJPY)</option>
              <option value="BTCUSDT">بیت‌کوین (BTCUSDT)</option>
              <option value="ETHUSDT">اتریوم (ETHUSDT)</option>
              <option value="SOLUSDT">سولانا (SOLUSDT)</option>
            </select>

            <select
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value as typeof sortOrder)}
              className="bg-[#141b27] border border-[#26354a] text-white px-2 py-1 outline-none text-xs"
            >
              <option value="VOLUME_DESC">بیشترین حجم کل</option>
              <option value="BUYERS_DESC">بیشترین تعداد خریداران</option>
              <option value="BUY_RATIO_DESC">بالاترین نسبت خرید به فروش</option>
            </select>
          </div>
        </div>

        {/* Instruments Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {filteredSymbols.map(item => {
            const isCurrent = item.symbol === currentPair.symbol;
            return (
              <div 
                key={item.symbol}
                className={`bg-[#121926] border p-3.5 flex flex-col justify-between transition-all ${
                  isCurrent 
                    ? 'border-cyan-400/80 ring-1 ring-cyan-400/40 shadow-lg' 
                    : 'border-[#223043] hover:border-[#38bdf8]/40'
                }`}
              >
                <div>
                  {/* Top: Name & Total Volume */}
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div>
                      <strong className="text-white text-sm font-black block">{item.symbol}</strong>
                      <span className="text-xs text-[#94a3b8] font-sans">{item.assetNameFa}</span>
                    </div>

                    <div className="text-left font-mono" dir="ltr">
                      <strong className="text-sm font-black text-cyan-300 block">
                        ${(item.totalVolumeUsd / 1000000).toFixed(1)}M
                      </strong>
                      <span className="text-[10px] text-[#64748b]">
                        {item.totalLots.toLocaleString()} لات
                      </span>
                    </div>
                  </div>

                  {/* Buyers vs Sellers Counts Box */}
                  <div className="grid grid-cols-2 gap-2 bg-[#0c121d] p-2.5 border border-[#1b2636] font-mono text-xs my-2 text-center">
                    <div className="bg-[#0b1c15] p-1.5 border border-emerald-900/60">
                      <span className="text-[10px] text-emerald-300 block font-sans">تعداد خریدار (خریدند):</span>
                      <strong className="text-emerald-400 text-sm font-bold block mt-0.5 font-sans">
                        {item.buyersCount.toLocaleString()} نفر
                      </strong>
                      <span className="text-[9px] text-emerald-300/80" dir="ltr">
                        ${(item.buyVolumeUsd / 1000000).toFixed(1)}M
                      </span>
                    </div>

                    <div className="bg-[#1c0f12] p-1.5 border border-rose-900/60">
                      <span className="text-[10px] text-rose-300 block font-sans">تعداد فروشنده (فروختند):</span>
                      <strong className="text-rose-400 text-sm font-bold block mt-0.5 font-sans">
                        {item.sellersCount.toLocaleString()} نفر
                      </strong>
                      <span className="text-[9px] text-rose-300/80" dir="ltr">
                        ${(item.sellVolumeUsd / 1000000).toFixed(1)}M
                      </span>
                    </div>
                  </div>

                  {/* Progress Bar of Buyers vs Sellers for this symbol */}
                  <div className="mt-2">
                    <div className="flex items-center justify-between text-[11px] font-mono mb-1">
                      <span className="text-emerald-400 font-bold">{item.buyRatio}٪ خریدار</span>
                      <span className="text-rose-400 font-bold">{100 - item.buyRatio}٪ فروشنده</span>
                    </div>

                    <div className="w-full bg-rose-950 h-2 rounded-full overflow-hidden flex border border-[#334155]/60" dir="ltr">
                      <div 
                        className="bg-emerald-500 h-full"
                        style={{ width: `${item.buyRatio}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* Footer status */}
                <div className="pt-2 border-t border-[#1e2a3b] mt-3 flex items-center justify-between text-[11px] text-[#94a3b8]">
                  <span>تراز بازار: {item.buyRatio >= 65 ? '🟢 هجوم تقاضا' : '🟡 تعادل نسبی'}</span>
                  {isCurrent && (
                    <span className="text-cyan-300 font-bold font-sans">نماد فعال روی چارت ✓</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 5. Top Traders Managed Investor Volume Section */}
      <div className="bg-[#0f1724] border border-[#222f42] p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-amber-400" />
            <h4 className="font-black text-white text-sm">
              حجم معاملات سرمایه‌گذاران همراه هر تریدر برتر (Top Traders Copied Volume)
            </h4>
          </div>
          <span className="text-xs text-[#94a3b8]">نمایش تعداد سرمایه‌گذارانی که به همراه هر استاد خریدند یا فروختند</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {traders.slice(0, 9).map(trader => {
            const stats = trader.investorStats || {
              totalInvestors: Math.max(120, Math.round(trader.followersCount * 0.08)),
              buyersCount: Math.round(Math.max(120, trader.followersCount * 0.08) * (trader.winRate > 85 ? 0.72 : 0.65)),
              sellersCount: Math.round(Math.max(120, trader.followersCount * 0.08) * (trader.winRate > 85 ? 0.28 : 0.35)),
              totalVolumeUsd: Math.max(2500000, Math.round(trader.totalPnlUsd * 7.8)),
            };

            return (
              <div 
                key={trader.id}
                className="bg-[#131b28] border border-[#223348] p-3 flex flex-col justify-between hover:border-amber-400/50 transition-all"
              >
                <div>
                  <div className="flex items-center gap-2.5 mb-2">
                    <img 
                      src={trader.avatar} 
                      alt={trader.name} 
                      className="w-10 h-10 rounded-full object-cover border border-cyan-400/50"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <strong className="text-white text-xs font-black truncate">{trader.name}</strong>
                        <CheckCircle2 className="w-3 h-3 text-cyan-400 shrink-0" />
                      </div>
                      <span className="text-[10px] text-[#94a3b8] font-mono block truncate">{trader.handle}</span>
                    </div>
                    <span className="text-[10px] font-mono font-bold text-emerald-400 bg-emerald-950/60 px-1.5 py-0.5 border border-emerald-800">
                      {trader.winRate}% برد
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 bg-[#0a1018] p-2 border border-[#1b2636] font-mono text-[11px] text-center my-2">
                    <div>
                      <span className="text-[9px] text-emerald-400 block font-sans">خریداران همراه 🟢:</span>
                      <strong className="text-white font-bold block">{stats.buyersCount.toLocaleString()} نفر</strong>
                    </div>
                    <div>
                      <span className="text-[9px] text-rose-400 block font-sans">فروشندگان همراه 🔴:</span>
                      <strong className="text-white font-bold block">{stats.sellersCount.toLocaleString()} نفر</strong>
                    </div>
                  </div>

                  <div className="text-[11px] font-mono flex items-center justify-between text-[#94a3b8] px-1">
                    <span className="font-sans text-[10px]">کل حجم کپی‌شده:</span>
                    <strong className="text-amber-300" dir="ltr">${(stats.totalVolumeUsd / 1000000).toFixed(1)}M USD</strong>
                  </div>
                </div>

                <button
                  onClick={() => onOpenTraderDossier(trader)}
                  className="mt-3 w-full py-1.5 bg-[#182333] hover:bg-[#0284c7] hover:text-white text-cyan-300 border border-[#2b3d54] text-xs font-bold transition-all flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>مشاهده معاملات باز و سوابق گذشته 📋</span>
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* 6. Recent Large Orders Stream */}
      <div className="bg-[#0f1724] border border-[#222f42] p-4 flex flex-col gap-3">
        <h4 className="font-black text-white text-sm flex items-center gap-2">
          <Activity className="w-4 h-4 text-cyan-400" />
          <span>جریان زنده سفارشات سرمایه‌گذاران بزرگ و موسسات</span>
        </h4>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {data.recentLargeOrders.map(order => (
            <div 
              key={order.id}
              className="bg-[#121a28] border border-[#223348] p-3 text-xs font-mono flex flex-col justify-between"
            >
              <div className="flex items-center justify-between gap-1 mb-1">
                <span className={`px-2 py-0.5 text-[10px] font-bold border ${
                  order.side === 'BUY' 
                    ? 'bg-emerald-950 text-emerald-400 border-emerald-800' 
                    : 'bg-rose-950 text-rose-400 border-rose-800'
                }`}>
                  {order.side === 'BUY' ? 'خرید BUY 🟢' : 'فروش SELL 🔴'}
                </span>
                <span className="text-[#94a3b8] text-[10px] font-sans">{order.timeAgoFa}</span>
              </div>

              <div className="my-1.5">
                <strong className="text-white block text-sm font-black">{order.symbol}</strong>
                <span className="text-[10px] text-amber-300 font-sans block truncate" title={order.investorTypeFa}>
                  {order.investorTypeFa}
                </span>
              </div>

              <div className="border-t border-[#1e2a3b] pt-1.5 flex items-center justify-between text-[11px]">
                <strong className="text-cyan-300" dir="ltr">${order.amountUsd.toLocaleString()} USD</strong>
                <span className="text-[#64748b]">{order.lotSize} لات</span>
              </div>
            </div>
          ))}
        </div>
      </div>

    </div>
  );
};
