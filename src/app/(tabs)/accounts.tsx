import { Alert } from 'react-native';

import { Screen } from '@/components/screen';
import { ThemedText } from '@/components/themed-text';
import { Button, Card, Row, SectionTitle } from '@/components/ui';
import { useAccounts, useItems, useLinkBank } from '@/lib/api';
import { formatMoney } from '@/lib/format';
import { supabase } from '@/lib/supabase';

export default function AccountsScreen() {
  const items = useItems();
  const accounts = useAccounts();
  const linkBank = useLinkBank();

  function link() {
    linkBank.mutate(undefined, {
      onError: (err) => Alert.alert("Couldn't link account", err.message),
    });
  }

  return (
    <Screen title="Accounts" loading={items.isLoading}>
      {(items.data ?? []).map((item) => (
        <Card key={item.id} style={{ marginTop: 8 }}>
          <SectionTitle
            right={
              item.status !== 'active' ? (
                <ThemedText type="small" themeColor="negative">
                  Needs attention
                </ThemedText>
              ) : null
            }>
            {item.institution_name ?? 'Bank'}
          </SectionTitle>
          {(accounts.data ?? [])
            .filter((a) => a.item_id === item.id)
            .map((a) => (
              <Row
                key={a.id}
                title={a.name}
                subtitle={[a.subtype ?? a.type, a.mask && `••${a.mask}`].filter(Boolean).join(' · ')}
                right={<ThemedText>{formatMoney(a.current_balance ?? 0, a.iso_currency_code ?? 'USD')}</ThemedText>}
              />
            ))}
        </Card>
      ))}

      <Button title="Link a bank account" onPress={link} loading={linkBank.isPending} />
      <Button variant="secondary" title="Sign out" onPress={() => supabase.auth.signOut()} />
    </Screen>
  );
}
