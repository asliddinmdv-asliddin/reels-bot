import { createClient } from '@supabase/supabase-js';

let client;

export function db() {
  if (!client) {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error('Нет SUPABASE_URL или SUPABASE_SERVICE_ROLE_KEY');
    client = createClient(url, key, { auth: { persistSession: false } });
  }
  return client;
}

export async function getSetting(key, fallback = null) {
  const { data } = await db().from('settings').select('value').eq('key', key).maybeSingle();
  return data?.value ?? fallback;
}

export async function setSetting(key, value) {
  const { error } = await db().from('settings').upsert({ key, value });
  if (error) throw error;
}

export async function getVideo(id) {
  const { data, error } = await db().from('videos').select('*').eq('id', id).single();
  if (error) throw error;
  return data;
}

export async function updateVideo(id, patch) {
  const { error } = await db().from('videos').update(patch).eq('id', id);
  if (error) throw error;
}
