-- Реальная торговля, часть 3: общий выключатель и отсчёт исполнений для уведомлений.

create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.app_settings enable row level security;
revoke all on public.app_settings from anon, authenticated;
grant select, insert, update, delete on public.app_settings to service_role;

-- До какого момента (мс) уже разослали уведомления об исполнениях на Bybit.
alter table public.api_keys add column if not exists exec_seen_at bigint;
