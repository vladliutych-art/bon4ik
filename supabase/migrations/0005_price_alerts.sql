-- Ценовые оповещения: разовые, до 10 на пользователя. Проверяются каждую минуту вместе с демо-сделками.

create table if not exists public.price_alerts (
  id bigint generated always as identity primary key,
  tg_id bigint not null references public.users (tg_id) on delete cascade,
  category text not null check (category in ('spot', 'linear')),
  symbol text not null,
  base text not null,
  dp smallint not null default 2,
  price numeric not null check (price > 0),
  dir text not null check (dir in ('above', 'below')), -- сработает, когда цена поднимется до price или опустится до неё
  created_at timestamptz not null default now()
);
create index if not exists price_alerts_tg_id_idx on public.price_alerts (tg_id);

alter table public.price_alerts enable row level security;
revoke all on public.price_alerts from anon, authenticated;
grant select, insert, update, delete on public.price_alerts to service_role;
