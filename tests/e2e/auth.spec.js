import { expect, test } from '@playwright/test';
import dotenv from 'dotenv';
import { resolve } from 'node:path';

dotenv.config({ path: resolve(process.cwd(), 'server/.env'), override: true });

const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '';
const anonKey = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || '';
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const localFlag = process.env.VITE_USE_SUPABASE_LOCAL === 'true'
  && process.env.SUPABASE_LOCAL === 'true';
const isLocalUrl = (() => {
  try {
    return ['localhost', '127.0.0.1'].includes(new URL(supabaseUrl).hostname);
  } catch {
    return false;
  }
})();
const useLocalSupabase = localFlag && isLocalUrl && anonKey.length >= 20 && serviceRoleKey.length >= 30;

function uniqueEmail() {
  return `skillbridge-${Date.now()}-${Math.random().toString(36).slice(2)}@example.test`;
}

async function openAuth(page) {
  await page.goto('/');
  await expect(page.locator('#auth-action-btn')).toBeEnabled();
  await page.locator('#auth-action-btn').click();
  await expect(page.locator('#auth-email')).toBeVisible();
}

async function fillCredentials(page, email, password) {
  await page.locator('#auth-email').fill(email);
  await page.locator('#auth-password').fill(password);
}

async function getSignedInUserId(page) {
  return page.evaluate(() => {
    const key = Object.keys(localStorage).find(item => item.endsWith('-auth-token'));
    if (!key) return null;
    return JSON.parse(localStorage.getItem(key) || '{}').user?.id || null;
  });
}

async function findLocalUserId(request, email) {
  if (!serviceRoleKey) return null;
  const response = await request.get(`${supabaseUrl.replace(/\/$/, '')}/auth/v1/admin/users?page=1&per_page=1000`, {
    headers: {
      apikey: serviceRoleKey,
      Authorization: `Bearer ${serviceRoleKey}`
    }
  });
  expect(response.ok()).toBeTruthy();
  const { users = [] } = await response.json();
  return users.find(user => user.email === email)?.id || null;
}

async function deleteLocalUser(request, userId) {
  if (!userId || !serviceRoleKey) return;
  const response = await request.delete(
    `${supabaseUrl.replace(/\/$/, '')}/auth/v1/admin/users/${encodeURIComponent(userId)}`,
    {
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`
      }
    }
  );
  expect(response.ok() || response.status() === 404).toBeTruthy();
}

test('sign-up validates name, email, password length, and confirmation before network access', async ({ page }) => {
  await page.goto('/');
  const errors = await page.evaluate(async () => {
    const { registerWithEmail } = await import('/client/src/services/auth.js');
    const cases = [
      ['', 'student@example.test', 'StrongPass123!', 'StrongPass123!'],
      ['Student', 'invalid-email', 'StrongPass123!', 'StrongPass123!'],
      ['Student', 'student@example.test', 'short', 'short'],
      ['Student', 'student@example.test', 'StrongPass123!', 'DifferentPass123!']
    ];
    const results = [];
    for (const values of cases) {
      try {
        await registerWithEmail(...values);
        results.push('unexpected-success');
      } catch (error) {
        results.push(error.code);
      }
    }
    return results;
  });
  expect(errors).toEqual([
    'auth/invalid-name',
    'auth/invalid-email',
    'auth/weak-password',
    'auth/password-confirmation-mismatch'
  ]);
});

test('Supabase authentication errors have friendly provider and network messages', async ({ page }) => {
  await page.goto('/');
  const messages = await page.evaluate(async () => {
    const { getAuthErrorMessage } = await import('/client/src/services/auth.js');
    return [
      getAuthErrorMessage({ code: 'invalid_credentials' }),
      getAuthErrorMessage({ code: 'email_exists' }),
      getAuthErrorMessage({ code: 'provider_disabled' }),
      getAuthErrorMessage({ code: 'redirect_to_url_not_allowed' }),
      getAuthErrorMessage({ code: 'AuthRetryableFetchError', message: 'fetch failed' })
    ];
  });
  expect(messages).toEqual([
    'That email or password is incorrect.',
    'An account already exists for this email. Sign in instead.',
    'This sign-in method is disabled in the Supabase project settings.',
    'This sign-in redirect is not allowed. Add this site URL in Supabase Auth settings.',
    'A network error interrupted sign-in. Check your connection and try again.'
  ]);
});

test('local Supabase supports sign-up, wrong password, duplicate email, reset, login, and logout', async ({ page, request }) => {
  test.skip(!useLocalSupabase, 'Configure the local Supabase stack and server-only service role key to run auth integration tests.');
  const email = uniqueEmail();
  const firstPassword = 'StrongPass123!';
  const nextPassword = 'NewStrongPass456!';
  let userId = null;

  try {
    await openAuth(page);
    await page.locator('#auth-mode-toggle').click();
    await page.locator('#auth-name').fill('Local Student');
    await fillCredentials(page, email, firstPassword);
    await page.locator('#auth-password-confirm').fill(firstPassword);
    await page.locator('#auth-submit').click();
    await expect(page.locator('#auth-action-btn')).toHaveText('Sign out');
    userId = await getSignedInUserId(page);

    await page.locator('#auth-action-btn').click();
    await openAuth(page);
    await fillCredentials(page, email, 'WrongPass123!');
    await page.locator('#auth-submit').click();
    await expect(page.locator('#auth-error')).toContainText('email or password is incorrect');

    await fillCredentials(page, email, firstPassword);
    await page.locator('#auth-submit').click();
    await expect(page.locator('#auth-action-btn')).toHaveText('Sign out');
    userId ||= await getSignedInUserId(page);

    await page.locator('#auth-action-btn').click();
    await openAuth(page);
    await page.locator('#auth-mode-toggle').click();
    await page.locator('#auth-name').fill('Local Student');
    await fillCredentials(page, email, firstPassword);
    await page.locator('#auth-password-confirm').fill(firstPassword);
    await page.locator('#auth-submit').click();
    await expect(page.locator('#auth-error')).toContainText('already exists');
    await page.locator('#auth-mode-toggle').click();
    await page.locator('#auth-email').fill(email);
    await page.locator('#auth-forgot-password').click();
    await expect(page.locator('#auth-error')).toContainText('If an account exists for that email');

    const recoveryResponse = await request.post(`${supabaseUrl.replace(/\/$/, '')}/auth/v1/admin/generate_link`, {
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`
      },
      data: {
        type: 'recovery',
        email,
        options: { redirectTo: `${new URL(page.url()).origin}/reset-password` }
      }
    });
    expect(recoveryResponse.ok()).toBeTruthy();
    const recoveryLink = await recoveryResponse.json();
    await page.goto(recoveryLink.properties?.action_link || recoveryLink.action_link);
    await expect(page.locator('#auth-update-password-form')).toBeVisible();
    await page.locator('#auth-new-password').fill(nextPassword);
    await page.locator('#auth-new-password-confirm').fill(nextPassword);
    await page.locator('#auth-update-password-submit').click();

    await page.locator('#auth-action-btn').click();
    await openAuth(page);
    await fillCredentials(page, email, nextPassword);
    await page.locator('#auth-submit').click();
    await expect(page.locator('#auth-action-btn')).toHaveText('Sign out');
    await page.locator('#auth-action-btn').click();
    await expect(page.locator('#auth-action-btn')).toHaveText('Sign in');
  } finally {
    userId ||= await findLocalUserId(request, email);
    await deleteLocalUser(request, userId);
  }
});

test('Google OAuth starts at the configured Supabase authorize endpoint', async ({ page }) => {
  test.skip(!useLocalSupabase, 'Configure the local Supabase stack to run the OAuth redirect test.');
  await openAuth(page);
  const authorizeRequest = page.waitForRequest(request => {
    const url = new URL(request.url());
    return url.origin === new URL(supabaseUrl).origin
      && url.pathname === '/auth/v1/authorize'
      && url.searchParams.get('provider') === 'google';
  });
  await page.locator('#auth-google').click();
  const request = await authorizeRequest;
  expect(new URL(request.url()).searchParams.get('provider')).toBe('google');
});
