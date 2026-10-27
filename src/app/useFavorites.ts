// Избранные монеты: ключи вида «spot:BTCUSDT», хранятся в Telegram.
import { useCallback, useEffect, useState } from 'react';
import { storageGet, storageSet } from '../telegram';

export function useFavorites() {
  const [favorites, setFavorites] = useState<Set<string>>(new Set());
  useEffect(() => {
    storageGet('favorites').then((v) => {
      try {
        if (v) setFavorites(new Set(JSON.parse(v)));
      } catch {
        // повреждённое значение — начинаем с пустого избранного
      }
    });
  }, []);

  const toggleFavorite = useCallback((key: string) => {
    setFavorites((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      storageSet('favorites', JSON.stringify([...next]));
      return next;
    });
  }, []);

  const resetFavorites = useCallback(() => {
    setFavorites(new Set());
    storageSet('favorites', '[]');
  }, []);

  return { favorites, toggleFavorite, resetFavorites };
}
