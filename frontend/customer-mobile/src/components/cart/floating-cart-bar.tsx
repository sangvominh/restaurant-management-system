import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AirbnbColors, ControlSize, Radius, Shadows, Spacing, Typography } from '@/constants/theme';
import { useCart } from '@/context/cart-context';
import { useTheme } from '@/hooks/use-theme';
import { formatVnd } from '@/utils/format';

export interface FloatingCartBarProps {
  onPress: () => void;
}

export function FloatingCartBar({ onPress }: FloatingCartBarProps) {
  const theme = useTheme();
  const { lineCount, subtotal, hasStockIssues } = useCart();

  if (lineCount === 0) {
    return null;
  }

  const contextSubtitle = hasStockIssues
    ? 'Kiểm tra lại số lượng tồn kho'
    : 'Giỏ hàng của bạn';

  return (
    <View style={styles.wrapper}>
      <View style={[styles.bar, Shadows.raised, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <View style={styles.leftSection}>
          <View style={[styles.countBadge, { backgroundColor: theme.primarySoft }]}>
            <SymbolView name={{ ios: 'bag', android: 'shopping_bag', web: 'shopping_bag' }} size={22} tintColor={theme.primary} />
            <Text style={[styles.countText, { color: theme.text }]}>{lineCount}</Text>
          </View>
          <View style={styles.metaColumn}>
            <Text numberOfLines={1} style={[Typography.captionSm, { color: hasStockIssues ? theme.dangerText : theme.textMuted }]}>
              {contextSubtitle}
            </Text>
            <Text style={[styles.totalText, { color: theme.ink }]}>{formatVnd(subtotal)}</Text>
          </View>
        </View>

        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={`Xem giỏ hàng gồm ${lineCount} món, tạm tính ${formatVnd(subtotal)}`}
          style={({ pressed }) => [
            styles.rightPill,
            { backgroundColor: pressed ? theme.primaryPressed : theme.primary },
          ]}>
          <Text style={styles.buttonText}>Xem giỏ</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    paddingHorizontal: Spacing.base,
    paddingBottom: Spacing.sm,
    paddingTop: Spacing.xs,
  },
  bar: {
    minHeight: 62,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.sm,
    borderRadius: Radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    gap: Spacing.sm,
  },
  leftSection: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    flex: 1,
  },
  countBadge: {
    minWidth: Spacing.xl,
    minHeight: Spacing.xl,
    paddingHorizontal: Spacing.xs,
    borderRadius: Radius.full,
    width: 45,
    height: 45,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countText: {
    ...Typography.badge,
    position: 'absolute',
    right: 0,
    top: 0,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: '#ffedd5',
    fontVariant: ['tabular-nums'],
  },
  metaColumn: {
    flex: 1,
    minWidth: 0,
  },
  rightPill: {
    minHeight: ControlSize.touch,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.full,
  },
  totalText: {
    ...Typography.titleMd,
    fontVariant: ['tabular-nums'],
  },
  buttonText: {
    ...Typography.buttonSm,
    color: AirbnbColors.onPrimary,
  },
});
