/**
 * Sharing timelines with friends (added in build 82). See packages/core/src/timelineShare.ts for
 * how a timeline is locked, and firebase/database.rules.json for who may read and write what.
 *
 *   shareInvites/EMAIL_KEY/FROM_UID   an invite to that email, readable only by its owner
 *   shareFriends/UID/FRIEND_UID       your friends: name, email and their public key
 *   shareBox/TO_UID/ID                a locked timeline waiting for the friend, at most 7 days
 *
 * Nothing here runs until the person opens Friends or a timeline arrives for a signed-in account.
 * A received timeline is saved on the phone as a route to follow, then deleted from the database.
 */
import { FITNESS_SPEED_FACTOR } from '@tracking/db';
import {
  SHARE_MAX_CHARS,
  SHARE_TTL_MS,
  cleanShareName,
  inviteKey,
  newShareId,
  newShareKeys,
  openTimeline,
  parseGpx,
  primaryLine,
  sealTimeline,
  serializeGpx,
  validPub,
  waitWords,
  type GpxDocument,
  type ShareKeyPair,
  type SharedTimeline,
  type Sport,
} from '@tracking/core';
import { getRandomBytes } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import Storage from 'expo-sqlite/kv-store';
import { get, onValue, ref, remove, serverTimestamp, set, update, type Unsubscribe } from 'firebase/database';
import { account } from './account';
import { getRepos } from './db';
import { firebaseServices } from './groupOnline';
import { routeFromLine } from './importLine';

export interface Friend {
  uid: string;
  name: string;
  email: string;
  pub: string;
}

export interface Invite {
  from: string;
  name: string;
  email: string;
  pub: string;
  at: number;
}

export interface Received {
  id: string;
  name: string;
  from: string;
  at: number;
  routeId: string | null;
  error?: string;
}

/** Build 91: a friend's invite to join their group ride, straight in the app. */
export interface GroupInvite {
  from: string;
  name: string;
  code: string;
  expiresAt: number;
}

export interface SentInvite {
  email: string;
  key: string;
  at: number;
}

export interface ShareState {
  /** Signed in with a confirmed email account, so sharing can be used. */
  ready: boolean;
  friends: Friend[];
  invites: Invite[];
  sent: SentInvite[];
  received: Received[];
  groupInvites: GroupInvite[];
  busy: boolean;
  error: string | null;
  notice: string | null;
}

const SENT_INVITES = 'share.sentInvites';
const SENT_SHARES = 'share.sentShares';
const RECEIVED = 'share.received';
const INVITE_LIMIT = 'share.inviteTimes';

function readJson<T>(key: string, fallback: T): T {
  try {
    const v = JSON.parse(Storage.getItemSync(key) ?? 'null') as T | null;
    return v ?? fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, v: unknown) {
  try {
    Storage.setItemSync(key, JSON.stringify(v));
  } catch {
    // kept in memory only
  }
}

let state: ShareState = {
  ready: false,
  friends: [],
  invites: [],
  sent: readJson<SentInvite[]>(SENT_INVITES, []),
  received: readJson<Received[]>(RECEIVED, []),
  groupInvites: [],
  busy: false,
  error: null,
  notice: null,
};
const listeners = new Set<() => void>();
function setState(patch: Partial<ShareState>) {
  state = { ...state, ...patch };
  for (const l of listeners) l();
}

/** The signed-in email account that may share, or null. The database rules check the same. */
function me(): { uid: string; email: string } | null {
  const a = account.snapshot;
  if (!a.available || !a.email || !a.verified || !a.uid) return null;
  if (a.loginRequired && !a.admin && a.status !== 'approved') return null;
  try {
    const u = firebaseServices().auth.currentUser;
    if (!u || u.isAnonymous || !u.email || !u.emailVerified || u.uid !== a.uid) return null;
    return { uid: u.uid, email: u.email };
  } catch {
    return null;
  }
}

/** This phone's keys for the account, made once and kept in the phone's encrypted storage. */
async function myKeys(uid: string): Promise<{ keys: ShareKeyPair; fresh: boolean }> {
  const name = `share_keys_${uid.replace(/[^A-Za-z0-9._-]/g, '_')}`;
  const saved = await SecureStore.getItemAsync(name).catch(() => null);
  if (saved) {
    try {
      const k = JSON.parse(saved) as ShareKeyPair;
      if (typeof k.secret === 'string' && validPub(k.pub)) return { keys: k, fresh: false };
    } catch {
      // made again below
    }
  }
  const keys = newShareKeys((n) => getRandomBytes(n));
  await SecureStore.setItemAsync(name, JSON.stringify(keys));
  return { keys, fresh: true };
}

async function myName(email: string): Promise<string> {
  try {
    const s = await (await getRepos()).settings.getAll();
    return cleanShareName(s.profileName, email.split('@')[0] ?? 'Friend');
  } catch {
    return cleanShareName(null, email.split('@')[0] ?? 'Friend');
  }
}

function errText(e: unknown): string {
  const code = String((e as { code?: string })?.code ?? (e as Error)?.message ?? '').toLowerCase();
  if (code.includes('permission') || code.includes('denied')) return 'That was not allowed. Make sure your account is approved and your email is confirmed.';
  if (code.includes('network') || code.includes('offline') || code.includes('timeout')) return 'No connection. Check your internet and try again.';
  return (e as Error)?.message || 'Something went wrong. Try again.';
}

function friendFrom(uid: string, v: unknown): Friend | null {
  const o = v as Partial<Friend> | null;
  if (!o || typeof o !== 'object' || typeof o.email !== 'string' || !validPub(o.pub)) return null;
  return { uid, name: cleanShareName(o.name, o.email), email: o.email, pub: o.pub };
}

function inviteFrom(from: string, v: unknown): Invite | null {
  const o = v as Partial<Invite> | null;
  if (!o || typeof o !== 'object' || typeof o.email !== 'string' || !validPub(o.pub) || typeof o.at !== 'number') return null;
  return { from, name: cleanShareName(o.name, o.email), email: o.email, pub: o.pub, at: o.at };
}

let watching: { uid: string; stop: Unsubscribe[] } | null = null;

/**
 * Build 94: the group invite listener is kept apart and started again when it stops. Firebase drops a
 * listener for good when a read is refused (for example before the new rules were published), so
 * before this a phone saw no invites until the app was closed and opened again.
 */
let groupInviteWatch: { uid: string; stop: Unsubscribe } | null = null;
let groupInviteRetry: ReturnType<typeof setTimeout> | null = null;
function armGroupInvites(uid: string) {
  if (groupInviteWatch?.uid === uid) return;
  groupInviteWatch?.stop();
  const { db } = firebaseServices();
  const stop = onValue(
    ref(db, `groupInvites/${uid}`),
    (snap) => {
      const v = (snap.val() ?? {}) as Record<string, { name?: unknown; code?: unknown; expiresAt?: unknown }>;
      const now = Date.now();
      const groupInvites: GroupInvite[] = [];
      for (const [from, i] of Object.entries(v)) {
        const ok = typeof i?.code === 'string' && /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{8}$/.test(i.code) && typeof i.expiresAt === 'number' && i.expiresAt > now;
        if (!ok) void remove(ref(db, `groupInvites/${uid}/${from}`)).catch(() => {});
        else groupInvites.push({ from, name: cleanShareName(typeof i.name === 'string' ? i.name : null, 'A friend'), code: i.code as string, expiresAt: i.expiresAt as number });
      }
      setState({ groupInvites });
    },
    () => {
      // Refused or dropped: listen again in 30 seconds, or sooner when sync runs.
      if (groupInviteWatch?.stop === stop) groupInviteWatch = null;
      if (groupInviteRetry) clearTimeout(groupInviteRetry);
      groupInviteRetry = setTimeout(() => {
        groupInviteRetry = null;
        timelineShare.sync();
      }, 30_000);
    },
  );
  groupInviteWatch = { uid, stop };
}
let syncing = false;

export const timelineShare = {
  get snapshot() {
    return state;
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },

  clearMessages() {
    setState({ error: null, notice: null });
  },

  /**
   * Starts or stops listening for invites, friends and timelines to match the signed-in account.
   * Called when the app opens, comes back, and when the account changes.
   */
  sync() {
    const who = me();
    if (!who) {
      watching?.stop.forEach((s) => s());
      watching = null;
      groupInviteWatch?.stop();
      groupInviteWatch = null;
      if (state.ready || state.friends.length || state.invites.length || state.groupInvites.length) setState({ ready: false, friends: [], invites: [], groupInvites: [] });
      return;
    }
    if (!state.ready) setState({ ready: true });
    if (watching?.uid !== who.uid) {
      watching?.stop.forEach((s) => s());
      const { db } = firebaseServices();
      const key = inviteKey(who.email);
      const stop: Unsubscribe[] = [];
      stop.push(
        onValue(
          ref(db, `shareFriends/${who.uid}`),
          (snap) => {
            const v = (snap.val() ?? {}) as Record<string, unknown>;
            const friends = Object.entries(v)
              .map(([uid, f]) => friendFrom(uid, f))
              .filter((f): f is Friend => !!f)
              .sort((a, b) => a.name.localeCompare(b.name));
            setState({ friends });
            void timelineShare.publishKeys();
          },
          () => {},
        ),
      );
      if (key) {
        stop.push(
          onValue(
            ref(db, `shareInvites/${key}`),
            (snap) => {
              const v = (snap.val() ?? {}) as Record<string, unknown>;
              const now = Date.now();
              const all = Object.entries(v).map(([from, i]) => inviteFrom(from, i) ?? { from, at: 0 });
              // Invites that waited 7 days (or don't look right) are deleted by the person they were for.
              for (const i of all) if (!('pub' in i) || now - i.at >= SHARE_TTL_MS) void remove(ref(db, `shareInvites/${key}/${i.from}`)).catch(() => {});
              const invites = all.filter((i): i is Invite => 'pub' in i && now - i.at < SHARE_TTL_MS && i.from !== who.uid);
              setState({ invites });
            },
            () => {},
          ),
        );
      }
      stop.push(
        onValue(
          ref(db, `shareBox/${who.uid}`),
          (snap) => {
            if (snap.exists()) void timelineShare.receive();
          },
          () => {},
        ),
      );
      watching = { uid: who.uid, stop };
    }
    armGroupInvites(who.uid);
    void timelineShare.cleanup();
  },

  /** Puts this phone's current public key into each friend's list, after the keys were made anew. */
  async publishKeys() {
    const who = me();
    if (!who) return;
    const { keys, fresh } = await myKeys(who.uid);
    const flag = `share.published.${who.uid}`;
    if (!fresh && Storage.getItemSync(flag) === keys.pub) return;
    const { db } = firebaseServices();
    const name = await myName(who.email);
    const patch: Record<string, unknown> = {};
    for (const f of state.friends) patch[`shareFriends/${f.uid}/${who.uid}`] = { name, email: who.email, pub: keys.pub, at: serverTimestamp() };
    try {
      if (Object.keys(patch).length) await update(ref(db), patch);
      Storage.setItemSync(flag, keys.pub);
    } catch {
      // tried again next time
    }
  },

  async invite(email: string) {
    const who = me();
    if (!who) return setState({ error: 'Sign in with a confirmed email account first.' });
    const key = inviteKey(email);
    if (!key) return setState({ error: 'That email address does not look right.', notice: null });
    if (key === inviteKey(who.email)) return setState({ error: 'That is your own email.', notice: null });
    if (state.friends.some((f) => inviteKey(f.email) === key)) return setState({ error: 'You are already friends.', notice: null });
    const now = Date.now();
    const times = readJson<number[]>(INVITE_LIMIT, []).filter((t) => now - t < 3_600_000);
    if (times.length >= 10) return setState({ error: `You can send 10 invites an hour. Try again in ${waitWords(times[0]! + 3_600_000 - now)}.`, notice: null });
    setState({ busy: true, error: null, notice: null });
    try {
      const { keys } = await myKeys(who.uid);
      const { db } = firebaseServices();
      await set(ref(db, `shareInvites/${key}/${who.uid}`), { name: await myName(who.email), email: who.email, pub: keys.pub, at: serverTimestamp() });
      writeJson(INVITE_LIMIT, [...times, now]);
      const sent = [...state.sent.filter((s) => s.key !== key), { email: email.trim().toLowerCase(), key, at: now }];
      writeJson(SENT_INVITES, sent);
      setState({ sent, notice: `Invite sent. Your friend sees it in Friends after signing in with ${email.trim().toLowerCase()}.` });
    } catch (e) {
      setState({ error: errText(e) });
    } finally {
      setState({ busy: false });
    }
  },

  async cancelInvite(s: SentInvite) {
    const who = me();
    const sent = state.sent.filter((x) => x.key !== s.key);
    writeJson(SENT_INVITES, sent);
    setState({ sent });
    if (who) await remove(ref(firebaseServices().db, `shareInvites/${s.key}/${who.uid}`)).catch(() => {});
  },

  async accept(i: Invite) {
    const who = me();
    const key = who ? inviteKey(who.email) : null;
    if (!who || !key) return;
    setState({ busy: true, error: null, notice: null });
    try {
      const { keys } = await myKeys(who.uid);
      const { db } = firebaseServices();
      // One change: both friend records and the invite gone, so it can't half happen.
      await update(ref(db), {
        [`shareFriends/${who.uid}/${i.from}`]: { name: i.name, email: i.email, pub: i.pub, at: serverTimestamp() },
        [`shareFriends/${i.from}/${who.uid}`]: { name: await myName(who.email), email: who.email, pub: keys.pub, at: serverTimestamp() },
        [`shareInvites/${key}/${i.from}`]: null,
      });
      Storage.setItemSync(`share.published.${who.uid}`, keys.pub);
      setState({ notice: `You and ${i.name} can now send each other timelines.` });
    } catch (e) {
      setState({ error: errText(e) });
    } finally {
      setState({ busy: false });
    }
  },

  async decline(i: Invite) {
    const who = me();
    const key = who ? inviteKey(who.email) : null;
    if (!who || !key) return;
    await remove(ref(firebaseServices().db, `shareInvites/${key}/${i.from}`)).catch((e) => setState({ error: errText(e) }));
  },

  async removeFriend(f: Friend) {
    const who = me();
    if (!who) return;
    try {
      await update(ref(firebaseServices().db), { [`shareFriends/${who.uid}/${f.uid}`]: null, [`shareFriends/${f.uid}/${who.uid}`]: null });
    } catch (e) {
      setState({ error: errText(e) });
    }
  },

  /** Invites a friend to the group ride you are in (build 91). They see it on their Group page. */
  async inviteToGroup(f: Friend, code: string, expiresAt: number, name: string): Promise<boolean> {
    const who = me();
    if (!who) {
      setState({ error: 'Sign in with a confirmed email account first.' });
      return false;
    }
    try {
      const until = Math.min(expiresAt, Date.now() + 24 * 3_600_000 - 60_000);
      await set(ref(firebaseServices().db, `groupInvites/${f.uid}/${who.uid}`), { code, name: cleanShareName(name, 'A friend'), at: serverTimestamp(), expiresAt: until });
      setState({ notice: `Invited ${f.name}. They see it on their Group page.`, error: null });
      return true;
    } catch (e) {
      setState({ error: errText(e) });
      return false;
    }
  },

  async dismissGroupInvite(i: GroupInvite) {
    const who = me();
    if (!who) return;
    await remove(ref(firebaseServices().db, `groupInvites/${who.uid}/${i.from}`)).catch(() => {});
  },

  /** Locks a timeline for one friend and leaves it in the box for their phone to pick up. */
  async send(f: Friend, doc: GpxDocument, kind: 'activity' | 'route', sport?: Sport): Promise<boolean> {
    const who = me();
    if (!who) {
      setState({ error: 'Sign in with a confirmed email account first.' });
      return false;
    }
    setState({ busy: true, error: null, notice: null });
    try {
      const { keys } = await myKeys(who.uid);
      const id = newShareId((n) => getRandomBytes(n));
      const t: SharedTimeline = { v: 1, name: doc.name || 'Shared timeline', gpx: serializeGpx(doc), kind, ...(sport ? { sport } : {}), sentAt: Date.now() };
      const sealed = sealTimeline(t, { mySecret: keys.secret, theirPub: f.pub, from: who.uid, to: f.uid, id }, (n) => getRandomBytes(n));
      if (sealed.c.length > SHARE_MAX_CHARS) throw new Error('This timeline is too long to send. Try a shorter one, or share it as a GPX file.');
      // A little under 7 days, so a phone clock that runs ahead still passes the database's check.
      const expiresAt = Date.now() + SHARE_TTL_MS - 3_600_000;
      await set(ref(firebaseServices().db, `shareBox/${f.uid}/${id}`), { from: who.uid, at: serverTimestamp(), expiresAt, n: sealed.n, c: sealed.c });
      const sent = [...readJson<Array<{ to: string; id: string; expiresAt: number }>>(SENT_SHARES, []), { to: f.uid, id, expiresAt }].slice(-200);
      writeJson(SENT_SHARES, sent);
      setState({ notice: `Sent to ${f.name}. It waits up to 7 days for their phone, then it's deleted.` });
      return true;
    } catch (e) {
      setState({ error: errText(e) });
      return false;
    } finally {
      setState({ busy: false });
    }
  },

  /** Picks up timelines from friends, saves each as a route on this phone, then deletes it from the database. */
  async receive() {
    const who = me();
    if (!who || syncing) return;
    syncing = true;
    try {
      const { db } = firebaseServices();
      const snap = await get(ref(db, `shareBox/${who.uid}`));
      const box = (snap.val() ?? {}) as Record<string, { from?: unknown; expiresAt?: unknown; n?: unknown; c?: unknown; at?: unknown }>;
      const { keys } = await myKeys(who.uid);
      const repos = await getRepos();
      const settings = await repos.settings.getAll();
      let received = state.received;
      for (const [id, item] of Object.entries(box)) {
        if (received.some((r) => r.id === id)) {
          await remove(ref(db, `shareBox/${who.uid}/${id}`)).catch(() => {});
          continue;
        }
        const from = typeof item.from === 'string' ? item.from : '';
        const friend = state.friends.find((f) => f.uid === from) ?? friendFrom(from, (await get(ref(db, `shareFriends/${who.uid}/${from}`)).catch(() => null))?.val());
        const expired = typeof item.expiresAt !== 'number' || item.expiresAt < Date.now();
        let rec: Received;
        if (!friend || expired || typeof item.n !== 'string' || typeof item.c !== 'string') {
          rec = { id, name: 'Shared timeline', from: friend?.name ?? 'Someone', at: Date.now(), routeId: null, error: friend ? 'It had run out of time.' : 'It came from someone who is not your friend.' };
        } else {
          try {
            const t = openTimeline({ n: item.n, c: item.c }, { mySecret: keys.secret, theirPub: friend.pub, from, to: who.uid, id });
            const line = primaryLine(parseGpx(t.gpx));
            if (line.length < 2) throw new Error('It had no line to follow.');
            const sport = (t.sport as Sport | undefined) ?? settings.defaultSport;
            const r = await routeFromLine(line, { name: t.name, sport, source: 'imported', description: `Shared by ${friend.name}`, lookUpElevation: false, speedFactor: FITNESS_SPEED_FACTOR[settings.fitnessLevel] });
            const routeId = await repos.routes.create(r);
            rec = { id, name: t.name, from: friend.name, at: Date.now(), routeId };
          } catch (e) {
            rec = { id, name: 'Shared timeline', from: friend.name, at: Date.now(), routeId: null, error: `It could not be opened: ${(e as Error).message} Ask ${friend.name} to send it again.` };
          }
        }
        received = [rec, ...received].slice(0, 50);
        writeJson(RECEIVED, received);
        setState({ received, notice: rec.routeId ? `${rec.from} sent you ${rec.name}. It's saved in your routes.` : state.notice });
        // Saved on this phone (or not usable): either way it leaves the database now.
        await remove(ref(db, `shareBox/${who.uid}/${id}`)).catch(() => {});
      }
    } catch {
      // tried again when the app comes back
    } finally {
      syncing = false;
    }
  },

  /** Deletes this phone's invites and timelines that waited 7 days without being picked up. */
  async cleanup() {
    const who = me();
    if (!who) return;
    const { db } = firebaseServices();
    const now = Date.now();
    const shares = readJson<Array<{ to: string; id: string; expiresAt: number }>>(SENT_SHARES, []);
    const keep = shares.filter((s) => s.expiresAt > now);
    for (const s of shares.filter((x) => x.expiresAt <= now)) await remove(ref(db, `shareBox/${s.to}/${s.id}`)).catch(() => {});
    if (keep.length !== shares.length) writeJson(SENT_SHARES, keep);
    const old = state.sent.filter((s) => now - s.at >= SHARE_TTL_MS);
    for (const s of old) await remove(ref(db, `shareInvites/${s.key}/${who.uid}`)).catch(() => {});
    if (old.length) {
      const sent = state.sent.filter((s) => now - s.at < SHARE_TTL_MS);
      writeJson(SENT_INVITES, sent);
      setState({ sent });
    }
  },
};

/** The timeline waiting to be sent from an activity or route page, picked up by the Friends screen. */
let outgoing: { doc: GpxDocument; kind: 'activity' | 'route'; sport?: Sport } | null = null;
export function setOutgoing(o: typeof outgoing) {
  outgoing = o;
}
export function takeOutgoing() {
  return outgoing;
}
