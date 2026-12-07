/**
 * FILE: (tabs)/explore.tsx
 * VAI TRÒ: Màn hình Tài khoản trên ứng dụng di động khách hàng (đăng nhập/đăng ký và hồ sơ thành viên).
 */

import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { MemberAccount } from '@/components/member-account';
import { MaxContentWidth, Spacing, TabBar, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export default function AccountScreen() {
  const theme = useTheme();
  const { bottom } = useSafeAreaInsets();

  return (
    <View style={[styles.screen, { backgroundColor: theme.background }]}>
      <SafeAreaView edges={['top']} style={styles.safeTop}>
        <View style={styles.topHeader}>
          <Text style={[styles.screenTitle, { color: theme.text }]}>
            Tài khoản
          </Text>
        </View>
      </SafeAreaView>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Platform.OS === 'ios' ? bottom + 84 : bottom + TabBar.space + Spacing.base },
        ]}
      >
        <View style={styles.container}>
          <MemberAccount />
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
  topHeader: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: Spacing.base,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.sm,
  },
  screenTitle: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  scrollContent: {
    paddingHorizontal: Spacing.base,
    paddingTop: Spacing.xs,
  },
  container: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
  },
});
