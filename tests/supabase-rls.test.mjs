import test from 'node:test';
import assert from 'node:assert/strict';
import dotenv from 'dotenv';
import { resolve } from 'node:path';
import { createClient } from '@supabase/supabase-js';

dotenv.config({ path: resolve(process.cwd(), '.env') });
dotenv.config({ path: resolve(process.cwd(), 'server/.env'), override: true });

const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
const anonKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || '';
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const localEnabled = process.env.SUPABASE_LOCAL === 'true'
  && process.env.VITE_USE_SUPABASE_LOCAL === 'true';
const localHost = (() => {
  try {
    return ['localhost', '127.0.0.1'].includes(new URL(supabaseUrl).hostname);
  } catch {
    return false;
  }
})();
const ready = localEnabled && localHost && anonKey.length >= 20 && serviceRoleKey.length >= 30;

test('Supabase RLS isolates users and rejects anonymous catalog writes', { skip: !ready }, async () => {
  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  });
  const anonymous = createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  });
  const credentials = [0, 1].map(index => ({
    email: `skillbridge-rls-${Date.now()}-${index}@example.test`,
    password: `RlsTest-${Date.now()}-${index}!`
  }));
  const userIds = [];

  try {
    for (const credential of credentials) {
      const { data, error } = await admin.auth.admin.createUser({
        ...credential,
        email_confirm: true
      });
      assert.ifError(error);
      userIds.push(data.user.id);
    }

    const userClient = createClient(supabaseUrl, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false }
    });
    const { error: signInError } = await userClient.auth.signInWithPassword(credentials[0]);
    assert.ifError(signInError);

    const { data: ownProfile, error: ownError } = await userClient.from('profiles')
      .select('id').eq('id', userIds[0]);
    assert.ifError(ownError);
    assert.deepEqual(ownProfile.map(row => row.id), [userIds[0]]);

    const { data: otherProfile, error: otherError } = await userClient.from('profiles')
      .select('id').eq('id', userIds[1]);
    assert.ifError(otherError);
    assert.deepEqual(otherProfile, []);

    const { data: visibleCatalog, error: readError } = await anonymous.from('companies')
      .select('id').limit(1);
    assert.ifError(readError);
    assert.ok(Array.isArray(visibleCatalog));

    const { error: writeError } = await anonymous.from('companies').insert({
      id: `rls-test-${Date.now()}`,
      name: 'RLS test record',
      data: {}
    });
    assert.ok(writeError, 'anonymous catalog write must be rejected');
  } finally {
    for (const userId of userIds) {
      const { error } = await admin.auth.admin.deleteUser(userId);
      if (error) throw error;
    }
  }
});
