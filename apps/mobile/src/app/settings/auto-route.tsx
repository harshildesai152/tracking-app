import { AUTO_RADII, type AutoMode, type AutoRoute } from '@tracking/core';
import { radii, spacing } from '@tracking/ui-tokens';
import { router, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Alert, Platform, Pressable, View } from 'react-native';
import { RecordingNotification } from '../../../modules/recording-notification';
import { MonthCalendar } from '../../components/MonthCalendar';
import { Screen } from '../../components/Screen';
import { Sheet, SheetRow } from '../../components/Sheet';
import { SettingsGroup } from '../../components/SettingsGroup';
import { Button, Chip, Field, Icon, IconButton, type IconName, ListRow, T, ToggleRow } from '../../components/ui';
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

type Pane = 'mode' | 'radius' | 'still' | 'sport' | 'repeat' | 'from' | 'to';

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

const clockPicker = Platform.OS === 'android' && typeof RecordingNotification?.pickTime === 'function';

/** The phone's own clock-face picker (build 71). Null when closed or not available. */
async function pickClock(value: number, dark: boolean): Promise<number | null> {
  if (!clockPicker) return null;
  try {
    const m = await RecordingNotification!.pickTime!(Math.floor(value / 60), value % 60, false, dark);
    return m >= 0 ? m : null;
  } catch {
    return null;
  }
}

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
  const { settings, setSetting, colors: c, dark } = useApp();
  const route = settings.autoRoutes.find((r) => r.id === id);
  const [name, setName] = useState(route?.name ?? '');
  const today = new Date().toISOString().slice(0, 10);
  const [month, setMonth] = useState(route?.date ?? today);
  const [open, setOpen] = useState<Pane | null>(null);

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

  const modeLabel = MODE_OPTIONS.find((m) => m.key === route.mode)?.label ?? '';
  const overnight = route.to < route.from;
  const choose = (which: 'from' | 'to') => {
    const now = which === 'from' ? route.from : route.to;
    void pickClock(now, dark).then((m) => {
      if (m !== null) void update(which === 'from' ? { from: m } : { to: m });
      else if (!clockPicker) setOpen(which);
    });
  };

  return (
    <Screen
      title="Auto route"
      right={<IconButton icon="delete-outline" label="Delete route" onPress={remove} />}
      footer={<Button label="Done" disabled={!ready} onPress={() => void update({ name: name.trim() || 'Auto route' }).then(() => router.back())} />}
    >
      <Field label="Name" value={name} onChangeText={setName} onEndEditing={() => void update({ name: name.trim() || 'Auto route' })} />

      <SettingsGroup title="Where" note={MODE_NOTE[route.mode]}>
        <ListRow icon="alt-route" title="How it starts" subtitle={modeLabel} onPress={() => setOpen('mode')} />
        {route.mode !== 'free' ? (
          <ListRow icon="trip-origin" title="Start point" subtitle={route.start?.label ?? 'Choose where you start, such as your office'} onPress={() => pickPoint('start')} />
        ) : null}
        {route.mode === 'start-end' ? (
          <ListRow icon="flag" title="End point" subtitle={route.end?.label ?? 'Choose where you stop, such as home'} onPress={() => pickPoint('end')} />
        ) : null}
        {route.mode !== 'free' ? <ListRow icon="adjust" title="Circle size" subtitle={`${route.radius} m around the points`} onPress={() => setOpen('radius')} /> : null}
        {route.mode !== 'start-end' ? (
          <ListRow icon="hourglass-empty" title="Stop after standing still" subtitle={route.stillStopMin === null ? 'Never, you stop it yourself' : `${route.stillStopMin} min`} onPress={() => setOpen('still')} />
        ) : null}
      </SettingsGroup>

      <SettingsGroup title="Activity">
        <ListRow icon={SPORT_INFO[route.sport].icon} title="Recorded as" subtitle={SPORT_INFO[route.sport].label} onPress={() => setOpen('sport')} />
      </SettingsGroup>

      <SettingsGroup title="When" note="GPS watches only between From and To. A trip that starts before From isn't recorded, so set From a little before you usually leave.">
        <ListRow icon="event-repeat" title="Repeat" subtitle={repeatLabel(route)} onPress={() => setOpen('repeat')} />
        <ListRow icon="schedule" title="From" subtitle={clockLabel(route.from)} onPress={() => choose('from')} />
        <ListRow icon="schedule" title="To" subtitle={route.from === route.to ? `${clockLabel(route.to)}, same as From: all day` : overnight ? `${clockLabel(route.to)} the next day` : clockLabel(route.to)} onPress={() => choose('to')} />
      </SettingsGroup>
      <T v="bodySm" tone="muted">
        {route.from === route.to
          ? 'From and To are the same, so it watches all day.'
          : `Watches ${repeatLabel(route).toLowerCase()} from ${clockLabel(route.from)} to ${clockLabel(route.to)}${overnight ? ' the next day' : ''}.`}
      </T>

      <ToggleRow icon="motion-photos-auto" title="Use this route" subtitle={route.on ? 'On' : 'Off: kept but not watched'} value={route.on} onChange={(v) => void update({ on: v })} />

      <Sheet open={open === 'mode'} onClose={() => setOpen(null)} title="How it starts">
        {MODE_OPTIONS.map((m) => (
          <Choice key={m.key} label={m.label} detail={MODE_NOTE[m.key]} on={route.mode === m.key} onPress={() => void update({ mode: m.key })} />
        ))}
      </Sheet>

      <Sheet open={open === 'radius'} onClose={() => setOpen(null)} title="Circle size">
        {AUTO_RADII.map((r) => (
          <Choice key={r} label={`${r} m`} on={route.radius === r} onPress={() => void update({ radius: r })} />
        ))}
        <T v="bodySm" tone="muted">
          Phone GPS is often 20 to 40 m off, so the app allows a little extra around the circle.
        </T>
      </Sheet>

      <Sheet open={open === 'still'} onClose={() => setOpen(null)} title="Stop after standing still">
        {[null, 3, 5, 10].map((v) => (
          <Choice key={String(v)} label={v === null ? 'Never' : `${v} min`} detail={v === null ? 'You stop it yourself' : undefined} on={route.stillStopMin === v} onPress={() => void update({ stillStopMin: v })} />
        ))}
      </Sheet>

      <Sheet open={open === 'sport'} onClose={() => setOpen(null)} title="Recorded as">
        {SPORTS.map((sp) => (
          <Choice key={sp} label={SPORT_INFO[sp].label} icon={SPORT_INFO[sp].icon} on={route.sport === sp} onPress={() => void update({ sport: sp })} />
        ))}
      </Sheet>

      <Sheet open={open === 'repeat'} onClose={() => setOpen(null)} title="Repeat">
        {REPEAT_OPTIONS.map((o) => (
          <Choice
            key={o.key}
            label={o.label}
            on={route.repeat === o.key}
            onPress={() => void update(o.key === 'once' && !route.date ? { repeat: o.key, date: today } : { repeat: o.key })}
          />
        ))}
        {route.repeat === 'days' ? (
          <SheetRow title="Days">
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
                  style={{ width: 38, height: 38, borderRadius: radii.full, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.primary : c.surfaceContainer }}
                >
                  <T v="labelLg" style={{ color: on ? c.onPrimary : c.onSurface }}>
                    {l}
                  </T>
                </Pressable>
              );
            })}
          </SheetRow>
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
      </Sheet>

      <Sheet open={open === 'from' || open === 'to'} onClose={() => setOpen(null)} title={open === 'to' ? 'To' : 'From'}>
        <TimePick label={open === 'to' ? 'To' : 'From'} value={open === 'to' ? route.to : route.from} onChange={(m) => void update(open === 'to' ? { to: m } : { from: m })} />
      </Sheet>
    </Screen>
  );
}

/** One option in a sheet, with a round mark for the chosen one. */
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
