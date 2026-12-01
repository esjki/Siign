import React, { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import { Candle, TechnicalIndicators, ScalpSignal, MetaTraderSyncConfig, Timeframe, TraderLivePosition, WhaleOrderPrint } from '../types';
import { computeAllIndicators, computeIndicatorSeries, IndicatorSeries } from '../utils/indicators';
import { 
  ZoomIn, 
  ZoomOut, 
  RotateCcw, 
  Maximize2, 
  Minimize2, 
  Smartphone, 
  ChevronRight,
  Expand,
  Shrink,
  Sliders,
  Eye,
  EyeOff,
  Clock,
  Sparkles,
  Layers,
  X
} from 'lucide-react';

export const TIMEFRAMES: Array<{ id: Timeframe; label: string; description: string }> = [
  { id: '1m', label: '1m', description: 'اسکلپ سریع ۱ دقیقه' },
  { id: '5m', label: '5m', description: 'اسکلپ استاندارد ۵ دقیقه' },
  { id: '15m', label: '15m', description: 'روند کوتاه‌مدت ۱۵ دقیقه' },
  { id: '30m', label: '30m', description: 'میان‌روزی ۳۰ دقیقه' },
  { id: '1h', label: '1H', description: 'روند ساعتی ۱ ساعته' },
  { id: '4h', label: '4H', description: 'روند اصلی ۴ ساعته' },
  { id: '1d', label: '1D', description: 'روند کلان روزانه' },
];

interface CandlestickChartProps {
  candles: Candle[];
  signal: ScalpSignal | null;
  pairName: string;
  currentPrice: number;
  mtConfig?: MetaTraderSyncConfig;
  onOpenMtSync?: () => void;
  isWide?: boolean;
  onToggleWide?: () => void;
  timeframe?: Timeframe;
  onSelectTimeframe?: (tf: Timeframe) => void;
  traderOverlay?: TraderLivePosition | null;
  onClearTraderOverlay?: () => void;
  whaleOverlay?: WhaleOrderPrint | null;
  onClearWhaleOverlay?: () => void;
}

export const CandlestickChart: React.FC<CandlestickChartProps> = ({
  candles,
  signal,
  pairName,
  currentPrice,
  mtConfig,
  onOpenMtSync,
  isWide = false,
  onToggleWide,
  timeframe = '1m',
  onSelectTimeframe,
  traderOverlay,
  onClearTraderOverlay,
  whaleOverlay,
  onClearWhaleOverlay,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Clean Chart Mode (حالت چارت خلوت و بدون شلوغی)
  const [isCleanMode, setIsCleanMode] = useState(false);

  // Indicator Visibility Toggles
  const [showEma, setShowEma] = useState(true);
  const [showVwap, setShowVwap] = useState(true);
  const [showBollinger, setShowBollinger] = useState(false);
  const [showSmc, setShowSmc] = useState(false); // Default to clean, user can enable
  const [showVolume, setShowVolume] = useState(true);
  // Default RSI subplot to false so candlestick chart gets 100% vertical space and maximum size
  const [showRsiSubplot, setShowRsiSubplot] = useState(false);
  const [showExtremes, setShowExtremes] = useState(true);
  const [showSignalLevels, setShowSignalLevels] = useState(true);

  // Zoom & Pan state - Default to 25 candles for BIG, BOLD, CLEAR candlesticks
  const [visibleCandleCount, setVisibleCandleCount] = useState(25);
  const [panOffset, setPanOffset] = useState(0); // 0 = viewing latest candles, >0 = panned back
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [crosshairPos, setCrosshairPos] = useState<{ x: number; y: number; price: number; time: number } | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [dimensions, setDimensions] = useState<{ width: number; height: number }>({ width: 850, height: 550 });

  // Dragging / Pan refs
  const isDraggingRef = useRef(false);
  const dragStartXRef = useRef(0);
  const dragInitialPanRef = useRef(0);
  const pinchStartDistanceRef = useRef<number | null>(null);
  const pinchInitialCandleCountRef = useRef(25);

  // Compute full historical indicator series for dynamic curves
  const indicatorSeries = useMemo(() => {
    return computeIndicatorSeries(candles);
  }, [candles]);

  const activeIndicators = indicatorSeries.current;

  // Responsive Dimensions Observer
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const updateSize = () => {
      const rect = container.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setDimensions({ width: rect.width, height: rect.height });
      }
    };

    updateSize();

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        updateSize();
      });
      resizeObserver.observe(container);
    }

    window.addEventListener('resize', updateSize);
    window.addEventListener('orientationchange', updateSize);

    return () => {
      if (resizeObserver) resizeObserver.disconnect();
      window.removeEventListener('resize', updateSize);
      window.removeEventListener('orientationchange', updateSize);
    };
  }, [isFullscreen, isWide]);

  // Fullscreen escape key listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFullscreen) {
        setIsFullscreen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isFullscreen]);

  // Main Canvas Render Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || candles.length === 0) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = Math.max(320, dimensions.width);
    const height = Math.max(340, dimensions.height);

    const isJpyPair = pairName.includes('JPY');
    const isNonJpyForex = !isJpyPair && (
      pairName.includes('EUR') ||
      pairName.includes('GBP') ||
      pairName.includes('AUD') ||
      pairName.includes('CAD') ||
      pairName.includes('CHF')
    );
    const formatPriceWithPrecision = (p: number) => {
      if (isJpyPair) return p.toFixed(3);
      if (isNonJpyForex || (p > 0.5 && p < 3)) return p.toFixed(5);
      if (p >= 1000) return p.toFixed(2);
      if (p >= 10) return p.toFixed(3);
      return p.toFixed(4);
    };

    // Support High-DPI / Retina Displays with crisp pixel alignment
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.scale(dpr, dpr);

    // Deep obsidian trading backdrop
    ctx.fillStyle = '#0a0e14';
    ctx.fillRect(0, 0, width, height);

    // Layout configuration
    const isMobile = width < 600;
    const rsiHeight = showRsiSubplot ? (isMobile ? 75 : 95) : 0;
    const timeAxisHeight = 28;
    const mainChartHeight = Math.max(200, height - rsiHeight - timeAxisHeight);
    const rightMargin = isMobile ? 68 : 84; // Room for clear bold price numbers
    const chartWidth = Math.max(100, width - rightMargin);

    // Calculate visible slice based on visibleCandleCount and panOffset
    const totalCandles = candles.length;
    const clampedOffset = Math.max(0, Math.min(panOffset, totalCandles - 10));
    const endIndex = totalCandles - clampedOffset;
    const startIndex = Math.max(0, endIndex - visibleCandleCount);
    const visibleCandles = candles.slice(startIndex, endIndex);

    if (visibleCandles.length === 0) return;

    // Determine Price Range in visible area
    let minPrice = Math.min(...visibleCandles.map(c => c.low));
    let maxPrice = Math.max(...visibleCandles.map(c => c.high));

    // Incorporate Bollinger Bands in price range if enabled
    if (showBollinger && indicatorSeries.bollinger.upper.length > 0) {
      for (let i = 0; i < visibleCandles.length; i++) {
        const fullIdx = startIndex + i;
        const up = indicatorSeries.bollinger.upper[fullIdx];
        const low = indicatorSeries.bollinger.lower[fullIdx];
        if (up && !isNaN(up)) maxPrice = Math.max(maxPrice, up);
        if (low && !isNaN(low)) minPrice = Math.min(minPrice, low);
      }
    }

    // Incorporate Signal Entry/SL/TP in price range if present
    if (signal && signal.type !== 'WAIT_CHOPPY') {
      minPrice = Math.min(minPrice, signal.stopLoss);
      maxPrice = Math.max(maxPrice, signal.tp2 || signal.tp1);
    }

    // Include current live price in range
    minPrice = Math.min(minPrice, currentPrice);
    maxPrice = Math.max(maxPrice, currentPrice);

    const priceSpan = maxPrice - minPrice || 1;
    const pricePadding = priceSpan * 0.08;
    minPrice -= pricePadding;
    maxPrice += pricePadding;
    const priceRange = maxPrice - minPrice;

    // Coordinate conversion helpers
    const priceToY = (price: number) => {
      return mainChartHeight - ((price - minPrice) / priceRange) * (mainChartHeight - 28) - 14;
    };

    const yToPrice = (y: number) => {
      return minPrice + ((mainChartHeight - y - 14) / (mainChartHeight - 28)) * priceRange;
    };

    const candleCount = visibleCandles.length;
    const candleSpacing = chartWidth / candleCount;
    // Bold wide candles (82% of slot width, min 6px)
    const candleWidth = Math.max(6, candleSpacing * 0.82);

    // Helper for crisp 1px lines
    const snapToPixel = (val: number) => Math.floor(val) + 0.5;

    // 1. Grid Lines & Horizontal Price Scale (MetaTrader 5 style)
    const priceSteps = isMobile ? 5 : 7;
    ctx.strokeStyle = '#161e2e';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);

    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 11px JetBrains Mono, ui-monospace, monospace';
    ctx.textAlign = 'left';

    for (let i = 0; i <= priceSteps; i++) {
      const p = minPrice + (priceRange / priceSteps) * i;
      const y = snapToPixel(priceToY(p));

      // Horizontal grid line
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(chartWidth, y);
      ctx.stroke();

      // Right axis price tick label (clear & prominent)
      const formattedPrice = formatPriceWithPrecision(p);
      ctx.fillText(formattedPrice, chartWidth + 7, y + 4);
    }
    ctx.setLineDash([]);

    // Right Price Axis Divider Border
    ctx.strokeStyle = '#222f42';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(chartWidth, 0);
    ctx.lineTo(chartWidth, mainChartHeight);
    ctx.stroke();

    // 2. Vertical Grid & Time Scale on X-Axis
    const timeInterval = Math.max(1, Math.floor(candleCount / (isMobile ? 4 : 6)));
    ctx.strokeStyle = '#161e2e';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 4]);
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 11px JetBrains Mono, monospace';
    ctx.textAlign = 'center';

    for (let i = 0; i < candleCount; i += timeInterval) {
      const candle = visibleCandles[i];
      const x = snapToPixel(i * candleSpacing + candleSpacing / 2);

      // Vertical grid line through main chart
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, mainChartHeight);
      ctx.stroke();

      // Format time label (HH:mm or MM/DD depending on timeframe)
      const date = new Date(candle.time);
      const timeStr = timeframe === '1d'
        ? `${date.getMonth() + 1}/${date.getDate()}`
        : (timeframe === '4h' || timeframe === '1h')
          ? `${date.getMonth() + 1}/${date.getDate()} ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })}`
          : date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
      ctx.fillText(timeStr, x, mainChartHeight + 18);
    }
    ctx.setLineDash([]);

    // Time Axis Divider Line
    ctx.strokeStyle = '#222f42';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, mainChartHeight);
    ctx.lineTo(width, mainChartHeight);
    ctx.stroke();

    // 3. Volume Sub-bars (Bottom 20% of Main Chart)
    if (showVolume) {
      const maxVolume = Math.max(...visibleCandles.map(c => c.volume), 1);
      const volAreaHeight = mainChartHeight * 0.20;

      visibleCandles.forEach((c, idx) => {
        const x = idx * candleSpacing + candleSpacing / 2;
        const volHeight = Math.max(2, (c.volume / maxVolume) * volAreaHeight);
        const y = mainChartHeight - volHeight;
        const isBullish = c.close >= c.open;

        ctx.fillStyle = isBullish ? 'rgba(34, 197, 94, 0.25)' : 'rgba(239, 68, 68, 0.25)';
        ctx.fillRect(x - candleWidth / 2, y, candleWidth, volHeight);
      });
    }

    // 4. Bollinger Bands (if enabled)
    if (showBollinger && indicatorSeries.bollinger.upper.length > 0) {
      const { upper, lower, middle } = indicatorSeries.bollinger;

      ctx.beginPath();
      let started = false;
      for (let i = 0; i < candleCount; i++) {
        const fullIdx = startIndex + i;
        const up = upper[fullIdx];
        if (up !== undefined && !isNaN(up)) {
          const x = i * candleSpacing + candleSpacing / 2;
          const y = priceToY(up);
          if (!started) {
            ctx.moveTo(x, y);
            started = true;
          } else {
            ctx.lineTo(x, y);
          }
        }
      }
      for (let i = candleCount - 1; i >= 0; i--) {
        const fullIdx = startIndex + i;
        const low = lower[fullIdx];
        if (low !== undefined && !isNaN(low)) {
          const x = i * candleSpacing + candleSpacing / 2;
          const y = priceToY(low);
          ctx.lineTo(x, y);
        }
      }
      ctx.closePath();
      ctx.fillStyle = 'rgba(99, 102, 241, 0.08)';
      ctx.fill();

      const drawBandLine = (data: number[], color: string, isDashed = false) => {
        ctx.beginPath();
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.4;
        if (isDashed) ctx.setLineDash([3, 3]);
        else ctx.setLineDash([]);

        let first = true;
        for (let i = 0; i < candleCount; i++) {
          const fullIdx = startIndex + i;
          const val = data[fullIdx];
          if (val !== undefined && !isNaN(val)) {
            const x = i * candleSpacing + candleSpacing / 2;
            const y = priceToY(val);
            if (first) {
              ctx.moveTo(x, y);
              first = false;
            } else {
              ctx.lineTo(x, y);
            }
          }
        }
        ctx.stroke();
        ctx.setLineDash([]);
      };

      drawBandLine(upper, '#818cf8');
      drawBandLine(lower, '#818cf8');
      drawBandLine(middle, '#6366f1', true);
    }

    // 5. Smart Money Concepts (Order Blocks & Fair Value Gaps - Non-intrusive)
    if (!isCleanMode && showSmc) {
      // Only draw 2 most recent active Order Blocks in subtle mode
      const recentObs = indicatorSeries.orderBlocks.slice(-2);
      recentObs.forEach(ob => {
        const yTop = priceToY(ob.high);
        const yBottom = priceToY(ob.low);
        const h = Math.max(3, Math.abs(yBottom - yTop));
        const isBullish = ob.type === 'BULLISH';

        // Draw in the right 40% of the chart so left candles remain crystal clear
        const boxX = chartWidth * 0.60;
        const boxW = chartWidth * 0.40;

        ctx.fillStyle = isBullish ? 'rgba(34, 197, 94, 0.08)' : 'rgba(239, 68, 68, 0.08)';
        ctx.fillRect(boxX, Math.min(yTop, yBottom), boxW, h);

        ctx.strokeStyle = isBullish ? 'rgba(34, 197, 94, 0.4)' : 'rgba(239, 68, 68, 0.4)';
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 2]);
        ctx.strokeRect(boxX, Math.min(yTop, yBottom), boxW, h);
        ctx.setLineDash([]);

        ctx.fillStyle = isBullish ? '#4ade80' : '#f87171';
        ctx.font = 'bold 9px JetBrains Mono, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(isBullish ? 'OB Bullish' : 'OB Bearish', boxX + 6, Math.min(yTop, yBottom) + Math.min(h, 10));
      });

      // Recent 2 FVGs
      const recentFvgs = indicatorSeries.fairValueGaps.slice(-2);
      recentFvgs.forEach(fvg => {
        const yTop = priceToY(fvg.top);
        const yBottom = priceToY(fvg.bottom);
        const h = Math.max(2, Math.abs(yBottom - yTop));
        const isBullish = fvg.type === 'BULLISH';

        const boxX = chartWidth * 0.70;
        const boxW = chartWidth * 0.30;

        ctx.fillStyle = isBullish ? 'rgba(56, 189, 248, 0.07)' : 'rgba(251, 146, 60, 0.07)';
        ctx.fillRect(boxX, Math.min(yTop, yBottom), boxW, h);

        ctx.strokeStyle = isBullish ? 'rgba(56, 189, 248, 0.35)' : 'rgba(251, 146, 60, 0.35)';
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 3]);
        ctx.strokeRect(boxX, Math.min(yTop, yBottom), boxW, h);
        ctx.setLineDash([]);
      });
    }

    // 6. Draw Dynamic EMA & VWAP Trailing Curves (Crisp and Non-intrusive)
    const drawIndicatorCurve = (seriesData: number[], color: string, lineWidth = 1.6, isDashed = false) => {
      ctx.beginPath();
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      if (isDashed) ctx.setLineDash([4, 3]);
      else ctx.setLineDash([]);

      let started = false;
      for (let i = 0; i < candleCount; i++) {
        const fullIdx = startIndex + i;
        const val = seriesData[fullIdx];
        if (val !== undefined && !isNaN(val)) {
          const x = i * candleSpacing + candleSpacing / 2;
          const y = priceToY(val);
          if (!started) {
            ctx.moveTo(x, y);
            started = true;
          } else {
            ctx.lineTo(x, y);
          }
        }
      }
      ctx.stroke();
      ctx.setLineDash([]);
    };

    if (!isCleanMode && showEma) {
      drawIndicatorCurve(indicatorSeries.ema9, '#38bdf8', 1.8);
      drawIndicatorCurve(indicatorSeries.ema21, '#fb923c', 1.6);
      drawIndicatorCurve(indicatorSeries.ema50, '#c084fc', 1.6);
    }

    if (!isCleanMode && showVwap) {
      drawIndicatorCurve(indicatorSeries.vwap, '#eab308', 2.0, true);
    }

    // 7. Candlesticks (Big, Bold, Crisp MetaTrader / TradingView style)
    let highestCandleIdx = 0;
    let lowestCandleIdx = 0;
    let highestCandleVal = -Infinity;
    let lowestCandleVal = Infinity;

    visibleCandles.forEach((c, idx) => {
      if (c.high > highestCandleVal) {
        highestCandleVal = c.high;
        highestCandleIdx = idx;
      }
      if (c.low < lowestCandleVal) {
        lowestCandleVal = c.low;
        lowestCandleIdx = idx;
      }

      const x = idx * candleSpacing + candleSpacing / 2;
      const xPixel = snapToPixel(x);
      const yOpen = priceToY(c.open);
      const yClose = priceToY(c.close);
      const yHigh = priceToY(c.high);
      const yLow = priceToY(c.low);

      const isBullish = c.close >= c.open;
      const bodyColor = isBullish ? '#22c55e' : '#ef4444';
      const wickColor = isBullish ? '#16a34a' : '#dc2626';

      // Thick 1.8px Wick so it is clearly visible
      ctx.strokeStyle = wickColor;
      ctx.lineWidth = candleWidth > 12 ? 2.0 : 1.6;
      ctx.beginPath();
      ctx.moveTo(xPixel, yHigh);
      ctx.lineTo(xPixel, yLow);
      ctx.stroke();

      // Candle Solid Body
      ctx.fillStyle = bodyColor;
      const bodyTop = Math.min(yOpen, yClose);
      const bodyHeight = Math.max(Math.abs(yClose - yOpen), 2.5);
      const bodyLeft = x - candleWidth / 2;
      ctx.fillRect(bodyLeft, bodyTop, candleWidth, bodyHeight);

      // Clean crisp contour
      ctx.strokeStyle = isBullish ? '#15803d' : '#b91c1c';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(bodyLeft, bodyTop, candleWidth, bodyHeight);
    });

    // 8. Extreme Peak & Valley Markers (H: ... and L: ...) with high-contrast pills
    if (showExtremes && candleCount >= 5) {
      // High marker pill
      const highX = highestCandleIdx * candleSpacing + candleSpacing / 2;
      const highY = priceToY(highestCandleVal);
      const highLabel = `سقف: ${formatPriceWithPrecision(highestCandleVal)}`;
      
      ctx.font = 'bold 10px JetBrains Mono, monospace';
      const highTextW = ctx.measureText(highLabel).width + 8;
      const pillX = Math.max(4, Math.min(chartWidth - highTextW - 4, highX - highTextW / 2));
      
      ctx.fillStyle = '#14532d'; // Dark green pill
      ctx.strokeStyle = '#22c55e';
      ctx.lineWidth = 1;
      ctx.fillRect(pillX, highY - 20, highTextW, 16);
      ctx.strokeRect(pillX, highY - 20, highTextW, 16);
      
      ctx.fillStyle = '#4ade80';
      ctx.textAlign = 'center';
      ctx.fillText(highLabel, pillX + highTextW / 2, highY - 8);

      // Low marker pill
      const lowX = lowestCandleIdx * candleSpacing + candleSpacing / 2;
      const lowY = priceToY(lowestCandleVal);
      const lowLabel = `کف: ${formatPriceWithPrecision(lowestCandleVal)}`;
      const lowTextW = ctx.measureText(lowLabel).width + 8;
      const lowPillX = Math.max(4, Math.min(chartWidth - lowTextW - 4, lowX - lowTextW / 2));

      ctx.fillStyle = '#7f1d1d'; // Dark red pill
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 1;
      ctx.fillRect(lowPillX, lowY + 6, lowTextW, 16);
      ctx.strokeRect(lowPillX, lowY + 6, lowTextW, 16);

      ctx.fillStyle = '#f87171';
      ctx.textAlign = 'center';
      ctx.fillText(lowLabel, lowPillX + lowTextW / 2, lowY + 18);
    }

    // 9. Scalp Signal Overlay (Entry, Take Profits, Stop Loss - Ultra Clean TradingView Style)
    if (showSignalLevels && signal && signal.type !== 'WAIT_CHOPPY') {
      const drawSignalLevel = (price: number, label: string, color: string, isDashed = true) => {
        const y = snapToPixel(priceToY(price));
        ctx.beginPath();
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.6;
        if (isDashed) ctx.setLineDash([4, 3]);
        else ctx.setLineDash([]);
        ctx.moveTo(chartWidth * 0.2, y);
        ctx.lineTo(chartWidth, y);
        ctx.stroke();
        ctx.setLineDash([]);

        // Right axis price badge (Clean & Crisp)
        ctx.fillStyle = color;
        ctx.fillRect(chartWidth, y - 10, rightMargin - 2, 20);
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 10px JetBrains Mono, monospace';
        ctx.textAlign = 'left';
        ctx.fillText(`${label} ${formatPriceWithPrecision(price)}`, chartWidth + 5, y + 4);
      };

      // Clean reference lines WITHOUT washing out candles with big colored blocks
      drawSignalLevel(signal.entryPrice, 'ENTRY', '#e2e8f0', false);
      drawSignalLevel(signal.stopLoss, 'SL', '#ef4444');
      drawSignalLevel(signal.tp1, 'TP1', '#22c55e');
      if (signal.tp2) drawSignalLevel(signal.tp2, 'TP2', '#16a34a');
    }

    // 9.5. Selected Top Trader Levels Overlay (سطوح تریدر برتر انتخابی)
    if (traderOverlay) {
      const drawTraderLevel = (price: number, label: string, color: string) => {
        const y = snapToPixel(priceToY(price));
        ctx.beginPath();
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.0;
        ctx.setLineDash([6, 3]);
        ctx.moveTo(0, y);
        ctx.lineTo(chartWidth, y);
        ctx.stroke();
        ctx.setLineDash([]);

        // Right badge
        ctx.fillStyle = color;
        ctx.fillRect(chartWidth, y - 11, rightMargin - 1, 22);
        ctx.fillStyle = '#0a0e14';
        ctx.font = 'bold 9px JetBrains Mono, monospace';
        ctx.textAlign = 'left';
        ctx.fillText(label, chartWidth + 3, y + 4);
      };

      const traderTag = traderOverlay.trader.name.split(' ')[0];
      drawTraderLevel(traderOverlay.entryPrice, `${traderTag} Ent`, '#f59e0b');
      drawTraderLevel(traderOverlay.stopLoss, `${traderTag} SL`, '#f43f5e');
      drawTraderLevel(traderOverlay.takeProfit1, `${traderTag} TP1`, '#10b981');
      if (traderOverlay.takeProfit2) {
        drawTraderLevel(traderOverlay.takeProfit2, `${traderTag} TP2`, '#059669');
      }
    }

    // 9.6. Selected Whale Order Level Overlay (خط افقی و تراز سفارش نهنگ روی چارت)
    if (whaleOverlay) {
      const isWhaleBuy = whaleOverlay.side === 'BUY';
      const whaleColor = isWhaleBuy ? '#10b981' : '#f43f5e';
      const y = snapToPixel(priceToY(whaleOverlay.price));

      ctx.beginPath();
      ctx.strokeStyle = whaleColor;
      ctx.lineWidth = 2.2;
      ctx.setLineDash([8, 4]);
      ctx.moveTo(0, y);
      ctx.lineTo(chartWidth, y);
      ctx.stroke();
      ctx.setLineDash([]);

      // Left tag on chart
      ctx.fillStyle = isWhaleBuy ? 'rgba(16, 185, 129, 0.25)' : 'rgba(244, 63, 94, 0.25)';
      ctx.fillRect(8, y - 18, 220, 16);
      ctx.strokeStyle = whaleColor;
      ctx.lineWidth = 1;
      ctx.strokeRect(8, y - 18, 220, 16);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 9px JetBrains Mono, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`🐋 WHALE ${whaleOverlay.side} $${(whaleOverlay.amountUsd / 1000000).toFixed(1)}M`, 14, y - 6);

      // Right axis badge
      ctx.fillStyle = whaleColor;
      ctx.fillRect(chartWidth, y - 11, rightMargin - 1, 22);
      ctx.fillStyle = '#0a0e14';
      ctx.font = 'bold 9px JetBrains Mono, monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`WHALE ${whaleOverlay.price.toFixed(whaleOverlay.price >= 100 ? 1 : 2)}`, chartWidth + 3, y + 4);
    }

    // 10. Live Price Line & Pulsing Right Badge (High Visibility)
    const liveY = snapToPixel(priceToY(currentPrice));
    ctx.beginPath();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([3, 2]);
    ctx.moveTo(0, liveY);
    ctx.lineTo(chartWidth, liveY);
    ctx.stroke();
    ctx.setLineDash([]);

    // Live price pulsing badge on right margin (Large, prominent)
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(chartWidth, liveY - 12, rightMargin - 1, 24);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 11px JetBrains Mono, monospace';
    ctx.textAlign = 'left';
    ctx.fillText(formatPriceWithPrecision(currentPrice), chartWidth + 6, liveY + 4.5);

    // Current developing candle pulse point
    if (clampedOffset === 0 && visibleCandles.length > 0) {
      const lastCandleIdx = visibleCandles.length - 1;
      const lastX = lastCandleIdx * candleSpacing + candleSpacing / 2;
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(lastX, liveY, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // 11. RSI Subplot (if enabled)
    if (showRsiSubplot) {
      const rsiYStart = height - rsiHeight;

      ctx.strokeStyle = '#222f42';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, rsiYStart);
      ctx.lineTo(width, rsiYStart);
      ctx.stroke();

      const rsiToY = (rsiVal: number) => {
        return rsiYStart + rsiHeight - (rsiVal / 100) * (rsiHeight - 20) - 10;
      };

      const y70 = rsiToY(70);
      const y30 = rsiToY(30);
      ctx.fillStyle = 'rgba(30, 41, 59, 0.4)';
      ctx.fillRect(0, y70, chartWidth, y30 - y70);

      ctx.fillStyle = 'rgba(239, 68, 68, 0.08)';
      ctx.fillRect(0, rsiToY(100), chartWidth, y70 - rsiToY(100));
      ctx.fillStyle = 'rgba(34, 197, 94, 0.08)';
      ctx.fillRect(0, y30, chartWidth, rsiToY(0) - y30);

      [70, 50, 30].forEach(level => {
        const y = snapToPixel(rsiToY(level));
        ctx.strokeStyle = level === 50 ? '#334155' : '#475569';
        ctx.setLineDash([2, 3]);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(chartWidth, y);
        ctx.stroke();

        ctx.fillStyle = '#94a3b8';
        ctx.font = 'bold 9px JetBrains Mono, monospace';
        ctx.textAlign = 'left';
        ctx.fillText(`${level}`, chartWidth + 7, y + 3);
      });
      ctx.setLineDash([]);

      ctx.beginPath();
      ctx.strokeStyle = '#c084fc';
      ctx.lineWidth = 2.0;
      let rsiStarted = false;

      for (let i = 0; i < candleCount; i++) {
        const fullIdx = startIndex + i;
        const rsiVal = indicatorSeries.rsi[fullIdx] ?? 50;
        const x = i * candleSpacing + candleSpacing / 2;
        const y = rsiToY(rsiVal);

        if (!rsiStarted) {
          ctx.moveTo(x, y);
          rsiStarted = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();

      const latestRsi = indicatorSeries.rsi[endIndex - 1] ?? 50;
      const rsiStatus = latestRsi >= 70 ? 'اشباع خرید' : latestRsi <= 30 ? 'اشباع فروش' : 'خنثی';
      const rsiStatusColor = latestRsi >= 70 ? '#ef4444' : latestRsi <= 30 ? '#22c55e' : '#c084fc';

      ctx.fillStyle = '#cbd5e1';
      ctx.font = 'bold 10px JetBrains Mono, monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`RSI (14): ${latestRsi.toFixed(1)}`, 8, rsiYStart + 15);

      ctx.fillStyle = rsiStatusColor;
      ctx.fillText(`(${rsiStatus})`, 95, rsiYStart + 15);
    }

    // 12. Crosshair, Cursor Badges & Floating Magnet Tooltip
    if (crosshairPos && crosshairPos.x < chartWidth && crosshairPos.y < mainChartHeight) {
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);

      ctx.beginPath();
      ctx.moveTo(crosshairPos.x, 0);
      ctx.lineTo(crosshairPos.x, height);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, crosshairPos.y);
      ctx.lineTo(chartWidth, crosshairPos.y);
      ctx.stroke();
      ctx.setLineDash([]);

      // Hover Price Badge on Right Margin
      const inspectedPrice = yToPrice(crosshairPos.y);
      ctx.fillStyle = '#334155';
      ctx.fillRect(chartWidth, crosshairPos.y - 10, rightMargin - 1, 20);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 11px JetBrains Mono, monospace';
      ctx.textAlign = 'left';
      ctx.fillText(formatPriceWithPrecision(inspectedPrice), chartWidth + 5, crosshairPos.y + 4);

      // Hover Time Badge on Time Axis
      if (crosshairPos.time) {
        const hoverDate = new Date(crosshairPos.time);
        const hoverTimeStr = timeframe === '1d'
          ? hoverDate.toLocaleDateString([], { month: '2-digit', day: '2-digit', year: 'numeric' })
          : (timeframe === '4h' || timeframe === '1h')
            ? `${hoverDate.getMonth() + 1}/${hoverDate.getDate()} ${hoverDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })}`
            : hoverDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
        ctx.fillStyle = '#334155';
        const badgeW = timeframe === '1d' || timeframe === '4h' || timeframe === '1h' ? 100 : 72;
        ctx.fillRect(crosshairPos.x - badgeW / 2, mainChartHeight + 3, badgeW, 18);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 10px JetBrains Mono, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(hoverTimeStr, crosshairPos.x, mainChartHeight + 15);
      }
    }

  }, [
    candles, 
    visibleCandleCount, 
    panOffset, 
    showEma, 
    showVwap, 
    showBollinger, 
    showSmc, 
    showVolume, 
    showRsiSubplot, 
    showExtremes,
    showSignalLevels,
    isCleanMode,
    traderOverlay,
    signal, 
    currentPrice, 
    crosshairPos, 
    indicatorSeries,
    dimensions,
    timeframe
  ]);

  // Handle Mouse & Touch Crosshair Interaction
  const handleInteraction = useCallback((clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas || candles.length === 0) return;
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    const isMobile = rect.width < 600;
    const rightMargin = isMobile ? 68 : 84;
    const chartWidth = rect.width - rightMargin;

    const totalCandles = candles.length;
    const clampedOffset = Math.max(0, Math.min(panOffset, totalCandles - 10));
    const endIndex = totalCandles - clampedOffset;
    const startIndex = Math.max(0, endIndex - visibleCandleCount);
    const visibleCandles = candles.slice(startIndex, endIndex);

    if (visibleCandles.length === 0) return;

    const candleSpacing = chartWidth / visibleCandles.length;
    const relativeIdx = Math.floor(x / candleSpacing);

    if (relativeIdx >= 0 && relativeIdx < visibleCandles.length) {
      const selectedCandle = visibleCandles[relativeIdx];
      const fullIdx = startIndex + relativeIdx;
      setHoveredIndex(fullIdx);
      setCrosshairPos({ 
        x: relativeIdx * candleSpacing + candleSpacing / 2, 
        y, 
        price: selectedCandle.close, 
        time: selectedCandle.time 
      });
    }
  }, [candles, panOffset, visibleCandleCount]);

  // Mouse pan & move handlers
  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    isDraggingRef.current = true;
    dragStartXRef.current = e.clientX;
    dragInitialPanRef.current = panOffset;
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (isDraggingRef.current) {
      const deltaX = e.clientX - dragStartXRef.current;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const rightMargin = rect.width < 600 ? 68 : 84;
      const chartWidth = rect.width - rightMargin;
      const candleSpacing = chartWidth / visibleCandleCount;
      const candlesMoved = Math.round(deltaX / candleSpacing);
      const newPan = Math.max(0, Math.min(candles.length - 10, dragInitialPanRef.current + candlesMoved));
      setPanOffset(newPan);
    } else {
      handleInteraction(e.clientX, e.clientY);
    }
  };

  const handleMouseUp = () => {
    isDraggingRef.current = false;
  };

  const handleMouseLeave = () => {
    isDraggingRef.current = false;
    setHoveredIndex(null);
    setCrosshairPos(null);
  };

  // Touch pan & pinch zoom handlers
  const handleTouchStart = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (e.touches.length === 1) {
      isDraggingRef.current = true;
      dragStartXRef.current = e.touches[0].clientX;
      dragInitialPanRef.current = panOffset;
      handleInteraction(e.touches[0].clientX, e.touches[0].clientY);
    } else if (e.touches.length === 2) {
      isDraggingRef.current = false;
      const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      pinchStartDistanceRef.current = dist;
      pinchInitialCandleCountRef.current = visibleCandleCount;
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (e.touches.length === 1 && isDraggingRef.current) {
      const deltaX = e.touches[0].clientX - dragStartXRef.current;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const rightMargin = rect.width < 600 ? 68 : 84;
      const chartWidth = rect.width - rightMargin;
      const candleSpacing = chartWidth / visibleCandleCount;
      const candlesMoved = Math.round(deltaX / candleSpacing);
      const newPan = Math.max(0, Math.min(candles.length - 10, dragInitialPanRef.current + candlesMoved));
      setPanOffset(newPan);
      handleInteraction(e.touches[0].clientX, e.touches[0].clientY);
    } else if (e.touches.length === 2 && pinchStartDistanceRef.current !== null) {
      const currentDist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      const factor = pinchStartDistanceRef.current / currentDist;
      const newCount = Math.round(pinchInitialCandleCountRef.current * factor);
      setVisibleCandleCount(Math.max(14, Math.min(100, newCount)));
    }
  };

  const handleTouchEnd = () => {
    isDraggingRef.current = false;
    pinchStartDistanceRef.current = null;
  };

  // Wheel Zoom Handler
  const handleWheel = useCallback((e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const zoomDelta = e.deltaY > 0 ? 4 : -4;
    setVisibleCandleCount(prev => Math.max(14, Math.min(100, prev + zoomDelta)));
  }, []);

  // Currently inspected candle
  const inspectedCandle = hoveredIndex !== null && candles[hoveredIndex] 
    ? candles[hoveredIndex] 
    : candles[candles.length - 1];

  const priceChange = inspectedCandle ? inspectedCandle.close - inspectedCandle.open : 0;
  const priceChangePercent = inspectedCandle && inspectedCandle.open ? (priceChange / inspectedCandle.open) * 100 : 0;
  const isUp = priceChange >= 0;

  // Active indicator readouts at inspected candle
  const inspectedEma9 = hoveredIndex !== null ? indicatorSeries.ema9[hoveredIndex] : activeIndicators.ema9;
  const inspectedEma21 = hoveredIndex !== null ? indicatorSeries.ema21[hoveredIndex] : activeIndicators.ema21;
  const inspectedVwap = hoveredIndex !== null ? indicatorSeries.vwap[hoveredIndex] : activeIndicators.vwap;
  const inspectedRsi = hoveredIndex !== null ? indicatorSeries.rsi[hoveredIndex] : activeIndicators.rsi;

  return (
    <div 
      id="chart-container-root" 
      ref={containerRef} 
      className={`bg-[#0a0e14] border border-[#222f42] flex flex-col h-full shadow-2xl transition-all duration-200 select-none ${
        isFullscreen ? 'fixed inset-0 z-50 p-2 sm:p-4 bg-[#070a0f]/98 backdrop-blur-xl' : 'rounded-none'
      }`}
    >
      {/* 1. Chart Control & Indicator Bar */}
      <div className="bg-[#101622] px-3 sm:px-4 py-2 border-b border-[#222f42] flex items-center justify-between flex-wrap gap-2 text-xs font-mono">
        
        {/* Left: Asset Title & Quick Zoom Presets */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 font-black text-white uppercase tracking-wider text-xs sm:text-sm">
            <span className="w-2.5 h-2.5 rounded-full bg-[#22c55e] animate-pulse"></span>
            <span>{pairName}</span>
            <span className="bg-[#1e293b] text-[#fb923c] px-2 py-0.5 text-[11px] font-bold border border-[#fb923c]/40 uppercase">
              {timeframe}
            </span>
          </div>

          {/* Timeframe Selector Pills (تایم‌فریم‌های مختلف معاملاتی) */}
          <div className="flex items-center bg-[#131b27] border border-[#2d3b50] p-0.5" dir="ltr">
            {TIMEFRAMES.map(tf => {
              const isActive = (timeframe || '1m') === tf.id;
              return (
                <button
                  key={tf.id}
                  id={`tf-btn-${tf.id}`}
                  onClick={() => onSelectTimeframe?.(tf.id)}
                  title={tf.description}
                  className={`px-2 py-0.5 text-[10px] sm:text-[11px] font-bold font-mono uppercase transition-all ${
                    isActive
                      ? 'bg-[#0284c7] text-white shadow-sm'
                      : 'text-[#94a3b8] hover:text-white hover:bg-[#1f2b3e]'
                  }`}
                >
                  {tf.label}
                </button>
              );
            })}
          </div>

          {/* Quick Candle Size Selector (بزرگنمایی سریع برای رفع ریز بودن) */}
          <div className="flex items-center gap-1 bg-[#161f2e] p-0.5 border border-[#334155] rounded-none">
            <span className="text-[10px] text-[#94a3b8] px-1 font-bold">اندازه کندل:</span>
            <button
              onClick={() => setVisibleCandleCount(18)}
              title="نمایش کندل‌های درشت و بزرگ"
              className={`px-2 py-0.5 text-[10px] font-bold transition-all ${
                visibleCandleCount <= 20 ? 'bg-[#0284c7] text-white' : 'text-[#94a3b8] hover:text-white'
              }`}
            >
              خیلی بزرگ 🔍
            </button>
            <button
              onClick={() => setVisibleCandleCount(28)}
              title="نمایش کندل‌های استاندارد و خوانا"
              className={`px-2 py-0.5 text-[10px] font-bold transition-all ${
                visibleCandleCount > 20 && visibleCandleCount <= 38 ? 'bg-[#0284c7] text-white' : 'text-[#94a3b8] hover:text-white'
              }`}
            >
              بزرگ
            </button>
            <button
              onClick={() => setVisibleCandleCount(50)}
              title="نمایش کندل‌های فشرده و دورنمای بازار"
              className={`px-2 py-0.5 text-[10px] font-bold transition-all ${
                visibleCandleCount > 38 ? 'bg-[#0284c7] text-white' : 'text-[#94a3b8] hover:text-white'
              }`}
            >
              دورنما
            </button>
          </div>

          {mtConfig && onOpenMtSync && (
            <button
              id="chart-mt-sync-btn"
              onClick={onOpenMtSync}
              title="کالیبراسیون و همگام‌سازی مظنه با متاتریدر"
              className={`px-2 py-1 border text-[10px] font-mono font-bold flex items-center gap-1 transition-all ${
                mtConfig.enabled
                  ? 'bg-[#0f172a] border-[#38bdf8] text-[#38bdf8]'
                  : 'bg-[#18202f] border-[#334155] text-[#94a3b8] hover:text-white'
              }`}
            >
              <Smartphone className="w-3 h-3 text-[#38bdf8]" />
              <span className="hidden xs:inline">MT:</span>
              <span>{mtConfig.enabled ? mtConfig.brokerLabel : 'Sync'}</span>
            </button>
          )}
        </div>

        {/* Right: Technical Indicator Toggles & View Controls */}
        <div className="flex items-center gap-1 sm:gap-1.5 flex-wrap">
          {/* Clean Chart Mode Toggle Button */}
          <button
            id="toggle-clean-mode-btn"
            onClick={() => setIsCleanMode(!isCleanMode)}
            className={`px-2.5 py-1 border text-[10px] font-bold transition-all flex items-center gap-1 ${
              isCleanMode 
                ? 'bg-[#0284c7] border-[#38bdf8] text-white shadow-md' 
                : 'bg-[#18202f] border-[#334155] text-[#94a3b8] hover:text-white'
            }`}
            title="حالت چارت تمیز: حذف خطوط شلوغ و نمایش کندل‌های زنده بدون هم‌پوشانی"
          >
            <Sparkles className="w-3 h-3 text-[#38bdf8]" />
            <span>چارت تمیز {isCleanMode ? '✓' : ''}</span>
          </button>

          {/* EMA Toggle */}
          <button
            id="toggle-ema-btn"
            onClick={() => setShowEma(!showEma)}
            className={`px-2.5 py-1 border text-[10px] font-bold uppercase transition-all flex items-center gap-1 ${
              showEma && !isCleanMode
                ? 'bg-[#0f172a] border-[#38bdf8] text-[#38bdf8]' 
                : 'bg-[#18202f] border-[#334155] text-[#64748b] hover:text-[#94a3b8]'
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[#38bdf8]"></span>
            <span>EMA</span>
          </button>

          {/* VWAP Toggle */}
          <button
            id="toggle-vwap-btn"
            onClick={() => setShowVwap(!showVwap)}
            className={`px-2.5 py-1 border text-[10px] font-bold uppercase transition-all flex items-center gap-1 ${
              showVwap && !isCleanMode
                ? 'bg-[#0f172a] border-[#eab308] text-[#eab308]' 
                : 'bg-[#18202f] border-[#334155] text-[#64748b] hover:text-[#94a3b8]'
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[#eab308]"></span>
            <span>VWAP</span>
          </button>

          {/* Bollinger Bands Toggle */}
          <button
            id="toggle-bollinger-btn"
            onClick={() => setShowBollinger(!showBollinger)}
            className={`px-2.5 py-1 border text-[10px] font-bold uppercase transition-all flex items-center gap-1 ${
              showBollinger && !isCleanMode
                ? 'bg-[#0f172a] border-[#818cf8] text-[#818cf8]' 
                : 'bg-[#18202f] border-[#334155] text-[#64748b] hover:text-[#94a3b8]'
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[#818cf8]"></span>
            <span>BOLL</span>
          </button>

          {/* Smart Money Concepts (OB / FVG) Toggle */}
          <button
            id="toggle-smc-btn"
            onClick={() => setShowSmc(!showSmc)}
            className={`px-2.5 py-1 border text-[10px] font-bold uppercase transition-all flex items-center gap-1 ${
              showSmc && !isCleanMode
                ? 'bg-[#0f172a] border-[#22c55e] text-[#22c55e]' 
                : 'bg-[#18202f] border-[#334155] text-[#64748b] hover:text-[#94a3b8]'
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[#22c55e]"></span>
            <span>SMC</span>
          </button>

          {/* RSI Subplot Toggle */}
          <button
            id="toggle-rsi-btn"
            onClick={() => setShowRsiSubplot(!showRsiSubplot)}
            title="نمایش/مخفی‌سازی زیرپنجره RSI جهت افزایش ارتفاع کندل‌ها"
            className={`px-2.5 py-1 border text-[10px] font-bold uppercase transition-all flex items-center gap-1 ${
              showRsiSubplot 
                ? 'bg-[#0f172a] border-[#c084fc] text-[#c084fc]' 
                : 'bg-[#18202f] border-[#334155] text-[#64748b] hover:text-[#94a3b8]'
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[#c084fc]"></span>
            <span>RSI {showRsiSubplot ? '✓' : ''}</span>
          </button>

          <div className="h-4 w-px bg-[#334155] mx-0.5 sm:mx-1"></div>

          {/* Zoom controls */}
          <button
            id="zoom-in-btn"
            onClick={() => setVisibleCandleCount(c => Math.max(14, c - 6))}
            className="p-1.5 bg-[#18202f] hover:bg-[#1f2937] text-[#94a3b8] hover:text-white border border-[#334155]"
            title="بزرگ‌نمایی کندل‌ها (Zoom In)"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>

          <button
            id="zoom-out-btn"
            onClick={() => setVisibleCandleCount(c => Math.min(100, c + 8))}
            className="p-1.5 bg-[#18202f] hover:bg-[#1f2937] text-[#94a3b8] hover:text-white border border-[#334155]"
            title="کوچک‌نمایی کندل‌ها (Zoom Out)"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>

          <button
            id="reset-zoom-btn"
            onClick={() => {
              setVisibleCandleCount(25);
              setPanOffset(0);
            }}
            className="p-1.5 bg-[#18202f] hover:bg-[#1f2937] text-[#94a3b8] hover:text-white border border-[#334155]"
            title="تنظیم مجدد به حالت زنده و بزرگ (Reset View)"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          {/* Toggle Wide Theater Mode */}
          {onToggleWide && (
            <button
              id="toggle-wide-btn"
              onClick={onToggleWide}
              className={`p-1.5 border text-[#94a3b8] hover:text-white transition-all hidden md:flex items-center gap-1 text-[10px] font-bold ${
                isWide 
                  ? 'bg-[#0284c7] border-[#38bdf8] text-white' 
                  : 'bg-[#18202f] border-[#334155]'
              }`}
              title={isWide ? 'بازگشت به حالت سایدبار' : 'گسترش عرض چارت به تمام پهنا'}
            >
              {isWide ? <Shrink className="w-3.5 h-3.5" /> : <Expand className="w-3.5 h-3.5" />}
              <span className="hidden lg:inline">{isWide ? 'عادی' : 'عریض'}</span>
            </button>
          )}

          {/* Fullscreen Expand */}
          <button
            id="toggle-fullscreen-btn"
            onClick={() => setIsFullscreen(!isFullscreen)}
            className="p-1.5 bg-[#18202f] hover:bg-[#1f2937] text-[#94a3b8] hover:text-white border border-[#334155]"
            title={isFullscreen ? 'خروج از تمام‌صفحه' : 'نمایش تمام‌صفحه چارت'}
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>

      </div>

      {/* 2. Precision OHLC & Dynamic Indicator HUD (Floating Bar) */}
      <div className="bg-[#0e131d] px-3 sm:px-4 py-2 border-b border-[#222f42] flex items-center justify-between flex-wrap gap-x-4 gap-y-1 text-xs font-mono text-[#cbd5e1] overflow-x-auto scrollbar-none">
        
        {/* Left: Candle OHLC & Percent Change with High Contrast */}
        {inspectedCandle && (
          <div className="flex items-center gap-3 font-semibold">
            <span className="text-[#94a3b8]">
              زمان: <strong className="text-white">{new Date(inspectedCandle.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })}</strong>
            </span>
            <span>O: <strong className="text-white">${inspectedCandle.open}</strong></span>
            <span>H: <strong className="text-[#22c55e]">${inspectedCandle.high}</strong></span>
            <span>L: <strong className="text-[#ef4444]">${inspectedCandle.low}</strong></span>
            <span>C: <strong className={isUp ? 'text-[#22c55e]' : 'text-[#ef4444]'}>${inspectedCandle.close}</strong></span>
            <span className={`font-bold px-1.5 py-0.2 rounded ${isUp ? 'bg-[#22c55e]/20 text-[#22c55e]' : 'bg-[#ef4444]/20 text-[#ef4444]'}`}>
              {isUp ? '+' : ''}{priceChange.toFixed(2)} ({priceChangePercent.toFixed(2)}%)
            </span>
            <span className="hidden lg:inline text-[#94a3b8]">
              حجم: <strong className="text-[#38bdf8]">{inspectedCandle.volume.toLocaleString()}</strong>
            </span>
          </div>
        )}

        {/* Right: Dynamic Live Indicator Readout */}
        <div className="flex items-center gap-3 text-[11px] font-bold">
          {showEma && inspectedEma9 && (
            <div className="flex items-center gap-2">
              <span className="text-[#38bdf8]">EMA9: {inspectedEma9.toFixed(pairName.includes('JPY') ? 3 : inspectedEma9 < 5 ? 5 : 1)}</span>
              <span className="text-[#fb923c]">EMA21: {inspectedEma21?.toFixed(pairName.includes('JPY') ? 3 : (inspectedEma21 ?? 0) < 5 ? 5 : 1)}</span>
            </div>
          )}
          {showVwap && inspectedVwap && (
            <span className="text-[#eab308]">VWAP: {inspectedVwap.toFixed(pairName.includes('JPY') ? 3 : inspectedVwap < 5 ? 5 : 2)}</span>
          )}
          {showRsiSubplot && inspectedRsi && (
            <span className="text-[#c084fc]">RSI: {inspectedRsi.toFixed(1)}</span>
          )}
        </div>

      </div>

      {/* 2.5. Active Top Trader Overlay Bar (نوار وضعیت معامله تریدر برتر روی چارت) */}
      {traderOverlay && (
        <div className="bg-[#1c1917] border-b border-[#f59e0b]/50 px-3 sm:px-4 py-1.5 flex items-center justify-between flex-wrap gap-2 text-xs font-mono text-[#fef3c7]">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="w-2 h-2 rounded-full bg-[#f59e0b] animate-ping"></span>
            <span className="font-bold text-white font-sans">
              سطوح معاملاتی تریدر بزرگ: <strong className="text-[#f59e0b]">{traderOverlay.trader.name}</strong> ({traderOverlay.symbol} {traderOverlay.side})
            </span>
            <span className="text-[#94a3b8]">|</span>
            <span className="text-[#38bdf8]">ورود: ${traderOverlay.entryPrice}</span>
            <span className="text-[#f87171]">SL: ${traderOverlay.stopLoss}</span>
            <span className="text-[#4ade80]">TP: ${traderOverlay.takeProfit1}</span>
          </div>

          {onClearTraderOverlay && (
            <button
              onClick={onClearTraderOverlay}
              className="text-[#f59e0b] hover:text-white flex items-center gap-1 text-[11px] bg-[#292524] hover:bg-[#44403c] px-2 py-0.5 border border-[#f59e0b]/40 transition-all font-sans cursor-pointer"
              title="حذف سطوح این تریدر از روی چارت"
            >
              <X className="w-3 h-3" />
              <span>پاک کردن از چارت</span>
            </button>
          )}
        </div>
      )}

      {/* Whale Order Level Overlay Banner */}
      {whaleOverlay && (
        <div className="bg-[#1a0f2e] border-b border-[#a855f7]/60 px-3 sm:px-4 py-1.5 flex items-center justify-between gap-3 text-xs font-mono text-[#e9d5ff]">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="w-2 h-2 rounded-full bg-[#a855f7] animate-ping" />
            <strong className="text-white font-sans">🐋 رادار سفارش نهنگ:</strong>
            <span className={`px-2 py-0.5 text-[10px] font-bold border ${whaleOverlay.side === 'BUY' ? 'bg-emerald-950 text-emerald-400 border-emerald-800' : 'bg-rose-950 text-rose-400 border-rose-800'}`}>
              {whaleOverlay.side === 'BUY' ? 'خرید تهاجمی' : 'فروش سنگین'}
            </span>
            <span className="text-[#38bdf8] font-bold">${(whaleOverlay.amountUsd / 1000000).toFixed(2)}M ({whaleOverlay.symbol})</span>
            <span className="text-amber-300 font-bold">قیمت اجرا: ${whaleOverlay.price}</span>
            <span className="text-[11px] text-purple-300 font-sans hidden md:inline">({whaleOverlay.exchange})</span>
            <span className="text-[10px] text-[#94a3b8] font-sans">({whaleOverlay.timeAgoFa})</span>
          </div>

          {onClearWhaleOverlay && (
            <button
              onClick={onClearWhaleOverlay}
              className="text-[#c084fc] hover:text-white flex items-center gap-1 text-[11px] bg-[#2e1065] hover:bg-[#3b0764] px-2 py-0.5 border border-[#a855f7]/40 transition-all font-sans cursor-pointer"
              title="حذف خط سفارش نهنگ از روی چارت"
            >
              <X className="w-3 h-3" />
              <span>پاک کردن از چارت</span>
            </button>
          )}
        </div>
      )}

      {/* 3. HTML5 Canvas Chart Viewport */}
      <div className="flex-1 relative w-full h-full min-h-[360px] sm:min-h-[440px]">
        <canvas
          ref={canvasRef}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={handleMouseLeave}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onWheel={handleWheel}
          className="w-full h-full cursor-crosshair block touch-none"
        />

        {/* Floating "Jump to Live" Button when panned back in time */}
        {panOffset > 0 && (
          <button
            id="jump-to-live-btn"
            onClick={() => setPanOffset(0)}
            className="absolute bottom-12 left-4 bg-[#0284c7] hover:bg-[#0369a1] text-white text-xs font-mono font-bold px-3.5 py-2 shadow-2xl border border-[#38bdf8] flex items-center gap-1.5 transition-all animate-bounce"
          >
            <span>برو به کندل زنده</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        )}

        {/* Bottom subtle instructions badge on desktop */}
        <div className="absolute bottom-2 left-3 pointer-events-none hidden sm:flex items-center gap-3 text-[10px] font-mono text-[#94a3b8]">
          <span>🖱️ اسکرول ماوس: زوم کندل‌ها</span>
          <span>↔️ کشیدن ماوس: مرور تاریخچه</span>
        </div>
      </div>

    </div>
  );
};
