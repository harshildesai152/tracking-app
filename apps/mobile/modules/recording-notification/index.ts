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
}

/** The app's own Android module; null on iOS and in builds made before it was added. */
export const RecordingNotification = requireOptionalNativeModule<RecordingNotificationModule>('RecordingNotification');

export function addActionListener(fn: Events['onAction']): EventSubscription | null {
  return RecordingNotification?.addListener('onAction', fn) ?? null;
}
