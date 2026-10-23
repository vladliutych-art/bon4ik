-- Расписание BON4IK: Supabase сам вызывает серверную функцию Vercel /api/cron.
-- Секрет расписания хранится в Vault (vault.create_secret(<CRON_SECRET>, 'bon4ik_cron_secret')), не в тексте задания.

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

-- Каждые 5 минут: напоминания о событиях (за 15 минут до начала).
select cron.schedule(
  'bon4ik-reminders',
  '*/5 * * * *',
  $$
  select net.http_get(
    url := 'https://bon4ik.vercel.app/api/cron',
    headers := jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'bon4ik_cron_secret')),
    timeout_milliseconds := 30000
  );
  $$
);

-- 06:00 UTC = 9:00 по Минску: утренний календарь событий.
select cron.schedule(
  'bon4ik-digest',
  '0 6 * * *',
  $$
  select net.http_get(
    url := 'https://bon4ik.vercel.app/api/cron?digest=1',
    headers := jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'bon4ik_cron_secret')),
    timeout_milliseconds := 60000
  );
  $$
);
