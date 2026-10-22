import bonchik from '../assets/bonchik.webp';
import { useLearn } from '../learn/LearnProvider';

// Один раз спрашиваем, включать ли режим академии. Потом его можно поменять на вкладке «Обучение».
export function AcademyAsk() {
  const { state, ready, setAcademy } = useLearn();
  if (!ready || state.academy !== null) return null;
  return (
    <div className="ask-backdrop" role="dialog" aria-modal="true" aria-labelledby="ask-title">
      <div className="ask-sheet">
        <img src={bonchik} alt="" width={110} height={110} />
        <h2 id="ask-title">Пройти обучение в академии?</h2>
        <p>
          38 уроков с тестами, экзаменами и практикой на демо-счёте. В режиме академии уроки идут по порядку, а фьючерсы открываются после экзамена по риск-менеджменту (его можно сдать экстерном).
        </p>
        <button className="btn btn-accent btn-block" onClick={() => setAcademy(true)}>
          Да, хочу учиться
        </button>
        <button className="btn btn-block" onClick={() => setAcademy(false)}>
          Я уже умею — открыть всё
        </button>
        <p style={{ fontSize: 12 }} className="muted">
          Режим можно поменять в любой момент на вкладке «Обучение».
        </p>
      </div>
    </div>
  );
}
