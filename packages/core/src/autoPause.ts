import type { TrackPoint } from './types';

export type AutoPauseAction = 'pause' | 'resume' | null;

/**
 * Decides when a recording pauses itself because the person stopped, and when it carries on.
 * It goes by the speed the phone reports, which stays steady when standing still, unlike positions.
 */
export class AutoPauseDetector {
  private slowSince: number | null = null;
  private fastSince: number | null = null;

  constructor(
    private readonly threshold: number,
    private readonly stopAfter = 12_000,
    private readonly moveAfter = 3_000,
  ) {}

  reset() {
    this.slowSince = null;
    this.fastSince = null;
  }

  /** `paused` says whether the recording is currently paused by this detector. */
  update(fix: TrackPoint, paused: boolean): AutoPauseAction {
    if (fix.time === undefined || fix.speed === undefined || fix.speed < 0) return null;
    if (fix.accuracy !== undefined && fix.accuracy > 50) return null;
    if (!paused) {
      this.fastSince = null;
      if (fix.speed < this.threshold) {
        this.slowSince ??= fix.time;
        if (fix.time - this.slowSince >= this.stopAfter) {
          this.slowSince = null;
          return 'pause';
        }
      } else this.slowSince = null;
      return null;
    }
    this.slowSince = null;
    if (fix.speed >= this.threshold * 1.5) {
      this.fastSince ??= fix.time;
      if (fix.time - this.fastSince >= this.moveAfter) {
        this.fastSince = null;
        return 'resume';
      }
    } else this.fastSince = null;
    return null;
  }
}
