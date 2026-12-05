import { DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { Colors, MaxContentWidth, SheetCornerRadius } from '@/constants/theme';
import { CartProvider } from '@/context/cart-context';

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const themeColors = Colors.light;

  useEffect(() => {
    void SplashScreen.hideAsync();
  }, []);

  const navigator = (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="orders" options={{ presentation: 'card' }} />
      <Stack.Screen
        name="product/[id]"
        options={{
          presentation: Platform.OS === 'web' ? 'card' : 'formSheet',
          animation: 'slide_from_bottom',
          sheetAllowedDetents: [0.94],
          sheetCornerRadius: SheetCornerRadius,
          contentStyle: { backgroundColor: themeColors.surface },
        }}
      />
      <Stack.Screen
        name="cart"
        options={{
          presentation: Platform.OS === 'web' ? 'card' : 'formSheet',
          animation: 'slide_from_bottom',
          sheetAllowedDetents: [0.94],
          sheetCornerRadius: SheetCornerRadius,
          contentStyle: { backgroundColor: themeColors.surface },
        }}
      />
      <Stack.Screen
        name="checkout"
        options={{
          presentation: 'card',
          animation: 'slide_from_right',
        }}
      />
    </Stack>
  );

  return (
    <ThemeProvider value={DefaultTheme}>
      <CartProvider>
        {Platform.OS === 'web' ? (
          <View
            style={[
              styles.webBackdrop,
              { backgroundColor: themeColors.backgroundElement },
            ]}>
            <View
              style={[
                styles.webPhoneFrame,
                {
                  backgroundColor: themeColors.background,
                  borderColor: themeColors.border,
                },
              ]}>
              {navigator}
            </View>
          </View>
        ) : (
          navigator
        )}
      </CartProvider>
    </ThemeProvider>
  );
}

const styles = StyleSheet.create({
  webBackdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  webPhoneFrame: {
    flex: 1,
    width: '100%',
    maxWidth: MaxContentWidth,
    overflow: 'hidden',
    borderLeftWidth: 1,
    borderRightWidth: 1,
  },
});
