/**
 * Sends this phone's own position to its group ride while it records, and
 * runs the link to phones close by while it is in a group.
 *
 * Online: at most every 3 seconds, with a thin trail.
 * Phones close by: at most every 2 seconds, straight to them, no internet needed.
 * Battery under 15% and not charging: both every 10 seconds.
 * Inside the privacy zone (when the rider chose to hide there): nothing is sent.
 * Watching members and phones that are not in a group send nothing.
 */
import { registerGroupPush } from './groupPush';
import { startGroupTrackSaver } from './groupTracks';
import { GROUP_SEND_LOW_BATTERY_MS, GROUP_SEND_NEARBY_MS, GROUP_SEND_ONLINE_MS, GroupSender, haversine } from '@tracking/core';
import { groupBattery } from './groupBattery';
import { groupRide } from './groupRide';
import { nearbyLink } from './groupNearby';
import { startGroupRelay } from './groupRelay';
import * as online from './groupOnline';
import { session } from './session';

let onlineSender: GroupSender | null = null;
let nearbySender: GroupSender | null = null;
let senderKey = '';
/** Build 97: true once the paused position went out, so nothing more is sent while paused. */
let pausedSent = false;
/** Build 103: the recording whose start already cleared this rider's old shared line. */
let trailClearedFor = 0;
let nearbyWanted = false;
let nearbyCode = '';
let started = false;
let hideZone: { lat: number; lon: number; radius: number } | null = null;
let hidden = false;
const hiddenListeners = new Set<() => void>();

function setHidden(next: boolean) {
  if (next === hidden) return;
  hidden = next;
  for (const l of hiddenListeners) l();
}

function syncNearby() {
  const a = groupRide.snapshot.active;
  const want = nearbyWanted && a ? a.code : '';
  if (want === nearbyCode) return;
  nearbyCode = want;
  if (want) void nearbyLink.start(want);
  else nearbyLink.stop();
}

function sync() {
  syncNearby();
  const a = groupRide.snapshot.active;
  // Build 102: in a group, keep this phone's notification token saved so friends can reach it.
  if (a) void registerGroupPush();
  const key = a && a.role === 'rider' ? `${a.code}:${a.uid}` : '';
  if (key !== senderKey) {
    onlineSender?.stop();
    nearbySender?.stop();
    onlineSender = null;
    nearbySender = null;
    senderKey = key;
    if (a && key) {
      const code = a.code;
      onlineSender = new GroupSender(a.uid, {
        sendLive: (p) => online.sendLive(code, p),
        sendTrail: (points) => online.sendTrail(code, points),
        // No signal: Firebase keeps the newest writes and sends them when the phone is back online.
        onError: () => {},
      });
      nearbySender = new GroupSender(
        a.uid,
        {
          sendLive: async (p) => void nearbyLink.send(p),
          sendTrail: async () => {},
        },
        GROUP_SEND_NEARBY_MS,
      );
    }
  }
  const s = session.snapshot;
  const fix = s.lastFix;
  if (onlineSender || nearbySender) {
    groupBattery.poke();
    const low = groupBattery.low;
    onlineSender?.setInterval(low ? GROUP_SEND_LOW_BATTERY_MS : GROUP_SEND_ONLINE_MS);
    nearbySender?.setInterval(low ? GROUP_SEND_LOW_BATTERY_MS : GROUP_SEND_NEARBY_MS);
  }
  const inZone = !!(hideZone && hideZone.radius > 0 && fix && haversine(fix, hideZone) < hideZone.radius);
  setHidden(inZone && !!onlineSender);
  const startedAt = s.recording?.startedAt ?? 0;
  if (a && a.role === 'rider' && startedAt && startedAt !== trailClearedFor) {
    trailClearedFor = startedAt;
    // Only for a recording that has just started, not one picked up again after the app reopened.
    if (Date.now() - startedAt < 2 * 60_000) void online.clearMyTrail(a.code).catch(() => {});
  }
  const paused = s.recording?.status === 'paused';
  if (!paused) pausedSent = false;
  if (s.recording && fix && fix.time !== undefined && !inZone && !(paused && pausedSent)) {
    // Build 97: when the recording is paused, one last position marked paused goes out, then nothing
    // until you resume, so the server gets no writes and friends see you as paused.
    const f = { ...fix, time: paused ? Math.max(fix.time, Date.now()) : fix.time, still: paused, paused };
    onlineSender?.offer(f);
    nearbySender?.offer(f);
    if (paused) pausedSent = true;
  }
}

/** Starts watching once, when the app opens. */
export function startGroupSharing(): void {
  if (started) return;
  started = true;
  startGroupRelay();
  startGroupTrackSaver();
  groupRide.subscribe(sync);
  session.subscribe(sync);
  groupBattery.subscribe(sync);
  sync();
}

/** Turns the link to phones close by on or off (from Settings). It also needs the permissions. */
export function setNearbyWanted(on: boolean): void {
  nearbyWanted = on;
  if (started) syncNearby();
}

/** Tries the link to phones close by again, for example right after the permissions were allowed. */
export function restartNearby(): void {
  nearbyCode = '';
  nearbyLink.stop();
  if (started) syncNearby();
}

/** Whether this phone is sending its position to a group right now. */
export function isSharingPosition(): boolean {
  return onlineSender !== null && !!session.snapshot.recording;
}

/** Sends nothing while inside this zone. Null sends everywhere. */
export function setGroupHideZone(zone: { lat: number; lon: number; radius: number } | null): void {
  hideZone = zone;
  if (started) sync();
}

/** Whether this phone is holding back its position right now because it is inside the privacy zone. */
export const groupHidden = {
  get value() {
    return hidden;
  },
  subscribe(l: () => void): () => void {
    hiddenListeners.add(l);
    return () => hiddenListeners.delete(l);
  },
};
