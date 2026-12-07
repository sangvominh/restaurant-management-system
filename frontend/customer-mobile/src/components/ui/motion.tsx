/**
 * FILE: ui/motion.tsx
 * VAI TRÒ: Các primitive chuyển động spring 60fps (Reanimated) dùng chung để thao tác chạm/bấm mượt và tự nhiên.
 */

import type { ReactNode } from 'react';
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export interface SpringPressableProps extends Omit<PressableProps, 'style'> {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  scaleTo?: number;
}

/**
 * Pressable có hiệu ứng đàn hồi nhẹ (spring scale) theo chuẩn tương tác iOS.
 */
export function SpringPressable({
  children,
  style,
  scaleTo = 0.97,
  onPressIn,
  onPressOut,
  ...props
}: SpringPressableProps) {
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <AnimatedPressable
      {...props}
      style={[animatedStyle, style]}
      onPressIn={event => {
        scale.value = withSpring(scaleTo, { damping: 18, stiffness: 360 });
        onPressIn?.(event);
      }}
      onPressOut={event => {
        scale.value = withSpring(1, { damping: 16, stiffness: 300 });
        onPressOut?.(event);
      }}>
      {children}
    </AnimatedPressable>
  );
}
