import {
  CHALLENGES,
  challengeProgress,
  dailyTotals,
  dayKey,
  FOOT_SPORTS,
  forSports,
  goalDays,
  goalProgress,
  lastDays,
  pruneReminderDates,
  reminderOn,
  streaks,
  toggleReminderDay,
  weekdayOf,
  type ActivityFact,
  type ChallengeDef,
  type DailyGoal,
  type GoalKind,
} from '@tracking/core';
import type { Activity } from '@tracking/db';
import { radii, spacing } from '@tracking/ui-tokens';
import { router } from 'expo-router';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Alert, AppState, Linking, Pressable, StyleSheet, View } from 'react-native';
import { ActionMenu } from '../components/ActionMenu';
import { ProgressBar, Ring } from '../components/Charts';
import { Screen } from '../components/Screen';
import { CalendarKey, MonthCalendar } from '../components/MonthCalendar';
import { Sheet, SheetRow } from '../components/Sheet';
import { Button, Card, Chip, Icon, IconButton, ListRow, Notice, SectionTitle, Segmented, T, ToggleRow } from '../components/ui';
import { useFormat } from '../lib/format';
import { ensureNotificationPermission } from '../lib/recordingNotification';
import { addReminderToCalendar, applyDailyReminder, calendarSupported, daysLabel, goalLabel, openExactAlarmSettings, reminderHealth, remindersSupported, testDailyReminder, type ReminderHealth } from '../lib/reminders';
import { session } from '../lib/session';
import { useApp } from '../state/app';
import { useSession } from '../state/useSession';

const TIME_PRESETS = [10, 20, 30, 45, 60].map((m) => m * 60_000);
const DISTANCE_PRESETS = [1000, 2000, 3000, 5000, 10_000];
const COUNT_PRESETS = [1, 2];
const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DEFAULT_GOAL: DailyGoal = { kind: 'time', value: 30 * 60_000, sports: FOOT_SPORTS };

export default function GoalsScreen() {
  return <GoalsView />;
}

/** The page itself; the Progress tab shows it with a switch on top and no back button. */
export function GoalsView({ top, back = true }: { top?: ReactNode; back?: boolean }) {
  const { repos, settings, setSetting, colors: c, dataVersion } = useApp();
  const live = useSession();
  const f = useFormat();
  const [acts, setActs] = useState<ActivityFact[]>([]);
  const offset = -new Date().getTimezoneOffset();
  const today = dayKey(Date.now(), offset);
  const goal = settings.dailyGoal;

  useEffect(() => {
    repos.activities.list({ limit: 10_000 }).then((list: Activity[]) => setActs(list.filter((a) => a.status === 'finished')));
  }, [repos, dataVersion]);

  const g = goal ?? DEFAULT_GOAL;
  const totals = useMemo(() => dailyTotals(forSports(acts, g.sports), offset), [acts, g, offset]);
  const met = useMemo(() => goalDays(acts, g, offset), [acts, g, offset]);
  const streak = streaks(met, today);
  const todayTotal = totals.get(today);
  const progress = goalProgress(todayTotal, g);
  const week = lastDays(today, 7);

  const amount = (kind: GoalKind, v: number) => (kind === 'time' ? f.duration(v) : kind === 'distance' ? f.distance(v) : `${v} ${v === 1 ? 'activity' : 'activities'}`);
  const done = g.kind === 'time' ? todayTotal?.time ?? 0 : g.kind === 'distance' ? todayTotal?.distance ?? 0 : todayTotal?.count ?? 0;
  const left = Math.max(0, g.value - done);

  const setGoal = async (next: DailyGoal) => {
    await setSetting('dailyGoal', next);
    if (settings.dailyReminder.on) await applyDailyReminder({ ...settings, dailyGoal: next }, f.distance);
  };
  const setKind = (kind: GoalKind) => setGoal({ ...g, kind, value: kind === 'time' ? 30 * 60_000 : kind === 'distance' ? 3000 : 1 });

  const reminder = settings.dailyReminder;
  const setReminder = async (patch: Partial<typeof reminder>) => {
    const next = { ...reminder, ...patch };
    if (next.on && !goal) await setSetting('dailyGoal', g);
    await setSetting('dailyReminder', next);
    const ok = await applyDailyReminder({ ...settings, dailyGoal: goal ?? g, dailyReminder: next }, f.distance);
    if (!ok && next.on) Alert.alert('Reminder not set', 'Daily reminders need the newest version of the app on Android.');
  };
  const clock = new Date(2000, 0, 1, reminder.hour, reminder.minute).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [calMonth, setCalMonth] = useState(today);

  // A tap on a calendar day flips its reminder: skips a usual day, or adds a single extra one.
  const toggleDay = async (d: string) => {
    if (!reminder.on) {
      setSettingsOpen(true);
      return;
    }
    const flipped = toggleReminderDay(d, reminder);
    await setReminder(pruneReminderDates({ ...reminder, ...flipped }, today));
  };
  const addToCalendar = () => {
    if (!addReminderToCalendar(settings, f.distance)) Alert.alert('No calendar app found', 'Install or turn on a calendar app on this phone, then try again.');
  };
  const [challengesOpen, setChallengesOpen] = useState(false);

  // What the phone reports about the reminder; read again when you come back to the app,
  // such as after allowing notifications in Android settings.
  const [health, setHealth] = useState<ReminderHealth | null>(() => reminderHealth());
  useEffect(() => {
    setHealth(reminderHealth());
    const sub = AppState.addEventListener('change', (st2) => st2 === 'active' && setHealth(reminderHealth()));
    return () => sub.remove();
  }, [reminder, goal]);
  const todayOn = reminderOn(today, reminder);
  const nextLabel = health?.nextAt
    ? new Date(health.nextAt).toLocaleString([], { weekday: 'long', hour: 'numeric', minute: '2-digit' })
    : null;
  const reminderLine = !reminder.on
    ? null
    : !todayOn
      ? `No reminder today${reminder.skipDates?.includes(today) ? ', you skipped it on the calendar' : `, because ${DAY_NAMES[new Date().getDay()]} is turned off`}.${nextLabel ? ` Next one: ${nextLabel}.` : ''}`
      : nextLabel
        ? `Next reminder: ${nextLabel}.`
        : null;

  const allowNotifications = async () => {
    await ensureNotificationPermission();
    const h = reminderHealth();
    setHealth(h);
    if (h && !h.notifications) void Linking.openSettings();
  };
  const sendTest = async () => {
    const ok = await testDailyReminder(settings, f.distance);
    setHealth(reminderHealth());
    if (!ok) Alert.alert('Test not available', 'Install the newest version of the app to send a test reminder.');
  };
  const challengeValue = (def: ChallengeDef, v: number) =>
    def.kind === 'streak' ? `${v} of ${def.target} days` : def.kind === 'distance' ? `${f.distance(v)} of ${f.distance(def.target)}` : def.kind === 'time' ? `${f.duration(v)} of ${f.duration(def.target)}` : def.kind === 'climb' ? `${f.elevation(v)} of ${f.elevation(def.target)}` : `${v} of ${def.target}`;

  const startWalk = async () => {
    if (live.activityId) {
      router.push('/navigate');
      return;
    }
    try {
      const sport = g.sports.length ? (g.sports.includes(settings.defaultSport) ? settings.defaultSport : g.sports[0]!) : settings.recordSport ?? settings.defaultSport;
      await session.start(sport, null);
      router.push('/navigate');
    } catch (e) {
      Alert.alert('Recording could not start', (e as Error).message);
    }
  };

  const joined = settings.challenges;
  const join = (def: ChallengeDef) => setSetting('challenges', [...joined.filter((j) => j.id !== def.id), { id: def.id, joined: today }]);
  const leave = (def: ChallengeDef) =>
    Alert.alert(`Leave "${def.title}"?`, 'Your progress in it is cleared. Your activities stay.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Leave', style: 'destructive', onPress: () => void setSetting('challenges', joined.filter((j) => j.id !== def.id)) },
    ]);

  return (
    <Screen
      title="Daily plan and streaks"
      subtitle="From activities saved on this phone"
      back={back}
      right={
        <ActionMenu
          title="Daily plan"
          label="Daily plan options"
          actions={[
            { key: 'plan', label: 'Change plan and reminder', icon: 'tune', onPress: () => setSettingsOpen(true) },
            { key: 'challenges', label: 'Join or leave challenges', icon: 'flag', onPress: () => setChallengesOpen(true) },
            reminder.on && calendarSupported()
              ? { key: 'calendar', label: "Add to my phone's calendar", icon: 'event', hint: 'A repeating event at your reminder time', onPress: () => addToCalendar() }
              : null,
          ]}
        />
      }
    >
      {top}
      <Card style={{ gap: spacing.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg }}>
          <Ring fraction={progress} color={progress >= 1 ? c.primary : c.tertiary}>
            <T v="headlineSm">{`${Math.min(999, Math.round(progress * 100))}%`}</T>
            <T v="labelSm" tone="muted">
              today
            </T>
          </Ring>
          <View style={{ flex: 1, gap: spacing.xs }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Icon name="local-fire-department" size={28} color={streak.current ? '#E8590C' : c.outline} />
              <T v="headlineLg">{String(streak.current)}</T>
            </View>
            <T v="bodyMd">{streak.current === 1 ? 'day in a row' : 'days in a row'}</T>
            <T v="bodySm" tone="muted">{`Best ${streak.best} ${streak.best === 1 ? 'day' : 'days'}`}</T>
          </View>
        </View>
        <T v="bodyMd">
          {progress >= 1
            ? `Today's plan is done: ${amount(g.kind, done)}. Nice work.`
            : streak.current && !streak.todayDone
              ? `${amount(g.kind, left)} more today keeps your ${streak.current}-day streak going.`
              : `${amount(g.kind, left)} to go today.`}
        </T>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {week.map((d) => {
            const ok = met.has(d);
            const isToday = d === today;
            return (
              <View key={d} style={{ alignItems: 'center', gap: 4 }}>
                <T v="labelSm" tone="muted">
                  {DAY_LETTERS[weekdayOf(d)]}
                </T>
                <View style={[st.dot, { backgroundColor: ok ? c.primary : c.surfaceContainerHighest, borderColor: isToday ? c.onSurface : 'transparent' }]}>
                  {ok ? <Icon name="check" size={16} color={c.onPrimary} /> : null}
                </View>
              </View>
            );
          })}
        </View>
        {progress < 1 ? <Button label={live.activityId ? 'Go to the recording' : 'Start now'} icon="directions-walk" onPress={startWalk} /> : null}
      </Card>

      <Pressable onPress={() => setSettingsOpen(true)} accessibilityRole="button" accessibilityLabel="Change plan and reminder">
        <Card style={{ gap: spacing.sm }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <Icon name="flag" size={20} color={c.primary} />
            <T v="titleMd" style={{ flex: 1 }}>
              {goal ? `Every day: ${goalLabel(goal, f.distance)}` : `No plan yet, counting ${goalLabel(g, f.distance)}`}
            </T>
            <Icon name="tune" size={22} color={c.onSurfaceVariant} />
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <Icon name={reminder.on ? 'alarm-on' : 'alarm-off'} size={20} color={reminder.on ? c.primary : c.outline} />
            <T v="bodyMd" style={{ flex: 1 }}>
              {reminder.on ? `Reminder at ${clock}, ${daysLabel(reminder.days)}` : 'Reminder off'}
            </T>
          </View>
          {reminder.on && reminderLine ? (
            <T v="bodySm" tone="muted">
              {reminderLine}
            </T>
          ) : null}
        </Card>
      </Pressable>
      {reminder.on && health && !health.notifications ? (
        <Card style={{ gap: spacing.sm }}>
          <Notice tone="warning">Notifications are off for this app, so the reminder can't show.</Notice>
          <Button label="Allow notifications" icon="notifications" kind="tonal" onPress={() => void allowNotifications()} />
        </Card>
      ) : reminder.on && health && !health.exact ? (
        <Card style={{ gap: spacing.sm }}>
          <Notice tone="warning">Android can hold the reminder back by up to 10 minutes. Allow alarms and reminders to get it on the minute.</Notice>
          <Button label="Allow alarms and reminders" icon="alarm" kind="tonal" onPress={() => openExactAlarmSettings()} />
        </Card>
      ) : null}

      <SectionTitle>Calendar</SectionTitle>
      <Card style={{ gap: spacing.sm }}>
        <MonthCalendar
          month={calMonth}
          onMonth={setCalMonth}
          look={(d) => {
            const remind = reminder.on && d >= today && reminderOn(d, reminder);
            const did = met.has(d);
            return {
              fill: did ? c.primary : remind ? c.secondaryContainer : undefined,
              text: did ? c.onPrimary : remind ? c.onSecondaryContainer : undefined,
              ring: d === today ? c.onSurface : undefined,
              dot: !did && (totals.get(d)?.count ?? 0) > 0 ? c.tertiary : undefined,
              label: [did ? 'plan done' : '', remind ? `reminder at ${clock}` : ''].filter(Boolean).join(', '),
            };
          }}
          onPress={(d) => void toggleDay(d)}
          min={today}
        />
        <CalendarKey
          items={[
            { color: c.primary, label: 'Plan done' },
            { color: c.secondaryContainer, label: 'Reminder' },
            { color: c.tertiary, label: 'Some activity' },
          ]}
        />
        <T v="bodySm" tone="muted">
          {reminder.on ? 'Tap a day from today on to add or skip its reminder.' : 'Turn on the daily reminder, then tap days here to add or skip them.'}
        </T>
      </Card>

      <SectionTitle>Challenges</SectionTitle>
      {CHALLENGES.filter((def) => joined.some((j) => j.id === def.id)).map((def) => {
        const j = joined.find((x) => x.id === def.id)!;
        const p = challengeProgress(def, j.joined, acts, offset, today);
        return (
          <Card key={def.id} style={{ gap: spacing.sm }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <Icon name={p.done ? 'emoji-events' : 'flag'} size={22} color={p.done ? '#C99700' : c.primary} />
              <T v="titleMd" style={{ flex: 1 }}>
                {def.title}
              </T>
            </View>
            <ProgressBar fraction={p.fraction} color={p.done ? c.primary : p.missed ? c.outline : c.tertiary} />
            <T v="bodySm">{p.done ? `Done: ${challengeValue(def, p.value)}.` : p.missed ? `Ended at ${challengeValue(def, p.value)}. Join again to try once more.` : `${challengeValue(def, p.value)} • ${p.daysLeft} ${p.daysLeft === 1 ? 'day' : 'days'} left`}</T>
          </Card>
        );
      })}
      <ListRow
        icon="flag"
        title={joined.length ? 'Join or leave challenges' : 'Join a challenge'}
        subtitle={`${CHALLENGES.length} challenges, such as walking every day for a week`}
        onPress={() => setChallengesOpen(true)}
      />

      <Sheet open={challengesOpen} onClose={() => setChallengesOpen(false)} title="Challenges">
        {CHALLENGES.map((def) => {
          const j = joined.find((x) => x.id === def.id);
          return (
            <View key={def.id} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <View style={{ flex: 1 }}>
                <T v="titleMd">{def.title}</T>
                <T v="bodySm" tone="muted">
                  {def.description}
                </T>
              </View>
              {j ? <Chip label="Leave" onPress={() => leave(def)} /> : <Chip label="Join" icon="add" selected onPress={() => void join(def)} />}
            </View>
          );
        })}
      </Sheet>

      <Sheet open={settingsOpen} onClose={() => setSettingsOpen(false)} title="Plan and reminder">
        <SheetRow title="Daily plan">
          <View style={{ width: '100%' }}>
            <Segmented<GoalKind>
              options={[
                { key: 'time', label: 'Time' },
                { key: 'distance', label: 'Distance' },
                { key: 'activities', label: 'Activities' },
              ]}
              value={g.kind}
              onChange={(k) => void setKind(k)}
            />
          </View>
          {(g.kind === 'time' ? TIME_PRESETS : g.kind === 'distance' ? DISTANCE_PRESETS : COUNT_PRESETS).map((v) => (
            <Chip key={v} label={amount(g.kind, v)} selected={!!goal && g.value === v} onPress={() => void setGoal({ ...g, value: v })} />
          ))}
        </SheetRow>
        <SheetRow title="What counts">
          <Chip label="On foot" icon="directions-walk" selected={g.sports.length > 0} onPress={() => void setGoal({ ...g, sports: FOOT_SPORTS })} />
          <Chip label="Any activity" icon="all-inclusive" selected={g.sports.length === 0} onPress={() => void setGoal({ ...g, sports: [] })} />
        </SheetRow>
        <ToggleRow icon="alarm" title="Daily reminder" subtitle={reminder.on ? `${clock}, ${daysLabel(reminder.days)}` : 'Off'} value={reminder.on} onChange={(v) => void setReminder({ on: v })} />
        {reminder.on ? (
          <>
            <SheetRow title="Time">
              <IconButton icon="remove" label="An hour earlier" onPress={() => void setReminder({ hour: (reminder.hour + 23) % 24 })} />
              <T v="headlineSm" style={{ minWidth: 96, textAlign: 'center' }}>
                {clock}
              </T>
              <IconButton icon="add" label="An hour later" onPress={() => void setReminder({ hour: (reminder.hour + 1) % 24 })} />
              {[0, 15, 30, 45].map((m) => (
                <Chip key={m} label={`:${String(m).padStart(2, '0')}`} selected={reminder.minute === m} onPress={() => void setReminder({ minute: m })} />
              ))}
            </SheetRow>
            <SheetRow title="Days">
              {DAY_LETTERS.map((l, i) => {
                const day = i + 1;
                const on = reminder.days.length === 0 || reminder.days.includes(day);
                return (
                  <Pressable
                    key={i}
                    onPress={() => {
                      const all = reminder.days.length ? reminder.days : [1, 2, 3, 4, 5, 6, 7];
                      const next = on ? all.filter((d) => d !== day) : [...all, day].sort();
                      if (next.length) void setReminder({ days: next.length === 7 ? [] : next });
                    }}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={DAY_NAMES[i]}
                    style={[st.day, { backgroundColor: on ? c.primary : c.surfaceContainer }]}
                  >
                    <T v="labelLg" style={{ color: on ? c.onPrimary : c.onSurfaceVariant }}>
                      {l}
                    </T>
                  </Pressable>
                );
              })}
            </SheetRow>
            {reminderLine ? <T v="bodySm">{reminderLine}</T> : null}
            {remindersSupported() ? (
              <>
                <Button label="Send a test reminder now" icon="notifications-active" kind="outline" onPress={() => void sendTest()} />
                <T v="bodySm" tone="muted">
                  If the test shows but the daily one doesn't come, some phones stop apps in the background to save battery. Set battery use for Tracking App to Unrestricted.
                </T>
                <Button label="App battery and permission settings" icon="battery-saver" kind="outline" onPress={() => void Linking.openSettings()} />
              </>
            ) : (
              <Notice icon="info">Daily reminders need the newest version of the app on Android.</Notice>
            )}
          </>
        ) : null}
      </Sheet>
    </Screen>
  );
}

const st = StyleSheet.create({
  dot: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', borderWidth: 2 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  day: { width: 38, height: 38, borderRadius: radii.lg, alignItems: 'center', justifyContent: 'center' },
});
