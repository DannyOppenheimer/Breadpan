import { Image } from 'expo-image';
import type { PropsWithChildren, ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View, type ViewStyle } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatMoney } from '@/lib/format';

export function Card({ children, style }: PropsWithChildren<{ style?: ViewStyle }>) {
  return (
    <ThemedView type="backgroundElement" style={[styles.card, style]}>
      {children}
    </ThemedView>
  );
}

export function SectionTitle({ children, right }: PropsWithChildren<{ right?: ReactNode }>) {
  return (
    <View style={styles.sectionTitle}>
      <ThemedText type="smallBold" themeColor="textSecondary" style={styles.uppercase}>
        {children}
      </ThemedText>
      {right}
    </View>
  );
}

/**
 * Shows a transaction amount using Plaid's sign convention (positive = money
 * out). Spending shows as a plain amount; money coming in is green with "+".
 */
export function TxnAmount({ amount, currency }: { amount: number; currency?: string | null }) {
  const isInflow = amount < 0;
  return (
    <ThemedText themeColor={isInflow ? 'positive' : 'text'}>
      {isInflow ? '+' : ''}
      {formatMoney(Math.abs(amount), currency ?? 'USD')}
    </ThemedText>
  );
}

export function MerchantLogo({ uri, name }: { uri: string | null; name: string }) {
  const theme = useTheme();
  if (uri) return <Image source={{ uri }} style={styles.logo} contentFit="cover" />;
  return (
    <View style={[styles.logo, { backgroundColor: theme.backgroundSelected }]}>
      <ThemedText type="smallBold">{name.charAt(0).toUpperCase()}</ThemedText>
    </View>
  );
}

export function Row({
  left,
  title,
  subtitle,
  right,
  onLongPress,
}: {
  left?: ReactNode;
  title: string;
  subtitle?: string;
  right?: ReactNode;
  onLongPress?: () => void;
}) {
  return (
    <Pressable style={styles.row} onLongPress={onLongPress}>
      {left}
      <View style={styles.rowText}>
        <ThemedText numberOfLines={1}>{title}</ThemedText>
        {subtitle ? (
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
            {subtitle}
          </ThemedText>
        ) : null}
      </View>
      {right}
    </Pressable>
  );
}

export function Button({
  title,
  onPress,
  loading,
  variant = 'primary',
}: {
  title: string;
  onPress: () => void;
  loading?: boolean;
  variant?: 'primary' | 'secondary';
}) {
  const theme = useTheme();
  const primary = variant === 'primary';
  return (
    <Pressable
      onPress={onPress}
      disabled={loading}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: primary ? theme.tint : theme.backgroundSelected, opacity: pressed || loading ? 0.7 : 1 },
      ]}>
      {loading ? (
        <ActivityIndicator color={primary ? '#fff' : theme.text} />
      ) : (
        <ThemedText type="smallBold" style={primary && { color: '#fff' }}>
          {title}
        </ThemedText>
      )}
    </Pressable>
  );
}

export function ProgressBar({ progress }: { progress: number }) {
  const theme = useTheme();
  const clamped = Math.max(0, Math.min(1, progress));
  return (
    <View style={[styles.track, { backgroundColor: theme.backgroundSelected }]}>
      <View
        style={[
          styles.fill,
          { width: `${clamped * 100}%`, backgroundColor: progress > 1 ? theme.negative : theme.tint },
        ]}
      />
    </View>
  );
}

export function EmptyState({ title, message, action }: { title: string; message: string; action?: ReactNode }) {
  return (
    <View style={styles.empty}>
      <ThemedText type="smallBold">{title}</ThemedText>
      <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
        {message}
      </ThemedText>
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Spacing.three,
    padding: Spacing.three,
    gap: Spacing.two,
  },
  sectionTitle: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: Spacing.three,
  },
  uppercase: {
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  logo: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.two,
  },
  rowText: {
    flex: 1,
  },
  button: {
    height: 48,
    borderRadius: Spacing.three,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.four,
  },
  track: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: 3,
  },
  empty: {
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.five,
    paddingHorizontal: Spacing.four,
  },
  center: {
    textAlign: 'center',
  },
});
