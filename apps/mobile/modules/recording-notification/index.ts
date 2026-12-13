import { requireOptionalNativeModule, type EventSubscription, type NativeModule } from 'expo';

export interface ShowOptions {
  title: string;
  text: string;
  paused: boolean;
  elapsedMs: number;
  chip: string;
  taskName: string;
  color?: string;
  pauseLabel?: string;
  resumeLabel?: string;
  openLabel?: string;
}

type Events = { onAction: (e: { action: 'pause' | 'resume' }) => void };

declare class RecordingNotificationModule extends NativeModule<Events> {
  show(options: ShowOptions): void;
  hide(): void;
  areEnabled(): boolean;
  liveUpdateStatus(): 'unsupported' | 'allowed' | 'off' | 'shown';
  openLiveUpdateSettings(): boolean;
}

/** The app's own Android module; null on iOS and in builds made before it was added. */
export const RecordingNotification = requireOptionalNativeModule<RecordingNotificationModule>('RecordingNotification');

export function addActionListener(fn: Events['onAction']): EventSubscription | null {
  return RecordingNotification?.addListener('onAction', fn) ?? null;
}
