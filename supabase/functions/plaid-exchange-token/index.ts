// Exchanges the public token from Plaid Link for an access token, stores it
// in Vault, records the item and runs the first sync.
import { withSupabase } from 'npm:@supabase/server@1';

import { plaid, plaidErrorMessage } from '../_shared/plaid.ts';
import { syncItem } from '../_shared/sync.ts';

type Body = {
  public_token: string;
  institution?: { id?: string; name?: string };
};

export default {
  fetch: withSupabase({ auth: 'user' }, async (req, ctx) => {
    const { public_token, institution } = (await req.json()) as Body;
    if (!public_token) return Response.json({ error: 'public_token is required' }, { status: 400 });

    const admin = ctx.supabaseAdmin;
    let itemId: string;
    try {
      const { data } = await plaid.itemPublicTokenExchange({ public_token });

      const { data: secretId, error: vaultError } = await admin.rpc('store_plaid_access_token', {
        p_plaid_item_id: data.item_id,
        p_access_token: data.access_token,
      });
      if (vaultError) throw vaultError;

      const { data: item, error } = await admin
        .from('plaid_items')
        .insert({
          user_id: ctx.userClaims!.id,
          plaid_item_id: data.item_id,
          institution_id: institution?.id ?? null,
          institution_name: institution?.name ?? null,
          access_token_secret_id: secretId,
        })
        .select('id')
        .single();
      if (error) throw error;
      itemId = item.id;
    } catch (err) {
      return Response.json({ error: plaidErrorMessage(err) }, { status: 502 });
    }

    // Transactions may not be ready yet; the SYNC_UPDATES_AVAILABLE webhook
    // fills them in later, so a failed first sync isn't fatal.
    try {
      await syncItem(admin, itemId);
    } catch (err) {
      console.warn('Initial sync failed', itemId, err);
    }

    return Response.json({ item_id: itemId });
  }),
};
