import { bearing, bearingDelta, cumulativeDistances, pointAlong } from '../geo';
import type { LatLng, TrackPoint } from '../types';
import type { Maneuver, ManeuverType } from './types';

export function classifyTurn(delta: number): ManeuverType {
  const a = Math.abs(delta);
  const side = delta < 0 ? 'left' : 'right';
  if (a < 20) return 'straight';
  if (a < 45) return side === 'left' ? 'slight-left' : 'slight-right';
  if (a < 120) return side;
  if (a < 165) return side === 'left' ? 'sharp-left' : 'sharp-right';
  return 'u-turn';
}

export interface GenerateOptions {
  /** Metres to look before and after a vertex when measuring the turn angle. */
  window?: number;
  /** Minimum heading change in degrees to announce a turn. */
  minAngle?: number;
  /** Turns closer together than this (metres) are merged into the stronger one. */
  minSpacing?: number;
}

/**
 * Derives turn maneuvers from a bare line, for routes that come without instructions
 * (GPX imports, hand-drawn routes). Headings are measured over a short window so the
 * zig-zag of a dense trail does not produce false turns.
 */
export function generateManeuvers(coords: readonly TrackPoint[], options: GenerateOptions = {}): Maneuver[] {
  const window = options.window ?? 20;
  const minAngle = options.minAngle ?? 35;
  const minSpacing = options.minSpacing ?? 40;
  if (coords.length < 2) return [];
  const cum = cumulativeDistances(coords);
  const total = cum[cum.length - 1] as number;
  const candidates: Array<Maneuver & { strength: number }> = [];

  for (let i = 1; i < coords.length - 1; i++) {
    const d = cum[i] as number;
    if (d < window || d > total - window) continue;
    const before: LatLng = pointAlong(coords, cum, d - window);
    const after: LatLng = pointAlong(coords, cum, d + window);
    const here = coords[i] as LatLng;
    const delta = bearingDelta(bearing(before, here), bearing(here, after));
    if (Math.abs(delta) < minAngle) continue;
    candidates.push({ type: classifyTurn(delta), index: i, distanceAlong: d, strength: Math.abs(delta) });
  }

  const merged: Array<Maneuver & { strength: number }> = [];
  for (const c of candidates) {
    const last = merged[merged.length - 1];
    if (last && c.distanceAlong - last.distanceAlong < minSpacing) {
      if (c.strength > last.strength) merged[merged.length - 1] = c;
    } else merged.push(c);
  }

  return [
    { type: 'depart', index: 0, distanceAlong: 0 },
    ...merged.map(({ strength: _s, ...m }) => m),
    { type: 'arrive', index: coords.length - 1, distanceAlong: total },
  ];
}
