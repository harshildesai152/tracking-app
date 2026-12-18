/**
 * The account flows with Firebase replaced by a small fake: sign in, sign up, confirm email,
 * waiting for approval, the limits on tries, and the cases that must not let anyone past.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, string>();
interface FakeUser { uid: string; email: string; emailVerified: boolean; isAnonymous: boolean; password: string }
const fb = {
  users: new Map<string, FakeUser>(),
  db: new Map<string, unknown>(),
  current: null as FakeUser | null,
  online: true,
  listeners: [] as Array<() => void>,
  resetSends: 0,
};
let uidSeq = 0;
const err = (code: string) => Object.assign(new Error(code), { code });
const fire = () => fb.listeners.forEach((l) => l());
const auth = {
  get currentUser() {
    return fb.current ? Object.assign(fb.current, { reload: async () => {}, getIdToken: async () => 'tok' }) : null;
  },
  authStateReady: async () => {},
};

vi.mock('expo-constants', () => ({ default: { expoConfig: { extra: { buildNumber: 79 } } } }));
vi.mock('expo-sqlite/kv-store', () => ({
  default: {
    getItemSync: (k: string) => store.get(k) ?? null,
    setItemSync: (k: string, v: string) => void store.set(k, v),
    getItem: async (k: string) => store.get(k) ?? null,
    setItem: async (k: string, v: string) => void store.set(k, v),
    removeItem: async (k: string) => void store.delete(k),
  },
}));
const guest = vi.fn();
vi.mock('../groupOnline', () => ({
  firebaseServices: () => ({ auth, db: {} }),
  isOnlineAvailable: () => true,
  setGuestSignInAllowed: (v: boolean) => guest(v),
}));
vi.mock('firebase/auth', () => ({
  onAuthStateChanged: (_a: unknown, cb: () => void) => {
    fb.listeners.push(cb);
    queueMicrotask(cb);
    return () => {};
  },
  signInWithEmailAndPassword: async (_a: unknown, email: string, password: string) => {
    if (!fb.online) throw err('auth/network-request-failed');
    const u = [...fb.users.values()].find((x) => x.email === email);
    if (!u || u.password !== password) throw err('auth/invalid-credential');
    fb.current = u;
    fire();
    return { user: auth.currentUser };
  },
  createUserWithEmailAndPassword: async (_a: unknown, email: string, password: string) => {
    if ([...fb.users.values()].some((x) => x.email === email)) throw err('auth/email-already-in-use');
    const u: FakeUser = { uid: `u${++uidSeq}`, email, password, emailVerified: false, isAnonymous: false };
    fb.users.set(u.uid, u);
    fb.current = u;
    fire();
    return { user: auth.currentUser };
  },
  linkWithCredential: vi.fn(),
  EmailAuthProvider: { credential: () => ({}) },
  sendEmailVerification: async () => {},
  sendPasswordResetEmail: async (_a: unknown, email: string) => {
    if (![...fb.users.values()].some((x) => x.email === email)) throw err('auth/user-not-found');
    fb.resetSends++;
  },
  signOut: async () => {
    fb.current = null;
    fire();
  },
}));
vi.mock('firebase/database', () => ({
  ref: (_db: unknown, path: string) => path,
  get: async (path: string) => {
    if (!fb.online) throw err('network');
    return { val: () => fb.db.get(path) ?? null };
  },
  set: async (path: string, v: Record<string, unknown>) => {
    fb.db.set(path, v);
    if (v.status) fb.db.set(`${path}/status`, v.status);
  },
  update: async (path: string, v: Record<string, unknown>) => {
    fb.db.set(path, { ...(fb.db.get(path) as object), ...v });
  },
  onValue: () => () => {},
  serverTimestamp: () => Date.now(),
}));

async function load() {
  vi.resetModules();
  return import('../account');
}
const settle = () => new Promise((r) => setTimeout(r, 0));

function approved(email: string, password: string) {
  const u: FakeUser = { uid: `u${++uidSeq}`, email, password, emailVerified: true, isAnonymous: false };
  fb.users.set(u.uid, u);
  fb.db.set(`users/${u.uid}`, { email, status: 'approved', verified: true });
  return u;
}

beforeEach(() => {
  store.clear();
  fb.users.clear();
  fb.db.clear();
  fb.current = null;
  fb.online = true;
  fb.listeners = [];
  fb.resetSends = 0;
  guest.mockClear();
});

describe('when the admin has not turned login on', () => {
  it('opens the app as before once the phone has checked', async () => {
    const { account, gateNeeded } = await load();
    account.start();
    await settle();
    await account.refresh();
    expect(account.snapshot.known).toBe(true);
    expect(gateNeeded(account.snapshot)).toBe(false);
    expect(guest).toHaveBeenLastCalledWith(true);
  });

  it('keeps opening for someone who used an older build, even offline', async () => {
    store.set('account.cache', JSON.stringify({ loginRequired: false, uid: null, email: null, status: null, verified: false, admin: false }));
    fb.online = false;
    const { account, gateNeeded } = await load();
    account.start();
    await settle();
    expect(gateNeeded(account.snapshot)).toBe(false);
  });

  it('asks a brand new phone with no internet to connect once, then opens', async () => {
    fb.online = false;
    const { account, gateNeeded, gateStep } = await load();
    account.start();
    await settle();
    expect(gateStep(account.snapshot)).toBe('check');
    expect(gateNeeded(account.snapshot)).toBe(true);
    fb.online = true;
    await account.refresh();
    expect(gateNeeded(account.snapshot)).toBe(false);
  });
});

describe('when login is required', () => {
  beforeEach(() => void fb.db.set('config/loginRequired', true));

  it('signs in an approved rider and opens the app', async () => {
    approved('rider@mail.com', 'ride2work');
    const { account, gateNeeded } = await load();
    account.start();
    await settle();
    await account.refresh();
    expect(gateNeeded(account.snapshot)).toBe(true);
    await account.signIn(' Rider@Mail.com ', 'ride2work');
    expect(account.snapshot.error).toBeNull();
    expect(account.snapshot.status).toBe('approved');
    expect(gateNeeded(account.snapshot)).toBe(false);
    expect(guest).toHaveBeenLastCalledWith(false);
  });

  it('keeps an approved rider in while offline, as before', async () => {
    const u = approved('rider@mail.com', 'ride2work');
    fb.current = u;
    store.set('account.cache', JSON.stringify({ loginRequired: true, uid: u.uid, email: u.email, status: 'approved', verified: true, admin: false }));
    fb.online = false;
    const { account, gateNeeded } = await load();
    account.start();
    await settle();
    expect(gateNeeded(account.snapshot)).toBe(false);
  });

  it('asks a rider who has been offline for over 14 days to connect', async () => {
    const u = approved('rider@mail.com', 'ride2work');
    fb.current = u;
    store.set('account.cache', JSON.stringify({ loginRequired: true, uid: u.uid, email: u.email, status: 'approved', verified: true, admin: false, known: true, checkedAt: Date.now() - 15 * 86_400_000 }));
    fb.online = false;
    const { account, gateStep } = await load();
    account.start();
    await settle();
    expect(gateStep(account.snapshot)).toBe('check');
    fb.online = true;
    await account.refresh();
    expect(gateStep(account.snapshot)).toBe('open');
  });

  it('does not carry the last account\'s approval over to another account', async () => {
    const a = approved('a@mail.com', 'ride2work');
    const b: FakeUser = { uid: 'other', email: 'b@mail.com', password: 'x', emailVerified: true, isAnonymous: false };
    fb.users.set(b.uid, b);
    store.set('account.cache', JSON.stringify({ loginRequired: true, uid: a.uid, email: a.email, status: 'approved', verified: true, admin: true, known: true, checkedAt: Date.now() }));
    fb.current = b;
    fb.online = false;
    const { account, gateNeeded } = await load();
    account.start();
    await settle();
    expect(account.snapshot.status).toBeNull();
    expect(account.snapshot.admin).toBe(false);
    expect(gateNeeded(account.snapshot)).toBe(true);
  });

  it('does not trust a saved "confirmed" mark that Firebase does not agree with', async () => {
    const u = approved('rider@mail.com', 'ride2work');
    u.emailVerified = false;
    fb.current = u;
    store.set('account.cache', JSON.stringify({ loginRequired: true, uid: u.uid, email: u.email, status: 'approved', verified: true, admin: false, known: true, checkedAt: Date.now() }));
    fb.online = false;
    const { account, gateStep } = await load();
    account.start();
    await settle();
    expect(gateStep(account.snapshot)).toBe('verify');
  });

  it('signs up, confirms the email, then waits for approval', async () => {
    const { account, gateStep } = await load();
    account.start();
    await settle();
    await account.refresh();
    await account.signUp('Asha', 'asha@mail.com', 'short');
    expect(account.snapshot.error).toMatch(/8 characters/);
    await account.signUp('Asha', 'asha@mail.com', 'ride2work');
    expect(account.snapshot.error).toBeNull();
    expect(gateStep(account.snapshot)).toBe('verify');
    fb.current!.emailVerified = true;
    await account.checkVerified();
    expect(gateStep(account.snapshot)).toBe('waiting');
  });

  it('answers sign-up and forgot password the same whether or not the email has an account', async () => {
    approved('taken@mail.com', 'ride2work');
    const { account } = await load();
    account.start();
    await settle();
    await account.signUp('X', 'taken@mail.com', 'ride2work');
    expect(account.snapshot.error).not.toMatch(/already an account/);
    await account.resetPassword('nobody@mail.com');
    const none = account.snapshot.notice;
    store.delete('account.limits');
    await account.resetPassword('taken@mail.com');
    expect(account.snapshot.notice).toBe(none);
    expect(account.snapshot.error).toBeNull();
  });

  it('makes the person wait after five wrong passwords, and the wait survives a restart', async () => {
    approved('rider@mail.com', 'ride2work');
    let mod = await load();
    for (let i = 0; i < 5; i++) await mod.account.signIn('rider@mail.com', 'wrong1234');
    expect(mod.account.snapshot.error).toMatch(/Too many tries/);
    mod = await load();
    await mod.account.signIn('rider@mail.com', 'ride2work');
    expect(mod.account.snapshot.error).toMatch(/Too many tries/);
    expect(mod.account.snapshot.email).toBeNull();
  });

  it('lets a rider who mistyped a few times still sign in', async () => {
    approved('rider@mail.com', 'ride2work');
    const { account } = await load();
    account.start();
    await settle();
    for (let i = 0; i < 3; i++) await account.signIn('rider@mail.com', 'wrong1234');
    expect(account.snapshot.error).toBe('The email or password is wrong.');
    await account.signIn('rider@mail.com', 'ride2work');
    expect(account.snapshot.error).toBeNull();
    expect(account.snapshot.status).toBe('approved');
  });

  it('does not count a dropped connection as a wrong password', async () => {
    approved('rider@mail.com', 'ride2work');
    const { account } = await load();
    fb.online = false;
    for (let i = 0; i < 6; i++) await account.signIn('rider@mail.com', 'ride2work');
    fb.online = true;
    await account.signIn('rider@mail.com', 'ride2work');
    expect(account.snapshot.error).toBeNull();
  });

  it('sends a password link at most once a minute', async () => {
    approved('rider@mail.com', 'ride2work');
    const { account } = await load();
    await account.resetPassword('rider@mail.com');
    await account.resetPassword('rider@mail.com');
    expect(account.snapshot.error).toMatch(/Please wait/);
    expect(fb.resetSends).toBe(1);
  });

  it('turns guest sign-in off', async () => {
    const { account } = await load();
    account.start();
    await settle();
    await account.refresh();
    expect(guest).toHaveBeenLastCalledWith(false);
  });
});
