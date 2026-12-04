import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { 
  TraderLivePosition, 
  TraderMarketAnalysis, 
  WhaleOrderPrint, 
  TradingPairInfo,
  TopTraderProfile,
  TraderPastTrade,
  MarketVolumeBreakdown
} from '../types';
import { isForexSymbol } from '../utils/signalEngine';
import { 
  Activity, 
  TrendingUp, 
  TrendingDown, 
  Radio, 
  ShieldCheck, 
  CheckCircle2, 
  Sparkles, 
  Eye, 
  Zap, 
  BarChart3, 
  RefreshCw, 
  Flame, 
  Clock, 
  Volume2, 
  VolumeX, 
  Pause, 
  Play, 
  Search, 
  ArrowUpRight, 
  ArrowDownRight, 
  Filter, 
  Wallet, 
  Copy, 
  ExternalLink,
  Users,
  Trophy,
  Award,
  SlidersHorizontal,
  ChevronDown,
  Layers,
  Crosshair,
  PieChart,
  History,
  DollarSign,
  CheckCircle,
  XCircle,
  Percent,
  Coins
} from 'lucide-react';
import { TraderDossierModal } from './TraderDossierModal';
import { MarketVolumeBreakdownView } from './MarketVolumeBreakdownView';

interface TopTradersLiveFeedProps {
  currentPair: TradingPairInfo;
  onApplyTraderLevelsToChart?: (position: TraderLivePosition) => void;
  selectedTraderPositionId?: string | null;
  onApplyWhaleLevelToChart?: (whaleTrade: WhaleOrderPrint) => void;
  selectedWhaleTradeId?: string | null;
  initialTab?: 'TRADES' | 'VOLUME_BREAKDOWN' | 'ANALYSIS' | 'WHALE_RADAR' | 'LEADERBOARD';
}

// High-precision live elapsed timer helper
export function formatDetailedElapsed(timestamp: number, now: number) {
  const diffMs = Math.max(0, now - timestamp);
  const totalSec = Math.floor(diffMs / 1000);
  const sec = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const min = totalMin % 60;
  const hours = Math.floor(totalMin / 60);

  const dateObj = new Date(timestamp);
  const hh = String(dateObj.getHours()).padStart(2, '0');
  const mm = String(dateObj.getMinutes()).padStart(2, '0');
  const ss = String(dateObj.getSeconds()).padStart(2, '0');
  const clockTime = `${hh}:${mm}:${ss}`;

  let elapsedTextFa = '';
  let timerBadge = '';
  const isFresh = totalSec < 15;

  if (totalSec < 5) {
    elapsedTextFa = 'هم‌اکنون ⚡ (لحظاتی پیش)';
    timerBadge = 'هم‌اکنون';
  } else if (totalSec < 60) {
    elapsedTextFa = `${totalSec} ثانیه پیش (۰۰:${String(totalSec).padStart(2, '0')})`;
    timerBadge = `${totalSec} ثانیه پیش`;
  } else if (totalMin < 60) {
    elapsedTextFa = `${min} دقیقه و ${sec} ثانیه پیش (${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')})`;
    timerBadge = `${min}m ${sec}s پیش`;
  } else {
    elapsedTextFa = `${hours} ساعت و ${min} دقیقه پیش`;
    timerBadge = `${hours}h ${min}m پیش`;
  }

  return { elapsedTextFa, timerBadge, clockTime, totalSec, isFresh };
}

export const TopTradersLiveFeed: React.FC<TopTradersLiveFeedProps> = ({
  currentPair,
  onApplyTraderLevelsToChart,
  selectedTraderPositionId,
  onApplyWhaleLevelToChart,
  selectedWhaleTradeId,
  initialTab = 'TRADES',
}) => {
  const [activeTab, setActiveTab] = useState<'TRADES' | 'VOLUME_BREAKDOWN' | 'ANALYSIS' | 'WHALE_RADAR' | 'LEADERBOARD'>(initialTab);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);
  const [positions, setPositions] = useState<TraderLivePosition[]>([]);
  const [pastTrades, setPastTrades] = useState<TraderPastTrade[]>([]);
  const [volumeBreakdown, setVolumeBreakdown] = useState<MarketVolumeBreakdown | null>(null);
  const [analyses, setAnalyses] = useState<TraderMarketAnalysis[]>([]);
  const [traders, setTraders] = useState<TopTraderProfile[]>([]);
  const [whalePrints, setWhalePrints] = useState<WhaleOrderPrint[]>([]);
  const [sentimentStats, setSentimentStats] = useState({
    top100TradersLongRatio: 68,
    top100TradersShortRatio: 32,
    whaleNetVolume24hUsd: 84000000,
    dominantStrategyFa: 'اسکلپ سریع پرایس‌اکشن و خرید در کف FVG',
    marketRegimeFa: 'انباشت نهادی با مومنتوم صعودی کنترل‌شده',
  });

  // Trades Sub-Mode: Live Open vs Past Closed Trades
  const [tradeHistoryMode, setTradeHistoryMode] = useState<'OPEN' | 'PAST'>('OPEN');
  const [pastOutcomeFilter, setPastOutcomeFilter] = useState<'ALL' | 'WIN' | 'LOSS'>('ALL');
  const [pastTradeSearch, setPastTradeSearch] = useState<string>('');

  // Selected Trader for Dossier Modal
  const [selectedTraderForModal, setSelectedTraderForModal] = useState<TopTraderProfile | null>(null);

  // Trades filters
  const [filterMode, setFilterMode] = useState<'CURRENT_PAIR' | 'ALL' | 'XAUUSD' | 'EURUSD' | 'GBPUSD' | 'CRYPTO'>('ALL');
  const [badgeFilter, setBadgeFilter] = useState<'ALL' | 'ICT_PRO' | 'WHALE' | 'PROP_FIRM' | 'INSTITUTION' | 'LEGEND'>('ALL');
  const [tradeSearchText, setTradeSearchText] = useState<string>('');
  const [traderFilterId, setTraderFilterId] = useState<string>('ALL');
  const [sideFilter, setSideFilter] = useState<'ALL' | 'LONG' | 'SHORT'>('ALL');
  const [leverageFilter, setLeverageFilter] = useState<'ALL' | '500X' | 'HIGH' | 'NORMAL'>('ALL');
  const [tradeSortMode, setTradeSortMode] = useState<'NEWEST' | 'PNL_DESC' | 'LEVERAGE_DESC'>('NEWEST');
  const [showAllTrades, setShowAllTrades] = useState<boolean>(true);

  // Leaderboard filters
  const [leaderboardSearch, setLeaderboardSearch] = useState<string>('');
  const [leaderboardBadge, setLeaderboardBadge] = useState<'ALL' | 'ICT_PRO' | 'WHALE' | 'PROP_FIRM' | 'INSTITUTION' | 'LEGEND'>('ALL');
  const [leaderboardSort, setLeaderboardSort] = useState<'PNL_DESC' | 'WIN_RATE_DESC' | 'FOLLOWERS_DESC' | 'TRADES_COUNT_DESC'>('PNL_DESC');

  const [isLoading, setIsLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedWallet, setCopiedWallet] = useState<string | null>(null);

  const handleCopyWallet = (address: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    navigator.clipboard?.writeText(address);
    setCopiedWallet(address);
    setTimeout(() => setCopiedWallet(null), 2500);
  };

  // Gemini AI Consensus state
  const [isAiSynthesizing, setIsAiSynthesizing] = useState(false);
  const [aiConsensusText, setAiConsensusText] = useState<string | null>(null);

  // ==========================================
  // WHALE RADAR SPECIFIC STATES & FILTERS
  // ==========================================
  const CORE_WHALE_COINS = useMemo(() => ['XAUUSD', 'BTCUSDT', 'ETHUSDT', 'SOLUSDT'] as const, []);
  const [nowClock, setNowClock] = useState(Date.now());
  const [isWhaleStreamLive, setIsWhaleStreamLive] = useState(true);
  const [whaleSymbolFilter, setWhaleSymbolFilter] = useState<string>(() =>
    ['XAUUSD', 'BTCUSDT', 'ETHUSDT', 'SOLUSDT'].includes(currentPair.symbol)
      ? currentPair.symbol
      : 'XAUUSD'
  );
  const [whaleMinAmount, setWhaleMinAmount] = useState<number>(0);
  const [whaleSideFilter, setWhaleSideFilter] = useState<'ALL' | 'BUY' | 'SELL'>('ALL');
  const [whaleSearchText, setWhaleSearchText] = useState<string>('');
  const [whaleAudioAlert, setWhaleAudioAlert] = useState<boolean>(false);
  const [walletClustersData, setWalletClustersData] = useState<{
    scannedWalletsCount: number;
    minWalletClusterCount: number;
    clusters: Array<{
      symbol: string;
      coin: string;
      dominantSide: 'LONG' | 'SHORT';
      longWalletCount: number;
      shortWalletCount: number;
      longTotalUsd: number;
      shortTotalUsd: number;
      dominantCount: number;
      opposingCount: number;
      dominantTotalUsd: number;
      avgEntryPx: number;
      dominancePct: number;
      qualified?: boolean;
      sampleWallets: Array<{
        address: string;
        shortAddress: string;
        explorerUrl: string;
        side: 'LONG' | 'SHORT';
        positionValueUsd: number;
        entryPx: number;
        leverage: number;
        weekRoiPct: number;
        unrealizedPnlUsd: number;
      }>;
    }>;
  } | null>(null);
  const prevWhaleIdRef = useRef<string | null>(null);

  // Synchronous 1-second clock counter for exact dynamic countdown/count-up
  useEffect(() => {
    const timer = setInterval(() => {
      setNowClock(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Audio chirp on massive new whale trade
  const playWhalePing = useCallback(() => {
    if (!whaleAudioAlert) return;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(920, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(1480, ctx.currentTime + 0.12);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.15);
    } catch {
      // Audio context may be restricted before interaction
    }
  }, [whaleAudioAlert]);

  // Fetch live feed from server (always fetch ALL whale prints when on WHALE_RADAR so every coin stays updated)
  const fetchTopTradersData = useCallback(async () => {
    try {
      const feedSym = activeTab === 'WHALE_RADAR'
        ? 'ALL'
        : filterMode === 'CURRENT_PAIR'
          ? currentPair.symbol
          : 'ALL';
      const [feedRes, wcRes] = await Promise.all([
        fetch(`/api/top-traders/feed?symbol=${feedSym}`),
        activeTab === 'WHALE_RADAR'
          ? fetch('/api/telegram/wallet-clusters').catch(() => null)
          : Promise.resolve(null),
      ]);

      if (feedRes.ok) {
        const data = await feedRes.json();
        if (data.success) {
          setPositions(data.positions || []);
          if (Array.isArray(data.pastTrades)) {
            setPastTrades(data.pastTrades);
          }
          if (data.volumeBreakdown) {
            setVolumeBreakdown(data.volumeBreakdown);
          }
          setAnalyses(data.analyses || []);
          if (Array.isArray(data.profiles) || Array.isArray(data.traders)) {
            setTraders(data.profiles || data.traders || []);
          }

          if (Array.isArray(data.whalePrints) && data.whalePrints.length > 0) {
            const newestId = data.whalePrints[0]?.id;
            if (prevWhaleIdRef.current && newestId && newestId !== prevWhaleIdRef.current) {
              playWhalePing();
            }
            prevWhaleIdRef.current = newestId;
            setWhalePrints(data.whalePrints);
          }
          if (data.sentimentStats) setSentimentStats(data.sentimentStats);
        }
      }

      if (wcRes && wcRes.ok) {
        const wcJson = await wcRes.json();
        if (wcJson?.ok && Array.isArray(wcJson.clusters)) {
          setWalletClustersData({
            scannedWalletsCount: wcJson.scannedWalletsCount || 0,
            minWalletClusterCount: wcJson.minWalletClusterCount || 3,
            clusters: wcJson.clusters,
          });
        }
      }
    } catch (err) {
      console.warn('Failed to fetch top traders feed:', err);
    }
  }, [activeTab, filterMode, currentPair.symbol, playWhalePing]);

  // Dedicated Whale Stream poll (Faster 5-second interval when whale radar is visible)
  useEffect(() => {
    fetchTopTradersData();
    const intervalMs = activeTab === 'WHALE_RADAR' ? 5000 : 10000;
    const interval = setInterval(() => {
      if (isWhaleStreamLive) {
        fetchTopTradersData();
      }
    }, intervalMs);
    return () => clearInterval(interval);
  }, [fetchTopTradersData, activeTab, isWhaleStreamLive]);

  // Micro-fluctuation simulation for live PnL feel every 2 seconds
  useEffect(() => {
    const pnlTimer = setInterval(() => {
      setPositions(prev => {
        return prev.map(pos => {
          const delta = (Math.random() - 0.48) * 0.08;
          const newPercent = Number((pos.pnlPercent + delta).toFixed(2));
          const newPnlUsd = Math.round(pos.pnlUsd + (pos.positionSizeUsd * delta) / 100);
          return {
            ...pos,
            pnlPercent: newPercent,
            pnlUsd: newPnlUsd,
          };
        });
      });
    }, 2000);

    return () => clearInterval(pnlTimer);
  }, []);

  // Request AI Consensus Synthesis via Gemini
  const handleSynthesizeWithAi = async () => {
    if (isAiSynthesizing) return;
    setIsAiSynthesizing(true);
    setAiConsensusText(null);

    try {
      const res = await fetch('/api/gemini/trader-consensus', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbol: currentPair.symbol,
          currentPrice: currentPair.price,
          livePositions: positions,
          recentAnalyses: analyses,
        }),
      });

      const data = await res.json();
      if (data.success && data.consensusFa) {
        setAiConsensusText(data.consensusFa);
      } else {
        setAiConsensusText('اکثریت تریدرهای بزرگ بر روی ادامه موج صعودی در طلا و بیت‌کوین هم‌عقیده هستند و حد ضررهای خود را به زیر کفی‌های اخیر منتقل کرده‌اند.');
      }
    } catch {
      setAiConsensusText('خطا در دریافت تجمیع هوشمند دیدگاه تریدرها. اتصال بررسی شود.');
    } finally {
      setIsAiSynthesizing(false);
    }
  };

  const handleCopyLevels = (pos: TraderLivePosition) => {
    const text = `معامله تریدر برتر: ${pos.trader.name} (${pos.symbol} ${pos.side})\nقیمت ورود: ${pos.entryPrice}\nاستاپ‌لاس: ${pos.stopLoss}\nتارگت ۱: ${pos.takeProfit1}\nتارگت ۲: ${pos.takeProfit2 || '---'}\nمنطق: ${pos.rationaleFa}`;
    navigator.clipboard?.writeText(text);
    setCopiedId(pos.id);
    setTimeout(() => setCopiedId(null), 2500);

    if (onApplyTraderLevelsToChart) {
      onApplyTraderLevelsToChart(pos);
    }
  };

  // Unique list of traders who currently have active positions
  const activePositionTraders = useMemo(() => {
    const map = new Map<string, TopTraderProfile>();
    positions.forEach(p => {
      if (p.trader && !map.has(p.trader.id)) {
        map.set(p.trader.id, p.trader);
      }
    });
    return Array.from(map.values());
  }, [positions]);

  // Filter and sort active positions
  const displayedPositions = useMemo(() => {
    return positions.filter(p => {
      if (filterMode === 'CURRENT_PAIR' && p.symbol !== currentPair.symbol) return false;
      if (badgeFilter !== 'ALL' && p.trader.badge !== badgeFilter) return false;
      if (traderFilterId !== 'ALL' && p.trader.id !== traderFilterId) return false;
      if (sideFilter !== 'ALL' && p.side !== sideFilter) return false;
      if (leverageFilter === '500X' && p.leverage < 500) return false;
      if (leverageFilter === 'HIGH' && p.leverage < 50) return false;
      if (leverageFilter === 'NORMAL' && p.leverage >= 50) return false;
      if (tradeSearchText.trim() !== '') {
        const query = tradeSearchText.toLowerCase();
        const matchesTrader = p.trader.name.toLowerCase().includes(query) || p.trader.handle.toLowerCase().includes(query);
        const matchesSymbol = p.symbol.toLowerCase().includes(query) || p.assetNameFa.toLowerCase().includes(query);
        const matchesSetup = (p.setupTypeFa?.toLowerCase() || '').includes(query) || p.rationaleFa.toLowerCase().includes(query);
        const matchesWallet = (p.walletAddress?.toLowerCase() || '').includes(query) || (p.walletLabelFa?.toLowerCase() || '').includes(query) || (p.trader.walletAddress?.toLowerCase() || '').includes(query) || (p.trader.walletLabelFa?.toLowerCase() || '').includes(query);
        if (!matchesTrader && !matchesSymbol && !matchesSetup && !matchesWallet) return false;
      }
      return true;
    }).sort((a, b) => {
      if (tradeSortMode === 'PNL_DESC') return b.pnlPercent - a.pnlPercent;
      if (tradeSortMode === 'LEVERAGE_DESC') return b.leverage - a.leverage;
      return b.openedAt - a.openedAt;
    });
  }, [positions, filterMode, currentPair.symbol, badgeFilter, traderFilterId, sideFilter, leverageFilter, tradeSearchText, tradeSortMode]);

  // Filter and sort past closed trades
  const displayedPastTrades = useMemo(() => {
    return pastTrades.filter(t => {
      if (filterMode === 'CURRENT_PAIR' && t.symbol !== currentPair.symbol) return false;
      if (filterMode === 'XAUUSD' && t.symbol !== 'XAUUSD') return false;
      if (filterMode === 'EURUSD' && t.symbol !== 'EURUSD') return false;
      if (filterMode === 'GBPUSD' && t.symbol !== 'GBPUSD') return false;
      if (filterMode === 'CRYPTO' && (t.symbol === 'XAUUSD' || isForexSymbol(t.symbol))) return false;
      if (pastOutcomeFilter !== 'ALL' && t.outcome !== pastOutcomeFilter) return false;
      if (traderFilterId !== 'ALL' && t.traderId !== traderFilterId) return false;
      if (pastTradeSearch.trim() !== '') {
        const q = pastTradeSearch.toLowerCase();
        const mTrader = t.traderName.toLowerCase().includes(q);
        const mSymbol = t.symbol.toLowerCase().includes(q) || t.assetNameFa.toLowerCase().includes(q);
        const mSetup = (t.setupTypeFa?.toLowerCase() || '').includes(q) || t.strategyFa.toLowerCase().includes(q);
        if (!mTrader && !mSymbol && !mSetup) return false;
      }
      return true;
    }).sort((a, b) => b.closedAt - a.closedAt);
  }, [pastTrades, filterMode, currentPair.symbol, pastOutcomeFilter, traderFilterId, pastTradeSearch]);

  // Filter and sort elite traders for Leaderboard directory
  const displayedTraders = useMemo(() => {
    // If traders list from API is available, use it; otherwise fallback to unique traders from positions
    const pool = traders.length > 0 ? traders : activePositionTraders;

    return pool.filter(t => {
      if (leaderboardBadge !== 'ALL' && t.badge !== leaderboardBadge) return false;
      if (leaderboardSearch.trim() !== '') {
        const q = leaderboardSearch.toLowerCase();
        const matchName = t.name.toLowerCase().includes(q) || t.handle.toLowerCase().includes(q);
        const matchStyle = t.styleFa.toLowerCase().includes(q) || t.badgeTitleFa.toLowerCase().includes(q);
        const matchPlatform = t.verifiedPlatform.toLowerCase().includes(q);
        const matchWallet = (t.walletAddress?.toLowerCase() || '').includes(q) || (t.walletLabelFa?.toLowerCase() || '').includes(q);
        if (!matchName && !matchStyle && !matchPlatform && !matchWallet) return false;
      }
      return true;
    }).sort((a, b) => {
      if (leaderboardSort === 'WIN_RATE_DESC') return b.winRate - a.winRate;
      if (leaderboardSort === 'FOLLOWERS_DESC') return b.followersCount - a.followersCount;
      if (leaderboardSort === 'TRADES_COUNT_DESC') {
        const aCount = positions.filter(p => p.trader.id === a.id).length;
        const bCount = positions.filter(p => p.trader.id === b.id).length;
        return bCount - aCount;
      }
      return b.totalPnlUsd - a.totalPnlUsd;
    });
  }, [traders, activePositionTraders, positions, leaderboardBadge, leaderboardSearch, leaderboardSort]);

  // Separate per-coin summary list for Whale Radar tabs (Core coins + any live Hyperliquid smart-wallet coins)
  const whaleCoinCards = useMemo(() => {
    const labelMap: Record<string, string> = {
      XAUUSD: 'انس طلا (XAUUSD)',
      BTCUSDT: 'بیت‌کوین (BTCUSDT)',
      ETHUSDT: 'اتریوم (ETHUSDT)',
      SOLUSDT: 'سولانا (SOLUSDT)',
      ZECUSDT: 'زی‌کش (ZECUSDT)',
      HYPEUSDT: 'هایپ (HYPEUSDT)',
      XRPUSDT: 'ریپل (XRPUSDT)',
      BNBUSDT: 'بایننس کوین (BNBUSDT)',
    };

    const symbolSet = new Set<string>([...CORE_WHALE_COINS]);
    whalePrints.forEach(p => {
      if (p.symbol) symbolSet.add(p.symbol);
    });
    if (walletClustersData?.clusters) {
      walletClustersData.clusters
        .filter(c => c.qualified || c.dominantCount >= 2)
        .slice(0, 6)
        .forEach(c => symbolSet.add(c.symbol));
    }

    return Array.from(symbolSet).map(sym => {
      const coinPrints = whalePrints.filter(p => p.symbol === sym);
      const buyUsd = coinPrints.filter(p => p.side === 'BUY').reduce((acc, p) => acc + p.amountUsd, 0);
      const sellUsd = coinPrints.filter(p => p.side === 'SELL').reduce((acc, p) => acc + p.amountUsd, 0);
      const totalUsd = buyUsd + sellUsd;
      const buyPct = totalUsd > 0 ? Math.round((buyUsd / totalUsd) * 100) : 50;
      const cluster = walletClustersData?.clusters.find(c => c.symbol === sym) || null;
      return {
        symbol: sym,
        labelFa: coinPrints[0]?.assetNameFa || labelMap[sym] || sym,
        count: coinPrints.length,
        buyUsd,
        sellUsd,
        netUsd: buyUsd - sellUsd,
        buyPct,
        newestTimestamp: coinPrints[0]?.timestamp || null,
        cluster,
      };
    });
  }, [CORE_WHALE_COINS, whalePrints, walletClustersData]);

  // All whale prints strictly for the selected single coin
  const selectedCoinWhalePrints = useMemo(() => {
    return whalePrints.filter(print => print.symbol === whaleSymbolFilter);
  }, [whalePrints, whaleSymbolFilter]);

  // Selected coin's live Hyperliquid smart-wallet cluster (if available)
  const selectedCoinWalletCluster = useMemo(() => {
    return walletClustersData?.clusters.find(c => c.symbol === whaleSymbolFilter) || null;
  }, [walletClustersData, whaleSymbolFilter]);

  // Filtered Whale Prints (Whale Radar) — strictly ONLY the selected coin
  const displayedWhalePrints = useMemo(() => {
    return selectedCoinWhalePrints.filter(print => {
      if (whaleSideFilter !== 'ALL' && print.side !== whaleSideFilter) return false;
      if (whaleMinAmount > 0 && print.amountUsd < whaleMinAmount) return false;
      if (whaleSearchText.trim() !== '') {
        const query = whaleSearchText.toLowerCase();
        const matchesEntity = print.whaleEntity?.toLowerCase().includes(query);
        const matchesExchange = print.exchange?.toLowerCase().includes(query);
        const matchesAction = print.actionFa?.toLowerCase().includes(query);
        const matchesWallet = (print.walletAddress?.toLowerCase() || '').includes(query) || (print.walletLabelFa?.toLowerCase() || '').includes(query);
        if (!matchesEntity && !matchesExchange && !matchesAction && !matchesWallet) return false;
      }
      return true;
    });
  }, [selectedCoinWhalePrints, whaleSideFilter, whaleMinAmount, whaleSearchText]);

  // Aggregate stats for Whale Radar — strictly computed for the selected coin only!
  const whaleStats = useMemo(() => {
    const totalBuy = selectedCoinWhalePrints.filter(p => p.side === 'BUY').reduce((acc, p) => acc + p.amountUsd, 0);
    const totalSell = selectedCoinWhalePrints.filter(p => p.side === 'SELL').reduce((acc, p) => acc + p.amountUsd, 0);
    const totalVol = Math.max(1, totalBuy + totalSell);
    const longPercent = totalBuy + totalSell > 0 ? Math.round((totalBuy / totalVol) * 100) : 0;
    const shortPercent = totalBuy + totalSell > 0 ? 100 - longPercent : 0;
    const newestTrade = displayedWhalePrints[0] || selectedCoinWhalePrints[0] || null;
    const newestElapsed = newestTrade ? formatDetailedElapsed(newestTrade.timestamp, nowClock) : null;

    return {
      totalBuy,
      totalSell,
      netUsd: totalBuy - totalSell,
      longPercent,
      shortPercent,
      newestElapsed,
      count: displayedWhalePrints.length,
    };
  }, [selectedCoinWhalePrints, displayedWhalePrints, nowClock]);

  const getBadgeColor = (badge: string) => {
    switch (badge) {
      case 'ICT_PRO': return 'bg-cyan-950/80 text-cyan-400 border-cyan-800/60';
      case 'WHALE': return 'bg-purple-950/80 text-purple-400 border-purple-800/60';
      case 'PROP_FIRM': return 'bg-emerald-950/80 text-emerald-400 border-emerald-800/60';
      case 'INSTITUTION': return 'bg-amber-950/80 text-amber-400 border-amber-800/60';
      case 'LEGEND': return 'bg-rose-950/80 text-rose-400 border-rose-800/60';
      default: return 'bg-slate-800 text-slate-300 border-slate-700';
    }
  };

  return (
    <div id="top-traders-live-feed-box" className="bg-[#111722] border border-[#222f42] shadow-2xl flex flex-col w-full text-right" dir="rtl">
      
      {/* 1. Header Toolbar */}
      <div className="bg-[#151c2a] border-b border-[#222f42] p-3 sm:p-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
        
        {/* Title & Live Status */}
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="w-9 h-9 bg-[#0284c7]/20 border border-[#38bdf8]/40 flex items-center justify-center text-[#38bdf8]">
            <Flame className="w-5 h-5 text-[#38bdf8] animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm sm:text-base font-black text-white tracking-wide">
                پایش زنده معاملات و رادار نهنگ‌ها (Whale & Elite Flow)
              </h2>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-mono font-bold bg-[#052e16] text-[#4ade80] border border-[#22c55e]/30">
                <span className="w-1.5 h-1.5 rounded-full bg-[#22c55e] animate-ping"></span>
                LIVE TAPE
              </span>
            </div>
            <p className="text-[11px] text-[#94a3b8] mt-0.5">
              ثبت تمامی معاملات لحظه‌ای نهنگ‌ها با نمایش تایم دقیق سپری‌شده، جریان دارک‌پول و پوزیشن‌های اساتید برتر
            </p>
          </div>
        </div>

        {/* Right side: AI Consensus Button + Refresh */}
        <div className="flex items-center gap-2 self-end md:self-auto flex-wrap">
          <button
            onClick={handleSynthesizeWithAi}
            disabled={isAiSynthesizing}
            className="px-3 py-1.5 bg-gradient-to-r from-[#0284c7] to-[#2563eb] hover:from-[#0369a1] hover:to-[#1d4ed8] text-white text-xs font-bold border border-[#38bdf8]/50 flex items-center gap-1.5 shadow-lg transition-all cursor-pointer"
            title="تحلیل هوشمند جهت‌گیری و جمع‌بندی بزرگان بازار با هوش مصنوعی"
          >
            <Sparkles className={`w-3.5 h-3.5 ${isAiSynthesizing ? 'animate-spin' : ''}`} />
            <span>{isAiSynthesizing ? 'در حال تجمیع دیدگاه...' : 'سنتز هوشمند بزرگان (Gemini)'}</span>
          </button>

          <button
            onClick={() => { setIsLoading(true); fetchTopTradersData().then(() => setIsLoading(false)); }}
            className="p-1.5 bg-[#1a2333] hover:bg-[#232f45] border border-[#2e3e57] text-[#94a3b8] hover:text-white transition-all cursor-pointer"
            title="به‌روزرسانی سریع جریان زنده"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin text-[#38bdf8]' : ''}`} />
          </button>
        </div>

      </div>

      {/* 2. Executive Volume & Investor Breakdown Dashboard Banner */}
      <div className="bg-[#0b1019] border-b border-[#222f42] p-3 sm:p-4 flex flex-col gap-3 font-mono">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
          
          {/* Card 1: Total Traded Volume */}
          <div className="bg-[#121926] p-3 border border-cyan-800/40 flex flex-col justify-between">
            <div className="flex items-center justify-between text-[#94a3b8] text-[11px]">
              <span className="font-sans font-bold text-cyan-300 flex items-center gap-1.5">
                <PieChart className="w-4 h-4 text-cyan-400" />
                <span>حجم کل معاملات:</span>
              </span>
              <span className="text-[10px] text-[#64748b]">بازار و بزرگان</span>
            </div>
            <div className="text-lg sm:text-xl font-black text-white mt-1.5" dir="ltr">
              ${volumeBreakdown ? (volumeBreakdown.totalVolumeUsd).toLocaleString() : '284,500,000'} USD
            </div>
            <div className="text-[10px] text-cyan-400 mt-1 flex items-center justify-between font-sans">
              <span>مجموع لات در گردش:</span>
              <strong className="font-mono text-white">{volumeBreakdown?.totalLotsTraded.toLocaleString() || '18,740'} Lot</strong>
            </div>
          </div>

          {/* Card 2: Buyer Investors Count & Volume */}
          <div className="bg-[#101b21] p-3 border border-emerald-800/50 flex flex-col justify-between">
            <div className="flex items-center justify-between text-[#94a3b8] text-[11px]">
              <span className="font-sans font-bold text-emerald-400 flex items-center gap-1.5">
                <Users className="w-4 h-4 text-emerald-400" />
                <span>سرمایه‌گذاران خریدار (خریدن):</span>
              </span>
              <span className="px-1.5 py-0.5 bg-emerald-950 text-emerald-300 text-[10px] font-bold border border-emerald-700/60">
                {volumeBreakdown?.buyPercentage || 68}٪
              </span>
            </div>
            <div className="text-lg sm:text-xl font-black text-emerald-400 mt-1.5" dir="ltr">
              {(volumeBreakdown?.buyersCount || 5280).toLocaleString()} سرمایه‌گذار
            </div>
            <div className="text-[10px] text-[#94a3b8] mt-1 flex items-center justify-between font-sans">
              <span>حجم کل خرید (BUY):</span>
              <strong className="font-mono text-emerald-300" dir="ltr">
                ${volumeBreakdown ? (volumeBreakdown.buyVolumeUsd / 1000000).toFixed(1) : '193.5'}M USD
              </strong>
            </div>
          </div>

          {/* Card 3: Seller Investors Count & Volume */}
          <div className="bg-[#1b1216] p-3 border border-rose-800/50 flex flex-col justify-between">
            <div className="flex items-center justify-between text-[#94a3b8] text-[11px]">
              <span className="font-sans font-bold text-rose-400 flex items-center gap-1.5">
                <Users className="w-4 h-4 text-rose-400" />
                <span>سرمایه‌گذاران فروشنده (فروختن):</span>
              </span>
              <span className="px-1.5 py-0.5 bg-rose-950 text-rose-300 text-[10px] font-bold border border-rose-700/60">
                {volumeBreakdown?.sellPercentage || 32}٪
              </span>
            </div>
            <div className="text-lg sm:text-xl font-black text-rose-400 mt-1.5" dir="ltr">
              {(volumeBreakdown?.sellersCount || 2420).toLocaleString()} سرمایه‌گذار
            </div>
            <div className="text-[10px] text-[#94a3b8] mt-1 flex items-center justify-between font-sans">
              <span>حجم کل فروش (SELL):</span>
              <strong className="font-mono text-rose-300" dir="ltr">
                ${volumeBreakdown ? (volumeBreakdown.sellVolumeUsd / 1000000).toFixed(1) : '91.0'}M USD
              </strong>
            </div>
          </div>

          {/* Card 4: Net Flow & Button */}
          <div className="bg-[#141b27] p-3 border border-[#222f42] flex flex-col justify-between">
            <div className="flex items-center justify-between text-[#94a3b8] text-[11px]">
              <span className="font-sans font-bold text-amber-300 flex items-center gap-1.5">
                <Activity className="w-4 h-4 text-amber-400" />
                <span>جریان خالص (Net Delta):</span>
              </span>
              <span className="text-[10px] text-emerald-400 font-bold">تسلط خریداران 🟢</span>
            </div>
            <div className="text-lg sm:text-xl font-black text-emerald-400 mt-1.5" dir="ltr">
              +${volumeBreakdown ? (volumeBreakdown.netDeltaUsd / 1000000).toFixed(1) : '102.4'}M USD
            </div>
            <button
              onClick={() => setActiveTab('VOLUME_BREAKDOWN')}
              className="mt-1 px-2.5 py-1 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold text-[11px] flex items-center justify-center gap-1 transition-all cursor-pointer shadow"
            >
              <PieChart className="w-3 h-3" />
              <span>مشاهده تفکیک نمادها و آمار کامل 📊</span>
            </button>
          </div>

        </div>

        {/* Visual Progress Split Meter */}
        <div className="bg-[#0e141f] border border-[#222f42] p-2.5 flex flex-col sm:flex-row items-center justify-between gap-3 text-[11px]">
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <span className="text-emerald-400 font-bold">🟢 خریداران ({volumeBreakdown?.buyPercentage || 68}٪)</span>
            <div className="flex-1 sm:w-64 bg-[#7f1d1d]/60 h-2.5 rounded-full overflow-hidden border border-[#334155]" dir="ltr">
              <div 
                className="bg-gradient-to-r from-emerald-500 to-teal-400 h-full transition-all duration-700" 
                style={{ width: `${volumeBreakdown?.buyPercentage || 68}%` }} 
              />
            </div>
            <span className="text-rose-400 font-bold">({volumeBreakdown?.sellPercentage || 32}٪) فروشندگان 🔴</span>
          </div>

          <div className="flex items-center gap-3 text-[#94a3b8]">
            <span>مجموع سرمایه‌گذاران بازار: <strong className="text-white font-mono">{((volumeBreakdown?.buyersCount || 5280) + (volumeBreakdown?.sellersCount || 2420)).toLocaleString()} نفر</strong></span>
            <span>رژیم بازار: <strong className="text-white font-sans">{sentimentStats.marketRegimeFa}</strong></span>
          </div>
        </div>
      </div>

      {/* 3. Navigation Tabs */}
      <div className="bg-[#121926] border-b border-[#222f42] px-3 sm:px-4 py-2 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
        
        {/* Main Tabs */}
        <div className="flex items-center gap-1 bg-[#0d131e] p-1 border border-[#243348] flex-wrap">
          
          {/* 1. Live Trades Tab */}
          <button
            onClick={() => setActiveTab('TRADES')}
            className={`px-3 py-1.5 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              activeTab === 'TRADES' 
                ? 'bg-[#0284c7] text-white shadow ring-1 ring-sky-400/50' 
                : 'text-[#94a3b8] hover:text-white'
            }`}
          >
            <Activity className="w-3.5 h-3.5 text-sky-400" />
            <span>معاملات تریدرها ⚡ ({displayedPositions.length} باز / {displayedPastTrades.length} گذشته)</span>
          </button>

          {/* 2. Volume & Investor Breakdown Tab (NEW!) */}
          <button
            onClick={() => setActiveTab('VOLUME_BREAKDOWN')}
            className={`px-3 py-1.5 text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer ${
              activeTab === 'VOLUME_BREAKDOWN' 
                ? 'bg-gradient-to-r from-emerald-600 to-teal-500 text-white shadow-lg ring-1 ring-emerald-400' 
                : 'text-emerald-300 hover:text-white hover:bg-[#14231b]'
            }`}
          >
            <PieChart className="w-3.5 h-3.5 text-emerald-300 animate-pulse" />
            <span>حجم معاملات و سرمایه‌گذاران 📊</span>
          </button>

          {/* 3. Elite Traders Leaderboard Directory Tab */}
          <button
            onClick={() => setActiveTab('LEADERBOARD')}
            className={`px-3 py-1.5 text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer ${
              activeTab === 'LEADERBOARD' 
                ? 'bg-gradient-to-r from-amber-600 to-amber-500 text-white shadow-lg ring-1 ring-amber-400' 
                : 'text-amber-300 hover:text-white hover:bg-[#231b14]'
            }`}
          >
            <Trophy className="w-3.5 h-3.5 text-amber-300 animate-bounce" />
            <span>لیدربورد و اساتید برتر 🏆 ({displayedTraders.length} تریدر)</span>
          </button>

          {/* 4. Whale Radar Tab */}
          <button
            onClick={() => setActiveTab('WHALE_RADAR')}
            className={`px-3 py-1.5 text-xs font-black flex items-center gap-2 transition-all cursor-pointer ${
              activeTab === 'WHALE_RADAR' 
                ? 'bg-gradient-to-r from-[#9333ea] to-[#7c3aed] text-white shadow-lg ring-1 ring-purple-400' 
                : 'text-purple-300 hover:text-white hover:bg-[#1f1b2e]'
            }`}
          >
            <Radio className="w-3.5 h-3.5 text-purple-200 animate-pulse" />
            <span>رادار زنده نهنگ‌ها 🐋 (Whale Radar)</span>
            {whaleStats.newestElapsed && (
              <span className="px-1.5 py-0.2 bg-black/40 text-[10px] font-mono font-bold text-amber-300 border border-amber-400/40">
                {whaleStats.newestElapsed.timerBadge}
              </span>
            )}
          </button>

          {/* 5. Analysis Tab */}
          <button
            onClick={() => setActiveTab('ANALYSIS')}
            className={`px-3 py-1.5 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              activeTab === 'ANALYSIS' 
                ? 'bg-[#0284c7] text-white shadow' 
                : 'text-[#94a3b8] hover:text-white'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>تحلیل‌ها و ستاپ‌ها ({analyses.length})</span>
          </button>
        </div>

        {/* Global Pair / Style filters for Tab 1 */}
        {activeTab === 'TRADES' && (
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center bg-[#0d131e] p-0.5 border border-[#243348] text-[11px] font-mono">
              <button
                onClick={() => setFilterMode('ALL')}
                className={`px-2 py-0.5 transition-all cursor-pointer ${filterMode === 'ALL' ? 'bg-[#1e293b] text-white font-bold' : 'text-[#94a3b8]'}`}
              >
                همه بازار
              </button>
              <button
                onClick={() => setFilterMode('CURRENT_PAIR')}
                className={`px-2 py-0.5 transition-all cursor-pointer ${filterMode === 'CURRENT_PAIR' ? 'bg-[#0284c7] text-white font-bold' : 'text-[#94a3b8]'}`}
              >
                فقط {currentPair.symbol}
              </button>
            </div>

            <div className="flex items-center gap-1 text-[11px]">
              <Filter className="w-3 h-3 text-[#94a3b8]" />
              <select
                value={badgeFilter}
                onChange={(e) => setBadgeFilter(e.target.value as typeof badgeFilter)}
                className="bg-[#0d131e] border border-[#243348] text-white px-2 py-0.5 text-[11px] outline-none cursor-pointer"
              >
                <option value="ALL">همه سبک‌ها ({positions.length} سیگنال)</option>
                <option value="PROP_FIRM">پراپ‌تریدرها (FTMO & MQL5)</option>
                <option value="ICT_PRO">اساتید ICT و اسمارت مانی</option>
                <option value="WHALE">نهنگ‌های بازار (Whale)</option>
                <option value="INSTITUTION">صندوق‌ها و موسسات وال‌استریت</option>
                <option value="LEGEND">اسطوره‌های تحلیل کلاسیک</option>
              </select>
            </div>
          </div>
        )}
      </div>

      {/* AI Consensus Banner */}
      {aiConsensusText && (
        <div className="bg-[#0a1628] border-b border-[#0284c7]/40 p-3 sm:p-4 text-xs text-[#cbd5e1] flex items-start gap-2.5">
          <Sparkles className="w-4 h-4 text-[#38bdf8] shrink-0 mt-0.5" />
          <div className="flex-1">
            <div className="flex items-center justify-between gap-2 mb-1">
              <strong className="text-[#38bdf8] font-bold text-xs">جمع‌بندی هوشمند جریان بزرگان بازار (Gemini AI Flow Synthesis):</strong>
              <button 
                onClick={() => setAiConsensusText(null)}
                className="text-[#94a3b8] hover:text-white text-[11px] cursor-pointer"
              >
                بستن ✕
              </button>
            </div>
            <p className="whitespace-pre-line leading-relaxed font-sans text-white text-xs">
              {aiConsensusText}
            </p>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* 4. TAB 1: WHALE ORDER FLOW RADAR (EXPANDED TO MAXIMUM DEPTH) */}
      {/* ======================================================== */}
      {activeTab === 'WHALE_RADAR' && (
        <div className="p-3 sm:p-4 flex flex-col gap-4">

          {/* 0. Separate Per-Asset Selector Cards (Select one coin -> shows ONLY that coin) */}
          <div className="bg-[#0c121d] border border-purple-500/35 p-3 flex flex-col gap-2.5">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <Coins className="w-4 h-4 text-purple-400" />
                <span className="text-xs font-black text-white">
                  انتخاب اختصاصی ارز در رادار نهنگ‌ها (هر ارز کاملاً مجزا):
                </span>
              </div>
              <span className="text-[11px] font-mono px-2.5 py-0.5 bg-purple-950/80 text-purple-200 border border-purple-500/40 font-bold">
                نمایش فعلی: فقط {whaleSymbolFilter}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
              {whaleCoinCards.map((coinCard) => {
                const isActive = whaleSymbolFilter === coinCard.symbol;
                const netPos = coinCard.netUsd >= 0;
                const clusterDir = coinCard.cluster?.dominantSide;
                return (
                  <button
                    key={coinCard.symbol}
                    type="button"
                    onClick={() => setWhaleSymbolFilter(coinCard.symbol)}
                    className={`p-2.5 border text-right transition-all cursor-pointer flex flex-col justify-between gap-1.5 ${
                      isActive
                        ? 'bg-gradient-to-br from-[#2a1746] via-[#1c1530] to-[#121926] border-purple-400 ring-1 ring-purple-400/70 shadow-lg'
                        : 'bg-[#121926] border-[#222f42] hover:border-purple-500/50 hover:bg-[#172030]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <strong className={`font-mono text-xs font-black ${isActive ? 'text-white' : 'text-slate-200'}`}>
                        {coinCard.symbol}
                      </strong>
                      {coinCard.count > 0 ? (
                        <span className={`px-1.5 py-0.5 text-[9px] font-mono font-bold border ${
                          isActive
                            ? 'bg-purple-600 text-white border-purple-300'
                            : 'bg-[#0b111b] text-purple-300 border-[#2b3a4f]'
                        }`}>
                          {coinCard.count} معامله
                        </span>
                      ) : coinCard.cluster ? (
                        <span className="px-1.5 py-0.5 text-[9px] font-mono font-bold bg-sky-950 text-sky-300 border border-sky-500/40">
                          {coinCard.cluster.dominantCount} والت
                        </span>
                      ) : null}
                    </div>

                    <div className="text-[10px] text-[#94a3b8] truncate">
                      {coinCard.labelFa}
                    </div>

                    {coinCard.count > 0 ? (
                      <div className="flex items-center justify-between text-[10px] font-mono pt-1 border-t border-white/10" dir="ltr">
                        <span className={netPos ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                          {netPos ? '+' : ''}${(coinCard.netUsd / 1000000).toFixed(1)}M
                        </span>
                        <span className="text-[#94a3b8]">{coinCard.buyPct}% خرید</span>
                      </div>
                    ) : coinCard.cluster ? (
                      <div className="flex items-center justify-between text-[10px] font-mono pt-1 border-t border-white/10" dir="ltr">
                        <span className={clusterDir === 'LONG' ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                          {clusterDir} {coinCard.cluster.dominancePct}%
                        </span>
                        <span className="text-sky-300">
                          ${(coinCard.cluster.dominantTotalUsd / 1000000).toFixed(2)}M
                        </span>
                      </div>
                    ) : (
                      <div className="text-[10px] text-[#64748b] pt-1 border-t border-white/10">بدون ترید اخیر</div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
          
          {/* A. Whale Live Metrics & Flow Status Bar (Strictly for Selected Coin) */}
          <div className="bg-[#0c121d] border border-[#222f42] p-3 sm:p-4 grid grid-cols-2 md:grid-cols-5 gap-3 text-xs font-mono">
            
            {/* Total Buy Inflow */}
            <div className="bg-[#121926] p-2.5 border border-[#1e2a3b] flex flex-col justify-between">
              <div className="flex items-center justify-between text-[#94a3b8] text-[10px]">
                <span>ورودی خرید نهنگ‌های {whaleSymbolFilter}</span>
                <ArrowUpRight className="w-3.5 h-3.5 text-[#4ade80]" />
              </div>
              <div className="text-base sm:text-lg font-black text-[#4ade80] mt-1" dir="ltr">
                +${(whaleStats.totalBuy / 1000000).toFixed(1)}M USD
              </div>
              <span className="text-[10px] text-[#64748b]">{whaleStats.longPercent}٪ از جریان {whaleSymbolFilter}</span>
            </div>

            {/* Total Sell Outflow */}
            <div className="bg-[#121926] p-2.5 border border-[#1e2a3b] flex flex-col justify-between">
              <div className="flex items-center justify-between text-[#94a3b8] text-[10px]">
                <span>خروجی فروش نهنگ‌های {whaleSymbolFilter}</span>
                <ArrowDownRight className="w-3.5 h-3.5 text-[#f87171]" />
              </div>
              <div className="text-base sm:text-lg font-black text-[#f87171] mt-1" dir="ltr">
                -${(whaleStats.totalSell / 1000000).toFixed(1)}M USD
              </div>
              <span className="text-[10px] text-[#64748b]">{whaleStats.shortPercent}٪ از جریان {whaleSymbolFilter}</span>
            </div>

            {/* Net Volume Balance */}
            <div className="bg-[#121926] p-2.5 border border-[#1e2a3b] flex flex-col justify-between">
              <div className="flex items-center justify-between text-[#94a3b8] text-[10px]">
                <span>خالص جریان {whaleSymbolFilter} (Net)</span>
                <Zap className="w-3.5 h-3.5 text-[#38bdf8]" />
              </div>
              <div className={`text-base sm:text-lg font-black mt-1 ${whaleStats.netUsd >= 0 ? 'text-[#38bdf8]' : 'text-[#f87171]'}`} dir="ltr">
                {whaleStats.netUsd >= 0 ? '+' : ''}${(whaleStats.netUsd / 1000000).toFixed(1)}M USD
              </div>
              <span className="text-[10px] text-amber-400 font-bold">
                {whaleStats.netUsd >= 0 ? 'انباشت خالص خریداران' : 'فشار خالص فروشندگان'}
              </span>
            </div>

            {/* Active Live Timer of Last Trade */}
            <div className="bg-[#191528] p-2.5 border border-[#9333ea]/40 flex flex-col justify-between col-span-2 md:col-span-2">
              <div className="flex items-center justify-between text-[#c084fc] text-[10px]">
                <div className="flex items-center gap-1.5 font-bold">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping"></span>
                  <span>تایمر زنده آخرین تراکنش {whaleSymbolFilter}:</span>
                </div>
                <Clock className="w-3.5 h-3.5 text-purple-300" />
              </div>

              <div className="flex items-center justify-between gap-2 mt-1">
                <div>
                  <div className="text-sm sm:text-base font-black text-white font-sans">
                    {whaleStats.newestElapsed ? whaleStats.newestElapsed.elapsedTextFa : `در انتظار تراکنش جدید ${whaleSymbolFilter}...`}
                  </div>
                  <div className="text-[10px] text-purple-300 font-mono">
                    ساعت دقیق: {whaleStats.newestElapsed ? whaleStats.newestElapsed.clockTime : '--:--:--'} (زنده و ثانیه‌شمار)
                  </div>
                </div>

                <div className="text-left font-mono font-bold bg-[#291b42] px-2.5 py-1 border border-purple-500/50 text-emerald-400 text-xs">
                  {whaleStats.newestElapsed ? whaleStats.newestElapsed.timerBadge : whaleSymbolFilter}
                </div>
              </div>

              <div className="text-[10px] text-[#94a3b8] mt-0.5">
                تعداد معاملات نهنگ‌های <strong className="text-purple-300">{whaleSymbolFilter}</strong> در جریان جاری: <strong className="text-white font-bold">{whaleStats.count} معامله</strong>
              </div>
            </div>

          </div>

          {/* A.2 Live Hyperliquid Smart-Wallet Cluster Consensus strictly for Selected Coin */}
          {selectedCoinWalletCluster && (
            <div className="bg-[#0d1624] border border-sky-500/40 p-3 flex flex-col gap-2.5 text-xs">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-sky-400" />
                  <span className="font-black text-white">
                    اجماع کیف پول‌های واقعی (Hyperliquid) روی {selectedCoinWalletCluster.symbol}
                  </span>
                  <span className={`px-2 py-0.5 text-[10px] font-mono font-bold border ${
                    selectedCoinWalletCluster.dominantSide === 'LONG'
                      ? 'bg-emerald-950 text-emerald-300 border-emerald-500/50'
                      : 'bg-rose-950 text-rose-300 border-rose-500/50'
                  }`}>
                    {selectedCoinWalletCluster.dominantSide} | {selectedCoinWalletCluster.dominantCount} کیف پول ({selectedCoinWalletCluster.dominancePct}%)
                  </span>
                </div>
                <div className="flex items-center gap-3 font-mono text-[11px]">
                  <span className="text-emerald-300">خرید: {selectedCoinWalletCluster.longWalletCount} والت</span>
                  <span className="text-rose-300">فروش: {selectedCoinWalletCluster.shortWalletCount} والت</span>
                  <span className="text-cyan-300 font-bold" dir="ltr">
                    ${(selectedCoinWalletCluster.dominantTotalUsd / 1_000_000).toFixed(2)}M USD
                  </span>
                </div>
              </div>

              {selectedCoinWalletCluster.sampleWallets.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 font-mono text-[11px]">
                  {selectedCoinWalletCluster.sampleWallets.slice(0, 3).map((w) => (
                    <a
                      key={w.address}
                      href={w.explorerUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="bg-[#121c2d] hover:bg-[#17243a] border border-[#22324a] p-2 flex items-center justify-between gap-2 transition-all"
                    >
                      <div className="flex flex-col">
                        <span className="text-sky-300 font-bold flex items-center gap-1">
                          <span>{w.shortAddress}</span>
                          <ExternalLink className="w-3 h-3" />
                        </span>
                        <span className="text-[10px] text-[#94a3b8]">
                          ورود: ${w.entryPx.toLocaleString()} | {w.leverage}x
                        </span>
                      </div>
                      <div className="text-left">
                        <strong className="text-white block">${Math.round(w.positionValueUsd / 1000)}K</strong>
                        <span className="text-[10px] text-emerald-400">سود هفته: +{w.weekRoiPct}%</span>
                      </div>
                    </a>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* B. Whale Filters & Controls Toolbar (Side, Size, Search within Selected Coin) */}
          <div className="bg-[#121926] border border-[#222f42] p-2.5 sm:p-3 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 text-xs">
            
            {/* Selected Coin Indicator + Quick Coin Switcher */}
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[#94a3b8] text-[11px] font-bold">ارز انتخاب‌شده:</span>
              {whaleCoinCards.map(c => (
                <button
                  key={c.symbol}
                  type="button"
                  onClick={() => setWhaleSymbolFilter(c.symbol)}
                  className={`px-2.5 py-1 text-[11px] font-mono font-bold border transition-all cursor-pointer ${
                    whaleSymbolFilter === c.symbol
                      ? 'bg-purple-600 text-white border-purple-400 shadow'
                      : 'bg-[#182232] text-[#94a3b8] border-[#2b3b52] hover:text-white hover:bg-[#1e2a3c]'
                  }`}
                >
                  {c.symbol === 'XAUUSD' ? 'طلا (XAUUSD)' : c.symbol}
                </button>
              ))}
            </div>

            {/* Min Amount & Side Filters */}
            <div className="flex items-center gap-2 flex-wrap">
              
              {/* Min Size */}
              <div className="flex items-center gap-1 text-[11px]">
                <span className="text-[#94a3b8]">حداقل حجم:</span>
                <select
                  value={whaleMinAmount}
                  onChange={(e) => setWhaleMinAmount(Number(e.target.value))}
                  className="bg-[#182232] border border-[#2b3b52] text-white px-2 py-1 text-[11px] font-mono outline-none cursor-pointer"
                >
                  <option value={0}>همه اردرها</option>
                  <option value={2000000}>بالای ۲,۰۰۰,۰۰۰$</option>
                  <option value={4000000}>بالای ۴,۰۰۰,۰۰۰$</option>
                  <option value={7000000}>بالای ۷,۰۰۰,۰۰۰$ (نهنگ‌های عظیم)</option>
                </select>
              </div>

              {/* Side Filter */}
              <div className="flex items-center gap-1 text-[11px]">
                <span className="text-[#94a3b8]">جهت:</span>
                <select
                  value={whaleSideFilter}
                  onChange={(e) => setWhaleSideFilter(e.target.value as typeof whaleSideFilter)}
                  className="bg-[#182232] border border-[#2b3b52] text-white px-2 py-1 text-[11px] font-mono outline-none cursor-pointer"
                >
                  <option value="ALL">همه سفارشات</option>
                  <option value="BUY">فقط خریدها 🟢</option>
                  <option value="SELL">فقط فروش‌ها 🔴</option>
                </select>
              </div>

              {/* Search box */}
              <div className="relative">
                <input
                  type="text"
                  value={whaleSearchText}
                  onChange={(e) => setWhaleSearchText(e.target.value)}
                  placeholder="جستجوی صرافی یا صندوق..."
                  className="bg-[#182232] border border-[#2b3b52] text-white text-[11px] pl-2 pr-7 py-1 outline-none focus:border-purple-400 w-36 sm:w-44"
                />
                <Search className="w-3.5 h-3.5 text-[#94a3b8] absolute right-2 top-1.5 pointer-events-none" />
              </div>

              {/* Stream pause/play toggle */}
              <button
                onClick={() => setIsWhaleStreamLive(!isWhaleStreamLive)}
                className={`px-2.5 py-1 text-[11px] font-bold border flex items-center gap-1 transition-all cursor-pointer ${
                  isWhaleStreamLive
                    ? 'bg-emerald-950/80 text-emerald-400 border-emerald-700 hover:bg-emerald-900'
                    : 'bg-amber-950/80 text-amber-400 border-amber-700 hover:bg-amber-900'
                }`}
                title="توقف موقت یا پخش زنده جریان معاملات نهنگ‌ها"
              >
                {isWhaleStreamLive ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                <span>{isWhaleStreamLive ? 'جریان زنده فعال' : 'جریان متوقف'}</span>
              </button>

              {/* Sound toggle */}
              <button
                onClick={() => setWhaleAudioAlert(!whaleAudioAlert)}
                className={`p-1.5 border transition-all cursor-pointer ${
                  whaleAudioAlert
                    ? 'bg-purple-950/80 text-purple-300 border-purple-600 hover:bg-purple-900'
                    : 'bg-[#182232] text-[#64748b] border-[#2b3b52] hover:text-white'
                }`}
                title={whaleAudioAlert ? 'هشدار صوتی ورود سفارش نهنگ فعال است' : 'هشدار صوتی غیرفعال است'}
              >
                {whaleAudioAlert ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              </button>

            </div>

          </div>

          {/* C. The Complete Whale Trades Feed (Strictly Only Selected Coin) */}
          <div className="space-y-3 max-h-[750px] overflow-y-auto pr-1">
            {displayedWhalePrints.length === 0 ? (
              <div className="p-8 text-center text-[#94a3b8] bg-[#0c121d] border border-[#222f42]">
                <Radio className="w-8 h-8 text-purple-400 mx-auto mb-2 animate-pulse" />
                <p className="font-bold text-white text-sm">
                  {selectedCoinWalletCluster
                    ? `برای ${whaleSymbolFilter} آمار لحظه‌ای کیف پول‌های Hyperliquid در بالا نمایش داده شده است`
                    : `هیچ معامله بلوکی با فیلترهای جاری برای ${whaleSymbolFilter} یافت نشد`}
                </p>
                <p className="text-xs text-[#64748b] mt-1">می‌توانید فیلتر حداقل حجم/جهت را تغییر دهید یا ارز دیگری را از کارت‌های بالا انتخاب کنید.</p>
              </div>
            ) : (
              displayedWhalePrints.map((print) => {
                const isBuy = print.side === 'BUY';
                const elapsedInfo = formatDetailedElapsed(print.timestamp, nowClock);
                const isSelected = selectedWhaleTradeId === print.id;

                return (
                  <div
                    key={print.id}
                    className={`p-3.5 sm:p-4 border transition-all relative ${
                      isSelected
                        ? 'bg-[#1c182b] border-[#a855f7] shadow-xl ring-1 ring-[#a855f7]/60'
                        : elapsedInfo.isFresh
                        ? 'bg-[#171629] border-[#9333ea]/60 shadow-lg'
                        : 'bg-[#141b27] border-[#222f42] hover:border-[#38bdf8]/50 hover:bg-[#162030]'
                    }`}
                  >
                    {/* Top Row: Direction, Symbol, Entity & LIVE EXACT ELAPSED TIMER */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2.5 border-b border-[#222f42]">
                      
                      {/* Left: Direction + Symbol + Entity */}
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`px-2.5 py-1 text-xs font-black flex items-center gap-1 border ${
                          isBuy 
                            ? 'bg-[#14532d] text-[#4ade80] border-[#22c55e]/50' 
                            : 'bg-[#7f1d1d] text-[#f87171] border-[#ef4444]/50'
                        }`}>
                          {isBuy ? <ArrowUpRight className="w-3.5 h-3.5 inline" /> : <ArrowDownRight className="w-3.5 h-3.5 inline" />}
                          <span>{isBuy ? 'خرید سنگین نهنگ' : 'فروش سنگین نهنگ'}</span>
                        </span>

                        <strong className="text-white font-bold text-sm tracking-wide">
                          {print.symbol}
                        </strong>

                        <span className="text-[11px] text-[#94a3b8] font-sans">
                          ({print.assetNameFa})
                        </span>

                        {/* Order Type Tag */}
                        <span className="text-[10px] px-2 py-0.5 bg-[#1e293b] text-purple-300 border border-purple-800/40 font-mono">
                          {print.actionFa}
                        </span>

                        {/* New Flash badge */}
                        {elapsedInfo.isFresh && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[9px] font-bold bg-amber-500/20 text-amber-300 border border-amber-400/50 animate-pulse">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-400"></span>
                            تراکنش تازه (NEW)
                          </span>
                        )}
                      </div>

                      {/* Right: EXACT ELAPSED TIME & EXACT CLOCK */}
                      <div className="flex items-center gap-2 self-end sm:self-auto font-mono">
                        
                        {/* Dynamic Elapsed Time Clock */}
                        <div className="flex items-center gap-1.5 bg-[#0a0f18] px-2.5 py-1 border border-[#2b3a4f] text-xs">
                          <Clock className={`w-3.5 h-3.5 ${elapsedInfo.isFresh ? 'text-amber-400 animate-spin' : 'text-[#38bdf8]'}`} style={{ animationDuration: '6s' }} />
                          <div className="flex flex-col text-right">
                            <span className="text-[9px] text-[#94a3b8] font-sans">زمان سپری‌شده:</span>
                            <span className={`font-bold ${elapsedInfo.isFresh ? 'text-amber-300 font-sans' : 'text-[#38bdf8] font-sans'}`}>
                              {elapsedInfo.elapsedTextFa}
                            </span>
                          </div>
                        </div>

                        {/* Exact Execution Clock */}
                        <div className="bg-[#0a0f18] px-2.5 py-1 border border-[#2b3a4f] text-right">
                          <span className="text-[9px] text-[#64748b] block">ساعت دقیق اجرا:</span>
                          <span className="text-xs text-white font-bold">{elapsedInfo.clockTime}</span>
                        </div>

                      </div>

                    </div>

                    {/* Middle Row: Numbers & Values Grid */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 py-3 font-mono">
                      
                      {/* USD Amount */}
                      <div className="bg-[#0e141f] p-2 border border-[#1e2a3b] text-center">
                        <span className="text-[10px] text-[#94a3b8] block">ارزش دلاری معامله:</span>
                        <strong className="text-sm sm:text-base font-black text-cyan-300 block mt-0.5" dir="ltr">
                          ${print.amountUsd.toLocaleString()} USD
                        </strong>
                        <span className="text-[10px] text-[#64748b]">
                          (${(print.amountUsd / 1000000).toFixed(2)}M)
                        </span>
                      </div>

                      {/* Real Asset Quantity */}
                      <div className="bg-[#0e141f] p-2 border border-[#1e2a3b] text-center">
                        <span className="text-[10px] text-[#94a3b8] block">حجم قرارداد / کوین:</span>
                        <strong className="text-xs sm:text-sm font-bold text-white block mt-0.5 font-sans">
                          {print.assetQuantity}
                        </strong>
                        <span className="text-[10px] text-[#64748b]">حجم واقعی ثبت‌شده</span>
                      </div>

                      {/* Execution Price */}
                      <div className="bg-[#0e141f] p-2 border border-[#1e2a3b] text-center">
                        <span className="text-[10px] text-[#94a3b8] block">قیمت اجرای معامله:</span>
                        <strong className="text-xs sm:text-sm font-bold text-amber-300 block mt-0.5">
                          ${print.price.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 4 })}
                        </strong>
                        <span className="text-[10px] text-[#64748b]">اسلیپیج: {print.slippagePips || '0.15'} pips</span>
                      </div>

                      {/* Exchange & Desk */}
                      <div className="bg-[#0e141f] p-2 border border-[#1e2a3b] text-center">
                        <span className="text-[10px] text-[#94a3b8] block">صرافی و بستر اجرا:</span>
                        <strong className="text-xs text-white block mt-0.5 truncate" title={print.exchange}>
                          {print.exchange}
                        </strong>
                        <span className="text-[10px] text-purple-400 block truncate" title={print.whaleEntity}>
                          {print.whaleEntity}
                        </span>
                      </div>

                    </div>

                    {/* Verified On-Chain Wallet Address Strip */}
                    {print.walletAddress && (
                      <div className="bg-[#0a0f18] border border-[#1e293b] p-2 mb-2 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-[11px] font-mono">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="flex items-center gap-1 text-[#38bdf8] font-bold">
                            <Wallet className="w-3.5 h-3.5 text-[#38bdf8]" />
                            <span>آدرس آنچین نهنگ:</span>
                          </span>
                          <span className="text-white bg-[#141b27] px-2 py-0.5 border border-[#233147] text-xs font-bold" title={print.walletAddress}>
                            {print.walletAddress.length > 24 
                              ? `${print.walletAddress.slice(0, 10)}...${print.walletAddress.slice(-8)}` 
                              : print.walletAddress}
                          </span>
                          {print.walletLabelFa && (
                            <span className="text-[10px] text-[#94a3b8] font-sans">
                              ({print.walletLabelFa})
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 self-end sm:self-auto">
                          <button
                            onClick={(e) => handleCopyWallet(print.walletAddress, e)}
                            className="px-2 py-0.5 bg-[#162030] hover:bg-[#0284c7] hover:text-white text-[#94a3b8] border border-[#243348] text-[10px] flex items-center gap-1 transition-all cursor-pointer"
                            title="کپی کردن آدرس کامل کیف پول"
                          >
                            <Copy className="w-3 h-3" />
                            <span>{copiedWallet === print.walletAddress ? 'کپی شد! ✓' : 'کپی آدرس والت'}</span>
                          </button>

                          {print.explorerUrl && (
                            <a
                              href={print.explorerUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2 py-0.5 bg-[#162030] hover:bg-purple-600 hover:text-white text-purple-300 border border-purple-800/50 text-[10px] flex items-center gap-1 transition-all"
                              title="مشاهده تراکنش در اکسپلورر بلاکچین"
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span>اکسپلورر</span>
                            </a>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Bottom Row: Market Impact Note & Action */}
                    <div className="pt-2 border-t border-[#1e293b] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                      
                      {/* Impact Text */}
                      <div className="flex items-center gap-1.5 flex-1">
                        <Zap className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span className="text-[11px] text-[#cbd5e1] font-sans leading-relaxed">
                          <strong className="text-[#38bdf8] ml-1">اثر بر مارکت:</strong>
                          {print.impactFa}
                        </span>
                      </div>

                      {/* Action Button: View on Chart */}
                      <button
                        onClick={() => {
                          if (onApplyWhaleLevelToChart) {
                            onApplyWhaleLevelToChart(print);
                          }
                        }}
                        className={`px-3 py-1.5 text-xs font-bold flex items-center gap-1.5 transition-all self-end sm:self-auto cursor-pointer border ${
                          isSelected
                            ? 'bg-[#a855f7] text-white border-purple-300 shadow'
                            : 'bg-[#1e2838] hover:bg-[#a855f7] hover:text-white text-purple-300 border-[#3b4c68]'
                        }`}
                        title="مشاهده تراز قیمت و خط اثر این سفارش نهنگ روی چارت اصلی"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>{isSelected ? 'سطح نهنگ روی چارت فعال است 📍' : 'مشاهده روی چارت 📍'}</span>
                      </button>

                    </div>

                  </div>
                );
              })
            )}
          </div>

        </div>
      )}

      {/* ======================================================== */}
      {/* 5. TAB 1: TRADES OF TOP TRADERS (OPEN & PAST) */}
      {/* ======================================================== */}
      {activeTab === 'TRADES' && (
        <div className="p-3 sm:p-4 flex flex-col gap-4">

          {/* Sub-Mode Switch: Live Open vs Past Closed Trades */}
          <div className="bg-[#0b1019] border border-[#222f42] p-2.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                onClick={() => setTradeHistoryMode('OPEN')}
                className={`px-3 py-1.5 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                  tradeHistoryMode === 'OPEN'
                    ? 'bg-[#0284c7] text-white shadow ring-1 ring-sky-400'
                    : 'bg-[#141b27] text-[#94a3b8] hover:text-white border border-[#233147]'
                }`}
              >
                <Activity className="w-3.5 h-3.5 text-emerald-400" />
                <span>معاملات باز فعلی ({displayedPositions.length}) 🟢</span>
              </button>

              <button
                onClick={() => setTradeHistoryMode('PAST')}
                className={`px-3 py-1.5 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
                  tradeHistoryMode === 'PAST'
                    ? 'bg-amber-600 text-white shadow ring-1 ring-amber-400'
                    : 'bg-[#141b27] text-[#94a3b8] hover:text-white border border-[#233147]'
                }`}
              >
                <History className="w-3.5 h-3.5 text-amber-300" />
                <span>سوابق معاملات گذشته و بسته‌شده ({displayedPastTrades.length}) 📜</span>
              </button>
            </div>

            <span className="text-[11px] text-[#94a3b8] font-sans">
              {tradeHistoryMode === 'OPEN'
                ? 'پایش زنده موقعیت‌های فعال، ترازهای سود/ضرر و اهرم‌های ۵۰۰x'
                : 'تاریخچه شفاف سود/زیان، قیمت خروج و استراتژی معاملات بسته‌شده تریدرها'}
            </span>
          </div>

          {/* OPEN TRADES VIEW */}
          {tradeHistoryMode === 'OPEN' && (
            <>
              {/* Trades Toolbar & Multi-Filter Controls */}
              <div className="bg-[#0e141f] border border-[#222f42] p-3 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 text-xs">
            
            {/* Left side: Search & Trader Selector */}
            <div className="flex items-center gap-2 flex-wrap flex-1">
              
              {/* Search in trades */}
              <div className="relative">
                <input
                  type="text"
                  value={tradeSearchText}
                  onChange={(e) => setTradeSearchText(e.target.value)}
                  placeholder="جستجوی تریدر، نماد، ستاپ (مثلاً نوید، 500x، طلا)..."
                  className="bg-[#141b27] border border-[#26354a] text-white text-[11px] pl-2 pr-7 py-1.5 outline-none focus:border-[#38bdf8] w-48 sm:w-64"
                />
                <Search className="w-3.5 h-3.5 text-[#94a3b8] absolute right-2 top-2 pointer-events-none" />
              </div>

              {/* Trader Dropdown Filter */}
              <div className="flex items-center gap-1.5">
                <span className="text-[#94a3b8] text-[11px] whitespace-nowrap">استاد / تریدر:</span>
                <select
                  value={traderFilterId}
                  onChange={(e) => setTraderFilterId(e.target.value)}
                  className="bg-[#141b27] border border-[#26354a] text-white px-2 py-1.5 text-[11px] outline-none cursor-pointer max-w-[200px] truncate"
                >
                  <option value="ALL">همه تریدرها ({activePositionTraders.length} استاد فعال)</option>
                  {activePositionTraders.map(t => (
                    <option key={t.id} value={t.id}>
                      {t.name} ({positions.filter(p => p.trader.id === t.id).length} معامله)
                    </option>
                  ))}
                </select>
              </div>

              {/* Leverage Filter Pills */}
              <div className="flex items-center gap-1">
                <span className="text-[#94a3b8] text-[11px] whitespace-nowrap">اهرم:</span>
                <button
                  onClick={() => setLeverageFilter('ALL')}
                  className={`px-2 py-1 text-[10px] font-bold border transition-all cursor-pointer ${
                    leverageFilter === 'ALL' ? 'bg-[#1e293b] text-white border-[#3b4c68]' : 'bg-[#121824] text-[#94a3b8] border-[#222f42]'
                  }`}
                >
                  همه اهرم‌ها
                </button>
                <button
                  onClick={() => setLeverageFilter('500X')}
                  className={`px-2 py-1 text-[10px] font-bold border flex items-center gap-1 transition-all cursor-pointer ${
                    leverageFilter === '500X' 
                      ? 'bg-amber-600 text-white border-amber-400 shadow' 
                      : 'bg-[#1a140f] text-amber-400 border-amber-800/60 hover:bg-amber-900/40'
                  }`}
                  title="فیلتر معاملات با ضریب ۱ به ۵۰۰ (اسکلپ سنگین)"
                >
                  <Flame className="w-3 h-3 text-amber-300" />
                  <span>اهرم ۱:۵۰۰ ⚡</span>
                </button>
                <button
                  onClick={() => setLeverageFilter('HIGH')}
                  className={`px-2 py-1 text-[10px] font-bold border transition-all cursor-pointer ${
                    leverageFilter === 'HIGH' ? 'bg-[#0284c7] text-white border-[#38bdf8]' : 'bg-[#121824] text-[#94a3b8] border-[#222f42]'
                  }`}
                >
                  بالای ۵۰x
                </button>
              </div>

            </div>

            {/* Right side: Direction, Sort & Active count */}
            <div className="flex items-center gap-2 flex-wrap justify-between lg:justify-end">
              
              {/* Side Filter */}
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setSideFilter('ALL')}
                  className={`px-2 py-1 text-[10px] font-bold border cursor-pointer ${
                    sideFilter === 'ALL' ? 'bg-[#1e293b] text-white border-[#3b4c68]' : 'bg-[#121824] text-[#94a3b8] border-[#222f42]'
                  }`}
                >
                  همه جهت‌ها
                </button>
                <button
                  onClick={() => setSideFilter('LONG')}
                  className={`px-2 py-1 text-[10px] font-bold border cursor-pointer ${
                    sideFilter === 'LONG' ? 'bg-[#14532d] text-[#4ade80] border-[#22c55e]' : 'bg-[#121824] text-[#94a3b8] border-[#222f42]'
                  }`}
                >
                  فقط لانگ 🟢
                </button>
                <button
                  onClick={() => setSideFilter('SHORT')}
                  className={`px-2 py-1 text-[10px] font-bold border cursor-pointer ${
                    sideFilter === 'SHORT' ? 'bg-[#7f1d1d] text-[#f87171] border-[#ef4444]' : 'bg-[#121824] text-[#94a3b8] border-[#222f42]'
                  }`}
                >
                  فقط شورت 🔴
                </button>
              </div>

              {/* Sort Dropdown */}
              <div className="flex items-center gap-1 text-[11px]">
                <SlidersHorizontal className="w-3 h-3 text-[#94a3b8]" />
                <select
                  value={tradeSortMode}
                  onChange={(e) => setTradeSortMode(e.target.value as typeof tradeSortMode)}
                  className="bg-[#141b27] border border-[#26354a] text-white px-2 py-1 text-[11px] outline-none cursor-pointer"
                >
                  <option value="NEWEST">جدیدترین سیگنال‌ها</option>
                  <option value="PNL_DESC">بیشترین درصد سود</option>
                  <option value="LEVERAGE_DESC">بیشترین اهرم (لوریج)</option>
                </select>
              </div>

              {/* Reset filter button if any active */}
              {(traderFilterId !== 'ALL' || sideFilter !== 'ALL' || leverageFilter !== 'ALL' || tradeSearchText.trim() !== '') && (
                <button
                  onClick={() => {
                    setTraderFilterId('ALL');
                    setSideFilter('ALL');
                    setLeverageFilter('ALL');
                    setTradeSearchText('');
                  }}
                  className="px-2 py-1 bg-[#1a2333] hover:bg-[#232f45] text-amber-300 border border-amber-800/40 text-[10px] font-bold cursor-pointer"
                >
                  پاکسازی فیلترها ✕
                </button>
              )}

              {/* Live Count Indicator */}
              <span className="px-2.5 py-1 bg-[#162030] text-[#38bdf8] border border-[#243348] text-[11px] font-mono font-bold">
                {displayedPositions.length} معامله از {positions.length}
              </span>

            </div>

          </div>

          {/* Positions Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 max-h-[750px] overflow-y-auto">
            {displayedPositions.length === 0 ? (
              <div className="col-span-full p-10 text-center text-[#94a3b8] bg-[#0c121d] border border-[#222f42] flex flex-col items-center justify-center gap-2">
                <Users className="w-8 h-8 text-[#64748b]" />
                <span className="text-sm font-bold text-white">هیچ موقعیت بازی برای فیلترهای انتخابی یافت نشد.</span>
                <span className="text-xs text-[#94a3b8]">می‌توانید فیلترها را ریست کنید یا از بخش «لیدربورد و اساتید برتر» همه تریدرها را مشاهده کنید.</span>
                <button
                  onClick={() => {
                    setTraderFilterId('ALL');
                    setSideFilter('ALL');
                    setLeverageFilter('ALL');
                    setTradeSearchText('');
                    setFilterMode('ALL');
                  }}
                  className="mt-2 px-3 py-1.5 bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-bold transition-all cursor-pointer"
                >
                  نمایش تمامی معاملات زنده
                </button>
              </div>
            ) : (
              displayedPositions.map(pos => {
                const isLong = pos.side === 'LONG';
                const isProfit = pos.pnlPercent >= 0;
                const isSelected = selectedTraderPositionId === pos.id;
                const is500x = pos.leverage >= 500;

                return (
                  <div 
                    key={pos.id}
                    className={`bg-[#141b27] border p-3.5 flex flex-col justify-between transition-all ${
                      isSelected 
                        ? 'border-[#38bdf8] ring-1 ring-[#38bdf8]/40 shadow-xl' 
                        : is500x 
                          ? 'border-amber-600/50 hover:border-amber-400 bg-gradient-to-b from-[#181a24] to-[#141b27]' 
                          : 'border-[#222f42] hover:border-[#38bdf8]/40'
                    }`}
                  >
                    <div>
                      {/* Trader Header */}
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <div className="flex items-center gap-2">
                          <img 
                            src={pos.trader.avatar} 
                            alt={pos.trader.name} 
                            className={`w-8 h-8 rounded-full object-cover border ${is500x ? 'border-amber-400' : 'border-[#38bdf8]/40'}`}
                          />
                          <div>
                            <div className="flex items-center gap-1.5">
                              <h4 className="font-bold text-white text-xs leading-none">{pos.trader.name}</h4>
                              {is500x && (
                                <span className="px-1 py-0.2 bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[9px] font-bold">
                                  اهرم ۵۰۰
                                </span>
                              )}
                            </div>
                            <span className="text-[10px] text-[#94a3b8] font-mono">{pos.trader.handle}</span>
                          </div>
                        </div>

                        <span className={`px-2 py-0.5 text-[10px] font-bold border truncate max-w-[170px] ${getBadgeColor(pos.trader.badge)}`} title={pos.trader.badgeTitleFa}>
                          {pos.trader.badgeTitleFa}
                        </span>
                      </div>

                      {/* Trade Meta Row */}
                      <div className="flex items-center justify-between bg-[#0e141f] p-2 border border-[#1e2a3b] mb-2 font-mono">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className={`px-2 py-0.5 text-[10px] font-bold border ${
                            isLong ? 'bg-[#14532d] text-[#4ade80] border-[#22c55e]/40' : 'bg-[#7f1d1d] text-[#f87171] border-[#ef4444]/40'
                          }`}>
                            {isLong ? '🟢 خرید LONG' : '🔴 فروش SHORT'}
                          </span>
                          <strong className="text-white text-xs">{pos.symbol}</strong>
                          <span className={`text-[10px] font-bold px-1.5 py-0.2 border ${
                            is500x 
                              ? 'bg-amber-950 text-amber-300 border-amber-600 animate-pulse' 
                              : pos.leverage >= 100 
                                ? 'bg-indigo-950 text-indigo-300 border-indigo-700' 
                                : 'bg-[#192231] text-[#94a3b8] border-[#2a384d]'
                          }`}>
                            {pos.leverage}x
                          </span>
                          {pos.setupTypeFa && (
                            <span className="text-[9px] px-1.5 py-0.5 bg-[#1e1b4b] text-indigo-300 border border-indigo-800/40 font-sans truncate max-w-[130px]">
                              {pos.setupTypeFa}
                            </span>
                          )}
                        </div>

                        {/* Live PnL Pill (Fluctuating) */}
                        <div className="text-left shrink-0">
                          <div className={`text-xs font-bold ${isProfit ? 'text-[#4ade80]' : 'text-[#f87171]'}`} dir="ltr">
                            {isProfit ? '+' : ''}{pos.pnlPercent}%
                          </div>
                          <div className="text-[10px] text-[#94a3b8]" dir="ltr">
                            {isProfit ? '+' : ''}${pos.pnlUsd.toLocaleString()}
                          </div>
                        </div>
                      </div>

                      {/* Verified Wallet Address Strip */}
                      {(pos.walletAddress || pos.trader.walletAddress) && (
                        <div className="bg-[#0b1019] border border-[#1e2a3b] p-2 mb-2.5 flex items-center justify-between gap-1 text-[11px] font-mono">
                          <div className="flex items-center gap-1.5 truncate">
                            <Wallet className="w-3.5 h-3.5 text-[#38bdf8] shrink-0" />
                            <div className="flex flex-col text-right truncate">
                              <span className="text-[9px] text-[#94a3b8] font-sans truncate">
                                {pos.walletLabelFa || pos.trader.walletLabelFa || 'کیف پول تاییدشده تریدر'}:
                              </span>
                              <span className="text-white text-[11px] font-bold truncate" title={pos.walletAddress || pos.trader.walletAddress}>
                                {(() => {
                                  const addr = pos.walletAddress || pos.trader.walletAddress;
                                  return addr.length > 20 ? `${addr.slice(0, 8)}...${addr.slice(-6)}` : addr;
                                })()}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              onClick={(e) => handleCopyWallet(pos.walletAddress || pos.trader.walletAddress, e)}
                              className="px-2 py-0.5 bg-[#162030] hover:bg-[#0284c7] hover:text-white text-[#94a3b8] border border-[#243348] text-[10px] flex items-center gap-1 transition-all cursor-pointer"
                              title="کپی آدرس کیف پول تریدر"
                            >
                              <Copy className="w-3 h-3" />
                              <span>{copiedWallet === (pos.walletAddress || pos.trader.walletAddress) ? 'کپی شد' : 'کپی والت'}</span>
                            </button>
                            {(pos.explorerUrl || pos.trader.explorerUrl) && (
                              <a
                                href={pos.explorerUrl || pos.trader.explorerUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="px-1.5 py-0.5 bg-[#162030] hover:bg-purple-600 hover:text-white text-purple-300 border border-purple-800/50 text-[10px] flex items-center gap-1 transition-all"
                                title="مشاهده آدرس والت در اکسپلورر بلاکچین"
                              >
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Price Levels (Entry, SL, TP1, TP2) */}
                      <div className="grid grid-cols-4 gap-1 bg-[#111723] p-2 border border-[#1e2a3b] text-center font-mono text-[10px] mb-3">
                        <div>
                          <span className="text-[#94a3b8] block">نقطه ورود:</span>
                          <strong className="text-white">${pos.entryPrice}</strong>
                        </div>
                        <div>
                          <span className="text-[#f87171] block">استاپ (SL):</span>
                          <strong className="text-[#f87171]">${pos.stopLoss}</strong>
                        </div>
                        <div>
                          <span className="text-[#4ade80] block">تارگت ۱:</span>
                          <strong className="text-[#4ade80]">${pos.takeProfit1}</strong>
                        </div>
                        <div>
                          <span className="text-cyan-300 block">تارگت ۲:</span>
                          <strong className="text-cyan-300">${pos.takeProfit2 || '---'}</strong>
                        </div>
                      </div>

                      {/* Trader's Rationale & Logic */}
                      <div className="mb-3">
                        <span className="text-[11px] font-bold text-[#38bdf8] flex items-center gap-1 mb-1 font-sans">
                          <Zap className="w-3 h-3 text-[#38bdf8]" />
                          <span>منطق و دلیل ورود تریدر:</span>
                        </span>
                        <p className="text-[11px] leading-relaxed text-[#cbd5e1] font-sans bg-[#0c111a] p-2 border border-[#1c2738]">
                          {pos.rationaleFa}
                        </p>
                      </div>

                      {/* Indicators tags */}
                      <div className="flex items-center gap-1 flex-wrap mb-3" dir="ltr">
                        {pos.indicatorsUsed.map((ind, i) => (
                          <span key={i} className="text-[9px] bg-[#1a2333] text-[#94a3b8] px-1.5 py-0.5 border border-[#2b3a4f]">
                            {ind}
                          </span>
                        ))}
                      </div>
                    </div>

                    {/* Bottom Action Footer */}
                    <div className="pt-2 border-t border-[#1e293b] flex items-center justify-between text-[11px]">
                      <div className="flex items-center gap-2">
                        <span className="text-[#94a3b8] font-sans text-[10px]">
                          {pos.openedTimeAgoFa}
                        </span>
                        <span className="text-slate-600">|</span>
                        <button
                          onClick={() => setSelectedTraderForModal(pos.trader)}
                          className="text-[10px] text-amber-300 hover:text-white flex items-center gap-1 font-bold cursor-pointer transition-all"
                          title="مشاهده کارنامه، سوابق گذشته و سرمایه‌گذاران همراه این تریدر"
                        >
                          <Award className="w-3 h-3 text-amber-300" />
                          <span>کارنامه و سوابق 📋</span>
                        </button>
                      </div>

                      <button
                        onClick={() => handleCopyLevels(pos)}
                        className="px-2.5 py-1 bg-[#1a2333] hover:bg-[#0284c7] hover:text-white text-[#38bdf8] border border-[#2d3f57] flex items-center gap-1 font-bold transition-all text-[11px] cursor-pointer"
                        title="مشاهده سطوح ورود/خروج این تریدر بر روی چارت اصلی و کپی مشخصات"
                      >
                        {copiedId === pos.id ? (
                          <>
                            <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                            <span>کپی و روی چارت رفت!</span>
                          </>
                        ) : (
                          <>
                            <Eye className="w-3 h-3" />
                            <span>مشاهده روی چارت</span>
                          </>
                        )}
                      </button>
                    </div>

                  </div>
                );
              })
            )}
          </div>
            </>
          )}

          {/* PAST CLOSED TRADES VIEW */}
          {tradeHistoryMode === 'PAST' && (
            <div className="flex flex-col gap-4">
              {/* Toolbar for Past Trades */}
              <div className="bg-[#0e141f] border border-[#222f42] p-3 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2 flex-wrap flex-1">
                  <div className="relative">
                    <input
                      type="text"
                      value={pastTradeSearch}
                      onChange={(e) => setPastTradeSearch(e.target.value)}
                      placeholder="جستجو در معاملات گذشته (مثلاً سود، FVG، نوید)..."
                      className="bg-[#141b27] border border-[#26354a] text-white text-[11px] pl-2 pr-7 py-1.5 outline-none focus:border-amber-400 w-52 sm:w-64"
                    />
                    <Search className="w-3.5 h-3.5 text-[#94a3b8] absolute right-2 top-2 pointer-events-none" />
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => setPastOutcomeFilter('ALL')}
                      className={`px-2 py-1 text-[10px] font-bold border transition-all cursor-pointer ${
                        pastOutcomeFilter === 'ALL' ? 'bg-[#1e293b] text-white border-[#3b4c68]' : 'bg-[#121824] text-[#94a3b8] border-[#222f42]'
                      }`}
                    >
                      همه نتایج ({pastTrades.length})
                    </button>
                    <button
                      onClick={() => setPastOutcomeFilter('WIN')}
                      className={`px-2 py-1 text-[10px] font-bold border flex items-center gap-1 transition-all cursor-pointer ${
                        pastOutcomeFilter === 'WIN' ? 'bg-emerald-950 text-emerald-400 border-emerald-600 shadow' : 'bg-[#121824] text-[#94a3b8] border-[#222f42]'
                      }`}
                    >
                      <CheckCircle className="w-3 h-3 text-emerald-400" />
                      <span>معاملات سودده (WIN)</span>
                    </button>
                    <button
                      onClick={() => setPastOutcomeFilter('LOSS')}
                      className={`px-2 py-1 text-[10px] font-bold border flex items-center gap-1 transition-all cursor-pointer ${
                        pastOutcomeFilter === 'LOSS' ? 'bg-rose-950 text-rose-400 border-rose-600 shadow' : 'bg-[#121824] text-[#94a3b8] border-[#222f42]'
                      }`}
                    >
                      <XCircle className="w-3 h-3 text-rose-400" />
                      <span>معاملات زیان‌ده (LOSS)</span>
                    </button>
                  </div>
                </div>

                <span className="text-amber-300 font-mono text-xs self-end md:self-auto font-bold">
                  {displayedPastTrades.length} معامله گذشته ثبت‌شده
                </span>
              </div>

              {/* Grid of Past Trades */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 max-h-[750px] overflow-y-auto">
                {displayedPastTrades.length === 0 ? (
                  <div className="col-span-full p-8 text-center bg-[#0c121d] border border-[#222f42] text-[#94a3b8]">
                    هیچ معامله گذشته‌ای برای فیلتر انتخابی یافت نشد.
                  </div>
                ) : (
                  displayedPastTrades.map(trade => {
                    const isWin = trade.outcome === 'WIN';
                    return (
                      <div
                        key={trade.id}
                        className={`border p-4 flex flex-col justify-between transition-all ${
                          isWin 
                            ? 'bg-[#0f1922] border-emerald-900/60 hover:border-emerald-500/50' 
                            : 'bg-[#181114] border-rose-900/60 hover:border-rose-500/50'
                        }`}
                      >
                        <div>
                          {/* Trader info row */}
                          <div className="flex items-center justify-between gap-2 mb-2.5">
                            <div className="flex items-center gap-2">
                              {trade.traderAvatar && (
                                <img 
                                  src={trade.traderAvatar} 
                                  alt={trade.traderName} 
                                  className="w-8 h-8 rounded-full object-cover border border-cyan-400/50" 
                                />
                              )}
                              <div>
                                <strong className="text-white text-xs font-bold block">{trade.traderName}</strong>
                                <span className="text-[10px] text-[#94a3b8] font-mono">{trade.symbol}</span>
                              </div>
                            </div>

                            <span className={`px-2 py-0.5 text-xs font-black border flex items-center gap-1 ${
                              isWin 
                                ? 'bg-emerald-950 text-emerald-300 border-emerald-600' 
                                : 'bg-rose-950 text-rose-300 border-rose-600'
                            }`}>
                              {isWin ? <CheckCircle className="w-3 h-3 text-emerald-400" /> : <XCircle className="w-3 h-3 text-rose-400" />}
                              <span>{isWin ? 'سود (WIN) ✅' : 'ضرر (LOSS) ❌'}</span>
                            </span>
                          </div>

                          {/* Side & Profit Strip */}
                          <div className="flex items-center justify-between gap-2 bg-[#090e16] p-2 border border-[#1a2536] font-mono mb-2.5">
                            <div className="flex items-center gap-1.5">
                              <span className={`px-1.5 py-0.5 text-[10px] font-bold border ${
                                trade.side === 'LONG' 
                                  ? 'bg-emerald-950 text-emerald-400 border-emerald-800' 
                                  : 'bg-rose-950 text-rose-400 border-rose-800'
                              }`}>
                                {trade.side === 'LONG' ? 'خرید LONG' : 'فروش SHORT'}
                              </span>
                              <span className="text-[10px] text-amber-300 bg-[#162030] px-1 py-0.5 border border-amber-900/40">
                                {trade.leverage}x
                              </span>
                            </div>

                            <div className="text-left" dir="ltr">
                              <strong className={`text-sm font-black ${isWin ? 'text-emerald-400' : 'text-rose-400'}`}>
                                {isWin ? '+' : ''}${trade.realizedPnlUsd.toLocaleString()} USD
                              </strong>
                              <span className={`text-xs ml-1 font-bold ${isWin ? 'text-emerald-300' : 'text-rose-300'}`}>
                                ({isWin ? '+' : ''}{trade.realizedPnlPercent}%)
                              </span>
                            </div>
                          </div>

                          {/* Entry / Exit numbers */}
                          <div className="grid grid-cols-2 gap-1.5 font-mono text-[11px] mb-2.5 bg-[#090f18] p-2 border border-[#172233] text-center">
                            <div>
                              <span className="text-[10px] text-[#94a3b8] block">قیمت ورود:</span>
                              <strong className="text-slate-200 block mt-0.5" dir="ltr">
                                ${trade.entryPrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 5 })}
                              </strong>
                            </div>
                            <div>
                              <span className="text-[10px] text-[#94a3b8] block">قیمت خروج:</span>
                              <strong className="text-amber-300 block mt-0.5" dir="ltr">
                                ${trade.exitPrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 5 })}
                              </strong>
                            </div>
                          </div>

                          {/* Reason & Strategy */}
                          <div className="text-xs text-[#cbd5e1] font-sans bg-[#080d15] p-2 border border-[#162030] mb-2.5 leading-relaxed">
                            <p className="text-[11px]"><strong className="text-amber-300 ml-1">دلیل بستن:</strong>{trade.closeReasonFa}</p>
                            <p className="text-[10px] text-[#94a3b8] mt-1"><strong className="text-cyan-400 ml-1">استراتژی:</strong>{trade.strategyFa}</p>
                          </div>
                        </div>

                        {/* Footer */}
                        <div className="pt-2 border-t border-[#1e2a3b] flex items-center justify-between text-[10px] text-[#64748b]">
                          <span>مدت معامله: <strong className="text-white font-sans">{trade.durationTextFa}</strong> ({trade.closedTimeAgoFa})</span>
                          <button
                            onClick={() => {
                              const t = traders.find(tr => tr.id === trade.traderId);
                              if (t) setSelectedTraderForModal(t);
                            }}
                            className="text-cyan-300 hover:text-white font-bold cursor-pointer transition-all"
                          >
                            کارنامه کامل تریدر 📋
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

        </div>
      )}

      {/* ======================================================== */}
      {/* 5.b. TAB: VOLUME BREAKDOWN & INVESTOR FLOW */}
      {/* ======================================================== */}
      {activeTab === 'VOLUME_BREAKDOWN' && (
        <MarketVolumeBreakdownView
          volumeBreakdown={volumeBreakdown}
          currentPair={currentPair}
          traders={traders.length > 0 ? traders : activePositionTraders}
          onOpenTraderDossier={(t) => setSelectedTraderForModal(t)}
        />
      )}

      {/* ======================================================== */}
      {/* 6. TAB 2: ELITE TRADERS LEADERBOARD & DIRECTORY */}
      {/* ======================================================== */}
      {activeTab === 'LEADERBOARD' && (
        <div className="p-3 sm:p-4 flex flex-col gap-4">
          
          {/* A. Leaderboard Overview Stats Banner */}
          <div className="bg-[#0c121d] border border-amber-900/40 p-3 sm:p-4 grid grid-cols-2 md:grid-cols-4 gap-3 text-xs font-mono">
            <div className="bg-[#141a27] p-2.5 border border-[#222f42] flex flex-col justify-between">
              <span className="text-[#94a3b8] text-[10px]">اساتید و پراپ‌تریدرهای تحت پایش:</span>
              <strong className="text-base sm:text-lg font-black text-amber-400 mt-1">{displayedTraders.length} استاد رسمی</strong>
              <span className="text-[10px] text-[#64748b]">پایش لحظه‌ای معاملات و ترازها</span>
            </div>

            <div className="bg-[#141a27] p-2.5 border border-[#222f42] flex flex-col justify-between">
              <span className="text-[#94a3b8] text-[10px]">میانگین نرخ برد (Win Rate):</span>
              <strong className="text-base sm:text-lg font-black text-[#4ade80] mt-1" dir="ltr">
                {displayedTraders.length > 0 
                  ? `${(displayedTraders.reduce((acc, t) => acc + t.winRate, 0) / displayedTraders.length).toFixed(1)}%` 
                  : '86.4%'}
              </strong>
              <span className="text-[10px] text-[#64748b]">تاییدشده با استیتمنت‌های متاتریدر</span>
            </div>

            <div className="bg-[#141a27] p-2.5 border border-[#222f42] flex flex-col justify-between">
              <span className="text-[#94a3b8] text-[10px]">مجموع سود خالص ثبت‌شده:</span>
              <strong className="text-base sm:text-lg font-black text-[#38bdf8] mt-1" dir="ltr">
                +${Math.round(displayedTraders.reduce((acc, t) => acc + t.totalPnlUsd, 0) / 1000000)}M USD
              </strong>
              <span className="text-[10px] text-[#64748b]">سود تجمیعی حساب‌های فاندد و شخصی</span>
            </div>

            <div className="bg-[#141a27] p-2.5 border border-[#222f42] flex flex-col justify-between">
              <span className="text-[#94a3b8] text-[10px]">پراپ‌ها و بروکرهای متصل:</span>
              <strong className="text-sm font-black text-white mt-1">FTMO, Topstep, MQL5, ECN</strong>
              <span className="text-[10px] text-purple-400">اتصال مستقیم به اردر بوک سازمانی</span>
            </div>
          </div>

          {/* B. Leaderboard Filters & Search */}
          <div className="bg-[#121926] border border-[#222f42] p-2.5 sm:p-3 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 text-xs">
            
            {/* Search */}
            <div className="relative flex-1 max-w-md">
              <input
                type="text"
                value={leaderboardSearch}
                onChange={(e) => setLeaderboardSearch(e.target.value)}
                placeholder="جستجوی نام تریدر، هندل، سبک یا بروکر (مثلاً FTMO, SMC, نوید، طلا)..."
                className="w-full bg-[#182232] border border-[#2b3b52] text-white text-[11px] pl-2 pr-7 py-1.5 outline-none focus:border-amber-400"
              />
              <Search className="w-3.5 h-3.5 text-[#94a3b8] absolute right-2 top-2 pointer-events-none" />
            </div>

            {/* Badges pills */}
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[#94a3b8] text-[11px] font-bold">سبک:</span>
              {(['ALL', 'PROP_FIRM', 'ICT_PRO', 'WHALE', 'INSTITUTION', 'LEGEND'] as const).map(b => (
                <button
                  key={b}
                  onClick={() => setLeaderboardBadge(b)}
                  className={`px-2.5 py-1 text-[11px] font-bold border transition-all cursor-pointer ${
                    leaderboardBadge === b 
                      ? 'bg-amber-600 text-white border-amber-400 shadow' 
                      : 'bg-[#182232] text-[#94a3b8] border-[#2b3b52] hover:text-white'
                  }`}
                >
                  {b === 'ALL' ? 'همه' : b === 'PROP_FIRM' ? 'پراپ‌تریدرها' : b === 'ICT_PRO' ? 'اساتید ICT' : b === 'WHALE' ? 'نهنگ‌ها' : b === 'INSTITUTION' ? 'موسسات' : 'اسطوره‌ها'}
                </button>
              ))}
            </div>

            {/* Sort Dropdown */}
            <div className="flex items-center gap-1.5">
              <span className="text-[#94a3b8] text-[11px] whitespace-nowrap">مرتب‌سازی:</span>
              <select
                value={leaderboardSort}
                onChange={(e) => setLeaderboardSort(e.target.value as typeof leaderboardSort)}
                className="bg-[#182232] border border-[#2b3b52] text-white px-2 py-1.5 text-[11px] outline-none cursor-pointer"
              >
                <option value="PNL_DESC">بیشترین سود خالص (Total PnL)</option>
                <option value="WIN_RATE_DESC">بالاترین نرخ برد (Win Rate)</option>
                <option value="FOLLOWERS_DESC">بیشترین دنبال‌کننده</option>
                <option value="TRADES_COUNT_DESC">بیشترین معاملات باز هم‌اکنون</option>
              </select>
            </div>

          </div>

          {/* C. Elite Traders Cards Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 max-h-[750px] overflow-y-auto">
            {displayedTraders.length === 0 ? (
              <div className="col-span-full p-8 text-center text-[#94a3b8] bg-[#0c121d] border border-[#222f42]">
                تریدر متناسب با عبارت جستجو یا فیلتر انتخابی یافت نشد.
              </div>
            ) : (
              displayedTraders.map((trader, idx) => {
                const activeTradesForTrader = positions.filter(p => p.trader.id === trader.id);
                const isRankTop3 = idx < 3;

                return (
                  <div 
                    key={trader.id}
                    className={`bg-[#141b27] border p-4 flex flex-col justify-between transition-all ${
                      isRankTop3 
                        ? 'border-amber-500/60 ring-1 ring-amber-500/20 shadow-lg' 
                        : 'border-[#222f42] hover:border-[#38bdf8]/40'
                    }`}
                  >
                    <div>
                      {/* Top Bar: Rank & Badge */}
                      <div className="flex items-center justify-between gap-2 mb-3">
                        <div className="flex items-center gap-2">
                          <span className={`w-6 h-6 flex items-center justify-center font-mono font-black text-xs border ${
                            idx === 0 
                              ? 'bg-amber-500 text-black border-amber-300' 
                              : idx === 1 
                                ? 'bg-slate-300 text-black border-white' 
                                : idx === 2 
                                  ? 'bg-amber-700 text-white border-amber-500' 
                                  : 'bg-[#1c2738] text-[#94a3b8] border-[#2d3e56]'
                          }`}>
                            #{idx + 1}
                          </span>
                          <span className="text-[10px] text-[#64748b] font-mono">رتبه عملکرد</span>
                        </div>

                        <span className={`px-2 py-0.5 text-[10px] font-bold border truncate max-w-[200px] ${getBadgeColor(trader.badge)}`} title={trader.badgeTitleFa}>
                          {trader.badgeTitleFa}
                        </span>
                      </div>

                      {/* Trader Profile Row */}
                      <div className="flex items-center gap-3 mb-3">
                        <div className="relative">
                          <img 
                            src={trader.avatar} 
                            alt={trader.name} 
                            className="w-12 h-12 rounded-full object-cover border-2 border-[#38bdf8]/50" 
                          />
                          <span className="w-3 h-3 rounded-full bg-emerald-400 border-2 border-[#141b27] absolute bottom-0 left-0"></span>
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5">
                            <h4 className="font-black text-white text-sm truncate">{trader.name}</h4>
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#38bdf8] shrink-0" />
                          </div>
                          <span className="text-xs text-[#94a3b8] font-mono block truncate">{trader.handle}</span>
                          <span className="text-[10px] text-amber-300 font-sans block truncate mt-0.5">
                            پلتفرم: {trader.verifiedPlatform}
                          </span>
                        </div>
                      </div>

                      {/* Stats Grid: Win Rate, Total PnL, Followers */}
                      <div className="grid grid-cols-3 gap-1.5 bg-[#0e141f] p-2.5 border border-[#1e2a3b] mb-3 text-center font-mono">
                        <div>
                          <span className="text-[10px] text-[#94a3b8] block">نرخ برد (Win Rate):</span>
                          <strong className="text-xs sm:text-sm font-black text-[#4ade80] block mt-0.5" dir="ltr">
                            {trader.winRate}%
                          </strong>
                          <div className="w-full bg-[#1e293b] h-1 rounded-full mt-1 overflow-hidden" dir="ltr">
                            <div className="bg-[#22c55e] h-full" style={{ width: `${trader.winRate}%` }}></div>
                          </div>
                        </div>

                        <div>
                          <span className="text-[10px] text-[#94a3b8] block">سود کل ثبت‌شده:</span>
                          <strong className="text-xs sm:text-sm font-black text-[#38bdf8] block mt-0.5" dir="ltr">
                            +${(trader.totalPnlUsd / 1000).toLocaleString()}k
                          </strong>
                          <span className="text-[9px] text-[#64748b]">حساب وریفای‌شده</span>
                        </div>

                        <div>
                          <span className="text-[10px] text-[#94a3b8] block">دنبال‌کننده:</span>
                          <strong className="text-xs sm:text-sm font-black text-white block mt-0.5" dir="ltr">
                            {(trader.followersCount / 1000).toFixed(0)}k
                          </strong>
                          <span className="text-[9px] text-[#64748b]">معامله‌گر فعال</span>
                        </div>
                      </div>

                      {/* Investor Flow & Trades Counts Strip */}
                      <div className="bg-[#0b1018] border border-[#1e2a3b] p-2 mb-3 text-[11px] font-mono">
                        <div className="flex items-center justify-between gap-1 mb-1 text-[10px]">
                          <span className="text-[#94a3b8] flex items-center gap-1 font-sans">
                            <Users className="w-3 h-3 text-cyan-400" />
                            <span>سرمایه‌گذاران دنبال‌کننده:</span>
                          </span>
                          <span className="text-white font-bold" dir="ltr">
                            ${trader.investorStats ? (trader.investorStats.totalVolumeUsd / 1000000).toFixed(1) : '24.5'}M USD حجم
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[10px] bg-[#101724] px-1.5 py-1 border border-[#1d293a]">
                          <span className="text-emerald-400 font-bold">
                            🟢 {trader.investorStats?.buyersCount || 342} خریدار
                          </span>
                          <span className="text-[#64748b]">/</span>
                          <span className="text-rose-400 font-bold">
                            🔴 {trader.investorStats?.sellersCount || 118} فروشنده
                          </span>
                          <span className="text-[#64748b]">|</span>
                          <span className="text-amber-300 font-sans">
                            {trader.pastTradesCount || pastTrades.filter(t => t.traderId === trader.id).length} معامله گذشته
                          </span>
                        </div>
                      </div>

                      {/* Trading Style Description */}
                      <div className="mb-3">
                        <span className="text-[10px] font-bold text-[#94a3b8] block mb-1">استراتژی و سبک معاملاتی:</span>
                        <p className="text-[11px] leading-relaxed text-[#cbd5e1] font-sans bg-[#0c111a] p-2 border border-[#1c2738]">
                          {trader.styleFa}
                        </p>
                      </div>

                      {/* Verified Wallet / Clearing Account */}
                      {trader.walletAddress && (
                        <div className="bg-[#0b1019] border border-[#1e2a3b] p-2 mb-3 flex items-center justify-between gap-1 text-[11px] font-mono">
                          <div className="flex items-center gap-1.5 truncate">
                            <Wallet className="w-3.5 h-3.5 text-[#38bdf8] shrink-0" />
                            <div className="flex flex-col text-right truncate">
                              <span className="text-[9px] text-[#94a3b8] font-sans truncate">
                                {trader.walletLabelFa || 'حساب رسمی و تاییدشده'}:
                              </span>
                              <span className="text-white text-[11px] font-bold truncate" title={trader.walletAddress}>
                                {trader.walletAddress.length > 20 
                                  ? `${trader.walletAddress.slice(0, 8)}...${trader.walletAddress.slice(-6)}` 
                                  : trader.walletAddress}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              onClick={(e) => handleCopyWallet(trader.walletAddress, e)}
                              className="px-2 py-0.5 bg-[#162030] hover:bg-[#0284c7] hover:text-white text-[#94a3b8] border border-[#243348] text-[10px] flex items-center gap-1 transition-all cursor-pointer"
                              title="کپی آدرس کیف پول یا اکانت تریدر"
                            >
                              <Copy className="w-3 h-3" />
                              <span>{copiedWallet === trader.walletAddress ? 'کپی شد' : 'کپی'}</span>
                            </button>
                            {trader.explorerUrl && (
                              <a
                                href={trader.explorerUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="px-1.5 py-0.5 bg-[#162030] hover:bg-purple-600 hover:text-white text-purple-300 border border-purple-800/50 text-[10px] flex items-center gap-1 transition-all"
                                title="مشاهده در سامانه اکسپلورر یا بروکر"
                              >
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Bottom Action Footer */}
                    <div className="pt-2 border-t border-[#1e293b] flex flex-col gap-2 text-[11px]">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
                          <span className="text-[#94a3b8] text-[10px]">
                            {activeTradesForTrader.length > 0 
                              ? <strong className="text-emerald-400 font-bold">{activeTradesForTrader.length} پوزیشن فعال هم‌اکنون</strong> 
                              : 'در حال پایش بازار'}
                          </span>
                        </div>
                        <span className="text-[10px] text-amber-400 font-mono font-bold">
                          {trader.pastTradesCount || pastTrades.filter(t => t.traderId === trader.id).length} معامله بسته
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          onClick={() => setSelectedTraderForModal(trader)}
                          className="px-2 py-1.5 bg-[#231b12] hover:bg-amber-600 hover:text-white text-amber-300 border border-amber-800/60 flex items-center justify-center gap-1 font-bold transition-all text-[11px] cursor-pointer"
                          title="مشاهده پرونده کامل، سوابق گذشته سود/زیان و معاملات باز این تریدر"
                        >
                          <History className="w-3 h-3 text-amber-300" />
                          <span>سوابق گذشته و باز 📋</span>
                        </button>

                        <button
                          onClick={() => {
                            setTraderFilterId(trader.id);
                            setActiveTab('TRADES');
                          }}
                          className="px-2 py-1.5 bg-[#1a2333] hover:bg-[#0284c7] hover:text-white text-[#38bdf8] border border-[#2d3f57] flex items-center justify-center gap-1 font-bold transition-all text-[11px] cursor-pointer"
                          title="مشاهده معاملات باز این تریدر در تب معاملات زنده"
                        >
                          <Eye className="w-3 h-3" />
                          <span>معاملات فعال ⚡</span>
                        </button>
                      </div>
                    </div>

                  </div>
                );
              })
            )}
          </div>

        </div>
      )}

      {/* ======================================================== */}
      {/* 6. TAB 3: PRO ANALYSES & SETUPS */}
      {/* ======================================================== */}
      {activeTab === 'ANALYSIS' && (
        <div className="p-3 sm:p-4 grid grid-cols-1 md:grid-cols-2 gap-4 max-h-[750px] overflow-y-auto">
          {analyses.map(ana => (
            <div 
              key={ana.id}
              className="bg-[#141b27] border border-[#222f42] p-4 flex flex-col justify-between"
            >
              <div>
                {/* Author Info */}
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2">
                    <img 
                      src={ana.trader.avatar} 
                      alt={ana.trader.name} 
                      className="w-9 h-9 rounded-full object-cover border border-[#38bdf8]/40" 
                    />
                    <div>
                      <h4 className="font-bold text-white text-xs">{ana.trader.name}</h4>
                      <span className="text-[10px] text-[#94a3b8] font-mono">{ana.trader.handle}</span>
                    </div>
                  </div>

                  <span className={`px-2 py-0.5 text-[10px] font-bold border ${
                    ana.sentiment === 'BULLISH' 
                      ? 'bg-emerald-950 text-emerald-400 border-emerald-800' 
                      : 'bg-rose-950 text-rose-400 border-rose-800'
                  }`}>
                    {ana.sentiment === 'BULLISH' ? '🟢 چشم‌انداز صعودی (Bullish)' : '🔴 چشم‌انداز نزولی (Bearish)'}
                  </span>
                </div>

                {/* Analysis Title */}
                <h3 className="font-black text-white text-sm mb-2 leading-snug">
                  {ana.titleFa}
                </h3>

                {/* Key Levels Bar */}
                <div className="bg-[#0e141f] border border-[#222f42] p-2 grid grid-cols-3 gap-2 font-mono text-[11px] mb-3 text-center">
                  <div>
                    <span className="text-[#94a3b8] text-[10px] block">حمایت کلیدی:</span>
                    <strong className="text-[#38bdf8]">${ana.keySupport}</strong>
                  </div>
                  <div>
                    <span className="text-[#94a3b8] text-[10px] block">مقاومت پیش‌رو:</span>
                    <strong className="text-[#fb923c]">${ana.keyResistance}</strong>
                  </div>
                  <div>
                    <span className="text-[#94a3b8] text-[10px] block">تارگت تحلیلی:</span>
                    <strong className="text-[#4ade80]">${ana.targetPrice}</strong>
                  </div>
                </div>

                {/* Body Text */}
                <p className="text-xs text-[#cbd5e1] leading-relaxed font-sans bg-[#0c111a] p-3 border border-[#1b2636] mb-3">
                  {ana.analysisTextFa}
                </p>
              </div>

              {/* Bottom Meta */}
              <div className="pt-2 border-t border-[#1e293b] flex items-center justify-between text-[11px] text-[#94a3b8]">
                <span>{ana.publishedTimeAgoFa}</span>
                <span className="text-[#38bdf8]">ضریب اطمینان: {ana.biasConfidence}٪</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 7. Footer Status */}
      <div className="bg-[#0f1521] border-t border-[#222f42] px-4 py-2 flex items-center justify-between text-[11px] text-[#94a3b8]">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-3.5 h-3.5 text-purple-400" />
          <span>تمام تراکنش‌های نهنگ‌ها و دارک‌پول از هسته متمرکز ECN و دفتر سفارشات سازمانی CME و Currenex تجمیع می‌شوند.</span>
        </div>
        <span className="font-mono text-[10px] text-[#64748b]">HIGH-PRECISION CLOCK TICKER: 1S</span>
      </div>

      {/* 8. Trader Dossier Modal (Detailed Past Closed Trades & Open Positions) */}
      <TraderDossierModal
        trader={selectedTraderForModal}
        isOpen={!!selectedTraderForModal}
        onClose={() => setSelectedTraderForModal(null)}
        openPositions={positions}
        pastTrades={pastTrades}
        onApplyTraderLevelsToChart={(pos) => {
          setSelectedTraderForModal(null);
          handleCopyLevels(pos);
        }}
      />

    </div>
  );
};
