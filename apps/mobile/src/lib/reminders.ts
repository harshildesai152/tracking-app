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
