import * as Linking from 'expo-linking';
import { DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useRef } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { Colors, MaxContentWidth, SheetCornerRadius } from '@/constants/theme';
import { CartProvider, useCart } from '@/context/cart-context';
import { lookupDiningTable } from '@/services/menu-api';

function extractTableCodeFromUrl(url: string): string | null {
  try {
    const parsed = Linking.parse(url);
    const qTable = parsed.queryParams?.table;
    if (typeof qTable === 'string' && qTable.trim()) {
      return qTable.trim();
    }
    const path = (parsed.path || '').replace(/^\/+/, '');
    if (path.startsWith('t/')) {
      const code = decodeURIComponent(path.slice(2).split('/')[0] || '').trim();
      if (code) return code;
    }
  } catch {
    // ignore malformed deep link
  }
  return null;
}

function QrDeepLinkListener() {
  const url = Linking.useURL();
  const { setSelectedTable } = useCart();
  const lastHandledRef = useRef<string>('');

  useEffect(() => {
    if (!url || url === lastHandledRef.current) return;
    const code = extractTableCodeFromUrl(url);
    if (!code) return;
    lastHandledRef.current = url;
    void lookupDiningTable(code)
      .then((table) => setSelectedTable(table))
      .catch(() => {
        // Table lookup errors are surfaced if user opens /t/[code] directly
      });
  }, [url, setSelectedTable]);

  return null;
}

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const themeColors = Colors.light;

  useEffect(() => {
    void SplashScreen.hideAsync();
  }, []);

  const navigator = (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="(tabs)" />
      <Stack.Screen
        name="scan-qr"
        options={{
          presentation: Platform.OS === 'web' ? 'card' : 'fullScreenModal',
          animation: 'slide_from_bottom',
        }}
      />
      <Stack.Screen name="t/[code]" options={{ presentation: 'card' }} />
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
        <QrDeepLinkListener />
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
