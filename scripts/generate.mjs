// Главный сценарий, который запускает GitHub Actions:
// сценарий (Gemini) -> озвучка -> монтаж -> загрузка в Supabase -> отправка в Telegram на проверку.
import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { db, getSetting, getVideo, updateVideo } from '../lib/supabase.js';
import { reviewKeyboard, notify, escapeHtml, adminChatId } from '../lib/telegram.js';
import { writeScript, speak, NARRATOR_VOICE } from './gemini.mjs';
import { buildTimeline, buildAudio, renderVideo, pcmSeconds } from './render.mjs';

const OUT = path.resolve('out');

async function main() {
  await mkdir(OUT, { recursive: true });
  const redoId = Number(process.env.VIDEO_ID || process.argv[2] || 0) || null;

  // 1. Запись в базе: новая или та, что переделываем.
  let videoId, previous = null, redoComment = null;
  if (redoId) {
    const v = await getVideo(redoId);
    videoId = v.id; previous = v.script; redoComment = v.redo_comment;
    await updateVideo(videoId, { status: 'generating' });
  } else {
    const { data, error } = await db().from('videos').insert({ status: 'generating' }).select('id').single();
    if (error) throw error;
    videoId = data.id;
  }
  console.log(`Ролик #${videoId}${redoId ? ' (переделка)' : ''}`);

  try {
    // 2. Контекст: настройки, выводы статистики, недавние темы.
    const niche = await getSetting('niche', 'Смешные мультики для детей');
    const style = await getSetting('style', 'яркий мультяшный');
    const { data: ins } = await db().from('insights').select('summary').order('created_at', { ascending: false }).limit(1);
    const { data: recent } = await db().from('videos').select('topic').not('topic', 'is', null)
      .order('created_at', { ascending: false }).limit(15);

    // 3. Сценарий.
    const script = await writeScript({
      niche, style,
      insights: ins?.[0]?.summary,
      recentTopics: (recent || []).map((r) => r.topic),
      redoComment, previous,
    });
    console.log('Сценарий:', script.title, `(${script.scenes.length} сцен)`);

    // 4. Озвучка: каждый герой своим голосом, реплика за репликой.
    const byId = Object.fromEntries(script.characters.map((c) => [c.id, c]));
    const pcm = [];
    let n = 0;
    const total = script.scenes.reduce((a, sc) => a + sc.lines.length, 0);
    for (const sc of script.scenes) {
      const scenePcm = [];
      for (const ln of sc.lines) {
        const ch = byId[ln.speaker];
        scenePcm.push(await speak(ln.text, ch?.voice || NARRATOR_VOICE, {
          style: ch?.voice_style, emotion: ln.emotion, narrator: !ch,
        }));
        console.log(`Озвучка ${++n}/${total}`);
      }
      pcm.push(scenePcm);
    }
    const timeline = buildTimeline(script, pcm.map((sc) => sc.map(pcmSeconds)));
    const audioPath = path.join(OUT, `${videoId}.wav`);
    await buildAudio(pcm, timeline, audioPath);

    // 5. Монтаж.
    const videoPath = path.join(OUT, `${videoId}.mp4`);
    const { seconds } = await renderVideo({
      script, timeline, audioPath, outPath: videoPath,
      onProgress: (i, n) => console.log(`Кадры ${i}/${n}`),
    });

    // 6. Загрузка в хранилище Supabase.
    const storagePath = `${videoId}-${Date.now()}.mp4`;
    const file = await readFile(videoPath);
    const { error: upErr } = await db().storage.from('videos').upload(storagePath, file, {
      contentType: 'video/mp4', upsert: true,
    });
    if (upErr) throw upErr;
    const { data: pub } = db().storage.from('videos').getPublicUrl(storagePath);

    await updateVideo(videoId, {
      status: 'pending', topic: script.title, style: 'dialog', script, caption: script.caption,
      video_path: storagePath, video_url: pub.publicUrl, redo_comment: null,
    });

    // 7. Отправка в Telegram на проверку.
    const msgId = await sendForReview(videoId, script, videoPath, seconds);
    await updateVideo(videoId, { telegram_message_id: msgId });
    console.log('Готово, отправлено в Telegram');
  } catch (e) {
    console.error(e);
    await updateVideo(videoId, { status: 'failed' }).catch(() => {});
    await notify(`⚠️ Не получилось сделать ролик #${videoId}: ${escapeHtml(e.message)}\nПопробуй /new`).catch(() => {});
    process.exitCode = 1;
  }
}

async function sendForReview(id, script, videoPath, seconds) {
  const caption =
    `🎬 <b>${escapeHtml(script.title)}</b> (#${id}, ${Math.round(seconds)} сек)\n\n` +
    `${escapeHtml(script.caption).slice(0, 800)}`;
  const form = new FormData();
  form.append('chat_id', String(await adminChatId()));
  form.append('caption', caption);
  form.append('parse_mode', 'HTML');
  form.append('supports_streaming', 'true');
  form.append('width', '1080');
  form.append('height', '1920');
  form.append('reply_markup', JSON.stringify(reviewKeyboard(id)));
  form.append('video', new Blob([await readFile(videoPath)], { type: 'video/mp4' }), `${id}.mp4`);
  const res = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendVideo`, {
    method: 'POST', body: form,
  });
  const json = await res.json();
  if (!json.ok) throw new Error(`Telegram sendVideo: ${json.description}`);
  return json.result.message_id;
}

main();
