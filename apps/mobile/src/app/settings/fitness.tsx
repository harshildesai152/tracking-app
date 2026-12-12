import { estimateDuration } from '@tracking/core';
import { FITNESS_SPEED_FACTOR, type AppSettings } from '@tracking/db';
import { Screen } from '../../components/Screen';
import { Card, ListRow, T } from '../../components/ui';
import { useFormat } from '../../lib/format';
import { SPORT_INFO } from '../../lib/sports';
import { useApp } from '../../state/app';
import { usePlanner } from '../../state/planner';

const LEVELS: Array<{ level: AppSettings['fitnessLevel']; title: string; body: string }> = [
  { level: 1, title: 'Relaxed', body: 'Plenty of breaks, easy pace' },
  { level: 2, title: 'Steady', body: 'Occasional outings' },
  { level: 3, title: 'Average', body: 'Regular outings at a normal pace' },
  { level: 4, title: 'Fit', body: 'Frequent training, above average pace' },
  { level: 5, title: 'Very fit', body: 'Fast pace, few stops' },
];

export default function FitnessScreen() {
  const { settings, setSetting } = useApp();
  const planner = usePlanner();
  const f = useFormat();
  const sport = settings.defaultSport;
  const example = (lvl: AppSettings['fitnessLevel']) => estimateDuration(sport, 10_000, 400, 400) / FITNESS_SPEED_FACTOR[lvl];
  return (
    <Screen title="Fitness level" subtitle="Used for every time estimate in the app">
      <Card>
        <T tone="muted">{`Example: ${SPORT_INFO[sport].label.toLowerCase()}, ${f.distance(10_000)} with ${f.elevation(400)} of climbing.`}</T>
      </Card>
      {LEVELS.map((l) => (
        <ListRow
          key={l.level}
          icon={settings.fitnessLevel === l.level ? 'radio-button-checked' : 'radio-button-unchecked'}
          title={`${l.level}. ${l.title}`}
          subtitle={`${l.body} • about ${f.duration(example(l.level))}`}
          onPress={async () => {
            await setSetting('fitnessLevel', l.level);
            planner.replan();
          }}
        />
      ))}
    </Screen>
  );
}
