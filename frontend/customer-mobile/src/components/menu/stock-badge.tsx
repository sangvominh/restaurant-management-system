import { StyleSheet, Text, View } from 'react-native';

import { Radius, Spacing, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatQuantity, isLowStock, parseDecimal } from '@/utils/format';

export interface StockBadgeProps {
  available: string | number;
  unitSymbol: string;
  inStock: boolean;
  compact?: boolean;
}

export function StockBadge({
  available,
  unitSymbol,
  inStock,
  compact = false,
}: StockBadgeProps) {
  const theme = useTheme();
  const qty = parseDecimal(available);

  if (!inStock || qty <= 0) {
    return (
      <View style={[styles.badge, { backgroundColor: theme.mutedBg }]}>
        <Text style={[styles.label, { color: theme.mutedText }]}>Tạm hết</Text>
      </View>
    );
  }

  if (isLowStock(unitSymbol, qty)) {
    const formattedQty = `${formatQuantity(qty)} ${unitSymbol}`;
    return (
      <View style={[styles.badge, { backgroundColor: theme.warningBg }]}>
        <Text style={[styles.label, { color: theme.warningText }]}>
          {compact ? 'Sắp hết' : `Sắp hết · còn ${formattedQty}`}
        </Text>
      </View>
    );
  }

  return null;
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xxs,
    borderRadius: Radius.sm,
  },
  label: {
    ...Typography.badge,
  },
});
