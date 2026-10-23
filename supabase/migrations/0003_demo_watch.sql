-- Уведомления о демо-сделках: сервер хранит копию открытых позиций и ордеров
-- и раз в минуту прогоняет по ним свечи Bybit тем же движком, что и приложение.

alter table public.users add column if not exists demo_alerts boolean not null default true;

create table if not exists public.demo_watch (
  tg_id bigint primary key references public.users (tg_id) on delete cascade,
  snapshot jsonb not null,                         -- позиции, ордера, монеты под лимитками на продажу, syncedAt
  armed_at timestamptz not null default now(),     -- с этого момента события попадают в уведомления
  active_at timestamptz,                           -- приложение открыто: последний сигнал «я здесь»
  notified jsonb not null default '{}'::jsonb,     -- о чём уже написали: ключ → время
  updated_at timestamptz not null default now()
);

alter table public.demo_watch enable row level security;
revoke all on public.demo_watch from anon, authenticated;
grant select, insert, update, delete on public.demo_watch to service_role;
