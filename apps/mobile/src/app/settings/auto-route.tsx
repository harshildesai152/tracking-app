import { AUTO_RADII, type AutoMode, type AutoRoute } from '@tracking/core';
import { radii, spacing } from '@tracking/ui-tokens';
import { router, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { MonthCalendar } from '../../components/MonthCalendar';
import { Screen } from '../../components/Screen';
import { Button, Chip, Field, Icon, IconButton, type IconName, Notice, Segmented, T, ToggleRow } from '../../components/ui';
import { syncAutoWatch } from '../../lib/autoRecord';
import { SPORT_INFO } from '../../lib/sports';
import { useApp } from '../../state/app';
import { clockLabel, repeatLabel } from '../../lib/autoRecordText';

/**
 * The auto route page (build 72): one step at a time with Previous and Next, and every choice
 * shown on the step itself, with no pop-ups. Changes are saved as they are made, as before.
 */

const SPORTS: AutoRoute['sport'][] = ['walking', 'running', 'road-cycling', 'two-wheeler', 'car'];
const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MODE_NOTE: Record<AutoMode, string> = {
  'start-end': 'Starts when you leave the start circle, stops when you reach the end circle.',
  start: 'Starts when you leave the start circle. You stop it yourself, or after standing still.',
  free: 'Starts when you keep moving for about 10 seconds anywhere. You stop it yourself, or after standing still.',
};
const MODE_OPTIONS: Array<{ key: AutoMode; label: string }> = [
  { key: 'start-end', label: 'Start and end' },
  { key: 'start', label: 'Start only' },
  { key: 'free', label: 'Anywhere' },
];
const REPEAT_OPTIONS: Array<{ key: AutoRoute['repeat']; label: string }> = [
  { key: 'daily', label: 'Every day' },
  { key: 'weekdays', label: 'Mon to Fri' },
  { key: 'days', label: 'Pick days' },
  { key: 'once', label: 'One day' },
];

type StepKey = 'mode' | 'points' | 'radius' | 'still' | 'sport' | 'repeat' | 'from' | 'to' | 'check';
const STEP_TITLE: Record<StepKey, string> = {
  mode: 'How it starts',
  points: 'Where',
  radius: 'Circle size',
  still: 'Stop after standing still',
  sport: 'Recorded as',
  repeat: 'Repeat',
  from: 'Watch from',
  to: 'Watch until',
  check: 'Check and save',
};

function stepsFor(mode: AutoMode): StepKey[] {
  return [
    'mode',
    ...(mode !== 'free' ? (['points', 'radius'] as StepKey[]) : []),
    ...(mode !== 'start-end' ? (['still'] as StepKey[]) : []),
    'sport',
    'repeat',
    'from',
    'to',
    'check',
  ];
}

export default function AutoRouteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { settings, setSetting, colors: c } = useApp();
  const route = settings.autoRoutes.find((r) => r.id === id);
  const [name, setName] = useState(route?.name ?? '');
  const today = new Date().toISOString().slice(0, 10);
  const [month, setMonth] = useState(route?.date ?? today);
  const [step, setStep] = useState(0);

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

  const steps = stepsFor(route.mode);
  const at = Math.min(step, steps.length - 1);
  const key = steps[at] as StepKey;
  const last = at === steps.length - 1;
  const pointsMissing = key === 'points' && !ready;
  const overnight = route.to < route.from;
  // Added in build 74: an end point saved on a route that never uses it.
  const unusedEnd = route.mode === 'start' && route.end ? (
    <Notice tone="warning">
      Your end point, {route.end.label}, isn't used on Start only. To stop recording when you get there, choose Start and end.
    </Notice>
  ) : null;
  const saveName = () => update({ name: name.trim() || 'Auto route' });
  const next = () => {
    if (last) void saveName().then(() => router.back());
    else {
      if (at === 0) void saveName();
      setStep(at + 1);
    }
  };

  return (
    <Screen
      title="Auto route"
      right={<IconButton icon="delete-outline" label="Delete route" onPress={remove} />}
      footer={
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <Button label="Previous" kind="outline" icon="chevron-left" disabled={at === 0} onPress={() => setStep(at - 1)} style={{ flex: 1 }} />
          <Button label={last ? 'Save' : 'Next'} disabled={pointsMissing || (last && !ready)} onPress={next} style={{ flex: 1 }} />
        </View>
      }
    >
      <View style={{ gap: spacing.sm }}>
        <T v="labelLg" tone="muted">
          Step {at + 1} of {steps.length}
        </T>
        <View style={{ flexDirection: 'row', gap: 4 }}>
          {steps.map((s, i) => (
            <Pressable
              key={s}
              onPress={() => setStep(i)}
              accessibilityRole="button"
              accessibilityLabel={`Go to ${STEP_TITLE[s]}`}
              hitSlop={8}
              style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: i <= at ? c.primary : c.surfaceContainerHighest }}
            />
          ))}
        </View>
        <T v="headlineSm">{STEP_TITLE[key]}</T>
      </View>

      {key === 'mode' ? (
        <>
          <Field label="Name" value={name} onChangeText={setName} onEndEditing={() => void saveName()} />
          {MODE_OPTIONS.map((m) => (
            <Choice key={m.key} label={m.label} detail={MODE_NOTE[m.key]} on={route.mode === m.key} onPress={() => void update({ mode: m.key })} />
          ))}
          {unusedEnd}
        </>
      ) : null}

      {key === 'points' ? (
        <>
          <PointCard icon="trip-origin" title="Start point" value={route.start?.label ?? null} hint="Choose where you start, such as your office" onPress={() => pickPoint('start')} />
          {route.mode === 'start-end' ? (
            <PointCard icon="flag" title="End point" value={route.end?.label ?? null} hint="Choose where you stop, such as home" onPress={() => pickPoint('end')} />
          ) : null}
          {unusedEnd}
          {pointsMissing ? (
            <T v="bodySm" tone="muted">
              Choose the {route.start ? 'end' : 'start'} point to go on.
            </T>
          ) : null}
        </>
      ) : null}

      {key === 'radius' ? (
        <>
          {AUTO_RADII.map((r) => (
            <Choice key={r} label={`${r} m`} on={route.radius === r} onPress={() => void update({ radius: r })} />
          ))}
          <T v="bodySm" tone="muted">
            Phone GPS is often 20 to 40 m off, so the app always allows about 30 m more around the circle. Even 10 m works.
          </T>
        </>
      ) : null}

      {key === 'still'
        ? [null, 3, 5, 10].map((v) => (
            <Choice key={String(v)} label={v === null ? 'Never' : `${v} min`} detail={v === null ? 'You stop it yourself' : undefined} on={route.stillStopMin === v} onPress={() => void update({ stillStopMin: v })} />
          ))
        : null}

      {key === 'sport'
        ? SPORTS.map((sp) => <Choice key={sp} label={SPORT_INFO[sp].label} icon={SPORT_INFO[sp].icon} on={route.sport === sp} onPress={() => void update({ sport: sp })} />)
        : null}

      {key === 'repeat' ? (
        <>
          {REPEAT_OPTIONS.map((o) => (
            <Choice key={o.key} label={o.label} on={route.repeat === o.key} onPress={() => void update(o.key === 'once' && !route.date ? { repeat: o.key, date: today } : { repeat: o.key })} />
          ))}
          {route.repeat === 'days' ? (
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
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
                    style={{ width: 40, height: 40, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.primary : c.surfaceContainer }}
                  >
                    <T v="labelLg" style={{ color: on ? c.onPrimary : c.onSurface }}>
                      {l}
                    </T>
                  </Pressable>
                );
              })}
            </View>
          ) : null}
          {route.repeat === 'once' ? (
            <MonthCalendar
              month={month}
              onMonth={setMonth}
              min={today}
              look={(d) => (d === route.date ? { fill: c.primary, text: c.onPrimary } : d === today ? { ring: c.primary } : {})}
              onPress={(d) => void update({ date: d })}
            />
          ) : null}
        </>
      ) : null}

      {key === 'from' ? (
        <>
          <ClockPick value={route.from} onChange={(m) => void update({ from: m })} />
          <T v="bodySm" tone="muted">
            GPS starts watching at this time. A trip that starts earlier isn't recorded, so pick a little before you usually leave. If you leave the start point outside these hours, you get a notification instead.
          </T>
        </>
      ) : null}

      {key === 'to' ? (
        <>
          <ClockPick value={route.to} onChange={(m) => void update({ to: m })} />
          <T v="bodySm" tone="muted">
            {route.from === route.to
              ? 'Same as the start time, so it watches all day.'
              : overnight
                ? `Earlier than ${clockLabel(route.from)}, so it watches until ${clockLabel(route.to)} the next day.`
                : `It watches from ${clockLabel(route.from)} to ${clockLabel(route.to)}.`}
          </T>
        </>
      ) : null}

      {key === 'check' ? (
        <>
          <View style={{ borderRadius: radii.lg, backgroundColor: c.surfaceContainer, padding: spacing.md, gap: spacing.sm }}>
            <Summary label="Name" value={name.trim() || 'Auto route'} />
            <Summary label="How it starts" value={MODE_OPTIONS.find((m) => m.key === route.mode)?.label ?? ''} />
            {route.mode !== 'free' ? <Summary label="Start point" value={route.start?.label ?? 'Not chosen'} /> : null}
            {route.mode === 'start-end' ? <Summary label="End point" value={route.end?.label ?? 'Not chosen'} /> : null}
            {route.mode !== 'free' ? <Summary label="Circle size" value={`${route.radius} m`} /> : null}
            {route.mode !== 'start-end' ? <Summary label="Stop after standing still" value={route.stillStopMin === null ? 'Never' : `${route.stillStopMin} min`} /> : null}
            <Summary label="Recorded as" value={SPORT_INFO[route.sport].label} />
            <Summary label="Repeat" value={repeatLabel(route)} />
            <Summary label="Watches" value={route.from === route.to ? 'All day' : `${clockLabel(route.from)} to ${clockLabel(route.to)}${overnight ? ' the next day' : ''}`} />
          </View>
          {unusedEnd}
          <ToggleRow icon="motion-photos-auto" title="Use this route" subtitle={route.on ? 'On' : 'Off: kept but not watched'} value={route.on} onChange={(v) => void update({ on: v })} />
        </>
      ) : null}
    </Screen>
  );
}

/** One option on a step, with a round mark for the chosen one. */
function Choice({ label, detail, icon, on, onPress }: { label: string; detail?: string | undefined; icon?: IconName; on: boolean; onPress: () => void }) {
  const { colors: c } = useApp();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected: on }}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.md,
        padding: spacing.md,
        borderRadius: radii.lg,
        backgroundColor: on ? c.primaryContainer : c.surfaceContainer,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      {icon ? <Icon name={icon} size={22} color={on ? c.onPrimaryContainer : c.onSurfaceVariant} /> : null}
      <View style={{ flex: 1 }}>
        <T v="titleMd" style={{ color: on ? c.onPrimaryContainer : c.onSurface }}>
          {label}
        </T>
        {detail ? (
          <T v="bodySm" style={{ color: on ? c.onPrimaryContainer : c.onSurfaceVariant }}>
            {detail}
          </T>
        ) : null}
      </View>
      <Icon name={on ? 'radio-button-checked' : 'radio-button-unchecked'} size={22} color={on ? c.onPrimaryContainer : c.onSurfaceVariant} />
    </Pressable>
  );
}

function PointCard({ icon, title, value, hint, onPress }: { icon: IconName; title: string; value: string | null; hint: string; onPress: () => void }) {
  const { colors: c } = useApp();
  return (
    <View style={{ borderRadius: radii.lg, backgroundColor: c.surfaceContainer, padding: spacing.md, gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <Icon name={icon} size={22} color={c.primary} />
        <T v="titleMd">{title}</T>
      </View>
      <T tone={value ? undefined : 'muted'}>{value ?? hint}</T>
      <Button label={value ? 'Change on the map' : 'Choose on the map'} kind="outline" icon="map" onPress={onPress} />
    </View>
  );
}

function Summary({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: spacing.md }}>
      <T v="bodySm" tone="muted" style={{ width: 130 }}>
        {label}
      </T>
      <T v="bodySm" style={{ flex: 1 }}>
        {value}
      </T>
    </View>
  );
}

/** Picks a time on the page itself: AM or PM, the hour, and the minutes in steps of five. */
function ClockPick({ value, onChange }: { value: number; onChange: (m: number) => void }) {
  const h24 = Math.floor(value / 60);
  const min = value % 60;
  const pm = h24 >= 12;
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const set = (hour12: number, minute: number, isPm: boolean) => onChange(((hour12 % 12) + (isPm ? 12 : 0)) * 60 + minute);
  return (
    <View style={{ gap: spacing.md }}>
      <T v="displayLg" style={{ textAlign: 'center' }}>
        {clockLabel(value)}
      </T>
      <Segmented<'am' | 'pm'>
        options={[
          { key: 'am', label: 'AM' },
          { key: 'pm', label: 'PM' },
        ]}
        value={pm ? 'pm' : 'am'}
        onChange={(k) => set(h12, min, k === 'pm')}
      />
      <Grid title="Hour">
        {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((h) => (
          <Chip key={h} label={String(h)} selected={h === h12} onPress={() => set(h, min, pm)} />
        ))}
      </Grid>
      <Grid title="Minutes">
        {[0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55].map((m) => (
          <Chip key={m} label={`:${String(m).padStart(2, '0')}`} selected={m === min} onPress={() => set(h12, m, pm)} />
        ))}
      </Grid>
    </View>
  );
}

function Grid({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: spacing.xs }}>
      <T v="labelLg" tone="muted">
        {title}
      </T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>{children}</View>
    </View>
  );
}
