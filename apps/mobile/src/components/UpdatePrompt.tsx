import { radii, spacing } from '@tracking/ui-tokens';
import { router } from 'expo-router';
import { Animated, Linking, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { appUpdate, currentApp } from '../lib/appUpdate';
import { useApp } from '../state/app';
import { useAppUpdate } from '../state/useAppUpdate';
import { ProgressBar } from './Charts';
import { useModalAnim } from './motion';
import { Button, Icon, Notice, T } from './ui';

/** "A new version is ready": what's new, then Update now or Later. */
export function UpdatePrompt() {
  const u = useAppUpdate();
  const anim = useModalAnim(!!(u.open && u.info));
  const { colors: c } = useApp();
  const insets = useSafeAreaInsets();
  if (!u.open || !u.info) return null;
  const busy = u.status === 'downloading' || u.status === 'installing';
  const reinstall = u.decision.kind === 'reinstall';
  return (
    <Modal
      visible={anim.mounted}
      transparent
      animationType="none"
      onRequestClose={() => appUpdate.later()}
    >
      <Animated.View style={[{ flex: 1 }, anim.backdrop]}>
        <Pressable
          style={st.backdrop}
          onPress={() => appUpdate.later()}
          accessibilityLabel="Close the update"
        />
      </Animated.View>
      <Animated.View
        style={[
          st.sheet,
          anim.sheet,
          {
            backgroundColor: c.surfaceContainerLowest,
            borderColor: c.outlineVariant,
            paddingBottom: insets.bottom + spacing.md,
          },
        ]}
      >
        <ScrollView contentContainerStyle={{ gap: spacing.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <View style={[st.badge, { backgroundColor: c.primaryContainer }]}>
              <Icon name="system-update" size={22} color={c.onPrimaryContainer} />
            </View>
            <View style={{ flex: 1 }}>
              <T v="titleLg">{`Build ${u.info.build} is ready`}</T>
              <T v="bodySm" tone="muted">
                {u.decision.required
                  ? 'This update is needed to keep using the app'
                  : `You have build ${currentApp.build}`}
              </T>
            </View>
          </View>
          <View style={{ gap: spacing.xs }}>
            <T v="labelLg">{u.info.title}</T>
            {u.info.notes.map((n, i) => (
              <View key={i} style={{ flexDirection: 'row', gap: spacing.sm }}>
                <T tone="muted">•</T>
                <T v="bodyMd" style={{ flex: 1 }}>
                  {n}
                </T>
              </View>
            ))}
          </View>
          {reinstall ? (
            <>
              <Notice tone="warning" icon="info">
                This version uses the app's new private signing key, so it can't install over the
                one you have. It's a one-time step: back up, uninstall this app, then install the
                new one.
              </Notice>
              <Button
                label="Back up my data first"
                kind="outline"
                icon="backup"
                onPress={() => {
                  appUpdate.later();
                  router.push('/settings/storage');
                }}
              />
              <Button
                label="Open the download page"
                icon="open-in-new"
                onPress={() => void Linking.openURL(appUpdate.releasesPage())}
              />
            </>
          ) : busy ? (
            <View style={{ gap: spacing.xs }}>
              <T v="bodySm" tone="muted">
                {u.status === 'installing'
                  ? 'Opening the installer…'
                  : `Downloading… ${Math.round(u.progress * 100)}%`}
              </T>
              <ProgressBar fraction={u.progress} />
            </View>
          ) : (
            <Button label="Update now" icon="download" onPress={() => void appUpdate.install()} />
          )}
          {u.error ? (
            <Notice tone="error" icon="error-outline">
              {u.error}
            </Notice>
          ) : null}
          {u.status === 'error' && !reinstall ? (
            <Button
              label="Download it in the browser"
              kind="outline"
              icon="open-in-new"
              onPress={() => void Linking.openURL(appUpdate.releasesPage())}
            />
          ) : null}
          {!reinstall && !busy ? (
            <T v="bodySm" tone="muted">
              The first time, Android asks you to allow installs from Tracking App. Turn it on, then
              come back and tap Update now again if needed.
            </T>
          ) : null}
          {!u.decision.required && !busy ? (
            <Button label="Later" kind="outline" onPress={() => appUpdate.later()} />
          ) : null}
        </ScrollView>
      </Animated.View>
    </Modal>
  );
}

const st = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.25)' },
  sheet: {
    maxHeight: '85%',
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.md,
  },
  badge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
