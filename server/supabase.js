import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const serverDirectory = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(serverDirectory, '..');
dotenv.config({ path: resolve(projectRoot, '.env') });
dotenv.config({ path: resolve(serverDirectory, '.env'), override: true });

const localSupabaseEnabled = process.env.SUPABASE_LOCAL === 'true';
const supabaseUrl = process.env.SUPABASE_URL?.trim() || '';
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';
let missingConfigurationLogged = false;

function validUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:'
      || (localSupabaseEnabled
        && url.protocol === 'http:'
        && ['localhost', '127.0.0.1'].includes(url.hostname));
  } catch {
    return false;
  }
}

function validServiceRoleKey(value) {
  return value.length >= 30 && !/^(?:change|your|placeholder|\$\{)/i.test(value);
}

const missingSettings = [
  ...(!validUrl(supabaseUrl) ? ['SUPABASE_URL'] : []),
  ...(!validServiceRoleKey(serviceRoleKey) ? ['SUPABASE_SERVICE_ROLE_KEY'] : [])
];

export const supabaseServerConfigured = missingSettings.length === 0;

if (!supabaseServerConfigured && !missingConfigurationLogged) {
  console.warn(`[server] Supabase-backed features are disabled until ${missingSettings.join(' and ')} are configured in server/.env.`);
  missingConfigurationLogged = true;
}

const supabase = supabaseServerConfigured
  ? createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        detectSessionInUrl: false,
        persistSession: false
      }
    })
  : null;

export function getSupabaseServerClient() {
  if (!supabase) {
    throw new Error(`Supabase server is not configured. Set ${missingSettings.join(' and ')} in server/.env.`);
  }
  return supabase;
}
