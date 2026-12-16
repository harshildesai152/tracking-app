/**
 * Tells group ride sharing when the battery is low (under 15% and not charging),
 * so positions go out every 10 seconds instead of every 2 to 3.
 * It looks at most once a minute, from the GPS fixes that already arrive while
 * recording, so it keeps working with the screen off.
 */
import { GROUP_LOW_BATTERY } from '@tracking/core';
import * as Battery from 'expo-battery';

type Listener = () => void;

let low = false;
let lastCheck = 0;
let watching = false;
const listeners = new Set<Listener>();

function set(next: boolean) {
  if (next === low) return;
  low = next;
  for (const l of listeners) l();
}

async function check() {
  try {
    const [level, state] = await Promise.all([Battery.getBatteryLevelAsync(), Battery.getBatteryStateAsync()]);
    const charging = state === Battery.BatteryState.CHARGING || state === Battery.BatteryState.FULL;
    set(level >= 0 && level < GROUP_LOW_BATTERY && !charging);
  } catch {
    // No battery reading on this phone: keep the normal rate.
  }
}

function watch() {
  if (watching) return;
  watching = true;
  try {
    Battery.addBatteryStateListener(() => void check());
    Battery.addBatteryLevelListener(() => void check());
  } catch {
    // Listeners are optional; the minute check still runs.
  }
}

export const groupBattery = {
  get low() {
    return low;
  },
  subscribe(l: Listener): () => void {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  /** Looks at the battery if a minute has passed since the last look. */
  poke(now = Date.now()) {
    watch();
    if (now - lastCheck < 60_000) return;
    lastCheck = now;
    void check();
  },
};
