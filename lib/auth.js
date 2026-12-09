// Защита адресов, которые вызывает таймер Supabase: без секрета никто чужой их не дёрнет.
export function checkCronSecret(req, res) {
  const secret = process.env.CRON_SECRET;
  const got = req.headers['x-cron-secret'];
  if (!secret || got !== secret) {
    res.status(401).json({ ok: false, error: 'unauthorized' });
    return false;
  }
  return true;
}
