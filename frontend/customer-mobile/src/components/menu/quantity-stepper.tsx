import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ControlSize, Radius, Spacing, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatQuantity, parseDecimal, roundQuantity } from '@/utils/format';

export interface QuantityStepperProps {
  quantity: number;
  available: string | number;
  unitSymbol: string;
  inStock?: boolean;
  size?: 'compact' | 'regular';
  collapseWhenZero?: boolean;
  showUnit?: boolean;
  onIncrement: () => void;
  onDecrement: () => void;
}

export function QuantityStepper({
  quantity,
  available,
  unitSymbol,
  inStock = true,
  size = 'compact',
  collapseWhenZero,
  showUnit = false,
  onIncrement,
  onDecrement,
}: QuantityStepperProps) {
  const theme = useTheme();
  const maxAvailable = roundQuantity(parseDecimal(available));
  const currentQty = roundQuantity(quantity);
  const shouldCollapse = (collapseWhenZero ?? size === 'compact') && currentQty <= 0;

  const canDecrement = currentQty > 0;
  const canIncrement = inStock && maxAvailable > 0 && currentQty < maxAvailable;
  const isRegular = size === 'regular';

  if (shouldCollapse) {
    return (
      <Pressable
        onPress={onIncrement}
        disabled={!canIncrement}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel="Thêm vào giỏ hàng"
        style={({ pressed }) => [
          styles.addOnlyButton,
          {
            backgroundColor: !canIncrement
              ? theme.primaryDisabled
              : pressed ? theme.primaryPressed : theme.primary,
          },
        ]}>
        <Text
          style={[
            styles.addOnlyIcon,
            { color: canIncrement ? theme.onPrimary : theme.mutedText },
          ]}>
          +
        </Text>
      </Pressable>
    );
  }

  return (
    <View
      style={[
        styles.stepperContainer,
        isRegular ? styles.regularContainer : styles.compactContainer,
        {
          backgroundColor: theme.primarySoft,
          borderColor: theme.border,
        },
      ]}>
      <Pressable
        onPress={onDecrement}
        disabled={!canDecrement}
        accessibilityRole="button"
        accessibilityLabel="Giảm số lượng"
        style={({ pressed }) => [
          styles.stepButton,
          isRegular ? styles.regularButton : styles.compactButton,
          {
            backgroundColor: theme.surface,
            opacity: !canDecrement ? 0.4 : pressed ? 0.75 : 1,
          },
        ]}>
        <Text style={[styles.stepSymbol, { color: theme.primary }]}>−</Text>
      </Pressable>

      <Text
        numberOfLines={1}
        style={[
          styles.valueText,
          isRegular ? styles.regularValueText : styles.compactValueText,
          { color: theme.text },
        ]}>
        {formatQuantity(currentQty)}
        {showUnit ? ` ${unitSymbol}` : ''}
      </Text>

      <Pressable
        onPress={onIncrement}
        disabled={!canIncrement}
        accessibilityRole="button"
        accessibilityLabel="Tăng số lượng"
        style={({ pressed }) => [
          styles.stepButton,
          isRegular ? styles.regularButton : styles.compactButton,
          {
            backgroundColor: canIncrement ? theme.primary : theme.mutedBg,
            opacity: !canIncrement ? 0.45 : pressed ? 0.82 : 1,
          },
        ]}>
        <Text
          style={[
            styles.stepSymbol,
            { color: canIncrement ? theme.onPrimary : theme.mutedText },
          ]}>
          +
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  addOnlyButton: {
    width: Spacing.xl,
    height: Spacing.xl,
    borderRadius: Radius.full,
    justifyContent: 'center',
    alignItems: 'center',
  },
  addOnlyIcon: {
    fontSize: 19,
    lineHeight: 21,
    fontWeight: '700',
  },
  stepperContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: Radius.full,
    borderWidth: 1,
  },
  compactContainer: {
    padding: Spacing.xxs,
    gap: Spacing.xs,
  },
  regularContainer: {
    padding: Spacing.xs,
    gap: Spacing.sm,
  },
  stepButton: {
    borderRadius: Radius.full,
    justifyContent: 'center',
    alignItems: 'center',
  },
  compactButton: {
    width: ControlSize.touch,
    height: ControlSize.touch,
  },
  regularButton: {
    width: ControlSize.touch,
    height: ControlSize.touch,
  },
  stepSymbol: {
    fontSize: 17,
    lineHeight: 19,
    fontWeight: '700',
  },
  valueText: {
    ...Typography.titleMd,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  compactValueText: {
    minWidth: 24,
    ...Typography.microLabel,
    paddingHorizontal: Spacing.xxs,
  },
  regularValueText: {
    minWidth: 54,
    ...Typography.titleSm,
    paddingHorizontal: Spacing.xs,
  },
});
