/**
 * FILE: (tabs)/home.tsx
 * VAI TRÒ: Màn hình Trang chủ tập trung hình ảnh món ăn & banner quảng cáo BBQ trực quan, ấn tượng.
 */

import { Image } from 'expo-image';
import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useState } from 'react';
import {
  Dimensions,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { TableSelectorModal } from '@/components/menu/table-selector-modal';
import { Radius, Shadows, Spacing, TabBar } from '@/constants/theme';
import { useCart } from '@/context/cart-context';
import { useTheme } from '@/hooks/use-theme';
import { getCachedMenuSnapshot, getMenuProducts } from '@/services/menu-api';
import type { MenuProduct } from '@/types/menu';
import { cleanDisplayLabel, formatVnd } from '@/utils/format';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const HERO_WIDTH = SCREEN_WIDTH - Spacing.base * 2;

const HERO_SLIDES = [
  {
    id: 'feast',
    kicker: 'SMOKEHOUSE SIGNATURE',
    title: 'Hun khói gỗ sồi\n12 giờ chuẩn vị Texas',
    cta: 'Khám phá thực đơn',
    source: require('../../../assets/images/bbq/bbq-feast.jpg'),
  },
  {
    id: 'ribs',
    kicker: 'BEST SELLER',
    title: 'Sườn nướng sốt BBQ\nmềm tan từng thớ thịt',
    cta: 'Đặt món ngay',
    source: require('../../../assets/images/bbq/ribs.jpg'),
  },
  {
    id: 'brisket',
    kicker: 'CHEF PICK',
    title: 'Ức bò Brisket\nthái lát nóng hổi',
    cta: 'Xem ngay',
    source: require('../../../assets/images/bbq/brisket.jpg'),
  },
];

export default function LandingHomeScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { selectedTable, setSelectedTable } = useCart();
  const [tableModalVisible, setTableModalVisible] = useState(false);
  const [openScanner, setOpenScanner] = useState(false);
  const [activeSlide, setActiveSlide] = useState(0);
  const [products, setProducts] = useState<MenuProduct[]>(
    () => getCachedMenuSnapshot()?.products ?? [],
  );

  useEffect(() => {
    const controller = new AbortController();
    getMenuProducts(undefined, controller.signal)
      .then(list => {
        if (!controller.signal.aborted) setProducts(list);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const smokedDishes = products
    .filter(p => p.inStock && p.imageUrl && /hun khói|sườn|brisket|xúc xích/i.test(`${p.name} ${p.category.name}`))
    .slice(0, 6);
  const spotlightDishes = (smokedDishes.length > 0 ? smokedDishes : products.filter(p => p.inStock && p.imageUrl)).slice(0, 6);
  const drinks = products
    .filter(p => p.inStock && p.imageUrl && /đồ uống|trà|soda|nước|coca/i.test(`${p.name} ${p.category.name}`))
    .slice(0, 4);

  return (
    <SafeAreaView
      edges={Platform.OS === 'ios' ? ['top', 'left', 'right'] : ['top', 'left', 'right', 'bottom']}
      style={[styles.screen, { backgroundColor: theme.background }]}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Platform.OS === 'ios' ? insets.bottom + 84 : TabBar.space + Spacing.xl },
        ]}>
        {/* Header tối giản: Thương hiệu + Pill bàn */}
        <View style={styles.topRow}>
          <View style={styles.brandWrap}>
            <Text style={[styles.brandName, { color: theme.text }]}>bbqHouse</Text>
            <View style={[styles.liveDot, { backgroundColor: theme.primary }]} />
          </View>
          <Pressable
            onPress={() => {
              setOpenScanner(!selectedTable);
              setTableModalVisible(true);
            }}
            style={({ pressed }) => [
              styles.tableChip,
              selectedTable
                ? { backgroundColor: theme.primary }
                : { backgroundColor: theme.surface, borderWidth: 1, borderColor: theme.border },
              pressed && { opacity: 0.85 },
            ]}>
            <SymbolView
              name={{ ios: 'qrcode.viewfinder', android: 'qr_code_scanner', web: 'qr_code_scanner' }}
              size={13}
              tintColor={selectedTable ? '#fff' : theme.primary}
            />
            <Text
              style={[
                styles.tableChipText,
                { color: selectedTable ? '#fff' : theme.text },
              ]}>
              {selectedTable ? `Bàn ${cleanDisplayLabel(selectedTable.name)}` : 'Quét QR bàn'}
            </Text>
          </Pressable>
        </View>

        {/* Banner Carousel toàn khung tập trung hình ảnh */}
        <View style={styles.carouselWrap}>
          <ScrollView
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            decelerationRate="fast"
            snapToInterval={HERO_WIDTH + Spacing.sm}
            contentContainerStyle={styles.carouselTrack}
            onMomentumScrollEnd={e => {
              const idx = Math.round(e.nativeEvent.contentOffset.x / (HERO_WIDTH + Spacing.sm));
              setActiveSlide(Math.max(0, Math.min(HERO_SLIDES.length - 1, idx)));
            }}>
            {HERO_SLIDES.map(slide => (
              <Pressable
                key={slide.id}
                onPress={() => router.navigate('/')}
                style={[styles.heroCard, Shadows.raised, { width: HERO_WIDTH }]}>
                <Image
                  source={slide.source}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                />
                <View style={styles.heroScrim}>
                  <View style={styles.heroTag}>
                    <Text style={styles.heroTagText}>{slide.kicker}</Text>
                  </View>
                  <Text style={styles.heroTitle}>{slide.title}</Text>
                  <View style={[styles.heroCta, { backgroundColor: theme.primary }]}>
                    <Text style={styles.heroCtaText}>{slide.cta}</Text>
                    <SymbolView
                      name={{ ios: 'arrow.right', android: 'arrow_forward', web: 'arrow_forward' }}
                      size={13}
                      tintColor="#fff"
                    />
                  </View>
                </View>
              </Pressable>
            ))}
          </ScrollView>

          <View style={styles.dotsRow}>
            {HERO_SLIDES.map((s, i) => (
              <View
                key={s.id}
                style={[
                  styles.dot,
                  i === activeSlide
                    ? [styles.dotActive, { backgroundColor: theme.primary }]
                    : { backgroundColor: theme.border },
                ]}
              />
            ))}
          </View>
        </View>

        {/* Bộ sưu tập ảnh nổi bật dạng Poster 2 cột */}
        <View style={styles.posterGrid}>
          <Pressable
            onPress={() => router.navigate('/')}
            style={[styles.posterLarge, Shadows.raised]}>
            <Image
              source={
                spotlightDishes[0]?.imageUrl
                  ? { uri: spotlightDishes[0].imageUrl }
                  : require('../../../assets/images/bbq/brisket.jpg')
              }
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              cachePolicy="memory-disk"
            />
            <View style={styles.posterOverlay}>
              <Text style={styles.posterBadge}>MUST TRY</Text>
              <Text numberOfLines={2} style={styles.posterTitle}>
                {spotlightDishes[0]?.name ?? 'Thịt hun khói đặc biệt'}
              </Text>
            </View>
          </Pressable>

          <View style={styles.posterStack}>
            <Pressable
              onPress={() => router.navigate('/')}
              style={[styles.posterSmall, Shadows.raised]}>
              <Image
                source={
                  spotlightDishes[1]?.imageUrl
                    ? { uri: spotlightDishes[1].imageUrl }
                    : require('../../../assets/images/bbq/ribs.jpg')
                }
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                cachePolicy="memory-disk"
              />
              <View style={styles.posterOverlaySm}>
                <Text numberOfLines={1} style={styles.posterTitleSm}>
                  {spotlightDishes[1]?.name ?? 'Sườn nướng BBQ'}
                </Text>
              </View>
            </Pressable>

            <Pressable
              onPress={() => router.navigate('/')}
              style={[styles.posterSmall, Shadows.raised]}>
              <Image
                source={
                  drinks[0]?.imageUrl
                    ? { uri: drinks[0].imageUrl }
                    : require('../../../assets/images/bbq/tea.jpg')
                }
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                cachePolicy="memory-disk"
              />
              <View style={styles.posterOverlaySm}>
                <Text numberOfLines={1} style={styles.posterTitleSm}>
                  {drinks[0]?.name ?? 'Đồ uống mát lạnh'}
                </Text>
              </View>
            </Pressable>
          </View>
        </View>

        {/* Dải ảnh món bán chạy */}
        {spotlightDishes.length > 0 ? (
          <View style={styles.gallerySection}>
            <View style={styles.sectionHeader}>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>
                Món ngon nổi bật
              </Text>
              <Pressable onPress={() => router.navigate('/')} hitSlop={8}>
                <Text style={[styles.seeAll, { color: theme.primary }]}>Xem thực đơn ›</Text>
              </Pressable>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.galleryRow}>
              {spotlightDishes.map(dish => (
                <Pressable
                  key={dish.id}
                  onPress={() => router.navigate('/')}
                  style={[styles.photoCard, Shadows.raised]}>
                  <Image
                    source={{ uri: dish.imageUrl! }}
                    style={StyleSheet.absoluteFill}
                    contentFit="cover"
                    cachePolicy="memory-disk"
                  />
                  <View style={styles.photoCardOverlay}>
                    <Text numberOfLines={1} style={styles.photoCardName}>
                      {dish.name}
                    </Text>
                    <Text style={styles.photoCardPrice}>
                      {formatVnd(dish.sellingPrice)}
                    </Text>
                  </View>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        ) : null}
      </ScrollView>

      <TableSelectorModal
        visible={tableModalVisible}
        selectedTable={selectedTable}
        initialOpenScanner={openScanner}
        onSelectTable={setSelectedTable}
        onClose={() => {
          setTableModalVisible(false);
          setOpenScanner(false);
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    paddingTop: Spacing.sm,
    gap: Spacing.base,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.base,
  },
  brandWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  brandName: {
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: -0.6,
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    marginTop: 4,
  },
  tableChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Radius.full,
  },
  tableChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  carouselWrap: {
    gap: 8,
  },
  carouselTrack: {
    paddingHorizontal: Spacing.base,
    gap: Spacing.sm,
  },
  heroCard: {
    height: 220,
    borderRadius: 20,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  heroScrim: {
    padding: Spacing.lg,
    paddingTop: 48,
    backgroundColor: 'rgba(15,12,10,0.46)',
    gap: 8,
  },
  heroTag: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.full,
  },
  heroTagText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
  },
  heroTitle: {
    color: '#fff',
    fontSize: 22,
    lineHeight: 27,
    fontWeight: '900',
    letterSpacing: -0.3,
  },
  heroCta: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: Radius.full,
  },
  heroCtaText: {
    color: '#fff',
    fontSize: 12.5,
    fontWeight: '800',
  },
  dotsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  dotActive: {
    width: 18,
  },
  posterGrid: {
    flexDirection: 'row',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.base,
    height: 196,
  },
  posterLarge: {
    flex: 1.15,
    borderRadius: 18,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  posterStack: {
    flex: 1,
    gap: Spacing.sm,
  },
  posterSmall: {
    flex: 1,
    borderRadius: 16,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  posterOverlay: {
    padding: 12,
    backgroundColor: 'rgba(15,12,10,0.48)',
    gap: 4,
  },
  posterOverlaySm: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: 'rgba(15,12,10,0.48)',
  },
  posterBadge: {
    color: '#FDBA74',
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 1,
  },
  posterTitle: {
    color: '#fff',
    fontSize: 15,
    lineHeight: 19,
    fontWeight: '800',
  },
  posterTitleSm: {
    color: '#fff',
    fontSize: 12.5,
    fontWeight: '800',
  },
  gallerySection: {
    gap: Spacing.sm,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.base,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  seeAll: {
    fontSize: 13,
    fontWeight: '700',
  },
  galleryRow: {
    paddingHorizontal: Spacing.base,
    gap: Spacing.sm,
  },
  photoCard: {
    width: 148,
    height: 168,
    borderRadius: 16,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  photoCardOverlay: {
    padding: 10,
    backgroundColor: 'rgba(15,12,10,0.52)',
    gap: 2,
  },
  photoCardName: {
    color: '#fff',
    fontSize: 12.5,
    fontWeight: '700',
  },
  photoCardPrice: {
    color: '#FDBA74',
    fontSize: 12,
    fontWeight: '800',
  },
});
