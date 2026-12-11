import { Candle } from '../src/types';

export interface SmartWalletVote {
  address: string;
  shortAddress: string;
  explorerUrl: string;
  accountValueUsd: number;
  weekPnlUsd: number;
  weekRoiPct: number;
  side: 'LONG' | 'SHORT';
  positionValueUsd: number;
  entryPx: number;
  leverage: number;
  unrealizedPnlUsd: number;
}

export interface WalletClusterSnapshot {
  symbol: string; // Normalized symbol e.g. BTCUSDT, XAUUSD, ZECUSDT
  coin: string;   // Raw Hyperliquid coin e.g. BTC, PAXG, ZEC
  dominantSide: 'LONG' | 'SHORT';
  longWalletCount: number;
  shortWalletCount: number;
  longTotalUsd: number;
  shortTotalUsd: number;
  dominantCount: number;
  opposingCount: number;
  dominantTotalUsd: number;
  opposingTotalUsd: number;
  avgEntryPx: number;
  dominancePct: number; // % of total USD on dominant side
  walletAgreementPct: number; // % of wallets on dominant side
  dominantUnrealizedPnlUsd: number; // Net unrealized PnL of dominant side wallets
  inProfitWalletCount: number; // How many dominant wallets are currently in profit
  sampleWallets: SmartWalletVote[];
  updatedAt: number;
}

export interface WalletClusterScanSummary {
  scannedWalletsCount: number;
  clusters: WalletClusterSnapshot[];
  midsMap: Record<string, number>;
  scannedAt: number;
  source: 'HYPERLIQUID_MAINNET_LIVE' | 'CACHE';
}

interface CachedLeaderboardWallet {
  address: string;
  accountValueUsd: number;
  weekPnlUsd: number;
  weekRoiPct: number;
}

const COIN_TO_SYMBOL: Record<string, string> = {
  BTC: 'BTCUSDT',
  ETH: 'ETHUSDT',
  SOL: 'SOLUSDT',
  BNB: 'BNBUSDT',
  XRP: 'XRPUSDT',
  PAXG: 'XAUUSD',
};

function normalizeCoinToSymbol(coin: string): string | null {
  const clean = String(coin || '').trim().toUpperCase();
  if (!clean || clean.startsWith('@') || clean.includes(':') || clean.includes('/')) {
    return null;
  }
  if (COIN_TO_SYMBOL[clean]) return COIN_TO_SYMBOL[clean];
  return `${clean}USDT`;
}

function shortAddr(addr: string): string {
  if (!addr || addr.length < 12) return addr;
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
}

class RealWalletClusterScanner {
  private cachedWallets: CachedLeaderboardWallet[] = [];
  private walletsFetchedAt = 0;

  private lastScan: WalletClusterScanSummary | null = null;
  private inFlightScan: Promise<WalletClusterScanSummary> | null = null;

  private async fetchTopSmartWallets(): Promise<CachedLeaderboardWallet[]> {
    const now = Date.now();
    if (this.cachedWallets.length >= 12 && now - this.walletsFetchedAt < 15 * 60 * 1000) {
      return this.cachedWallets;
    }

    try {
      const res = await fetch('https://stats-data.hyperliquid.xyz/Mainnet/leaderboard', {
        headers: { 'User-Agent': 'PrecisionScalpAI/1.0' },
        signal: AbortSignal.timeout(9000),
      });
      if (!res.ok) return this.cachedWallets;

      const json = (await res.json()) as { leaderboardRows?: any[] };
      const rows = Array.isArray(json?.leaderboardRows) ? json.leaderboardRows : [];

      const candidates: CachedLeaderboardWallet[] = [];
      for (const r of rows) {
        const ethAddress = typeof r?.ethAddress === 'string' ? r.ethAddress : '';
        if (!/^0x[a-fA-F0-9]{40}$/.test(ethAddress)) continue;

        const av = Number(r.accountValue);
        if (!Number.isFinite(av) || av < 30_000 || av > 30_000_000) continue;

        const perfs: any[] = Array.isArray(r.windowPerformances) ? r.windowPerformances : [];
        const dayPerf = perfs.find((p) => Array.isArray(p) && p[0] === 'day')?.[1];
        const weekPerf = perfs.find((p) => Array.isArray(p) && p[0] === 'week')?.[1];

        const dayPnl = Number(dayPerf?.pnl ?? 0);
        const dayVlm = Number(dayPerf?.vlm ?? 0);
        const weekPnl = Number(weekPerf?.pnl ?? 0);
        const weekRoi = Number(weekPerf?.roi ?? 0);

        // Exclude sleepers and extreme HFT market-maker bots
        if (dayVlm < 10_000 || dayVlm > av * 25) continue;
        if (weekPnl < 5_000 || dayPnl <= 0 || weekRoi <= 0.01) continue;

        candidates.push({
          address: ethAddress,
          accountValueUsd: av,
          weekPnlUsd: weekPnl,
          weekRoiPct: Number((weekRoi * 100).toFixed(1)),
        });
      }

      candidates.sort((a, b) => b.weekRoiPct - a.weekRoiPct);
      const selected = candidates.slice(0, 32);
      if (selected.length > 0) {
        this.cachedWallets = selected;
        this.walletsFetchedAt = now;
      }
      return this.cachedWallets;
    } catch {
      return this.cachedWallets;
    }
  }

  private async fetchWalletPositions(wallet: CachedLeaderboardWallet): Promise<Array<{ symbol: string; coin: string; vote: SmartWalletVote }>> {
    try {
      const res = await fetch('https://api.hyperliquid.xyz/info', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'clearinghouseState', user: wallet.address }),
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) return [];
      const data = (await res.json()) as { assetPositions?: any[] };
      const assetPositions = Array.isArray(data?.assetPositions) ? data.assetPositions : [];

      const votes: Array<{ symbol: string; coin: string; vote: SmartWalletVote }> = [];
      for (const ap of assetPositions) {
        const pos = ap?.position;
        if (!pos) continue;
        const coin = String(pos.coin || '').toUpperCase();
        const symbol = normalizeCoinToSymbol(coin);
        if (!symbol) continue;

        const szi = Number(pos.szi);
        const positionValueUsd = Number(pos.positionValue);
        const entryPx = Number(pos.entryPx);
        const unrealizedPnlUsd = Number(pos.unrealizedPnl ?? 0);
        const lev = Number(pos.leverage?.value ?? 1);

        if (!Number.isFinite(szi) || szi === 0 || !Number.isFinite(positionValueUsd) || positionValueUsd < 10_000) {
          continue;
        }

        votes.push({
          symbol,
          coin,
          vote: {
            address: wallet.address,
            shortAddress: shortAddr(wallet.address),
            explorerUrl: `https://hypurrscan.io/address/${wallet.address}`,
            accountValueUsd: Math.round(wallet.accountValueUsd),
            weekPnlUsd: Math.round(wallet.weekPnlUsd),
            weekRoiPct: wallet.weekRoiPct,
            side: szi > 0 ? 'LONG' : 'SHORT',
            positionValueUsd: Math.round(positionValueUsd),
            entryPx: Number.isFinite(entryPx) ? entryPx : 0,
            leverage: Number.isFinite(lev) ? Math.round(lev) : 1,
            unrealizedPnlUsd: Math.round(unrealizedPnlUsd),
          },
        });
      }
      return votes;
    } catch {
      return [];
    }
  }

  public async fetchAllMids(): Promise<Record<string, number>> {
    try {
      const res = await fetch('https://api.hyperliquid.xyz/info', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'allMids' }),
        signal: AbortSignal.timeout(4000),
      });
      if (!res.ok) return {};
      const json = (await res.json()) as Record<string, string>;
      const out: Record<string, number> = {};
      for (const [coin, pxStr] of Object.entries(json || {})) {
        const sym = normalizeCoinToSymbol(coin);
        const px = Number(pxStr);
        if (sym && Number.isFinite(px) && px > 0) {
          out[sym] = px;
        }
      }
      return out;
    } catch {
      return {};
    }
  }

  public async fetchHyperliquidCandles(
    coinOrSymbol: string,
    interval: '1m' | '5m' | '15m' | '1h',
    limit = 80
  ): Promise<Candle[]> {
    let coin = String(coinOrSymbol || '')
      .trim()
      .toUpperCase()
      .replace(/USDT$/i, '');
    if (coin === 'XAUUSD') coin = 'PAXG';
    if (!coin) return [];

    const intervalMs =
      interval === '1m'
        ? 60 * 1000
        : interval === '5m'
          ? 5 * 60 * 1000
          : interval === '1h'
            ? 60 * 60 * 1000
            : 15 * 60 * 1000;
    const endTime = Date.now();
    const startTime = endTime - Math.max(limit + 10, 40) * intervalMs;

    try {
      const res = await fetch('https://api.hyperliquid.xyz/info', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'candleSnapshot',
          req: { coin, interval, startTime, endTime },
        }),
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) return [];
      const rows = (await res.json()) as any[];
      if (!Array.isArray(rows) || rows.length === 0) return [];

      const candles: Candle[] = rows
        .map(r => ({
          time: Number(r.t),
          open: Number(r.o),
          high: Number(r.h),
          low: Number(r.l),
          close: Number(r.c),
          volume: Number(r.v ?? 0),
        }))
        .filter(
          c =>
            Number.isFinite(c.time) &&
            Number.isFinite(c.open) &&
            c.open > 0 &&
            Number.isFinite(c.high) &&
            Number.isFinite(c.low) &&
            Number.isFinite(c.close) &&
            c.close > 0
        )
        .sort((a, b) => a.time - b.time);

      return candles.slice(-limit);
    } catch {
      return [];
    }
  }

  public async scanClusters(forceRefresh = false): Promise<WalletClusterScanSummary> {
    const now = Date.now();
    if (!forceRefresh && this.lastScan && now - this.lastScan.scannedAt < 75 * 1000) {
      return { ...this.lastScan, source: 'CACHE' };
    }

    if (this.inFlightScan) {
      return this.inFlightScan;
    }

    this.inFlightScan = (async () => {
      try {
        const [wallets, midsMap] = await Promise.all([
          this.fetchTopSmartWallets(),
          this.fetchAllMids(),
        ]);

        if (wallets.length === 0) {
          return (
            this.lastScan ?? {
              scannedWalletsCount: 0,
              clusters: [],
              midsMap,
              scannedAt: Date.now(),
              source: 'HYPERLIQUID_MAINNET_LIVE',
            }
          );
        }

        const allVotes: Array<{ symbol: string; coin: string; vote: SmartWalletVote }> = [];
        const batchSize = 8;
        for (let i = 0; i < wallets.length; i += batchSize) {
          const chunk = wallets.slice(i, i + batchSize);
          const batchRes = await Promise.all(chunk.map((w) => this.fetchWalletPositions(w)));
          for (const item of batchRes) {
            allVotes.push(...item);
          }
        }

        const grouped = new Map<
          string,
          { coin: string; longs: Map<string, SmartWalletVote>; shorts: Map<string, SmartWalletVote> }
        >();

        for (const row of allVotes) {
          let entry = grouped.get(row.symbol);
          if (!entry) {
            entry = { coin: row.coin, longs: new Map(), shorts: new Map() };
            grouped.set(row.symbol, entry);
          }
          if (row.vote.side === 'LONG') {
            entry.longs.set(row.vote.address, row.vote);
          } else {
            entry.shorts.set(row.vote.address, row.vote);
          }
        }

        const clusters: WalletClusterSnapshot[] = [];
        for (const [symbol, grp] of grouped.entries()) {
          const longList = Array.from(grp.longs.values()).sort((a, b) => b.positionValueUsd - a.positionValueUsd);
          const shortList = Array.from(grp.shorts.values()).sort((a, b) => b.positionValueUsd - a.positionValueUsd);

          const longTotalUsd = longList.reduce((acc, v) => acc + v.positionValueUsd, 0);
          const shortTotalUsd = shortList.reduce((acc, v) => acc + v.positionValueUsd, 0);
          const longCount = longList.length;
          const shortCount = shortList.length;

          const dominantSide: 'LONG' | 'SHORT' =
            longCount > shortCount
              ? 'LONG'
              : shortCount > longCount
                ? 'SHORT'
                : longTotalUsd >= shortTotalUsd
                  ? 'LONG'
                  : 'SHORT';

          const domList = dominantSide === 'LONG' ? longList : shortList;
          const domCount = dominantSide === 'LONG' ? longCount : shortCount;
          const oppCount = dominantSide === 'LONG' ? shortCount : longCount;
          const domUsd = dominantSide === 'LONG' ? longTotalUsd : shortTotalUsd;
          const oppUsd = dominantSide === 'LONG' ? shortTotalUsd : longTotalUsd;

          const totalUsd = Math.max(1, longTotalUsd + shortTotalUsd);
          const totalCount = Math.max(1, longCount + shortCount);

          const validEntries = domList.filter((v) => v.entryPx > 0);
          const avgEntryPx =
            validEntries.length > 0
              ? validEntries.reduce((acc, v) => acc + v.entryPx * v.positionValueUsd, 0) /
                Math.max(1, validEntries.reduce((acc, v) => acc + v.positionValueUsd, 0))
              : midsMap[symbol] || 0;

          const dominantUnrealizedPnlUsd = Math.round(
            domList.reduce((acc, v) => acc + (Number.isFinite(v.unrealizedPnlUsd) ? v.unrealizedPnlUsd : 0), 0)
          );
          const inProfitWalletCount = domList.filter(v => v.unrealizedPnlUsd > 0).length;

          clusters.push({
            symbol,
            coin: grp.coin,
            dominantSide,
            longWalletCount: longCount,
            shortWalletCount: shortCount,
            longTotalUsd,
            shortTotalUsd,
            dominantCount: domCount,
            opposingCount: oppCount,
            dominantTotalUsd: domUsd,
            opposingTotalUsd: oppUsd,
            avgEntryPx,
            dominancePct: Math.round((domUsd / totalUsd) * 100),
            walletAgreementPct: Math.round((domCount / totalCount) * 100),
            dominantUnrealizedPnlUsd,
            inProfitWalletCount,
            sampleWallets: domList.slice(0, 5),
            updatedAt: Date.now(),
          });
        }

        clusters.sort((a, b) => {
          if (b.dominantCount !== a.dominantCount) return b.dominantCount - a.dominantCount;
          return b.dominantTotalUsd - a.dominantTotalUsd;
        });

        const summary: WalletClusterScanSummary = {
          scannedWalletsCount: wallets.length,
          clusters,
          midsMap,
          scannedAt: Date.now(),
          source: 'HYPERLIQUID_MAINNET_LIVE',
        };
        this.lastScan = summary;
        return summary;
      } finally {
        this.inFlightScan = null;
      }
    })();

    return this.inFlightScan;
  }

  public getCachedScan(): WalletClusterScanSummary | null {
    return this.lastScan;
  }
}

export const walletClusterScanner = new RealWalletClusterScanner();
