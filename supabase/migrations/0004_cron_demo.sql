-- Каждую минуту: проверка демо-сделок и уведомления в бот (/api/cron?demo=1).
select cron.schedule(
  'bon4ik-demo',
  '* * * * *',
  $$
  select net.http_get(
    url := 'https://bon4ik.vercel.app/api/cron?demo=1',
    headers := jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'bon4ik_cron_secret')),
    timeout_milliseconds := 30000
  );
  $$
);
