import { recordingNotificationContent, type UnitSystem } from '@tracking/core';
import { PermissionsAndroid, Platform } from 'react-native';
import { addActionListener, RecordingNotification } from '../../modules/recording-notification';
import { LOCATION_TASK } from './location';
import { SPORT_INFO } from './sports';
import type { SessionState } from './session';

let extraLine: (() => string | null) | null = null;

/** Adds a second line to the recording notification, such as the group ride line. */
export function setNotificationExtra(fn: (() => string | null) | null): void {
  extraLine = fn;
}

/**
 * Keeps the ongoing recording notification in step with the session: live time (the
 * notification's own timer), distance, climb and descent, and Pause or Resume. On Android 16
 * and later it also asks to show as a live update chip in the status bar.
 */
export function bindRecordingNotification(source: {
  snapshot: SessionState;
  subscribe: (l: () => void) => () => void;
  units: () => UnitSystem;
  pause: () => Promise<void>;
  resume: () => Promise<void>;
}): () => void {
  const mod = RecordingNotification;
  if (Platform.OS !== 'android' || !mod) return () => undefined;
  let lastKey: string | null = null;

  const sync = () => {
    const rec = source.snapshot.recording;
    if (!rec || rec.status === 'idle' || rec.status === 'finished' || rec.status === 'discarded') {
      if (lastKey !== null) {
        lastKey = null;
        try {
          mod.hide();
        } catch {
          // Nothing to hide.
        }
      }
      return;
    }
    const base = recordingNotificationContent(rec, source.units(), SPORT_INFO[rec.sport].short);
    let extra: string | null = null;
    try {
      extra = extraLine?.() ?? null;
    } catch {
      extra = null;
    }
    const content = extra ? { ...base, text: `${base.text}\n${extra}`, key: `${base.key}|${extra}` } : base;
    // The location service's notification can appear a moment after recording starts, so post
    // again once a few seconds in; the module then takes its place instead of showing two.
    const settle = rec.elapsed < 6000 ? `|${Math.floor(rec.elapsed / 2000)}` : '';
    const key = content.key + settle;
    if (key === lastKey) return;
    lastKey = key;
    try {
      mod.show({ ...content, elapsedMs: rec.elapsed, taskName: LOCATION_TASK, color: '#4F7B00' });
    } catch {
      // Notifications turned off; recording carries on.
    }
  };

  const off = source.subscribe(sync);
  const sub = addActionListener(({ action }) => {
    void (action === 'pause' ? source.pause() : source.resume());
  });
  sync();
  return () => {
    off();
    sub?.remove();
  };
}

/** Android 13 and later ask before an app may show notifications. */
export async function ensureNotificationPermission(): Promise<void> {
  if (Platform.OS !== 'android' || Number(Platform.Version) < 33) return;
  try {
    const perm = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
    if (await PermissionsAndroid.check(perm)) return;
    await PermissionsAndroid.request(perm);
  } catch {
    // Recording works without it; only the notification is hidden.
  }
}
