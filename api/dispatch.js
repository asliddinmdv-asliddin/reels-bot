// Шаг 2 схемы: таймер Supabase вызывает этот адрес, а он запускает GitHub Actions.
import { checkCronSecret } from '../lib/auth.js';
import { db } from '../lib/supabase.js';
import { startRender } from '../lib/github.js';

const MAX_WAITING = Number(process.env.MAX_WAITING || 4);

export default async function handler(req, res) {
  if (!checkCronSecret(req, res)) return;

  // Если ты не успеваешь проверять ролики, не тратим лимиты на новые.
  const { count } = await db()
    .from('videos')
    .select('id', { count: 'exact', head: true })
    .in('status', ['pending', 'generating']);

  if ((count ?? 0) >= MAX_WAITING) {
    return res.status(200).json({ ok: true, skipped: `уже ждут проверки: ${count}` });
  }

  try {
    await startRender();
    res.status(200).json({ ok: true, started: true });
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
}
