// Шаг 3 (сценарий) и озвучка через Gemini API. Ключ: GEMINI_API_KEY.

const API = 'https://generativelanguage.googleapis.com/v1beta/models';
const TEXT_MODEL = process.env.GEMINI_TEXT_MODEL || 'gemini-2.5-flash';
const TTS_MODEL = process.env.GEMINI_TTS_MODEL || 'gemini-2.5-flash-preview-tts';

export const KINDS = ['cat', 'dog', 'bunny', 'bear', 'fox', 'frog', 'pig', 'chick', 'mouse', 'owl'];
export const BACKGROUNDS = ['meadow', 'forest', 'beach', 'kitchen', 'bedroom', 'snow', 'park', 'space', 'pond', 'city'];
export const ACTIONS = ['idle', 'talk', 'jump', 'dance', 'spin', 'shake', 'run', 'fall', 'sleep', 'laugh'];
export const EMOTIONS = ['happy', 'sad', 'surprised', 'angry', 'sleepy'];
export const PROPS = ['none', 'ball', 'cake', 'apple', 'balloon', 'umbrella', 'gift', 'star', 'bucket'];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function gemini(model, body, attempt = 1) {
  const res = await fetch(`${API}/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
    body: JSON.stringify(body),
  });
  if ((res.status === 429 || res.status >= 500) && attempt < 6) {
    // Лимит запросов: ждём и пробуем ещё раз.
    await sleep(15000 * attempt);
    return gemini(model, body, attempt + 1);
  }
  const json = await res.json();
  if (!res.ok) throw new Error(`Gemini ${model}: ${json.error?.message || res.status}`);
  return json;
}

export async function writeScript({ niche, style, insights, recentTopics, redoComment, previous }) {
  const prompt = `
Ты — сценарист коротких смешных мультиков для детей 3–7 лет (вертикальные ролики Reels/Shorts, 30–45 секунд).
Тематика канала: ${niche}
Стиль: ${style}
Язык: русский. Простые слова, короткие фразы, добрый юмор, смешная развязка в конце. Никакого страха, насилия, обидных шуток.
Герои только свои, придуманные (никаких известных персонажей из чужих мультиков и брендов).

${insights ? `Что мы узнали из статистики прошлых роликов (учитывай!):\n${insights}\n` : ''}
${recentTopics?.length ? `Недавние темы (не повторяйся):\n- ${recentTopics.join('\n- ')}\n` : ''}
${previous ? `Это ПЕРЕДЕЛКА прошлого сценария:\n${JSON.stringify(previous)}\n` : ''}
${redoComment ? `Пожелание автора к переделке: «${redoComment}»\n` : ''}

Верни ТОЛЬКО JSON такого вида:
{
  "title": "короткое смешное название, до 50 символов",
  "caption": "подпись для поста: 1–2 предложения для родителей + 5–8 хэштегов (#мультики #длядетей ...)",
  "characters": [
    {"id": "a", "name": "имя героя", "kind": один из ${JSON.stringify(KINDS)}, "color": "яркий цвет в формате #RRGGBB"}
  ],
  "scenes": [
    {
      "background": один из ${JSON.stringify(BACKGROUNDS)},
      "narration": "текст рассказчика для этой сцены, можно с репликами героев в кавычках, 10–25 слов",
      "on_screen": ["a"],
      "speaker": "id героя, который говорит в этой сцене, или null",
      "actions": {"a": один из ${JSON.stringify(ACTIONS)}},
      "emotions": {"a": один из ${JSON.stringify(EMOTIONS)}},
      "prop": один из ${JSON.stringify(PROPS)}
    }
  ]
}
Правила: 1–3 героя, 5–7 сцен, в каждой сцене на экране 1–3 героя. Последняя сцена — смешная развязка.
Действия и эмоции должны совпадать с тем, что происходит в тексте.`;

  const json = await gemini(TEXT_MODEL, {
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: { responseMimeType: 'application/json', temperature: 1.0 },
  });
  const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
  return normalizeScript(JSON.parse(text));
}

// Чиним ответ модели, если она где-то отступила от правил.
export function normalizeScript(s) {
  const pick = (v, list, d) => (list.includes(v) ? v : d);
  const characters = (s.characters || []).slice(0, 3).map((c, i) => ({
    id: String(c.id || 'abc'[i]),
    name: String(c.name || 'Герой').slice(0, 30),
    kind: pick(c.kind, KINDS, KINDS[i % KINDS.length]),
    color: /^#[0-9a-f]{6}$/i.test(c.color || '') ? c.color : ['#F4A261', '#8ECAE6', '#B5E48C'][i],
  }));
  if (!characters.length) throw new Error('В сценарии нет героев');
  const ids = characters.map((c) => c.id);

  const scenes = (s.scenes || []).slice(0, 8).map((sc) => {
    const on = (sc.on_screen || []).filter((id) => ids.includes(id)).slice(0, 3);
    const on_screen = on.length ? on : [ids[0]];
    const actions = {};
    const emotions = {};
    for (const id of on_screen) {
      actions[id] = pick(sc.actions?.[id], ACTIONS, 'idle');
      emotions[id] = pick(sc.emotions?.[id], EMOTIONS, 'happy');
    }
    return {
      background: pick(sc.background, BACKGROUNDS, 'meadow'),
      narration: String(sc.narration || '').trim(),
      on_screen,
      speaker: on_screen.includes(sc.speaker) ? sc.speaker : null,
      actions,
      emotions,
      prop: pick(sc.prop, PROPS, 'none'),
    };
  }).filter((sc) => sc.narration);
  if (scenes.length < 2) throw new Error('В сценарии слишком мало сцен');

  return {
    title: String(s.title || 'Мультик').slice(0, 60),
    caption: String(s.caption || s.title || ''),
    characters,
    scenes,
  };
}

// Озвучка одной фразы. Возвращает «сырой» звук PCM 16 бит, 24000 Гц, моно.
export async function speak(text, voice = process.env.GEMINI_TTS_VOICE || 'Puck') {
  const json = await gemini(TTS_MODEL, {
    contents: [{
      role: 'user',
      parts: [{ text: `Прочитай весело и выразительно, как добрый рассказчик детского мультика, меняя голос для реплик героев:\n${text}` }],
    }],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
    },
  });
  const data = json.candidates?.[0]?.content?.parts?.find((p) => p.inlineData)?.inlineData?.data;
  if (!data) throw new Error('Gemini не вернул звук');
  return Buffer.from(data, 'base64');
}
