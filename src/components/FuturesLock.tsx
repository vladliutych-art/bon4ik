import { useLearn } from '../learn/LearnProvider';
import { Icon } from './Icon';

// Фьючерсы закрыты в режиме академии до экзамена по риск-менеджменту.
export function FuturesLock({ onExtern, onOpenLearn }: { onExtern(): void; onOpenLearn(): void }) {
  const { setAcademy, retakeIn } = useLearn();
  const wait = retakeIn('m3');
  return (
    <div className="card" style={{ margin: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span className="ex-icon" style={{ width: 40, height: 40 }}>
          <Icon name="lock" size={20} />
        </span>
        <b style={{ fontSize: 15 }}>Фьючерсы откроются после экзамена</b>
      </div>
      <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: '#c9ced6' }}>
        Плечо умножает и прибыль, и убыток. В режиме академии фьючерсы открываются после экзамена модуля 3 «Риск-менеджмент».
      </p>
      <button className="btn btn-accent btn-block" onClick={onOpenLearn}>
        Перейти к обучению
      </button>
      <button className="btn btn-block" disabled={wait > 0} onClick={onExtern}>
        {wait > 0 ? `Экстерн: пересдача через ${Math.ceil(wait / 60000)} мин` : 'Сдать экзамен экстерном'}
      </button>
      <button className="btn btn-block" style={{ fontSize: 13, height: 40 }} onClick={() => setAcademy(false)}>
        Выключить режим академии
      </button>
    </div>
  );
}
