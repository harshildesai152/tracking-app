import type { AppSettings } from '@tracking/db';
import { Platform } from 'react-native';
import { RecordingNotification } from '../../modules/recording-notification';
import { ensureNotificationPermission } from './recordingNotification';

const PLAN_ID = 'daily-plan';

/** Daily reminders need this build's own Android module (added in version 0.2.17). */
export function remindersSupported(): boolean {
  return Platform.OS === 'android' && typeof RecordingNotification?.setReminder === 'function';
}

/** Words for what the plan asks of one day, such as "30 min on foot". */
export function goalLabel(goal: NonNullable<AppSettings['dailyGoal']>, distance: (m: number) => string): string {
  const what = goal.kind === 'time' ? `${Math.round(goal.value / 60_000)} min` : goal.kind === 'distance' ? distance(goal.value) : `${goal.value} ${goal.value === 1 ? 'activity' : 'activities'}`;
  const foot = goal.sports.length && goal.sports.every((s) => ['walking', 'hiking', 'running', 'trekking'].includes(s));
  return goal.sports.length ? `${what} ${foot ? 'on foot' : 'of your chosen sports'}` : `${what} of any activity`;
}

/** Sets or removes the phone's daily reminder to match the settings. Returns false when this build can't. */
export async function applyDailyReminder(settings: AppSettings, distance: (m: number) => string): Promise<boolean> {
  if (!remindersSupported()) return false;
  const r = settings.dailyReminder;
  if (!r.on || !settings.dailyGoal) {
    RecordingNotification!.cancelReminder!(PLAN_ID);
    return true;
  }
  await ensureNotificationPermission();
  RecordingNotification!.setReminder!({
    id: PLAN_ID,
    hour: r.hour,
    minute: r.minute,
    title: 'Time for your daily plan',
    text: `Today's plan: ${goalLabel(settings.dailyGoal, distance)}. Getting it done keeps your streak going.`,
    days: r.days,
  });
  return true;
}

export interface ReminderHealth {
  /** When the phone will show the next reminder, or null when none is set. */
  nextAt: number | null;
  /** False when Android 12+ has exact alarms turned off for the app, so it may come late. */
  exact: boolean;
  /** False when notifications are turned off for the app. */
  notifications: boolean;
}

/** What the phone says about the daily reminder, or null on builds without the check. */
export function reminderHealth(): ReminderHealth | null {
  if (!remindersSupported() || typeof RecordingNotification?.reminderStatus !== 'function') return null;
  try {
    const s = RecordingNotification.reminderStatus(PLAN_ID);
    return { nextAt: s.nextAt ?? null, exact: !!s.exact, notifications: !!s.notifications };
  } catch {
    return null;
  }
}

/** Shows the reminder right away, so the person can check it reaches them. */
export async function testDailyReminder(settings: AppSettings, distance: (m: number) => string): Promise<boolean> {
  if (typeof RecordingNotification?.testReminder !== 'function') return false;
  await ensureNotificationPermission();
  const goal = settings.dailyGoal;
  RecordingNotification.testReminder('Time for your daily plan', goal ? `Today's plan: ${goalLabel(goal, distance)}. This is a test reminder.` : 'This is a test reminder.');
  return true;
}

/** Opens Android's page where the app can be allowed to set reminders on the minute. */
export function openExactAlarmSettings(): boolean {
  return typeof RecordingNotification?.openExactAlarmSettings === 'function' ? RecordingNotification.openExactAlarmSettings() : false;
}

/** Sets the saved reminders again when the app opens, in case the phone dropped them. */
export function refreshReminders(): void {
  if (typeof RecordingNotification?.rescheduleReminders === 'function') {
    try {
      RecordingNotification.rescheduleReminders();
    } catch {
      // Nothing to do; the reminder screen shows the state.
    }
  }
}

/** Words for the chosen days, such as "every day except Monday". */
export function daysLabel(days: readonly number[]): string {
  const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  if (!days.length || days.length === 7) return 'every day';
  if (days.length >= 5) return `every day except ${[1, 2, 3, 4, 5, 6, 7].filter((d) => !days.includes(d)).map((d) => names[d - 1]).join(' and ')}`;
  const sorted = [...days].sort((a, b) => a - b);
  if (sorted.join() === '2,3,4,5,6') return 'on weekdays';
  if (sorted.join() === '1,7') return 'at weekends';
  return `on ${sorted.map((d) => names[d - 1]!.slice(0, 3)).join(', ')}`;
}
