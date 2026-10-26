-- Исправления по итогам проверки кода.

-- Атомарное изменение XP к выдаче и счётчика побед: одновременные начисления больше не затирают друг друга.
create or replace function public.add_xp_pending(p_tg bigint, p_delta integer, p_win integer default 0)
returns integer
language sql
security invoker
set search_path = public
as $$
  update public.users
     set xp_pending = greatest(0, xp_pending + p_delta),
         duel_wins = duel_wins + p_win
   where tg_id = p_tg
  returning xp_pending;
$$;
revoke all on function public.add_xp_pending(bigint, integer, integer) from public, anon, authenticated;
grant execute on function public.add_xp_pending(bigint, integer, integer) to service_role;

-- Отдельные отметки уведомлений реального счёта для фьючерсов и спота.
alter table public.api_keys add column if not exists exec_seen_spot bigint;

-- Дуэль по шагам: сколько графиков уже решено (решения фиксируются на сервере по одному).
alter table public.duels add column if not exists creator_n integer not null default 0;
alter table public.duels add column if not exists opponent_n integer not null default 0;
