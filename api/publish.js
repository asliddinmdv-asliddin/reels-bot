// Шаг 6 схемы: таймер вызывает этот адрес в 08:00 и 20:00.
import { checkCronSecret } from '../lib/auth.js';
import { publishNext } from '../lib/publish.js';

export default async function handler(req, res) {
  if (!checkCronSecret(req, res)) return;
  try {
    const result = await publishNext();
    res.status(200).json(result);
  } catch (e) {
    res.status(500).json({ ok: false, error: e.message });
  }
}
