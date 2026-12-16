/**
 * Sends this phone's own position to its group ride while it records, and
 * runs the link to phones close by while it is in a group.
 *
 * Online: at most every 3 seconds, with a thin trail.
 * Phones close by: at most every 2 seconds, straight to them, no internet needed.
 * Battery under 15% and not charging: both every 10 seconds.
 * Watching members and phones that are not in a group send nothing.
 */
import { GROUP_SEND_LOW_BATTERY_MS, GROUP_SEND_NEARBY_MS, GROUP_SEND_ONLINE_MS, GroupSender } from '@tracking/core';
import { groupBattery } from './groupBattery';
import { groupRide } from './groupRide';
import { nearbyLink } from './groupNearby';
import { startGroupRelay } from './groupRelay';
import * as online from './groupOnline';
import { session } from './session';

let onlineSender: GroupSender | null = null;
let nearbySender: GroupSender | null = null;
let senderKey = '';
let nearbyWanted = false;
let nearbyCode = '';
let started = false;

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
  if (s.recording && fix && fix.time !== undefined) {
    const f = { ...fix, time: fix.time };
    onlineSender?.offer(f);
    nearbySender?.offer(f);
  }
}

/** Starts watching once, when the app opens. */
export function startGroupSharing(): void {
  if (started) return;
  started = true;
  startGroupRelay();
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
