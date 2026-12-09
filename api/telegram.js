// Шаг 5 схемы: сюда Telegram присылает нажатия кнопок и сообщения.
import { db, getVideo, updateVideo, getSetting, setSetting } from '../lib/supabase.js';
import { tg, notify, adminChatId, escapeHtml, sendReview } from '../lib/telegram.js';
import { startRender } from '../lib/github.js';
import { publishNext } from '../lib/publish.js';
import { connectInstagram } from '../lib/instagram.js';

const HELP =
  'Команды:\n' +
  '/new — сделать новый мультик прямо сейчас\n' +
  '/queue — что сейчас в очереди\n' +
  '/publish — опубликовать следующий одобренный ролик сейчас\n' +
  '/ig ТОКЕН — подключить Instagram\n' +
  '/cancel — отменить ввод комментария';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(200).send('ok');

  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (secret && req.headers['x-telegram-bot-api-secret-token'] !== secret) {
    return res.status(401).send('unauthorized');
  }

  try {
    const update = req.body || {};
    if (update.callback_query) await onButton(update.callback_query);
    else if (update.message) await onMessage(update.message);
  } catch (e) {
    console.error(e);
    await notify(`⚠️ Ошибка бота: ${escapeHtml(e.message)}`).catch(() => {});
  }
  res.status(200).send('ok');
}

async function isAdmin(chatId) {
  return String(chatId) === String(await adminChatId());
}

async function onMessage(msg) {
  const chatId = msg.chat.id;
  const text = (msg.text || '').trim();

  if (!(await isAdmin(chatId))) {
    // Чужим отвечаем только их chat id, чтобы ты смог узнать свой при настройке.
    if (text.startsWith('/start')) {
      await tg('sendMessage', {
        chat_id: chatId,
        text: `Твой chat id: ${chatId}\nДобавь его в Vercel как TELEGRAM_ADMIN_CHAT_ID.`,
      });
    }
    return;
  }

  if (text.startsWith('/start') || text.startsWith('/help')) {
    await notify(`Привет! Я делаю мультики и присылаю их на проверку.\n\n${HELP}`);
    return resendStuck();
  }

  if (text.startsWith('/resend')) {
    const n = await resendStuck();
    if (!n) await notify('Нет готовых роликов, которые не дошли до тебя.');
    return;
  }

  if (text.startsWith('/new')) {
    await startRender();
    return notify('🎬 Запустил новый мультик. Пришлю его минут через 5–10.');
  }

  if (text.startsWith('/queue')) {
    const { data } = await db().from('videos').select('status');
    const counts = {};
    for (const r of data || []) counts[r.status] = (counts[r.status] || 0) + 1;
    const names = {
      generating: 'делается', pending: 'ждёт проверки', approved: 'ждёт публикации',
      redo: 'переделывается', published: 'опубликовано', rejected: 'удалено', failed: 'ошибка',
    };
    const lines = Object.entries(counts).map(([k, v]) => `${names[k] || k}: ${v}`);
    return notify(lines.length ? lines.join('\n') : 'Пока пусто. Отправь /new');
  }

  // Токен Instagram: «/ig ТОКЕН», просто токен (EAA… / IGAA…) или токен после отдельной команды /ig.
  const compact = text.replace(/\s+/g, '');
  const looksLikeToken = !/\s/.test(text.trim()) && text.trim().length >= 80;
  const awaitingIg = (await getSetting('awaiting_ig', '')) === '1';
  if (text.startsWith('/ig') || looksLikeToken || (awaitingIg && compact.length >= 40)) {
    // Сразу удаляем сообщение с токеном, чтобы он не остался в переписке.
    await tg('deleteMessage', { chat_id: chatId, message_id: msg.message_id }).catch(() => {});
    const token = text.replace(/^\/ig(@\S+)?/, '').replace(/\s+/g, '').trim();
    if (!token) {
      await setSetting('awaiting_ig', '1');
      return notify('Пришли токен следующим сообщением (просто вставь его и отправь).');
    }
    await setSetting('awaiting_ig', '');
    try {
      const name = await connectInstagram(token);
      return notify(`✅ Instagram @${escapeHtml(name)} подключён! Одобренные ролики будут выходить в 08:00 и 20:00. Сообщение с токеном я удалил.`);
    } catch (e) {
      return notify(`❌ Токен не подошёл (длина ${token.length}, начало ${escapeHtml(token.slice(0, 3))}…): ${escapeHtml(e.message)}\nСообщение с токеном я удалил.`);
    }
  }

  if (text.startsWith('/publish')) {
    await notify('🚀 Публикую…');
    await publishNext();
    return;
  }

  if (text.startsWith('/cancel')) {
    await setSetting('awaiting_redo', '');
    return notify('Ок, отменил.');
  }

  // Если бот ждёт комментарий для переделки, этот текст и есть комментарий.
  const awaiting = await getSetting('awaiting_redo', '');
  if (awaiting) {
    await setSetting('awaiting_redo', '');
    await redo(Number(awaiting), text);
    return;
  }

  return notify(HELP);
}

async function onButton(cb) {
  const chatId = cb.message?.chat?.id;
  if (!(await isAdmin(chatId))) {
    return tg('answerCallbackQuery', { callback_query_id: cb.id, text: 'Нет доступа' });
  }

  const [action, idStr] = String(cb.data || '').split(':');
  const id = Number(idStr);
  const video = await getVideo(id);
  const removeButtons = () =>
    tg('editMessageReplyMarkup', {
      chat_id: chatId,
      message_id: cb.message.message_id,
      reply_markup: { inline_keyboard: [] },
    }).catch(() => {});

  if (action === 'approve') {
    if (video.status !== 'pending') {
      return tg('answerCallbackQuery', { callback_query_id: cb.id, text: 'Этот ролик уже обработан' });
    }
    await updateVideo(id, { status: 'approved' });
    await tg('answerCallbackQuery', { callback_query_id: cb.id, text: 'Принято!' });
    await removeButtons();
    return notify(`✅ «${escapeHtml(video.topic)}» в очереди. Выйдет в ближайшие 08:00 или 20:00.`);
  }

  if (action === 'reject') {
    await updateVideo(id, { status: 'rejected' });
    await tg('answerCallbackQuery', { callback_query_id: cb.id, text: 'Удалено' });
    await removeButtons();
    return notify(`🗑 Ролик #${id} удалён. Новый придёт по расписанию или отправь /new`);
  }

  if (action === 'redo') {
    await setSetting('awaiting_redo', String(id));
    await tg('answerCallbackQuery', { callback_query_id: cb.id });
    await removeButtons();
    return notify('✏️ Что исправить? Напиши одним сообщением (например: «сделай смешнее» или «другие герои»).', {
      reply_markup: {
        inline_keyboard: [[{ text: '🎲 Просто сделай другой вариант', callback_data: `redonow:${id}` }]],
      },
    });
  }

  if (action === 'redonow') {
    await setSetting('awaiting_redo', '');
    await tg('answerCallbackQuery', { callback_query_id: cb.id });
    await removeButtons();
    return redo(id, '');
  }

  return tg('answerCallbackQuery', { callback_query_id: cb.id });
}

// Ролики, которые собрались, но не дошли до Telegram (например, бот ещё не был запущен).
async function resendStuck() {
  const { data } = await db()
    .from('videos')
    .select('*')
    .in('status', ['failed', 'pending'])
    .is('telegram_message_id', null)
    .not('video_url', 'is', null)
    .not('topic', 'is', null)
    .order('created_at', { ascending: true })
    .limit(3);
  for (const v of data || []) {
    const msgId = await sendReview(v);
    await updateVideo(v.id, { status: 'pending', telegram_message_id: msgId });
  }
  return (data || []).length;
}

async function redo(id, comment) {
  await updateVideo(id, { status: 'redo', redo_comment: comment || null });
  await startRender(id);
  await notify(`🔄 Переделываю ролик #${id}${comment ? ` с учётом: «${escapeHtml(comment)}»` : ''}. Пришлю через 5–10 минут.`);
}
