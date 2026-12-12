import type { TrackPoint } from '@tracking/core';
import { useCallback, useEffect, useState } from 'react';
import { currentPosition } from './location';

export function useHere() {
  const [here, setHere] = useState<TrackPoint | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const p = await currentPosition();
      if (p) setHere(p);
      else setError('Your position is not available yet. Try again with a clear view of the sky.');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    refresh();
  }, [refresh]);
  return { here, error, loading, refresh };
}

export const osmLink = (p: { lat: number; lon: number }) => `https://www.openstreetmap.org/?mlat=${p.lat.toFixed(5)}&mlon=${p.lon.toFixed(5)}#map=16/${p.lat.toFixed(5)}/${p.lon.toFixed(5)}`;
