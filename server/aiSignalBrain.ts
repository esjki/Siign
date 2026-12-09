import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { Candle, ScalpSignal } from '../src/types';
import {
  aggregateCandles,
  calculateADX,
  calculateChoppiness,
  computeAllIndicators,
} from '../src/utils/indicators';

export interface SignalOutcomeLesson {
  id: string;
  symbol: string;
  direction: 'LONG' | 'SHORT';
  signalType: string;
  outcome: 'TP2_HIT' | 'BREAKEVEN_EXIT' | 'SL_HIT';
  confluenceScore: number;
  entryPrice: number;
  stopLoss: number;
  tp1: number;
  durationMinutes: number;
  lessonFa: string;
  recordedAt: number;
}

export interface WalletClusterAuditContext {
  dominantCount: number;
  opposingCount: number;
  dominancePct: number;
  dominantTotalUsd: number;
  inProfitWalletCount: number;
  avgEntryPx: number;
}

export interface AiThinkingAuditResult {
  approved: boolean;
  usedAiModel: boolean;
  modelName: string;
  aiConfidence: number;
  setupPatternFa: string;
  reasoningFa: string;
  rejectionReasonFa: string;
  calibratedSl?: number;
  calibratedTp1?: number;
}

const AUDIT_CACHE_TTL_MS = 8 * 60 * 1000;

let sharedClient: GoogleGenAI | null = null;
function getAiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  if (!sharedClient) {
    sharedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return sharedClient;
}

function summarizeCandles(candles: Candle[], count: number) {
  return candles.slice(-count).map(c => ({
    t: c.time,
    o: Number(c.open.toFixed(5)),
    h: Number(c.high.toFixed(5)),
    l: Number(c.low.toFixed(5)),
    c: Number(c.close.toFixed(5)),
    v: Number((c.volume || 0).toFixed(2)),
    dir: c.close >= c.open ? 'G' : 'R',
  }));
}

class AiSignalBrain {
  private decisionCache = new Map<string, { expiresAt: number; result: AiThinkingAuditResult }>();
  public totalApproved = 0;
  public totalVetoed = 0;
  public lastDecisionSummary: {
    symbol: string;
    direction: 'LONG' | 'SHORT';
    approved: boolean;
    aiConfidence: number;
    reasonFa: string;
    timestamp: number;
  } | null = null;

  public async verifyCandidateSignalWithThinking(params: {
    symbol: string;
    direction: 'LONG' | 'SHORT';
    signal: ScalpSignal;
    candles15m: Candle[];
    candles1h: Candle[];
    candles5m?: Candle[];
    recentLessons: SignalOutcomeLesson[];
    walletContext?: WalletClusterAuditContext;
  }): Promise<AiThinkingAuditResult> {
    const { symbol, direction, signal, candles15m, candles1h, candles5m, recentLessons, walletContext } = params;
    const lastBarTime = candles15m[candles15m.length - 1]?.time || 0;
    const cacheKey = `${symbol}:${direction}:${lastBarTime}:${walletContext ? 'W' : 'S'}`;
    const now = Date.now();

    const cached = this.decisionCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      return cached.result;
    }

    // Prune stale cache entries
    for (const [k, v] of this.decisionCache.entries()) {
      if (v.expiresAt <= now) this.decisionCache.delete(k);
    }

    const ai = getAiClient();
    if (!ai) {
      return {
        approved: true,
        usedAiModel: false,
        modelName: 'quant-structural-fallback',
        aiConfidence: signal.confluenceScore,
        setupPatternFa: 'تایید ساختار چندتایم‌فریمی 5M/15M/1H/4H',
        reasoningFa: signal.aiAnalysisPersian || 'ستاپ توسط فیلتر ساختاری ضدضرر و تاییدیه چندتایم‌فریمی انتخاب شد.',
        rejectionReasonFa: '',
      };
    }

    const closed15m = candles15m.slice(0, -1);
    const closed1h = candles1h.length >= 35 ? candles1h.slice(0, -1) : candles1h;
    const candles4h = closed1h.length >= 24 ? aggregateCandles(closed1h, 4) : [];

    const ind15 = computeAllIndicators(closed15m);
    const adx15 = calculateADX(closed15m, 14);
    const chop15 = calculateChoppiness(closed15m, 14);

    const ind1h = closed1h.length >= 30 ? computeAllIndicators(closed1h) : null;
    const adx1h = closed1h.length >= 30 ? calculateADX(closed1h, 14) : null;
    const chop1h = closed1h.length >= 20 ? calculateChoppiness(closed1h, 14) : null;

    const ind4h = candles4h.length >= 22 ? computeAllIndicators(candles4h) : null;

    const hi60 = Math.max(...closed15m.slice(-60).map(c => c.high));
    const lo60 = Math.min(...closed15m.slice(-60).map(c => c.low));
    const hi24h = closed1h.length > 0 ? Math.max(...closed1h.slice(-24).map(c => c.high)) : hi60;
    const lo24h = closed1h.length > 0 ? Math.min(...closed1h.slice(-24).map(c => c.low)) : lo60;

    const slDist = Math.abs(signal.entryPrice - signal.stopLoss);
    const tp1Dist = Math.abs(signal.tp1 - signal.entryPrice);
    const wallHi = Math.max(hi60, hi24h);
    const wallLo = Math.min(lo60, lo24h);
    const roomToWallR = slDist > 0
      ? Number(((direction === 'LONG' ? wallHi - signal.entryPrice : signal.entryPrice - wallLo) / slDist).toFixed(2))
      : 1;

    const liveCandle = candles15m[candles15m.length - 1];
    const barProgressPct = liveCandle?.time
      ? Math.min(100, Math.max(0, Math.round(((now - liveCandle.time) / (15 * 60 * 1000)) * 100)))
      : 50;

    const symbolLessons = recentLessons.filter(l => l.symbol === symbol).slice(0, 5);
    const globalLessons = recentLessons.slice(0, 12);

    const payload = {
      symbol,
      direction,
      signalSource: walletContext ? 'HYPERLIQUID_SMART_WALLET_CLUSTER' : 'SNIPER_15M_ENGINE',
      candidateTrade: {
        entryPrice: signal.entryPrice,
        stopLoss: signal.stopLoss,
        tp1: signal.tp1,
        tp2: signal.tp2,
        slDistancePct: Number(((slDist / Math.max(1e-9, signal.entryPrice)) * 100).toFixed(3)),
        tp1RewardToRisk: slDist > 0 ? Number((tp1Dist / slDist).toFixed(2)) : 1.05,
        quantConfluenceScore: signal.confluenceScore,
        live15mCandleProgressPct: barProgressPct,
        roomToStructuralWallInR: roomToWallR,
      },
      indicators15m: {
        ema9: Number(ind15.ema9.toFixed(5)),
        ema21: Number(ind15.ema21.toFixed(5)),
        ema50: Number(ind15.ema50.toFixed(5)),
        vwap: Number(ind15.vwap.toFixed(5)),
        rsi: Number(ind15.rsi.toFixed(1)),
        macdHist: Number(ind15.macd.histogram.toFixed(5)),
        atr: Number(ind15.atr.toFixed(5)),
        adx: adx15.adx,
        plusDI: adx15.plusDI,
        minusDI: adx15.minusDI,
        choppiness: chop15,
        swingHigh60: hi60,
        swingLow60: lo60,
      },
      indicators1h: ind1h
        ? {
            ema9: Number(ind1h.ema9.toFixed(5)),
            ema21: Number(ind1h.ema21.toFixed(5)),
            ema50: Number(ind1h.ema50.toFixed(5)),
            rsi: Number(ind1h.rsi.toFixed(1)),
            adx: adx1h?.adx,
            choppiness: chop1h,
            high24h: hi24h,
            low24h: lo24h,
          }
        : null,
      macro4h: ind4h
        ? {
            ema9: Number(ind4h.ema9.toFixed(5)),
            ema21: Number(ind4h.ema21.toFixed(5)),
            ema50: Number(ind4h.ema50.toFixed(5)),
            rsi: Number(ind4h.rsi.toFixed(1)),
          }
        : null,
      walletCluster: walletContext || null,
      recentCandles15m: summarizeCandles(candles15m, 16),
      recentCandles1h: summarizeCandles(candles1h, 12),
      recentCandles5m: candles5m && candles5m.length >= 6 ? summarizeCandles(candles5m, 8) : [],
      botPastPerformanceLessons: {
        thisSymbolRecent: symbolLessons.map(l => ({
          dir: l.direction,
          outcome: l.outcome,
          entry: l.entryPrice,
          sl: l.stopLoss,
          mins: l.durationMinutes,
          note: l.lessonFa,
        })),
        allRecentOutcomes: globalLessons.map(l => ({
          sym: l.symbol,
          dir: l.direction,
          outcome: l.outcome,
          mins: l.durationMinutes,
        })),
      },
    };

    const systemInstruction = `You are a ruthless, capital-preservation-first Chief Quantitative Trading Risk Committee Officer reviewing a candidate 15-minute institutional signal before real capital is risked.
Think step by step through ALL failure modes BEFORE deciding:
1. TRAP / FAKEOUT CHECK: Inspect the last 16 candles on 15m and last 12 candles on 1h. Is price breaking into an immediate double top/bottom, liquidity sweep trap, or fading momentum? Never buy right under resistance or short right into support!
2. WALL & R:R GEOMETRY: Look at roomToStructuralWallInR and swingHigh60/swingLow60/high24h/low24h. If major S/R blocks the path BEFORE TP1 (roomToStructuralWallInR < 0.72), REJECT. Check if SL is sitting inside obvious recent wicks instead of safely behind structural swing.
3. MULTI-TIMEFRAME HARMONY: Verify 5m, 15m, 1h, and 4h truly agree. Beware exhausted late-trend chases (RSI extreme, huge climax candle, price stretched far from EMA21, or choppy 1h > 57).
4. ADAPTIVE LEARNING FROM PAST SL HITS: Carefully inspect botPastPerformanceLessons. If this symbol or similar correlated setup just suffered an SL_HIT in the same exhaustion/reversal pattern, REJECT to prevent repeating losses!
5. HIGH BAR TO APPROVE: Only set approved=true when aiConfidence >= 82 and there is clear clean continuation structure. When in doubt, set approved=false — skipping a doubtful trade is better than taking an SL.
Respond strictly in JSON matching the schema. All text fields (setupPatternFa, reasoningFa, rejectionReasonFa) must be concise, concrete Farsi (Persian).`;

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Evaluate this candidate trade strictly and think before approving or rejecting:\n${JSON.stringify(payload)}`,
        config: {
          systemInstruction,
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.XHIGH,
          },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              approved: {
                type: Type.BOOLEAN,
                description: 'True only if trade passes all structural, trap, MTF, and R:R checks with high probability.',
              },
              aiConfidence: {
                type: Type.NUMBER,
                description: 'Independent AI probability score 0..100 for hitting TP1 before SL.',
              },
              setupPatternFa: {
                type: Type.STRING,
                description: 'Short Farsi label of the verified market setup (max 8 words).',
              },
              reasoningFa: {
                type: Type.STRING,
                description: 'Concise 1-2 sentence Farsi explanation of structure, MTF harmony, and SL safety.',
              },
              rejectionReasonFa: {
                type: Type.STRING,
                description: 'If approved=false, exact Farsi reason why this trade is risky/rejected.',
              },
              tp1AdjustmentFactor: {
                type: Type.NUMBER,
                description: 'Multiplier near 1.0 (allowed 0.88 to 1.10) to cap TP1 ahead of S/R if needed; 1.0 to keep.',
              },
            },
            required: ['approved', 'aiConfidence', 'setupPatternFa', 'reasoningFa', 'rejectionReasonFa'],
          },
        },
      });

      const rawText = (response.text || '').trim();
      const parsed = JSON.parse(rawText) as {
        approved?: boolean;
        aiConfidence?: number;
        setupPatternFa?: string;
        reasoningFa?: string;
        rejectionReasonFa?: string;
        tp1AdjustmentFactor?: number;
      };

      const aiConfidence = Math.min(99, Math.max(0, Math.round(Number(parsed.aiConfidence) || 0)));
      const approved = Boolean(parsed.approved) && aiConfidence >= 82;

      let calibratedTp1: number | undefined;
      if (
        approved &&
        typeof parsed.tp1AdjustmentFactor === 'number' &&
        Number.isFinite(parsed.tp1AdjustmentFactor) &&
        parsed.tp1AdjustmentFactor >= 0.88 &&
        parsed.tp1AdjustmentFactor <= 1.05 &&
        Math.abs(parsed.tp1AdjustmentFactor - 1) >= 0.02 &&
        tp1Dist > 0
      ) {
        const newDist = tp1Dist * parsed.tp1AdjustmentFactor;
        calibratedTp1 = direction === 'LONG' ? signal.entryPrice + newDist : signal.entryPrice - newDist;
      }

      if (approved) this.totalApproved++;
      else this.totalVetoed++;

      const result: AiThinkingAuditResult = {
        approved,
        usedAiModel: true,
        modelName: 'gemini-4-hydrogen-xhigh',
        aiConfidence,
        setupPatternFa: String(parsed.setupPatternFa || 'تاییدیه هوش مصنوعی فکری Gemini 4'),
        reasoningFa: String(parsed.reasoningFa || signal.aiAnalysisPersian || ''),
        rejectionReasonFa: String(
          parsed.rejectionReasonFa ||
            `مدل فکری Gemini 4 این ستاپ را با اطمینان ${aiConfidence}٪ پرریسک تشخیص داد و مسدود کرد.`
        ),
        calibratedTp1,
      };

      this.lastDecisionSummary = {
        symbol,
        direction,
        approved,
        aiConfidence,
        reasonFa: approved ? result.reasoningFa : result.rejectionReasonFa,
        timestamp: now,
      };

      this.decisionCache.set(cacheKey, {
        expiresAt: now + AUDIT_CACHE_TTL_MS,
        result,
      });

      return result;
    } catch {
      // If Gemini API transiently fails or hits rate-limit, only allow rare >= 93% ultra-clean Layer-1 setups
      const allowFallback = signal.confluenceScore >= 93;
      if (!allowFallback) {
        this.totalVetoed++;
      }
      return {
        approved: allowFallback,
        usedAiModel: false,
        modelName: 'gemini-4-hydrogen-fallback',
        aiConfidence: signal.confluenceScore,
        setupPatternFa: 'فیلتر سخت‌گیرانه ساختاری ۹۳٪+',
        reasoningFa: signal.aiAnalysisPersian || '',
        rejectionReasonFa: 'خطا در دریافت تاییدیه مدل فکری Gemini 4 — برای حفظ سرمایه فقط ستاپ‌های بالای ۹۳٪ مجازند.',
      };
    }
  }
}

export const aiSignalBrain = new AiSignalBrain();
