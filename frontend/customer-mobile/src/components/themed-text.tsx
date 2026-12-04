import { Platform, StyleSheet, Text, type TextProps } from 'react-native';

import { AirbnbColors, Fonts, ThemeColor, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type ThemedTextProps = TextProps & {
  type?: 'default' | 'title' | 'small' | 'smallBold' | 'subtitle' | 'link' | 'linkPrimary' | 'code';
  themeColor?: ThemeColor;
};

export function ThemedText({ style, type = 'default', themeColor, ...rest }: ThemedTextProps) {
  const theme = useTheme();

  return <Text style={[{ color: theme[themeColor ?? 'text'] }, styles[type], style]} {...rest} />;
}

const styles = StyleSheet.create({
  small: {
    ...Typography.caption,
  },
  smallBold: {
    ...Typography.titleMd,
  },
  default: {
    ...Typography.bodyMd,
  },
  title: {
    ...Typography.displayXl,
  },
  subtitle: {
    ...Typography.displaySm,
  },
  link: {
    ...Typography.link,
  },
  linkPrimary: {
    ...Typography.link,
    color: AirbnbColors.primaryActive,
  },
  code: {
    fontFamily: Fonts.mono,
    fontWeight: Platform.select({ android: 700 }) ?? 500,
    fontSize: 12,
  },
});
