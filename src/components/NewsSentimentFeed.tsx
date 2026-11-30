import React, { useState } from 'react';
import { MarketNewsItem } from '../types';
import { Radio, AlertTriangle, ShieldCheck, Newspaper, Sparkles, ExternalLink, RefreshCw, Flame } from 'lucide-react';

interface NewsSentimentFeedProps {
  news: MarketNewsItem[];
  pairName: string;
  onAnalyzeNewsWithAi: () => void;
  isAiAnalyzingNews: boolean;
  aiNewsAnalysis: string | null;
}

export const NewsSentimentFeed: React.FC<NewsSentimentFeedProps> = ({
  news,
  pairName,
  onAnalyzeNewsWithAi,
  isAiAnalyzingNews,
  aiNewsAnalysis,
}) => {
  const [filter, setFilter] = useState<'ALL' | 'HIGH' | 'BULLISH' | 'BEARISH'>('ALL');

  // Calculate Average Sentiment
  const sentimentScore = news.length > 0
    ? Math.round(news.reduce((acc, n) => acc + n.sentimentScore, 0) / news.length)
    : 0;

  const breakingCount = news.filter(n => n.isBreaking).length;

  const filteredNews = news.filter(n => {
    if (filter === 'HIGH') return n.impact === 'HIGH';
    if (filter === 'BULLISH') return n.sentiment === 'BULLISH';
    if (filter === 'BEARISH') return n.sentiment === 'BEARISH';
    return true;
  });

  return (
    <div id="news-sentiment-panel" className="bg-[#141820] border border-[#2d3748] p-4 sm:p-5 flex flex-col gap-4 shadow-xl">
      
      {/* Header & Sentiment Gauge */}
      <div className="flex items-center justify-between flex-wrap gap-3 border-b border-[#2d3748] pb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 bg-[#1a202c] border border-[#2d3748] flex items-center justify-center text-[#4299e1]">
            <Radio className="w-4 h-4 animate-pulse" />
          </div>
          <div>
            <h3 className="font-bold text-sm sm:text-base text-white flex items-center gap-2">
              پایش لحظه‌ای اخبار و سنتیمنت کلان
              {breakingCount > 0 && (
                <span className="px-2 py-0.5 text-[10px] font-bold bg-[#f56565]/20 text-[#f56565] border border-[#f56565]/30 flex items-center gap-1">
                  <Flame className="w-3 h-3 text-[#f56565]" />
                  {breakingCount} خبر فوری
                </span>
              )}
            </h3>
            <p className="text-[11px] text-[#718096]">تحلیل تاثیر رویدادهای فاندامنتال بر نوسانات ۱ دقیقه‌ای {pairName}</p>
          </div>
        </div>

        {/* Macro Sentiment Score Pill */}
        <div className="flex items-center gap-2 bg-[#1a202c] px-3 py-1.5 border border-[#2d3748]">
          <span className="text-xs text-[#a0aec0]">شاخص سنتیمنت:</span>
          <span className={`font-mono font-bold text-sm ${
            sentimentScore > 20 ? 'text-[#48bb78]' : sentimentScore < -20 ? 'text-[#f56565]' : 'text-[#ed8936]'
          }`}>
            {sentimentScore > 0 ? `+${sentimentScore}` : sentimentScore}
          </span>
          <span className="text-[10px] text-[#718096] font-mono">(-100 تا +100)</span>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-1.5">
          {(['ALL', 'HIGH', 'BULLISH', 'BEARISH'] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-3 py-1 text-xs font-bold transition-all border ${
                filter === f
                  ? 'bg-[#0f1115] text-white border-[#48bb78]'
                  : 'bg-[#1a202c] text-[#718096] hover:text-white border-[#2d3748]'
              }`}
            >
              {f === 'ALL' ? 'همه اخبار' : f === 'HIGH' ? 'اهمیت بالا (High Impact)' : f === 'BULLISH' ? 'گاوی / مثبت' : 'خرسی / منفی'}
            </button>
          ))}
        </div>

        {/* AI Macro News Analysis Button */}
        <button
          id="analyze-news-ai-btn"
          onClick={onAnalyzeNewsWithAi}
          disabled={isAiAnalyzingNews}
          className="px-3 py-1.5 bg-[#1a202c] hover:bg-[#2d3748] border border-[#2d3748] text-xs font-bold text-[#4299e1] flex items-center gap-1.5 transition-all"
        >
          {isAiAnalyzingNews ? (
            <>
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#4299e1]" />
              <span>ارزیابی هوشمند اخبار...</span>
            </>
          ) : (
            <>
              <Sparkles className="w-3.5 h-3.5 text-[#4299e1]" />
              <span>تحلیل تله نوسانی با Gemini</span>
            </>
          )}
        </button>
      </div>

      {/* AI News Impact Breakdown Box */}
      {aiNewsAnalysis && (
        <div className="bg-[#1a202c] border border-[#4299e1]/40 p-3.5 text-xs text-[#e2e8f0] leading-relaxed font-normal whitespace-pre-line">
          <div className="flex items-center gap-1.5 text-[#4299e1] font-bold mb-2 pb-1.5 border-b border-[#2d3748]">
            <Sparkles className="w-3.5 h-3.5" />
            <span>گزارش هوش مصنوعی Gemini از اخبار و تله‌های نوسانی:</span>
          </div>
          {aiNewsAnalysis}
        </div>
      )}

      {/* News Flashcards List */}
      <div className="flex flex-col gap-2 max-h-[340px] overflow-y-auto pr-1">
        {filteredNews.map((item) => (
          <div
            key={item.id}
            className={`p-3 border transition-all ${
              item.impact === 'HIGH'
                ? 'bg-[#1a202c] border-[#ed8936]/40 hover:border-[#ed8936]'
                : 'bg-[#1a202c]/60 border-[#2d3748] hover:border-[#4a5568]'
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-1.5 flex-wrap">
              <div className="flex items-center gap-2">
                <span className={`px-2 py-0.5 text-[10px] font-bold border ${
                  item.impact === 'HIGH' ? 'bg-[#f56565]/20 text-[#f56565] border-[#f56565]/30' :
                  item.impact === 'MEDIUM' ? 'bg-[#ed8936]/20 text-[#ed8936] border-[#ed8936]/30' :
                  'bg-[#2d3748] text-[#a0aec0] border-[#4a5568]'
                }`}>
                  {item.impact === 'HIGH' ? 'تاثیر بالا' : item.impact === 'MEDIUM' ? 'تاثیر متوسط' : 'تاثیر عادی'}
                </span>

                <span className={`px-2 py-0.5 text-[10px] font-bold border ${
                  item.sentiment === 'BULLISH' ? 'bg-[#48bb78]/20 text-[#48bb78] border-[#48bb78]/30' :
                  item.sentiment === 'BEARISH' ? 'bg-[#f56565]/20 text-[#f56565] border-[#f56565]/30' :
                  'bg-[#2d3748] text-[#a0aec0] border-[#4a5568]'
                }`}>
                  {item.sentiment === 'BULLISH' ? 'مثبت / صعودی' : item.sentiment === 'BEARISH' ? 'منفی / نزولی' : 'خنثی'}
                </span>
              </div>

              <div className="flex items-center gap-2 text-[11px] text-[#718096] font-mono">
                <span>{item.source}</span>
                <span>•</span>
                <span>{item.timeAgo}</span>
              </div>
            </div>

            <h4 className="font-bold text-xs sm:text-sm text-white mb-1 leading-snug">
              {item.titleFa || item.title}
            </h4>

            <p className="text-[11px] text-[#a0aec0] leading-relaxed">
              {item.summaryFa || item.summary}
            </p>

            <div className="mt-2 flex items-center gap-1.5 text-[10px] text-[#718096] font-mono">
              <span>نمادهای مرتبط:</span>
              {item.relatedAssets.map(asset => (
                <span key={asset} className="px-1.5 py-0.5 bg-[#0f1115] border border-[#2d3748] text-[#e2e8f0]">
                  {asset}
                </span>
              ))}
            </div>
          </div>
        ))}
      </div>

    </div>
  );
};
