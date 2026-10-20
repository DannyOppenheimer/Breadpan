// Receives Plaid webhooks. JWT verification is disabled for this function in
// config.toml, so every request is authenticated by checking Plaid's
// signature (Plaid-Verification header) before doing anything.
import { withSupabase } from 'npm:@supabase/server@1';
import { decodeProtectedHeader, importJWK, jwtVerify, type JWK } from 'npm:jose@6';

import { plaid } from '../_shared/plaid.ts';
import { syncItem } from '../_shared/sync.ts';

declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void };

type PlaidWebhook = {
  webhook_type: string;
  webhook_code: string;
  item_id: string;
  error?: { error_code?: string } | null;
};

const keyCache = new Map<string, JWK>();

async function verifyPlaidSignature(req: Request, rawBody: string): Promise<boolean> {
  const token = req.headers.get('plaid-verification');
  if (!token) return false;

  try {
    const { alg, kid } = decodeProtectedHeader(token);
    if (alg !== 'ES256' || !kid) return false;

    let jwk = keyCache.get(kid);
    if (!jwk) {
      const { data } = await plaid.webhookVerificationKeyGet({ key_id: kid });
      jwk = data.key as unknown as JWK;
      keyCache.set(kid, jwk);
    }

    const { payload } = await jwtVerify(token, await importJWK(jwk, 'ES256'), { maxTokenAge: '5 min' });
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rawBody));
    const bodyHash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
    return timingSafeEqual(bodyHash, String(payload.request_body_sha256));
  } catch {
    return false;
  }
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export default {
  fetch: withSupabase({ auth: 'none' }, async (req, ctx) => {
    const rawBody = await req.text();
    if (!(await verifyPlaidSignature(req, rawBody))) {
      return new Response('Invalid signature', { status: 401 });
    }

    const hook = JSON.parse(rawBody) as PlaidWebhook;
    const admin = ctx.supabaseAdmin;
    const { data: item } = await admin
      .from('plaid_items')
      .select('id')
      .eq('plaid_item_id', hook.item_id)
      .maybeSingle();
    if (!item) return new Response('Unknown item', { status: 200 });

    if (hook.webhook_type === 'TRANSACTIONS' && hook.webhook_code === 'SYNC_UPDATES_AVAILABLE') {
      // Plaid expects a fast 200; do the sync in the background.
      EdgeRuntime.waitUntil(syncItem(admin, item.id).catch((err) => console.error('Webhook sync failed', err)));
    } else if (
      hook.webhook_type === 'ITEM' &&
      (hook.webhook_code === 'PENDING_DISCONNECT' ||
        hook.webhook_code === 'PENDING_EXPIRATION' ||
        (hook.webhook_code === 'ERROR' && hook.error?.error_code === 'ITEM_LOGIN_REQUIRED'))
    ) {
      await admin.from('plaid_items').update({ status: 'login_required' }).eq('id', item.id);
    }

    return new Response('ok', { status: 200 });
  }),
};
