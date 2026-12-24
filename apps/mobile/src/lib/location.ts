import { ellipsoidToSeaLevel, type TrackPoint } from '@tracking/core';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';

export const LOCATION_TASK = 'tracking-app-location';

type FixHandler = (fixes: TrackPoint[]) => void | Promise<void>;
let handler: FixHandler | null = null;

/** The session registers here; kept separate to avoid an import cycle with the task. */
export function onFixes(h: FixHandler) {
  handler = h;
}

export const toTrackPoint = (l: Location.LocationObject): TrackPoint => ({
  lat: l.coords.latitude,
  lon: l.coords.longitude,
  time: l.timestamp,
  // Android reports height above the WGS84 ellipsoid, which is tens of metres off sea level
  // in many places (about -57 m around Surat). iOS already reports height above sea level.
  ...(l.coords.altitude !== null
    ? {
        ele:
          Platform.OS === 'android'
            ? ellipsoidToSeaLevel(l.coords.latitude, l.coords.longitude, l.coords.altitude)
            : l.coords.altitude,
      }
    : {}),
  ...(l.coords.accuracy !== null ? { accuracy: l.coords.accuracy } : {}),
  ...(l.coords.speed !== null && l.coords.speed >= 0 ? { speed: l.coords.speed } : {}),
  ...(l.coords.heading !== null && l.coords.heading >= 0 ? { heading: l.coords.heading } : {}),
});

// Must be defined at module load so the OS can wake the app with new fixes.
TaskManager.defineTask<{ locations: Location.LocationObject[] }>(LOCATION_TASK, async ({ data, error }) => {
  if (error || !data?.locations?.length) return;
  await handler?.(data.locations.map(toTrackPoint));
});

export class PermissionError extends Error {}

/** Asks for location permission: while in use first, then background so recording continues with the screen off. */
export async function ensureLocationPermission(background: boolean): Promise<void> {
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== 'granted') throw new PermissionError('Location permission is off. Turn it on in your phone settings to record and navigate.');
  if (background) {
    const bg = await Location.requestBackgroundPermissionsAsync();
    if (bg.status !== 'granted') {
      throw new PermissionError(
        Platform.OS === 'android'
          ? 'To keep recording with the screen off, set location access to "Allow all the time" in your phone settings.'
          : 'To keep recording with the screen off, set location access to "Always" in your phone settings.',
      );
    }
  }
}

const ACCURACY = {
  high: { accuracy: Location.Accuracy.BestForNavigation, distanceInterval: 3, timeInterval: 1000 },
  balanced: { accuracy: Location.Accuracy.High, distanceInterval: 8, timeInterval: 3000 },
  'low-power': { accuracy: Location.Accuracy.Balanced, distanceInterval: 20, timeInterval: 10_000 },
} as const;

/**
 * `whileStill` (added in build 70, for auto-pause): keep positions coming while standing still,
 * so the app can tell you stopped. Without it the phone sends one only after a few metres.
 */
export async function startLocationUpdates(mode: keyof typeof ACCURACY, background = true, whileStill = false): Promise<void> {
  await ensureLocationPermission(background);
  // Build 96: a registration left over from before (after an app update, or the app being closed)
  // can say "started" while no positions come, so recording waited for GPS for ever. Start afresh.
  if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) await Location.stopLocationUpdatesAsync(LOCATION_TASK).catch(() => {});
  await Location.startLocationUpdatesAsync(LOCATION_TASK, {
    ...ACCURACY[mode],
    ...(whileStill ? { distanceInterval: 0 } : {}),
    activityType: Location.ActivityType.Fitness,
    pausesUpdatesAutomatically: false,
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle: 'Tracking App is recording',
      notificationBody: 'Your route is being recorded on this phone.',
      notificationColor: '#4F7B00',
      killServiceOnDestroy: false,
    },
  });
}

export async function stopLocationUpdates(): Promise<void> {
  if (await TaskManager.isTaskRegisteredAsync(LOCATION_TASK)) {
    if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) await Location.stopLocationUpdatesAsync(LOCATION_TASK);
  }
}

/** The phone's last known position, at once (no wait for a fresh fix). */
export async function lastKnownPosition(): Promise<TrackPoint | null> {
  await ensureLocationPermission(false);
  const l = await Location.getLastKnownPositionAsync({ maxAge: 24 * 3600_000 });
  return l ? toTrackPoint(l) : null;
}

/** One quick fix for centring the map or the SOS screen. Falls back to the last known position. */
export async function currentPosition(): Promise<TrackPoint | null> {
  await ensureLocationPermission(false);
  try {
    const l = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
    return toTrackPoint(l);
  } catch {
    const l = await Location.getLastKnownPositionAsync();
    return l ? toTrackPoint(l) : null;
  }
}
