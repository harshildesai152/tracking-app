import { darkColors, lightColors, type ColorScheme } from '@tracking/ui-tokens';
import { useColorScheme } from 'react-native';

export function useColors(): ColorScheme {
  return useColorScheme() === 'dark' ? darkColors : lightColors;
}
