import { View } from 'react-native';
import { Icon } from './ui';

/** The round house marker for the saved home address. */
export function HomePin({ color }: { color: string }) {
  return (
    <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: color, borderWidth: 2, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}>
      <Icon name="home" size={18} color="#FFFFFF" />
    </View>
  );
}
