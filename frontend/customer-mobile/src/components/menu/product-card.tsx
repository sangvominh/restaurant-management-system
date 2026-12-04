import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ControlSize, Spacing, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { MenuProduct } from '@/types/menu';
import { formatVnd, isWeightOrVolumeUnit } from '@/utils/format';

import { DishThumbnail } from './dish-thumbnail';
import { QuantityStepper } from './quantity-stepper';
import { StockBadge } from './stock-badge';

export interface ProductCardProps {
  product: MenuProduct;
  quantityInCart: number;
  onPress: (product: MenuProduct) => void;
  onIncrement: (product: MenuProduct) => void;
  onDecrement: (product: MenuProduct) => void;
}

export function ProductCard({
  product,
  quantityInCart,
  onPress,
  onIncrement,
  onDecrement,
}: ProductCardProps) {
  const theme = useTheme();
  const showUnitInStepper = isWeightOrVolumeUnit(product.unit.symbol);

  return (
    <View style={[styles.row, quantityInCart > 0 && styles.rowWithQuantity]}>
      <Pressable
        onPress={() => onPress(product)}
        accessibilityRole="button"
        accessibilityLabel={`Xem chi tiết món ${product.name}`}
        style={({ pressed }) => [styles.dish, pressed && { opacity: 0.75 }]}>
        <DishThumbnail
          name={product.name}
          code={product.code}
          categoryName={product.category.name}
          imageUrl={product.imageUrl}
          inStock={product.inStock}
          size={72}
        />
        <View style={styles.meta}>
          <Text numberOfLines={2} style={[Typography.caption, { color: theme.ink }]}>
            {product.name}
          </Text>
          <Text style={[styles.price, { color: theme.ink }]}>
            {formatVnd(product.sellingPrice)}
            <Text style={[Typography.captionSm, { color: theme.muted }]}>
              {' / '}{product.unit.symbol}
            </Text>
          </Text>
          <StockBadge
            available={product.available}
            unitSymbol={product.unit.symbol}
            inStock={product.inStock}
            compact
          />
        </View>
      </Pressable>

      <View style={[styles.quantity, quantityInCart > 0 && styles.expandedQuantity]}>
        <QuantityStepper
          quantity={quantityInCart}
          available={product.available}
          unitSymbol={product.unit.symbol}
          inStock={product.inStock}
          size="compact"
          showUnit={showUnitInStepper}
          onIncrement={() => onIncrement(product)}
          onDecrement={() => onDecrement(product)}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 88,
    paddingVertical: Spacing.sm,
    paddingLeft: Spacing.sm,
    paddingRight: Spacing.xs,
    gap: Spacing.xs,
  },
  rowWithQuantity: {
    flexDirection: 'column',
    alignItems: 'stretch',
  },
  dish: {
    flexGrow: 1,
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  meta: {
    flex: 1,
    gap: Spacing.xs,
    alignItems: 'flex-start',
  },
  quantity: {
    minWidth: ControlSize.touch,
    minHeight: ControlSize.touch,
    justifyContent: 'center',
    alignItems: 'center',
  },
  expandedQuantity: {
    alignSelf: 'flex-end',
  },
  price: {
    fontSize: 12,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
});
