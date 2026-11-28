import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button, Card, SectionTitle } from '@/components/ui';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAccounts, useDeleteGoal, useGoal, useHistory, useSaveGoal } from '@/lib/api';
import {
  addDays,
  addMonths,
  endOfMonth,
  formatDate,
  formatMoney,
  fromISODate,
  startOfMonth,
  startOfWeek,
  toISODate,
  today,
} from '@/lib/format';
import { cardsPaidFrom } from '@/lib/goal';

const PRESETS: { label: string; date: () => string }[] = [
  { label: 'End of week', date: () => addDays(startOfWeek(today()), 6) },
  { label: 'End of month', date: () => endOfMonth(today()) },
  { label: 'End of next month', date: () => endOfMonth(addMonths(startOfMonth(today()), 1)) },
];

export default function GoalScreen() {
  const theme = useTheme();
  const goal = useGoal();
  const accounts = useAccounts();
  const history = useHistory();
  const save = useSaveGoal();
  const remove = useDeleteGoal();

  const existing = goal.data;
  const [amount, setAmount] = useState(existing ? String(existing.target_amount) : '');
  const [date, setDate] = useState(existing?.target_date ?? endOfMonth(today()));
  // null = all accounts (net worth)
  const [selected, setSelected] = useState<string[] | null>(existing?.account_ids ?? null);
  const [includeCards, setIncludeCards] = useState(existing?.include_linked_cards ?? true);
  const [showAndroidPicker, setShowAndroidPicker] = useState(false);

  // Cards the chosen accounts pay off: counted automatically when the switch is on.
  const payingCards = useMemo(
    () => (selected ? cardsPaidFrom(selected, accounts.data ?? [], history.data ?? []) : []),
    [selected, accounts.data, history.data],
  );
  const autoIncluded = new Set(includeCards ? payingCards.map((c) => c.id) : []);

  function toggle(id: string) {
    const current = selected ?? [];
    const next = current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
    setSelected(next.length === 0 ? null : next);
  }

  function submit() {
    const target = Number(amount.replace(/[$,\s]/g, ''));
    if (!amount.trim() || !Number.isFinite(target)) {
      Alert.alert('Enter an amount', 'How much do you want to have by the goal date?');
      return;
    }
    if (date < today()) {
      Alert.alert('Pick a future date', 'The goal date has to be today or later.');
      return;
    }
    save.mutate(
      {
        target_amount: Math.round(target * 100) / 100,
        target_date: date,
        account_ids: selected,
        include_linked_cards: includeCards,
      },
      {
        onSuccess: () => router.back(),
        onError: (err) => Alert.alert("Couldn't save goal", err.message),
      },
    );
  }

  function confirmDelete() {
    if (!existing) return;
    Alert.alert('Delete goal?', 'Your weekly and monthly spending numbers will go away.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => remove.mutate(existing.id, { onSuccess: () => router.back() }),
      },
    ]);
  }

  const pickerValue = fromISODate(date);
  const onPick = (_: unknown, d: Date) => {
    setShowAndroidPicker(false);
    setDate(toISODate(d));
  };

  return (
    <ThemedView style={styles.container}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <ThemedText type="small" themeColor="textSecondary">
          Choose how much you want to have by a date. Breadpan subtracts your upcoming bills, adds your regular
          paychecks, and tells you how much you can spend each week and month. The amount can be lower than what you
          have now, like keeping at least {formatMoney(100)} in checking.
        </ThemedText>

        <SectionTitle>Have at least</SectionTitle>
        <TextInput
          style={[styles.input, { backgroundColor: theme.backgroundElement, color: theme.text }]}
          placeholder="$1,000"
          placeholderTextColor={theme.textSecondary}
          keyboardType="decimal-pad"
          value={amount}
          onChangeText={setAmount}
        />

        <SectionTitle>By</SectionTitle>
        <View style={styles.chips}>
          {PRESETS.map((p) => {
            const active = p.date() === date;
            return (
              <Pressable
                key={p.label}
                onPress={() => setDate(p.date())}
                style={[styles.chip, { backgroundColor: active ? theme.tint : theme.backgroundElement }]}>
                <ThemedText type="small" style={active && { color: '#fff' }}>
                  {p.label}
                </ThemedText>
              </Pressable>
            );
          })}
        </View>
        <Card style={styles.dateRow}>
          <ThemedText>{formatDate(date, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</ThemedText>
          {Platform.OS === 'ios' ? (
            <DateTimePicker value={pickerValue} minimumDate={new Date()} display="compact" onValueChange={onPick} />
          ) : (
            <ThemedText type="smallBold" themeColor="tint" onPress={() => setShowAndroidPicker(true)}>
              Change
            </ThemedText>
          )}
        </Card>
        {showAndroidPicker ? (
          <DateTimePicker
            value={pickerValue}
            minimumDate={new Date()}
            onValueChange={onPick}
            onDismiss={() => setShowAndroidPicker(false)}
          />
        ) : null}

        <SectionTitle>In</SectionTitle>
        <Card>
          <Check
            title="All accounts"
            subtitle="Your net worth: assets minus credit cards and loans"
            checked={selected === null}
            onPress={() => setSelected(null)}
          />
          {(accounts.data ?? []).map((a) => (
            <Check
              key={a.id}
              title={a.name}
              subtitle={
                autoIncluded.has(a.id)
                  ? 'Included automatically: you pay this card from the accounts above'
                  : [a.subtype ?? a.type, a.mask && `••${a.mask}`].filter(Boolean).join(' · ')
              }
              checked={selected?.includes(a.id) ?? false}
              auto={autoIncluded.has(a.id)}
              onPress={() => toggle(a.id)}
            />
          ))}
        </Card>

        {selected ? (
          <Card style={styles.switchRow}>
            <View style={styles.checkText}>
              <ThemedText>Include cards you pay off from these accounts</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {payingCards.length > 0
                  ? `Card spending counts right away instead of when the bill is paid. Found: ${payingCards
                      .map((c) => c.name + (c.mask ? ` ••${c.mask}` : ''))
                      .join(', ')}.`
                  : 'No card payments from these accounts found yet. Cards show up here once a payment to them has synced.'}
              </ThemedText>
            </View>
            <Switch value={includeCards} onValueChange={setIncludeCards} />
          </Card>
        ) : null}

        <View style={styles.actions}>
          <Button title="Save goal" onPress={submit} loading={save.isPending} />
          {existing ? <Button variant="secondary" title="Delete goal" onPress={confirmDelete} /> : null}
        </View>
      </ScrollView>
    </ThemedView>
  );
}

function Check({
  title,
  subtitle,
  checked,
  auto,
  onPress,
}: {
  title: string;
  subtitle: string;
  checked: boolean;
  /** Counted automatically (not chosen by hand): shown as an outlined check. */
  auto?: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      style={styles.check}
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: checked || auto }}>
      <View style={styles.checkText}>
        <ThemedText numberOfLines={1}>{title}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
          {subtitle}
        </ThemedText>
      </View>
      <View
        style={[
          styles.box,
          checked
            ? { backgroundColor: theme.tint, borderColor: theme.tint }
            : { borderColor: auto ? theme.tint : theme.textSecondary },
        ]}>
        {checked || auto ? (
          <ThemedText type="smallBold" style={{ color: checked ? '#fff' : theme.tint }}>
            ✓
          </ThemedText>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    padding: Spacing.four,
    gap: Spacing.two,
  },
  input: {
    height: 48,
    borderRadius: Spacing.three,
    paddingHorizontal: Spacing.three,
    fontSize: 16,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  chip: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: 999,
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  check: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.two,
  },
  checkText: {
    flex: 1,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  box: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actions: {
    marginTop: Spacing.three,
    gap: Spacing.two,
  },
});
