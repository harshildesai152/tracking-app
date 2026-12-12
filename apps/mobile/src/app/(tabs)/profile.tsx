import type { Totals } from '@tracking/db';
import { spacing } from '@tracking/ui-tokens';
import { router, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { Screen } from '../../components/Screen';
import { Card, IconButton, ListRow, SectionTitle, StatRow, T, type IconName } from '../../components/ui';
import { useFormat } from '../../lib/format';
import { SPORT_INFO } from '../../lib/sports';
import { useApp } from '../../state/app';

const LINKS: Array<{ icon: IconName; title: string; subtitle: string; href: Href }> = [
  { icon: 'bar-chart', title: 'Statistics', subtitle: 'Monthly and yearly totals, personal records', href: '/stats' },
  { icon: 'build', title: 'Gear', subtitle: 'Bikes and shoes, distance and service reminders', href: '/gear' },
  { icon: 'cloud-download', title: 'Offline maps', subtitle: 'Download map areas for use without signal', href: '/offline' },
  { icon: 'file-upload', title: 'GPX import and export', subtitle: 'Bring routes and activities in or out', href: '/gpx' },
  { icon: 'sos', title: 'SOS and emergency card', subtitle: 'Your position, emergency number and contact', href: '/sos' },
  { icon: 'share', title: 'Share my location', subtitle: 'Send your current position once', href: '/share-location' },
  { icon: 'local-fire-department', title: 'Fitness level', subtitle: 'Makes time estimates fit your pace', href: '/settings/fitness' },
  { icon: 'record-voice-over', title: 'Voice navigation', subtitle: 'Voice, volume and how often it speaks', href: '/settings/voice' },
  { icon: 'privacy-tip', title: 'Privacy zone', subtitle: 'Hide the start and end near your home', href: '/settings/privacy' },
  { icon: 'settings', title: 'Settings', subtitle: 'Units, map, routing key, backup', href: '/settings' },
];

export default function ProfileScreen() {
  const { repos, settings, setSetting, dark, dataVersion } = useApp();
  const f = useFormat();
  const [totals, setTotals] = useState<Totals | null>(null);
  const [routesDone, setRoutesDone] = useState(0);
  useEffect(() => {
    repos.stats.totals().then(setTotals);
    repos.stats.completedRoutes().then(setRoutesDone);
  }, [repos, dataVersion]);

  return (
    <Screen
      back={false}
      title={settings.profileName || 'Your profile'}
      subtitle="Everything is stored on this phone"
      right={<IconButton icon={dark ? 'light-mode' : 'dark-mode'} label={dark ? 'Switch to light theme' : 'Switch to dark theme'} onPress={() => setSetting('theme', dark ? 'light' : 'dark')} />}
    >
      <Card style={{ gap: spacing.md }}>
        <T v="labelMd" tone="muted">
          All time
        </T>
        <StatRow
          items={[
            { label: 'Activities', value: String(totals?.activities ?? 0) },
            { label: 'Distance', value: f.distance(totals?.distance ?? 0) },
            { label: 'Climb', value: f.elevation(totals?.gain ?? 0) },
          ]}
        />
        <StatRow
          items={[
            { label: 'Moving time', value: f.duration(totals?.movingTime ?? 0) },
            { label: 'Routes completed', value: String(routesDone) },
            { label: 'Main sport', value: SPORT_INFO[settings.defaultSport].short },
          ]}
        />
      </Card>
      <SectionTitle>Tools and settings</SectionTitle>
      {LINKS.map((l) => (
        <ListRow key={l.title} icon={l.icon} title={l.title} subtitle={l.subtitle} onPress={() => router.push(l.href)} />
      ))}
    </Screen>
  );
}
