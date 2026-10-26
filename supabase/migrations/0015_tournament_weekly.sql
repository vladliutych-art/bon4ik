-- Турнир недели (все решают одни и те же 10 графиков) и итоги недели от бота.

create table if not exists public.tournaments (
  week integer primary key,               -- номер недели: понедельник 00:00 по Минску
  rounds jsonb not null,                  -- [{ symbol, interval, end }]
  settled_at timestamptz,                 -- когда выданы награды
  created_at timestamptz not null default now()
);

create table if not exists public.tournament_entries (
  week integer not null references public.tournaments (week) on delete cascade,
  tg_id bigint not null references public.users (tg_id) on delete cascade,
  n integer not null default 0,           -- сколько графиков решено
  choices jsonb not null default '[]'::jsonb,
  r numeric not null default 0,
  finished_at timestamptz,
  primary key (week, tg_id)
);
create index if not exists tournament_entries_board_idx on public.tournament_entries (week, r desc, finished_at);

alter table public.tournaments enable row level security;
alter table public.tournament_entries enable row level security;
revoke all on public.tournaments, public.tournament_entries from anon, authenticated;
grant select, insert, update, delete on public.tournaments, public.tournament_entries to service_role;

alter table public.users
  add column if not exists champ_count integer not null default 0,    -- сколько раз был в тройке турнира
  add column if not exists week_stats jsonb,                         -- сводка демо-сделок за неделю от приложения
  add column if not exists weekly_sent_week integer;                 -- за какую неделю уже прислали итоги

-- Воскресенье 16:00 UTC = 19:00 по Минску: итоги недели.
select cron.schedule(
  'bon4ik-weekly',
  '0 16 * * 0',
  $$
  select net.http_get(
    url := 'https://bon4ik.vercel.app/api/cron?weekly=1',
    headers := jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'bon4ik_cron_secret')),
    timeout_milliseconds := 120000
  );
  $$
);

-- Воскресенье 21:05 UTC = понедельник 00:05 по Минску: награды турнира прошедшей недели.
select cron.schedule(
  'bon4ik-tourney',
  '5 21 * * 0',
  $$
  select net.http_get(
    url := 'https://bon4ik.vercel.app/api/cron?tourney=1',
    headers := jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'bon4ik_cron_secret')),
    timeout_milliseconds := 60000
  );
  $$
);
