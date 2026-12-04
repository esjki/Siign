import React, { useState } from 'react';
import { Candle, ScalpSignal, RiskManagementSettings } from '../types';
import { ShieldCheck, ShieldAlert, Sparkles, CheckCircle2, XCircle, ArrowUpRight, ArrowDownRight, Target, AlertTriangle, Scale, RefreshCw, Send } from 'lucide-react';
import { MarketSentimentHeatmap } from './MarketSentimentHeatmap';
import { isForexSymbol, getPairPrecision, calculatePositionMetrics } from '../utils/signalEngine';

interface SignalCardProps {
  signal: ScalpSignal | null;
  riskSettings: RiskManagementSettings;
  onAuditWithAi: () => void;
  isAiAuditing: boolean;
  aiAuditText: string | null;
  candles?: Candle[];
}

export const SignalCard: React.FC<SignalCardProps> = ({
  signal,
  riskSettings,
  onAuditWithAi,
  isAiAuditing,
  aiAuditText,
  candles,
}) => {
  const [isSendingTelegram, setIsSendingTelegram] = useState(false);
  const [telegramFeedback, setTelegramFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const handleSendSignalToTelegram = async () => {
    if (!signal || isSendingTelegram) return;
    setIsSendingTelegram(true);
    setTelegramFeedback(null);
    try {
      const res = await fetch('/api/telegram/broadcast-signal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ symbol: signal.pair, signal }),
      });
      const data = await res.json();
      setTelegramFeedback({
        ok: Boolean(data.ok),
        text: data.messageFa || (data.ok ? 'به تلگرام ارسال شد.' : 'ارسال انجام نشد.'),
      });
    } catch {
      setTelegramFeedback({ ok: false, text: 'خطا در ارتباط با سرور تلگرام.' });
    } finally {
      setIsSendingTelegram(false);
    }
  };

  if (!signal) {
    return (
      <div className="bg-[#141820] border border-[#2d3748] p-6 text-center text-[#718096] font-mono">
        SCANNING_MARKET_CONDITIONS...
      </div>
    );
  }

  const isBuy = signal.type === 'STRONG_BUY' || signal.type === 'BUY';
  const isSell = signal.type === 'STRONG_SELL' || signal.type === 'SELL';
  const isWait = signal.type === 'WAIT_CHOPPY';
  const isNewsTrap = signal.type === 'HIGH_RISK_NEWS';

  const isForex = isForexSymbol(signal.pair);
  const pricePrefix = isForex ? '' : '$';
  const formatPrice = (val: number) => {
    const decimals = getPairPrecision(signal.pair, val);
    return val.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  };

  const posMetrics = calculatePositionMetrics({
    pair: signal.pair,
    entryPrice: signal.entryPrice,
    stopLoss: signal.stopLoss,
    tp1: signal.tp1,
    tp2: signal.tp2,
    accountBalance: riskSettings.accountBalance,
    riskPercentagePerTrade: riskSettings.riskPercentagePerTrade,
    leverage: riskSettings.leverage,
  });

  return (
    <div id="signal-terminal-card" className="bg-[#141820] border border-[#2d3748] p-5 flex flex-col gap-5 shadow-xl relative">
      
      {/* Editorial Header: Prominent Signal Badge & Confluence Metric */}
      <div className="flex items-center justify-between flex-wrap gap-4 border-b border-[#2d3748] pb-4">
        <div className="flex items-center gap-3">
          {isBuy && (
            <div className="px-4 py-1.5 bg-[#48bb78] text-[#0f1115] font-black text-sm sm:text-base flex items-center gap-1.5 uppercase tracking-wide">
              <ArrowUpRight className="w-5 h-5" />
              <span>{signal.type === 'STRONG_BUY' ? 'STRONG BUY (خرید قوی)' : 'BUY (خرید)'}</span>
            </div>
          )}
          {isSell && (
            <div className="px-4 py-1.5 bg-[#f56565] text-[#0f1115] font-black text-sm sm:text-base flex items-center gap-1.5 uppercase tracking-wide">
              <ArrowDownRight className="w-5 h-5" />
              <span>{signal.type === 'STRONG_SELL' ? 'STRONG SELL (فروش قوی)' : 'SELL (فروش)'}</span>
            </div>
          )}
          {isWait && (
            <div className="px-3.5 py-1.5 bg-[#1a202c] border border-[#ed8936] text-[#ed8936] font-bold text-xs sm:text-sm flex items-center gap-1.5 uppercase">
              <AlertTriangle className="w-4 h-4" />
              <span>WAIT (عدم ورود / بازار رنج)</span>
            </div>
          )}
          {isNewsTrap && (
            <div className="px-3.5 py-1.5 bg-[#1a202c] border border-[#f56565] text-[#f56565] font-black text-xs sm:text-sm flex items-center gap-1.5 uppercase animate-pulse">
              <ShieldAlert className="w-4 h-4" />
              <span>HIGH VOLATILITY / NEWS TRAP</span>
            </div>
          )}
          <span className="text-[11px] font-mono text-[#38bdf8] bg-[#0f172a] px-2 py-0.5 border border-[#38bdf8]/40 font-bold uppercase">
            تایم‌فریم: {signal.timeframe.toUpperCase()}
          </span>
        </div>

        {/* Confluence Percentage Metric */}
        <div className="flex items-center gap-3 bg-[#1a202c] border border-[#2d3748] px-3.5 py-1.5">
          <div className="flex flex-col text-right">
            <span className="text-[10px] text-[#718096] font-mono uppercase tracking-wider">ضریب انطباق</span>
            <span className={`font-mono font-black text-base sm:text-lg ${
              signal.confluenceScore >= 84 ? 'text-[#48bb78]' : signal.confluenceScore >= 74 ? 'text-[#4299e1]' : 'text-[#ed8936]'
            }`}>
              {signal.confluenceScore}٪
            </span>
          </div>
          <div className="w-8 h-8 flex items-center justify-center border border-[#2d3748] font-mono text-xs font-bold text-white bg-[#0f1115]">
            {signal.confluenceScore}
          </div>
        </div>
      </div>

      {/* Anti-Loss Sniper Filter Banner */}
      {(signal.rejectionReasonFa || isBuy || isSell) && (
        <div className={`px-3.5 py-2.5 border text-xs flex items-start gap-2.5 ${
          isWait || isNewsTrap
            ? 'bg-[#1f1913] border-[#ed8936]/50 text-[#fbd38d]'
            : 'bg-[#0f2419] border-[#48bb78]/50 text-[#c6f6d5]'
        }`}>
          {isWait || isNewsTrap ? (
            <ShieldAlert className="w-4 h-4 text-[#ed8936] shrink-0 mt-0.5" />
          ) : (
            <ShieldCheck className="w-4 h-4 text-[#48bb78] shrink-0 mt-0.5" />
          )}
          <div className="flex flex-col gap-0.5 leading-relaxed">
            <span className="font-bold">
              {isWait || isNewsTrap
                ? 'سپر ضدضرر مانع ورود پرریسک شد:'
                : `ستاپ تاییدشده فوق‌دقیق (R:R 1:${signal.riskRewardRatio} | ${signal.multiTimeframeStatus.aligned ? 'تایم‌فریم‌ها هم‌راستا ✅' : 'تاییدیه روند'})`}
            </span>
            <span className="text-[11px] opacity-90">
              {signal.rejectionReasonFa || signal.aiAnalysisPersian}
            </span>
          </div>
        </div>
      )}

      {/* Target Levels & Execution Grid in Sharp Editorial Boxes */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        
        {/* Entry Level */}
        <div className="bg-[#1a202c] border border-[#2d3748] p-3 flex flex-col">
          <span className="text-[10px] text-[#718096] font-mono uppercase tracking-wider flex items-center gap-1">
            <Target className="w-3 h-3 text-[#4299e1]" />
            نقطه ورود دقیق
          </span>
          <span className="font-mono font-black text-base sm:text-lg text-white mt-1" dir="ltr">
            {pricePrefix}{formatPrice(signal.entryPrice)}
          </span>
          <span className="text-[10px] text-[#718096] font-mono" dir="ltr">
            محدوده: {pricePrefix}{formatPrice(signal.entryRange[0])}
          </span>
        </div>

        {/* Stop Loss Level */}
        <div className="bg-[#1a202c] border border-[#f56565]/40 p-3 flex flex-col">
          <span className="text-[10px] text-[#f56565] font-mono uppercase tracking-wider flex items-center gap-1">
            <ShieldAlert className="w-3 h-3 text-[#f56565]" />
            حد ضرر (Stop Loss)
          </span>
          <span className="font-mono font-black text-base sm:text-lg text-[#f56565] mt-1" dir="ltr">
            {pricePrefix}{formatPrice(signal.stopLoss)}
          </span>
          <span className="text-[10px] text-[#f56565]/80 font-mono">
            ریسک: -{posMetrics.slAccountLossPct}% بالانس (-{posMetrics.slPriceMovePct}% قیمت)
          </span>
        </div>

        {/* Take Profit 1 */}
        <div className="bg-[#1a202c] border border-[#48bb78]/40 p-3 flex flex-col">
          <span className="text-[10px] text-[#48bb78] font-mono uppercase tracking-wider flex items-center gap-1">
            <CheckCircle2 className="w-3 h-3 text-[#48bb78]" />
            تارگت اول (TP 1)
          </span>
          <span className="font-mono font-black text-base sm:text-lg text-[#48bb78] mt-1" dir="ltr">
            {pricePrefix}{formatPrice(signal.tp1)}
          </span>
          <span className="text-[10px] text-[#48bb78]/80 font-mono">
            سود: +{posMetrics.tp1AccountProfitPct}% بالانس (+{posMetrics.tp1MarginRoiPct}% با اهرم)
          </span>
        </div>

        {/* Take Profit 2 & RR */}
        <div className="bg-[#1a202c] border border-[#48bb78]/40 p-3 flex flex-col">
          <span className="text-[10px] text-[#48bb78] font-mono uppercase tracking-wider flex items-center gap-1">
            <Scale className="w-3 h-3 text-[#48bb78]" />
            تارگت دوم (TP 2)
          </span>
          <span className="font-mono font-black text-base sm:text-lg text-[#48bb78] mt-1" dir="ltr">
            {pricePrefix}{formatPrice(signal.tp2)}
          </span>
          <span className="text-[10px] text-[#4299e1] font-mono font-bold">
            +{posMetrics.tp2AccountProfitPct}% بالانس | R:R = 1 : {signal.riskRewardRatio}
          </span>
        </div>

      </div>

      {/* Capital Management & Position Sizing Guard */}
      <div className="bg-[#1a202c] border-l-2 border-l-[#ed8936] border-y border-r border-[#2d3748] p-3.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-[#0f1115] border border-[#ed8936]/40 flex items-center justify-center text-[#ed8936] shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div>
            <div className="text-xs font-bold text-white uppercase font-mono flex items-center gap-2 flex-wrap">
              <span>محاسبه حجم ورود براساس بالانس ${riskSettings.accountBalance}</span>
              <span className="px-1.5 py-0.2 bg-[#4299e1]/20 text-[#38bdf8] text-[10px] font-bold border border-[#38bdf8]/40">
                اهرم فعال: 1:{posMetrics.leverage} ({posMetrics.leverage}x)
              </span>
            </div>
            <div className="text-[11px] text-[#718096] mt-0.5 font-sans">
              حداکثر ضرر مجاز: <strong className="text-[#f56565] font-mono">${posMetrics.riskAmountUsd}</strong> ({posMetrics.slAccountLossPct}٪) | مارجین مورد نیاز با اهرم ۱:{posMetrics.leverage}: <strong className="text-[#48bb78] font-mono">${posMetrics.requiredMarginUsd.toFixed(2)}</strong> (فقط {(100 / posMetrics.leverage).toFixed(2)}٪)
            </div>
          </div>
        </div>

        <div className="bg-[#0f1115] px-3.5 py-1.5 border border-[#2d3748] font-mono text-xs text-white text-left">
          <span className="text-[#94a3b8] text-[10px] block font-sans">حجم مجاز ورود:</span>
          <span className="font-black text-[#48bb78] text-sm">
            {posMetrics.formattedVolume}
          </span>
          {(signal.pair === 'XAUUSD' || signal.pair.includes('GOLD')) && (
            <span className="text-[10px] text-[#718096] block font-sans">({(posMetrics.lotSize * 100).toFixed(2)} اونس)</span>
          )}
        </div>
      </div>

      {/* Multi-Timeframe Confirmation Bars */}
      <div className="flex items-center justify-between flex-wrap gap-2 text-xs bg-[#1a202c] p-3 border border-[#2d3748]">
        <span className="text-[#718096] font-mono uppercase text-[11px]">هم‌راستایی تایم‌فریم‌ها (MTF):</span>
        <div className="flex items-center gap-2 font-mono text-[11px]">
          <span className={`px-2.5 py-0.5 border ${
            signal.multiTimeframeStatus.tf1m === 'BULLISH' ? 'bg-[#0f1115] border-[#48bb78] text-[#48bb78]' :
            signal.multiTimeframeStatus.tf1m === 'BEARISH' ? 'bg-[#0f1115] border-[#f56565] text-[#f56565]' : 'bg-[#0f1115] border-[#2d3748] text-[#718096]'
          }`}>
            1M: {signal.multiTimeframeStatus.tf1m}
          </span>
          <span className={`px-2.5 py-0.5 border ${
            signal.multiTimeframeStatus.tf5m === 'BULLISH' ? 'bg-[#0f1115] border-[#48bb78] text-[#48bb78]' :
            signal.multiTimeframeStatus.tf5m === 'BEARISH' ? 'bg-[#0f1115] border-[#f56565] text-[#f56565]' : 'bg-[#0f1115] border-[#2d3748] text-[#718096]'
          }`}>
            5M: {signal.multiTimeframeStatus.tf5m}
          </span>
          <span className={`px-2.5 py-0.5 border ${
            signal.multiTimeframeStatus.tf15m === 'BULLISH' ? 'bg-[#0f1115] border-[#48bb78] text-[#48bb78]' :
            signal.multiTimeframeStatus.tf15m === 'BEARISH' ? 'bg-[#0f1115] border-[#f56565] text-[#f56565]' : 'bg-[#0f1115] border-[#2d3748] text-[#718096]'
          }`}>
            15M: {signal.multiTimeframeStatus.tf15m}
          </span>
        </div>
      </div>

      {/* Market Sentiment Intensity Recharts Heatmap */}
      <MarketSentimentHeatmap signal={signal} candles={candles} />

      {/* Confluence Breakdown Checklist */}
      <div className="flex flex-col gap-2">
        <span className="text-[11px] font-bold text-[#718096] uppercase font-mono tracking-wider">چک‌لیست فاکتورهای تکنیکال ۱ دقیقه:</span>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {signal.confluenceFactors.map((factor, idx) => (
            <div
              key={idx}
              className={`px-3 py-1.5 border text-[11px] flex items-center justify-between ${
                factor.passed
                  ? 'bg-[#1a202c] border-[#48bb78]/40 text-[#e2e8f0]'
                  : 'bg-[#141820] border-[#2d3748] text-[#718096]'
              }`}
            >
              <div className="flex items-center gap-2">
                {factor.passed ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#48bb78] shrink-0" />
                ) : (
                  <XCircle className="w-3.5 h-3.5 text-[#4a5568] shrink-0" />
                )}
                <span>{factor.name}</span>
              </div>
              <span className="font-mono text-[10px] text-[#718096]">{factor.weight}pt</span>
            </div>
          ))}
        </div>
      </div>

      {/* AI Deep Audit Action Button & AI Response Box */}
      <div className="pt-2 border-t border-[#2d3748] flex flex-col gap-3">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <button
            id="audit-signal-ai-btn"
            onClick={onAuditWithAi}
            disabled={isAiAuditing}
            className="px-4 py-2.5 bg-[#48bb78] hover:bg-[#38a169] disabled:opacity-50 text-[#0f1115] text-xs font-black tracking-wide uppercase font-mono flex items-center gap-2 transition-all shadow-md cursor-pointer"
          >
            {isAiAuditing ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>در حال تحلیل فوق‌دقیق با هوش مصنوعی جمینای...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                <span>بررسی موشکافانه ستاپ با هوش مصنوعی جمینای (Deep AI Audit)</span>
              </>
            )}
          </button>

          <button
            id="send-signal-telegram-btn"
            onClick={handleSendSignalToTelegram}
            disabled={isSendingTelegram}
            className="px-3.5 py-2.5 bg-[#0284c7] hover:bg-[#0369a1] disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 transition-all shadow-md cursor-pointer"
          >
            {isSendingTelegram ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
            <span>ارسال به تلگرام ✈️</span>
          </button>
        </div>

        {telegramFeedback && (
          <div className={`px-3 py-2 border text-[11px] flex items-center gap-2 ${
            telegramFeedback.ok
              ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300'
              : 'bg-amber-950/60 border-amber-500/40 text-amber-200'
          }`}>
            {telegramFeedback.ok ? (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{telegramFeedback.text}</span>
          </div>
        )}

        {/* AI Detailed Audit text display */}
        {aiAuditText && (
          <div className="bg-[#1a202c] border-l-2 border-l-[#48bb78] border-y border-r border-[#2d3748] p-4 text-xs text-[#e2e8f0] leading-relaxed font-normal whitespace-pre-line shadow-inner">
            <div className="flex items-center gap-2 text-[#48bb78] font-bold mb-2 pb-1.5 border-b border-[#2d3748] uppercase font-mono text-[11px]">
              <Sparkles className="w-3.5 h-3.5" />
              <span>ارزیابی هوشمند و راهنمای حفظ سرمایه جمینای:</span>
            </div>
            {aiAuditText}
          </div>
        )}
      </div>

    </div>
  );
};
