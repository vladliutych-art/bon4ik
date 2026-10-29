import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('../account/api', () => ({ api: h.api, canCallServer: true }));

import { resetVideos, VideoButton } from './VideoSheet';

const flush = () => act(async () => {});
beforeEach(() => {
  resetVideos();
  h.api.mockReset();
  h.api.mockResolvedValue({ videos: { 'm1-l3': { url: 'https://x/v/m1-l3.mp4', title: 'Свеча', seconds: 75 } } });
});
afterEach(cleanup);

describe('видео курса', () => {
  it('нет видео у урока — кнопки нет', async () => {
    render(<VideoButton id="m1-l1" label="Видео-урок" />);
    await flush();
    expect(screen.queryByText('Видео-урок')).toBeNull();
  });

  it('видео есть — кнопка с длительностью, плеер открывается и закрывается', async () => {
    render(<VideoButton id="m1-l3" label="Видео-урок" />);
    await flush();
    expect(screen.getByText('1 мин')).toBeTruthy();
    fireEvent.click(screen.getByText('Видео-урок'));
    const v = document.querySelector('video')!;
    expect(v.getAttribute('src')).toBe('https://x/v/m1-l3.mp4');
    expect(v.hasAttribute('playsinline')).toBe(true);
    fireEvent.click(screen.getByText('Закрыть'));
    expect(document.querySelector('video')).toBeNull();
  });

  it('список видео грузится один раз на все кнопки; сервер недоступен — кнопок нет, без ошибки', async () => {
    render(<><VideoButton id="m1-l3" label="А" /><VideoButton id="m1-l3-q1" label="Б" /></>);
    await flush();
    expect(h.api).toHaveBeenCalledTimes(1);
    cleanup();
    resetVideos();
    h.api.mockRejectedValueOnce(new Error('нет связи'));
    render(<VideoButton id="m1-l3" label="В" />);
    await flush();
    expect(screen.queryByText('В')).toBeNull();
  });

  it('файл не загрузился — понятное сообщение вместо пустого плеера', async () => {
    render(<VideoButton id="m1-l3" label="Видео-урок" />);
    await flush();
    fireEvent.click(screen.getByText('Видео-урок'));
    fireEvent.error(document.querySelector('video')!);
    expect(screen.getByText(/Видео не загрузилось/)).toBeTruthy();
  });
});
