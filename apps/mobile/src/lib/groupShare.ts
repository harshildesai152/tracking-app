/**
 * Sends this phone's own position to its group ride while it records, at most
 * every 3 seconds, with a thin trail. Watching members and phones that are not
 * in a group send nothing.
 */
import { GroupSender } from '@tracking/core';
import { groupRide } from './groupRide';
import * as online from './groupOnline';
import { session } from './session';

let sender: GroupSender | null = null;
let senderKey = '';
let started = false;

function sync() {
  const a = groupRide.snapshot.active;
  const key = a && a.role === 'rider' ? `${a.code}:${a.uid}` : '';
  if (key !== senderKey) {
    sender?.stop();
    sender = null;
    senderKey = key;
    if (a && key) {
      const code = a.code;
      sender = new GroupSender(a.uid, {
        sendLive: (p) => online.sendLive(code, p),
        sendTrail: (points) => online.sendTrail(code, points),
        // No signal: Firebase keeps the newest writes and sends them when the phone is back online.
        onError: () => {},
      });
    }
  }
  const s = session.snapshot;
  const fix = s.lastFix;
  if (sender && s.recording && fix && fix.time !== undefined) sender.offer({ ...fix, time: fix.time });
}

/** Starts watching once, when the app opens. */
export function startGroupSharing(): void {
  if (started) return;
  started = true;
  groupRide.subscribe(sync);
  session.subscribe(sync);
  sync();
}

/** Whether this phone is sending its position to a group right now. */
export function isSharingPosition(): boolean {
  return sender !== null && !!session.snapshot.recording;
}
