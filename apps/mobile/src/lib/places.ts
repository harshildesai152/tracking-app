import { haversine, type LatLng } from '@tracking/core';
import type { Activity, ActivityStop, Repositories } from '@tracking/db';
import { reverseGeocode } from '@tracking/providers';
import { useEffect, useState } from 'react';
import { useApp } from '../state/app';
import { providerContext } from './providers';

export const PRIVACY_LABEL = 'Privacy zone';

/** A short place label such as "Ring Road, Surat". */
function label(name: string, detail: string): string {
  const town = detail.split(',')[0]?.trim();
  return town && town !== name ? `${name}, ${town}` : name;
}

const tried = new Set<string>();
let queue: Promise<unknown> = Promise.resolve();

async function placeFor(at: LatLng, zone: { lat: number; lon: number; radius: number } | null): Promise<string | null> {
  if (zone && haversine(at, zone) <= zone.radius) return PRIVACY_LABEL;
  const p = await reverseGeocode(providerContext(), at);
  return p ? label(p.name, p.detail) : null;
}

/** Looks up and saves the start and end place names of one activity. Returns them, or null if they can't be found now. */
async function lookUp(repos: Repositories, a: Activity, zone: { lat: number; lon: number; radius: number } | null) {
  const segs = (await repos.activities.segments(a.id)).filter((s) => s.length);
  const first = segs[0]?.[0];
  const lastSeg = segs[segs.length - 1];
  const last = lastSeg?.[lastSeg.length - 1];
  if (!first || !last) return null;
  const start = await placeFor(first, zone);
  // Waits between requests so the free place search isn't flooded.
  await new Promise((r) => setTimeout(r, 1100));
  const end = haversine(first, last) < 150 ? start : await placeFor(last, zone);
  if (!start && !end) return null;
  const names = { start: start ?? 'Unknown place', end: end ?? 'Unknown place' };
  await repos.activities.setPlaces(a.id, names.start, names.end);
  return names;
}

/**
 * Start and end place names for the given activities. Names already saved are used as they are.
 * Missing ones are looked up one at a time with the online place search, only when online services are on,
 * and points inside the privacy zone are never sent.
 */
export function usePlaceNames(activities: readonly Activity[]): Record<string, { start: string; end: string }> {
  const { repos, settings } = useApp();
  const [names, setNames] = useState<Record<string, { start: string; end: string }>>({});
  const allow = settings.allowOnlineServices;
  const zone = settings.privacyZone;
  const key = activities.map((a) => a.id).join(',');

  useEffect(() => {
    let live = true;
    const known: Record<string, { start: string; end: string }> = {};
    for (const a of activities) if (a.startPlace && a.endPlace) known[a.id] = { start: a.startPlace, end: a.endPlace };
    setNames((n) => ({ ...n, ...known }));
    if (!allow) return;
    for (const a of activities) {
      if (known[a.id] || tried.has(a.id)) continue;
      tried.add(a.id);
      queue = queue
        .then(() => (live ? lookUp(repos, a, zone) : null))
        .then((got) => {
          if (got && live) setNames((n) => ({ ...n, [a.id]: got }));
        })
        .catch(() => tried.delete(a.id));
    }
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, allow, repos, zone]);

  return names;
}

const stopTried = new Set<string>();

/**
 * Place names for stops, saved on each stop once found. Looked up one at a time with the online
 * place search, only when online services are on; stops inside the privacy zone are never sent.
 */
export function useStopPlaces(stops: readonly ActivityStop[]): Record<string, string> {
  const { repos, settings } = useApp();
  const [names, setNames] = useState<Record<string, string>>({});
  const allow = settings.allowOnlineServices;
  const zone = settings.privacyZone;
  const key = stops.map((s) => `${s.id}:${s.place ?? ''}`).join(',');

  useEffect(() => {
    let live = true;
    const known: Record<string, string> = {};
    for (const s of stops) if (s.place) known[s.id] = s.place;
    setNames((n) => ({ ...n, ...known }));
    if (!allow) return;
    for (const s of stops) {
      if (s.place !== null || stopTried.has(s.id)) continue;
      stopTried.add(s.id);
      queue = queue
        .then(async () => {
          if (!live) return null;
          const name = await placeFor(s, zone);
          await new Promise((r) => setTimeout(r, 1100));
          // An empty string means "looked up, nothing found", so it is not asked again.
          await repos.activities.updateStop(s.id, { place: name ?? '' });
          return name;
        })
        .then((got) => {
          if (got && live) setNames((n) => ({ ...n, [s.id]: got }));
        })
        .catch(() => stopTried.delete(s.id));
    }
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, allow, repos, zone]);

  return names;
}

/** What to call a stop: its own name, then the place found for it, then its number. */
export function stopTitle(s: Pick<ActivityStop, 'name' | 'place'>, index: number, place?: string): string {
  return s.name.trim() || place || s.place || `Stop ${index + 1}`;
}
