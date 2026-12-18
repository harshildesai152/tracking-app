/** Firebase for the Admin app: the same project and database as Tracking App. */
import Constants from 'expo-constants';
import Storage from 'expo-sqlite/kv-store';
import { getApp, getApps, initializeApp, type FirebaseOptions } from 'firebase/app';
import * as FirebaseAuth from 'firebase/auth';
import { getDatabase, type Database } from 'firebase/database';

const KEYS = ['apiKey', 'authDomain', 'databaseURL', 'projectId', 'storageBucket', 'messagingSenderId', 'appId'] as const;

export const BUILD = Number((Constants.expoConfig?.extra as { buildNumber?: number } | undefined)?.buildNumber ?? 0) || 0;

function config(): FirebaseOptions | null {
  const raw = (Constants.expoConfig?.extra as { firebase?: Record<string, unknown> } | undefined)?.firebase;
  if (!raw || typeof raw !== 'object') return null;
  const out: Record<string, string> = {};
  for (const k of KEYS) {
    const v = raw[k];
    if (typeof v === 'string' && v) out[k] = v;
  }
  return out.apiKey && out.databaseURL && out.projectId && out.appId ? (out as FirebaseOptions) : null;
}

export const firebaseReady = config() !== null;

let services: { auth: FirebaseAuth.Auth; db: Database } | null = null;

export function fb(): { auth: FirebaseAuth.Auth; db: Database } {
  if (services) return services;
  const cfg = config();
  if (!cfg) throw new Error('not-set-up');
  const app = getApps().length ? getApp() : initializeApp(cfg);
  const rn = FirebaseAuth as unknown as { getReactNativePersistence?: (s: unknown) => FirebaseAuth.Persistence };
  let auth: FirebaseAuth.Auth;
  try {
    auth = rn.getReactNativePersistence ? FirebaseAuth.initializeAuth(app, { persistence: rn.getReactNativePersistence(Storage) }) : FirebaseAuth.getAuth(app);
  } catch {
    auth = FirebaseAuth.getAuth(app);
  }
  services = { auth, db: getDatabase(app) };
  return services;
}

export function authError(e: unknown): string {
  const code = String((e as { code?: string })?.code ?? (e as Error)?.message ?? '');
  if (code.includes('invalid-email')) return 'That email address does not look right.';
  if (code.startsWith('wait:')) return code.slice(5);
  if (code.includes('email-already-in-use')) return 'We could not create an account with this email. If you already have one, sign in or use Forgot password.';
  if (code.includes('weak-password') || code.includes('password-does-not-meet-requirements')) return 'Use a password with at least 8 characters, with a letter and a number.';
  if (code.includes('invalid-credential') || code.includes('wrong-password') || code.includes('user-not-found') || code.includes('user-disabled')) return 'The email or password is wrong.';
  if (code.includes('too-many-requests')) return 'Too many tries. Wait a few minutes and try again.';
  if (code.includes('network') || code.includes('offline')) return 'No connection. Check your internet and try again.';
  if (code.includes('operation-not-allowed')) return 'Email sign-in is off. Turn on Email/Password in Firebase, Authentication, Sign-in method.';
  if (code.includes('permission') || code.includes('denied')) return 'The database refused this. Check that the newest rules are published.';
  return 'Something went wrong. Try again.';
}
