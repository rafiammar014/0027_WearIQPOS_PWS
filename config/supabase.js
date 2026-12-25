const { createClient } = require('@supabase/supabase-js');

let cachedClient = null;
let cachedKey = '';

const getStorageBucket = () =>
  (process.env.SUPABASE_STORAGE_BUCKET || process.env.SUPABASE_BUCKET || 'product-images').trim();

const getSupabaseClient = () => {
  const url = (process.env.SUPABASE_URL || '').trim();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  if (!url || !serviceRoleKey) {
    return null;
  }

  const cacheSignature = `${url}|${serviceRoleKey}`;
  if (cachedClient && cachedKey === cacheSignature) {
    return cachedClient;
  }

  cachedClient = createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
  cachedKey = cacheSignature;
  return cachedClient;
};

const extractStoragePath = (publicUrl, bucket = getStorageBucket()) => {
  if (typeof publicUrl !== 'string' || !publicUrl.trim()) {
    return null;
  }
  const marker = `/storage/v1/object/public/${bucket}/`;
  const idx = publicUrl.indexOf(marker);
  if (idx === -1) {
    return null;
  }
  const rawPath = publicUrl.slice(idx + marker.length).split('?')[0].trim();
  if (!rawPath) {
    return null;
  }
  try {
    return decodeURIComponent(rawPath);
  } catch (_) {
    return rawPath;
  }
};

module.exports = {
  getSupabaseClient,
  getStorageBucket,
  extractStoragePath,
};
