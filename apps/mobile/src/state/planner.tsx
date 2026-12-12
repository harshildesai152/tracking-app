import type { LatLng, Sport } from '@tracking/core';
import { FITNESS_SPEED_FACTOR, type RouteWaypoint, type SavedRoute } from '@tracking/db';
import { planRoute, ProviderError, type PlannedRoute } from '@tracking/providers';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { getOrsKey, providerContext } from '../lib/providers';
import { useApp } from './app';

export interface PlannerWaypoint extends LatLng {
  id: string;
  name?: string;
}

interface PlannerState {
  sport: Sport;
  setSport: (s: Sport) => void;
  waypoints: PlannerWaypoint[];
  addWaypoint: (p: LatLng, name?: string) => void;
  insertWaypoint: (index: number, p: LatLng, name?: string) => void;
  /** Replaces the start or end, or adds it when missing. */
  setEndpoint: (which: 'start' | 'end', p: LatLng, name?: string) => void;
  removeWaypoint: (id: string) => void;
  moveWaypoint: (from: number, to: number) => void;
  renameWaypoint: (id: string, name: string) => void;
  undo: () => void;
  reverse: () => void;
  /** Adds the start as the last stop so the route ends where it began. */
  closeLoop: () => void;
  clear: () => void;
  /** Round trip of this length from the first waypoint, instead of following the waypoints. */
  roundTrip: { length: number; seed: number } | null;
  setRoundTrip: (r: { length: number; seed: number } | null) => void;
  routes: PlannedRoute[];
  selected: number;
  select: (i: number) => void;
  route: PlannedRoute | null;
  loading: boolean;
  error: string | null;
  needsKey: boolean;
  /** Id of the saved route being edited, if any. */
  editingId: string | null;
  loadSaved: (r: SavedRoute) => void;
  setEditingId: (id: string | null) => void;
  replan: () => void;
}

const Ctx = createContext<PlannerState | null>(null);
let nextId = 1;
const wid = () => `w${nextId++}`;

export function PlannerProvider({ children }: { children: ReactNode }) {
  const { settings } = useApp();
  const [sport, setSport] = useState<Sport>(settings.sports[0] ?? settings.defaultSport);
  const [waypoints, setWaypoints] = useState<PlannerWaypoint[]>([]);
  const [history, setHistory] = useState<PlannerWaypoint[][]>([]);
  const [roundTrip, setRoundTrip] = useState<{ length: number; seed: number } | null>(null);
  const [routes, setRoutes] = useState<PlannedRoute[]>([]);
  const [selected, setSelected] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsKey, setNeedsKey] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const abort = useRef<AbortController | null>(null);

  const change = useCallback((fn: (w: PlannerWaypoint[]) => PlannerWaypoint[]) => {
    setWaypoints((cur) => {
      setHistory((h) => [...h.slice(-30), cur]);
      return fn(cur);
    });
  }, []);

  // Plan whenever the inputs change, cancelling any request still running.
  useEffect(() => {
    const enough = roundTrip ? waypoints.length >= 1 : waypoints.length >= 2;
    abort.current?.abort();
    if (!enough) {
      setRoutes([]);
      setError(null);
      setLoading(false);
      return;
    }
    const ac = new AbortController();
    abort.current = ac;
    const t = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const key = await getOrsKey();
        setNeedsKey(!key);
        const result = await planRoute(providerContext(ac.signal), key, {
          sport,
          waypoints,
          alternatives: !roundTrip && waypoints.length === 2,
          ...(roundTrip ? { roundTripLength: roundTrip.length, roundTripSeed: roundTrip.seed } : {}),
          speedFactor: FITNESS_SPEED_FACTOR[settings.fitnessLevel],
        });
        if (ac.signal.aborted) return;
        setRoutes(result);
        setSelected(0);
      } catch (e) {
        if (ac.signal.aborted) return;
        setRoutes([]);
        setError(e instanceof ProviderError || e instanceof Error ? e.message : 'The route could not be planned.');
        if (e instanceof ProviderError && e.status === 401) setNeedsKey(true);
      } finally {
        if (!ac.signal.aborted) setLoading(false);
      }
    }, 350);
    return () => {
      clearTimeout(t);
      ac.abort();
    };
  }, [waypoints, sport, roundTrip, settings.fitnessLevel, tick]);

  const value = useMemo<PlannerState>(
    () => ({
      sport,
      setSport,
      waypoints,
      addWaypoint: (p, name) => change((w) => [...w, { id: wid(), lat: p.lat, lon: p.lon, ...(name ? { name } : {}) }]),
      insertWaypoint: (index, p, name) =>
        change((w) => {
          const n = [...w];
          n.splice(index, 0, { id: wid(), lat: p.lat, lon: p.lon, ...(name ? { name } : {}) });
          return n;
        }),
      setEndpoint: (which, p, name) =>
        change((w) => {
          const item = { id: wid(), lat: p.lat, lon: p.lon, ...(name ? { name } : {}) };
          if (which === 'start') return w.length ? [item, ...w.slice(1)] : [item];
          return w.length >= 2 ? [...w.slice(0, -1), item] : [...w, item];
        }),
      removeWaypoint: (id) => change((w) => w.filter((x) => x.id !== id)),
      moveWaypoint: (from, to) =>
        change((w) => {
          if (to < 0 || to >= w.length) return w;
          const n = [...w];
          const [it] = n.splice(from, 1);
          if (it) n.splice(to, 0, it);
          return n;
        }),
      renameWaypoint: (id, name) => setWaypoints((w) => w.map((x) => (x.id === id ? { ...x, name } : x))),
      undo: () =>
        setHistory((h) => {
          const prev = h[h.length - 1];
          if (prev) setWaypoints(prev);
          return h.slice(0, -1);
        }),
      reverse: () => change((w) => [...w].reverse()),
      closeLoop: () =>
        change((w) => {
          const first = w[0];
          if (!first || w.length < 2) return w;
          return [...w, { id: wid(), lat: first.lat, lon: first.lon, ...(first.name ? { name: first.name } : {}) }];
        }),
      clear: () => {
        change(() => []);
        setRoundTrip(null);
        setEditingId(null);
      },
      roundTrip,
      setRoundTrip,
      routes,
      selected,
      select: setSelected,
      route: routes[selected] ?? null,
      loading,
      error,
      needsKey,
      editingId,
      setEditingId,
      loadSaved: (r) => {
        setSport(r.sport);
        setRoundTrip(null);
        setEditingId(r.id);
        change(() => r.waypoints.map((w: RouteWaypoint) => ({ id: wid(), lat: w.lat, lon: w.lon, ...(w.name ? { name: w.name } : {}) })));
      },
      replan: () => setTick((t) => t + 1),
    }),
    [sport, waypoints, change, roundTrip, routes, selected, loading, error, needsKey, editingId],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePlanner(): PlannerState {
  const v = useContext(Ctx);
  if (!v) throw new Error('usePlanner must be used inside PlannerProvider');
  return v;
}
