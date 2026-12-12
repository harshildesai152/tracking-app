export type UnitSystem = 'metric' | 'imperial';

const M_PER_MILE = 1609.344;
const M_PER_FOOT = 0.3048;

export function formatDistance(metres: number, units: UnitSystem = 'metric'): string {
  if (units === 'imperial') {
    const miles = metres / M_PER_MILE;
    if (miles < 0.1) return `${Math.round(metres / M_PER_FOOT)} ft`;
    return `${miles < 10 ? miles.toFixed(1) : Math.round(miles)} mi`;
  }
  if (metres < 1000) return `${Math.round(metres)} m`;
  const km = metres / 1000;
  return `${km < 10 ? km.toFixed(1) : Math.round(km)} km`;
}

export function formatElevation(metres: number, units: UnitSystem = 'metric'): string {
  return units === 'imperial' ? `${Math.round(metres / M_PER_FOOT)} ft` : `${Math.round(metres)} m`;
}

/** Speed from metres per second. */
export function formatSpeed(mps: number, units: UnitSystem = 'metric'): string {
  return units === 'imperial' ? `${(mps * 2.236936).toFixed(1)} mph` : `${(mps * 3.6).toFixed(1)} km/h`;
}

/** Pace (time per km or mile) from metres per second, for running and walking. */
export function formatPace(mps: number, units: UnitSystem = 'metric'): string {
  if (mps <= 0) return '–';
  const secondsPerUnit = (units === 'imperial' ? M_PER_MILE : 1000) / mps;
  const min = Math.floor(secondsPerUnit / 60);
  const sec = Math.round(secondsPerUnit % 60);
  const s = sec === 60 ? `${min + 1}:00` : `${min}:${String(sec).padStart(2, '0')}`;
  return `${s} /${units === 'imperial' ? 'mi' : 'km'}`;
}

/** Duration from milliseconds, for example "2 h 05 min" or "12 min". */
export function formatDuration(ms: number): string {
  const totalMin = Math.round(ms / 60_000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h > 0 ? `${h} h ${String(m).padStart(2, '0')} min` : `${m} min`;
}

/** Stopwatch format from milliseconds, for example "1:02:09". */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = String(m).padStart(h > 0 ? 2 : 1, '0');
  return h > 0 ? `${h}:${mm}:${String(s).padStart(2, '0')}` : `${mm}:${String(s).padStart(2, '0')}`;
}
