import { useEffect, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';

import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export function MenuSkeleton() {
  const theme = useTheme();
  const [pulse] = useState(() => new Animated.Value(0.45));

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 0.9,
          duration: 650,
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0.45,
          duration: 650,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  return (
    <View style={styles.wrapper} accessible={false}>
      {[0, 1, 2, 3].map(index => (
        <Animated.View
          key={index}
          style={[styles.card, { opacity: pulse, borderColor: theme.border }]}>
          <View style={[styles.photo, { backgroundColor: theme.backgroundElement }]} />
          <View style={styles.details}>
            <View style={[styles.title, { backgroundColor: theme.backgroundElement }]} />
            <View style={[styles.price, { backgroundColor: theme.backgroundElement }]} />
          </View>
          <View style={[styles.button, { backgroundColor: theme.backgroundElement }]} />
        </Animated.View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    paddingHorizontal: Spacing.sm,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  photo: {
    width: 72,
    height: 72,
    borderRadius: Radius.md,
  },
  details: {
    flex: 1,
    gap: Spacing.sm,
  },
  title: {
    width: '100%',
    height: Spacing.md,
    borderRadius: Radius.xs,
  },
  price: {
    width: '65%',
    height: Spacing.md,
    borderRadius: Radius.xs,
  },
  button: {
    width: Spacing.xl,
    height: Spacing.xl,
    borderRadius: Radius.full,
  },
});
