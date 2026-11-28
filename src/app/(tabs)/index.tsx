import { router } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';

import { Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, EmptyState, MerchantLogo, Row, SectionTitle } from '@/components/ui';
import { Fonts } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  useAccounts,
  useGoals,
  useHistory,
  useRecurring,
  type Account,
  type Goal,
  type RecurringCharge,
  type Transaction,
} from '@/lib/api';
import { addMonths, formatDate, formatMoney, today } from '@/lib/format';
import {
  accountValue,
  describeAccounts,
  describeDate,
  formatGoalAmount,
  goalAccounts,
  planGoal,
  type GoalPlan,
} from '@/lib/goal';

export default function OverviewScreen() {
  const accounts = useAccounts();
  const history = useHistory();
  const recurring = useRecurring();
  const goals = useGoals();

  const netWorth = useMemo(() => (accounts.data ?? []).reduce((sum, a) => sum + accountValue(a), 0), [accounts.data]);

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

  const newGoal = () => router.push('/goal');
  const ready = accounts.data && history.data && recurring.data;

  return (
    <Screen title="Overview" loading={accounts.isLoading}>
      {goals.isSuccess && goals.data.length === 0 ? (
        <Card>
          <ThemedText type="smallBold">Set a savings goal</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            Pick the accounts you spend with, how much you want left in them, and by when. We&apos;ll work out how
            much you can spend each week and month, after your bills and paychecks.
          </ThemedText>
          <Button title="Set a goal" onPress={newGoal} />
        </Card>
      ) : null}

      {ready
        ? (goals.data ?? []).map((g, i) => (
            <GoalSection
              key={g.id}
              number={i + 1}
              goal={g}
              accounts={accounts.data!}
              history={history.data!}
              recurring={recurring.data!}
            />
          ))
        : null}

      {goals.data && goals.data.length > 0 ? (
        <Button variant="secondary" title="Add another goal" onPress={newGoal} />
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

/**
 * What's left to spend, in the periods that make sense for how far off the
 * goal is: a week or less away, just what's left until it ends; under a month
 * away, this week; further out, this week and this month. Worked out from
 * today, so cards drop away as the date gets closer.
 */
function Allowances({ goal, plan }: { goal: Goal; plan: GoalPlan }) {
  if (plan.daysLeft <= 7) {
    return (
      <View style={styles.stats}>
        <AllowanceCard label={`Left until ${describeDate(goal.target_date, plan.today)}`} left={plan.available} />
      </View>
    );
  }
  const underAMonth = goal.target_date < addMonths(plan.today, 1);
  return (
    <View style={styles.stats}>
      <AllowanceCard label="Left this week" left={plan.week.left} />
      {underAMonth ? null : <AllowanceCard label="Left this month" left={plan.month.left} />}
    </View>
  );
}

function AllowanceCard({ label, left }: { label: string; left: number }) {
  const over = left < 0;
  return (
    <Card style={styles.stat}>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <ThemedText
        type="subtitle"
        themeColor={over ? 'negative' : 'text'}
        style={styles.statValue}
        adjustsFontSizeToFit
        numberOfLines={1}>
        {over ? `-${formatMoney(-left)}` : formatMoney(left)}
      </ThemedText>
    </Card>
  );
}

/** One goal on the dashboard: what it is, then what's left to spend this week and month. */
function GoalSection({
  number,
  goal,
  accounts,
  history,
  recurring,
}: {
  number: number;
  goal: Goal;
  accounts: Account[];
  history: Transaction[];
  recurring: RecurringCharge[];
}) {
  // Recomputed when the day changes too, so the cards follow the calendar.
  const now = today();
  const plan = useMemo(
    () => planGoal(goal, accounts, history, recurring, now),
    [goal, accounts, history, recurring, now],
  );

  return (
    <View style={[styles.goalSection, number > 1 && styles.goalSpacing]}>
      <GoalCard number={number} goal={goal} accounts={accounts} plan={plan} />
      {plan ? <Allowances goal={goal} plan={plan} /> : null}
    </View>
  );
}

function GoalCard({
  number,
  goal,
  accounts,
  plan,
}: {
  number: number;
  goal: Goal;
  accounts: Account[];
  /** null once the goal date has passed. */
  plan: GoalPlan | null;
}) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const edit = () => router.push({ pathname: '/goal', params: { id: goal.id } });

  return (
    <Card>
      <View style={styles.line}>
        <ThemedText type="small" themeColor="textSecondary">
          Your goal #{number}
        </ThemedText>
        <ThemedText type="smallBold" themeColor="tint" onPress={edit} suppressHighlighting>
          Edit
        </ThemedText>
      </View>
      <ThemedText style={styles.goalText}>
        Have at least{' '}
        <ThemedText style={styles.goalText} themeColor="tint">
          {formatGoalAmount(goal.target_amount)}
        </ThemedText>{' '}
        in {describeAccounts(goalAccounts(goal, accounts))} by {describeDate(goal.target_date, today())}
      </ThemedText>

      {!plan ? (
        <ThemedText type="small" themeColor="textSecondary">
          This goal&apos;s date has passed. Edit it to pick a new one, or delete it.
        </ThemedText>
      ) : null}
      {plan ? <GoalDetails plan={plan} open={open} onToggle={() => setOpen((o) => !o)} color={theme.textSecondary} /> : null}
    </Card>
  );
}

function GoalDetails({
  plan,
  open,
  onToggle,
  color,
}: {
  plan: GoalPlan;
  open: boolean;
  onToggle: () => void;
  color: string;
}) {
  return (
    <>
      {plan.available < 0 ? (
        <ThemedText type="small" themeColor="negative">
          You&apos;re {formatMoney(-plan.available)} short of this goal even with no extra spending.
        </ThemedText>
      ) : null}

      <Pressable
        onPress={onToggle}
        style={({ pressed }) => [styles.toggle, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}>
        <ThemedText type="small" themeColor="textSecondary">
          {open ? 'Hide details' : 'How this is worked out'}
        </ThemedText>
        <SymbolView
          name={{ ios: 'chevron.down', android: 'expand_more', web: 'expand_more' }}
          size={12}
          weight="bold"
          tintColor={color}
          style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}
        />
      </Pressable>

      {open ? (
        <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(120)} style={styles.breakdown}>
          <Line label="Balance now in these accounts" amount={plan.balance} />
          <Line label={`Paychecks & deposits expected (${plan.income.length})`} amount={plan.incomeTotal} sign="+" />
          <Line label={`Bills & subscriptions expected (${plan.bills.length})`} amount={plan.billsTotal} sign="−" />
          <Line label="Goal" amount={plan.target} sign="−" />
        </Animated.View>
      ) : null}
    </>
  );
}

function Line({ label, amount, sign }: { label: string; amount: number; sign?: '+' | '−' }) {
  return (
    <View style={styles.line}>
      <ThemedText type="small" themeColor="textSecondary" style={styles.lineLabel}>
        {label}
      </ThemedText>
      <ThemedText type="small">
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
  goalSection: {
    gap: 8,
  },
  goalSpacing: {
    marginTop: 16,
  },
  goalText: {
    fontFamily: Fonts.rounded,
    fontSize: 22,
    lineHeight: 29,
    fontWeight: 800,
    letterSpacing: -0.2,
  },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingTop: 4,
  },
  pressed: {
    opacity: 0.6,
  },
  lineLabel: {
    flexShrink: 1,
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
    alignItems: 'baseline',
    gap: 8,
  },
});
