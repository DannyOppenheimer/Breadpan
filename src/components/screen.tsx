import type { PropsWithChildren } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BreadLoader, BreadLogo } from '@/components/bread';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { useSync } from '@/lib/api';

/**
 * Scrollable tab screen with a branded title and pull-to-refresh that syncs
 * from Plaid. Pass `loading` while the screen's first data is on its way.
 */
export function Screen({ title, loading, children }: PropsWithChildren<{ title: string; loading?: boolean }>) {
  const sync = useSync();

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView edges={['top']} style={styles.safeArea}>
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={
            // The pull gesture still triggers a sync, but the native spinner is
            // hidden and never held open: the bread loader below shows progress.
            <RefreshControl
              refreshing={false}
              onRefresh={() => sync.mutate()}
              tintColor="transparent"
              colors={['transparent']}
              progressBackgroundColor="transparent"
            />
          }>
          <View style={styles.header}>
            <BreadLogo size={40} />
            <ThemedText type="subtitle">{title}</ThemedText>
          </View>
          {sync.isPending ? <BreadLoader size={28} style={styles.syncing} /> : null}
          <View style={styles.body}>{loading ? <BreadLoader style={styles.loading} /> : children}</View>
        </ScrollView>
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
  },
  safeArea: {
    flex: 1,
    maxWidth: MaxContentWidth,
  },
  content: {
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.three,
    paddingBottom: BottomTabInset + Spacing.four,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  syncing: {
    marginTop: Spacing.two,
  },
  body: {
    gap: Spacing.two,
  },
  loading: {
    marginTop: Spacing.six,
  },
});
