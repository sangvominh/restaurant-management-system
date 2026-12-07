/**
 * FILE: table-selector-modal.tsx
 * VAI TRÒ: Hộp thoại gọn gàng cho khách trên mobile chọn "Đặt mang đi", quét mã QR tại bàn hoặc nhập mã bàn.
 */

import { CameraView, useCameraPermissions } from 'expo-camera';
import { SymbolView } from 'expo-symbols';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { MaxContentWidth, Overlay, Radius, Shadows, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { ApiError } from '@/services/api-client';
import { lookupDiningTable } from '@/services/menu-api';
import type { DiningTableInfo } from '@/types/menu';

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

export interface TableSelectorModalProps {
  visible: boolean;
  selectedTable: DiningTableInfo | null;
  isPreviewMode?: boolean;
  initialOpenScanner?: boolean;
  onSelectTable: (table: DiningTableInfo | null) => void;
  onClose: () => void;
}

export function TableSelectorModal({
  visible,
  selectedTable,
  initialOpenScanner = false,
  onSelectTable,
  onClose,
}: TableSelectorModalProps) {
  const theme = useTheme();
  const [code, setCode] = useState<string>(selectedTable?.code ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [showManualInput, setShowManualInput] = useState(false);
  const [permission, requestPermission] = useCameraPermissions();
  const scanLockRef = useRef(false);

  useEffect(() => {
    if (!visible) {
      setScannerOpen(false);
      setShowManualInput(false);
      setErrorMessage(null);
      return;
    }
    setCode(selectedTable?.code ?? '');
    if (initialOpenScanner) {
      void handleOpenScanner();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, initialOpenScanner]);

  async function handleOpenScanner() {
    setErrorMessage(null);
    if (Platform.OS === 'web') {
      setErrorMessage('Trên trình duyệt máy tính, hãy nhập mã bàn hoặc mở trực tiếp link QR.');
      return;
    }
    if (!permission?.granted) {
      const result = await requestPermission();
      if (!result.granted) {
        setErrorMessage('Vui lòng cấp quyền Camera để quét mã QR tại bàn.');
        return;
      }
    }
    scanLockRef.current = false;
    setScannerOpen(true);
  }

  function handleBarcodeScanned(data: string) {
    if (scanLockRef.current) return;
    const extracted = extractTableCodeFromQr(data);
    if (!extracted) return;
    scanLockRef.current = true;
    setScannerOpen(false);
    setCode(extracted);
    void handleConfirmCode(extracted);
  }

  async function handleConfirmCode(rawCode?: string) {
    const target = (rawCode ?? code).trim();
    if (!target) {
      setErrorMessage('Vui lòng nhập mã bàn.');
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);
    try {
      const verified = await lookupDiningTable(target);
      onSelectTable(verified);
      onClose();
    } catch (error) {
      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage('Không tìm thấy bàn này. Vui lòng kiểm tra lại mã bàn.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  function handleSelectTakeaway() {
    setErrorMessage(null);
    onSelectTable(null);
    onClose();
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.backdrop}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <View
          style={[
            styles.sheet,
            Shadows.raised,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          <View style={styles.header}>
            <Text style={[styles.title, { color: theme.text }]}>Hình thức dùng bữa</Text>
            <Pressable
              onPress={onClose}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Đóng"
              style={[styles.closeButton, { backgroundColor: theme.backgroundElement }]}
            >
              <SymbolView
                name={{ ios: 'xmark', android: 'close', web: 'close' }}
                size={14}
                tintColor={theme.textSecondary}
              />
            </Pressable>
          </View>

          {/* Ưu tiên 1: Nút Quét mã QR tại bàn nổi bật nhất */}
          <Pressable
            onPress={() => (scannerOpen ? setScannerOpen(false) : void handleOpenScanner())}
            style={({ pressed }) => [
              styles.primaryQrButton,
              {
                backgroundColor: theme.primary,
                opacity: pressed ? 0.88 : 1,
              },
            ]}
          >
            <View style={styles.primaryQrIcon}>
              <SymbolView
                name={{
                  ios: 'qrcode.viewfinder',
                  android: 'qr_code_scanner',
                  web: 'qr_code_scanner',
                }}
                size={22}
                tintColor="#fff"
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.primaryQrTitle}>
                {scannerOpen ? 'Đóng camera quét mã' : 'Quét mã QR tại bàn'}
              </Text>
              <Text style={styles.primaryQrSubtitle}>
                Nhanh nhất · Hướng camera vào mã QR trên bàn
              </Text>
            </View>
            <SymbolView
              name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }}
              size={15}
              tintColor="rgba(255,255,255,0.85)"
            />
          </Pressable>

          {scannerOpen && (
            <View style={[styles.cameraBox, { borderColor: theme.border }]}>
              <CameraView
                style={{ flex: 1 }}
                facing="back"
                barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                onBarcodeScanned={({ data }) => handleBarcodeScanned(data)}
              />
            </View>
          )}

          {/* Ưu tiên 2: Đặt mang đi */}
          <Pressable
            onPress={handleSelectTakeaway}
            style={[
              styles.optionCard,
              {
                backgroundColor: !selectedTable ? theme.primarySoft : theme.background,
                borderColor: !selectedTable ? theme.primary : theme.border,
              },
            ]}
          >
            <View
              style={[
                styles.optionIcon,
                { backgroundColor: !selectedTable ? theme.surface : theme.backgroundElement },
              ]}
            >
              <SymbolView
                name={{ ios: 'bag', android: 'takeout_dining', web: 'takeout_dining' }}
                size={18}
                tintColor={!selectedTable ? theme.primary : theme.textSecondary}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.optionTitle, { color: theme.text }]}>Đặt mang đi</Text>
              <Text style={[styles.optionDesc, { color: theme.textSecondary }]}>
                Nhận món tại quầy
              </Text>
            </View>
            {!selectedTable && (
              <SymbolView
                name={{ ios: 'checkmark', android: 'check', web: 'check' }}
                size={16}
                tintColor={theme.primary}
              />
            )}
          </Pressable>

          {/* Ưu tiên 3 (ẩn gọn): Nhập mã bàn thủ công */}
          <View style={styles.section}>
            <Pressable
              onPress={() => setShowManualInput(prev => !prev)}
              hitSlop={6}
              style={styles.manualToggleRow}
            >
              <Text style={[styles.manualToggleText, { color: theme.textSecondary }]}>
                {showManualInput ? 'Ẩn nhập mã thủ công ▴' : 'Hoặc nhập mã bàn thủ công ▾'}
              </Text>
            </Pressable>

            {showManualInput && (
              <View style={styles.inputRow}>
                <TextInput
                  value={code}
                  onChangeText={(value) => {
                    setCode(value);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  placeholder="Nhập mã bàn (VD: A01)..."
                  placeholderTextColor={theme.textMuted}
                  autoCapitalize="characters"
                  returnKeyType="done"
                  onSubmitEditing={() => void handleConfirmCode()}
                  style={[
                    styles.input,
                    {
                      backgroundColor: theme.background,
                      borderColor: errorMessage ? theme.dangerText : theme.border,
                      color: theme.text,
                    },
                  ]}
                />
                <Pressable
                  onPress={() => void handleConfirmCode()}
                  disabled={submitting}
                  style={({ pressed }) => [
                    styles.confirmBtn,
                    {
                      backgroundColor: theme.backgroundElement,
                      borderWidth: 1,
                      borderColor: theme.border,
                      opacity: submitting ? 0.6 : pressed ? 0.85 : 1,
                    },
                  ]}
                >
                  {submitting ? (
                    <ActivityIndicator size="small" color={theme.text} />
                  ) : (
                    <Text style={[styles.confirmBtnText, { color: theme.text }]}>Xác nhận</Text>
                  )}
                </Pressable>
              </View>
            )}

            {errorMessage && (
              <Text style={[styles.errorText, { color: theme.dangerText }]}>{errorMessage}</Text>
            )}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: Overlay.scrim,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.base,
  },
  sheet: {
    width: '100%',
    maxWidth: MaxContentWidth - 24,
    borderRadius: Radius.xl,
    borderWidth: 1,
    padding: 18,
    gap: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
  },
  closeButton: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: Radius.lg,
    borderWidth: 1.5,
  },
  optionIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  optionDesc: {
    fontSize: 12,
    marginTop: 2,
  },
  section: {
    gap: 10,
  },
  primaryQrButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: 14,
    borderRadius: Radius.lg,
  },
  primaryQrIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryQrTitle: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '800',
  },
  primaryQrSubtitle: {
    color: 'rgba(255,255,255,0.88)',
    fontSize: 11.5,
    marginTop: 2,
  },
  manualToggleRow: {
    alignItems: 'center',
    paddingVertical: 4,
  },
  manualToggleText: {
    fontSize: 12,
    fontWeight: '600',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  scanButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  scanButtonText: {
    fontSize: 12,
    fontWeight: '700',
  },
  cameraBox: {
    height: 210,
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1,
    backgroundColor: '#000',
  },
  inputRow: {
    flexDirection: 'row',
    gap: 8,
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderRadius: Radius.md,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 14,
  },
  confirmBtn: {
    borderRadius: Radius.md,
    paddingHorizontal: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  confirmBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  errorText: {
    fontSize: 12,
    fontWeight: '500',
  },
});
