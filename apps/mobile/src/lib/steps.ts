import { PermissionsAndroid, Platform } from 'react-native';
import { RecordingNotification } from '../../modules/recording-notification';

export type StepStatus = 'ok' | 'denied' | 'missing' | 'unsupported';

/** Whether this phone and app build can count steps, without asking for anything. */
export function stepStatus(): StepStatus {
  const mod = RecordingNotification;
  if (Platform.OS !== 'android' || !mod?.stepSensorStatus) return 'unsupported';
  try {
    return mod.stepSensorStatus();
  } catch {
    return 'unsupported';
  }
}

/**
 * Asks for the physical activity permission the step sensor needs, only when it is missing,
 * and returns whether steps can be counted now.
 */
export async function ensureStepPermission(): Promise<StepStatus> {
  const now = stepStatus();
  if (now !== 'denied') return now;
  try {
    await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.ACTIVITY_RECOGNITION, {
      title: 'Count your steps?',
      message: "Tracking App uses your phone's step sensor to count steps while you record a walk, hike or run. The count stays on this phone.",
      buttonPositive: 'Allow',
      buttonNegative: 'Not now',
    });
  } catch {
    // The dialog could not show; carry on without steps.
  }
  return stepStatus();
}

/** Native step counting for the running recording; every call is safe when the sensor is missing. */
export const stepCounter = {
  start(): boolean {
    try {
      return RecordingNotification?.startSteps?.() ?? false;
    } catch {
      return false;
    }
  },
  setPaused(paused: boolean) {
    try {
      RecordingNotification?.setStepsPaused?.(paused);
    } catch {
      // Not counting.
    }
  },
  count(): number | null {
    try {
      return RecordingNotification?.stepCount?.() ?? null;
    } catch {
      return null;
    }
  },
  stop(): number | null {
    try {
      return RecordingNotification?.stopSteps?.() ?? null;
    } catch {
      return null;
    }
  },
};
