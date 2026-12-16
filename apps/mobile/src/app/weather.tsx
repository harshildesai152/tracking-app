import { bearing, bearingDelta, cumulativeDistances, pointAlong, type LatLng } from '@tracking/core';
import { describeWeather, WEATHER_ATTRIBUTION, windFrom, type Forecast } from '@tracking/providers';
import { spacing } from '@tracking/ui-tokens';
import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { InfoTip } from '../components/InfoTip';
import { Screen } from '../components/Screen';
import { Card, Chip, Empty, Icon, Notice, T, type IconName } from '../components/ui';
import { localClock, useFormat } from '../lib/format';
import { useRouteSource } from '../lib/useRouteSource';
import { currentHour, useWeather } from '../lib/useWeather';
import { useApp } from '../state/app';

const STOPS = [0, 0.5, 1] as const;
const STOP_LABEL = ['Start', 'Halfway', 'Finish'];

function windEffect(travel: number, windFromDeg: number): { label: string; icon: IconName } {
  const d = Math.abs(bearingDelta(travel, windFromDeg));
  if (d <= 45) return { label: 'Headwind', icon: 'south' };
  if (d >= 135) return { label: 'Tailwind', icon: 'north' };
  return { label: 'Crosswind', icon: 'east' };
}

export default function RouteWeather() {
  const { routeId } = useLocalSearchParams<{ routeId?: string }>();
  const src = useRouteSource(routeId);
  const { colors: c, settings } = useApp();
  const f = useFormat();
  const [depart, setDepart] = useState(0);
  const pts = src.coordinates;
  const duration = routeId ? (src.saved?.duration ?? 0) : 0;

  const stops = useMemo(() => {
    if (pts.length < 2) return [];
    const cum = cumulativeDistances(pts);
    const total = cum[cum.length - 1] ?? 0;
    return STOPS.map((q) => {
      const at = pointAlong(pts, cum, total * q);
      const a = pointAlong(pts, cum, Math.max(0, total * q - 150));
      const b = pointAlong(pts, cum, Math.min(total, total * q + 150));
      return { q, at: at as LatLng, travel: bearing(a, b) };
    });
  }, [pts]);

  const w0 = useWeather(stops[0]?.at);
  const w1 = useWeather(stops[1]?.at);
  const w2 = useWeather(stops[2]?.at);
  const forecasts: Array<Forecast | null> = [w0.forecast, w1.forecast, w2.forecast];
  const err = w0.error ?? w1.error ?? w2.error;

  if (!settings.allowOnlineServices)
    return (
      <Screen title="Wind and weather">
        <Notice>Weather is off because online services are turned off in Settings.</Notice>
      </Screen>
    );
  if (pts.length < 2) return <Screen title="Wind and weather">{src.loading ? null : <Empty icon="air" title="No route" body="Plan or open a route first." />}</Screen>;

  const base = forecasts[0] ? currentHour(forecasts[0]) : 0;
  const departHours = forecasts[0]?.hourly.slice(base, base + 24) ?? [];

  return (
    <Screen
      title="Wind and weather"
      subtitle={src.name}
      right={
        <InfoTip title="Weather along the route">
          Each point shows the weather when you would pass it, from the hour you pick to leave. Times along the route need a saved route with an estimated duration; without one, each point shows the weather at your departure hour.
        </InfoTip>
      }
    >
      <T v="titleMd">When do you leave?</T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
        {departHours.map((h, i) => (
          <Chip key={h.time} label={i === 0 ? 'Now' : localClock(h.time)} selected={depart === i} onPress={() => setDepart(i)} />
        ))}
      </ScrollView>
      {err && !forecasts.some(Boolean) ? <Notice tone="warning">{`Weather could not load: ${err}`}</Notice> : null}
      {stops.map((s, i) => {
        const fc = forecasts[i];
        if (!fc) return <T key={i} tone="muted">{`${STOP_LABEL[i]}: loading…`}</T>;
        const idx = currentHour(fc) + depart + Math.round((duration * s.q) / 3_600_000);
        const h = fc.hourly[Math.min(idx, fc.hourly.length - 1)];
        if (!h) return null;
        const w = describeWeather(h.weatherCode);
        const eff = windEffect(s.travel, h.windDirection);
        return (
          <Card key={i} style={{ gap: spacing.sm }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
              <Icon name={w.icon as IconName} size={32} color={c.tertiary} />
              <View style={{ flex: 1 }}>
                <T v="labelMd" tone="muted">{`${STOP_LABEL[i]}${duration ? ` • around ${localClock(h.time)}` : ''}`}</T>
                <T v="titleLg">{`${f.temp(h.temperature)} ${w.label}`}</T>
              </View>
              <T v="labelLg" tone={h.precipitationProbability >= 50 ? 'secondary' : 'muted'}>{`${Math.round(h.precipitationProbability)}% rain`}</T>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <Icon name={eff.icon} size={18} color={eff.label === 'Headwind' ? c.error : c.primary} />
              <T>{`${eff.label}: ${Math.round(h.windSpeed)} km/h from ${windFrom(h.windDirection)}, gusts ${Math.round(h.windGusts)}`}</T>
            </View>
            {h.uvIndex >= 6 ? <T v="bodySm" tone="secondary">{`High UV (${Math.round(h.uvIndex)})`}</T> : null}
          </Card>
        );
      })}
      <T v="labelSm" tone="muted">{`${WEATHER_ATTRIBUTION}. Distance ${f.distance(src.saved?.distance ?? 0)}.`}</T>
    </Screen>
  );
}
