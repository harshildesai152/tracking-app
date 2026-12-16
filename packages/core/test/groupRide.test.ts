import { describe, expect, it } from 'vitest';
import { destination, haversine } from '../src/geo';
import {
  GROUP_CODE_ALPHABET,
  GROUP_MAX_HOPS,
  GROUP_TRAIL_MAX,
  applyPosition,
  base64UrlToBytes,
  bytesToBase64Url,
  cleanRiderName,
  deriveGroupKey,
  formatGroupCode,
  fromWire,
  generateGroupCode,
  glide,
  groupTag,
  insertTrailPoint,
  lastSeenText,
  makeNearbyFrame,
  nextSeq,
  normalizeGroupCode,
  openPosition,
  parseNearbyFrame,
  predictPosition,
  removeRider,
  riderAgeMs,
  riderColor,
  riderFreshness,
  sealPosition,
  toWire,
  type GroupPosition,
  type GroupState,
} from '../src/groupRide';
import { ORIGIN } from './helpers';

function pos(rider: string, seq: number, metres = 0, t = 1_700_000_000_000 + seq * 1000, extra: Partial<GroupPosition> = {}): GroupPosition {
  const p = destination(ORIGIN, 90, metres);
  return { rider, seq, t, lat: p.lat, lon: p.lon, ...extra };
}

describe('group code', () => {
  it('makes 8 readable characters', () => {
    for (let i = 0; i < 50; i++) {
      const c = generateGroupCode();
      expect(c).toHaveLength(8);
      for (const ch of c) expect(GROUP_CODE_ALPHABET).toContain(ch);
    }
  });

  it('stays inside the alphabet even at the edges of the random source', () => {
    expect(generateGroupCode(() => 0)).toBe('22222222');
    expect(generateGroupCode(() => 0.999999999)).toBe('ZZZZZZZZ');
    expect(generateGroupCode(() => 1)).toBe('ZZZZZZZZ');
  });

  it('reads what people type or paste', () => {
    expect(normalizeGroupCode('k7qm-4tzp')).toBe('K7QM4TZP');
    expect(normalizeGroupCode(' K7QM 4TZP ')).toBe('K7QM4TZP');
    expect(normalizeGroupCode('K7QM4TZ')).toBeNull();
    expect(normalizeGroupCode('K7QM4TZ0')).toBeNull(); // 0 is not used
    expect(normalizeGroupCode('')).toBeNull();
    expect(normalizeGroupCode(null)).toBeNull();
  });

  it('formats with a dash', () => {
    expect(formatGroupCode('K7QM4TZP')).toBe('K7QM-4TZP');
  });

  it('cleans rider names', () => {
    expect(cleanRiderName('  Ravi\n Shah ')).toBe('Ravi Shah');
    expect(cleanRiderName('')).toBe('Rider');
    expect(cleanRiderName('x'.repeat(40))).toHaveLength(24);
  });

  it('gives every member a colour, wrapping after 8', () => {
    expect(riderColor(0)).toBe(riderColor(8));
    expect(riderColor(-1)).toBe(riderColor(7));
    expect(new Set([0, 1, 2, 3, 4, 5, 6, 7].map(riderColor)).size).toBe(8);
  });
});

describe('positions on the wire', () => {
  it('round trips', () => {
    const p = pos('uidA', 5, 100, undefined, { speed: 7.26, heading: 361.4 - 1, accuracy: 4.6 });
    const w = toWire(p);
    expect(w.hd).toBe(0);
    const back = fromWire('uidA', w)!;
    expect(back.seq).toBe(5);
    expect(haversine(back, p)).toBeLessThan(0.2);
    expect(back.speed).toBeCloseTo(7.3, 5);
    expect(back.accuracy).toBe(5);
  });

  it('rejects bad data', () => {
    const w = toWire(pos('uidA', 1));
    expect(fromWire('bad id!', w)).toBeNull();
    expect(fromWire('uidA', { ...w, la: 91 })).toBeNull();
    expect(fromWire('uidA', { ...w, lo: 'x' })).toBeNull();
    expect(fromWire('uidA', { ...w, s: 1.5 })).toBeNull();
    expect(fromWire('uidA', { ...w, t: 0 })).toBeNull();
    expect(fromWire('uidA', null)).toBeNull();
    expect(fromWire('uidA', { ...w, sp: -3 })!.speed).toBeUndefined();
  });

  it('keeps sequence numbers going up across a restart', () => {
    expect(nextSeq(0, 1_700_000_000_000)).toBe(1_700_000_000_000);
    expect(nextSeq(1_700_000_000_500, 1_700_000_000_000)).toBe(1_700_000_000_501);
  });
});

describe('merge', () => {
  it('keeps the newest per rider and ignores a copy from the other link', () => {
    let s: GroupState = {};
    let r = applyPosition(s, pos('A', 1, 0), 'online', 1000);
    expect(r.advanced).toBe(true);
    s = r.state;
    r = applyPosition(s, pos('A', 3, 60), 'nearby', 2000);
    expect(r.advanced).toBe(true);
    s = r.state;
    expect(s.A!.latest!.seq).toBe(3);
    expect(s.A!.via).toBe('nearby');
    // The same fix again on the other link: nothing new except "heard".
    r = applyPosition(s, pos('A', 3, 60), 'online', 2500);
    expect(r.advanced).toBe(false);
    expect(r.state.A!.via).toBe('nearby');
    expect(r.state.A!.heardAt).toBe(2500);
    // An older fix fills the trail but does not move the dot back.
    r = applyPosition(r.state, pos('A', 2, 30, 1_700_000_000_000 + 30_000), 'online', 3000);
    expect(r.advanced).toBe(false);
    expect(r.changed).toBe(true);
    expect(r.state.A!.latest!.seq).toBe(3);
    expect(r.state.A!.trail.map((p) => p.seq)).toEqual([1, 2, 3]);
  });

  it('returns the same state when nothing changes', () => {
    const s = applyPosition({}, pos('A', 1), 'online', 1000).state;
    const r = applyPosition(s, pos('A', 1), 'online', 500);
    expect(r.changed).toBe(false);
    expect(r.state).toBe(s);
  });

  it('thins the trail but always reaches the newest fix', () => {
    let trail: GroupPosition[] = [];
    // A fix every second, 3 m apart: only every 10 s or 25 m stays, plus the newest.
    for (let i = 0; i < 60; i++) trail = insertTrailPoint(trail, pos('A', i, i * 3));
    expect(trail.length).toBeGreaterThan(4);
    expect(trail.length).toBeLessThan(15);
    expect(trail[trail.length - 1]!.seq).toBe(59);
    expect(trail[0]!.seq).toBe(0);
    for (let i = 1; i < trail.length; i++) expect(trail[i]!.seq).toBeGreaterThan(trail[i - 1]!.seq);
  });

  it('joins a trail sent late after a signal gap', () => {
    let trail: GroupPosition[] = [pos('A', 0, 0, 0 + 1e12), pos('A', 100, 1000, 100_000 + 1e12)];
    for (let i = 10; i < 100; i += 10) trail = insertTrailPoint(trail, pos('A', i, i * 10, i * 1000 + 1e12));
    expect(trail.map((p) => p.seq)).toEqual([0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100]);
  });

  it('caps the trail length', () => {
    let trail: GroupPosition[] = [];
    for (let i = 0; i < GROUP_TRAIL_MAX + 50; i++) trail = insertTrailPoint(trail, pos('A', i, i * 30, 1e12 + i * 20_000));
    expect(trail.length).toBe(GROUP_TRAIL_MAX);
    expect(trail[trail.length - 1]!.seq).toBe(GROUP_TRAIL_MAX + 49);
  });

  it('removes a rider', () => {
    const s = applyPosition({}, pos('A', 1), 'online', 1).state;
    expect(removeRider(s, 'A')).toEqual({});
    expect(removeRider(s, 'B')).toBe(s);
  });
});

describe('freshness and smoothing', () => {
  it('ages by this phone clock and never trusts a fix from the future', () => {
    const s = applyPosition({}, pos('A', 1, 0, 50_000), 'online', 20_000).state;
    expect(riderAgeMs(s.A!, 25_000)).toBe(5000);
    expect(riderFreshness(s.A!, 25_000)).toBe('live');
    expect(riderFreshness(s.A!, 50_000)).toBe('stale');
    expect(riderFreshness(s.A!, 200_000)).toBe('lost');
  });

  it('describes last seen', () => {
    expect(lastSeenText(2000)).toBe('now');
    expect(lastSeenText(25_000)).toBe('25 s ago');
    expect(lastSeenText(4 * 60_000)).toBe('4 min ago');
    expect(lastSeenText(2 * 3600_000)).toBe('2 h ago');
    expect(lastSeenText(Infinity)).toBe('not seen yet');
  });

  it('carries a moving rider forward, for a limited time', () => {
    const p = pos('A', 1, 0, 1, { speed: 10, heading: 0 });
    expect(haversine(predictPosition(p, 3000), p)).toBeCloseTo(30, 0);
    expect(haversine(predictPosition(p, 60_000), p)).toBeCloseTo(80, 0);
    const still = pos('A', 1, 0, 1, { speed: 0.3, heading: 0 });
    expect(haversine(predictPosition(still, 3000), still)).toBe(0);
  });

  it('glides between two points, across the date line too', () => {
    const m = glide({ lat: 0, lon: 0 }, { lat: 2, lon: 2 }, 0.5);
    expect(m).toEqual({ lat: 1, lon: 1 });
    const d = glide({ lat: 0, lon: 179 }, { lat: 0, lon: -179 }, 0.5);
    expect(Math.abs(d.lon)).toBeCloseTo(180, 6);
    expect(glide({ lat: 0, lon: 0 }, { lat: 1, lon: 1 }, 2)).toEqual({ lat: 1, lon: 1 });
  });
});

describe('nearby encryption', () => {
  const key = deriveGroupKey('K7QM4TZP');

  it('opens what the same group sealed', () => {
    const p = pos('uidA', 42, 120, undefined, { speed: 5, heading: 90 });
    const sealed = sealPosition(key, p);
    const back = openPosition(key, sealed)!;
    expect(back.rider).toBe('uidA');
    expect(back.seq).toBe(42);
    expect(back.heading).toBe(90);
  });

  it('another group, or a changed message, opens nothing', () => {
    const sealed = sealPosition(key, pos('uidA', 1));
    expect(openPosition(deriveGroupKey('K7QM4TZQ'), sealed)).toBeNull();
    const bad = sealed.slice(0, -2) + (sealed.endsWith('AA') ? 'BB' : 'AA');
    expect(openPosition(key, bad)).toBeNull();
    expect(openPosition(key, 'not base64 !')).toBeNull();
    expect(openPosition(key, '')).toBeNull();
  });

  it('does not show the code in the public tag', () => {
    const tag = groupTag('K7QM4TZP');
    expect(tag).toHaveLength(8);
    expect(tag).not.toContain('K7QM');
    expect(groupTag('K7QM4TZQ')).not.toBe(tag);
  });

  it('frames carry a hop count that is capped', () => {
    const f = makeNearbyFrame('abc', 1);
    expect(parseNearbyFrame(f)).toEqual({ hop: 1, sealed: 'abc' });
    expect(parseNearbyFrame(makeNearbyFrame('abc', GROUP_MAX_HOPS + 1))).toBeNull();
    expect(parseNearbyFrame('abc')).toBeNull();
    expect(parseNearbyFrame('1.')).toBeNull();
  });

  it('base64url round trips every length', () => {
    for (let n = 0; n < 40; n++) {
      const b = new Uint8Array(n).map((_, i) => (i * 37 + n) & 255);
      expect(Array.from(base64UrlToBytes(bytesToBase64Url(b))!)).toEqual(Array.from(b));
    }
    expect(base64UrlToBytes('A')).toBeNull();
  });
});

describe('rider ids', () => {
  it('seals ids with dashes and underscores', () => {
    const key = deriveGroupKey('ABCDEFGH');
    const p = pos('uid_with-dash', 7);
    expect(openPosition(key, sealPosition(key, p))!.rider).toBe('uid_with-dash');
  });
});
