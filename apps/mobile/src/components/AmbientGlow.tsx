import { StyleSheet, View } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useApp } from '../state/app';

/**
 * Build 104: soft light behind every page, warm at the top and cool at the bottom, so the glass
 * cards have something to sit on. Drawn once per page; it never takes touches.
 */
export function AmbientGlow() {
  const { colors: c, dark } = useApp();
  // Design D: only a faint lime and lavender light, so the page stays a calm charcoal or grey.
  const a = dark ? 0.07 : 0.1;
  const b = dark ? 0.1 : 0.08;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%">
        <Defs>
          <RadialGradient id="warm" cx="10%" cy="0%" rx="75%" ry="40%">
            <Stop offset="0" stopColor={dark ? c.primary : c.primaryContainer} stopOpacity={a} />
            <Stop offset="1" stopColor={dark ? c.primary : c.primaryContainer} stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id="cool" cx="100%" cy="100%" rx="70%" ry="40%">
            <Stop offset="0" stopColor={c.secondary} stopOpacity={b} />
            <Stop offset="1" stopColor={c.secondary} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#warm)" />
        <Rect width="100%" height="100%" fill="url(#cool)" />
      </Svg>
    </View>
  );
}
