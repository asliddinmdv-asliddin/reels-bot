// Запасная бесплатная озвучка: голоса Microsoft Edge (без ключа и без дневного лимита).
// Русских голоса два (мужской и женский), поэтому разных героев делаем высотой и скоростью голоса.
import { spawn } from 'node:child_process';

const RU_MALE = 'ru-RU-DmitryNeural';
const RU_FEMALE = 'ru-RU-SvetlanaNeural';

// Под каждый голос Gemini подбираем похожий «мультяшный» голос Edge.
const PROFILES = {
  Puck: { voice: RU_MALE, pitch: '+25%', rate: '+8%' },
  Fenrir: { voice: RU_MALE, pitch: '+40%', rate: '+15%' },
  Orus: { voice: RU_MALE, pitch: '-8%', rate: '-5%' },
  Leda: { voice: RU_FEMALE, pitch: '+22%', rate: '+5%' },
  Zephyr: { voice: RU_FEMALE, pitch: '+35%', rate: '+12%' },
  Kore: { voice: RU_FEMALE, pitch: '+8%', rate: '+3%' },
  Aoede: { voice: RU_FEMALE, pitch: '+14%', rate: '-4%' },
  Charon: { voice: RU_FEMALE, pitch: '+0%', rate: '+0%' }, // рассказчик
};

function mp3ToPcm(mp3) {
  return new Promise((resolve, reject) => {
    const ff = spawn('ffmpeg', ['-loglevel', 'error', '-i', 'pipe:0', '-f', 's16le', '-ac', '1', '-ar', '24000', 'pipe:1']);
    const chunks = [];
    ff.stdout.on('data', (d) => chunks.push(d));
    ff.on('error', reject);
    ff.on('close', (code) => (code === 0 ? resolve(Buffer.concat(chunks)) : reject(new Error(`ffmpeg ${code}`))));
    ff.stdin.end(mp3);
  });
}

export async function speakEdge(text, geminiVoice = 'Charon', attempt = 1) {
  const { MsEdgeTTS, OUTPUT_FORMAT } = await import('msedge-tts');
  const p = PROFILES[geminiVoice] || PROFILES.Charon;
  try {
    const tts = new MsEdgeTTS();
    await tts.setMetadata(p.voice, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(text, { pitch: p.pitch, rate: p.rate });
    const chunks = [];
    await new Promise((resolve, reject) => {
      audioStream.on('data', (d) => chunks.push(d));
      audioStream.on('close', resolve);
      audioStream.on('end', resolve);
      audioStream.on('error', reject);
    });
    tts.close?.();
    const mp3 = Buffer.concat(chunks);
    if (mp3.length < 500) throw new Error('Edge TTS вернул пустой звук');
    return await mp3ToPcm(mp3);
  } catch (e) {
    if (attempt < 4) {
      await new Promise((r) => setTimeout(r, 3000 * attempt));
      return speakEdge(text, geminiVoice, attempt + 1);
    }
    throw new Error(`Edge TTS: ${e.message}`);
  }
}
