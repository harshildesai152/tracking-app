/** Design tokens from design/design-system.md. Shared by the web and mobile apps. */

export const lightColors = {
  // "Sand" (build 104): warm off-white, white glass cards, one orange accent and a teal second colour.
  primary: '#E8642B',
  onPrimary: '#FFFFFF',
  primaryContainer: '#FFE5D6',
  onPrimaryContainer: '#5A2108',
  secondary: '#0F9E91',
  onSecondary: '#FFFFFF',
  secondaryContainer: '#D3F2EE',
  onSecondaryContainer: '#063F3A',
  tertiary: '#6E56CF',
  onTertiary: '#FFFFFF',
  tertiaryContainer: '#E8E3FB',
  onTertiaryContainer: '#2A1C6B',
  error: '#D64545',
  onError: '#FFFFFF',
  errorContainer: '#FBE3E3',
  onErrorContainer: '#7A1616',
  background: '#F6F4F0',
  onBackground: '#14171C',
  surface: '#F6F4F0',
  surfaceDim: '#E5E1DA',
  surfaceContainerLowest: '#FFFFFF',
  surfaceContainerLow: '#FBFAF7',
  surfaceContainer: '#EEEAE3',
  surfaceContainerHigh: '#E7E2DA',
  surfaceContainerHighest: '#DED8CF',
  onSurface: '#14171C',
  surfaceVariant: '#EEEAE3',
  onSurfaceVariant: '#6A7280',
  outline: '#9AA1AB',
  outlineVariant: '#E6E1D9',
  inverseSurface: '#14171C',
  inverseOnSurface: '#F6F4F0',
  inversePrimary: '#FF9A5C',
};

export type ColorScheme = typeof lightColors;

export const darkColors: ColorScheme = {
  // "Night trail" (build 104): deep ink, glass cards, warm orange accent, teal second colour.
  primary: '#FF8A3D',
  onPrimary: '#1A0C02',
  primaryContainer: '#3A2314',
  onPrimaryContainer: '#FFD2B3',
  secondary: '#4FD1C5',
  onSecondary: '#04201D',
  secondaryContainer: '#123A37',
  onSecondaryContainer: '#B8F1EA',
  tertiary: '#A78BFA',
  onTertiary: '#160B33',
  tertiaryContainer: '#2D2357',
  onTertiaryContainer: '#E4DBFF',
  error: '#FF6B6B',
  onError: '#2B0000',
  errorContainer: '#4A1818',
  onErrorContainer: '#FFC9C9',
  background: '#0B0F14',
  onBackground: '#F2F4F7',
  surface: '#0B0F14',
  surfaceDim: '#0B0F14',
  surfaceContainerLowest: '#131920',
  surfaceContainerLow: '#161D25',
  surfaceContainer: '#1B232D',
  surfaceContainerHigh: '#232C37',
  surfaceContainerHighest: '#2C3642',
  onSurface: '#F2F4F7',
  surfaceVariant: '#1B232D',
  onSurfaceVariant: '#8B95A5',
  outline: '#5B6573',
  outlineVariant: '#232B36',
  inverseSurface: '#F2F4F7',
  inverseOnSurface: '#14171C',
  inversePrimary: '#E8642B',
};

export const brand = { olive: '#4F7B00', lime: '#A3D65C', trailOrange: '#C85A17', alpineBlue: '#1E6B94' } as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, section: 32, page: 16 } as const;

// Build 104: 8-point steps for the larger shapes.
export const radii = { sm: 8, base: 12, md: 16, lg: 24, xl: 32, full: 9999 } as const;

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
  displayLg: { fontSize: 34, lineHeight: 40, letterSpacing: -0.8, fontWeight: '700', family: 'headline' },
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
