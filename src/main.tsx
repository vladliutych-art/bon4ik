import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AccountProvider } from './account/AccountProvider';
import { App } from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { DemoProvider } from './demo/DemoProvider';
import { LearnProvider } from './learn/LearnProvider';
import { ReviewProvider } from './review/ReviewProvider';
import './styles.css';
import { initTelegram } from './telegram';
import { watchErrors } from './errors';

initTelegram();
watchErrors();

// Рамку фокуса показываем только при управлении с клавиатуры, не после касания.
window.addEventListener('keydown', (e) => e.key === 'Tab' && document.documentElement.classList.add('kbd'));
window.addEventListener('pointerdown', () => document.documentElement.classList.remove('kbd'));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <DemoProvider>
        <LearnProvider>
          <AccountProvider>
            <ReviewProvider>
              <App />
            </ReviewProvider>
          </AccountProvider>
        </LearnProvider>
      </DemoProvider>
    </ErrorBoundary>
  </StrictMode>,
);
