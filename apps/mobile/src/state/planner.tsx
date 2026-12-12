import { bestInsertIndex, isClosedLoop, type LatLng, type Sport } from '@tracking/core';
import { FITNESS_SPEED_FACTOR, type RouteWaypoint, type SavedRoute } from '@tracking/db';
import { planRouteAny, ProviderError, type PlannedRoute } from '@tracking/providers';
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
  /** Adds a stop where it makes the smallest detour between the stops already there. */
  addAlongTheWay: (p: LatLng, name?: string) => void;
  /** Replaces the start or end, or adds it when missing. */
  setEndpoint: (which: 'start' | 'end', p: LatLng, name?: string) => void;
  removeWaypoint: (id: string) => void;
  moveWaypoint: (from: number, to: number) => void;
  renameWaypoint: (id: string, name: string) => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  reverse: () => void;
  /** The route ends back at the start (last stop is the start again). */
  loop: boolean;
  /** Turns "end where you started" on or off by adding or removing the closing stop. */
  toggleLoop: () => void;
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
  const [future, setFuture] = useState<PlannerWaypoint[][]>([]);
  const current = useRef<PlannerWaypoint[]>([]);
  current.current = waypoints;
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
    const cur = current.current;
    const next = fn(cur);
    if (next === cur) return;
    current.current = next;
    setHistory((h) => [...h.slice(-30), cur]);
    setFuture([]);
    setWaypoints(next);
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
        // Without the user's own key, routes come from the free keyless server.
        setNeedsKey(false);
        const result = await planRouteAny(providerContext(ac.signal), key, {
          sport,
          waypoints,
          alternatives: !roundTrip && waypoints.length === 2,
          ...(roundTrip ? { roundTripLength: roundTrip.length, roundTripSeed: roundTrip.seed } : {}),
          speedFactor: FITNESS_SPEED_FACTOR[settings.fitnessLevel],
        }, settings.routingServer);
        if (ac.signal.aborted) return;
        setRoutes(result);
        setSelected(0);
      } catch (e) {
        if (ac.signal.aborted || (e as Error)?.name === 'AbortError') return;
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
  }, [waypoints, sport, roundTrip, settings.fitnessLevel, settings.routingServer, tick]);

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
      renameWaypoint: (id, name) => {
        const next = current.current.map((x) => (x.id === id ? { ...x, name } : x));
        current.current = next;
        setWaypoints(next);
      },
      addAlongTheWay: (p, name) =>
        change((w) => {
          const n = [...w];
          // On a loop the closing stop stays last.
          const stops = isClosedLoop(w) ? w.slice(0, -1) : w;
          const at = stops.length < 2 ? stops.length : bestInsertIndex(stops, p);
          n.splice(at, 0, { id: wid(), lat: p.lat, lon: p.lon, ...(name ? { name } : {}) });
          return n;
        }),
      undo: () => {
        const prev = history[history.length - 1];
        if (!prev) return;
        setFuture((f) => [...f, current.current]);
        setHistory(history.slice(0, -1));
        current.current = prev;
        setWaypoints(prev);
      },
      redo: () => {
        const next = future[future.length - 1];
        if (!next) return;
        setHistory((h) => [...h, current.current]);
        setFuture(future.slice(0, -1));
        current.current = next;
        setWaypoints(next);
      },
      canUndo: history.length > 0,
      canRedo: future.length > 0,
      reverse: () => change((w) => [...w].reverse()),
      loop: isClosedLoop(waypoints),
      toggleLoop: () =>
        change((w) => {
          if (isClosedLoop(w)) return w.slice(0, -1);
          const first = w[0];
          if (!first || w.length < 2) return w;
          return [...w, { id: wid(), lat: first.lat, lon: first.lon, ...(first.name ? { name: first.name } : {}) }];
        }),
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
    [sport, waypoints, history, future, change, roundTrip, routes, selected, loading, error, needsKey, editingId],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePlanner(): PlannerState {
  const v = useContext(Ctx);
  if (!v) throw new Error('usePlanner must be used inside PlannerProvider');
  return v;
}
