-- BON4IK: пользователи, заявки UID, напоминания, рассылки.
-- Доступ к таблицам — только у серверных функций (роль service_role). Из браузера таблицы недоступны:
-- RLS включён, политик для anon/authenticated нет, прав им не выдаём.

create table if not exists public.users (
  tg_id bigint primary key,
  username text,
  first_name text,
  created_at timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  can_write boolean not null default false,      -- бот может писать пользователю
  digest boolean not null default true,          -- утренний календарь
  xp integer not null default 0,
  lessons integer not null default 0,
  equity numeric,
  academy boolean,
  uid text,
  uid_status text not null default 'none' check (uid_status in ('none', 'pending', 'approved', 'rejected')),
  bonus_at timestamptz
);

create table if not exists public.uid_requests (
  id bigint generated always as identity primary key,
  tg_id bigint not null references public.users (tg_id) on delete cascade,
  uid text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create index if not exists uid_requests_tg_id_idx on public.uid_requests (tg_id);
create index if not exists uid_requests_pending_idx on public.uid_requests (status) where status = 'pending';

create table if not exists public.reminders (
  id bigint generated always as identity primary key,
  tg_id bigint not null references public.users (tg_id) on delete cascade,
  event_id text not null,
  title text not null,
  at timestamptz not null,
  sent boolean not null default false,
  unique (tg_id, event_id)
);
create index if not exists reminders_due_idx on public.reminders (at) where not sent;

create table if not exists public.broadcasts (
  id bigint generated always as identity primary key,
  kind text not null default 'manual' check (kind in ('manual', 'digest')),
  day date unique,                                 -- для утреннего календаря: один раз в день (у ручных — пусто)
  text text not null,
  created_at timestamptz not null default now(),
  sent integer not null default 0,
  failed integer not null default 0
);

alter table public.users enable row level security;
alter table public.uid_requests enable row level security;
alter table public.reminders enable row level security;
alter table public.broadcasts enable row level security;

revoke all on public.users, public.uid_requests, public.reminders, public.broadcasts from anon, authenticated;
grant select, insert, update, delete on public.users, public.uid_requests, public.reminders, public.broadcasts to service_role;
