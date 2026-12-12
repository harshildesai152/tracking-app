import type { LatLng } from '@tracking/core';
import { getJson, type ProviderContext } from './http';

export interface PlaceResult extends LatLng {
  id: string;
  name: string;
  /** Second line, for example "Interlaken, Bern, Switzerland". */
  detail: string;
  kind: string;
}

interface PhotonFeature {
  geometry: { coordinates: [number, number] };
  properties: {
    osm_id?: number;
    osm_type?: string;
    name?: string;
    street?: string;
    housenumber?: string;
    city?: string;
    county?: string;
    state?: string;
    country?: string;
    osm_value?: string;
    osm_key?: string;
  };
}

function toPlace(f: PhotonFeature): PlaceResult {
  const p = f.properties;
  const name = p.name ?? [p.street, p.housenumber].filter(Boolean).join(' ') ?? 'Unnamed place';
  const detail = [p.city, p.state, p.country].filter((x) => x && x !== name).join(', ');
  return {
    id: `${p.osm_type ?? 'X'}${p.osm_id ?? `${f.geometry.coordinates.join(',')}`}`,
    name: name || 'Unnamed place',
    detail,
    kind: p.osm_value ?? p.osm_key ?? 'place',
    lon: f.geometry.coordinates[0],
    lat: f.geometry.coordinates[1],
  };
}

/**
 * Place search with Photon (OpenStreetMap data, Apache 2.0). Results near `near` rank higher.
 * Call it after the user stops typing, not on every key press.
 */
export async function searchPlaces(ctx: ProviderContext, query: string, near?: LatLng, limit = 8): Promise<PlaceResult[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const params = new URLSearchParams({ q, limit: String(limit), lang: 'en' });
  if (near) {
    params.set('lat', near.lat.toFixed(4));
    params.set('lon', near.lon.toFixed(4));
  }
  const res = await getJson<{ features?: PhotonFeature[] }>(ctx, 'Place search', `https://photon.komoot.io/api/?${params}`);
  return (res.features ?? []).map(toPlace);
}

/** The nearest named place for a coordinate, used to name waypoints and recordings. */
export async function reverseGeocode(ctx: ProviderContext, at: LatLng): Promise<PlaceResult | null> {
  const params = new URLSearchParams({ lat: at.lat.toFixed(5), lon: at.lon.toFixed(5), limit: '1', lang: 'en' });
  const res = await getJson<{ features?: PhotonFeature[] }>(ctx, 'Place search', `https://photon.komoot.io/reverse?${params}`);
  const f = res.features?.[0];
  return f ? toPlace(f) : null;
}
