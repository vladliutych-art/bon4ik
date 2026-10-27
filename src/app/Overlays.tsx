// Всплывающее поверх экранов: подсказки экскурсии, новые значки и разбор закрытой сделки.
import { BadgeWatcher } from '../components/BadgeWatcher';
import { ReviewSheet } from '../components/ReviewSheet';
import { useReview } from '../review/ReviewProvider';
import { Tour } from '../tour/Tour';
import type { TourStep } from '../tour/steps';
import type { Nav, Route } from './routes';
import type { TourKind } from './useTour';

interface Props {
  route: Route;
  nav: Nav;
  tour: { tourStep: number | null; tourKind: TourKind; steps: TourStep[]; tourNext(): void; endTour(toLearn: boolean): void };
}

export function Overlays({ route, nav, tour }: Props) {
  const review = useReview();
  const onboarding = route.name === 'onboarding';
  const touring = tour.tourStep !== null;
  return (
    <>
      {touring && !onboarding && (
        <Tour
          step={tour.steps[tour.tourStep!]}
          index={tour.tourStep!}
          total={tour.steps.length}
          onNext={tour.tourNext}
          onSkip={() => tour.endTour(false)}
          {...(tour.tourKind === 'tools' ? { label: 'Инструменты', skipText: 'Пропустить' } : {})}
        />
      )}
      {/* Одно окно за раз: поздравление со значком и разбор сделки ждут, пока идёт экскурсия или знакомство. */}
      <BadgeWatcher paused={touring || !!review.popup || onboarding} />
      {review.popup && !touring && !onboarding && (
        <ReviewSheet
          item={review.popup}
          onClose={review.close}
          onJournal={
            route.name === 'journal'
              ? undefined
              : () => {
                  review.close();
                  nav.push({ name: 'journal' });
                }
          }
        />
      )}
    </>
  );
}
