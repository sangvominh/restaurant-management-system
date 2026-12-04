import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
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

export default function CheckoutScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { items, selectedTable, orderNote, subtotal, toOrderDraftPayload } = useCart();
  const draftPayload = toOrderDraftPayload();

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <SafeAreaView edges={['top']} style={styles.topSafe}>
        <View
          style={[
            styles.headerBar,
            { backgroundColor: theme.surface, borderBottomColor: theme.border },
          ]}>
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/cart'))}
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

      <ScrollView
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

          <View style={[styles.divider, { backgroundColor: theme.border }]} />

          <View style={styles.totalRow}>
            <Text style={[styles.totalLabel, { color: theme.text }]}>
              Tổng tạm tính
            </Text>
            <Text style={[styles.totalValue, { color: theme.primary }]}>
              {formatVnd(subtotal)}
            </Text>
          </View>
        </View>

        <View
          style={[
            styles.noticeBox,
            { backgroundColor: theme.primarySoft, borderColor: theme.border },
          ]}>
          <Text style={[styles.noticeText, { color: theme.primary }]}>
            Tính năng gửi đơn trực tuyến đang được kết nối. Bạn có thể quay lại chỉnh sửa giỏ hàng hoặc đưa màn hình này cho nhân viên xác nhận tại quầy.
          </Text>
        </View>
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
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/cart'))}
          style={({ pressed }) => [
            styles.primaryBtn,
            { backgroundColor: theme.primary, opacity: pressed ? 0.88 : 1 },
          ]}>
          <Text style={styles.primaryBtnText}>Sửa giỏ hàng</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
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
