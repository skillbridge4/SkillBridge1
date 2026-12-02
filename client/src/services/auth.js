import {
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updatePassword as firebaseUpdatePassword,
  updateProfile
} from 'firebase/auth';
import {
  firebaseAuth,
  getFirebaseAvailability,
  getFirebaseIdToken,
  getMissingFirebaseConfig,
  isFirebaseConfigured,
  requireFirebaseAuth
} from '../lib/firebase.js';
import { isSupabaseConfigured } from '../lib/supabase.js';
import { getUserById, mergeUserData, saveUserProfile } from './users.js';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const POPUP_FALLBACK_CODES = new Set([
  'auth/popup-blocked',
  'auth/popup-closed-by-user',
  'auth/cancelled-popup-request'
]);

const AUTH_ERROR_MESSAGES = {
  'invalid-credential': 'That email or password is incorrect.',
  'user-not-found': 'That email or password is incorrect.',
  'wrong-password': 'That email or password is incorrect.',
  'user-disabled': 'This account has been disabled.',
  'email-already-in-use': 'An account already exists for this email. Sign in instead.',
  'email-exists': 'An account already exists for this email. Sign in instead.',
  'weak-password': 'Choose a password with at least 8 characters.',
  'too-many-requests': 'Too many attempts. Wait a little while, then try again.',
  'network-request-failed': 'A network error interrupted sign-in. Check your connection and try again.',
  'invalid-name': 'Enter a name of 1 to 120 characters.',
  'invalid-email': 'Enter a valid email address.',
  'password-confirmation-mismatch': 'Passwords do not match.',
  'popup-blocked': 'The Google sign-in pop-up was blocked. Continuing with full-page sign-in.',
  'popup-closed-by-user': 'The Google sign-in window closed before completing. Continuing with full-page sign-in.',
  'cancelled-popup-request': 'A Google sign-in request was cancelled. Continuing with full-page sign-in.',
  'operation-not-allowed': 'This sign-in method is disabled. Enable Google or Email/Password in Firebase Console under Authentication > Sign-in method.',
  'unauthorized-domain': 'This domain is not authorized. Add localhost or this domain in Firebase Console under Authentication > Settings > Authorized domains.',
  'requires-recent-login': 'Please sign in again before changing your password.',
  'expired-action-code': 'This password reset link has expired. Request a new one.',
  'invalid-action-code': 'This password reset link is invalid or has already been used.'
};

function requireAuth() {
  return requireFirebaseAuth();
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
  return {
    uid: user.uid,
    id: user.uid,
    email: user.email || '',
    displayName: user.displayName || '',
    photoURL: user.photoURL || null,
    emailVerified: Boolean(user.emailVerified),
    providerData: user.providerData || []
  };
}

export function getAuthErrorMessage(error) {
  const code = getErrorCode(error);
  const normalizedCode = code.replace(/^auth\//, '').toLowerCase();
  const message = AUTH_ERROR_MESSAGES[normalizedCode];
  if (message) return message;
  if (/network|fetch|timeout/i.test(`${code} ${error?.message || ''}`)) {
    return AUTH_ERROR_MESSAGES['network-request-failed'];
  }
  return `Authentication failed (${code}): ${error?.message || 'Please try again.'}`;
}

export function logAuthError(error) {
  console.error('[Auth] Firebase operation failed:', getErrorCode(error), error);
}

export function subscribeToAuth(callback, onError) {
  return onAuthStateChanged(
    requireAuth(),
    user => {
      try {
        callback(toApplicationUser(user), user ? 'SIGNED_IN' : 'SIGNED_OUT');
      } catch (error) {
        if (onError) onError(error);
        else logAuthError(error);
      }
    },
    onError
  );
}

export async function getGoogleRedirectResult() {
  const result = await getRedirectResult(requireAuth());
  return result?.user ? { user: toApplicationUser(result.user) } : null;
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

export function getPasswordResetCode() {
  const params = new URLSearchParams(window.location.search);
  const mode = params.get('mode');
  const oobCode = params.get('oobCode');
  if (mode === 'resetPassword' && oobCode) return oobCode;
  return null;
}

export async function signInWithGoogle(onPopupFallback) {
  const authInstance = requireAuth();
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    const result = await signInWithPopup(authInstance, provider);
    return { user: toApplicationUser(result.user) };
  } catch (error) {
    if (!POPUP_FALLBACK_CODES.has(getErrorCode(error))) throw error;
    onPopupFallback?.(getAuthErrorMessage(error));
    try {
      const returnTo = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      if (returnTo.startsWith('/') && !returnTo.startsWith('//')) {
        sessionStorage.setItem('skillbridge-auth-return-to', returnTo);
      }
    } catch (storageError) {
      console.warn('[Auth] Could not store the post-redirect page.', storageError);
    }
    await signInWithRedirect(authInstance, provider);
    return { redirecting: true };
  }
}

export async function signInWithEmail(email, password) {
  const normalizedEmail = typeof email === 'string' ? email.trim() : '';
  if (!EMAIL_PATTERN.test(normalizedEmail)) {
    throw createAuthValidationError('auth/invalid-email', AUTH_ERROR_MESSAGES['invalid-email']);
  }
  if (typeof password !== 'string' || password.length < 1) {
    throw createAuthValidationError('auth/invalid-credential', AUTH_ERROR_MESSAGES['invalid-credential']);
  }
  const credential = await signInWithEmailAndPassword(requireAuth(), normalizedEmail, password);
  return toApplicationUser(credential.user);
}

export async function registerWithEmail(name, email, password, confirmation) {
  const normalizedName = typeof name === 'string' ? name.trim() : '';
  const normalizedEmail = typeof email === 'string' ? email.trim() : '';
  if (!normalizedName || normalizedName.length > 120) {
    throw createAuthValidationError('auth/invalid-name', AUTH_ERROR_MESSAGES['invalid-name']);
  }
  if (!EMAIL_PATTERN.test(normalizedEmail)) {
    throw createAuthValidationError('auth/invalid-email', AUTH_ERROR_MESSAGES['invalid-email']);
  }
  if (typeof password !== 'string' || password.length < 8) {
    throw createAuthValidationError('auth/weak-password', AUTH_ERROR_MESSAGES['weak-password']);
  }
  if (password !== confirmation) {
    throw createAuthValidationError(
      'auth/password-confirmation-mismatch',
      AUTH_ERROR_MESSAGES['password-confirmation-mismatch']
    );
  }

  const credential = await createUserWithEmailAndPassword(
    requireAuth(),
    normalizedEmail,
    password
  );
  try {
    if (normalizedName) {
      await updateProfile(credential.user, { displayName: normalizedName });
    }
    await credential.user.getIdToken(true);
    if (isSupabaseConfigured()) {
      await saveUserProfile(credential.user.uid, {
        name: normalizedName,
        email: credential.user.email || normalizedEmail
      });
    }
  } catch (profileError) {
    const error = new Error(
      `Your account was created, but its profile could not be saved: ${profileError.message || 'Please try again.'}`
    );
    error.code = profileError.code || 'auth/profile-save-failed';
    throw error;
  }
  return {
    ...toApplicationUser(credential.user),
    requiresEmailConfirmation: false
  };
}

export async function sendPasswordReset(email) {
  const normalizedEmail = typeof email === 'string' ? email.trim() : '';
  if (!EMAIL_PATTERN.test(normalizedEmail)) {
    throw createAuthValidationError('auth/invalid-email', AUTH_ERROR_MESSAGES['invalid-email']);
  }
  try {
    await sendPasswordResetEmail(requireAuth(), normalizedEmail);
  } catch (error) {
    if (getErrorCode(error) !== 'auth/user-not-found') throw error;
    logAuthError(error);
  }
}

export async function updatePassword(password, confirmation, oobCode = null) {
  if (typeof password !== 'string' || password.length < 8) {
    throw createAuthValidationError('auth/weak-password', AUTH_ERROR_MESSAGES['weak-password']);
  }
  if (password !== confirmation) {
    throw createAuthValidationError(
      'auth/password-confirmation-mismatch',
      AUTH_ERROR_MESSAGES['password-confirmation-mismatch']
    );
  }
  const authInstance = requireAuth();
  if (oobCode) {
    await confirmPasswordReset(authInstance, oobCode, password);
    const url = new URL(window.location.href);
    url.searchParams.delete('mode');
    url.searchParams.delete('oobCode');
    url.searchParams.delete('apiKey');
    url.searchParams.delete('lang');
    window.history.replaceState({}, document.title, `${url.pathname}${url.search}`);
    return null;
  }
  if (!authInstance.currentUser) {
    throw createAuthValidationError('auth/requires-recent-login', AUTH_ERROR_MESSAGES['requires-recent-login']);
  }
  await firebaseUpdatePassword(authInstance.currentUser, password);
  return toApplicationUser(authInstance.currentUser);
}

export async function signOutUser() {
  await signOut(requireAuth());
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

export const auth = firebaseAuth;
export {
  getFirebaseAvailability,
  getFirebaseIdToken,
  getMissingFirebaseConfig,
  isFirebaseConfigured
};
