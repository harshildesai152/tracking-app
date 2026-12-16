/**
 * Joins the two links of a group ride so riders reach each other even when
 * only some phones have internet:
 *
 * - Relay: a position heard from a phone close by is passed on once more to
 *   the phones close by, at most 2 hops from the rider, so a line of riders
 *   further apart than one Bluetooth range still see each other.
 * - Gateway up: a rider with internet uploads positions heard close by, so
 *   riders far away see a friend who has no signal.
 * - Gateway down: a phone with internet passes positions it gets online to
 *   phones close by, so a friend with no signal sees the rest of the group.
 *
 * A position is only passed on when it is the newest for that rider, so
 * nothing goes round in circles.
 */
import { GROUP_MAX_HOPS, keepTrailPoint, type GroupPosition } from '@tracking/core';
import { groupRide } from './groupRide';
import { nearbyLink } from './groupNearby';
import * as online from './groupOnline';

/** A phone passes each rider's online positions to phones close by at most this often. */
const DOWN_EVERY_MS = 4000;

let started = false;
const lastDown = new Map<string, number>();
const lastUpTrail = new Map<string, GroupPosition>();

function isRiderMember(uid: string): boolean {
  return groupRide.snapshot.members.some((m) => m.uid === uid && m.role === 'rider');
}

function upload(code: string, p: GroupPosition) {
  online.sendLive(code, p).catch(() => {});
  const last = lastUpTrail.get(p.rider) ?? null;
  if (keepTrailPoint(last, p)) {
    lastUpTrail.set(p.rider, p);
    online.sendTrail(code, [p]).catch(() => {});
  }
}

export function startGroupRelay(): void {
  if (started) return;
  started = true;

  nearbyLink.onPosition = (p, hop) => {
    const a = groupRide.snapshot.active;
    if (!a || p.rider === a.uid) return;
    const advanced = groupRide.take(p, 'nearby');
    if (!advanced) return;
    if (hop < GROUP_MAX_HOPS) nearbyLink.send(p, hop + 1);
    // Only riders may upload, and only for other riders of the group.
    if (a.role === 'rider' && groupRide.snapshot.connected && isRiderMember(p.rider)) upload(a.code, p);
  };

  groupRide.onAdvance = (p, via) => {
    if (via !== 'online') return;
    const a = groupRide.snapshot.active;
    if (!a || p.rider === a.uid || nearbyLink.snapshot.peers === 0) return;
    const now = Date.now();
    if (now - (lastDown.get(p.rider) ?? 0) < DOWN_EVERY_MS) return;
    lastDown.set(p.rider, now);
    nearbyLink.send(p, 1);
  };

  groupRide.subscribe(() => {
    if (!groupRide.snapshot.active) {
      lastDown.clear();
      lastUpTrail.clear();
    }
  });
}
