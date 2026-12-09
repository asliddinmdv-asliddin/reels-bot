// Минимальный клиент Telegram Bot API без лишних библиотек.

function api(method) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error('Нет TELEGRAM_BOT_TOKEN');
  return `https://api.telegram.org/bot${token}/${method}`;
}

export async function tg(method, payload) {
  const res = await fetch(api(method), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const json = await res.json();
  if (!json.ok) throw new Error(`Telegram ${method}: ${json.description}`);
  return json.result;
}

export function adminChatId() {
  return process.env.TELEGRAM_ADMIN_CHAT_ID;
}

export async function notify(text, extra = {}) {
  const chat_id = adminChatId();
  if (!chat_id) return null;
  return tg('sendMessage', { chat_id, text, parse_mode: 'HTML', ...extra });
}

export function reviewKeyboard(videoId) {
  return {
    inline_keyboard: [
      [
        { text: '✅ Опубликовать', callback_data: `approve:${videoId}` },
        { text: '🔄 Переделать', callback_data: `redo:${videoId}` },
      ],
      [{ text: '🗑 Удалить', callback_data: `reject:${videoId}` }],
    ],
  };
}

export function escapeHtml(s = '') {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
