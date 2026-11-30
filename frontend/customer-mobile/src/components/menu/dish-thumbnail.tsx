import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { Radius } from '@/constants/theme';
import { resolveAssetUrl } from '@/services/api-client';

function cleanCategoryLabel(name?: string): string {
  const cleaned = (name ?? '').replace(/^\[BBQ mẫu\]\s*/i, '').trim();
  return cleaned || 'Thực đơn BBQ';
}

export interface DishThumbnailProps {
  name: string;
  code?: string;
  categoryName?: string;
  imageUrl?: string | null;
  inStock?: boolean;
  size?: number;
  variant?: 'square' | 'cardTop' | 'hero';
  style?: StyleProp<ViewStyle>;
}

/**
 * Khung ảnh món ăn đồng bộ với `customer-web/components/product-image.tsx`:
 * - Hiển thị ảnh thật từ Backend (hỗ trợ cả URL tuyệt đối và đường dẫn tương đối).
 * - Khi DB chưa có `imageUrl`, hiển thị khung minh họa tông kem ấm đặc trưng của bbqhouse.
 */
export function DishThumbnail({
  name,
  categoryName,
  imageUrl,
  inStock = true,
  size = 104,
  variant = 'square',
  style,
}: DishThumbnailProps) {
  const resolvedSrc = resolveAssetUrl(imageUrl);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  const showRealImage = Boolean(resolvedSrc && failedSrc !== resolvedSrc);
  const isCompactSquare = variant === 'square' && size <= 96;

  const dimensionsStyle: ViewStyle =
    variant === 'hero'
      ? { width: '100%', height: 230, borderRadius: Radius.lg }
      : variant === 'cardTop'
        ? {
            width: '100%',
            height: 132,
            borderTopLeftRadius: Radius.lg,
            borderTopRightRadius: Radius.lg,
          }
        : { width: size, height: size, borderRadius: Radius.md };

  return (
    <View
      style={[
        styles.container,
        dimensionsStyle,
        !inStock && styles.dimmed,
        style,
      ]}>
      {showRealImage ? (
        <Image
          source={{ uri: resolvedSrc! }}
          style={styles.fullImage}
          contentFit="cover"
          transition={200}
          onError={() => setFailedSrc(resolvedSrc)}
          accessibilityLabel={name}
        />
      ) : (
        <View
          style={styles.placeholderWrap}
          accessibilityLabel={`Ảnh minh họa mặc định cho ${name}`}>
          <View style={styles.decorGlow} pointerEvents="none" />
          <View
            style={[
              styles.iconBadge,
              variant === 'hero' && styles.iconBadgeLarge,
              isCompactSquare && styles.iconBadgeCompact,
            ]}>
            <Text
              style={[
                styles.iconSymbol,
                variant === 'hero' && styles.iconSymbolLarge,
              ]}>
              🔥
            </Text>
          </View>
          <Text
            numberOfLines={1}
            style={[
              styles.categoryCaption,
              variant === 'hero' && styles.categoryCaptionLarge,
            ]}>
            {cleanCategoryLabel(categoryName)}
          </Text>
          {!isCompactSquare ? (
            <Text
              numberOfLines={1}
              style={[
                styles.emptyHint,
                variant === 'hero' && styles.emptyHintLarge,
              ]}>
              Chưa có ảnh món
            </Text>
          ) : null}
        </View>
      )}

      <View style={styles.innerBorder} pointerEvents="none" />

      {!inStock ? (
        <View style={styles.soldOutOverlay}>
          <View style={styles.soldOutPill}>
            <Text style={styles.soldOutText}>Tạm hết món</Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    overflow: 'hidden',
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F2E5D5',
  },
  fullImage: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  dimmed: {
    opacity: 0.75,
  },
  placeholderWrap: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: '#F4E6D6',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  decorGlow: {
    position: 'absolute',
    width: 110,
    height: 110,
    borderRadius: 999,
    backgroundColor: '#EAD4BC',
    bottom: -36,
    right: -28,
    opacity: 0.65,
  },
  iconBadge: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: 'rgba(255, 255, 255, 0.86)',
    borderWidth: 1,
    borderColor: '#E4CBB4',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 5,
  },
  iconBadgeCompact: {
    width: 30,
    height: 30,
    borderRadius: 9,
    marginBottom: 4,
  },
  iconBadgeLarge: {
    width: 46,
    height: 46,
    borderRadius: 14,
    marginBottom: 8,
  },
  iconSymbol: {
    fontSize: 15,
  },
  iconSymbolLarge: {
    fontSize: 21,
  },
  categoryCaption: {
    color: '#6F4B36',
    fontSize: 10.5,
    fontWeight: '700',
    textAlign: 'center',
    maxWidth: '100%',
  },
  categoryCaptionLarge: {
    fontSize: 13,
  },
  emptyHint: {
    color: '#8D6E5A',
    fontSize: 9.5,
    fontWeight: '500',
    marginTop: 1,
    textAlign: 'center',
  },
  emptyHintLarge: {
    fontSize: 11.5,
    marginTop: 2,
  },
  innerBorder: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderWidth: 1,
    borderColor: 'rgba(31, 23, 18, 0.06)',
    borderRadius: Radius.md,
  },
  soldOutOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(31, 23, 18, 0.46)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 6,
  },
  soldOutPill: {
    backgroundColor: '#8F2D1E',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: Radius.pill,
  },
  soldOutText: {
    color: '#FFFFFF',
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
});
