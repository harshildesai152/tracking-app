/**
 * Group ride tracks in your timeline (added in build 87). When you finish a recording during a
 * group ride, the other riders' lines that this phone received during it are saved with your
 * activity, on this phone only. Nothing new is sent or kept online.
 */
import { groupColors, riderColor, trailLinesForMap } from '@tracking/core';
import { getRepos } from './db';
import { groupRide } from './groupRide';
import { session } from './session';

let current: { id: string; startedAt: number } | null = null;
let started = false;

/** Build 103: whether friends' lines are saved with the activity being finished (asked at Finish). */
let saveFriendLines = true;
export function setSaveFriendLines(on: boolean) {
  saveFriendLines = on;
}

async function saveFor(id: string, startedAt: number) {
  const wanted = saveFriendLines;
  saveFriendLines = true;
  if (!wanted) return;
  const g = groupRide.snapshot;
  const me = g.active?.uid;
  if (!g.active) return;
  const repos = await getRepos();
  const a = await repos.activities.get(id);
  // Only a finished activity (not a discarded one) gets the group's lines.
  if (!a || a.status !== 'finished') return;
  const end = (a.startedAt ?? startedAt) + Math.max(a.elapsed, 0) + 10 * 60_000;
  const from = (a.startedAt ?? startedAt) - 60_000;
  // Build 101: the saved lines get the same clash-free colours as on the map.
  const palette = groupColors(
    g.members.filter((x) => x.uid !== me).map((x) => x.slot),
    a.lineColor ?? '#4FD1C5',
  );
  const tracks = Object.entries(g.riders)
    .filter(([uid]) => uid !== me)
    .flatMap(([uid, track]) => {
      const m = g.members.find((x) => x.uid === uid);
      // Each unbroken piece of the rider's line is kept on its own (build 89).
      return trailLinesForMap(track.trail.filter((p) => p.t >= from && p.t <= Math.max(end, a.endedAt ?? 0))).map((points) => ({ rider: uid, name: m?.name ?? 'Rider', color: (m ? palette.get(m.slot) : undefined) ?? riderColor(m?.slot ?? 7), points }));
    })
    .filter((t) => t.points.length >= 2);
  if (tracks.length) await repos.groupTracks.save(id, tracks);
}

/** Watches recordings start and end; called once when the app opens. */
export function startGroupTrackSaver() {
  if (started) return;
  started = true;
  session.subscribe(() => {
    const s = session.snapshot;
    if (s.activityId) {
      if (current?.id !== s.activityId) current = { id: s.activityId, startedAt: s.recording?.startedAt ?? Date.now() };
      return;
    }
    if (!current) return;
    const done = current;
    current = null;
    // The finished activity is written just before the session clears it.
    setTimeout(() => void saveFor(done.id, done.startedAt).catch(() => {}), 1500);
  });
}
