import { useMemo } from 'react';

import { Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Card, EmptyState, MerchantLogo, Row, TxnAmount } from '@/components/ui';
import { HISTORY_DAYS, useAccounts, useHistory } from '@/lib/api';
import { formatDate, formatMoney } from '@/lib/format';
import { findUnusual } from '@/lib/unusual';

export default function UnusualScreen() {
  const history = useHistory();
  const accounts = useAccounts();

  const unusual = useMemo(() => findUnusual(history.data ?? []), [history.data]);
  const accountName = useMemo(() => new Map((accounts.data ?? []).map((a) => [a.id, a.name])), [accounts.data]);

  return (
    <Screen title="Unusual" loading={history.isLoading}>
      <ThemedText type="small" themeColor="textSecondary">
        Purchases far bigger than what you normally spend on that account: at least 3 standard deviations above its
        average over the last {Math.round(HISTORY_DAYS / 30)} months.
      </ThemedText>

      {!history.isLoading && unusual.length === 0 ? (
        <EmptyState title="Nothing unusual" message="No purchase stands out from its account's usual spending." />
      ) : null}

      {unusual.length > 0 ? (
        <Card>
          {unusual.map(({ transaction: t, typical }) => {
            const name = t.merchant_name ?? t.name;
            return (
              <Row
                key={t.id}
                left={<MerchantLogo uri={t.logo_url} name={name} />}
                title={name}
                subtitle={[
                  formatDate(t.date),
                  accountName.get(t.account_id),
                  `${(t.amount / typical).toFixed(1)}× the usual ${formatMoney(typical)}`,
                  t.pending && 'Pending',
                ]
                  .filter(Boolean)
                  .join(' · ')}
                right={<TxnAmount amount={t.amount} currency={t.iso_currency_code} />}
              />
            );
          })}
        </Card>
      ) : null}
    </Screen>
  );
}
