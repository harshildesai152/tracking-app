/**
 * Sharing a timeline (an activity or a route, as GPX) with a friend, phone to phone (added in build 82).
 *
 * Friends are added by email invite, and only once the friend accepts can timelines be sent.
 * Each timeline is locked on the sender's phone with a key that only the two phones can work out
 * (X25519 key agreement, then XChaCha20-Poly1305), so the database only ever holds unreadable
 * bytes, for at most 7 days. The friend's phone saves the timeline and deletes it from the
 * database. No network code here: the app passes the keys and random bytes in.
 */
import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { x25519 } from '@noble/curves/ed25519.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';

/** Invites and timelines not picked up within this time are deleted. */
export const SHARE_TTL_MS = 7 * 24 * 3_600_000;
/** The biggest locked timeline the database takes, in base64 characters (the rules check the same). */
export const SHARE_MAX_CHARS = 2_000_000;
export const SHARE_NAME_MAX = 40;

export type RandomBytes = (n: number) => Uint8Array;

/* ------------------------------------------------------------------ */
/* Base64 and text, without relying on what the phone's engine has     */
/* ------------------------------------------------------------------ */

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function toBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]!;
    const b = bytes[i + 1];
    const c = bytes[i + 2];
    const n = (a << 16) | ((b ?? 0) << 8) | (c ?? 0);
    out += B64[(n >> 18) & 63]! + B64[(n >> 12) & 63]!;
    out += b === undefined ? '=' : B64[(n >> 6) & 63]!;
    out += c === undefined ? '=' : B64[n & 63]!;
  }
  return out;
}

export function fromBase64(s: string): Uint8Array {
  const clean = s.replace(/=+$/, '');
  if (!/^[A-Za-z0-9+/]*$/.test(clean) || clean.length % 4 === 1) throw new Error('Not base64.');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let bits = 0;
  let value = 0;
  let o = 0;
  for (const ch of clean) {
    value = (value << 6) | B64.indexOf(ch);
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[o++] = (value >> bits) & 255;
    }
  }
  return out;
}

/** UTF-8 by hand: not every phone's JavaScript engine has TextEncoder and TextDecoder. */
export function utf8(s: string): Uint8Array {
  const out: number[] = [];
  for (const ch of s) {
    const c = ch.codePointAt(0)!;
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return Uint8Array.from(out);
}

export function fromUtf8(b: Uint8Array): string {
  let out = '';
  let i = 0;
  const cont = (k: number) => {
    const v = b[i + k];
    if (v === undefined || (v & 0xc0) !== 0x80) throw new Error('Not UTF-8.');
    return v & 63;
  };
  while (i < b.length) {
    const a = b[i]!;
    let c: number;
    let n: number;
    if (a < 0x80) [c, n] = [a, 1];
    else if ((a & 0xe0) === 0xc0) [c, n] = [((a & 31) << 6) | cont(1), 2];
    else if ((a & 0xf0) === 0xe0) [c, n] = [((a & 15) << 12) | (cont(1) << 6) | cont(2), 3];
    else if ((a & 0xf8) === 0xf0) [c, n] = [((a & 7) << 18) | (cont(1) << 12) | (cont(2) << 6) | cont(3), 4];
    else throw new Error('Not UTF-8.');
    out += String.fromCodePoint(c);
    i += n;
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Invites                                                            */
/* ------------------------------------------------------------------ */

/**
 * The database key for invites to an email: lower case, with dots as commas (dots can't be in a
 * key). The rules work out the same key from the signed-in email, so only its owner can read it.
 * Null for an email that can't be a key.
 */
export function inviteKey(email: string): string | null {
  const s = email.trim().toLowerCase();
  if (!s || s.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) return null;
  if (/[#$[\]/,\u0000-\u001f\u007f]/.test(s)) return null;
  return s.replace(/\./g, ',');
}

/** A friend's display name, kept short and on one line. */
export function cleanShareName(name: string | null | undefined, fallback: string): string {
  const s = (name ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, SHARE_NAME_MAX);
  return s || fallback.slice(0, SHARE_NAME_MAX);
}

/* ------------------------------------------------------------------ */
/* Keys and locking                                                   */
/* ------------------------------------------------------------------ */

export interface ShareKeyPair {
  /** Stays on this phone, in its encrypted storage. */
  secret: string;
  /** Goes to friends, so they can lock timelines for this phone. */
  pub: string;
}

export function newShareKeys(random: RandomBytes): ShareKeyPair {
  const secret = random(32);
  if (secret.length !== 32) throw new Error('No random bytes.');
  return { secret: toBase64(secret), pub: toBase64(x25519.getPublicKey(secret)) };
}

/** A public key as the database keeps it: 32 bytes in base64. */
export function validPub(pub: unknown): pub is string {
  if (typeof pub !== 'string' || pub.length !== 44) return false;
  try {
    return fromBase64(pub).length === 32;
  } catch {
    return false;
  }
}

/** A share's id: random, so it says nothing about the timeline. */
export function newShareId(random: RandomBytes): string {
  return toBase64(random(15)).replace(/\+/g, '-').replace(/\//g, '_');
}

export interface SharedTimeline {
  v: 1;
  /** The activity or route name. */
  name: string;
  /** The timeline as a GPX document. */
  gpx: string;
  kind: 'activity' | 'route';
  sport?: string;
  sentAt: number;
}

export interface Sealed {
  /** Nonce, base64. */
  n: string;
  /** Locked bytes, base64. */
  c: string;
}

interface Who {
  /** This phone's secret key. */
  mySecret: string;
  /** The friend's public key. */
  theirPub: string;
  /** Sender's account id. */
  from: string;
  /** Receiver's account id. */
  to: string;
  /** The share's id. */
  id: string;
}

function keyFor(w: Who): Uint8Array {
  const shared = x25519.getSharedSecret(fromBase64(w.mySecret), fromBase64(w.theirPub));
  return hkdf(sha256, shared, utf8(`timeline:${w.id}`), utf8('tracking-app timeline v1'), 32);
}

/** Binds the locked bytes to who sent them, to whom and under which id, so they can't be moved. */
function aadFor(w: Who): Uint8Array {
  return utf8(`${w.from}>${w.to}:${w.id}`);
}

export function sealTimeline(t: SharedTimeline, w: Who, random: RandomBytes): Sealed {
  const nonce = random(24);
  if (nonce.length !== 24) throw new Error('No random bytes.');
  const c = xchacha20poly1305(keyFor(w), nonce, aadFor(w)).encrypt(utf8(JSON.stringify(t)));
  return { n: toBase64(nonce), c: toBase64(c) };
}

/** Unlocks and checks a timeline. Throws when it was changed, is for someone else, or isn't a timeline. */
export function openTimeline(s: Sealed, w: Who): SharedTimeline {
  const nonce = fromBase64(s.n);
  if (nonce.length !== 24) throw new Error('This timeline is damaged.');
  let text: string;
  try {
    text = fromUtf8(xchacha20poly1305(keyFor(w), nonce, aadFor(w)).decrypt(fromBase64(s.c)));
  } catch {
    throw new Error('This timeline could not be unlocked.');
  }
  const raw = JSON.parse(text) as Partial<SharedTimeline>;
  if (raw.v !== 1 || typeof raw.gpx !== 'string' || typeof raw.name !== 'string' || (raw.kind !== 'activity' && raw.kind !== 'route')) {
    throw new Error('This is not a timeline.');
  }
  return {
    v: 1,
    name: raw.name.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 120) || 'Shared timeline',
    gpx: raw.gpx,
    kind: raw.kind,
    ...(typeof raw.sport === 'string' ? { sport: raw.sport } : {}),
    sentAt: typeof raw.sentAt === 'number' ? raw.sentAt : 0,
  };
}
