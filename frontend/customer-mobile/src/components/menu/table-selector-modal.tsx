/**
 * FILE: table-selector-modal.tsx
 * VAI TRÒ: Hộp thoại Modal cho phép khách trên mobile chọn hình thức "Đặt mang đi", nhập mã bàn thủ công hoặc chọn nhanh bàn gợi ý.
 * LUỒNG NGHIỆP VỤ: Thuộc luồng chọn bàn (mở từ (tabs)/index.tsx và app/cart.tsx); gọi lookupDiningTable (services/menu-api.ts) để xác thực mã bàn.
 */

import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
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

import { AirbnbColors, MaxContentWidth, Overlay, Radius, Shadows, Spacing, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { ApiError } from '@/services/api-client';
import { lookupDiningTable } from '@/services/menu-api';
import type { DiningTableInfo } from '@/types/menu';

const PRESET_TABLES: DiningTableInfo[] = [
  {
    id: '00000000-0000-4000-8000-000000000001',
    code: 'BBQ-A01',
    name: 'BBQ-A01',
    area: 'Trong nhà',
    status: 'ACTIVE',
  },
  {
    id: '00000000-0000-4000-8000-000000000002',
    code: 'BBQ-A02',
    name: 'BBQ-A02',
    area: 'Trong nhà',
    status: 'ACTIVE',
  },
  {
    id: '00000000-0000-4000-8000-000000000003',
    code: 'BBQ-B01',
    name: 'BBQ-B01',
    area: 'Sân vườn',
    status: 'ACTIVE',
  },
];

export interface TableSelectorModalProps {
  visible: boolean;
  selectedTable: DiningTableInfo | null;
  isPreviewMode: boolean;
  onSelectTable: (table: DiningTableInfo | null) => void;
  onClose: () => void;
}

/**
 * Component Modal chọn bàn / mang đi: xác thực mã bàn với backend (hoặc fallback bàn mẫu khi chạy preview mode) rồi trả kết quả qua onSelectTable.
 */
export function TableSelectorModal({
  visible,
  selectedTable,
  isPreviewMode,
  onSelectTable,
  onClose,
}: TableSelectorModalProps) {
  const theme = useTheme();
  const [code, setCode] = useState<string>(selectedTable?.code ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  /**
   * Kiểm tra và xác nhận mã bàn người dùng nhập hoặc bấm chọn nhanh.
   */
  async function handleConfirmCode(rawCode?: string) {
    // Bước 1: Kiểm tra mã bàn không rỗng
    const target = (rawCode ?? code).trim();
    if (!target) {
      setErrorMessage('Vui lòng nhập mã bàn (ví dụ: BBQ-A01)');
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);
    try {
      // Bước 2: Gọi API xác thực bàn đang hoạt động trên server
      const verified = await lookupDiningTable(target);
      onSelectTable(verified);
      onClose();
    } catch (error) {
      if (isPreviewMode) {
        const matchedPreset = PRESET_TABLES.find(
          t => t.code.toLowerCase() === target.toLowerCase(),
        );
        const fallbackTable: DiningTableInfo = matchedPreset ?? {
          id: `preview-${target.toUpperCase()}`,
          code: target.toUpperCase(),
          name: target.toUpperCase(),
          area: 'Khu phục vụ',
          status: 'ACTIVE',
        };
        onSelectTable(fallbackTable);
        onClose();
        return;
      }

      if (error instanceof ApiError) {
        setErrorMessage(error.message);
      } else {
        setErrorMessage('Không kiểm tra được mã bàn. Vui lòng thử lại.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  /**
   * Chuyển sang chế độ "Đặt mang đi" (xóa bàn đang chọn và đóng modal).
   */
  function handleSelectTakeaway() {
    setErrorMessage(null);
    onSelectTable(null);
    onClose();
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <View
          style={[
            styles.sheet,
            Shadows.raised,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
            },
          ]}>
          <View style={styles.sheetHeader}>
            <View style={styles.headerTextCol}>
              <Text style={[styles.sheetTitle, { color: theme.text }]}>
                Hình thức dùng bữa
              </Text>
              <Text style={[styles.sheetSubtitle, { color: theme.textSecondary }]}>
                Nhập mã bàn tại quán hoặc chọn đặt mang đi
              </Text>
            </View>
            <Pressable
              onPress={onClose}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Đóng"
              style={[styles.closeButton, { backgroundColor: theme.backgroundElement }]}>
              <SymbolView
                name={{ ios: 'xmark', android: 'close', web: 'close' }}
                size={14}
                tintColor={theme.textSecondary}
              />
            </Pressable>
          </View>

          {/* Tùy chọn Mua mang đi */}
          <Pressable
            onPress={handleSelectTakeaway}
            style={[
              styles.takeawayOption,
              {
                backgroundColor: !selectedTable ? theme.primarySoft : theme.background,
                borderColor: !selectedTable ? theme.primary : theme.border,
              },
            ]}>
            <View
              style={[
                styles.optionIconWrap,
                {
                  backgroundColor: !selectedTable
                    ? theme.surface
                    : theme.backgroundElement,
                },
              ]}>
              <SymbolView
                name={{ ios: 'bag', android: 'takeout_dining', web: 'takeout_dining' }}
                size={18}
                tintColor={!selectedTable ? theme.primary : theme.textSecondary}
              />
            </View>
            <View style={styles.optionTextWrap}>
              <Text style={[styles.optionTitle, { color: theme.text }]}>
                Đặt mang đi
              </Text>
              <Text style={[styles.optionDesc, { color: theme.textSecondary }]}>
                Nhận món đóng gói trực tiếp tại quầy
              </Text>
            </View>
            {!selectedTable ? (
              <SymbolView
                name={{ ios: 'checkmark', android: 'check', web: 'check' }}
                size={16}
                tintColor={theme.primary}
              />
            ) : null}
          </Pressable>

          {/* Nhập mã bàn */}
          <View style={styles.inputSection}>
            <Text style={[styles.label, { color: theme.text }]}>
              Ngồi dùng tại bàn
            </Text>
            <View style={styles.inputRow}>
              <TextInput
                value={code}
                onChangeText={value => {
                  setCode(value);
                  if (errorMessage) {
                    setErrorMessage(null);
                  }
                }}
                placeholder="Nhập mã bàn (VD: BBQ-A01)"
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
                    backgroundColor: theme.primary,
                    opacity: submitting ? 0.6 : pressed ? 0.85 : 1,
                  },
                ]}>
                {submitting ? (
                  <ActivityIndicator size="small" color={theme.onPrimary} />
                ) : (
                  <Text style={styles.confirmBtnText}>Chọn bàn</Text>
                )}
              </Pressable>
            </View>

            {errorMessage ? (
              <Text style={[styles.errorText, { color: theme.dangerText }]}>
                {errorMessage}
              </Text>
            ) : null}

            <View style={styles.quickPickRow}>
              {PRESET_TABLES.map(preset => {
                const isSelected = selectedTable?.code === preset.code;
                return (
                  <Pressable
                    key={preset.code}
                    onPress={() => {
                      setCode(preset.code);
                      void handleConfirmCode(preset.code);
                    }}
                    style={[
                      styles.presetChip,
                      {
                        backgroundColor: isSelected
                          ? theme.primarySoft
                          : theme.background,
                        borderColor: isSelected ? theme.primary : theme.border,
                      },
                    ]}>
                    <SymbolView
                      name={{
                        ios: 'fork.knife',
                        android: 'table_restaurant',
                        web: 'table_restaurant',
                      }}
                      size={13}
                      tintColor={isSelected ? theme.primary : theme.textSecondary}
                    />
                    <Text
                      style={[
                        styles.presetChipText,
                        { color: isSelected ? theme.primary : theme.textSecondary },
                      ]}>
                      {preset.code}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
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
    padding: Spacing.base,
    gap: Spacing.base,
  },
  sheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: Spacing.md,
  },
  headerTextCol: {
    flex: 1,
  },
  sheetTitle: {
    ...Typography.titleMd,
  },
  sheetSubtitle: {
    ...Typography.captionSm,
    marginTop: Spacing.xxs,
  },
  closeButton: {
    width: 30,
    height: 30,
    borderRadius: Radius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  takeawayOption: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.md,
    borderRadius: Radius.lg,
    borderWidth: 1,
    gap: Spacing.md,
  },
  optionIconWrap: {
    width: 36,
    height: 36,
    borderRadius: Radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionTextWrap: {
    flex: 1,
    gap: Spacing.xxs,
  },
  optionTitle: {
    ...Typography.caption,
  },
  optionDesc: {
    ...Typography.captionSm,
  },
  inputSection: {
    gap: Spacing.sm,
  },
  label: {
    ...Typography.caption,
  },
  inputRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  input: {
    ...Typography.caption,
    flex: 1,
    height: 44,
    borderRadius: Radius.md,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
  },
  confirmBtn: {
    height: 44,
    paddingHorizontal: Spacing.base,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 96,
  },
  confirmBtnText: {
    ...Typography.buttonSm,
    color: AirbnbColors.onPrimary,
  },
  errorText: {
    ...Typography.microLabel,
  },
  quickPickRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
    marginTop: Spacing.xxs,
  },
  presetChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: Radius.full,
    borderWidth: 1,
  },
  presetChipText: {
    ...Typography.microLabel,
  },
});
