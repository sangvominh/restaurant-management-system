import '@/global.css';

import { Platform, type TextStyle, type ViewStyle } from 'react-native';

export const AirbnbColors = {
  primary: '#ff385c',
  primaryActive: '#e00b41',
  primaryDisabled: '#ffd1da',
  primaryErrorText: '#c13515',
  primaryErrorTextHover: '#b32505',
  luxe: '#460479',
  plus: '#92174d',
  ink: '#222222',
  body: '#3f3f3f',
  muted: '#6a6a6a',
  mutedSoft: '#929292',
  hairline: '#dddddd',
  hairlineSoft: '#ebebeb',
  borderStrong: '#c1c1c1',
  canvas: '#ffffff',
  surfaceSoft: '#f7f7f7',
  surfaceCard: '#ffffff',
  surfaceStrong: '#f2f2f2',
  onPrimary: '#ffffff',
  onDark: '#ffffff',
  legalLink: '#428bff',
  starRating: '#222222',
  scrim: '#000000',
} as const;

export const BbqColors = {
  background: '#F5F5F7',
  surface: '#FFFFFF',
  sidebarBg: '#F5F5F7',
  ink: '#1D1D1F',
  muted: '#68686D',
  border: '#E8E8ED',
  primary: '#EA580C',
  searchBg: '#F3F4F6',
} as const;

const light = {
  ...BbqColors,
  text: BbqColors.ink,
  textSecondary: AirbnbColors.body,
  textMuted: BbqColors.muted,
  backgroundElement: BbqColors.sidebarBg,
  backgroundSelected: AirbnbColors.surfaceStrong,
  heroBg: AirbnbColors.ink,
  heroSurface: AirbnbColors.body,
  primaryPressed: '#C2410C',
  primaryDisabled: '#ffedd5',
  primarySoft: '#fff1e8',
  accent: '#9a3412',
  accentSoft: '#fff1e8',
  onPrimary: AirbnbColors.onPrimary,
  successBg: AirbnbColors.surfaceSoft,
  successText: AirbnbColors.ink,
  warningBg: '#fff1e8',
  warningText: AirbnbColors.primaryErrorText,
  dangerBg: '#fff1e8',
  dangerText: AirbnbColors.primaryErrorText,
  mutedBg: AirbnbColors.surfaceStrong,
  mutedText: AirbnbColors.muted,
  translucentSurface: 'rgba(255, 255, 255, 0.92)',
} as const;

export const Colors = { light, dark: light } as const;

export type ThemeColor = keyof typeof light;

export const Fonts = Platform.select({
  ios: {
    sans: 'system-ui',
    serif: 'ui-serif',
    rounded: 'ui-rounded',
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  base: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
  section: 64,
} as const;

export const Radius = {
  none: 0,
  xs: 4,
  sm: 8,
  md: 14,
  lg: 20,
  xl: 32,
  full: 9999,
} as const;

// Airbnb Cereal VF is unbundled. Use the native system font with the reference metrics.
export const Typography = {
  displayXl: { fontSize: 28, fontWeight: '700', lineHeight: 40.04, letterSpacing: 0 },
  displayLg: { fontSize: 22, fontWeight: '500', lineHeight: 25.96, letterSpacing: -0.44 },
  displayMd: { fontSize: 21, fontWeight: '700', lineHeight: 30.03, letterSpacing: 0 },
  displaySm: { fontSize: 20, fontWeight: '600', lineHeight: 24, letterSpacing: -0.18 },
  titleMd: { fontSize: 16, fontWeight: '600', lineHeight: 20, letterSpacing: 0 },
  titleSm: { fontSize: 16, fontWeight: '500', lineHeight: 20, letterSpacing: 0 },
  ratingDisplay: { fontSize: 64, fontWeight: '700', lineHeight: 70.4, letterSpacing: -1 },
  bodyMd: { fontSize: 16, fontWeight: '400', lineHeight: 24, letterSpacing: 0 },
  bodySm: { fontSize: 14, fontWeight: '400', lineHeight: 20.02, letterSpacing: 0 },
  caption: { fontSize: 14, fontWeight: '500', lineHeight: 18.06, letterSpacing: 0 },
  captionSm: { fontSize: 13, fontWeight: '400', lineHeight: 15.99, letterSpacing: 0 },
  badge: { fontSize: 11, fontWeight: '600', lineHeight: 12.98, letterSpacing: 0 },
  microLabel: { fontSize: 12, fontWeight: '700', lineHeight: 15.96, letterSpacing: 0 },
  uppercaseTag: { fontSize: 8, fontWeight: '700', lineHeight: 10, letterSpacing: 0.32, textTransform: 'uppercase' },
  buttonMd: { fontSize: 16, fontWeight: '500', lineHeight: 20, letterSpacing: 0 },
  buttonSm: { fontSize: 14, fontWeight: '500', lineHeight: 18.06, letterSpacing: 0 },
  link: { fontSize: 14, fontWeight: '400', lineHeight: 20.02, letterSpacing: 0 },
  navLink: { fontSize: 16, fontWeight: '600', lineHeight: 20, letterSpacing: 0 },
} as const satisfies Record<string, TextStyle>;

export const Shadows = {
  raised: {
    boxShadow: '0 0 0 1px rgba(0,0,0,0.02), 0 2px 6px rgba(0,0,0,0.04), 0 4px 8px rgba(0,0,0,0.1)',
  } satisfies ViewStyle,
};

export const Overlay = {
  scrim: 'rgba(0, 0, 0, 0.50)',
  photoControl: 'rgba(0, 0, 0, 0.68)',
  photoLabel: 'rgba(0, 0, 0, 0.72)',
  photoUnavailable: 'rgba(0, 0, 0, 0.48)',
  photoBadge: 'rgba(0, 0, 0, 0.88)',
  photoBorder: 'rgba(0, 0, 0, 0.08)',
  lightText: 'rgba(255, 255, 255, 0.85)',
} as const;

export const ControlSize = {
  touch: 44,
  button: 48,
  input: 56,
  search: 64,
} as const;

export const MaxContentWidth = 430;
export const SheetCornerRadius = 24;

// The floating tab bar and its gaps above and below the pill.
export const TabBar = {
  height: 60,
  gap: Spacing.sm,
  space: 60 + Spacing.sm * 2,
} as const;
