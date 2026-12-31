/**
 * Safe client-side environment reader.
 *
 * Only `VITE_`-prefixed public values are exposed by Vite. Never store private
 * keys, Firebase Admin credentials, or personal access tokens in client env vars.
 */

function readOptionalString(value) {
  if (typeof value !== 'string') {
    return '';
  }
  return value.trim();
}

function readSafeHttpsUrl(value) {
  const raw = readOptionalString(value);
  if (!raw) {
    return '';
  }

  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:') {
      return parsed.origin + parsed.pathname.replace(/\/$/, '');
    }
  } catch {
    // Ignore malformed URLs rather than failing open.
  }

  return '';
}

const rawEnv = import.meta.env ?? {};

export const APP_CONFIG = Object.freeze({
  appName: readOptionalString(rawEnv.VITE_APP_NAME) || 'Ski Downrush',
  appEnv: readOptionalString(rawEnv.VITE_APP_ENV) || 'development',
  apiBaseUrl: readSafeHttpsUrl(rawEnv.VITE_API_BASE_URL),
  firebase: Object.freeze({
    apiKey: readOptionalString(rawEnv.VITE_FIREBASE_API_KEY),
    authDomain: readOptionalString(rawEnv.VITE_FIREBASE_AUTH_DOMAIN),
    projectId: readOptionalString(rawEnv.VITE_FIREBASE_PROJECT_ID),
    storageBucket: readOptionalString(rawEnv.VITE_FIREBASE_STORAGE_BUCKET),
    messagingSenderId: readOptionalString(rawEnv.VITE_FIREBASE_MESSAGING_SENDER_ID),
    appId: readOptionalString(rawEnv.VITE_FIREBASE_APP_ID),
  }),
});
