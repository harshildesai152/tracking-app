import type { LatLng } from '@tracking/core';
import { describeWeather, WEATHER_ATTRIBUTION, windFrom } from '@tracking/providers';
import { spacing } from '@tracking/ui-tokens';
import { ScrollView, View } from 'react-native';
import { localClock, useFormat } from '../lib/format';
import { currentHour, useWeather } from '../lib/useWeather';
import { useApp } from '../state/app';
import { Card, HeroCard, Icon, type IconName, Notice, splitFigure, T, useHeroInk } from './ui';

/** Current conditions and the next hours from Open-Meteo, cached on the phone. */
export function WeatherCard({ at, title = 'Weather here', hours = 12, hero = false }: { at: LatLng | null; title?: string; hours?: number; hero?: boolean }) {
  const { colors: c, settings } = useApp();
  const ink = useHeroInk();
  const f = useFormat();
  const { forecast, error, loading, fetchedAt } = useWeather(settings.allowOnlineServices ? at : null);
  if (!settings.allowOnlineServices) return <Notice>Weather is off because online services are turned off in Settings.</Notice>;
  if (!at) return null;
  if (error && !forecast) return <Notice tone="warning">{`Weather could not load: ${error}`}</Notice>;
  if (!forecast) return <T tone="muted">{loading ? 'Loading weather…' : ''}</T>;
  const now = forecast.current;
  const w = describeWeather(now.weatherCode);
  const start = currentHour(forecast);
  const next = forecast.hourly.slice(start, start + hours);
  const today = forecast.daily[0];
  if (hero) {
    // Design D: the weather is Discover's big top card.
    const t = splitFigure(f.temp(now.temperature));
    return (
      <HeroCard
        label={title}
        value={t.value}
        small={t.small}
        right={<Icon name={w.icon as IconName} size={34} color={ink.ink} />}
        note={
          <T v="bodySm" style={{ color: ink.soft }}>
            {`${w.label} • wind ${Math.round(now.windSpeed)} km/h from ${windFrom(now.windDirection)}${today ? ` • ${f.tempShort(today.min)} to ${f.tempShort(today.max)}` : ''}`}
          </T>
        }
      >
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm, paddingTop: spacing.xs }}>
          {next.map((h, i) => (
            <View key={h.time} style={{ alignItems: 'center', gap: 2, paddingVertical: spacing.sm, paddingHorizontal: spacing.md, borderRadius: 18, backgroundColor: i === 0 ? c.primaryContainer : ink.track }}>
              <T v="labelSm" style={{ color: i === 0 ? '#121214' : ink.soft }}>
                {i === 0 ? 'Now' : localClock(h.time)}
              </T>
              <Icon name={describeWeather(h.weatherCode).icon as IconName} size={18} color={i === 0 ? '#121214' : ink.ink} />
              <T v="labelLg" style={{ color: i === 0 ? '#121214' : ink.ink }}>{`${f.tempShort(h.temperature)}`}</T>
            </View>
          ))}
        </ScrollView>
        <T v="labelSm" style={{ color: ink.soft }}>
          {`${WEATHER_ATTRIBUTION}${fetchedAt ? ` • updated ${new Date(fetchedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}`}
        </T>
      </HeroCard>
    );
  }
  return (
    <Card style={{ gap: spacing.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <Icon name={w.icon as IconName} size={40} color={c.tertiary} />
        <View style={{ flex: 1 }}>
          <T v="labelMd" tone="muted">
            {title}
          </T>
          <T v="headlineMd">{`${f.temp(now.temperature)} ${w.label}`}</T>
          <T v="bodySm" tone="muted">
            {`Wind ${Math.round(now.windSpeed)} km/h from ${windFrom(now.windDirection)}, gusts ${Math.round(now.windGusts)}`}
            {today ? ` • ${f.tempShort(today.min)} to ${f.tempShort(today.max)}` : ''}
          </T>
        </View>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.lg }}>
        {next.map((h) => (
          <View key={h.time} style={{ alignItems: 'center', gap: 2 }}>
            <T v="labelSm" tone="muted">
              {localClock(h.time)}
            </T>
            <Icon name={describeWeather(h.weatherCode).icon as IconName} size={20} color={c.onSurfaceVariant} />
            <T v="labelLg">{`${f.tempShort(h.temperature)}`}</T>
            <T v="labelSm" tone={h.precipitationProbability >= 50 ? 'secondary' : 'muted'}>
              {`${Math.round(h.precipitationProbability)}%`}
            </T>
          </View>
        ))}
      </ScrollView>
      <T v="labelSm" tone="muted">
        {`${WEATHER_ATTRIBUTION}${fetchedAt ? ` • updated ${new Date(fetchedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}`}
      </T>
    </Card>
  );
}
