import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useCart } from '@/context/cart-context';
import { useTheme } from '@/hooks/use-theme';
import { ApiError } from '@/services/api-client';
import { lookupDiningTable } from '@/services/menu-api';

function extractTableCodeFromQr(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const url = new URL(trimmed);
    const qTable = url.searchParams.get('table');
    if (qTable?.trim()) return qTable.trim();
    const match = url.pathname.match(/\/t\/([^/?#]+)/i);
    if (match?.[1]) return decodeURIComponent(match[1]).trim();
  } catch {
    const match = trimmed.match(/\/t\/([^/?#]+)/i);
    if (match?.[1]) return decodeURIComponent(match[1]).trim();
  }
  return trimmed;
}

export default function ScanQrScreen() {
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { selectedTable, setSelectedTable } = useCart();

  const [permission, requestPermission] = useCameraPermissions();
  const [manualOpen, setManualOpen] = useState(Platform.OS === 'web');
  const [code, setCode] = useState(selectedTable?.code ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scanLockRef = useRef(false);

  useEffect(() => {
    if (Platform.OS !== 'web' && permission && !permission.granted && permission.canAskAgain) {
      void requestPermission();
    }
  }, [permission, requestPermission]);

  function closeScreen() {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)');
    }
  }

  async function verifyAndSelect(rawValue: string) {
    const target = rawValue.trim();
    if (!target) {
      setError('Vui lòng nhập mã bàn.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const table = await lookupDiningTable(target);
      setSelectedTable(table);
      closeScreen();
    } catch (err) {
      scanLockRef.current = false;
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Không tìm thấy bàn này. Vui lòng thử quét lại hoặc nhập mã bàn.');
      }
    } finally {
      setBusy(false);
    }
  }

  function handleBarcodeScanned(data: string) {
    if (scanLockRef.current || busy || manualOpen) return;
    const extracted = extractTableCodeFromQr(data);
    if (!extracted) return;
    scanLockRef.current = true;
    void verifyAndSelect(extracted);
  }

  const cameraReady = Platform.OS !== 'web' && Boolean(permission?.granted);

  return (
    <View style={styles.root}>
      {cameraReady ? (
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={({ data }) => handleBarcodeScanned(data)}
        />
      ) : (
        <View style={[StyleSheet.absoluteFill, { backgroundColor: '#111318' }]} />
      )}

      {/* Lớp phủ tối nhẹ giúp khung quét nổi bật tự nhiên */}
      <View style={styles.overlay} pointerEvents="box-none">
        {/* Thanh trên cùng */}
        <View style={[styles.topBar, { paddingTop: insets.top + 12 }]}>
          <Pressable
            onPress={closeScreen}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Đóng"
            style={styles.iconCircle}
          >
            <SymbolView
              name={{ ios: 'xmark', android: 'close', web: 'close' }}
              size={18}
              tintColor="#FFFFFF"
            />
          </Pressable>
          <Text style={styles.headerTitle}>Quét mã QR tại bàn</Text>
          <View style={styles.topBarSpacer} />
        </View>

        {/* Khung quét lớn, tự nhiên ở giữa màn hình */}
        <View style={styles.centerArea} pointerEvents="none">
          {cameraReady ? (
            <>
              <View style={styles.scanFrame}>
                <View style={[styles.corner, styles.cornerTL]} />
                <View style={[styles.corner, styles.cornerTR]} />
                <View style={[styles.corner, styles.cornerBL]} />
                <View style={[styles.corner, styles.cornerBR]} />
                {busy && (
                  <View style={styles.scanningBadge}>
                    <ActivityIndicator color="#FFFFFF" />
                    <Text style={styles.scanningText}>Đang nhận diện bàn…</Text>
                  </View>
                )}
              </View>
              <Text style={styles.hintText}>
                Đưa mã QR trên bàn vào giữa khung hình
              </Text>
            </>
          ) : (
            <View style={styles.permissionBox}>
              <SymbolView
                name={{ ios: 'qrcode.viewfinder', android: 'qr_code_scanner', web: 'qr_code_scanner' }}
                size={44}
                tintColor="#FFFFFF"
              />
              <Text style={styles.permissionTitle}>
                {Platform.OS === 'web'
                  ? 'Nhập mã bàn thủ công'
                  : 'Cần quyền truy cập Camera'}
              </Text>
              <Text style={styles.permissionDesc}>
                {Platform.OS === 'web'
                  ? 'Trình duyệt máy tính không hỗ trợ quét trực tiếp. Hãy nhập mã bàn bên dưới.'
                  : 'Cho phép ứng dụng dùng camera để quét mã QR trên bàn nhanh chóng.'}
              </Text>
            </View>
          )}
        </View>

        {/* Thanh đáy: nhập thủ công backup khi không quét được */}
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={[styles.bottomArea, { paddingBottom: insets.bottom + 20 }]}
        >
          {error && (
            <View style={styles.errorBanner}>
              <Text style={styles.errorBannerText}>{error}</Text>
            </View>
          )}

          {Platform.OS !== 'web' && !permission?.granted && (
            <Pressable
              onPress={() => void requestPermission()}
              style={[styles.primaryAction, { backgroundColor: theme.primary }]}
            >
              <Text style={styles.primaryActionText}>Cấp quyền Camera</Text>
            </Pressable>
          )}

          {manualOpen ? (
            <View style={[styles.manualSheet, { backgroundColor: theme.surface }]}>
              <View style={styles.manualHeader}>
                <Text style={[styles.manualTitle, { color: theme.text }]}>
                  Nhập mã bàn thủ công
                </Text>
                {Platform.OS !== 'web' && (
                  <Pressable onPress={() => setManualOpen(false)} hitSlop={8}>
                    <Text style={[styles.manualClose, { color: theme.textSecondary }]}>
                      Quay lại quét
                    </Text>
                  </Pressable>
                )}
              </View>
              <View style={styles.manualRow}>
                <TextInput
                  value={code}
                  onChangeText={(value) => {
                    setCode(value);
                    if (error) setError(null);
                  }}
                  placeholder="Nhập mã bàn..."
                  placeholderTextColor={theme.textMuted}
                  autoCapitalize="characters"
                  returnKeyType="done"
                  onSubmitEditing={() => void verifyAndSelect(code)}
                  style={[
                    styles.manualInput,
                    {
                      color: theme.text,
                      borderColor: theme.border,
                      backgroundColor: theme.background,
                    },
                  ]}
                />
                <Pressable
                  disabled={busy}
                  onPress={() => void verifyAndSelect(code)}
                  style={[
                    styles.manualConfirm,
                    { backgroundColor: theme.primary, opacity: busy ? 0.6 : 1 },
                  ]}
                >
                  {busy ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.manualConfirmText}>Xác nhận</Text>
                  )}
                </Pressable>
              </View>
            </View>
          ) : (
            <Pressable
              onPress={() => setManualOpen(true)}
              style={styles.backupButton}
            >
              <Text style={styles.backupButtonText}>Không quét được? Nhập mã bàn thủ công</Text>
            </Pressable>
          )}
        </KeyboardAvoidingView>
      </View>
    </View>
  );
}

const FRAME_SIZE = 270;
const CORNER_SIZE = 32;
const CORNER_THICKNESS = 4;

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#000',
  },
  overlay: {
    flex: 1,
    justifyContent: 'space-between',
    backgroundColor: 'rgba(0,0,0,0.32)',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '700',
  },
  topBarSpacer: {
    width: 40,
  },
  centerArea: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    gap: 18,
  },
  scanFrame: {
    width: FRAME_SIZE,
    height: FRAME_SIZE,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.04)',
  },
  corner: {
    position: 'absolute',
    width: CORNER_SIZE,
    height: CORNER_SIZE,
    borderColor: '#FFFFFF',
  },
  cornerTL: {
    top: 0,
    left: 0,
    borderTopWidth: CORNER_THICKNESS,
    borderLeftWidth: CORNER_THICKNESS,
    borderTopLeftRadius: 20,
  },
  cornerTR: {
    top: 0,
    right: 0,
    borderTopWidth: CORNER_THICKNESS,
    borderRightWidth: CORNER_THICKNESS,
    borderTopRightRadius: 20,
  },
  cornerBL: {
    bottom: 0,
    left: 0,
    borderBottomWidth: CORNER_THICKNESS,
    borderLeftWidth: CORNER_THICKNESS,
    borderBottomLeftRadius: 20,
  },
  cornerBR: {
    bottom: 0,
    right: 0,
    borderBottomWidth: CORNER_THICKNESS,
    borderRightWidth: CORNER_THICKNESS,
    borderBottomRightRadius: 20,
  },
  scanningBadge: {
    backgroundColor: 'rgba(0,0,0,0.68)',
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
    alignItems: 'center',
    gap: 8,
  },
  scanningText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  hintText: {
    color: 'rgba(255,255,255,0.92)',
    fontSize: 14,
    fontWeight: '500',
    textAlign: 'center',
  },
  permissionBox: {
    alignItems: 'center',
    gap: 10,
    maxWidth: 300,
  },
  permissionTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
  },
  permissionDesc: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  bottomArea: {
    paddingHorizontal: 18,
    gap: 12,
  },
  errorBanner: {
    backgroundColor: 'rgba(185, 28, 28, 0.92)',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  errorBannerText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  primaryAction: {
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryActionText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  backupButton: {
    alignSelf: 'center',
    backgroundColor: 'rgba(0,0,0,0.52)',
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  backupButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  manualSheet: {
    borderRadius: 18,
    padding: 16,
    gap: 12,
  },
  manualHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  manualTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  manualClose: {
    fontSize: 13,
    fontWeight: '600',
  },
  manualRow: {
    flexDirection: 'row',
    gap: 8,
  },
  manualInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
  },
  manualConfirm: {
    borderRadius: 12,
    paddingHorizontal: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  manualConfirmText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
});
