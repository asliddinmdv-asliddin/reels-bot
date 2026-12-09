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

// Chat id хозяина бота: сначала из базы (settings.admin_chat_id), иначе из настроек сервера.
let cachedChatId;
export async function adminChatId() {
  if (cachedChatId) return cachedChatId;
  try {
    const { getSetting } = await import('./supabase.js');
    cachedChatId = (await getSetting('admin_chat_id', '')) || process.env.TELEGRAM_ADMIN_CHAT_ID;
  } catch {
    cachedChatId = process.env.TELEGRAM_ADMIN_CHAT_ID;
  }
  return cachedChatId;
}

export async function notify(text, extra = {}) {
  const chat_id = await adminChatId();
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

// Отправить ролик на проверку по ссылке из хранилища (Telegram сам скачает файл).
export async function sendReview(video) {
  const caption =
    `🎬 <b>${escapeHtml(video.topic)}</b> (#${video.id})\n\n` + escapeHtml(video.caption || '').slice(0, 800);
  const msg = await tg('sendVideo', {
    chat_id: await adminChatId(),
    video: video.video_url,
    caption,
    parse_mode: 'HTML',
    supports_streaming: true,
    reply_markup: reviewKeyboard(video.id),
  });
  return msg.message_id;
}

export function escapeHtml(s = '') {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
