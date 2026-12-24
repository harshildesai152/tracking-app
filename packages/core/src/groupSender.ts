/**
 * Decides when this phone sends its own position to the group, so the app
 * sends the newest fix at most every few seconds and keeps a thin trail.
 * It has no network code: the caller passes in the send functions.
 */
import { workedSpeed } from './autoPause';
import { haversine } from './geo';
import { GROUP_SEND_ONLINE_MS, GROUP_TRAIL_EVERY_M, GROUP_TRAIL_EVERY_MS, nextSeq, type GroupPosition } from './groupRide';

export interface SenderFix {
  lat: number;
  lon: number;
  /** Phone time of the fix, ms since the epoch. */
  time: number;
  speed?: number | null;
  heading?: number | null;
  accuracy?: number | null;
  /**
   * Added in build 81: this rider's recording is paused, so they count as standing still. The
   * position still goes out (their dot stays right) with speed 0, and it adds nothing to the trail.
   */
  still?: boolean;
  /** Build 97: the recording is paused; this is the last position sent until it resumes. */
  paused?: boolean;
}

export interface SenderDeps {
  sendLive: (p: GroupPosition) => Promise<void>;
  sendTrail: (points: GroupPosition[]) => Promise<void>;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (t: unknown) => void;
  /** Called when a send fails, for example with no signal. The next fix tries again. */
  onError?: (e: unknown) => void;
}

/** A trail point is kept every 10 s and 25 m of travel (more when GPS is poor), or at once after 100 m. */
export const GROUP_TRAIL_JUMP_M = 100;

export function keepTrailPoint(last: GroupPosition | null, p: GroupPosition): boolean {
  if (!last) return true;
  const d = haversine(last, p);
  if (d >= GROUP_TRAIL_JUMP_M) return true;
  // A point inside the GPS error is drift, not travel.
  const acc = Math.min(Math.max(p.accuracy ?? 0, last.accuracy ?? 0), 60);
  return p.t - last.t >= GROUP_TRAIL_EVERY_MS && d >= Math.max(GROUP_TRAIL_EVERY_M, acc);
}

export class GroupSender {
  private seq = 0;
  private lastSentAt = Number.NEGATIVE_INFINITY;
  private lastFixTime = Number.NEGATIVE_INFINITY;
  private pending: SenderFix | null = null;
  private timer: unknown = null;
  private lastTrail: GroupPosition | null = null;
  private stopped = false;
  private recent: SenderFix[] = [];
  private readonly now: () => number;
  private readonly setTimer: (fn: () => void, ms: number) => unknown;
  private readonly clearTimer: (t: unknown) => void;

  constructor(
    readonly rider: string,
    private readonly deps: SenderDeps,
    private intervalMs: number = GROUP_SEND_ONLINE_MS,
  ) {
    this.now = deps.now ?? Date.now;
    this.setTimer = deps.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer = deps.clearTimer ?? ((t) => clearTimeout(t as ReturnType<typeof setTimeout>));
  }

  /** The newest sequence number sent, so a later sender can carry on above it. */
  get lastSeq(): number {
    return this.seq;
  }

  /** Changes how often positions go out, for example on low battery. */
  setInterval(ms: number) {
    this.intervalMs = ms;
  }

  /** Hands in a new GPS fix. Older or repeated fixes are ignored. */
  offer(fix: SenderFix) {
    if (this.stopped) return;
    if (!(fix.time > this.lastFixTime)) return;
    if (!Number.isFinite(fix.lat) || !Number.isFinite(fix.lon)) return;
    this.lastFixTime = fix.time;
    // Phones that report 0 while moving: the ground covered counts too, so friends can tell a move from GPS wander.
    const pt = { lat: fix.lat, lon: fix.lon, time: fix.time, accuracy: fix.accuracy ?? undefined, speed: fix.speed ?? undefined };
    const worked = workedSpeed(this.recent.map((r) => ({ lat: r.lat, lon: r.lon, time: r.time, accuracy: r.accuracy ?? undefined })), pt);
    this.recent.push(fix);
    while (this.recent.length > 1 && this.recent[0]!.time < fix.time - 30_000) this.recent.shift();
    const speed = fix.still ? 0 : worked !== undefined && worked > (fix.speed ?? 0) ? worked : fix.speed;
    this.pending = { ...fix, speed };
    const wait = this.lastSentAt + this.intervalMs - this.now();
    if (wait <= 0) this.flush();
    else if (this.timer === null) this.timer = this.setTimer(() => this.flush(), wait);
  }

  /** Sends the waiting fix now, if there is one. */
  flush() {
    if (this.timer !== null) {
      this.clearTimer(this.timer);
      this.timer = null;
    }
    const fix = this.pending;
    if (!fix || this.stopped) return;
    this.pending = null;
    const now = this.now();
    this.lastSentAt = now;
    // Numbered by the fix time, so the same fix sent on both links counts once.
    this.seq = nextSeq(this.seq, fix.time);
    const p: GroupPosition = { rider: this.rider, seq: this.seq, t: fix.time, lat: fix.lat, lon: fix.lon };
    if (fix.speed != null) p.speed = fix.speed;
    if (fix.heading != null) p.heading = fix.heading;
    if (fix.accuracy != null) p.accuracy = fix.accuracy;
    if (fix.paused) p.paused = true;
    this.deps.sendLive(p).catch((e) => this.deps.onError?.(e));
    if (!fix.still && keepTrailPoint(this.lastTrail, p)) {
      this.lastTrail = p;
      this.deps.sendTrail([p]).catch((e) => this.deps.onError?.(e));
    }
  }

  /** Stops for good. Anything waiting is dropped. */
  stop() {
    this.stopped = true;
    this.pending = null;
    if (this.timer !== null) {
      this.clearTimer(this.timer);
      this.timer = null;
    }
  }
}
