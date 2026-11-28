import { getMissingSupabaseConfig, requireSupabase, supabase } from '../lib/supabase.js';
import { getUserById, mergeUserData, saveUserProfile } from './users.js';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const AUTH_ERROR_MESSAGES = {
  invalid_credentials: 'That email or password is incorrect.',
  invalid_login_credentials: 'That email or password is incorrect.',
  email_not_confirmed: 'Confirm your email address before signing in.',
  user_already_exists: 'An account already exists for this email. Sign in instead.',
  email_exists: 'An account already exists for this email. Sign in instead.',
  weak_password: 'Choose a password with at least 8 characters.',
  over_email_send_rate_limit: 'Too many email requests. Wait a little while, then try again.',
  over_request_rate_limit: 'Too many attempts. Wait a little while, then try again.',
  email_address_invalid: 'Enter a valid email address.',
  validation_failed: 'Check the email and password details and try again.',
  request_timeout: 'A network error interrupted sign-in. Check your connection and try again.',
  fetch_error: 'A network error interrupted sign-in. Check your connection and try again.',
  provider_disabled: 'This sign-in method is disabled in the Supabase project settings.',
  unsupported_provider: 'This sign-in method is disabled in the Supabase project settings.',
  email_provider_disabled: 'Email sign-in is disabled in the Supabase project settings.',
  redirect_to_url_not_allowed: 'This sign-in redirect is not allowed. Add this site URL in Supabase Auth settings.',
  invalid_name: 'Enter a name of 1 to 120 characters.',
  invalid_email: 'Enter a valid email address.',
  password_confirmation_mismatch: 'Passwords do not match.',
  password_too_short: 'Choose a password with at least 8 characters.'
};

function requireAuth() {
  return requireSupabase().auth;
}

function getErrorCode(error) {
  return typeof error?.code === 'string'
    ? error.code
    : typeof error?.name === 'string' ? error.name : 'auth/unknown';
}

function createAuthValidationError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function toApplicationUser(user) {
  if (!user) return null;
  const metadata = user.user_metadata || {};
  return {
    ...user,
    uid: user.id,
    displayName: metadata.full_name || metadata.name || metadata.display_name || '',
    photoURL: metadata.avatar_url || metadata.picture || null
  };
}

export function getAuthErrorMessage(error) {
  const code = getErrorCode(error);
  const normalizedCode = code.replace(/^auth\//, '').toLowerCase();
  const message = AUTH_ERROR_MESSAGES[normalizedCode];
  if (message) return message;
  if (normalizedCode.includes('redirect') && normalizedCode.includes('url')) {
    return AUTH_ERROR_MESSAGES.redirect_to_url_not_allowed;
  }
  if (/network|fetch|timeout/i.test(`${code} ${error?.message || ''}`)) {
    return AUTH_ERROR_MESSAGES.fetch_error;
  }
  return `Authentication failed: ${error?.message || 'Please try again.'}`;
}

export function logAuthError(error) {
  console.error('[Auth] Supabase operation failed:', getErrorCode(error), error);
}

export function subscribeToAuth(callback, onError) {
  const { data: { subscription } } = requireAuth().onAuthStateChange((event, session) => {
    try {
      callback(toApplicationUser(session?.user || null), event);
    } catch (error) {
      if (onError) onError(error);
      else logAuthError(error);
    }
  });
  return () => subscription.unsubscribe();
}

export async function getGoogleRedirectResult() {
  const { data, error } = await requireAuth().getSession();
  if (error) throw error;
  return data.session ? { user: toApplicationUser(data.session.user) } : null;
}

export function consumeGoogleRedirectReturnTo() {
  try {
    const returnTo = sessionStorage.getItem('skillbridge-auth-return-to');
    sessionStorage.removeItem('skillbridge-auth-return-to');
    return returnTo && returnTo.startsWith('/') && !returnTo.startsWith('//')
      ? returnTo
      : null;
  } catch (error) {
    console.warn('[Auth] Could not restore the post-redirect page.', error);
    return null;
  }
}

export function consumeAuthRedirectError() {
  const url = new URL(window.location.href);
  const hashParams = new URLSearchParams(url.hash.replace(/^#/, ''));
  const code = url.searchParams.get('error_code') || url.searchParams.get('error');
  const description = url.searchParams.get('error_description')
    || hashParams.get('error_description')
    || hashParams.get('error');
  if (!code && !description) return null;

  const error = new Error(description ? description.replace(/\+/g, ' ') : 'Authentication redirect failed.');
  error.code = code || 'auth/redirect-failed';
  const recoveryRoute = url.hash.includes('reset-password') ? '#reset-password' : '';
  window.history.replaceState({}, document.title, `${url.pathname}${recoveryRoute}`);
  return error;
}

export async function signInWithGoogle(onRedirect) {
  requireAuth();
  try {
    const returnTo = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (returnTo.startsWith('/') && !returnTo.startsWith('//')) {
      sessionStorage.setItem('skillbridge-auth-return-to', returnTo);
    }
  } catch (error) {
    console.warn('[Auth] Could not store the post-redirect page.', error);
  }

  onRedirect?.('Redirecting to Google sign-in…');
  const callbackUrl = new URL('/auth/callback', window.location.origin);
  callbackUrl.searchParams.set('return_to', `${window.location.pathname}${window.location.search}${window.location.hash}`);
  const { error } = await requireAuth().signInWithOAuth({
    provider: 'google',
    options: { redirectTo: callbackUrl.href }
  });
  if (error) throw error;
  return { redirecting: true };
}

export async function signInWithEmail(email, password) {
  const normalizedEmail = typeof email === 'string' ? email.trim() : '';
  if (!EMAIL_PATTERN.test(normalizedEmail)) {
    throw createAuthValidationError('auth/invalid-email', AUTH_ERROR_MESSAGES.invalid_email);
  }
  if (typeof password !== 'string' || password.length < 1) {
    throw createAuthValidationError('auth/invalid-credentials', AUTH_ERROR_MESSAGES.invalid_credentials);
  }
  const { data, error } = await requireAuth().signInWithPassword({
    email: normalizedEmail,
    password
  });
  if (error) throw error;
  return toApplicationUser(data.user);
}

export async function registerWithEmail(name, email, password, confirmation) {
  const normalizedName = typeof name === 'string' ? name.trim() : '';
  const normalizedEmail = typeof email === 'string' ? email.trim() : '';
  if (!normalizedName || normalizedName.length > 120) {
    throw createAuthValidationError('auth/invalid-name', AUTH_ERROR_MESSAGES.invalid_name);
  }
  if (!EMAIL_PATTERN.test(normalizedEmail)) {
    throw createAuthValidationError('auth/invalid-email', AUTH_ERROR_MESSAGES.invalid_email);
  }
  if (typeof password !== 'string' || password.length < 8) {
    throw createAuthValidationError('auth/weak-password', AUTH_ERROR_MESSAGES.weak_password);
  }
  if (password !== confirmation) {
    throw createAuthValidationError(
      'auth/password-confirmation-mismatch',
      AUTH_ERROR_MESSAGES.password_confirmation_mismatch
    );
  }

  const { data, error } = await requireAuth().signUp({
    email: normalizedEmail,
    password,
    options: { data: { full_name: normalizedName, name: normalizedName } }
  });
  if (error) throw error;

  if (data.session && data.user) {
    try {
      await saveUserProfile(data.user.id, {
        name: normalizedName,
        email: data.user.email || normalizedEmail
      });
    } catch (profileError) {
      const error = new Error(
        `Your account was created, but its profile could not be saved: ${profileError.message || 'Please try again.'}`
      );
      error.code = profileError.code || 'auth/profile-save-failed';
      throw error;
    }
  }
  return {
    ...toApplicationUser(data.user),
    requiresEmailConfirmation: !data.session
  };
}

export async function sendPasswordReset(email) {
  const normalizedEmail = typeof email === 'string' ? email.trim() : '';
  if (!EMAIL_PATTERN.test(normalizedEmail)) {
    throw createAuthValidationError('auth/invalid-email', AUTH_ERROR_MESSAGES.invalid_email);
  }
  const { error } = await requireAuth().resetPasswordForEmail(normalizedEmail, {
    redirectTo: new URL('/reset-password', window.location.origin).href
  });
  if (error) throw error;
}

export async function updatePassword(password, confirmation) {
  if (typeof password !== 'string' || password.length < 8) {
    throw createAuthValidationError('auth/weak-password', AUTH_ERROR_MESSAGES.weak_password);
  }
  if (password !== confirmation) {
    throw createAuthValidationError(
      'auth/password-confirmation-mismatch',
      AUTH_ERROR_MESSAGES.password_confirmation_mismatch
    );
  }
  const { data, error } = await requireAuth().updateUser({ password });
  if (error) throw error;
  return toApplicationUser(data.user);
}

export async function signOutUser() {
  const { error } = await requireAuth().signOut();
  if (error) throw error;
}

export async function mergeGuestData(uid, storage = localStorage) {
  if (!uid) throw new TypeError('An authenticated user ID is required to migrate guest data.');
  const guestData = {
    profile: readStorageObject(storage, 'skillbridge_profile'),
    applications: readStorageArray(storage, 'skillbridge_applications'),
    bookmarks: readStorageArray(storage, 'skillbridge_bookmarks'),
    watchedVideos: readStorageArray(storage, 'skillbridge_watched_videos'),
    completedCourses: readStorageArray(storage, 'skillbridge_completed_courses'),
    selectedSkills: readStorageArray(storage, 'skillbridge_selected_skills')
  };
  await mergeUserData(uid, guestData);
  return getMigratedData(uid);
}

async function getMigratedData(uid) {
  return getUserById(uid);
}

function readStorageArray(storage, key) {
  const raw = storage.getItem(key);
  if (raw === null) return [];
  const value = JSON.parse(raw);
  if (!Array.isArray(value)) throw new TypeError(`Guest data for ${key} must be an array.`);
  return value;
}

function readStorageObject(storage, key) {
  const raw = storage.getItem(key);
  if (raw === null) return {};
  const value = JSON.parse(raw);
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError(`Guest data for ${key} must be an object.`);
  }
  return value;
}

export const auth = supabase?.auth || null;
export { getMissingSupabaseConfig };
