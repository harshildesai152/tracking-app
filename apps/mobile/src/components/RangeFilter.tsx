import { addDays, RANGE_PRESET_LABEL, type RangePreset, type Sport } from '@tracking/core';
import { spacing } from '@tracking/ui-tokens';
import { useState } from 'react';
import { View } from 'react-native';
import { choiceLabel, shortDay, type RangeChoice } from '../lib/ranges';
import { RECORD_SPORTS, SPORT_INFO } from '../lib/sports';
import { useApp } from '../state/app';
import { MonthCalendar } from './MonthCalendar';
import { Sheet, SheetRow } from './Sheet';
import { Chip, T } from './ui';

const PRESETS: RangePreset[] = ['week', 'month', 'last30', 'last90', 'year', 'lastYear', 'all'];

/**
 * One filter sheet for the Statistics and Analytics pages: a period (a preset or two days picked
 * on a calendar) and a sport.
 */
export function RangeFilter({
  open,
  onClose,
  choice,
  onChoice,
  sport,
  onSport,
  sports,
  today,
  first,
}: {
  open: boolean;
  onClose: () => void;
  choice: RangeChoice;
  onChoice: (c: RangeChoice) => void;
  sport: Sport | 'all';
  onSport: (s: Sport | 'all') => void;
  /** Sports that have at least one activity, so empty ones aren't offered. */
  sports: Sport[];
  today: string;
  /** Oldest activity's day, the earliest a custom period can start. */
  first?: string;
}) {
  const { colors: c } = useApp();
  const custom = 'custom' in choice ? choice.custom : null;
  const [picking, setPicking] = useState(false);
  const [start, setStart] = useState<string | null>(null);
  const [month, setMonth] = useState(custom?.to ?? today);

  const tap = (d: string) => {
    if (!start) {
      setStart(d);
      onChoice({ custom: { from: d, to: d } });
      return;
    }
    const [from, to] = d < start ? [d, start] : [start, d];
    onChoice({ custom: { from, to } });
    setStart(null);
  };

  return (
    <Sheet open={open} onClose={onClose} title="Filter">
      <SheetRow title="Period">
        {PRESETS.map((p) => (
          <Chip
            key={p}
            label={RANGE_PRESET_LABEL[p]}
            selected={'preset' in choice && choice.preset === p}
            onPress={() => {
              setPicking(false);
              setStart(null);
              onChoice({ preset: p });
            }}
          />
        ))}
        <Chip
          label="Pick dates"
          icon="date-range"
          selected={picking || !!custom}
          onPress={() => {
            setPicking(true);
            if (!custom) onChoice({ custom: { from: addDays(today, -6), to: today } });
          }}
        />
      </SheetRow>
      {picking || custom ? (
        <View style={{ gap: spacing.xs }}>
          <T v="bodySm" tone="muted">
            {start ? `From ${shortDay(start)}. Now tap the last day.` : `Showing ${choiceLabel(choice)}. Tap a first day, then a last day.`}
          </T>
          <MonthCalendar
            month={month}
            onMonth={setMonth}
            min={first && first < today ? first : undefined}
            max={today}
            onPress={tap}
            look={(d) => {
              const inside = custom && d >= custom.from && d <= custom.to;
              const edge = custom && (d === custom.from || d === custom.to);
              return {
                band: inside ? c.primaryContainer : undefined,
                fill: edge ? c.primary : undefined,
                text: edge ? c.onPrimary : inside ? c.onPrimaryContainer : undefined,
                ring: d === today && !edge ? c.outline : undefined,
                label: edge ? (d === custom!.from ? 'first day' : 'last day') : inside ? 'in the period' : undefined,
              };
            }}
          />
        </View>
      ) : null}
      <SheetRow title="Sport">
        <Chip label="All sports" selected={sport === 'all'} onPress={() => onSport('all')} />
        {RECORD_SPORTS.filter((s) => sports.includes(s)).map((s) => (
          <Chip key={s} label={SPORT_INFO[s].label} icon={SPORT_INFO[s].icon} selected={sport === s} onPress={() => onSport(s)} />
        ))}
      </SheetRow>
    </Sheet>
  );
}
