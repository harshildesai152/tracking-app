import { cleanSegments, usableFix } from './clean';
import { computeTrackStats, movingThresholdFor, type FixFilterOptions, type TrackStats } from './stats';
import type { Sport, TrackPoint } from './types';

export type RecorderStatus = 'idle' | 'recording' | 'paused' | 'finished' | 'discarded';

export interface RecordingSnapshot {
  status: RecorderStatus;
  sport: Sport;
  segments: TrackPoint[][];
  startedAt: number | null;
  /** Milliseconds recorded, excluding pauses. */
  elapsed: number;
  stats: TrackStats;
}

/**
 * Activity recording state machine: start, pause, resume, finish, discard.
 * Each pause starts a new segment. Persistence is done by the caller (the app writes
 * accepted fixes to SQLite as they arrive so nothing is lost if the app is killed).
 */
export class ActivityRecorder {
  private status: RecorderStatus = 'idle';
  private segments: TrackPoint[][] = [];
  private startedAt: number | null = null;
  private runningSince: number | null = null;
  private accumulated = 0;
  /** Stats and a copy of the segments, rebuilt only after a change, because the UI asks every second. */
  private cache: { segments: TrackPoint[][]; stats: TrackStats } | null = null;

  constructor(
    readonly sport: Sport,
    private readonly filter: FixFilterOptions = {},
  ) {}

  start(now = Date.now()) {
    if (this.status !== 'idle') throw new Error(`Cannot start while ${this.status}`);
    this.status = 'recording';
    this.startedAt = now;
    this.runningSince = now;
    this.segments.push([]);
    this.cache = null;
  }

  /** The current state, without building a full snapshot. */
  get currentStatus(): RecorderStatus {
    return this.status;
  }

  pause(now = Date.now()) {
    if (this.status !== 'recording') return;
    this.accumulated += now - (this.runningSince ?? now);
    this.runningSince = null;
    this.status = 'paused';
  }

  resume(now = Date.now()) {
    if (this.status !== 'paused') return;
    this.status = 'recording';
    this.runningSince = now;
    this.segments.push([]);
    this.cache = null;
  }

  /**
   * Returns true when the fix was stored. Every usable fix is stored; which ones make the line
   * is decided by cleanSegment, so a GPS stretch that looked poor live is not lost for good.
   */
  addFix(fix: TrackPoint): boolean {
    if (this.status !== 'recording') return false;
    const seg = this.segments[this.segments.length - 1] as TrackPoint[];
    if (!usableFix(seg[seg.length - 1], fix)) return false;
    seg.push(fix);
    this.cache = null;
    return true;
  }

  finish(now = Date.now()): RecordingSnapshot {
    if (this.status === 'recording') this.pause(now);
    if (this.status !== 'paused') throw new Error(`Cannot finish while ${this.status}`);
    this.status = 'finished';
    this.segments = this.segments.filter((s) => s.length > 0);
    this.cache = null;
    return this.snapshot(now);
  }

  discard() {
    this.status = 'discarded';
    this.segments = [];
    this.cache = null;
  }

  /** Number of the segment new fixes go into, for saving them. */
  get segmentIndex(): number {
    return Math.max(0, this.segments.length - 1);
  }

  elapsed(now = Date.now()): number {
    return this.accumulated + (this.runningSince !== null ? now - this.runningSince : 0);
  }

  snapshot(now = Date.now()): RecordingSnapshot {
    // Phone recordings use GPS altitude, so they get the GPS smoothing and 10 m climb threshold.
    if (!this.cache) {
      const segments = cleanSegments(this.segments, this.filter);
      this.cache = { segments, stats: computeTrackStats(segments, { elevationSource: 'gps', movingSpeedThreshold: movingThresholdFor(this.sport) }) };
    }
    return {
      status: this.status,
      sport: this.sport,
      segments: this.cache.segments,
      startedAt: this.startedAt,
      elapsed: this.elapsed(now),
      stats: this.cache.stats,
    };
  }

  /**
   * The same recording with another activity type (added in 0.2.31), for when the wrong one was
   * picked. Every stored fix, the timer and the pause state carry over; only the cleaning rules
   * and the moving-speed threshold follow the new type.
   */
  withSport(sport: Sport, filter: FixFilterOptions = {}): ActivityRecorder {
    const r = new ActivityRecorder(sport, filter);
    r.status = this.status;
    r.segments = this.segments.map((s) => s.slice());
    r.startedAt = this.startedAt;
    r.runningSince = this.runningSince;
    r.accumulated = this.accumulated;
    return r;
  }

  /** Restores an unfinished recording after the app was restarted. */
  static restore(sport: Sport, segments: TrackPoint[][], startedAt: number, elapsed: number, filter?: FixFilterOptions) {
    const r = new ActivityRecorder(sport, filter);
    r.status = 'paused';
    r.segments = segments.map((s) => s.slice());
    r.startedAt = startedAt;
    r.accumulated = elapsed;
    return r;
  }
}
