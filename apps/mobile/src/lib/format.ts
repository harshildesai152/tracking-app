import { formatDistance, formatDuration, formatElevation, formatSpeed, formatPace, type Difficulty } from '@tracking/core';
import { useApp } from '../state/app';

/** Formatters bound to the user's unit setting. */
export function useFormat() {
  const { units, temperatureUnit } = useApp().settings;
  return {
    /** Temperature from Celsius, in the unit picked in Settings. */
    temp: (celsius: number) => (temperatureUnit === 'fahrenheit' ? `${Math.round((celsius * 9) / 5 + 32)}°F` : `${Math.round(celsius)}°C`),
    tempShort: (celsius: number) => `${Math.round(temperatureUnit === 'fahrenheit' ? (celsius * 9) / 5 + 32 : celsius)}°`,
    units,
    distance: (m: number) => formatDistance(m, units),
    elevation: (m: number) => formatElevation(m, units),
    speed: (mps: number) => formatSpeed(mps, units),
    pace: (mps: number) => formatPace(mps, units),
    duration: formatDuration,
  };
}

export const DIFFICULTY_LABEL: Record<Difficulty, string> = { easy: 'Easy', moderate: 'Moderate', difficult: 'Difficult' };

export function relativeDay(ms: number, now = Date.now()): string {
  const d = new Date(ms);
  const today = new Date(now);
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((startOf(today) - startOf(d)) / 86_400_000);
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (days === 0) return `Today at ${time}`;
  if (days === 1) return `Yesterday at ${time}`;
  if (days < 7) return `${d.toLocaleDateString([], { weekday: 'long' })} at ${time}`;
  return d.toLocaleDateString([], { day: 'numeric', month: 'short', year: d.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
}

/** "HH:MM" from an Open-Meteo local time string such as "2026-12-12T16:40". */
export const localClock = (iso: string) => iso.slice(11, 16);
