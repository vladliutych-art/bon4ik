-- Реальная торговля: зашифрованные API-ключи Bybit и журнал действий.
-- Ключи шифруются на сервере (AES-256-GCM, мастер-ключ только в переменных Vercel), в базе — только шифротекст.

create table if not exists public.api_keys (
  tg_id bigint primary key references public.users (tg_id) on delete cascade,
  key_enc text not null,
  secret_enc text not null,
  last4 text not null,
  perms jsonb not null default '{}'::jsonb,     -- права ключа по ответу Bybit
  read_only boolean not null default false,
  expires_at timestamptz,                         -- ключ без привязки к IP Bybit отключает через 90 дней
  expiry_warned_at timestamptz,
  terms_at timestamptz not null,                  -- когда пользователь согласился с рисками
  created_at timestamptz not null default now()
);

create table if not exists public.real_audit (
  id bigint generated always as identity primary key,
  tg_id bigint references public.users (tg_id) on delete set null,
  action text not null,                           -- connect, connect_fail, disconnect, order, …
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists real_audit_tg_idx on public.real_audit (tg_id, created_at desc);

alter table public.api_keys enable row level security;
alter table public.real_audit enable row level security;
revoke all on public.api_keys, public.real_audit from anon, authenticated;
grant select, insert, update, delete on public.api_keys, public.real_audit to service_role;
