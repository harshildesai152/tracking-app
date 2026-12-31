/** Design tokens from design/design-system.md. Shared by the web and mobile apps. */

export const lightColors = {
  // Design D "Bold tiles", light: soft grey page, white cards, ink buttons, lime and lavender tiles.
  primary: '#16161A',
  onPrimary: '#FFFFFF',
  primaryContainer: '#DAFF72',
  onPrimaryContainer: '#121214',
  secondary: '#7C4DFF',
  onSecondary: '#FFFFFF',
  secondaryContainer: '#AD87FF',
  onSecondaryContainer: '#121214',
  tertiary: '#0FA88F',
  onTertiary: '#FFFFFF',
  tertiaryContainer: '#7CE8D4',
  onTertiaryContainer: '#06302A',
  error: '#E5484D',
  onError: '#FFFFFF',
  errorContainer: '#FFE1E1',
  onErrorContainer: '#7A1616',
  background: '#F2F2F5',
  onBackground: '#121214',
  surface: '#F2F2F5',
  surfaceDim: '#E2E2E7',
  surfaceContainerLowest: '#FFFFFF',
  surfaceContainerLow: '#FAFAFC',
  surfaceContainer: '#EBEBF0',
  surfaceContainerHigh: '#E3E3E9',
  surfaceContainerHighest: '#D9D9E0',
  onSurface: '#121214',
  surfaceVariant: '#EBEBF0',
  onSurfaceVariant: '#6E6E78',
  outline: '#A0A0AA',
  outlineVariant: '#E4E4EA',
  inverseSurface: '#121214',
  inverseOnSurface: '#FFFFFF',
  inversePrimary: '#DAFF72',
};

export type ColorScheme = typeof lightColors;

export const darkColors: ColorScheme = {
  // Design D "Bold tiles", dark: charcoal page, lime buttons, lavender second colour, white top card.
  primary: '#DAFF72',
  onPrimary: '#121214',
  primaryContainer: '#DAFF72',
  onPrimaryContainer: '#121214',
  secondary: '#AD87FF',
  onSecondary: '#121214',
  secondaryContainer: '#AD87FF',
  onSecondaryContainer: '#121214',
  tertiary: '#7CE8D4',
  onTertiary: '#06302A',
  tertiaryContainer: '#7CE8D4',
  onTertiaryContainer: '#06302A',
  error: '#FF6B6B',
  onError: '#2B0000',
  errorContainer: '#4A1F22',
  onErrorContainer: '#FFC9C9',
  background: '#1C1C1F',
  onBackground: '#FFFFFF',
  surface: '#1C1C1F',
  surfaceDim: '#18181B',
  surfaceContainerLowest: '#26262B',
  surfaceContainerLow: '#2A2A2F',
  surfaceContainer: '#2E2E34',
  surfaceContainerHigh: '#34343A',
  surfaceContainerHighest: '#3C3C43',
  onSurface: '#FFFFFF',
  surfaceVariant: '#2E2E34',
  onSurfaceVariant: '#8E8E96',
  outline: '#5C5C66',
  outlineVariant: '#303036',
  inverseSurface: '#FFFFFF',
  inverseOnSurface: '#121214',
  inversePrimary: '#16161A',
};

export const brand = { olive: '#4F7B00', lime: '#A3D65C', trailOrange: '#C85A17', alpineBlue: '#1E6B94' } as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, section: 32, page: 16 } as const;

// Build 104: 8-point steps for the larger shapes.
export const radii = { sm: 8, base: 12, md: 18, lg: 26, xl: 32, full: 9999 } as const;

export const motion = { stateChange: 120, surfaceEnter: 280, surfaceExit: 160, stagger: 40 } as const;

export const fontFamilies = {
  headline: 'MonaSans',
  body: 'Commissioner',
  mono: 'SourceCodePro',
} as const;

export interface TypeStyle {
  fontSize: number;
  lineHeight: number;
  letterSpacing: number;
  fontWeight: '400' | '500' | '600' | '700' | '800';
  family: keyof typeof fontFamilies;
}

export const typography = {
  // Build 104: a short type scale (34 for hero numbers, 22 for titles, 17, 15 and 12) so the page reads by size.
  displayLg: { fontSize: 40, lineHeight: 46, letterSpacing: -1.2, fontWeight: '700', family: 'headline' },
  headlineLg: { fontSize: 22, lineHeight: 28, letterSpacing: -0.4, fontWeight: '700', family: 'headline' },
  headlineMd: { fontSize: 22, lineHeight: 28, letterSpacing: -0.4, fontWeight: '700', family: 'headline' },
  headlineSm: { fontSize: 17, lineHeight: 22, letterSpacing: -0.2, fontWeight: '600', family: 'headline' },
  titleLg: { fontSize: 17, lineHeight: 22, letterSpacing: -0.2, fontWeight: '600', family: 'body' },
  titleMd: { fontSize: 15, lineHeight: 20, letterSpacing: -0.1, fontWeight: '600', family: 'body' },
  bodyLg: { fontSize: 15, lineHeight: 22, letterSpacing: 0, fontWeight: '400', family: 'body' },
  bodyMd: { fontSize: 15, lineHeight: 21, letterSpacing: 0, fontWeight: '400', family: 'body' },
  bodySm: { fontSize: 12, lineHeight: 16, letterSpacing: 0.1, fontWeight: '400', family: 'body' },
  labelLg: { fontSize: 15, lineHeight: 20, letterSpacing: 0, fontWeight: '600', family: 'body' },
  labelMd: { fontSize: 12, lineHeight: 16, letterSpacing: 0.2, fontWeight: '600', family: 'body' },
  labelSm: { fontSize: 12, lineHeight: 14, letterSpacing: 0.3, fontWeight: '600', family: 'body' },
  monoMd: { fontSize: 15, lineHeight: 20, letterSpacing: 0, fontWeight: '600', family: 'mono' },
  monoSm: { fontSize: 12, lineHeight: 16, letterSpacing: 0, fontWeight: '500', family: 'mono' },
} as const satisfies Record<string, TypeStyle>;

export type TypeVariant = keyof typeof typography;
