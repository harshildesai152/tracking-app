/**
 * Group ride alerts and the group line in the recording notification.
 *
 * Every 10 seconds while in a group, it looks at the other riders and says when one
 * stops for 3 minutes, leaves the route this phone follows, or is not heard for
 * 2 minutes. With the app open the alert shows on the Record map and the group page
 * and the phone buzzes once; with the app in the background it comes as a notification.
 * It only reads what the group already shares, and sends nothing.
 */
import { formatDistance, GroupWatch, groupAlertText, haversine, watchRoute, type RiderTrack, type WatchRoute } from '@tracking/core';
import * as Haptics from 'expo-haptics';
import { AppState } from 'react-native';
import { RecordingNotification } from '../../modules/recording-notification';
import { groupRide } from './groupRide';
import { setNotificationExtra } from './recordingNotification';
import { session } from './session';

export interface ShownGroupAlert {
  id: number;
  title: string;
  text: string;
  at: number;
}

type Listener = () => void;

const CHECK_EVERY_MS = 10_000;
/** An alert stays on the map for 2 minutes unless closed. */
const SHOW_MS = 2 * 60_000;

const watch = new GroupWatch();
const listeners = new Set<Listener>();
let alertsOn = true;
let started = false;
let lastCheck = 0;
let nextId = 1;
let current: ShownGroupAlert | null = null;
let routeLine: unknown = null;
let route: WatchRoute | null = null;

function emit() {
  for (const l of listeners) l();
}

function show(a: ShownGroupAlert) {
  current = a;
  emit();
  if (AppState.currentState === 'active') {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
    return;
  }
  try {
    RecordingNotification?.testReminder?.(a.title, a.text);
  } catch {
    // Notifications are off; the alert still shows in the app.
  }
}

/** The other riders' tracks, leaving out this phone and members who only watch. */
function otherRiders(): Array<{ track: RiderTrack; name: string }> {
  const g = groupRide.snapshot;
  const me = g.active?.uid;
  const out: Array<{ track: RiderTrack; name: string }> = [];
  for (const m of g.members) {
    if (m.uid === me || m.role !== 'rider') continue;
    const track = g.riders[m.uid];
    if (track) out.push({ track, name: m.name });
  }
  return out;
}

function check(now = Date.now()) {
  const g = groupRide.snapshot;
  if (!g.active || !alertsOn) {
    watch.reset();
    if (current) {
      current = null;
      emit();
    }
    return;
  }
  if (current && now - current.at > SHOW_MS) {
    current = null;
    emit();
  }
  if (now - lastCheck < CHECK_EVERY_MS) return;
  lastCheck = now;
  const s = session.snapshot;
  const line = s.recording ? (s.route?.coordinates ?? null) : null;
  if (line !== routeLine) {
    routeLine = line;
    route = watchRoute(line);
  }
  const riders = otherRiders();
  const alerts = watch.check(
    now,
    riders.map((r) => r.track),
    route,
  );
  for (const a of alerts) {
    const name = riders.find((r) => r.track.rider === a.rider)?.name ?? 'A rider';
    show({ id: nextId++, ...groupAlertText(a, name), at: now });
  }
}

let lineAt = 0;
let lineCache: string | null = null;

/** "Group: 4 riders · farthest Ravi 1.2 km", or null when not in a group. Worked out at most every 10 seconds. */
function groupLine(): string | null {
  const now = Date.now();
  if (now - lineAt < CHECK_EVERY_MS) return lineCache;
  lineAt = now;
  const g = groupRide.snapshot;
  if (!g.active) return (lineCache = null);
  const count = g.members.filter((m) => m.role === 'rider').length;
  let text = `Group: ${count} ${count === 1 ? 'rider' : 'riders'}`;
  const me = session.snapshot.lastFix;
  let far: { name: string; d: number } | null = null;
  if (me) {
    for (const { track, name } of otherRiders()) {
      const p = track.latest;
      if (!p || now - track.heardAt > 60_000) continue;
      const d = haversine(me, p);
      if (!far || d > far.d) far = { name, d };
    }
  }
  if (far) text += ` · farthest ${far.name} ${formatDistance(far.d, session.units)}`;
  return (lineCache = text);
}

export const groupAlerts = {
  get current() {
    return current;
  },
  subscribe(l: Listener): () => void {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  dismiss() {
    if (!current) return;
    current = null;
    emit();
  },
};

/** Turns rider alerts on or off (from Settings). */
export function setGroupAlertsOn(on: boolean): void {
  alertsOn = on;
  if (!on) check();
}

/** Starts watching once, when the app opens. */
export function startGroupWatch(): void {
  if (started) return;
  started = true;
  groupRide.subscribe(() => check());
  // GPS fixes keep arriving with the screen off while recording, so checks carry on then too.
  session.subscribe(() => check());
  setInterval(() => check(), CHECK_EVERY_MS);
  setNotificationExtra(groupLine);
}
