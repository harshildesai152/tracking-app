/**
 * Live group ride: the parts that do not depend on a phone or a server.
 *
 * Two links carry the same positions: Online (Firebase, any distance) and
 * Nearby (phone to phone, about 100 m). Everything here is shared by both:
 * the group code, the position message, the merge that keeps the newest
 * position per rider and joins trails, smoothing for the map, and the
 * encryption used on the Nearby link.
 */
import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { destination, haversine } from './geo';
import type { LatLng } from './types';

/* ------------------------------------------------------------------ */
/* Limits                                                             */
/* ------------------------------------------------------------------ */

/** Letters and digits that are easy to read aloud and type (no 0, 1, I, L, O). */
export const GROUP_CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const GROUP_CODE_LENGTH = 8;
export const GROUP_MAX_MEMBERS = 8;
/** A group is deleted at the latest this long after it was made. */
/** Build 103: groups last until the leader ends them or everyone leaves (10 years as a ceiling). */
export const GROUP_TTL_MS = 3650 * 24 * 60 * 60 * 1000;
/** How often a position is sent on each link. */
export const GROUP_SEND_ONLINE_MS = 3000;
export const GROUP_SEND_NEARBY_MS = 2000;
export const GROUP_SEND_LOW_BATTERY_MS = 10_000;
/** Battery level (0 to 1) under which sending slows down. */
export const GROUP_LOW_BATTERY = 0.15;
/** A Nearby message is passed on by at most this many phones. */
export const GROUP_MAX_HOPS = 2;
/** Trail thinning: keep a point when this much time or distance has passed. */
export const GROUP_TRAIL_EVERY_MS = 10_000;
/** Each rider shares at most this many trail points per group (about 5 hours at one every 10 s). */
export const GROUP_TRAIL_MAX_POINTS = 2000;
export const GROUP_TRAIL_EVERY_M = 25;
/** Trail points kept per rider on the phone. */
export const GROUP_TRAIL_MAX = 4000;
/** Freshness of a rider's dot. */
export const GROUP_LIVE_MS = 10_000;
export const GROUP_STALE_MS = 60_000;
export const GROUP_NAME_MAX = 24;

/** One colour per member, in join order. Picked to stay apart from route colours. */
export const RIDER_COLORS: readonly string[] = [
  '#1E88E5',
  '#E53935',
  '#8E24AA',
  '#FB8C00',
  '#00897B',
  '#D81B60',
  '#3949AB',
  '#6D4C41',
];

export function riderColor(index: number): string {
  const n = RIDER_COLORS.length;
  return RIDER_COLORS[((Math.floor(index) % n) + n) % n]!;
}

function hsl(hex: string): { h: number; s: number; l: number } | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1]!, 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s, l };
}

/** Build 101: true when two line colours are hard to tell apart on the map (similar hue and lightness). */
export function colorsClash(a: string, b: string): boolean {
  const x = hsl(a);
  const y = hsl(b);
  if (!x || !y) return a.toLowerCase() === b.toLowerCase();
  if (x.s < 0.2 || y.s < 0.2) return Math.abs(x.l - y.l) < 0.15 && x.s < 0.2 && y.s < 0.2;
  const dh = Math.min(Math.abs(x.h - y.h), 360 - Math.abs(x.h - y.h));
  return dh < 30 && Math.abs(x.l - y.l) < 0.3;
}

/**
 * Build 101: colours for the other riders, by slot, so that none is close to your own line colour
 * or to another rider's. A rider keeps their usual colour unless it clashes; then the next free one
 * in the list is used. Same slots and own colour give the same answer on every call.
 */
export function groupColors(slots: readonly number[], own: string | null | undefined): Map<number, string> {
  const out = new Map<number, string>();
  const used: string[] = own ? [own] : [];
  for (const slot of [...new Set(slots)].sort((a, b) => a - b)) {
    const usual = riderColor(slot);
    let pick = usual;
    if (used.some((u) => colorsClash(u, usual))) {
      let found = false;
      for (let k = 1; k < RIDER_COLORS.length; k++) {
        const c = riderColor(slot + k);
        if (!used.some((u) => colorsClash(u, c))) {
          pick = c;
          found = true;
          break;
        }
      }
      // With many riders every colour may be near another; then at least don't repeat one.
      if (!found && used.includes(usual)) pick = RIDER_COLORS.find((c) => !used.includes(c)) ?? usual;
    }
    out.set(slot, pick);
    used.push(pick);
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Group code                                                         */
/* ------------------------------------------------------------------ */

/**
 * Makes a new group code. `random` must return numbers in [0, 1); pass a
 * cryptographic source where the platform has one.
 */
export function generateGroupCode(random: () => number = Math.random): string {
  let out = '';
  for (let i = 0; i < GROUP_CODE_LENGTH; i++) {
    const r = random();
    const idx = Math.min(GROUP_CODE_ALPHABET.length - 1, Math.max(0, Math.floor(r * GROUP_CODE_ALPHABET.length)));
    out += GROUP_CODE_ALPHABET[idx];
  }
  return out;
}

/** Turns what a rider typed or pasted into a code, or null when it can't be one. */
export function normalizeGroupCode(input: string | null | undefined): string | null {
  if (!input) return null;
  const s = input.toUpperCase().replace(/[\s\-_.]/g, '');
  if (s.length !== GROUP_CODE_LENGTH) return null;
  for (const ch of s) if (!GROUP_CODE_ALPHABET.includes(ch)) return null;
  return s;
}

/** K7QM4TZP becomes K7QM-4TZP. */
export function formatGroupCode(code: string): string {
  const half = Math.floor(code.length / 2);
  return `${code.slice(0, half)}-${code.slice(half)}`;
}

/** A display name kept short and on one line. */
export function cleanRiderName(name: string | null | undefined, fallback = 'Rider'): string {
  const s = (name ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  return (s || fallback).slice(0, GROUP_NAME_MAX);
}

/* ------------------------------------------------------------------ */
/* Positions                                                          */
/* ------------------------------------------------------------------ */

export type GroupLink = 'online' | 'nearby';

export interface GroupPosition extends LatLng {
  /** Anonymous rider id (the Firebase user id). */
  rider: string;
  /** Goes up with every fix this rider sends. Newest wins. */
  seq: number;
  /** Phone time of the fix, ms since the epoch. */
  t: number;
  speed?: number | null;
  heading?: number | null;
  accuracy?: number | null;
  /** Build 97: the rider paused their recording. Nothing more is sent until they resume. */
  paused?: boolean;
}

/** The compact form sent on both links. */
export interface WirePosition {
  s: number;
  la: number;
  lo: number;
  t: number;
  sp?: number;
  hd?: number;
  ac?: number;
  /** Build 97: 1 when the rider paused their recording. */
  pa?: 1;
}

const RIDER_ID = /^[A-Za-z0-9_-]{1,64}$/;

export function isRiderId(id: unknown): id is string {
  return typeof id === 'string' && RIDER_ID.test(id);
}

function finite(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function round(v: number, places: number): number {
  const f = 10 ** places;
  return Math.round(v * f) / f;
}

/**
 * The next sequence number. It is at least the phone time in ms, so it keeps
 * going up even after the app restarts mid-ride.
 */
export function nextSeq(last: number, now: number): number {
  return Math.max(Math.floor(last) + 1, Math.floor(now));
}

export function toWire(p: GroupPosition): WirePosition {
  const w: WirePosition = { s: p.seq, la: round(p.lat, 6), lo: round(p.lon, 6), t: Math.round(p.t) };
  if (finite(p.speed) && p.speed >= 0) w.sp = round(p.speed, 1);
  if (finite(p.heading) && p.heading >= 0) w.hd = Math.round(p.heading) % 360;
  if (finite(p.accuracy) && p.accuracy >= 0) w.ac = Math.round(p.accuracy);
  if (p.paused) w.pa = 1;
  return w;
}

/** Reads a position someone else sent. Anything malformed gives null. */
export function fromWire(rider: unknown, w: unknown): GroupPosition | null {
  if (!isRiderId(rider) || !w || typeof w !== 'object') return null;
  const o = w as Record<string, unknown>;
  const { s, la, lo, t } = o;
  if (!finite(s) || !Number.isInteger(s) || s < 0) return null;
  if (!finite(la) || la < -90 || la > 90) return null;
  if (!finite(lo) || lo < -180 || lo > 180) return null;
  if (!finite(t) || t <= 0) return null;
  const p: GroupPosition = { rider, seq: s, lat: la, lon: lo, t };
  if (finite(o.sp) && o.sp >= 0 && o.sp < 150) p.speed = o.sp;
  if (finite(o.hd) && o.hd >= 0 && o.hd < 360) p.heading = o.hd;
  if (finite(o.ac) && o.ac >= 0) p.accuracy = o.ac;
  if (o.pa === 1) p.paused = true;
  return p;
}

/* ------------------------------------------------------------------ */
/* Merge                                                              */
/* ------------------------------------------------------------------ */

export interface RiderTrack {
  rider: string;
  latest: GroupPosition | null;
  /** Thinned trail in sequence order. */
  trail: GroupPosition[];
  /** How the newest position arrived. */
  via: GroupLink;
  /** When this phone last heard anything from the rider, its own clock. */
  heardAt: number;
}

export type GroupState = Readonly<Record<string, RiderTrack>>;

function findSeq(trail: readonly GroupPosition[], seq: number): { found: boolean; index: number } {
  let lo = 0;
  let hi = trail.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    const s = trail[mid]!.seq;
    if (s === seq) return { found: true, index: mid };
    if (s < seq) lo = mid + 1;
    else hi = mid;
  }
  return { found: false, index: lo };
}

function closeTo(a: GroupPosition, b: GroupPosition): boolean {
  return Math.abs(a.t - b.t) < GROUP_TRAIL_EVERY_MS && haversine(a, b) < GROUP_TRAIL_EVERY_M;
}

/**
 * Adds a point to a trail in sequence order. Duplicates are ignored, and a
 * point too close in time and distance to its neighbour is skipped, except
 * the newest point, which always joins so the line reaches the dot.
 */
export function insertTrailPoint(trail: readonly GroupPosition[], p: GroupPosition): GroupPosition[] {
  const { found, index } = findSeq(trail, p.seq);
  if (found) return trail as GroupPosition[];
  const prev = trail[index - 1];
  const next = trail[index];
  const isNewest = next === undefined;
  if (isNewest && prev && trail.length >= 2) {
    // The last point was the previous "newest". Drop it if it now sits too
    // close to the one before it, so the trail stays thin.
    const beforePrev = trail[index - 2]!;
    if (closeTo(beforePrev, prev)) {
      const out = trail.slice(0, index - 1);
      out.push(p);
      return capTrail(out);
    }
  }
  if (!isNewest && ((prev && closeTo(prev, p)) || closeTo(p, next))) return trail as GroupPosition[];
  const out = trail.slice();
  out.splice(index, 0, p);
  return capTrail(out);
}

function capTrail(t: GroupPosition[]): GroupPosition[] {
  return t.length > GROUP_TRAIL_MAX ? t.slice(t.length - GROUP_TRAIL_MAX) : t;
}

export interface ApplyResult {
  state: GroupState;
  /** True when the rider's newest position moved forward. */
  advanced: boolean;
  /** True when anything at all changed (trail backfill included). */
  changed: boolean;
}

/**
 * Takes in one position from either link. The highest sequence number per
 * rider is the newest; the same fix arriving twice changes nothing.
 */
export function applyPosition(state: GroupState, p: GroupPosition, via: GroupLink, receivedAt: number): ApplyResult {
  const cur = state[p.rider];
  if (!cur) {
    const track: RiderTrack = { rider: p.rider, latest: p, trail: [p], via, heardAt: receivedAt };
    return { state: { ...state, [p.rider]: track }, advanced: true, changed: true };
  }
  const advanced = !cur.latest || p.seq > cur.latest.seq;
  const trail = insertTrailPoint(cur.trail, p);
  if (!advanced && trail === cur.trail) {
    if (receivedAt > cur.heardAt && cur.latest && p.seq === cur.latest.seq) {
      // Same newest fix heard again (for example on the other link): only "heard" moves.
      return { state: { ...state, [p.rider]: { ...cur, heardAt: receivedAt } }, advanced: false, changed: true };
    }
    return { state, advanced: false, changed: false };
  }
  const next: RiderTrack = {
    rider: p.rider,
    latest: advanced ? p : cur.latest,
    trail,
    via: advanced ? via : cur.via,
    heardAt: Math.max(cur.heardAt, receivedAt),
  };
  return { state: { ...state, [p.rider]: next }, advanced, changed: true };
}

/** A rider within this of where they have been standing is treated as standing still. */
export const GROUP_STILL_M = 25;
/** Phone GPS can land this many times its own accuracy away while you stand still. */
export const GROUP_STILL_ACCURACY_X = 1.5;
/** The most the still circle grows to, so a bad fix cannot hide a real move for long. */
export const GROUP_STILL_MAX_M = 75;
/**
 * Added in build 81: a point whose speed is known and below this is the rider standing still,
 * however far GPS wander moved it, so it starts no new piece of line.
 */
export const GROUP_STILL_MPS = 0.3;
/** At or above this speed the newest point joins the line, so it reaches a moving rider. */
export const GROUP_MOVING_MPS = 1.2;

function stillSlack(p: GroupPosition): number {
  const acc = finite(p.accuracy) ? p.accuracy : 0;
  return Math.max(GROUP_STILL_M, Math.min(acc * GROUP_STILL_ACCURACY_X, GROUP_STILL_MAX_M));
}

/**
 * The trail as it should be drawn. Phone GPS wanders 10 to 50 m while you stand still, and drawing
 * every fix makes a parked rider look like they moved. Fixes close to where the rider has been
 * standing are folded into one point (their average). A move is drawn only once two fixes in a row
 * land outside that circle, so one stray fix draws nothing. The newest point still joins the line
 * when the rider is moving, so the line reaches their dot.
 */
export function trailForMap(trail: readonly GroupPosition[]): LatLng[] {
  const out: LatLng[] = [];
  let centre: LatLng = { lat: 0, lon: 0 };
  let n = 0;
  let pending: GroupPosition[] = [];
  const begin = (p: GroupPosition) => {
    out.push({ lat: p.lat, lon: p.lon });
    centre = { lat: p.lat, lon: p.lon };
    n = 1;
  };
  for (const p of trail) {
    if (n === 0) {
      begin(p);
      continue;
    }
    if (finite(p.speed) && p.speed < GROUP_STILL_MPS && haversine(centre, p) < 100) {
      // Standing still by the rider's own speed: wander adds nothing to the line.
      pending = [];
      continue;
    }
    if (haversine(centre, p) < stillSlack(p)) {
      n = Math.min(n + 1, 20);
      centre = { lat: centre.lat + (p.lat - centre.lat) / n, lon: centre.lon + (p.lon - centre.lon) / n };
      pending = [];
      continue;
    }
    pending.push(p);
    if (pending.length < 2) continue;
    // Leaving: the spot the rider stood at is drawn at its average, then the way out.
    if (n > 1) out[out.length - 1] = centre;
    const last = pending[pending.length - 1]!;
    for (const q of pending.slice(0, -1)) out.push({ lat: q.lat, lon: q.lon });
    pending = [];
    begin(last);
  }
  const last = trail[trail.length - 1];
  const end = out[out.length - 1];
  if (last && end && (last.speed ?? 0) >= GROUP_MOVING_MPS && haversine(end, last) >= 1) out.push({ lat: last.lat, lon: last.lon });
  return out;
}

/** A gap this long between two of a rider's positions starts a new piece of line (build 89). */
export const GROUP_TRAIL_GAP_MS = 120_000;
/** Faster than this between two positions is a GPS jump, not travel. */
export const GROUP_TRAIL_MAX_MPS = 70;
/** Positions rougher than this (a first network fix, say) are left out of the line. */
export const GROUP_TRAIL_MAX_ACCURACY_M = 100;

/**
 * The trail split where the rider wasn't heard for a while or jumped, so an old spot is never
 * joined to the newest one by a long straight line. Each piece is cleaned like trailForMap, and
 * pieces too short to draw are left out.
 */
export function trailLinesForMap(trail: readonly GroupPosition[]): LatLng[][] {
  const pieces: GroupPosition[][] = [];
  let cur: GroupPosition[] = [];
  for (const p of trail) {
    if (finite(p.accuracy) && p.accuracy > GROUP_TRAIL_MAX_ACCURACY_M) continue;
    const prev = cur[cur.length - 1];
    if (prev) {
      const dt = (p.t - prev.t) / 1000;
      const d = haversine(prev, p);
      if (dt * 1000 > GROUP_TRAIL_GAP_MS || (dt > 0 ? d / dt > GROUP_TRAIL_MAX_MPS : d > 200)) {
        pieces.push(cur);
        cur = [];
      }
    }
    cur.push(p);
  }
  if (cur.length) pieces.push(cur);
  return pieces.map((x) => trailForMap(x)).filter((l) => l.length >= 2);
}

export function removeRider(state: GroupState, rider: string): GroupState {
  if (!(rider in state)) return state;
  const { [rider]: _gone, ...rest } = state;
  return rest;
}

/* ------------------------------------------------------------------ */
/* Freshness and smoothing                                            */
/* ------------------------------------------------------------------ */

export type RiderFreshness = 'live' | 'stale' | 'lost';

/**
 * How old a rider's newest position is, by this phone's clock. The rider's
 * own fix time is trusted only up to the moment it was heard.
 */
export function riderAgeMs(track: RiderTrack, now: number): number {
  if (!track.latest) return Infinity;
  const fixAt = Math.min(track.latest.t, track.heardAt);
  return Math.max(0, now - fixAt);
}

export function riderFreshness(track: RiderTrack, now: number): RiderFreshness {
  const age = riderAgeMs(track, now);
  if (age < GROUP_LIVE_MS) return 'live';
  if (age < GROUP_STALE_MS) return 'stale';
  return 'lost';
}

/** "now", "25 s ago", "4 min ago", "2 h ago". */
export function lastSeenText(ageMs: number): string {
  if (!Number.isFinite(ageMs)) return 'not seen yet';
  const s = Math.floor(ageMs / 1000);
  if (s < 5) return 'now';
  if (s < 60) return `${s} s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ago`;
  return `${Math.floor(m / 60)} h ago`;
}

/**
 * Where a moving rider probably is now, carried forward from their last fix
 * by speed and heading for at most `maxMs`. Slow or old fixes stay put.
 */
export function predictPosition(p: GroupPosition, ageMs: number, maxMs = 8000): LatLng {
  const speed = p.speed ?? 0;
  if (!finite(p.heading) || !finite(speed) || speed < 1 || ageMs <= 0) return { lat: p.lat, lon: p.lon };
  const dt = Math.min(ageMs, maxMs) / 1000;
  return destination(p, p.heading, speed * dt);
}

/** A point part way from `a` to `b` (f from 0 to 1), for gliding a dot. */
export function glide(a: LatLng, b: LatLng, f: number): LatLng {
  const k = Math.min(1, Math.max(0, f));
  let dLon = b.lon - a.lon;
  if (dLon > 180) dLon -= 360;
  if (dLon < -180) dLon += 360;
  let lon = a.lon + dLon * k;
  if (lon > 180) lon -= 360;
  if (lon < -180) lon += 360;
  return { lat: a.lat + (b.lat - a.lat) * k, lon };
}

/* ------------------------------------------------------------------ */
/* Nearby encryption                                                  */
/* ------------------------------------------------------------------ */

// Small UTF-8 helpers, so this works the same on every JavaScript engine.
const enc = {
  encode(str: string): Uint8Array {
    const out: number[] = [];
    for (const ch of str) {
      const c = ch.codePointAt(0)!;
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
      else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return Uint8Array.from(out);
  },
};
const dec = {
  decode(b: Uint8Array): string {
    let s = '';
    for (let i = 0; i < b.length; ) {
      const x = b[i]!;
      let c: number;
      if (x < 0x80) c = b[i++]!;
      else if (x >= 0xf0) c = ((x & 7) << 18) | ((b[i + 1]! & 63) << 12) | ((b[i + 2]! & 63) << 6) | (b[(i += 4) - 1]! & 63);
      else if (x >= 0xe0) c = ((x & 15) << 12) | ((b[i + 1]! & 63) << 6) | (b[(i += 3) - 1]! & 63);
      else c = ((x & 31) << 6) | (b[(i += 2) - 1]! & 63);
      s += String.fromCodePoint(c);
    }
    return s;
  },
};
const KEY_SALT = enc.encode('tracking-app/group-ride/v1');

/** The 32-byte key every member derives from the group code. */
export function deriveGroupKey(code: string): Uint8Array {
  return hkdf(sha256, enc.encode(code), KEY_SALT, enc.encode('nearby-positions'), 32);
}

/**
 * A short public label for a group, so phones of one group can find each
 * other without showing the code. It changes with the code.
 */
export function groupTag(code: string): string {
  const h = hkdf(sha256, enc.encode(code), KEY_SALT, enc.encode('nearby-tag'), 6);
  return bytesToBase64Url(h);
}

function nonceFor(rider: string, seq: number): Uint8Array {
  // Unique per rider and fix, so a key never sees the same nonce twice.
  return sha256(enc.encode(`${rider}:${seq}`)).slice(0, 24);
}

/** Encrypts one position for the Nearby link. */
export function sealPosition(key: Uint8Array, p: GroupPosition): string {
  const nonce = nonceFor(p.rider, p.seq);
  const body = enc.encode(JSON.stringify({ r: p.rider, ...toWire(p) }));
  const ct = xchacha20poly1305(key, nonce).encrypt(body);
  const out = new Uint8Array(nonce.length + ct.length);
  out.set(nonce, 0);
  out.set(ct, nonce.length);
  return bytesToBase64Url(out);
}

/** Opens a sealed position, or null when it was made with another key or changed. */
export function openPosition(key: Uint8Array, sealed: string): GroupPosition | null {
  try {
    const raw = base64UrlToBytes(sealed);
    if (!raw || raw.length < 24 + 16) return null;
    const nonce = raw.slice(0, 24);
    const pt = xchacha20poly1305(key, nonce).decrypt(raw.slice(24));
    const o = JSON.parse(dec.decode(pt)) as Record<string, unknown>;
    const p = fromWire(o.r, o);
    if (!p) return null;
    // The nonce must match the rider and fix inside, so a message can't be replayed as another.
    const want = nonceFor(p.rider, p.seq);
    for (let i = 0; i < 24; i++) if (want[i] !== nonce[i]) return null;
    return p;
  } catch {
    return null;
  }
}

/** A Nearby frame: the hop count in the clear, then the sealed position. */
export function makeNearbyFrame(sealed: string, hop: number): string {
  return `${Math.max(0, Math.floor(hop))}.${sealed}`;
}

export function parseNearbyFrame(frame: string): { hop: number; sealed: string } | null {
  const dot = frame.indexOf('.');
  if (dot < 1 || dot > 2) return null;
  const hop = Number(frame.slice(0, dot));
  if (!Number.isInteger(hop) || hop < 0 || hop > GROUP_MAX_HOPS) return null;
  const sealed = frame.slice(dot + 1);
  return sealed ? { hop, sealed } : null;
}

/* ------------------------------------------------------------------ */
/* Base64url without Buffer (Hermes has none)                          */
/* ------------------------------------------------------------------ */

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

export function bytesToBase64Url(bytes: Uint8Array): string {
  let out = '';
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = (bytes[i]! << 16) | (bytes[i + 1]! << 8) | bytes[i + 2]!;
    out += B64[(n >> 18) & 63]! + B64[(n >> 12) & 63]! + B64[(n >> 6) & 63]! + B64[n & 63]!;
  }
  const rest = bytes.length - i;
  if (rest === 1) {
    const n = bytes[i]! << 16;
    out += B64[(n >> 18) & 63]! + B64[(n >> 12) & 63]!;
  } else if (rest === 2) {
    const n = (bytes[i]! << 16) | (bytes[i + 1]! << 8);
    out += B64[(n >> 18) & 63]! + B64[(n >> 12) & 63]! + B64[(n >> 6) & 63]!;
  }
  return out;
}

export function base64UrlToBytes(s: string): Uint8Array | null {
  if (s.length % 4 === 1) return null;
  const out = new Uint8Array(Math.floor((s.length * 3) / 4));
  let buf = 0;
  let bits = 0;
  let j = 0;
  for (const ch of s) {
    const v = B64.indexOf(ch);
    if (v < 0) return null;
    buf = (buf << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[j++] = (buf >> bits) & 0xff;
    }
  }
  return out.slice(0, j);
}
