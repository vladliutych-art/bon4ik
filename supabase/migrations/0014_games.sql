-- Каталог игр-ботов Telegram с наградами в крипте. Список правится прямо в таблице, без новой выкладки.
create table if not exists public.games (
  id text primary key,
  sort integer not null default 0,
  name text not null,
  about text not null,              -- что делать в игре
  earn text not null,               -- чем награждают
  risk text not null default '',    -- честное предупреждение по этой игре
  url text not null check (url like 'https://t.me/%'),
  active boolean not null default true
);

alter table public.games enable row level security;
revoke all on public.games from anon, authenticated;
grant select, insert, update, delete on public.games to service_role;

insert into public.games (id, sort, name, about, earn, risk, url) values
  ('hamster', 10, 'Hamster GameDev Heroes', 'Строишь свою игровую студию: нанимаешь команду, выпускаешь игры, выполняешь задания. Часть вселенной Hamster Kombat.', 'Hamster Gold и бонусы в играх HamsterVerse', 'Награды зависят от сезона, правила раздачи меняются.', 'https://t.me/Hamster_GamE_Dev_bot/?startapp=kentId5807402098'),
  ('catizen', 20, 'Catizen', 'Разводишь и объединяешь котиков, они приносят монеты. Внутри — игровой центр с другими играми.', 'Монеты и токен CATI', 'В играх есть платные покупки — для игры они не нужны.', 'https://t.me/catizenbot/gamecenter?startapp=p_50718575'),
  ('notpixel', 30, 'Not Pixel', 'Общий холст: рисуешь пиксели вместе с тысячами игроков, участвуешь в турнирах.', 'Внутренняя валюта PX', 'Вывод — только после окончания турнира и от 100 PX.', 'https://t.me/notpixel/app?startapp=f5807402098_s631937'),
  ('tomarket', 40, 'Tomarket', 'Собираешь «урожай» томатов, выполняешь задания и мини-игры.', 'Токен TOMA', 'Вывод раз в 2 месяца. Новым игрокам бывает приветственный бонус.', 'https://t.me/Tomarket_ai_bot/app?startapp=0000QwxK'),
  ('bums', 50, 'Bums', 'Тапалка: прокачиваешь персонажа, выполняешь задания и еженедельные события.', 'Внутренние монеты и награды событий', 'Игра активно предлагает платные наборы — для заработка они не нужны.', 'https://t.me/bums/app?startapp=ref_v6yWRB4J'),
  ('dropee', 60, 'Dropee', 'Тапалка и викторины: ежедневный вопрос дня и комбо, месячные сезоны.', 'Токен DROPEE', 'Награды по итогам сезонов, их размер заранее неизвестен.', 'https://t.me/DropeeBot/play?startapp=ref_Ls_JkvscWGI')
on conflict (id) do nothing;
