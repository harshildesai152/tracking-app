import type { Sport, TrackPoint } from '@tracking/core';
import type { SavedRoute } from '@tracking/db';
import { useEffect, useState } from 'react';
import { useApp } from '../state/app';
import { usePlanner } from '../state/planner';

/** The saved route named by `routeId`, or the planner's current route when no id is given. */
export function useRouteSource(routeId?: string): { loading: boolean; name: string; sport: Sport; coordinates: TrackPoint[]; saved: SavedRoute | null } {
  const { repos, dataVersion } = useApp();
  const planner = usePlanner();
  const [saved, setSaved] = useState<SavedRoute | null>(null);
  const [loading, setLoading] = useState(!!routeId);
  useEffect(() => {
    if (!routeId) return;
    setLoading(true);
    repos.routes.get(routeId).then((r) => {
      setSaved(r);
      setLoading(false);
    });
  }, [routeId, repos, dataVersion]);
  if (routeId) return { loading, name: saved?.name ?? '', sport: saved?.sport ?? planner.sport, coordinates: saved?.coordinates ?? [], saved };
  return { loading: false, name: 'Planned route', sport: planner.sport, coordinates: planner.route?.coordinates ?? [], saved: null };
}
