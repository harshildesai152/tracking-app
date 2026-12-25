/**
 * Group ride notifications (build 102): "Send reminder" to a friend who is offline, and "I'm leaving"
 * to the whole group. Firebase Cloud Messaging delivers them, so they arrive with the app closed.
 * A small sender on the website (api/notify) checks who is asking and sends them.
 *
 * Each phone keeps its own messaging token at pushTokens/<uid>, which only that phone can write and
 * nobody can read except the sender. Builds without the Firebase file for Android simply have no token,
 * and the buttons say the setup isn't finished.
 */
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { Alert, Platform } from 'react-native';
import { ref, serverTimestamp, set } from 'firebase/database';
import { firebaseServices } from './groupOnline';
import { ensureNotificationPermission } from './recordingNotification';

const SENDER = 'https://tracking-app-web-mu.vercel.app/api/notify';

let savedFor = '';

/** Saves this phone's messaging token for the signed-in user, once per user per app start. */
export async function registerGroupPush(): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    const { auth, db } = firebaseServices();
    const uid = auth.currentUser?.uid;
    if (!uid || savedFor === uid) return;
    await ensureNotificationPermission();
    await Notifications.setNotificationChannelAsync('group', { name: 'Group rides', importance: Notifications.AndroidImportance.HIGH });
    const t = await Notifications.getDevicePushTokenAsync();
    if (typeof t.data !== 'string' || !t.data) return;
    await set(ref(db, `pushTokens/${uid}`), { t: t.data, at: serverTimestamp() });
    savedFor = uid;
  } catch {
    // No Firebase file in this build, no internet or not signed in: try again next time.
  }
}

export type GroupPushResult = 'sent' | 'none' | 'wait' | 'setup' | 'failed';

/** Asks the sender to notify one friend ("remind") or everyone in the group ("leaving"). */
export async function sendGroupPush(code: string, type: 'remind' | 'leaving', to?: string): Promise<GroupPushResult> {
  try {
    const { auth } = firebaseServices();
    const u = auth.currentUser;
    if (!u) return 'failed';
    const r = await fetch(SENDER, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await u.getIdToken()}` },
      body: JSON.stringify({ code, type, ...(to ? { to } : {}) }),
    });
    if (r.status === 429) return 'wait';
    if (r.status === 503 || r.status === 404) return 'setup';
    if (!r.ok) return 'failed';
    const j = (await r.json().catch(() => ({}))) as { sent?: number };
    return (j.sent ?? 0) > 0 ? 'sent' : 'none';
  } catch {
    return 'failed';
  }
}

export const GROUP_PUSH_TEXT: Record<GroupPushResult, string> = {
  sent: 'Sent.',
  none: 'Sent, but their phone can’t get notifications yet. They need build 102 or later, opened once.',
  wait: 'Just sent one. Wait 30 seconds before sending again.',
  setup: 'Notifications aren’t set up yet. The key still has to be added on Vercel.',
  failed: 'Could not send. Check your internet and try again.',
};

function openFrom(data: Record<string, unknown> | undefined) {
  const type = data?.type;
  const name = typeof data?.name === 'string' ? data.name.slice(0, 24) : 'A friend';
  if (type === 'remind') {
    router.push('/(tabs)/navigate');
    Alert.alert(`${name} is waiting for you`, 'Start a recording to share your position with the group.');
  } else if (type === 'leaving') {
    router.push('/group');
  }
}

let listening = false;

/** Shows group notifications while the app is open, and opens the right page when one is tapped. */
export function startGroupPush(): void {
  if (listening || Platform.OS !== 'android') return;
  listening = true;
  Notifications.setNotificationHandler({
    handleNotification: async (n) => {
      const group = typeof n.request.content.data?.type === 'string';
      return { shouldShowBanner: group, shouldShowList: group, shouldPlaySound: group, shouldSetBadge: false };
    },
  });
  Notifications.addNotificationResponseReceivedListener((r) => openFrom(r.notification.request.content.data));
  // A tap that opened the app from closed.
  void Notifications.getLastNotificationResponseAsync()
    .then((r) => {
      if (r) openFrom(r.notification.request.content.data);
    })
    .catch(() => {});
}
