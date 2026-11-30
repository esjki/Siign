import React, { useState, useEffect } from 'react';
import { X, RefreshCw, CheckCircle2, Sliders, Smartphone, Info, ArrowUpRight, ArrowDownRight, RotateCcw } from 'lucide-react';
import { MetaTraderSyncConfig, TradingPairInfo } from '../types';

interface MetaTraderSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: MetaTraderSyncConfig;
  onSaveConfig: (newConfig: MetaTraderSyncConfig) => void;
  activePair: TradingPairInfo;
  rawMarketPrice: number;
  onRefreshMarket: () => void;
  isRefreshing: boolean;
}

const BROKER_PRESETS: Array<{
  id: string;
  name: string;
  defaultOffset: number;
  defaultSpread: number;
  description: string;
}> = [
  { id: 'OANDA', name: 'اوآندا (OANDA / TradingView)', defaultOffset: 0.0, defaultSpread: 0.16, description: 'فید مستقیم و رسمی OANDA منطبق بر چارت تریدینگ‌ویو و متاتریدر' },
  { id: 'GLOBAL', name: 'نرخ خالص جهانی (COMEX Spot)', defaultOffset: 0.0, defaultSpread: 0.15, description: 'شاخص بین‌المللی مرجع تمام کارگزاری‌ها' },
  { id: 'EXNESS', name: 'اکسنس (Exness)', defaultOffset: 0.20, defaultSpread: 0.18, description: 'اسپرد کم، سرورهای Pro / Zero / Standard' },
  { id: 'ALPARI', name: 'آلپاری (Alpari)', defaultOffset: -0.15, defaultSpread: 0.22, description: 'حساب‌های ECN و Pro MT4/MT5' },
  { id: 'ROBOFOREX', name: 'روبوفارکس (RoboForex)', defaultOffset: 0.10, defaultSpread: 0.20, description: 'حساب‌های ECN و Prime' },
  { id: 'AMARKETS', name: 'آمارکتس (AMarkets)', defaultOffset: 0.25, defaultSpread: 0.25, description: 'سرورهای زنده متاتریدر ۴ و ۵' },
  { id: 'LITEFINANCE', name: 'لایت‌فایننس (LiteFinance)', defaultOffset: -0.10, defaultSpread: 0.24, description: 'حساب‌های ECN و کلاسیک' },
  { id: 'ICMARKETS', name: 'آی‌سی مارکتس (IC Markets)', defaultOffset: 0.05, defaultSpread: 0.12, description: 'اسپرد خام Raw Spread' },
  { id: 'CUSTOM', name: 'سفارشی (ورود دستی قیمت)', defaultOffset: 0.0, defaultSpread: 0.20, description: 'وارد کردن مستقیم عدد دیده شده در متاتریدر' },
];

export const MetaTraderSyncModal: React.FC<MetaTraderSyncModalProps> = ({
  isOpen,
  onClose,
  config,
  onSaveConfig,
  activePair,
  rawMarketPrice,
  onRefreshMarket,
  isRefreshing,
}) => {
  const [brokerId, setBrokerId] = useState(config.brokerName);
  const [offset, setOffset] = useState<number>(config.offset || 0);
  const [priceMode, setPriceMode] = useState<'MID' | 'BID' | 'ASK'>(config.priceMode || 'MID');
  const [spreadPips, setSpreadPips] = useState<number>(config.spreadPips || 0.20);
  
  // Calculate displayed calibrated price preview
  const basePrice = rawMarketPrice > 0 ? rawMarketPrice : activePair.price;
  const spreadAdjustment = priceMode === 'ASK' ? (spreadPips / 2) : priceMode === 'BID' ? -(spreadPips / 2) : 0;
  const calibratedPrice = Number((basePrice + offset + spreadAdjustment).toFixed(activePair.precision));
  
  const [targetInputPrice, setTargetInputPrice] = useState<string>(calibratedPrice.toString());

  useEffect(() => {
    setTargetInputPrice(calibratedPrice.toFixed(activePair.precision));
  }, [calibratedPrice, activePair.precision]);

  if (!isOpen) return null;

  const handleSelectBroker = (presetId: string) => {
    setBrokerId(presetId);
    const preset = BROKER_PRESETS.find(b => b.id === presetId);
    if (preset) {
      if (preset.id !== 'CUSTOM') {
        setOffset(preset.defaultOffset);
        setSpreadPips(preset.defaultSpread);
      }
    }
  };

  const handleTargetPriceChange = (valStr: string) => {
    setTargetInputPrice(valStr);
    const parsed = parseFloat(valStr);
    if (!isNaN(parsed) && parsed > 0 && basePrice > 0) {
      const diff = Number((parsed - (basePrice + spreadAdjustment)).toFixed(2));
      setOffset(diff);
      setBrokerId('CUSTOM');
    }
  };

  const adjustOffset = (delta: number) => {
    setOffset(prev => Number((prev + delta).toFixed(2)));
    setBrokerId('CUSTOM');
  };

  const handleResetToGlobal = () => {
    setBrokerId('GLOBAL');
    setOffset(0);
    setPriceMode('MID');
    setSpreadPips(0.15);
  };

  const handleSave = () => {
    const selectedPreset = BROKER_PRESETS.find(b => b.id === brokerId);
    onSaveConfig({
      enabled: brokerId !== 'GLOBAL' || offset !== 0,
      brokerName: brokerId,
      brokerLabel: selectedPreset?.name || 'سفارشی',
      offset,
      priceMode,
      spreadPips,
      lastManualPrice: calibratedPrice,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-[#141820] border border-[#2d3748] w-full max-w-xl overflow-hidden shadow-2xl flex flex-col max-h-[92vh]">
        
        {/* Header */}
        <div className="px-5 py-4 bg-[#1a202c] border-b border-[#2d3748] flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 bg-[#0f1115] border border-[#4299e1]/40 flex items-center justify-center text-[#4299e1]">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-base text-white flex items-center gap-2">
                <span>انطباق و همگام‌سازی با متاتریدر (MT4 / MT5)</span>
              </h3>
              <p className="text-xs text-[#a0aec0]">تنظیم دقیق قیمت چارت ۱ دقیقه، حد ضرر و تارگت‌ها با بروکر شما</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 bg-[#141820] hover:bg-[#2d3748] text-[#a0aec0] hover:text-white border border-[#2d3748] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 text-xs">
          
          {/* Live Global Benchmark Banner */}
          <div className="bg-[#0f1115] border border-[#2d3748] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-col">
              <span className="text-[11px] text-[#718096] uppercase font-mono tracking-wider">
                نرخ زنده مارکت جهانی ({activePair.symbol === 'XAUUSD' ? 'COMEX Gold Spot' : activePair.baseAsset})
              </span>
              <div className="flex items-center gap-2 mt-0.5">
                <span className="text-lg font-black font-mono text-white">
                  ${basePrice.toLocaleString(undefined, { minimumFractionDigits: activePair.precision, maximumFractionDigits: activePair.precision })}
                </span>
                <span className="px-1.5 py-0.5 bg-[#48bb78]/20 text-[#48bb78] text-[10px] font-bold border border-[#48bb78]/40">
                  مارکت آنلاین
                </span>
              </div>
            </div>

            <button
              onClick={onRefreshMarket}
              disabled={isRefreshing}
              className="px-3 py-1.5 bg-[#1a202c] hover:bg-[#2d3748] border border-[#2d3748] text-[#a0aec0] hover:text-white font-mono flex items-center gap-1.5 self-start sm:self-auto transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin text-[#4299e1]' : ''}`} />
              <span>بازخوانی نرخ زنده</span>
            </button>
          </div>

          {/* Broker Selector Grid */}
          <div className="flex flex-col gap-2">
            <label className="text-xs font-bold text-[#e2e8f0] flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5 text-[#ed8936]" />
              <span>انتخاب بروکر یا حالت کالیبراسیون:</span>
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {BROKER_PRESETS.map((b) => {
                const active = brokerId === b.id;
                return (
                  <button
                    key={b.id}
                    onClick={() => handleSelectBroker(b.id)}
                    className={`p-2.5 text-right border transition-all flex flex-col justify-between ${
                      active
                        ? 'bg-[#1a202c] border-[#ed8936] text-white shadow-sm'
                        : 'bg-[#141820] border-[#2d3748] text-[#a0aec0] hover:border-[#4a5568] hover:text-white'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <span className="font-bold text-xs">{b.name}</span>
                      {active && <CheckCircle2 className="w-3.5 h-3.5 text-[#ed8936]" />}
                    </div>
                    <span className="text-[10px] text-[#718096] font-mono mt-1">
                      {b.id === 'GLOBAL' ? 'شاخص پایه' : b.id === 'CUSTOM' ? 'تنظیم دستی' : `${b.defaultOffset >= 0 ? '+' : ''}${b.defaultOffset.toFixed(2)}$`}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Exact MT4/MT5 Screen Input */}
          <div className="bg-[#1a202c] border border-[#2d3748] p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-white flex items-center gap-1.5">
                <Smartphone className="w-3.5 h-3.5 text-[#4299e1]" />
                <span>قیمت لحظه‌ای روی متاتریدر شما (عدد دقیق را تایپ کنید):</span>
              </label>
              <button
                onClick={handleResetToGlobal}
                className="text-[11px] text-[#a0aec0] hover:text-[#ed8936] flex items-center gap-1 transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
                <span>بازنشانی به نرخ جهانی</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <input
                  type="number"
                  step={activePair.precision === 2 ? '0.1' : '0.001'}
                  value={targetInputPrice}
                  onChange={(e) => handleTargetPriceChange(e.target.value)}
                  className="w-full bg-[#0f1115] border border-[#2d3748] px-3 py-2.5 text-base font-mono font-black text-white focus:outline-none focus:border-[#4299e1] transition-colors pl-8 text-left"
                />
                <span className="absolute left-3 top-2.5 text-[#718096] font-mono font-bold">$</span>
              </div>

              {/* Offset indicator tag */}
              <div className="bg-[#0f1115] border border-[#2d3748] px-3 py-2 text-center min-w-[100px]">
                <span className="text-[9px] text-[#718096] block uppercase font-mono">اختلاف (Offset)</span>
                <span className={`font-mono font-black text-xs ${offset > 0 ? 'text-[#48bb78]' : offset < 0 ? 'text-[#f56565]' : 'text-[#a0aec0]'}`}>
                  {offset >= 0 ? `+${offset.toFixed(2)}` : offset.toFixed(2)}$
                </span>
              </div>
            </div>

            {/* Quick Nudge Step Buttons */}
            <div className="flex items-center gap-1.5 flex-wrap pt-1">
              <span className="text-[10px] text-[#718096]">تنظیم سریع:</span>
              <button onClick={() => adjustOffset(-1.0)} className="px-2 py-1 bg-[#141820] hover:bg-[#0f1115] border border-[#2d3748] text-[10px] font-mono text-[#f56565]">-1.00$</button>
              <button onClick={() => adjustOffset(-0.5)} className="px-2 py-1 bg-[#141820] hover:bg-[#0f1115] border border-[#2d3748] text-[10px] font-mono text-[#f56565]">-0.50$</button>
              <button onClick={() => adjustOffset(-0.1)} className="px-2 py-1 bg-[#141820] hover:bg-[#0f1115] border border-[#2d3748] text-[10px] font-mono text-[#f56565]">-0.10$</button>
              <button onClick={() => adjustOffset(+0.1)} className="px-2 py-1 bg-[#141820] hover:bg-[#0f1115] border border-[#2d3748] text-[10px] font-mono text-[#48bb78]">+0.10$</button>
              <button onClick={() => adjustOffset(+0.5)} className="px-2 py-1 bg-[#141820] hover:bg-[#0f1115] border border-[#2d3748] text-[10px] font-mono text-[#48bb78]">+0.50$</button>
              <button onClick={() => adjustOffset(+1.0)} className="px-2 py-1 bg-[#141820] hover:bg-[#0f1115] border border-[#2d3748] text-[10px] font-mono text-[#48bb78]">+1.00$</button>
            </div>
          </div>

          {/* Price Mode (Bid / Ask / Mid) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <label className="text-[11px] font-bold text-[#e2e8f0]">نوع نرخ نمایشی متاتریدر:</label>
              <div className="grid grid-cols-3 gap-1.5 bg-[#0f1115] p-1 border border-[#2d3748]">
                {(['MID', 'BID', 'ASK'] as const).map((mode) => (
                  <button
                    key={mode}
                    onClick={() => setPriceMode(mode)}
                    className={`py-1.5 text-xs font-mono font-bold transition-all ${
                      priceMode === mode
                        ? 'bg-[#4299e1] text-[#0f1115]'
                        : 'text-[#a0aec0] hover:text-white'
                    }`}
                  >
                    {mode === 'MID' ? 'میانگین Mid' : mode === 'BID' ? 'فروش Bid' : 'خرید Ask'}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-[11px] font-bold text-[#e2e8f0]">اسپرد میانگین بروکر ($):</label>
              <input
                type="number"
                step="0.05"
                value={spreadPips}
                onChange={(e) => setSpreadPips(Math.max(0, parseFloat(e.target.value) || 0))}
                className="w-full bg-[#0f1115] border border-[#2d3748] px-3 py-1.5 font-mono text-white text-left focus:outline-none focus:border-[#4299e1]"
              />
            </div>
          </div>

          {/* Educational Note */}
          <div className="p-3 bg-[#0f1115] border border-[#2d3748] flex items-start gap-2.5 text-[#a0aec0] leading-relaxed">
            <Info className="w-4 h-4 text-[#4299e1] shrink-0 mt-0.5" />
            <div className="text-[11px]">
              <span className="font-bold text-[#e2e8f0] block mb-0.5">چرا قیمت متاتریدر با شاخص‌های دیگر چند سنت تفاوت دارد؟</span>
              بروکرهای متاتریدر (اکسنس، آلپاری، آمارکتس و...) بسته به سرور معاملاتی و اسپرد اختصاصی خود بین چند سنت تا چند ده سنت با یکدیگر تفاوت نرخ دارند. با تایید این تنظیمات، تمام کندل‌های چارت، استاپ‌لاس و اهداف سود با متاتریدر شما تراز می‌گردند.
            </div>
          </div>

        </div>

        {/* Footer */}
        <div className="p-4 bg-[#1a202c] border-t border-[#2d3748] flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-mono text-white">
            <span className="text-[#718096]">خروجی نهایی:</span>
            <span className="font-bold text-[#48bb78]">${calibratedPrice}</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-4 py-2 bg-[#141820] hover:bg-[#2d3748] text-[#a0aec0] hover:text-white border border-[#2d3748] font-bold transition-colors"
            >
              انصراف
            </button>
            <button
              onClick={handleSave}
              className="px-6 py-2 bg-[#48bb78] hover:bg-[#38a169] text-[#0f1115] font-black tracking-wider transition-colors shadow-md"
            >
              تایید و همگام‌سازی
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};
