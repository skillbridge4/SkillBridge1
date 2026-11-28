const env = import.meta.env || {};
const localSupabaseEnabled = env.VITE_USE_SUPABASE_LOCAL === 'true';
const configNames = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY or VITE_SUPABASE_PUBLISHABLE_KEY'];
const anonKey = env.VITE_SUPABASE_ANON_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY;
const placeholder = /^(?:change[-_ ]?me|your(?:[-_ ].*)?|placeholder|replace(?:[-_ ].*)?|\$\{.*\})$/i;
let missingConfigLogged = false;

function isRealUrl(value) {
  if (typeof value !== 'string' || placeholder.test(value.trim())) return false;
  try {
    const url = new URL(value);
    const allowedProtocol = url.protocol === 'https:'
      || (localSupabaseEnabled && url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname));
    return allowedProtocol && !/(example|your-project|project-ref)/i.test(url.hostname);
  } catch {
    return false;
  }
}

function isRealKey(value) {
  return typeof value === 'string'
    && value.trim().length >= 20
    && !placeholder.test(value.trim())
    && !/^(?:anon-key|supabase-key|your-key)$/i.test(value.trim());
}

export function getMissingSupabaseConfig() {
  return [
    ...(isRealUrl(env.VITE_SUPABASE_URL) ? [] : [configNames[0]]),
    ...(isRealKey(anonKey) ? [] : [configNames[1]])
  ];
}

export function getSupabaseAvailability() {
  const missing = getMissingSupabaseConfig();
  const configured = missing.length === 0;
  if (!configured && !missingConfigLogged) {
    console.info(`[Auth] Supabase account sync is unavailable. Missing environment variables: ${missing.join(', ')}.`);
    missingConfigLogged = true;
  }
  return { configured, missing };
}

export function isSupabaseConfigured() {
  return getSupabaseAvailability().configured;
}

const supabaseSdk = isSupabaseConfigured() ? await import('@supabase/supabase-js') : null;

export const supabase = supabaseSdk
  ? supabaseSdk.createClient(env.VITE_SUPABASE_URL.trim(), anonKey.trim(), {
      auth: {
        autoRefreshToken: true,
        detectSessionInUrl: true,
        persistSession: true,
        flowType: 'pkce'
      }
    })
  : null;

export function requireSupabase() {
  if (!supabase) {
    const missing = getMissingSupabaseConfig();
    throw new Error(`Supabase is not configured. Set ${missing.join(' and ')}.`);
  }
  return supabase;
}

export async function getSupabaseAccessToken() {
  const client = requireSupabase();
  const { data, error } = await client.auth.getSession();
  if (error) throw error;
  return data.session?.access_token || null;
}
