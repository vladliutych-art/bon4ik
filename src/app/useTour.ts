// Две экскурсии Бончика: знакомство с приложением (main) и с инструментами анализа на экране монеты (tools).
import { useCallback, useEffect, useRef, useState } from 'react';
import { onTrack } from '../learn/track';
import { storageGet, storageSet } from '../telegram';
import { TOOLS_TOUR, TOUR } from '../tour/steps';
import type { Route } from './routes';

export type TourKind = 'main' | 'tools';
export const stepsOf = (k: TourKind) => (k === 'tools' ? TOOLS_TOUR : TOUR);

interface Deps {
  route: Route | undefined;
  goToMarkets(): void; // знакомство начинается со списка спот-рынков
  openLearnTab(): void; // куда ведёт конец знакомства
}

export function useTour({ route, goToMarkets, openLearnTab }: Deps) {
  const [tourStep, setTourStep] = useState<number | null>(null);
  const [tourKind, setTourKind] = useState<TourKind>('main');
  // Пока не прочитали из хранилища — считаем пройденными, чтобы ничего не запустить случайно.
  const [tourDone, setTourDone] = useState(true);
  const [toolsTourDone, setToolsTourDone] = useState(true);
  // Обработчики событий и таймеры читают текущий шаг и вид экскурсии из ref: их замыкания создаются раньше, чем меняется состояние.
  const tourRef = useRef<number | null>(null);
  tourRef.current = tourStep;
  const kindRef = useRef(tourKind);
  kindRef.current = tourKind;

  useEffect(() => {
    storageGet('tour_done').then((v) => setTourDone(v === '1'));
    storageGet('tools_tour').then((v) => setToolsTourDone(v === '1'));
  }, []);

  const startTour = useCallback(() => {
    goToMarkets();
    setTourKind('main');
    setTourStep(0);
  }, [goToMarkets]);

  const endTour = useCallback(
    (toLearn: boolean) => {
      setTourStep(null);
      if (kindRef.current === 'tools') {
        setToolsTourDone(true);
        storageSet('tools_tour', '1');
        return;
      }
      setTourDone(true);
      storageSet('tour_done', '1');
      if (toLearn) openLearnTab();
    },
    [openLearnTab],
  );

  // Переход только с того шага, который его вызвал: одно действие не должно пролистать два шага.
  const advanceFrom = useCallback(
    (i: number) => {
      if (tourRef.current !== i) return;
      tourRef.current = i + 1;
      if (i + 1 >= stepsOf(kindRef.current).length) endTour(true);
      else setTourStep(i + 1);
    },
    [endTour],
  );
  const tourNext = useCallback(() => {
    if (tourRef.current !== null) advanceFrom(tourRef.current);
  }, [advanceFrom]);

  useWaitingSteps(tourRef, kindRef, route, advanceFrom);
  useToolsTour({ route, tourDone, toolsTourDone, tourStep, kindRef, setTourKind, setTourStep, endTour });

  return { tourStep, tourKind, tourDone, steps: stepsOf(tourKind), startTour, endTour, tourNext };
}

// Шаги, которые ждут действия или экрана, проходят сами, когда пользователь его сделал.
// Пауза — чтобы человек успел увидеть результат своего действия, прежде чем Бончик заговорит дальше.
function useWaitingSteps(
  tourRef: { current: number | null },
  kindRef: { current: TourKind },
  route: Route | undefined,
  advanceFrom: (i: number) => void,
) {
  useEffect(
    () =>
      onTrack((e) => {
        const i = tourRef.current;
        if (i !== null && stepsOf(kindRef.current)[i]?.wait?.(e)) window.setTimeout(() => advanceFrom(i), 600);
      }),
    [advanceFrom, tourRef, kindRef],
  );
  useEffect(() => {
    const i = tourRef.current;
    if (i !== null && route && stepsOf(kindRef.current)[i]?.waitRoute === route.name) window.setTimeout(() => advanceFrom(i), 400);
  }, [route, advanceFrom, tourRef, kindRef]);
}

// Экскурсия по инструментам — при первом открытии монеты, только после знакомства с приложением.
function useToolsTour(p: {
  route: Route | undefined;
  tourDone: boolean;
  toolsTourDone: boolean;
  tourStep: number | null;
  kindRef: { current: TourKind };
  setTourKind(k: TourKind): void;
  setTourStep(i: number): void;
  endTour(toLearn: boolean): void;
}) {
  const { tourDone, toolsTourDone, tourStep, kindRef, setTourKind, setTourStep, endTour } = p;
  const onAsset = p.route?.name === 'asset';
  useEffect(() => {
    if (!onAsset || toolsTourDone || !tourDone || tourStep !== null) return;
    // Пауза — дать экрану монеты загрузиться, чтобы подсветка попала на готовые элементы.
    const t = window.setTimeout(() => {
      setTourKind('tools');
      setTourStep(0);
    }, 1500);
    return () => window.clearTimeout(t);
  }, [onAsset, toolsTourDone, tourDone, tourStep, setTourKind, setTourStep]);
  // Ушли с экрана монеты посреди экскурсии по инструментам — завершаем её: подсвечивать больше нечего.
  useEffect(() => {
    if (!onAsset && tourStep !== null && kindRef.current === 'tools') endTour(false);
  }, [onAsset, tourStep, endTour, kindRef]);
}
