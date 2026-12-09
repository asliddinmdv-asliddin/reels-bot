// Одноразовая настройка: открой в браузере https://ТВОЙ-САЙТ.vercel.app/api/setup?secret=CRON_SECRET
// Подключает бота к этому сайту (webhook) и добавляет меню команд.
import { tg } from '../lib/telegram.js';

export default async function handler(req, res) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.query.secret !== secret) {
    return res.status(401).send('Добавь ?secret=... (значение CRON_SECRET из Vercel)');
  }

  const host = req.headers['x-forwarded-host'] || req.headers.host;
  const url = `https://${host}/api/telegram`;

  try {
    await tg('setWebhook', {
      url,
      secret_token: process.env.TELEGRAM_WEBHOOK_SECRET || undefined,
      allowed_updates: ['message', 'callback_query'],
      drop_pending_updates: true,
    });
    await tg('setMyCommands', {
      commands: [
        { command: 'new', description: 'Сделать новый мультик сейчас' },
        { command: 'queue', description: 'Что в очереди' },
        { command: 'publish', description: 'Опубликовать следующий одобренный' },
        { command: 'cancel', description: 'Отменить ввод комментария' },
        { command: 'ig', description: 'Подключить Instagram: /ig ТОКЕН' },
      ],
    });
    res
      .status(200)
      .send(`Готово! Бот подключён к ${url}. Теперь напиши боту /start в Telegram.`);
  } catch (e) {
    res.status(500).send(`Ошибка: ${e.message}`);
  }
}
