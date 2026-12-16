/**
 * The Nearby link of a live group ride: phones close to each other (about
 * 100 m in the open) pass positions straight to each other over Bluetooth
 * and Wi-Fi, with no internet. Positions are encrypted with a key worked out
 * from the group code, so only members can read them.
 *
 * It runs only while the phone is in a group, the rider allows phones close
 * by, and the permissions are granted. Asking for permissions happens only
 * when the rider turns it on.
 */
import { deriveGroupKey, groupTag, makeNearbyFrame, openPosition, parseNearbyFrame, sealPosition, type GroupPosition } from '@tracking/core';
import { PermissionsAndroid, Platform, type Permission } from 'react-native';
import { GroupNearby } from '../../modules/group-nearby';

const SERVICE_ID = 'com.trackingapp.grouprides';

export function nearbySupported(): boolean {
  if (Platform.OS !== 'android' || !GroupNearby) return false;
  try {
    return GroupNearby.isSupported();
  } catch {
    return false;
  }
}

function neededPermissions(): Permission[] {
  const v = typeof Platform.Version === 'number' ? Platform.Version : 0;
  const scan = 'android.permission.BLUETOOTH_SCAN' as Permission;
  const advertise = 'android.permission.BLUETOOTH_ADVERTISE' as Permission;
  const connect = 'android.permission.BLUETOOTH_CONNECT' as Permission;
  const wifi = 'android.permission.NEARBY_WIFI_DEVICES' as Permission;
  if (v >= 33) return [scan, advertise, connect, wifi];
  if (v >= 31) return [scan, advertise, connect];
  return ['android.permission.ACCESS_FINE_LOCATION' as Permission];
}

export async function hasNearbyPermissions(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  try {
    const got = await Promise.all(neededPermissions().map((p) => PermissionsAndroid.check(p)));
    return got.every(Boolean);
  } catch {
    return false;
  }
}

/** Shows Android's own permission questions. True when everything was allowed. */
export async function requestNearbyPermissions(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  try {
    const res = await PermissionsAndroid.requestMultiple(neededPermissions());
    return Object.values(res).every((r) => r === PermissionsAndroid.RESULTS.GRANTED);
  } catch {
    return false;
  }
}

export interface NearbyState {
  running: boolean;
  /** Phones of the group connected right now. */
  peers: number;
  error: 'permission' | 'unsupported' | 'failed' | null;
}

type Listener = () => void;

class NearbyLink {
  private state: NearbyState = { running: false, peers: 0, error: null };
  private listeners = new Set<Listener>();
  private key: Uint8Array | null = null;
  private code = '';
  private subs: Array<{ remove(): void }> = [];
  private starting: Promise<void> | null = null;
  /** Called for every position that arrives from a phone close by. */
  onPosition: ((p: GroupPosition, hop: number) => void) | null = null;

  get snapshot(): NearbyState {
    return this.state;
  }

  subscribe = (l: Listener) => {
    this.listeners.add(l);
    return () => {
      this.listeners.delete(l);
    };
  };

  private set(patch: Partial<NearbyState>) {
    this.state = { ...this.state, ...patch };
    for (const l of this.listeners) l();
  }

  /** Starts for a group, or does nothing when already running for it. */
  async start(code: string): Promise<void> {
    if (this.code === code && (this.state.running || this.starting)) return this.starting ?? undefined;
    this.stop();
    if (!nearbySupported() || !GroupNearby) {
      this.set({ error: 'unsupported' });
      return;
    }
    if (!(await hasNearbyPermissions())) {
      this.set({ error: 'permission' });
      return;
    }
    const native = GroupNearby;
    this.code = code;
    this.key = deriveGroupKey(code);
    this.subs.push(native.addListener('onMessage', (e) => this.receive(e.data)));
    this.subs.push(native.addListener('onPeers', (e) => this.set({ peers: e.count })));
    this.starting = native
      .start(SERVICE_ID, groupTag(code))
      .then(() => {
        if (this.code === code) this.set({ running: true, error: null });
      })
      .catch(() => {
        if (this.code === code) {
          this.stop();
          this.set({ error: 'failed' });
        }
      })
      .finally(() => {
        this.starting = null;
      });
    return this.starting;
  }

  stop() {
    for (const s of this.subs) s.remove();
    this.subs = [];
    if (this.code) {
      try {
        GroupNearby?.stop();
      } catch {
        // Already stopped.
      }
    }
    this.key = null;
    this.code = '';
    if (this.state.running || this.state.peers) this.set({ running: false, peers: 0 });
  }

  /** Sends one position to the phones close by. Returns how many phones it went to. */
  send(p: GroupPosition, hop = 0): number {
    if (!this.state.running || !this.key || !GroupNearby || this.state.peers === 0) return 0;
    try {
      return GroupNearby.send(makeNearbyFrame(sealPosition(this.key, p), hop));
    } catch {
      return 0;
    }
  }

  private receive(data: string) {
    const key = this.key;
    if (!key) return;
    const f = parseNearbyFrame(data);
    if (!f) return;
    const p = openPosition(key, f.sealed);
    if (p) this.onPosition?.(p, f.hop);
  }
}

export const nearbyLink = new NearbyLink();
