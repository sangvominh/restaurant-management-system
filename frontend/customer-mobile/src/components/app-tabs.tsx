import { BlurView } from 'expo-blur';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { NativeTabs } from 'expo-router/native-tabs';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { useRouter } from 'expo-router';
import {
  Tabs,
  TabList,
  TabTrigger,
  TabSlot,
  type TabTriggerSlotProps,
  type TabListProps,
} from 'expo-router/ui';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FloatingCartBar } from '@/components/cart/floating-cart-bar';
import { ControlSize, Shadows, Spacing, TabBar, Typography } from '@/constants/theme';
import { useCart } from '@/context/cart-context';
import { useTheme } from '@/hooks/use-theme';

export default function AppTabs() {
  const router = useRouter();
  const theme = useTheme();
  const { lineCount } = useCart();

  // Dùng NativeTabs chuẩn của Apple trên iOS để có hiệu ứng Liquid Glass gốc + BottomAccessory cho thanh giỏ hàng (không hardcode khoảng trống)
  if (Platform.OS === 'ios') {
    return (
      <NativeTabs tintColor={theme.primary}>
        <NativeTabs.Trigger name="home">
          <NativeTabs.Trigger.Icon sf="house.fill" />
          <NativeTabs.Trigger.Label>Trang chủ</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="index">
          <NativeTabs.Trigger.Icon sf="fork.knife" />
          <NativeTabs.Trigger.Label>Thực đơn</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="rewards">
          <NativeTabs.Trigger.Icon sf="ticket.fill" />
          <NativeTabs.Trigger.Label>Ưu đãi</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="explore">
          <NativeTabs.Trigger.Icon sf="person" />
          <NativeTabs.Trigger.Label>Tài khoản</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        {lineCount > 0 ? (
          <NativeTabs.BottomAccessory>
            <FloatingCartBar embedded onPress={() => router.push('/cart')} />
          </NativeTabs.BottomAccessory>
        ) : null}
      </NativeTabs>
    );
  }

  return (
    <Tabs style={styles.slotWrapper}>
      <View style={styles.slotWrapper}>
        <TabSlot style={{ height: '100%' }} />
      </View>
      <TabList asChild>
        <CustomTabList>
          <TabTrigger name="home" href="/home" asChild>
            <TabButton
              symbolName={{ ios: 'house.fill', android: 'home', web: 'home' }}>
              Trang chủ
            </TabButton>
          </TabTrigger>
          <TabTrigger name="index" href="/" asChild>
            <TabButton
              symbolName={{ ios: 'fork.knife', android: 'restaurant', web: 'restaurant' }}>
              Thực đơn
            </TabButton>
          </TabTrigger>
          <TabTrigger name="rewards" href="/rewards" asChild>
            <TabButton
              symbolName={{ ios: 'ticket.fill', android: 'confirmation_number', web: 'confirmation_number' }}>
              Ưu đãi
            </TabButton>
          </TabTrigger>
          <TabTrigger name="explore" href="/explore" asChild>
            <TabButton
              symbolName={{ ios: 'person', android: 'person', web: 'person' }}>
              Tài khoản
            </TabButton>
          </TabTrigger>
        </CustomTabList>
      </TabList>
    </Tabs>
  );
}

export function TabButton({
  children,
  isFocused,
  symbolName,
  ref: _ref,
  ...props
}: TabTriggerSlotProps & { symbolName: SymbolViewProps['name'] }) {
  const theme = useTheme();
  const activeColor = isFocused ? theme.primary : theme.textSecondary;

  return (
    <Pressable
      {...props}
      accessibilityRole="tab"
      accessibilityState={{ selected: isFocused }}
      style={({ pressed }) => [styles.tabButton, pressed && styles.pressed]}>
      <View
        style={[
          styles.tabPill,
          isFocused && styles.tabPillActive,
        ]}>
        <SymbolView name={symbolName} size={18} tintColor={activeColor} />
        <Text
          style={[
            styles.tabLabel,
            { color: activeColor },
            isFocused && styles.tabLabelActive,
          ]}>
          {children}
        </Text>
      </View>
    </Pressable>
  );
}

export function CustomTabList(props: TabListProps) {
  const theme = useTheme();
  const { bottom, left, right } = useSafeAreaInsets();
  const useNativeLiquidGlass = Platform.OS === 'ios' && isLiquidGlassAvailable();

  return (
    <View
      {...props}
      accessibilityRole="tablist"
      style={[
        styles.barPosition,
        !useNativeLiquidGlass && Shadows.raised,
        { bottom: bottom + TabBar.gap, left: left + Spacing.lg, right: right + Spacing.lg },
      ]}>
      {useNativeLiquidGlass ? (
        <GlassView
          glassEffectStyle="regular"
          colorScheme="light"
          isInteractive
          style={styles.glassBar}>
          {props.children}
        </GlassView>
      ) : (
        <View
          style={[
            styles.bottomBar,
            { borderColor: 'rgba(255,255,255,0.72)' },
          ]}>
          {Platform.OS === 'ios' ? (
            <BlurView
              pointerEvents="none"
              intensity={68}
              tint="systemMaterialLight"
              style={StyleSheet.absoluteFill}
            />
          ) : (
            <View
              pointerEvents="none"
              style={[
                StyleSheet.absoluteFill,
                { backgroundColor: theme.translucentSurface },
                Platform.OS === 'web'
                  ? ({ backdropFilter: 'blur(22px) saturate(180%)' } as object)
                  : null,
              ]}
            />
          )}
          {props.children}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  slotWrapper: {
    flex: 1,
    minHeight: 0,
  },
  barPosition: {
    position: 'absolute',
    zIndex: 20,
    borderRadius: 999,
  },
  glassBar: {
    height: TabBar.height,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.xs,
    borderRadius: 999,
  },
  bottomBar: {
    height: TabBar.height,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.xs,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  tabButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: ControlSize.touch,
  },
  pressed: {
    opacity: 0.75,
  },
  tabPill: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    alignSelf: 'stretch',
    marginHorizontal: 3,
    paddingVertical: Spacing.sm,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  tabPillActive: {
    backgroundColor: 'rgba(255,255,255,0.45)',
    borderColor: 'rgba(255,255,255,0.75)',
  },
  tabLabel: {
    ...Typography.badge,
  },
  tabLabelActive: {
    fontWeight: '700',
  },
  qrTabButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
    paddingHorizontal: 16,
    borderRadius: 999,
    marginHorizontal: 4,
  },
  qrTabLabel: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
});
