/**
 * Email accounts and admin approval.
 *
 * The admin turns on config/loginRequired in the Admin app. Until then nothing changes for anyone.
 * Once it is on, the app asks for an email account, a confirmed email address and the admin's
 * approval before it opens. The database rules enforce the same thing for group rides, so the check
 * here is only the friendly side of it.
 *
 * What the app remembers (loginRequired, status, admin) is kept on the phone, so an approved rider
 * can still open the app with no signal.
 */
import {
  ACCOUNT_NAME_MAX,
  SEND_RULES,
  cleanEmail,
  parseAuthLimits,
  passwordProblem,
  recordSend,
  recordSignInFail,
  recordSignInOk,
  sendWait,
  signInWait,
  waitWords,
  type AuthLimits,
  type SendRule,
} from '@tracking/core';
import Constants from 'expo-constants';
import Storage from 'expo-sqlite/kv-store';
import * as FirebaseAuth from 'firebase/auth';
import { get, onValue, ref, serverTimestamp, set, update, type Unsubscribe } from 'firebase/database';
import { firebaseServices, isOnlineAvailable, setGuestSignInAllowed } from './groupOnline';

export type AccountStatus = 'pending' | 'approved' | 'blocked';

export interface AccountSnapshot {
  /** Firebase is set up in this build. Without it there are no accounts and no gate. */
  available: boolean;
  loginRequired: boolean;
  uid: string | null;
  /** Set when signed in with an email account (not the hidden anonymous one used for group rides). */
  email: string | null;
  verified: boolean;
  status: AccountStatus | null;
  admin: boolean;
  /** The phone has heard from the server at least once, so it knows whether an account is needed. */
  known: boolean;
  /** When the server last confirmed the switch and this account's status. */
  checkedAt: number;
  busy: boolean;
  error: string | null;
  notice: string | null;
}

/** While an account is required, the phone must check in with the server at least this often. */
export const ACCOUNT_RECHECK_MS = 14 * 24 * 3_600_000;

const CACHE = 'account.cache';
const LIMITS = 'account.limits';
const BUILD = Number((Constants.expoConfig?.extra as { buildNumber?: number } | undefined)?.buildNumber ?? 0) || 0;

interface Cache {
  loginRequired: boolean;
  uid: string | null;
  email: string | null;
  status: AccountStatus | null;
  verified: boolean;
  admin: boolean;
  known: boolean;
  checkedAt: number;
}

function readCache(): Cache {
  try {
    const raw = JSON.parse(Storage.getItemSync(CACHE) ?? 'null') as Partial<Cache> | null;
    if (raw && typeof raw === 'object') {
      return {
        loginRequired: raw.loginRequired === true,
        uid: typeof raw.uid === 'string' ? raw.uid : null,
        email: typeof raw.email === 'string' ? raw.email : null,
        status: raw.status === 'pending' || raw.status === 'approved' || raw.status === 'blocked' ? raw.status : null,
        verified: raw.verified === true,
        admin: raw.admin === true,
        // A phone that kept this before these fields existed has already heard from the server.
        known: raw.known !== false,
        checkedAt: typeof raw.checkedAt === 'number' && Number.isFinite(raw.checkedAt) ? raw.checkedAt : Date.now(),
      };
    }
  } catch {
    // no cache yet
  }
  return { loginRequired: false, uid: null, email: null, status: null, verified: false, admin: false, known: false, checkedAt: 0 };
}

const cached = readCache();
let state: AccountSnapshot = {
  available: isOnlineAvailable(),
  loginRequired: cached.loginRequired,
  uid: cached.uid,
  // The last signed-in email, until Firebase has read its saved sign-in, so the app does not flash the sign-in screen.
  email: cached.email,
  verified: cached.verified,
  status: cached.status,
  admin: cached.admin,
  known: cached.known,
  checkedAt: cached.checkedAt,
  busy: false,
  error: null,
  notice: null,
};
const listeners = new Set<() => void>();

function setState(patch: Partial<AccountSnapshot>) {
  state = { ...state, ...patch };
  for (const l of listeners) l();
  setGuestSignInAllowed(!(state.available && (state.loginRequired || !state.known)));
  const keep: Cache = {
    loginRequired: state.loginRequired,
    uid: state.uid,
    email: state.email,
    status: state.status,
    verified: state.verified,
    admin: state.admin,
    known: state.known,
    checkedAt: state.checkedAt,
  };
  void Storage.setItem(CACHE, JSON.stringify(keep)).catch(() => {});
}
setGuestSignInAllowed(!(state.available && (state.loginRequired || !state.known)));

/** The phone has to reach the server before it can open: never checked, or too long since the last check. */
export function checkNeeded(s: AccountSnapshot, now = Date.now()): boolean {
  if (!s.available) return false;
  if (!s.known) return true;
  return s.loginRequired && now - s.checkedAt > ACCOUNT_RECHECK_MS;
}

function readLimits(): AuthLimits {
  try {
    return parseAuthLimits(JSON.parse(Storage.getItemSync(LIMITS) ?? 'null'));
  } catch {
    return parseAuthLimits(null);
  }
}

function saveLimits(l: AuthLimits) {
  try {
    Storage.setItemSync(LIMITS, JSON.stringify(l));
  } catch {
    // the limits are a courtesy on top of Firebase's own
  }
}

/** Notes one send of this kind, or returns the wait message when it comes too soon. */
function takeSend(kind: string, rule: SendRule): string | null {
  const now = Date.now();
  const l = readLimits();
  const wait = sendWait(l, kind, rule, now);
  if (wait > 0) return `Please wait ${waitWords(wait)} before trying again.`;
  saveLimits(recordSend(l, kind, rule, now));
  return null;
}

function codeOf(e: unknown): string {
  return String((e as { code?: string })?.code ?? (e as Error)?.message ?? '');
}

/** Errors that mean the email and password did not match. */
function badPassword(e: unknown): boolean {
  const code = codeOf(e);
  return ['invalid-credential', 'wrong-password', 'user-not-found', 'invalid-login', 'user-disabled', 'too-many-requests'].some((c) => code.includes(c));
}

/** True when the app should show the sign-in screens instead of opening. */
export function gateNeeded(s: AccountSnapshot): boolean {
  if (!s.available) return false;
  if (checkNeeded(s)) return true;
  if (!s.loginRequired) return false;
  if (s.admin) return false;
  return !!s.email && s.verified && s.status === 'approved' ? false : true;
}

/** Which sign-in screen to show. */
export function gateStep(s: AccountSnapshot): 'check' | 'signin' | 'verify' | 'waiting' | 'blocked' | 'open' {
  if (checkNeeded(s)) return 'check';
  if (!s.email) return 'signin';
  if (s.status === 'blocked') return 'blocked';
  if (s.admin) return 'open';
  if (!s.verified) return 'verify';
  if (s.status === 'approved') return 'open';
  return 'waiting';
}

function withTimeout<T>(p: Promise<T>, ms = 10_000): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('network-timeout')), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

/** Plain words for Firebase's sign-in errors. */
export function accountError(e: unknown): string {
  const code = String((e as { code?: string })?.code ?? (e as Error)?.message ?? '').toLowerCase();
  if (code.includes('invalid-email')) return 'That email address does not look right.';
  // Worded the same whether or not the email has an account, so the app does not tell strangers who has one.
  if (code.includes('email-already-in-use') || code.includes('credential-already-in-use')) return 'We could not create an account with this email. If you already have one, sign in or use Forgot password.';
  if (code.includes('weak-password') || code.includes('password-does-not-meet-requirements')) return 'Use a password with at least 8 characters, with a letter and a number.';
  if (code.includes('invalid-credential') || code.includes('wrong-password') || code.includes('user-not-found') || code.includes('invalid-login') || code.includes('user-disabled')) return 'The email or password is wrong.';
  if (code.includes('too-many-requests')) return 'Too many tries. Wait a few minutes and try again.';
  if (code.includes('network') || code.includes('timeout') || code.includes('offline')) return 'No connection. Check your internet and try again.';
  if (code.includes('operation-not-allowed')) return 'Email sign-in is not turned on for this app yet. Ask the admin.';
  if (code.includes('permission') || code.includes('denied')) return 'The app could not save your account. Try again in a moment.';
  return 'Something went wrong. Try again.';
}

function emailUser(auth: FirebaseAuth.Auth): FirebaseAuth.User | null {
  const u = auth.currentUser;
  return u && !u.isAnonymous && u.email ? u : null;
}

let started = false;
let touched = false;

export const account = {
  get snapshot() {
    return state;
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },

  /** Starts once at app launch: reads the sign-in and the admin's switch. */
  start() {
    if (started || !state.available) return;
    started = true;
    try {
      const { auth } = firebaseServices();
      FirebaseAuth.onAuthStateChanged(auth, () => {
        const u = emailUser(auth);
        if (!u) {
          setState({ email: null, uid: auth.currentUser?.uid ?? null, verified: false, status: null, admin: false });
        } else if (u.uid !== state.uid) {
          // Another account: nothing saved for the last one carries over.
          setState({ email: u.email, uid: u.uid, verified: u.emailVerified, status: null, admin: false });
        } else {
          // Only Firebase's own answer counts for a confirmed email, never a saved copy.
          setState({ email: u.email, uid: u.uid, verified: u.emailVerified });
        }
        void account.refresh();
      });
    } catch {
      // Firebase could not start; the app keeps working without accounts, as it would offline.
      setState({ known: true });
    }
  },

  /** Reads the switch, the account's status and whether it is an admin. Quietly keeps the last values offline. */
  async refresh() {
    if (!state.available) return;
    try {
      const { auth, db } = firebaseServices();
      const cfg = await withTimeout(get(ref(db, 'config/loginRequired')));
      const loginRequired = cfg.val() === true;
      const u = emailUser(auth);
      if (!u) {
        setState({ loginRequired, known: true, checkedAt: Date.now() });
        return;
      }
      setState({ loginRequired, known: true });
      const [rec, adm] = await Promise.all([withTimeout(get(ref(db, `users/${u.uid}`))), withTimeout(get(ref(db, `admins/${u.uid}`)))]);
      const v = rec.val() as { status?: string } | null;
      const status = v?.status === 'approved' || v?.status === 'blocked' || v?.status === 'pending' ? v.status : null;
      setState({ status, admin: adm.val() === true, verified: u.emailVerified, checkedAt: Date.now() });
      if (!v) await writeRecord(u, '');
      else if (!touched && (status === 'approved' || adm.val() === true)) {
        touched = true;
        await update(ref(db, `users/${u.uid}`), { lastSeen: serverTimestamp(), build: BUILD }).catch(() => {});
      }
    } catch {
      // offline or not allowed yet: keep what we had
    }
  },

  /** Live status while the waiting screen is open, so approval shows at once. */
  watchStatus(): Unsubscribe {
    try {
      const { auth, db } = firebaseServices();
      const u = emailUser(auth);
      if (!u) return () => {};
      return onValue(
        ref(db, `users/${u.uid}/status`),
        (s) => {
          const v = s.val();
          if (v === 'pending' || v === 'approved' || v === 'blocked') setState({ status: v });
        },
        () => {},
      );
    } catch {
      return () => {};
    }
  },

  async signUp(name: string, email: string, password: string) {
    const clean = cleanEmail(email);
    if (!clean) return setState({ error: 'That email address does not look right.', notice: null });
    const weak = passwordProblem(password);
    if (weak) return setState({ error: weak, notice: null });
    if (!name.trim() || name.trim().length > ACCOUNT_NAME_MAX) return setState({ error: 'Enter your name.', notice: null });
    if (state.busy) return;
    const wait = takeSend('signup', SEND_RULES.signup);
    if (wait) return setState({ error: wait, notice: null });
    await run(async () => {
      const { auth } = firebaseServices();
      await auth.authStateReady();
      const cur = auth.currentUser;
      let user: FirebaseAuth.User;
      if (cur && cur.isAnonymous) {
        // Keeps the same id, so an open group ride carries on.
        const cred = await FirebaseAuth.linkWithCredential(cur, FirebaseAuth.EmailAuthProvider.credential(clean, password));
        user = cred.user;
      } else {
        user = (await FirebaseAuth.createUserWithEmailAndPassword(auth, clean, password)).user;
      }
      await user.getIdToken(true);
      await FirebaseAuth.sendEmailVerification(user).catch(() => {});
      saveLimits(recordSend(readLimits(), 'verify', SEND_RULES.verify, Date.now()));
      await writeRecord(user, name);
      setState({ email: user.email, uid: user.uid, verified: user.emailVerified, status: 'pending', admin: false, notice: `We sent a link to ${clean}. Open it to confirm your email.` });
    });
  },

  async signIn(email: string, password: string) {
    const clean = cleanEmail(email);
    if (!clean || !password || password.length > 128) return setState({ error: 'The email or password is wrong.', notice: null });
    if (state.busy) return;
    const tooSoon = () => {
      const w = signInWait(readLimits(), clean, Date.now());
      return w > 0 ? `Too many tries. Try again in ${waitWords(w)}.` : null;
    };
    const blocked = tooSoon();
    if (blocked) return setState({ error: blocked, notice: null });
    await run(async () => {
      const { auth } = firebaseServices();
      let u: FirebaseAuth.User;
      try {
        u = (await FirebaseAuth.signInWithEmailAndPassword(auth, clean, password)).user;
      } catch (e) {
        if (badPassword(e)) saveLimits(recordSignInFail(readLimits(), clean, Date.now()));
        throw e;
      }
      saveLimits(recordSignInOk(readLimits(), clean));
      setState({ email: u.email, uid: u.uid, verified: u.emailVerified });
      await account.refresh();
    });
    // Once the free tries are used up, says how long to wait instead of only "wrong password".
    const after = state.error ? tooSoon() : null;
    if (after) setState({ error: after });
  },

  async resetPassword(email: string) {
    const clean = cleanEmail(email);
    if (!clean) return setState({ error: 'That email address does not look right.', notice: null });
    if (state.busy) return;
    const wait = takeSend('reset', SEND_RULES.reset);
    if (wait) return setState({ error: wait, notice: null });
    await run(async () => {
      const { auth } = firebaseServices();
      try {
        await FirebaseAuth.sendPasswordResetEmail(auth, clean);
      } catch (e) {
        // The same answer whether or not the email has an account.
        const code = codeOf(e);
        if (!code.includes('user-not-found') && !code.includes('invalid-email') && !code.includes('missing-email')) throw e;
      }
      setState({ notice: 'If there is an account for that email, a link to set a new password is on its way.' });
    });
  },

  async resendLink() {
    if (state.busy) return;
    const wait = takeSend('verify', SEND_RULES.verify);
    if (wait) return setState({ error: wait, notice: null });
    await run(async () => {
      const { auth } = firebaseServices();
      const u = emailUser(auth);
      if (!u) return;
      await FirebaseAuth.sendEmailVerification(u);
      setState({ notice: `Sent again to ${u.email}. Check the spam folder too.` });
    });
  },

  /**
   * Build 99: checks quietly while the confirm screen is open, so it moves on by itself once the
   * link was opened. Shows nothing and changes nothing until the email is confirmed.
   */
  async pollVerified() {
    if (!state.available || state.busy || state.verified) return;
    try {
      const { auth } = firebaseServices();
      const u = emailUser(auth);
      if (!u) return;
      await withTimeout(u.reload(), 10_000);
      if (u.emailVerified) await account.checkVerified();
    } catch {
      // No signal or too many checks: the next check or a tap tries again.
    }
  },

  /** After the person taps the link in the email. */
  async checkVerified() {
    await run(async () => {
      const { auth, db } = firebaseServices();
      const u = emailUser(auth);
      if (!u) return;
      try {
        await u.reload();
      } catch (e) {
        // Build 99: tapping many times before the link is opened is not an error worth alarming anyone.
        if (String((e as { code?: string })?.code ?? '').includes('too-many-requests')) {
          setState({ notice: 'Not confirmed yet. Open the link in the email; this screen moves on by itself once you have.' });
          return;
        }
        throw e;
      }
      if (!u.emailVerified) {
        setState({ notice: 'Not confirmed yet. Open the link in the email (check spam too); this screen moves on by itself once you have.' });
        return;
      }
      await u.getIdToken(true);
      // Build 100: the database can still see the old sign-in token for a moment and refuse this
      // save. Wait a little and try again a few times before saying anything went wrong.
      for (let i = 0; ; i++) {
        try {
          await update(ref(db, `users/${u.uid}`), { verified: true });
          break;
        } catch (e) {
          if (i >= 3 || !/permission/i.test(String((e as { code?: string })?.code ?? (e as Error)?.message ?? ''))) throw e;
          await new Promise((res) => setTimeout(res, 1500));
          await u.getIdToken(true);
        }
      }
      setState({ verified: true, notice: null });
      await account.refresh();
    });
  },

  async signOut() {
    await run(async () => {
      const { auth } = firebaseServices();
      await FirebaseAuth.signOut(auth);
      touched = false;
      setState({ email: null, verified: false, status: null, admin: false, notice: null });
    });
  },

  clearMessages() {
    setState({ error: null, notice: null });
  },
};

async function writeRecord(user: FirebaseAuth.User, name: string) {
  const { db } = firebaseServices();
  await set(ref(db, `users/${user.uid}`), {
    email: user.email ?? '',
    ...(name.trim() ? { name: name.trim().slice(0, ACCOUNT_NAME_MAX) } : {}),
    status: 'pending',
    verified: user.emailVerified,
    createdAt: serverTimestamp(),
    lastSeen: serverTimestamp(),
    build: BUILD,
  });
}

async function run(fn: () => Promise<void>) {
  if (!state.available) {
    setState({ error: 'Accounts are not set up in this build.' });
    return;
  }
  setState({ busy: true, error: null, notice: null });
  try {
    await withTimeout(fn(), 20_000);
  } catch (e) {
    setState({ error: accountError(e) });
  } finally {
    setState({ busy: false });
  }
}
