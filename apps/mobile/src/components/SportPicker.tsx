import type { Sport, SportSuggestion } from '@tracking/core';
import { spacing } from '@tracking/ui-tokens';
import { View } from 'react-native';
import { RECORD_SPORTS, SPORT_INFO } from '../lib/sports';
import { Sheet, SheetRow } from './Sheet';
import { Button, Chip, Notice, T } from './ui';

/**
 * Changing the activity type (added in 0.2.31): the sheet with every type, the ones that fit the
 * speed first, and the message shown when the speed doesn't fit the type that was picked.
 */

export function SportSheet({
  open,
  onClose,
  current,
  suggest,
  onPick,
  note,
}: {
  open: boolean;
  onClose: () => void;
  current: Sport;
  suggest?: readonly Sport[];
  onPick: (s: Sport) => void;
  note: string;
}) {
  const pick = (s: Sport) => {
    onClose();
    if (s !== current) onPick(s);
  };
  const fits = (suggest ?? []).filter((s) => s !== current);
  return (
    <Sheet open={open} onClose={onClose} title="Change activity type" doneLabel="Cancel">
      <T v="bodySm" tone="muted">
        {note}
      </T>
      {fits.length ? (
        <SheetRow title="Fits your speed">
          {fits.map((s) => (
            <Chip key={s} label={SPORT_INFO[s].label} icon={SPORT_INFO[s].icon} onPress={() => pick(s)} />
          ))}
        </SheetRow>
      ) : null}
      <SheetRow title="All types">
        {RECORD_SPORTS.map((s) => (
          <Chip key={s} label={SPORT_INFO[s].label} icon={SPORT_INFO[s].icon} selected={s === current} onPress={() => pick(s)} />
        ))}
      </SheetRow>
    </Sheet>
  );
}

/** "About 129 km/h is too fast for walking." */
export function sportHintText(hint: SportSuggestion, sport: Sport, imperial: boolean): string {
  const speed = imperial ? `${Math.round(hint.speedKmh / 1.609)} mph` : `${Math.round(hint.speedKmh)} km/h`;
  const label = SPORT_INFO[sport].label.toLowerCase();
  switch (hint.kind) {
    case 'vehicle':
      return `About ${speed} is too fast for ${label}. Were you on a train, bus or in a car?`;
    case 'faster':
      return `About ${speed} is fast for ${label}.`;
    case 'slower':
      return `About ${speed} is slow for ${label}.`;
    case 'on-foot':
      return `About ${speed} with a walking top speed looks like you were on foot, not ${label}.`;
  }
}

/** The message with a one-tap change to the likeliest type, a way to pick another, and Keep. */
export function SportHint({
  hint,
  sport,
  imperial,
  onChange,
  onOther,
  onKeep,
  busy,
}: {
  hint: SportSuggestion;
  sport: Sport;
  imperial: boolean;
  onChange: (s: Sport) => void;
  onOther: () => void;
  onKeep: () => void;
  busy?: boolean;
}) {
  const first = hint.suggest[0];
  if (!first) return null;
  return (
    <View style={{ gap: spacing.xs }}>
      <Notice tone="warning" icon="rule">
        {sportHintText(hint, sport, imperial)}
      </Notice>
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <Button label={SPORT_INFO[first].label} icon={SPORT_INFO[first].icon} kind="tonal" compact style={{ flex: 1.4 }} loading={busy} onPress={() => onChange(first)} accessibilityLabel={`Change to ${SPORT_INFO[first].label}`} />
        <Button label="Other" kind="outline" compact style={{ flex: 1 }} onPress={onOther} accessibilityLabel="Pick another type" />
        <Button label="Keep" kind="ghost" compact style={{ flex: 1 }} onPress={onKeep} accessibilityLabel={`Keep ${SPORT_INFO[sport].label}`} />
      </View>
    </View>
  );
}
