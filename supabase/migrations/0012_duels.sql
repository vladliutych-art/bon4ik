-- Дуэли «Что было дальше?»: одинаковые 10 отрезков истории для двоих, побеждает больший итог в R.
create table if not exists public.duels (
  id text primary key,
  creator bigint not null references public.users (tg_id) on delete cascade,
  opponent bigint references public.users (tg_id) on delete set null,
  rounds jsonb not null,                    -- [{ symbol, interval, end }]
  creator_choices jsonb,                    -- ['long' | 'short' | 'skip', …]
  opponent_choices jsonb,
  creator_r numeric,
  opponent_r numeric,
  status text not null default 'open' check (status in ('open', 'done', 'expired')),
  winner bigint,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '3 days',
  finished_at timestamptz
);
create index if not exists duels_creator_idx on public.duels (creator, created_at desc);
create index if not exists duels_opponent_idx on public.duels (opponent, created_at desc);

alter table public.duels enable row level security;
revoke all on public.duels from anon, authenticated;
grant select, insert, update, delete on public.duels to service_role;

alter table public.users add column if not exists duel_wins integer not null default 0;
