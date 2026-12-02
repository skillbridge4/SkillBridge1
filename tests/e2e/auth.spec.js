import { expect, test } from '@playwright/test';

const useAuthEmulator = process.env.VITE_USE_AUTH_EMULATOR === 'true';
const emulatorHost = (
  process.env.VITE_FIREBASE_AUTH_EMULATOR_HOST
  || process.env.FIREBASE_AUTH_EMULATOR_HOST
  || 'http://127.0.0.1:9099'
).replace(/\/$/, '');
const emulatorOrigin = emulatorHost.startsWith('http') ? emulatorHost : `http://${emulatorHost}`;
const projectId = (process.env.VITE_FIREBASE_PROJECT_ID || 'demo-skillbridge').trim();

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

test('Firebase authentication errors have friendly provider and network messages', async ({ page }) => {
  await page.goto('/');
  const messages = await page.evaluate(async () => {
    const { getAuthErrorMessage } = await import('/client/src/services/auth.js');
    return [
      getAuthErrorMessage({ code: 'auth/invalid-credential' }),
      getAuthErrorMessage({ code: 'auth/email-already-in-use' }),
      getAuthErrorMessage({ code: 'auth/operation-not-allowed' }),
      getAuthErrorMessage({ code: 'auth/unauthorized-domain' }),
      getAuthErrorMessage({ code: 'auth/network-request-failed' })
    ];
  });
  expect(messages).toEqual([
    'That email or password is incorrect.',
    'An account already exists for this email. Sign in instead.',
    'This sign-in method is disabled. Enable Google or Email/Password in Firebase Console under Authentication > Sign-in method.',
    'This domain is not authorized. Add localhost or this domain in Firebase Console under Authentication > Settings > Authorized domains.',
    'A network error interrupted sign-in. Check your connection and try again.'
  ]);
});

test('Firebase Auth emulator supports sign-up, wrong password, duplicate email, reset, login, and logout', async ({ page, request }) => {
  test.skip(!useAuthEmulator, 'Set VITE_USE_AUTH_EMULATOR=true and start the Firebase Auth emulator to run auth integration tests.');
  const email = uniqueEmail();
  const firstPassword = 'StrongPass123!';

  try {
    await openAuth(page);
    await page.locator('#auth-mode-toggle').click();
    await page.locator('#auth-name').fill('Emulator Student');
    await fillCredentials(page, email, firstPassword);
    await page.locator('#auth-password-confirm').fill(firstPassword);
    await page.locator('#auth-submit').click();
    await expect(page.locator('#auth-action-btn')).toHaveText('Sign out');

    await page.locator('#auth-action-btn').click();
    await openAuth(page);
    await fillCredentials(page, email, 'WrongPass123!');
    await page.locator('#auth-submit').click();
    await expect(page.locator('#auth-error')).toContainText('email or password is incorrect');

    await fillCredentials(page, email, firstPassword);
    await page.locator('#auth-submit').click();
    await expect(page.locator('#auth-action-btn')).toHaveText('Sign out');

    await page.locator('#auth-action-btn').click();
    await openAuth(page);
    await page.locator('#auth-mode-toggle').click();
    await page.locator('#auth-name').fill('Emulator Student');
    await fillCredentials(page, email, firstPassword);
    await page.locator('#auth-password-confirm').fill(firstPassword);
    await page.locator('#auth-submit').click();
    await expect(page.locator('#auth-error')).toContainText('already exists');

    await page.locator('#auth-mode-toggle').click();
    await page.locator('#auth-email').fill(email);
    await page.locator('#auth-forgot-password').click();
    await expect(page.locator('#auth-error')).toContainText('If an account exists for that email');
  } finally {
    await request.delete(
      `${emulatorOrigin}/emulator/v1/projects/${encodeURIComponent(projectId)}/accounts`
    ).catch(() => {});
  }
});
