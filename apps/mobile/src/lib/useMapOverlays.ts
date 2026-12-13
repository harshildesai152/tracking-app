import { firesInBox, NO_ANSWER_MESSAGE, overlayRoutesInBox, type FireSpot, type OverlayLine, type SportOverlay } from '@tracking/providers';
import type { OfflineRegion } from '@tracking/db';
import { useEffect, useRef, useState } from 'react';
import { useApp } from '../state/app';
import { useMapKeys } from './mapKeys';
import { providerContext } from './providers';

export interface MapRegion {
  /** west, south, east, north */
  bounds: [number, number, number, number];
  zoom: number;
}

const CELL = 0.1;
const MIN_OVERLAY_ZOOM = 11;
const MIN_FIRE_ZOOM = 5;
const routeCache = new Map<string, OverlayLine[]>();
/** Cells that failed are not asked again for a minute, so panning a busy map does not repeat requests. */
const routeFailedAt = new Map<string, number>();
const fireCache = new Map<string, { at: number; spots: FireSpot[] }>();

const SPORT_NAME: Record<SportOverlay, string> = { hiking: 'hiking', cycling: 'cycling', mtb: 'mountain bike' };

/**
 * Loads what the map layers sheet switched on: marked sport routes, the personal heatmap,
 * wildfires and downloaded areas. Online layers load only for the part of the map in view.
 */
export function useMapOverlays(region: MapRegion | null, enabled: boolean) {
  const { settings, repos, dataVersion } = useApp();
  const keys = useMapKeys();
  const [routes, setRoutes] = useState<OverlayLine[]>([]);
  const [fires, setFires] = useState<FireSpot[]>([]);
  const [heat, setHeat] = useState<Array<{ id: string; points: Array<{ lat: number; lon: number }> }>>([]);
  const [offline, setOffline] = useState<OfflineRegion[]>([]);
  const [hint, setHint] = useState<string | null>(null);
  const run = useRef(0);

  const sport = enabled && settings.allowOnlineServices && settings.sportOverlay !== 'none' ? settings.sportOverlay : null;
  const wantFires = enabled && settings.allowOnlineServices && settings.showWildfires;
  const firmsKey = keys?.firms ?? '';

  // Marked routes for the chosen sport, in 0.1° cells so panning reuses what was loaded.
  useEffect(() => {
    if (!sport || !region) {
      setRoutes([]);
      return;
    }
    if (region.zoom < MIN_OVERLAY_ZOOM) {
      setRoutes([]);
      setHint(`Zoom in to see ${SPORT_NAME[sport]} routes`);
      return;
    }
    const id = ++run.current;
    const [w, s, e, n] = region.bounds;
    const cells: Array<[number, number]> = [];
    for (let x = Math.floor(w / CELL); x <= Math.floor(e / CELL); x++) for (let y = Math.floor(s / CELL); y <= Math.floor(n / CELL); y++) cells.push([x, y]);
    const timer = setTimeout(async () => {
      if (cells.length > 12) return;
      const out: OverlayLine[] = [];
      const seen = new Set<string>();
      let failed: string | null = null;
      for (const [x, y] of cells) {
        const key = `${sport}:${x}:${y}`;
        let lines = routeCache.get(key);
        if (!lines) {
          if (Date.now() - (routeFailedAt.get(key) ?? 0) < 60_000) continue;
          if (id !== run.current) return;
          setHint(`Loading ${SPORT_NAME[sport]} routes…`);
          try {
            lines = await overlayRoutesInBox(providerContext(), sport, { west: x * CELL, south: y * CELL, east: (x + 1) * CELL, north: (y + 1) * CELL });
            routeCache.set(key, lines);
          } catch (err) {
            failed = (err as Error).message;
            routeFailedAt.set(key, Date.now());
            // A busy server stays busy for the next cells too; stop instead of sending more.
            if ((err as { status?: number }).status === 429 || (err as Error).message === NO_ANSWER_MESSAGE) break;
            continue;
          }
        }
        if (id !== run.current) return;
        for (const l of lines) {
          if (seen.has(l.id)) continue;
          seen.add(l.id);
          out.push(l);
        }
      }
      if (id !== run.current) return;
      setRoutes(out);
      setHint(failed ? `Some routes could not load. ${failed}` : null);
    }, 700);
    return () => clearTimeout(timer);
    // Bounds are compared by value through the string key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sport, region?.zoom, region?.bounds.join(',')]);

  // Active fires in view, refreshed at most every 15 minutes per area.
  useEffect(() => {
    if (!wantFires || !region) {
      setFires([]);
      return;
    }
    if (!firmsKey) {
      setFires([]);
      setHint('Add your free NASA FIRMS key in Settings to see wildfires');
      return;
    }
    if (region.zoom < MIN_FIRE_ZOOM) {
      setFires([]);
      setHint('Zoom in to see wildfires');
      return;
    }
    const [w, s, e, n] = region.bounds.map((v) => Math.round(v * 10) / 10) as [number, number, number, number];
    const key = `${w},${s},${e},${n}`;
    const cached = fireCache.get(key);
    if (cached && Date.now() - cached.at < 15 * 60_000) {
      setFires(cached.spots);
      return;
    }
    const timer = setTimeout(() => {
      firesInBox(providerContext(), firmsKey, { west: w - 0.1, south: s - 0.1, east: e + 0.1, north: n + 0.1 }, 1)
        .then((spots) => {
          fireCache.set(key, { at: Date.now(), spots });
          setFires(spots);
          setHint(spots.length ? null : 'No active fires seen here in the last 24 hours');
        })
        .catch((err: Error) => setHint(err.message));
    }, 800);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantFires, firmsKey, region?.zoom, region?.bounds.join(',')]);

  // Personal heatmap from this phone's own finished activities.
  useEffect(() => {
    if (!enabled || settings.heatmap !== 'personal') {
      setHeat([]);
      return;
    }
    repos.activities.allTracks(3).then(setHeat).catch(() => setHeat([]));
  }, [enabled, settings.heatmap, repos, dataVersion]);

  useEffect(() => {
    if (!enabled || !settings.showOfflineAreas) {
      setOffline([]);
      return;
    }
    repos.offline.regions().then(setOffline).catch(() => setOffline([]));
  }, [enabled, settings.showOfflineAreas, repos, dataVersion]);

  useEffect(() => {
    if (!sport && !wantFires) setHint(null);
  }, [sport, wantFires]);

  return { routes, fires, heat, offline, hint, sport };
}
