import { describe, expect, it } from 'vitest';
import { bestInsertIndex, destination, isClosedLoop, recordingNotificationContent } from '../src';

const start = { lat: 21.17, lon: 72.83 };

describe('bestInsertIndex', () => {
  it('goes last when there are fewer than two stops', () => {
    expect(bestInsertIndex([], start)).toBe(0);
    expect(bestInsertIndex([start], destination(start, 90, 500))).toBe(1);
  });

  it('puts a stop between the two stops it lies between', () => {
    const stops = [start, destination(start, 90, 1000), destination(start, 90, 2000), destination(start, 90, 3000)];
    expect(bestInsertIndex(stops, destination(start, 90, 2500))).toBe(3);
    expect(bestInsertIndex(stops, destination(start, 90, 400))).toBe(1);
  });
});

describe('isClosedLoop', () => {
  it('needs the last stop to be the start again', () => {
    const b = destination(start, 90, 1000);
    expect(isClosedLoop([start, b])).toBe(false);
    expect(isClosedLoop([start, b, { ...start }])).toBe(true);
    expect(isClosedLoop([start, b, destination(start, 0, 50)])).toBe(false);
  });
});

describe('recordingNotificationContent', () => {
  const stats = { distance: 2400, elevationGain: 120.4, elevationLoss: 30 };
  it('shows the activity while recording and the hours and minutes on the chip', () => {
    const c = recordingNotificationContent({ status: 'recording', elapsed: 64_000, stats }, 'metric', 'Hike');
    expect(c.title).toBe('Recording hike');
    expect(c.text).toMatch(/^2\.4.* km · ↑120 m · ↓30 m$/);
    expect(c.chip).toBe('0:01h');
    expect(recordingNotificationContent({ status: 'recording', elapsed: 2 * 3_600_000 + 5 * 60_000, stats }, 'metric', 'Hike').chip).toBe('2:05h');
    expect(c.paused).toBe(false);
  });

  it('shows the time and Paused when paused', () => {
    const c = recordingNotificationContent({ status: 'paused', elapsed: 4_000, stats }, 'metric', 'Hike');
    expect(c.title).toBe('0:04 · Paused');
    expect(c.chip).toBe('Paused');
    expect(c.paused).toBe(true);
  });

  it('keeps the same key while only the seconds move, and changes it each minute for the chip', () => {
    const a = recordingNotificationContent({ status: 'recording', elapsed: 1000, stats }, 'metric', 'Hike');
    const b = recordingNotificationContent({ status: 'recording', elapsed: 9000, stats }, 'metric', 'Hike');
    const m = recordingNotificationContent({ status: 'recording', elapsed: 61_000, stats }, 'metric', 'Hike');
    expect(a.key).toBe(b.key);
    expect(m.key).not.toBe(a.key);
  });
});
