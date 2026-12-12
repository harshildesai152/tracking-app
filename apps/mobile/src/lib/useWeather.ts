import type { LatLng } from '@tracking/core';
import { getForecast, type Forecast } from '@tracking/providers';
import { useEffect, useState } from 'react';
import { useApp } from '../state/app';
import { providerContext } from './providers';

const FRESH_MS = 30 * 60_000;

/**
 * Forecast for a point, cached in SQLite. When offline the last saved forecast is shown with its age;
 * nothing is shown if there never was one.
 */
export function useWeather(at: LatLng | null | undefined): { forecast: Forecast | null; fetchedAt: number | null; error: string | null; loading: boolean } {
  const { repos, settings } = useApp();
  const [state, setState] = useState<{ forecast: Forecast | null; fetchedAt: number | null; error: string | null; loading: boolean }>({ forecast: null, fetchedAt: null, error: null, loading: false });
  const key = at ? `${at.lat.toFixed(2)},${at.lon.toFixed(2)}` : null;

  useEffect(() => {
    if (!at || !settings.allowOnlineServices) {
      setState({ forecast: null, fetchedAt: null, error: null, loading: false });
      return;
    }
    let live = true;
    const ac = new AbortController();
    (async () => {
      const cached = await repos.cache.getWeather<Forecast>(at.lat, at.lon);
      if (cached && live) setState({ forecast: cached.payload, fetchedAt: cached.fetchedAt, error: null, loading: false });
      if (cached && Date.now() - cached.fetchedAt < FRESH_MS) return;
      if (live) setState((s) => ({ ...s, loading: true }));
      try {
        const f = await getForecast(providerContext(ac.signal), at);
        await repos.cache.putWeather(at.lat, at.lon, f);
        if (live) setState({ forecast: f, fetchedAt: Date.now(), error: null, loading: false });
      } catch (e) {
        if (live) setState((s) => ({ ...s, loading: false, error: (e as Error).message }));
      }
    })();
    return () => {
      live = false;
      ac.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, settings.allowOnlineServices]);
  return state;
}

/** Index of the hourly entry for the current hour (times are local to the forecast location). */
export function currentHour(f: Forecast): number {
  const key = f.current.time.slice(0, 13);
  const i = f.hourly.findIndex((h) => h.time.slice(0, 13) === key);
  return i < 0 ? 0 : i;
}
