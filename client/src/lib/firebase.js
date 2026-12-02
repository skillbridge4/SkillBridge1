const env = import.meta.env || {};
const useAuthEmulator = env.VITE_USE_AUTH_EMULATOR === 'true';
const CONFIG_FIELDS = [
  ['apiKey', 'VITE_FIREBASE_API_KEY'],
  ['authDomain', 'VITE_FIREBASE_AUTH_DOMAIN'],
  ['projectId', 'VITE_FIREBASE_PROJECT_ID'],
  ['storageBucket', 'VITE_FIREBASE_STORAGE_BUCKET'],
  ['messagingSenderId', 'VITE_FIREBASE_MESSAGING_SENDER_ID'],
  ['appId', 'VITE_FIREBASE_APP_ID']
];
const PLACEHOLDER_VALUE = /^(?:change[-_ ]?me|your(?:[-_ ].*)?|placeholder|replace(?:[-_ ].*)?|<.*>|\$\{.*\})$/i;

const configuredProjectId = typeof env.VITE_FIREBASE_PROJECT_ID === 'string'
  && env.VITE_FIREBASE_PROJECT_ID.trim()
  && !PLACEHOLDER_VALUE.test(env.VITE_FIREBASE_PROJECT_ID.trim())
  ? env.VITE_FIREBASE_PROJECT_ID.trim()
  : 'demo-skillbridge';

const config = useAuthEmulator
  ? {
      apiKey: 'demo-api-key',
      authDomain: `${configuredProjectId}.firebaseapp.com`,
      projectId: configuredProjectId,
      storageBucket: `${configuredProjectId}.appspot.com`,
      messagingSenderId: '1234567890',
      appId: '1:1234567890:web:demo'
    }
  : Object.fromEntries(CONFIG_FIELDS.map(([field, variable]) => [field, env[variable]]));

const measurementId = typeof env.VITE_FIREBASE_MEASUREMENT_ID === 'string'
  ? env.VITE_FIREBASE_MEASUREMENT_ID.trim()
  : '';
if (!useAuthEmulator && measurementId && !PLACEHOLDER_VALUE.test(measurementId)) {
  config.measurementId = measurementId;
}

let missingConfigLogged = false;
const emulatorConnections = import.meta.hot?.data.firebaseEmulatorConnections || { auth: false };
if (import.meta.hot) {
  import.meta.hot.data.firebaseEmulatorConnections = emulatorConnections;
}

export function getMissingFirebaseConfig() {
  if (useAuthEmulator) return [];
  return CONFIG_FIELDS
    .filter(([field]) => {
      const value = typeof config[field] === 'string' ? config[field].trim() : '';
      return !value || PLACEHOLDER_VALUE.test(value);
    })
    .map(([, variable]) => variable);
}

export function getFirebaseAvailability() {
  const missing = getMissingFirebaseConfig();
  const configured = missing.length === 0;
  if (!configured && !missingConfigLogged) {
    console.info(
      `[Auth] Firebase authentication is disabled. Set ${missing.join(', ')} in the project-root .env file.`
    );
    missingConfigLogged = true;
  }
  return { configured, missing };
}

export function isFirebaseConfigured() {
  return getFirebaseAvailability().configured;
}

let firebaseApp = null;
let firebaseAuth = null;
let firebaseAnalytics = null;

if (isFirebaseConfigured()) {
  const [appApi, authApi] = await Promise.all([
    import('firebase/app'),
    import('firebase/auth')
  ]);
  firebaseApp = appApi.getApps().find(item => item.name === '[DEFAULT]') || appApi.initializeApp(config);
  try {
    firebaseAuth = authApi.initializeAuth(firebaseApp, {
      persistence: authApi.browserLocalPersistence,
      popupRedirectResolver: authApi.browserPopupRedirectResolver
    });
  } catch (error) {
    if (error?.code !== 'auth/already-initialized') throw error;
    firebaseAuth = authApi.getAuth(firebaseApp);
  }
  if (useAuthEmulator && !emulatorConnections.auth) {
    authApi.connectAuthEmulator(
      firebaseAuth,
      env.VITE_FIREBASE_AUTH_EMULATOR_HOST || 'http://127.0.0.1:9099',
      { disableWarnings: true }
    );
    emulatorConnections.auth = true;
  }
  if (!useAuthEmulator && typeof window !== 'undefined' && config.measurementId) {
    import('firebase/analytics')
      .then(async analyticsApi => {
        if (await analyticsApi.isSupported()) {
          firebaseAnalytics = analyticsApi.getAnalytics(firebaseApp);
        }
      })
      .catch(() => {});
  }
}

export function requireFirebaseAuth() {
  if (!firebaseAuth) {
    const missing = getMissingFirebaseConfig();
    throw new Error(`Firebase Authentication is not configured. Set ${missing.join(', ')}.`);
  }
  return firebaseAuth;
}

export async function getFirebaseIdToken(forceRefresh = false) {
  if (!firebaseAuth) return null;
  if (typeof firebaseAuth.authStateReady === 'function') {
    await firebaseAuth.authStateReady();
  }
  if (!firebaseAuth.currentUser) return null;
  return firebaseAuth.currentUser.getIdToken(forceRefresh);
}

export const firebaseProjectId = typeof config.projectId === 'string' ? config.projectId.trim() : '';
export { firebaseAnalytics, firebaseApp, firebaseAuth };
