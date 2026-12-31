import type { LatLng, TrackPoint } from '@tracking/core';
import * as Location from 'expo-location';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { TrailMapHandle } from '../components/TrailMap';
import { useApp } from '../state/app';
import { currentPosition, lastKnownPosition } from './location';

/** How long to wait for a first fix before showing the saved home address instead. */
const FIX_WAIT_MS = 8000;
/** How often to look whether location was switched on or off. */
const CHECK_EVERY_MS = 4000;

/** True when the app may use location and the phone's location is switched on. Never asks for permission. */
export async function locationIsOn(): Promise<boolean> {
  try {
    const [perm, services] = await Promise.all([Location.getForegroundPermissionsAsync(), Location.hasServicesEnabledAsync()]);
    return perm.granted && services;
  } catch {
    return false;
  }
}

/** Asks for location permission once if it has not been decided, then says whether location can be used now. */
async function askThenCheck(): Promise<boolean> {
  try {
    const perm = await Location.getForegroundPermissionsAsync();
    if (!perm.granted && perm.canAskAgain) await Location.requestForegroundPermissionsAsync();
  } catch {
    // Checked again below.
  }
  return locationIsOn();
}

export type StartMode = 'live' | 'home' | null;

/**
 * Where a map should start: the live position when the phone's location is on, and the saved
 * home address when location is off, denied or no fix comes in time. When location is turned on
 * later, the map moves to the live position.
 *
 * `canMove` lets a screen keep the map where it is, for example while a route is shown.
 */
export function useLiveOrHome(
  map: RefObject<TrailMapHandle | null>,
  opts: { zoom: number; canMove?: () => boolean; onLive?: (p: TrackPoint) => void },
): { mode: StartMode; home: (LatLng & { label: string }) | null } {
  const { settings } = useApp();
  const home = settings.homeAddress ?? null;
  const [mode, setMode] = useState<StartMode>(null);
  const latest = useRef({ opts, home });
  latest.current = { opts, home };
  // Build 103: whether location was last seen off, so a home saved later is shown right away.
  const locOff = useRef(false);

  useEffect(() => {
    let alive = true;
    let gotLive = false;
    let wasOn: boolean | null = null;
    let fallback: ReturnType<typeof setTimeout> | null = null;
    let fetching = false;

    const move = (p: LatLng) => {
      const { canMove } = latest.current.opts;
      if (canMove && !canMove()) return;
      void map.current?.centerOn(p, latest.current.opts.zoom);
    };

    const showHome = () => {
      if (!alive || gotLive) return;
      const h = latest.current.home;
      if (!h) return setMode(null);
      setMode('home');
      move(h);
    };

    const goLive = (p: TrackPoint) => {
      if (!alive) return;
      gotLive = true;
      if (fallback) clearTimeout(fallback);
      setMode('live');
      move(p);
      latest.current.opts.onLive?.(p);
    };

    // Centres at once on the last known position, then on a fresh fix.
    const fetchLive = async () => {
      if (fetching) return;
      fetching = true;
      gotLive = false;
      if (fallback) clearTimeout(fallback);
      fallback = setTimeout(showHome, FIX_WAIT_MS);
      try {
        const quick = await lastKnownPosition().catch(() => null);
        if (quick) goLive(quick);
        const p = await currentPosition().catch(() => null);
        if (p) goLive(p);
        else if (!quick) showHome();
      } finally {
        fetching = false;
      }
    };

    const onCheck = (on: boolean) => {
      if (!alive) return;
      const before = wasOn;
      wasOn = on;
      locOff.current = !on;
      if (on && before !== true) void fetchLive();
      else if (!on && before !== false) {
        gotLive = false;
        if (fallback) clearTimeout(fallback);
        // Only moves the map at the start; turning location off later just shows the home pin.
        if (before === null) showHome();
        else setMode(latest.current.home ? 'home' : null);
      }
    };

    void askThenCheck().then(onCheck);
    const check = () => void locationIsOn().then(onCheck);
    const timer = setInterval(check, CHECK_EVERY_MS);
    const sub = AppState.addEventListener('change', (s) => s === 'active' && check());
    return () => {
      alive = false;
      if (fallback) clearTimeout(fallback);
      clearInterval(timer);
      sub.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A home address saved or removed while the screen is open.
  useEffect(() => {
    if (mode === 'home' && !home) setMode(null);
    if (mode === null && home && locOff.current) {
      setMode('home');
      void map.current?.centerOn(home, opts.zoom);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, home]);

  return { mode, home };
}
