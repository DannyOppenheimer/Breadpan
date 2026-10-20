import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Card, EmptyState, MerchantLogo, ProgressBar, Row, SectionTitle } from '@/components/ui';
import { useAccounts, useBudgets, useMonthTransactions, useRecurring } from '@/lib/api';
import { formatCategory, formatDate, formatMoney } from '@/lib/format';

const LIABILITY_TYPES = new Set(['credit', 'loan']);
const NON_SPENDING = new Set(['TRANSFER_IN', 'TRANSFER_OUT', 'INCOME', 'LOAN_PAYMENTS']);

export default function OverviewScreen() {
  const accounts = useAccounts();
  const monthTxns = useMonthTransactions();
  const recurring = useRecurring();
  const budgets = useBudgets();

  const netWorth = useMemo(
    () =>
      (accounts.data ?? []).reduce((sum, a) => {
        const balance = a.current_balance ?? 0;
        return sum + (LIABILITY_TYPES.has(a.type) ? -balance : balance);
      }, 0),
    [accounts.data],
  );

  const spendingByCategory = useMemo(() => {
    const totals = new Map<string, number>();
    for (const t of monthTxns.data ?? []) {
      if (t.amount <= 0 || NON_SPENDING.has(t.category_primary ?? '')) continue;
      const key = t.category_primary ?? 'OTHER';
      totals.set(key, (totals.get(key) ?? 0) + t.amount);
    }
    return totals;
  }, [monthTxns.data]);

  const monthSpend = [...spendingByCategory.values()].reduce((s, v) => s + v, 0);
  const upcoming = (recurring.data ?? []).filter((r) => r.is_active).slice(0, 4);

  if (accounts.data && accounts.data.length === 0) {
    return (
      <Screen title="Overview">
        <EmptyState
          title="No accounts yet"
          message="Link a bank account from the Accounts tab to see your spending, balances and subscriptions."
        />
      </Screen>
    );
  }

  return (
    <Screen title="Overview">
      <View style={styles.stats}>
        <Card style={styles.stat}>
          <ThemedText type="small" themeColor="textSecondary">
            Net worth
          </ThemedText>
          <ThemedText type="smallBold" style={styles.statValue}>
            {formatMoney(netWorth)}
          </ThemedText>
        </Card>
        <Card style={styles.stat}>
          <ThemedText type="small" themeColor="textSecondary">
            Spent this month
          </ThemedText>
          <ThemedText type="smallBold" style={styles.statValue}>
            {formatMoney(monthSpend)}
          </ThemedText>
        </Card>
      </View>

      <SectionTitle>Upcoming charges</SectionTitle>
      <Card>
        {upcoming.length === 0 ? (
          <ThemedText type="small" themeColor="textSecondary">
            No recurring charges detected yet.
          </ThemedText>
        ) : (
          upcoming.map((r) => (
            <Row
              key={r.id}
              left={<MerchantLogo uri={r.logo_url} name={r.display_name} />}
              title={r.display_name}
              subtitle={formatDate(r.next_expected_date)}
              right={<ThemedText>{formatMoney(r.last_amount)}</ThemedText>}
            />
          ))
        )}
      </Card>

      <SectionTitle>Budgets</SectionTitle>
      <Card>
        {(budgets.data ?? []).length === 0 ? (
          <ThemedText type="small" themeColor="textSecondary">
            No budgets yet. Top categories this month:
          </ThemedText>
        ) : null}
        {(budgets.data ?? []).map((b) => {
          const spent = spendingByCategory.get(b.category_primary) ?? 0;
          return (
            <View key={b.id} style={styles.budget}>
              <View style={styles.budgetHeader}>
                <ThemedText type="small">{formatCategory(b.category_primary)}</ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {formatMoney(spent)} of {formatMoney(b.monthly_limit)}
                </ThemedText>
              </View>
              <ProgressBar progress={spent / b.monthly_limit} />
            </View>
          );
        })}
        {(budgets.data ?? []).length === 0 &&
          [...spendingByCategory.entries()]
            .sort((a, b) => b[1] - a[1])
            .slice(0, 5)
            .map(([category, total]) => (
              <View key={category} style={styles.budgetHeader}>
                <ThemedText type="small">{formatCategory(category)}</ThemedText>
                <ThemedText type="small">{formatMoney(total)}</ThemedText>
              </View>
            ))}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  stats: {
    flexDirection: 'row',
    gap: 8,
  },
  stat: {
    flex: 1,
    gap: 2,
  },
  statValue: {
    fontSize: 22,
    lineHeight: 28,
  },
  budget: {
    gap: 6,
    paddingVertical: 4,
  },
  budgetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
});
