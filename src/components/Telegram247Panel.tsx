import React, { useState, useEffect, useCallback } from 'react';
import {
  Send,
  Radio,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  RefreshCw,
  Users,
  Clock,
  Activity,
  ExternalLink,
  Bell,
  Target,
  FlaskConical,
} from 'lucide-react';
import { ScalpSignal, TradingPairInfo } from '../types';
import { isForexSymbol, getPairPrecision } from '../utils/signalEngine';

interface TelegramTrackedSignal {
  id: string;
  symbol: string;
  direction: 'LONG' | 'SHORT';
  signalType: string;
  entryPrice: number;
  stopLoss: number;
  tp1: number;
  tp2: number;
  confluenceScore: number;
  riskRewardRatio: number;
  openedAt: number;
  tp1Hit: boolean;
  status: string;
}

interface TelegramDeliveryLog {
  id: string;
  timestamp: number;
  kind: string;
  symbol?: string;
  summaryFa: string;
  deliveredCount: number;
  status: 'SENT' | 'SKIPPED' | 'ERROR';
}

export interface TelegramStatusResponse {
  ok: boolean;
  serverScanner247: boolean;
  telegramConfigured: boolean;
  pollingActive: boolean;
  botUsername: string | null;
  botFirstName: string | null;
  subscribersCount: number;
  uptimeSeconds: number;
  lastScanAt: number | null;
  lastPollOkAt: number | null;
  lastError: string | null;
  settings: {
    autoSignalBroadcast: boolean;
    autoOutcomeUpdates: boolean;
    autoWhaleBroadcast: boolean;
    minConfluence: number;
    scanPairs: string[];
  };
  allowedPairs: string[];
  activeTrackedSignals: TelegramTrackedSignal[];
  recentLogs: TelegramDeliveryLog[];
}

interface TestSignalResult {
  ok: boolean;
  deliveredCount: number;
  subscribersCount: number;
  botUsername: string | null;
  symbol: string;
  side: 'BUY' | 'SELL';
  entryPrice?: number;
  stopLoss?: number;
  tp1?: number;
  tp2?: number;
  messageFa: string;
}

interface Telegram247PanelProps {
  currentPair: TradingPairInfo;
  activeSignal: ScalpSignal | null;
  onStatusSync?: (status: TelegramStatusResponse) => void;
}

export const Telegram247Panel: React.FC<Telegram247PanelProps> = ({
  currentPair,
  activeSignal,
  onStatusSync,
}) => {
  const [status, setStatus] = useState<TelegramStatusResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testSymbol, setTestSymbol] = useState<string>(currentPair.symbol || 'XAUUSD');
  const [testSide, setTestSide] = useState<'BUY' | 'SELL'>('BUY');
  const [testResult, setTestResult] = useState<TestSignalResult | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    setTestSymbol(currentPair.symbol);
  }, [currentPair.symbol]);

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/telegram/status');
      if (!res.ok) return;
      const data: TelegramStatusResponse = await res.json();
      setStatus(data);
      onStatusSync?.(data);
    } catch {
      // Silent retry on next poll
    } finally {
      setLoading(false);
    }
  }, [onStatusSync]);

  useEffect(() => {
    fetchStatus();
    const timer = setInterval(fetchStatus, 10000);
    return () => clearInterval(timer);
  }, [fetchStatus]);

  const updateSettings = async (patch: Partial<TelegramStatusResponse['settings']>) => {
    if (saving) return;
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/telegram/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (data.ok && data.status) {
        setStatus(data.status);
        onStatusSync?.(data.status);
        setFeedback({ ok: true, text: 'تنظیمات تلگرام ۲۴ ساعته ذخیره شد.' });
      } else {
        setFeedback({ ok: false, text: data.error || 'خطا در ذخیره تنظیمات.' });
      }
    } catch {
      setFeedback({ ok: false, text: 'ارتباط با سرور برقرار نشد.' });
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePair = (sym: string) => {
    if (!status) return;
    const current = status.settings.scanPairs;
    const exists = current.includes(sym);
    if (exists && current.length <= 1) {
      setFeedback({ ok: false, text: 'حداقل یک نماد باید برای اسکن ۲۴ ساعته فعال بماند.' });
      return;
    }
    const next = exists ? current.filter(s => s !== sym) : [...current, sym];
    updateSettings({ scanPairs: next });
  };

  const handleBroadcastNow = async () => {
    if (sending) return;
    setSending(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/telegram/broadcast-signal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbol: currentPair.symbol,
          signal: activeSignal,
        }),
      });
      const data = await res.json();
      setFeedback({
        ok: Boolean(data.ok),
        text: data.messageFa || (data.ok ? 'ارسال شد.' : 'ارسال انجام نشد.'),
      });
      await fetchStatus();
    } catch {
      setFeedback({ ok: false, text: 'خطا در برقراری ارتباط با سرور تلگرام.' });
    } finally {
      setSending(false);
    }
  };

  const handleSendTestSignal = async () => {
    if (testing) return;
    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch('/api/telegram/test-signal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbol: testSymbol,
          side: testSide,
        }),
      });
      const data: TestSignalResult = await res.json();
      setTestResult(data);
      await fetchStatus();
    } catch {
      setTestResult({
        ok: false,
        deliveredCount: 0,
        subscribersCount: 0,
        botUsername: status?.botUsername || null,
        symbol: testSymbol,
        side: testSide,
        messageFa: 'خطا در برقراری ارتباط با سرور تلگرام.',
      });
    } finally {
      setTesting(false);
    }
  };

  const formatUptime = (sec: number) => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    if (h > 0) return `${h} ساعت و ${m} دقیقه`;
    if (m > 0) return `${m} دقیقه و ${s} ثانیه`;
    return `${s} ثانیه`;
  };

  if (loading && !status) {
    return (
      <div className="p-8 text-center text-xs text-[#94a3b8] font-mono">
        در حال بارگذاری وضعیت اتصال ۲۴ ساعته تلگرام...
      </div>
    );
  }

  const botUsername = status?.botUsername || 'Signalcrmfox_bot';
  const hasSubscribers = (status?.subscribersCount || 0) > 0;

  return (
    <div id="telegram-247-panel" className="p-4 sm:p-5 bg-[#0c121d] flex flex-col gap-4 text-xs" dir="rtl">
      {/* Dedicated Signal Connection Test Box */}
      <div className="bg-gradient-to-l from-[#0f1d30] via-[#111c2b] to-[#131b29] border border-sky-500/50 p-4 flex flex-col gap-3 shadow-lg">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 pb-2.5 border-b border-sky-500/20">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-sky-500/20 border border-sky-400/50 flex items-center justify-center text-sky-300">
              <FlaskConical className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-black text-white">
                تست ارسال سیگنال و بررسی اتصال به بات تلگرام 🧪✈️
              </h3>
              <p className="text-[11px] text-[#94a3b8]">
                یک سیگنال آزمایشی با قیمت لحظه‌ای بازار به ربات{' '}
                <a
                  href={`https://t.me/${botUsername}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sky-300 font-mono hover:underline"
                  dir="ltr"
                >
                  @{botUsername}
                </a>{' '}
                ارسال کنید تا از رسیدن پیام مطمئن شوید.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap font-mono text-[10px]">
            <span className={`px-2.5 py-1 border font-bold ${
              status?.telegramConfigured
                ? 'bg-emerald-950 text-emerald-300 border-emerald-500/50'
                : 'bg-amber-950 text-amber-300 border-amber-500/50'
            }`}>
              ۱. اتصال بات: {status?.telegramConfigured ? 'متصل ✅' : 'در انتظار توکن'}
            </span>
            <span className={`px-2.5 py-1 border font-bold ${
              hasSubscribers
                ? 'bg-emerald-950 text-emerald-300 border-emerald-500/50'
                : 'bg-amber-950 text-amber-300 border-amber-500/50'
            }`}>
              ۲. اشتراک تلگرام (/start): {hasSubscribers ? `${status?.subscribersCount} چت فعال ✅` : 'منتظر /start ⏳'}
            </span>
          </div>
        </div>

        {/* Test Controls Row */}
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[#94a3b8] text-[11px]">نماد تست:</span>
            <div className="flex items-center gap-1 flex-wrap font-mono">
              {(status?.allowedPairs || [
                'XAUUSD',
                'EURUSD',
                'GBPUSD',
                'USDJPY',
                'AUDUSD',
                'USDCAD',
                'USDCHF',
                'EURJPY',
                'BTCUSDT',
                'ETHUSDT',
                'SOLUSDT',
              ]).map(sym => (
                <button
                  key={sym}
                  type="button"
                  onClick={() => setTestSymbol(sym)}
                  className={`px-2 py-1 text-[11px] font-bold border transition-all cursor-pointer ${
                    testSymbol === sym
                      ? 'bg-sky-600 text-white border-sky-400'
                      : 'bg-[#0b111b] text-[#94a3b8] border-[#243247] hover:text-white'
                  }`}
                >
                  {sym}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 bg-[#0b111b] p-0.5 border border-[#243247] font-mono">
              <button
                type="button"
                onClick={() => setTestSide('BUY')}
                className={`px-2.5 py-1 text-[11px] font-bold cursor-pointer transition-all ${
                  testSide === 'BUY' ? 'bg-emerald-700 text-white' : 'text-[#94a3b8] hover:text-white'
                }`}
              >
                خرید BUY 🟢
              </button>
              <button
                type="button"
                onClick={() => setTestSide('SELL')}
                className={`px-2.5 py-1 text-[11px] font-bold cursor-pointer transition-all ${
                  testSide === 'SELL' ? 'bg-rose-700 text-white' : 'text-[#94a3b8] hover:text-white'
                }`}
              >
                فروش SELL 🔴
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {!hasSubscribers && (
              <a
                href={`https://t.me/${botUsername}?start=connect`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3.5 py-2 bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs flex items-center gap-1.5 border border-amber-400/60 transition-all"
              >
                <span>باز کردن @{botUsername} و زدن /start</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
            <button
              id="telegram-send-test-signal-btn"
              type="button"
              onClick={handleSendTestSignal}
              disabled={testing}
              className="px-4 py-2 bg-gradient-to-r from-sky-600 to-cyan-600 hover:from-sky-500 hover:to-cyan-500 disabled:opacity-50 text-white font-black text-xs flex items-center gap-2 border border-sky-400/60 shadow-md transition-all cursor-pointer"
            >
              {testing ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <FlaskConical className="w-3.5 h-3.5" />}
              <span>ارسال سیگنال تستی به تلگرام 🧪</span>
            </button>
          </div>
        </div>

        {/* Test Result Banner */}
        {testResult && (
          <div
            className={`p-3 border flex flex-col gap-2 text-xs ${
              testResult.ok
                ? 'bg-emerald-950/50 border-emerald-500/60 text-emerald-200'
                : 'bg-amber-950/50 border-amber-500/60 text-amber-200'
            }`}
          >
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2 font-bold">
                {testResult.ok ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                )}
                <span>{testResult.messageFa}</span>
              </div>
              {!testResult.ok && (
                <a
                  href={`https://t.me/${botUsername}?start=connect`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sky-300 hover:underline font-mono text-[11px] flex items-center gap-1"
                  dir="ltr"
                >
                  <span>t.me/{botUsername}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>

            {testResult.ok && testResult.entryPrice !== undefined && (() => {
              const pfx = isForexSymbol(testResult.symbol) ? '' : '$';
              const dec = getPairPrecision(testResult.symbol, testResult.entryPrice);
              const fmt = (val?: number) => val !== undefined ? `${pfx}${val.toFixed(dec)}` : '—';
              return (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-emerald-500/20 font-mono text-[11px]" dir="ltr">
                  <div className="bg-[#0a131f] px-2.5 py-1.5 border border-emerald-500/30">
                    <span className="text-[#94a3b8] block text-[10px]">Entry ({testResult.symbol})</span>
                    <strong className="text-white">{fmt(testResult.entryPrice)}</strong>
                  </div>
                  <div className="bg-[#0a131f] px-2.5 py-1.5 border border-rose-500/30">
                    <span className="text-rose-400 block text-[10px]">Test SL</span>
                    <strong className="text-rose-300">{fmt(testResult.stopLoss)}</strong>
                  </div>
                  <div className="bg-[#0a131f] px-2.5 py-1.5 border border-emerald-500/30">
                    <span className="text-emerald-400 block text-[10px]">Test TP1</span>
                    <strong className="text-emerald-300">{fmt(testResult.tp1)}</strong>
                  </div>
                  <div className="bg-[#0a131f] px-2.5 py-1.5 border border-cyan-500/30">
                    <span className="text-cyan-400 block text-[10px]">Test TP2</span>
                    <strong className="text-cyan-300">{fmt(testResult.tp2)}</strong>
                  </div>
                </div>
              );
            })()}
          </div>
        )}
      </div>

      {/* Top Status & Setup Banner */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        <div className={`p-3.5 border flex flex-col justify-between gap-2 ${
          status?.telegramConfigured
            ? 'bg-emerald-950/30 border-emerald-500/50'
            : 'bg-amber-950/25 border-amber-500/50'
        }`}>
          <div className="flex items-center justify-between">
            <span className="font-bold text-white flex items-center gap-1.5">
              <Send className="w-4 h-4 text-sky-400" />
              <span>وضعیت اتصال بات تلگرام</span>
            </span>
            <span className={`px-2 py-0.5 text-[10px] font-mono font-bold border ${
              status?.telegramConfigured
                ? 'bg-emerald-950 text-emerald-300 border-emerald-500/50'
                : 'bg-amber-950 text-amber-300 border-amber-500/50'
            }`}>
              {status?.telegramConfigured ? 'متصل ۲۴/۷ ✅' : 'در انتظار توکن سرور'}
            </span>
          </div>

          {status?.telegramConfigured ? (
            <div className="text-[11px] text-[#cbd5e1] space-y-1">
              <div className="flex items-center justify-between">
                <span>شناسه ربات:</span>
                <a
                  href={`https://t.me/${botUsername}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-mono font-bold text-sky-300 hover:underline flex items-center gap-1"
                  dir="ltr"
                >
                  <span>@{botUsername}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              <div className="flex items-center justify-between">
                <span>وضعیت دریافت دستورات:</span>
                <strong className={status.pollingActive ? 'text-emerald-400' : 'text-amber-300'}>
                  {status.pollingActive ? 'گوش‌به‌زنگ زنده (24/7)' : 'آماده‌باش'}
                </strong>
              </div>
              {status.lastError && (
                <div className="text-[10px] text-amber-300 pt-1">{status.lastError}</div>
              )}
            </div>
          ) : (
            <div className="text-[11px] text-amber-200/90 leading-relaxed">
              موتور اسکن ۲۴ ساعته سرور هم‌اکنون روشن است. برای ارسال واقعی به تلگرام، مقدار{' '}
              <code className="px-1 py-0.5 bg-[#0a0f18] border border-amber-500/30 font-mono text-sky-300">TELEGRAM_BOT_TOKEN</code>{' '}
              را در تنظیمات <b>Secrets</b> سرور ثبت کنید و در تلگرام پیام <code className="font-mono">/start</code> بفرستید.
            </div>
          )}
        </div>

        <div className="bg-[#141b27] border border-[#222f42] p-3.5 flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between">
            <span className="font-bold text-white flex items-center gap-1.5">
              <Radio className="w-4 h-4 text-emerald-400 animate-pulse" />
              <span>اسکنر خودکار ۲۴ ساعته سرور</span>
            </span>
            <span className="px-2 py-0.5 text-[10px] font-mono font-bold bg-emerald-950 text-emerald-300 border border-emerald-600/40">
              SERVER ONLINE
            </span>
          </div>
          <div className="text-[11px] text-[#94a3b8] space-y-1 font-mono">
            <div className="flex items-center justify-between">
              <span className="font-sans">مدت کارکرد پیوسته سرور:</span>
              <strong className="text-white">{formatUptime(status?.uptimeSeconds || 0)}</strong>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-sans">آخرین اسکن بازارها:</span>
              <strong className="text-cyan-300" dir="ltr">
                {status?.lastScanAt ? new Date(status.lastScanAt).toLocaleTimeString('fa-IR') : 'در حال اجرا...'}
              </strong>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-sans">کاربران/کانال‌های متصل:</span>
              <strong className="text-emerald-400 flex items-center gap-1">
                <Users className="w-3 h-3" />
                <span>{status?.subscribersCount ?? 0} مقصد</span>
              </strong>
            </div>
          </div>
        </div>

        <div className="bg-[#141b27] border border-[#222f42] p-3.5 flex flex-col justify-between gap-2.5">
          <div>
            <span className="font-bold text-white flex items-center gap-1.5">
              <Bell className="w-4 h-4 text-amber-400" />
              <span>ارسال سیگنال زنده فعلی به تلگرام</span>
            </span>
            <p className="text-[11px] text-[#94a3b8] mt-1 leading-relaxed">
              تحلیل و سیگنال لحظه‌ای <b>{currentPair.symbol}</b> را همین الان بفرستید یا در تلگرام دستور{' '}
              <code className="font-mono text-sky-300">/signal {currentPair.symbol}</code> بزنید.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleBroadcastNow}
              disabled={sending}
              className="flex-1 py-2 px-3 bg-[#1e293b] hover:bg-[#0284c7] disabled:opacity-50 text-white font-bold text-xs flex items-center justify-center gap-1.5 border border-sky-500/40 transition-all cursor-pointer"
            >
              {sending ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              <span>ارسال سیگنال واقعی {currentPair.symbol} ✈️</span>
            </button>
            <button
              onClick={fetchStatus}
              className="p-2 bg-[#0e141f] hover:bg-[#1a2538] border border-[#222f42] text-[#94a3b8] hover:text-white cursor-pointer"
              title="بروزرسانی وضعیت"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {feedback && (
        <div
          className={`px-3.5 py-2 border text-xs flex items-center gap-2 ${
            feedback.ok
              ? 'bg-emerald-950/50 border-emerald-500/50 text-emerald-300'
              : 'bg-amber-950/50 border-amber-500/50 text-amber-200'
          }`}
        >
          {feedback.ok ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertTriangle className="w-4 h-4 shrink-0" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Middle Controls: 24/7 Rules, Pairs, and Live Tracked Signals */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-[#141b27] border border-[#222f42] p-4 flex flex-col gap-3">
          <span className="font-bold text-white text-sm flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-cyan-400" />
            <span>تنظیمات ارسال خودکار ۲۴ ساعته (حتی با مرورگر بسته)</span>
          </span>

          <label className="flex items-center justify-between p-2.5 bg-[#0e141f] border border-[#222f42] cursor-pointer">
            <div className="flex flex-col">
              <span className="font-bold text-white">ارسال خودکار سیگنال‌های اسنایپر ۲۴/۷</span>
              <span className="text-[10px] text-[#94a3b8]">فقط سیگنال‌های هم‌سو با روند 5M/15M و فیلتر ضدضرر</span>
            </div>
            <input
              type="checkbox"
              checked={Boolean(status?.settings.autoSignalBroadcast)}
              onChange={(e) => updateSettings({ autoSignalBroadcast: e.target.checked })}
              className="w-4 h-4 accent-sky-400"
            />
          </label>

          <label className="flex items-center justify-between p-2.5 bg-[#0e141f] border border-[#222f42] cursor-pointer">
            <div className="flex flex-col">
              <span className="font-bold text-white">اعلام خودکار تاچ TP1 (ریسک‌فری)، TP2 و حد ضرر</span>
              <span className="text-[10px] text-[#94a3b8]">پایش پیوسته قیمت لایو و اطلاع‌رسانی لحظه‌ای به تلگرام</span>
            </div>
            <input
              type="checkbox"
              checked={Boolean(status?.settings.autoOutcomeUpdates)}
              onChange={(e) => updateSettings({ autoOutcomeUpdates: e.target.checked })}
              className="w-4 h-4 accent-emerald-400"
            />
          </label>

          <div className="px-3 py-2 bg-[#0e141f] border border-sky-500/30 text-[11px] text-[#94a3b8] flex items-center justify-between">
            <span>حالت پیام‌رسانی ربات تلگرام:</span>
            <strong className="text-sky-300">فقط سیگنال‌های ۲۴/۷ و گزارش TP/SL (رادار نهنگ غیرفعال ✅)</strong>
          </div>

          <div>
            <div className="flex items-center justify-between text-[11px] mb-1.5">
              <span className="text-[#94a3b8]">حداقل ضریب انطباق برای ارسال به تلگرام:</span>
              <strong className="text-sky-300 font-mono">{status?.settings.minConfluence ?? 78}٪</strong>
            </div>
            <div className="grid grid-cols-4 gap-1.5 font-mono">
              {[74, 78, 82, 86].map(score => (
                <button
                  key={score}
                  onClick={() => updateSettings({ minConfluence: score })}
                  className={`py-1.5 text-[11px] font-bold border transition-all cursor-pointer ${
                    status?.settings.minConfluence === score
                      ? 'bg-sky-700 text-white border-sky-400'
                      : 'bg-[#0e141f] border-[#222f42] text-[#94a3b8] hover:text-white'
                  }`}
                >
                  {score}٪{score === 78 ? ' ★' : ''}
                </button>
              ))}
            </div>
          </div>

          <div>
            <span className="text-[11px] text-[#94a3b8] block mb-1.5">نمادهای تحت پایش ۲۴ ساعته:</span>
            <div className="flex flex-wrap gap-1.5 font-mono">
              {(status?.allowedPairs || []).map(sym => {
                const active = status?.settings.scanPairs.includes(sym);
                return (
                  <button
                    key={sym}
                    onClick={() => handleTogglePair(sym)}
                    className={`px-2.5 py-1 text-[11px] font-bold border transition-all cursor-pointer ${
                      active
                        ? 'bg-emerald-950/70 text-emerald-300 border-emerald-500/60'
                        : 'bg-[#0e141f] text-[#64748b] border-[#222f42] hover:text-white'
                    }`}
                  >
                    {active ? '✓ ' : ''}{sym}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <div className="bg-[#141b27] border border-[#222f42] p-3.5 flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-white flex items-center gap-1.5">
                <Target className="w-4 h-4 text-emerald-400" />
                <span>سیگنال‌های فعال در حال رصد ۲۴/۷ ({status?.activeTrackedSignals.length || 0})</span>
              </span>
              <span className="text-[10px] text-[#94a3b8] font-mono">TP1 / TP2 / SL</span>
            </div>

            {!status || status.activeTrackedSignals.length === 0 ? (
              <div className="p-4 text-center text-[11px] text-[#94a3b8] bg-[#0e141f] border border-[#1e2a3b]">
                هم‌اکنون سیگنال باز تاییدشده‌ای در صف رصد TP/SL نیست. به محض شکل‌گیری ستاپ با انطباق ≥{status?.settings.minConfluence ?? 78}٪ ثبت می‌شود.
              </div>
            ) : (
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {status.activeTrackedSignals.map(sig => (
                  <div
                    key={sig.id}
                    className="bg-[#0e141f] border border-[#1e2a3b] p-2 flex items-center justify-between text-[11px] font-mono"
                  >
                    <div className="flex items-center gap-2">
                      <span className={`px-1.5 py-0.5 text-[9px] font-bold ${
                        sig.direction === 'LONG' ? 'bg-emerald-950 text-emerald-300' : 'bg-rose-950 text-rose-300'
                      }`}>
                        {sig.direction}
                      </span>
                      <strong className="text-white">{sig.symbol}</strong>
                      <span className="text-[#94a3b8]">@{sig.entryPrice}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-cyan-300">{sig.confluenceScore}%</span>
                      <span className="text-[10px] font-sans text-emerald-400">
                        {sig.tp1Hit ? 'TP1 تاچ ✅' : 'فعال ⏳'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-[#141b27] border border-[#222f42] p-3.5 flex flex-col gap-2 flex-1">
            <span className="font-bold text-white flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-sky-400" />
              <span>لاگ رویدادهای اخیر تلگرام و اسکنر</span>
            </span>

            <div className="space-y-1.5 max-h-48 overflow-y-auto">
              {(status?.recentLogs || []).length === 0 ? (
                <div className="p-3 text-center text-[11px] text-[#64748b] bg-[#0e141f]">
                  هنوز رویدادی ثبت نشده است.
                </div>
              ) : (
                status?.recentLogs.map(log => (
                  <div
                    key={log.id}
                    className="bg-[#0e141f] border border-[#1e2a3b] px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Activity className="w-3 h-3 text-sky-400 shrink-0" />
                      <span className="text-[#cbd5e1] truncate">{log.summaryFa}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 font-mono text-[10px]">
                      <span className={
                        log.status === 'SENT' ? 'text-emerald-400' : log.status === 'ERROR' ? 'text-rose-400' : 'text-amber-300'
                      }>
                        {log.status === 'SENT' ? 'ارسال شد' : log.status === 'ERROR' ? 'خطا' : 'ثبت سرور'}
                      </span>
                      <span className="text-[#64748b]" dir="ltr">
                        {new Date(log.timestamp).toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
