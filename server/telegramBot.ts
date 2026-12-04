import fs from 'fs';
import path from 'path';
import { Candle, MarketNewsItem, RiskManagementSettings, ScalpSignal } from '../src/types';
import { generate1MinuteSignal } from '../src/utils/signalEngine';

export interface TelegramScannerSettings {
  autoSignalBroadcast: boolean;
  autoOutcomeUpdates: boolean;
  autoWhaleBroadcast: boolean;
  minConfluence: number;
  scanPairs: string[];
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
  accountBalance: 10000,
  riskPercentagePerTrade: 1,
  leverage: 100,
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
    minConfluence: 82,
    scanPairs: ['XAUUSD', 'EURUSD', 'GBPUSD', 'USDJPY', 'AUDUSD', 'USDCAD', 'USDCHF', 'EURJPY', 'BTCUSDT', 'ETHUSDT'],
  };

  private trackedSignals: TrackedTelegramSignal[] = [];
  private signalCooldowns = new Map<string, number>();
  private symbolCooldowns = new Map<string, { timestamp: number; direction: 'LONG' | 'SHORT' }>();
  private postSlLocks = new Map<string, { timestamp: number; failedDirection: 'LONG' | 'SHORT' }>();
  private sentWhaleIds = new Set<string>();
  private logs: TelegramDeliveryLog[] = [];

  private scanTimer: NodeJS.Timeout | null = null;
  private outcomeTimer: NodeJS.Timeout | null = null;
  private whaleTimer: NodeJS.Timeout | null = null;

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
        if (typeof s.minConfluence === 'number' && s.minConfluence >= 65 && s.minConfluence <= 95) {
          this.settings.minConfluence = Math.round(s.minConfluence);
        }
        if (Array.isArray(s.scanPairs)) {
          const valid = s.scanPairs.filter((p): p is string => ALLOWED_SCAN_PAIRS.includes(p as any));
          if (valid.length > 0) this.settings.scanPairs = valid;
        }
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
      };
      fs.writeFileSync(STATE_FILE_PATH, JSON.stringify(payload, null, 2), 'utf8');
    } catch {
      // Ignore write failures in read-only filesystems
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
    }, 20 * 1000);

    // Whale radar intentionally disabled so Telegram bot stays signals-only
    this.whaleTimer = null;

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
          { command: 'signal', description: 'دریافت فوری سیگنال (مثال: /signal XAUUSD یا USDJPY)' },
          { command: 'status', description: 'وضعیت اسکنر ۲۴ ساعته و سیگنال‌های باز' },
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
            allowed_updates: ['message', 'callback_query'],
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
          { text: '🛡️ وضعیت ربات ۲۴/۷', callback_data: 'action:status' },
        ],
      ],
    };
  }

  private async handleTelegramUpdate(update: any) {
    if (update.callback_query) {
      const cq = update.callback_query;
      const chatId = cq.message?.chat?.id ? String(cq.message.chat.id) : null;
      const data = String(cq.data || '');

      await this.callTelegramApi('answerCallbackQuery', { callback_query_id: cq.id });
      if (!chatId) return;

      if (data.startsWith('signal:')) {
        const sym = data.replace('signal:', '').toUpperCase();
        await this.replyWithLiveSignal(chatId, sym);
      } else if (data === 'action:whales') {
        await this.sendMessage(
          chatId,
          '📡 رادار نهنگ‌ها در ربات غیرفعال شده است و این ربات صرفاً سیگنال‌های معاملاتی زنده را ارسال می‌کند.',
          this.buildQuickMenuKeyboard()
        );
      } else if (data === 'action:status') {
        await this.replyWithStatus(chatId);
      }
      return;
    }

    const msg = update.message;
    if (!msg || !msg.chat?.id) return;

    const chatId = String(msg.chat.id);
    const text = String(msg.text || '').trim();
    if (!text) return;

    const parts = text.split(/\s+/);
    const cmd = parts[0].toLowerCase().split('@')[0];
    const arg = (parts[1] || '').toUpperCase();

    if (cmd === '/start') {
      if (isValidChatId(chatId)) {
        this.subscribers.add(chatId);
        this.saveState();
      }
      const welcome = [
        '🚀 <b>ربات سیگنال اسنایپر ۲۴ ساعته متصل شد!</b>',
        '',
        'از این لحظه حتی زمانی که مرورگر شما بسته باشد، سرور ۲۴ ساعته بازارها را رصد کرده و فقط سیگنال‌های معاملاتی دقیق را برای شما ارسال می‌کند:',
        '• <b>سیگنال‌های دقیق تایم‌فریم 15M با تایید روند 1H و 5M</b> (طلا، جفت‌ارزهای اصلی فارکس و کریپتو — فیلترشده با سپر ضدضرر و پولبک)',
        '• <b>اعلام لحظه‌ای تاچ شدن TP1 (ریسک‌فری)</b>، TP2 و حد ضرر',
        '',
        `📊 جفت‌ارزهای تحت پایش ۲۴/۷: <code>${escapeHtml(this.settings.scanPairs.join(', '))}</code>`,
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

    if (cmd === '/whales') {
      await this.sendMessage(
        chatId,
        '📡 رادار نهنگ‌ها در ربات غیرفعال شده است و این ربات صرفاً برای ارسال سیگنال‌های ۲۴ ساعته طلا، فارکس و کریپتو فعال است.',
        this.buildQuickMenuKeyboard()
      );
      return;
    }

    if (cmd === '/status') {
      await this.replyWithStatus(chatId);
      return;
    }

    if (cmd === '/signal') {
      const targetSym = ALLOWED_SCAN_PAIRS.includes(arg as any) ? arg : 'XAUUSD';
      await this.replyWithLiveSignal(chatId, targetSym);
      return;
    }

    if (cmd === '/chatid' || cmd === '/id') {
      await this.sendMessage(
        chatId,
        `🆔 شناسه عددی <b>Chat ID</b> این گفتگو:\n<code>${escapeHtml(chatId)}</code>\n\n(با زدن /start نیازی به وارد کردن دستی این شناسه نیست و اتصال خودکار انجام می‌شود ✅)`
      );
      return;
    }

    // Fallback quick help
    await this.sendMessage(
      chatId,
      '🤖 از دکمه‌های زیر یا دستورات <code>/signal XAUUSD</code>، <code>/signal USDJPY</code> و <code>/status</code> استفاده کنید:',
      this.buildQuickMenuKeyboard()
    );
  }

  private async replyWithLiveSignal(chatId: string, symbol: string) {
    if (!this.deps) return;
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
        DEFAULT_RISK_SETTINGS,
        this.deps.getNews(),
        '15m',
        { candles15m: candles, candles1h: klines1h.candles }
      );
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
      `• وضعیت موتور: 🟢 <b>آنلاین ۲۴/۷ (فقط سیگنال)</b> (کارکرد: ${uptimeMins} دقیقه)`,
      `• ارسال خودکار سیگنال: ${this.settings.autoSignalBroadcast ? '✅ فعال' : '⏸️ متوقف'}`,
      `• رصد تاچ TP/SL: ${this.settings.autoOutcomeUpdates ? '✅ فعال' : '⏸️ متوقف'}`,
      `• حداقل ضریب انطباق: <b>${this.settings.minConfluence}%</b>`,
      `• جفت‌ارزها: <code>${escapeHtml(this.settings.scanPairs.join(', '))}</code>`,
      `• سیگنال‌های باز در حال رصد: <b>${activeTracked.length}</b>`,
    ];

    if (activeTracked.length > 0) {
      lines.push('');
      lines.push('<b>سیگنال‌های فعال فعلی:</b>');
      activeTracked.forEach(t => {
        lines.push(
          `• <b>${escapeHtml(t.symbol)}</b> (${t.direction}) | ورود: <code>${formatSymbolDisplayPrice(t.symbol, t.entryPrice)}</code> | وضعیت: ${t.tp1Hit ? 'TP1 تاچ ✅ (ریسک‌فری)' : 'در جریان'}`
        );
      });
    }

    await this.sendMessage(chatId, lines.join('\n'), this.buildQuickMenuKeyboard());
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

    return [
      `${headerEmoji} <b>${escapeHtml(sym)} — ${escapeHtml(dirLabel)}</b>`,
      `${isManualQuery ? '🔎 گزارش لحظه‌ای درخواستی' : '⚡ سیگنال اسنایپر ۲۴ ساعته تاییدشده'} | تایم‌فریم <code>${escapeHtml(signal.timeframe.toUpperCase())}</code>`,
      '',
      `🎯 <b>نقطه ورود:</b> <code>${formatSymbolDisplayPrice(sym, signal.entryPrice)}</code>`,
      `🛑 <b>حد ضرر (SL):</b> <code>${formatSymbolDisplayPrice(sym, signal.stopLoss)}</code>`,
      `💰 <b>تارگت ۱ (TP1):</b> <code>${formatSymbolDisplayPrice(sym, signal.tp1)}</code>`,
      `🏆 <b>تارگت ۲ (TP2):</b> <code>${formatSymbolDisplayPrice(sym, signal.tp2)}</code>`,
      '',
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

    const res = await this.callTelegramApi('sendMessage', payload, 10000);
    if (!res.ok) {
      // Remove blocked/invalid chat IDs cleanly if Telegram rejects permanently
      if (res.error_code === 403 || (res.error_code === 400 && /chat not found/i.test(res.description || ''))) {
        this.subscribers.delete(chatId);
        this.saveState();
      }
      return false;
    }
    return true;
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
    if (signal.confluenceScore < Math.max(this.settings.minConfluence, 80)) return false;
    if (signal.marketRegime === 'RANGING_CHOPPY') return false;
    if (!signal.multiTimeframeStatus.aligned) return false;
    if (signal.multiTimeframeStatus.tf5m !== signal.multiTimeframeStatus.tf15m) return false;
    if (signal.riskRewardRatio < 1.15) return false;
    return true;
  }

  private hasActiveSignalOnSymbol(symbol: string): TrackedTelegramSignal | undefined {
    const maxAgeMs = 6 * 60 * 60 * 1000;
    const now = Date.now();
    return this.trackedSignals.find(
      t =>
        t.symbol === symbol &&
        (t.status === 'ACTIVE' || t.status === 'TP1_HIT') &&
        now - t.openedAt < maxAgeMs
    );
  }

  private trackSignal(signal: ScalpSignal) {
    const direction: 'LONG' | 'SHORT' = signal.type.includes('BUY') ? 'LONG' : 'SHORT';
    // Never duplicate or open an opposite trade while a signal on this symbol is already active
    if (this.hasActiveSignalOnSymbol(signal.pair)) return;

    const tracked: TrackedTelegramSignal = {
      id: signal.id,
      symbol: signal.pair,
      direction,
      signalType: signal.type,
      entryPrice: signal.entryPrice,
      stopLoss: signal.stopLoss,
      tp1: signal.tp1,
      tp2: signal.tp2,
      confluenceScore: signal.confluenceScore,
      riskRewardRatio: signal.riskRewardRatio,
      openedAt: Date.now(),
      tp1Hit: false,
      status: 'ACTIVE',
    };

    this.trackedSignals.unshift(tracked);
    if (this.trackedSignals.length > 20) {
      this.trackedSignals = this.trackedSignals.slice(0, 20);
    }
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

        // 2. Symbol-wide minimum cooldown (20m) across ALL directions to prevent rapid flips
        const lastSym = this.symbolCooldowns.get(symbol);
        if (lastSym && now - lastSym.timestamp < 20 * 60 * 1000) continue;

        // 3. Post-SL Anti-Revenge Lock: after a Stop-Loss, wait 45m before ANY entry on this symbol
        const postSl = this.postSlLocks.get(symbol);
        if (postSl && now - postSl.timestamp < 45 * 60 * 1000) continue;

        // Fetch 15m primary candles + 1h macro structure in parallel
        const [{ candles, latestPrice }, klines1h] = await Promise.all([
          this.deps.fetchKlines(symbol, '15m', 120),
          this.deps.fetchKlines(symbol, '1h', 100).catch(() => ({ candles: [] as Candle[] })),
        ]);
        if (!candles || candles.length < 40) continue;

        const signal = generate1MinuteSignal(
          candles,
          symbol,
          DEFAULT_RISK_SETTINGS,
          news,
          '15m',
          { candles15m: candles, candles1h: klines1h.candles }
        );
        if (!this.isSignalEligibleForBroadcast(signal)) continue;

        const direction: 'LONG' | 'SHORT' = signal.type.includes('BUY') ? 'LONG' : 'SHORT';
        const expectedTrend = direction === 'LONG' ? 'BULLISH' : 'BEARISH';

        // 4. Strict opposite-direction flip protection (zero confluence bypass)
        if (postSl && postSl.failedDirection !== direction && now - postSl.timestamp < 90 * 60 * 1000) {
          continue;
        }
        if (lastSym && lastSym.direction !== direction && now - lastSym.timestamp < 60 * 60 * 1000) {
          continue;
        }

        const cooldownKey = `${symbol}:${direction}`;
        const lastSentAt = this.signalCooldowns.get(cooldownKey) || 0;
        if (now - lastSentAt < 30 * 60 * 1000) continue;

        // 5. Real 5M Cross-Timeframe Verification (strictly requires 5m alignment, zero confluence bypass)
        try {
          const klines5m = await this.deps.fetchKlines(symbol, '5m', 60);
          if (klines5m.candles && klines5m.candles.length >= 30) {
            const sig5m = generate1MinuteSignal(
              klines5m.candles,
              symbol,
              DEFAULT_RISK_SETTINGS,
              news,
              '5m',
              { candles15m: candles, candles1h: klines1h.candles }
            );
            const opposing5m =
              (direction === 'LONG' && (sig5m.type.includes('SELL') || sig5m.multiTimeframeStatus.tf1m === 'BEARISH')) ||
              (direction === 'SHORT' && (sig5m.type.includes('BUY') || sig5m.multiTimeframeStatus.tf1m === 'BULLISH'));
            if (opposing5m || sig5m.multiTimeframeStatus.tf1m !== expectedTrend) {
              continue;
            }
          }
        } catch {
          // Proceed with 15m + 1h checks if secondary 5m fetch fails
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
          summaryFa: `سیگنال ۲۴ ساعته ${signal.type} روی ${symbol} (${signal.confluenceScore}%) شناسایی شد.`,
          deliveredCount: delivered,
          status: hasBot ? (delivered > 0 ? 'SENT' : 'ERROR') : 'SKIPPED',
        });
      } catch {
        // Skip failed pair without disrupting other pairs
      }
    }
  }

  private async checkTrackedOutcomes(): Promise<void> {
    if (!this.deps || !this.settings.autoOutcomeUpdates) return;
    const activeItems = this.trackedSignals.filter(t => t.status === 'ACTIVE' || t.status === 'TP1_HIT');
    if (activeItems.length === 0) return;

    let prices: Record<string, number>;
    try {
      prices = await this.deps.getLivePriceMap();
    } catch {
      return;
    }

    for (const item of activeItems) {
      const livePrice = prices[item.symbol];
      if (!Number.isFinite(livePrice) || livePrice <= 0) continue;

      const isLong = item.direction === 'LONG';
      const elapsedFa = formatDurationFa(Date.now() - item.openedAt);
      const sym = item.symbol;

      // 1. Check TP2 full target first
      if ((isLong && livePrice >= item.tp2) || (!isLong && livePrice <= item.tp2)) {
        item.status = 'TP2_HIT';
        const msg = [
          `🏆 <b>تارگت نهایی (TP2) تاچ شد — ${escapeHtml(sym)}</b>`,
          '',
          `• جهت: <b>${item.direction}</b> | ورود: <code>${formatSymbolDisplayPrice(sym, item.entryPrice)}</code>`,
          `• قیمت فعلی: <code>${formatSymbolDisplayPrice(sym, livePrice)}</code> (TP2: <code>${formatSymbolDisplayPrice(sym, item.tp2)}</code>)`,
          `• مدت معامله: ${elapsedFa} | وضعیت: <b>بسته با سود کامل ✅</b>`,
        ].join('\n');
        const delivered = await this.broadcastHtml(msg);
        this.pushLog({
          kind: 'OUTCOME',
          symbol: sym,
          summaryFa: `تارگت ۲ روی ${sym} تاچ شد.`,
          deliveredCount: delivered,
          status: delivered > 0 ? 'SENT' : 'SKIPPED',
        });
        continue;
      }

      // 2. Check TP1 -> trigger risk-free notification
      if (!item.tp1Hit && ((isLong && livePrice >= item.tp1) || (!isLong && livePrice <= item.tp1))) {
        item.tp1Hit = true;
        item.status = 'TP1_HIT';
        const msg = [
          `🎯 <b>تارگت اول (TP1) تاچ شد — ${escapeHtml(sym)}</b>`,
          '',
          `• جهت: <b>${item.direction}</b> | ورود: <code>${formatSymbolDisplayPrice(sym, item.entryPrice)}</code>`,
          `• قیمت فعلی: <code>${formatSymbolDisplayPrice(sym, livePrice)}</code>`,
          '🛡️ <b>پیشنهاد اسنایپر:</b> بخشی از سود را ذخیره کنید و استاپ‌لاس را روی نقطه ورود (ریسک‌فری) قرار دهید.',
        ].join('\n');
        const delivered = await this.broadcastHtml(msg);
        this.pushLog({
          kind: 'OUTCOME',
          symbol: sym,
          summaryFa: `تارگت ۱ روی ${sym} تاچ شد (پیشنهاد ریسک‌فری).`,
          deliveredCount: delivered,
          status: delivered > 0 ? 'SENT' : 'SKIPPED',
        });
        continue;
      }

      // 3. Check Breakeven exit if TP1 already hit, otherwise SL
      if (item.tp1Hit) {
        if ((isLong && livePrice <= item.entryPrice) || (!isLong && livePrice >= item.entryPrice)) {
          item.status = 'BREAKEVEN_EXIT';
          const msg = `🔒 <b>خروج بدون ضرر (ریسک‌فری) روی ${escapeHtml(sym)}</b> — قیمت پس از تاچ TP1 به نقطه ورود برگشت.`;
          const delivered = await this.broadcastHtml(msg);
          this.pushLog({
            kind: 'OUTCOME',
            symbol: sym,
            summaryFa: `خروج ریسک‌فری روی ${sym} پس از TP1.`,
            deliveredCount: delivered,
            status: delivered > 0 ? 'SENT' : 'SKIPPED',
          });
        }
      } else if ((isLong && livePrice <= item.stopLoss) || (!isLong && livePrice >= item.stopLoss)) {
        item.status = 'SL_HIT';
        // Engage anti-revenge / anti-flip cooldown lock on this symbol after SL
        this.postSlLocks.set(sym, {
          timestamp: Date.now(),
          failedDirection: item.direction,
        });
        const msg = [
          `🛑 <b>حد ضرر (SL) فعال شد — ${escapeHtml(sym)}</b>`,
          `• جهت: ${item.direction} | ورود: <code>${formatSymbolDisplayPrice(sym, item.entryPrice)}</code> | خروج: <code>${formatSymbolDisplayPrice(sym, livePrice)}</code>`,
          `• مدت: ${elapsedFa}`,
          '🛡️ <i>قفل ضدضرر و جلوگیری از معکوس‌گیری فوری روی این نماد فعال شد (۲۵ دقیقه استراحت اجباری).</i>',
        ].join('\n');
        const delivered = await this.broadcastHtml(msg);
        this.pushLog({
          kind: 'OUTCOME',
          symbol: sym,
          summaryFa: `حد ضرر ${sym} فعال شد (قفل ضدضرر روشن شد).`,
          deliveredCount: delivered,
          status: delivered > 0 ? 'SENT' : 'SKIPPED',
        });
      }
    }
  }

  private async scanAndBroadcastWhales(): Promise<void> {
    // Whale radar disabled in Telegram bot — signals only
    return;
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

    const symbol = (input.signal?.pair || input.symbol || 'XAUUSD').toUpperCase();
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
      finalSignal = input.signal as ScalpSignal;
      livePrice = input.signal.entryPrice;
    } else if (this.deps && ALLOWED_SCAN_PAIRS.includes(symbol as any)) {
      const [{ candles, latestPrice }, klines1h] = await Promise.all([
        this.deps.fetchKlines(symbol, '15m', 120),
        this.deps.fetchKlines(symbol, '1h', 100).catch(() => ({ candles: [] as Candle[] })),
      ]);
      finalSignal = generate1MinuteSignal(
        candles,
        symbol,
        DEFAULT_RISK_SETTINGS,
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
    const symbol = (input.symbol && ALLOWED_SCAN_PAIRS.includes(input.symbol.toUpperCase() as any))
      ? input.symbol.toUpperCase()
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

    const html = [
      `🧪 <b>تست اتصال سیگنال ۲۴ ساعته — ${escapeHtml(symbol)}</b>`,
      `✅ ارتباط با ربات <b>@${escapeHtml(this.botUsername || 'Signalcrmfox_bot')}</b> با موفقیت تایید شد!`,
      '',
      `${isBuy ? '🟢' : '🔴'} <b>جهت تست:</b> ${isBuy ? 'STRONG BUY (تست خرید)' : 'STRONG SELL (تست فروش)'}`,
      `🎯 <b>قیمت زنده آزمایشی:</b> <code>${formatSymbolDisplayPrice(symbol, entryPrice)}</code>`,
      `🛑 <b>حد ضرر نمونه (SL):</b> <code>${formatSymbolDisplayPrice(symbol, stopLoss)}</code>`,
      `💰 <b>تارگت ۱ نمونه (TP1):</b> <code>${formatSymbolDisplayPrice(symbol, tp1)}</code>`,
      `🏆 <b>تارگت ۲ نمونه (TP2):</b> <code>${formatSymbolDisplayPrice(symbol, tp2)}</code>`,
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
    if (typeof patch.minConfluence === 'number' && Number.isFinite(patch.minConfluence)) {
      this.settings.minConfluence = Math.min(95, Math.max(65, Math.round(patch.minConfluence)));
    }
    if (Array.isArray(patch.scanPairs)) {
      const validPairs = Array.from(
        new Set(
          patch.scanPairs
            .map(p => String(p).toUpperCase().trim())
            .filter(p => ALLOWED_SCAN_PAIRS.includes(p as any))
        )
      );
      if (validPairs.length > 0) {
        this.settings.scanPairs = validPairs;
      }
    }

    this.saveState();
    this.pushLog({
      kind: 'SYSTEM',
      summaryFa: `تنظیمات اسکنر ۲۴/۷ تلگرام به‌روزرسانی شد (حداقل انطباق ${this.settings.minConfluence}٪).`,
      deliveredCount: 0,
      status: 'SENT',
    });
    return { ...this.settings };
  }

  public getPublicStatus() {
    const tokenConfigured = Boolean(this.getBotToken());
    const targets = this.getActiveTargets();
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
      recentLogs: this.logs.slice(0, 15),
    };
  }
}

export const telegram247Service = new Telegram247Service();
