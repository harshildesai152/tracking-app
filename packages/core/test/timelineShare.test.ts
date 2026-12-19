import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { fromBase64, fromUtf8, inviteKey, newShareId, newShareKeys, openTimeline, sealTimeline, toBase64, utf8, validPub, type SharedTimeline } from '../src/timelineShare';

const rnd = (n: number) => new Uint8Array(randomBytes(n));
const timeline: SharedTimeline = { v: 1, name: 'Morning ride to Lonavala', gpx: '<gpx><trk><name>ride</name></trk></gpx>', kind: 'activity', sport: 'two-wheeler', sentAt: 1 };

describe('timeline sharing', () => {
  const a = newShareKeys(rnd);
  const b = newShareKeys(rnd);
  const id = newShareId(rnd);
  const toB = { from: 'uidA', to: 'uidB', id };

  it('lets only the friend open it', () => {
    const sealed = sealTimeline(timeline, { ...toB, mySecret: a.secret, theirPub: b.pub }, rnd);
    expect(sealed.c).not.toContain('Lonavala');
    expect(openTimeline(sealed, { ...toB, mySecret: b.secret, theirPub: a.pub })).toEqual(timeline);
    const c = newShareKeys(rnd);
    expect(() => openTimeline(sealed, { ...toB, mySecret: c.secret, theirPub: a.pub })).toThrow(/unlocked/);
  });

  it('refuses a timeline moved to another person or id, or changed', () => {
    const sealed = sealTimeline(timeline, { ...toB, mySecret: a.secret, theirPub: b.pub }, rnd);
    expect(() => openTimeline(sealed, { ...toB, to: 'uidC', mySecret: b.secret, theirPub: a.pub })).toThrow();
    expect(() => openTimeline(sealed, { ...toB, id: 'other', mySecret: b.secret, theirPub: a.pub })).toThrow();
    const bytes = fromBase64(sealed.c);
    bytes[5] = bytes[5]! ^ 1;
    expect(() => openTimeline({ ...sealed, c: toBase64(bytes) }, { ...toB, mySecret: b.secret, theirPub: a.pub })).toThrow();
  });

  it('makes invite keys that only the email owner matches', () => {
    expect(inviteKey(' Friend.Name@Gmail.com ')).toBe('friend,name@gmail,com');
    expect(inviteKey('bad')).toBeNull();
    expect(inviteKey('a/b@x.com')).toBeNull();
    expect(inviteKey('a#b@x.com')).toBeNull();
  });

  it('checks public keys and round-trips base64 and text', () => {
    expect(validPub(a.pub)).toBe(true);
    expect(validPub('short')).toBe(false);
    for (let n = 0; n < 10; n++) {
      const x = rnd(n);
      expect(fromBase64(toBase64(x))).toEqual(x);
    }
    const s = 'Café ride 🚴 नमस्ते';
    expect(fromUtf8(utf8(s))).toBe(s);
    expect(Buffer.from(utf8(s)).toString('utf8')).toBe(s);
    expect(toBase64(utf8('hello'))).toBe(Buffer.from('hello').toString('base64'));
  });
});
