import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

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
import { getMenuCategories, getMenuProducts, lookupDiningTable } from '@/services/menu-api';
import type { MenuCategory, MenuProduct } from '@/types/menu';
import { cleanDisplayLabel, parseDecimal } from '@/utils/format';
import { matchesVietnameseSearch } from '@/utils/search';

type SortOption = 'default' | 'price_asc' | 'price_desc';

const QUICK_SEARCH_TAGS = ['Sườn heo', 'Brisket', 'Xúc xích', 'Khoai tây', 'Đồ uống'];

function cleanCategoryLabel(name: string): string {
  return name.replace(/^\[BBQ mẫu\]\s*/i, '');
}

const SORT_LABELS: Record<SortOption, string> = {
  default: 'Mặc định',
  price_asc: 'Giá ↑',
  price_desc: 'Giá ↓',
};

export default function HomeScreen() {
  const theme = useTheme();
  const params = useLocalSearchParams<{ table?: string; categoryId?: string; reselect?: string }>();
  const {
    selectedTable,
    getItemQuantity,
    addItem,
    incrementItem,
    decrementItem,
    setSelectedTable,
    syncWithMenuProducts,
  } = useCart();

  const [allProducts, setAllProducts] = useState<MenuProduct[]>([]);
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [initialLoading, setInitialLoading] = useState<boolean>(true);
  const [isPreviewMode, setIsPreviewMode] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);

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
  const debouncedQuery = useDebouncedValue(searchQuery, 300);
  const [onlyInStock, setOnlyInStock] = useState<boolean>(false);
  const [sortOption, setSortOption] = useState<SortOption>('default');
  const [tableModalVisible, setTableModalVisible] = useState<boolean>(false);

  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const handledTableParamRef = useRef<string | null>(null);

  // Tải danh mục & toàn bộ thực đơn ban đầu từ Backend (hoặc fallback sang thực đơn mẫu)
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      getMenuCategories(controller.signal),
      getMenuProducts(undefined, controller.signal),
    ])
      .then(([liveCategories, liveProducts]) => {
        setCategories(liveCategories);
        setAllProducts(liveProducts);
        setIsPreviewMode(false);
        setLoadError(null);
        if (liveProducts.length > 0) {
          syncWithMenuProducts(liveProducts);
        }
      })
      .catch(error => {
        if (!controller.signal.aborted) {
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

  // Đồng bộ tồn kho từ API Backend mỗi khi người dùng lọc/tìm kiếm (debounce 300ms) ở chế độ online
  useEffect(() => {
    if (initialLoading || isPreviewMode) {
      return;
    }
    if (!selectedCategoryId && !debouncedQuery.trim()) {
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

  const handleIncrement = useCallback(
    (product: MenuProduct) => {
      const currentQty = getItemQuantity(product.id);
      const result = currentQty > 0 ? incrementItem(product.id) : addItem(product);
      if (result.message) {
        setToast(result.message);
      }
    },
    [addItem, getItemQuantity, incrementItem],
  );

  const handleDecrement = useCallback(
    (product: MenuProduct) => {
      decrementItem(product.id);
    },
    [decrementItem],
  );

  const handleOpenProduct = useCallback((product: MenuProduct) => {
    router.push({
      pathname: '/product/[id]',
      params: { id: product.id },
    });
  }, []);

  const handleOpenCart = useCallback(() => {
    router.push('/cart');
  }, []);

  const cycleSortOption = useCallback(() => {
    setSortOption(prev =>
      prev === 'default'
        ? 'price_asc'
        : prev === 'price_asc'
          ? 'price_desc'
          : 'default',
    );
  }, []);

  const filteredProducts = useMemo(() => {
    const matched = allProducts.filter(product => {
      if (selectedCategoryId && product.category.id !== selectedCategoryId) {
        return false;
      }
      if (onlyInStock && (!product.inStock || parseDecimal(product.available) <= 0)) {
        return false;
      }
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
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={[styles.screen, { backgroundColor: theme.background }]}>
      <View style={styles.tabContent}>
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
              accessibilityLabel="Chọn bàn hoặc mua mang đi"
              style={({ pressed }) => [
                styles.tablePill,
                { backgroundColor: theme.primary, opacity: pressed ? 0.8 : 1 },
              ]}>
              <Text style={[styles.tablePillText, { color: theme.onPrimary }]}>
                {selectedTable ? `Tại bàn · ${cleanDisplayLabel(selectedTable.code)} ⌄` : 'Mang đi ⌄'}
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
                  ? { backgroundColor: theme.surface, borderLeftColor: theme.primary }
                  : { borderLeftColor: 'transparent' },
              ]}>
              <View style={[styles.categoryIcon, { backgroundColor: theme.primarySoft }]}>
                <SymbolView name={{ ios: 'flame.fill', android: 'local_fire_department', web: 'local_fire_department' }} size={19} tintColor={theme.primary} />
              </View>
              <Text
                style={[
                  styles.categoryChipText,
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
              return (
                <Pressable
                  key={cat.id}
                  onPress={() => { setSelectedCategoryId(active ? '' : cat.id); setSearchQuery(''); }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  style={[
                    styles.categoryChip,
                    active
                      ? { backgroundColor: theme.surface, borderLeftColor: theme.primary }
                      : { borderLeftColor: 'transparent' },
                  ]}>
                  <Text
                    style={[
                      styles.categoryChipText,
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
                {/* Tiêu đề danh sách thực đơn kèm lọc nhanh gọn */}
                {!initialLoading ? (
                  <View style={styles.sectionHeaderRow}>
                    <Text style={[styles.sectionTitle, { color: theme.text }]}>
                      {sectionHeadingText}
                    </Text>
                    <Text style={[styles.menuCount, { color: theme.textMuted }]}>{filteredProducts.length} món</Text>
                  </View>
                ) : null}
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
                {!initialLoading ? (
                  <View style={styles.sectionHeaderRow}>
                    <Text style={[styles.listTitle, { color: theme.text }]}>
                      {!selectedCategoryId && !searchQuery.trim() ? 'Món ngon nhà mình' : 'Chọn món bạn thích'}
                    </Text>

                    <View style={styles.inlineFilters}>
                      <Pressable
                        onPress={() => setOnlyInStock(prev => !prev)}
                        hitSlop={6}
                        style={[
                          styles.inlineToggle,
                          {
                            backgroundColor: onlyInStock
                              ? theme.primarySoft
                              : 'transparent',
                            borderColor: onlyInStock ? theme.primary : theme.border,
                          },
                        ]}>
                        <Text
                          style={[
                            styles.inlineToggleText,
                            { color: onlyInStock ? theme.primary : theme.textSecondary },
                          ]}>
                          Còn hàng
                        </Text>
                      </Pressable>

                      {sortOption !== 'default' ? (
                        <Pressable
                          onPress={cycleSortOption}
                          hitSlop={6}
                          style={[
                            styles.inlineToggle,
                            {
                              backgroundColor: theme.primarySoft,
                              borderColor: theme.primary,
                            },
                          ]}>
                          <Text style={[styles.inlineToggleText, { color: theme.primary }]}>
                            {SORT_LABELS[sortOption]}
                          </Text>
                        </Pressable>
                      ) : (
                        <Pressable
                          onPress={cycleSortOption}
                          hitSlop={6}
                          style={[
                            styles.inlineToggle,
                            { borderColor: theme.border },
                          ]}>
                          <Text
                            style={[
                              styles.inlineToggleText,
                              { color: theme.textSecondary },
                            ]}>
                            Giá ↕
                          </Text>
                        </Pressable>
                      )}
                    </View>
                  </View>
                ) : null}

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
                onPress={handleOpenProduct}
                onIncrement={product => {
                  if (getItemQuantity(product.id) > 0) handleIncrement(product);
                  else handleOpenProduct(product);
                }}
                onDecrement={handleDecrement}
              />
            )}
          />
        </View>

        <FloatingCartBar onPress={handleOpenCart} />

        <TableSelectorModal
          visible={tableModalVisible}
          selectedTable={selectedTable}
          isPreviewMode={isPreviewMode}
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
    padding: Spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: Spacing.sm,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  tablePill: {
    minHeight: ControlSize.touch,
    justifyContent: 'center',
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.full,
  },
  tablePillText: {
    ...Typography.caption,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: ControlSize.touch,
    borderRadius: Radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: Spacing.sm,
    gap: Spacing.xs,
  },
  searchInput: {
    ...Typography.bodySm,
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
    width: 88,
    borderRightWidth: StyleSheet.hairlineWidth,
  },
  categoryChip: {
    minHeight: 52,
    alignItems: 'center',
    gap: 6,
    justifyContent: 'center',
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.sm,
    borderLeftWidth: 3,
  },
  categoryChipText: {
    fontSize: 12,
    textAlign: 'center',
    fontWeight: '600',
  },
  headerContainer: {
    paddingTop: Spacing.xs,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.base,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.xs,
    gap: Spacing.sm,
  },
  sectionTitle: {
    ...Typography.titleMd,
  },
  menuCount: { fontSize: 10 },
  listTitle: { fontSize: 13, fontWeight: '800' },
  categoryIcon: { width: 35, height: 35, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  featureBanner: { height: 112, borderRadius: 13, overflow: 'hidden', marginHorizontal: 15, marginTop: 6 },
  bannerCopy: { alignSelf: 'flex-start', justifyContent: 'center', height: '100%', paddingHorizontal: 12, backgroundColor: 'rgba(17,17,17,0.76)' },
  bannerKicker: { fontSize: 8, letterSpacing: 1, fontWeight: '800', color: '#fff' },
  bannerTitle: { fontSize: 20, lineHeight: 22, fontWeight: '800', color: '#fff', marginTop: 5 },
  bannerSubtitle: { fontSize: 9, color: '#fff', marginTop: 5 },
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
