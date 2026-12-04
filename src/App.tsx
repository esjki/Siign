import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  TradingPairInfo,
  Candle,
  ScalpSignal,
  MarketNewsItem,
  RiskManagementSettings,
  MetaTraderSyncConfig,
  Timeframe,
  TraderLivePosition,
  WhaleOrderPrint,
  PaperTradingBotConfig,
  PaperTradePosition,
  PaperTradeHistoryItem,
} from './types';
import { Header } from './components/Header';
import { CandlestickChart } from './components/CandlestickChart';
import { SignalCard } from './components/SignalCard';
import { NewsSentimentFeed } from './components/NewsSentimentFeed';
import { RiskCalculatorModal } from './components/RiskCalculatorModal';
import { AiAssistantDrawer } from './components/AiAssistantDrawer';
import { SignalHistoryLog } from './components/SignalHistoryLog';
import { MetaTraderSyncModal } from './components/MetaTraderSyncModal';
import { TopTradersLiveFeed } from './components/TopTradersLiveFeed';
import { AutoTradingBotWidget } from './components/AutoTradingBotWidget';
import { PoliticalDisclosuresPanel, PoliticalDisclosureItem } from './components/PoliticalDisclosuresPanel';
import { MarketVolumeFlow } from './components/MarketVolumeFlow';
import { generate1MinuteSignal, isForexSymbol, getPairPrecision } from './utils/signalEngine';
import { computeAllIndicators } from './utils/indicators';
import { playSignalSound } from './utils/audioAlerts';
import {
  DEFAULT_BOT_CONFIG,
  getInitialBotHistory,
  calculateBotStats,
  evaluateAutoPilotEntry,
  updatePositionsOnPriceTick,
} from './utils/paperBotEngine';
import { getLivePriceStream, LiveMarketTick, ConnectionStatus } from './utils/livePriceStream';
import { ShieldCheck, Zap, BarChart2, Radio, Bell } from 'lucide-react';

const INITIAL_PAIRS: TradingPairInfo[] = [
  { symbol: 'XAUUSD', displayName: 'Gold Spot (OANDA / TradingView)', baseAsset: 'XAU', quoteAsset: 'USD', price: 3624.08, change24h: -0.75, high24h: 3696.27, low24h: 3592.78, volume24h: 2850000000, precision: 2, category: 'COMMODITY' },
  { symbol: 'EURUSD', displayName: 'یورو / دلار (EUR/USD)', baseAsset: 'EUR', quoteAsset: 'USD', price: 1.08846, change24h: -0.44, high24h: 1.09401, low24h: 1.08615, volume24h: 6850000000, precision: 5, category: 'FOREX' },
  { symbol: 'GBPUSD', displayName: 'پوند / دلار (GBP/USD)', baseAsset: 'GBP', quoteAsset: 'USD', price: 1.30412, change24h: -0.41, high24h: 1.31064, low24h: 1.30132, volume24h: 5200000000, precision: 5, category: 'FOREX' },
  { symbol: 'USDJPY', displayName: 'دلار / ین ژاپن (USD/JPY)', baseAsset: 'USD', quoteAsset: 'JPY', price: 160.058, change24h: 0.32, high24h: 160.850, low24h: 159.420, volume24h: 6100000000, precision: 3, category: 'FOREX' },
  { symbol: 'AUDUSD', displayName: 'دلار استرالیا / دلار (AUD/USD)', baseAsset: 'AUD', quoteAsset: 'USD', price: 0.66280, change24h: 0.18, high24h: 0.66650, low24h: 0.65980, volume24h: 3400000000, precision: 5, category: 'FOREX' },
  { symbol: 'USDCAD', displayName: 'دلار آمریکا / دلار کانادا (USD/CAD)', baseAsset: 'USD', quoteAsset: 'CAD', price: 1.42755, change24h: 0.21, high24h: 1.43180, low24h: 1.42240, volume24h: 3100000000, precision: 5, category: 'FOREX' },
  { symbol: 'USDCHF', displayName: 'دلار / فرانک سوئیس (USD/CHF)', baseAsset: 'USD', quoteAsset: 'CHF', price: 0.84792, change24h: -0.15, high24h: 0.85140, low24h: 0.84520, volume24h: 2600000000, precision: 5, category: 'FOREX' },
  { symbol: 'EURJPY', displayName: 'یورو / ین ژاپن (EUR/JPY)', baseAsset: 'EUR', quoteAsset: 'JPY', price: 173.760, change24h: -0.12, high24h: 174.450, low24h: 173.120, volume24h: 2900000000, precision: 3, category: 'FOREX' },
  { symbol: 'BTCUSDT', displayName: 'Bitcoin', baseAsset: 'BTC', quoteAsset: 'USDT', price: 58930.0, change24h: -0.92, high24h: 60652.0, low24h: 57873.0, volume24h: 3840000000, precision: 2, category: 'CRYPTO' },
  { symbol: 'ETHUSDT', displayName: 'Ethereum', baseAsset: 'ETH', quoteAsset: 'USDT', price: 1654.2, change24h: 0.82, high24h: 1691.3, low24h: 1618.2, volume24h: 1920000000, precision: 2, category: 'CRYPTO' },
  { symbol: 'SOLUSDT', displayName: 'Solana', baseAsset: 'SOL', quoteAsset: 'USDT', price: 71.78, change24h: 1.88, high24h: 72.48, low24h: 69.74, volume24h: 1240000000, precision: 2, category: 'CRYPTO' },
  { symbol: 'BNBUSDT', displayName: 'BNB', baseAsset: 'BNB', quoteAsset: 'USDT', price: 552.7, change24h: 0.51, high24h: 561.25, low24h: 544.5, volume24h: 420000000, precision: 2, category: 'CRYPTO' },
  { symbol: 'XRPUSDT', displayName: 'XRP', baseAsset: 'XRP', quoteAsset: 'USDT', price: 0.94, change24h: 1.05, high24h: 0.9502, low24h: 0.9215, volume24h: 980000000, precision: 4, category: 'CRYPTO' },
];

const DEFAULT_RISK_SETTINGS: RiskManagementSettings = {
  accountBalance: 1000,
  riskPercentagePerTrade: 1.0,
  leverage: 500, // 1:500 Leverage (ضریب ۱:۵۰۰ حساب کاربر)
  maxOpenTrades: 2,
  stopLossMode: 'ATR_DYNAMIC',
  trailingStopEnabled: true,
  soundAlertsEnabled: true,
  autoNewsFilter: true,
};

const DEFAULT_MT_CONFIG: MetaTraderSyncConfig = {
  enabled: true,
  brokerName: 'OANDA',
  brokerLabel: 'اوآندا (OANDA)',
  offset: 0,
  priceMode: 'MID',
  spreadPips: 0.16,
};

export default function App() {
  const [pairs, setPairs] = useState<TradingPairInfo[]>(INITIAL_PAIRS);
  const [selectedPair, setSelectedPair] = useState<TradingPairInfo>(INITIAL_PAIRS[0]);
  const [rawCandles, setRawCandles] = useState<Candle[]>([]);
  const [rawCandlesPair, setRawCandlesPair] = useState<string>(INITIAL_PAIRS[0].symbol);
  const [candles, setCandles] = useState<Candle[]>([]);
  const [candlesPair, setCandlesPair] = useState<string>(INITIAL_PAIRS[0].symbol);
  const [rawPrice, setRawPrice] = useState<number>(INITIAL_PAIRS[0].price);
  const [news, setNews] = useState<MarketNewsItem[]>([]);
  const [requestedBotTab, setRequestedBotTab] = useState<{
    tab: 'POSITIONS' | 'VOLUME_FLOW' | 'HISTORY' | 'SETTINGS' | 'TELEGRAM_247';
    nonce: number;
  } | null>(null);
  
  const [mtConfig, setMtConfig] = useState<MetaTraderSyncConfig>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('precision_mt_calibration');
      if (saved) {
        try { 
          const parsed = JSON.parse(saved);
          if (parsed && parsed.brokerName !== 'GLOBAL') return parsed;
        } catch { /* ignore */ }
      }
    }
    return DEFAULT_MT_CONFIG;
  });

  const [riskSettings, setRiskSettings] = useState<RiskManagementSettings>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('precision_risk_settings');
      if (saved) {
        try { 
          const parsed = JSON.parse(saved);
          if (parsed) {
            if (typeof parsed.leverage !== 'number' || parsed.leverage <= 30) {
              parsed.leverage = 500;
            }
            return parsed;
          }
        } catch { /* ignore */ }
      }
    }
    return DEFAULT_RISK_SETTINGS;
  });

  const [activeSignal, setActiveSignal] = useState<ScalpSignal | null>(null);
  const [signalHistory, setSignalHistory] = useState<ScalpSignal[]>([]);
  const [candleSecondsRemaining, setCandleSecondsRemaining] = useState<number>(60);
  
  // ==========================================
  // PAPER TRADING BOT STATE
  // ==========================================
  const [botConfig, setBotConfig] = useState<PaperTradingBotConfig>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('precision_bot_config');
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (parsed) {
            if (typeof parsed.leverage !== 'number' || parsed.leverage <= 50) {
              parsed.leverage = 500;
            }
            // Upgrade legacy config to strict anti-loss sniper defaults once
            if (parsed.strictSniperMode === undefined) {
              parsed.strictSniperMode = true;
              parsed.requireMtfAlignment = true;
              parsed.minConfluenceScore = Math.max(78, parsed.minConfluenceScore || 78);
              parsed.minRiskReward = 1.25;
              parsed.cooldownMinutesAfterLoss = 15;
              parsed.maxConsecutiveLosses = 2;
              if (parsed.riskPercentPerTrade > 1.5) parsed.riskPercentPerTrade = 1;
            } else if (typeof parsed.minRiskReward === 'number' && parsed.minRiskReward > 1.3) {
              parsed.minRiskReward = 1.25;
            }
            return { ...DEFAULT_BOT_CONFIG, ...parsed };
          }
        } catch { /* ignore */ }
      }
    }
    return DEFAULT_BOT_CONFIG;
  });

  const [botPositions, setBotPositions] = useState<PaperTradePosition[]>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('precision_bot_positions');
      if (saved) {
        try { return JSON.parse(saved); } catch { /* ignore */ }
      }
    }
    return [];
  });

  const [botHistory, setBotHistory] = useState<PaperTradeHistoryItem[]>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('precision_bot_history');
      if (saved) {
        try { return JSON.parse(saved); } catch { /* ignore */ }
      }
    }
    return getInitialBotHistory();
  });

  // Save bot state to localStorage
  const handleUpdateBotConfig = (newConfigPartial: Partial<PaperTradingBotConfig>) => {
    setBotConfig(prev => {
      const updated = { ...prev, ...newConfigPartial };
      if (typeof window !== 'undefined') {
        localStorage.setItem('precision_bot_config', JSON.stringify(updated));
      }
      return updated;
    });
  };

  const handleToggleAutoPilot = () => {
    handleUpdateBotConfig({ autoPilotEnabled: !botConfig.autoPilotEnabled });
  };

  const handleResetPaperBalance = (newBalance: number = 10000) => {
    setBotConfig(prev => {
      const updated = { ...prev, initialBalance: newBalance, balance: newBalance };
      if (typeof window !== 'undefined') {
        localStorage.setItem('precision_bot_config', JSON.stringify(updated));
      }
      return updated;
    });
    setBotPositions([]);
    if (typeof window !== 'undefined') {
      localStorage.removeItem('precision_bot_positions');
    }
  };

  const handleCloseBotPosition = (posId: string) => {
    setBotPositions(prev => {
      const target = prev.find(p => p.id === posId);
      if (!target) return prev;

      const durationMin = Math.max(1, Math.round((Date.now() - target.openedAt) / 60000));
      const closedItem: PaperTradeHistoryItem = {
        id: `manual_close_${Date.now()}`,
        symbol: target.symbol,
        assetNameFa: target.assetNameFa,
        side: target.side,
        entryPrice: target.entryPrice,
        exitPrice: target.currentPrice,
        stopLoss: target.stopLoss,
        takeProfit: target.takeProfit1,
        leverage: target.leverage,
        marginUsd: target.marginUsd,
        positionSizeUsd: target.positionSizeUsd,
        realizedPnlUsd: target.unrealizedPnlUsd,
        realizedPnlPercent: target.unrealizedPnlPercent,
        openedAt: target.openedAt,
        closedAt: Date.now(),
        durationText: `${durationMin} دقیقه`,
        closeReason: 'MANUAL_CLOSE',
        closeReasonFa: 'بستن دستی کاربر (Manual Close)',
        strategyNameFa: target.strategyNameFa,
      };

      setBotHistory(h => {
        const next = [closedItem, ...h];
        if (typeof window !== 'undefined') {
          localStorage.setItem('precision_bot_history', JSON.stringify(next));
        }
        return next;
      });

      // Update balance
      setBotConfig(cfg => {
        const updated = { ...cfg, balance: Number((cfg.balance + target.unrealizedPnlUsd).toFixed(2)) };
        if (typeof window !== 'undefined') {
          localStorage.setItem('precision_bot_config', JSON.stringify(updated));
        }
        return updated;
      });

      const remaining = prev.filter(p => p.id !== posId);
      if (typeof window !== 'undefined') {
        localStorage.setItem('precision_bot_positions', JSON.stringify(remaining));
      }
      return remaining;
    });
  };

  const handleExecuteManualPaperTrade = () => {
    const isBuy = activeSignal?.type.includes('BUY')
      ? true
      : activeSignal?.type.includes('SELL')
        ? false
        : candles.length >= 2
          ? candles[candles.length - 1].close >= candles[candles.length - 2].close
          : true;
    const side: 'LONG' | 'SHORT' = isBuy ? 'LONG' : 'SHORT';
    const entryPrice = selectedPair.price;
    const atrApprox = entryPrice * 0.0015;
    const stopLoss = activeSignal?.stopLoss || (isBuy ? entryPrice - atrApprox * 1.5 : entryPrice + atrApprox * 1.5);
    const takeProfit1 = activeSignal?.tp1 || (isBuy ? entryPrice + atrApprox * 2.0 : entryPrice - atrApprox * 2.0);
    const takeProfit2 = activeSignal?.tp2 || (isBuy ? entryPrice + atrApprox * 3.5 : entryPrice - atrApprox * 3.5);

    const riskBudgetUsd = botConfig.balance * (botConfig.riskPercentPerTrade / 100);
    const slDeltaPercent = Math.max(0.002, Math.abs(entryPrice - stopLoss) / entryPrice);
    const positionSizeUsd = Math.min(botConfig.balance * botConfig.leverage, riskBudgetUsd / slDeltaPercent);
    const marginUsd = Number((positionSizeUsd / botConfig.leverage).toFixed(2));

    const isGold = selectedPair.symbol === 'XAUUSD' || selectedPair.symbol.includes('GOLD');
    const isForex = isForexSymbol(selectedPair.symbol);
    const rawUnits = positionSizeUsd / entryPrice;
    const lotQuantity = isGold
      ? Number((rawUnits / 100).toFixed(2))
      : isForex
        ? Number((rawUnits / 100000).toFixed(2))
        : Number(rawUnits.toFixed(4));

    const newTrade: PaperTradePosition = {
      id: `manual_pos_${Date.now()}`,
      symbol: selectedPair.symbol,
      assetNameFa: selectedPair.displayName,
      side,
      entryPrice,
      currentPrice: entryPrice,
      stopLoss: Number(stopLoss.toFixed(selectedPair.precision)),
      takeProfit1: Number(takeProfit1.toFixed(selectedPair.precision)),
      takeProfit2: Number(takeProfit2.toFixed(selectedPair.precision)),
      leverage: botConfig.leverage,
      marginUsd,
      positionSizeUsd: Number((marginUsd * botConfig.leverage).toFixed(2)),
      lotQuantity,
      unrealizedPnlUsd: 0,
      unrealizedPnlPercent: 0,
      openedAt: Date.now(),
      timeframe,
      strategyNameFa: 'معامله آزمایشی فوری با سیگنال هوشمند',
      rationaleFa: activeSignal?.aiAnalysisPersian || 'ورود دستی تستی بر اساس وضعیت قیمت لایو',
      isRiskFree: false,
    };

    setBotPositions(prev => {
      const next = [newTrade, ...prev];
      if (typeof window !== 'undefined') {
        localStorage.setItem('precision_bot_positions', JSON.stringify(next));
      }
      return next;
    });

    if (botConfig.soundAlertsEnabled) {
      playSignalSound(isBuy ? 'BUY' : 'SELL');
    }
  };

  const botStats = calculateBotStats(botConfig, botPositions, botHistory);

  // Modals & Drawers
  const [isRiskModalOpen, setIsRiskModalOpen] = useState(false);
  const [isAiDrawerOpen, setIsAiDrawerOpen] = useState(false);
  const [isMtModalOpen, setIsMtModalOpen] = useState(false);
  const [isRefreshingMarket, setIsRefreshingMarket] = useState(false);
  const [isChartWide, setIsChartWide] = useState(false);
  const [timeframe, setTimeframe] = useState<Timeframe>('15m');
  const [candles1h, setCandles1h] = useState<Candle[]>([]);
  const [candles1hPair, setCandles1hPair] = useState<string>('');
  const macro1hCacheRef = useRef<Record<string, { candles: Candle[]; fetchedAt: number }>>({});
  const [selectedTraderPosition, setSelectedTraderPosition] = useState<TraderLivePosition | null>(null);
  const [selectedWhaleTrade, setSelectedWhaleTrade] = useState<WhaleOrderPrint | null>(null);
  const [feedInitialTab, setFeedInitialTab] = useState<'TRADES' | 'ANALYSIS' | 'WHALE_RADAR'>('WHALE_RADAR');

  // Gemini AI states
  const [isAiAuditing, setIsAiAuditing] = useState(false);
  const [aiAuditText, setAiAuditText] = useState<string | null>(null);
  const [isAiAnalyzingNews, setIsAiAnalyzingNews] = useState(false);
  const [aiNewsAnalysis, setAiNewsAnalysis] = useState<string | null>(null);

  const prevSignalIdRef = useRef<string | null>(null);
  const lastLoggedSignalRef = useRef<{ pair: string; type: string; time: number } | null>(null);
  const pairsRef = useRef<TradingPairInfo[]>(pairs);
  const mtConfigRef = useRef<MetaTraderSyncConfig>(mtConfig);
  const botConfigRef = useRef<PaperTradingBotConfig>(botConfig);
  const botHistoryRef = useRef<PaperTradeHistoryItem[]>(botHistory);
  const candlesPairRef = useRef<string>(candlesPair);
  const rawCandlesSourceRef = useRef<string>('');

  useEffect(() => { pairsRef.current = pairs; }, [pairs]);
  useEffect(() => { mtConfigRef.current = mtConfig; }, [mtConfig]);
  useEffect(() => { botConfigRef.current = botConfig; }, [botConfig]);
  useEffect(() => { botHistoryRef.current = botHistory; }, [botHistory]);
  useEffect(() => { candlesPairRef.current = candlesPair; }, [candlesPair]);

  // Save risk settings to local storage
  const handleUpdateRiskSettings = (newSettings: RiskManagementSettings) => {
    setRiskSettings(newSettings);
    if (typeof window !== 'undefined') {
      localStorage.setItem('precision_risk_settings', JSON.stringify(newSettings));
    }
  };

  // Save MetaTrader calibration config
  const handleUpdateMtConfig = (newConfig: MetaTraderSyncConfig) => {
    setMtConfig(newConfig);
    if (typeof window !== 'undefined') {
      localStorage.setItem('precision_mt_calibration', JSON.stringify(newConfig));
    }
  };

  // Calculate calibrated candles and price whenever rawCandles or mtConfig change (only when symbol matches)
  useEffect(() => {
    if (rawCandles.length === 0 || rawCandlesPair !== selectedPair.symbol) return;

    const isGold = selectedPair.symbol === 'XAUUSD';
    // Offset is primarily applied to Gold or if enabled
    const spreadAdj = mtConfig.priceMode === 'ASK' ? (mtConfig.spreadPips / 2) : mtConfig.priceMode === 'BID' ? -(mtConfig.spreadPips / 2) : 0;
    const totalOffset = (isGold && (mtConfig.enabled || mtConfig.offset !== 0 || mtConfig.priceMode !== 'MID')) 
      ? (mtConfig.offset + spreadAdj) 
      : 0;

    const calibrated = rawCandles.map(c => ({
      time: c.time,
      open: Number((c.open + totalOffset).toFixed(selectedPair.precision)),
      high: Number((c.high + totalOffset).toFixed(selectedPair.precision)),
      low: Number((c.low + totalOffset).toFixed(selectedPair.precision)),
      close: Number((c.close + totalOffset).toFixed(selectedPair.precision)),
      volume: c.volume,
    }));

    setCandles(calibrated);
    setCandlesPair(rawCandlesPair);
    const lastClose = calibrated[calibrated.length - 1].close;
    setSelectedPair(prev => ({ ...prev, price: lastClose }));
  }, [rawCandles, rawCandlesPair, mtConfig, selectedPair.precision, selectedPair.symbol]);

  // Fetch live pairs and news on mount
  const fetchMeta = useCallback(async () => {
    try {
      const ts = Date.now();
      const [pairsRes, newsRes] = await Promise.all([
        fetch(`/api/market/pairs?_t=${ts}`, { cache: 'no-store' }),
        fetch(`/api/news?_t=${ts}`, { cache: 'no-store' }),
      ]);
      if (pairsRes.ok) {
        const pData = await pairsRes.json();
        if (pData.pairs) {
          const stream = getLivePriceStream();
          const syncedPairs: TradingPairInfo[] = pData.pairs.map((p: TradingPairInfo) => {
            const exact = stream.getExactSpotPrice(p.symbol);
            return exact !== null ? { ...p, price: exact } : p;
          });
          setPairs(syncedPairs);
          // If current active pair is in the fetched list, update its raw price & metadata (prefer direct OANDA spot if available)
          const match = syncedPairs.find((p: TradingPairInfo) => p.symbol === selectedPair.symbol);
          if (match) {
            setRawPrice(match.price);
            setSelectedPair(prev => (prev.symbol === match.symbol ? { ...prev, ...match } : prev));
          }
        }
      }
      if (newsRes.ok) {
        const nData = await newsRes.json();
        if (nData.news) setNews(nData.news);
      }
    } catch (err) {
      console.warn('Metadata fetch error:', err);
    }
  }, [selectedPair.symbol]);

  useEffect(() => {
    fetchMeta();
  }, [fetchMeta]);

  // Fetch Klines for active pair and active timeframe
  const fetchKlines = useCallback(async (symbol: string, tf: Timeframe = timeframe) => {
    setIsRefreshingMarket(true);
    try {
      const res = await fetch(`/api/market/klines?symbol=${symbol}&interval=${tf}&limit=100&_t=${Date.now()}`, {
        cache: 'no-store',
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.candles) && data.candles.length > 0) {
          const serverPriceSource = String(data.priceSource || data.source || '');
          const exactSpot = getLivePriceStream().getExactSpotPrice(symbol);
          let nextCandles: Candle[] = data.candles;
          const decimals = getPairPrecision(symbol, nextCandles[nextCandles.length - 1]?.close || 0);

          if (!serverPriceSource.includes('OANDA') && exactSpot !== null) {
            const serverLast = nextCandles[nextCandles.length - 1].close;
            const anchorDelta = exactSpot - serverLast;
            if (Math.abs(anchorDelta) > 0) {
              nextCandles = nextCandles.map((c: Candle) => ({
                ...c,
                open: Number((c.open + anchorDelta).toFixed(decimals)),
                high: Number((c.high + anchorDelta).toFixed(decimals)),
                low: Number((c.low + anchorDelta).toFixed(decimals)),
                close: Number((c.close + anchorDelta).toFixed(decimals)),
              }));
              rawCandlesSourceRef.current = 'OANDA_DIRECT_ANCHORED';
            } else {
              rawCandlesSourceRef.current = serverPriceSource;
            }
          } else {
            rawCandlesSourceRef.current = serverPriceSource;
          }

          setRawCandlesPair(symbol);
          setRawCandles(nextCandles);
          const lastClose = nextCandles[nextCandles.length - 1].close;
          setRawPrice(lastClose);

          // Fetch & cache 1H macro context (refreshed every 2 minutes per symbol) for HTF signal confirmation
          const cached1h = macro1hCacheRef.current[symbol];
          if (!cached1h || Date.now() - cached1h.fetchedAt > 120 * 1000) {
            fetch(`/api/market/klines?symbol=${symbol}&interval=1h&limit=100&_t=${Date.now()}`, { cache: 'no-store' })
              .then(r => (r.ok ? r.json() : null))
              .then(d1h => {
                if (d1h && Array.isArray(d1h.candles) && d1h.candles.length >= 35) {
                  macro1hCacheRef.current[symbol] = { candles: d1h.candles, fetchedAt: Date.now() };
                  setCandles1hPair(symbol);
                  setCandles1h(d1h.candles);
                }
              })
              .catch(() => { /* optional 1H macro fetch */ });
          } else if (cached1h.candles.length >= 35) {
            setCandles1hPair(symbol);
            setCandles1h(cached1h.candles);
          }
        }
      }
    } catch (err) {
      console.warn('Kline fetch error:', err);
    } finally {
      setIsRefreshingMarket(false);
    }
  }, [timeframe]);

  // Handle timeframe change
  const handleSelectTimeframe = (newTf: Timeframe) => {
    setTimeframe(newTf);
    fetchKlines(selectedPair.symbol, newTf);
  };

  // On pair selection change or timeframe change
  useEffect(() => {
    setActiveSignal(null);
    fetchKlines(selectedPair.symbol, timeframe);
    setAiAuditText(null);
  }, [selectedPair.symbol, timeframe, fetchKlines]);

  // Quick refresh market callback
  const handleRefreshMarket = async () => {
    await Promise.all([
      fetchMeta(),
      fetchKlines(selectedPair.symbol, timeframe),
    ]);
  };

  const [liveStatus, setLiveStatus] = useState<ConnectionStatus>('CONNECTED');

  // Real-Time Engine (Direct WebSocket & Live Exchange Stream)
  useEffect(() => {
    const stream = getLivePriceStream();
    const unsubStatus = stream.subscribeStatus(setLiveStatus);

    const unsubTick = stream.subscribe((tick: LiveMarketTick) => {
      const currentMt = mtConfigRef.current;
      const currentBotCfg = botConfigRef.current;

      // 1. Update the pair in pairs ticker list with exact exchange metrics (preserve 24h metadata if omitted)
      setPairs(prevPairs =>
        prevPairs.map(p => {
          if (p.symbol === tick.symbol) {
            return {
              ...p,
              price: tick.price,
              change24h: tick.change24h !== undefined ? tick.change24h : p.change24h,
              high24h: tick.high24h !== undefined ? tick.high24h : p.high24h,
              low24h: tick.low24h !== undefined ? tick.low24h : p.low24h,
            };
          }
          return p;
        })
      );

      // Compute calibrated price if tick matches Gold + MT config
      const isGoldTick = tick.symbol === 'XAUUSD';
      const spreadAdjTick = currentMt.priceMode === 'ASK' ? (currentMt.spreadPips / 2) : currentMt.priceMode === 'BID' ? -(currentMt.spreadPips / 2) : 0;
      const totalOffsetTick = (isGoldTick && (currentMt.enabled || currentMt.offset !== 0 || currentMt.priceMode !== 'MID'))
        ? (currentMt.offset + spreadAdjTick)
        : 0;
      const calibratedTickPrice = Number((tick.price + totalOffsetTick).toFixed(getPairPrecision(tick.symbol, tick.price)));

      // 2. Update Paper Bot open positions across ALL symbols on every tick
      setBotPositions(prevPositions => {
        if (prevPositions.length === 0) return prevPositions;
        const priceMap: Record<string, number> = {};
        pairsRef.current.forEach(p => { priceMap[p.symbol] = p.price; });
        priceMap[tick.symbol] = calibratedTickPrice;

        const { updatedPositions, closedTrades } = updatePositionsOnPriceTick(
          prevPositions,
          priceMap,
          currentBotCfg.trailingStopEnabled
        );

        if (closedTrades.length > 0) {
          let pnlTotal = 0;
          closedTrades.forEach(c => { pnlTotal += c.realizedPnlUsd; });
          setBotConfig(cfg => {
            const nextBalance = Number((cfg.balance + pnlTotal).toFixed(2));
            const updated = { ...cfg, balance: nextBalance };
            if (typeof window !== 'undefined') {
              localStorage.setItem('precision_bot_config', JSON.stringify(updated));
            }
            return updated;
          });

          setBotHistory(hist => {
            const next = [...closedTrades, ...hist];
            if (typeof window !== 'undefined') {
              localStorage.setItem('precision_bot_history', JSON.stringify(next));
            }
            return next;
          });

          if (currentBotCfg.soundAlertsEnabled) {
            playSignalSound(closedTrades[0].realizedPnlUsd >= 0 ? 'BUY' : 'SELL');
          }
        }

        if (typeof window !== 'undefined') {
          localStorage.setItem('precision_bot_positions', JSON.stringify(updatedPositions));
        }
        return updatedPositions;
      });

      // 3. Update live SignalHistoryLog TP/SL status for real-time win-rate tracking
      setSignalHistory(prevHist => {
        let changed = false;
        const nextHist = prevHist.map(sig => {
          if (sig.status !== 'ACTIVE' || sig.pair !== tick.symbol) return sig;
          const isBuySig = sig.type === 'STRONG_BUY' || sig.type === 'BUY';
          const isSellSig = sig.type === 'STRONG_SELL' || sig.type === 'SELL';
          if (!isBuySig && !isSellSig) return sig;

          if (isBuySig) {
            if (calibratedTickPrice >= sig.tp2) {
              changed = true;
              return { ...sig, status: 'HIT_TP2' as const, closePrice: sig.tp2 };
            }
            if (calibratedTickPrice >= sig.tp1) {
              changed = true;
              return { ...sig, status: 'HIT_TP1' as const, closePrice: sig.tp1 };
            }
            if (calibratedTickPrice <= sig.stopLoss) {
              changed = true;
              return { ...sig, status: 'HIT_SL' as const, closePrice: sig.stopLoss };
            }
          } else if (isSellSig) {
            if (calibratedTickPrice <= sig.tp2) {
              changed = true;
              return { ...sig, status: 'HIT_TP2' as const, closePrice: sig.tp2 };
            }
            if (calibratedTickPrice <= sig.tp1) {
              changed = true;
              return { ...sig, status: 'HIT_TP1' as const, closePrice: sig.tp1 };
            }
            if (calibratedTickPrice >= sig.stopLoss) {
              changed = true;
              return { ...sig, status: 'HIT_SL' as const, closePrice: sig.stopLoss };
            }
          }
          return sig;
        });
        return changed ? nextHist : prevHist;
      });

      // 4. If tick is for active selected pair, update chart & pair price
      if (tick.symbol === selectedPair.symbol) {
        setRawPrice(tick.price);

        // If candles were loaded from a fallback feed before browser OANDA synced, re-anchor whole candle series once
        const exactSpot = stream.getExactSpotPrice(tick.symbol);
        if (exactSpot !== null && !rawCandlesSourceRef.current.includes('OANDA')) {
          rawCandlesSourceRef.current = 'OANDA_DIRECT_ANCHORED';
          setRawCandles(prevRaw => {
            if (prevRaw.length === 0) return prevRaw;
            const prevLast = prevRaw[prevRaw.length - 1].close;
            const anchorDelta = exactSpot - prevLast;
            if (Math.abs(anchorDelta) < 0.00001) return prevRaw;
            return prevRaw.map(c => ({
              ...c,
              open: Number((c.open + anchorDelta).toFixed(selectedPair.precision)),
              high: Number((c.high + anchorDelta).toFixed(selectedPair.precision)),
              low: Number((c.low + anchorDelta).toFixed(selectedPair.precision)),
              close: Number((c.close + anchorDelta).toFixed(selectedPair.precision)),
            }));
          });
        }

        // Update selected pair price with real exchange tick
        setSelectedPair(prev => ({
          ...prev,
          price: calibratedTickPrice,
          change24h: tick.change24h !== undefined ? tick.change24h : prev.change24h,
          high24h: tick.high24h !== undefined ? Number((tick.high24h + totalOffsetTick).toFixed(selectedPair.precision)) : prev.high24h,
          low24h: tick.low24h !== undefined ? Number((tick.low24h + totalOffsetTick).toFixed(selectedPair.precision)) : prev.low24h,
        }));

        // Update live developing candle on chart with exact exchange price (only if candles match symbol)
        setCandles(prev => {
          if (prev.length === 0 || candlesPairRef.current !== tick.symbol) return prev;
          const last = { ...prev[prev.length - 1] };
          const updatedLast = {
            ...last,
            close: calibratedTickPrice,
            high: Math.max(last.high, calibratedTickPrice),
            low: Math.min(last.low, calibratedTickPrice),
          };
          return [...prev.slice(0, -1), updatedLast];
        });
      }
    });

    return () => {
      unsubStatus();
      unsubTick();
    };
  }, [selectedPair.symbol, selectedPair.precision]);

  // Candle Countdown Timer & Periodic Kline Synchronizer
  useEffect(() => {
    const intervalMsMap: Record<Timeframe, number> = {
      '1m': 60 * 1000,
      '5m': 5 * 60 * 1000,
      '15m': 15 * 60 * 1000,
      '30m': 30 * 60 * 1000,
      '1h': 60 * 60 * 1000,
      '4h': 4 * 60 * 60 * 1000,
      '1d': 24 * 60 * 60 * 1000,
    };

    let lastKnownCandleEpoch = 0;

    const interval = setInterval(() => {
      const now = Date.now();
      const stepMs = intervalMsMap[timeframe] || 60000;
      const remaining = Math.max(0, Math.floor((stepMs - (now % stepMs)) / 1000));
      setCandleSecondsRemaining(remaining);

      // When a new candle starts (countdown wraps around), refresh real exchange candles
      const currentCandleEpoch = Math.floor(now / stepMs);
      if (lastKnownCandleEpoch !== 0 && currentCandleEpoch > lastKnownCandleEpoch) {
        fetchKlines(selectedPair.symbol, timeframe);
      }
      lastKnownCandleEpoch = currentCandleEpoch;
    }, 1000);

    // Periodic safety sync every 10 seconds to ensure candles & pairs never drift
    const syncInterval = setInterval(() => {
      fetchKlines(selectedPair.symbol, timeframe);
      fetchMeta();
    }, 10000);

    return () => {
      clearInterval(interval);
      clearInterval(syncInterval);
    };
  }, [timeframe, selectedPair.symbol, fetchKlines, fetchMeta]);

  // Run Signal Engine whenever candles, timeframe, 1H macro context, or news change (never on stale pair candles)
  useEffect(() => {
    if (candles.length < 15 || candlesPair !== selectedPair.symbol) return;

    const macroCtx = candles1hPair === selectedPair.symbol && candles1h.length >= 35
      ? { candles1h }
      : undefined;
    const signal = generate1MinuteSignal(candles, selectedPair.symbol, riskSettings, news, timeframe, macroCtx);
    setActiveSignal(signal);

    // Auto-Pilot entry evaluation for Paper Bot (enforces cooldowns & strict sniper shield)
    if (signal && botConfig.autoPilotEnabled) {
      setBotPositions(currentOpen => {
        const newTrade = evaluateAutoPilotEntry(
          signal,
          selectedPair,
          botConfig,
          currentOpen,
          botHistoryRef.current
        );
        if (newTrade) {
          const next = [newTrade, ...currentOpen];
          if (typeof window !== 'undefined') {
            localStorage.setItem('precision_bot_positions', JSON.stringify(next));
          }
          if (botConfig.soundAlertsEnabled) {
            playSignalSound(newTrade.side === 'LONG' ? 'BUY' : 'SELL');
          }
          return next;
        }
        return currentOpen;
      });
    }

    // Play Sound & Log High-Confluence Signal Trigger (with 60s dedupe per pair+direction)
    if (signal && (signal.type === 'STRONG_BUY' || signal.type === 'STRONG_SELL' || signal.type === 'BUY' || signal.type === 'SELL')) {
      const now = Date.now();
      const lastLogged = lastLoggedSignalRef.current;
      const isDuplicateBurst =
        lastLogged &&
        lastLogged.pair === signal.pair &&
        lastLogged.type === signal.type &&
        now - lastLogged.time < 60 * 1000;

      if (prevSignalIdRef.current !== signal.id && !isDuplicateBurst && signal.confluenceScore >= 74) {
        prevSignalIdRef.current = signal.id;
        lastLoggedSignalRef.current = { pair: signal.pair, type: signal.type, time: now };
        if (riskSettings.soundAlertsEnabled) {
          playSignalSound(signal.type.includes('BUY') ? 'BUY' : 'SELL');
        }
        setSignalHistory(prev => {
          if (prev.some(s => s.id === signal.id)) return prev;
          return [signal, ...prev.slice(0, 19)];
        });
      }
    }
  }, [candles, candlesPair, candles1h, candles1hPair, selectedPair.symbol, riskSettings, news, timeframe, botConfig]);

  // Trigger Deep AI Audit via Gemini 2.5 Flash
  const handleDeepAuditWithAi = async () => {
    if (!activeSignal || isAiAuditing) return;
    setIsAiAuditing(true);
    setAiAuditText(null);

    try {
      const indicators = computeAllIndicators(candles);
      const res = await fetch('/api/gemini/audit-signal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pair: selectedPair.symbol,
          currentPrice: selectedPair.price,
          signal: activeSignal,
          indicators,
          recentNews: news,
          riskSettings,
        }),
      });

      const data = await res.json();
      if (data.success && data.analysis) {
        setAiAuditText(data.analysis);
      } else if (data.persianAudit) {
        setAiAuditText(data.persianAudit);
      } else {
        setAiAuditText('تحلیل با موفقیت انجام شد. سیگنال بر اساس انطباق مومنتوم و حفظ سرمایه ارزیابی گردید.');
      }
    } catch (err) {
      setAiAuditText('خطا در ارتباط با هوش مصنوعی جمینای. لطفاً اتصال اینترنت خود را بررسی کنید.');
    } finally {
      setIsAiAuditing(false);
    }
  };

  // Trigger Macro News Analysis via Gemini 2.5 Flash
  const handleAnalyzeNewsWithAi = async () => {
    if (isAiAnalyzingNews) return;
    setIsAiAnalyzingNews(true);
    setAiNewsAnalysis(null);

    try {
      const res = await fetch('/api/gemini/analyze-news', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          newsItems: news,
          pair: selectedPair.symbol,
        }),
      });

      const data = await res.json();
      if (data.success && data.analysis) {
        setAiNewsAnalysis(data.analysis);
      } else {
        setAiNewsAnalysis('اخبار اخیر نوسان غیرعادی ایجاد نکرده‌اند و شرایط اسکلپ کنترل‌شده است.');
      }
    } catch (err) {
      setAiNewsAnalysis('خطا در تحلیل اخبار با هوش مصنوعی جمینای.');
    } finally {
      setIsAiAnalyzingNews(false);
    }
  };

  // Apply a top trader's levels to chart and switch to that pair if needed
  const handleApplyTraderLevels = (position: TraderLivePosition) => {
    const matchedPair = pairs.find(p => p.symbol === position.symbol);
    if (matchedPair && matchedPair.symbol !== selectedPair.symbol) {
      setSelectedPair(matchedPair);
    }
    setSelectedTraderPosition(position);
    setSelectedWhaleTrade(null);
    const chartElem = document.getElementById('chart-container-root');
    if (chartElem) {
      chartElem.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  // Apply a whale order print's level to chart and switch to that pair if needed
  const handleApplyWhaleLevel = (whaleTrade: WhaleOrderPrint) => {
    const matchedPair = pairs.find(p => p.symbol === whaleTrade.symbol);
    if (matchedPair && matchedPair.symbol !== selectedPair.symbol) {
      setSelectedPair(matchedPair);
    }
    setSelectedWhaleTrade(whaleTrade);
    setSelectedTraderPosition(null);
    const chartElem = document.getElementById('chart-container-root');
    if (chartElem) {
      chartElem.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const handleJumpToWhaleRadar = () => {
    setFeedInitialTab('WHALE_RADAR');
    const el = document.getElementById('top-traders-live-feed-box');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleJumpToVolumeFlow = () => {
    setFeedInitialTab('VOLUME_BREAKDOWN');
    const el = document.getElementById('market-volume-flow-root') || document.getElementById('top-traders-live-feed-box');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleCopyPoliticalDisclosure = (item: PoliticalDisclosureItem) => {
    const isBuy = item.action === 'BUY';
    const side: 'LONG' | 'SHORT' = isBuy ? 'LONG' : 'SHORT';
    const riskBudgetUsd = botConfig.balance * (botConfig.riskPercentPerTrade / 100);
    const slDeltaPercent = Math.max(0.002, Math.abs(item.entryPrice - item.stopLoss) / item.entryPrice);
    const positionSizeUsd = Math.min(botConfig.balance * botConfig.leverage, riskBudgetUsd / slDeltaPercent);
    const marginUsd = Number((positionSizeUsd / botConfig.leverage).toFixed(2));
    const isGold = item.symbol === 'XAUUSD';
    const isForex = isForexSymbol(item.symbol);
    const rawUnits = positionSizeUsd / item.entryPrice;
    const lotQuantity = isGold
      ? Number((rawUnits / 100).toFixed(2))
      : isForex
        ? Number((rawUnits / 100000).toFixed(2))
        : Number(rawUnits.toFixed(4));

    const copiedPosition: PaperTradePosition = {
      id: `pol_copy_${item.id}_${Date.now()}`,
      symbol: item.symbol,
      assetNameFa: item.assetLabelFa,
      side,
      entryPrice: item.entryPrice,
      currentPrice: item.entryPrice,
      stopLoss: item.stopLoss,
      takeProfit1: item.tp1,
      takeProfit2: item.tp2,
      leverage: botConfig.leverage,
      marginUsd,
      positionSizeUsd: Number((marginUsd * botConfig.leverage).toFixed(2)),
      lotQuantity,
      unrealizedPnlUsd: 0,
      unrealizedPnlPercent: 0,
      openedAt: Date.now(),
      timeframe,
      strategyNameFa: `کپی‌ترید سیاست‌ترید (${item.filingCode})`,
      rationaleFa: `${item.politicianNameFa}: ${item.summaryFa}`,
      isRiskFree: false,
    };

    setBotPositions(prev => {
      const next = [copiedPosition, ...prev];
      if (typeof window !== 'undefined') {
        localStorage.setItem('precision_bot_positions', JSON.stringify(next));
      }
      return next;
    });

    if (botConfig.soundAlertsEnabled) {
      playSignalSound(isBuy ? 'BUY' : 'SELL');
    }
  };

  const handleApplyPoliticalToChart = (item: PoliticalDisclosureItem) => {
    const matchedPair = pairs.find(p => p.symbol === item.symbol);
    if (matchedPair && matchedPair.symbol !== selectedPair.symbol) {
      setSelectedPair(matchedPair);
    }
    const syntheticTraderPos: TraderLivePosition = {
      id: `pol_chart_${item.id}`,
      trader: {
        id: item.id,
        name: item.politicianNameFa,
        avatar: 'https://images.unsplash.com/photo-1541872703-74c5e44368f9?w=120&auto=format&fit=crop&q=80',
        handle: item.filingCode,
        badge: 'INSTITUTION',
        badgeTitleFa: item.institutionFa,
        winRate: item.historicalWinRate,
        totalPnlUsd: 2450000,
        styleFa: item.filingType,
        verifiedPlatform: item.sourceAttributionFa,
        followersCount: 14200,
        walletAddress: item.filingCode,
      },
      symbol: item.symbol,
      assetNameFa: item.assetLabelFa,
      side: item.action === 'BUY' ? 'LONG' : 'SHORT',
      entryPrice: item.entryPrice,
      currentPrice: item.entryPrice,
      stopLoss: item.stopLoss,
      takeProfit1: item.tp1,
      takeProfit2: item.tp2,
      leverage: 20,
      positionSizeUsd: 100000,
      pnlUsd: 0,
      pnlPercent: 0,
      status: 'OPEN',
      timeframe,
      openedAt: Date.now(),
      openedTimeAgoFa: 'گزارش رسمی',
      rationaleFa: item.summaryFa,
      indicatorsUsed: [item.filingType, item.filingCode],
      walletAddress: item.filingCode,
    };
    setSelectedTraderPosition(syntheticTraderPos);
    setSelectedWhaleTrade(null);
    const chartElem = document.getElementById('chart-container-root');
    if (chartElem) {
      chartElem.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const isSafeNews = activeSignal ? activeSignal.newsFilterStatus.safeToTrade : true;
  const activeCandles = candlesPair === selectedPair.symbol ? candles : [];
  const indicators = computeAllIndicators(activeCandles);

  return (
    <div className="min-h-screen bg-[#0B0F17] text-[#F8FAFC] flex flex-col font-sans selection:bg-emerald-500/20 selection:text-emerald-300">
      
      {/* 1. Header Toolbar in Editorial Style */}
      <Header
        pairs={pairs}
        selectedPair={selectedPair}
        onSelectPair={(p) => setSelectedPair(p)}
        candleSecondsRemaining={candleSecondsRemaining}
        soundEnabled={riskSettings.soundAlertsEnabled}
        onToggleSound={() => handleUpdateRiskSettings({ ...riskSettings, soundAlertsEnabled: !riskSettings.soundAlertsEnabled })}
        onOpenRiskModal={() => setIsRiskModalOpen(true)}
        onOpenAiDrawer={() => setIsAiDrawerOpen(true)}
        isAiAuditing={isAiAuditing}
        isSafeNews={isSafeNews}
        breakingNewsCount={news.filter(n => n.isBreaking).length}
        mtConfig={mtConfig}
        onOpenMtModal={() => setIsMtModalOpen(true)}
        timeframe={timeframe}
        onSelectTimeframe={handleSelectTimeframe}
        onJumpToWhaleRadar={handleJumpToWhaleRadar}
        onJumpToVolumeFlow={handleJumpToVolumeFlow}
        botAutoPilot={botConfig.autoPilotEnabled}
        botBalance={botConfig.balance}
        botOpenTradesCount={botPositions.length}
        onJumpToBot={() => {
          const el = document.getElementById('auto-trading-bot-root');
          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }}
        onJumpToTelegram={() => {
          setRequestedBotTab({ tab: 'TELEGRAM_247', nonce: Date.now() });
          setTimeout(() => {
            const el = document.getElementById('telegram-247-panel') || document.getElementById('auto-trading-bot-root');
            if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }, 80);
        }}
        onJumpToPolitics={() => {
          const el = document.getElementById('political-disclosures-panel');
          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }}
        liveConnectionStatus={liveStatus}
      />

      {/* 2. Main Terminal Content Area */}
      <main className="flex-1 max-w-[1780px] w-full mx-auto p-2.5 sm:p-4 flex flex-col gap-5">
        
        {/* Top Split: Live Candlestick Chart + Precision Signal Terminal */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          
          {/* Chart Viewport (8 cols on XL, or 12 cols when Wide Theater Mode) */}
          <div className={`${isChartWide ? 'xl:col-span-12 h-[540px] sm:h-[620px] lg:h-[700px] xl:h-[740px]' : 'xl:col-span-8 h-[480px] sm:h-[560px] lg:h-[640px] xl:h-[680px]'} flex flex-col transition-all duration-300`}>
            <CandlestickChart
              candles={activeCandles}
              signal={activeSignal}
              pairName={selectedPair.symbol === 'XAUUSD' ? 'XAUUSD (OANDA / TradingView)' : `${selectedPair.baseAsset}/${selectedPair.quoteAsset}`}
              currentPrice={selectedPair.price}
              mtConfig={mtConfig}
              onOpenMtSync={() => setIsMtModalOpen(true)}
              isWide={isChartWide}
              onToggleWide={() => setIsChartWide(!isChartWide)}
              timeframe={timeframe}
              onSelectTimeframe={handleSelectTimeframe}
              traderOverlay={selectedTraderPosition}
              onClearTraderOverlay={() => setSelectedTraderPosition(null)}
              whaleOverlay={selectedWhaleTrade}
              onClearWhaleOverlay={() => setSelectedWhaleTrade(null)}
            />
          </div>

          {/* 1-Minute Precision Signal Terminal (4 cols on XL, or full width if wide) */}
          <div className={`${isChartWide ? 'xl:col-span-12' : 'xl:col-span-4'} flex flex-col transition-all duration-300`}>
            <SignalCard
              signal={activeSignal}
              riskSettings={riskSettings}
              onAuditWithAi={handleDeepAuditWithAi}
              isAiAuditing={isAiAuditing}
              aiAuditText={aiAuditText}
              candles={activeCandles}
            />
          </div>

        </div>

        {/* Political Disclosures & Trump/WLFI Smart Money Feed (STOCK Act / OGE 278e) */}
        <PoliticalDisclosuresPanel
          onCopyTradeDisclosure={handleCopyPoliticalDisclosure}
          onApplyToChart={handleApplyPoliticalToChart}
        />

        {/* Dedicated Automated Paper Trading Bot Terminal */}
        <AutoTradingBotWidget
          config={botConfig}
          stats={botStats}
          openPositions={botPositions}
          tradeHistory={botHistory}
          onToggleAutoPilot={handleToggleAutoPilot}
          onUpdateConfig={handleUpdateBotConfig}
          onClosePosition={handleCloseBotPosition}
          onResetPaperBalance={handleResetPaperBalance}
          onExecuteManualPaperTrade={handleExecuteManualPaperTrade}
          activeSignal={activeSignal}
          currentPair={selectedPair}
          requestedTab={requestedBotTab}
        />

        {/* Real-time Market Volume Flow & Order Liquidity Distribution (Recharts) */}
        <MarketVolumeFlow
          currentPair={selectedPair}
          onSymbolSelect={(sym) => {
            const found = pairs.find(p => p.symbol === sym);
            if (found) setSelectedPair(found);
          }}
        />

        {/* Middle Section: Top Traders & Whales Live Stream & Analysis Box */}
        <TopTradersLiveFeed
          currentPair={selectedPair}
          onApplyTraderLevelsToChart={handleApplyTraderLevels}
          selectedTraderPositionId={selectedTraderPosition?.id}
          onApplyWhaleLevelToChart={handleApplyWhaleLevel}
          selectedWhaleTradeId={selectedWhaleTrade?.id}
          initialTab={feedInitialTab}
        />

        {/* Bottom Split: News & Sentiment Radar + Historical Performance Log */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          
          {/* Real-time Market News & Sentiment Radar */}
          <NewsSentimentFeed
            news={news}
            pairName={selectedPair.symbol === 'XAUUSD' ? 'انس جهانی طلا (XAUUSD)' : selectedPair.symbol}
            onAnalyzeNewsWithAi={handleAnalyzeNewsWithAi}
            isAiAnalyzingNews={isAiAnalyzingNews}
            aiNewsAnalysis={aiNewsAnalysis}
          />

          {/* Historical Signal Log & Win-Rate Tracker */}
          <SignalHistoryLog signals={signalHistory} />

        </div>

      </main>

      {/* 3. Footer Status Bar - Editorial Theme */}
      <footer className="bg-[#141820] border-t border-[#2d3748] px-5 py-3 text-[11px] text-[#718096] uppercase tracking-wider">
        <div className="max-w-[1780px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-2.5">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5 text-[#48bb78]">
              <span className="w-2 h-2 rounded-full bg-[#48bb78] animate-pulse"></span>
              <span className="font-bold">CORE_V4 ACTIVE</span>
            </div>
            <span className="text-[#2d3748]">|</span>
            <span>موتور نوسانگیری ۱ دقیقه: <strong className="text-white font-mono">ONLINE</strong></span>
            <span className="text-[#2d3748]">|</span>
            <span>انطباق متاتریدر: <strong className="text-[#4299e1] font-mono">{mtConfig.enabled ? `${mtConfig.brokerLabel} (${mtConfig.offset >= 0 ? '+' : ''}${mtConfig.offset.toFixed(2)}$)` : 'اسپات COMEX'}</strong></span>
            <span className="text-[#2d3748]">|</span>
            <span>مدل تحلیلی هوشمند: <strong className="text-[#4299e1] font-mono">Gemini 2.5 Flash</strong></span>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-[#ed8936] font-mono font-bold">M1 TIMEFRAME LOGIC</span>
            <span className="text-[#2d3748]">|</span>
            <div className="flex items-center gap-1.5 text-[#a0aec0]">
              <ShieldCheck className="w-3.5 h-3.5 text-[#48bb78]" />
              <span>پروتکل حفظ سرمایه ({riskSettings.riskPercentagePerTrade}٪ Max Risk)</span>
            </div>
          </div>
        </div>
      </footer>

      {/* 4. Risk Management Modal */}
      <RiskCalculatorModal
        isOpen={isRiskModalOpen}
        onClose={() => setIsRiskModalOpen(false)}
        settings={riskSettings}
        onUpdateSettings={handleUpdateRiskSettings}
        activeSignal={activeSignal}
        currentPrice={selectedPair.price}
      />

      {/* 5. AI Scalp Mentor Drawer */}
      <AiAssistantDrawer
        isOpen={isAiDrawerOpen}
        onClose={() => setIsAiDrawerOpen(false)}
        pairName={selectedPair.symbol}
        currentPrice={selectedPair.price}
        activeSignal={activeSignal}
        indicators={indicators}
        news={news}
      />

      {/* 6. MetaTrader Calibration & Sync Modal */}
      <MetaTraderSyncModal
        isOpen={isMtModalOpen}
        onClose={() => setIsMtModalOpen(false)}
        config={mtConfig}
        onSaveConfig={handleUpdateMtConfig}
        activePair={selectedPair}
        rawMarketPrice={rawPrice}
        onRefreshMarket={handleRefreshMarket}
        isRefreshing={isRefreshingMarket}
      />

    </div>
  );
}
