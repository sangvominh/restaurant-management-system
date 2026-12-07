/**
 * FILE: (tabs)/rewards.tsx
 * VAI TRÒ: Màn hình Ưu đãi & Tích lũy Steak (thẻ hạng thành viên tính theo tổng chi tiêu thật, săn & lưu mã voucher từ hệ thống khuyến mãi nhà hàng).
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, useFocusEffect } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { Radius, Shadows, Spacing, TabBar } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { apiRequest } from '@/services/api-client';
import { getMemberToken } from '@/services/member-storage';
import { formatVnd } from '@/utils/format';

interface PublicPromotion {
  id?: string;
  code: string;
  name: string;
  category: 'ORDER' | 'PRODUCT' | 'VOUCHER' | string;
  discountType?: 'PERCENT' | 'FIXED';
  discountValue?: string;
  minOrderAmount?: string;
  endAt?: string;
}

interface CustomerOrderSummary {
  id: string;
  status: string;
  total: string;
}

function getTierInfo(steaks: number) {
  if (steaks >= 30) {
    return {
      name: 'Master Grill',
      nextLabel: 'Bạn đã đạt hạng cao nhất',
      progress: 1,
      accent: '#F59E0B',
    };
  }
  if (steaks >= 10) {
    return {
      name: 'Steak Lover',
      nextLabel: `Còn ${30 - steaks} Steak để lên Master Grill`,
      progress: (steaks - 10) / 20,
      accent: '#FB923C',
    };
  }
  return {
    name: 'Thành viên Mới',
    nextLabel: `Còn ${10 - steaks} Steak để lên Steak Lover`,
    progress: steaks / 10,
    accent: '#FDBA74',
  };
}

function formatBadge(p: PublicPromotion): string {
  if (!p.discountValue || Number(p.discountValue) <= 0) return 'ƯU ĐÃI';
  if (p.discountType === 'PERCENT') return `-${Number(p.discountValue)}%`;
  const val = Number(p.discountValue);
  if (val >= 1000) return `-${Math.round(val / 1000)}K`;
  return `-${val}đ`;
}

export default function RewardsScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();

  const [promotions, setPromotions] = useState<PublicPromotion[]>([]);
  const [savedCode, setSavedCode] = useState<string>('');
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [totalSpent, setTotalSpent] = useState(0);
  const [orderCount, setOrderCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const loadData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    try {
      const [token, savedPromo, promoList] = await Promise.all([
        getMemberToken(),
        AsyncStorage.getItem('customer-promotion'),
        apiRequest<PublicPromotion[]>('/api/public/promotions').catch(() => []),
      ]);

      setIsLoggedIn(Boolean(token));
      setSavedCode(savedPromo?.trim().toUpperCase() || '');
      setPromotions(Array.isArray(promoList) ? promoList : []);

      if (token) {
        const orders = await apiRequest<CustomerOrderSummary[]>('/api/customer/orders', {
          token,
        }).catch(() => []);
        const validOrders = Array.isArray(orders)
          ? orders.filter(o => o.status !== 'REJECTED' && o.status !== 'CANCELLED')
          : [];
        const spent = validOrders.reduce((sum, o) => sum + Number(o.total || 0), 0);
        setTotalSpent(spent);
        setOrderCount(validOrders.length);
      } else {
        setTotalSpent(0);
        setOrderCount(0);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadData(false);
    }, [loadData]),
  );

  async function handleClaimVoucher(promo: PublicPromotion) {
    const code = promo.code.trim().toUpperCase();
    await AsyncStorage.setItem('customer-promotion', code).catch(() => {});
    setSavedCode(code);
    setToast(`Đã lưu mã ${code} · Tự động áp dụng khi thanh toán`);
    setTimeout(() => setToast(null), 2600);
  }

  // Quy đổi chuẩn nhà hàng: mỗi 100.000đ chi tiêu = 1 Steak
  const steaks = Math.floor(totalSpent / 100_000);
  const tier = getTierInfo(steaks);
  const targetPct = Math.max(6, Math.min(100, Math.round(tier.progress * 100)));
  const progressAnim = useSharedValue(6);

  useEffect(() => {
    progressAnim.value = withTiming(targetPct, {
      duration: 650,
      easing: Easing.out(Easing.cubic),
    });
  }, [progressAnim, targetPct]);

  const progressFillStyle = useAnimatedStyle(() => ({
    width: `${progressAnim.value}%`,
  }));

  return (
    <SafeAreaView
      edges={Platform.OS === 'ios' ? ['top', 'left', 'right'] : ['top', 'left', 'right', 'bottom']}
      style={[styles.screen, { backgroundColor: theme.background }]}>
      {toast ? (
        <View
          style={[
            styles.toastPill,
            Shadows.raised,
            { top: insets.top + Spacing.sm, backgroundColor: theme.text },
          ]}>
          <Text style={[styles.toastText, { color: theme.background }]}>{toast}</Text>
        </View>
      ) : null}

      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void loadData(true)}
            tintColor={theme.primary}
          />
        }
        contentContainerStyle={[
          styles.content,
          { paddingBottom: Platform.OS === 'ios' ? insets.bottom + 84 : TabBar.space + Spacing.xl },
        ]}>
        <Text style={[styles.pageTitle, { color: theme.text }]}>Ưu đãi &amp; Tích Steak</Text>

        {/* Thẻ tích lũy Steak kiểu thành viên nhà hàng */}
        <View style={[styles.loyaltyCard, Shadows.raised]}>
          <View style={styles.loyaltyTop}>
            <View>
              <Text style={styles.loyaltyKicker}>BBQHOUSE REWARDS</Text>
              <Text style={[styles.loyaltyTier, { color: tier.accent }]}>{tier.name}</Text>
            </View>
            <View style={styles.steakBadge}>
              <SymbolView
                name={{ ios: 'flame.fill', android: 'local_fire_department', web: 'local_fire_department' }}
                size={18}
                tintColor="#F97316"
              />
              <Text style={styles.steakCount}>{steaks}</Text>
              <Text style={styles.steakUnit}>Steak</Text>
            </View>
          </View>

          <View style={styles.progressTrack}>
            <Animated.View
              style={[
                styles.progressFill,
                progressFillStyle,
                { backgroundColor: tier.accent },
              ]}
            />
          </View>

          <View style={styles.loyaltyBottom}>
            <Text style={styles.loyaltyHint}>{tier.nextLabel}</Text>
            <Text style={styles.loyaltyRule}>100.000đ = 1 Steak</Text>
          </View>

          {isLoggedIn ? (
            <View style={styles.statsRow}>
              <Text style={styles.statsText}>
                Tổng tiêu dùng: <Text style={styles.statsBold}>{formatVnd(totalSpent)}</Text> · {orderCount} đơn
              </Text>
            </View>
          ) : (
            <Pressable
              onPress={() => router.navigate('/explore')}
              style={({ pressed }) => [styles.loginCta, { opacity: pressed ? 0.85 : 1 }]}>
              <Text style={styles.loginCtaText}>Đăng nhập để tích lũy Steak của bạn ›</Text>
            </Pressable>
          )}
        </View>

        {/* Khu vực săn Voucher */}
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>Săn Voucher hôm nay</Text>
          <Text style={[styles.sectionCount, { color: theme.textMuted }]}>
            {promotions.length} ưu đãi
          </Text>
        </View>

        {loading ? (
          <View style={styles.loadingWrap}>
            <ActivityIndicator color={theme.primary} />
          </View>
        ) : promotions.length === 0 ? (
          <View
            style={[
              styles.emptyCard,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}>
            <SymbolView
              name={{ ios: 'ticket', android: 'confirmation_number', web: 'confirmation_number' }}
              size={28}
              tintColor={theme.textMuted}
            />
            <Text style={[styles.emptyTitle, { color: theme.text }]}>
              Chưa có voucher mở săn hôm nay
            </Text>
            <Text style={[styles.emptyDesc, { color: theme.textSecondary }]}>
              Đặt món tại bbqHouse để tích lũy Steak và nhận ưu đãi độc quyền sớm nhất.
            </Text>
          </View>
        ) : (
          <View style={styles.voucherList}>
            {promotions.map(promo => {
              const isSaved = savedCode === promo.code.toUpperCase();
              return (
                <View
                  key={promo.code}
                  style={[
                    styles.ticketCard,
                    Shadows.raised,
                    { backgroundColor: theme.surface, borderColor: theme.border },
                  ]}>
                  <View style={[styles.ticketLeft, { backgroundColor: theme.primarySoft }]}>
                    <Text style={[styles.ticketBadge, { color: theme.primary }]}>
                      {formatBadge(promo)}
                    </Text>
                    <Text style={[styles.ticketCat, { color: theme.primary }]}>
                      {promo.category === 'VOUCHER' ? 'VOUCHER' : promo.category === 'PRODUCT' ? 'MÓN ĂN' : 'HÓA ĐƠN'}
                    </Text>
                  </View>

                  <View style={styles.ticketBody}>
                    <Text numberOfLines={2} style={[styles.ticketName, { color: theme.text }]}>
                      {promo.name}
                    </Text>
                    <Text style={[styles.ticketMeta, { color: theme.textSecondary }]}>
                      Mã: <Text style={{ fontWeight: '800', color: theme.text }}>{promo.code}</Text>
                      {promo.minOrderAmount && Number(promo.minOrderAmount) > 0
                        ? ` · Đơn từ ${formatVnd(promo.minOrderAmount)}`
                        : ''}
                    </Text>
                    <View style={styles.ticketFooter}>
                      <Text style={[styles.ticketExp, { color: theme.textMuted }]}>
                        {promo.endAt
                          ? `HSD: ${new Date(promo.endAt).toLocaleDateString('vi-VN')}`
                          : 'Áp dụng tại bbqHouse'}
                      </Text>
                      <Pressable
                        onPress={() => void handleClaimVoucher(promo)}
                        style={({ pressed }) => [
                          styles.claimBtn,
                          isSaved
                            ? { backgroundColor: theme.primarySoft, borderWidth: 1, borderColor: theme.primary }
                            : { backgroundColor: theme.primary },
                          pressed && { opacity: 0.85 },
                        ]}>
                        <Text
                          style={[
                            styles.claimBtnText,
                            { color: isSaved ? theme.primary : '#fff' },
                          ]}>
                          {isSaved ? 'Đã lưu ✓' : 'Săn mã'}
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: {
    padding: Spacing.base,
    gap: Spacing.base,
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
    fontSize: 12.5,
    fontWeight: '700',
    textAlign: 'center',
  },
  pageTitle: {
    fontSize: 22,
    fontWeight: '900',
    letterSpacing: -0.4,
  },
  loyaltyCard: {
    borderRadius: 20,
    padding: Spacing.lg,
    backgroundColor: '#1C1917',
    gap: 12,
  },
  loyaltyTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  loyaltyKicker: {
    color: 'rgba(255,255,255,0.6)',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  loyaltyTier: {
    fontSize: 20,
    fontWeight: '900',
    marginTop: 2,
  },
  steakBadge: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.1)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Radius.full,
  },
  steakCount: {
    color: '#fff',
    fontSize: 20,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  steakUnit: {
    color: '#FDBA74',
    fontSize: 11,
    fontWeight: '700',
  },
  progressTrack: {
    height: 7,
    borderRadius: 4,
    backgroundColor: 'rgba(255,255,255,0.15)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
  },
  loyaltyBottom: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  loyaltyHint: {
    color: 'rgba(255,255,255,0.82)',
    fontSize: 11.5,
    fontWeight: '600',
    flex: 1,
  },
  loyaltyRule: {
    color: 'rgba(255,255,255,0.5)',
    fontSize: 10.5,
    fontWeight: '600',
  },
  statsRow: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.14)',
    paddingTop: 10,
  },
  statsText: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 12,
  },
  statsBold: {
    color: '#fff',
    fontWeight: '800',
  },
  loginCta: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.14)',
    paddingTop: 10,
  },
  loginCtaText: {
    color: '#FDBA74',
    fontSize: 12.5,
    fontWeight: '700',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  sectionCount: {
    fontSize: 12,
    fontWeight: '600',
  },
  loadingWrap: {
    paddingVertical: 32,
    alignItems: 'center',
  },
  emptyCard: {
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: Spacing.xl,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  emptyDesc: {
    fontSize: 12.5,
    textAlign: 'center',
    lineHeight: 18,
  },
  voucherList: {
    gap: Spacing.sm,
  },
  ticketCard: {
    flexDirection: 'row',
    borderRadius: Radius.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  ticketLeft: {
    width: 82,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    gap: 3,
  },
  ticketBadge: {
    fontSize: 17,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  ticketCat: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  ticketBody: {
    flex: 1,
    padding: 12,
    gap: 5,
  },
  ticketName: {
    fontSize: 13.5,
    fontWeight: '700',
    lineHeight: 18,
  },
  ticketMeta: {
    fontSize: 11.5,
  },
  ticketFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  ticketExp: {
    fontSize: 11,
  },
  claimBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radius.full,
  },
  claimBtnText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
});
