/**
 * FILE: cart-item-card.tsx
 * VAI TRÒ: Component hiển thị 1 dòng món ăn trong giỏ hàng trên mobile (ảnh, tên, tăng/giảm số lượng, sửa ghi chú inline, xóa món và cảnh báo tồn kho).
 * LUỒNG NGHIỆP VỤ: Thuộc luồng giỏ hàng; được render bởi app/cart.tsx, nhận các callback thao tác từ CartContext.
 */

import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { DishThumbnail } from '@/components/menu/dish-thumbnail';
import { QuantityStepper } from '@/components/menu/quantity-stepper';
import { useTheme } from '@/hooks/use-theme';
import type { CartItem, CartStockIssue } from '@/types/menu';
import {
  MAX_ITEM_NOTE_LENGTH,
  calculateLineTotal,
  formatQuantity,
  formatVnd,
  isWeightOrVolumeUnit,
} from '@/utils/format';

export interface CartItemCardProps {
  item: CartItem;
  stockIssue?: CartStockIssue;
  onOpenDetail: (productId: string) => void;
  onIncrement: (productId: string) => void;
  onDecrement: (productId: string) => void;
  onChangeNote: (productId: string, note: string) => void;
  onRemove: (productId: string) => void;
}

/**
 * Component thẻ món ăn trong giỏ hàng: hiển thị thành tiền dòng, nút tăng/giảm số lượng, ô nhập ghi chú và cảnh báo nếu món hết/vượt tồn kho.
 */
export function CartItemCard({
  item,
  stockIssue,
  onOpenDetail,
  onIncrement,
  onDecrement,
  onChangeNote,
  onRemove,
}: CartItemCardProps) {
  const theme = useTheme();
  const [editingNote, setEditingNote] = useState(false);

  const lineTotal = calculateLineTotal(item.unitPrice, item.quantity);
  const showUnitInStepper = isWeightOrVolumeUnit(item.unitSymbol);

  return (
    <View style={styles.item}>
      <View style={styles.row}>
        <Pressable onPress={() => onOpenDetail(item.productId)} accessibilityRole="button" accessibilityLabel={`Xem ${item.name}`}>
          <DishThumbnail name={item.name} code={item.code} categoryName={item.categoryName} imageUrl={item.imageUrl}
            inStock={item.inStock} size={55} />
        </Pressable>
        <View style={styles.copy}>
          <Pressable onPress={() => onOpenDetail(item.productId)} accessibilityRole="button">
            <Text style={[styles.strong, { color: theme.text }]}>{item.name}</Text>
          </Pressable>
          <Pressable onPress={() => setEditingNote(true)} accessibilityRole="button">
            <Text style={[styles.note, { color: theme.textMuted }]}>{item.note || 'Thêm ghi chú'}</Text>
          </Pressable>
          <View style={styles.quantity}>
            <QuantityStepper quantity={item.quantity} available={item.available} unitSymbol={item.unitSymbol}
              inStock={item.inStock} size="compact" collapseWhenZero={false} showUnit={showUnitInStepper}
              onIncrement={() => onIncrement(item.productId)} onDecrement={() => onDecrement(item.productId)} />
          </View>
        </View>
        <View style={styles.amount}>
          <Text style={[styles.strong, { color: theme.text }]}>{formatVnd(lineTotal)}</Text>
          <Pressable onPress={() => onRemove(item.productId)} accessibilityRole="button" accessibilityLabel={`Xóa ${item.name}`}>
            <Text style={[styles.note, { color: theme.dangerText }]}>Xoá</Text>
          </Pressable>
        </View>
      </View>
      {editingNote && <View style={styles.row}>
        <TextInput autoFocus value={item.note} onChangeText={value => onChangeNote(item.productId, value)}
          maxLength={MAX_ITEM_NOTE_LENGTH} onSubmitEditing={() => setEditingNote(false)} returnKeyType="done"
          accessibilityLabel={`Ghi chú cho ${item.name}`} placeholder="Ghi chú cho món"
          placeholderTextColor={theme.textMuted}
          style={[styles.input, { color: theme.text, backgroundColor: theme.background, borderColor: theme.border }]} />
        <Pressable onPress={() => setEditingNote(false)} accessibilityRole="button">
          <Text style={[styles.strong, { color: theme.accent }]}>Xong</Text>
        </Pressable>
      </View>}
      {stockIssue && <Text accessibilityLiveRegion="polite" style={[styles.note, { color: theme.dangerText }]}>
        {stockIssue.reason === 'EXCEEDS_AVAILABLE'
          ? `Tại quầy còn ${formatQuantity(stockIssue.availableQuantity)} ${item.unitSymbol}.`
          : 'Món này vừa tạm hết tại quầy.'}
      </Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  item: { paddingTop: 20, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  copy: { flex: 1, minWidth: 0, gap: 4 },
  strong: { fontSize: 11, lineHeight: 15, fontWeight: '700' },
  note: { fontSize: 10, lineHeight: 14 },
  quantity: { alignSelf: 'flex-start', marginTop: 4 },
  amount: { alignItems: 'flex-end', gap: 6 },
  input: { flex: 1, minWidth: 0, fontSize: 11, borderWidth: 1, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 5 },
});
