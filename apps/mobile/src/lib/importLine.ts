import { estimateDifficulty, estimateDuration, generateManeuvers, lineLength, simplify, summarizeElevation, type Sport, type TrackPoint } from '@tracking/core';
import type { NewRoute, RouteSource } from '@tracking/db';
import { getElevations } from '@tracking/providers';
import { providerContext } from './providers';

/** Reduces very long lines so elevation lookups and navigation stay quick. */
export function thinLine(points: readonly TrackPoint[], max = 1500): TrackPoint[] {
  let out = [...points];
  for (let tol = 2; out.length > max; tol *= 2) out = simplify(points, tol);
  return out;
}

/**
 * Builds a saved route from a plain line (a GPX track or an OpenStreetMap trail).
 * Elevation is looked up online only when the line has none and online services are allowed.
 */
export async function routeFromLine(
  input: readonly TrackPoint[],
  opts: { name: string; sport: Sport; source: RouteSource; description?: string; lookUpElevation: boolean; speedFactor?: number },
): Promise<NewRoute> {
  let points = thinLine(input);
  const hasEle = points.filter((p) => p.ele != null).length > points.length * 0.8;
  if (!hasEle && opts.lookUpElevation && points.length > 1) {
    try {
      const sample = thinLine(points, 400);
      const eles = await getElevations(providerContext(), sample);
      points = sample.map((p, i) => ({ ...p, ele: eles[i] }));
    } catch {
      // Elevation is optional; keep the flat line.
    }
  }
  const distance = lineLength(points);
  const e = summarizeElevation(points);
  const duration = estimateDuration(opts.sport, distance, e.gain, e.loss) / (opts.speedFactor ?? 1);
  return {
    name: opts.name,
    description: opts.description ?? '',
    sport: opts.sport,
    source: opts.source,
    coordinates: points,
    maneuvers: generateManeuvers(points),
    waypoints: [
      { ...points[0]!, kind: 'start' },
      { ...points[points.length - 1]!, kind: 'end' },
    ],
    segments: [],
    distance,
    duration: Math.round(duration),
    gain: e.gain,
    loss: e.loss,
    maxEle: e.max,
    minEle: e.min,
    difficulty: estimateDifficulty(opts.sport, distance, e.gain),
    routingOptions: null,
  };
}
