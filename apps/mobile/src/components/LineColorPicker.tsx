import { ROUTE_PALETTE } from '@tracking/core';
import { spacing } from '@tracking/ui-tokens';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useApp } from '../state/app';
import { Icon, T } from './ui';

/** Colour swatches for the recorded line. */
export function LineColorPicker({ value, onChange }: { value: string; onChange: (color: string) => void }) {
  const { colors: c } = useApp();
  return (
    <View style={{ gap: spacing.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <T v="labelLg" style={{ flex: 1 }}>
          Line colour
        </T>
        <View style={{ width: 36, height: 6, borderRadius: 3, backgroundColor: value }} />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm, paddingVertical: 2 }}>
        {ROUTE_PALETTE.map((col) => {
          const on = col.toLowerCase() === value.toLowerCase();
          return (
            <Pressable
              key={col}
              onPress={() => onChange(col)}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`Line colour ${col}`}
              hitSlop={4}
              style={[st.swatch, { borderColor: on ? c.onSurface : 'transparent' }]}
            >
              <View style={[st.swatchInner, { backgroundColor: col }]}>{on ? <Icon name="check" size={16} color="#FFFFFF" /> : null}</View>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}




const st = StyleSheet.create({
  swatch: { width: 36, height: 36, borderRadius: 18, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  swatchInner: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});
