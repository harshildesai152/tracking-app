import { partColor, ROUTE_PALETTE, splitJoined } from '@tracking/core';

/** Each recorded route keeps the same colour every time, picked from its id. */
export function routeColor(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return ROUTE_PALETTE[Math.abs(h) % ROUTE_PALETTE.length] as string;
}

/** The colour picked for an activity's line when it was recorded, or its id colour for older ones. */
export function activityColor(a: { id: string; lineColor?: string | null }): string {
  return a.lineColor || routeColor(a.id);
}

/** The parts of a route saved from joined recordings, each with its own colour, or null for any other route. */
export function joinedParts<T>(route: { coordinates: T[]; routingOptions: Record<string, unknown> | null }): Array<{ points: T[]; color: string; name: string }> | null {
  const o = route.routingOptions as { joinedParts?: number[]; joinedNames?: string[] } | null;
  if (!o?.joinedParts?.length) return null;
  const parts = splitJoined(route.coordinates, o.joinedParts);
  if (parts.length < 2) return null;
  return parts.map((points, i) => ({ points, color: partColor(i), name: o.joinedNames?.[i] ?? `Part ${i + 1}` }));
}
