import { isVehicle, type Sport, type TrackPoint } from '@tracking/core';
import type { AppSettings, Repositories } from '@tracking/db';
import { getElevations, matchToRoads } from '@tracking/providers';
import { providerContext } from './providers';

/** Sports whose recordings follow roads and paths closely enough to be matched to them. */
export const MATCHABLE: ReadonlySet<Sport> = new Set<Sport>(['car', 'two-wheeler', 'road-cycling', 'gravel-cycling', 'walking', 'running']);

/** Looks up ground heights for every recorded point (sends the positions to Open-Meteo). */
export async function correctActivityElevation(repos: Repositories, id: string) {
  // Heights are stored for every recorded fix, including ones left off the drawn line.
  const pts = (await repos.activities.segments(id, { raw: true })).flat();
  const eles = await getElevations(providerContext(), pts);
  if (eles.filter((e) => Number.isFinite(e)).length < pts.length * 0.8) throw new Error('The elevation service did not return heights for this track.');
  await repos.activities.setMapElevations(id, eles.map((e) => (Number.isFinite(e) ? e : null)));
}

/** Matches the recording to roads (sends the positions to the route server set in Settings). */
export async function matchActivityToRoads(repos: Repositories, id: string, segments: readonly TrackPoint[][], sport: Sport, server: string) {
  const r = await matchToRoads(providerContext(), segments, sport, server);
  await repos.activities.setMatchedLine(id, r.segments);
  return r;
}

/**
 * Runs the corrections the person turned on in Settings for a newly finished recording.
 * Failures are quiet: the recording is kept as it is and the buttons on its page still work.
 */
export async function autoFixActivity(repos: Repositories, settings: AppSettings, id: string): Promise<boolean> {
  if (!settings.allowOnlineServices) return false;
  const a = await repos.activities.get(id);
  if (!a || a.status !== 'finished') return false;
  const segments = await repos.activities.segments(id);
  let changed = false;
  if (settings.autoMatchRoads && (MATCHABLE.has(a.sport) || isVehicle(a.sport)) && a.matchedDistance === null) {
    try {
      await matchActivityToRoads(repos, id, segments, a.sport, settings.routingServer);
      changed = true;
    } catch {
      // Kept as recorded.
    }
  }
  if (settings.autoCorrectElevation && a.elevationSource === 'gps') {
    try {
      await correctActivityElevation(repos, id);
      changed = true;
    } catch {
      // Kept as recorded.
    }
  }
  return changed;
}
