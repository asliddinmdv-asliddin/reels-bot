// Шаг 4 схемы: монтаж. Chrome рисует кадры, ffmpeg склеивает их со звуком.
import { spawn } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FPS = Number(process.env.FPS || 24);
const RATE = 24000; // частота звука Gemini TTS
const TITLE = 1.8, OUTRO = 2.4, GAP = 0.3;

// Расписание ролика: заставка -> сцены (реплики по очереди, по длине озвучки) -> концовка.
// durations[i][j] — длина реплики j в сцене i (секунды).
export function buildTimeline(script, durations) {
  const tl = [{ type: 'title', start: 0, end: TITLE }];
  let t = TITLE;
  script.scenes.forEach((sc, index) => {
    const start = t;
    t += 0.35; // герои появляются
    const lines = sc.lines.map((ln, j) => {
      const dur = durations[index][j];
      const item = { ...ln, index: j, start: t, end: t + dur, subs: subtitles(ln.text, t, dur) };
      t += dur + GAP;
      return item;
    });
    t += 0.25;
    tl.push({ type: 'scene', index, start, end: t, lines });
  });
  tl.push({ type: 'outro', start: t, end: t + OUTRO });
  return tl;
}

// Делим текст на короткие кусочки по 3–5 слов и распределяем по времени озвучки.
function subtitles(text, start, dur) {
  const words = text.replace(/\s+/g, ' ').trim().split(' ');
  const chunks = [];
  let cur = [];
  for (const w of words) {
    cur.push(w);
    const len = cur.join(' ').length;
    if (cur.length >= 6 || len > 30 || /[.!?…]$/.test(w)) { chunks.push(cur.join(' ')); cur = []; }
  }
  if (cur.length) chunks.push(cur.join(' '));
  const total = chunks.reduce((a, c) => a + c.length + 4, 0);
  let t = start;
  return chunks.map((c) => {
    const d = dur * (c.length + 4) / total;
    const item = { text: c, start: t, end: t + d };
    t += d;
    return item;
  });
}

// Собираем общий звук: каждая реплика на своё место, между ними тишина.
// pcmList[i][j] — звук реплики j в сцене i.
export async function buildAudio(pcmList, timeline, outPath) {
  const total = timeline[timeline.length - 1].end;
  const samples = Math.ceil(total * RATE);
  const pcm = Buffer.alloc(samples * 2);
  for (const seg of timeline.filter((s) => s.type === 'scene')) {
    for (const ln of seg.lines) {
      const src = pcmList[seg.index][ln.index];
      const offset = Math.floor(ln.start * RATE) * 2;
      src.copy(pcm, offset, 0, Math.min(src.length, pcm.length - offset));
    }
  }
  const header = Buffer.alloc(44);
  header.write('RIFF', 0); header.writeUInt32LE(36 + pcm.length, 4); header.write('WAVE', 8);
  header.write('fmt ', 12); header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22);
  header.writeUInt32LE(RATE, 24); header.writeUInt32LE(RATE * 2, 28); header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34);
  header.write('data', 36); header.writeUInt32LE(pcm.length, 40);
  await writeFile(outPath, Buffer.concat([header, pcm]));
}

export const pcmSeconds = (buf) => buf.length / 2 / RATE;

export async function renderVideo({ script, timeline, audioPath, outPath, onProgress }) {
  const puppeteer = (await import('puppeteer')).default;
  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--allow-file-access-from-files', '--font-render-hinting=none'],
  });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1080, height: 1920, deviceScaleFactor: 1 });
    await page.goto(pathToFileURL(path.join(ROOT, 'render/scene.html')).href, { waitUntil: 'load' });
    await page.evaluate((d) => window.setup(d), { ...script, timeline });

    const total = timeline[timeline.length - 1].end;
    const frames = Math.ceil(total * FPS);

    const ff = spawn('ffmpeg', [
      '-y', '-loglevel', 'error',
      '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
      '-i', audioPath,
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '160k', '-ar', '44100',
      '-shortest', '-movflags', '+faststart', outPath,
    ], { stdio: ['pipe', 'inherit', 'inherit'] });
    const done = new Promise((res, rej) => ff.on('close', (c) => (c === 0 ? res() : rej(new Error(`ffmpeg код ${c}`)))));

    for (let i = 0; i < frames; i++) {
      await page.evaluate((t) => window.renderAt(t), i / FPS);
      const jpg = await page.screenshot({ type: 'jpeg', quality: 88, optimizeForSpeed: true });
      if (!ff.stdin.write(jpg)) await new Promise((r) => ff.stdin.once('drain', r));
      if (onProgress && i % (FPS * 5) === 0) onProgress(i, frames);
    }
    ff.stdin.end();
    await done;
    return { seconds: total, frames };
  } finally {
    await browser.close();
  }
}
