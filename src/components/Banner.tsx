import { StyleSheet, View } from 'react-native';

import { withAlpha } from '../theme/tokens';
import { useTheme } from '../theme/useTheme';
import { Text } from './Text';

export interface BannerProps {
  /**
   * `info` is a neutral note (saved data, "any class"); `warning` needs the user's attention; `success` is a state that is
   * going well and must be seen at a glance (the bus position is being sent): a green tint and a dot.
   */
  tone: 'info' | 'warning' | 'success';
  children: string;
}

export function Banner({ tone, children }: BannerProps) {
  const { colors, spacing, radius } = useTheme();
  const warning = tone === 'warning';
  const success = tone === 'success';
  return (
    <View
      accessible
      accessibilityRole={warning ? 'alert' : undefined}
      style={[
        styles.base,
        {
          backgroundColor: warning ? colors.warning : success ? withAlpha(colors.success, 0.14) : colors.card,
          borderColor: warning ? colors.warning : success ? colors.success : colors.border,
          borderWidth: success ? 2 : StyleSheet.hairlineWidth,
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.sm,
          borderRadius: radius.lg,
          // `padding` is not in this React Native version's style types: the two axes are written out.
          paddingHorizontal: spacing.md,
          paddingVertical: spacing.md,
        },
      ]}
    >
      {success ? <View style={[styles.dot, { backgroundColor: colors.success }]} /> : null}
      <Text
        variant={success ? 'bodyLarge' : 'body'}
        tone={warning || success ? 'default' : 'muted'}
        style={[styles.text, warning ? { color: colors.warningForeground } : undefined]}
      >
        {children}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  base: { borderWidth: StyleSheet.hairlineWidth },
  dot: { width: 12, height: 12, borderRadius: 6 },
  text: { flexShrink: 1 },
});
