import { describe, expect, it } from 'vitest';
import { AutoPauseDetector } from '../src/autoPause';

const fix = (t: number, speed: number) => ({ lat: 0, lon: 0, time: t * 1000, speed, accuracy: 8 });

describe('AutoPauseDetector', () => {
  it('pauses after standing still for 12 seconds, not before', () => {
    const d = new AutoPauseDetector(0.5);
    const out = [0, 5, 11, 12].map((t) => d.update(fix(t, 0.1), false));
    expect(out).toEqual([null, null, null, 'pause']);
  });
  it('a moment of movement starts the count again', () => {
    const d = new AutoPauseDetector(0.5);
    d.update(fix(0, 0.1), false);
    d.update(fix(8, 1.2), false);
    expect(d.update(fix(14, 0.1), false)).toBeNull();
    expect(d.update(fix(26, 0.1), false)).toBe('pause');
  });
  it('resumes after moving for 3 seconds, ignoring a single jump', () => {
    const d = new AutoPauseDetector(0.5);
    expect(d.update(fix(0, 2), true)).toBeNull();
    expect(d.update(fix(1, 0.2), true)).toBeNull();
    expect(d.update(fix(2, 2), true)).toBeNull();
    expect(d.update(fix(5, 2), true)).toBe('resume');
  });
  it('ignores fixes without a speed or with poor accuracy', () => {
    const d = new AutoPauseDetector(0.5);
    expect(d.update({ lat: 0, lon: 0, time: 0 }, false)).toBeNull();
    expect(d.update({ ...fix(30, 0), accuracy: 120 }, false)).toBeNull();
  });
  it('works out the speed from positions when the phone gives none', () => {
    const d = new AutoPauseDetector(0.5);
    const at = (t: number, north: number) => ({ lat: north / 111_320, lon: 0, time: t * 1000, accuracy: 8 });
    expect(d.update(at(0, 0), false)).toBeNull();
    expect(d.update(at(5, 1), false)).toBeNull();
    expect(d.update(at(10, 1.5), false)).toBeNull();
    expect(d.update(at(18, 2), false)).toBe('pause');
    expect(d.update(at(19, 4), true)).toBeNull();
    expect(d.update(at(22, 10), true)).toBe('resume');
  });
});

describe('phones that report a speed of 0 while you walk', () => {
  const at = (t: number, north: number, speed = 0, accuracy = 6) => ({ lat: north / 111_320, lon: 0, time: t * 1000, accuracy, speed });

  it('does not pause a walk just because the phone says 0', () => {
    const d = new AutoPauseDetector(0.5);
    for (let t = 0; t <= 40; t += 2) expect(d.update(at(t, t * 1.3), false)).toBeNull();
  });

  it('starts again when you walk off, even with speed 0', () => {
    const d = new AutoPauseDetector(0.5);
    let resumed = false;
    for (let t = 0; t <= 20; t += 2) if (d.update(at(t, t * 1.3), true) === 'resume') resumed = true;
    expect(resumed).toBe(true);
  });

  it('still pauses when you stand still and GPS wanders within its error', () => {
    const d = new AutoPauseDetector(0.5);
    const wander = [0, 3, -2, 4, 1, -3, 2, 0, 3, -1, 2, -2, 1];
    let paused = false;
    wander.forEach((n, i) => {
      if (d.update(at(i * 2, n), false) === 'pause') paused = true;
    });
    expect(paused).toBe(true);
  });
});
