/**
 * FILE: product/[id].tsx
 * VAI TRÒ: Màn hình chi tiết món ăn trên mobile (hiển thị ảnh lớn, giá, tồn kho, gợi ý ghi chú nhanh, chọn nhanh định lượng và thêm/cập nhật món trong giỏ).
 * LUỒNG NGHIỆP VỤ: Thuộc luồng xem chi tiết món & thêm vào giỏ; gọi getMenuProductById (services/menu-api.ts) và thao tác với CartContext.
 */

import { router, useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useMemo, useState } from 'react';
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
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { DishThumbnail } from '@/components/menu/dish-thumbnail';
import { QuantityStepper } from '@/components/menu/quantity-stepper';
import { StockBadge } from '@/components/menu/stock-badge';
import { findPreviewProductById } from '@/constants/preview-menu';
import { useCart } from '@/context/cart-context';
import { useTheme } from '@/hooks/use-theme';
import { ApiError, isPreviewFallbackEnabled } from '@/services/api-client';
import { getCachedProductById, getMenuProductById } from '@/services/menu-api';
import type { MenuProduct } from '@/types/menu';
import {
  MAX_ITEM_NOTE_LENGTH,
  calculateLineTotal,
  clampQuantityToAvailable,
  formatQuantity,
  formatVnd,
  getDefaultAddQuantity,
  getQuantityStep,
  getQuickQuantityPresets,
  isWeightOrVolumeUnit,
  parseDecimal,
  roundQuantity,
} from '@/utils/format';

const FOOD_NOTE_SUGGESTIONS = [
  'Cắt sẵn vừa ăn',
  'Để riêng sốt',
  'Ít sốt',
  'Ít cay',
  'Dùng nóng ngay',
];

const DRINK_NOTE_SUGGESTIONS = ['Ít đá', 'Đá để riêng', 'Không đá', 'Ướp thật lạnh'];

/**
 * Kiểm tra món ăn có thuộc nhóm đồ uống hay không để hiển thị danh sách gợi ý ghi chú phù hợp (ít đá, không đá...).
 */
function isDrinkItem(product: MenuProduct): boolean {
  const haystack = `${product.name} ${product.category.name} ${product.unit.symbol}`.toLocaleLowerCase(
    'vi',
  );
  return ['đồ uống', 'nước', 'trà', 'coca', 'pepsi', 'bia', 'lon', 'chai', 'ly'].some(kw =>
    haystack.includes(kw),
  );
}

/**
 * Điều hướng quay lại màn hình thực đơn trước đó (hoặc thay thế về trang chủ nếu không có lịch sử back).
 */
function navigateBackToMenu() {
  if (router.canGoBack()) {
    router.back();
  } else {
    router.replace('/');
  }
}

/**
 * Component màn hình Chi tiết món ăn: tải thông tin món theo id, quản lý số lượng + ghi chú và xác nhận thêm/sửa/xóa món trong giỏ.
 */
export default function ProductDetailScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ id: string }>();
  const productId = Array.isArray(params.id) ? (params.id[0] ?? '') : (params.id ?? '');

  const {
    getItem,
    addItem,
    setItemQuantity,
    setItemNote,
    removeItem,
  } = useCart();

  const existingCartItem = getItem(productId);
  const previewFallback = useMemo(
    () => (isPreviewFallbackEnabled() ? findPreviewProductById(productId) : undefined),
    [productId],
  );

  const cachedProduct = useMemo(() => getCachedProductById(productId), [productId]);
  const [product, setProduct] = useState<MenuProduct | null>(
    cachedProduct ?? previewFallback ?? null,
  );
  const [loading, setLoading] = useState<boolean>(!(cachedProduct || previewFallback));
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Giữ null khi người dùng chưa chỉnh tay để tự động kế thừa số lượng/ghi chú đang có trong giỏ
  const [userQuantity, setUserQuantity] = useState<number | null>(null);
  const [userNote, setUserNote] = useState<string | null>(null);

  // Bước 1: Gọi API tải chi tiết món ăn mới nhất theo productId (fallback sang dữ liệu mẫu nếu bật chế độ preview)
  useEffect(() => {
    if (!productId) {
      return;
    }
    const controller = new AbortController();
    getMenuProductById(productId, controller.signal)
      .then(liveProduct => {
        setProduct(liveProduct);
        setErrorMessage(null);
        setLoading(false);
      })
      .catch(error => {
        if (controller.signal.aborted) {
          return;
        }
        const fallback = isPreviewFallbackEnabled()
          ? findPreviewProductById(productId)
          : undefined;
        if (fallback) {
          setProduct(fallback);
          setErrorMessage(null);
        } else if (error instanceof ApiError) {
          setErrorMessage(error.message);
        } else {
          setErrorMessage('Không tải được chi tiết món ăn.');
        }
        setLoading(false);
      });

    return () => controller.abort();
  }, [productId]);

  const maxAvailable = useMemo(
    () => (product ? roundQuantity(parseDecimal(product.available)) : 0),
    [product],
  );
  const isAvailable = Boolean(product && product.inStock && maxAvailable > 0);

  const defaultQty = useMemo(() => {
    if (!product) {
      return 0;
    }
    if (existingCartItem) {
      return clampQuantityToAvailable(existingCartItem.quantity, maxAvailable);
    }
    return getDefaultAddQuantity(product.unit.symbol, maxAvailable);
  }, [existingCartItem, maxAvailable, product]);

  const effectiveQuantity = useMemo(() => {
    if (!isAvailable) {
      return 0;
    }
    if (userQuantity !== null) {
      if (userQuantity <= 0) {
        return existingCartItem ? 0 : defaultQty;
      }
      return clampQuantityToAvailable(userQuantity, maxAvailable);
    }
    return defaultQty;
  }, [defaultQty, existingCartItem, isAvailable, maxAvailable, userQuantity]);

  const effectiveNote =
    userNote !== null ? userNote : (existingCartItem?.note ?? '');

  const quickPresets = useMemo(
    () =>
      product
        ? getQuickQuantityPresets(product.unit.symbol, product.available)
        : [],
    [product],
  );

  const noteSuggestions = useMemo(
    () =>
      product && isDrinkItem(product)
        ? DRINK_NOTE_SUGGESTIONS
        : FOOD_NOTE_SUGGESTIONS,
    [product],
  );

  const stepSize = product ? getQuantityStep(product.unit.symbol) : 1;
  const lineTotal = product
    ? calculateLineTotal(product.sellingPrice, effectiveQuantity)
    : 0;

  const handleStepIncrement = useCallback(() => {
    if (!product || !isAvailable) {
      return;
    }
    const nextTarget = roundQuantity(effectiveQuantity + stepSize);
    if (nextTarget > maxAvailable) {
      setFeedback(
        `Tại quầy hiện chỉ còn tối đa ${formatQuantity(maxAvailable)} ${product.unit.symbol}`,
      );
      setUserQuantity(maxAvailable);
      return;
    }
    setFeedback(null);
    setUserQuantity(nextTarget);
  }, [effectiveQuantity, isAvailable, maxAvailable, product, stepSize]);

  const handleStepDecrement = useCallback(() => {
    if (!product || !isAvailable) {
      return;
    }
    const minAllowed = existingCartItem ? 0 : Math.min(stepSize, maxAvailable);
    const nextTarget = roundQuantity(effectiveQuantity - stepSize);
    setFeedback(null);
    setUserQuantity(nextTarget <= minAllowed ? minAllowed : nextTarget);
  }, [effectiveQuantity, existingCartItem, isAvailable, maxAvailable, product, stepSize]);

  /**
   * Bật/tắt một chip gợi ý ghi chú (ví dụ: "Ít cay", "Để riêng sốt") vào chuỗi ghi chú của món.
   */
  const handleToggleSuggestionChip = useCallback(
    (suggestion: string) => {
      const parts = effectiveNote
        .split(',')
        .map(s => s.trim())
        .filter(Boolean);
      const exists = parts.some(
        part => part.toLocaleLowerCase('vi') === suggestion.toLocaleLowerCase('vi'),
      );
      const nextParts = exists
        ? parts.filter(
            part => part.toLocaleLowerCase('vi') !== suggestion.toLocaleLowerCase('vi'),
          )
        : [...parts, suggestion];
      const joined = nextParts.join(', ').slice(0, MAX_ITEM_NOTE_LENGTH);
      setUserNote(joined);
    },
    [effectiveNote],
  );

  /**
   * Xác nhận thao tác cuối: thêm món mới vào giỏ, cập nhật số lượng/ghi chú món đã có, hoặc xóa khỏi giỏ nếu số lượng về 0.
   */
  const handleConfirmAction = useCallback(() => {
    if (!product) {
      return;
    }
    if (existingCartItem) {
      if (effectiveQuantity <= 0) {
        removeItem(product.id);
        navigateBackToMenu();
        return;
      }
      setItemQuantity(product.id, effectiveQuantity);
      setItemNote(product.id, effectiveNote.trim());
      navigateBackToMenu();
      return;
    }

    if (!isAvailable || effectiveQuantity <= 0) {
      return;
    }
    const result = addItem(product, effectiveQuantity, effectiveNote.trim());
    if (!result.ok && result.message) {
      setFeedback(result.message);
      return;
    }
    navigateBackToMenu();
  }, [
    addItem,
    effectiveNote,
    effectiveQuantity,
    existingCartItem,
    isAvailable,
    product,
    removeItem,
    setItemNote,
    setItemQuantity,
  ]);

  if (loading && !product) {
    return (
      <SafeAreaView style={[styles.centerScreen, { backgroundColor: theme.background }]}>
        <ActivityIndicator size="large" color={theme.primary} />
        <Text style={[styles.loadingLabel, { color: theme.textSecondary }]}>
          Đang tải thông tin món ăn...
        </Text>
      </SafeAreaView>
    );
  }

  if (!product) {
    return (
      <SafeAreaView style={[styles.centerScreen, { backgroundColor: theme.background }]}>
        <View style={[styles.notFoundIconWrap, { backgroundColor: theme.backgroundElement }]}>
          <SymbolView
            name={{ ios: 'fork.knife', android: 'restaurant', web: 'restaurant' }}
            size={28}
            tintColor={theme.textMuted}
          />
        </View>
        <Text style={[styles.notFoundTitle, { color: theme.text }]}>
          {errorMessage || 'Không tìm thấy món ăn'}
        </Text>
        <Pressable
          onPress={navigateBackToMenu}
          style={[styles.primaryBackBtn, { backgroundColor: theme.primary }]}>
          <Text style={styles.primaryBackBtnText}>Quay lại thực đơn</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  const isRemovingFromCart = Boolean(existingCartItem && effectiveQuantity <= 0);
  const showUnitInStepper = isWeightOrVolumeUnit(product.unit.symbol);

  return (
    <KeyboardAvoidingView style={[styles.sheet, { backgroundColor: theme.surface }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={[styles.handle, { backgroundColor: theme.border }]} />
      <ScrollView keyboardShouldPersistTaps="handled" style={styles.scroll}>
        <View style={styles.top}>
          <Text style={[styles.kicker, { color: theme.textMuted }]}>CHI TIẾT MÓN</Text>
          <Pressable onPress={navigateBackToMenu} accessibilityLabel="Đóng chi tiết món" accessibilityRole="button"
            style={[styles.close, { backgroundColor: theme.backgroundElement }]}>
            <Text style={[styles.closeText, { color: theme.text }]}>×</Text>
          </Pressable>
        </View>
        <View style={styles.photo}>
          <DishThumbnail name={product.name} categoryName={product.category.name} imageUrl={product.imageUrl}
            inStock={isAvailable} variant="hero" />
        </View>
        <View style={styles.copy}>
          <Text style={[styles.title, { color: theme.text }]}>{product.name}</Text>
          <Text style={[styles.price, { color: theme.accent }]}>{formatVnd(product.sellingPrice)} / {product.unit.symbol}</Text>
          {!!product.description && <Text style={[styles.description, { color: theme.textMuted }]}>{product.description}</Text>}
          <StockBadge available={product.available} unitSymbol={product.unit.symbol} inStock={isAvailable} compact />
        </View>
        <View style={[styles.divider, { backgroundColor: theme.background }]} />
        {isAvailable && <View style={styles.note}>
          <View style={styles.noteHeader}>
            <Text style={[styles.noteTitle, { color: theme.text }]}>Ghi chú cho món</Text>
            <Text style={[styles.description, { color: theme.textMuted }]}>Không bắt buộc</Text>
          </View>
          <TextInput multiline value={effectiveNote} onChangeText={setUserNote} maxLength={MAX_ITEM_NOTE_LENGTH}
            accessibilityLabel="Ghi chú cho món" placeholder="Ví dụ: cho thêm sốt, không hành..."
            placeholderTextColor={theme.textMuted}
            style={[styles.textarea, { backgroundColor: theme.backgroundElement, borderColor: theme.border, color: theme.text }]} />
          <View style={styles.chips}>
            {noteSuggestions.map(suggestion => (
              <Pressable key={suggestion} onPress={() => handleToggleSuggestionChip(suggestion)}
                style={[styles.chip, { backgroundColor: theme.primarySoft }]}>
                <Text style={[styles.chipText, { color: theme.accent }]}>{suggestion}</Text>
              </Pressable>
            ))}
          </View>
          {quickPresets.length > 1 && <View style={styles.chips}>
            {quickPresets.map(quantity => (
              <Pressable key={quantity} onPress={() => { setFeedback(null); setUserQuantity(quantity); }}
                accessibilityState={{ selected: quantity === effectiveQuantity }}
                style={[styles.chip, { backgroundColor: quantity === effectiveQuantity ? theme.primary : theme.primarySoft }]}>
                <Text style={[styles.chipText, { color: quantity === effectiveQuantity ? theme.onPrimary : theme.accent }]}>
                  {formatQuantity(quantity)} {product.unit.symbol}
                </Text>
              </Pressable>
            ))}
          </View>}
        </View>}
      </ScrollView>
      {feedback && <Text accessibilityLiveRegion="polite" style={[styles.feedback, { color: theme.dangerText }]}>{feedback}</Text>}
      <View style={[styles.footer, { borderTopColor: theme.border, paddingBottom: Math.max(24, insets.bottom) }]}>
        {isAvailable && <QuantityStepper quantity={effectiveQuantity} available={product.available}
          unitSymbol={product.unit.symbol} size="compact" collapseWhenZero={false} showUnit={showUnitInStepper}
          onIncrement={handleStepIncrement} onDecrement={handleStepDecrement} />}
        <Pressable onPress={handleConfirmAction} disabled={!isAvailable && !existingCartItem}
          accessibilityRole="button" style={[styles.add, { backgroundColor: isAvailable ? theme.primary : theme.primaryDisabled }]}>
          <Text style={[styles.addText, { color: isAvailable ? theme.onPrimary : theme.text }]}>
            {isRemovingFromCart ? 'Xóa khỏi giỏ' : !isAvailable ? 'Tạm hết món' : `${existingCartItem ? 'Cập nhật giỏ' : 'Thêm vào giỏ'} · ${formatVnd(lineTotal)}`}
          </Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1 },
  scroll: { flex: 1 },
  handle: { alignSelf: 'center', marginTop: 10, width: 38, height: 4, borderRadius: 99 },
  top: { paddingHorizontal: 20, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  kicker: { fontSize: 10, letterSpacing: 0.9, fontWeight: '700' },
  close: { width: 34, height: 34, borderRadius: 17, justifyContent: 'center', alignItems: 'center' },
  closeText: { fontSize: 22 },
  photo: { marginHorizontal: 20 },
  copy: { gap: 8, padding: 20, alignItems: 'flex-start' },
  title: { fontSize: 22, fontWeight: '800', letterSpacing: -0.6 },
  price: { fontSize: 16, fontWeight: '800' },
  description: { fontSize: 12, lineHeight: 19 },
  divider: { height: 8 },
  note: { padding: 20, gap: 10 },
  noteHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  noteTitle: { fontSize: 14, fontWeight: '700' },
  textarea: { minHeight: 74, borderWidth: 1, borderRadius: 12, padding: 12, fontSize: 12, textAlignVertical: 'top' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { borderRadius: 99, paddingHorizontal: 10, paddingVertical: 6 },
  chipText: { fontSize: 11, fontWeight: '600' },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: 1, paddingTop: 14, paddingHorizontal: 18 },
  add: { flex: 1, minHeight: 46, borderRadius: 50, justifyContent: 'center', paddingHorizontal: 10 },
  addText: { fontSize: 12, fontWeight: '700', textAlign: 'center' },
  feedback: { paddingHorizontal: 20, paddingVertical: 8, fontSize: 12 },
  centerScreen: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 20 },
  loadingLabel: { fontSize: 14 },
  notFoundIconWrap: { width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center' },
  notFoundTitle: { fontSize: 14, fontWeight: '600', textAlign: 'center' },
  primaryBackBtn: { minHeight: 44, borderRadius: 99, paddingHorizontal: 16, justifyContent: 'center' },
  primaryBackBtnText: { color: '#fff', fontWeight: '700' },
});
