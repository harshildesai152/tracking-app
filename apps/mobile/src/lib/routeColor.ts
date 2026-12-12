import { ROUTE_PALETTE } from '@tracking/core';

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
