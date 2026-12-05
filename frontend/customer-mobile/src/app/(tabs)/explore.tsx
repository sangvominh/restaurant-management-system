/**
 * FILE: (tabs)/explore.tsx
 * VAI TRÒ: Màn hình Tài khoản trên ứng dụng di động khách hàng (đăng nhập/hồ sơ thành viên, thông tin phiên bàn/giỏ hàng hiện tại và lối tắt theo dõi đơn hàng).
 * LUỒNG NGHIỆP VỤ: Thuộc luồng tài khoản & thành viên; nhúng MemberAccount (components/member-account.tsx), đọc CartContext và điều hướng sang /cart, /orders.
 */

import { router } from "expo-router";
import { MemberAccount } from '@/components/member-account';
import { SymbolView, type SymbolViewProps } from "expo-symbols";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";

import {
  MaxContentWidth,
  Radius,
  Spacing,
  TabBar,
  Typography,
} from "@/constants/theme";
import { useCart } from "@/context/cart-context";
import { useTheme } from "@/hooks/use-theme";
import { cleanDisplayLabel, formatVnd } from "@/utils/format";

interface AccountRowProps {
  icon: SymbolViewProps["name"];
  title: string;
  subtitle: string;
  onPress?: () => void;
  actionLabel?: string;
  isLast?: boolean;
}

/**
 * Component 1 dòng tùy chọn trong thẻ nhóm cài đặt/tài khoản (icon + tiêu đề + mô tả + nút điều hướng).
 */
function AccountGroupRow({
  icon,
  title,
  subtitle,
  onPress,
  actionLabel,
  isLast = false,
}: AccountRowProps) {
  const theme = useTheme();

  const content = (
    <View style={styles.rowInner}>
      <View
        style={[
          styles.rowIconWrap,
          { backgroundColor: theme.backgroundElement },
        ]}
      >
        <SymbolView name={icon} size={18} tintColor={theme.textSecondary} />
      </View>

      <View style={styles.rowTextCol}>
        <Text style={[styles.rowTitle, { color: theme.text }]}>{title}</Text>
        <Text style={[styles.rowSubtitle, { color: theme.textSecondary }]}>
          {subtitle}
        </Text>
      </View>

      {actionLabel ? (
        <Text style={[styles.rowActionLabel, { color: theme.primary }]}>
          {actionLabel}
        </Text>
      ) : null}

      {onPress ? (
        <SymbolView
          name={{
            ios: "chevron.right",
            android: "chevron_right",
            web: "chevron_right",
          }}
          size={15}
          tintColor={theme.textMuted}
        />
      ) : null}
    </View>
  );

  return (
    <View
      style={[
        !isLast && {
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: theme.border,
        },
      ]}
    >
      {onPress ? (
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.rowPressable,
            pressed && { backgroundColor: theme.backgroundElement },
          ]}
        >
          {content}
        </Pressable>
      ) : (
        <View style={styles.rowPressable}>{content}</View>
      )}
    </View>
  );
}

/**
 * Component màn hình Tài khoản (AccountScreen): hiển thị biểu mẫu thành viên, trạng thái bàn/giỏ hàng đang dùng và các mục tiện ích.
 */
export default function AccountScreen() {
  // Gọi useTheme (hooks/use-theme.ts) lấy bảng màu, useSafeAreaInsets lấy khoảng trống đáy màn hình
  const theme = useTheme();
  const { bottom } = useSafeAreaInsets();
  // Gọi useCart (context/cart-context.tsx) lấy bàn đang chọn, số dòng món và tổng tạm tính hiện tại của phiên
  const { selectedTable, lineCount, subtotal } = useCart();

  // Dùng cleanDisplayLabel (utils/format.ts) chuẩn hóa tên bàn + khu vực và ghép câu mô tả phiên dùng bữa hiện tại
  const tableName = selectedTable ? cleanDisplayLabel(selectedTable.name) : "";
  const tableArea = selectedTable ? cleanDisplayLabel(selectedTable.area) : "";
  const sessionSubtitle = selectedTable
    ? `Bàn đang chọn: Bàn ${tableName}${tableArea ? ` · ${tableArea}` : ""}`
    : "Hình thức hiện tại: Mang đi";

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <SafeAreaView edges={["top"]} style={styles.safeTop}>
        <View style={styles.topHeader}>
          <Text style={[styles.kicker, { color: theme.accent }]}>
            KHÔNG GIAN CỦA BẠN
          </Text>
          <Text style={[styles.screenTitle, { color: theme.text }]}>
            Tài khoản
          </Text>
        </View>
      </SafeAreaView>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: bottom + TabBar.space + Spacing.base },
        ]}
      >
        <View style={styles.container}>
          <MemberAccount />


          {/* Nhóm phiên gọi món hiện tại */}
          <View style={styles.sectionBlock}>
            <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>
              PHIÊN DÙNG BỮA HIỆN TẠI
            </Text>
            <View
              style={[
                styles.groupedCard,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <AccountGroupRow
                icon={
                  selectedTable
                    ? {
                        ios: "fork.knife",
                        android: "table_restaurant",
                        web: "table_restaurant",
                      }
                    : {
                        ios: "bag",
                        android: "takeout_dining",
                        web: "takeout_dining",
                      }
                }
                title={selectedTable ? `Bàn ${tableName}` : "Mang đi"}
                subtitle={sessionSubtitle}
                actionLabel="Thực đơn"
                onPress={() => router.push("/")}
                isLast={lineCount === 0}
              />

              {lineCount > 0 ? (
                <AccountGroupRow
                  icon={{
                    ios: "bag.fill",
                    android: "shopping_bag",
                    web: "shopping_bag",
                  }}
                  title="Giỏ hàng đang chọn"
                  subtitle={`${lineCount} món · Tạm tính ${formatVnd(subtotal)}`}
                  actionLabel="Xem giỏ"
                  onPress={() => router.push("/cart")}
                  isLast
                />
              ) : null}
            </View>
          </View>

          {/* Nhóm quyền lợi thành viên & lịch sử */}
          <View style={styles.sectionBlock}>
            <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>
              Tài khoản của bạn
            </Text>
            <View
              style={[
                styles.groupedCard,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <AccountGroupRow
                icon={{
                  ios: "tag",
                  android: "local_offer",
                  web: "local_offer",
                }}
                title="Khuyến mãi & Voucher"
                subtitle="Chọn ưu đãi trong giỏ hàng sau khi đăng nhập"
              />
              <AccountGroupRow
                icon={{
                  ios: "doc.text",
                  android: "receipt_long",
                  web: "receipt_long",
                }}
                title="Theo dõi đơn hàng"
                subtitle="Lịch sử các đơn đã đặt và trạng thái đơn"
                onPress={() => router.push("/orders")}
              />
              <AccountGroupRow
                icon={{ ios: "person", android: "person", web: "person" }}
                title="Thông tin cá nhân"
                subtitle="Chỉnh sửa trong biểu mẫu hồ sơ phía trên"
                actionLabel=""
              />
              <AccountGroupRow
                icon={{
                  ios: "mappin",
                  android: "location_on",
                  web: "location_on",
                }}
                title="Địa chỉ đã lưu"
                subtitle="Tỉnh/TP và địa chỉ trong hồ sơ phía trên"
                actionLabel=""
                isLast
              />
            </View>
          </View>

          {/* Thông tin nhà hàng */}
          <View style={styles.sectionBlock}>
            <Text style={[styles.sectionLabel, { color: theme.textMuted }]}>
              Hỗ trợ
            </Text>
            <View
              style={[
                styles.groupedCard,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <AccountGroupRow
                icon={{ ios: "clock", android: "schedule", web: "schedule" }}
                title="Giờ phục vụ"
                subtitle="bbqHouse • Mở cửa 10:00 – 22:00"
              />
              <AccountGroupRow
                icon={{ ios: "bubble", android: "chat", web: "chat" }}
                title="Liên hệ và góp ý"
                subtitle="Chia sẻ trải nghiệm của bạn"
                actionLabel="Sắp có"
              />
              <AccountGroupRow
                icon={{
                  ios: "checkmark.shield",
                  android: "verified_user",
                  web: "verified_user",
                }}
                title="Chính sách bảo mật"
                subtitle="Thông tin và quyền riêng tư"
                actionLabel="Sắp có"
                isLast
              />
            </View>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  safeTop: {
    zIndex: 5,
  },
  topHeader: { paddingTop: 28, paddingHorizontal: 20, gap: 5 },
  kicker: { fontSize: 10, fontWeight: "700", letterSpacing: 0.8 },
  screenTitle: { fontSize: 26, fontWeight: "800", letterSpacing: -0.8 },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 24,
    alignItems: "center",
  },
  container: {
    width: "100%",
    maxWidth: MaxContentWidth,
    gap: Spacing.base,
  },
  card: {
    borderRadius: 20,
    overflow: "hidden",
    gap: Spacing.md,
  },
  profileHeader: {
    padding: 20,
    paddingBottom: 0,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: Spacing.md,
  },
  avatarCircle: {
    width: 56,
    height: 56,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  profileInfo: {
    flex: 1,
    gap: Spacing.xs,
  },
  profileTitle: {
    ...Typography.titleMd,
  },
  profileDesc: {
    ...Typography.captionSm,
  },
  browseButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  browseText: { fontWeight: "700", fontSize: 13 },
  sectionBlock: {
    gap: Spacing.sm,
  },
  sectionLabel: {
    ...Typography.badge,
    paddingHorizontal: Spacing.xs,
  },
  groupedCard: {
    borderRadius: Spacing.base,
    borderWidth: 1,
    overflow: "hidden",
  },
  rowPressable: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
  },
  rowInner: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.md,
  },
  rowIconWrap: {
    width: 34,
    height: 34,
    borderRadius: Radius.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  rowTextCol: {
    flex: 1,
    minWidth: 0,
    gap: Spacing.xxs,
  },
  rowTitle: {
    ...Typography.caption,
  },
  rowSubtitle: {
    ...Typography.captionSm,
  },
  rowActionLabel: {
    ...Typography.caption,
  },
});
