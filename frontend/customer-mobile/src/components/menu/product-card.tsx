import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ControlSize, Radius, Spacing, Typography } from '@/constants/theme';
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
  const isSoldOut = !product.inStock;

  return (
    <View
      style={[
        styles.row,
        quantityInCart > 0 && styles.rowWithQuantity,
        isSoldOut && [styles.rowSealed, { backgroundColor: theme.backgroundElement }],
      ]}>
      <Pressable
        onPress={() => onPress(product)}
        accessibilityRole="button"
        accessibilityLabel={
          isSoldOut ? `${product.name} — Tạm hết` : `Xem chi tiết món ${product.name}`
        }
        style={({ pressed }) => [
          styles.dish,
          pressed && { backgroundColor: 'rgba(0,0,0,0.03)', borderRadius: Radius.md },
        ]}>
        <DishThumbnail
          name={product.name}
          code={product.code}
          categoryName={product.category.name}
          imageUrl={product.imageUrl}
          inStock={product.inStock}
          showSoldOutBadge={false}
          size={62}
        />
        <View style={styles.meta}>
          <Text numberOfLines={2} style={[styles.name, { color: theme.ink }]}>
            {product.name}
          </Text>
          <Text style={[styles.price, { color: theme.ink }]}>
            {formatVnd(product.sellingPrice)}
            <Text style={[Typography.captionSm, { color: theme.muted }]}>
              {' / '}{product.unit.symbol}
            </Text>
          </Text>
          {!isSoldOut ? (
            <StockBadge
              available={product.available}
              unitSymbol={product.unit.symbol}
              inStock={product.inStock}
              compact
            />
          ) : null}
        </View>
      </Pressable>

      {isSoldOut ? (
        <View style={[styles.sealedBadge, { borderColor: theme.border, backgroundColor: theme.surface }]}>
          <Text style={[styles.sealedBadgeText, { color: theme.textMuted }]}>Tạm hết</Text>
        </View>
      ) : (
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
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 76,
    paddingVertical: 8,
    paddingLeft: Spacing.sm,
    paddingRight: 6,
    gap: Spacing.xs,
  },
  rowWithQuantity: {
    flexDirection: 'column',
    alignItems: 'stretch',
  },
  rowSealed: {
    opacity: 0.46,
  },
  sealedBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    alignSelf: 'center',
  },
  sealedBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  dish: {
    flexGrow: 1,
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  meta: {
    flex: 1,
    gap: 3,
    alignItems: 'flex-start',
  },
  name: {
    fontSize: 13,
    lineHeight: 17,
    fontWeight: '600',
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
