import { haversine } from './geo';
import type { TrackPoint } from './types';

/**
 * Speed worked out from the ground covered since the oldest fix 10 to 20 seconds earlier, minus
 * the GPS error of both fixes, so wander while standing still comes out near zero. Undefined when
 * there is no such fix. Added in build 81 for phones that report a speed of 0 while you walk.
 */
export function workedSpeed(recent: readonly TrackPoint[], fix: TrackPoint): number | undefined {
  if (fix.time === undefined) return undefined;
  const q = recent.find((r) => r.time !== undefined && r.time >= fix.time! - 20_000 && r.time <= fix.time! - 10_000);
  if (!q || q.time === undefined) return undefined;
  const dt = (fix.time - q.time) / 1000;
  if (dt <= 0) return undefined;
  return Math.max(0, haversine(q, fix) - ((fix.accuracy ?? 10) + (q.accuracy ?? 10)) / 2) / dt;
}

export type AutoPauseAction = 'pause' | 'resume' | null;

/**
 * Decides when a recording pauses itself because the person stopped, and when it carries on.
 * It goes by the speed the phone reports, which stays steady when standing still, unlike positions.
 */
export class AutoPauseDetector {
  private slowSince: number | null = null;
  private fastSince: number | null = null;
  private prev: TrackPoint | null = null;
  private recent: TrackPoint[] = [];

  constructor(
    private readonly threshold: number,
    private readonly stopAfter = 12_000,
    private readonly moveAfter = 3_000,
  ) {}

  reset() {
    this.slowSince = null;
    this.fastSince = null;
    this.prev = null;
    this.recent = [];
  }

  /**
   * The phone's speed, or (added in build 70) the speed between this fix and the one before when
   * the phone gives none, so phones that leave speed out still pause.
   */
  private speedOf(fix: TrackPoint): number | undefined {
    // Some phones report 0 while you walk: the ground covered counts too, whichever is larger.
    const worked = workedSpeed(this.recent, fix);
    if (fix.speed !== undefined && fix.speed > 0) return worked !== undefined ? Math.max(fix.speed, worked) : fix.speed;
    // A speed of exactly 0 can mean "not known" on some phones: wait until the ground covered can be judged.
    if (fix.speed === 0) return worked;
    const p = this.prev;
    if (!p || p.time === undefined || fix.time === undefined) return worked;
    const dt = (fix.time - p.time) / 1000;
    if (dt <= 0 || dt > 30) return worked;
    return haversine(p, fix) / dt;
  }


  /** `paused` says whether the recording is currently paused by this detector. */
  update(fix: TrackPoint, paused: boolean): AutoPauseAction {
    if (fix.time === undefined) return null;
    if (fix.accuracy !== undefined && fix.accuracy > 50) return null;
    const speed = this.speedOf(fix);
    this.prev = fix;
    this.recent.push(fix);
    while (this.recent.length > 1 && (this.recent[0]!.time ?? 0) < fix.time - 30_000) this.recent.shift();
    if (speed === undefined) return null;
    if (!paused) {
      this.fastSince = null;
      if (speed < this.threshold) {
        this.slowSince ??= fix.time;
        if (fix.time - this.slowSince >= this.stopAfter) {
          this.slowSince = null;
          return 'pause';
        }
      } else this.slowSince = null;
      return null;
    }
    this.slowSince = null;
    if (speed >= this.threshold * 1.5) {
      this.fastSince ??= fix.time;
      if (fix.time - this.fastSince >= this.moveAfter) {
        this.fastSince = null;
        return 'resume';
      }
    } else this.fastSince = null;
    return null;
  }
}
