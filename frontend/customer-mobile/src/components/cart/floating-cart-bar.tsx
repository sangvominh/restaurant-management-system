import { SymbolView } from 'expo-symbols';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { AirbnbColors, Radius, Shadows, Spacing, Typography } from '@/constants/theme';
import { useCart } from '@/context/cart-context';
import { useTheme } from '@/hooks/use-theme';
import { formatVnd } from '@/utils/format';

export interface FloatingCartBarProps {
  onPress: () => void;
  embedded?: boolean;
}

export function FloatingCartBar({ onPress, embedded = false }: FloatingCartBarProps) {
  const theme = useTheme();
  const { lineCount, subtotal, hasStockIssues } = useCart();

  if (lineCount === 0) {
    return null;
  }

  const content = (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Xem giỏ hàng gồm ${lineCount} món, tạm tính ${formatVnd(subtotal)}`}
      style={({ pressed }) => [
        embedded
          ? styles.embeddedBar
          : [styles.bar, Shadows.raised, { backgroundColor: theme.surface, borderColor: theme.border }],
        pressed && { opacity: 0.92 },
      ]}>
      <View style={styles.leftSection}>
        <View style={styles.iconWrap}>
          <SymbolView
            name={{ ios: 'bag.fill', android: 'shopping_bag', web: 'shopping_bag' }}
            size={19}
            tintColor={theme.primary}
          />
          <View style={[styles.countPill, { backgroundColor: theme.primary }]}>
            <Text style={styles.countText}>{lineCount}</Text>
          </View>
        </View>
        <View style={styles.metaColumn}>
          <Text style={[styles.totalText, { color: '#111111' }]}>{formatVnd(subtotal)}</Text>
          {hasStockIssues ? (
            <Text numberOfLines={1} style={[Typography.captionSm, { color: theme.dangerText }]}>
              Kiểm tra lại tồn kho
            </Text>
          ) : null}
        </View>
      </View>

      {embedded ? (
        <View style={styles.inlineAction}>
          <Text style={[styles.inlineActionText, { color: theme.primary }]}>Xem giỏ</Text>
          <SymbolView
            name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }}
            size={13}
            tintColor={theme.primary}
          />
        </View>
      ) : (
        <View style={[styles.rightPill, { backgroundColor: theme.primary }]}>
          <Text style={styles.buttonText}>Xem giỏ</Text>
        </View>
      )}
    </Pressable>
  );

  if (embedded) {
    return content;
  }

  return <View style={styles.wrapper}>{content}</View>;
}

const styles = StyleSheet.create({
  wrapper: {
    paddingHorizontal: Spacing.md,
    paddingBottom: Spacing.xs,
    paddingTop: Spacing.xs,
  },
  bar: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    borderRadius: Radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    gap: Spacing.sm,
  },
  embeddedBar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.base,
    paddingVertical: 8,
    backgroundColor: 'rgba(255,255,255,0.52)',
    gap: Spacing.sm,
  },
  inlineAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  inlineActionText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  leftSection: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    flex: 1,
  },
  iconWrap: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countPill: {
    position: 'absolute',
    right: -4,
    top: -2,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 3,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countText: {
    color: '#fff',
    fontSize: 9.5,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  metaColumn: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
    alignItems: 'flex-start',
  },
  totalChip: {
    backgroundColor: 'rgba(255,255,255,0.78)',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: Radius.full,
  },
  rightPill: {
    minHeight: 38,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.full,
  },
  totalText: {
    fontSize: 15,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  buttonText: {
    fontSize: 13,
    fontWeight: '700',
    color: AirbnbColors.onPrimary,
  },
});
