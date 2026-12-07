/**
 * FILE: checkout.tsx
 * VAI TRÒ: Màn hình xác nhận và gửi đơn đặt món trên mobile (kiểm tra thông tin liên hệ, đối chiếu giá/tồn kho lần cuối, chống gửi trùng đơn và điều hướng sang theo dõi đơn).
 * LUỒNG NGHIỆP VỤ: Thuộc luồng đặt món (Giỏ hàng -> Checkout -> Theo dõi đơn); sử dụng CartContext, gọi getMenuProducts (services/menu-api.ts) và submitOrder, rememberOrder (services/order-api.ts).
 */

import { router } from 'expo-router';
import { PromotionPicker, type OrderQuote } from '@/components/promotion-picker';
import { getMemberToken } from '@/services/member-storage';
import { SymbolView } from 'expo-symbols';
import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ApiError } from '@/services/api-client';
import { getMenuProducts } from '@/services/menu-api';
import { rememberOrder, submitOrder } from '@/services/order-api';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { AirbnbColors, ControlSize, Radius, Shadows, Spacing, Typography } from '@/constants/theme';
import { useCart } from '@/context/cart-context';
import { useTheme } from '@/hooks/use-theme';
import {
  calculateLineTotal,
  cleanDisplayLabel,
  formatQuantity,
  formatVnd,
} from '@/utils/format';

/**
 * Component màn hình Xác nhận đặt món (CheckoutScreen): hiển thị tóm tắt món, chọn khuyến mãi, nhập liên hệ và gửi đơn lên hệ thống.
 */
export default function CheckoutScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  // Gọi useCart (context/cart-context.tsx) lấy danh sách món, bàn ăn, ghi chú, tổng tạm tính và các hàm đóng gói/xóa/đồng bộ giỏ
  const { items, selectedTable, orderNote, subtotal, toOrderDraftPayload, clearCart, syncWithMenuProducts } = useCart();
  // Chuẩn bị sẵn payload đơn hàng từ giỏ hàng hiện tại bằng toOrderDraftPayload (context/cart-context.tsx)
  const draftPayload = toOrderDraftPayload();
  // State lưu tên/SĐT khách nhập, trạng thái đang gửi, cờ bất định (uncertain: không chắc server đã nhận chưa), lỗi và khóa chống bấm đúp
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [quote, setQuote] = useState<OrderQuote | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [error, setError] = useState('');
  const submitLock = useRef(false);

  const discountAmount = quote ? Number(quote.discountAmount || 0) : 0;
  const finalTotal = quote ? Number(quote.total || subtotal) : subtotal;

  /**
   * Xử lý gửi đơn hàng có khóa chống bấm đúp (submitLock) và bảo vệ chống trùng đơn khi mất mạng giữa chừng.
   */
  async function handleSubmit() {
    // Chặn nếu đang gửi, giỏ trống hoặc trạng thái mạng trước đó không rõ ràng (tránh gửi trùng 2 đơn)
    if (submitLock.current || !items.length || uncertain) return;
    submitLock.current = true;
    setSubmitting(true); setError('');
    // Biến theo dõi: posted = đã gửi POST lên server, accepted = server đã trả về đơn thành công
    let posted = false;
    let accepted = false;
    try {
      // Bước 1: Nếu đặt mang đi (!selectedTable), không nhập tên/SĐT và chưa đăng nhập (getMemberToken từ services/member-storage.ts) thì báo lỗi
      if (!selectedTable && !customerName.trim() && !customerPhone.trim() && !await getMemberToken()) {
        throw new Error('Đơn mang đi cần tên hoặc số điện thoại để nhân viên liên hệ.');
      }
      // Bước 2: [REALTIME-SYNC] Gọi getMenuProducts (services/menu-api.ts) lấy giá & tồn kho mới nhất để đối chiếu trước khi gửi đơn
      const products = await getMenuProducts();
      const priceChanged = items.some(item => {
        const product = products.find(p => p.id === item.productId);
        return product && Number(product.sellingPrice) !== Number(item.unitPrice);
      });
      // Đồng bộ lại vào giỏ bằng syncWithMenuProducts (context/cart-context.tsx); nếu có món hết hàng hoặc giá vừa đổi thì dừng lại cho khách xem
      const issues = syncWithMenuProducts(products);
      if (issues.length) throw new Error('Có món hết hàng hoặc không đủ số lượng. Vui lòng quay lại sửa giỏ hàng.');
      if (priceChanged) throw new Error('Giá món vừa thay đổi. Hãy xem lại tổng tiền rồi xác nhận gửi đơn.');
      // Bước 3: Gọi submitOrder (services/order-api.ts) gửi đơn lên backend, lưu lịch sử qua rememberOrder, xóa giỏ và chuyển sang màn Theo dõi đơn
      posted = true;
      const order = await submitOrder({ ...draftPayload,
        ...(customerName.trim() ? { customerName: customerName.trim() } : {}),
        ...(customerPhone.trim() ? { customerPhone: customerPhone.trim() } : {}),
      });
      accepted = true;
      // Lưu đơn vào lịch sử máy qua rememberOrder (services/order-api.ts); nếu lỗi lưu máy cũng không làm hỏng đơn đã được server chấp nhận
      await rememberOrder(order).catch(() => {});
      clearCart();
      router.replace({ pathname: '/orders', params: { code: order.code } });
    } catch (cause) {
      // Nếu đã gửi POST (posted === true) mà gặp lỗi mạng hoặc lỗi 5xx -> bật cờ uncertain khóa nút gửi lại để tránh khách tạo trùng đơn
      if (posted && cause instanceof ApiError && (cause.isNetworkError || cause.statusCode >= 500)) {
        setUncertain(true);
        setError('Chưa xác định được nhà hàng đã nhận đơn chưa. Vui lòng hỏi nhân viên trước khi gửi lại để tránh trùng đơn.');
      } else setError(cause instanceof Error ? cause.message : 'Không gửi được đơn. Vui lòng thử lại.');
    } finally {
      // Chỉ mở khóa submitLock nếu đơn chưa được server xác nhận thành công
      if (!accepted) submitLock.current = false;
      setSubmitting(false);
    }
  }

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <SafeAreaView edges={['top']} style={styles.topSafe}>
        <View
          style={[
            styles.headerBar,
            { backgroundColor: theme.surface, borderBottomColor: theme.border },
          ]}>
          <Pressable
            disabled={submitting}
            onPress={() => router.replace('/cart')}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Quay lại giỏ hàng"
            style={[styles.backCircle, { backgroundColor: theme.backgroundElement }]}>
            <SymbolView
              name={{ ios: 'arrow.left', android: 'arrow_back', web: 'arrow_back' }}
              size={18}
              tintColor={theme.text}
            />
          </Pressable>

          <Text style={[styles.headerTitle, { color: theme.text }]}>
            Xác nhận đặt món
          </Text>

          <View style={styles.headerSpacer} />
        </View>
      </SafeAreaView>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.screen}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.content}>
        <View
          style={[
            styles.card,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}>
          <View style={styles.metaRow}>
            <Text style={[styles.metaLabel, { color: theme.textSecondary }]}>
              Hình thức dùng bữa
            </Text>
            <Text style={[styles.metaValue, { color: theme.text }]}>
              {selectedTable
                ? `Tại Bàn ${cleanDisplayLabel(selectedTable.name)}${cleanDisplayLabel(selectedTable.area) ? ` (${cleanDisplayLabel(selectedTable.area)})` : ''}`
                : 'Đặt mang đi'}
            </Text>
          </View>

          <View style={[styles.divider, { backgroundColor: theme.border }]} />

          <Text style={[styles.sectionTitle, { color: theme.text }]}>
            Chi tiết món ({draftPayload.items.length})
          </Text>

          <View style={styles.itemsList}>
            {items.map(line => (
              <View key={line.productId} style={styles.itemRow}>
                <View style={styles.itemLeft}>
                  <Text style={[styles.itemName, { color: theme.text }]}>
                    {line.name}
                  </Text>
                  <Text style={[styles.itemMeta, { color: theme.textSecondary }]}>
                    {formatQuantity(line.quantity)} {line.unitSymbol}
                    {line.note.trim() ? ` · ${line.note.trim()}` : ''}
                  </Text>
                </View>
                <Text style={[styles.itemPrice, { color: theme.text }]}>
                  {formatVnd(calculateLineTotal(line.unitPrice, line.quantity))}
                </Text>
              </View>
            ))}
          </View>

          {orderNote.trim() ? (
            <>
              <View style={[styles.divider, { backgroundColor: theme.border }]} />
              <View style={styles.noteBlock}>
                <Text style={[styles.metaLabel, { color: theme.textSecondary }]}>
                  Ghi chú đơn hàng
                </Text>
                <Text style={[styles.noteValue, { color: theme.text }]}>
                  {orderNote.trim()}
                </Text>
              </View>
            </>
          ) : null}
        </View>

        <PromotionPicker onQuoteChange={setQuote} />

        {/* Thông tin liên hệ */}
        <View
          style={[
            styles.card,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>
            Thông tin liên hệ {!selectedTable ? '(bắt buộc khi mang đi)' : '(tùy chọn)'}
          </Text>
          <TextInput
            accessibilityLabel="Tên khách hàng"
            placeholder="Tên của bạn"
            placeholderTextColor={theme.textMuted}
            value={customerName}
            onChangeText={setCustomerName}
            maxLength={100}
            editable={!submitting}
            style={[
              styles.fieldInput,
              {
                color: theme.text,
                backgroundColor: theme.backgroundElement,
                borderColor: theme.border,
              },
            ]}
          />
          <TextInput
            accessibilityLabel="Số điện thoại"
            placeholder="Số điện thoại liên hệ"
            placeholderTextColor={theme.textMuted}
            value={customerPhone}
            onChangeText={setCustomerPhone}
            maxLength={20}
            keyboardType="phone-pad"
            editable={!submitting}
            style={[
              styles.fieldInput,
              {
                color: theme.text,
                backgroundColor: theme.backgroundElement,
                borderColor: theme.border,
              },
            ]}
          />
        </View>

        {/* Tóm tắt thanh toán */}
        <View
          style={[
            styles.card,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>
            Chi tiết thanh toán
          </Text>
          <View style={styles.metaRow}>
            <Text style={[styles.metaLabel, { color: theme.textSecondary }]}>Tạm tính</Text>
            <Text style={[styles.metaValue, { color: theme.text }]}>{formatVnd(subtotal)}</Text>
          </View>
          {discountAmount > 0 ? (
            <View style={styles.metaRow}>
              <Text style={[styles.metaLabel, { color: theme.textSecondary }]}>
                Ưu đãi {quote?.voucherCode ? `(${quote.voucherCode})` : ''}
              </Text>
              <Text style={[styles.metaValue, { color: theme.primary }]}>
                -{formatVnd(discountAmount)}
              </Text>
            </View>
          ) : null}
          <View style={[styles.divider, { backgroundColor: theme.border }]} />
          <View style={styles.totalRow}>
            <Text style={[styles.totalLabel, { color: theme.text }]}>Tổng thanh toán</Text>
            <Text style={[styles.totalValue, { color: theme.primary }]}>
              {formatVnd(finalTotal)}
            </Text>
          </View>
          <Text style={[styles.paymentNote, { color: theme.textSecondary }]}>
            Thanh toán trực tiếp tại quầy hoặc khi nhận món (Tiền mặt · Chuyển khoản).
          </Text>
        </View>

        {!items.length && (
          <Text style={{ color: theme.textMuted }}>
            Giỏ hàng đang trống. Hãy chọn món trước khi gửi đơn.
          </Text>
        )}
        {!!error && (
          <View style={[styles.noticeBox, { backgroundColor: theme.primarySoft, borderColor: theme.dangerText }]}>
            <Text accessibilityRole="alert" style={[styles.noticeText, { color: theme.dangerText }]}>
              {error}
            </Text>
          </View>
        )}
      </ScrollView>

      <View
        style={[
          styles.footerBar,
          Shadows.raised,
          {
            backgroundColor: theme.translucentSurface,
            borderTopColor: theme.border,
            paddingBottom: insets.bottom + Spacing.md,
          },
        ]}>
        <Pressable
          disabled={submitting}
          onPress={() => router.replace('/')}
          style={({ pressed }) => [
            styles.secondaryBtn,
            { borderColor: theme.border, opacity: pressed ? 0.85 : 1 },
          ]}>
          <Text style={[styles.secondaryBtnText, { color: theme.text }]}>
            Về thực đơn
          </Text>
        </Pressable>

        <Pressable
          onPress={() => void handleSubmit()}
          disabled={submitting || !items.length || uncertain}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.primaryBtn,
            { backgroundColor: theme.primary, opacity: submitting || !items.length || uncertain ? 0.5 : pressed ? 0.88 : 1 },
          ]}>
          {submitting ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.primaryBtnText}>
              Gửi đơn · {formatVnd(finalTotal)}
            </Text>
          )}
        </Pressable>
      </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  fieldInput: {
    height: 42,
    borderRadius: Radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: Spacing.md,
    fontSize: 14,
  },
  paymentNote: {
    fontSize: 12,
    lineHeight: 17,
  },
  topSafe: {
    zIndex: 10,
  },
  headerBar: {
    height: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.base,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backCircle: {
    width: 36,
    height: 36,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    ...Typography.titleMd,
  },
  headerSpacer: {
    width: 36,
  },
  content: {
    padding: Spacing.base,
    gap: Spacing.md,
    paddingBottom: Spacing.lg,
  },
  card: {
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: Spacing.base,
    gap: Spacing.md,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: Spacing.md,
  },
  metaLabel: {
    ...Typography.caption,
  },
  metaValue: {
    ...Typography.caption,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    width: '100%',
  },
  sectionTitle: {
    ...Typography.titleMd,
  },
  itemsList: {
    gap: Spacing.sm,
  },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: Spacing.md,
  },
  itemLeft: {
    flex: 1,
    gap: Spacing.xxs,
  },
  itemName: {
    ...Typography.caption,
  },
  itemMeta: {
    ...Typography.captionSm,
  },
  itemPrice: {
    ...Typography.caption,
    fontVariant: ['tabular-nums'],
  },
  noteBlock: {
    gap: Spacing.xs,
  },
  noteValue: {
    ...Typography.captionSm,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  totalLabel: {
    ...Typography.titleMd,
  },
  totalValue: {
    ...Typography.titleMd,
    fontVariant: ['tabular-nums'],
  },
  noticeBox: {
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: Spacing.md,
  },
  noticeText: {
    ...Typography.microLabel,
  },
  footerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: Spacing.base,
    paddingTop: Spacing.md,
  },
  secondaryBtn: {
    flex: 1,
    minHeight: ControlSize.button,
    borderRadius: Radius.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    ...Typography.buttonSm,
  },
  primaryBtn: {
    flex: 1,
    minHeight: ControlSize.button,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    ...Typography.buttonSm,
    color: AirbnbColors.onPrimary,
  },
});
