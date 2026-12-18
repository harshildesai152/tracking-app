import { radii, spacing } from '@tracking/ui-tokens';
import { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, View, useWindowDimensions } from 'react-native';
import Svg, { Circle, Line } from 'react-native-svg';
import { useApp } from '../state/app';
import { T } from './ui';

/**
 * A clock dial shown right on the page (build 75), like the phone's own time picker: hour and
 * minute boxes with AM and PM at the top, and a round dial below to tap or drag. Picking the
 * hour moves on to the minutes. `value` and `onChange` are minutes after midnight.
 */
export function ClockDial({ value, onChange }: { value: number; onChange: (m: number) => void }) {
  const { colors: c } = useApp();
  const { width } = useWindowDimensions();
  const size = Math.min(width - spacing.lg * 2, 300);
  const half = size / 2;
  const knob = 22;
  const ring = half - knob - 6;

  const [draft, setDraft] = useState(value);
  const [mode, setMode] = useState<'hour' | 'minute'>('hour');
  // The latest values, for the touch handlers made once.
  const live = useRef({ draft, mode, half, onChange });
  live.current = { draft, mode, half, onChange };
  useEffect(() => setDraft(value), [value]);

  const h24 = Math.floor(draft / 60);
  const min = draft % 60;
  const pm = h24 >= 12;
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const make = (hour12: number, minute: number, isPm: boolean) => ((hour12 % 12) + (isPm ? 12 : 0)) * 60 + minute;

  const pan = useMemo(() => {
    const fromTouch = (x: number, y: number): number => {
      const { draft: d, mode: m, half: hf } = live.current;
      const deg = ((Math.atan2(x - hf, hf - y) * 180) / Math.PI + 360) % 360;
      const hh = Math.floor(d / 60);
      const isPm = hh >= 12;
      if (m === 'hour') {
        const h = Math.round(deg / 30) % 12 || 12;
        return make(h, d % 60, isPm);
      }
      const mm = Math.round(deg / 6) % 60;
      return make(hh % 12 || 12, mm, isPm);
    };
    const move = (x: number, y: number) => {
      const next = fromTouch(x, y);
      live.current.draft = next;
      setDraft(next);
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onStartShouldSetPanResponderCapture: () => true,
      onMoveShouldSetPanResponderCapture: () => true,
      // Dragging round the dial keeps it, rather than scrolling the page.
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => move(e.nativeEvent.locationX, e.nativeEvent.locationY),
      onPanResponderMove: (e) => move(e.nativeEvent.locationX, e.nativeEvent.locationY),
      onPanResponderRelease: () => {
        live.current.onChange(live.current.draft);
        if (live.current.mode === 'hour') setMode('minute');
      },
    });
  }, []);

  const labels = mode === 'hour' ? [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] : [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55];
  const angle = mode === 'hour' ? (h12 % 12) * 30 : min * 6;
  const rad = (angle * Math.PI) / 180;
  const kx = half + ring * Math.sin(rad);
  const ky = half - ring * Math.cos(rad);
  const chosen = mode === 'hour' ? h12 : min;

  const box = (which: 'hour' | 'minute', text: string) => {
    const on = mode === which;
    return (
      <Pressable
        onPress={() => setMode(which)}
        accessibilityRole="button"
        accessibilityLabel={which === 'hour' ? `Hour ${h12}` : `Minutes ${min}`}
        accessibilityState={{ selected: on }}
        style={{ width: 88, height: 76, borderRadius: radii.md, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.primaryContainer : c.surfaceContainerHigh }}
      >
        <T v="displayLg" style={{ fontSize: 44, lineHeight: 52, color: on ? c.onPrimaryContainer : c.onSurface }}>
          {text}
        </T>
      </Pressable>
    );
  };
  const half24 = (isPm: boolean) => {
    const on = pm === isPm;
    return (
      <Pressable
        onPress={() => {
          const next = make(h12, min, isPm);
          setDraft(next);
          onChange(next);
        }}
        accessibilityRole="radio"
        accessibilityState={{ selected: on }}
        style={{ width: 56, height: 36, borderRadius: radii.md, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: c.outline, backgroundColor: on ? c.primaryContainer : 'transparent' }}
      >
        <T v="labelLg" style={{ color: on ? c.onPrimaryContainer : c.onSurface }}>
          {isPm ? 'PM' : 'AM'}
        </T>
      </Pressable>
    );
  };

  return (
    <View style={{ gap: spacing.lg, alignItems: 'center' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        {box('hour', String(h12).padStart(2, '0'))}
        <T v="displayLg" style={{ fontSize: 44, lineHeight: 52 }}>
          :
        </T>
        {box('minute', String(min).padStart(2, '0'))}
        <View style={{ gap: spacing.xs, marginLeft: spacing.xs }}>
          {half24(false)}
          {half24(true)}
        </View>
      </View>
      <View
        {...pan.panHandlers}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={mode === 'hour' ? 'Hour dial' : 'Minute dial'}
        accessibilityValue={{ text: `${h12}:${String(min).padStart(2, '0')} ${pm ? 'PM' : 'AM'}` }}
        style={{ width: size, height: size }}
      >
        <Svg width={size} height={size} pointerEvents="none">
          <Circle cx={half} cy={half} r={half} fill={c.surfaceContainerHigh} />
          <Line x1={half} y1={half} x2={kx} y2={ky} stroke={c.primary} strokeWidth={2} />
          <Circle cx={half} cy={half} r={4} fill={c.primary} />
          <Circle cx={kx} cy={ky} r={knob} fill={c.primary} />
          {mode === 'minute' && min % 5 !== 0 ? <Circle cx={kx} cy={ky} r={3} fill={c.onPrimary} /> : null}
        </Svg>
        {labels.map((n, i) => {
          const a = (i * 30 * Math.PI) / 180;
          const x = half + ring * Math.sin(a);
          const y = half - ring * Math.cos(a);
          const on = n === chosen;
          return (
            <View key={n} pointerEvents="none" style={{ position: 'absolute', left: x - knob, top: y - knob, width: knob * 2, height: knob * 2, alignItems: 'center', justifyContent: 'center' }}>
              <T v="titleMd" style={{ color: on ? c.onPrimary : c.onSurface }}>
                {mode === 'hour' ? String(n) : String(n).padStart(2, '0')}
              </T>
            </View>
          );
        })}
      </View>
    </View>
  );
}
