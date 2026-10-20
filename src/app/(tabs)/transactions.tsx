import { Fragment } from 'react';

import { Screen } from '@/components/screen';
import { Card, EmptyState, MerchantLogo, Row, SectionTitle, TxnAmount } from '@/components/ui';
import { useTransactions, type Transaction } from '@/lib/api';
import { formatCategory, formatDate } from '@/lib/format';

export default function TransactionsScreen() {
  const { data, isLoading } = useTransactions();

  const byDate = new Map<string, Transaction[]>();
  for (const t of data ?? []) {
    const list = byDate.get(t.date);
    if (list) list.push(t);
    else byDate.set(t.date, [t]);
  }

  return (
    <Screen title="Transactions">
      {!isLoading && byDate.size === 0 ? (
        <EmptyState title="No transactions" message="Link an account, then pull down to refresh." />
      ) : null}
      {[...byDate.entries()].map(([date, txns]) => (
        <Fragment key={date}>
          <SectionTitle>{formatDate(date, { weekday: 'short', month: 'short', day: 'numeric' })}</SectionTitle>
          <Card>
            {txns.map((t) => {
              const name = t.merchant_name ?? t.name;
              return (
                <Row
                  key={t.id}
                  left={<MerchantLogo uri={t.logo_url} name={name} />}
                  title={name}
                  subtitle={`${formatCategory(t.category_primary)}${t.pending ? ' · Pending' : ''}`}
                  right={<TxnAmount amount={t.amount} currency={t.iso_currency_code} />}
                />
              );
            })}
          </Card>
        </Fragment>
      ))}
    </Screen>
  );
}
