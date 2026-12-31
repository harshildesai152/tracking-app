import {
  clampStepGoal,
  countsSteps,
  dailySteps,
  dayKey,
  FOOT_SPORTS,
  lastDays,
  mergeDaySteps,
  pruneReminderDates,
  reminderOn,
  STEP_GOAL_PRESETS,
  stepGoalDays,
  stepGoalFrom,
  streaks,
  toggleReminderDay,
  weekdayOf,
  type ActivityFact,
  type Sport,
} from '@tracking/core';
import type { Activity } from '@tracking/db';
import { radii, spacing } from '@tracking/ui-tokens';
import { router } from 'expo-router';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Alert, AppState, Linking, Pressable, StyleSheet, View } from 'react-native';
import { ActionMenu } from '../components/ActionMenu';
import { Screen } from '../components/Screen';
import { CalendarKey, MonthCalendar } from '../components/MonthCalendar';
import { Sheet, SheetRow } from '../components/Sheet';
import { InfoTip } from '../components/InfoTip';
import { Button, Card, Chip, HeroBar, HeroCard, Icon, IconButton, Notice, Pill, SectionTitle, T, Tile, ToggleRow } from '../components/ui';
import { animateNext } from '../components/motion';
import { useFormat } from '../lib/format';
import { ensureNotificationPermission } from '../lib/recordingNotification';
import { addReminderToCalendar, applyDailyReminder, calendarSupported, daysLabel, goalLabel, openExactAlarmSettings, reminderHealth, remindersSupported, type ReminderHealth } from '../lib/reminders';
import { session } from '../lib/session';
import { ensureStepPermission, phoneSteps, stepStatus, syncPhoneSteps, type StepStatus } from '../lib/steps';
import { useApp } from '../state/app';
import { useSession } from '../state/useSession';

const DAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
/** Steps as a short label under the week's dots, such as 8.2k. */
const short = (n: number) => (n >= 1000 ? `${String(Math.floor(n / 100) / 10)}k` : String(Math.round(n)));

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

  // All-day steps from the phone's step counter, read when the page opens, when the app comes back and each minute.
  const allDayWanted = settings.allDaySteps && phoneSteps.supported();
  const [stepState, setStepState] = useState<StepStatus>(() => stepStatus());
  const [phone, setPhone] = useState<Record<string, number>>(() => (allDayWanted ? phoneSteps.days() : {}));
  const [since, setSince] = useState<number | null>(() => phoneSteps.since());
  useEffect(() => {
    if (!allDayWanted) {
      setPhone({});
      return;
    }
    const read = async () => {
      setStepState(stepStatus());
      if (!phoneSteps.isOn()) return;
      setPhone(await phoneSteps.sample());
      setSince(phoneSteps.since());
    };
    void read();
    const sub = AppState.addEventListener('change', (st2) => st2 === 'active' && void read());
    const t = setInterval(() => AppState.currentState === 'active' && void read(), 60_000);
    return () => {
      sub.remove();
      clearInterval(t);
    };
  }, [allDayWanted, dataVersion]);
  const allowAllDay = async () => {
    const st2 = await ensureStepPermission();
    setStepState(st2);
    if (st2 === 'ok') {
      syncPhoneSteps(true);
      setPhone(await phoneSteps.sample());
      setSince(phoneSteps.since());
    } else if (st2 === 'denied') void Linking.openSettings();
  };
  const allDayCounting = allDayWanted && stepState === 'ok';

  // The plan is a daily step target. Steps come from the phone's step counter all day, and from
  // walks, hikes, treks and runs recorded in the app; a day takes the larger of the two, never both.
  const target = stepGoalFrom(goal);
  const g = { kind: 'steps' as const, value: target, sports: FOOT_SPORTS };
  const recorded = useMemo(() => dailySteps(acts, offset), [acts, offset]);
  const steps = useMemo(() => mergeDaySteps(recorded, phone), [recorded, phone]);
  // Steps of a walk being recorded right now count towards today as they come in.
  const liveSteps = live.activityId && live.recording && countsSteps(live.recording.sport) && live.recording.startedAt != null && dayKey(live.recording.startedAt, offset) === today ? live.steps ?? 0 : 0;
  const recordedToday = (recorded.get(today)?.steps ?? 0) + liveSteps;
  const phoneToday = Math.round(phone[today] ?? 0);
  const todaySteps = Math.max(recordedToday, phoneToday);
  const todayEstimated = recordedToday > phoneToday && (recorded.get(today)?.estimated ?? false);
  const sinceToday = allDayCounting && since != null && dayKey(since, offset) === today;
  const met = useMemo(() => {
    const out = stepGoalDays(steps, target);
    if (todaySteps >= target) out.add(today);
    return out;
  }, [steps, target, todaySteps, today]);
  // Today stays open until midnight: the streak only breaks once a day ends under the goal.
  const streak = streaks(met, today);
  const progress = target > 0 ? todaySteps / target : 0;
  const week = lastDays(today, 7);
  const n = (v: number) => v.toLocaleString();
  const left = Math.max(0, target - todaySteps);

  const setTarget = async (value: number) => {
    const next = { kind: 'steps' as const, value: clampStepGoal(value), sports: FOOT_SPORTS };
    await setSetting('dailyGoal', next);
    if (settings.dailyReminder.on) await applyDailyReminder({ ...settings, dailyGoal: next }, f.distance);
  };

  const reminder = settings.dailyReminder;
  const setReminder = async (patch: Partial<typeof reminder>) => {
    const next = { ...reminder, ...patch };
    if (next.on && goal?.kind !== 'steps') await setSetting('dailyGoal', g);
    await setSetting('dailyReminder', next);
    const ok = await applyDailyReminder({ ...settings, dailyGoal: g, dailyReminder: next }, f.distance);
    if (!ok && next.on) Alert.alert('Reminder not set', 'Daily reminders need the newest version of the app on Android.');
  };
  const clock = new Date(2000, 0, 1, reminder.hour, reminder.minute).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const [settingsOpen, setSettingsOpen] = useState(false);
  // Build 104: the month calendar opens on request, so the page is short.
  const [calOpen, setCalOpen] = useState(false);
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

  const startWalk = async () => {
    if (live.activityId) {
      router.push('/navigate');
      return;
    }
    try {
      const sport: Sport = FOOT_SPORTS.includes(settings.defaultSport) ? settings.defaultSport : 'walking';
      await session.start(sport, null);
      router.push('/navigate');
    } catch (e) {
      Alert.alert('Recording could not start', (e as Error).message);
    }
  };


  return (
    <Screen
      title={back ? 'Daily plan and streaks' : 'Progress'}
      subtitle={allDayCounting ? 'Steps from your phone all day' : 'Steps from walks, hikes and runs you record'}
      back={back}
      right={
        <ActionMenu
          title="Daily plan"
          label="Daily plan options"
          actions={[
            { key: 'plan', label: 'Change step goal and reminder', icon: 'tune', onPress: () => setSettingsOpen(true) },
            reminder.on && calendarSupported()
              ? { key: 'calendar', label: "Add to my phone's calendar", icon: 'event', hint: 'A repeating event at your reminder time', onPress: () => addToCalendar() }
              : null,
          ]}
        />
      }
    >
      {top}
      {/* Design D: the day's steps big on the top card, the streak on two bold tiles. */}
      <HeroCard
        label="Steps today"
        value={n(todaySteps)}
        small={` / ${short(target)}`}
        right={<Pill label={`${Math.min(100, Math.round(progress * 100))}% of goal`} tone={progress >= 1 ? 'primary' : 'muted'} />}
        note={progress >= 1 ? 'Goal reached today' : `${n(left)} steps to go`}
      >
        <HeroBar fraction={progress} />
      </HeroCard>
      <View style={{ flexDirection: 'row', gap: spacing.md }}>
        <Tile label="Streak" value={`${streak.current} ${streak.current === 1 ? 'day' : 'days'}`} sub={streak.todayDone ? 'Today counts' : 'Keep it going'} color="lime" />
        <Tile label="Best streak" value={`${streak.best} ${streak.best === 1 ? 'day' : 'days'}`} sub="Your record" color="lavender" />
      </View>
      <Card style={{ gap: spacing.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <T v="bodyMd" style={{ flex: 1 }}>
            {progress >= 1
              ? `Goal reached: ${n(todaySteps)} steps today. Today counts for your streak.`
              : streak.current && !streak.todayDone
                ? `${n(left)} more steps today keeps your ${streak.current}-day streak going.`
                : `${n(todaySteps)} of ${n(target)} steps today, ${n(left)} to go.`}
          </T>
          <InfoTip title="How streaks work">
            {`Today counts once you reach ${n(target)} steps. A day that ends under the goal breaks the streak.${todayEstimated ? ' Walks saved without a step count use an estimate from their distance.' : ''}${sinceToday && since != null ? ` All-day counting started at ${new Date(since).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} today, so earlier steps aren't in it.` : ''}`}
          </InfoTip>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {week.map((d) => {
            const ok = met.has(d);
            const isToday = d === today;
            const daySteps = isToday ? todaySteps : steps.get(d)?.steps ?? 0;
            return (
              <View key={d} style={{ alignItems: 'center', gap: 4 }} accessible accessibilityLabel={`${DAY_NAMES[weekdayOf(d)]}: ${n(daySteps)} steps, ${ok ? 'goal reached' : isToday ? 'still open' : 'goal missed'}`}>
                <T v="labelSm" tone="muted">
                  {DAY_LETTERS[weekdayOf(d)]}
                </T>
                <View style={[st.dot, { backgroundColor: ok ? c.primary : c.surfaceContainerHighest, borderColor: isToday ? c.onSurface : 'transparent' }]}>
                  {ok ? <Icon name="check" size={16} color={c.onPrimary} /> : !isToday ? <Icon name="close" size={14} color={c.outline} /> : null}
                </View>
                <T v="labelSm" tone="muted">
                  {daySteps ? short(daySteps) : '0'}
                </T>
              </View>
            );
          })}
        </View>
        {progress < 1 ? <Button label={live.activityId ? 'Go to the recording' : 'Start a walk'} icon="directions-walk" onPress={startWalk} /> : null}
      </Card>

      {allDayWanted && stepState === 'denied' ? (
        <Card style={{ gap: spacing.sm }}>
          <Notice icon="directions-walk">Allow physical activity access, so all the steps you take during the day count, not only walks you record.</Notice>
          <Button label="Count all my steps" icon="directions-walk" kind="tonal" onPress={() => void allowAllDay()} />
        </Card>
      ) : null}

      <Pressable onPress={() => setSettingsOpen(true)} accessibilityRole="button" accessibilityLabel="Change step goal and reminder">
        <Card style={{ gap: spacing.sm }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <Icon name="flag" size={20} color={c.primary} />
            <T v="titleMd" style={{ flex: 1 }}>
              {goal ? `Every day: ${goalLabel(g)}` : `No goal set yet, counting ${goalLabel(g)}`}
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

      {!calOpen ? (
        <Button label="Show the month calendar" icon="calendar-month" kind="tonal" onPress={() => (animateNext(), setCalOpen(true))} />
      ) : (
      <>
      <SectionTitle
        right={
          <InfoTip title="Calendar">
            {`Green days reached the goal, and a dot means some steps. ${reminder.on ? 'Tap a day from today on to add or skip its reminder.' : 'Turn on the daily reminder, then tap days here to add or skip them.'}`}
          </InfoTip>
        }
      >
        Calendar
      </SectionTitle>
      <Card style={{ gap: spacing.sm }}>
        <MonthCalendar
          month={calMonth}
          onMonth={setCalMonth}
          look={(d) => {
            const remind = reminder.on && d >= today && reminderOn(d, reminder);
            const did = met.has(d);
            const daySteps = d === today ? todaySteps : steps.get(d)?.steps ?? 0;
            return {
              fill: did ? c.primary : remind ? c.secondaryContainer : undefined,
              text: did ? c.onPrimary : remind ? c.onSecondaryContainer : undefined,
              ring: d === today ? c.onSurface : undefined,
              dot: !did && daySteps > 0 ? c.tertiary : undefined,
              label: [daySteps ? `${n(daySteps)} steps` : '', did ? 'goal reached' : '', remind ? `reminder at ${clock}` : ''].filter(Boolean).join(', '),
            };
          }}
          onPress={(d) => void toggleDay(d)}
          min={today}
        />
        <CalendarKey
          items={[
            { color: c.primary, label: 'Goal reached' },
            { color: c.secondaryContainer, label: 'Reminder' },
            { color: c.tertiary, label: 'Some steps' },
          ]}
        />
      </Card>
      </>
      )}

      <Sheet open={settingsOpen} onClose={() => setSettingsOpen(false)} title="Step goal and reminder">
        <SheetRow title="Daily step goal">
          <IconButton icon="remove" label="500 steps fewer" onPress={() => void setTarget(target - 500)} />
          <T v="headlineSm" style={{ minWidth: 96, textAlign: 'center' }}>
            {n(target)}
          </T>
          <IconButton icon="add" label="500 steps more" onPress={() => void setTarget(target + 500)} />
          {STEP_GOAL_PRESETS.map((v) => (
            <Chip key={v} label={n(v)} selected={goal?.kind === 'steps' && target === v} onPress={() => void setTarget(v)} />
          ))}
        </SheetRow>
        {phoneSteps.supported() ? (
          <ToggleRow
            icon="directions-walk"
            title="Count all-day steps"
            subtitle={stepState === 'missing' ? 'This phone has no step sensor' : "From the phone's step counter, not only walks you record"}
            value={settings.allDaySteps}
            onChange={(v) => {
              void setSetting('allDaySteps', v);
              if (v && stepState === 'denied') void allowAllDay();
            }}
          />
        ) : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <T v="bodySm" tone="muted" style={{ flex: 1 }}>
            {allDayCounting ? 'All steps your phone counts' : 'Steps from walks you record'}
          </T>
          <InfoTip title="How steps are counted">
            {allDayCounting
              ? 'Every step your phone counts during the day goes towards the goal. Recorded walks are already in that count, so they are not added twice. A day counts for your streak once it reaches the goal.'
              : 'Steps come from the walks, hikes, treks and runs you record in the app. A day counts for your streak once it reaches the goal.'}
          </InfoTip>
        </View>
        {!settings.countSteps ? (
          <>
            <Notice icon="directions-walk">Step counting is off, so walks use an estimate from their distance.</Notice>
            <Button label="Turn on step counting" icon="directions-walk" kind="outline" onPress={() => { setSettingsOpen(false); router.push('/settings/body'); }} />
          </>
        ) : null}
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
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                <T v="bodySm" tone="muted" style={{ flex: 1 }}>
                  Reminder not coming?
                </T>
                <InfoTip title="If the reminder doesn't come">
                  <T v="bodyMd">Some phones stop apps in the background to save battery. Set battery use for Tracking App to Unrestricted.</T>
                  <Button label="App battery and permission settings" icon="battery-saver" kind="outline" onPress={() => void Linking.openSettings()} />
                </InfoTip>
              </View>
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
