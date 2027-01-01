/**
 * The Online link of a live group ride: Firebase Realtime Database with
 * anonymous sign-in. Nothing here runs until a rider starts or joins a group.
 *
 * Data layout (see firebase/database.rules.json for who may read and write):
 *   groups/CODE/meta            owner, createdAt, expiresAt, locked
 *   groups/CODE/slots/0..7      uid holding each of the 8 places
 *   groups/CODE/members/UID     name, slot, role, joinedAt
 *   groups/CODE/presence/UID    online, at
 *   groups/CODE/live/UID        newest position (wire form) + by, at
 *   groups/CODE/trail/UID/SEQ   thinned trail points
 */
import {
  GROUP_MAX_MEMBERS,
  GROUP_TRAIL_MAX_POINTS,
  GROUP_TTL_MS,
  cleanRiderName,
  fromWire,
  generateGroupCode,
  normalizeGroupCode,
  toWire,
  type GroupPosition,
} from '@tracking/core';
import Constants from 'expo-constants';
import { getApp, getApps, initializeApp, type FirebaseApp, type FirebaseOptions } from 'firebase/app';
import * as FirebaseAuth from 'firebase/auth';
import { authStorage } from './authStorage';
import {
  getDatabase,
  get,
  goOffline,
  goOnline,
  onChildAdded,
  onChildChanged,
  onChildRemoved,
  onDisconnect,
  onValue,
  ref,
  serverTimestamp,
  set,
  update,
  type Database,
  type DataSnapshot,
  type Unsubscribe,
} from 'firebase/database';

/* ------------------------------------------------------------------ */
/* Setup                                                              */
/* ------------------------------------------------------------------ */

const CONFIG_KEYS = ['apiKey', 'authDomain', 'databaseURL', 'projectId', 'storageBucket', 'messagingSenderId', 'appId'] as const;

/** The Firebase settings baked into this build, or null when the build has none. */
export function onlineConfig(): FirebaseOptions | null {
  const raw = (Constants.expoConfig?.extra as { firebase?: Record<string, unknown> } | undefined)?.firebase;
  if (!raw || typeof raw !== 'object') return null;
  const out: Record<string, string> = {};
  for (const k of CONFIG_KEYS) {
    const v = raw[k];
    if (typeof v === 'string' && v) out[k] = v;
  }
  return out.apiKey && out.databaseURL && out.projectId && out.appId ? (out as FirebaseOptions) : null;
}

export function isOnlineAvailable(): boolean {
  return onlineConfig() !== null;
}

let appRef: FirebaseApp | null = null;
let authRef: FirebaseAuth.Auth | null = null;
let dbRef: Database | null = null;

/** The app's Firebase sign-in and database. Also used by the account screens. */
export function firebaseServices(): { auth: FirebaseAuth.Auth; db: Database } {
  if (authRef && dbRef) return { auth: authRef, db: dbRef };
  const config = onlineConfig();
  if (!config) throw new GroupOnlineError('not_set_up');
  appRef = getApps().length ? getApp() : initializeApp(config);
  // The React Native build of Firebase Auth keeps the sign-in with this storage,
  // so a rider keeps the same id when the app restarts mid-ride. It is the phone's encrypted storage.
  const rn = FirebaseAuth as unknown as {
    getReactNativePersistence?: (s: unknown) => FirebaseAuth.Persistence;
  };
  try {
    authRef = rn.getReactNativePersistence
      ? FirebaseAuth.initializeAuth(appRef, { persistence: rn.getReactNativePersistence(authStorage) })
      : FirebaseAuth.getAuth(appRef);
  } catch {
    // initializeAuth throws if it already ran (for example after a fast refresh).
    authRef = FirebaseAuth.getAuth(appRef);
  }
  dbRef = getDatabase(appRef);
  return { auth: authRef, db: dbRef };
}

export type GroupOnlineErrorCode =
  | 'not_set_up'
  | 'offline'
  | 'not_found'
  | 'locked'
  | 'expired'
  | 'full'
  | 'denied'
  | 'unknown';

export class GroupOnlineError extends Error {
  constructor(public readonly code: GroupOnlineErrorCode, cause?: unknown) {
    super(code);
    if (cause !== undefined) (this as { cause?: unknown }).cause = cause;
  }
}

function toError(e: unknown): GroupOnlineError {
  if (e instanceof GroupOnlineError) return e;
  const msg = String((e as { code?: string; message?: string })?.code ?? (e as Error)?.message ?? e).toLowerCase();
  if (msg.includes('permission') || msg.includes('denied')) return new GroupOnlineError('denied', e);
  if (msg.includes('network') || msg.includes('offline') || msg.includes('unavailable')) return new GroupOnlineError('offline', e);
  return new GroupOnlineError('unknown', e);
}

/**
 * Signs in anonymously and returns the rider id. Firebase removes anonymous
 * accounts that have been idle for 30 days; when that has happened the saved
 * sign-in no longer works, so we sign out and get a fresh id.
 */
let guestAllowed = true;

/** The account code turns hidden guest sign-ins off while the admin requires an approved account. */
export function setGuestSignInAllowed(allowed: boolean) {
  guestAllowed = allowed;
}

export async function ensureSignedIn(): Promise<string> {
  const { auth } = firebaseServices();
  await auth.authStateReady();
  const cur = auth.currentUser;
  if (cur) {
    try {
      await cur.getIdToken(true);
      return cur.uid;
    } catch (e) {
      const code = String((e as { code?: string })?.code ?? '');
      if (code.includes('network')) return cur.uid; // keep the id, it may still be valid
      await FirebaseAuth.signOut(auth).catch(() => undefined);
    }
  }
  // While an approved account is required, a guest sign-in would get nothing from the database anyway.
  if (!guestAllowed) throw new GroupOnlineError('denied');
  try {
    const cred = await FirebaseAuth.signInAnonymously(auth);
    return cred.user.uid;
  } catch (e) {
    throw toError(e);
  }
}

/* ------------------------------------------------------------------ */
/* Server time                                                        */
/* ------------------------------------------------------------------ */

let serverOffset = 0;
let offsetWatch: Unsubscribe | null = null;

function watchServerOffset(db: Database) {
  if (offsetWatch) return;
  offsetWatch = onValue(ref(db, '.info/serverTimeOffset'), (s) => {
    const v = s.val();
    if (typeof v === 'number' && Number.isFinite(v)) serverOffset = v;
  });
}

/** Phone time corrected to Firebase's clock. */
export function serverNow(): number {
  return Date.now() + serverOffset;
}

/* ------------------------------------------------------------------ */
/* Groups                                                             */
/* ------------------------------------------------------------------ */

export type MemberRole = 'rider' | 'viewer';

export interface GroupMeta {
  owner: string;
  createdAt: number;
  expiresAt: number;
  locked: boolean;
}

export interface GroupMember {
  uid: string;
  name: string;
  slot: number;
  role: MemberRole;
  joinedAt: number;
}

const groupPath = (code: string, sub = '') => `groups/${code}${sub ? `/${sub}` : ''}`;

function readMeta(v: unknown): GroupMeta | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  if (typeof o.owner !== 'string' || typeof o.createdAt !== 'number' || typeof o.expiresAt !== 'number') return null;
  return { owner: o.owner, createdAt: o.createdAt, expiresAt: o.expiresAt, locked: o.locked === true };
}

function readMember(uid: string, v: unknown): GroupMember | null {
  if (!v || typeof v !== 'object') return null;
  const o = v as Record<string, unknown>;
  const slot = Number(o.slot);
  if (typeof o.name !== 'string' || !Number.isInteger(slot) || slot < 0 || slot >= GROUP_MAX_MEMBERS) return null;
  return {
    uid,
    name: o.name,
    slot,
    role: o.role === 'viewer' ? 'viewer' : 'rider',
    joinedAt: typeof o.joinedAt === 'number' ? o.joinedAt : 0,
  };
}

function cryptoRandom(): () => number {
  const c = (globalThis as { crypto?: { getRandomValues?: (a: Uint32Array) => Uint32Array } }).crypto;
  if (c?.getRandomValues) {
    return () => {
      const a = new Uint32Array(1);
      c.getRandomValues!(a);
      return a[0]! / 0x1_0000_0000;
    };
  }
  return Math.random;
}

export interface Joined {
  code: string;
  uid: string;
  slot: number;
  role: MemberRole;
  owner: boolean;
}

/** Makes a new group with this rider as leader in place 0. */
export async function createGroup(name: string): Promise<Joined> {
  const uid = await ensureSignedIn();
  const { db } = firebaseServices();
  watchServerOffset(db);
  const random = cryptoRandom();
  // One group per person: a group this phone still leads (for example after a crash) ends first.
  await endOwnOpenGroup(db, uid);
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateGroupCode(random);
    try {
      const existing = await get(ref(db, groupPath(code, 'meta')));
      if (existing.exists()) continue;
      // An hour of margin under the 24-hour limit covers a phone clock that is off.
      const expiresAt = serverNow() + GROUP_TTL_MS - 3600_000;
      await update(ref(db), {
        [`groups/${code}/meta`]: { owner: uid, createdAt: serverTimestamp(), expiresAt, locked: false },
        [`groups/${code}/slots/0`]: uid,
        [`groups/${code}/members/${uid}`]: { name: cleanRiderName(name), slot: '0', role: 'rider', joinedAt: serverTimestamp() },
        // The record that this is the group you lead. The rules allow one open group per person.
        [`owners/${uid}`]: { code, expiresAt },
      });
      return { code, uid, slot: 0, role: 'rider', owner: true };
    } catch (e) {
      const err = toError(e);
      if (err.code !== 'denied') throw err;
      // A refusal is a code clash only if someone took this code in the moment since we looked.
      // Otherwise the database said no to the group itself (for example rules older than the app),
      // and trying other codes would only end in a vague error.
      const taken = await get(ref(db, groupPath(code, 'meta')))
        .then((s) => s.exists())
        .catch(() => false);
      if (!taken) throw err;
    }
  }
  throw new GroupOnlineError('unknown');
}

/** Joins a group by code, taking the first free place. */
export async function joinGroup(codeInput: string, name: string, role: MemberRole = 'rider'): Promise<Joined> {
  const code = normalizeGroupCode(codeInput);
  if (!code) throw new GroupOnlineError('not_found');
  const uid = await ensureSignedIn();
  const { db } = firebaseServices();
  watchServerOffset(db);
  let metaSnap: DataSnapshot;
  let slotsSnap: DataSnapshot;
  try {
    [metaSnap, slotsSnap] = await Promise.all([get(ref(db, groupPath(code, 'meta'))), get(ref(db, groupPath(code, 'slots')))]);
  } catch (e) {
    throw toError(e);
  }
  const meta = readMeta(metaSnap.val());
  if (!meta) throw new GroupOnlineError('not_found');
  if (meta.expiresAt <= serverNow()) throw new GroupOnlineError('expired');
  const slots = (slotsSnap.val() ?? {}) as Record<string, unknown>;
  // Already in this group (for example after reinstalling with the same id): keep the place.
  for (const [k, v] of Object.entries(slots)) {
    if (v === uid) {
      const mine = readMember(uid, (await get(ref(db, groupPath(code, `members/${uid}`)))).val());
      return { code, uid, slot: Number(k), role: mine?.role ?? role, owner: meta.owner === uid };
    }
  }
  if (meta.locked && meta.owner !== uid) throw new GroupOnlineError('locked');
  for (let i = 0; i < GROUP_MAX_MEMBERS; i++) {
    if (slots[String(i)] !== undefined) continue;
    try {
      await update(ref(db, groupPath(code)), {
        [`slots/${i}`]: uid,
        [`members/${uid}`]: { name: cleanRiderName(name), slot: String(i), role, joinedAt: serverTimestamp() },
      });
      return { code, uid, slot: i, role, owner: meta.owner === uid };
    } catch (e) {
      const err = toError(e);
      if (err.code !== 'denied') throw err;
      // Taken a moment ago, or the group just locked: try the next place.
    }
  }
  throw new GroupOnlineError('full');
}

/** Deletes this rider's positions and leaves the group. */
export async function leaveGroup(code: string): Promise<void> {
  const { auth, db } = firebaseServices();
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  try {
    await update(ref(db, groupPath(code)), { [`live/${uid}`]: null, [`trail/${uid}`]: null, [`presence/${uid}`]: null });
    const slots = ((await get(ref(db, groupPath(code, 'slots')))).val() ?? {}) as Record<string, unknown>;
    const mine = Object.entries(slots).filter(([, v]) => v === uid).map(([k]) => k);
    const out: Record<string, null> = { [`members/${uid}`]: null };
    for (const k of mine) out[`slots/${k}`] = null;
    await update(ref(db, groupPath(code)), out);
  } catch (e) {
    throw toError(e);
  }
}

/** The leader removes a member and their positions. */
export async function removeMember(code: string, uid: string): Promise<void> {
  const { db } = firebaseServices();
  try {
    const slots = ((await get(ref(db, groupPath(code, 'slots')))).val() ?? {}) as Record<string, unknown>;
    const out: Record<string, null> = { [`live/${uid}`]: null, [`trail/${uid}`]: null, [`members/${uid}`]: null };
    for (const [k, v] of Object.entries(slots)) if (v === uid) out[`slots/${k}`] = null;
    await update(ref(db, groupPath(code)), out);
  } catch (e) {
    throw toError(e);
  }
}

/** The leader ends the ride: the whole group and every position is deleted. */
export async function endGroup(code: string): Promise<void> {
  const { auth, db } = firebaseServices();
  try {
    const uid = auth.currentUser?.uid;
    const mine = uid ? await ownedCode(db, uid) : null;
    const out: Record<string, null> = { [`groups/${code}`]: null };
    if (uid && mine === code) out[`owners/${uid}`] = null;
    await update(ref(db), out);
  } catch (e) {
    throw toError(e);
  }
}

/** The code of the group this person leads, from their own record. Null when there is none. */
async function ownedCode(db: Database, uid: string): Promise<string | null> {
  try {
    const v = (await get(ref(db, `owners/${uid}/code`))).val();
    return typeof v === 'string' ? v : null;
  } catch {
    return null;
  }
}

/** Ends the group this person still leads, if it is open, and clears the record. */
async function endOwnOpenGroup(db: Database, uid: string): Promise<void> {
  const code = await ownedCode(db, uid);
  if (!code) return;
  try {
    const meta = readMeta((await get(ref(db, groupPath(code, 'meta')))).val());
    const out: Record<string, null> = { [`owners/${uid}`]: null };
    if (meta && meta.owner === uid && meta.expiresAt > serverNow()) out[`groups/${code}`] = null;
    await update(ref(db), out);
  } catch {
    // If this fails, creating the new group says why.
  }
}

/** Deletes a group the phone remembers if it has expired. Quietly does nothing otherwise. */
export async function deleteIfExpired(code: string): Promise<boolean> {
  try {
    const { db } = firebaseServices();
    await ensureSignedIn();
    const meta = readMeta((await get(ref(db, groupPath(code, 'meta')))).val());
    if (!meta) return true; // already gone
    if (meta.expiresAt > serverNow()) return false;
    await set(ref(db, groupPath(code)), null);
    return true;
  } catch {
    return false;
  }
}

export async function setLocked(code: string, locked: boolean): Promise<void> {
  const { db } = firebaseServices();
  try {
    await set(ref(db, groupPath(code, 'meta/locked')), locked);
  } catch (e) {
    throw toError(e);
  }
}

/* ------------------------------------------------------------------ */
/* Sending                                                            */
/* ------------------------------------------------------------------ */

/**
 * Sends a newest position. `p.rider` is normally this phone's rider; it can
 * be another member when this phone passes on a position heard nearby.
 */
export async function sendLive(code: string, p: GroupPosition): Promise<void> {
  const { auth, db } = firebaseServices();
  const by = auth.currentUser?.uid;
  if (!by) throw new GroupOnlineError('denied');
  await set(ref(db, groupPath(code, `live/${p.rider}`)), { ...toWire(p), by, at: serverTimestamp() });
}

/** Adds trail points (several riders allowed) in one write. */
export async function sendTrail(code: string, points: readonly GroupPosition[]): Promise<void> {
  if (!points.length) return;
  const { db } = firebaseServices();
  const out: Record<string, unknown> = {};
  for (const p of points) {
    // Keeps each rider's shared trail to GROUP_TRAIL_MAX_POINTS per group. Live positions carry on.
    const key = `${code}/${p.rider}`;
    const n = trailSent.get(key) ?? 0;
    if (n >= GROUP_TRAIL_MAX_POINTS) continue;
    trailSent.set(key, n + 1);
    const w = toWire(p);
    out[`trail/${p.rider}/${p.seq}`] = { la: w.la, lo: w.lo, t: w.t };
  }
  if (!Object.keys(out).length) return;
  await update(ref(db, groupPath(code)), out);
}

const trailSent = new Map<string, number>();

/** Build 103: asks the server itself whether this rider is still in the group. Throws when offline. */
export async function isMember(code: string, uid: string): Promise<boolean> {
  const { db } = firebaseServices();
  return (await get(ref(db, groupPath(code, `members/${uid}`)))).exists();
}

/** Build 103: a new recording starts this rider's shared line afresh, so a lasting group stays small. */
export async function clearMyTrail(code: string): Promise<void> {
  const { auth, db } = firebaseServices();
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  trailSent.delete(`${code}/${uid}`);
  await update(ref(db, groupPath(code)), { [`trail/${uid}`]: null });
}

/** Marks this rider online, and offline by the server if the connection drops. */
export async function markPresence(code: string): Promise<void> {
  const { auth, db } = firebaseServices();
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const r = ref(db, groupPath(code, `presence/${uid}`));
  await onDisconnect(r).set({ online: false, at: serverTimestamp() });
  await set(r, { online: true, at: serverTimestamp() });
}

/* ------------------------------------------------------------------ */
/* Listening                                                          */
/* ------------------------------------------------------------------ */

export interface GroupListener {
  meta?: (meta: GroupMeta | null) => void;
  members?: (members: GroupMember[]) => void;
  live?: (p: GroupPosition) => void;
  trail?: (p: GroupPosition) => void;
  presence?: (uid: string, online: boolean) => void;
  removed?: (uid: string) => void;
  /** Firebase connection state for this phone. */
  connected?: (online: boolean) => void;
  error?: (e: GroupOnlineError) => void;
}

/** Listens to a group. Returns a function that stops listening. */
export function listenGroup(code: string, l: GroupListener): () => void {
  const { db } = firebaseServices();
  watchServerOffset(db);
  const subs: Unsubscribe[] = [];
  const fail = (e: Error) => l.error?.(toError(e));

  // Build 103: after a time offline, read each rider's whole line again, so a friend's route from
  // while this phone had no internet shows as soon as it is back (points already here are skipped).
  let wasConnected: boolean | null = null;
  let riderIds: string[] = [];
  const catchUp = () => {
    for (const uid of riderIds) {
      void get(ref(db, groupPath(code, `trail/${uid}`)))
        .then((snap) => {
          snap.forEach((pt) => {
            const v = pt.val() as Record<string, unknown> | null;
            const p = v ? fromWire(uid, { ...v, s: Number(pt.key) }) : null;
            if (p) l.trail?.(p);
          });
        })
        .catch(() => {});
    }
  };
  subs.push(
    onValue(ref(db, '.info/connected'), (s) => {
      const on = s.val() === true;
      if (on && wasConnected === false) catchUp();
      wasConnected = on;
      l.connected?.(on);
    }),
  );
  subs.push(onValue(ref(db, groupPath(code, 'meta')), (s) => l.meta?.(readMeta(s.val())), fail));
  // Trails: one listener per member, so each trail downloads once.
  const riderSubs = new Map<string, Unsubscribe>();
  const syncTrails = (uids: readonly string[]) => {
    for (const uid of uids) {
      if (riderSubs.has(uid)) continue;
      riderSubs.set(
        uid,
        onChildAdded(ref(db, groupPath(code, `trail/${uid}`)), (pt) => {
          const v = pt.val() as Record<string, unknown> | null;
          const p = v ? fromWire(uid, { ...v, s: Number(pt.key) }) : null;
          if (p) l.trail?.(p);
        }),
      );
    }
    for (const [uid, off] of riderSubs) {
      if (!uids.includes(uid)) {
        off();
        riderSubs.delete(uid);
      }
    }
  };
  subs.push(
    onValue(
      ref(db, groupPath(code, 'members')),
      (s) => {
        const v = (s.val() ?? {}) as Record<string, unknown>;
        const list = Object.entries(v)
          .map(([uid, m]) => readMember(uid, m))
          .filter((m): m is GroupMember => m !== null)
          .sort((a, b) => a.slot - b.slot);
        riderIds = list.filter((m) => m.role === 'rider').map((m) => m.uid);
        syncTrails(riderIds);
        l.members?.(list);
      },
      fail,
    ),
  );
  const onLive = (s: DataSnapshot) => {
    const p = fromWire(s.key, s.val());
    if (p) l.live?.(p);
  };
  const liveRef = ref(db, groupPath(code, 'live'));
  subs.push(onChildAdded(liveRef, onLive, fail));
  subs.push(onChildChanged(liveRef, onLive, fail));
  subs.push(onChildRemoved(liveRef, (s) => s.key && l.removed?.(s.key), fail));

  subs.push(
    onValue(
      ref(db, groupPath(code, 'presence')),
      (s) => {
        const v = (s.val() ?? {}) as Record<string, { online?: unknown }>;
        for (const [uid, p] of Object.entries(v)) l.presence?.(uid, p?.online === true);
      },
      fail,
    ),
  );

  return () => {
    for (const u of subs) u();
    for (const u of riderSubs.values()) u();
    riderSubs.clear();
  };
}

/** Reads a group's details once. Null when the group no longer exists. */
export async function fetchMeta(code: string): Promise<GroupMeta | null> {
  const { db } = firebaseServices();
  try {
    const s = await get(ref(db, groupPath(code, 'meta')));
    return readMeta(s.val());
  } catch (e) {
    throw toError(e);
  }
}

/** Pauses or resumes the Firebase connection (for example to save battery). */
export function setOnlineConnection(on: boolean): void {
  if (!dbRef) return;
  if (on) goOnline(dbRef);
  else goOffline(dbRef);
}

/** This phone's rider id, if signed in. */
export function currentRiderId(): string | null {
  return authRef?.currentUser?.uid ?? null;
}
