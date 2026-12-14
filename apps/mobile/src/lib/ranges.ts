import { presetRange, RANGE_PRESET_LABEL, type BucketUnit, type DayRange, type RangePreset } from '@tracking/core';

/** What a period filter holds: one of the presets, or two days picked on the calendar. */
export type RangeChoice = { preset: RangePreset } | { custom: DayRange };

export function resolveRange(choice: RangeChoice, today: string, first?: string): DayRange {
  return 'preset' in choice ? presetRange(choice.preset, today, first) : choice.custom;
}

const at = (day: string) => new Date(`${day}T12:00:00`);

/** "3 Mar", or "3 Mar 2025" when the year isn't this one. */
export function shortDay(day: string, thisYear = new Date().getFullYear()): string {
  const d = at(day);
  return d.toLocaleDateString([], d.getFullYear() === thisYear ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Words for the chosen period, such as "Last 90 days" or "3 Mar to 19 Apr". */
export function choiceLabel(choice: RangeChoice): string {
  if ('preset' in choice) return RANGE_PRESET_LABEL[choice.preset];
  const { from, to } = choice.custom;
  return from === to ? shortDay(from) : `${shortDay(from)} to ${shortDay(to)}`;
}

/** The label under one bar of a chart. */
export function bucketLabel(start: string, unit: BucketUnit): string {
  const d = at(start);
  if (unit === 'year') return String(d.getFullYear());
  if (unit === 'month') return d.toLocaleDateString([], { month: 'short' });
  return d.toLocaleDateString([], { day: 'numeric', month: 'short' });
}

/** The heading word for a bar, such as "week". */
export const UNIT_WORD: Record<BucketUnit, string> = { day: 'day', week: 'week', month: 'month', year: 'year' };
