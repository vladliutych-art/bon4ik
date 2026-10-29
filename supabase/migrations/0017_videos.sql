-- Видео к курсу: видео-уроки и разборы ошибок. Файлы — в публичном хранилище videos,
-- привязка к уроку или вопросу — в таблице videos. Новое видео добавляется без выкладки сайта:
-- загрузить файл в хранилище и добавить строку (id урока 'm1-l3' или вопроса 'm3-l2-q3').
create table if not exists public.videos (
  id text primary key,               -- id урока или вопроса курса
  path text not null,                -- файл в хранилище videos (например 'm1-l3.mp4') или полный https-адрес
  title text not null default '',
  seconds integer,                   -- длительность, для подписи на кнопке
  active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.videos enable row level security;
revoke all on public.videos from anon, authenticated;
grant select, insert, update, delete on public.videos to service_role;

-- Публичное хранилище: смотреть может любой, загружать — только владелец через панель Supabase.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('videos', 'videos', true, 52428800, array['video/mp4', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
