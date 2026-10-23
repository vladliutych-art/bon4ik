-- Рейтинг недели (XP и доходность демо-счёта) и приглашения друзей.

alter table public.users
  add column if not exists rating boolean not null default true,     -- участвует в рейтинге
  add column if not exists pnl numeric,                              -- прибыль демо-счёта с начала (без бонусов)
  add column if not exists week_no integer,                          -- неделя, к которой относятся *_0 (понедельник 00:00 по Минску)
  add column if not exists week_xp0 integer,
  add column if not exists week_pnl0 numeric,
  add column if not exists week_eq0 numeric,
  add column if not exists last_week_no integer,                     -- итоги прошлой недели для объявления в понедельник
  add column if not exists last_week_xp integer,
  add column if not exists last_week_ret numeric,
  add column if not exists referred_by bigint references public.users (tg_id) on delete set null,
  add column if not exists ref_bonus_at timestamptz,                 -- когда начислен бонус за приглашение
  add column if not exists xp_pending integer not null default 0;    -- XP от сервера, которые приложение ещё не забрало
