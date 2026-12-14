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
const REMINDER_PREFIX = 'auto-';
/** Recordings shorter than this are thrown away: a walk to the car park isn't a trip. */
export const AUTO_MIN_DISTANCE = 200;

let buffer: TrackPoint[] = [];
let queue: Promise<void> = Promise.resolve();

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
      // Finished or thrown away by hand in the app: count the window as done.
      await repos.settings.set('autoActive', null);
      await repos.settings.set('autoLastRun', { ...s.autoLastRun, [active.routeId]: active.day });
      buffer = [];
      return;
    }
    await session.handleFixes(fixes);
    buffer = autoTrimBuffer([...buffer, ...fixes], 15 * 60_000);
    const route = routes.find((r) => r.id === active.routeId);
    const last = fixes[fixes.length - 1];
    if (route && last && autoArrived(last, route)) {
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
    const i = autoDeparture(buffer, r);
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

// Must be defined at module load so the phone can wake the app with new fixes.
TaskManager.defineTask<{ locations: Location.LocationObject[] }>(AUTO_TASK, async ({ data, error }) => {
  if (error || !data?.locations?.length) return;
  const fixes = data.locations.map(toTrackPoint);
  // One batch at a time, so a start or a stop is never done twice.
  queue = queue.then(() => handle(fixes)).catch(() => undefined);
  await queue;
});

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
    if (!(await watching())) await startWatch(first);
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
