# Deploy MacroTrackr with Netlify and Supabase

Netlify serves the static React app. The browser signs in through Supabase Auth and calls the Supabase `api` Edge Function with an access token. The function runs the shared application routes under Deno. No separate Bun server is required for this deployment.

## Local development

Install Node.js 24 and pnpm 12.10.1, start Docker, then run these commands from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm supabase:start
pnpm dev
```

Visit [registration](http://localhost:5173/register). The development script reads the public URL and key from the local Supabase CLI and starts Netlify Dev on port 5173. Vite runs on 5174. The app calls the local Supabase gateway on 54321. Check `pnpm dlx supabase@2.122.1 status` for the local email inbox if email confirmation is enabled. Keep the status output private.

Run `pnpm db:migrate` to apply pending local migrations. The function bundle is generated from `supabase/functions/api/handler.ts` and shared TypeScript under `backend/src`. Run `pnpm edge:build` after editing either. To run the function with a dedicated local log stream use `pnpm edge:serve`. Stop the dev processes with Ctrl+C and run `pnpm supabase:stop`.

## Supabase project

Use a fresh, dedicated project. The migrations create an application schema, role, row policies and triggers on Supabase Auth. They do not import SQLite data or link pre-existing Auth accounts. Apply them before inviting users. Never match existing health records to a new account by email alone.

From the repository root, replace `PROJECT_REF` with the project reference. Check the project before pushing migrations.

```sh
pnpm dlx supabase@2.122.1 login
pnpm dlx supabase@2.122.1 link --project-ref PROJECT_REF
pnpm dlx supabase@2.122.1 db push --dry-run
pnpm dlx supabase@2.122.1 db push
pnpm edge:deploy
```

The deploy script builds the function before uploading it to the linked project. Repeat the database push for schema changes and redeploy the function when its code or shared API routes change. Netlify builds only the frontend.

Enable email and password sign-in. Set the Supabase Auth **Site URL** to the production web origin. Add the exact production URLs ending in `/login` and `/reset-password` to the allowed redirects. Configure an email sender for confirmation and recovery. Use separate development projects for previews that need to write data.

The function reads `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_DB_URL` and `SUPABASE_SERVICE_ROLE_KEY` from the Supabase runtime. Keep these server credentials out of Netlify and the browser. The service role key is used only to remove the verified caller's Auth account. Deleting an identity cascades to that account's records.

Gateway JWT verification is disabled for this function because the handler verifies the bearer token with Supabase Auth before routing each request. Only CORS preflight bypasses authentication. The function switches to the restricted `macrotrackr_edge` database role and sets the caller's verified UUID inside each transaction. The private `macrotrackr` schema should stay out of the exposed Data API schemas.

## Netlify site

Import the repository in Netlify with the repository root as the base directory. Keep the build settings from `netlify.toml`. The build runs `pnpm run build:netlify` and publishes `frontend/dist`.

| Netlify build variable | Value |
| --- | --- |
| `VITE_SUPABASE_URL` | Project origin such as `https://PROJECT_REF.supabase.co` without a trailing slash |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Browser key beginning with `sb_publishable_` |
| `VITE_APP_URL` | Public web origin, defaults to Netlify's site URL |
| `VITE_SUPPORT_EMAIL` | A monitored support inbox |

The build selects Supabase authentication and adds the project origin to the browser connection policy. Never put a database password, service role key or secret API key in a `VITE_` variable. Redeploy after changing build variables.

## Verify a release

1. Register a test account, confirm the email and sign in. Create a meal and reload Home.
2. Sign out, then sign in with a second account. Verify the first account's meals are absent.
3. Request a password reset and follow the email link back to the site. Verify the new password works.
4. Delete only the disposable accounts from Settings and confirm their Auth identities are gone.

CI runs `pnpm edge:test` against a disposable Postgres service, with an Auth fixture and simulated Auth HTTP responses. The test covers user provisioning, rejected tokens, meal writes, cross-account isolation and deletion. Never set `TEST_POSTGRES_URL` to a production database.

The Supabase web build uses the full self-hosted feature set with billing and analytics disabled. Tabs synchronize locally. Visible pages refresh once per minute for changes from other devices. The standalone server's persistent event stream, Clerk and payment webhooks are outside this deployment.
