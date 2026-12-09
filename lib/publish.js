import { db, updateVideo } from './supabase.js';
import { notify, escapeHtml } from './telegram.js';
import { instagramConfigured, publishReel } from './instagram.js';
import { youtubeConfigured, uploadShort } from './youtube.js';

// Берёт самый старый одобренный ролик и публикует его.
export async function publishNext() {
  const { data: video } = await db()
    .from('videos')
    .select('*')
    .eq('status', 'approved')
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (!video) return { ok: true, message: 'Нет одобренных роликов' };

  const ig = await instagramConfigured();
  const yt = youtubeConfigured();
  if (!ig && !yt) {
    await notify(
      `⏳ Ролик #${video.id} одобрен, но Instagram и YouTube ещё не подключены. Он подождёт в очереди.`
    );
    return { ok: false, message: 'Платформы не подключены' };
  }

  const caption = video.caption || video.topic || '';
  const tags = (caption.match(/#[\p{L}\d_]+/gu) || []).map((t) => t.slice(1));
  const results = [];
  const patch = {};

  if (ig) {
    try {
      patch.instagram_media_id = await publishReel({ videoUrl: video.video_url, caption });
      results.push('Instagram ✅');
    } catch (e) {
      results.push(`Instagram ❌ ${e.message}`);
    }
  }
  if (yt) {
    try {
      patch.youtube_video_id = await uploadShort({
        videoUrl: video.video_url,
        title: video.topic || 'Мультик',
        description: caption,
        tags,
      });
      results.push('YouTube ✅');
    } catch (e) {
      results.push(`YouTube ❌ ${e.message}`);
    }
  }

  const anyOk = Boolean(patch.instagram_media_id || patch.youtube_video_id);
  if (anyOk) {
    await updateVideo(video.id, { ...patch, status: 'published', published_at: new Date().toISOString() });
  }

  await notify(
    `${anyOk ? '🚀 Опубликовано' : '⚠️ Не получилось опубликовать'}: «${escapeHtml(video.topic)}» (#${video.id})\n` +
      results.map(escapeHtml).join('\n')
  );
  return { ok: anyOk, results };
}
