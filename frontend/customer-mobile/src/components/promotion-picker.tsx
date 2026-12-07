/**
 * FILE: promotion-picker.tsx
 * VAI TRÒ: Component nhập mã khuyến mãi / voucher thành viên và tính báo giá sau giảm trên mobile.
 * LUỒNG NGHIỆP VỤ: Thuộc luồng checkout (nhúng trong app/checkout.tsx); đọc CartContext, gọi /api/public/orders/quote qua apiRequest, lưu mã vào AsyncStorage.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { Radius, Spacing } from '@/constants/theme';
import { useCart } from '@/context/cart-context';
import { useTheme } from '@/hooks/use-theme';
import { apiRequest } from '@/services/api-client';
import { formatVnd } from '@/utils/format';

export type OrderQuote = {
  subtotal: string;
  total: string;
  discountAmount: string;
  voucherCode: string | null;
};

export function PromotionPicker({
  onQuoteChange,
}: {
  onQuoteChange?: (quote: OrderQuote | null) => void;
}) {
  const theme = useTheme();
  const { items } = useCart();

  const [code, setCode] = useState('');
  const [manualInput, setManualInput] = useState('');
  const [quoting, setQuoting] = useState(false);
  const [quote, setQuote] = useState<OrderQuote | null>(null);
  const [error, setError] = useState('');
  const [quoteKey, setQuoteKey] = useState('');

  const body = JSON.stringify({
    items: items.map(item => ({ productId: item.productId, quantity: item.quantity })),
    voucherCode: code,
  });

  // Khôi phục mã voucher đã nhập trước đó (nếu có)
  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem('customer-promotion')
      .then(saved => {
        if (!active) return;
        const initialCode = saved?.trim() || '';
        setCode(initialCode);
        setManualInput(initialCode);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Gọi POST /api/public/orders/quote mỗi khi giỏ hoặc mã ưu đãi thay đổi
  useEffect(() => {
    const parsed = JSON.parse(body) as { items: unknown[]; voucherCode: string };
    if (!parsed.items.length) {
      setQuote(null);
      onQuoteChange?.(null);
      return;
    }
    const controller = new AbortController();
    setQuoting(true);
    void apiRequest<OrderQuote>('/api/public/orders/quote', {
      method: 'POST',
      body: parsed,
      signal: controller.signal,
    })
      .then(value => {
        if (!controller.signal.aborted) {
          void AsyncStorage.setItem(
            'customer-quote',
            JSON.stringify({ key: body, total: value.total }),
          ).catch(() => setError('Chưa lưu được giá xác nhận. Vui lòng thử lại.'));
          setQuote(value);
          setQuoteKey(body);
          setError('');
          onQuoteChange?.(value);
        }
      })
      .catch(err => {
        if (!controller.signal.aborted) {
          setQuote(null);
          onQuoteChange?.(null);
          setError(err instanceof Error ? err.message : 'Mã ưu đãi không hợp lệ hoặc không đủ điều kiện.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setQuoting(false);
      });
    return () => controller.abort();
  }, [body, onQuoteChange]);

  async function applyCode(value: string) {
    const normalized = value.trim().toUpperCase();
    try {
      await AsyncStorage.setItem('customer-promotion', normalized);
      setCode(normalized);
      setManualInput(normalized);
      setError('');
    } catch {
      setError('Chưa lưu được mã ưu đãi. Vui lòng thử lại.');
    }
  }

  const activeQuote = quote && quoteKey === body ? quote : null;

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.surface, borderColor: theme.border },
      ]}>
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <SymbolView
            name={{ ios: 'tag.fill', android: 'local_offer', web: 'local_offer' }}
            size={15}
            tintColor={theme.primary}
          />
          <Text style={[styles.title, { color: theme.text }]}>Mã khuyến mãi</Text>
        </View>
        {code ? (
          <Pressable onPress={() => void applyCode('')} hitSlop={8}>
            <Text style={[styles.clearText, { color: theme.primary }]}>Gỡ mã</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.inputRow}>
        <TextInput
          value={manualInput}
          onChangeText={setManualInput}
          placeholder="Nhập mã khuyến mãi / voucher…"
          placeholderTextColor={theme.textMuted}
          autoCapitalize="characters"
          returnKeyType="done"
          onSubmitEditing={() => void applyCode(manualInput)}
          style={[
            styles.codeInput,
            {
              color: theme.text,
              backgroundColor: theme.backgroundElement,
              borderColor: theme.border,
            },
          ]}
        />
        <Pressable
          onPress={() => void applyCode(manualInput)}
          disabled={!manualInput.trim() || quoting}
          style={({ pressed }) => [
            styles.applyBtn,
            {
              backgroundColor: theme.primary,
              opacity: !manualInput.trim() || quoting ? 0.45 : pressed ? 0.85 : 1,
            },
          ]}>
          {quoting ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Text style={styles.applyBtnText}>Áp dụng</Text>
          )}
        </Pressable>
      </View>

      {!!error && (
        <Text accessibilityLiveRegion="polite" style={[styles.errorText, { color: theme.dangerText }]}>
          {error}
        </Text>
      )}

      {activeQuote && Number(activeQuote.discountAmount) > 0 ? (
        <View style={[styles.appliedBanner, { backgroundColor: theme.primarySoft }]}>
          <Text style={[styles.appliedText, { color: theme.primary }]}>
            Đã áp dụng {activeQuote.voucherCode} · Giảm {formatVnd(activeQuote.discountAmount)}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: Spacing.base,
    gap: Spacing.sm,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  title: {
    fontSize: 14,
    fontWeight: '700',
  },
  clearText: {
    fontSize: 12,
    fontWeight: '600',
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  codeInput: {
    flex: 1,
    height: 40,
    borderRadius: Radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: Spacing.sm,
    fontSize: 13,
    fontWeight: '600',
  },
  applyBtn: {
    height: 40,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  applyBtnText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '700',
  },
  errorText: {
    fontSize: 12,
    fontWeight: '600',
  },
  appliedBanner: {
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 7,
  },
  appliedText: {
    fontSize: 12,
    fontWeight: '700',
  },
});
