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

export interface ReminderOptions {
  id: string;
  hour: number;
  minute: number;
  title: string;
  text: string;
  /** 1 = Sunday to 7 = Saturday; empty means every day. */
  days: number[];
  /** Single days (YYYY-MM-DD) with a reminder even when their weekday is off. */
  extraDates?: string[];
  /** Single days (YYYY-MM-DD) skipped even when their weekday is on. */
  skipDates?: string[];
}

type Events = { onAction: (e: { action: 'pause' | 'resume' }) => void };

declare class RecordingNotificationModule extends NativeModule<Events> {
  show(options: ShowOptions): void;
  hide(): void;
  areEnabled(): boolean;
  liveUpdateStatus(): 'unsupported' | 'allowed' | 'off' | 'shown';
  openLiveUpdateSettings(): boolean;
  /** Added in version 0.2.17; missing in older builds. */
  setReminder?(options: ReminderOptions): void;
  cancelReminder?(id: string): void;
  reminderIds?(): string[];
  /** Added in 0.2.20. */
  rescheduleReminders?(): void;
  reminderStatus?(id: string): { nextAt: number | null; exact: boolean; notifications: boolean };
  testReminder?(title: string, text: string): void;
  openExactAlarmSettings?(): boolean;
  /** Added in 0.2.21. Opens the phone's calendar app with a filled-in event. */
  openCalendarEvent?(options: { title: string; description: string; begin: number; end: number; rrule: string }): boolean;
  /** Added in 0.2.25. The phone's step counter: "ok", "denied" (no permission) or "missing" (no sensor). */
  stepSensorStatus?(): 'ok' | 'denied' | 'missing';
  startSteps?(): boolean;
  setStepsPaused?(paused: boolean): void;
  /** Steps since startSteps, leaving out paused time; null when not counting. */
  stepCount?(): number | null;
  stopSteps?(): number | null;
  /** Added in 0.2.38. All-day steps from the phone's step counter, read now and then, per local day (YYYY-MM-DD). */
  setDailyStepsOn?(on: boolean): void;
  dailyStepsOn?(): boolean;
  dailySteps?(): Record<string, number>;
  /** When all-day counting started, in ms, or null. */
  dailyStepsSince?(): number | null;
  /** Added in build 80. Leaves the phone's step counts out while a car or two-wheeler recording runs. */
  setDailyStepsVehicle?(on: boolean): void;
  /** Reads the step counter now and returns the updated days. */
  sampleDailySteps?(): Promise<Record<string, number>>;
  /** Added in 0.2.27. Music playing in another app. */
  musicAccess?(): boolean;
  musicNowPlaying?(): ExternalNowPlaying;
  musicCommand?(cmd: 'play' | 'pause' | 'toggle' | 'next' | 'previous' | 'seek', positionMs: number): boolean;
  openMusicAccessSettings?(): boolean;
  openAppSettings?(): boolean;
  openMusicPlayer?(): boolean;
  /** Added in 0.2.30. Copies a PNG into Pictures/Tracking App; null on Android 9 and older or on failure. */
  saveImageToGallery?(path: string, name: string): string | null;
  /** Added in build 71. The phone's clock-face time picker; minutes after midnight, or -1 when closed. */
  pickTime?(hour: number, minute: number, is24: boolean, dark: boolean): Promise<number>;
  /** Added in 0.2.30. Opens one app's share screen with a saved picture; false when it isn't installed. */
  shareImageToApp?(contentUri: string, packageName: string): boolean;
}

/** What another music app is playing. Without notification access only `anyPlaying` is known. */
export interface ExternalNowPlaying {
  access: boolean;
  found: boolean;
  anyPlaying: boolean;
  app?: string;
  packageName?: string;
  title?: string | null;
  artist?: string | null;
  playing?: boolean;
  positionMs?: number;
  durationMs?: number;
  canSeek?: boolean;
  canNext?: boolean;
  canPrevious?: boolean;
  artwork?: string | null;
}

/** The app's own Android module; null on iOS and in builds made before it was added. */
export const RecordingNotification = requireOptionalNativeModule<RecordingNotificationModule>('RecordingNotification');

export function addActionListener(fn: Events['onAction']): EventSubscription | null {
  return RecordingNotification?.addListener('onAction', fn) ?? null;
}
