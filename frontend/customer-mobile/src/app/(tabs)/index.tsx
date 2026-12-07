/**
 * FILE: (tabs)/index.tsx
 * VAI TRÒ: Màn hình Thực đơn chính trên ứng dụng di động khách hàng (danh mục bên trái, danh sách món, tìm kiếm tiếng Việt, lọc còn hàng/sắp xếp giá và nhận diện mã bàn QR).
 * LUỒNG NGHIỆP VỤ: Thuộc luồng xem thực đơn & chọn món; gọi getMenuCategories, getMenuProducts, lookupDiningTable (services/menu-api.ts), đồng bộ CartContext và điều hướng tới /product/[id], /cart.
 */

import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { FloatingCartBar } from '@/components/cart/floating-cart-bar';
import { MenuSkeleton } from '@/components/menu/menu-skeleton';
import { ProductCard } from '@/components/menu/product-card';
import { TableSelectorModal } from '@/components/menu/table-selector-modal';
import { PREVIEW_CATEGORIES, PREVIEW_PRODUCTS } from '@/constants/preview-menu';
import { ControlSize, Radius, Shadows, Spacing, TabBar, Typography } from '@/constants/theme';
import { useCart } from '@/context/cart-context';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { useTheme } from '@/hooks/use-theme';
import { ApiError, isPreviewFallbackEnabled } from '@/services/api-client';
import {
  getCachedMenuSnapshot,
  getMenuCategories,
  getMenuProducts,
  isMenuCacheFresh,
  loadPersistedMenuSnapshot,
  lookupDiningTable,
} from '@/services/menu-api';
import type { MenuCategory, MenuProduct } from '@/types/menu';
import { cleanDisplayLabel, parseDecimal } from '@/utils/format';
import { matchesVietnameseSearch } from '@/utils/search';

type SortOption = 'default' | 'price_asc' | 'price_desc';

const QUICK_SEARCH_TAGS = ['Sườn heo', 'Brisket', 'Xúc xích', 'Khoai tây', 'Đồ uống'];

/**
 * Làm sạch tiền tố dữ liệu mẫu "[BBQ mẫu]" khỏi tên danh mục trước khi hiển thị.
 */
function cleanCategoryLabel(name: string): string {
  return name.replace(/^\[BBQ mẫu\]\s*/i, '');
}

const SORT_LABELS: Record<SortOption, string> = {
  default: 'Mặc định',
  price_asc: 'Giá ↑',
  price_desc: 'Giá ↓',
};

/**
 * Component màn hình Thực đơn chính (HomeScreen): quản lý tìm kiếm, lọc danh mục, đồng bộ tồn kho thời gian thực và thao tác thêm món nhanh.
 */
export default function HomeScreen() {
  // Gọi useTheme (hooks/use-theme.ts) lấy bảng màu giao diện sáng/tối và đọc tham số URL (?table=, ?categoryId=, ?reselect=)
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ table?: string; categoryId?: string; reselect?: string }>();
  // Gọi useCart (context/cart-context.tsx) lấy bàn đang chọn và các hàm thao tác giỏ hàng / đồng bộ tồn kho
  const {
    selectedTable,
    getItemQuantity,
    addItem,
    incrementItem,
    decrementItem,
    setSelectedTable,
    syncWithMenuProducts,
  } = useCart();

  const cachedSnapshot = useMemo(() => getCachedMenuSnapshot(), []);
  // State lưu toàn bộ danh sách món ăn, danh mục, cờ đang tải lần đầu, chế độ dữ liệu mẫu offline và thông báo lỗi
  const [allProducts, setAllProducts] = useState<MenuProduct[]>(cachedSnapshot?.products ?? []);
  const [categories, setCategories] = useState<MenuCategory[]>(cachedSnapshot?.categories ?? []);
  const [initialLoading, setInitialLoading] = useState<boolean>(!cachedSnapshot);
  const [isPreviewMode, setIsPreviewMode] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // State lưu danh mục đang chọn và từ khóa tìm kiếm; tự động đồng bộ khi nhận params.categoryId từ giỏ hàng ("Chọn lại")
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const selectionRoute = `${params.categoryId ?? ''}:${params.reselect ?? ''}`;
  const [previousSelectionRoute, setPreviousSelectionRoute] = useState('');
  if (previousSelectionRoute !== selectionRoute) {
    setPreviousSelectionRoute(selectionRoute);
    if (typeof params.categoryId === 'string') {
      setSelectedCategoryId(params.categoryId);
      setSearchQuery('');
    }
  }
  // Gọi useDebouncedValue (hooks/use-debounced-value.ts) trì hoãn 300ms khi gõ tìm kiếm để tránh gọi API liên tục mỗi ký tự
  const debouncedQuery = useDebouncedValue(searchQuery, 300);
  // State lưu bộ lọc "Còn hàng", thứ tự sắp xếp giá, modal chọn bàn, trạng thái kéo làm mới và thông báo nổi (toast)
  const [onlyInStock, setOnlyInStock] = useState<boolean>(false);
  const [sortOption, setSortOption] = useState<SortOption>('default');
  const [tableModalVisible, setTableModalVisible] = useState<boolean>(false);
  const [openScannerOnShow, setOpenScannerOnShow] = useState<boolean>(false);

  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  // Ref ghi nhớ mã bàn QR đã xử lý để không gọi lại lookupDiningTable nhiều lần cho cùng 1 mã
  const handledTableParamRef = useRef<string | null>(null);

  // Bước 1: Hiển thị ngay thực đơn đã cache (nếu có) rồi đồng bộ dữ liệu realtime từ Backend ở nền (SWR)
  useEffect(() => {
    const controller = new AbortController();
    let hasLiveResponse = false;

    // Nạp nhanh snapshot lưu trên máy khi vừa mở app (tránh màn hình skeleton chớp nháy)
    if (!cachedSnapshot) {
      void loadPersistedMenuSnapshot().then(persisted => {
        if (!controller.signal.aborted && !hasLiveResponse && persisted && persisted.products.length > 0) {
          setCategories(persisted.categories);
          setAllProducts(persisted.products);
          setInitialLoading(false);
        }
      });
    }

    // [REALTIME-SYNC]: Gọi song song getMenuCategories và getMenuProducts (services/menu-api.ts) lấy thực đơn & tồn kho mới nhất
    Promise.all([
      getMenuCategories(controller.signal),
      getMenuProducts(undefined, controller.signal),
    ])
      .then(([liveCategories, liveProducts]) => {
        hasLiveResponse = true;
        // Thành công: lưu dữ liệu thật vào state, tắt preview mode và gọi syncWithMenuProducts (context/cart-context.tsx) cập nhật tồn kho giỏ
        setCategories(liveCategories);
        setAllProducts(liveProducts);
        setIsPreviewMode(false);
        setLoadError(null);
        if (liveProducts.length > 0) {
          syncWithMenuProducts(liveProducts);
          // Prefetch ảnh món ăn ở nền để cuộn & chuyển danh mục mượt tức thì
          const imageUrls = liveProducts
            .map(p => p.imageUrl)
            .filter((u): u is string => Boolean(u));
          if (imageUrls.length > 0) {
            void Image.prefetch(imageUrls).catch(() => {});
          }
        }
      })
      .catch(error => {
        if (!controller.signal.aborted) {
          // Kiểm tra isPreviewFallbackEnabled (services/api-client.ts): nếu bật chế độ mẫu offline thì dùng PREVIEW_PRODUCTS, ngược lại báo lỗi mạng
          if (isPreviewFallbackEnabled()) {
            setCategories(PREVIEW_CATEGORIES);
            setAllProducts(PREVIEW_PRODUCTS);
            setIsPreviewMode(true);
            setLoadError(null);
          } else {
            setIsPreviewMode(false);
            setLoadError(
              error instanceof ApiError
                ? error.message
                : 'Không thể kết nối máy chủ thực đơn. Vui lòng thử lại.',
            );
          }
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setInitialLoading(false);
        }
      });

    return () => controller.abort();
  }, [syncWithMenuProducts]);

  // Đồng bộ tồn kho từ API Backend khi lọc/tìm kiếm — bỏ qua gọi trùng nếu thực đơn vừa được đồng bộ trong 30 giây gần nhất
  useEffect(() => {
    if (initialLoading || isPreviewMode) {
      return;
    }
    if (!selectedCategoryId && !debouncedQuery.trim()) {
      return;
    }
    if (!debouncedQuery.trim() && isMenuCacheFresh(30_000)) {
      return;
    }

    const controller = new AbortController();
    getMenuProducts(
      {
        categoryId: selectedCategoryId || undefined,
        q: debouncedQuery.trim() || undefined,
      },
      controller.signal,
    )
      .then(freshMatches => {
        if (freshMatches.length === 0) {
          return;
        }
        setAllProducts(prev => {
          const freshMap = new Map(freshMatches.map(item => [item.id, item]));
          return prev.map(existing => freshMap.get(existing.id) ?? existing);
        });
      })
      .catch(() => {
        // Giữ dữ liệu hiện có nếu mạng chập chờn tạm thời
      });

    return () => controller.abort();
  }, [debouncedQuery, initialLoading, isPreviewMode, selectedCategoryId]);

  // Tự động hỏi chọn bàn khi khách chuyển sang tab Thực đơn mà chưa có bàn (không hỏi lại nếu đã có bàn)
  useFocusEffect(
    useCallback(() => {
      if (!selectedTable && !params.table) {
        setTableModalVisible(true);
      }
    }, [selectedTable, params.table]),
  );

  // Tự động nhận diện mã bàn nếu mở từ QR / Deep Link (?table=BBQ-A01)
  useEffect(() => {
    const tableParam =
      typeof params.table === 'string' ? params.table.trim() : '';
    if (!tableParam || handledTableParamRef.current === tableParam) {
      return;
    }
    handledTableParamRef.current = tableParam;

    const controller = new AbortController();
    lookupDiningTable(tableParam, controller.signal)
      .then(verifiedTable => {
        setSelectedTable(verifiedTable);
        setToast(
          `Đã chọn Bàn ${verifiedTable.name}${verifiedTable.area ? ` (${verifiedTable.area})` : ''}`,
        );
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setSelectedTable({
            id: `qr-${tableParam.toUpperCase()}`,
            code: tableParam.toUpperCase(),
            name: tableParam.toUpperCase(),
            area: 'Tại bàn',
            status: 'ACTIVE',
          });
          setToast(`Đang chọn Bàn ${tableParam.toUpperCase()}`);
        }
      });

    return () => controller.abort();
  }, [params.table, setSelectedTable]);

  useEffect(() => {
    if (!toast) {
      return;
    }
    const timer = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(timer);
  }, [toast]);

  // Ảnh đại diện cho từng danh mục (lấy từ món đầu tiên có ảnh trong danh mục đó)
  const categoryThumbMap = useMemo(() => {
    const map = new Map<string, MenuProduct>();
    for (const p of allProducts) {
      if (!map.has(p.category.id) || (!map.get(p.category.id)?.imageUrl && p.imageUrl)) {
        map.set(p.category.id, p);
      }
    }
    return map;
  }, [allProducts]);

  /**
   * Kéo để làm mới (pull-to-refresh): tải lại danh mục và danh sách món ăn mới nhất từ server.
   */
  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const [liveCategories, liveProducts] = await Promise.all([
        getMenuCategories(),
        getMenuProducts(),
      ]);
      setCategories(liveCategories);
      setAllProducts(liveProducts);
      setIsPreviewMode(false);
      setLoadError(null);
      if (liveProducts.length > 0) {
        syncWithMenuProducts(liveProducts);
      }
      setToast('Đã cập nhật thực đơn mới nhất');
    } catch (error) {
      if (isPreviewFallbackEnabled()) {
        setCategories(PREVIEW_CATEGORIES);
        setAllProducts(PREVIEW_PRODUCTS);
        setIsPreviewMode(true);
        setLoadError(null);
        setToast('Máy chủ chưa bật · Đang hiển thị thực đơn mẫu');
      } else {
        const msg =
          error instanceof ApiError
            ? error.message
            : 'Không thể kết nối máy chủ thực đơn.';
        setLoadError(msg);
        setToast(msg);
      }
    } finally {
      setRefreshing(false);
    }
  }, [syncWithMenuProducts]);

  // Xử lý bấm nút "+" trên thẻ món: nếu món đã có trong giỏ thì gọi incrementItem, chưa có thì gọi addItem (context/cart-context.tsx)
  const handleIncrement = useCallback(
    (product: MenuProduct) => {
      const currentQty = getItemQuantity(product.id);
      const result = currentQty > 0 ? incrementItem(product.id) : addItem(product);
      // Nếu có thông báo cảnh báo (VD: chạm giới hạn tồn kho) thì hiện toast
      if (result.message) {
        setToast(result.message);
      }
    },
    [addItem, getItemQuantity, incrementItem],
  );

  // Xử lý bấm nút "-" trên thẻ món: gọi decrementItem (context/cart-context.tsx) để giảm 1 bước số lượng
  const handleDecrement = useCallback(
    (product: MenuProduct) => {
      decrementItem(product.id);
    },
    [decrementItem],
  );

  // Mở màn hình chi tiết món (/product/[id]) khi khách bấm vào thẻ món
  const handleOpenProduct = useCallback((product: MenuProduct) => {
    router.push({
      pathname: '/product/[id]',
      params: { id: product.id },
    });
  }, []);

  // Mở màn hình giỏ hàng (/cart) khi khách bấm thanh nổi phía dưới
  const handleOpenCart = useCallback(() => {
    router.push('/cart');
  }, []);

  // Xoay vòng 3 chế độ sắp xếp giá: Mặc định -> Giá tăng dần -> Giá giảm dần
  const cycleSortOption = useCallback(() => {
    setSortOption(prev =>
      prev === 'default'
        ? 'price_asc'
        : prev === 'price_asc'
          ? 'price_desc'
          : 'default',
    );
  }, []);

  // [REUSE-LIST-SEARCH]: Lọc danh sách món trên RAM theo danh mục, trạng thái còn hàng, từ khóa tiếng Việt không dấu (matchesVietnameseSearch từ utils/search.ts) và sắp xếp giá
  const filteredProducts = useMemo(() => {
    const matched = allProducts.filter(product => {
      // Nhánh 1: Nếu đang chọn 1 danh mục cụ thể thì loại bỏ các món thuộc danh mục khác
      if (selectedCategoryId && product.category.id !== selectedCategoryId) {
        return false;
      }
      // Nhánh 2: Nếu bật bộ lọc "Còn hàng" thì loại bỏ món hết hàng hoặc tồn kho <= 0 (dùng parseDecimal từ utils/format.ts)
      if (onlyInStock && (!product.inStock || parseDecimal(product.available) <= 0)) {
        return false;
      }
      // Nhánh 3: Nếu có từ khóa tìm kiếm thì đối chiếu tên, mã, danh mục, mô tả bằng matchesVietnameseSearch (utils/search.ts)
      if (
        searchQuery.trim() &&
        !matchesVietnameseSearch(
          searchQuery,
          product.name,
          product.code,
          product.category.name,
          product.description,
        )
      ) {
        return false;
      }
      return true;
    });

    return [...matched].sort((a, b) => {
      // Luôn ưu tiên món còn hàng nằm trước món tạm hết
      if (a.inStock !== b.inStock) {
        return a.inStock ? -1 : 1;
      }
      // Sắp xếp theo giá tăng dần hoặc giảm dần nếu người dùng chọn
      if (sortOption === 'price_asc') {
        return parseDecimal(a.sellingPrice) - parseDecimal(b.sellingPrice);
      }
      if (sortOption === 'price_desc') {
        return parseDecimal(b.sellingPrice) - parseDecimal(a.sellingPrice);
      }
      return 0;
    });
  }, [allProducts, onlyInStock, searchQuery, selectedCategoryId, sortOption]);

  const sectionHeadingText = selectedCategoryId
    ? cleanCategoryLabel(
        categories.find(c => c.id === selectedCategoryId)?.name ?? 'Thực đơn',
      )
    : searchQuery.trim()
      ? `Kết quả (${filteredProducts.length})`
      : 'Món nổi bật';

  return (
    <SafeAreaView
      edges={Platform.OS === 'ios' ? ['top', 'left', 'right'] : ['top', 'left', 'right', 'bottom']}
      style={[styles.screen, { backgroundColor: theme.background }]}>
      <View style={[styles.tabContent, Platform.OS === 'ios' && styles.tabContentIos]}>
        {toast ? (
          <View
            style={[
              styles.toastPill,
              Shadows.raised,
              {
                top: Spacing.sm,
                backgroundColor: theme.text,
              },
            ]}>
            <Text style={[styles.toastText, { color: theme.background }]}>{toast}</Text>
          </View>
        ) : null}

        <View style={[styles.header, { backgroundColor: theme.surface, borderBottomColor: theme.border }]}>
          <View style={styles.topBar}>
            <Pressable
              onPress={() => setTableModalVisible(true)}
              accessibilityRole="button"
              accessibilityLabel={
                selectedTable
                  ? `Đang ngồi Bàn ${cleanDisplayLabel(selectedTable.name)}, chạm để đổi bàn`
                  : 'Chọn bàn đang ngồi'
              }
              style={({ pressed }) => [
                styles.tablePill,
                selectedTable
                  ? { backgroundColor: theme.primary }
                  : {
                      backgroundColor: theme.primarySoft,
                      borderWidth: 1,
                      borderColor: theme.primary,
                    },
                pressed && { opacity: 0.85 },
              ]}>
              <Text
                numberOfLines={1}
                style={[
                  styles.tablePillText,
                  { color: selectedTable ? theme.onPrimary : theme.primary },
                ]}>
                {selectedTable
                  ? `Bàn ${cleanDisplayLabel(selectedTable.name)} ▾`
                  : 'Chọn bàn ▾'}
              </Text>
            </Pressable>

            <View
              style={[
                styles.searchBox,
                {
                  backgroundColor: theme.searchBg,
                  borderColor: searchQuery ? theme.primary : theme.border,
                },
              ]}>
              <SymbolView
                name={{ ios: 'magnifyingglass', android: 'search', web: 'search' }}
                size={20}
                tintColor={theme.textMuted}
              />
              <TextInput
                value={searchQuery}
                onChangeText={value => { setSearchQuery(value); setSelectedCategoryId(''); }}
                placeholder="Tìm nhanh món ăn, đồ uống…"
                accessibilityLabel="Tìm nhanh món ăn, đồ uống"
                placeholderTextColor={theme.textMuted}
                returnKeyType="search"
                style={[styles.searchInput, { color: theme.text }]}
              />
              {searchQuery.length > 0 ? (
                <Pressable
                  onPress={() => setSearchQuery('')}
                  hitSlop={8}
                  accessibilityLabel="Xóa từ khóa tìm kiếm"
                  style={[
                    styles.clearSearchBtn,
                    { backgroundColor: theme.backgroundElement },
                  ]}>
                  <SymbolView
                    name={{ ios: 'xmark', android: 'close', web: 'close' }}
                    size={11}
                    tintColor={theme.textSecondary}
                  />
                </Pressable>
              ) : null}
            </View>
          </View>
          {/* Thông báo trạng thái dữ liệu mẫu hoặc lỗi kết nối máy chủ */}
          {isPreviewMode || loadError ? (
            <View
              style={[
                styles.previewNotice,
                {
                  backgroundColor: theme.primarySoft,
                  borderColor: theme.border,
                },
              ]}>
              <Text style={[styles.previewNoticeText, { color: theme.primary }]}>
                {loadError
                  ? loadError
                  : 'Đang hiển thị thực đơn mẫu (máy chủ chưa bật)'}
              </Text>
              <Pressable onPress={() => void handleRefresh()} hitSlop={6}>
                <Text style={[styles.retryLink, { color: theme.primary }]}>
                  Thử lại
                </Text>
              </Pressable>
            </View>
          ) : null}
        </View>

        <View style={[styles.splitMenu, { backgroundColor: theme.surface }]}>
          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            style={[styles.categoryScroll, { backgroundColor: theme.sidebarBg, borderRightColor: theme.border }]}>
            <Pressable
              onPress={() => { setSelectedCategoryId(''); setSearchQuery(''); }}
              accessibilityRole="button"
              accessibilityState={{ selected: selectedCategoryId === '' }}
              style={[
                styles.categoryChip,
                selectedCategoryId === ''
                  ? [styles.categoryChipActive, { backgroundColor: theme.surface, borderLeftColor: theme.primary }]
                  : { borderLeftColor: 'transparent' },
              ]}>
              {selectedCategoryId === '' ? (
                <View style={[styles.categoryIcon, { backgroundColor: theme.primarySoft }]}>
                  <SymbolView name={{ ios: 'flame.fill', android: 'local_fire_department', web: 'local_fire_department' }} size={18} tintColor={theme.primary} />
                </View>
              ) : null}
              <Text
                style={[
                  styles.categoryChipText,
                  selectedCategoryId === '' && styles.categoryChipTextActive,
                  {
                    color:
                      selectedCategoryId === '' ? theme.ink : theme.muted,
                  },
                ]}>
                Món nổi bật
              </Text>
            </Pressable>

            {categories.map(cat => {
              const active = selectedCategoryId === cat.id;
              const repProduct = categoryThumbMap.get(cat.id);
              return (
                <Pressable
                  key={cat.id}
                  onPress={() => { setSelectedCategoryId(active ? '' : cat.id); setSearchQuery(''); }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  style={[
                    styles.categoryChip,
                    active
                      ? [styles.categoryChipActive, { backgroundColor: theme.surface, borderLeftColor: theme.primary }]
                      : { borderLeftColor: 'transparent' },
                  ]}>
                  {active ? (
                    repProduct?.imageUrl ? (
                      <View style={[styles.categoryThumbWrap, { backgroundColor: theme.primarySoft }]}>
                        <Image
                          source={{ uri: repProduct.imageUrl }}
                          style={styles.categoryThumbImg}
                          contentFit="cover"
                          transition={180}
                        />
                      </View>
                    ) : (
                      <View style={[styles.categoryIcon, { backgroundColor: theme.primarySoft }]}>
                        <SymbolView name={{ ios: 'fork.knife', android: 'restaurant', web: 'restaurant' }} size={16} tintColor={theme.primary} />
                      </View>
                    )
                  ) : null}
                  <Text
                    style={[
                      styles.categoryChipText,
                      active && styles.categoryChipTextActive,
                      { color: active ? theme.ink : theme.muted },
                    ]}>
                    {cleanCategoryLabel(cat.name)}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
          <FlatList
            data={initialLoading ? [] : filteredProducts}
            keyExtractor={item => item.id}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            style={styles.screen}
            contentContainerStyle={styles.menuContent}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => void handleRefresh()}
                tintColor={theme.primary}
              />
            }
            ListHeaderComponent={
              <View style={styles.headerContainer}>
                {!initialLoading && !selectedCategoryId && !searchQuery.trim() && (
                  <View style={styles.featureBanner}>
                    <Image source={require('../../../assets/images/bbq/bbq-feast.jpg')} style={StyleSheet.absoluteFill} contentFit="cover" />
                    <View style={styles.bannerCopy}>
                      <Text style={styles.bannerKicker}>NGON TỪ BẾP LỬA</Text>
                      <Text style={styles.bannerTitle}>Ăn ngon{'\n'}vui hết nấc!</Text>
                      <Text style={styles.bannerSubtitle}>Đậm vị nướng, đậm niềm vui.</Text>
                    </View>
                  </View>
                )}

                {initialLoading ? <MenuSkeleton /> : null}
              </View>
            }
            ListEmptyComponent={
              initialLoading ? undefined : loadError && allProducts.length === 0 ? (
                <View style={styles.emptyBox}>
                  <View
                    style={[
                      styles.emptyIconCircle,
                      { backgroundColor: theme.backgroundElement },
                    ]}>
                    <SymbolView
                      name={{ ios: 'wifi.slash', android: 'wifi_off', web: 'wifi_off' }}
                      size={26}
                      tintColor={theme.textMuted}
                    />
                  </View>
                  <Text style={[styles.emptyTitle, { color: theme.text }]}>
                    Chưa kết nối được máy chủ thực đơn
                  </Text>
                  <Text style={[styles.emptySubtitle, { color: theme.textSecondary }]}>
                    {loadError}
                  </Text>
                  <Pressable
                    onPress={() => void handleRefresh()}
                    style={[
                      styles.suggestionChip,
                      {
                        backgroundColor: theme.primary,
                        borderColor: theme.primary,
                      },
                    ]}>
                    <Text style={[styles.suggestionText, { color: theme.onPrimary }]}>
                      Thử kết nối lại
                    </Text>
                  </Pressable>
                </View>
              ) : (
                <View style={styles.emptyBox}>
                  <View
                    style={[
                      styles.emptyIconCircle,
                      { backgroundColor: theme.backgroundElement },
                    ]}>
                    <SymbolView
                      name={{ ios: 'fork.knife', android: 'restaurant', web: 'restaurant' }}
                      size={26}
                      tintColor={theme.textMuted}
                    />
                  </View>
                  <Text style={[styles.emptyTitle, { color: theme.text }]}>
                    Không tìm thấy món phù hợp
                  </Text>
                  <Text style={[styles.emptySubtitle, { color: theme.textSecondary }]}>
                    Thử tìm từ khóa khác hoặc chọn nhanh gợi ý:
                  </Text>
                  <View style={styles.suggestionTagsRow}>
                    {QUICK_SEARCH_TAGS.map(tag => (
                      <Pressable
                        key={tag}
                        onPress={() => {
                          setSelectedCategoryId('');
                          setOnlyInStock(false);
                          setSearchQuery(tag);
                        }}
                        style={[
                          styles.suggestionChip,
                          {
                            backgroundColor: theme.surface,
                            borderColor: theme.border,
                          },
                        ]}>
                        <Text style={[styles.suggestionText, { color: theme.primary }]}>
                          {tag}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </View>
              )
            }
            ItemSeparatorComponent={() => <View style={[styles.rowDivider, { backgroundColor: theme.border }]} />}
            renderItem={({ item }) => (
              <ProductCard
                product={item}
                quantityInCart={getItemQuantity(item.id)}
                onPress={product => {
                  if (!selectedTable) {
                    setTableModalVisible(true);
                    setToast('Vui lòng chọn bàn đang ngồi trước khi chọn món');
                    return;
                  }
                  handleOpenProduct(product);
                }}
                onIncrement={product => {
                  if (!selectedTable) {
                    setTableModalVisible(true);
                    setToast('Vui lòng chọn bàn đang ngồi trước khi chọn món');
                    return;
                  }
                  if (getItemQuantity(product.id) > 0) handleIncrement(product);
                  else handleOpenProduct(product);
                }}
                onDecrement={handleDecrement}
              />
            )}
          />
        </View>

        {Platform.OS !== 'ios' ? <FloatingCartBar onPress={handleOpenCart} /> : null}

        <TableSelectorModal
          visible={tableModalVisible}
          selectedTable={selectedTable}
          isPreviewMode={isPreviewMode}
          initialOpenScanner={openScannerOnShow}
          onSelectTable={table => {
            setSelectedTable(table);
            setToast(
              table
                ? `Đã chọn phục vụ tại Bàn ${table.name}`
                : 'Đã chuyển sang Đặt mang đi',
            );
          }}
          onClose={() => setTableModalVisible(false)}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  tabContent: {
    flex: 1,
    paddingBottom: TabBar.space,
  },
  tabContentIos: {
    paddingBottom: 0,
  },
  toastPill: {
    position: 'absolute',
    left: Spacing.lg,
    right: Spacing.lg,
    zIndex: 50,
    paddingHorizontal: Spacing.base,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.full,
    alignItems: 'center',
  },
  toastText: {
    ...Typography.caption,
    textAlign: 'center',
  },
  header: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: Spacing.xs,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  tablePill: {
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.full,
  },
  tablePillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 36,
    borderRadius: Radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: Spacing.sm,
    gap: Spacing.xs,
  },
  searchInput: {
    fontSize: 13,
    flex: 1,
    paddingVertical: 0,
  },
  clearSearchBtn: {
    width: 28,
    height: 28,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.md,
    borderWidth: 1,
    gap: Spacing.sm,
  },
  previewNoticeText: {
    ...Typography.badge,
    flex: 1,
  },
  retryLink: {
    ...Typography.microLabel,
  },
  splitMenu: {
    flex: 1,
    flexDirection: 'row',
    minHeight: 0,
  },
  categoryScroll: {
    flexGrow: 0,
    width: 78,
    borderRightWidth: StyleSheet.hairlineWidth,
  },
  categoryChip: {
    minHeight: 46,
    alignItems: 'center',
    gap: 5,
    justifyContent: 'center',
    paddingHorizontal: 6,
    paddingVertical: 8,
    borderLeftWidth: 3,
  },
  categoryChipActive: {
    paddingVertical: 10,
  },
  categoryChipText: {
    fontSize: 11,
    lineHeight: 14,
    textAlign: 'center',
    fontWeight: '500',
  },
  categoryChipTextActive: {
    fontWeight: '700',
  },
  categoryThumbWrap: {
    width: 38,
    height: 38,
    borderRadius: 19,
    padding: 2,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  categoryThumbImg: {
    width: 34,
    height: 34,
    borderRadius: 17,
  },
  headerContainer: {
    paddingTop: 2,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.xs,
    paddingBottom: 4,
    gap: Spacing.xs,
  },
  sectionTitle: {
    fontSize: 16,
    lineHeight: 20,
    fontWeight: '700',
  },
  menuCount: { fontSize: 10 },
  listTitle: { fontSize: 12.5, fontWeight: '700' },
  categoryIcon: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  featureBanner: { height: 96, borderRadius: 12, overflow: 'hidden', marginHorizontal: Spacing.md, marginTop: 4 },
  bannerCopy: { alignSelf: 'flex-start', justifyContent: 'center', height: '100%', paddingHorizontal: 11, backgroundColor: 'rgba(17,17,17,0.74)' },
  bannerKicker: { fontSize: 8, letterSpacing: 1, fontWeight: '800', color: '#fff' },
  bannerTitle: { fontSize: 17, lineHeight: 20, fontWeight: '800', color: '#fff', marginTop: 4 },
  bannerSubtitle: { fontSize: 9, color: '#fff', marginTop: 4 },
  inlineFilters: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  inlineToggle: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.full,
    borderWidth: 1,
  },
  inlineToggleText: {
    ...Typography.badge,
  },
  rowDivider: { height: StyleSheet.hairlineWidth, marginHorizontal: Spacing.sm },
  menuContent: { paddingBottom: Spacing.base },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: Spacing.xl,
    paddingHorizontal: Spacing.lg,
    gap: Spacing.sm,
  },
  emptyIconCircle: {
    width: 56,
    height: 56,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.xs,
  },
  emptyTitle: {
    ...Typography.titleMd,
  },
  emptySubtitle: {
    ...Typography.captionSm,
    textAlign: 'center',
  },
  suggestionTagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: Spacing.sm,
    marginTop: Spacing.xs,
  },
  suggestionChip: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.full,
    borderWidth: 1,
  },
  suggestionText: {
    ...Typography.microLabel,
  },
});
