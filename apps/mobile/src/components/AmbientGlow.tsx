import { StyleSheet, View } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useApp } from '../state/app';

/**
 * Build 104: soft light behind every page, warm at the top and cool at the bottom, so the glass
 * cards have something to sit on. Drawn once per page; it never takes touches.
 */
export function AmbientGlow() {
  const { colors: c, dark } = useApp();
  const a = dark ? 0.22 : 0.12;
  const b = dark ? 0.14 : 0.08;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%">
        <Defs>
          <RadialGradient id="warm" cx="10%" cy="0%" rx="75%" ry="40%">
            <Stop offset="0" stopColor={c.primary} stopOpacity={a} />
            <Stop offset="1" stopColor={c.primary} stopOpacity={0} />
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
