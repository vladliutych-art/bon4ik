import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  LineStyle,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts';
import { useEffect, useRef } from 'react';
import type { Kline } from '../bybit/rest';
import type { ChartLine } from './PriceChart';

const tzShift = -new Date().getTimezoneOffset() * 60;
export const chartTime = (ms: number) => (Math.floor(ms / 1000) + tzShift) as UTCTimestamp;

export interface ChartMarker {
  time: number; // мс
  text: string;
  color: string;
  position: 'aboveBar' | 'belowBar';
  shape: 'arrowUp' | 'arrowDown' | 'circle';
}

interface Props {
  candles: Kline[];
  precision: number;
  lines?: ChartLine[];
  markers?: ChartMarker[];
  height?: number;
  onPick?(price: number): void; // тап по графику → цена
  hideTime?: boolean; // скрыть даты на оси и в перекрестье (реплей: дата — сюрприз до конца)
}

// График по готовым историческим свечам (для тренажёров).
export function StaticChart({ candles, precision, lines = [], markers = [], height = 300, onPick, hideTime }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const markersRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
  const pickRef = useRef(onPick);
  pickRef.current = onPick;

  useEffect(() => {
    const el = box.current!;
    const chart = createChart(el, {
      width: el.clientWidth,
      height,
      layout: { background: { type: ColorType.Solid, color: 'transparent' }, textColor: '#9AA3B2', fontFamily: 'JetBrains Mono, monospace', fontSize: 10, attributionLogo: false },
      grid: { vertLines: { color: '#161A21' }, horzLines: { color: '#161A21' } },
      crosshair: { mode: CrosshairMode.Normal, vertLine: { labelVisible: !hideTime } },
      rightPriceScale: { borderColor: '#1C2029' },
      timeScale: { borderColor: '#1C2029', timeVisible: true, secondsVisible: false, rightOffset: 2, visible: !hideTime },
      handleScroll: { vertTouchDrag: false },
    });
    const series = chart.addSeries(CandlestickSeries, { upColor: '#2DBE8C', downColor: '#F0566B', borderVisible: false, wickUpColor: '#2DBE8C', wickDownColor: '#F0566B' });
    chartRef.current = chart;
    seriesRef.current = series;
    markersRef.current = createSeriesMarkers(series, []);
    chart.subscribeClick((param) => {
      if (!param.point || !pickRef.current) return;
      const price = series.coordinateToPrice(param.point.y);
      if (price !== null) pickRef.current(price);
    });
    const ro = new ResizeObserver(() => chart.applyOptions({ width: el.clientWidth }));
    ro.observe(el);
    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = seriesRef.current = null;
      markersRef.current = null;
    };
  }, [height, hideTime]);

  useEffect(() => {
    const s = seriesRef.current;
    if (!s) return;
    s.applyOptions({ priceFormat: { type: 'price', precision, minMove: 10 ** -precision } });
    s.setData(candles.map((k) => ({ time: chartTime(k.time), open: k.open, high: k.high, low: k.low, close: k.close })));
    chartRef.current?.timeScale().fitContent();
  }, [candles, precision]);

  const linesKey = JSON.stringify(lines);
  useEffect(() => {
    const s = seriesRef.current;
    if (!s) return;
    const created = lines.map((l) => s.createPriceLine({ price: l.price, color: l.color, title: l.title, lineWidth: 2, lineStyle: LineStyle.Dashed, axisLabelVisible: true }));
    return () => {
      if (seriesRef.current === s) created.forEach((pl) => s.removePriceLine(pl));
    };
  }, [linesKey]);

  const markersKey = JSON.stringify(markers);
  useEffect(() => {
    markersRef.current?.setMarkers(markers.map((m) => ({ time: chartTime(m.time), text: m.text, color: m.color, position: m.position, shape: m.shape })));
  }, [markersKey]);

  return <div ref={box} role="img" aria-label="Исторический график" style={{ height, cursor: onPick ? 'crosshair' : undefined }} />;
}
