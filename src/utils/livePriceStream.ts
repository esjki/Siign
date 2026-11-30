/**
 * Real-Time Live Price Stream Engine
 * Direct integration with Binance Public WebSocket and OANDA CFD Feed
 * Delivers tick-by-tick real prices without synthetic random noise
 */

export interface LiveMarketTick {
  symbol: string;
  price: number;
  change24h?: number;
  high24h?: number;
  low24h?: number;
  volume24h?: number;
  timestamp: number;
}

export type ConnectionStatus = 'CONNECTED' | 'CONNECTING' | 'RECONNECTING' | 'OFFLINE';

export class LivePriceStreamEngine {
  private ws: WebSocket | null = null;
  private onTickCallbacks: Set<(tick: LiveMarketTick) => void> = new Set();
  private onStatusCallbacks: Set<(status: ConnectionStatus) => void> = new Set();
  private pollIntervalId: any = null;
  private reconnectTimeoutId: any = null;
  private isDestroyed = false;
  private currentStatus: ConnectionStatus = 'CONNECTING';

  // Last known live prices
  private lastPrices: Map<string, number> = new Map([
    ['XAUUSD', 3624.08],
    ['EURUSD', 1.08846],
    ['GBPUSD', 1.30412],
    ['BTCUSDT', 58930.0],
    ['ETHUSDT', 1654.2],
    ['SOLUSDT', 71.78],
    ['BNBUSDT', 552.7],
    ['XRPUSDT', 0.94],
  ]);

  // Gold calibration delta between Spot/OANDA CFD and PAXG
  private goldOandaDelta = 0;
  private lastRawPaxgPrice: number | null = null;
  private lastWsTickAt: Map<string, number> = new Map();
  private lastServerPollOkAt = 0;

  constructor() {
    this.connectWs();
    this.startFastPolling();
  }

  public subscribe(onTick: (tick: LiveMarketTick) => void): () => void {
    this.onTickCallbacks.add(onTick);
    return () => this.onTickCallbacks.delete(onTick);
  }

  public subscribeStatus(onStatus: (status: ConnectionStatus) => void): () => void {
    this.onStatusCallbacks.add(onStatus);
    onStatus(this.currentStatus);
    return () => this.onStatusCallbacks.delete(onStatus);
  }

  public getPrice(symbol: string): number {
    return this.lastPrices.get(symbol) || 0;
  }

  private setStatus(status: ConnectionStatus) {
    if (this.currentStatus !== status) {
      this.currentStatus = status;
      this.onStatusCallbacks.forEach(cb => cb(status));
    }
  }

  private connectWs() {
    if (this.isDestroyed) return;

    try {
      if (Date.now() - this.lastServerPollOkAt > 6000) {
        this.setStatus('CONNECTING');
      }
      // Binance Combined Stream for direct tick updates on active liquid pairs (exclude dead GBPUSDT)
      const streams = [
        'btcusdt@ticker',
        'ethusdt@ticker',
        'solusdt@ticker',
        'bnbusdt@ticker',
        'xrpusdt@ticker',
        'paxgusdt@ticker',
        'eurusdt@ticker',
      ].join('/');

      const wsUrl = `wss://stream.binance.com:9443/stream?streams=${streams}`;
      this.ws = new WebSocket(wsUrl);

      this.ws.onopen = () => {
        if (this.isDestroyed) return;
        this.setStatus('CONNECTED');
      };

      this.ws.onmessage = (event) => {
        if (this.isDestroyed) return;
        try {
          const payload = JSON.parse(event.data);
          const data = payload?.data;
          if (!data || !data.s) return;

          const rawSymbol = data.s.toUpperCase();
          const lastPrice = parseFloat(data.c);
          const change24h = parseFloat(data.P);
          const high24h = parseFloat(data.h);
          const low24h = parseFloat(data.l);
          const volume24h = parseFloat(data.v);
          const timestamp = data.E || Date.now();
          if (!Number.isFinite(lastPrice) || lastPrice <= 0) return;

          if (rawSymbol === 'PAXGUSDT') {
            this.lastRawPaxgPrice = lastPrice;
            this.lastWsTickAt.set('XAUUSD', Date.now());
            const calibratedGoldPrice = Number((lastPrice + this.goldOandaDelta).toFixed(2));
            this.lastPrices.set('XAUUSD', calibratedGoldPrice);
            this.broadcastTick({
              symbol: 'XAUUSD',
              price: calibratedGoldPrice,
              change24h,
              high24h: Number((high24h + this.goldOandaDelta).toFixed(2)),
              low24h: Number((low24h + this.goldOandaDelta).toFixed(2)),
              volume24h,
              timestamp,
            });
          } else if (rawSymbol === 'EURUSDT') {
            this.lastWsTickAt.set('EURUSD', Date.now());
            const formattedPrice = Number(lastPrice.toFixed(5));
            this.lastPrices.set('EURUSD', formattedPrice);
            this.broadcastTick({
              symbol: 'EURUSD',
              price: formattedPrice,
              change24h,
              high24h: Number(high24h.toFixed(5)),
              low24h: Number(low24h.toFixed(5)),
              volume24h,
              timestamp,
            });
          } else {
            this.lastWsTickAt.set(rawSymbol, Date.now());
            this.lastPrices.set(rawSymbol, lastPrice);
            this.broadcastTick({
              symbol: rawSymbol,
              price: lastPrice,
              change24h,
              high24h,
              low24h,
              volume24h,
              timestamp,
            });
          }
        } catch {
          // ignore malformed ws messages
        }
      };

      this.ws.onerror = () => {
        if (Date.now() - this.lastServerPollOkAt > 6000) {
          this.setStatus('RECONNECTING');
        }
      };

      this.ws.onclose = () => {
        if (this.isDestroyed) return;
        if (Date.now() - this.lastServerPollOkAt > 6000) {
          this.setStatus('RECONNECTING');
        }
        this.reconnectTimeoutId = setTimeout(() => {
          this.connectWs();
        }, 4000);
      };
    } catch {
      if (Date.now() - this.lastServerPollOkAt > 6000) {
        this.setStatus('OFFLINE');
      }
      this.reconnectTimeoutId = setTimeout(() => this.connectWs(), 5000);
    }
  }

  // Fast background polling (every 2s) to guarantee Spot Gold, Forex, and fallback ticks stay continuously up to date
  private startFastPolling() {
    const fetchOandaAndFallbacks = async () => {
      if (this.isDestroyed) return;
      try {
        const res = await fetch(`/api/market/live-prices?_t=${Date.now()}`, { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          if (data?.prices) {
            const now = Date.now();
            this.lastServerPollOkAt = now;
            this.setStatus('CONNECTED');

            const goldOandaPrice = data.prices['XAUUSD'];
            if (typeof goldOandaPrice === 'number' && Number.isFinite(goldOandaPrice)) {
              if (this.lastRawPaxgPrice) {
                this.goldOandaDelta = Number((goldOandaPrice - this.lastRawPaxgPrice).toFixed(2));
              }
              this.lastPrices.set('XAUUSD', goldOandaPrice);
              this.broadcastTick({
                symbol: 'XAUUSD',
                price: goldOandaPrice,
                change24h: typeof data?.changes?.XAUUSD === 'number' ? data.changes.XAUUSD : undefined,
                high24h: typeof data?.highs?.XAUUSD === 'number' && data.highs.XAUUSD > 0 ? data.highs.XAUUSD : undefined,
                low24h: typeof data?.lows?.XAUUSD === 'number' && data.lows.XAUUSD > 0 ? data.lows.XAUUSD : undefined,
                timestamp: now,
              });
            }

            // Broadcast backend prices for Forex (always authoritative) and any crypto without fresh WS updates
            Object.entries(data.prices).forEach(([sym, price]) => {
              if (sym === 'XAUUSD' || typeof price !== 'number' || !Number.isFinite(price)) return;
              const lastWs = this.lastWsTickAt.get(sym) || 0;
              const isForexPair = sym === 'EURUSD' || sym === 'GBPUSD';
              if (isForexPair || now - lastWs > 4000) {
                this.lastPrices.set(sym, price);
                const ch = data?.changes?.[sym];
                const hi = data?.highs?.[sym];
                const lo = data?.lows?.[sym];
                this.broadcastTick({
                  symbol: sym,
                  price,
                  change24h: typeof ch === 'number' && Number.isFinite(ch) ? ch : undefined,
                  high24h: typeof hi === 'number' && hi > 0 ? hi : undefined,
                  low24h: typeof lo === 'number' && lo > 0 ? lo : undefined,
                  timestamp: now,
                });
              }
            });
          }
        }
      } catch {
        if (Date.now() - this.lastServerPollOkAt > 8000 && this.ws?.readyState !== WebSocket.OPEN) {
          this.setStatus('RECONNECTING');
        }
      }
    };

    fetchOandaAndFallbacks();
    this.pollIntervalId = setInterval(fetchOandaAndFallbacks, 2000);
  }

  private broadcastTick(tick: LiveMarketTick) {
    this.onTickCallbacks.forEach(cb => cb(tick));
  }

  public destroy() {
    this.isDestroyed = true;
    if (this.ws) {
      try { this.ws.close(); } catch {}
    }
    if (this.pollIntervalId) clearInterval(this.pollIntervalId);
    if (this.reconnectTimeoutId) clearTimeout(this.reconnectTimeoutId);
    this.onTickCallbacks.clear();
    this.onStatusCallbacks.clear();
  }
}

// Global Singleton for sharing across components
let globalStreamEngine: LivePriceStreamEngine | null = null;

export function getLivePriceStream(): LivePriceStreamEngine {
  if (!globalStreamEngine) {
    globalStreamEngine = new LivePriceStreamEngine();
  }
  return globalStreamEngine;
}
