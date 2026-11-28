// Creates a Plaid Link token so the app can open the bank-connection flow.
import { withSupabase } from 'npm:@supabase/server@1';
import { CountryCode, Products } from 'npm:plaid@48';

import { plaid, plaidErrorMessage } from '../_shared/plaid.ts';

export default {
  fetch: withSupabase({ auth: 'user' }, async (_req, ctx) => {
    try {
      const { data } = await plaid.linkTokenCreate({
        user: { client_user_id: ctx.userClaims!.id },
        client_name: 'Breadpan',
        products: [Products.Transactions],
        transactions: { days_requested: 730 },
        country_codes: [CountryCode.Us],
        language: 'en',
        // Plaid calls this from the internet. Self-hosted, SUPABASE_URL is the
        // internal gateway address, so prefer the public one when it's set.
        webhook: `${Deno.env.get('SUPABASE_PUBLIC_URL') ?? Deno.env.get('SUPABASE_URL')}/functions/v1/plaid-webhook`,
      });
      return Response.json({ link_token: data.link_token });
    } catch (err) {
      return Response.json({ error: plaidErrorMessage(err) }, { status: 502 });
    }
  }),
};
