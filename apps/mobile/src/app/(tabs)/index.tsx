import {
  type ActivityFact,
  caloriesBurned,
  countsSteps,
  dailySteps,
  dayKey,
  isMotorised,
  mergeDaySteps,
  stepGoalFrom,
} from '@tracking/core';
import type { Activity } from '@tracking/db';
import { radii, spacing } from '@tracking/ui-tokens';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { ArcGauge, DotBars, DotMatrix, MiniRing, MonthHeat } from '../../components/DashCharts';
import { InfoTip } from '../../components/InfoTip';
import { Screen } from '../../components/Screen';
import { Button, Card, Icon, IconButton, T } from '../../components/ui';
import { useFormat } from '../../lib/format';
import { session } from '../../lib/session';
import { SPORT_INFO } from '../../lib/sports';
import { phoneSteps } from '../../lib/steps';
import { useApp } from '../../state/app';
import { useSession } from '../../state/useSession';

const DAY = 86_400_000;
const CALORIE_AIM = 500;
const WEEK_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** Midnight at the start of this week's Monday, on the phone's clock. */
function weekStart(now: Date): number {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return d.getTime() - ((d.getDay() + 6) % 7) * DAY;
}

/**
 * The first page when the app opens: today and this week at a glance, as charts, with the
 * button to start recording at the bottom where the thumb rests.
 */
export default function TodayScreen() {
  const { repos, settings, dataVersion } = useApp();
  const live = useSession();
  const f = useFormat();
  const [acts, setActs] = useState<Activity[]>([]);
  useEffect(() => {
    repos.activities
      .list({ limit: 10_000 })
      .then((list) => setActs(list.filter((a) => a.status === 'finished')));
  }, [repos, dataVersion]);
  const { width } = useWindowDimensions();
  const gaugeSize = Math.min(260, width - spacing.xl * 2);
  // Car, two-wheeler and bus or train trips are not exercise, so they stay out of this page's distance.
  const moves = useMemo(() => acts.filter((a) => !isMotorised(a.sport)), [acts]);

  const now = new Date();
  const offset = -now.getTimezoneOffset();
  const today = dayKey(Date.now(), offset);
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const monday = weekStart(now);

  const data = useMemo(() => {
    const week = moves.filter((a) => a.startedAt >= monday);
    const weekKm = week.reduce((t, a) => t + a.distance, 0);
    // The week's aim: a little over the last four weeks' average, rounded up to 5 km, at least 10 km.
    const past = [1, 2, 3, 4].map((k) =>
      moves
        .filter(
          (a) => a.startedAt >= monday - k * 7 * DAY && a.startedAt < monday - (k - 1) * 7 * DAY,
        )
        .reduce((t, a) => t + a.distance, 0),
    );
    const avg = past.reduce((t, v) => t + v, 0) / 4;
    const aim = Math.max(10_000, Math.ceil((avg * 1.1) / 5000) * 5000);
    const days = WEEK_LETTERS.map((label, i) => {
      const from = monday + i * DAY;
      const value = moves
        .filter((a) => a.startedAt >= from && a.startedAt < from + DAY)
        .reduce((t, a) => t + a.distance, 0);
      return { label, value, today: from === startToday };
    });
    const todays = moves.filter((a) => a.startedAt >= startToday);
    const kcal = todays.reduce((t, a) => t + (caloriesBurned(a, settings.weightKg)?.kcal ?? 0), 0);
    const y = now.getFullYear();
    const m = now.getMonth();
    const monthFrom = new Date(y, m, 1).getTime();
    const byDay = new Map<number, number>();
    let monthKm = 0;
    let monthCount = 0;
    for (const a of moves) {
      if (a.startedAt < monthFrom) continue;
      const d = new Date(a.startedAt);
      if (d.getMonth() !== m || d.getFullYear() !== y) continue;
      byDay.set(d.getDate(), (byDay.get(d.getDate()) ?? 0) + a.distance);
      monthKm += a.distance;
      monthCount += 1;
    }
    return { weekKm, aim, days, kcal, byDay, monthKm, monthCount, y, m, weekCount: week.length };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moves, monday, startToday, settings.weightKg]);

  // Steps today: recorded walks plus the phone's own count when all-day counting is on.
  const target = stepGoalFrom(settings.dailyGoal);
  const facts = acts as unknown as ActivityFact[];
  const recorded = useMemo(() => dailySteps(facts, offset), [facts, offset]);
  const phone = settings.allDaySteps && phoneSteps.supported() ? phoneSteps.days() : {};
  const stepsMap = mergeDaySteps(recorded, phone);
  const liveSteps =
    live.activityId && live.recording && countsSteps(live.recording.sport) ? (live.steps ?? 0) : 0;
  const steps = Math.max(
    (recorded.get(today)?.steps ?? 0) + liveSteps,
    Math.round(phone[today] ?? 0),
    stepsMap.get(today)?.steps ?? 0,
  );

  const name = settings.profileName.trim().split(/\s+/)[0] ?? '';
  const left = Math.max(0, data.aim - data.weekKm);
  const hi = name ? `, ${name}` : '';
  const greeting =
    left <= 0
      ? [`Great week${hi}.`, `You passed your ${f.distance(data.aim)} aim.`]
      : data.weekCount === 0
        ? [`Fresh week${hi}.`, `${f.distance(data.aim)} is this week's aim.`]
        : [`Easy day${hi}.`, `Just ${f.distance(left)} to go.`];
  const dateLabel = now.toLocaleDateString([], {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  const sport = SPORT_INFO[settings.defaultSport];

  const start = async () => {
    if (live.activityId) {
      router.push('/navigate');
      return;
    }
    try {
      await session.start(settings.defaultSport, null);
      router.push('/navigate');
    } catch (e) {
      Alert.alert('Recording could not start', (e as Error).message);
    }
  };

  const ink = '#0A1A10';
  const soft = '#5D7466';
  const km = (m: number) => (m >= 100 ? (m / 1000).toFixed(m >= 10_000 ? 0 : 1) : '0');

  return (
    <Screen
      back={false}
      contentStyle={{ gap: spacing.xl, paddingBottom: 112 }}
      fab={
        <Button
          style={st.fab}
          label={live.activityId ? 'Go to the recording' : `Start ${sport.short.toLowerCase()}`}
          icon={live.activityId ? 'radio-button-checked' : 'play-arrow'}
          onPress={() => void start()}
        />
      }
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={[st.date, { borderColor: 'rgba(74,222,128,0.25)' }]}>
          <Icon name="calendar-today" size={14} color="#86EFAC" />
          <T v="labelMd">{dateLabel}</T>
        </View>
        <View style={{ flexDirection: 'row', gap: spacing.xs }}>
          <IconButton
            icon="route"
            label="Plan a route"
            size={38}
            onPress={() => router.push('/plan')}
          />
          <IconButton
            icon="insights"
            label="Progress and analytics"
            size={38}
            onPress={() => router.push('/progress')}
          />
        </View>
      </View>

      <View>
        <T v="headlineLg" tone="muted" style={{ fontSize: 28, lineHeight: 34, fontWeight: '400' }}>
          {greeting[0]}
        </T>
        <T v="headlineLg" style={{ fontSize: 28, lineHeight: 34 }}>
          {greeting[1]}
        </T>
      </View>

      <View
        style={{ alignItems: 'center', gap: spacing.sm }}
        accessible
        accessibilityLabel={`This week ${f.distance(data.weekKm)} of ${f.distance(data.aim)}`}
      >
        <ArcGauge size={gaugeSize} fraction={data.aim ? data.weekKm / data.aim : 0}>
          <T v="labelMd" tone="muted" numberOfLines={1}>
            This week
          </T>
          <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
            <T v="displayLg" numberOfLines={1} style={{ fontSize: 48, lineHeight: 54 }}>
              {km(data.weekKm)}
            </T>
            <T v="headlineSm" tone="muted">
              {' km'}
            </T>
          </View>
        </ArcGauge>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <T
            v="bodySm"
            tone="muted"
            numberOfLines={1}
          >{`${Math.round(data.aim ? (data.weekKm / data.aim) * 100 : 0)}% of ${f.distance(data.aim)}`}</T>
          <InfoTip title="This week's aim" size={16}>
            The aim is a little more than your average week over the last four weeks, at least 10
            km. Car, two-wheeler and bus or train trips don't count. It moves as you go.
          </InfoTip>
        </View>
      </View>

      <View style={st.tiles}>
        <Card
          style={st.tile}
          onPress={() => router.push('/progress')}
          accessibilityLabel={`Steps today ${steps}`}
        >
          <T v="labelMd" tone="muted" numberOfLines={1}>
            Steps
          </T>
          <View style={st.tileRow}>
            <View style={st.tileText}>
              <T v="headlineMd" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                {steps.toLocaleString()}
              </T>
              <T v="bodySm" tone="muted" numberOfLines={1}>{`Goal ${target.toLocaleString()}`}</T>
            </View>
            <DotMatrix fraction={target ? steps / target : 0} cols={4} rows={4} dot={6} gap={3} />
          </View>
        </Card>
        <Card style={st.tile} accessibilityLabel={`Calories today ${Math.round(data.kcal)}`}>
          <T v="labelMd" tone="muted" numberOfLines={1}>
            Calories
          </T>
          <View style={st.tileRow}>
            <View style={st.tileText}>
              <T v="headlineMd" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
                {String(Math.round(data.kcal))}
              </T>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <T v="bodySm" tone="muted" numberOfLines={1}>{`Aim ${CALORIE_AIM}`}</T>
                <InfoTip title="Calories" size={14}>
                  Calories burned in today's recorded activities, worked out from distance, time,
                  climbing and your weight in Settings. 500 is a simple daily aim.
                </InfoTip>
              </View>
            </View>
            <MiniRing fraction={data.kcal / CALORIE_AIM} size={40} stroke={5} />
          </View>
        </Card>
      </View>

      <View style={[st.light, { backgroundColor: '#E8F7EC' }]}>
        <View style={st.lightHead}>
          <T v="titleMd" style={{ color: ink }}>
            Daily distance
          </T>
          <T v="labelMd" style={{ color: soft }}>
            {`Best ${f.distance(Math.max(0, ...data.days.map((d) => d.value)))}`}
          </T>
        </View>
        <DotBars days={data.days} ink={ink} soft={soft} format={(v) => km(v)} />
      </View>

      <Pressable
        onPress={() => router.push('/timeline')}
        accessibilityRole="button"
        accessibilityLabel="Open the timeline"
      >
        <View style={[st.light, { backgroundColor: '#F1FBF4' }]}>
          <T v="headlineSm" style={{ color: ink, fontWeight: '400' }}>
            {data.monthCount
              ? `You did ${f.distance(data.monthKm)} in ${data.monthCount} ${data.monthCount === 1 ? 'activity' : 'activities'} this month.`
              : 'Nothing recorded this month yet.'}
          </T>
          <MonthHeat
            year={data.y}
            month={data.m}
            values={data.byDay}
            today={now.getDate()}
            ink={ink}
            soft={soft}
          />
        </View>
      </Pressable>
    </Screen>
  );
}

const st = StyleSheet.create({
  date: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: radii.full,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
  },
  tiles: { flexDirection: 'row', gap: spacing.md },
  // Two equal cards side by side: each takes half the row and stays only as tall as its content.
  tile: { flex: 1, flexBasis: 0, minWidth: 0, gap: spacing.sm, padding: spacing.lg },
  tileRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  tileText: { flex: 1, minWidth: 0 },
  fab: { alignSelf: 'center', minWidth: 200, paddingHorizontal: spacing.xl },
  light: { borderRadius: radii.lg, padding: spacing.lg, gap: spacing.md },
  lightHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
