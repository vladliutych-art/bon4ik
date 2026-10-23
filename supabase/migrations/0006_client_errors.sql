-- Ошибки приложения у пользователей: приходят автоматически, видны владельцу в админ-панели.
-- Здесь же — вехи пользователя для воронки (знакомство, первая сделка, …).

create table if not exists public.client_errors (
  id bigint generated always as identity primary key,
  tg_id bigint references public.users (tg_id) on delete set null,
  msg text not null,
  stack text,
  screen text,
  version text,
  platform text,
  created_at timestamptz not null default now()
);
create index if not exists client_errors_msg_idx on public.client_errors (msg, created_at desc);

alter table public.client_errors enable row level security;
revoke all on public.client_errors from anon, authenticated;
grant select, insert, update, delete on public.client_errors to service_role;

alter table public.users add column if not exists milestones jsonb not null default '{}'::jsonb;
