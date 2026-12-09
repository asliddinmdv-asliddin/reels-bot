// Публикация Reels через Instagram API (вход через Instagram, хост graph.instagram.com).
// Токен и id аккаунта хранятся в базе (settings: ig_token, ig_user_id), их присылают боту командой /ig.
// Если в базе пусто — берутся из настроек сервера IG_ACCESS_TOKEN и IG_USER_ID.
import { getSetting, setSetting } from './supabase.js';

const VERSION = process.env.IG_API_VERSION || 'v25.0';
// Токен может быть от «входа через Instagram» (graph.instagram.com)
// или от «единого входа» Meta (graph.facebook.com). Какой подошёл — запоминаем в базе.
const HOSTS = ['graph.instagram.com', 'graph.facebook.com'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function creds() {
  const token = (await getSetting('ig_token', '')) || process.env.IG_ACCESS_TOKEN || '';
  const userId = (await getSetting('ig_user_id', '')) || process.env.IG_USER_ID || '';
  const host = (await getSetting('ig_host', '')) || process.env.IG_GRAPH_HOST || HOSTS[0];
  return { token, userId, host };
}

export async function instagramConfigured() {
  const { token, userId } = await creds();
  return Boolean(token && userId);
}

async function call(path, params, token, method = 'POST', host = HOSTS[0]) {
  const url = new URL(`https://${host}/${VERSION}/${path}`);
  const body = new URLSearchParams({ ...params, access_token: token });
  let res;
  if (method === 'GET') {
    body.forEach((v, k) => url.searchParams.set(k, v));
    res = await fetch(url);
  } else {
    res = await fetch(url, { method, body });
  }
  const json = await res.json();
  if (json.error) throw new Error(`Instagram: ${json.error.message}`);
  return json;
}

// Проверяет токен на обоих адресах API и сохраняет его. Возвращает имя аккаунта.
export async function connectInstagram(token) {
  const errors = [];
  for (const host of HOSTS) {
    try {
      const me = await call('me', { fields: host === 'graph.instagram.com' ? 'user_id,username' : 'id,username' }, token, 'GET', host);
      const userId = me.user_id || me.id;
      if (!userId) throw new Error('нет id аккаунта');
      if (host === 'graph.facebook.com' && !me.username) {
        throw new Error('токен не от аккаунта Instagram (нет username)');
      }
      await setSetting('ig_token', token);
      await setSetting('ig_user_id', String(userId));
      await setSetting('ig_host', host);
      await setSetting('ig_username', me.username || '');
      await setSetting('ig_token_refreshed_at', new Date().toISOString());
      return me.username || String(userId);
    } catch (e) {
      errors.push(`${host}: ${e.message}`);
    }
  }
  throw new Error(errors.join('; '));
}

// Долгий токен живёт 60 дней. Продлеваем его раз в неделю, тогда он не истечёт.
export async function refreshTokenIfNeeded() {
  const { token, host } = await creds();
  if (!token || host !== 'graph.instagram.com') return; // токены единого входа продлевать не нужно
  const last = Date.parse((await getSetting('ig_token_refreshed_at', '')) || 0) || 0;
  if (Date.now() - last < 7 * 24 * 3600 * 1000) return;
  const url = new URL(`https://${host}/refresh_access_token`);
  url.searchParams.set('grant_type', 'ig_refresh_token');
  url.searchParams.set('access_token', token);
  const json = await (await fetch(url)).json();
  if (json.access_token) {
    await setSetting('ig_token', json.access_token);
    await setSetting('ig_token_refreshed_at', new Date().toISOString());
  } else {
    console.warn('Не удалось продлить токен Instagram:', JSON.stringify(json));
  }
}

export async function publishReel({ videoUrl, caption }) {
  await refreshTokenIfNeeded().catch((e) => console.warn(e.message));
  const { token, userId, host } = await creds();

  // 1. Создаём контейнер: Instagram сам скачивает видео по ссылке.
  const { id: creationId } = await call(`${userId}/media`, {
    media_type: 'REELS',
    video_url: videoUrl,
    caption,
    share_to_feed: 'true',
  }, token, 'POST', host);

  // 2. Ждём, пока Instagram обработает видео (обычно 20–90 секунд).
  for (let i = 0; i < 48; i++) {
    await sleep(5000);
    const { status_code } = await call(creationId, { fields: 'status_code' }, token, 'GET', host);
    if (status_code === 'FINISHED') break;
    if (status_code === 'ERROR' || status_code === 'EXPIRED') {
      throw new Error(`Instagram не принял видео (статус ${status_code})`);
    }
    if (i === 47) throw new Error('Instagram слишком долго обрабатывает видео');
  }

  // 3. Публикуем.
  const { id } = await call(`${userId}/media_publish`, { creation_id: creationId }, token, 'POST', host);
  return id;
}
