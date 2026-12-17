import { haversine } from './geo';
import type { TrackPoint } from './types';

export type AutoPauseAction = 'pause' | 'resume' | null;

/**
 * Decides when a recording pauses itself because the person stopped, and when it carries on.
 * It goes by the speed the phone reports, which stays steady when standing still, unlike positions.
 */
export class AutoPauseDetector {
  private slowSince: number | null = null;
  private fastSince: number | null = null;
  private prev: TrackPoint | null = null;

  constructor(
    private readonly threshold: number,
    private readonly stopAfter = 12_000,
    private readonly moveAfter = 3_000,
  ) {}

  reset() {
    this.slowSince = null;
    this.fastSince = null;
    this.prev = null;
  }

  /**
   * The phone's speed, or (added in build 70) the speed between this fix and the one before when
   * the phone gives none, so phones that leave speed out still pause.
   */
  private speedOf(fix: TrackPoint): number | undefined {
    if (fix.speed !== undefined && fix.speed >= 0) return fix.speed;
    const p = this.prev;
    if (!p || p.time === undefined || fix.time === undefined) return undefined;
    const dt = (fix.time - p.time) / 1000;
    if (dt <= 0 || dt > 30) return undefined;
    return haversine(p, fix) / dt;
  }


  /** `paused` says whether the recording is currently paused by this detector. */
  update(fix: TrackPoint, paused: boolean): AutoPauseAction {
    if (fix.time === undefined) return null;
    if (fix.accuracy !== undefined && fix.accuracy > 50) return null;
    const speed = this.speedOf(fix);
    this.prev = fix;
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
