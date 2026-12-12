import type { LatLng } from '@tracking/core';
import { getJson, ProviderError, type ProviderContext } from './http';

export interface HourlyWeather {
  time: string;
  temperature: number;
  precipitationProbability: number;
  weatherCode: number;
  windSpeed: number;
  windDirection: number;
  windGusts: number;
  uvIndex: number;
}

export interface Forecast {
  /** IANA time zone of the location; the `time` strings are local to it. */
  timezone: string;
  current: { time: string; temperature: number; weatherCode: number; windSpeed: number; windDirection: number; windGusts: number };
  hourly: HourlyWeather[];
  daily: Array<{ date: string; sunrise: string; sunset: string; max: number; min: number; precipitationSum: number; weatherCode: number }>;
}

interface OpenMeteoResponse {
  timezone: string;
  current: Record<string, number | string>;
  hourly: Record<string, Array<number | string>>;
  daily: Record<string, Array<number | string>>;
}

const HOURLY = 'temperature_2m,precipitation_probability,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m,uv_index';
const CURRENT = 'temperature_2m,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m';
const DAILY = 'sunrise,sunset,temperature_2m_max,temperature_2m_min,precipitation_sum,weather_code';

const num = (v: unknown) => (typeof v === 'number' ? v : 0);

/** Parses an Open-Meteo forecast response. Wind speeds are in km/h. */
export function parseForecast(r: OpenMeteoResponse): Forecast {
  const h = r.hourly;
  const times = (h.time ?? []) as string[];
  const d = r.daily;
  return {
    timezone: r.timezone,
    current: {
      time: String(r.current.time),
      temperature: num(r.current.temperature_2m),
      weatherCode: num(r.current.weather_code),
      windSpeed: num(r.current.wind_speed_10m),
      windDirection: num(r.current.wind_direction_10m),
      windGusts: num(r.current.wind_gusts_10m),
    },
    hourly: times.map((time, i) => ({
      time,
      temperature: num(h.temperature_2m?.[i]),
      precipitationProbability: num(h.precipitation_probability?.[i]),
      weatherCode: num(h.weather_code?.[i]),
      windSpeed: num(h.wind_speed_10m?.[i]),
      windDirection: num(h.wind_direction_10m?.[i]),
      windGusts: num(h.wind_gusts_10m?.[i]),
      uvIndex: num(h.uv_index?.[i]),
    })),
    daily: ((d.time ?? []) as string[]).map((date, i) => ({
      date,
      sunrise: String(d.sunrise?.[i] ?? ''),
      sunset: String(d.sunset?.[i] ?? ''),
      max: num(d.temperature_2m_max?.[i]),
      min: num(d.temperature_2m_min?.[i]),
      precipitationSum: num(d.precipitation_sum?.[i]),
      weatherCode: num(d.weather_code?.[i]),
    })),
  };
}

/**
 * Forecast from Open-Meteo (free for non-commercial use, CC BY 4.0, no key).
 * Show "Weather data by Open-Meteo.com" wherever it is displayed.
 */
export async function getForecast(ctx: ProviderContext, at: LatLng, days = 3): Promise<Forecast> {
  const params = new URLSearchParams({
    latitude: at.lat.toFixed(3),
    longitude: at.lon.toFixed(3),
    hourly: HOURLY,
    current: CURRENT,
    daily: DAILY,
    timezone: 'auto',
    forecast_days: String(days),
    wind_speed_unit: 'kmh',
  });
  return parseForecast(await getJson<OpenMeteoResponse>(ctx, 'Weather', `https://api.open-meteo.com/v1/forecast?${params}`));
}

export const WEATHER_ATTRIBUTION = 'Weather data by Open-Meteo.com';

/** Plain-language label and a Material Icons name (as in @expo/vector-icons) for a WMO weather code. */
export function describeWeather(code: number, isDay = true): { label: string; icon: string } {
  if (code === 0) return { label: 'Clear', icon: isDay ? 'wb-sunny' : 'nights-stay' };
  if (code <= 2) return { label: code === 1 ? 'Mostly clear' : 'Partly cloudy', icon: isDay ? 'wb-cloudy' : 'nights-stay' };
  if (code === 3) return { label: 'Overcast', icon: 'cloud' };
  if (code === 45 || code === 48) return { label: 'Fog', icon: 'foggy' };
  if (code >= 51 && code <= 57) return { label: 'Drizzle', icon: 'grain' };
  if (code >= 61 && code <= 67) return { label: 'Rain', icon: 'umbrella' };
  if (code >= 71 && code <= 77) return { label: 'Snow', icon: 'ac-unit' };
  if (code >= 80 && code <= 82) return { label: 'Showers', icon: 'umbrella' };
  if (code === 85 || code === 86) return { label: 'Snow showers', icon: 'ac-unit' };
  if (code >= 95) return { label: 'Thunderstorm', icon: 'thunderstorm' };
  return { label: 'Unknown', icon: 'cloud' };
}

/** Compass label for a wind direction (the direction it blows from). */
export function windFrom(deg: number): string {
  const names = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return names[Math.round((((deg % 360) + 360) % 360) / 45) % 8] ?? 'N';
}

/** Elevation for up to 100 points per request from Open-Meteo's terrain model (about 90 m resolution). */
export async function getElevations(ctx: ProviderContext, points: readonly LatLng[]): Promise<number[]> {
  const out: number[] = [];
  for (let i = 0; i < points.length; i += 100) {
    const chunk = points.slice(i, i + 100);
    const params = new URLSearchParams({
      latitude: chunk.map((p) => p.lat.toFixed(5)).join(','),
      longitude: chunk.map((p) => p.lon.toFixed(5)).join(','),
    });
    const url = `https://api.open-meteo.com/v1/elevation?${params}`;
    let r: { elevation?: number[] };
    try {
      r = await getJson<{ elevation?: number[] }>(ctx, 'Elevation', url);
    } catch (e) {
      // Long tracks need many requests; if the free service says slow down, wait a moment and try once more.
      if (!(e instanceof ProviderError && e.status === 429)) throw e;
      await new Promise((res) => setTimeout(res, 3000));
      r = await getJson<{ elevation?: number[] }>(ctx, 'Elevation', url);
    }
    out.push(...(r.elevation ?? chunk.map(() => Number.NaN)));
  }
  return out;
}
