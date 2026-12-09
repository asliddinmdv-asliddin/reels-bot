// Загрузка YouTube Shorts через YouTube Data API v3.
// Нужны: YT_CLIENT_ID, YT_CLIENT_SECRET, YT_REFRESH_TOKEN.

export function youtubeConfigured() {
  return Boolean(
    process.env.YT_CLIENT_ID && process.env.YT_CLIENT_SECRET && process.env.YT_REFRESH_TOKEN
  );
}

async function accessToken() {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({
      client_id: process.env.YT_CLIENT_ID,
      client_secret: process.env.YT_CLIENT_SECRET,
      refresh_token: process.env.YT_REFRESH_TOKEN,
      grant_type: 'refresh_token',
    }),
  });
  const json = await res.json();
  if (!json.access_token) throw new Error(`YouTube токен: ${JSON.stringify(json)}`);
  return json.access_token;
}

export async function uploadShort({ videoUrl, title, description, tags = [] }) {
  const token = await accessToken();

  const videoRes = await fetch(videoUrl);
  if (!videoRes.ok) throw new Error(`Не удалось скачать видео: ${videoRes.status}`);
  const bytes = Buffer.from(await videoRes.arrayBuffer());

  const metadata = {
    snippet: {
      title: `${title} #shorts`.slice(0, 100),
      description,
      tags,
      categoryId: '1', // Фильмы и анимация
      defaultLanguage: 'ru',
      defaultAudioLanguage: 'ru',
    },
    status: {
      privacyStatus: process.env.YT_PRIVACY || 'public',
      selfDeclaredMadeForKids: true, // детский контент обязательно помечать
    },
  };

  // 1. Начинаем загрузку и получаем адрес для файла.
  const init = await fetch(
    'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': 'video/mp4',
        'X-Upload-Content-Length': String(bytes.length),
      },
      body: JSON.stringify(metadata),
    }
  );
  const uploadUrl = init.headers.get('location');
  if (!uploadUrl) throw new Error(`YouTube: ${init.status} ${await init.text()}`);

  // 2. Отправляем сам файл.
  const up = await fetch(uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': 'video/mp4', 'Content-Length': String(bytes.length) },
    body: bytes,
  });
  const json = await up.json();
  if (!json.id) throw new Error(`YouTube загрузка: ${JSON.stringify(json)}`);
  return json.id;
}
