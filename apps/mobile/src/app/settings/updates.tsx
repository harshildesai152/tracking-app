import { radii, spacing } from '@tracking/ui-tokens';
import { useEffect } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import { Screen } from '../../components/Screen';
import {
  Button,
  Card,
  HeroCard,
  Icon,
  type IconName,
  Notice,
  T,
  ToggleRow,
} from '../../components/ui';
import { appUpdate, currentApp } from '../../lib/appUpdate';
import { useApp } from '../../state/app';
import { useAppUpdate } from '../../state/useAppUpdate';

const GREEN = '#4ADE80';

/** "just now", "12 min ago", "3 h ago" or a date, for when the last check reached GitHub. */
function ago(at: number, now = Date.now()): string {
  const min = Math.round((now - at) / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  if (min < 24 * 60) return `${Math.round(min / 60)} h ago`;
  return new Date(at).toLocaleDateString([], { day: 'numeric', month: 'short' });
}

/** Settings, App updates: which build you have, a check-now button, the result, and the automatic check. */
export default function UpdatesScreen() {
  const { settings, setSetting } = useApp();
  const u = useAppUpdate();
  useEffect(() => {
    void appUpdate.loadCheckedAt();
  }, []);
  const newer = u.info && u.decision.kind !== 'none' ? u.info.build : null;
  const checking = u.status === 'checking';
  const failed = !checking && !!u.errorKind;

  const status: { icon: IconName; color: string; text: string } = checking
    ? { icon: 'sync', color: '#9FC2AC', text: 'Checking GitHub…' }
    : newer
      ? { icon: 'new-releases', color: GREEN, text: `Build ${newer} is ready to install` }
      : failed
        ? { icon: 'error-outline', color: '#FCA5A5', text: "Couldn't check just now" }
        : u.upToDate
          ? { icon: 'check-circle', color: GREEN, text: 'You have the newest version' }
          : {
              icon: 'schedule',
              color: '#9FC2AC',
              text: u.checkedAt ? `Last checked ${ago(u.checkedAt)}` : 'Not checked yet',
            };

  return (
    <Screen
      title="App updates"
      subtitle="Tracking App for Android"
      contentStyle={{ gap: spacing.xl }}
    >
      <HeroCard
        label="Your version"
        value={String(currentApp.build)}
        small=" build"
        right={
          <View style={[st.badge, { backgroundColor: 'rgba(255,255,255,0.08)' }]}>
            <Icon name={status.icon} size={20} color={status.color} />
          </View>
        }
        note={
          <View
            style={st.statusRow}
            accessible
            accessibilityLiveRegion="polite"
            accessibilityLabel={status.text}
          >
            <View style={[st.dot, { backgroundColor: status.color }]} />
            <T v="labelMd" style={{ color: '#FFFFFF', flex: 1 }} numberOfLines={2}>
              {status.text}
            </T>
          </View>
        }
      />

      {Platform.OS !== 'android' ? <Notice>In-app updates work on Android.</Notice> : null}

      {newer ? (
        <Button
          label={`See what's new in build ${newer}`}
          icon="system-update"
          onPress={() => void appUpdate.check(true)}
        />
      ) : (
        <Button
          label={checking ? 'Checking…' : 'Check for updates now'}
          icon="refresh"
          loading={checking}
          onPress={() => void appUpdate.check(true)}
        />
      )}

      {failed && u.error ? (
        <Card style={{ gap: spacing.md }}>
          <View style={st.errHead}>
            <View style={[st.badge, { backgroundColor: 'rgba(248,113,113,0.14)' }]}>
              <Icon name="wifi-off" size={20} color="#FCA5A5" />
            </View>
            <T v="titleMd" style={{ flex: 1 }}>
              Update check didn't go through
            </T>
          </View>
          <T v="bodyMd" tone="muted">
            {u.error}
          </T>
          <View style={st.errButtons}>
            <Button
              label="Try again"
              kind="outline"
              compact
              icon="refresh"
              style={{ flex: 1 }}
              onPress={() => void appUpdate.check(true)}
            />
            <Button
              label="Download page"
              kind="tonal"
              compact
              icon="open-in-new"
              style={{ flex: 1 }}
              onPress={() => void Linking.openURL(appUpdate.releasesPage())}
            />
          </View>
        </Card>
      ) : null}

      <Card>
        <ToggleRow
          icon="system-update"
          title="Look for updates on its own"
          subtitle="When the app opens, at most every 6 hours. It only downloads a small file from GitHub."
          value={settings.updateCheck}
          onChange={(v) => void setSetting('updateCheck', v)}
        />
      </Card>

      <T v="bodySm" tone="muted">
        Updates install with Android's own installer. The first time, Android asks you to allow
        installs from Tracking App.
      </T>
    </Screen>
  );
}

const st = StyleSheet.create({
  badge: {
    width: 40,
    height: 40,
    borderRadius: radii.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.xs },
  dot: { width: 8, height: 8, borderRadius: 4 },
  errHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  errButtons: { flexDirection: 'row', gap: spacing.sm },
});
