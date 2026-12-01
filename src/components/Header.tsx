import React, { useState, useEffect, useRef } from 'react';
import {
  Bell,
  BellOff,
  Sparkles,
  SlidersHorizontal,
  Radio,
  TrendingUp,
  TrendingDown,
  Clock,
  Award,
  Smartphone,
  Bot,
  Menu,
  X,
  Send,
  BarChart2,
  Users,
  FlaskConical,
  Landmark,
} from 'lucide-react';
import { TradingPairInfo, MetaTraderSyncConfig, Timeframe } from '../types';

interface HeaderProps {
  pairs: TradingPairInfo[];
  selectedPair: TradingPairInfo;
  onSelectPair: (pair: TradingPairInfo) => void;
  candleSecondsRemaining: number;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onOpenRiskModal: () => void;
  onOpenAiDrawer: () => void;
  isAiAuditing: boolean;
  isSafeNews: boolean;
  breakingNewsCount: number;
  mtConfig: MetaTraderSyncConfig;
  onOpenMtModal: () => void;
  timeframe?: Timeframe;
  onSelectTimeframe?: (tf: Timeframe) => void;
  onJumpToWhaleRadar?: () => void;
  onJumpToVolumeFlow?: () => void;
  botAutoPilot?: boolean;
  botBalance?: number;
  botOpenTradesCount?: number;
  onJumpToBot?: () => void;
  onJumpToTelegram?: () => void;
  onJumpToPolitics?: () => void;
  liveConnectionStatus?: 'CONNECTED' | 'CONNECTING' | 'RECONNECTING' | 'OFFLINE';
}

export const Header: React.FC<HeaderProps> = ({
  pairs,
  selectedPair,
  onSelectPair,
  candleSecondsRemaining,
  soundEnabled,
  onToggleSound,
  onOpenRiskModal,
  onOpenAiDrawer,
  isAiAuditing,
  isSafeNews,
  mtConfig,
  onOpenMtModal,
  timeframe = '1m',
  onJumpToWhaleRadar,
  onJumpToVolumeFlow,
  botAutoPilot = true,
  botBalance = 10000,
  botOpenTradesCount = 0,
  onJumpToBot,
  onJumpToTelegram,
  onJumpToPolitics,
  liveConnectionStatus = 'CONNECTED',
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const isPositive = selectedPair.change24h >= 0;

  useEffect(() => {
    const handleOutsideOrEsc = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent && e.key === 'Escape') {
        setMenuOpen(false);
        return;
      }
      if (
        e instanceof MouseEvent &&
        menuContainerRef.current &&
        !menuContainerRef.current.contains(e.target as Node)
      ) {
        setMenuOpen(false);
      }
    };
    if (menuOpen) {
      document.addEventListener('mousedown', handleOutsideOrEsc);
      document.addEventListener('keydown', handleOutsideOrEsc);
    }
    return () => {
      document.removeEventListener('mousedown', handleOutsideOrEsc);
      document.removeEventListener('keydown', handleOutsideOrEsc);
    };
  }, [menuOpen]);

  const formatRemainingTime = (totalSeconds: number) => {
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    if (hours > 0) {
      return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
    }
    return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  };

  const runMenuAction = (fn?: () => void) => {
    setMenuOpen(false);
    fn?.();
  };

  const scrollToElement = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <header
      ref={menuContainerRef}
      id="main-trading-header"
      className="bg-[#0f1115]/95 backdrop-blur-md border-b border-[#2d3748] sticky top-0 z-40 px-3 sm:px-6 py-2 shadow-md"
    >
      <div className="max-w-[1780px] mx-auto flex items-center justify-between gap-2.5">
        {/* Right/Start: Brand + Compact Single-Row Pair Selector */}
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="flex items-center gap-2 shrink-0">
            <h1 className="text-lg sm:text-xl font-black tracking-tighter leading-none text-white uppercase font-mono">
              PRECISION.ONE
            </h1>
            <span className="px-1.5 py-0.5 bg-[#48bb78] text-[#0f1115] text-[9px] font-black tracking-wider uppercase">
              {timeframe.toUpperCase()}
            </span>
          </div>

          <div className="h-5 w-px bg-[#2d3748] hidden md:block shrink-0" />

          {/* Compact Horizontal Pair Selector */}
          <div className="hidden md:flex items-center gap-1 overflow-x-auto scrollbar-none min-w-0" dir="ltr">
            {pairs.map((p) => {
              const active = p.symbol === selectedPair.symbol;
              const isGold = p.symbol === 'XAUUSD';
              const isForex = p.category === 'FOREX' || ['EURUSD', 'GBPUSD', 'USDJPY', 'AUDUSD', 'USDCAD', 'USDCHF', 'EURJPY'].includes(p.symbol);
              const fxFlags: Record<string, string> = {
                EURUSD: '🇪🇺',
                GBPUSD: '🇬🇧',
                USDJPY: '🇯🇵',
                AUDUSD: '🇦🇺',
                USDCAD: '🇨🇦',
                USDCHF: '🇨🇭',
                EURJPY: '🇪🇺',
              };
              const flagEmoji = fxFlags[p.symbol];
              return (
                <button
                  key={p.symbol}
                  id={`pair-btn-${p.symbol}`}
                  onClick={() => onSelectPair(p)}
                  className={`shrink-0 px-2 py-1 text-[11px] font-bold font-mono transition-all flex items-center gap-1 border whitespace-nowrap cursor-pointer ${
                    active
                      ? isGold
                        ? 'bg-[#ed8936] text-[#0f1115] border-[#ed8936] font-black'
                        : isForex
                          ? 'bg-[#2563eb] text-white border-[#60a5fa] font-black'
                          : 'bg-[#e2e8f0] text-[#0f1115] border-[#e2e8f0]'
                      : isGold
                        ? 'bg-[#1a202c] text-[#ed8936] border-[#ed8936]/50 hover:bg-[#ed8936]/20'
                        : isForex
                          ? 'bg-[#0f172a] text-[#60a5fa] border-[#1e3a8a] hover:bg-[#1e3a8a]/40 hover:text-white'
                          : 'bg-[#141820] text-[#a0aec0] border-[#2d3748] hover:bg-[#1a202c] hover:text-white'
                  }`}
                >
                  {isGold && <Award className="w-3 h-3 shrink-0" />}
                  {flagEmoji && <span className="text-[11px] leading-none">{flagEmoji}</span>}
                  <span>{isGold ? 'XAUUSD' : `${p.baseAsset}/${p.quoteAsset}`}</span>
                  <span className={`text-[10px] ${active && isGold ? 'text-[#0f1115]' : active ? 'text-white' : p.change24h >= 0 ? 'text-[#48bb78]' : 'text-[#f56565]'}`}>
                    {p.change24h >= 0 ? '+' : ''}{p.change24h.toFixed(1)}%
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Left/End: Compact Live Price, Timer, Telegram Test Shortcut, Hamburger Toggle */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Live Price & Countdown Compact Pill */}
          <div className="bg-[#141820] border border-[#2d3748] px-2.5 py-1 flex items-center gap-2.5 font-mono">
            <div className="flex items-center gap-1.5">
              <span className={`inline-block w-2 h-2 rounded-full ${liveConnectionStatus === 'CONNECTED' ? 'bg-[#48bb78] animate-pulse' : 'bg-[#ecc94b] animate-ping'}`} />
              <span className="text-xs sm:text-sm font-black text-white" dir="ltr">
                {selectedPair.category === 'FOREX' ? '' : '$'}
                {selectedPair.price.toLocaleString(undefined, { minimumFractionDigits: selectedPair.precision, maximumFractionDigits: selectedPair.precision })}
              </span>
              {isPositive ? (
                <TrendingUp className="w-3 h-3 text-[#48bb78]" />
              ) : (
                <TrendingDown className="w-3 h-3 text-[#f56565]" />
              )}
            </div>
            <div className="h-3.5 w-px bg-[#2d3748] hidden sm:block" />
            <div className="hidden sm:flex items-center gap-1 text-[11px] text-[#4299e1] font-bold" dir="ltr">
              <Clock className="w-3 h-3" />
              <span>{formatRemainingTime(candleSecondsRemaining)}</span>
            </div>
          </div>

          {/* Direct Telegram Test / Status Shortcut */}
          <button
            id="header-telegram-test-btn"
            type="button"
            onClick={() => runMenuAction(onJumpToTelegram)}
            className="px-2.5 py-1.5 bg-[#0e2236] hover:bg-[#0284c7] border border-sky-500/60 text-sky-300 hover:text-white text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer"
            title="تست ارسال سیگنال و تنظیمات ربات تلگرام ۲۴ ساعته"
          >
            <Send className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">تست تلگرام</span>
          </button>

          {/* Hamburger Menu Toggle Button */}
          <button
            id="hamburger-menu-toggle-btn"
            type="button"
            onClick={() => setMenuOpen(prev => !prev)}
            aria-expanded={menuOpen}
            aria-label="باز کردن منوی ابزارها"
            className={`px-2.5 py-1.5 border flex items-center gap-1.5 text-xs font-bold transition-all cursor-pointer ${
              menuOpen
                ? 'bg-[#0284c7] border-sky-400 text-white shadow-md'
                : 'bg-[#141820] hover:bg-[#1c2330] border-[#2d3748] text-[#e2e8f0]'
            }`}
          >
            {menuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            <span>منو</span>
            {botOpenTradesCount > 0 && (
              <span className="px-1.5 py-0.2 bg-emerald-500 text-black text-[10px] font-black rounded font-mono">
                {botOpenTradesCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Collapsible Hamburger Menu Drawer */}
      {menuOpen && (
        <div
          id="hamburger-menu-drawer"
          className="max-w-[1780px] mx-auto mt-2.5 pt-3 pb-2 border-t border-[#2d3748] flex flex-col gap-3 animate-in fade-in duration-150"
        >
          {/* Mobile / Tablet Pair Switcher */}
          <div className="flex md:hidden items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none" dir="ltr">
            {pairs.map((p) => {
              const active = p.symbol === selectedPair.symbol;
              return (
                <button
                  key={p.symbol}
                  onClick={() => {
                    onSelectPair(p);
                    setMenuOpen(false);
                  }}
                  className={`px-2.5 py-1 text-xs font-bold font-mono border whitespace-nowrap cursor-pointer ${
                    active ? 'bg-[#ed8936] text-[#0f1115] border-[#ed8936]' : 'bg-[#141820] text-[#cbd5e1] border-[#2d3748]'
                  }`}
                >
                  {p.symbol}
                </button>
              );
            })}
          </div>

          {/* All Navigation & Tools inside Clean Hamburger Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 text-xs">
            {/* Political Disclosures (STOCK Act / Trump WLFI) */}
            <button
              onClick={() =>
                runMenuAction(() => {
                  if (onJumpToPolitics) onJumpToPolitics();
                  else scrollToElement('political-disclosures-panel');
                })
              }
              className="p-2.5 bg-[#0f231c] hover:bg-[#15352a] border border-emerald-500/60 text-emerald-200 flex items-center gap-2 font-bold transition-all cursor-pointer text-right"
            >
              <Landmark className="w-4 h-4 text-emerald-400 shrink-0" />
              <div className="flex flex-col">
                <span>سیاست‌ترید (ترامپ / کنگره)</span>
                <span className="text-[10px] text-emerald-300/80 font-normal">افشاگری STOCK Act و WLFI</span>
              </div>
            </button>

            {/* Telegram 24/7 Test & Control */}
            <button
              onClick={() => runMenuAction(onJumpToTelegram)}
              className="p-2.5 bg-[#0e2236] hover:bg-[#13314d] border border-sky-500/60 text-sky-200 flex items-center gap-2 font-bold transition-all cursor-pointer text-right"
            >
              <FlaskConical className="w-4 h-4 text-sky-400 shrink-0" />
              <div className="flex flex-col">
                <span>تست سیگنال تلگرام ✈️</span>
                <span className="text-[10px] text-sky-300/80 font-normal">بررسی اتصال بات ۲۴/۷</span>
              </div>
            </button>

            {/* Auto Trading Paper Bot */}
            <button
              id="jump-to-bot-btn"
              onClick={() =>
                runMenuAction(() => {
                  if (onJumpToBot) onJumpToBot();
                  else scrollToElement('auto-trading-bot-root');
                })
              }
              className={`p-2.5 border flex items-center gap-2 font-bold transition-all cursor-pointer text-right ${
                botAutoPilot
                  ? 'bg-emerald-950/60 hover:bg-emerald-900/70 border-emerald-500/60 text-emerald-200'
                  : 'bg-[#141820] hover:bg-[#1c2330] border-[#2d3748] text-white'
              }`}
            >
              <Bot className="w-4 h-4 text-emerald-400 shrink-0" />
              <div className="flex flex-col">
                <span>ربات معامله‌گر خودکار</span>
                <span className="text-[10px] text-[#94a3b8] font-mono">
                  {botAutoPilot ? '🟢 فعال' : '⏸️ متوقف'} (${botBalance.toLocaleString()})
                </span>
              </div>
            </button>

            {/* MetaTrader Calibration */}
            <button
              id="open-mt-sync-btn"
              onClick={() => runMenuAction(onOpenMtModal)}
              className="p-2.5 bg-[#141820] hover:bg-[#1c2330] border border-[#4299e1]/50 text-white flex items-center gap-2 font-bold transition-all cursor-pointer text-right"
            >
              <Smartphone className="w-4 h-4 text-[#4299e1] shrink-0" />
              <div className="flex flex-col">
                <span>انطباق متاتریدر (MT4/MT5)</span>
                <span className="text-[10px] text-[#4299e1] font-mono">
                  {mtConfig.enabled ? `${mtConfig.brokerLabel}` : 'اسپات جهانی'}
                </span>
              </div>
            </button>

            {/* Whale Radar */}
            <button
              id="jump-to-whale-radar-btn"
              onClick={() =>
                runMenuAction(() => {
                  if (onJumpToWhaleRadar) onJumpToWhaleRadar();
                  else scrollToElement('top-traders-live-feed-box');
                })
              }
              className="p-2.5 bg-[#1b1428] hover:bg-[#281b3c] border border-purple-500/60 text-purple-200 flex items-center gap-2 font-bold transition-all cursor-pointer text-right"
            >
              <span className="text-base leading-none">🐋</span>
              <div className="flex flex-col">
                <span>رادار نهنگ‌ها و WLFI</span>
                <span className="text-[10px] text-purple-300/80 font-normal">رصد تراکنش‌های سنگین</span>
              </div>
            </button>

            {/* Market Volume Flow */}
            <button
              id="jump-to-volume-flow-btn"
              onClick={() =>
                runMenuAction(() => {
                  if (onJumpToVolumeFlow) onJumpToVolumeFlow();
                  else scrollToElement('market-volume-flow-root');
                })
              }
              className="p-2.5 bg-[#122321] hover:bg-[#1a3834] border border-emerald-500/60 text-emerald-200 flex items-center gap-2 font-bold transition-all cursor-pointer text-right"
            >
              <BarChart2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <div className="flex flex-col">
                <span>جریان حجم نقدینگی</span>
                <span className="text-[10px] text-emerald-300/80 font-normal">نسبت خریداران و فروشندگان</span>
              </div>
            </button>

            {/* Top Traders Live */}
            <button
              id="jump-to-top-traders-btn"
              onClick={() => runMenuAction(() => scrollToElement('top-traders-live-feed-box'))}
              className="p-2.5 bg-[#141820] hover:bg-[#1c2330] border border-[#38bdf8]/50 text-[#38bdf8] flex items-center gap-2 font-bold transition-all cursor-pointer text-right"
            >
              <Users className="w-4 h-4 shrink-0" />
              <span>معاملات تریدرهای بزرگ</span>
            </button>

            {/* Risk Management */}
            <button
              id="open-risk-settings-btn"
              onClick={() => runMenuAction(onOpenRiskModal)}
              className="p-2.5 bg-[#141820] hover:bg-[#1c2330] border border-[#ed8936]/50 text-[#ed8936] flex items-center gap-2 font-bold transition-all cursor-pointer text-right"
            >
              <SlidersHorizontal className="w-4 h-4 shrink-0" />
              <span>مدیریت سرمایه و ریسک</span>
            </button>

            {/* AI Scalp Assistant */}
            <button
              id="open-ai-chat-btn"
              onClick={() => runMenuAction(onOpenAiDrawer)}
              className="p-2.5 bg-[#143322] hover:bg-[#1b462e] border border-[#48bb78]/70 text-[#48bb78] flex items-center gap-2 font-bold transition-all cursor-pointer text-right"
            >
              <Sparkles className={`w-4 h-4 shrink-0 ${isAiAuditing ? 'animate-spin' : ''}`} />
              <span>دستیار هوشمند AI</span>
            </button>

            {/* Audio Alert Toggle */}
            <button
              id="toggle-audio-alerts-btn"
              onClick={onToggleSound}
              className={`p-2.5 border flex items-center gap-2 font-bold transition-all cursor-pointer text-right ${
                soundEnabled
                  ? 'bg-[#141820] text-[#48bb78] border-[#48bb78]/50'
                  : 'bg-[#141820] text-[#94a3b8] border-[#2d3748]'
              }`}
            >
              {soundEnabled ? <Bell className="w-4 h-4 shrink-0" /> : <BellOff className="w-4 h-4 shrink-0" />}
              <span>{soundEnabled ? 'صدای هشدار: روشن' : 'صدای هشدار: خاموش'}</span>
            </button>

            {/* News Status Tag */}
            <div
              className={`p-2.5 border flex items-center gap-2 font-bold ${
                isSafeNews
                  ? 'bg-[#141820] border-[#48bb78]/40 text-[#48bb78]'
                  : 'bg-[#1f1215] border-[#f56565]/70 text-[#f56565]'
              }`}
            >
              <Radio className="w-4 h-4 shrink-0" />
              <span>{isSafeNews ? 'پایش اخبار: امن' : 'هشدار نوسان اخبار'}</span>
            </div>
          </div>
        </div>
      )}
    </header>
  );
};
