import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCart } from '@/context/cart-context';
import { useTheme } from '@/hooks/use-theme';
import { lookupDiningTable } from '@/services/menu-api';

/**
 * Route nhận mã QR cố định tại bàn: /t/[code] (ví dụ: customermobile://t/BBQ-A01 hoặc /t/BBQ-A01)
 * Tự động tra cứu thông tin bàn, gắn vào giỏ hàng và chuyển thẳng vào thực đơn.
 */
export default function TableQrEntryScreen() {
  const { code } = useLocalSearchParams<{ code?: string }>();
  const router = useRouter();
  const theme = useTheme();
  const { setSelectedTable } = useCart();
  const [error, setError] = useState('');

  useEffect(() => {
    const cleaned = typeof code === 'string' ? decodeURIComponent(code).trim() : '';
    if (!cleaned) {
      router.replace('/(tabs)');
      return;
    }

    const controller = new AbortController();
    lookupDiningTable(cleaned, controller.signal)
      .then((table) => {
        if (controller.signal.aborted) return;
        setSelectedTable(table);
        router.replace('/(tabs)');
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setError(
          err instanceof Error
            ? err.message
            : `Không tìm thấy bàn với mã "${cleaned}".`,
        );
      });

    return () => controller.abort();
  }, [code, router, setSelectedTable]);

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      {error ? (
        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <Text style={[styles.title, { color: theme.text }]}>Không nhận diện được bàn</Text>
          <Text style={[styles.subtitle, { color: theme.textSecondary }]}>{error}</Text>
          <Pressable
            onPress={() => router.replace('/(tabs)')}
            style={[styles.button, { backgroundColor: theme.primary }]}
          >
            <Text style={styles.buttonText}>Vào thực đơn ngay</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.loadingBox}>
          <ActivityIndicator size="large" color={theme.primary} />
          <Text style={[styles.loadingText, { color: theme.text }]}>
            Đang nhận diện mã bàn từ QR…
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  loadingBox: {
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    fontSize: 15,
    fontWeight: '600',
  },
  card: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 16,
    borderWidth: 1,
    padding: 20,
    gap: 12,
    alignItems: 'center',
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  button: {
    marginTop: 4,
    borderRadius: 12,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
});
