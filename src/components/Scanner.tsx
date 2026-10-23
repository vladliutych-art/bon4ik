import { useEffect, useState } from 'react';
import { useFullAccess } from '../access';
import { scanMarket, SCAN_TOP, type ScanRow } from '../analysis/scan';
import { marketCategory, type Market, type MarketRow } from '../bybit/hooks';
import { displayBase } from '../catalog';
import { fmtPct, groupDigits } from '../format';
import { track } from '../learn/track';
import { HintSheet } from './HintSheet';
import { Icon } from './Icon';
import '../analysis/analysis.css';

interface Props {
  market: Market;
  rows: MarketRow[] | null; // список рынка, уже отсортирован по обороту
  onOpen(market: Market, symbol: string): void;
  onUnlock(): void;
}

// Сканер рынка (для партнёров): где сейчас что-то необычное на часовом графике.
export function Scanner({ market, rows, onOpen, onUnlock }: Props) {
  const full = useFullAccess();
  const [data, setData] = useState<{ at: number; rows: ScanRow[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [hint, setHint] = useState(false);
  const [error, setError] = useState(false);
  const ok = full && market !== 'stocks';

  useEffect(() => {
    if (ok) track({ k: 'scan' });
  }, [ok]);

  const run = (force: boolean) => {
    if (!rows) return;
    setBusy(true);
    setError(false);
    const top = [...rows].sort((a, b) => b.turnover - a.turnover).map((r) => ({ symbol: r.symbol, base: r.base, price: r.price, pct: r.pct }));
    scanMarket(marketCategory[market], top, force)
      .then(setData, () => setError(true))
      .finally(() => setBusy(false));
  };
  const ready = !!rows;
  useEffect(() => {
    setData(null);
    if (ok && ready) run(false);
  }, [ok, ready, market]);

  if (!full)
    return (
      <section className="card sc-lock">
        <b style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Icon name="lock" size={18} /> Сканер рынка — бонус партнёра
        </b>
        <p className="pf-p muted" style={{ margin: 0, fontSize: 13, lineHeight: 1.5 }}>
          Каждые 5 минут проверяет {SCAN_TOP} самых торгуемых монет и показывает, где всплеск объёма, пробой уровня или перегрев. Откроется после подтверждения регистрации на Bybit по ссылке BON4IK.
        </p>
        <button className="btn btn-accent btn-block" style={{ height: 44 }} onClick={onUnlock}>
          Как открыть
        </button>
      </section>
    );
  if (market === 'stocks') return <div className="state">Сканер работает для спота и фьючерсов. Переключитесь на «Спот» или «Фьючерсы».</div>;

  const hits = data?.rows.filter((r) => r.signals.length) ?? [];
  return (
    <>
      <div className="sc-head">
        <span>
          Топ-{SCAN_TOP} по обороту · график 1ч{data ? ` · обновлено ${new Date(data.at).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}` : ''}
        </span>
        <span style={{ display: 'flex', gap: 6 }}>
          <button className="an-q" aria-label="Как читать сканер" onClick={() => setHint(true)}>
            ?
          </button>
          <button className="pt-action" disabled={busy} onClick={() => run(true)}>
            {busy ? 'Ищем…' : 'Обновить'}
          </button>
        </span>
      </div>
      {!data && !error && <div className="state">Проверяем {SCAN_TOP} монет…</div>}
      {error && <div className="state">Не удалось получить данные Bybit. Попробуйте обновить.</div>}
      {data && hits.length === 0 && <div className="state">Сейчас ничего необычного: рынок спокойный. Загляните позже.</div>}
      {hits.map((r) => (
        <button key={r.symbol} className="sc-row" onClick={() => onOpen(market, r.symbol)}>
          <span className="mk-icon" aria-hidden="true" style={{ background: 'var(--line)' }}>
            {r.base.slice(0, 4)}
          </span>
          <span>
            <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <b>{displayBase(r.base, false)}</b>
              <span className="num">
                {groupDigits(r.price)} <span className={r.pct >= 0 ? 'up' : 'down'}>{fmtPct(r.pct)}</span>
              </span>
            </span>
            <span className="sc-tags">
              {r.signals.map((s) => (
                <span key={s.kind} className={`sc-tag sc-tag--${s.tone}`}>
                  {s.text}
                </span>
              ))}
            </span>
          </span>
        </button>
      ))}
      {data && (
        <p className="an-note" style={{ padding: '10px 16px' }}>
          Сканер подсказывает, куда посмотреть, а не что купить. Открой монету и разбери график.
        </p>
      )}
      {hint && <HintSheet ids={['scanner']} onClose={() => setHint(false)} />}
    </>
  );
}
