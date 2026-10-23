-- Лимиты реальной торговли пользователя (только строже стандартных) и отсчёт дневного убытка.
alter table public.api_keys
  add column if not exists limits jsonb not null default '{}'::jsonb, -- { lev, pct, dailyLoss }
  add column if not exists day_no integer,                           -- день (по Минску), к которому относится day_eq0
  add column if not exists day_eq0 numeric;                          -- стоимость счёта в начале дня
