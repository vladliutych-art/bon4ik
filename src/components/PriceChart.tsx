import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from 'lightweight-charts';
import { useEffect, useRef, useState } from 'react';
import { bollinger, ema, rsi, type Series } from '../analysis/indicators';
import { fetchKlines, type Category, type Kline } from '../bybit/rest';
import { sockets } from '../bybit/ws';

const UP = '#2DBE8C';
const DOWN = '#F0566B';

// lightweight-charts рисует время в UTC — сдвигаем на часовой пояс пользователя.
const tzShift = -new Date().getTimezoneOffset() * 60;
const toTime = (ms: number) => (Math.floor(ms / 1000) + tzShift) as UTCTimestamp;

export interface ChartLine {
  price: number;
  color: string;
  title: string;
}

export type IndicatorId = 'ema20' | 'ema50' | 'ema200' | 'bb' | 'rsi';

// Цвета линий индикаторов — те же показываем на кнопках над графиком.
export const IND_COLORS: Record<IndicatorId, string> = {
  ema20: '#5BD1FF',
  ema50: '#FFB547',
  ema200: '#C08BFF',
  bb: '#8A93A3',
  rsi: '#C8F04B',
};

interface Props {
  category: Category;
  symbol: string;
  interval: string;
  precision: number;
  minMove: number;
  lines?: ChartLine[];
  indicators?: IndicatorId[];
  onCandles?(candles: Kline[]): void; // загруженная история и живые обновления (не чаще раза в 2 с)
}

const RSI_HEIGHT = 90;

export function PriceChart({ category, symbol, interval, precision, minMove, lines = [], indicators = [], onCandles }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candlesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volumeRef = useRef<ISeriesApi<'Histogram'> | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const dataRef = useRef<Kline[]>([]);
  const indRef = useRef(new Map<string, ISeriesApi<'Line'>>());
  const onCandlesRef = useRef(onCandles);
  onCandlesRef.current = onCandles;
  const notifyAt = useRef(0);

  // Пересчёт индикаторов по всей истории: свечей не больше нескольких тысяч, это быстро.
  const drawIndicators = useRef(() => {});
  drawIndicators.current = () => {
    const data = dataRef.current;
    if (!data.length) return;
    const closes = data.map((k) => k.close);
    const put = (key: string, values: Series) => {
      const series = indRef.current.get(key);
      if (!series) return;
      series.setData(data.map((k, i) => (values[i] === null ? { time: toTime(k.time) } : { time: toTime(k.time), value: values[i] as number })));
    };
    if (indRef.current.has('ema20')) put('ema20', ema(closes, 20));
    if (indRef.current.has('ema50')) put('ema50', ema(closes, 50));
    if (indRef.current.has('ema200')) put('ema200', ema(closes, 200));
    if (indRef.current.has('bb-up')) {
      const b = bollinger(closes);
      put('bb-up', b.up);
      put('bb-mid', b.mid);
      put('bb-low', b.low);
    }
    if (indRef.current.has('rsi')) put('rsi', rsi(closes));
  };

  const emit = (force: boolean) => {
    const now = Date.now();
    if (!onCandlesRef.current || (!force && now - notifyAt.current < 2000)) return;
    notifyAt.current = now;
    onCandlesRef.current([...dataRef.current]);
  };

  // Создаём график один раз.
  useEffect(() => {
    const el = box.current!;
    const chart = createChart(el, {
      width: el.clientWidth,
      height: el.clientHeight,
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: '#9AA3B2',
        fontFamily: 'JetBrains Mono, monospace',
        fontSize: 10,
        attributionLogo: false,
      },
      grid: { vertLines: { color: '#161A21' }, horzLines: { color: '#161A21' } },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderColor: '#1C2029', scaleMargins: { top: 0.08, bottom: 0.24 } },
      timeScale: { borderColor: '#1C2029', timeVisible: true, secondsVisible: false, rightOffset: 4 },
      handleScale: { axisPressedMouseMove: { time: true, price: false } },
      // Вертикальный свайп по графику должен прокручивать страницу, а не график.
      handleScroll: { vertTouchDrag: false },
    });
    const candles = chart.addSeries(CandlestickSeries, {
      upColor: UP,
      downColor: DOWN,
      borderVisible: false,
      wickUpColor: UP,
      wickDownColor: DOWN,
    });
    const volume = chart.addSeries(HistogramSeries, { priceFormat: { type: 'volume' }, priceScaleId: '', lastValueVisible: false, priceLineVisible: false });
    volume.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });

    chartRef.current = chart;
    candlesRef.current = candles;
    volumeRef.current = volume;

    const ro = new ResizeObserver(() => chart.applyOptions({ width: el.clientWidth, height: el.clientHeight }));
    ro.observe(el);
    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = candlesRef.current = volumeRef.current = null;
    };
  }, []);

  useEffect(() => {
    candlesRef.current?.applyOptions({ priceFormat: { type: 'price', precision, minMove } });
  }, [precision, minMove]);

  // Горизонтальные линии сделок (вход, тейк, стоп, ликвидация, лимитки).
  const linesKey = JSON.stringify(lines);
  useEffect(() => {
    const series = candlesRef.current;
    if (!series) return;
    const created = lines.map((l) =>
      series.createPriceLine({ price: l.price, color: l.color, title: l.title, lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true }),
    );
    return () => {
      // При закрытии экрана график может быть уже удалён — тогда линии удалять не нужно.
      if (candlesRef.current === series) created.forEach((pl) => series.removePriceLine(pl));
    };
  }, [linesKey]);

  // Включение и выключение индикаторов: создаём и удаляем линии.
  const indKey = [...indicators].sort().join(',');
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const want = new Set(indKey ? indKey.split(',') : []);
    const keys: Record<string, { ind: IndicatorId; opts: object; pane?: number }> = {
      ema20: { ind: 'ema20', opts: { color: IND_COLORS.ema20, lineWidth: 1 } },
      ema50: { ind: 'ema50', opts: { color: IND_COLORS.ema50, lineWidth: 1 } },
      ema200: { ind: 'ema200', opts: { color: IND_COLORS.ema200, lineWidth: 2 } },
      'bb-up': { ind: 'bb', opts: { color: IND_COLORS.bb, lineWidth: 1, lineStyle: LineStyle.Dotted } },
      'bb-mid': { ind: 'bb', opts: { color: IND_COLORS.bb, lineWidth: 1 } },
      'bb-low': { ind: 'bb', opts: { color: IND_COLORS.bb, lineWidth: 1, lineStyle: LineStyle.Dotted } },
      rsi: { ind: 'rsi', opts: { color: IND_COLORS.rsi, lineWidth: 1 }, pane: 1 },
    };
    for (const [key, s] of indRef.current) {
      if (!want.has(keys[key].ind)) {
        chart.removeSeries(s);
        indRef.current.delete(key);
      }
    }
    for (const [key, def] of Object.entries(keys)) {
      if (!want.has(def.ind) || indRef.current.has(key)) continue;
      const series = chart.addSeries(LineSeries, { ...def.opts, lastValueVisible: false, priceLineVisible: false, crosshairMarkerVisible: false }, def.pane ?? 0);
      if (key === 'rsi') {
        series.applyOptions({ lastValueVisible: true, priceFormat: { type: 'price', precision: 0, minMove: 1 } });
        series.createPriceLine({ price: 70, color: '#F0566B', lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: '' });
        series.createPriceLine({ price: 30, color: '#2DBE8C', lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: '' });
      }
      indRef.current.set(key, series);
    }
    const panes = chart.panes();
    if (panes.length > 1) {
      if (!want.has('rsi')) chart.removePane(1);
      else panes[1].setHeight(RSI_HEIGHT);
    }
    drawIndicators.current();
  }, [indKey]);

  // Загружаем историю, подписываемся на текущую свечу и подгружаем старые свечи при прокрутке влево.
  useEffect(() => {
    let alive = true;
    let ready = false;
    let loadingOlder = false;
    let noMore = false;
    let data: Kline[] = [];
    const pending: Kline[] = [];
    dataRef.current = [];
    setStatus('loading');

    const volumeBar = (k: Kline) => ({
      time: toTime(k.time),
      value: k.volume,
      color: k.close >= k.open ? 'rgba(45,190,140,0.35)' : 'rgba(240,86,107,0.35)',
    });
    const candleBar = (k: Kline) => ({ time: toTime(k.time), open: k.open, high: k.high, low: k.low, close: k.close });

    const setAll = () => {
      dataRef.current = data;
      candlesRef.current?.setData(data.map(candleBar));
      volumeRef.current?.setData(data.map(volumeBar));
      drawIndicators.current();
      emit(true);
    };

    const put = (k: Kline) => {
      const last = data[data.length - 1];
      if (last && last.time === k.time) data[data.length - 1] = k;
      else if (!last || k.time > last.time) data.push(k);
      else return;
      dataRef.current = data;
      candlesRef.current?.update(candleBar(k));
      volumeRef.current?.update(volumeBar(k));
      if (indRef.current.size) drawIndicators.current();
      emit(false);
    };

    const loadOlder = () => {
      if (!ready || loadingOlder || noMore || !data.length) return;
      loadingOlder = true;
      fetchKlines(category, symbol, interval, 500, data[0].time - 1).then(
        (older) => {
          loadingOlder = false;
          if (!alive) return;
          const fresh = older.filter((k) => k.time < data[0].time);
          if (fresh.length === 0) {
            noMore = true;
            return;
          }
          data = [...fresh, ...data];
          setAll();
        },
        () => {
          loadingOlder = false;
        },
      );
    };

    const onRange = (range: { from: number } | null) => {
      if (range && range.from < 30) loadOlder();
    };
    chartRef.current?.timeScale().subscribeVisibleLogicalRangeChange(onRange);

    const off = sockets[category].subscribe(`kline.${interval}.${symbol}`, (m) => {
      for (const d of m.data as { start: number; open: string; high: string; low: string; close: string; volume: string }[]) {
        const k = { time: Number(d.start), open: +d.open, high: +d.high, low: +d.low, close: +d.close, volume: +d.volume };
        if (ready) put(k);
        else pending.push(k);
      }
    });

    fetchKlines(category, symbol, interval).then(
      (list) => {
        if (!alive) return;
        data = list;
        setAll();
        ready = true;
        pending.forEach(put);
        chartRef.current?.timeScale().scrollToRealTime();
        setStatus('ready');
      },
      () => alive && setStatus('error'),
    );

    return () => {
      alive = false;
      off();
      chartRef.current?.timeScale().unsubscribeVisibleLogicalRangeChange(onRange);
    };
  }, [category, symbol, interval]);

  return (
    <div style={{ position: 'relative', height: 280 + (indicators.includes('rsi') ? RSI_HEIGHT : 0) }}>
      <div ref={box} role="img" aria-label={`Свечной график ${symbol}`} style={{ position: 'absolute', inset: 0 }} />
      {status !== 'ready' && (
        <div className="state" style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          {status === 'loading' ? 'Загружаем график…' : 'Не удалось загрузить график'}
        </div>
      )}
    </div>
  );
}
