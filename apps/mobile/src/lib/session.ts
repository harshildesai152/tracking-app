import {
  ActivityRecorder,
  Announcer,
  AutoPauseDetector,
  checkSport,
  countsSteps,
  fixFilterFor,
  movingThresholdFor,
  NOTE_KIND_LABEL,
  noteToAnnounce,
  notesAhead,
  placeNotes,
  recentMovement,
  RouteTracker,
  type PlacedNote,
  type LatLng,
  type NavigableRoute,
  type NavigationState,
  type RecordingSnapshot,
  type Sport,
  type SportSuggestion,
  type TrackPoint,
  isVehicle,
} from '@tracking/core';
import { defaultName, FITNESS_SPEED_FACTOR, type AppSettings, type RouteNote } from '@tracking/db';
import { planRouteAny } from '@tracking/providers';
import * as Haptics from 'expo-haptics';
import * as Speech from 'expo-speech';
import { AppState } from 'react-native';
import { RecordingNotification } from '../../modules/recording-notification';
import { getRepos } from './db';
import { currentPosition, onFixes, startLocationUpdates, stopLocationUpdates } from './location';
import { deletePhotoFile } from './photos';
import { getOrsKey, providerContext } from './providers';
import { bindRecordingNotification, ensureNotificationPermission } from './recordingNotification';
import { SPORT_INFO } from './sports';
import { ensureStepPermission, phoneSteps, stepCounter } from './steps';

export interface ActiveRoute extends NavigableRoute {
  /** Saved route id, when navigating a saved route. */
  id: string | null;
  name: string;
  /** Destination and remaining via points, used when replanning after going off route. */
  destination: LatLng;
}

export interface SessionState {
  activityId: string | null;
  recording: RecordingSnapshot | null;
  route: ActiveRoute | null;
  nav: NavigationState | null;
  lastFix: TrackPoint | null;
  lastSpoken: string | null;
  rerouting: boolean;
  rerouteError: string | null;
  voice: boolean;
  /** Colour of the recorded line for this recording. */
  lineColor: string | null;
  /** Stops added during this recording, in order, for the map. */
  stops: Array<{ id: string; lat: number; lon: number }>;
  /** The recording paused itself because you stopped moving (auto-pause is on). */
  autoPaused: boolean;
  /** Trail notes of the route being followed, in order along it. */
  notes: PlacedNote<RouteNote>[];
  /** The next trail note ahead on the route and how far it is, while navigating. */
  noteAhead: (PlacedNote<RouteNote> & { ahead: number }) | null;
  /** Steps counted by the phone's step sensor so far, or null when steps aren't counted. */
  steps: number | null;
  /** Added in 0.2.31: the speed doesn't fit the activity type (walking on a train); offers better types. */
  sportHint: SportSuggestion | null;
}

type Listener = () => void;

/**
 * One recording or navigation session for the whole app. GPS fixes arrive from the
 * background location task, are saved to SQLite straight away, and drive the tracker
 * and voice prompts. The UI reads it through useSession().
 */
class Session {
  private state: SessionState = {
    activityId: null,
    recording: null,
    route: null,
    nav: null,
    lastFix: null,
    lastSpoken: null,
    rerouting: false,
    rerouteError: null,
    voice: true,
    lineColor: null,
    stops: [],
    autoPaused: false,
    notes: [],
    noteAhead: null,
    steps: null,
    sportHint: null,
  };
  private routeNotes: RouteNote[] = [];
  private announcedNotes = new Set<string>();
  /** Distance and timer time at the last spoken split, for the per-kilometre announcements. */
  private lastSplit = { distance: 0, elapsed: 0 };
  private recorder: ActivityRecorder | null = null;
  private tracker: RouteTracker | null = null;
  private announcer: Announcer | null = null;
  private listeners = new Set<Listener>();
  private pending: TrackPoint[] = [];
  private flushing: Promise<void> | null = null;
  /** Steps saved before the step sensor started this time (after the app was restarted mid-recording). */
  private stepBase = 0;
  private stepsOn = false;
  private settings: AppSettings | null = null;
  private lastReroute = 0;
  private offRouteSince: number | null = null;
  private lastManeuverIndex: number | null = null;
  private ticker: ReturnType<typeof setInterval> | null = null;
  private autoPause: AutoPauseDetector | null = null;
  /** When the newest fix of this recording came, for auto-pause; null until one comes. */
  private fixAt: number | null = null;
  /** Types already warned about in this recording, so each warning comes once. */
  private warnedSports = new Set<Sport>();
  private lastSportCheck = 0;

  get snapshot(): SessionState {
    return this.state;
  }

  subscribe = (l: Listener) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };

  private set(patch: Partial<SessionState>) {
    this.state = { ...this.state, ...patch };
    for (const l of this.listeners) l();
  }

  configure(settings: AppSettings) {
    const before = this.settings?.voiceEnabled;
    this.settings = settings;
    // Build 103: only a change of the setting itself turns voice on or off, so the mute for a
    // navigation (below) stays as it is when other settings change.
    if (before !== settings.voiceEnabled) this.set({ voice: settings.voiceEnabled });
  }

  setVoice(on: boolean) {
    if (!on) Speech.stop();
    this.set({ voice: on });
  }

  get units() {
    return this.settings?.units ?? 'metric';
  }

  get active() {
    return this.recorder !== null;
  }

  /** Picks up a recording left unfinished when the app was closed. */
  async restore(): Promise<boolean> {
    if (this.recorder) return true;
    const repos = await getRepos();
    const a = await repos.activities.findUnfinished();
    if (!a) return false;
    const segments = await repos.activities.segments(a.id, { raw: true });
    this.recorder = ActivityRecorder.restore(a.sport, segments, a.startedAt, a.elapsed, fixFilterFor(a.sport));
    const snap = this.recorder.snapshot();
    const step = this.splitLength();
    this.lastSplit = { distance: Math.floor(snap.stats.distance / step) * step, elapsed: a.elapsed };
    this.set({ activityId: a.id, recording: snap, lineColor: a.lineColor });
    if (countsSteps(a.sport) && a.steps != null && (this.settings?.countSteps ?? true)) {
      // If the phone's counter kept running while the app restarted, carry on from it rather than counting twice.
      const running = stepCounter.count();
      this.stepBase = running == null ? a.steps : Math.max(0, a.steps - Math.round(running));
      this.stepsOn = stepCounter.start();
      if (this.stepsOn && a.status === 'paused') stepCounter.setPaused(true);
      this.set({ steps: a.steps });
    }
    this.startTicker();
    void this.refreshStops();
    return true;
  }

  async start(sport: Sport, route: ActiveRoute | null) {
    if (this.recorder) throw new Error('A recording is already running.');
    const repos = await getRepos();
    await ensureNotificationPermission();
    const wantSteps = countsSteps(sport) && (this.settings?.countSteps ?? true);
    if (wantSteps) await ensureStepPermission();
    await startLocationUpdates(this.settings?.gpsMode ?? 'high', this.settings?.backgroundTracking ?? true, this.settings?.autoPause ?? false);
    const lineColor = this.settings?.recordLineColor ?? null;
    const id = await repos.activities.start({ sport, routeId: route?.id || null, lineColor, elevationSource: 'gps' });
    this.recorder = new ActivityRecorder(sport, fixFilterFor(sport));
    this.recorder.start();
    this.autoPause = new AutoPauseDetector(movingThresholdFor(sport));
    this.fixAt = null;
    // Build 96: if no position has come 20 seconds after starting, start the location updates once more.
    setTimeout(() => {
      if (this.recorder && this.fixAt === null) void startLocationUpdates(this.settings?.gpsMode ?? 'high', this.settings?.backgroundTracking ?? true, this.settings?.autoPause ?? false).catch(() => {});
    }, 20_000);
    this.lastSplit = { distance: 0, elapsed: 0 };
    this.routeNotes = [];
    this.announcedNotes = new Set();
    this.setRoute(route);
    void this.reloadNotes();
    this.stepBase = 0;
    this.stepsOn = wantSteps && stepCounter.start();
    if (this.stepsOn) await repos.activities.setSteps(id, 0);
    this.set({ activityId: id, recording: this.recorder.snapshot(), lastSpoken: null, rerouteError: null, lineColor, stops: [], steps: this.stepsOn ? 0 : null });
    this.startTicker();
    if (route) this.say(`Starting navigation to ${route.name}.`);
  }

  /**
   * Auto recording (added in 0.2.28): starts a recording from fixes the auto watch already has,
   * timed from the first of them. It doesn't start the location service or ask for anything;
   * the auto watch keeps sending fixes through handleFixes. start() is left as it was.
   */
  async startFrom(sport: Sport, seed: TrackPoint[]): Promise<string> {
    if (this.recorder) throw new Error('A recording is already running.');
    const repos = await getRepos();
    const startedAt = seed[0]?.time ?? Date.now();
    const wantSteps = countsSteps(sport) && (this.settings?.countSteps ?? true);
    const lineColor = this.settings?.recordLineColor ?? null;
    const id = await repos.activities.start({ sport, routeId: null, lineColor, elevationSource: 'gps', startedAt });
    this.recorder = new ActivityRecorder(sport, fixFilterFor(sport));
    this.recorder.start(startedAt);
    this.autoPause = new AutoPauseDetector(movingThresholdFor(sport));
    this.fixAt = null;
    this.lastSplit = { distance: 0, elapsed: 0 };
    this.routeNotes = [];
    this.announcedNotes = new Set();
    this.setRoute(null);
    this.stepBase = 0;
    this.stepsOn = wantSteps && stepCounter.start();
    if (this.stepsOn) await repos.activities.setSteps(id, 0);
    this.set({ activityId: id, recording: this.recorder.snapshot(), lastSpoken: null, rerouteError: null, lineColor, stops: [], steps: this.stepsOn ? 0 : null });
    this.startTicker();
    if (seed.length) await this.handleFixes(seed);
    return id;
  }

  setRoute(route: ActiveRoute | null) {
    // Build 103: spoken directions start muted; "Turn voice on" in the menu unmutes them.
    if (route && !this.tracker) {
      Speech.stop();
      this.state.voice = false;
    }
    this.tracker = route ? new RouteTracker(route) : null;
    this.announcer = route
      ? new Announcer({
          units: this.settings?.units ?? 'metric',
          farDistance: 500 * (this.settings?.announcementScale ?? 1),
          nearDistance: 150 * (this.settings?.announcementScale ?? 1),
        })
      : null;
    this.offRouteSince = null;
    this.lastManeuverIndex = null;
    if (!route) this.routeNotes = [];
    this.set({ route, nav: null, notes: route ? placeNotes(this.routeNotes, route.coordinates) : [], noteAhead: null });
  }

  /** Loads the trail notes of the saved route being followed, for example after one was added. */
  async reloadNotes() {
    const route = this.state.route;
    if (!route?.id) {
      this.routeNotes = [];
      this.set({ notes: [], noteAhead: null });
      return;
    }
    const repos = await getRepos();
    this.routeNotes = await repos.routes.notes(route.id);
    const current = this.state.route;
    if (current?.id !== route.id) return;
    const notes = placeNotes(this.routeNotes, current.coordinates);
    const nav = this.state.nav;
    this.set({ notes, noteAhead: nav ? (notesAhead(notes, nav.distanceAlong, { limit: 1 })[0] ?? null) : null });
  }

  /** Spoken distance to a note, rounded so it reads naturally. */
  private spokenDistance(m: number) {
    if (this.units === 'imperial') {
      const ft = Math.max(50, Math.round((m * 3.28084) / 50) * 50);
      return `${ft} feet`;
    }
    return `${Math.max(10, Math.round(m / 10) * 10)} metres`;
  }

  private startTicker() {
    if (this.ticker) return;
    // Refresh the elapsed clock once a second even without new fixes.
    this.ticker = setInterval(() => {
      this.quietPause();
      if (this.recorder) this.set({ recording: this.recorder.snapshot(), ...(this.stepsOn ? { steps: this.currentSteps() } : {}) });
    }, 1000);
  }

  /**
   * Auto-pause (added in build 70): the phone sends a position only after you move a few metres,
   * so when none has come for 20 seconds after you slowed down, you have stopped. Pauses from the
   * last position; the next fix that shows you moving starts the timer again.
   */
  private quietPause() {
    const rec = this.recorder;
    const last = this.state.lastFix;
    if (!rec || !this.settings?.autoPause || rec.currentStatus !== 'recording' || !last || last.time === undefined || this.fixAt === null) return;
    if (Date.now() - this.fixAt < 20_000) return;
    if ((last.speed ?? 0) >= movingThresholdFor(rec.sport) * 2) return;
    rec.pause(last.time);
    this.autoPause?.reset();
    this.state.autoPaused = true;
    this.set({ autoPaused: true });
    const id = this.state.activityId;
    if (id) void getRepos().then((repos) => repos.activities.setStatus(id, 'paused', rec.elapsed()));
  }

  /** Steps so far: those saved before a restart plus what the sensor counted since. */
  private currentSteps(): number | null {
    if (!this.stepsOn) return null;
    const n = stepCounter.count();
    return n == null ? this.state.steps : this.stepBase + Math.round(n);
  }

  private stopTicker() {
    if (this.ticker) clearInterval(this.ticker);
    this.ticker = null;
  }

  async pause() {
    if (!this.recorder || !this.state.activityId) return;
    this.recorder.pause();
    if (this.stepsOn) stepCounter.setPaused(true);
    this.autoPause?.reset();
    this.set({ autoPaused: false });
    await this.flush();
    const repos = await getRepos();
    await repos.activities.setStatus(this.state.activityId, 'paused', this.recorder.elapsed());
    this.set({ recording: this.recorder.snapshot() });
  }

  async resume() {
    if (!this.recorder || !this.state.activityId) return;
    await startLocationUpdates(this.settings?.gpsMode ?? 'high', this.settings?.backgroundTracking ?? true, this.settings?.autoPause ?? false);
    this.recorder.resume();
    this.fixAt = null;
    if (this.stepsOn) stepCounter.setPaused(false);
    this.autoPause?.reset();
    this.set({ autoPaused: false });
    const repos = await getRepos();
    await repos.activities.setStatus(this.state.activityId, 'recording', this.recorder.elapsed());
    this.set({ recording: this.recorder.snapshot() });
  }

  /** Saves the activity and returns its id, or null if nothing was recorded. */
  async finish(): Promise<string | null> {
    if (!this.recorder || !this.state.activityId) return null;
    const id = this.state.activityId;
    const snap = this.recorder.finish();
    await this.flush();
    await stopLocationUpdates();
    const repos = await getRepos();
    const points = snap.segments.reduce((n, s) => n + s.length, 0);
    let result: string | null = id;
    if (points < 2) {
      await repos.activities.delete(id);
      result = null;
    } else {
      if (this.stepsOn) {
        const n = stepCounter.stop();
        await repos.activities.setSteps(id, n == null ? this.state.steps : this.stepBase + n);
      }
      await repos.activities.finish(id, snap.elapsed);
      if (this.state.nav?.arrived && this.state.route?.id) await repos.routes.markCompleted(this.state.route.id);
    }
    this.reset();
    return result;
  }

  async discard() {
    const id = this.state.activityId;
    await stopLocationUpdates();
    if (this.stepsOn) stepCounter.stop();
    this.recorder?.discard();
    if (id) {
      const repos = await getRepos();
      // Photos taken at stops are files in the app's folder; remove them with the recording.
      for (const p of await repos.activities.photos(id)) await deletePhotoFile(p.path);
      await repos.activities.delete(id);
    }
    this.reset();
  }

  /** Adds a stop where you are now to the running recording. Returns the stop's id. */
  async addStop(): Promise<string> {
    const id = this.state.activityId;
    if (!id) throw new Error('No recording is running.');
    const fresh = this.state.lastFix && this.state.lastFix.time !== undefined && Date.now() - this.state.lastFix.time < 60_000 ? this.state.lastFix : null;
    const at = fresh ?? (await currentPosition()) ?? this.state.lastFix;
    if (!at) throw new Error('Your position is not known yet. Wait for GPS and try again.');
    const repos = await getRepos();
    const stopId = await repos.activities.addStop({ activityId: id, lat: at.lat, lon: at.lon, arrivedAt: Date.now() });
    await this.refreshStops();
    return stopId;
  }

  /** Reloads the running recording's stops after one is added, changed or deleted. */
  async refreshStops() {
    const id = this.state.activityId;
    if (!id) return;
    const stops = await (await getRepos()).activities.stops(id);
    if (this.state.activityId === id) this.set({ stops: stops.map((s) => ({ id: s.id, lat: s.lat, lon: s.lon })) });
  }

  private reset() {
    this.stopTicker();
    Speech.stop();
    this.recorder = null;
    this.tracker = null;
    this.announcer = null;
    this.pending = [];
    this.lastSplit = { distance: 0, elapsed: 0 };
    if (this.stepsOn) stepCounter.stop();
    this.stepsOn = false;
    this.stepBase = 0;
    this.warnedSports = new Set();
    this.lastSportCheck = 0;
    this.set({ sportHint: null, steps: null, activityId: null, recording: null, route: null, nav: null, lastSpoken: null, rerouting: false, rerouteError: null, lineColor: null, stops: [], autoPaused: false, notes: [], noteAhead: null });
  }

  /** Called by the background location task with new fixes. */
  async handleFixes(fixes: TrackPoint[]) {
    if (!this.recorder) {
      // The task can outlive the UI; reload the session from the database.
      if (!(await this.restore())) return;
      (this.recorder as ActivityRecorder | null)?.resume();
      if (this.stepsOn) stepCounter.setPaused(false);
    }
    const rec = this.recorder;
    if (!rec) return;
    let accepted = false;
    const statusBefore = rec.currentStatus;
    for (const f of fixes) {
      // Auto-pause: stops the timer while you stand still and starts it again when you move.
      if (this.settings?.autoPause && rec.currentStatus !== 'finished') {
        this.autoPause ??= new AutoPauseDetector(movingThresholdFor(rec.sport));
        const st0 = rec.currentStatus;
        const act = this.autoPause.update(f, st0 === 'paused' && this.state.autoPaused);
        if (act === 'pause' && st0 === 'recording') {
          rec.pause(f.time);
          this.state.autoPaused = true;
        } else if (act === 'resume' && st0 === 'paused' && this.state.autoPaused) {
          rec.resume(f.time);
          this.state.autoPaused = false;
        }
      }
      if (rec.addFix(f)) {
        this.pending.push(f);
        accepted = true;
      }
      // Very rough fixes (indoors, before GPS lock) would make navigation jump around.
      if (this.tracker && (f.accuracy === undefined || f.accuracy <= 35)) this.navigate(f);
    }
    const last = fixes[fixes.length - 1] ?? null;
    if (last) this.fixAt = Date.now();
    const snap = rec.snapshot();
    this.set({ lastFix: last, recording: snap, autoPaused: this.state.autoPaused });
    if (snap.status !== statusBefore && this.state.activityId) {
      await this.flush();
      const repos = await getRepos();
      await repos.activities.setStatus(this.state.activityId, snap.status === 'paused' ? 'paused' : 'recording', rec.elapsed());
    }
    if (accepted) {
      this.announceSplit(snap.stats.distance, snap.elapsed);
      await this.flush();
      this.checkSportLive(snap);
    }
  }

  /**
   * Added in 0.2.31. Every 30 seconds, looks at the last 5 minutes and, when the speed doesn't fit
   * the type (walking at train speed), says so once per type: on the recording screen, and with a
   * notification when the app isn't open. It never changes the type by itself.
   */
  private checkSportLive(snap: RecordingSnapshot) {
    if (this.settings?.sportCheck === false || snap.status !== 'recording') return;
    const now = Date.now();
    if (now - this.lastSportCheck < 30_000) return;
    this.lastSportCheck = now;
    if (this.warnedSports.has(snap.sport)) return;
    const recent = recentMovement(snap.segments);
    const total = snap.stats.distance;
    const steps = this.state.steps != null && total > 0 ? (this.state.steps * recent.distance) / total : null;
    const hint = checkSport({ sport: snap.sport, distance: recent.distance, movingTime: recent.time, steps });
    if (!hint || !hint.suggest.length) return;
    this.warnedSports.add(snap.sport);
    this.set({ sportHint: hint });
    if (AppState.currentState === 'active') return;
    const imperial = this.units === 'imperial';
    const speed = imperial ? `${Math.round(hint.speedKmh / 1.609)} mph` : `${Math.round(hint.speedKmh)} km/h`;
    const first = SPORT_INFO[hint.suggest[0] as Sport].label.toLowerCase();
    try {
      RecordingNotification?.testReminder?.(
        `Still ${SPORT_INFO[snap.sport].label.toLowerCase()}?`,
        `You're moving at about ${speed}. Open Tracking App to change the type to ${first} or another one.`,
      );
    } catch {
      // Notifications are off; the screen still shows it.
    }
  }

  /** Hides the wrong-type message without changing anything. */
  dismissSportHint() {
    this.set({ sportHint: null });
  }

  /**
   * Added in 0.2.31: changes the type of the running recording, for when the wrong one was picked.
   * Every point, the timer and pauses stay; distance, speed, calories and the line follow the new type.
   */
  async changeSport(sport: Sport) {
    const rec = this.recorder;
    const id = this.state.activityId;
    if (!rec || !id || rec.sport === sport) return;
    await this.flush();
    const repos = await getRepos();
    const a = await repos.activities.get(id);
    const patch: { sport: Sport; name?: string } = { sport };
    if (a && a.name === defaultName(rec.sport, a.startedAt)) patch.name = defaultName(sport, a.startedAt);
    await repos.activities.update(id, patch);
    this.recorder = rec.withSport(sport, fixFilterFor(sport));
    this.autoPause = new AutoPauseDetector(movingThresholdFor(sport));
    if (!this.stepsOn && countsSteps(sport) && (this.settings?.countSteps ?? true)) {
      await ensureStepPermission();
      this.stepsOn = stepCounter.start();
      if (this.stepsOn) {
        this.stepBase = 0;
        await repos.activities.setSteps(id, 0);
        if (rec.currentStatus === 'paused') stepCounter.setPaused(true);
      }
    }
    this.set({ recording: this.recorder.snapshot(), sportHint: null, steps: this.stepsOn ? this.currentSteps() : null });
  }

  private splitLength() {
    return this.units === 'imperial' ? 1609.344 : 1000;
  }

  /** Speaks the total time and the last split's pace (or speed) each kilometre or mile, when turned on. */
  private announceSplit(distance: number, elapsed: number) {
    const step = this.splitLength();
    if (distance < this.lastSplit.distance + step) return;
    const n = Math.floor(distance / step);
    const splitTime = elapsed - this.lastSplit.elapsed;
    const covered = n * step - this.lastSplit.distance;
    this.lastSplit = { distance: n * step, elapsed };
    if (!this.settings?.announceSplits || !this.recorder) return;
    const unit = this.units === 'imperial' ? (n === 1 ? 'mile' : 'miles') : n === 1 ? 'kilometre' : 'kilometres';
    const spoken = (ms: number) => {
      const total = Math.round(ms / 1000);
      const h = Math.floor(total / 3600);
      const m = Math.floor((total % 3600) / 60);
      const s = total % 60;
      return [h ? `${h} ${h === 1 ? 'hour' : 'hours'}` : '', m ? `${m} ${m === 1 ? 'minute' : 'minutes'}` : '', `${s} ${s === 1 ? 'second' : 'seconds'}`].filter(Boolean).join(' ');
    };
    const one = this.units === 'imperial' ? 'mile' : 'kilometre';
    const sport = this.recorder.sport;
    const fast = sport === 'car' || sport === 'two-wheeler' || sport === 'transit' || sport.endsWith('cycling') || sport === 'mountain-biking';
    const per = covered > 0 && splitTime > 0 ? (fast ? `average speed ${Math.round((covered / (splitTime / 1000)) * (this.units === 'imperial' ? 2.23694 : 3.6))} ${this.units === 'imperial' ? 'miles' : 'kilometres'} per hour` : `pace ${spoken((splitTime * step) / covered)} per ${one}`) : '';
    this.say(`${n} ${unit}. Time ${spoken(elapsed)}.${per ? ` Last ${one} ${per}.` : ''}`);
  }

  private navigate(fix: TrackPoint) {
    if (!this.tracker || !this.announcer) return;
    const nav = this.tracker.update(fix);
    this.set({ nav });
    const msg = this.announcer.next(nav, fix.speed ?? 0);
    if (msg) this.say(msg);
    if (nav.nextManeuver && nav.distanceToNextManeuver !== null && nav.distanceToNextManeuver < 30 && this.lastManeuverIndex !== nav.nextManeuver.index) {
      this.lastManeuverIndex = nav.nextManeuver.index;
      if (this.settings?.hapticTurns) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }
    if (this.state.notes.length) {
      const ahead = notesAhead(this.state.notes, nav.distanceAlong, { limit: 1 })[0] ?? null;
      if (ahead?.note.id !== this.state.noteAhead?.note.id || Math.abs((ahead?.ahead ?? 0) - (this.state.noteAhead?.ahead ?? 0)) >= 5) this.set({ noteAhead: ahead });
      const due = nav.offRoute ? null : noteToAnnounce(this.state.notes, nav.distanceAlong, this.announcedNotes, 200 * (this.settings?.announcementScale ?? 1));
      if (due) {
        this.announcedNotes.add(due.note.id);
        const text = due.note.text ? `: ${due.note.text}` : '';
        this.say(`${NOTE_KIND_LABEL[due.note.kind]} ${due.ahead < 15 ? 'here' : `in ${this.spokenDistance(due.ahead)}`}${text}.`);
      }
    }
    if (nav.offRoute) {
      this.offRouteSince ??= Date.now();
      if (this.settings?.rerouteEnabled !== false && Date.now() - this.offRouteSince > 8000 && Date.now() - this.lastReroute > 30_000) {
        void this.reroute(fix);
      }
    } else {
      this.offRouteSince = null;
    }
  }

  /** Plans a new route from the current position to the destination. Needs a connection. */
  private async reroute(from: LatLng) {
    const route = this.state.route;
    if (!route || this.state.rerouting || !this.recorder) return;
    this.lastReroute = Date.now();
    this.set({ rerouting: true, rerouteError: null });
    try {
      const key = await getOrsKey();
      const [best] = await planRouteAny(
        providerContext(),
        key,
        {
          sport: this.recorder.sport,
          waypoints: [from, route.destination],
          speedFactor: FITNESS_SPEED_FACTOR[this.settings?.fitnessLevel ?? 3],
        },
        this.settings?.routingServer,
      );
      if (best && this.recorder) {
        this.setRoute({ ...route, coordinates: best.coordinates, maneuvers: best.maneuvers });
        this.say('New route found.');
      }
    } catch (e) {
      this.set({ rerouteError: `Could not find a new route: ${(e as Error).message} Follow the arrow back to the route.` });
    } finally {
      this.set({ rerouting: false });
    }
  }

  private say(text: string) {
    this.set({ lastSpoken: text });
    if (!this.state.voice) return;
    Speech.speak(text, {
      language: this.settings?.voiceLanguage ?? 'en-US',
      ...(this.settings?.voiceId ? { voice: this.settings.voiceId } : {}),
      volume: this.settings?.voiceVolume ?? 1,
    });
  }

  private async flush() {
    if (this.flushing) await this.flushing;
    if (!this.pending.length || !this.state.activityId || !this.recorder) return;
    const batch = this.pending;
    this.pending = [];
    const segment = Math.max(0, this.recorder.segmentIndex);
    const id = this.state.activityId;
    this.flushing = (async () => {
      try {
        const repos = await getRepos();
        await repos.activities.appendPoints(id, segment, batch);
        await repos.activities.setStatus(id, 'recording', this.recorder?.elapsed() ?? 0);
        if (this.stepsOn) await repos.activities.setSteps(id, this.currentSteps());
      } catch {
        // Keep the points and try again with the next fix.
        this.pending = [...batch, ...this.pending];
      }
    })();
    await this.flushing;
    this.flushing = null;
  }
}

export const session = new Session();

// All-day steps leave out what the phone counts during a car or two-wheeler trip (added in build 80).
let vehicleOn: boolean | null = null;
function syncVehicleSteps() {
  const r = session.snapshot.recording;
  const on = !!session.snapshot.activityId && !!r && isVehicle(r.sport) && r.status === 'recording';
  if (on === vehicleOn) return;
  vehicleOn = on;
  phoneSteps.setVehicle(on);
}
session.subscribe(syncVehicleSteps);
syncVehicleSteps();
onFixes((fixes) => session.handleFixes(fixes));
bindRecordingNotification({
  get snapshot() {
    return session.snapshot;
  },
  subscribe: session.subscribe,
  units: () => session.units,
  pause: () => session.pause(),
  resume: () => session.resume(),
});
