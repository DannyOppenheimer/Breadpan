// Manual refresh (pull-to-refresh): syncs every item the caller owns.
import { withSupabase } from 'npm:@supabase/server@1';

import { syncItem } from '../_shared/sync.ts';

export default {
  fetch: withSupabase({ auth: 'user' }, async (_req, ctx) => {
    const { data: items, error } = await ctx.supabaseAdmin
      .from('plaid_items')
      .select('id')
      .eq('user_id', ctx.userClaims!.id);
    if (error) return Response.json({ error: error.message }, { status: 500 });

    const results = await Promise.allSettled(items.map((i) => syncItem(ctx.supabaseAdmin, i.id)));
    const failed = results
      .map((r, i) => (r.status === 'rejected' ? { item_id: items[i].id, error: String(r.reason) } : null))
      .filter(Boolean);

    return Response.json({ synced: items.length - failed.length, failed });
  }),
};
