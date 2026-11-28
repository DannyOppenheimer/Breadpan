import { Alert } from 'react-native';

import { Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Card, EmptyState, MerchantLogo, Row, SectionTitle } from '@/components/ui';
import { useDismissRecurring, useRecurring, type RecurringCharge } from '@/lib/api';
import { formatDate, formatMoney, MONTHLY_FACTOR } from '@/lib/format';

export default function RecurringScreen() {
  const { data, isLoading } = useRecurring();
  const dismiss = useDismissRecurring();

  const active = (data ?? []).filter((r) => r.is_active);
  const inactive = (data ?? []).filter((r) => !r.is_active);
  const monthlyTotal = active.reduce((sum, r) => sum + r.average_amount * MONTHLY_FACTOR[r.frequency], 0);

  function confirmDismiss(r: RecurringCharge) {
    Alert.alert(`Hide ${r.display_name}?`, "We'll stop treating this as a recurring charge.", [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Hide', style: 'destructive', onPress: () => dismiss.mutate(r.id) },
    ]);
  }

  const renderRow = (r: RecurringCharge) => (
    <Row
      key={r.id}
      left={<MerchantLogo uri={r.logo_url} name={r.display_name} />}
      title={r.display_name}
      subtitle={r.is_active ? `${capitalize(r.frequency)} · next ${formatDate(r.next_expected_date)}` : 'Possibly cancelled'}
      right={<ThemedText>{formatMoney(r.last_amount)}</ThemedText>}
      onLongPress={() => confirmDismiss(r)}
    />
  );

  if (!isLoading && (data ?? []).length === 0) {
    return (
      <Screen title="Recurring">
        <EmptyState
          title="Nothing detected yet"
          message="Subscriptions and bills show up here once we see a few charges repeat on a schedule."
        />
      </Screen>
    );
  }

  return (
    <Screen title="Recurring" loading={isLoading}>
      <Card>
        <ThemedText type="small" themeColor="textSecondary">
          You spend about
        </ThemedText>
        <ThemedText type="subtitle">{formatMoney(monthlyTotal)}/mo</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          on {active.length} recurring {active.length === 1 ? 'charge' : 'charges'}. Long-press one to hide it.
        </ThemedText>
      </Card>

      <SectionTitle>Active</SectionTitle>
      <Card>{active.map(renderRow)}</Card>

      {inactive.length > 0 ? (
        <>
          <SectionTitle>Inactive</SectionTitle>
          <Card>{inactive.map(renderRow)}</Card>
        </>
      ) : null}
    </Screen>
  );
}

function capitalize(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
