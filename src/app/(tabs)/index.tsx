import { router } from 'expo-router';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

import { Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, EmptyState, MerchantLogo, Row, SectionTitle } from '@/components/ui';
import { useAccounts, useGoal, useHistory, useRecurring, type Account, type Goal } from '@/lib/api';
import { formatDate, formatMoney, today } from '@/lib/format';
import { accountValue, planGoal, type Allowance, type GoalPlan } from '@/lib/goal';

export default function OverviewScreen() {
  const accounts = useAccounts();
  const history = useHistory();
  const recurring = useRecurring();
  const goal = useGoal();

  const netWorth = useMemo(() => (accounts.data ?? []).reduce((sum, a) => sum + accountValue(a), 0), [accounts.data]);

  const plan = useMemo(
    () =>
      goal.data && accounts.data && history.data && recurring.data
        ? planGoal(goal.data, accounts.data, history.data, recurring.data, today())
        : null,
    [goal.data, accounts.data, history.data, recurring.data],
  );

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

  const editGoal = () => router.push('/goal');

  return (
    <Screen title="Overview" loading={accounts.isLoading}>
      {goal.isSuccess && !goal.data ? (
        <Card>
          <ThemedText type="smallBold">Set a savings goal</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Pick a date and how much you want to have by then. We&apos;ll work out how much you can spend each week
            and month, after your bills and paychecks.
          </ThemedText>
          <Button title="Set a goal" onPress={editGoal} />
        </Card>
      ) : null}

      {goal.data && plan ? (
        <>
          <View style={styles.stats}>
            <AllowanceCard label="Left this week" allowance={plan.week} />
            <AllowanceCard label="Left this month" allowance={plan.month} />
          </View>
          <GoalCard goal={goal.data} plan={plan} accounts={accounts.data ?? []} onEdit={editGoal} />
        </>
      ) : null}

      {goal.data && history.data && !plan ? (
        <Card>
          <ThemedText type="smallBold">Goal date passed</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Your goal for {formatDate(goal.data.target_date, { month: 'short', day: 'numeric', year: 'numeric' })} is
            over. Set a new one to keep tracking your spending.
          </ThemedText>
          <Button title="Set a new goal" onPress={editGoal} />
        </Card>
      ) : null}

      <Card style={styles.netWorth}>
        <ThemedText type="small" themeColor="textSecondary">
          Net worth
        </ThemedText>
        <ThemedText type="smallBold">{formatMoney(netWorth)}</ThemedText>
      </Card>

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
    </Screen>
  );
}

function AllowanceCard({ label, allowance }: { label: string; allowance: Allowance }) {
  const over = allowance.left < 0;
  return (
    <Card style={styles.stat}>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <ThemedText type="subtitle" themeColor={over ? 'negative' : 'text'} style={styles.statValue} adjustsFontSizeToFit numberOfLines={1}>
        {over ? `-${formatMoney(-allowance.left)}` : formatMoney(allowance.left)}
      </ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        {allowance.budget > 0
          ? `${formatMoney(allowance.spent)} of ${formatMoney(allowance.budget)} spent`
          : `${formatMoney(allowance.spent)} spent`}
      </ThemedText>
      <ThemedText type="small" themeColor="textSecondary">
        through {formatDate(allowance.end, { weekday: 'short', month: 'short', day: 'numeric' })}
      </ThemedText>
    </Card>
  );
}

function GoalCard({
  goal,
  plan,
  accounts,
  onEdit,
}: {
  goal: Goal;
  plan: GoalPlan;
  accounts: Account[];
  onEdit: () => void;
}) {
  const scope =
    goal.account_ids === null
      ? 'across all accounts'
      : `in ${accounts
          .filter((a) => goal.account_ids!.includes(a.id))
          .map((a) => a.name)
          .join(', ')}`;

  return (
    <Card>
      <View style={styles.line}>
        <ThemedText type="smallBold">Your goal</ThemedText>
        <ThemedText type="smallBold" themeColor="tint" onPress={onEdit} suppressHighlighting>
          Edit
        </ThemedText>
      </View>
      <ThemedText>
        {formatMoney(goal.target_amount)} {scope} by{' '}
        {formatDate(goal.target_date, { month: 'short', day: 'numeric', year: 'numeric' })}
      </ThemedText>
      {plan.linkedCards.length > 0 ? (
        <ThemedText type="small" themeColor="textSecondary">
          Also counting {plan.linkedCards.map((c) => c.name + (c.mask ? ` ••${c.mask}` : '')).join(', ')}, since
          you pay {plan.linkedCards.length === 1 ? 'it' : 'them'} off from{' '}
          {goal.account_ids!.length === 1 ? 'this account' : 'these accounts'}. What you owe and new purchases count
          right away.
        </ThemedText>
      ) : null}

      <View style={styles.breakdown}>
        <Line label={plan.linkedCards.length > 0 ? 'Balance now, minus card balances' : 'Balance now'} amount={plan.balance} />
        <Line label={`Paychecks expected (${plan.income.length})`} amount={plan.incomeTotal} sign="+" />
        <Line label={`Bills & subscriptions (${plan.bills.length})`} amount={plan.billsTotal} sign="−" />
        <Line label="Goal" amount={plan.target} sign="−" />
        <Line label={`Free to spend over ${plan.daysLeft} ${plan.daysLeft === 1 ? 'day' : 'days'}`} amount={plan.available} bold />
      </View>

      {plan.available < 0 ? (
        <ThemedText type="small" themeColor="negative">
          You&apos;re {formatMoney(-plan.available)} short of this goal even with no extra spending.
        </ThemedText>
      ) : null}
    </Card>
  );
}

function Line({ label, amount, sign, bold }: { label: string; amount: number; sign?: '+' | '−'; bold?: boolean }) {
  const type = bold ? 'smallBold' : 'small';
  return (
    <View style={styles.line}>
      <ThemedText type={type} themeColor={bold ? 'text' : 'textSecondary'}>
        {label}
      </ThemedText>
      <ThemedText type={type}>
        {sign ? `${sign} ` : ''}
        {formatMoney(amount)}
      </ThemedText>
    </View>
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
    fontSize: 30,
    lineHeight: 38,
    fontWeight: 700,
  },
  netWorth: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  breakdown: {
    gap: 4,
  },
  line: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
});
