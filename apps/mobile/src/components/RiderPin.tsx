import { View } from 'react-native';
import { T } from './ui';

/** A group rider on the map: a coloured circle with their first letter. Faded when not heard from lately. */
export function RiderPin({ name, color, faded }: { name: string; color: string; faded: boolean }) {
  return (
    <View
      style={{
        width: 30,
        height: 30,
        borderRadius: 15,
        backgroundColor: color,
        borderColor: '#FFFFFF',
        borderWidth: 2,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: faded ? 0.55 : 1,
      }}
    >
      <T v="labelMd" style={{ color: '#FFFFFF' }}>
        {(name.trim()[0] ?? '?').toUpperCase()}
      </T>
    </View>
  );
}
