import { StyleSheet, View } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useApp } from '../state/app';

/**
 * Build 104: soft light behind every page, warm at the top and cool at the bottom, so the glass
 * cards have something to sit on. Drawn once per page; it never takes touches.
 */
export function AmbientGlow() {
  const { colors: c, dark } = useApp();
  // Green look: a soft green light from the top of every page.
  const a = dark ? 0.32 : 0.22;
  const b = dark ? 0.12 : 0.1;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%">
        <Defs>
          <RadialGradient id="warm" cx="50%" cy="0%" rx="90%" ry="45%">
            <Stop offset="0" stopColor="#22C55E" stopOpacity={a} />
            <Stop offset="1" stopColor="#22C55E" stopOpacity={0} />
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
