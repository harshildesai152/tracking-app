import { estimateDifficulty, splitJoined, estimateDuration, generateManeuvers, lineLength, simplify, summarizeElevation, type Sport, type TrackPoint } from '@tracking/core';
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
  opts: {
    name: string;
    sport: Sport;
    source: RouteSource;
    description?: string;
    lookUpElevation: boolean;
    speedFactor?: number;
    /** For a joined route: where each joined part starts in `input`, and each part's name. */
    joined?: { starts: number[]; names: string[] };
  },
): Promise<NewRoute> {
  // A joined route is thinned part by part, so it still knows where each part starts and can draw
  // every part in its own colour.
  const parts = opts.joined ? splitJoined(input, opts.joined.starts) : [];
  let points: TrackPoint[];
  let joinedParts: number[] | null = null;
  if (parts.length > 1) {
    points = [];
    joinedParts = [];
    for (const part of parts) {
      joinedParts.push(points.length);
      points.push(...thinLine(part, Math.max(50, Math.round((1500 * part.length) / input.length))));
    }
  } else points = thinLine(input);
  const hasEle = points.filter((p) => p.ele != null).length > points.length * 0.8;
  if (!hasEle && opts.lookUpElevation && points.length > 1) {
    try {
      const sample = thinLine(points, 400);
      const eles = await getElevations(providerContext(), sample);
      points = sample.map((p, i) => ({ ...p, ele: eles[i] }));
      joinedParts = null;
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
    routingOptions: joinedParts ? { joinedParts, joinedNames: opts.joined?.names ?? [] } : null,
  };
}
