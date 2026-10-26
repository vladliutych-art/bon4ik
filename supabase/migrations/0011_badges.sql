-- Число достижений пользователя (для рейтинга).
alter table public.users add column if not exists badges integer not null default 0;
