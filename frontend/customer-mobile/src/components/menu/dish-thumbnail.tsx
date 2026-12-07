import { Image } from 'expo-image';
import { SymbolView } from 'expo-symbols';
import { useState } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { AirbnbColors, Overlay, Radius, Spacing, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

const fallbackPhotos = [
  { pattern: /sườn|ribs|heo/, source: require('../../../assets/images/bbq/ribs.jpg') },
  { pattern: /hun khói|brisket/, source: require('../../../assets/images/bbq/brisket.jpg') },
  { pattern: /bò|beef|steak/, source: require('../../../assets/images/bbq/beef.jpg') },
  { pattern: /xúc xích|sausage/, source: require('../../../assets/images/bbq/sausage.jpg') },
  { pattern: /pudding|tráng miệng/, source: require('../../../assets/images/bbq/dessert.jpg') },
  { pattern: /trà|nước|đồ uống/, source: require('../../../assets/images/bbq/tea.jpg') },
];

function pickFallbackPhoto(name: string, categoryName?: string) {
  const text = (name + ' ' + (categoryName ?? '')).toLocaleLowerCase('vi');
  return fallbackPhotos.find(({ pattern }) => pattern.test(text))?.source
    ?? require('../../../assets/images/bbq/bbq-feast.jpg');
}

export interface DishThumbnailProps {
  name: string;
  code?: string;
  categoryName?: string;
  imageUrl?: string | null;
  inStock?: boolean;
  showSoldOutBadge?: boolean;
  size?: number;
  variant?: 'square' | 'cardTop' | 'hero';
  style?: StyleProp<ViewStyle>;
}

export function DishThumbnail({
  name,
  categoryName,
  imageUrl,
  inStock = true,
  showSoldOutBadge,
  size = 88,
  variant = 'square',
  style,
}: DishThumbnailProps) {
  const theme = useTheme();
  const [failedPrimaryUrl, setFailedPrimaryUrl] = useState<string | null>(null);
  const [fallbackFailed, setFallbackFailed] = useState(false);

  const primaryUrl = imageUrl && failedPrimaryUrl !== imageUrl ? imageUrl : null;
  const fallbackUrl = pickFallbackPhoto(name, categoryName);
  const imageSource = (primaryUrl ? { uri: primaryUrl } : null) ?? (!fallbackFailed ? fallbackUrl : null);

  const dimensionsStyle: ViewStyle =
    variant === 'hero'
      ? { width: '100%', height: 210, borderRadius: Radius.md }
      : variant === 'cardTop'
        ? { width: '100%', aspectRatio: 4 / 3, borderTopLeftRadius: Radius.md, borderTopRightRadius: Radius.md }
        : { width: size, height: size, borderRadius: Radius.md };

  const placeholderBg = theme.backgroundElement;
  const placeholderText = theme.textMuted;

  return (
    <View
      style={[
        styles.container,
        dimensionsStyle,
        { backgroundColor: placeholderBg },
        !inStock && styles.dimmed,
        style,
      ]}>
      {imageSource ? (
        <Image
          source={imageSource}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          cachePolicy="memory-disk"
          transition={120}
          onError={() => {
            if (primaryUrl) {
              setFailedPrimaryUrl(primaryUrl);
            } else {
              setFallbackFailed(true);
            }
          }}
          accessibilityLabel={name}
        />
      ) : (
        <View style={styles.offlineFallback}>
          <SymbolView
            name={{ ios: 'fork.knife', android: 'restaurant', web: 'restaurant' }}
            size={variant === 'hero' ? 32 : 22}
            tintColor={placeholderText}
          />
          <Text numberOfLines={1} style={[styles.offlineCaption, { color: placeholderText }]}>
            {categoryName?.replace(/^\[BBQ mẫu\]\s*/i, '') || 'Món ăn'}
          </Text>
        </View>
      )}

      {variant === 'square' ? <View style={styles.innerBorder} pointerEvents="none" /> : null}

      {!inStock && (showSoldOutBadge ?? variant !== 'square') ? (
        <View style={styles.soldOutOverlay}>
          <View style={styles.soldOutPill}>
            <Text style={styles.soldOutText}>Tạm hết</Text>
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
  },
  dimmed: {
    opacity: 0.72,
  },
  innerBorder: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Overlay.photoBorder,
    borderRadius: Radius.md,
  },
  offlineFallback: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs,
    padding: Spacing.sm,
  },
  offlineCaption: {
    ...Typography.badge,
  },
  soldOutOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: Overlay.photoUnavailable,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.xs,
  },
  soldOutPill: {
    backgroundColor: Overlay.photoBadge,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs,
    borderRadius: Radius.full,
  },
  soldOutText: {
    ...Typography.badge,
    color: AirbnbColors.onPrimary,
  },
});
