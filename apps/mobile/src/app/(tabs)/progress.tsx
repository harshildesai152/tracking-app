import { useState } from 'react';
import { Segmented } from '../../components/ui';
import { AnalyticsView } from '../analytics';
import { GoalsView } from '../goals';

/** Bottom-bar tab with the daily plan and streaks, and the analytics charts, one switch apart. */
export default function ProgressTab() {
  const [view, setView] = useState<'plan' | 'analytics'>('plan');
  const top = (
    <Segmented<'plan' | 'analytics'>
      options={[
        { key: 'plan', label: 'Daily plan' },
        { key: 'analytics', label: 'Analytics' },
      ]}
      value={view}
      onChange={setView}
    />
  );
  return view === 'plan' ? <GoalsView top={top} back={false} /> : <AnalyticsView top={top} back={false} />;
}
