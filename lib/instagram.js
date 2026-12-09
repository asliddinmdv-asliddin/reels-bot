// Публикация Reels через Instagram Graph API.
// Нужны: IG_USER_ID и IG_ACCESS_TOKEN (профессиональный аккаунт Instagram).
// IG_GRAPH_HOST: graph.instagram.com (вход через Instagram) или graph.facebook.com (через страницу Facebook).

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function instagramConfigured() {
  return Boolean(process.env.IG_USER_ID && process.env.IG_ACCESS_TOKEN);
}

function base() {
  const host = process.env.IG_GRAPH_HOST || 'graph.instagram.com';
  const version = process.env.IG_API_VERSION || 'v23.0';
  return `https://${host}/${version}`;
}

async function call(path, params, method = 'POST') {
  const url = new URL(`${base()}/${path}`);
  const body = new URLSearchParams({ ...params, access_token: process.env.IG_ACCESS_TOKEN });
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

export async function publishReel({ videoUrl, caption }) {
  const userId = process.env.IG_USER_ID;

  // 1. Создаём контейнер: Instagram сам скачивает видео по ссылке.
  const { id: creationId } = await call(`${userId}/media`, {
    media_type: 'REELS',
    video_url: videoUrl,
    caption,
    share_to_feed: 'true',
  });

  // 2. Ждём, пока Instagram обработает видео (обычно 20–90 секунд).
  for (let i = 0; i < 48; i++) {
    await sleep(5000);
    const { status_code } = await call(creationId, { fields: 'status_code' }, 'GET');
    if (status_code === 'FINISHED') break;
    if (status_code === 'ERROR' || status_code === 'EXPIRED') {
      throw new Error(`Instagram не принял видео (статус ${status_code})`);
    }
    if (i === 47) throw new Error('Instagram слишком долго обрабатывает видео');
  }

  // 3. Публикуем.
  const { id } = await call(`${userId}/media_publish`, { creation_id: creationId });
  return id;
}
