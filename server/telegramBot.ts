import fs from 'fs';
import path from 'path';
import { Candle, MarketNewsItem, RiskManagementSettings, ScalpSignal } from '../src/types';
import { generate1MinuteSignal, calculatePositionMetrics } from '../src/utils/signalEngine';
import { computeAllIndicators, calculateADX, calculateChoppiness } from '../src/utils/indicators';
import { walletClusterScanner, WalletClusterSnapshot, WalletClusterScanSummary } from './walletClusterScanner';
import { aiSignalBrain, SignalOutcomeLesson } from './aiSignalBrain';

export interface TelegramScannerSettings {
  autoSignalBroadcast: boolean;
  autoOutcomeUpdates: boolean;
  autoWhaleBroadcast: boolean;
  autoWalletClusterBroadcast: boolean;
  minWalletClusterCount: number;
  walletRequireTrendAlign: boolean;
  minConfluence: number;
  scanPairs: string[];
  leverage: number;
  accountBalance: number;
  riskPercentagePerTrade: number;
}

export interface TrackedTelegramSignal {
  id: string;
  symbol: string;
  direction: 'LONG' | 'SHORT';
  signalType: ScalpSignal['type'];
  entryPrice: number;
  stopLoss: number;
  tp1: number;
  tp2: number;
  confluenceScore: number;
  riskRewardRatio: number;
  lotSize: number;
  formattedVolume: string;
  leverage: number;
  positionSizeUsd: number;
  accountBalance: number;
  openedAt: number;
  tp1Hit: boolean;
  status: 'ACTIVE' | 'TP1_HIT' | 'TP2_HIT' | 'SL_HIT' | 'BREAKEVEN_EXIT';
}

export interface TelegramDeliveryLog {
  id: string;
  timestamp: number;
  kind: 'SIGNAL' | 'OUTCOME' | 'WHALE' | 'COMMAND' | 'SYSTEM';
  symbol?: string;
  summaryFa: string;
  deliveredCount: number;
  status: 'SENT' | 'SKIPPED' | 'ERROR';
}

export interface TelegramWhaleSummary {
  id: string;
  symbol: string;
  side: 'BUY' | 'SELL';
  amountUsd: number;
  price: number;
  whaleEntity: string;
  walletLabelFa?: string;
  impactFa: string;
  timestamp: number;
}

export interface TelegramServiceDeps {
  fetchKlines: (symbol: string, interval: string, limit: number) => Promise<{ candles: Candle[]; latestPrice: number; source: string }>;
  getLivePriceMap: () => Promise<Record<string, number>>;
  getNews: () => MarketNewsItem[];
  getWhales: () => Promise<TelegramWhaleSummary[]>;
}

const ALLOWED_SCAN_PAIRS = [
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
  'BNBUSDT',
  'XRPUSDT',
] as const;
const FOREX_5_DECIMALS = new Set(['EURUSD', 'GBPUSD', 'AUDUSD', 'USDCAD', 'USDCHF']);
const FOREX_3_DECIMALS = new Set(['USDJPY', 'EURJPY']);

function isForexSymbol(symbol: string): boolean {
  return FOREX_5_DECIMALS.has(symbol) || FOREX_3_DECIMALS.has(symbol);
}

const STATE_FILE_PATH = path.resolve(process.cwd(), '.telegram-bot-state.json');

const DEFAULT_RISK_SETTINGS: RiskManagementSettings = {
  accountBalance: 1000,
  riskPercentagePerTrade: 1,
  leverage: 500,
  maxOpenTrades: 3,
  stopLossMode: 'ATR_DYNAMIC',
  trailingStopEnabled: true,
  soundAlertsEnabled: false,
  autoNewsFilter: true,
};

interface PersistedTelegramState {
  subscribers: string[];
  settings: TelegramScannerSettings;
  lastUpdateOffset: number;
  trackedSignals?: TrackedTelegramSignal[];
  outcomeLessons?: SignalOutcomeLesson[];
}

function escapeHtml(text: string | number | undefined | null): string {
  const str = String(text ?? '');
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function formatSymbolPrice(symbol: string, price: number): string {
  if (!Number.isFinite(price)) return '0';
  const decimals = FOREX_3_DECIMALS.has(symbol)
    ? 3
    : FOREX_5_DECIMALS.has(symbol)
      ? 5
      : price < 5
        ? 4
        : 2;
  return price.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function formatSymbolDisplayPrice(symbol: string, price: number): string {
  const formatted = formatSymbolPrice(symbol, price);
  return isForexSymbol(symbol) ? formatted : `$${formatted}`;
}

function formatDurationFa(ms: number): string {
  const mins = Math.max(1, Math.floor(ms / 60000));
  if (mins < 60) return `${mins} دقیقه`;
  const hrs = Math.floor(mins / 60);
  return `${hrs} ساعت و ${mins % 60} دقیقه`;
}

function isValidChatId(val: string): boolean {
  return /^-?\d{5,20}$/.test(val) || /^@[a-zA-Z0-9_]{5,32}$/.test(val);
}

const SYMBOL_ALIAS_MAP: Record<string, string> = {
  ETH: 'ETHUSDT',
  ETHUSD: 'ETHUSDT',
  ETHUSDT: 'ETHUSDT',
  BTC: 'BTCUSDT',
  BTCUSD: 'BTCUSDT',
  BTCUSDT: 'BTCUSDT',
  SOL: 'SOLUSDT',
  SOLUSD: 'SOLUSDT',
  SOLUSDT: 'SOLUSDT',
  BNB: 'BNBUSDT',
  BNBUSD: 'BNBUSDT',
  BNBUSDT: 'BNBUSDT',
  XRP: 'XRPUSDT',
  XRPUSD: 'XRPUSDT',
  XRPUSDT: 'XRPUSDT',
  GOLD: 'XAUUSD',
  XAU: 'XAUUSD',
  XAUUSD: 'XAUUSD',
  PAXG: 'XAUUSD',
  PAXGUSD: 'XAUUSD',
  PAXGUSDT: 'XAUUSD',
};

export function normalizeTradingSymbol(raw?: string | null): string {
  const cleaned = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[\s/_-]+/g, '');
  if (!cleaned) return '';
  return SYMBOL_ALIAS_MAP[cleaned] || cleaned;
}

class Telegram247Service {
  private deps: TelegramServiceDeps | null = null;
  private started = false;
  private startedAt = Date.now();
  private botUsername: string | null = null;
  private botFirstName: string | null = null;
  private pollingActive = false;
  private lastScanAt: number | null = null;
  private lastPollOkAt: number | null = null;
  private lastError: string | null = null;

  private subscribers = new Set<string>();
  private lastUpdateOffset = 0;

  private settings: TelegramScannerSettings = {
    autoSignalBroadcast: true,
    autoOutcomeUpdates: true,
    autoWhaleBroadcast: false,
    autoWalletClusterBroadcast: true,
    minWalletClusterCount: 3,
    walletRequireTrendAlign: true,
    minConfluence: 86,
    scanPairs: ['XAUUSD', 'EURUSD', 'GBPUSD', 'USDJPY', 'AUDUSD', 'USDCAD', 'USDCHF', 'EURJPY', 'BTCUSDT', 'ETHUSDT'],
    leverage: 500,
    accountBalance: 1000,
    riskPercentagePerTrade: 1,
  };

  private trackedSignals: TrackedTelegramSignal[] = [];
  private outcomeLessons: SignalOutcomeLesson[] = [];
  private signalCooldowns = new Map<string, number>();
  private walletClusterCooldowns = new Map<string, number>();
  private symbolCooldowns = new Map<string, { timestamp: number; direction: 'LONG' | 'SHORT' }>();
  private postSlLocks = new Map<string, { timestamp: number; failedDirection: 'LONG' | 'SHORT' }>();
  private sentWhaleIds = new Set<string>();
  private logs: TelegramDeliveryLog[] = [];

  private scanTimer: NodeJS.Timeout | null = null;
  private outcomeTimer: NodeJS.Timeout | null = null;
  private whaleTimer: NodeJS.Timeout | null = null;
  private checkingOutcomes = false;

  constructor() {
    this.loadState();
    this.syncEnvChatIds();
  }

  private getBotToken(): string {
    return (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  }

  private syncEnvChatIds() {
    const rawEnvChats = (process.env.TELEGRAM_CHAT_ID || '').trim();
    if (!rawEnvChats) return;
    rawEnvChats
      .split(',')
      .map(s => s.trim())
      .filter(s => isValidChatId(s))
      .forEach(id => this.subscribers.add(id));
  }

  private getActiveTargets(): string[] {
    this.syncEnvChatIds();
    return Array.from(this.subscribers);
  }

  private getEffectiveRiskSettings(): RiskManagementSettings {
    return {
      ...DEFAULT_RISK_SETTINGS,
      accountBalance: this.settings.accountBalance,
      riskPercentagePerTrade: this.settings.riskPercentagePerTrade,
      leverage: this.settings.leverage,
    };
  }

  private loadState() {
    try {
      if (!fs.existsSync(STATE_FILE_PATH)) return;
      const raw = fs.readFileSync(STATE_FILE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedTelegramState>;
      if (Array.isArray(parsed.subscribers)) {
        parsed.subscribers
          .map(s => String(s).trim())
          .filter(s => isValidChatId(s))
          .forEach(id => this.subscribers.add(id));
      }
      if (parsed.settings && typeof parsed.settings === 'object') {
        const s = parsed.settings;
        if (typeof s.autoSignalBroadcast === 'boolean') this.settings.autoSignalBroadcast = s.autoSignalBroadcast;
        if (typeof s.autoOutcomeUpdates === 'boolean') this.settings.autoOutcomeUpdates = s.autoOutcomeUpdates;
        this.settings.autoWhaleBroadcast = false;
        if (typeof s.autoWalletClusterBroadcast === 'boolean') {
          this.settings.autoWalletClusterBroadcast = s.autoWalletClusterBroadcast;
        }
        if (typeof s.minWalletClusterCount === 'number' && Number.isFinite(s.minWalletClusterCount)) {
          this.settings.minWalletClusterCount = Math.min(10, Math.max(2, Math.round(s.minWalletClusterCount)));
        }
        if (typeof s.walletRequireTrendAlign === 'boolean') {
          this.settings.walletRequireTrendAlign = s.walletRequireTrendAlign;
        }
        if (typeof s.minConfluence === 'number' && s.minConfluence >= 65 && s.minConfluence <= 95) {
          this.settings.minConfluence = Math.round(s.minConfluence);
        }
        if (Array.isArray(s.scanPairs)) {
          const valid = s.scanPairs.filter((p): p is string => ALLOWED_SCAN_PAIRS.includes(p as any));
          if (valid.length > 0) this.settings.scanPairs = valid;
        }
        if (typeof s.leverage === 'number' && Number.isFinite(s.leverage) && s.leverage >= 1 && s.leverage <= 2000) {
          this.settings.leverage = Math.round(s.leverage);
        }
        if (typeof s.accountBalance === 'number' && Number.isFinite(s.accountBalance) && s.accountBalance >= 10) {
          this.settings.accountBalance = Number(s.accountBalance.toFixed(2));
        }
        if (typeof s.riskPercentagePerTrade === 'number' && Number.isFinite(s.riskPercentagePerTrade) && s.riskPercentagePerTrade >= 0.1 && s.riskPercentagePerTrade <= 10) {
          this.settings.riskPercentagePerTrade = Number(s.riskPercentagePerTrade.toFixed(2));
        }
      }
      if (Array.isArray(parsed.trackedSignals)) {
        this.trackedSignals = parsed.trackedSignals.slice(0, 20);
      }
      if (Array.isArray(parsed.outcomeLessons)) {
        this.outcomeLessons = parsed.outcomeLessons.slice(0, 30);
      }
      if (typeof parsed.lastUpdateOffset === 'number' && Number.isFinite(parsed.lastUpdateOffset)) {
        this.lastUpdateOffset = parsed.lastUpdateOffset;
      }
    } catch {
      // Ignore corrupt/missing local state on boot
    }
  }

  private saveState() {
    try {
      const payload: PersistedTelegramState = {
        subscribers: Array.from(this.subscribers),
        settings: this.settings,
        lastUpdateOffset: this.lastUpdateOffset,
        trackedSignals: this.trackedSignals.slice(0, 20),
        outcomeLessons: this.outcomeLessons.slice(0, 30),
      };
      fs.writeFileSync(STATE_FILE_PATH, JSON.stringify(payload, null, 2), 'utf8');
    } catch {
      // Ignore write failures in read-only filesystems
    }
  }

  private recordOutcomeLesson(
    item: TrackedTelegramSignal,
    outcome: 'TP2_HIT' | 'BREAKEVEN_EXIT' | 'SL_HIT'
  ) {
    const durationMinutes = Math.max(1, Math.round((Date.now() - item.openedAt) / 60000));
    const lessonFa =
      outcome === 'SL_HIT'
        ? `سیگنال ${item.direction} روی ${item.symbol} (انطباق ${item.confluenceScore}٪) طی ${durationMinutes} دقیقه به SL خورد — از تکرار ورود مشابه بدون تایید ساختار بالاتر پرهیز شود.`
        : outcome === 'TP2_HIT'
          ? `سیگنال ${item.direction} روی ${item.symbol} (انطباق ${item.confluenceScore}٪) طی ${durationMinutes} دقیقه کامل به TP2 رسید — الگوی موفق.`
          : `سیگنال ${item.direction} روی ${item.symbol} TP1 را زد و ریسک‌فری بسته شد (${durationMinutes} دقیقه).`;
    this.outcomeLessons.unshift({
      id: item.id,
      symbol: item.symbol,
      direction: item.direction,
      signalType: item.signalType,
      outcome,
      confluenceScore: item.confluenceScore,
      entryPrice: item.entryPrice,
      stopLoss: item.stopLoss,
      tp1: item.tp1,
      durationMinutes,
      lessonFa,
      recordedAt: Date.now(),
    });
    if (this.outcomeLessons.length > 30) {
      this.outcomeLessons = this.outcomeLessons.slice(0, 30);
    }
  }

  private pushLog(entry: Omit<TelegramDeliveryLog, 'id' | 'timestamp'>) {
    this.logs.unshift({
      ...entry,
      id: `tglog_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: Date.now(),
    });
    if (this.logs.length > 35) {
      this.logs = this.logs.slice(0, 35);
    }
  }

  public start(deps: TelegramServiceDeps) {
    this.deps = deps;
    if (this.started) return;
    this.started = true;
    this.startedAt = Date.now();

    // Always run 24/7 Signal & Outcome Scanner on the backend
    setTimeout(() => {
      void this.runScheduledMarketScan();
    }, 6000);

    this.scanTimer = setInterval(() => {
      void this.runScheduledMarketScan();
    }, 45 * 1000);

    this.outcomeTimer = setInterval(() => {
      void this.checkTrackedOutcomes();
    }, 5 * 1000);

    // Real on-chain Hyperliquid Smart-Wallet Cluster scanner (>= N winning wallets consensus)
    setTimeout(() => {
      void this.scanAndBroadcastWalletClusters();
    }, 12000);

    this.whaleTimer = setInterval(() => {
      void this.scanAndBroadcastWalletClusters();
    }, 90 * 1000);

    this.pushLog({
      kind: 'SYSTEM',
      summaryFa: 'موتور اسکن ۲۴ ساعته سیگنال و مدیریت پوزیشن سرور روشن شد.',
      deliveredCount: 0,
      status: 'SENT',
    });

    const token = this.getBotToken();
    if (token) {
      void this.initBotAndStartPolling();
    } else {
      console.log('ℹ️ Telegram Bot: TELEGRAM_BOT_TOKEN not set yet. 24/7 scanner running in standby mode.');
    }
  }

  private async callTelegramApi<T = any>(
    method: string,
    body?: Record<string, unknown>,
    timeoutMs: number = 12000
  ): Promise<{ ok: boolean; result?: T; description?: string; error_code?: number }> {
    const token = this.getBotToken();
    if (!token) {
      return { ok: false, description: 'TELEGRAM_BOT_TOKEN is not configured' };
    }

    const url = `https://api.telegram.org/bot${token}/${method}`;
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(timeoutMs),
      });
      const json = (await response.json()) as { ok: boolean; result?: T; description?: string; error_code?: number };
      return json;
    } catch {
      return {
        ok: false,
        description: 'Network timeout contacting Telegram',
      };
    }
  }

  private async initBotAndStartPolling() {
    if (this.pollingActive) return;

    const me = await this.callTelegramApi<{ id: number; username?: string; first_name?: string }>('getMe');
    if (me.ok && me.result) {
      this.botUsername = me.result.username || null;
      this.botFirstName = me.result.first_name || 'Scalp 24/7 Bot';
      this.lastError = null;
      console.log(`✅ Telegram 24/7 Bot connected as @${this.botUsername || 'bot'}`);

      await this.callTelegramApi('setMyCommands', {
        commands: [
          { command: 'start', description: 'فعال‌سازی دریافت سیگنال‌های ۲۴ ساعته' },
          { command: 'sendall', description: 'ارسال مجدد همه سیگنال‌ها و کیف پول‌ها به کانال' },
          { command: 'signal', description: 'دریافت فوری سیگنال (مثال: /signal XAUUSD یا USDJPY)' },
          { command: 'wallets', description: 'مشاهده اجماع کیف پول‌های برتر (حداقل ۳ کیف پول)' },
          { command: 'minwallets', description: 'تنظیم حداقل تعداد کیف پول (مثال: /minwallets 3)' },
          { command: 'wallets_on', description: 'روشن کردن سیگنال اجماع کیف پول‌ها' },
          { command: 'wallets_off', description: 'خاموش کردن سیگنال کیف پول‌ها' },
          { command: 'status', description: 'وضعیت اسکنر ۲۴ ساعته و سیگنال‌های باز' },
          { command: 'leverage', description: 'تغییر اهرم محاسبه لات و سود (مثال: /leverage 500)' },
          { command: 'risk', description: 'تنظیم بالانس و ریسک (مثال: /risk 1000 1)' },
          { command: 'chatid', description: 'نمایش شناسه عددی Chat ID شما' },
          { command: 'alerts_on', description: 'روشن کردن هشدار خودکار' },
          { command: 'alerts_off', description: 'توقف موقت هشدار خودکار' },
          { command: 'stop', description: 'لغو اشتراک بات' },
        ],
      });

      this.pushLog({
        kind: 'SYSTEM',
        summaryFa: `ربات تلگرام @${this.botUsername || 'Bot'} متصل شد و ۲۴ ساعته آماده پاسخ‌گویی است.`,
        deliveredCount: this.getActiveTargets().length,
        status: 'SENT',
      });
    } else {
      this.lastError = 'اتصال به تلگرام برقرار نشد (توکن ربات را در Secrets بررسی کنید)';
      console.warn('⚠️ Telegram getMe failed:', me.description);
    }

    this.pollingActive = true;
    void this.pollUpdatesLoop();
  }

  private async pollUpdatesLoop() {
    let backoffMs = 2000;

    while (this.pollingActive) {
      const token = this.getBotToken();
      if (!token) {
        this.pollingActive = false;
        break;
      }

      try {
        const res = await this.callTelegramApi<any[]>(
          'getUpdates',
          {
            offset: this.lastUpdateOffset,
            timeout: 25,
            allowed_updates: ['message', 'channel_post', 'callback_query', 'my_chat_member'],
          },
          33000
        );

        if (res.ok && Array.isArray(res.result)) {
          this.lastPollOkAt = Date.now();
          this.lastError = null;
          backoffMs = 1500;

          for (const update of res.result) {
            if (typeof update.update_id === 'number') {
              this.lastUpdateOffset = update.update_id + 1;
            }
            await this.handleTelegramUpdate(update);
          }

          if (res.result.length > 0) {
            this.saveState();
          }
        } else {
          if (res.error_code === 409) {
            this.lastError = 'تداخل polling تلگرام (یک نمونه دیگر از بات در حال اجراست)';
            backoffMs = Math.min(20000, backoffMs * 2);
          } else {
            backoffMs = Math.min(15000, backoffMs * 1.5);
          }
        }
      } catch {
        backoffMs = Math.min(15000, backoffMs * 1.5);
      }

      await new Promise(resolve => setTimeout(resolve, backoffMs));
    }
  }

  private buildQuickMenuKeyboard() {
    return {
      inline_keyboard: [
        [
          { text: '🥇 طلا XAUUSD', callback_data: 'signal:XAUUSD' },
          { text: '₿ بیت‌کوین BTCUSDT', callback_data: 'signal:BTCUSDT' },
        ],
        [
          { text: '💶 یورو EURUSD', callback_data: 'signal:EURUSD' },
          { text: '💷 پوند GBPUSD', callback_data: 'signal:GBPUSD' },
        ],
        [
          { text: '💴 ین USDJPY', callback_data: 'signal:USDJPY' },
          { text: '🇦🇺 آزی AUDUSD', callback_data: 'signal:AUDUSD' },
        ],
        [
          { text: '🇨🇦 کانادا USDCAD', callback_data: 'signal:USDCAD' },
          { text: '🇨🇭 فرانک USDCHF', callback_data: 'signal:USDCHF' },
        ],
        [
          { text: '🇪🇺🇯🇵 EURJPY', callback_data: 'signal:EURJPY' },
          { text: '🐋 اجماع کیف پول‌ها (≥3)', callback_data: 'action:wallets' },
        ],
        [
          { text: '📢 ارسال مجدد همه به کانال', callback_data: 'action:sendall' },
          { text: '🛡️ وضعیت ربات ۲۴/۷', callback_data: 'action:status' },
        ],
      ],
    };
  }

  private async handleTelegramUpdate(update: any) {
    // Auto-register channels / groups when the bot is added as administrator or member
    if (update.my_chat_member?.chat?.id) {
      const mcm = update.my_chat_member;
      const chatId = String(mcm.chat.id);
      const chatTitle = String(mcm.chat.title || mcm.chat.username || chatId);
      const newStatus = String(mcm.new_chat_member?.status || '');
      if (isValidChatId(chatId)) {
        if (newStatus === 'administrator' || newStatus === 'member') {
          const isNew = !this.subscribers.has(chatId);
          this.subscribers.add(chatId);
          this.saveState();
          if (isNew) {
            this.pushLog({
              kind: 'SYSTEM',
              summaryFa: `کانال/گروه «${chatTitle}» به ربات متصل شد و در فهرست ارسال قرار گرفت.`,
              deliveredCount: 1,
              status: 'SENT',
            });
            await this.sendMessage(
              chatId,
              `✅ <b>کانال/گروه با موفقیت به ربات اسنایپر ۲۴ ساعته متصل شد!</b>\nاز این پس همه سیگنال‌های زنده و اجماع کیف پول‌ها (≥${this.settings.minWalletClusterCount} کیف پول) به صورت خودکار اینجا ارسال می‌شوند.\nبرای ارسال فوری همه سیگنال‌ها دستور <code>/sendall</code> را بزنید.`
            );
          }
        } else if (newStatus === 'left' || newStatus === 'kicked') {
          this.subscribers.delete(chatId);
          this.saveState();
        }
      }
      return;
    }

    if (update.callback_query) {
      const cq = update.callback_query;
      const chatId = cq.message?.chat?.id ? String(cq.message.chat.id) : null;
      const data = String(cq.data || '');

      await this.callTelegramApi('answerCallbackQuery', { callback_query_id: cq.id });
      if (!chatId) return;

      if (data.startsWith('signal:')) {
        const sym = data.replace('signal:', '').toUpperCase();
        await this.replyWithLiveSignal(chatId, sym);
      } else if (data === 'action:wallets' || data === 'action:whales') {
        await this.replyWithWalletClusters(chatId);
      } else if (data === 'action:sendall') {
        if (isValidChatId(chatId) && !this.subscribers.has(chatId)) {
          this.subscribers.add(chatId);
          this.saveState();
        }
        await this.broadcastAllSignalsAndWallets();
      } else if (data === 'action:status') {
        await this.replyWithStatus(chatId);
      }
      return;
    }

    const isChannelPost = Boolean(update.channel_post && !update.message);
    const msg = update.message || update.channel_post;
    if (!msg || !msg.chat?.id) return;

    const chatId = String(msg.chat.id);
    const text = String(msg.text || msg.caption || '').trim();

    // Auto-register channels whenever any message/command arrives from a channel where bot is admin
    if (isChannelPost && isValidChatId(chatId) && !this.subscribers.has(chatId)) {
      this.subscribers.add(chatId);
      this.saveState();
    }

    if (!text) return;
    if (isChannelPost && !text.startsWith('/')) return;

    const parts = text.split(/\s+/);
    const cmd = parts[0].toLowerCase().split('@')[0];
    const arg = (parts[1] || '').toUpperCase();

    if (cmd === '/sendall' || cmd === '/resend') {
      if (isValidChatId(chatId) && !this.subscribers.has(chatId)) {
        this.subscribers.add(chatId);
        this.saveState();
      }
      const res = await this.broadcastAllSignalsAndWallets();
      if (!res.ok) {
        await this.sendMessage(chatId, `⚠️ ${escapeHtml(res.messageFa)}`);
      }
      return;
    }

    if (cmd === '/start') {
      if (isValidChatId(chatId)) {
        this.subscribers.add(chatId);
        this.saveState();
      }
      const welcome = [
        '🚀 <b>ربات سیگنال اسنایپر ۲۴ ساعته متصل شد!</b>',
        '',
        'از این لحظه حتی زمانی که مرورگر شما بسته باشد، سرور ۲۴ ساعته بازارها را رصد کرده و سیگنال‌های معاملاتی دقیق را همراه با حجم (Lot)، اهرم و درصد سود ارسال می‌کند:',
        '• <b>سیگنال‌های دقیق تایم‌فریم 15M با تایید روند 1H و 5M</b> (طلا، جفت‌ارزهای اصلی فارکس و کریپتو)',
        '• <b>اعلام لحظه‌ای تاچ شدن TP1 (ریسک‌فری)</b>، TP2 و <b>حد ضرر (SL)</b> با درصد سود/ضرر و لات',
        '',
        `📊 جفت‌ارزهای تحت پایش ۲۴/۷: <code>${escapeHtml(this.settings.scanPairs.join(', '))}</code>`,
        `⚡ اهرم: <b>1:${this.settings.leverage}</b> | 💰 بالانس مبنا: <b>$${this.settings.accountBalance}</b> | ⚖️ ریسک: <b>${this.settings.riskPercentagePerTrade}%</b>`,
        `🛡️ حداقل انطباق فیلتر: <b>${this.settings.minConfluence}%</b>`,
        `🆔 شناسه Chat ID شما: <code>${escapeHtml(chatId)}</code> (خودکار ثبت شد ✅)`,
      ].join('\n');

      await this.sendMessage(chatId, welcome, this.buildQuickMenuKeyboard());
      this.pushLog({
        kind: 'COMMAND',
        summaryFa: 'کاربر جدید با دستور /start به بات تلگرام متصل شد.',
        deliveredCount: 1,
        status: 'SENT',
      });
      return;
    }

    if (cmd === '/stop') {
      this.subscribers.delete(chatId);
      this.saveState();
      await this.sendMessage(
        chatId,
        '⏸️ اشتراک دریافت خودکار سیگنال‌های ۲۴ ساعته برای این چت غیرفعال شد.\nهر زمان خواستید دوباره دستور /start را ارسال کنید.'
      );
      return;
    }

    if (cmd === '/alerts_on') {
      if (isValidChatId(chatId)) this.subscribers.add(chatId);
      this.settings.autoSignalBroadcast = true;
      this.saveState();
      await this.sendMessage(chatId, '🟢 ارسال خودکار سیگنال‌های ۲۴ ساعته <b>روشن</b> شد.');
      return;
    }

    if (cmd === '/alerts_off') {
      this.settings.autoSignalBroadcast = false;
      this.saveState();
      await this.sendMessage(chatId, '⏸️ ارسال خودکار سیگنال‌ها موقتاً <b>متوقف</b> شد (برای روشن شدن: /alerts_on).');
      return;
    }

    if (cmd === '/wallets' || cmd === '/whales') {
      await this.replyWithWalletClusters(chatId);
      return;
    }

    if (cmd === '/wallets_on') {
      if (isValidChatId(chatId)) this.subscribers.add(chatId);
      this.settings.autoWalletClusterBroadcast = true;
      this.saveState();
      await this.sendMessage(
        chatId,
        `🐋 سیگنال اجماع کیف پول‌های برتر با شرط <b>حداقل ${this.settings.minWalletClusterCount} کیف پول هم‌جهت</b> <b>روشن</b> شد ✅`
      );
      return;
    }

    if (cmd === '/wallets_off') {
      this.settings.autoWalletClusterBroadcast = false;
      this.saveState();
      await this.sendMessage(chatId, '⏸️ ارسال خودکار سیگنال اجماع کیف پول‌ها خاموش شد (برای روشن شدن: /wallets_on).');
      return;
    }

    if (cmd === '/minwallets') {
      const cnt = Number((parts[1] || '').replace(/[^\d]/g, ''));
      if (!Number.isFinite(cnt) || cnt < 2 || cnt > 10) {
        await this.sendMessage(
          chatId,
          `👥 حداقل تعداد کیف پول فعلی: <b>${this.settings.minWalletClusterCount} کیف پول</b>\nبرای تغییر مثال بفرستید: <code>/minwallets 3</code> یا <code>/minwallets 4</code>`
        );
        return;
      }
      this.settings.minWalletClusterCount = Math.round(cnt);
      this.saveState();
      await this.sendMessage(
        chatId,
        `✅ شرط حداقل کیف پول هم‌جهت روی <b>${this.settings.minWalletClusterCount} کیف پول واقعی برتر</b> تنظیم شد.`
      );
      return;
    }

    if (cmd === '/status') {
      await this.replyWithStatus(chatId);
      return;
    }

    if (cmd === '/signal') {
      const normalized = normalizeTradingSymbol(arg);
      const targetSym = arg ? (normalized || 'XAUUSD') : 'XAUUSD';
      await this.replyWithLiveSignal(chatId, targetSym);
      return;
    }

    if (cmd === '/leverage') {
      const levVal = Number((parts[1] || '').replace(/[^\d.]/g, ''));
      if (!Number.isFinite(levVal) || levVal < 1 || levVal > 2000) {
        await this.sendMessage(
          chatId,
          `⚡ اهرم فعلی: <b>1:${this.settings.leverage}</b>\nبرای تغییر مثال بفرستید: <code>/leverage 500</code> یا <code>/leverage 100</code>`
        );
        return;
      }
      this.settings.leverage = Math.round(levVal);
      this.saveState();
      await this.sendMessage(
        chatId,
        `✅ اهرم معاملاتی ربات روی <b>1:${this.settings.leverage} (${this.settings.leverage}x)</b> تنظیم شد. از این پس درصد سود و مارجین سیگنال‌ها بر همین اساس محاسبه می‌شود.`
      );
      return;
    }

    if (cmd === '/risk') {
      const balVal = Number(parts[1] || '');
      const riskVal = Number(parts[2] || '');
      if (!Number.isFinite(balVal) || balVal < 10) {
        await this.sendMessage(
          chatId,
          `💰 بالانس مبنای فعلی: <b>$${this.settings.accountBalance}</b> | ریسک هر معامله: <b>${this.settings.riskPercentagePerTrade}%</b>\nبرای تغییر مثال بفرستید: <code>/risk 1000 1</code>`
        );
        return;
      }
      this.settings.accountBalance = Number(balVal.toFixed(2));
      if (Number.isFinite(riskVal) && riskVal >= 0.1 && riskVal <= 10) {
        this.settings.riskPercentagePerTrade = Number(riskVal.toFixed(2));
      }
      this.saveState();
      await this.sendMessage(
        chatId,
        `✅ تنظیمات سرمایه ربات ذخیره شد:\n• بالانس مبنا: <b>$${this.settings.accountBalance}</b>\n• ریسک هر ترید: <b>${this.settings.riskPercentagePerTrade}%</b>\n• اهرم: <b>1:${this.settings.leverage}</b>`
      );
      return;
    }

    if (cmd === '/chatid' || cmd === '/id') {
      await this.sendMessage(
        chatId,
        `🆔 شناسه عددی <b>Chat ID</b> این گفتگو:\n<code>${escapeHtml(chatId)}</code>\n\n(با زدن /start نیازی به وارد کردن دستی این شناسه نیست و اتصال خودکار انجام می‌شود ✅)`
      );
      return;
    }

    if (isChannelPost) return;

    // Fallback quick help
    await this.sendMessage(
      chatId,
      '🤖 از دکمه‌های زیر یا دستورات <code>/sendall</code>، <code>/signal XAUUSD</code>، <code>/wallets</code>، <code>/minwallets 3</code>، <code>/leverage 500</code>، <code>/risk 1000 1</code> و <code>/status</code> استفاده کنید:',
      this.buildQuickMenuKeyboard()
    );
  }

  private async replyWithLiveSignal(chatId: string, rawSymbol: string) {
    if (!this.deps) return;
    const symbol = normalizeTradingSymbol(rawSymbol);
    if (!ALLOWED_SCAN_PAIRS.includes(symbol as any)) {
      await this.sendMessage(chatId, `⚠️ نماد پشتیبانی نمی‌شود. نمادهای مجاز: <code>${ALLOWED_SCAN_PAIRS.join(', ')}</code>`);
      return;
    }

    try {
      const [{ candles, latestPrice }, klines1h] = await Promise.all([
        this.deps.fetchKlines(symbol, '15m', 120),
        this.deps.fetchKlines(symbol, '1h', 100).catch(() => ({ candles: [] as Candle[] })),
      ]);
      const signal = generate1MinuteSignal(
        candles,
        symbol,
        this.getEffectiveRiskSettings(),
        this.deps.getNews(),
        '15m',
        { candles15m: candles, candles1h: klines1h.candles }
      );
      const isActionable =
        signal.type === 'STRONG_BUY' ||
        signal.type === 'BUY' ||
        signal.type === 'STRONG_SELL' ||
        signal.type === 'SELL';
      if (isActionable) {
        this.trackSignal(signal);
      }
      const html = this.formatSignalMessage(signal, latestPrice, true);
      await this.sendMessage(chatId, html, this.buildQuickMenuKeyboard());
      this.pushLog({
        kind: 'COMMAND',
        symbol,
        summaryFa: `پاسخ فوری تلگرام به درخواست سیگنال ${symbol} (${signal.type})`,
        deliveredCount: 1,
        status: 'SENT',
      });
    } catch {
      await this.sendMessage(chatId, `❌ خطا در دریافت دیتای زنده ${escapeHtml(symbol)}. چند لحظه دیگر تلاش کنید.`);
    }
  }

  private async replyWithStatus(chatId: string) {
    const uptimeMins = Math.floor((Date.now() - this.startedAt) / 60000);
    const activeTracked = this.trackedSignals.filter(s => s.status === 'ACTIVE' || s.status === 'TP1_HIT');

    const lines = [
      '🛡️ <b>وضعیت سیستم اسکنر سیگنال ۲۴ ساعته</b>',
      '',
      `• وضعیت موتور: 🟢 <b>آنلاین ۲۴/۷</b> (کارکرد: ${uptimeMins} دقیقه)`,
      `• ارسال خودکار سیگنال: ${this.settings.autoSignalBroadcast ? '✅ فعال' : '⏸️ متوقف'}`,
      `• سیگنال اجماع کیف پول‌ها (≥${this.settings.minWalletClusterCount} کیف پول): ${this.settings.autoWalletClusterBroadcast ? '✅ فعال' : '⏸️ متوقف'} ${this.settings.walletRequireTrendAlign ? '(+ تاییدیه روند 15M/5M)' : '(بدون فیلتر چارت)'}`,
      `• رصد تاچ TP1/TP2 و حد ضرر (SL): ${this.settings.autoOutcomeUpdates ? '✅ فعال' : '⏸️ متوقف'}`,
      `• اهرم / بالانس / ریسک: <b>1:${this.settings.leverage}</b> | <b>$${this.settings.accountBalance}</b> | <b>${this.settings.riskPercentagePerTrade}%</b>`,
      `• حداقل ضریب انطباق: <b>${this.settings.minConfluence}%</b>`,
      `• جفت‌ارزها: <code>${escapeHtml(this.settings.scanPairs.join(', '))}</code>`,
      `• سیگنال‌های باز در حال رصد: <b>${activeTracked.length}</b>`,
    ];

    if (activeTracked.length > 0) {
      lines.push('');
      lines.push('<b>سیگنال‌های فعال فعلی:</b>');
      activeTracked.forEach(t => {
        lines.push(
          `• <b>${escapeHtml(t.symbol)}</b> (${t.direction}) | حجم: <code>${escapeHtml(t.formattedVolume || `${t.lotSize} Lot`)}</code> (1:${t.leverage || this.settings.leverage}) | ورود: <code>${formatSymbolDisplayPrice(t.symbol, t.entryPrice)}</code> | وضعیت: ${t.tp1Hit ? 'TP1 تاچ ✅ (ریسک‌فری)' : 'در جریان'}`
        );
      });
    }

    await this.sendMessage(chatId, lines.join('\n'), this.buildQuickMenuKeyboard());
  }

  private async replyWithWalletClusters(chatId: string) {
    try {
      const scan = await walletClusterScanner.scanClusters(false);
      const minWallets = this.settings.minWalletClusterCount;
      const qualified = scan.clusters.filter(c => this.isWalletClusterQualified(c, minWallets));

      const lines = [
        '🐋 <b>اسکن زنده کیف پول‌های برتر آنچین (Hyperliquid Smart Money)</b>',
        `• کیف پول‌های سودده بررسی‌شده: <b>${scan.scannedWalletsCount} کیف پول واقعی</b>`,
        `• شرط فعال برای صدور سیگنال: حداقل <b>${minWallets} کیف پول هم‌جهت</b> + اکثریت خالص ≥۶۲٪${this.settings.walletRequireTrendAlign ? ' + تاییدیه روند چارت' : ''}`,
        '',
      ];

      if (qualified.length === 0) {
        lines.push(`⏳ هم‌اکنون هیچ نمادی به حد نصاب <b>${minWallets} کیف پول هم‌جهت</b> با اکثریت خالص نرسیده است.`);
      } else {
        lines.push(`<b>✅ نمادهای واجد شرط (${qualified.length}):</b>`);
        for (const c of qualified.slice(0, 6)) {
          const emoji = c.dominantSide === 'LONG' ? '🟢' : '🔴';
          const dirFa = c.dominantSide === 'LONG' ? 'خرید (LONG)' : 'فروش (SHORT)';
          const usdM = (c.dominantTotalUsd / 1_000_000).toFixed(2);
          lines.push(
            `${emoji} <b>${escapeHtml(c.symbol)}</b> — <b>${dirFa}</b> | <b>${c.dominantCount} کیف پول</b> (مخالف: ${c.opposingCount}) | حجم: <code>$${usdM}M</code> | اجماع: <b>${c.dominancePct}%</b>`
          );
        }
      }

      const subThreshold = scan.clusters.filter(c => !this.isWalletClusterQualified(c, minWallets)).slice(0, 4);
      if (subThreshold.length > 0) {
        lines.push('');
        lines.push('<i>سایر نمادها (زیر حد نصاب یا بدون اکثریت خالص):</i>');
        for (const c of subThreshold) {
          lines.push(
            `• ${escapeHtml(c.symbol)}: ${c.longWalletCount} خرید / ${c.shortWalletCount} فروش`
          );
        }
      }

      await this.sendMessage(chatId, lines.join('\n'), this.buildQuickMenuKeyboard());
    } catch {
      await this.sendMessage(chatId, '❌ خطا در دریافت اطلاعات لحظه‌ای کیف پول‌ها از Hyperliquid. چند لحظه دیگر تلاش کنید.');
    }
  }

  private formatSignalMessage(signal: ScalpSignal, livePrice?: number, isManualQuery = false): string {
    const isBuy = signal.type === 'STRONG_BUY' || signal.type === 'BUY';
    const isSell = signal.type === 'STRONG_SELL' || signal.type === 'SELL';

    if (!isBuy && !isSell) {
      const priceText = livePrice
        ? formatSymbolDisplayPrice(signal.pair, livePrice)
        : formatSymbolDisplayPrice(signal.pair, signal.entryPrice);
      return [
        `⏸️ <b>وضعیت اسنایپر ${escapeHtml(signal.pair)} (${escapeHtml(signal.timeframe.toUpperCase())})</b>`,
        '',
        `• قیمت لحظه‌ای: <code>${priceText}</code>`,
        `• وضعیت فعلی: <b>${signal.type === 'HIGH_RISK_NEWS' ? '🚨 ریسک خبری بالا' : '⏳ بازار رنج / بدون تاییدیه قطعی'}</b>`,
        `• ضریب انطباق فعلی: <b>${signal.confluenceScore}%</b>`,
        '',
        `🛡️ <i>${escapeHtml(signal.rejectionReasonFa || signal.aiAnalysisPersian)}</i>`,
      ].join('\n');
    }

    const headerEmoji = isBuy ? '🟢🚀' : '🔴📉';
    const dirLabel = signal.type === 'STRONG_BUY'
      ? 'STRONG BUY (خرید قوی)'
      : signal.type === 'BUY'
        ? 'BUY (خرید)'
        : signal.type === 'STRONG_SELL'
          ? 'STRONG SELL (فروش قوی)'
          : 'SELL (فروش)';

    const sym = signal.pair;
    const mtfBadge = signal.multiTimeframeStatus.aligned ? 'هم‌راستا ✅' : 'احتیاط ⚠️';
    const passedCount = signal.confluenceFactors.filter(f => f.passed).length;
    const metrics = calculatePositionMetrics({
      pair: sym,
      entryPrice: signal.entryPrice,
      stopLoss: signal.stopLoss,
      tp1: signal.tp1,
      tp2: signal.tp2,
      accountBalance: this.settings.accountBalance,
      riskPercentagePerTrade: this.settings.riskPercentagePerTrade,
      leverage: this.settings.leverage,
    });

    return [
      `${headerEmoji} <b>${escapeHtml(sym)} — ${escapeHtml(dirLabel)}</b>`,
      `${isManualQuery ? '🔎 گزارش لحظه‌ای درخواستی' : '⚡ سیگنال اسنایپر ۲۴ ساعته تاییدشده'} | تایم‌فریم <code>${escapeHtml(signal.timeframe.toUpperCase())}</code>`,
      '',
      `🎯 <b>نقطه ورود:</b> <code>${formatSymbolDisplayPrice(sym, signal.entryPrice)}</code>`,
      `🛑 <b>حد ضرر (SL):</b> <code>${formatSymbolDisplayPrice(sym, signal.stopLoss)}</code> (ریسک: <code>-${metrics.slAccountLossPct}%</code> بالانس | <code>-${metrics.slPriceMovePct}%</code> قیمت)`,
      `💰 <b>تارگت ۱ (TP1):</b> <code>${formatSymbolDisplayPrice(sym, signal.tp1)}</code> (سود: <code>+${metrics.tp1AccountProfitPct}%</code> بالانس | با اهرم: <code>+${metrics.tp1MarginRoiPct}%</code>)`,
      `🏆 <b>تارگت ۲ (TP2):</b> <code>${formatSymbolDisplayPrice(sym, signal.tp2)}</code> (سود: <code>+${metrics.tp2AccountProfitPct}%</code> بالانس | با اهرم: <code>+${metrics.tp2MarginRoiPct}%</code>)`,
      '',
      `⚖️ <b>حجم معامله (Lot):</b> <code>${escapeHtml(metrics.formattedVolume)}</code> | ⚡ <b>اهرم:</b> <code>1:${metrics.leverage}</code> (مارجین: <code>$${metrics.requiredMarginUsd}</code>)`,
      `📊 <b>انطباق:</b> <b>${signal.confluenceScore}%</b> (${passedCount}/${signal.confluenceFactors.length} فاکتور) | <b>R:R 1:${signal.riskRewardRatio}</b>`,
      `🧭 <b>روند تایم‌بالاتر:</b> 5M: <code>${escapeHtml(signal.multiTimeframeStatus.tf5m)}</code> | 15M: <code>${escapeHtml(signal.multiTimeframeStatus.tf15m)}</code> (${mtfBadge})`,
      '',
      `🧠 <i>${escapeHtml(signal.aiAnalysisPersian)}</i>`,
    ].join('\n');
  }

  private async sendMessage(chatId: string, htmlText: string, replyMarkup?: Record<string, unknown>): Promise<boolean> {
    const payload: Record<string, unknown> = {
      chat_id: chatId,
      text: htmlText,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
    };
    if (replyMarkup) {
      payload.reply_markup = replyMarkup;
    }

    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await this.callTelegramApi('sendMessage', payload, 10000);
      if (res.ok) return true;

      // Remove blocked/invalid chat IDs cleanly if Telegram rejects permanently
      if (res.error_code === 403 || (res.error_code === 400 && /chat not found/i.test(res.description || ''))) {
        this.subscribers.delete(chatId);
        this.saveState();
        return false;
      }

      if (attempt === 0) {
        const waitMs = res.error_code === 429 ? 1800 : 1200;
        await new Promise(resolve => setTimeout(resolve, waitMs));
      } else {
        this.lastError = res.description || `Telegram error (${res.error_code || 'network'})`;
      }
    }
    return false;
  }

  private async broadcastHtml(htmlText: string, replyMarkup?: Record<string, unknown>): Promise<number> {
    const token = this.getBotToken();
    const targets = this.getActiveTargets();
    if (!token || targets.length === 0) return 0;

    let sent = 0;
    for (const chatId of targets) {
      const ok = await this.sendMessage(chatId, htmlText, replyMarkup);
      if (ok) sent++;
    }
    return sent;
  }

  private isSignalEligibleForBroadcast(signal: ScalpSignal): boolean {
    const isActionable =
      signal.type === 'STRONG_BUY' ||
      signal.type === 'BUY' ||
      signal.type === 'STRONG_SELL' ||
      signal.type === 'SELL';

    if (!isActionable) return false;
    if (!signal.newsFilterStatus?.safeToTrade) return false;
    if (signal.confluenceScore < Math.max(this.settings.minConfluence, 84)) return false;
    if (signal.marketRegime === 'RANGING_CHOPPY') return false;
    if (!signal.multiTimeframeStatus.aligned) return false;
    if (signal.multiTimeframeStatus.tf5m !== signal.multiTimeframeStatus.tf15m) return false;
    if (signal.riskRewardRatio < 1.0) return false;
    return true;
  }

  private getUsdBias(symbol: string, direction: 'LONG' | 'SHORT'): 'USD_UP' | 'USD_DOWN' | null {
    const sym = symbol.toUpperCase();
    // Quote USD pairs (e.g. EURUSD, GBPUSD, AUDUSD, XAUUSD): LONG = USD weak, SHORT = USD strong
    if (sym === 'EURUSD' || sym === 'GBPUSD' || sym === 'AUDUSD' || sym === 'XAUUSD') {
      return direction === 'LONG' ? 'USD_DOWN' : 'USD_UP';
    }
    // Base USD pairs (e.g. USDCHF, USDJPY, USDCAD): LONG = USD strong, SHORT = USD weak
    if (sym === 'USDCHF' || sym === 'USDJPY' || sym === 'USDCAD') {
      return direction === 'LONG' ? 'USD_UP' : 'USD_DOWN';
    }
    return null;
  }

  private hasCorrelatedConflict(symbol: string, direction: 'LONG' | 'SHORT'): boolean {
    const maxAgeMs = 12 * 60 * 60 * 1000;
    const now = Date.now();
    const active = this.trackedSignals.filter(
      t => (t.status === 'ACTIVE' || t.status === 'TP1_HIT') && now - t.openedAt < maxAgeMs
    );

    // 1. Quality over quantity: cap total concurrent open positions at 4
    if (active.length >= 4) return true;

    const sym = symbol.toUpperCase();
    const isCrypto = !isForexSymbol(sym) && sym !== 'XAUUSD';

    // 2. Cap correlated same-direction crypto trades at 2 so one market-wide squeeze can't stop out 3-4 trades at once
    if (isCrypto) {
      const sameSideCrypto = active.filter(
        t => !isForexSymbol(t.symbol) && t.symbol !== 'XAUUSD' && t.direction === direction
      );
      if (sameSideCrypto.length >= 2) return true;
    }

    // 3. Block contradictory USD-bias Forex pairs (e.g. EURUSD LONG + USDCHF LONG at the same time!)
    const candidateUsdBias = this.getUsdBias(sym, direction);
    if (candidateUsdBias && isForexSymbol(sym)) {
      const hasOppositeUsdForex = active.some(t => {
        if (!isForexSymbol(t.symbol)) return false;
        const activeBias = this.getUsdBias(t.symbol, t.direction);
        return activeBias !== null && activeBias !== candidateUsdBias;
      });
      if (hasOppositeUsdForex) return true;

      // Also cap same-USD-bias Forex trades at 2 to avoid over-exposure to a single USD spike
      const sameUsdForex = active.filter(t => {
        if (!isForexSymbol(t.symbol)) return false;
        return this.getUsdBias(t.symbol, t.direction) === candidateUsdBias;
      });
      if (sameUsdForex.length >= 2) return true;
    }

    return false;
  }

  private hasActiveSignalOnSymbol(symbol: string): TrackedTelegramSignal | undefined {
    const norm = normalizeTradingSymbol(symbol);
    const maxAgeMs = 12 * 60 * 60 * 1000;
    const now = Date.now();
    return this.trackedSignals.find(
      t =>
        normalizeTradingSymbol(t.symbol) === norm &&
        (t.status === 'ACTIVE' || t.status === 'TP1_HIT') &&
        now - t.openedAt < maxAgeMs
    );
  }

  private trackSignal(signal: ScalpSignal) {
    const normalizedPair = normalizeTradingSymbol(signal.pair) || signal.pair;
    const direction: 'LONG' | 'SHORT' = signal.type.includes('BUY') ? 'LONG' : 'SHORT';
    // Never duplicate or open an opposite trade while a signal on this symbol is already active
    if (this.hasActiveSignalOnSymbol(normalizedPair)) return;

    const metrics = calculatePositionMetrics({
      pair: normalizedPair,
      entryPrice: signal.entryPrice,
      stopLoss: signal.stopLoss,
      tp1: signal.tp1,
      tp2: signal.tp2,
      accountBalance: this.settings.accountBalance,
      riskPercentagePerTrade: this.settings.riskPercentagePerTrade,
      leverage: this.settings.leverage,
    });

    const tracked: TrackedTelegramSignal = {
      id: signal.id,
      symbol: normalizedPair,
      direction,
      signalType: signal.type,
      entryPrice: signal.entryPrice,
      stopLoss: signal.stopLoss,
      tp1: signal.tp1,
      tp2: signal.tp2,
      confluenceScore: signal.confluenceScore,
      riskRewardRatio: signal.riskRewardRatio,
      lotSize: metrics.lotSize,
      formattedVolume: metrics.formattedVolume,
      leverage: metrics.leverage,
      positionSizeUsd: metrics.positionSizeUsd,
      accountBalance: this.settings.accountBalance,
      openedAt: Date.now(),
      tp1Hit: false,
      status: 'ACTIVE',
    };

    this.trackedSignals.unshift(tracked);
    if (this.trackedSignals.length > 20) {
      this.trackedSignals = this.trackedSignals.slice(0, 20);
    }
    this.saveState();
  }

  public async runScheduledMarketScan(): Promise<void> {
    if (!this.deps || !this.settings.autoSignalBroadcast) return;
    this.lastScanAt = Date.now();

    const news = this.deps.getNews();
    for (const symbol of this.settings.scanPairs) {
      try {
        // 1. Strict Active Position Lock: never open a second or opposite signal while symbol trade is active
        if (this.hasActiveSignalOnSymbol(symbol)) continue;

        const now = Date.now();
        const utcHour = new Date(now).getUTCHours();

        // Skip Forex auto-entries during illiquid NY/Tokyo rollover window (22:00-23:59 UTC)
        if (isForexSymbol(symbol) && (utcHour === 22 || utcHour === 23)) continue;

        // 2. Symbol-wide minimum cooldown (30m) across ALL directions to prevent rapid flips
        const lastSym = this.symbolCooldowns.get(symbol);
        if (lastSym && now - lastSym.timestamp < 30 * 60 * 1000) continue;

        // 3. Post-SL Anti-Revenge Lock: after a Stop-Loss, wait 120m before ANY re-entry on this symbol
        const postSl = this.postSlLocks.get(symbol);
        if (postSl && now - postSl.timestamp < 120 * 60 * 1000) continue;

        // Fetch 15m primary candles + 1h macro structure in parallel
        const [k15Res, klines1h] = await Promise.all([
          this.deps.fetchKlines(symbol, '15m', 120),
          this.deps.fetchKlines(symbol, '1h', 100).catch(() => ({ candles: [] as Candle[], source: 'err' })),
        ]);
        const { candles, latestPrice, source: src15 } = k15Res;
        if (!candles || candles.length < 45) continue;
        // Never emit live Telegram signals from synthetic fallback candles!
        if (typeof src15 === 'string' && src15.includes('synthetic')) continue;
        if (klines1h.candles.length < 35 || (typeof klines1h.source === 'string' && klines1h.source.includes('synthetic'))) {
          continue;
        }

        // Prevent 0:15 opening-candle wick fakeouts: require current 15m bar to be at least 3 minutes developed
        const latestBar15 = candles[candles.length - 1];
        if (latestBar15?.time && latestBar15.time <= now && (now - latestBar15.time) < 3 * 60 * 1000) {
          continue;
        }

        const riskCfg = this.getEffectiveRiskSettings();
        const signal = generate1MinuteSignal(
          candles,
          symbol,
          riskCfg,
          news,
          '15m',
          { candles15m: candles, candles1h: klines1h.candles }
        );
        if (!this.isSignalEligibleForBroadcast(signal)) continue;

        const direction: 'LONG' | 'SHORT' = signal.type.includes('BUY') ? 'LONG' : 'SHORT';
        const expectedTrend = direction === 'LONG' ? 'BULLISH' : 'BEARISH';

        // 4. USD & Crypto Correlation Conflict Guard + Max Active Cap
        if (this.hasCorrelatedConflict(symbol, direction)) continue;

        // 5. Strict opposite-direction flip protection (zero confluence bypass)
        if (postSl && postSl.failedDirection !== direction && now - postSl.timestamp < 150 * 60 * 1000) {
          continue;
        }
        if (lastSym && lastSym.direction !== direction && now - lastSym.timestamp < 90 * 60 * 1000) {
          continue;
        }

        const cooldownKey = `${symbol}:${direction}`;
        const lastSentAt = this.signalCooldowns.get(cooldownKey) || 0;
        if (now - lastSentAt < 60 * 60 * 1000) continue;

        // 6. Real 5M Cross-Timeframe Verification (strictly requires real 5m alignment, zero confluence bypass)
        let candles5mList: Candle[] = [];
        try {
          const klines5m = await this.deps.fetchKlines(symbol, '5m', 60);
          if (typeof klines5m.source === 'string' && klines5m.source.includes('synthetic')) continue;
          candles5mList = klines5m.candles || [];
          if (candles5mList.length >= 30) {
            const sig5m = generate1MinuteSignal(
              candles5mList,
              symbol,
              riskCfg,
              news,
              '5m',
              { candles15m: candles, candles1h: klines1h.candles }
            );
            const lastClosed5m = candles5mList[candles5mList.length - 2];
            const candle5mOpposing =
              (direction === 'LONG' && lastClosed5m.close < lastClosed5m.open) ||
              (direction === 'SHORT' && lastClosed5m.close > lastClosed5m.open);
            const opposing5m =
              (direction === 'LONG' && (sig5m.type.includes('SELL') || sig5m.multiTimeframeStatus.tf1m === 'BEARISH')) ||
              (direction === 'SHORT' && (sig5m.type.includes('BUY') || sig5m.multiTimeframeStatus.tf1m === 'BULLISH'));
            if (opposing5m || candle5mOpposing || sig5m.multiTimeframeStatus.tf1m !== expectedTrend) {
              continue;
            }
          }
        } catch {
          continue;
        }

        // 7. Layer-2 Deep Thinking Verification (Gemini 4 Hydrogen XHIGH + Adaptive Outcome Lessons)
        const aiAudit = await aiSignalBrain.verifyCandidateSignalWithThinking({
          symbol,
          direction,
          signal,
          candles15m: candles,
          candles1h: klines1h.candles,
          candles5m: candles5mList,
          recentLessons: this.outcomeLessons,
        });

        if (!aiAudit.approved) {
          // Hold 15m before re-evaluating identical symbol/direction after an AI veto
          this.signalCooldowns.set(cooldownKey, now - 45 * 60 * 1000);
          this.pushLog({
            kind: 'SIGNAL',
            symbol,
            summaryFa: `🧠 فیلتر فکری Gemini 4 سیگنال ${direction} روی ${symbol} را رد کرد (${aiAudit.aiConfidence}٪): ${aiAudit.rejectionReasonFa}`,
            deliveredCount: 0,
            status: 'SKIPPED',
          });
          continue;
        }

        if (typeof aiAudit.calibratedTp1 === 'number' && Number.isFinite(aiAudit.calibratedTp1)) {
          const dec = FOREX_3_DECIMALS.has(symbol) ? 3 : FOREX_5_DECIMALS.has(symbol) ? 5 : signal.entryPrice < 5 ? 4 : 2;
          signal.tp1 = Number(aiAudit.calibratedTp1.toFixed(dec));
          const slD = Math.abs(signal.entryPrice - signal.stopLoss);
          if (slD > 0) {
            signal.riskRewardRatio = Number((Math.abs(signal.tp1 - signal.entryPrice) / slD).toFixed(2));
          }
        }

        if (aiAudit.usedAiModel) {
          signal.confluenceScore = Math.max(signal.confluenceScore, Math.min(98, aiAudit.aiConfidence));
          signal.aiAnalysisPersian = `🧠 تاییدیه مدل فکری Gemini 4 (${aiAudit.aiConfidence}٪ | ${aiAudit.setupPatternFa}): ${aiAudit.reasoningFa}`;
        }

        this.signalCooldowns.set(cooldownKey, now);
        this.symbolCooldowns.set(symbol, { timestamp: now, direction });
        this.trackSignal(signal);

        const targets = this.getActiveTargets();
        const hasBot = Boolean(this.getBotToken()) && targets.length > 0;
        const delivered = hasBot
          ? await this.broadcastHtml(this.formatSignalMessage(signal, latestPrice, false))
          : 0;

        this.pushLog({
          kind: 'SIGNAL',
          symbol,
          summaryFa: `سیگنال ۲۴ ساعته ${signal.type} روی ${symbol} (${signal.confluenceScore}%) شناسایی و تایید شد.`,
          deliveredCount: delivered,
          status: hasBot ? (delivered > 0 ? 'SENT' : 'ERROR') : 'SKIPPED',
        });
      } catch {
        // Skip failed pair without disrupting other pairs
      }
    }
  }

  private buildOutcomeStats(item: TrackedTelegramSignal, exitPrice: number) {
    const isLong = item.direction === 'LONG';
    const entry = Math.max(1e-9, item.entryPrice);
    const leverage = item.leverage || this.settings.leverage;
    const balance = Math.max(10, item.accountBalance || this.settings.accountBalance);
    const fallbackMetrics = calculatePositionMetrics({
      pair: item.symbol,
      entryPrice: item.entryPrice,
      stopLoss: item.stopLoss,
      tp1: item.tp1,
      tp2: item.tp2,
      accountBalance: balance,
      riskPercentagePerTrade: this.settings.riskPercentagePerTrade,
      leverage,
    });
    const positionSizeUsd = item.positionSizeUsd || fallbackMetrics.positionSizeUsd;
    const formattedVolume = item.formattedVolume || fallbackMetrics.formattedVolume;

    const rawMoveFrac = isLong ? (exitPrice - entry) / entry : (entry - exitPrice) / entry;
    const priceMovePct = Number((rawMoveFrac * 100).toFixed(2));
    const pnlUsd = Number((positionSizeUsd * rawMoveFrac).toFixed(2));
    const accountPnlPct = Number(((pnlUsd / balance) * 100).toFixed(2));
    const marginRoiPct = Number((rawMoveFrac * 100 * leverage).toFixed(1));

    const sign = (n: number) => (n > 0 ? `+${n}` : `${n}`);
    return {
      formattedVolume,
      leverage,
      pnlUsdText: `${pnlUsd >= 0 ? '+' : '-'}$${Math.abs(pnlUsd).toFixed(2)}`,
      accountPnlText: `${sign(accountPnlPct)}%`,
      marginRoiText: `${sign(marginRoiPct)}%`,
      priceMoveText: `${sign(priceMovePct)}%`,
    };
  }

  private async checkTrackedOutcomes(): Promise<void> {
    if (!this.deps || !this.settings.autoOutcomeUpdates || this.checkingOutcomes) return;
    const activeItems = this.trackedSignals.filter(t => t.status === 'ACTIVE' || t.status === 'TP1_HIT');
    if (activeItems.length === 0) return;

    this.checkingOutcomes = true;
    try {
      let prices: Record<string, number> = {};
      try {
        prices = await this.deps.getLivePriceMap();
      } catch {
        prices = {};
      }

      // Normalize symbol keys on tracked signals and load Hyperliquid mids if any coin isn't in core priceMap
      const uniqueSyms = Array.from(
        new Set(activeItems.map(t => normalizeTradingSymbol(t.symbol) || t.symbol))
      );
      const missingPrices = uniqueSyms.some(sym => !Number.isFinite(prices[sym]) || prices[sym] <= 0);
      if (missingPrices) {
        const hlMids = await walletClusterScanner.fetchAllMids().catch(() => ({}));
        prices = { ...hlMids, ...prices };
      }

      // Fetch real 1m candles per unique active symbol so brief wicks between polls NEVER miss TP1/TP2/SL
      const bars1mMap = new Map<string, Candle[]>();
      await Promise.all(
        uniqueSyms.map(async sym => {
          try {
            const res = await this.deps!.fetchKlines(sym, '1m', 30);
            const src = String(res.source || '');
            if (res.candles && res.candles.length > 0 && !src.includes('synthetic') && src !== 'oanda_direct_live') {
              bars1mMap.set(sym, res.candles);
              return;
            }
          } catch {
            // Try HL fallback below for crypto coins
          }
          if (!isForexSymbol(sym) && sym !== 'XAUUSD') {
            const coin = sym.replace(/USDT$/, '');
            const hlBars = await walletClusterScanner.fetchHyperliquidCandles(coin, '1m', 30).catch(() => [] as Candle[]);
            if (hlBars.length > 0) {
              bars1mMap.set(sym, hlBars);
            }
          }
        })
      );

      let stateChanged = false;
      const hasBotTargets = Boolean(this.getBotToken()) && this.getActiveTargets().length > 0;

      for (const item of activeItems) {
        const sym = normalizeTradingSymbol(item.symbol) || item.symbol;
        if (item.symbol !== sym) {
          item.symbol = sym;
          stateChanged = true;
        }

        const barsAll = bars1mMap.get(sym) || [];
        // Strictly check 1m bars that opened AFTER item.openedAt so pre-entry wicks in the opening bar never count
        const barsAfterOpen = barsAll
          .filter(c => Number.isFinite(c.time) && c.time > item.openedAt)
          .sort((a, b) => a.time - b.time);

        let livePrice = prices[sym];
        if ((!Number.isFinite(livePrice) || livePrice <= 0) && barsAll.length > 0) {
          livePrice = barsAll[barsAll.length - 1].close;
        }

        type Checkpoint = {
          time: number;
          open: number;
          high: number;
          low: number;
          close: number;
          isLiveTick: boolean;
        };
        const checkpoints: Checkpoint[] = barsAfterOpen.map(c => ({
          time: c.time,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
          isLiveTick: false,
        }));
        if (Number.isFinite(livePrice) && livePrice > 0) {
          checkpoints.push({
            time: Date.now(),
            open: livePrice,
            high: livePrice,
            low: livePrice,
            close: livePrice,
            isLiveTick: true,
          });
        }
        if (checkpoints.length === 0) continue;

        const isLong = item.direction === 'LONG';
        const displayPrice = Number.isFinite(livePrice) && livePrice > 0
          ? livePrice
          : checkpoints[checkpoints.length - 1].close;
        const elapsedFa = formatDurationFa(Date.now() - item.openedAt);

        let tp1TriggeredThisPassAtTime: number | null = null;

        for (const cp of checkpoints) {
          if (item.status === 'TP2_HIT' || item.status === 'SL_HIT' || item.status === 'BREAKEVEN_EXIT') {
            break;
          }

          const hitTp2 = isLong ? cp.high >= item.tp2 : cp.low <= item.tp2;
          const hitTp1 = isLong ? cp.high >= item.tp1 : cp.low <= item.tp1;
          const hitSl = isLong ? cp.low <= item.stopLoss : cp.high >= item.stopLoss;
          const hitBe = isLong ? cp.low <= item.entryPrice : cp.high >= item.entryPrice;

          if (!item.tp1Hit) {
            // If both SL and TP1 occurred inside the same 1m candle, resolve which bound was nearer to candle open
            if (hitSl && hitTp1) {
              const slFirst = isLong
                ? Math.abs(cp.open - cp.low) <= Math.abs(cp.high - cp.open)
                : Math.abs(cp.high - cp.open) <= Math.abs(cp.open - cp.low);
              if (slFirst) {
                item.status = 'SL_HIT';
                stateChanged = true;
                this.recordOutcomeLesson(item, 'SL_HIT');
                this.postSlLocks.set(sym, { timestamp: Date.now(), failedDirection: item.direction });
                const stats = this.buildOutcomeStats(item, item.stopLoss);
                const msg = [
                  `🛑 <b>حد ضرر (SL) زده شد — ${escapeHtml(sym)}</b>`,
                  '',
                  `• جهت: <b>${item.direction}</b> | ورود: <code>${formatSymbolDisplayPrice(sym, item.entryPrice)}</code>`,
                  `• حد ضرر: <code>${formatSymbolDisplayPrice(sym, item.stopLoss)}</code> | قیمت فعلی: <code>${formatSymbolDisplayPrice(sym, displayPrice)}</code>`,
                  `• ⚖️ حجم (Lot): <code>${escapeHtml(stats.formattedVolume)}</code> | ⚡ اهرم: <code>1:${stats.leverage}</code>`,
                  `• 📉 <b>درصد ضرر:</b> <b>${stats.accountPnlText} بالانس</b> (<code>${stats.pnlUsdText}</code> | با اهرم روی مارجین: <b>${stats.marginRoiText}</b> | حرکت قیمت: <code>${stats.priceMoveText}</code>)`,
                  `• مدت معامله: ${elapsedFa}`,
                  '🛡️ <i>معامله با حد ضرر بسته شد و درس آن در حافظه مدل فکری ثبت گردید؛ قفل ضدضرر فعال شد.</i>',
                ].join('\n');
                const delivered = await this.broadcastHtml(msg);
                this.pushLog({
                  kind: 'OUTCOME',
                  symbol: sym,
                  summaryFa: `حد ضرر ${sym} زده شد (${stats.accountPnlText} | ${stats.formattedVolume}).`,
                  deliveredCount: delivered,
                  status: delivered > 0 ? 'SENT' : hasBotTargets ? 'ERROR' : 'SKIPPED',
                });
                break;
              }
            }

            if (hitSl && !hitTp1) {
              item.status = 'SL_HIT';
              stateChanged = true;
              this.recordOutcomeLesson(item, 'SL_HIT');
              this.postSlLocks.set(sym, { timestamp: Date.now(), failedDirection: item.direction });
              const stats = this.buildOutcomeStats(item, item.stopLoss);
              const msg = [
                `🛑 <b>حد ضرر (SL) زده شد — ${escapeHtml(sym)}</b>`,
                '',
                `• جهت: <b>${item.direction}</b> | ورود: <code>${formatSymbolDisplayPrice(sym, item.entryPrice)}</code>`,
                `• حد ضرر: <code>${formatSymbolDisplayPrice(sym, item.stopLoss)}</code> | قیمت فعلی: <code>${formatSymbolDisplayPrice(sym, displayPrice)}</code>`,
                `• ⚖️ حجم (Lot): <code>${escapeHtml(stats.formattedVolume)}</code> | ⚡ اهرم: <code>1:${stats.leverage}</code>`,
                `• 📉 <b>درصد ضرر:</b> <b>${stats.accountPnlText} بالانس</b> (<code>${stats.pnlUsdText}</code> | با اهرم روی مارجین: <b>${stats.marginRoiText}</b> | حرکت قیمت: <code>${stats.priceMoveText}</code>)`,
                `• مدت معامله: ${elapsedFa}`,
                '🛡️ <i>معامله با حد ضرر بسته شد و درس آن در حافظه مدل فکری ثبت گردید؛ قفل ضدضرر فعال شد.</i>',
              ].join('\n');
              const delivered = await this.broadcastHtml(msg);
              this.pushLog({
                kind: 'OUTCOME',
                symbol: sym,
                summaryFa: `حد ضرر ${sym} زده شد (${stats.accountPnlText} | ${stats.formattedVolume}).`,
                deliveredCount: delivered,
                status: delivered > 0 ? 'SENT' : hasBotTargets ? 'ERROR' : 'SKIPPED',
              });
              break;
            }

            if (hitTp2) {
              item.tp1Hit = true;
              item.status = 'TP2_HIT';
              stateChanged = true;
              this.recordOutcomeLesson(item, 'TP2_HIT');
              const stats = this.buildOutcomeStats(item, item.tp2);
              const msg = [
                `🎯🏆 <b>تارگت اول (TP1) و تارگت نهایی (TP2) زده شدند — ${escapeHtml(sym)}</b>`,
                '',
                `• جهت: <b>${item.direction}</b> | ورود: <code>${formatSymbolDisplayPrice(sym, item.entryPrice)}</code>`,
                `• TP1: <code>${formatSymbolDisplayPrice(sym, item.tp1)}</code> ✅ | TP2: <code>${formatSymbolDisplayPrice(sym, item.tp2)}</code> ✅`,
                `• قیمت فعلی: <code>${formatSymbolDisplayPrice(sym, displayPrice)}</code>`,
                `• ⚖️ حجم (Lot): <code>${escapeHtml(stats.formattedVolume)}</code> | ⚡ اهرم: <code>1:${stats.leverage}</code>`,
                `• 📈 <b>درصد سود:</b> <b>${stats.accountPnlText} بالانس</b> (<code>${stats.pnlUsdText}</code> | با اهرم روی مارجین: <b>${stats.marginRoiText}</b> | حرکت قیمت: <code>${stats.priceMoveText}</code>)`,
                `• مدت معامله: ${elapsedFa} | وضعیت: <b>بسته با سود کامل ✅</b>`,
              ].join('\n');
              const delivered = await this.broadcastHtml(msg);
              this.pushLog({
                kind: 'OUTCOME',
                symbol: sym,
                summaryFa: `تارگت ۱ و ۲ ${sym} زده شدند (${stats.accountPnlText} | ${stats.formattedVolume}).`,
                deliveredCount: delivered,
                status: delivered > 0 ? 'SENT' : hasBotTargets ? 'ERROR' : 'SKIPPED',
              });
              break;
            }

            if (hitTp1) {
              item.tp1Hit = true;
              item.status = 'TP1_HIT';
              stateChanged = true;
              tp1TriggeredThisPassAtTime = cp.time;
              const stats = this.buildOutcomeStats(item, item.tp1);
              const msg = [
                `🎯 <b>تارگت اول (TP1) زده شد — ${escapeHtml(sym)}</b>`,
                '',
                `• جهت: <b>${item.direction}</b> | ورود: <code>${formatSymbolDisplayPrice(sym, item.entryPrice)}</code>`,
                `• قیمت فعلی: <code>${formatSymbolDisplayPrice(sym, displayPrice)}</code> (TP1: <code>${formatSymbolDisplayPrice(sym, item.tp1)}</code>)`,
                `• ⚖️ حجم (Lot): <code>${escapeHtml(stats.formattedVolume)}</code> | ⚡ اهرم: <code>1:${stats.leverage}</code>`,
                `• 📈 <b>درصد سود تا اینجا:</b> <b>${stats.accountPnlText} بالانس</b> (<code>${stats.pnlUsdText}</code> | با اهرم روی مارجین: <b>${stats.marginRoiText}</b> | حرکت قیمت: <code>${stats.priceMoveText}</code>)`,
                '🛡️ <b>پیشنهاد اسنایپر:</b> بخشی از سود را ذخیره کنید و استاپ‌لاس را روی نقطه ورود (ریسک‌فری) قرار دهید.',
              ].join('\n');
              const delivered = await this.broadcastHtml(msg);
              this.pushLog({
                kind: 'OUTCOME',
                symbol: sym,
                summaryFa: `تارگت ۱ ${sym} زده شد (${stats.accountPnlText} | ${stats.formattedVolume}).`,
                deliveredCount: delivered,
                status: delivered > 0 ? 'SENT' : hasBotTargets ? 'ERROR' : 'SKIPPED',
              });
              continue;
            }
          } else {
            // TP1 already hit: watch for TP2 first, or Breakeven exit on subsequent candles/ticks
            if (hitTp2) {
              item.status = 'TP2_HIT';
              stateChanged = true;
              this.recordOutcomeLesson(item, 'TP2_HIT');
              const stats = this.buildOutcomeStats(item, item.tp2);
              const msg = [
                `🏆 <b>تارگت نهایی (TP2) زده شد — ${escapeHtml(sym)}</b>`,
                '',
                `• جهت: <b>${item.direction}</b> | ورود: <code>${formatSymbolDisplayPrice(sym, item.entryPrice)}</code>`,
                `• قیمت فعلی: <code>${formatSymbolDisplayPrice(sym, displayPrice)}</code> (TP2: <code>${formatSymbolDisplayPrice(sym, item.tp2)}</code>)`,
                `• ⚖️ حجم (Lot): <code>${escapeHtml(stats.formattedVolume)}</code> | ⚡ اهرم: <code>1:${stats.leverage}</code>`,
                `• 📈 <b>درصد سود:</b> <b>${stats.accountPnlText} بالانس</b> (<code>${stats.pnlUsdText}</code> | با اهرم روی مارجین: <b>${stats.marginRoiText}</b> | حرکت قیمت: <code>${stats.priceMoveText}</code>)`,
                `• مدت معامله: ${elapsedFa} | وضعیت: <b>بسته با سود کامل ✅</b>`,
              ].join('\n');
              const delivered = await this.broadcastHtml(msg);
              this.pushLog({
                kind: 'OUTCOME',
                symbol: sym,
                summaryFa: `تارگت ۲ ${sym} زده شد (${stats.accountPnlText} | ${stats.formattedVolume}).`,
                deliveredCount: delivered,
                status: delivered > 0 ? 'SENT' : hasBotTargets ? 'ERROR' : 'SKIPPED',
              });
              break;
            }

            if (hitBe && cp.time !== tp1TriggeredThisPassAtTime) {
              item.status = 'BREAKEVEN_EXIT';
              stateChanged = true;
              this.recordOutcomeLesson(item, 'BREAKEVEN_EXIT');
              const lev = item.leverage || this.settings.leverage;
              const vol = item.formattedVolume || `${item.lotSize || 0.01} Lot`;
              const msg = [
                `🔒 <b>خروج بدون ضرر (ریسک‌فری) — ${escapeHtml(sym)}</b>`,
                `• جهت: <b>${item.direction}</b> | ورود و خروج: <code>${formatSymbolDisplayPrice(sym, item.entryPrice)}</code>`,
                `• ⚖️ حجم (Lot): <code>${escapeHtml(vol)}</code> | ⚡ اهرم: <code>1:${lev}</code>`,
                `• 📊 نتیجه نهایی: <b>۰.۰۰٪</b> (قیمت پس از تاچ TP1 به نقطه ورود برگشت و معامله بدون ضرر بسته شد).`,
              ].join('\n');
              const delivered = await this.broadcastHtml(msg);
              this.pushLog({
                kind: 'OUTCOME',
                symbol: sym,
                summaryFa: `خروج ریسک‌فری ${sym} پس از TP1 (0% | ${vol}).`,
                deliveredCount: delivered,
                status: delivered > 0 ? 'SENT' : hasBotTargets ? 'ERROR' : 'SKIPPED',
              });
              break;
            }
          }
        }
      }

      if (stateChanged) {
        this.saveState();
      }
    } finally {
      this.checkingOutcomes = false;
    }
  }

  private isWalletClusterQualified(cluster: WalletClusterSnapshot, minWallets: number): boolean {
    if (cluster.dominantCount < minWallets) return false;
    if (cluster.dominantTotalUsd < 150_000) return false;
    if (cluster.dominancePct < 70) return false;
    // Strict net consensus: dominant wallet count must exceed opposing count by >= 2x and at least +2 wallets
    if (cluster.dominantCount < Math.max(cluster.opposingCount * 2, cluster.opposingCount + 2)) {
      return false;
    }
    // Block underwater / short-squeezed whales: majority must currently be in profit with positive net unrealized PnL
    const inProfit = cluster.inProfitWalletCount ?? cluster.sampleWallets.filter(w => w.unrealizedPnlUsd > 0).length;
    const netUnrealized = cluster.dominantUnrealizedPnlUsd ?? cluster.sampleWallets.reduce((a, w) => a + w.unrealizedPnlUsd, 0);
    if (netUnrealized < 0 || inProfit < Math.ceil(cluster.dominantCount * 0.5)) {
      return false;
    }
    return true;
  }

  private async evaluateAndFormatWalletCluster(
    cluster: WalletClusterSnapshot,
    scan: WalletClusterScanSummary,
    options: { bypassTrendFilter?: boolean; skipCooldown?: boolean; skipPostSl?: boolean; forceBanner?: boolean } = {}
  ): Promise<{
    html: string;
    syntheticSignal: ScalpSignal;
    symbol: string;
    direction: 'LONG' | 'SHORT';
    usdFormatted: string;
  } | null> {
    if (!this.deps) return null;

    const minWallets = this.settings.minWalletClusterCount;
    const symbol = cluster.symbol;
    const direction = cluster.dominantSide;
    const now = Date.now();

    if (!options.skipPostSl) {
      const postSl = this.postSlLocks.get(symbol);
      if (postSl && now - postSl.timestamp < 90 * 60 * 1000) return null;
    }

    const cdKey = `${symbol}:${direction}`;
    if (!options.skipCooldown) {
      const lastAlertAt = this.walletClusterCooldowns.get(cdKey) || 0;
      if (now - lastAlertAt < 180 * 60 * 1000) return null;
    }

    // Fetch REAL 15m + 5m + 1h exchange candles, falling back to Hyperliquid candleSnapshot for HL-native coins (e.g. HYPE)
    const [k15, k5, k1h] = await Promise.all([
      this.deps.fetchKlines(symbol, '15m', 100).catch(() => null),
      this.deps.fetchKlines(symbol, '5m', 60).catch(() => null),
      this.deps.fetchKlines(symbol, '1h', 80).catch(() => null),
    ]);

    let candles15m: Candle[] =
      k15 && k15.candles && k15.candles.length >= 35 && !String(k15.source || '').includes('synthetic')
        ? k15.candles
        : [];
    let latest15mPrice = candles15m.length > 0 ? (k15?.latestPrice || candles15m[candles15m.length - 1].close) : 0;

    if (candles15m.length < 35) {
      const hl15 = await walletClusterScanner.fetchHyperliquidCandles(cluster.coin || symbol, '15m', 100);
      if (hl15.length >= 35) {
        candles15m = hl15;
        latest15mPrice = scan.midsMap[symbol] || hl15[hl15.length - 1].close;
      }
    }

    if (candles15m.length < 35) return null;

    let candles5m: Candle[] =
      k5 && k5.candles && k5.candles.length >= 25 && !String(k5.source || '').includes('synthetic')
        ? k5.candles
        : [];
    if (candles5m.length < 25) {
      const hl5 = await walletClusterScanner.fetchHyperliquidCandles(cluster.coin || symbol, '5m', 60);
      if (hl5.length >= 25) {
        candles5m = hl5;
      }
    }

    let candles1h: Candle[] =
      k1h && k1h.candles && k1h.candles.length >= 35 && !String(k1h.source || '').includes('synthetic')
        ? k1h.candles
        : [];
    if (candles1h.length < 35) {
      const hl1h = await walletClusterScanner.fetchHyperliquidCandles(cluster.coin || symbol, '1h', 80);
      if (hl1h.length >= 35) {
        candles1h = hl1h;
      }
    }

    const closed15m = candles15m.slice(0, -1);
    const lastClosed15m = closed15m[closed15m.length - 1];
    const ind15 = computeAllIndicators(closed15m);
    const adx15 = calculateADX(closed15m, 14);
    const chop15 = calculateChoppiness(closed15m, 14);
    const ind5 = candles5m.length >= 25 ? computeAllIndicators(candles5m.slice(0, -1)) : ind15;
    const ind1h = candles1h.length >= 35 ? computeAllIndicators(candles1h.slice(0, -1)) : null;

    const currentPrice = scan.midsMap[symbol] || latest15mPrice || candles15m[candles15m.length - 1].close;
    if (!Number.isFinite(currentPrice) || currentPrice <= 0) return null;

    const trend15 = ind15.ema9 > ind15.ema21 && currentPrice > ind15.ema50
      ? 'BULLISH'
      : ind15.ema9 < ind15.ema21 && currentPrice < ind15.ema50
        ? 'BEARISH'
        : 'NEUTRAL';
    const trend5 = ind5.ema9 > ind5.ema21 ? 'BULLISH' : 'BEARISH';
    const trend1h = ind1h
      ? (ind1h.ema9 > ind1h.ema21 && currentPrice > ind1h.ema50
          ? 'BULLISH'
          : ind1h.ema9 < ind1h.ema21 && currentPrice < ind1h.ema50
            ? 'BEARISH'
            : 'NEUTRAL')
      : 'NEUTRAL';
    const expectedTrend = direction === 'LONG' ? 'BULLISH' : 'BEARISH';

    // Anti-chase & anti-squeeze guard (don't chase late moves OR short into a short-squeeze against trapped whales)
    const entryDeviationPct = cluster.avgEntryPx > 0
      ? ((currentPrice - cluster.avgEntryPx) / cluster.avgEntryPx) * 100
      : 0;
    const chasedTooFar = direction === 'LONG' ? entryDeviationPct > 3.2 : entryDeviationPct < -3.2;
    const squeezedAgainstWhales = direction === 'LONG' ? entryDeviationPct < -1.8 : entryDeviationPct > 1.8;

    // Require BOTH 5m AND 15m aligned + 1H NOT opposing + trending ADX/Chop + closed 15m candle confirming direction
    const closedCandleConfirms = direction === 'LONG'
      ? (lastClosed15m.close > lastClosed15m.open && currentPrice >= lastClosed15m.open)
      : (lastClosed15m.close < lastClosed15m.open && currentPrice <= lastClosed15m.open);
    const isTrending15m = adx15.adx >= 20 && adx15.adx <= 52 && chop15 <= 56;
    const is1hAligned = !ind1h || trend1h === expectedTrend;

    let chartAligned =
      !chasedTooFar &&
      !squeezedAgainstWhales &&
      isTrending15m &&
      closedCandleConfirms &&
      trend15 === expectedTrend &&
      trend5 === expectedTrend &&
      is1hAligned;

    if (direction === 'LONG') {
      if (ind15.rsi > 69 || ind15.macd.histogram <= 0) chartAligned = false;
    } else {
      if (ind15.rsi < 31 || ind15.macd.histogram >= 0) chartAligned = false;
    }

    if (this.settings.walletRequireTrendAlign && !chartAligned && !options.bypassTrendFilter) {
      return null;
    }

    // Compute realistic anti-wick swing Stop-Loss for wallet-cluster signals + high-probability 1.05R TP1 / 2.0R TP2
    const atr = Math.max(ind15.atr || currentPrice * 0.004, currentPrice * 0.003);
    const recentLow12 = Math.min(...closed15m.slice(-12).map(c => c.low));
    const recentHigh12 = Math.max(...closed15m.slice(-12).map(c => c.high));
    const structDist = direction === 'LONG'
      ? Math.max(0, currentPrice - recentLow12) + atr * 0.55
      : Math.max(0, recentHigh12 - currentPrice) + atr * 0.55;
    const slFloor = Math.max(atr * 2.35, currentPrice * 0.0085);
    const slDist = Math.min(currentPrice * 0.032, Math.max(structDist, slFloor));
    const decimals = symbol === 'XAUUSD' ? 2 : currentPrice < 5 ? 4 : 2;
    const roundP = (v: number) => Number(v.toFixed(decimals));

    const entryPrice = roundP(currentPrice);
    const stopLoss = roundP(direction === 'LONG' ? entryPrice - slDist : entryPrice + slDist);
    const tp1 = roundP(direction === 'LONG' ? entryPrice + slDist * 1.05 : entryPrice - slDist * 1.05);
    const tp2 = roundP(direction === 'LONG' ? entryPrice + slDist * 2.0 : entryPrice - slDist * 2.0);

    const metrics = calculatePositionMetrics({
      pair: symbol,
      entryPrice,
      stopLoss,
      tp1,
      tp2,
      accountBalance: this.settings.accountBalance,
      riskPercentagePerTrade: this.settings.riskPercentagePerTrade,
      leverage: this.settings.leverage,
    });

    const confidenceScore = Math.min(
      95,
      Math.round(78 + Math.min(8, cluster.dominantCount - minWallets) * 2 + (cluster.dominancePct - 65) * 0.25)
    );

    const syntheticSignal: ScalpSignal = {
      id: `wallet_cluster_${symbol}_${direction}_${now}`,
      pair: symbol,
      timeframe: '15m',
      type: direction === 'LONG' ? 'BUY' : 'SELL',
      timestamp: now,
      currentPrice: entryPrice,
      entryPrice,
      entryRange: [entryPrice, entryPrice],
      stopLoss,
      tp1,
      tp2,
      tp3: tp2,
      riskRewardRatio: 1.05,
      confluenceScore: confidenceScore,
      confluenceFactors: [],
      multiTimeframeStatus: {
        tf1m: trend5,
        tf5m: trend5,
        tf15m: trend15,
        aligned: trend5 === expectedTrend && trend15 === expectedTrend && is1hAligned,
      },
      newsFilterStatus: { safeToTrade: true, sentimentScore: 0 },
      capitalRiskAdvice: {
        recommendedPositionSize: metrics.lotSize,
        maxLossUsd: metrics.riskAmountUsd,
        suggestedLeverage: metrics.leverage,
        liquidationBufferPercent: 5,
        riskScore: chartAligned ? 'LOW' : 'MEDIUM',
      },
      aiAnalysisPersian: '',
      aiAnalysisEnglish: '',
      status: 'ACTIVE',
    };

    const headerEmoji = direction === 'LONG' ? '🐋🟢🚀' : '🐋🔴📉';
    const dirFa = direction === 'LONG' ? 'اجماع خرید (LONG)' : 'اجماع فروش (SHORT)';
    const usdFormatted = cluster.dominantTotalUsd >= 1_000_000
      ? `$${(cluster.dominantTotalUsd / 1_000_000).toFixed(2)}M`
      : `$${Math.round(cluster.dominantTotalUsd / 1000)}K`;

    const walletLinks = cluster.sampleWallets
      .slice(0, 3)
      .map(
        w =>
          `• <a href="${escapeHtml(w.explorerUrl)}">${escapeHtml(w.shortAddress)}</a> — <code>$${Math.round(w.positionValueUsd / 1000)}K</code> (اهرم ${w.leverage}x | سود هفته: +${w.weekRoiPct}%)`
      )
      .join('\n');

    const chartStatusBadge = chartAligned
      ? '✅ هم‌راستا با چارت 5M/15M/1H و ADX'
      : squeezedAgainstWhales
        ? '⚠️ هشدار: قیمت خلاف پوزیشن کیف پول‌ها حرکت کرده (احتمال اسکوئیز)'
        : chasedTooFar
          ? '⚠️ هشدار: قیمت از میانگین ورود نهنگ‌ها فاصله گرفته است'
          : '⚠️ هشدار: چارت 5M/15M/1H هنوز کاملاً هم‌راستا نیست';

    const html = [
      `${headerEmoji} <b>${options.forceBanner ? '📢 ارسال مجدد ' : ''}سیگنال اجماع کیف پول‌های برتر — ${escapeHtml(symbol)} (${dirFa})</b>`,
      `🔎 تاییدشده از بین <b>${scan.scannedWalletsCount} کیف پول سودده Hyperliquid</b> | ${chartStatusBadge}`,
      '',
      `👥 <b>تعداد کیف پول هم‌جهت:</b> <b>${cluster.dominantCount} کیف پول ${direction === 'LONG' ? 'خریدار' : 'فروشنده'}</b> (${cluster.inProfitWalletCount ?? cluster.dominantCount} در سود | مخالف: ${cluster.opposingCount}) | اجماع سرمایه: <b>${cluster.dominancePct}%</b>`,
      `💵 <b>حجم کل پوزیشن کیف پول‌ها:</b> <code>${usdFormatted}</code> | میانگین ورود نهنگ‌ها: <code>${formatSymbolDisplayPrice(symbol, cluster.avgEntryPx || entryPrice)}</code>`,
      '',
      `🎯 <b>نقطه ورود پیشنهادی:</b> <code>${formatSymbolDisplayPrice(symbol, entryPrice)}</code>`,
      `🛑 <b>حد ضرر (SL):</b> <code>${formatSymbolDisplayPrice(symbol, stopLoss)}</code> (ریسک: <code>-${metrics.slAccountLossPct}%</code> بالانس | <code>-${metrics.slPriceMovePct}%</code> قیمت)`,
      `💰 <b>تارگت ۱ (TP1):</b> <code>${formatSymbolDisplayPrice(symbol, tp1)}</code> (سود: <code>+${metrics.tp1AccountProfitPct}%</code> بالانس | با اهرم: <code>+${metrics.tp1MarginRoiPct}%</code>)`,
      `🏆 <b>تارگت ۲ (TP2):</b> <code>${formatSymbolDisplayPrice(symbol, tp2)}</code> (سود: <code>+${metrics.tp2AccountProfitPct}%</code> بالانس | با اهرم: <code>+${metrics.tp2MarginRoiPct}%</code>)`,
      '',
      `⚖️ <b>حجم معامله (Lot):</b> <code>${escapeHtml(metrics.formattedVolume)}</code> | ⚡ <b>اهرم:</b> <code>1:${metrics.leverage}</code> (مارجین: <code>$${metrics.requiredMarginUsd}</code>)`,
      `🧭 <b>روند چارت:</b> 5M: <code>${trend5}</code> | 15M: <code>${trend15}</code> | 1H: <code>${trend1h}</code> | ADX: <code>${adx15.adx}</code> | RSI: <code>${ind15.rsi.toFixed(1)}</code>`,
      '',
      `<b>نمونه کیف پول‌های فعال روی این پوزیشن:</b>`,
      walletLinks,
    ].join('\n');

    return {
      html,
      syntheticSignal,
      symbol,
      direction,
      usdFormatted,
    };
  }

  private async scanAndBroadcastWalletClusters(): Promise<void> {
    if (!this.deps || !this.settings.autoWalletClusterBroadcast) return;

    try {
      const scan = await walletClusterScanner.scanClusters(true);
      const minWallets = this.settings.minWalletClusterCount;
      const now = Date.now();

      for (const cluster of scan.clusters) {
        if (!this.isWalletClusterQualified(cluster, minWallets)) continue;

        // Only skip opposite-direction active trades; allow same-direction wallet consensus alerts!
        const existingActive = this.hasActiveSignalOnSymbol(cluster.symbol);
        if (existingActive && existingActive.direction !== cluster.dominantSide) continue;
        // Enforce correlation & concurrent crypto position cap so a single squeeze can't stop out 3+ wallet trades at once
        if (!existingActive && this.hasCorrelatedConflict(cluster.symbol, cluster.dominantSide)) continue;

        const evaluated = await this.evaluateAndFormatWalletCluster(cluster, scan, {
          bypassTrendFilter: false,
          skipCooldown: false,
          skipPostSl: false,
        });
        if (!evaluated) continue;

        // Verify wallet-cluster trade with Gemini 4 Thinking Gatekeeper as well
        const [hl15, hl1h, hl5] = await Promise.all([
          walletClusterScanner.fetchHyperliquidCandles(cluster.coin || cluster.symbol, '15m', 100).catch(() => [] as Candle[]),
          walletClusterScanner.fetchHyperliquidCandles(cluster.coin || cluster.symbol, '1h', 80).catch(() => [] as Candle[]),
          walletClusterScanner.fetchHyperliquidCandles(cluster.coin || cluster.symbol, '5m', 60).catch(() => [] as Candle[]),
        ]);
        if (hl15.length >= 35 && hl1h.length >= 35) {
          const aiAudit = await aiSignalBrain.verifyCandidateSignalWithThinking({
            symbol: evaluated.symbol,
            direction: evaluated.direction,
            signal: evaluated.syntheticSignal,
            candles15m: hl15,
            candles1h: hl1h,
            candles5m: hl5,
            recentLessons: this.outcomeLessons,
            walletContext: {
              dominantCount: cluster.dominantCount,
              opposingCount: cluster.opposingCount,
              dominancePct: cluster.dominancePct,
              dominantTotalUsd: cluster.dominantTotalUsd,
              inProfitWalletCount: cluster.inProfitWalletCount ?? cluster.dominantCount,
              avgEntryPx: cluster.avgEntryPx,
            },
          });
          if (!aiAudit.approved) {
            this.walletClusterCooldowns.set(`${evaluated.symbol}:${evaluated.direction}`, now - 150 * 60 * 1000);
            this.pushLog({
              kind: 'WHALE',
              symbol: evaluated.symbol,
              summaryFa: `🧠 فیلتر فکری Gemini 4 سیگنال کیف پول ${evaluated.symbol} را رد کرد: ${aiAudit.rejectionReasonFa}`,
              deliveredCount: 0,
              status: 'SKIPPED',
            });
            continue;
          }
          if (aiAudit.usedAiModel && aiAudit.reasoningFa) {
            evaluated.html += `\n\n🧠 <b>ارزیابی مدل فکری Gemini 4 (${aiAudit.aiConfidence}٪):</b> <i>${escapeHtml(aiAudit.reasoningFa)}</i>`;
          }
        }

        if (!existingActive) {
          this.trackSignal(evaluated.syntheticSignal);
        }
        this.walletClusterCooldowns.set(`${evaluated.symbol}:${evaluated.direction}`, now);

        const delivered = await this.broadcastHtml(evaluated.html, this.buildQuickMenuKeyboard());
        this.pushLog({
          kind: 'WHALE',
          symbol: evaluated.symbol,
          summaryFa: `سیگنال اجماع ${cluster.dominantCount} کیف پول برتر روی ${evaluated.symbol} (${evaluated.direction} | ${evaluated.usdFormatted}).`,
          deliveredCount: delivered,
          status: delivered > 0 ? 'SENT' : 'SKIPPED',
        });
      }
    } catch {
      // Silent retry on next interval
    }
  }

  public async broadcastAllSignalsAndWallets(): Promise<{
    ok: boolean;
    deliveredCount: number;
    sentCount: number;
    activeResent: number;
    freshSignalsSent: number;
    walletSignalsSent: number;
    messageFa: string;
  }> {
    const token = this.getBotToken();
    if (!token) {
      return {
        ok: false,
        deliveredCount: 0,
        sentCount: 0,
        activeResent: 0,
        freshSignalsSent: 0,
        walletSignalsSent: 0,
        messageFa: 'متغیر TELEGRAM_BOT_TOKEN روی سرور تنظیم نشده است.',
      };
    }

    const targets = this.getActiveTargets();
    if (targets.length === 0) {
      const botMention = this.botUsername ? `@${this.botUsername}` : 'ربات تلگرام';
      return {
        ok: false,
        deliveredCount: 0,
        sentCount: 0,
        activeResent: 0,
        freshSignalsSent: 0,
        walletSignalsSent: 0,
        messageFa: `هیچ کانال یا کاربری متصل نیست. ربات ${botMention} را Admin کانال کنید و دستور /start یا /sendall را در کانال بفرستید (یا TELEGRAM_CHAT_ID را تنظیم کنید).`,
      };
    }

    let livePrices: Record<string, number> = {};
    if (this.deps) {
      livePrices = await this.deps.getLivePriceMap().catch(() => ({}));
    }
    const hlMids = await walletClusterScanner.fetchAllMids().catch(() => ({}));
    livePrices = { ...hlMids, ...livePrices };

    let activeResent = 0;
    let freshSignalsSent = 0;
    let walletSignalsSent = 0;
    let maxDelivered = 0;

    // 1. Re-send ALL currently active tracked signals with live price & live PnL%
    const activeItems = this.trackedSignals.filter(t => t.status === 'ACTIVE' || t.status === 'TP1_HIT');
    for (const item of activeItems) {
      const sym = item.symbol;
      const livePx = Number.isFinite(livePrices[sym]) && livePrices[sym] > 0 ? livePrices[sym] : item.entryPrice;
      const stats = this.buildOutcomeStats(item, livePx);
      const metrics = calculatePositionMetrics({
        pair: sym,
        entryPrice: item.entryPrice,
        stopLoss: item.stopLoss,
        tp1: item.tp1,
        tp2: item.tp2,
        accountBalance: item.accountBalance || this.settings.accountBalance,
        riskPercentagePerTrade: this.settings.riskPercentagePerTrade,
        leverage: item.leverage || this.settings.leverage,
      });
      const isBuy = item.direction === 'LONG';
      const headerEmoji = isBuy ? '🟢🚀' : '🔴📉';
      const statusBadge = item.tp1Hit
        ? '🎯 TP1 تاچ شده ✅ (استاپ روی ورود — ریسک‌فری)'
        : '⚡ فعال و در حال پایش ۲۴/۷';

      const msg = [
        `${headerEmoji} <b>📢 ارسال مجدد سیگنال فعال — ${escapeHtml(sym)} (${escapeHtml(item.signalType)})</b>`,
        `• وضعیت: <b>${statusBadge}</b> (مدت: ${formatDurationFa(Date.now() - item.openedAt)})`,
        '',
        `🎯 <b>نقطه ورود:</b> <code>${formatSymbolDisplayPrice(sym, item.entryPrice)}</code> | 📍 <b>قیمت لحظه‌ای:</b> <code>${formatSymbolDisplayPrice(sym, livePx)}</code>`,
        `📊 <b>سود/ضرر تا این لحظه:</b> <b>${stats.accountPnlText} بالانس</b> (<code>${stats.pnlUsdText}</code> | با اهرم روی مارجین: <b>${stats.marginRoiText}</b>)`,
        '',
        `🛑 <b>حد ضرر (SL):</b> <code>${formatSymbolDisplayPrice(sym, item.stopLoss)}</code> (ریسک: <code>-${metrics.slAccountLossPct}%</code> بالانس)`,
        `💰 <b>تارگت ۱ (TP1):</b> <code>${formatSymbolDisplayPrice(sym, item.tp1)}</code> (سود: <code>+${metrics.tp1AccountProfitPct}%</code> بالانس | با اهرم: <code>+${metrics.tp1MarginRoiPct}%</code>)`,
        `🏆 <b>تارگت ۲ (TP2):</b> <code>${formatSymbolDisplayPrice(sym, item.tp2)}</code> (سود: <code>+${metrics.tp2AccountProfitPct}%</code> بالانس | با اهرم: <code>+${metrics.tp2MarginRoiPct}%</code>)`,
        '',
        `⚖️ <b>حجم (Lot):</b> <code>${escapeHtml(stats.formattedVolume)}</code> | ⚡ <b>اهرم:</b> <code>1:${stats.leverage}</code> (مارجین: <code>$${metrics.requiredMarginUsd}</code>)`,
        `📊 <b>امتیاز انطباق:</b> <b>${item.confluenceScore}%</b> | <b>R:R 1:${item.riskRewardRatio}</b>`,
      ].join('\n');

      const delivered = await this.broadcastHtml(msg, this.buildQuickMenuKeyboard());
      if (delivered > 0) {
        activeResent++;
        maxDelivered = Math.max(maxDelivered, delivered);
      }
    }

    // 2. Scan all watchlisted pairs for any fresh qualifying sniper signals not currently active
    if (this.deps) {
      const news = this.deps.getNews();
      const riskCfg = this.getEffectiveRiskSettings();
      const now = Date.now();
      for (const symbol of this.settings.scanPairs) {
        if (this.hasActiveSignalOnSymbol(symbol)) continue;
        try {
          const [k15Res, klines1h] = await Promise.all([
            this.deps.fetchKlines(symbol, '15m', 120),
            this.deps.fetchKlines(symbol, '1h', 100).catch(() => ({ candles: [] as Candle[], source: 'err' })),
          ]);
          const { candles, latestPrice, source: src15 } = k15Res;
          if (!candles || candles.length < 45) continue;
          if (typeof src15 === 'string' && src15.includes('synthetic')) continue;
          if (klines1h.candles.length < 35 || (typeof klines1h.source === 'string' && klines1h.source.includes('synthetic'))) {
            continue;
          }

          const signal = generate1MinuteSignal(
            candles,
            symbol,
            riskCfg,
            news,
            '15m',
            { candles15m: candles, candles1h: klines1h.candles }
          );
          if (!this.isSignalEligibleForBroadcast(signal)) continue;

          const direction: 'LONG' | 'SHORT' = signal.type.includes('BUY') ? 'LONG' : 'SHORT';
          const expectedTrend = direction === 'LONG' ? 'BULLISH' : 'BEARISH';
          if (this.hasCorrelatedConflict(symbol, direction)) continue;

          let candles5mList: Candle[] = [];
          try {
            const klines5m = await this.deps.fetchKlines(symbol, '5m', 60);
            if (typeof klines5m.source === 'string' && klines5m.source.includes('synthetic')) continue;
            candles5mList = klines5m.candles || [];
            if (candles5mList.length >= 30) {
              const sig5m = generate1MinuteSignal(
                candles5mList,
                symbol,
                riskCfg,
                news,
                '5m',
                { candles15m: candles, candles1h: klines1h.candles }
              );
              const lastClosed5m = candles5mList[candles5mList.length - 2];
              const candle5mOpposing =
                (direction === 'LONG' && lastClosed5m.close < lastClosed5m.open) ||
                (direction === 'SHORT' && lastClosed5m.close > lastClosed5m.open);
              const opposing5m =
                (direction === 'LONG' && (sig5m.type.includes('SELL') || sig5m.multiTimeframeStatus.tf1m === 'BEARISH')) ||
                (direction === 'SHORT' && (sig5m.type.includes('BUY') || sig5m.multiTimeframeStatus.tf1m === 'BULLISH'));
              if (opposing5m || candle5mOpposing || sig5m.multiTimeframeStatus.tf1m !== expectedTrend) continue;
            }
          } catch {
            continue;
          }

          const aiAudit = await aiSignalBrain.verifyCandidateSignalWithThinking({
            symbol,
            direction,
            signal,
            candles15m: candles,
            candles1h: klines1h.candles,
            candles5m: candles5mList,
            recentLessons: this.outcomeLessons,
          });
          if (!aiAudit.approved) continue;
          if (aiAudit.usedAiModel) {
            signal.confluenceScore = Math.max(signal.confluenceScore, Math.min(98, aiAudit.aiConfidence));
            signal.aiAnalysisPersian = `🧠 تاییدیه مدل فکری Gemini 4 (${aiAudit.aiConfidence}٪ | ${aiAudit.setupPatternFa}): ${aiAudit.reasoningFa}`;
          }

          this.signalCooldowns.set(`${symbol}:${direction}`, now);
          this.symbolCooldowns.set(symbol, { timestamp: now, direction });
          this.trackSignal(signal);

          const html = this.formatSignalMessage(signal, latestPrice, true);
          const delivered = await this.broadcastHtml(html, this.buildQuickMenuKeyboard());
          if (delivered > 0) {
            freshSignalsSent++;
            maxDelivered = Math.max(maxDelivered, delivered);
          }
        } catch {
          // Continue scanning other pairs
        }
      }
    }

    // 3. Scan & resend ALL qualified Smart-Wallet Cluster signals (>= minWalletClusterCount)
    try {
      const scan = await walletClusterScanner.scanClusters(true);
      const minWallets = this.settings.minWalletClusterCount;
      const qualifiedClusters = scan.clusters.filter(c => this.isWalletClusterQualified(c, minWallets));

      for (const cluster of qualifiedClusters) {
        const evaluated = await this.evaluateAndFormatWalletCluster(cluster, scan, {
          bypassTrendFilter: !this.settings.walletRequireTrendAlign,
          skipCooldown: true,
          skipPostSl: true,
          forceBanner: true,
        });
        if (!evaluated) continue;

        if (!this.hasActiveSignalOnSymbol(evaluated.symbol)) {
          this.trackSignal(evaluated.syntheticSignal);
        }
        this.walletClusterCooldowns.set(`${evaluated.symbol}:${evaluated.direction}`, Date.now());

        const delivered = await this.broadcastHtml(evaluated.html, this.buildQuickMenuKeyboard());
        if (delivered > 0) {
          walletSignalsSent++;
          maxDelivered = Math.max(maxDelivered, delivered);
        }
      }
    } catch {
      // Wallet cluster network error handled cleanly below
    }

    const totalMessages = activeResent + freshSignalsSent + walletSignalsSent;

    // 4. Fallback summary if nothing qualified at all
    if (totalMessages === 0) {
      const cached = walletClusterScanner.getCachedScan();
      const topSub = cached?.clusters.slice(0, 4) || [];
      const summaryLines = [
        '📡 <b>گزارش اسکن کامل بازار و کیف پول‌ها</b>',
        '',
        '⏳ در این لحظه هیچ سیگنال فعال یا ستاپ جدید تاییدشده‌ای در نمادهای اسنایپر وجود ندارد و فیلتر ضدضرر مانع ارسال سیگنال ضعیف شده است.',
        `👥 حد نصاب فعلی کیف پول‌های هوشمند: <b>حداقل ${this.settings.minWalletClusterCount} کیف پول هم‌جهت</b>`,
      ];
      if (topSub.length > 0) {
        summaryLines.push('');
        summaryLines.push('<b>نمای لحظه‌ای کیف پول‌های Hyperliquid:</b>');
        for (const c of topSub) {
          summaryLines.push(`• <b>${escapeHtml(c.symbol)}</b>: ${c.longWalletCount} خرید / ${c.shortWalletCount} فروش`);
        }
      }
      maxDelivered = await this.broadcastHtml(summaryLines.join('\n'), this.buildQuickMenuKeyboard());
    }

    const summaryText =
      totalMessages > 0
        ? `ارسال مجدد انجام شد: ${activeResent} سیگنال فعال + ${freshSignalsSent} سیگنال اسنایپر جدید + ${walletSignalsSent} سیگنال اجماع کیف پول‌ها (به ${maxDelivered} مقصد).`
        : `اسکن کامل انجام شد و گزارش وضعیت بازار به ${maxDelivered} مقصد ارسال شد.`;

    this.pushLog({
      kind: 'COMMAND',
      summaryFa: summaryText,
      deliveredCount: maxDelivered,
      status: maxDelivered > 0 ? 'SENT' : 'ERROR',
    });

    return {
      ok: maxDelivered > 0,
      deliveredCount: maxDelivered,
      sentCount: totalMessages,
      activeResent,
      freshSignalsSent,
      walletSignalsSent,
      messageFa: summaryText,
    };
  }

  public async broadcastManualSignal(input: {
    symbol?: string;
    signal?: Partial<ScalpSignal> | null;
  }): Promise<{ ok: boolean; deliveredCount: number; messageFa: string }> {
    const token = this.getBotToken();
    if (!token) {
      return {
        ok: false,
        deliveredCount: 0,
        messageFa: 'متغیر TELEGRAM_BOT_TOKEN روی سرور تنظیم نشده است. توکن ربات تلگرام را در بخش Secrets (یا .env) قرار دهید.',
      };
    }

    const targets = this.getActiveTargets();
    if (targets.length === 0) {
      const botMention = this.botUsername ? `@${this.botUsername}` : 'ربات تلگرام';
      return {
        ok: false,
        deliveredCount: 0,
        messageFa: `هنوز هیچ کاربر یا کانالی متصل نیست. در تلگرام به ${botMention} پیام /start بدهید یا TELEGRAM_CHAT_ID را تنظیم کنید.`,
      };
    }

    const symbol = normalizeTradingSymbol(input.signal?.pair || input.symbol || 'XAUUSD') || 'XAUUSD';
    let finalSignal: ScalpSignal | null = null;
    let livePrice: number | undefined;

    if (
      input.signal &&
      typeof input.signal.entryPrice === 'number' &&
      typeof input.signal.stopLoss === 'number' &&
      typeof input.signal.tp1 === 'number' &&
      typeof input.signal.tp2 === 'number' &&
      input.signal.type
    ) {
      finalSignal = { ...(input.signal as ScalpSignal), pair: symbol };
      livePrice = input.signal.entryPrice;
    } else if (this.deps && ALLOWED_SCAN_PAIRS.includes(symbol as any)) {
      const [{ candles, latestPrice }, klines1h] = await Promise.all([
        this.deps.fetchKlines(symbol, '15m', 120),
        this.deps.fetchKlines(symbol, '1h', 100).catch(() => ({ candles: [] as Candle[] })),
      ]);
      finalSignal = generate1MinuteSignal(
        candles,
        symbol,
        this.getEffectiveRiskSettings(),
        this.deps.getNews(),
        '15m',
        { candles15m: candles, candles1h: klines1h.candles }
      );
      livePrice = latestPrice;
    }

    if (!finalSignal) {
      return { ok: false, deliveredCount: 0, messageFa: 'دیتای سیگنال برای ارسال معتبر نیست.' };
    }

    const isActionable =
      finalSignal.type === 'STRONG_BUY' ||
      finalSignal.type === 'BUY' ||
      finalSignal.type === 'STRONG_SELL' ||
      finalSignal.type === 'SELL';

    if (isActionable) {
      this.trackSignal(finalSignal);
    }

    const html = this.formatSignalMessage(finalSignal, livePrice, true);
    const deliveredCount = await this.broadcastHtml(html, this.buildQuickMenuKeyboard());

    this.pushLog({
      kind: 'SIGNAL',
      symbol: finalSignal.pair,
      summaryFa: `ارسال دستی سیگنال ${finalSignal.pair} (${finalSignal.type}) به تلگرام`,
      deliveredCount,
      status: deliveredCount > 0 ? 'SENT' : 'ERROR',
    });

    if (deliveredCount === 0) {
      return {
        ok: false,
        deliveredCount: 0,
        messageFa: 'ارسال پیام به تلگرام با خطا مواجه شد. لطفاً در تلگرام به ربات /start بفرستید.',
      };
    }

    return {
      ok: true,
      deliveredCount,
      messageFa: `سیگنال ${finalSignal.pair} با موفقیت برای ${deliveredCount} مقصد در تلگرام ارسال شد.`,
    };
  }

  public async sendTestSignal(input: {
    symbol?: string;
    side?: 'BUY' | 'SELL';
  }): Promise<{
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
  }> {
    const normSymbol = normalizeTradingSymbol(input.symbol);
    const symbol = normSymbol && ALLOWED_SCAN_PAIRS.includes(normSymbol as any)
      ? normSymbol
      : 'XAUUSD';
    const side: 'BUY' | 'SELL' = input.side === 'SELL' ? 'SELL' : 'BUY';

    const token = this.getBotToken();
    if (!token) {
      return {
        ok: false,
        deliveredCount: 0,
        subscribersCount: 0,
        botUsername: this.botUsername,
        symbol,
        side,
        messageFa: 'متغیر TELEGRAM_BOT_TOKEN روی سرور تنظیم نشده است.',
      };
    }

    const targets = this.getActiveTargets();
    if (targets.length === 0) {
      const botHandle = this.botUsername ? `@${this.botUsername}` : 'ربات تلگرام';
      return {
        ok: false,
        deliveredCount: 0,
        subscribersCount: 0,
        botUsername: this.botUsername,
        symbol,
        side,
        messageFa: `ربات ${botHandle} به سرور متصل است، اما هنوز داخل تلگرام /start را نزده‌اید. در تلگرام به ${botHandle} پیام /start بدهید و دوباره دکمه تست را بزنید.`,
      };
    }

    const defaultFallbacks: Record<string, number> = {
      XAUUSD: 3624.08,
      EURUSD: 1.08846,
      GBPUSD: 1.30412,
      USDJPY: 160.058,
      AUDUSD: 0.66280,
      USDCAD: 1.42755,
      USDCHF: 0.84792,
      EURJPY: 173.760,
      BTCUSDT: 58930.0,
      ETHUSDT: 1654.2,
      SOLUSDT: 71.78,
      BNBUSDT: 552.7,
      XRPUSDT: 0.94,
    };
    let entryPrice = defaultFallbacks[symbol] ?? 1.1242;
    if (this.deps) {
      try {
        const prices = await this.deps.getLivePriceMap();
        if (Number.isFinite(prices[symbol]) && prices[symbol] > 0) {
          entryPrice = prices[symbol];
        }
      } catch {
        // Fallback price already set
      }
    }

    const riskStep = symbol === 'XAUUSD'
      ? 2.2
      : FOREX_3_DECIMALS.has(symbol)
        ? 0.18
        : FOREX_5_DECIMALS.has(symbol)
          ? 0.0012
          : Number((entryPrice * 0.0025).toFixed(4));
    const decimals = FOREX_3_DECIMALS.has(symbol)
      ? 3
      : FOREX_5_DECIMALS.has(symbol)
        ? 5
        : entryPrice < 5
          ? 4
          : 2;
    const roundP = (v: number) => Number(v.toFixed(decimals));

    const isBuy = side === 'BUY';
    const stopLoss = roundP(isBuy ? entryPrice - riskStep : entryPrice + riskStep);
    const tp1 = roundP(isBuy ? entryPrice + riskStep * 1.4 : entryPrice - riskStep * 1.4);
    const tp2 = roundP(isBuy ? entryPrice + riskStep * 2.2 : entryPrice - riskStep * 2.2);
    const testMetrics = calculatePositionMetrics({
      pair: symbol,
      entryPrice,
      stopLoss,
      tp1,
      tp2,
      accountBalance: this.settings.accountBalance,
      riskPercentagePerTrade: this.settings.riskPercentagePerTrade,
      leverage: this.settings.leverage,
    });

    const html = [
      `🧪 <b>تست اتصال سیگنال ۲۴ ساعته — ${escapeHtml(symbol)}</b>`,
      `✅ ارتباط با ربات <b>@${escapeHtml(this.botUsername || 'Signalcrmfox_bot')}</b> با موفقیت تایید شد!`,
      '',
      `${isBuy ? '🟢' : '🔴'} <b>جهت تست:</b> ${isBuy ? 'STRONG BUY (تست خرید)' : 'STRONG SELL (تست فروش)'}`,
      `🎯 <b>قیمت زنده آزمایشی:</b> <code>${formatSymbolDisplayPrice(symbol, entryPrice)}</code>`,
      `🛑 <b>حد ضرر نمونه (SL):</b> <code>${formatSymbolDisplayPrice(symbol, stopLoss)}</code> (ریسک: <code>-${testMetrics.slAccountLossPct}%</code>)`,
      `💰 <b>تارگت ۱ نمونه (TP1):</b> <code>${formatSymbolDisplayPrice(symbol, tp1)}</code> (سود: <code>+${testMetrics.tp1AccountProfitPct}%</code> | با اهرم: <code>+${testMetrics.tp1MarginRoiPct}%</code>)`,
      `🏆 <b>تارگت ۲ نمونه (TP2):</b> <code>${formatSymbolDisplayPrice(symbol, tp2)}</code> (سود: <code>+${testMetrics.tp2AccountProfitPct}%</code> | با اهرم: <code>+${testMetrics.tp2MarginRoiPct}%</code>)`,
      `⚖️ <b>حجم (Lot):</b> <code>${escapeHtml(testMetrics.formattedVolume)}</code> | ⚡ <b>اهرم:</b> <code>1:${testMetrics.leverage}</code>`,
      '',
      `📡 اسکنر ۲۴ ساعته سرور: <b>ONLINE</b> | مقصدهای فعال: <b>${targets.length}</b>`,
      '<i>⚠️ این پیام صرفاً جهت تست اتصال بات ارسال شده و سیگنال معاملاتی واقعی نیست.</i>',
    ].join('\n');

    const deliveredCount = await this.broadcastHtml(html, this.buildQuickMenuKeyboard());
    this.pushLog({
      kind: 'COMMAND',
      symbol,
      summaryFa: `تست ارسال سیگنال ${symbol} (${side}) به تلگرام`,
      deliveredCount,
      status: deliveredCount > 0 ? 'SENT' : 'ERROR',
    });

    if (deliveredCount === 0) {
      return {
        ok: false,
        deliveredCount: 0,
        subscribersCount: targets.length,
        botUsername: this.botUsername,
        symbol,
        side,
        entryPrice,
        stopLoss,
        tp1,
        tp2,
        messageFa: 'ارسال پیام تست ناموفق بود. مطمئن شوید ربات را در تلگرام بلاک نکرده‌اید و /start زده‌اید.',
      };
    }

    return {
      ok: true,
      deliveredCount,
      subscribersCount: targets.length,
      botUsername: this.botUsername,
      symbol,
      side,
      entryPrice,
      stopLoss,
      tp1,
      tp2,
      messageFa: `پیام تست ${symbol} با موفقیت به @${this.botUsername || 'bot'} (${deliveredCount} مقصد) ارسال شد! تلگرام خود را چک کنید.`,
    };
  }

  public updateSettings(patch: Partial<TelegramScannerSettings>): TelegramScannerSettings {
    if (typeof patch.autoSignalBroadcast === 'boolean') {
      this.settings.autoSignalBroadcast = patch.autoSignalBroadcast;
    }
    if (typeof patch.autoOutcomeUpdates === 'boolean') {
      this.settings.autoOutcomeUpdates = patch.autoOutcomeUpdates;
    }
    this.settings.autoWhaleBroadcast = false;
    if (typeof patch.autoWalletClusterBroadcast === 'boolean') {
      this.settings.autoWalletClusterBroadcast = patch.autoWalletClusterBroadcast;
    }
    if (typeof patch.minWalletClusterCount === 'number' && Number.isFinite(patch.minWalletClusterCount)) {
      this.settings.minWalletClusterCount = Math.min(10, Math.max(2, Math.round(patch.minWalletClusterCount)));
    }
    if (typeof patch.walletRequireTrendAlign === 'boolean') {
      this.settings.walletRequireTrendAlign = patch.walletRequireTrendAlign;
    }
    if (typeof patch.minConfluence === 'number' && Number.isFinite(patch.minConfluence)) {
      this.settings.minConfluence = Math.min(95, Math.max(65, Math.round(patch.minConfluence)));
    }
    if (Array.isArray(patch.scanPairs)) {
      const validPairs = Array.from(
        new Set(
          patch.scanPairs
            .map(p => normalizeTradingSymbol(String(p)))
            .filter(p => ALLOWED_SCAN_PAIRS.includes(p as any))
        )
      );
      if (validPairs.length > 0) {
        this.settings.scanPairs = validPairs;
      }
    }

    if (typeof patch.leverage === 'number' && Number.isFinite(patch.leverage)) {
      this.settings.leverage = Math.min(2000, Math.max(1, Math.round(patch.leverage)));
    }
    if (typeof patch.accountBalance === 'number' && Number.isFinite(patch.accountBalance)) {
      this.settings.accountBalance = Math.min(10000000, Math.max(10, Number(patch.accountBalance.toFixed(2))));
    }
    if (typeof patch.riskPercentagePerTrade === 'number' && Number.isFinite(patch.riskPercentagePerTrade)) {
      this.settings.riskPercentagePerTrade = Math.min(10, Math.max(0.1, Number(patch.riskPercentagePerTrade.toFixed(2))));
    }

    this.saveState();
    this.pushLog({
      kind: 'SYSTEM',
      summaryFa: `تنظیمات اسکنر ۲۴/۷ تلگرام به‌روزرسانی شد (انطباق ${this.settings.minConfluence}٪ | اهرم 1:${this.settings.leverage}).`,
      deliveredCount: 0,
      status: 'SENT',
    });
    return { ...this.settings };
  }

  public getPublicStatus() {
    const tokenConfigured = Boolean(this.getBotToken());
    const targets = this.getActiveTargets();
    const cachedWalletScan = walletClusterScanner.getCachedScan();
    return {
      ok: true,
      serverScanner247: this.started,
      telegramConfigured: tokenConfigured,
      pollingActive: this.pollingActive,
      botUsername: this.botUsername,
      botFirstName: this.botFirstName,
      subscribersCount: targets.length,
      uptimeSeconds: Math.floor((Date.now() - this.startedAt) / 1000),
      lastScanAt: this.lastScanAt,
      lastPollOkAt: this.lastPollOkAt,
      lastError: this.lastError,
      settings: { ...this.settings },
      allowedPairs: [...ALLOWED_SCAN_PAIRS],
      activeTrackedSignals: this.trackedSignals
        .filter(s => s.status === 'ACTIVE' || s.status === 'TP1_HIT')
        .slice(0, 8),
      recentTrackedSignals: this.trackedSignals.slice(0, 10),
      aiBrain: {
        modelName: 'gemini-4-hydrogen-xhigh',
        active: Boolean((process.env.GEMINI_API_KEY || '').trim()),
        totalApproved: aiSignalBrain.totalApproved,
        totalVetoed: aiSignalBrain.totalVetoed,
        learnedLessonsCount: this.outcomeLessons.length,
        lastDecision: aiSignalBrain.lastDecisionSummary,
      },
      walletClusters: cachedWalletScan
        ? {
            scannedWalletsCount: cachedWalletScan.scannedWalletsCount,
            scannedAt: cachedWalletScan.scannedAt,
            clusters: cachedWalletScan.clusters.slice(0, 10).map(c => ({
              ...c,
              qualified: this.isWalletClusterQualified(c, this.settings.minWalletClusterCount),
            })),
          }
        : null,
      recentLogs: this.logs.slice(0, 15),
    };
  }
}

export const telegram247Service = new Telegram247Service();
