// Проверка монтажа без Gemini: тестовый сценарий и тихий звук.
// Запуск: node scripts/render-test.mjs  -> out/test.mp4
import { mkdir } from 'node:fs/promises';
import { normalizeScript } from './gemini.mjs';
import { buildTimeline, buildAudio, renderVideo } from './render.mjs';

const script = normalizeScript({
  title: 'Котик и упрямый мячик',
  caption: 'Смешная история про котика Пуха! #мультики #длядетей',
  characters: [
    { id: 'a', name: 'Пух', kind: 'cat', color: '#F4A261' },
    { id: 'b', name: 'Хрюша', kind: 'pig', color: '#FFAFCC' },
    { id: 'c', name: 'Квак', kind: 'frog', color: '#80ED99' },
  ],
  scenes: [
    { background: 'meadow', narration: 'Жил-был котик Пух. Однажды он нашёл на лугу красный мячик!', on_screen: ['a'], speaker: 'a', actions: { a: 'talk' }, emotions: { a: 'surprised' }, prop: 'ball' },
    { background: 'park', narration: '«Давай играть!» — крикнул Пух поросёнку Хрюше.', on_screen: ['a', 'b'], speaker: 'a', actions: { a: 'jump', b: 'dance' }, emotions: { a: 'happy', b: 'happy' }, prop: 'balloon' },
    { background: 'pond', narration: 'Но мячик прыгнул прямо в пруд! Бульк!', on_screen: ['a', 'b', 'c'], actions: { a: 'fall', b: 'shake', c: 'laugh' }, emotions: { a: 'surprised', b: 'sad', c: 'happy' }, prop: 'none' },
    { background: 'kitchen', narration: 'Лягушонок Квак принёс мячик обратно и сказал: «Ква-ква, держите!»', on_screen: ['c', 'a'], speaker: 'c', actions: { c: 'talk', a: 'run' }, emotions: { c: 'happy', a: 'happy' }, prop: 'cake' },
    { background: 'bedroom', narration: 'А вечером все уснули, обнимая мячик.', on_screen: ['a', 'b'], actions: { a: 'sleep', b: 'sleep' }, emotions: { a: 'sleepy', b: 'sleepy' }, prop: 'star' },
  ],
});

const durations = script.scenes.map(() => Number(process.env.SCENE_SEC || 3));
const pcm = durations.map((d) => Buffer.alloc(Math.floor(d * 24000) * 2));
await mkdir('out', { recursive: true });
const timeline = buildTimeline(script, durations);
await buildAudio(pcm, timeline, 'out/test.wav');
const r = await renderVideo({ script, timeline, audioPath: 'out/test.wav', outPath: 'out/test.mp4', onProgress: (i, n) => console.log(i, '/', n) });
console.log('OK', r);
