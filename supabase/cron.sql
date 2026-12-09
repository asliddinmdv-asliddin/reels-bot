-- Таймеры (шаги 1 и 6 схемы). Время в cron указано в UTC.
-- Екатеринбург = UTC+5, поэтому 03:00 UTC = 08:00, 15:00 UTC = 20:00.
-- Замени SITE и SECRET на адрес Vercel и значение CRON_SECRET.

select cron.schedule('generate-every-6h', '0 */6 * * *', $$
  select net.http_post(
    url := 'https://SITE.vercel.app/api/dispatch',
    headers := '{"Content-Type":"application/json","x-cron-secret":"SECRET"}'::jsonb,
    body := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
$$);

select cron.schedule('publish-08-20', '0 3,15 * * *', $$
  select net.http_post(
    url := 'https://SITE.vercel.app/api/publish',
    headers := '{"Content-Type":"application/json","x-cron-secret":"SECRET"}'::jsonb,
    body := '{}'::jsonb,
    timeout_milliseconds := 300000
  );
$$);
