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
      message: "Tracking App uses your phone's step sensor to count your steps for your daily step goal and while you record a walk, hike or run. The count stays on this phone.",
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

/**
 * All-day steps from the phone's step counter, for the daily step goal. The phone reads the
 * counter now and then (when the app opens, about every hour and just before midnight) and keeps
 * the steps per local day. Every call is safe on builds and phones without it.
 */
export const phoneSteps = {
  supported(): boolean {
    return Platform.OS === 'android' && typeof RecordingNotification?.setDailyStepsOn === 'function';
  },
  isOn(): boolean {
    try {
      return RecordingNotification?.dailyStepsOn?.() ?? false;
    } catch {
      return false;
    }
  },
  setOn(on: boolean) {
    try {
      RecordingNotification?.setDailyStepsOn?.(on);
    } catch {
      // Not available on this build.
    }
  },
  days(): Record<string, number> {
    try {
      return RecordingNotification?.dailySteps?.() ?? {};
    } catch {
      return {};
    }
  },
  since(): number | null {
    try {
      return RecordingNotification?.dailyStepsSince?.() ?? null;
    } catch {
      return null;
    }
  },
  /** Leaves the phone's counts out while a car or two-wheeler recording runs; they are bumps, not steps. */
  setVehicle(on: boolean) {
    try {
      RecordingNotification?.setDailyStepsVehicle?.(on);
    } catch {
      // Not available on this build.
    }
  },
  async sample(): Promise<Record<string, number>> {
    try {
      return (await RecordingNotification?.sampleDailySteps?.()) ?? phoneSteps.days();
    } catch {
      return phoneSteps.days();
    }
  },
};

/** Turns all-day counting on or off to match the setting, when the phone can count steps. */
export function syncPhoneSteps(want: boolean): void {
  if (!phoneSteps.supported()) return;
  const on = want && stepStatus() === 'ok';
  if (on) phoneSteps.setOn(true);
  else if (!want && phoneSteps.isOn()) phoneSteps.setOn(false);
}
