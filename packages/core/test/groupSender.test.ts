import { describe, expect, it } from 'vitest';
import { GroupSender, keepTrailPoint, type GroupPosition } from '../src';

function rig() {
  let now = 1_700_000_000_000;
  const timers: Array<{ at: number; fn: () => void; id: number }> = [];
  let nextId = 1;
  const live: GroupPosition[] = [];
  const trail: GroupPosition[] = [];
  const s = new GroupSender('rider_a', {
    sendLive: async (p) => void live.push(p),
    sendTrail: async (ps) => void trail.push(...ps),
    now: () => now,
    setTimer: (fn, ms) => {
      const t = { at: now + ms, fn, id: nextId++ };
      timers.push(t);
      return t.id;
    },
    clearTimer: (id) => {
      const i = timers.findIndex((t) => t.id === id);
      if (i >= 0) timers.splice(i, 1);
    },
  });
  const advance = (ms: number) => {
    const end = now + ms;
    for (;;) {
      timers.sort((a, b) => a.at - b.at);
      const t = timers[0];
      if (!t || t.at > end) break;
      timers.shift();
      now = t.at;
      t.fn();
    }
    now = end;
  };
  return { s, live, trail, advance, get now() { return now; } };
}

// About 8 m north per second.
const fixAt = (i: number, t: number) => ({ lat: 21.17 + i * 0.000072, lon: 72.83, time: t, speed: 8 });

describe('GroupSender', () => {
  it('sends the first fix at once and then at most every 3 seconds, always the newest', () => {
    const r = rig();
    for (let i = 0; i < 10; i++) {
      r.s.offer(fixAt(i, r.now));
      r.advance(1000);
    }
    // 10 seconds of fixes: sent at 0, 3, 6 and 9 seconds.
    expect(r.live.length).toBe(4);
    // Each send carries the newest fix the phone had at that moment.
    expect(r.live.map((p) => p.t - r.live[0]!.t)).toEqual([0, 2000, 5000, 8000]);
    const seqs = r.live.map((p) => p.seq);
    expect([...seqs].sort((a, b) => a - b)).toEqual(seqs);
    expect(new Set(seqs).size).toBe(seqs.length);
  });

  it('ignores repeated and older fixes', () => {
    const r = rig();
    const f = fixAt(0, r.now);
    r.s.offer(f);
    r.advance(4000);
    r.s.offer(f);
    r.s.offer({ ...f, time: f.time - 1 });
    r.advance(4000);
    expect(r.live.length).toBe(1);
  });

  it('keeps a thin trail: about one point every 10 seconds while moving', () => {
    const r = rig();
    for (let i = 0; i < 60; i++) {
      r.s.offer(fixAt(i, r.now));
      r.advance(1000);
    }
    expect(r.live.length).toBeGreaterThanOrEqual(20);
    expect(r.live.length).toBeLessThanOrEqual(21);
    expect(r.trail.length).toBeGreaterThanOrEqual(5);
    expect(r.trail.length).toBeLessThanOrEqual(7);
  });

  it('adds no trail points while standing still', () => {
    const r = rig();
    for (let i = 0; i < 60; i++) {
      r.s.offer({ lat: 21.17, lon: 72.83, time: r.now });
      r.advance(1000);
    }
    expect(r.trail.length).toBe(1);
  });

  it('sends nothing after stop', () => {
    const r = rig();
    r.s.offer(fixAt(0, r.now));
    r.advance(500);
    r.s.offer(fixAt(1, r.now));
    r.s.stop();
    r.advance(5000);
    expect(r.live.length).toBe(1);
  });

  it('a failed send does not stop later sends', async () => {
    let n = 0;
    const errors: unknown[] = [];
    const s = new GroupSender('rider_b', {
      sendLive: async () => {
        n++;
        if (n === 1) throw new Error('offline');
      },
      sendTrail: async () => {},
      onError: (e) => errors.push(e),
    }, 0);
    s.offer(fixAt(0, 1));
    s.offer(fixAt(1, 2));
    await new Promise((r) => setTimeout(r, 0));
    expect(n).toBe(2);
    expect(errors.length).toBe(1);
  });

  it('keepTrailPoint jumps after 100 m at once', () => {
    const a = { rider: 'x', seq: 1, t: 0, lat: 21.17, lon: 72.83 };
    expect(keepTrailPoint(null, a)).toBe(true);
    expect(keepTrailPoint(a, { ...a, seq: 2, t: 1000, lat: 21.1712 })).toBe(true);
    expect(keepTrailPoint(a, { ...a, seq: 2, t: 1000, lat: 21.1703 })).toBe(false);
  });
});

describe('GroupSender on two links', () => {
  it('gives the same fix the same number on both links, so it counts once', () => {
    const a: GroupPosition[] = [];
    const b: GroupPosition[] = [];
    const online = new GroupSender('rider_c', { sendLive: async (p) => void a.push(p), sendTrail: async () => {} }, 0);
    const nearby = new GroupSender('rider_c', { sendLive: async (p) => void b.push(p), sendTrail: async () => {} }, 0);
    for (let i = 0; i < 5; i++) {
      const f = fixAt(i, 1_700_000_000_000 + i * 1000);
      online.offer(f);
      nearby.offer(f);
    }
    expect(a.map((p) => p.seq)).toEqual(b.map((p) => p.seq));
  });
});

describe('honest speeds and paused riders (build 81)', () => {
  it('sends speed 0 and no trail point while the recording is paused', () => {
    const live: GroupPosition[] = [];
    const trail: GroupPosition[] = [];
    let now = 0;
    const s = new GroupSender('r', { sendLive: async (p) => void live.push(p), sendTrail: async (ps) => void trail.push(...ps), now: () => now }, 0);
    for (let i = 0; i < 10; i++) {
      now = i * 11_000;
      s.offer({ lat: 23 + (i * 40) / 111_320, lon: 72, time: now, speed: 1.5, accuracy: 5, still: true });
    }
    expect(live.length).toBe(10);
    expect(live.every((p) => p.speed === 0)).toBe(true);
    expect(trail.length).toBe(0);
  });

  it('fills in the speed when the phone reports 0 while moving', () => {
    const live: GroupPosition[] = [];
    let now = 0;
    const s = new GroupSender('r', { sendLive: async (p) => void live.push(p), sendTrail: async () => {}, now: () => now }, 0);
    for (let i = 0; i <= 10; i++) {
      now = i * 2000;
      s.offer({ lat: 23 + (i * 3) / 111_320, lon: 72, time: now, speed: 0, accuracy: 5 });
    }
    expect(live[live.length - 1]!.speed!).toBeGreaterThan(0.8);
  });
});
