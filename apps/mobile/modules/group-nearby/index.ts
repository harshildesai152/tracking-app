import { requireOptionalNativeModule, type NativeModule } from 'expo';

type Events = {
  onMessage: (e: { from: string; data: string }) => void;
  onPeers: (e: { count: number }) => void;
};

declare class GroupNearbyModule extends NativeModule<Events> {
  isSupported(): boolean;
  start(serviceId: string, groupTag: string): Promise<void>;
  send(data: string): number;
  peerCount(): number;
  stop(): void;
}

/** Null in builds without the native module (for example iOS or Expo Go). */
export const GroupNearby = requireOptionalNativeModule<GroupNearbyModule>('GroupNearby');
