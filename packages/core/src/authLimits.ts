/**
 * Limits on sign-in tries, new accounts and emailed links, kept on the phone.
 *
 * Firebase has its own limits on its servers. These stop someone from guessing passwords or
 * sending link after link through the app itself, and they survive an app restart because the
 * state is saved. All functions are pure: they take the saved state and return a new one.
 */

/** Wrong passwords allowed for one email before the app makes the person wait. */
export const SIGNIN_FREE_TRIES_PER_EMAIL = 5;
/** Wrong passwords allowed on this phone, across all emails, before it makes the person wait. */
export const SIGNIN_FREE_TRIES_PER_PHONE = 10;
/** The first wait, doubled for every further wrong try. */
export const SIGNIN_FIRST_WAIT_MS = 30_000;
/** The longest wait. */
export const SIGNIN_MAX_WAIT_MS = 15 * 60_000;
/** Wrong tries are forgotten after this long without another one. */
export const SIGNIN_FORGET_MS = 60 * 60_000;

export interface FailCount {
  n: number;
  /** Time of the newest wrong try. */
  at: number;
  /** No more tries before this time. */
  until: number;
}

export interface AuthLimits {
  /** Keyed by a short hash of the email, so the emails themselves are not kept. */
  emails: Record<string, FailCount>;
  phone: FailCount;
  /** Times of recent sends, by kind (new account, verify link, reset link). */
  sends: Record<string, number[]>;
}

export function emptyAuthLimits(): AuthLimits {
  return { emails: {}, phone: { n: 0, at: 0, until: 0 }, sends: {} };
}

/** Reads saved limits, ignoring anything that does not look right. */
export function parseAuthLimits(raw: unknown): AuthLimits {
  const out = emptyAuthLimits();
  if (!raw || typeof raw !== 'object') return out;
  const r = raw as Partial<AuthLimits>;
  const count = (v: unknown): FailCount | null => {
    const c = v as Partial<FailCount> | null;
    if (!c || typeof c !== 'object') return null;
    const n = Number(c.n);
    const at = Number(c.at);
    const until = Number(c.until);
    if (!Number.isFinite(n) || !Number.isFinite(at) || !Number.isFinite(until) || n < 0) return null;
    return { n: Math.floor(n), at, until };
  };
  if (r.emails && typeof r.emails === 'object') {
    for (const [k, v] of Object.entries(r.emails)) {
      const c = count(v);
      if (c && /^[a-z0-9]{1,16}$/.test(k)) out.emails[k] = c;
    }
  }
  out.phone = count(r.phone) ?? out.phone;
  if (r.sends && typeof r.sends === 'object') {
    for (const [k, v] of Object.entries(r.sends)) {
      if (Array.isArray(v)) out.sends[k] = v.map(Number).filter((t) => Number.isFinite(t)).slice(-20);
    }
  }
  return out;
}

/** A short, stable hash of an email, so the saved limits hold no email address. */
export function emailKey(email: string): string {
  let h = 0x811c9dc5;
  const s = email.trim().toLowerCase();
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

function fresh(c: FailCount | undefined, now: number): FailCount {
  if (!c || now - c.at > SIGNIN_FORGET_MS) return { n: 0, at: 0, until: 0 };
  return c;
}

function waitFor(over: number): number {
  return Math.min(SIGNIN_MAX_WAIT_MS, SIGNIN_FIRST_WAIT_MS * 2 ** Math.max(0, over - 1));
}

/** How long the person must wait before trying this email again, in ms (0 means go ahead). */
export function signInWait(limits: AuthLimits, email: string, now: number): number {
  const e = limits.emails[emailKey(email)];
  const until = Math.max(e?.until ?? 0, limits.phone.until);
  return Math.max(0, until - now);
}

/** Notes a wrong password and sets the wait once the free tries are used up. */
export function recordSignInFail(limits: AuthLimits, email: string, now: number): AuthLimits {
  const key = emailKey(email);
  const e = fresh(limits.emails[key], now);
  const p = fresh(limits.phone, now);
  const en = e.n + 1;
  const pn = p.n + 1;
  const emails = { ...limits.emails, [key]: { n: en, at: now, until: en >= SIGNIN_FREE_TRIES_PER_EMAIL ? now + waitFor(en - SIGNIN_FREE_TRIES_PER_EMAIL + 1) : 0 } };
  // Keeps the list short: drops emails whose tries are long forgotten.
  for (const [k, v] of Object.entries(emails)) if (now - v.at > SIGNIN_FORGET_MS && v.until < now) delete emails[k];
  return {
    ...limits,
    emails,
    phone: { n: pn, at: now, until: pn >= SIGNIN_FREE_TRIES_PER_PHONE ? now + waitFor(pn - SIGNIN_FREE_TRIES_PER_PHONE + 1) : 0 },
  };
}

/** A right password clears the tries for that email and for the phone. */
export function recordSignInOk(limits: AuthLimits, email: string): AuthLimits {
  const emails = { ...limits.emails };
  delete emails[emailKey(email)];
  return { ...limits, emails, phone: { n: 0, at: 0, until: 0 } };
}

export interface SendRule {
  /** Shortest time between two sends. */
  gapMs: number;
  /** Most sends within the window. */
  max: number;
  windowMs: number;
}

export const SEND_RULES = {
  /** New accounts made on this phone. */
  signup: { gapMs: 0, max: 3, windowMs: 60 * 60_000 },
  /** "Send the link again" for the email confirmation. */
  verify: { gapMs: 60_000, max: 5, windowMs: 60 * 60_000 },
  /** Links to set a new password. */
  reset: { gapMs: 60_000, max: 5, windowMs: 60 * 60_000 },
} satisfies Record<string, SendRule>;

/** How long to wait before the next send of this kind, in ms (0 means go ahead). */
export function sendWait(limits: AuthLimits, kind: string, rule: SendRule, now: number): number {
  const times = (limits.sends[kind] ?? []).filter((t) => t <= now && now - t < rule.windowMs).sort((a, b) => a - b);
  let wait = 0;
  const last = times[times.length - 1];
  if (last !== undefined && rule.gapMs > 0) wait = Math.max(wait, last + rule.gapMs - now);
  if (times.length >= rule.max) wait = Math.max(wait, times[times.length - rule.max]! + rule.windowMs - now);
  return Math.max(0, wait);
}

export function recordSend(limits: AuthLimits, kind: string, rule: SendRule, now: number): AuthLimits {
  const times = (limits.sends[kind] ?? []).filter((t) => t <= now && now - t < rule.windowMs);
  return { ...limits, sends: { ...limits.sends, [kind]: [...times, now].slice(-20) } };
}

/** "30 seconds", "2 minutes": how long a wait is, rounded up. */
export function waitWords(ms: number): string {
  const s = Math.max(1, Math.ceil(ms / 1000));
  if (s < 60) return `${s} second${s === 1 ? '' : 's'}`;
  const m = Math.ceil(s / 60);
  return `${m} minute${m === 1 ? '' : 's'}`;
}

/** Longest email the database accepts. */
export const EMAIL_MAX = 120;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;
export const ACCOUNT_NAME_MAX = 40;

/** A trimmed, lower-case email, or null when it does not look like one. */
export function cleanEmail(input: string): string | null {
  const s = input.trim().toLowerCase();
  if (!s || s.length > EMAIL_MAX) return null;
  // One @, something before it, a dot in the part after it, and no spaces or control characters.
  if (!/^[^\s@\u0000-\u001f]+@[^\s@\u0000-\u001f]+\.[^\s@\u0000-\u001f]+$/.test(s)) return null;
  return s;
}

/** What is wrong with a new password, in plain words, or null when it is fine. */
export function passwordProblem(pw: string): string | null {
  if (pw.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`;
  if (pw.length > PASSWORD_MAX) return `Use at most ${PASSWORD_MAX} characters.`;
  if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) return 'Use at least one letter and one number.';
  return null;
}
