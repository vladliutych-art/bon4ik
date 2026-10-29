import { useEffect, useState } from 'react';
import { api, canCallServer } from '../account/api';
import { Icon } from './Icon';
import './video.css';

export interface Video {
  url: string;
  title: string;
  seconds: number | null;
}

// Список видео грузится один раз за запуск и общий для всех экранов курса.
let cache: Promise<Record<string, Video>> | null = null;
export function loadVideos() {
  if (!cache) cache = canCallServer ? api<{ videos: Record<string, Video> }>('videos').then((r) => r.videos, () => ({})) : Promise.resolve({});
  return cache;
}
export const resetVideos = () => {
  cache = null;
};

// Видео урока или вопроса по id; пока список не загружен или видео нет — null.
export function useVideo(id: string | undefined) {
  const [v, setV] = useState<Video | null>(null);
  useEffect(() => {
    let alive = true;
    setV(null);
    if (id) loadVideos().then((all) => alive && setV(all[id] ?? null));
    return () => {
      alive = false;
    };
  }, [id]);
  return v;
}

const len = (s: number | null) => (s ? (s < 60 ? `${s} сек` : `${Math.round(s / 60)} мин`) : '');

// Кнопка «▶ Видео» — показывается, только если видео есть.
export function VideoButton({ id, label, className = 'vd-btn' }: { id: string; label: string; className?: string }) {
  const v = useVideo(id);
  const [open, setOpen] = useState(false);
  if (!v) return null;
  return (
    <>
      <button className={className} onClick={() => setOpen(true)}>
        <Icon name="play" size={16} /> {label}
        {v.seconds ? <span className="vd-len">{len(v.seconds)}</span> : null}
      </button>
      {open && <VideoSheet video={v} onClose={() => setOpen(false)} />}
    </>
  );
}

// Вертикальное видео поверх экрана, проигрывается внутри Telegram.
export function VideoSheet({ video, onClose }: { video: Video; onClose(): void }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="vd-backdrop" role="dialog" aria-modal="true" aria-label={video.title || 'Видео'} onClick={onClose}>
      <div className="vd-frame" onClick={(e) => e.stopPropagation()}>
        {failed ? (
          <div className="vd-fail">Видео не загрузилось. Проверьте интернет и попробуйте ещё раз.</div>
        ) : (
          <video src={video.url} controls autoPlay playsInline preload="metadata" onError={() => setFailed(true)} />
        )}
        {video.title && <b className="vd-title">{video.title}</b>}
        <button className="btn btn-block" onClick={onClose}>
          Закрыть
        </button>
      </div>
    </div>
  );
}
