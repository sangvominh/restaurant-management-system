/**
 * FILE: cart.tsx
 * VAI TRÒ: Màn hình Giỏ hàng trên mobile (quản lý món đã chọn, chọn bàn/mang đi, áp mã khuyến mãi, kiểm tra tồn kho định kỳ mỗi 5 giây và chuyển sang Checkout).
 * LUỒNG NGHIỆP VỤ: Thuộc luồng đặt món (Giỏ hàng -> Xác nhận đặt món); sử dụng CartContext, gọi getMenuProducts & lookupDiningTable (services/menu-api.ts), nhúng PromotionPicker, CartItemCard, TableSelectorModal.
 */

import { router, useFocusEffect } from 'expo-router';
import { PromotionPicker } from '@/components/promotion-picker';
import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CartItemCard } from '@/components/cart/cart-item-card';
import { TableSelectorModal } from '@/components/menu/table-selector-modal';
import { useCart } from '@/context/cart-context';
import { useTheme } from '@/hooks/use-theme';
import { ApiError } from '@/services/api-client';
import { getMenuProducts, lookupDiningTable } from '@/services/menu-api';
import { MAX_ORDER_NOTE_LENGTH, cleanDisplayLabel, formatVnd } from '@/utils/format';

/**
 * Quay lại màn hình thực đơn trước đó hoặc về trang chủ nếu không còn trang trước trong stack.
 */
function navigateBackToMenu() {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace('/');
  }
}

/**
 * Component màn hình Giỏ hàng (CartScreen): tự động polling tồn kho & bàn ăn khi đang mở màn hình và điều hướng sang /checkout.
 */
export default function CartScreen() {
  // Lấy bảng màu giao diện (useTheme) và vùng an toàn màn hình (useSafeAreaInsets)
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  // Gọi useCart (context/cart-context.tsx) lấy toàn bộ dữ liệu giỏ hàng, bàn ăn, lỗi tồn kho và các hàm thao tác
  const {
    items,
    selectedTable,
    orderNote,
    lineCount,
    subtotal,
    stockIssues,
    hasStockIssues,
    incrementItem,
    decrementItem,
    setItemNote,
    removeItem,
    clearCart,
    setSelectedTable,
    setOrderNote,
    syncWithMenuProducts,
    clampItemsToAvailable,
  } = useCart();

  // State kiểm tra tồn kho lúc bấm Đặt hàng, chế độ preview, hộp xác nhận xóa giỏ, modal chọn bàn, thông báo toast và lỗi bàn
  const [checkingStock, setCheckingStock] = useState(false);
  const [isPreviewMode, setIsPreviewMode] = useState(false);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [tableModalVisible, setTableModalVisible] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [tableError, setTableError] = useState('');
  // Dùng ref giữ bản mới nhất của syncWithMenuProducts để tránh reset vòng lặp polling mỗi khi items thay đổi
  const syncRef = useRef(syncWithMenuProducts);
  useEffect(() => { syncRef.current = syncWithMenuProducts; }, [syncWithMenuProducts]);
  const tableCode = selectedTable?.code;
  // Bước 1: Khi màn hình giỏ hàng đang được mở (focus), định kỳ 5 giây kiểm tra tồn kho món ăn và tính hợp lệ của bàn
  useFocusEffect(useCallback(() => {
    const controller = new AbortController();
    // Cờ chống chạy chồng chéo 2 lượt kiểm tra cùng lúc
    let busy = false;
    // [REALTIME-SYNC]: Gọi song song getMenuProducts và lookupDiningTable (services/menu-api.ts) để cập nhật tồn kho + bàn
    async function check() {
      // Bỏ qua nếu đang có lượt kiểm tra chạy dở hoặc app đang ở chế độ nền (background/inactive)
      if (busy || AppState.currentState === 'background' || AppState.currentState === 'inactive') return;
      busy = true;
      const results = await Promise.allSettled([
        // Nhánh 1: Gọi getMenuProducts (services/menu-api.ts) rồi đồng bộ vào giỏ qua syncWithMenuProducts (context/cart-context.tsx)
        getMenuProducts(undefined, controller.signal).then(products => {
          if (!controller.signal.aborted) { setIsPreviewMode(false); syncRef.current(products); }
        }),
        // Nhánh 2: Nếu đang chọn bàn thì gọi lookupDiningTable (services/menu-api.ts); lỗi 404/409 hiện lỗi bàn cụ thể
        tableCode ? lookupDiningTable(tableCode, controller.signal).then(() => {
          if (!controller.signal.aborted) setTableError('');
        }).catch(error => {
          if (controller.signal.aborted) return;
          if (error instanceof ApiError && [404, 409].includes(error.statusCode)) setTableError(error.message);
          else throw error;
        }) : Promise.resolve(),
      ]);
      // Nếu có request thất bại do mạng thì hiện toast cảnh báo
      if (!controller.signal.aborted && results.some(result => result.status === 'rejected')) setToast('Chưa kiểm tra được tình trạng mới nhất. Vui lòng kiểm tra kết nối.');
      busy = false;
    }
    void check();
    const timer = setInterval(() => { void check(); }, 5000);
    // Tự kiểm tra ngay khi người dùng chuyển từ app khác quay lại ứng dụng
    const listener = AppState.addEventListener('change', state => { if (state === 'active') void check(); });
    return () => { controller.abort(); clearInterval(timer); listener.remove(); };
  }, [tableCode]));
  useEffect(() => {
    if (!toast) {
      return;
    }
    const timer = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(timer);
  }, [toast]);

  const issueByProductId = useMemo(
    () => new Map(stockIssues.map(issue => [issue.productId, issue])),
    [stockIssues],
  );

  const handleOpenDetail = useCallback((productId: string) => {
    router.push({
      pathname: '/product/[id]',
      params: { id: productId },
    });
  }, []);

  const handleIncrement = useCallback(
    (productId: string) => {
      const result = incrementItem(productId);
      if (result.message) {
        setToast(result.message);
      }
    },
    [incrementItem],
  );

  /**
   * Kiểm tra lại tồn kho lần cuối từ server trước khi chuyển sang màn hình xác nhận đặt món (/checkout).
   */
  const handleProceedToCheckout = useCallback(async () => {
    // Giỏ trống thì không làm gì
    if (lineCount === 0) {
      return;
    }
    // Nhánh 1: Nếu giỏ đang có lỗi tồn kho -> gọi clampItemsToAvailable (context/cart-context.tsx) tự động cắt giảm/bỏ món hết thay vì đi tiếp
    if (hasStockIssues) {
      clampItemsToAvailable();
      setToast('Đã tự động điều chỉnh số lượng theo lượng còn tại quầy');
      return;
    }

    // Nhánh 2: Gọi getMenuProducts (services/menu-api.ts) kiểm tra tồn kho lần cuối từ server trước khi sang Checkout
    setCheckingStock(true);
    try {
      const liveProducts = await getMenuProducts();
      if (liveProducts.length > 0) {
        // Đồng bộ lại vào giỏ qua syncWithMenuProducts (context/cart-context.tsx); nếu phát sinh món vừa hết thì chặn lại báo khách
        const issues = syncWithMenuProducts(liveProducts);
        if (issues.length > 0) {
          setToast('Tồn kho tại quầy vừa thay đổi, vui lòng kiểm tra lại giỏ hàng');
          return;
        }
      }
    } catch {
      // Nếu đang chạy thực đơn mẫu offline thì bỏ qua bước gọi máy chủ và chuyển tiếp sang màn xác nhận
    } finally {
      setCheckingStock(false);
    }

    // Chuyển sang màn hình xác nhận đặt món (/checkout), dùng replace để đóng form sheet giỏ hàng
    router.replace('/checkout');
  }, [clampItemsToAvailable, hasStockIssues, lineCount, syncWithMenuProducts]);

  return (
    <KeyboardAvoidingView style={[styles.sheet, { backgroundColor: theme.background }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={[styles.header, { backgroundColor: theme.surface }]}>
        <View style={[styles.handle, { backgroundColor: theme.border }]} />
        <View style={styles.headerRow}>
          <Pressable onPress={() => setConfirmingClear(true)} disabled={!lineCount} accessibilityRole="button"
            style={styles.headerAction}>
            <Text style={{ color: theme.textMuted, opacity: lineCount ? 1 : 0.5 }}>Xoá</Text>
          </Pressable>
          <Text style={[styles.headerTitle, { color: theme.text }]}>Xác nhận đơn hàng</Text>
          <Pressable onPress={navigateBackToMenu} accessibilityLabel="Đóng giỏ hàng" accessibilityRole="button"
            style={[styles.close, { backgroundColor: theme.backgroundElement }]}>
            <Text style={[styles.closeText, { color: theme.text }]}>×</Text>
          </Pressable>
        </View>
      </View>

      <ScrollView keyboardShouldPersistTaps="handled">
        {!!lineCount && <PromotionPicker />}
        {!!toast && <Text accessibilityLiveRegion="polite" style={[styles.status, { color: theme.text }]}>{toast}</Text>}
        {confirmingClear && <View style={[styles.section, { backgroundColor: theme.primarySoft }]}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>Xoá tất cả món trong giỏ?</Text>
          <View style={styles.confirmActions}>
            <Pressable onPress={() => setConfirmingClear(false)}><Text style={styles.actionText}>Hủy</Text></Pressable>
            <Pressable onPress={() => { clearCart(); setConfirmingClear(false); }}>
              <Text style={[styles.actionText, { color: theme.dangerText }]}>Xoá giỏ</Text>
            </Pressable>
          </View>
        </View>}

        <View style={[styles.section, { backgroundColor: theme.surface }]}>
          <View style={styles.sectionHeading}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>{selectedTable ? 'Dùng tại bàn' : 'Mang đi'}</Text>
            <Pressable onPress={() => setTableModalVisible(true)} style={[styles.pill, { backgroundColor: theme.primarySoft }]}>
              <Text style={[styles.pillText, { color: theme.accent }]}>Thay đổi</Text>
            </Pressable>
          </View>
          <Text style={[styles.location, { color: theme.text }]}>
            bbqHouse · {selectedTable ? `Bàn ${cleanDisplayLabel(selectedTable.name)}` : 'Mang đi'}
          </Text>
        </View>

        <View style={[styles.section, { backgroundColor: theme.surface }]}>
          <View style={styles.sectionHeading}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Món đã chọn ({lineCount})</Text>
            <Pressable onPress={navigateBackToMenu} style={[styles.pill, { backgroundColor: theme.primarySoft }]}>
              <Text style={[styles.pillText, { color: theme.accent }]}>+ Thêm</Text>
            </Pressable>
          </View>
          {hasStockIssues && <Text accessibilityLiveRegion="polite" style={[styles.status, { color: theme.dangerText }]}>
            Một số món vượt số lượng còn tại quầy.
          </Text>}
          {selectedTable && tableError && <View accessibilityLiveRegion="polite">
            <Text style={{ color: theme.dangerText }}>{tableError}</Text>
            <Pressable onPress={() => setTableModalVisible(true)}><Text style={{ color: theme.primary }}>Chọn lại</Text></Pressable>
          </View>}
          {stockIssues.map(issue => <View key={issue.productId} accessibilityLiveRegion="polite" style={{ paddingVertical: 8 }}>
            <Text style={{ color: theme.dangerText }}>{issue.productName}: {issue.reason === 'EXCEEDS_AVAILABLE' ? 'Không đủ số lượng đã chọn.' : 'Món vừa hết hàng hoặc ngừng bán.'}</Text>
            <Pressable accessibilityRole="button" onPress={() => router.replace({ pathname: '/', params: { categoryId: items.find(item => item.productId === issue.productId)?.categoryId ?? '', reselect: String(Date.now()) } })}>
              <Text style={{ color: theme.primary }}>Chọn lại</Text>
            </Pressable>
          </View>)}
          {items.map(item => <CartItemCard key={item.productId} item={item} stockIssue={issueByProductId.get(item.productId)}
            onOpenDetail={handleOpenDetail} onIncrement={handleIncrement} onDecrement={decrementItem}
            onChangeNote={setItemNote} onRemove={removeItem} />)}
          {!lineCount && <View style={styles.empty}>
            <SymbolView name={{ ios: 'bag', android: 'shopping_bag', web: 'shopping_bag' }} size={25} tintColor={theme.textMuted} />
            <Text style={{ color: theme.textMuted }}>Giỏ hàng của bạn đang trống</Text>
            <Pressable onPress={navigateBackToMenu}><Text style={[styles.actionText, { color: theme.accent }]}>Khám phá thực đơn</Text></Pressable>
          </View>}
        </View>

        {!!lineCount && <>
          <View style={[styles.section, { backgroundColor: theme.surface }]}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Tổng trước giảm</Text>
            <View style={styles.totalRow}>
              <Text style={{ color: theme.textMuted }}>Tạm tính</Text>
              <Text style={{ color: theme.textMuted }}>{formatVnd(subtotal)}</Text>
            </View>
            <View style={[styles.totalRow, styles.totalLine, { borderTopColor: theme.border }]}>
              <Text style={[styles.actionText, { color: theme.text }]}>Giá trước giảm</Text>
              <Text style={[styles.actionText, { color: theme.text }]}>{formatVnd(subtotal)}</Text>
            </View>
          </View>
          <View style={[styles.section, styles.noteSection, { backgroundColor: theme.surface }]}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Ghi chú đơn hàng</Text>
            <TextInput multiline value={orderNote} onChangeText={setOrderNote} maxLength={MAX_ORDER_NOTE_LENGTH}
              accessibilityLabel="Ghi chú đơn hàng" placeholder="Ví dụ: Lên đồ uống trước, lấy thêm chén đũa..."
              placeholderTextColor={theme.textMuted}
              style={[styles.note, { color: theme.text, backgroundColor: theme.background, borderColor: theme.border }]} />
          </View>
        </>}
      </ScrollView>

      {!!lineCount && <View style={[styles.footer, { backgroundColor: theme.primary, paddingBottom: Math.max(25, insets.bottom) }]}>
        <View>
          <Text style={[styles.footerCaption, { color: theme.onPrimary }]}>{lineCount} món · Tổng trước giảm</Text>
          <Text style={[styles.footerTotal, { color: theme.onPrimary }]}>{formatVnd(subtotal)}</Text>
        </View>
        <Pressable disabled={checkingStock} onPress={() => void handleProceedToCheckout()}
          style={[styles.orderButton, { backgroundColor: theme.surface }]} accessibilityRole="button">
          {checkingStock ? <ActivityIndicator color={theme.accent} />
            : <Text style={[styles.orderButtonText, { color: theme.accent }]}>{hasStockIssues ? 'Điều chỉnh tồn kho' : 'ĐẶT HÀNG ›'}</Text>}
        </Pressable>
      </View>}
      <TableSelectorModal visible={tableModalVisible} selectedTable={selectedTable} isPreviewMode={isPreviewMode}
        onSelectTable={setSelectedTable} onClose={() => setTableModalVisible(false)} />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1 },
  header: { paddingHorizontal: 18, paddingBottom: 16 },
  handle: { width: 38, height: 4, marginTop: 10, borderRadius: 99, alignSelf: 'center' },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 14, gap: 10 },
  headerTitle: { fontSize: 16, fontWeight: '800' },
  headerAction: { minWidth: 38, minHeight: 34, justifyContent: 'center' },
  close: { width: 34, height: 34, borderRadius: 17, justifyContent: 'center', alignItems: 'center' },
  closeText: { fontSize: 22 },
  section: { marginTop: 8, padding: 20 },
  noteSection: { marginBottom: 28 },
  sectionHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  sectionTitle: { fontSize: 17, fontWeight: '800', letterSpacing: -0.4 },
  pill: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 99 },
  pillText: { fontSize: 11, fontWeight: '700' },
  location: { paddingTop: 20, fontSize: 12, fontWeight: '700' },
  empty: { alignItems: 'center', gap: 8, paddingTop: 25, paddingBottom: 10 },
  status: { margin: 12, fontSize: 12 },
  confirmActions: { flexDirection: 'row', gap: 18, paddingTop: 12 },
  actionText: { fontSize: 12, fontWeight: '700' },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 18 },
  totalLine: { borderTopWidth: 1, paddingTop: 16 },
  note: { marginTop: 10, minHeight: 64, fontSize: 12, padding: 12, borderWidth: 1, borderRadius: 12, textAlignVertical: 'top' },
  footer: { paddingHorizontal: 20, paddingTop: 15, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  footerCaption: { fontSize: 11 },
  footerTotal: { fontSize: 18, fontWeight: '800', marginTop: 4 },
  orderButton: { borderRadius: 99, paddingHorizontal: 17, paddingVertical: 12 },
  orderButtonText: { fontSize: 11, fontWeight: '800' },
});
