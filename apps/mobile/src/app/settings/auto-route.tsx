import { AUTO_RADII, type AutoMode, type AutoRoute } from '@tracking/core';
import { radii, spacing } from '@tracking/ui-tokens';
import { router, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { MonthCalendar } from '../../components/MonthCalendar';
import { Screen } from '../../components/Screen';
import { SettingsGroup } from '../../components/SettingsGroup';
import { Button, Chip, Field, IconButton, ListRow, Segmented, T, ToggleRow } from '../../components/ui';
import { syncAutoWatch } from '../../lib/autoRecord';
import { SPORT_INFO } from '../../lib/sports';
import { useApp } from '../../state/app';
import { clockLabel, repeatLabel } from '../../lib/autoRecordText';

const SPORTS: AutoRoute['sport'][] = ['walking', 'running', 'road-cycling', 'two-wheeler', 'car'];
const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MODE_NOTE: Record<AutoMode, string> = {
  'start-end': 'Starts when you leave the start circle, stops when you reach the end circle.',
  start: 'Starts when you leave the start circle. You stop it yourself, or after standing still.',
  free: 'Starts when you keep moving for about 10 seconds anywhere. You stop it yourself, or after standing still.',
};

function Row({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ paddingHorizontal: spacing.md, paddingVertical: spacing.sm, gap: spacing.sm }}>
      <T v="labelLg" tone="muted">
        {title}
      </T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm }}>{children}</View>
    </View>
  );
}

function TimePick({ value, onChange, label }: { value: number; onChange: (m: number) => void; label: string }) {
  const h = Math.floor(value / 60);
  const m = value % 60;
  return (
    <Row title={label}>
      <IconButton icon="remove" label={`${label} an hour earlier`} onPress={() => onChange(((h + 23) % 24) * 60 + m)} />
      <T v="headlineSm" style={{ minWidth: 96, textAlign: 'center' }}>
        {clockLabel(value)}
      </T>
      <IconButton icon="add" label={`${label} an hour later`} onPress={() => onChange(((h + 1) % 24) * 60 + m)} />
      {[0, 15, 30, 45].map((mm) => (
        <Chip key={mm} label={`:${String(mm).padStart(2, '0')}`} selected={m === mm} onPress={() => onChange(h * 60 + mm)} />
      ))}
    </Row>
  );
}

export default function AutoRouteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { settings, setSetting, colors: c } = useApp();
  const route = settings.autoRoutes.find((r) => r.id === id);
  const [name, setName] = useState(route?.name ?? '');
  const today = new Date().toISOString().slice(0, 10);
  const [month, setMonth] = useState(route?.date ?? today);

  if (!route) {
    return (
      <Screen title="Auto route">
        <T tone="muted">This route was deleted.</T>
      </Screen>
    );
  }

  const update = async (patch: Partial<AutoRoute>) => {
    await setSetting(
      'autoRoutes',
      settings.autoRoutes.map((r) => (r.id === route.id ? { ...r, ...patch } : r)),
    );
    void syncAutoWatch();
  };
  const remove = () =>
    Alert.alert('Delete this route?', `${route.name} stops recording by itself. Trips already recorded stay.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () =>
          void setSetting(
            'autoRoutes',
            settings.autoRoutes.filter((r) => r.id !== route.id),
          ).then(() => {
            void syncAutoWatch();
            router.back();
          }),
      },
    ]);
  const pickPoint = (which: 'start' | 'end') => router.push(`/settings/auto-point?id=${route.id}&which=${which}`);
  const ready = route.mode === 'free' || (route.start && (route.mode === 'start' || route.end));

  return (
    <Screen
      title="Auto route"
      right={<IconButton icon="delete-outline" label="Delete route" onPress={remove} />}
      footer={<Button label="Done" disabled={!ready} onPress={() => void update({ name: name.trim() || 'Auto route' }).then(() => router.back())} />}
    >
      <Field label="Name" value={name} onChangeText={setName} onEndEditing={() => void update({ name: name.trim() || 'Auto route' })} />

      <SettingsGroup title="How it starts and stops" note={MODE_NOTE[route.mode]}>
        <View style={{ padding: spacing.md }}>
          <Segmented
            options={[
              { key: 'start-end', label: 'Start and end' },
              { key: 'start', label: 'Start only' },
              { key: 'free', label: 'Anywhere' },
            ]}
            value={route.mode}
            onChange={(k) => void update({ mode: k })}
          />
        </View>
        {route.mode !== 'free' ? (
          <ListRow icon="trip-origin" title="Start point" subtitle={route.start?.label ?? 'Choose where you start, such as your office'} onPress={() => pickPoint('start')} />
        ) : null}
        {route.mode === 'start-end' ? (
          <ListRow icon="flag" title="End point" subtitle={route.end?.label ?? 'Choose where you stop, such as home'} onPress={() => pickPoint('end')} />
        ) : null}
        {route.mode !== 'free' ? (
          <Row title="Circle size around the points">
            {AUTO_RADII.map((r) => (
              <Chip key={r} label={`${r} m`} selected={route.radius === r} onPress={() => void update({ radius: r })} />
            ))}
            <T v="bodySm" tone="muted" style={{ width: '100%' }}>
              Phone GPS is often 20 to 40 m off, so the app allows a little extra around the circle.
            </T>
          </Row>
        ) : null}
        {route.mode !== 'start-end' ? (
          <Row title="Stop after standing still">
            {[null, 3, 5, 10].map((v) => (
              <Chip key={String(v)} label={v === null ? 'Never' : `${v} min`} selected={route.stillStopMin === v} onPress={() => void update({ stillStopMin: v })} />
            ))}
          </Row>
        ) : null}
      </SettingsGroup>

      <SettingsGroup title="Activity">
        <Row title="Recorded as">
          {SPORTS.map((s) => (
            <Chip key={s} label={SPORT_INFO[s].label} icon={SPORT_INFO[s].icon} selected={route.sport === s} onPress={() => void update({ sport: s })} />
          ))}
        </Row>
      </SettingsGroup>

      <SettingsGroup title="When" note={`${repeatLabel(route)}, ${clockLabel(route.from)} to ${clockLabel(route.to)}. GPS watches only in this window.`}>
        <View style={{ padding: spacing.md }}>
          <Segmented
            options={[
              { key: 'once', label: 'Once' },
              { key: 'daily', label: 'Daily' },
              { key: 'weekdays', label: 'Mon-Fri' },
              { key: 'days', label: 'Pick days' },
            ]}
            value={route.repeat}
            onChange={(k) => void update(k === 'once' && !route.date ? { repeat: k, date: today } : { repeat: k })}
          />
        </View>
        {route.repeat === 'days' ? (
          <Row title="Days">
            {DAY_LETTERS.map((l, i) => {
              const day = i + 1;
              const on = route.days.includes(day);
              return (
                <Pressable
                  key={day}
                  accessibilityRole="button"
                  accessibilityLabel={DAY_NAMES[i]}
                  accessibilityState={{ selected: on }}
                  onPress={() => void update({ days: on ? route.days.filter((d) => d !== day) : [...route.days, day] })}
                  style={{
                    width: 38,
                    height: 38,
                    borderRadius: radii.full,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: on ? c.primary : c.surfaceContainer,
                  }}
                >
                  <T v="labelLg" style={{ color: on ? c.onPrimary : c.onSurface }}>
                    {l}
                  </T>
                </Pressable>
              );
            })}
          </Row>
        ) : null}
        {route.repeat === 'once' ? (
          <View style={{ padding: spacing.md }}>
            <MonthCalendar
              month={month}
              onMonth={setMonth}
              min={today}
              look={(d) => (d === route.date ? { fill: c.primary, text: c.onPrimary } : d === today ? { ring: c.primary } : {})}
              onPress={(d) => void update({ date: d })}
            />
          </View>
        ) : null}
        <TimePick label="From" value={route.from} onChange={(m) => void update({ from: m })} />
        <TimePick label="To" value={route.to} onChange={(m) => void update({ to: m })} />
        <View style={{ paddingHorizontal: spacing.md, paddingBottom: spacing.md }}>
          <T v="bodySm" tone="muted">
            {route.from === route.to
              ? 'From and To are the same, so it watches all day.'
              : `It watches from ${clockLabel(route.from)} to ${clockLabel(route.to)}. A trip that starts before ${clockLabel(route.from)} isn't recorded, so set From a little before you usually leave.`}
          </T>
        </View>
      </SettingsGroup>

      <ToggleRow icon="motion-photos-auto" title="Use this route" subtitle={route.on ? 'On' : 'Off: kept but not watched'} value={route.on} onChange={(v) => void update({ on: v })} />
    </Screen>
  );
}
