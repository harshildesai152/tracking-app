import type { AutoRoute } from '@tracking/core';
import { spacing } from '@tracking/ui-tokens';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { AppState, Linking, Switch, View } from 'react-native';
import { InfoTip } from '../../components/InfoTip';
import { Screen } from '../../components/Screen';
import { SettingsGroup } from '../../components/SettingsGroup';
import { Button, ListRow, Notice, T, ToggleRow } from '../../components/ui';
import { askAutoPermissions, autoPermissionOk, autoSupported, syncAutoWatch, type AutoWatchState } from '../../lib/autoRecord';
import { routeSummary } from '../../lib/autoRecordText';
import { getRepos } from '../../lib/db';
import { SPORT_INFO } from '../../lib/sports';
import { useApp } from '../../state/app';

function newRoute(sport: AutoRoute['sport']): AutoRoute {
  return {
    id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
    name: 'Office to home',
    sport,
    mode: 'start-end',
    start: null,
    end: null,
    radius: 20,
    repeat: 'weekdays',
    days: [2, 3, 4, 5, 6],
    date: null,
    from: 18 * 60,
    to: 20 * 60,
    on: true,
    stillStopMin: null,
    notify: true,
    lastRun: null,
  };
}

function statusLine(s: AutoWatchState | null): { tone: 'info' | 'warning'; text: string } | null {
  if (!s) return null;
  switch (s.kind) {
    case 'recording':
      return { tone: 'info', text: `Recording ${s.route} now. It stops by itself at the end point, or tap Finish on the Record page.` };
    case 'watching':
      return { tone: 'info', text: `Ready for ${s.route}. Recording starts the moment you set off.` };
    case 'needs-permission':
      return { tone: 'warning', text: 'A window is open, but location is not allowed all the time. Allow it below.' };
    case 'location-off':
      return { tone: 'warning', text: 'A window is open, but location is off. Turn location on, and it gets ready by itself.' };
    case 'waiting':
      return {
        tone: 'info',
        text: `Next: ${s.route}, ${new Date(s.at).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}. You'll get a notification then; tap it once to get ready.`,
      };
    default:
      return null;
  }
}

export default function AutoRecordScreen() {
  const { settings, setSetting, colors: c } = useApp();
  const [state, setState] = useState<AutoWatchState | null>(null);
  const [allowed, setAllowed] = useState(true);
  // Read fresh each time, since the log is written in the background.
  const [log, setLog] = useState<Array<{ t: number; m: string }>>([]);

  const refresh = useCallback(() => {
    void syncAutoWatch()
      .then(setState)
      .then(() => getRepos())
      .then((r) => r.settings.getAll())
      .then((all) => setLog(all.autoLog ?? []))
      .catch(() => undefined);
    void autoPermissionOk().then(setAllowed);
  }, []);
  useFocusEffect(
    useCallback(() => {
      refresh();
      const sub = AppState.addEventListener('change', (st) => st === 'active' && refresh());
      return () => sub.remove();
    }, [refresh]),
  );

  const routes = settings.autoRoutes;
  const save = async (next: AutoRoute[]) => {
    await setSetting('autoRoutes', next);
    refresh();
  };
  const turn = async (on: boolean) => {
    if (on && !(await autoPermissionOk())) await askAutoPermissions();
    await setSetting('autoRecord', on);
    refresh();
  };
  const add = async () => {
    const r = newRoute(settings.defaultSport);
    await setSetting('autoRoutes', [...routes, r]);
    router.push(`/settings/auto-route?id=${r.id}`);
  };
  const line = settings.autoRecord ? statusLine(state) : null;

  if (!autoSupported) {
    return (
      <Screen title="Auto recording">
        <Notice icon="info-outline">Auto recording works in the Android app.</Notice>
      </Screen>
    );
  }

  return (
    <Screen
      title="Auto recording"
      right={
        <InfoTip title="How auto recording works">
          When a route's time window opens, a notification comes. Tap it once and the app gets ready. Then it records by itself from the moment you set off, and stops at the end point. GPS is used only inside the window. Trips shorter than 200 m are not kept. Location must be on. If recording stops in your pocket, set battery use for Tracking App to Unrestricted in the phone settings. Recording by hand stays the same.
        </InfoTip>
      }
      footer={settings.autoRecord ? <Button label="Add a route" icon="add" onPress={() => void add()} /> : undefined}>
      <ToggleRow
        icon="motion-photos-auto"
        title="Auto recording"
        subtitle={settings.autoRecord ? 'On: records your set trips by itself' : 'Off: record by hand as usual'}
        value={settings.autoRecord}
        onChange={(v) => void turn(v)}
      />
      {line ? (
        <Notice tone={line.tone === 'warning' ? 'warning' : 'info'} icon={line.tone === 'warning' ? 'warning-amber' : 'info-outline'}>
          {line.text}
        </Notice>
      ) : null}

      {settings.autoRecord ? (
        <>
          <SettingsGroup title="Your routes" note={routes.length ? 'Tap a route to change it.' : undefined}>
            {routes.length === 0 ? <ListRow icon="route" title="No routes yet" subtitle="Add one, such as office to home, with its time window" onPress={() => void add()} /> : null}
            {routes.map((r) => (
              <ListRow
                key={r.id}
                icon={SPORT_INFO[r.sport].icon}
                title={r.name}
                subtitle={routeSummary(r)}
                onPress={() => router.push(`/settings/auto-route?id=${r.id}`)}
                right={
                  <Switch
                    value={r.on}
                    onValueChange={(v) => void save(routes.map((x) => (x.id === r.id ? { ...x, on: v } : x)))}
                    trackColor={{ true: c.primary, false: c.surfaceContainerHighest }}
                    thumbColor={c.surfaceContainerLowest}
                    accessibilityLabel={`${r.name} on`}
                  />
                }
              />
            ))}
          </SettingsGroup>

          {!allowed ? (
            <View style={{ gap: spacing.sm }}>
              <Notice tone="warning" icon="location-off">
                Auto recording needs location set to "Allow all the time", so it keeps watching with the screen off.
              </Notice>
              <Button label="Allow location all the time" icon="my-location" kind="tonal" onPress={() => void askAutoPermissions().then(refresh)} />
            </View>
          ) : null}

          <View style={{ gap: spacing.sm }}>
            <T v="bodySm" tone="muted">
              Some phones stop apps in the background to save battery, which stops auto recording too. In the app's settings, set Battery to Unrestricted.
            </T>
            <Button label="Open app settings" icon="battery-full" kind="outline" onPress={() => void Linking.openSettings()} />
          </View>

          {log.length ? (
            <SettingsGroup title="What happened" note="The latest first. If a trip wasn't recorded, a screenshot of this helps find out why.">
              <View style={{ paddingHorizontal: spacing.md, paddingVertical: spacing.sm, gap: spacing.sm }}>
                {[...log]
                  .reverse()
                  .slice(0, 20)
                  .map((e) => (
                    <View key={`${e.t}-${e.m}`} style={{ flexDirection: 'row', gap: spacing.sm }}>
                      <T v="bodySm" tone="muted" style={{ width: 92 }}>
                        {new Date(e.t).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
                      </T>
                      <T v="bodySm" style={{ flex: 1 }}>
                        {e.m}
                      </T>
                    </View>
                  ))}
              </View>
            </SettingsGroup>
          ) : null}
        </>
      ) : (
        <T v="bodyMd" tone="muted">
          Records set trips, like office to home, by themselves.
        </T>
      )}
    </Screen>
  );
}
