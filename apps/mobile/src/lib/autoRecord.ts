import {
  autoArrived,
  autoDeparture,
  autoNextWindow,
  autoOpenWindow,
  autoRouteReady,
  autoShouldWatch,
  autoStillFor,
  autoTrimBuffer,
  formatDistance,
  formatDuration,
  type AutoRoute,
  type TrackPoint,
} from '@tracking/core';
import type { AppSettings } from '@tracking/db';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import { RecordingNotification } from '../../modules/recording-notification';
import { clockLabel } from './autoRecordText';
import { getRepos } from './db';
import { toTrackPoint } from './location';
import { ensureNotificationPermission } from './recordingNotification';
import { session } from './session';

/**
 * Auto recording (added in 0.2.28). During a route's time window a separate location task
 * watches for you to set off, starts a recording from the moment you began to move, and stops
 * it at the end point (or after standing still, when that is set). Manual recording, its
 * location task and its notification are left exactly as they were.
 *
 * Android only lets the app start location watching while the app is open. So at the start of
 * each window a notification asks for one tap, which opens the app and starts the watch; from
 * then on it records without any more taps. The watch stops by itself when the window ends,
 * so GPS is not on all day.
 */

export const AUTO_TASK = 'tracking-app-auto-watch';
/**
 * Added in build 70: a geofence around each route's start point. The phone tells the app when you
 * leave it, even with the app closed, so the watch can start then without anyone opening the app.
 */
export const AUTO_FENCE_TASK = 'tracking-app-auto-fence';
/** How long after leaving the start area a ride further away still counts as this route's trip. */
const LEFT_START_MS = 20 * 60_000;
const REMINDER_PREFIX = 'auto-';
/** Recordings shorter than this are thrown away: a walk to the car park isn't a trip. */
export const AUTO_MIN_DISTANCE = 200;

let buffer: TrackPoint[] = [];
let queue: Promise<void> = Promise.resolve();
/** When the watch last sent a fix, in this app process; used to restart a watch that went quiet. */
let lastWatchFix = 0;

export const autoSupported = Platform.OS === 'android';

const offsetNow = () => -new Date().getTimezoneOffset();

/** Routes with the day each last recorded, as the rules in core expect. */
function withLastRun(s: AppSettings): AutoRoute[] {
  return s.autoRoutes.map((r) => ({ ...r, lastRun: s.autoLastRun[r.id] ?? null }));
}

function notify(title: string, text: string) {
  try {
    RecordingNotification?.testReminder?.(title, text);
  } catch {
    // Notifications are off; the recording is still saved.
  }
}

async function watching(): Promise<boolean> {
  try {
    return await Location.hasStartedLocationUpdatesAsync(AUTO_TASK);
  } catch {
    return false;
  }
}

async function stopWatch() {
  buffer = [];
  try {
    if (await watching()) await Location.stopLocationUpdatesAsync(AUTO_TASK);
  } catch {
    // Already stopped.
  }
}

async function startWatch(route: AutoRoute) {
  const where = route.mode !== 'free' && route.start ? `you leave ${route.start.label}` : 'you start moving';
  await Location.startLocationUpdatesAsync(AUTO_TASK, {
    accuracy: Location.Accuracy.BestForNavigation,
    timeInterval: 1000,
    distanceInterval: 0,
    activityType: Location.ActivityType.Fitness,
    pausesUpdatesAutomatically: false,
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle: `Auto recording is ready: ${route.name}`,
      notificationBody: `Recording starts by itself when ${where}.`,
      notificationColor: '#4F7B00',
      killServiceOnDestroy: false,
    },
  });
}

/** Ends the auto recording: saves it, or drops it when it is too short, and notes the window as done. */
async function finishAuto(s: AppSettings, reason: string) {
  const active = s.autoActive;
  if (!active) return;
  const repos = await getRepos();
  const snap = session.snapshot.recording;
  const distance = snap?.stats.distance ?? 0;
  const elapsed = snap?.elapsed ?? 0;
  const route = s.autoRoutes.find((r) => r.id === active.routeId);
  let id: string | null = null;
  if (session.snapshot.activityId === active.activityId) id = await session.finish();
  if (id && distance < AUTO_MIN_DISTANCE) {
    await repos.activities.delete(id);
    id = null;
  }
  await repos.settings.set('autoActive', null);
  await repos.settings.set('autoLastRun', { ...s.autoLastRun, [active.routeId]: active.day });
  buffer = [];
  if (id) notify('Auto recording saved', `${route?.name ?? 'Trip'}: ${formatDistance(distance, s.units)} in ${formatDuration(elapsed)}. ${reason}`);
  else if (route) notify('Auto recording not kept', `${route.name}: shorter than ${AUTO_MIN_DISTANCE} m, so it wasn't saved.`);
}

async function handle(fixes: TrackPoint[]) {
  const repos = await getRepos();
  const s = await repos.settings.getAll();
  // Gives a session woken in the background the saved settings, without undoing changes made during a recording.
  if (!session.active) session.configure(s);
  if (!s.autoRecord) {
    await stopWatch();
    return;
  }
  const now = Date.now();
  const routes = withLastRun(s);
  const active = s.autoActive;

  if (active) {
    // Picks up the recording if the app was closed and opened again by the phone.
    if (!session.active) await session.restore();
    if (session.snapshot.activityId !== active.activityId) {
      // Finished or thrown away by hand in the app: count the window as done, unless it was
      // saved shorter than a trip (build 70), so a short walk stopped by hand keeps the ride home.
      const saved = await repos.activities.get(active.activityId).catch(() => null);
      const short = saved !== null && saved !== undefined && (saved.distance ?? 0) < AUTO_MIN_DISTANCE;
      await repos.settings.set('autoActive', null);
      if (!short) await repos.settings.set('autoLastRun', { ...s.autoLastRun, [active.routeId]: active.day });
      buffer = [];
      return;
    }
    await session.handleFixes(fixes);
    buffer = autoTrimBuffer([...buffer, ...fixes], 15 * 60_000);
    const route = routes.find((r) => r.id === active.routeId);
    // Every fix in the batch counts (build 74), so riding through the end circle isn't missed.
    if (route && fixes.some((f) => autoArrived(f, route))) {
      await finishAuto(s, `Stopped at ${route.end?.label ?? 'the end point'}.`);
    } else if (route?.stillStopMin && autoStillFor(buffer) >= route.stillStopMin * 60_000) {
      await finishAuto(s, `Stopped after ${route.stillStopMin} min standing still.`);
    }
    // The next batch reads the saved state again and stops the watch when no window is left.
    return;
  }

  const open = routes.filter((r) => autoShouldWatch(r, now, offsetNow()));
  if (open.length === 0) {
    await stopWatch();
    return;
  }
  // A recording started by hand is left alone.
  if (session.active) return;
  buffer = autoTrimBuffer([...buffer, ...fixes], 3 * 60_000);
  for (const r of open) {
    const left = s.autoLeftAt[r.id];
    const i = autoDeparture(buffer, r, { leftStart: left !== undefined && now - left < LEFT_START_MS });
    if (i === null) continue;
    const day = autoOpenWindow(r, now, offsetNow());
    if (!day) continue;
    const seed = buffer.slice(i);
    buffer = [];
    const activityId = await session.startFrom(r.sport, seed);
    await repos.settings.set('autoActive', { routeId: r.id, day, activityId });
    return;
  }
}

/**
 * Added in build 73: you left the start area outside the route's hours, so nothing records.
 * Says so once a day, so a trip at another time isn't lost without a word.
 */
async function offHours(s: AppSettings, r: AutoRoute) {
  // Inside its hours but already recorded today: nothing to say.
  if (autoShouldWatch({ ...r, lastRun: null }, Date.now(), offsetNow())) return;
  const day = new Date(Date.now() + offsetNow() * 60_000).toISOString().slice(0, 10);
  if (s.autoOffHoursDay[r.id] === day) return;
  const repos = await getRepos();
  await repos.settings.set('autoOffHoursDay', { ...s.autoOffHoursDay, [r.id]: day });
  const hours = r.from === r.to ? 'on its days' : `from ${clockLabel(r.from)} to ${clockLabel(r.to)}`;
  notify(
    `You left ${r.start?.label ?? 'the start point'}, not recording`,
    `${r.name} only watches ${hours}. Tap to open the app and record this trip yourself.`,
  );
}

// Must be defined at module load so the phone can wake the app with new fixes.
TaskManager.defineTask<{ locations: Location.LocationObject[] }>(AUTO_TASK, async ({ data, error }) => {
  if (error || !data?.locations?.length) return;
  lastWatchFix = Date.now();
  const fixes = data.locations.map(toTrackPoint);
  // One batch at a time, so a start or a stop is never done twice.
  queue = queue.then(() => handle(fixes)).catch(() => undefined);
  await queue;
});

/**
 * You left a route's start area (build 70). During its window, notes the time and starts the watch.
 * Android lets an app start location from the background right after a geofence event; when the
 * phone still refuses, a notification asks for one tap instead.
 */
async function onLeftStart(routeId: string): Promise<{ route: AutoRoute; before: number } | null> {
  const repos = await getRepos();
  const s = await repos.settings.getAll();
  if (!s.autoRecord || s.autoActive || session.active) return null;
  const r = withLastRun(s).find((x) => x.id === routeId);
  if (!r) return null;
  // Fences set just now report where you already are; that isn't you leaving.
  if (Date.now() - fenceSetAt < 60_000) return null;
  if (!autoShouldWatch(r, Date.now(), offsetNow())) {
    await offHours(s, r);
    return null;
  }
  await repos.settings.set('autoLeftAt', { ...s.autoLeftAt, [r.id]: Date.now() });
  if (await watching()) return null;
  const before = lastWatchFix;
  try {
    await startWatch(r);
  } catch {
    // Refused; the notification covers it.
  }
  return { route: r, before };
}

TaskManager.defineTask<{ eventType: Location.GeofencingEventType; region: Location.LocationRegion }>(AUTO_FENCE_TASK, async ({ data, error }) => {
  if (error || !data?.region?.identifier) return;
  if (data.eventType !== Location.GeofencingEventType.Exit) return;
  const id = data.region.identifier;
  const job = queue.then(() => onLeftStart(id)).catch(() => null);
  queue = job.then(() => undefined);
  const started = await job;
  if (!started) return;
  // When no fix has come within 45 seconds, the phone didn't let the watch start: ask for a tap.
  await new Promise((done) => setTimeout(done, 45_000));
  if (lastWatchFix === started.before) {
    const r = started.route;
    notify(`You left ${r.start?.label ?? 'the start point'}`, `Tap to record ${r.name}. It picks up your trip from where you are.`);
  }
});

/** When the fences were last set, in this app process. */
let fenceSetAt = 0;
let fenceKey = '';

/** Sets a fence around the start point of each route that has one. Needs "Allow all the time". */
async function syncFences(s: AppSettings) {
  const regions: Location.LocationRegion[] = [];
  if (s.autoRecord) {
    for (const r of s.autoRoutes) {
      if (!r.on || r.mode === 'free' || !r.start || !autoRouteReady(r)) continue;
      // Phones notice geofences reliably from about 100 to 150 m.
      regions.push({ identifier: r.id, latitude: r.start.lat, longitude: r.start.lon, radius: Math.max(150, r.radius + 100), notifyOnEnter: false, notifyOnExit: true });
    }
  }
  const key = JSON.stringify(regions);
  if (key === fenceKey) return;
  try {
    const on = await Location.hasStartedGeofencingAsync(AUTO_FENCE_TASK);
    if (regions.length === 0) {
      if (on) await Location.stopGeofencingAsync(AUTO_FENCE_TASK);
    } else {
      fenceSetAt = Date.now();
      await Location.startGeofencingAsync(AUTO_FENCE_TASK, regions);
    }
    fenceKey = key;
  } catch {
    // No background location yet; tried again next time the app opens.
  }
}

/** Sets the window-start notifications to match the routes. */
function syncReminders(s: AppSettings) {
  const mod = RecordingNotification;
  if (!mod?.setReminder || !mod.cancelReminder) return;
  const want = new Set<string>();
  if (s.autoRecord) {
    for (const r of s.autoRoutes) {
      if (!r.on || !autoRouteReady(r)) continue;
      if (r.repeat === 'once' && (!r.date || r.date < new Date(Date.now() + offsetNow() * 60_000).toISOString().slice(0, 10))) continue;
      const id = REMINDER_PREFIX + r.id;
      want.add(id);
      const days = r.repeat === 'daily' ? [] : r.repeat === 'weekdays' ? [2, 3, 4, 5, 6] : r.repeat === 'days' ? r.days : [0];
      try {
        mod.setReminder({
          id,
          hour: Math.floor(r.from / 60),
          minute: r.from % 60,
          title: `Auto recording: ${r.name}`,
          text: 'Tap to get it ready. Keep location on, and it records by itself.',
          // 0 matches no weekday, so a one-day route fires only on its date.
          days,
          extraDates: r.repeat === 'once' && r.date ? [r.date] : [],
        });
      } catch {
        // Reminders aren't available on this build.
      }
    }
  }
  for (const id of mod.reminderIds?.() ?? []) {
    if (id.startsWith(REMINDER_PREFIX) && !want.has(id)) {
      try {
        mod.cancelReminder(id);
      } catch {
        // Already gone.
      }
    }
  }
}

export type AutoWatchState =
  | { kind: 'off' }
  | { kind: 'recording'; route: string }
  | { kind: 'watching'; route: string }
  | { kind: 'needs-permission' }
  | { kind: 'location-off' }
  | { kind: 'waiting'; route: string; at: number }
  | { kind: 'none' };

/** Background location ("Allow all the time") is what lets the watch keep going with the screen off. */
export async function autoPermissionOk(): Promise<boolean> {
  try {
    const fg = await Location.getForegroundPermissionsAsync();
    const bg = await Location.getBackgroundPermissionsAsync();
    return fg.status === 'granted' && bg.status === 'granted';
  } catch {
    return false;
  }
}

/**
 * Called while the app is open: sets the notifications, and starts the watch when a window is
 * open (Android allows that only now) or stops it when none is. Safe to call often.
 */
export async function syncAutoWatch(): Promise<AutoWatchState> {
  if (!autoSupported) return { kind: 'off' };
  try {
    const repos = await getRepos();
    const s = await repos.settings.getAll();
    syncReminders(s);
    void syncFences(s);
    if (!s.autoRecord) {
      if (!s.autoActive) await stopWatch();
      return { kind: 'off' };
    }
    const routes = withLastRun(s);
    if (s.autoActive) {
      return { kind: 'recording', route: routes.find((r) => r.id === s.autoActive?.routeId)?.name ?? 'Trip' };
    }
    const now = Date.now();
    const open = routes.filter((r) => autoShouldWatch(r, now, offsetNow()));
    const first = open[0];
    if (!first) {
      await stopWatch();
      const next = autoNextWindow(routes, now, offsetNow());
      return next ? { kind: 'waiting', route: next.route.name, at: next.at } : { kind: 'none' };
    }
    if (!(await autoPermissionOk())) return { kind: 'needs-permission' };
    if (!(await Location.hasServicesEnabledAsync())) return { kind: 'location-off' };
    if (await watching()) {
      // A watch that sends nothing for two minutes (the phone stopped its service) starts again.
      if (lastWatchFix !== 0 && Date.now() - lastWatchFix > 120_000) {
        await stopWatch();
        await startWatch(first);
        lastWatchFix = Date.now();
      }
    } else {
      await startWatch(first);
      lastWatchFix = Date.now();
    }
    return { kind: 'watching', route: first.name };
  } catch {
    return { kind: 'off' };
  }
}

/** Asks for location "Allow all the time" and notifications, from the setup page. */
export async function askAutoPermissions(): Promise<boolean> {
  try {
    const fg = await Location.requestForegroundPermissionsAsync();
    if (fg.status !== 'granted') return false;
    const bg = await Location.requestBackgroundPermissionsAsync();
    await ensureNotificationPermission();
    return bg.status === 'granted';
  } catch {
    return false;
  }
}
