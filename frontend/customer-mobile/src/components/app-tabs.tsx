import { BlurView } from 'expo-blur';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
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

import { ControlSize, Shadows, Spacing, TabBar, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export default function AppTabs() {
  return (
    <Tabs style={styles.slotWrapper}>
      <View style={styles.slotWrapper}>
        <TabSlot style={{ height: '100%' }} />
      </View>
      <TabList asChild>
        <CustomTabList>
          <TabTrigger name={Platform.OS === 'web' ? 'home' : 'index'} href="/" asChild>
            <TabButton
              symbolName={{ ios: 'fork.knife', android: 'restaurant', web: 'restaurant' }}>
              Thực đơn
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
  const activeColor = isFocused ? theme.accent : theme.text;

  return (
    <Pressable
      {...props}
      accessibilityRole="tab"
      accessibilityState={{ selected: isFocused }}
      style={({ pressed }) => [styles.tabButton, pressed && styles.pressed]}>
      <View
        style={[
          styles.tabPill,
          isFocused && { backgroundColor: theme.primarySoft },
        ]}>
        <SymbolView name={symbolName} size={17} tintColor={activeColor} />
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

  return (
    <View
      {...props}
      accessibilityRole="tablist"
      style={[
        styles.barPosition,
        Shadows.raised,
        { bottom: bottom + TabBar.gap, left: left + Spacing.base, right: right + Spacing.base },
      ]}>
      <View style={[styles.bottomBar, { borderColor: theme.border }]}>
        {Platform.OS === 'ios' ? (
          <BlurView
            pointerEvents="none"
            intensity={70}
            tint="light"
            style={StyleSheet.absoluteFill}
          />
        ) : (
          <View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, { backgroundColor: theme.translucentSurface }]}
          />
        )}
        {props.children}
      </View>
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
  },
  tabLabel: {
    ...Typography.badge,
  },
  tabLabelActive: {
    fontWeight: '700',
  },
});
