import React, { useState, useEffect, useCallback } from 'react';
import {
  Landmark,
  Search,
  RefreshCw,
  ArrowUpRight,
  ArrowDownRight,
  Clock,
  Copy,
  Send,
  TrendingUp,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  Award,
  ShieldCheck,
} from 'lucide-react';

export interface PoliticalDisclosureItem {
  id: string;
  politicianNameFa: string;
  roleFa: string;
  institutionFa: string;
  filingType: string;
  filingCode: string;
  symbol: string;
  assetLabelFa: string;
  marketCategory: 'forex' | 'crypto';
  action: 'BUY' | 'SELL';
  amountRange: string;
  lagDays: number;
  transactionTimeIso: string;
  disclosureTimeIso: string;
  entryPrice: number;
  stopLoss: number;
  tp1: number;
  tp2: number;
  riskReward: number;
  confidenceScore: number;
  historicalWinRate: number;
  pastTrades: Array<{
    symbol: string;
    returnPercent: number;
    periodFa: string;
  }>;
  summaryFa: string;
  sourceAttributionFa: string;
}

interface PoliticalDisclosuresPanelProps {
  onCopyTradeDisclosure: (item: PoliticalDisclosureItem) => void;
  onApplyToChart: (item: PoliticalDisclosureItem) => void;
}

function formatTehranJalali(iso: string): string {
  try {
    const dt = new Date(iso);
    return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
      timeZone: 'Asia/Tehran',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(dt);
  } catch {
    return iso;
  }
}

export const PoliticalDisclosuresPanel: React.FC<PoliticalDisclosuresPanelProps> = ({
  onCopyTradeDisclosure,
  onApplyToChart,
}) => {
  const [disclosures, setDisclosures] = useState<PoliticalDisclosureItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [marketFilter, setMarketFilter] = useState<'ALL' | 'forex' | 'crypto'>('ALL');
  const [actionFilter, setActionFilter] = useState<'ALL' | 'BUY' | 'SELL'>('ALL');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [telegramNotice, setTelegramNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [tehranNow, setTehranNow] = useState<string>(() => formatTehranJalali(new Date().toISOString()));

  const fetchDisclosures = useCallback(async () => {
    try {
      const res = await fetch('/api/political-disclosures');
      if (!res.ok) return;
      const data = await res.json();
      if (data.success && Array.isArray(data.disclosures)) {
        setDisclosures(data.disclosures);
      }
    } catch {
      // Keep previous list on transient error
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDisclosures();
    const refreshTimer = setInterval(fetchDisclosures, 20000);
    const clockTimer = setInterval(() => {
      setTehranNow(formatTehranJalali(new Date().toISOString()));
    }, 30000);
    return () => {
      clearInterval(refreshTimer);
      clearInterval(clockTimer);
    };
  }, [fetchDisclosures]);

  const handleCopy = (item: PoliticalDisclosureItem) => {
    onCopyTradeDisclosure(item);
    setCopiedId(item.id);
    setTimeout(() => setCopiedId(prev => (prev === item.id ? null : prev)), 2500);
  };

  const handleSendToTelegram = async (item: PoliticalDisclosureItem) => {
    if (sendingId) return;
    setSendingId(item.id);
    setTelegramNotice(null);
    try {
      const signalPayload = {
        id: `pol_${item.id}_${Date.now()}`,
        pair: item.symbol,
        timeframe: '1m',
        type: item.action === 'BUY' ? 'STRONG_BUY' : 'STRONG_SELL',
        timestamp: Date.now(),
        currentPrice: item.entryPrice,
        entryPrice: item.entryPrice,
        entryRange: [item.entryPrice, item.entryPrice],
        stopLoss: item.stopLoss,
        tp1: item.tp1,
        tp2: item.tp2,
        tp3: item.tp2,
        riskRewardRatio: item.riskReward,
        confluenceScore: item.confidenceScore,
        confluenceFactors: [
          { name: item.filingType, description: item.filingCode, passed: true, weight: 30 },
          { name: item.politicianNameFa, description: item.amountRange, passed: true, weight: 30 },
        ],
        multiTimeframeStatus: {
          tf1m: item.action === 'BUY' ? 'BULLISH' : 'BEARISH',
          tf5m: item.action === 'BUY' ? 'BULLISH' : 'BEARISH',
          tf15m: item.action === 'BUY' ? 'BULLISH' : 'BEARISH',
          aligned: true,
        },
        newsFilterStatus: { safeToTrade: true, sentimentScore: item.action === 'BUY' ? 75 : -75 },
        capitalRiskAdvice: {
          recommendedPositionSize: 1,
          maxLossUsd: 100,
          suggestedLeverage: 20,
          liquidationBufferPercent: 5,
          riskScore: 'LOW',
        },
        aiAnalysisPersian: `${item.politicianNameFa} (${item.filingCode}) — ${item.summaryFa}`,
        aiAnalysisEnglish: item.filingType,
        status: 'ACTIVE',
      };

      const res = await fetch('/api/telegram/broadcast-signal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ symbol: item.symbol, signal: signalPayload }),
      });
      const data = await res.json();
      setTelegramNotice({
        ok: Boolean(data.ok),
        text: data.messageFa || (data.ok ? 'به تلگرام ارسال شد.' : 'ارسال ناموفق بود.'),
      });
    } catch {
      setTelegramNotice({ ok: false, text: 'خطا در ارتباط با سرور تلگرام.' });
    } finally {
      setSendingId(null);
    }
  };

  const filtered = disclosures.filter(item => {
    if (marketFilter !== 'ALL' && item.marketCategory !== marketFilter) return false;
    if (actionFilter !== 'ALL' && item.action !== actionFilter) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      return (
        item.symbol.toLowerCase().includes(q) ||
        item.politicianNameFa.toLowerCase().includes(q) ||
        item.filingCode.toLowerCase().includes(q) ||
        item.assetLabelFa.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const activeBuyCount = disclosures.filter(d => d.action === 'BUY').length;
  const activeSellCount = disclosures.filter(d => d.action === 'SELL').length;

  return (
    <section
      id="political-disclosures-panel"
      className="bg-[#0B0F17] border border-[#1E293B] shadow-2xl flex flex-col w-full text-right"
      dir="rtl"
    >
      {/* Executive Header */}
      <div className="bg-[#111827] border-b border-[#1E293B] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3">
          <div className="w-10 h-10 bg-emerald-950/80 border border-emerald-500/50 flex items-center justify-center text-emerald-400 shrink-0">
            <Landmark className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base sm:text-lg font-black text-white">
                سیاست‌ترید | پایشگر افشاگری‌های مالی سیاستمداران و خانواده ترامپ (STOCK Act / WLFI)
              </h2>
              <span className="px-2 py-0.5 text-[10px] font-mono font-bold bg-emerald-950 text-emerald-300 border border-emerald-500/50">
                {disclosures.length} پرونده فعال
              </span>
              <span className="px-2 py-0.5 text-[10px] font-mono bg-[#0B0F17] text-cyan-300 border border-[#1E293B] flex items-center gap-1">
                <Clock className="w-3 h-3" />
                <span>تهران: {tehranNow}</span>
              </span>
            </div>
            <p className="text-[11px] text-[#94A3B8] mt-1">
              استخراج سیگنال و کپی‌ترید فارکس، طلا و کریپتو مستند به گزارش‌های رسمی کنگره (STOCK Act / OGE 278e) و ولت‌های آن‌چین World Liberty Financial
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 font-mono text-[11px] shrink-0">
          <span className="px-2.5 py-1 bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 font-bold">
            🟢 خرید: {activeBuyCount}
          </span>
          <span className="px-2.5 py-1 bg-rose-950/60 border border-rose-500/40 text-rose-300 font-bold">
            🔴 فروش: {activeSellCount}
          </span>
          <button
            type="button"
            onClick={fetchDisclosures}
            className="p-2 bg-[#0B0F17] hover:bg-[#1E293B] border border-[#243247] text-[#94A3B8] hover:text-white cursor-pointer"
            title="بروزرسانی افشاگری‌ها و قیمت‌ها"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-[#0E1420] border-b border-[#1E293B] px-4 py-3 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 text-xs">
        <div className="relative flex-1 max-w-md">
          <Search className="w-3.5 h-3.5 text-[#64748B] absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="جستجوی نماد، سیاستمدار، ترامپ یا کد پرونده..."
            className="w-full bg-[#0B0F17] border border-[#243247] focus:border-emerald-500/60 pr-8 pl-3 py-1.5 text-xs text-white outline-none"
          />
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1 bg-[#0B0F17] p-0.5 border border-[#243247]">
            {[
              { id: 'ALL', label: 'همه بازارها' },
              { id: 'forex', label: 'فارکس و طلا' },
              { id: 'crypto', label: 'کریپتو' },
            ].map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMarketFilter(tab.id as any)}
                className={`px-2.5 py-1 text-[11px] font-bold cursor-pointer transition-all ${
                  marketFilter === tab.id ? 'bg-emerald-600 text-white' : 'text-[#94A3B8] hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 bg-[#0B0F17] p-0.5 border border-[#243247]">
            {[
              { id: 'ALL', label: 'همه جهت‌ها' },
              { id: 'BUY', label: 'خرید LONG' },
              { id: 'SELL', label: 'فروش SHORT' },
            ].map(tab => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActionFilter(tab.id as any)}
                className={`px-2.5 py-1 text-[11px] font-bold cursor-pointer transition-all ${
                  actionFilter === tab.id ? 'bg-[#0284c7] text-white' : 'text-[#94A3B8] hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {telegramNotice && (
        <div
          className={`mx-4 mt-3 px-3.5 py-2 border text-xs flex items-center gap-2 ${
            telegramNotice.ok
              ? 'bg-emerald-950/60 border-emerald-500/50 text-emerald-300'
              : 'bg-amber-950/60 border-amber-500/50 text-amber-200'
          }`}
        >
          {telegramNotice.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
          <span>{telegramNotice.text}</span>
        </div>
      )}

      {/* Disclosures Grid */}
      <div className="p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {filtered.length === 0 ? (
          <div className="col-span-full p-8 text-center text-xs text-[#94A3B8] bg-[#111827] border border-[#1E293B]">
            موردی با این فیلتر یافت نشد. فیلترها را بازنشانی کنید.
          </div>
        ) : (
          filtered.map(item => {
            const isBuy = item.action === 'BUY';
            return (
              <article
                key={item.id}
                className="bg-[#111827] border border-[#1E293B] hover:border-emerald-500/50 p-4 flex flex-col justify-between gap-3 transition-all shadow-lg"
              >
                <div className="flex flex-col gap-2.5">
                  {/* Top Badges */}
                  <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-[#1E293B]">
                    <div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={`px-2 py-0.5 text-[10px] font-black border flex items-center gap-1 ${
                          isBuy
                            ? 'bg-emerald-950 text-emerald-300 border-emerald-500/50'
                            : 'bg-rose-950 text-rose-300 border-rose-500/50'
                        }`}>
                          {isBuy ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownRight className="w-3 h-3" />}
                          <span>{isBuy ? 'خرید LONG' : 'فروش SHORT'}</span>
                        </span>
                        <strong className="text-white text-sm font-black font-mono">{item.symbol}</strong>
                        <span className="text-[10px] px-1.5 py-0.5 bg-[#0B0F17] border border-[#243247] text-cyan-300 font-mono">
                          {item.filingCode}
                        </span>
                      </div>
                      <h3 className="text-xs sm:text-sm font-bold text-white mt-1.5">
                        {item.politicianNameFa}
                      </h3>
                      <span className="text-[10px] text-[#94A3B8] block">{item.institutionFa}</span>
                    </div>

                    <div className="flex flex-col items-end font-mono shrink-0">
                      <span className="text-[10px] text-[#94A3B8]">اطمینان</span>
                      <strong className="text-sm font-black text-emerald-400">{item.confidenceScore}%</strong>
                    </div>
                  </div>

                  {/* Metadata: Tehran Time, Lag, Amount */}
                  <div className="grid grid-cols-2 gap-2 text-[10px] bg-[#0B0F17] border border-[#1E293B] p-2">
                    <div>
                      <span className="text-[#64748B] block">انتشار رسمی (تهران):</span>
                      <strong className="text-[#E2E8F0] font-mono">{formatTehranJalali(item.disclosureTimeIso)}</strong>
                    </div>
                    <div>
                      <span className="text-[#64748B] block">حجم گزارش‌شده / تاخیر:</span>
                      <strong className="text-amber-300">
                        {item.lagDays === 0 ? 'لحظه‌ای ⚡' : `${item.lagDays} روز تاخیر`}
                      </strong>
                    </div>
                    <div className="col-span-2 pt-1 border-t border-[#1E293B] flex items-center justify-between">
                      <span className="text-[#94A3B8]">بازه مبلغی:</span>
                      <strong className="text-white font-mono">{item.amountRange}</strong>
                    </div>
                  </div>

                  {/* Live Price Levels */}
                  <div className="grid grid-cols-4 gap-1.5 text-center font-mono text-[10px] bg-[#0B0F17] border border-[#1E293B] p-2" dir="ltr">
                    <div>
                      <span className="text-[#64748B] block">Entry</span>
                      <strong className="text-white">${item.entryPrice}</strong>
                    </div>
                    <div>
                      <span className="text-rose-400 block">SL</span>
                      <strong className="text-rose-300">${item.stopLoss}</strong>
                    </div>
                    <div>
                      <span className="text-emerald-400 block">TP1</span>
                      <strong className="text-emerald-300">${item.tp1}</strong>
                    </div>
                    <div>
                      <span className="text-cyan-400 block">TP2</span>
                      <strong className="text-cyan-300">${item.tp2}</strong>
                    </div>
                  </div>

                  {/* Summary */}
                  <p className="text-[11px] text-[#CBD5E1] leading-relaxed">
                    {item.summaryFa}
                  </p>

                  {/* Historical Politician Trades & Win Rate */}
                  <div className="bg-[#0E1420] border border-[#1E293B] p-2 flex flex-col gap-1.5">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-[#94A3B8] flex items-center gap-1">
                        <Award className="w-3 h-3 text-amber-400" />
                        <span>تاریخچه تریدهای قبلی این منبع:</span>
                      </span>
                      <strong className="text-emerald-400 font-mono">Win Rate: {item.historicalWinRate}%</strong>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap font-mono text-[10px]" dir="ltr">
                      {item.pastTrades.map((pt, idx) => (
                        <span
                          key={idx}
                          className={`px-1.5 py-0.5 border ${
                            pt.returnPercent >= 0
                              ? 'bg-emerald-950/50 text-emerald-300 border-emerald-600/30'
                              : 'bg-rose-950/50 text-rose-300 border-rose-600/30'
                          }`}
                        >
                          {pt.symbol} {pt.returnPercent >= 0 ? '+' : ''}{pt.returnPercent}%
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="text-[10px] text-[#64748B] flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3 text-emerald-500 shrink-0" />
                    <span className="truncate">استناد رسمی: {item.sourceAttributionFa}</span>
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="pt-2.5 border-t border-[#1E293B] grid grid-cols-3 gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => handleCopy(item)}
                    className={`py-1.5 px-2 font-bold border flex items-center justify-center gap-1 transition-all cursor-pointer ${
                      copiedId === item.id
                        ? 'bg-emerald-600 text-white border-emerald-400'
                        : 'bg-emerald-950/80 hover:bg-emerald-600 text-emerald-300 hover:text-white border-emerald-500/50'
                    }`}
                  >
                    <Copy className="w-3 h-3" />
                    <span>{copiedId === item.id ? 'ثبت شد ✓' : 'کپی‌ترید ⚡'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onApplyToChart(item)}
                    className="py-1.5 px-2 bg-[#162032] hover:bg-[#1E2D45] text-cyan-300 border border-cyan-500/40 font-bold flex items-center justify-center gap-1 transition-all cursor-pointer"
                  >
                    <TrendingUp className="w-3 h-3" />
                    <span>روی چارت</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSendToTelegram(item)}
                    disabled={sendingId === item.id}
                    className="py-1.5 px-2 bg-[#0E2236] hover:bg-[#0284c7] disabled:opacity-50 text-sky-300 hover:text-white border border-sky-500/40 font-bold flex items-center justify-center gap-1 transition-all cursor-pointer"
                  >
                    <Send className="w-3 h-3" />
                    <span>{sendingId === item.id ? '...' : 'تلگرام ✈️'}</span>
                  </button>
                </div>
              </article>
            );
          })
        )}
      </div>
    </section>
  );
};
