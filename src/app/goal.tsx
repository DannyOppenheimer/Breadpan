import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type ScrollViewInstance,
  type TextInputInstance,
} from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { BreadLoader } from '@/components/bread';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button, Card, SectionTitle } from '@/components/ui';
import { MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { useAccounts, useDeleteGoal, useGoals, useSaveGoal, type Account, type Goal } from '@/lib/api';
import {
  addDays,
  addMonths,
  endOfMonth,
  formatDate,
  fromISODate,
  startOfMonth,
  startOfWeek,
  toISODate,
  today,
} from '@/lib/format';
import { describeAccounts, goalAccounts } from '@/lib/goal';

const PRESETS: { label: string; date: () => string }[] = [
  { label: 'End of week', date: () => addDays(startOfWeek(today()), 6) },
  { label: 'End of month', date: () => endOfMonth(today()) },
  { label: 'End of next month', date: () => endOfMonth(addMonths(startOfMonth(today()), 1)) },
];

/**
 * Sets up a goal, one question at a time: which accounts, how much should be
 * left in them, and by when. Each answer reveals the next question below it.
 * Opened with `?id=` to edit a goal, which shows every question at once.
 */
export default function GoalScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const goals = useGoals();
  const accounts = useAccounts();
  const existing = id ? goals.data?.find((g) => g.id === id) : undefined;

  return (
    <>
      <Stack.Screen options={{ title: id ? 'Edit goal' : 'New goal' }} />
      {goals.isLoading || accounts.isLoading ? (
        <ThemedView style={styles.container}>
          <ScrollView contentInsetAdjustmentBehavior="automatic">
            <BreadLoader style={styles.loading} />
          </ScrollView>
        </ThemedView>
      ) : (
        <GoalWalkthrough key={existing?.id ?? 'new'} existing={existing} accounts={accounts.data ?? []} />
      )}
    </>
  );
}

function GoalWalkthrough({ existing, accounts }: { existing?: Goal; accounts: Account[] }) {
  const theme = useTheme();
  const save = useSaveGoal();
  const remove = useDeleteGoal();
  const scroll = useRef<ScrollViewInstance>(null);
  const revealed = useRef(false);
  const amountInput = useRef<TextInputInstance>(null);
  /** Where the amount question sits in the scroll content. */
  const amountY = useRef(0);

  // Once the number pad is up, scroll the amount question to the top so the
  // field and its Next button sit above the keyboard.
  useEffect(() => {
    const sub = Keyboard.addListener('keyboardDidShow', () => {
      if (amountInput.current?.isFocused()) {
        scroll.current?.scrollTo({ y: Math.max(0, amountY.current - Spacing.three), animated: true });
      }
    });
    return () => sub.remove();
  }, []);

  const daily = accounts.filter((a) => a.type !== 'credit');
  const cards = accounts.filter((a) => a.type === 'credit');

  // Editing shows every step; a new goal starts with the accounts question.
  const [step, setStep] = useState(existing ? 3 : 1);
  const [selected, setSelected] = useState<string[]>(() =>
    existing ? goalAccounts(existing, accounts).map((a) => a.id) : cards.map((c) => c.id),
  );
  const [amount, setAmount] = useState(existing ? String(existing.target_amount) : '');
  const [date, setDate] = useState(existing?.target_date ?? endOfMonth(today()));
  const [showAndroidPicker, setShowAndroidPicker] = useState(false);

  const chosen = accounts.filter((a) => selected.includes(a.id));

  function toggle(accountId: string) {
    setSelected((current) =>
      current.includes(accountId) ? current.filter((x) => x !== accountId) : [...current, accountId],
    );
  }

  function next(to: number) {
    if (to <= step) return;
    revealed.current = true;
    setStep(to);
  }

  function accountsDone() {
    if (selected.length === 0) {
      Alert.alert('Pick an account', 'Choose at least one account for this goal.');
      return;
    }
    next(2);
  }

  function parseAmount() {
    const target = Number(amount.replace(/[$,\s]/g, ''));
    return amount.trim() && Number.isFinite(target) ? Math.round(target * 100) / 100 : null;
  }

  function amountDone() {
    if (parseAmount() === null) {
      Alert.alert('Enter an amount', 'How much do you want left across these accounts?');
      return;
    }
    next(3);
  }

  function submit() {
    const target = parseAmount();
    if (selected.length === 0) return accountsDone();
    if (target === null) return amountDone();
    if (date < today()) {
      Alert.alert('Pick a future date', 'The goal date has to be today or later.');
      return;
    }
    save.mutate(
      { id: existing?.id, target_amount: target, target_date: date, account_ids: selected },
      {
        onSuccess: () => router.back(),
        onError: (err) => Alert.alert("Couldn't save goal", err.message),
      },
    );
  }

  function confirmDelete() {
    if (!existing) return;
    Alert.alert('Delete goal?', 'Its weekly and monthly spending numbers will go away.', [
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
      <ScrollView
        ref={scroll}
        // iOS: start the content below the see-through header, and keep it
        // reachable when scrolled back to the top.
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        // iOS: shrink the scrollable area by the keyboard, so nothing is stuck behind it.
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="interactive"
        // Bring each newly revealed question into view.
        onContentSizeChange={() => {
          if (!revealed.current) return;
          revealed.current = false;
          scroll.current?.scrollToEnd({ animated: true });
        }}>
        {/* Step 1: accounts */}
        <ThemedText type="smallBold" style={styles.question}>
          Which accounts do you spend with daily?
        </ThemedText>
        {daily.length > 0 ? (
          <Card>
            {daily.map((a) => (
              <Check key={a.id} account={a} checked={selected.includes(a.id)} onPress={() => toggle(a.id)} />
            ))}
          </Card>
        ) : null}

        {cards.length > 0 ? (
          <>
            <SectionTitle>Credit cards</SectionTitle>
            <ThemedText type="small" themeColor="textSecondary">
              Credit cards are often people&apos;s main spenders, so they have been included by default.
            </ThemedText>
            <Card>
              {cards.map((a) => (
                <Check key={a.id} account={a} checked={selected.includes(a.id)} onPress={() => toggle(a.id)} />
              ))}
            </Card>
          </>
        ) : null}

        {step === 1 ? <Button title="Done" onPress={accountsDone} /> : null}

        {/* Step 2: amount */}
        {step >= 2 ? (
          <Animated.View
            entering={FadeInDown.duration(260)}
            style={styles.step}
            onLayout={(e) => (amountY.current = e.nativeEvent.layout.y)}>
            <ThemedText type="smallBold" style={styles.question}>
              How much do you want left across {chosen.length === 1 ? 'this account' : 'these accounts'}?
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              Across {describeAccounts(chosen)}. What you owe on cards counts against it. It can be less than you
              have now, like keeping at least $100 on hand.
            </ThemedText>
            <TextInput
              ref={amountInput}
              style={[styles.input, { backgroundColor: theme.backgroundElement, color: theme.text }]}
              placeholder="$1,000"
              placeholderTextColor={theme.textSecondary}
              keyboardType="decimal-pad"
              returnKeyType="done"
              value={amount}
              onChangeText={setAmount}
              onSubmitEditing={amountDone}
              autoFocus={!existing}
            />
            {step === 2 ? <Button title="Next" onPress={amountDone} /> : null}
          </Animated.View>
        ) : null}

        {/* Step 3: date */}
        {step >= 3 ? (
          <Animated.View entering={FadeInDown.duration(260)} style={styles.step}>
            <ThemedText type="smallBold" style={styles.question}>
              By when?
            </ThemedText>
            <View style={styles.chips}>
              {PRESETS.map((p) => {
                const active = p.date() === date;
                return (
                  <Pressable
                    key={p.label}
                    onPress={() => setDate(p.date())}
                    style={[styles.chip, { backgroundColor: active ? theme.tint : theme.backgroundElement }]}>
                    <ThemedText type="small" style={active && { color: theme.onTint }}>
                      {p.label}
                    </ThemedText>
                  </Pressable>
                );
              })}
            </View>
            <Card style={styles.dateRow}>
              <ThemedText>
                {formatDate(date, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}
              </ThemedText>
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

            <View style={styles.actions}>
              <Button title={existing ? 'Save goal' : 'Set goal'} onPress={submit} loading={save.isPending} />
              {existing ? <Button variant="secondary" title="Delete goal" onPress={confirmDelete} /> : null}
            </View>
          </Animated.View>
        ) : null}
      </ScrollView>
    </ThemedView>
  );
}

function Check({ account, checked, onPress }: { account: Account; checked: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      style={({ pressed }) => [styles.check, pressed && styles.pressed]}
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}>
      <View style={styles.checkText}>
        <ThemedText numberOfLines={1}>{account.name}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
          {[account.subtype ?? account.type, account.mask && `••${account.mask}`].filter(Boolean).join(' · ')}
        </ThemedText>
      </View>
      <View
        style={[
          styles.box,
          checked ? { backgroundColor: theme.tint, borderColor: theme.tint } : { borderColor: theme.textSecondary },
        ]}>
        {checked ? (
          <ThemedText type="smallBold" style={{ color: theme.onTint }}>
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
  loading: {
    marginTop: Spacing.six,
  },
  content: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    padding: Spacing.four,
    paddingBottom: Spacing.six,
    gap: Spacing.two,
  },
  step: {
    gap: Spacing.two,
    marginTop: Spacing.four,
  },
  question: {
    fontSize: 20,
    lineHeight: 28,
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
  actions: {
    marginTop: Spacing.three,
    gap: Spacing.two,
  },
  check: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.two,
  },
  pressed: {
    opacity: 0.6,
  },
  checkText: {
    flex: 1,
  },
  box: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
