import type { Activity, RouteSummary } from '@tracking/db';
import { router } from 'expo-router';
import { DIFFICULTY_LABEL, relativeDay, useFormat } from '../lib/format';
import { SPORT_INFO } from '../lib/sports';
import { useApp } from '../state/app';
import { ListRow, toneColor } from './ui';

export function RouteRow({ r }: { r: Pick<RouteSummary, 'id' | 'name' | 'sport' | 'distance' | 'gain' | 'duration' | 'difficulty' | 'completedAt'> }) {
  const f = useFormat();
  const { colors: c } = useApp();
  return (
    <ListRow
      icon={SPORT_INFO[r.sport].icon}
      iconColor={toneColor(c, SPORT_INFO[r.sport].tone)}
      title={r.name}
      subtitle={`${f.distance(r.distance)} • ${f.elevation(r.gain)} up • ${f.duration(r.duration)}${r.difficulty ? ` • ${DIFFICULTY_LABEL[r.difficulty]}` : ''}`}
      onPress={() => router.push(`/route/${r.id}`)}
    />
  );
}

export function ActivityRow({ a }: { a: Activity }) {
  const f = useFormat();
  const { colors: c } = useApp();
  return (
    <ListRow
      icon={SPORT_INFO[a.sport].icon}
      iconColor={toneColor(c, SPORT_INFO[a.sport].tone)}
      title={a.name}
      subtitle={`${relativeDay(a.startedAt)} • ${f.distance(a.distance)} • ${f.duration(a.movingTime)}`}
      onPress={() => router.push(`/activity/${a.id}`)}
    />
  );
}
