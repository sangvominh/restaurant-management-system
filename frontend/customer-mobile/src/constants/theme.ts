import '@/global.css';

import { Platform, type ViewStyle } from 'react-native';

/**
 * Bảng màu đồng bộ nhận diện thương hiệu với `frontend/customer-web` (bbqhouse — Smokehouse & Grill):
 * - Brand Terracotta: #A33F10 (hover/pressed #87320B, soft #FCEEE6)
 * - Hero Oak Charcoal: #2C1B12 -> #4A2D1D
 * - Warm Parchment Background: #F9F6F1, Surface: #FFFFFF, Border: #E8DFD3
 * - Warm Espresso Text: #1F1712, Muted: #6E6056 / #8A7A70
 */
export const Colors = {
  light: {
    text: '#1F1712',
    textSecondary: '#6E6056',
    textMuted: '#8A7A70',
    background: '#F9F6F1',
    backgroundElement: '#F3EDE4',
    backgroundSelected: '#F5E4D7',
    surface: '#FFFFFF',
    border: '#E8DFD3',
    heroBg: '#2C1B12',
    heroSurface: '#4A2D1D',
    primary: '#A33F10',
    primaryPressed: '#87320B',
    primarySoft: '#FCEEE6',
    accent: '#C94E16',
    accentSoft: '#FFF2E5',
    onPrimary: '#FFFFFF',
    successBg: '#EAF5EE',
    successText: '#1F6E43',
    warningBg: '#FEF3E2',
    warningText: '#9A4D0A',
    dangerBg: '#FDECE8',
    dangerText: '#9E2F1E',
    mutedBg: '#EFE8DF',
    mutedText: '#8A7A70',
  },
  dark: {
    text: '#FFF8F1',
    textSecondary: '#D4C3B5',
    textMuted: '#9E8D80',
    background: '#18110D',
    backgroundElement: '#241A14',
    backgroundSelected: '#36251C',
    surface: '#211712',
    border: '#382920',
    heroBg: '#2C1B12',
    heroSurface: '#4A2D1D',
    primary: '#C94E16',
    primaryPressed: '#A33F10',
    primarySoft: '#382015',
    accent: '#E06B32',
    accentSoft: '#362216',
    onPrimary: '#FFFFFF',
    successBg: '#192E22',
    successText: '#6AD095',
    warningBg: '#362512',
    warningText: '#F3BA52',
    dangerBg: '#381C19',
    dangerText: '#F2847B',
    mutedBg: '#2B201A',
    mutedText: '#9E8D80',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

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
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const Radius = {
  sm: 8,
  md: 14,
  lg: 18,
  xl: 24,
  pill: 999,
} as const;

export const Shadows: Record<'card' | 'elevated' | 'floating', ViewStyle> = {
  card: Platform.select<ViewStyle>({
    ios: {
      shadowColor: '#1F1712',
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: 0.05,
      shadowRadius: 10,
    },
    android: {
      elevation: 2,
    },
    default: {
      boxShadow: '0 2px 10px rgba(31, 23, 18, 0.05)',
    } as ViewStyle,
  }),
  elevated: Platform.select<ViewStyle>({
    ios: {
      shadowColor: '#1F1712',
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.1,
      shadowRadius: 18,
    },
    android: {
      elevation: 5,
    },
    default: {
      boxShadow: '0 8px 24px rgba(31, 23, 18, 0.10)',
    } as ViewStyle,
  }),
  floating: Platform.select<ViewStyle>({
    ios: {
      shadowColor: '#1F1712',
      shadowOffset: { width: 0, height: 10 },
      shadowOpacity: 0.22,
      shadowRadius: 20,
    },
    android: {
      elevation: 10,
    },
    default: {
      boxShadow: '0 12px 28px rgba(31, 23, 18, 0.24)',
    } as ViewStyle,
  }),
};

export const BottomTabInset = Platform.select({ ios: 50, android: 76, default: 68 }) ?? 68;
export const MaxContentWidth = 460;
