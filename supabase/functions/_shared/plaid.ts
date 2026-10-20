import { Configuration, PlaidApi, PlaidEnvironments } from 'npm:plaid@48';

const env = Deno.env.get('PLAID_ENV') ?? 'sandbox';

export const plaid = new PlaidApi(
  new Configuration({
    basePath: PlaidEnvironments[env],
    baseOptions: {
      headers: {
        'PLAID-CLIENT-ID': Deno.env.get('PLAID_CLIENT_ID')!,
        'PLAID-SECRET': Deno.env.get('PLAID_SECRET')!,
      },
    },
  }),
);

/** Plaid errors come back as axios errors; surface the useful part. */
export function plaidErrorMessage(err: unknown): string {
  const data = (err as { response?: { data?: { error_code?: string; error_message?: string } } })
    ?.response?.data;
  if (data?.error_code) return `${data.error_code}: ${data.error_message}`;
  return err instanceof Error ? err.message : String(err);
}
