# Breadpan

A personal finance app in the spirit of Rocket Money: link bank accounts, see
spending and net worth, and catch every subscription.

- **App:** Expo (SDK 58) + Expo Router + TanStack Query, in `src/`
- **Backend:** Supabase (Postgres + Auth + Edge Functions), in `supabase/`
- **Bank data:** Plaid (`/transactions/sync` + webhooks)

```
src/app/            screens (sign-in, and tabs: overview, transactions, recurring, accounts)
src/lib/            supabase client, auth context, data hooks (api.ts), formatting
supabase/migrations schema + row level security + Vault helpers for Plaid tokens
supabase/functions/ plaid-link-token, plaid-exchange-token, plaid-sync, plaid-webhook
supabase/functions/_shared/recurring.ts   subscription / bill detection
```

## One-time setup

### 1. Plaid
Sign up at <https://dashboard.plaid.com> and copy your **sandbox** client ID and secret.

### 2. Supabase
The backend is self-hosted Supabase on the home server, served at
`https://breadpan-api.dannyoppenheimer.com`. It lives in
`/home/danny/selfhost/breadpan/` on the server: the upstream `supabase/docker`
files plus `docker-compose.breadpan.yml`, which holds everything
Breadpan-specific. Secrets (including the Plaid keys) are in that directory's
`.env` and never enter this repo.

Only Postgres, auth, PostgREST, the edge runtime and the Envoy gateway run. The
gateway listens on `127.0.0.1:8001`; Caddy terminates TLS and forwards only
`/auth/v1/*`, `/rest/v1/*` and `/functions/v1/*`.

The runtime's JWT check is off for all functions, because `plaid-webhook` must
accept Plaid's unauthenticated calls. Each function authenticates itself: the
app-facing ones with `withSupabase({ auth: 'user' })`, the webhook by Plaid's
signature. **A new function must do the same.**

From the server:

```sh
# Set the Plaid keys: edit PLAID_CLIENT_ID / PLAID_SECRET / PLAID_ENV in .env, then
docker compose up -d functions

# Apply a migration
docker exec -i breadpan-db psql -U postgres -d postgres -v ON_ERROR_STOP=1 \
  < /home/danny/Breadpan/supabase/migrations/<file>.sql

# Deploy the functions from this repo's working tree
./deploy-functions.sh
```

### 3. App environment
```sh
cp .env.example .env.local   # fill in the project URL and publishable key
```

`.env.local` isn't uploaded to EAS, so add the same two variables to EAS for cloud builds:

```sh
npx eas-cli@latest env:create --environment development --name EXPO_PUBLIC_SUPABASE_URL --value https://breadpan-api.dannyoppenheimer.com --visibility plaintext
npx eas-cli@latest env:create --environment development --name EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY --value sb_publishable_... --visibility plaintext
```
(Repeat with `--environment preview` / `production` when you get there.)

### 4. Development build on your iPhone (no Mac needed)
Plaid Link has native code, so the app can't run in Expo Go.

```sh
npx eas-cli@latest login
npx eas-cli@latest init                    # links the project to your Expo account
npx eas-cli@latest device:create           # register your iPhone (open the link on the phone)
npx eas-cli@latest build --profile development --platform ios
```

Install the build from the link/QR code EAS gives you, then start the dev server:

```sh
npx expo start --tunnel
```

`--tunnel` matters on WSL: your phone can't reach the WSL network directly.

Before your first iOS build, change `ios.bundleIdentifier` / `android.package`
in `app.json` from `com.breadpan.app` to something you own.

### Trying it out
Sign up in the app, open **Accounts → Link a bank account**, pick any bank and
use Plaid's sandbox login `user_transactions_dynamic` / any password for
realistic, recurring transaction data (or `user_good` / `pass_good`).
Pull down on any screen to resync.

## How it fits together

1. The app asks `plaid-link-token` for a Link token and opens Plaid Link.
2. On success, `plaid-exchange-token` swaps the public token for an access
   token, stores it encrypted in **Supabase Vault**, and runs the first sync.
3. Plaid calls `plaid-webhook` (signature-verified) whenever new transactions
   are available; it syncs in the background.
4. Every sync re-runs recurring detection and upserts `recurring_charges`.
5. The app reads tables directly with supabase-js; **row level security**
   limits every query to the signed-in user. Clients can't read access tokens.

## Commands

```sh
npx expo start --tunnel   # dev server
npm run typecheck         # app types
npx expo lint
/home/danny/selfhost/breadpan/deploy-functions.sh   # on the server
npx supabase gen types typescript --db-url "postgresql://postgres:<POSTGRES_PASSWORD>@<db-host>:5432/postgres" > src/lib/database.types.ts
```
