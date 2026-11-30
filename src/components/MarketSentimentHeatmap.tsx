import React, { useMemo, useRef, useState, useEffect } from 'react';
import {
  ResponsiveContainer,
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  ZAxis,
  Tooltip,
} from 'recharts';
import { Flame, CheckCircle2, AlertTriangle } from 'lucide-react';
import { Candle, ScalpSignal } from '../types';
import {
  aggregateCandles,
  calculateEMA,
  calculateRSI,
  calculateMACD,
  calculateADX,
} from '../utils/indicators';

interface MarketSentimentHeatmapProps {
  signal: ScalpSignal;
  candles?: Candle[];
}

interface HeatmapCellData {
  x: number; // 0..3 timeframe index
  y: number; // 0..4 dimension index
  timeframe: string;
  timeframeLabel: string;
  dimension: string;
  intensity: number; // -100 (strong bearish) to +100 (strong bullish)
  absStrength: number; // 0..100
  statusLabel: string;
  detailText: string;
  isActiveTimeframe: boolean;
}

const TIMEFRAMES = [
  { key: '1m', label: '1M', titleFa: '۱ دقیقه' },
  { key: '5m', label: '5M', titleFa: '۵ دقیقه' },
  { key: '15m', label: '15M', titleFa: '۱۵ دقیقه' },
  { key: '1h', label: '1H/کلان', titleFa: 'روند کلان' },
];

const DIMENSIONS = [
  { idx: 0, label: 'سنتیمنت' },
  { idx: 1, label: 'حجم/نقدینگی' },
  { idx: 2, label: 'مومنتوم' },
  { idx: 3, label: 'روند EMA' },
  { idx: 4, label: 'انطباق کل' },
];

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(val)));
}

function getHeatmapTileStyle(intensity: number): { fill: string; stroke: string; textColor: string } {
  if (intensity >= 70) {
    return { fill: '#22c55e', stroke: '#4ade80', textColor: '#052e16' };
  }
  if (intensity >= 40) {
    return { fill: '#15803d', stroke: '#22c55e', textColor: '#ecfdf5' };
  }
  if (intensity >= 15) {
    return { fill: '#14532d', stroke: '#16a34a', textColor: '#bbf7d0' };
  }
  if (intensity <= -70) {
    return { fill: '#ef4444', stroke: '#f87171', textColor: '#450a0a' };
  }
  if (intensity <= -40) {
    return { fill: '#b91c1c', stroke: '#ef4444', textColor: '#fef2f2' };
  }
  if (intensity <= -15) {
    return { fill: '#7f1d1d', stroke: '#dc2626', textColor: '#fecaca' };
  }
  return { fill: '#252f3f', stroke: '#3b4a62', textColor: '#cbd5e1' };
}

function getIntensityStatusFa(intensity: number): string {
  if (intensity >= 70) return 'خرید قدرتمند (Strong Bullish)';
  if (intensity >= 35) return 'تمایل صعودی (Bullish)';
  if (intensity >= 15) return 'صعودی خفیف';
  if (intensity <= -70) return 'فروش قدرتمند (Strong Bearish)';
  if (intensity <= -35) return 'تمایل نزولی (Bearish)';
  if (intensity <= -15) return 'نزولی خفیف';
  return 'خنثی / رنج (Neutral)';
}

function computeTimeframeMetrics(
  tfCandles: Candle[],
  fallbackBias: 'BULLISH' | 'BEARISH' | 'NEUTRAL',
  newsSentiment: number,
  signalConfluence: number,
  signalDir: number
): { trend: number; momentum: number; volume: number; sentiment: number; overall: number } {
  if (tfCandles.length < 10) {
    const baseSign = fallbackBias === 'BULLISH' ? 1 : fallbackBias === 'BEARISH' ? -1 : 0;
    const baseMag = baseSign !== 0 ? Math.max(45, Math.min(88, signalConfluence * 0.9)) : 10;
    const trend = clamp(baseSign * baseMag, -96, 96);
    const momentum = clamp(baseSign * (baseMag - 6), -96, 96);
    const volume = clamp((signalDir !== 0 ? signalDir : baseSign) * (baseMag - 8), -96, 96);
    const sentiment = clamp(newsSentiment * 0.5 + baseSign * 35, -96, 96);
    const overall = clamp(trend * 0.35 + momentum * 0.3 + volume * 0.2 + sentiment * 0.15, -96, 96);
    return { trend, momentum, volume, sentiment, overall };
  }

  const closes = tfCandles.map(c => c.close);
  const lastIdx = closes.length - 1;
  const lastClose = closes[lastIdx];

  const emaFast = calculateEMA(closes, Math.min(5, Math.max(3, Math.floor(closes.length / 4))));
  const emaSlow = calculateEMA(closes, Math.min(13, Math.max(6, Math.floor(closes.length / 2))));
  const fastVal = emaFast[lastIdx] ?? lastClose;
  const slowVal = emaSlow[lastIdx] ?? lastClose;
  const emaSpreadPct = slowVal > 0 ? ((fastVal - slowVal) / slowVal) * 100 : 0;
  const priceVsSlowPct = slowVal > 0 ? ((lastClose - slowVal) / slowVal) * 100 : 0;

  let trendScore = clamp(emaSpreadPct * 220 + priceVsSlowPct * 110, -95, 95);
  if (Math.abs(trendScore) < 18 && fallbackBias !== 'NEUTRAL') {
    trendScore = fallbackBias === 'BULLISH' ? 42 : -42;
  }

  const rsiArr = calculateRSI(closes, Math.min(14, Math.max(5, closes.length - 2)));
  const rsi = rsiArr[lastIdx] ?? 50;
  const macd = calculateMACD(closes);
  const hist = macd.histogram[lastIdx] ?? 0;
  const prevHist = macd.histogram[Math.max(0, lastIdx - 1)] ?? 0;
  const histDir = hist > 0 ? 1 : hist < 0 ? -1 : 0;
  const histAccel = hist > prevHist ? 12 : hist < prevHist ? -12 : 0;
  const momentumScore = clamp((rsi - 50) * 2.3 + histDir * 25 + histAccel, -95, 95);

  // Volume & directional pressure over recent 5 candles
  const recent = tfCandles.slice(-5);
  const avgVol = tfCandles.reduce((a, c) => a + c.volume, 0) / tfCandles.length || 1;
  let buyVol = 0;
  let sellVol = 0;
  for (const c of recent) {
    if (c.close >= c.open) buyVol += c.volume;
    else sellVol += c.volume;
  }
  const totalRecentVol = buyVol + sellVol || 1;
  const volImbalance = ((buyVol - sellVol) / totalRecentVol) * 100;
  const volRatioBoost = Math.min(1.4, (recent[recent.length - 1].volume / avgVol));
  const volumeScore = clamp(volImbalance * (0.65 + volRatioBoost * 0.25), -95, 95);

  const adxData = calculateADX(tfCandles, Math.min(14, Math.max(4, Math.floor(tfCandles.length / 3))));
  const diBias = adxData.plusDI - adxData.minusDI;
  const sentimentScore = clamp(newsSentiment * 0.45 + diBias * 1.6 + (trendScore * 0.25), -95, 95);

  const overallScore = clamp(
    trendScore * 0.34 + momentumScore * 0.28 + volumeScore * 0.22 + sentimentScore * 0.16,
    -96,
    96
  );

  return {
    trend: trendScore,
    momentum: momentumScore,
    volume: volumeScore,
    sentiment: sentimentScore,
    overall: overallScore,
  };
}

export const MarketSentimentHeatmap: React.FC<MarketSentimentHeatmapProps> = ({
  signal,
  candles = [],
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [chartWidth, setChartWidth] = useState<number>(420);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateWidth = () => {
      if (el.clientWidth > 0) setChartWidth(el.clientWidth);
    };
    updateWidth();
    if (typeof ResizeObserver !== 'undefined') {
      const obs = new ResizeObserver(updateWidth);
      obs.observe(el);
      return () => obs.disconnect();
    }
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

  const signalDir =
    signal.type === 'STRONG_BUY' || signal.type === 'BUY'
      ? 1
      : signal.type === 'STRONG_SELL' || signal.type === 'SELL'
        ? -1
        : 0;

  const { cells, alignedCount, netIntensity } = useMemo(() => {
    const newsSent = signal.newsFilterStatus?.sentimentScore ?? 0;
    const baseScore = signal.confluenceScore || 50;

    // Derive TF series from live candles when available
    const candles1m = candles;
    const candles5m = candles.length >= 20 ? aggregateCandles(candles, 5) : [];
    const candles15m = candles.length >= 45 ? aggregateCandles(candles, 15) : [];
    const candlesMacro = candles.length >= 60 ? aggregateCandles(candles, 25) : [];

    const m1 = computeTimeframeMetrics(
      candles1m,
      signal.multiTimeframeStatus.tf1m,
      newsSent,
      baseScore,
      signalDir
    );
    const m5 = computeTimeframeMetrics(
      candles5m,
      signal.multiTimeframeStatus.tf5m,
      newsSent,
      baseScore,
      signalDir
    );
    const m15 = computeTimeframeMetrics(
      candles15m,
      signal.multiTimeframeStatus.tf15m,
      newsSent,
      baseScore,
      signalDir
    );

    // Macro 1H estimate combines macro candles + higher TF bias
    const macroBias =
      signal.multiTimeframeStatus.tf15m !== 'NEUTRAL'
        ? signal.multiTimeframeStatus.tf15m
        : signal.multiTimeframeStatus.tf5m;
    const m1h = computeTimeframeMetrics(candlesMacro, macroBias, newsSent, baseScore, signalDir);

    // Calibrate active timeframe column overall score to stay consistent with signal.confluenceScore when directional
    const activeTfIdx =
      signal.timeframe === '1m'
        ? 0
        : signal.timeframe === '5m'
          ? 1
          : signal.timeframe === '15m'
            ? 2
            : 3;

    const tfMetrics = [m1, m5, m15, m1h];

    if (signalDir !== 0) {
      // Blend active timeframe column with verified SignalEngine confluence factors
      const passedFactors = signal.confluenceFactors.filter(f => f.passed).length;
      const totalFactors = Math.max(1, signal.confluenceFactors.length);
      const factorRatio = passedFactors / totalFactors;
      const activeM = tfMetrics[activeTfIdx];
      activeM.overall = clamp(signalDir * Math.max(baseScore, factorRatio * 95), -97, 97);
    }

    const builtCells: HeatmapCellData[] = [];
    tfMetrics.forEach((m, tfIdx) => {
      const tfMeta = TIMEFRAMES[tfIdx];
      const isActive = tfIdx === activeTfIdx;
      const values = [m.sentiment, m.volume, m.momentum, m.trend, m.overall];

      values.forEach((val, dimIdx) => {
        const dimMeta = DIMENSIONS[dimIdx];
        builtCells.push({
          x: tfIdx,
          y: dimIdx,
          timeframe: tfMeta.label,
          timeframeLabel: tfMeta.titleFa,
          dimension: dimMeta.label,
          intensity: val,
          absStrength: Math.abs(val),
          statusLabel: getIntensityStatusFa(val),
          detailText:
            dimIdx === 4
              ? `شدت انطباق ${tfMeta.titleFa}: ${val >= 0 ? '+' : ''}${val}٪`
              : `${dimMeta.label} در ${tfMeta.titleFa}: ${val >= 0 ? '+' : ''}${val}٪`,
          isActiveTimeframe: isActive,
        });
      });
    });

    const targetDir = signalDir !== 0 ? signalDir : m1.overall >= 0 ? 1 : -1;
    const aligned = tfMetrics.filter(m =>
      targetDir > 0 ? m.overall >= 20 : m.overall <= -20
    ).length;
    const avgNet = Math.round(
      tfMetrics.reduce((acc, m) => acc + m.overall, 0) / tfMetrics.length
    );

    return { cells: builtCells, alignedCount: aligned, netIntensity: avgNet };
  }, [candles, signal, signalDir]);

  // Compute exact cell dimensions based on chart container width so tiles form a seamless heatmap grid
  const yAxisWidth = 76;
  const plotWidth = Math.max(200, chartWidth - yAxisWidth - 24);
  const tileWidth = Math.max(44, Math.floor(plotWidth / 4) - 6);
  const tileHeight = 30;

  const renderHeatmapTile = (props: any) => {
    const { cx, cy, payload } = props as {
      cx?: number;
      cy?: number;
      payload?: HeatmapCellData;
    };
    if (typeof cx !== 'number' || typeof cy !== 'number' || !payload) {
      return <g />;
    }

    const { fill, stroke, textColor } = getHeatmapTileStyle(payload.intensity);
    const xPos = cx - tileWidth / 2;
    const yPos = cy - tileHeight / 2;
    const formattedVal = `${payload.intensity > 0 ? '+' : ''}${payload.intensity}٪`;

    return (
      <g className="cursor-pointer transition-opacity hover:opacity-90">
        <rect
          x={xPos}
          y={yPos}
          width={tileWidth}
          height={tileHeight}
          rx={2}
          ry={2}
          fill={fill}
          stroke={payload.isActiveTimeframe && payload.y === 4 ? '#38bdf8' : stroke}
          strokeWidth={payload.isActiveTimeframe && payload.y === 4 ? 2 : 1}
        />
        <text
          x={cx}
          y={cy + 4}
          textAnchor="middle"
          fill={textColor}
          fontSize={11}
          fontWeight={800}
          fontFamily="JetBrains Mono, monospace"
        >
          {formattedVal}
        </text>
      </g>
    );
  };

  return (
    <div
      id="market-sentiment-heatmap"
      className="bg-[#111620] border border-[#2d3748] p-3.5 flex flex-col gap-3"
      dir="rtl"
    >
      {/* Header Row */}
      <div className="flex items-center justify-between flex-wrap gap-2 border-b border-[#232d3f] pb-2.5">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 bg-[#1a202c] border border-[#2d3748] flex items-center justify-center text-[#ed8936]">
            <Flame className="w-4 h-4" />
          </div>
          <div>
            <h4 className="text-xs font-black text-white tracking-wide flex items-center gap-1.5">
              <span>نقشه حرارتی شدت سنتیمنت و انطباق</span>
              <span className="text-[10px] font-mono text-[#38bdf8] font-normal">
                (Market Sentiment Intensity)
              </span>
            </h4>
            <p className="text-[10px] text-[#718096]">
              قدرت هم‌گرایی اندیکاتورها و مومنتوم معامله فعال در ۴ تایم‌فریم هم‌زمان
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 font-mono text-[10px]">
          <span
            className={`px-2 py-1 border font-bold flex items-center gap-1 ${
              alignedCount >= 3
                ? 'bg-[#0f2419] border-[#48bb78]/50 text-[#48bb78]'
                : 'bg-[#1f1913] border-[#ed8936]/50 text-[#ed8936]'
            }`}
          >
            {alignedCount >= 3 ? (
              <CheckCircle2 className="w-3 h-3 text-[#48bb78]" />
            ) : (
              <AlertTriangle className="w-3 h-3 text-[#ed8936]" />
            )}
            <span>{alignedCount}/4 تایم‌فریم هم‌جهت</span>
          </span>

          <span
            className={`px-2 py-1 border font-black ${
              netIntensity >= 20
                ? 'bg-[#14532d]/60 border-[#22c55e]/50 text-[#4ade80]'
                : netIntensity <= -20
                  ? 'bg-[#7f1d1d]/60 border-[#ef4444]/50 text-[#f87171]'
                  : 'bg-[#1a202c] border-[#2d3748] text-[#94a3b8]'
            }`}
            dir="ltr"
          >
            NET: {netIntensity > 0 ? '+' : ''}
            {netIntensity}%
          </span>
        </div>
      </div>

      {/* Recharts Heatmap Matrix */}
      <div ref={containerRef} className="w-full h-[215px]" dir="ltr">
        <ResponsiveContainer width="100%" height="100%">
          <ScatterChart margin={{ top: 10, right: 12, bottom: 6, left: 6 }}>
            <XAxis
              type="number"
              dataKey="x"
              domain={[-0.5, 3.5]}
              ticks={[0, 1, 2, 3]}
              tickFormatter={(val: number) => TIMEFRAMES[val]?.label ?? ''}
              axisLine={{ stroke: '#2d3748' }}
              tickLine={false}
              tick={{ fill: '#cbd5e1', fontSize: 11, fontWeight: 700, fontFamily: 'JetBrains Mono, monospace' }}
              orientation="top"
            />
            <YAxis
              type="number"
              dataKey="y"
              domain={[-0.5, 4.5]}
              ticks={[0, 1, 2, 3, 4]}
              width={yAxisWidth}
              tickFormatter={(val: number) => DIMENSIONS[val]?.label ?? ''}
              axisLine={{ stroke: '#2d3748' }}
              tickLine={false}
              tick={{ fill: '#94a3b8', fontSize: 10, fontWeight: 700 }}
            />
            <ZAxis type="number" dataKey="absStrength" range={[100, 100]} />
            <Tooltip
              cursor={{ strokeDasharray: '3 3', stroke: '#38bdf8' }}
              content={({ active, payload }) => {
                if (!active || !payload || !payload[0]) return null;
                const d = payload[0].payload as HeatmapCellData;
                const isBull = d.intensity >= 15;
                const isBear = d.intensity <= -15;
                return (
                  <div
                    className="bg-[#0f141e] border border-[#38bdf8]/60 p-2.5 shadow-2xl text-right text-[11px] min-w-[190px]"
                    dir="rtl"
                  >
                    <div className="flex items-center justify-between gap-3 border-b border-[#1e293b] pb-1 mb-1.5">
                      <strong className="text-white font-bold">
                        {d.dimension} ({d.timeframe})
                      </strong>
                      <span
                        className={`font-mono font-black ${
                          isBull ? 'text-[#4ade80]' : isBear ? 'text-[#f87171]' : 'text-[#94a3b8]'
                        }`}
                        dir="ltr"
                      >
                        {d.intensity > 0 ? '+' : ''}
                        {d.intensity}%
                      </span>
                    </div>
                    <div className="text-[#cbd5e1] text-[10px] mb-1">{d.statusLabel}</div>
                    <div className="text-[#94a3b8] text-[10px]">{d.detailText}</div>
                  </div>
                );
              }}
            />
            <Scatter
              data={cells}
              shape={renderHeatmapTile}
              isAnimationActive={false}
            />
          </ScatterChart>
        </ResponsiveContainer>
      </div>

      {/* Heat Intensity Scale Legend */}
      <div className="flex items-center justify-between gap-2 text-[10px] font-mono pt-1 border-t border-[#232d3f] flex-wrap">
        <span className="text-[#f87171] font-bold">فروش شدید (-100%)</span>
        <div className="flex-1 min-w-[120px] h-2 rounded-xs overflow-hidden flex border border-[#2d3748]" dir="ltr">
          <div className="flex-1 bg-[#ef4444]" />
          <div className="flex-1 bg-[#b91c1c]" />
          <div className="flex-1 bg-[#7f1d1d]" />
          <div className="flex-1 bg-[#252f3f]" />
          <div className="flex-1 bg-[#14532d]" />
          <div className="flex-1 bg-[#15803d]" />
          <div className="flex-1 bg-[#22c55e]" />
        </div>
        <span className="text-[#4ade80] font-bold">خرید شدید (+100%)</span>
      </div>
    </div>
  );
};
