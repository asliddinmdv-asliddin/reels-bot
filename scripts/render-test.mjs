// Проверка монтажа без Gemini: тестовый сценарий и тихий звук.
// Запуск: node scripts/render-test.mjs  -> out/test.mp4
import { mkdir } from 'node:fs/promises';
import { normalizeScript } from './gemini.mjs';
import { buildTimeline, buildAudio, renderVideo } from './render.mjs';

const script = normalizeScript({
  title: 'Котик, Хрюша и упрямый мячик',
  caption: 'Смешная история! #мультики #длядетей',
  characters: [
    { id: 'a', name: 'Пух', kind: 'cat', color: '#F4A261', voice: 'Puck' },
    { id: 'b', name: 'Хрюша', kind: 'pig', color: '#FFAFCC', voice: 'Leda' },
    { id: 'c', name: 'Квак', kind: 'frog', color: '#80ED99', voice: 'Fenrir' },
  ],
  scenes: [
    { background: 'meadow', on_screen: ['a', 'b'], prop: 'ball', actions: { b: 'idle' }, emotions: { b: 'happy' },
      lines: [
        { speaker: 'a', text: 'Хрюша, смотри! Я нашёл волшебный мячик!', action: 'jump', emotion: 'surprised' },
        { speaker: 'b', text: 'Ого! А что он умеет?', action: 'talk', emotion: 'surprised' },
      ] },
    { background: 'pond', on_screen: ['a', 'b', 'c'], prop: 'none', actions: { a: 'shake', b: 'idle', c: 'idle' }, emotions: { a: 'sad' },
      lines: [
        { speaker: 'c', text: 'Ква-ква! Он умеет прыгать в мой пруд!', action: 'laugh', emotion: 'happy' },
        { speaker: 'a', text: 'Ой-ой, мой мячик!', action: 'fall', emotion: 'surprised' },
      ] },
    { background: 'bedroom', on_screen: ['a', 'b'], prop: 'star', actions: { b: 'sleep' }, emotions: { b: 'sleepy' },
      lines: [
        { speaker: 'narrator', text: 'А вечером все уснули, обнимая мячик.' },
      ] },
  ],
});

const durations = script.scenes.map((sc) => sc.lines.map(() => Number(process.env.LINE_SEC || 2.2)));
const pcm = durations.map((sc) => sc.map((d) => Buffer.alloc(Math.floor(d * 24000) * 2)));
await mkdir('out', { recursive: true });
const timeline = buildTimeline(script, durations);
await buildAudio(pcm, timeline, 'out/test.wav');
const r = await renderVideo({ script, timeline, audioPath: 'out/test.wav', outPath: 'out/test.mp4', onProgress: (i, n) => console.log(i, '/', n) });
console.log('OK', r);
