import React from 'react';
import { RiskManagementSettings, ScalpSignal } from '../types';
import { X, ShieldCheck, ShieldAlert, DollarSign, Percent, AlertTriangle, Zap, Volume2, Radio } from 'lucide-react';

interface RiskCalculatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: RiskManagementSettings;
  onUpdateSettings: (newSettings: RiskManagementSettings) => void;
  activeSignal: ScalpSignal | null;
  currentPrice: number;
}

export const RiskCalculatorModal: React.FC<RiskCalculatorModalProps> = ({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
  activeSignal,
  currentPrice,
}) => {
  if (!isOpen) return null;

  const maxLossUsd = (settings.accountBalance * settings.riskPercentagePerTrade) / 100;
  
  const slDelta = activeSignal ? Math.abs(activeSignal.entryPrice - activeSignal.stopLoss) : (currentPrice * 0.005);
  const slPercent = currentPrice > 0 ? (slDelta / currentPrice) : 0.005;
  const positionSizeUsd = slPercent > 0 ? (maxLossUsd / slPercent) : 100;
  const positionSizeUnits = currentPrice > 0 ? (positionSizeUsd / currentPrice) : 0.01;
  const isGoldPair = activeSignal ? (activeSignal.pair === 'XAUUSD' || activeSignal.pair.includes('GOLD')) : (currentPrice > 1000);
  const isForexPair = activeSignal ? (activeSignal.pair.includes('EUR') || activeSignal.pair.includes('GBP')) : (currentPrice > 0.5 && currentPrice < 3);
  const positionLots = isGoldPair 
    ? (positionSizeUnits / 100) 
    : isForexPair 
      ? (positionSizeUnits / 100000) 
      : positionSizeUnits;
  const requiredMarginUsd = positionSizeUsd / settings.leverage;
  const marginRequirementPercent = (100 / settings.leverage);

  const isHighRisk = settings.riskPercentagePerTrade > 2;
  const isUserLeverage500 = settings.leverage === 500;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-[#141820] border border-[#2d3748] w-full max-w-lg overflow-hidden shadow-2xl flex flex-col max-h-[90vh]">
        
        {/* Header */}
        <div className="px-5 py-4 bg-[#1a202c] border-b border-[#2d3748] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 bg-[#141820] border border-[#2d3748] flex items-center justify-center text-[#ed8936]">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-base text-white">مدیریت ریسک و فرمول حفظ سرمایه</h3>
              <p className="text-xs text-[#a0aec0]">محاسبه دقیق حجم مجاز ورود، حد ضرر و جلوگیری از لیکوییدیشن</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 bg-[#141820] hover:bg-[#2d3748] text-[#a0aec0] hover:text-white border border-[#2d3748] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-5 overflow-y-auto flex flex-col gap-4 text-xs">
          
          {/* Account Balance Input */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-bold text-[#e2e8f0] flex items-center justify-between">
              <span>کل سرمایه معاملاتی (Account Balance):</span>
              <span className="font-mono text-[#48bb78] font-bold">${settings.accountBalance.toLocaleString()}</span>
            </label>
            <div className="relative">
              <input
                type="number"
                min="10"
                max="1000000"
                step="50"
                value={settings.accountBalance}
                onChange={(e) => onUpdateSettings({ ...settings, accountBalance: Math.max(10, parseFloat(e.target.value) || 0) })}
                className="w-full bg-[#1a202c] border border-[#2d3748] px-3 py-2.5 text-sm font-mono text-white focus:outline-none focus:border-[#48bb78] transition-colors pl-8 text-left"
              />
              <span className="absolute left-3 top-3 text-[#718096] font-bold">$</span>
            </div>
          </div>

          {/* Risk Percentage per Trade Slider */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs font-bold text-[#e2e8f0]">
              <span>درصد ریسک در هر ترید اسکلپ:</span>
              <span className={`font-mono font-bold ${isHighRisk ? 'text-[#f56565]' : 'text-[#48bb78]'}`}>
                {settings.riskPercentagePerTrade}٪ (${maxLossUsd.toFixed(2)})
              </span>
            </div>
            <input
              type="range"
              min="0.25"
              max="5"
              step="0.25"
              value={settings.riskPercentagePerTrade}
              onChange={(e) => onUpdateSettings({ ...settings, riskPercentagePerTrade: parseFloat(e.target.value) })}
              className="w-full accent-[#48bb78] bg-[#1a202c] h-2 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-[#718096] font-mono">
              <span>0.5% (فوق‌العاده امن)</span>
              <span>1% (استاندارد حرفه‌ای)</span>
              <span>2% (حداکثر مجاز)</span>
              <span>5% (پرریسک)</span>
            </div>
            {isHighRisk && (
              <div className="p-2.5 bg-[#f56565]/10 border border-[#f56565]/30 text-[#f56565] text-[11px] flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-[#f56565] shrink-0" />
                <span>هشدار: ریسک بالای ۲٪ در تایم‌فریم ۱ دقیقه می‌تواند در نوسانات سریع به سرمایه آسیب بزند.</span>
              </div>
            )}
          </div>

          {/* Leverage Selector & Slider with 1:500 Preset */}
          <div className="flex flex-col gap-2 bg-[#1a202c] p-3.5 border border-[#2d3748]">
            <div className="flex items-center justify-between text-xs font-bold text-[#e2e8f0]">
              <div className="flex items-center gap-2">
                <span>اهرم معاملاتی (Leverage):</span>
                {isUserLeverage500 && (
                  <span className="px-2 py-0.5 bg-[#4299e1]/20 text-[#38bdf8] border border-[#38bdf8]/40 text-[10px] font-bold">
                    ★ ضریب ۱:۵۰۰ حساب شما
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 font-mono">
                <span className="text-[11px] text-[#94a3b8]">1:</span>
                <input
                  type="number"
                  min="1"
                  max="1000"
                  value={settings.leverage}
                  onChange={(e) => onUpdateSettings({ ...settings, leverage: Math.max(1, parseInt(e.target.value, 10) || 1) })}
                  className="w-16 bg-[#0f1115] border border-[#2d3748] px-2 py-0.5 text-center text-sm font-bold text-white focus:outline-none focus:border-[#38bdf8]"
                />
                <span className={`font-bold ${isUserLeverage500 ? 'text-[#38bdf8]' : 'text-[#4299e1]'}`}>
                  ({settings.leverage}x)
                </span>
              </div>
            </div>

            {/* Quick Leverage Preset Chips */}
            <div className="grid grid-cols-6 gap-1 font-mono text-xs">
              {[
                { val: 20, label: '1:20' },
                { val: 50, label: '1:50' },
                { val: 100, label: '1:100' },
                { val: 200, label: '1:200' },
                { val: 500, label: '1:500 ★' },
                { val: 1000, label: '1:1000' },
              ].map(p => (
                <button
                  key={p.val}
                  type="button"
                  onClick={() => onUpdateSettings({ ...settings, leverage: p.val })}
                  className={`py-1.5 px-1 text-center font-bold text-[11px] border transition-all cursor-pointer ${
                    settings.leverage === p.val
                      ? 'bg-[#0284c7] text-white border-[#38bdf8] shadow-sm font-black'
                      : p.val === 500
                        ? 'bg-[#0e141f] text-[#38bdf8] border-[#38bdf8]/40 hover:bg-[#38bdf8]/10'
                        : 'bg-[#0e141f] text-[#94a3b8] border-[#222f42] hover:text-white'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <input
              type="range"
              min="1"
              max="500"
              step="5"
              value={Math.min(500, settings.leverage)}
              onChange={(e) => onUpdateSettings({ ...settings, leverage: parseInt(e.target.value, 10) })}
              className="w-full accent-[#38bdf8] bg-[#0f1115] h-2 cursor-pointer mt-1"
            />
            <div className="flex justify-between text-[10px] text-[#718096] font-mono">
              <span>1x (اسپات)</span>
              <span>100x (استاندارد)</span>
              <span className="text-[#38bdf8] font-bold">500x (اهرم بروکر شما)</span>
            </div>

            {/* Leverage Margin Insight */}
            <div className="p-2 bg-[#0f1115] border border-[#243348] text-[11px] flex items-center justify-between font-mono">
              <span className="text-[#94a3b8] font-sans">نرخ مارجین مسدود شده بروکر:</span>
              <span className="text-white font-bold">{marginRequirementPercent.toFixed(2)}٪ ارزش پوزیشن</span>
            </div>
          </div>

          {/* Real-time Exact Calculation Summary Card */}
          <div className="bg-[#1a202c] border border-[#2d3748] p-3.5 flex flex-col gap-2">
            <span className="font-bold text-xs text-white flex items-center gap-1.5">
              <Zap className="w-4 h-4 text-[#48bb78]" />
              خروجی فرمول استاندارد کنترل ریسک با اهرم 1:{settings.leverage}:
            </span>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] font-mono">
              {/* Max Loss USD */}
              <div className="p-2.5 bg-[#141820] border border-[#2d3748] flex flex-col">
                <span className="text-[#a0aec0] text-[10px] font-sans">حداکثر ضرر مجاز در استاپ:</span>
                <span className="text-[#f56565] font-bold text-base mt-0.5">${maxLossUsd.toFixed(2)}</span>
                <span className="text-[10px] text-[#718096]">معادل {settings.riskPercentagePerTrade}٪ بالانس</span>
              </div>

              {/* Position Size & Lots */}
              <div className="p-2.5 bg-[#141820] border border-[#2d3748] flex flex-col">
                <span className="text-[#a0aec0] text-[10px] font-sans">حجم مجاز معامله:</span>
                <span className="text-[#48bb78] font-bold text-base mt-0.5">
                  {isGoldPair 
                    ? `${positionLots.toFixed(2)} Lot (طلا)` 
                    : isForexPair 
                      ? `${positionLots.toFixed(2)} Lot (فارکس)` 
                      : `${positionSizeUnits.toFixed(4)} واحد`}
                </span>
                <span className="text-[10px] text-[#718096] font-sans">ارزش کل: ${positionSizeUsd.toLocaleString(undefined, { maximumFractionDigits: 1 })}</span>
              </div>

              {/* Required Margin with 1:500 */}
              <div className="p-2.5 bg-[#141820] border border-[#2d3748] flex flex-col">
                <span className="text-[#a0aec0] text-[10px] font-sans">مارجین مسدود شده (ودیعه):</span>
                <span className="text-[#38bdf8] font-bold text-base mt-0.5">${requiredMarginUsd.toFixed(2)}</span>
                <span className="text-[10px] text-[#718096] font-sans">فقط {marginRequirementPercent.toFixed(2)}٪ با اهرم 1:{settings.leverage}</span>
              </div>
            </div>
          </div>

          {/* Safety Toggles */}
          <div className="flex flex-col gap-2 pt-2 border-t border-[#2d3748]">
            <label className="flex items-center justify-between p-3 bg-[#1a202c]/70 border border-[#2d3748] cursor-pointer">
              <div className="flex items-center gap-2.5">
                <Radio className="w-4 h-4 text-[#4299e1]" />
                <div>
                  <span className="font-bold text-white block">فیلتر خودکار تله نوسانی اخبار (News Guard)</span>
                  <span className="text-[10px] text-[#a0aec0]">توقف موقت سیگنال ۱ دقیقه در زمان انتشار اخبار با تاثیر بالا</span>
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.autoNewsFilter}
                onChange={(e) => onUpdateSettings({ ...settings, autoNewsFilter: e.target.checked })}
                className="w-4 h-4 accent-[#48bb78] cursor-pointer"
              />
            </label>

            <label className="flex items-center justify-between p-3 bg-[#1a202c]/70 border border-[#2d3748] cursor-pointer">
              <div className="flex items-center gap-2.5">
                <Volume2 className="w-4 h-4 text-[#48bb78]" />
                <div>
                  <span className="font-bold text-white block">صدای هشدار لحظه‌ای سیگنال‌ها و اخبار</span>
                  <span className="text-[10px] text-[#a0aec0]">پخش زنگ اختصاصی هنگام صدور سیگنال جدید یا رسیدن به تارگت</span>
                </div>
              </div>
              <input
                type="checkbox"
                checked={settings.soundAlertsEnabled}
                onChange={(e) => onUpdateSettings({ ...settings, soundAlertsEnabled: e.target.checked })}
                className="w-4 h-4 accent-[#48bb78] cursor-pointer"
              />
            </label>
          </div>

        </div>

        {/* Footer */}
        <div className="p-4 bg-[#1a202c] border-t border-[#2d3748] flex justify-end">
          <button
            onClick={onClose}
            className="px-6 py-2 bg-[#48bb78] hover:bg-[#38a169] text-[#0f1115] font-black text-xs transition-colors shadow-md uppercase tracking-wider"
          >
            تایید و ذخیره تنظیمات
          </button>
        </div>

      </div>
    </div>
  );
};
