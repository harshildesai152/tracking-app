import type { AutoRoute } from '@tracking/core';

/** Words for auto recording routes, shared by its settings pages. */

export function clockLabel(min: number): string {
  return new Date(2000, 0, 1, Math.floor(min / 60), min % 60).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function repeatLabel(r: Pick<AutoRoute, 'repeat' | 'days' | 'date'>): string {
  if (r.repeat === 'daily') return 'Every day';
  if (r.repeat === 'weekdays') return 'Mon to Fri';
  if (r.repeat === 'once') return r.date ? new Date(`${r.date}T12:00:00`).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }) : 'Pick a date';
  return r.days.length ? [...r.days].sort().map((d) => DAY_SHORT[d - 1]).join(', ') : 'Pick days';
}

export function routeSummary(r: AutoRoute): string {
  const where =
    r.mode === 'free' ? 'Starts when you move' : r.mode === 'start' ? `From ${r.start?.label ?? '?'}` : `${r.start?.label ?? '?'} to ${r.end?.label ?? '?'}`;
  return `${where} • ${repeatLabel(r)}, ${clockLabel(r.from)} to ${clockLabel(r.to)}`;
}
