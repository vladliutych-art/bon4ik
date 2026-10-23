import { Component, type ReactNode } from 'react';
import { reportError } from '../errors';

// Если экран упал из-за непредвиденной ошибки — показываем понятный экран вместо пустоты.
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error('BON4IK: ошибка экрана', error);
    reportError(error);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="app">
        <div className="state" style={{ margin: 'auto', display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center' }}>
          <b style={{ color: 'var(--text)', fontSize: 16 }}>Что-то пошло не так</b>
          <span>Ваш демо-счёт сохранён. Перезагрузите приложение.</span>
          <button className="btn btn-accent" onClick={() => location.reload()}>
            Перезагрузить
          </button>
        </div>
      </div>
    );
  }
}
