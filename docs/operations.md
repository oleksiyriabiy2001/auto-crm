# Operations runbook

How the app is deployed and how shops are set up. For the platform owner. No secret values belong in this file; it only says where they live.

## Environments

| Environment | App | Backend | Data |
| --- | --- | --- | --- |
| Local | `pnpm dev` (http://localhost:5173) | `supabase start` | Demo shop from `supabase/seed.sql`, reset with `supabase db reset` |
| Staging | https://auto-crm-staging.oleksiyriabiy.workers.dev | Supabase project `auto-crm-staging` (`sqwabnyhvnunkloixwpp`, London, Free plan) | Test shops only |
| Production | Not created yet | Not created yet | See "Before the first real shop" |

Staging is on the Supabase Free plan: it has **no backups** and pauses after 7 days without activity (restore it from the dashboard). Don't keep anything there you would mind losing.

## Deploys

Every push to `main` runs CI (`.github/workflows/ci.yml`). When the test jobs pass, the `deploy-staging` job:

1. applies new migrations to the staging database (`supabase db push --remote`). `seed.sql` never runs there;
2. builds the app with the staging Supabase URL and publishable key;
3. deploys it to the `auto-crm-staging` Cloudflare Worker (`wrangler deploy -e staging`).

Migrations go first, so a migration must keep working with the app version that is still live until step 3 finishes, and with devices that haven't reloaded yet.

Shops get the new version on their next app start or reload; the service worker never reloads an open tab.

**If a deploy fails:** open the failed run in GitHub Actions and read the failing step.
- *Apply migrations:* usually an expired or wrong `SUPABASE_ACCESS_TOKEN` or `SUPABASE_DB_PASSWORD`, or a migration error. Nothing after this step ran, so the live app is unchanged.
- *Deploy to Cloudflare:* usually an expired or wrong `CLOUDFLARE_API_TOKEN`. The migrations are already applied; fix the token and re-run the job.

**Rolling back the app:** Cloudflare dashboard → Workers & Pages → `auto-crm-staging` → Deployments → roll back to an earlier version. Migrations are not rolled back: fix forward with a new migration.

## Secrets and settings

GitHub → repository Settings → Environments → `staging` (deployments allowed from `main` only):

| Name | Kind | What | Expires |
| --- | --- | --- | --- |
| `CLOUDFLARE_API_TOKEN` | secret | Cloudflare account API token `github-deploy-staging`, "Edit Cloudflare Workers" template | 1 year from creation (2027) |
| `CLOUDFLARE_ACCOUNT_ID` | secret | Cloudflare account ID | — |
| `SUPABASE_ACCESS_TOKEN` | secret | Supabase scoped token `github-deploy-staging`: read on Project settings, Connection pooling and Production branches, project `auto-crm-staging` only | 30 Nov 2027 |
| `SUPABASE_DB_PASSWORD` | secret | Staging database password | — |
| `SUPABASE_PROJECT_ID` | variable | `sqwabnyhvnunkloixwpp` | — |
| `VITE_SUPABASE_URL` | variable | `https://sqwabnyhvnunkloixwpp.supabase.co` | — |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | variable | Staging publishable key (`sb_publishable_…`), public by design | — |

On your machine only: `.env.staging.local` in the repo root (git-ignored) holds the staging **secret key** (`sb_secret_…`) for the provisioning script. The secret key bypasses row-level security; it never goes into GitHub, the app or a chat.

**Rotating a token** (before it expires, or if it may have leaked):
1. Create a new token with the same settings (Cloudflare: My Profile → Account API tokens; Supabase: Account → Access Tokens). Supabase token permissions can't be edited after creation, so always create a new one.
2. Replace the secret in the GitHub `staging` environment.
3. Re-run the latest CI run and check the deploy job passes.
4. Delete the old token.

**Database password or secret key:** reset the password in Supabase (Database → Settings) and update `SUPABASE_DB_PASSWORD`; replace the secret key in Settings → API Keys and update `.env.staging.local`.

### Settings made by hand in the Supabase dashboard

These are not in code (`supabase/config.toml` holds the local values only). Repeat them for every new project:

- Authentication → URL Configuration: **Site URL** = the app URL; **Redirect URLs** include `<app URL>/set-password`.
- Authentication → Sign In / Providers: **Allow new users to sign up** off. Accounts only come from the provisioning script. Email provider stays on.

## Provisioning shops

Run from the repo root. Without `--env` the script targets local Supabase; with `--env staging` it reads `.env.staging.local` and asks `[y/N]` before every change.

Nobody chooses a password for anyone. Each new account gets a one-time **set-password link**, which you send to that person. It expires after about an hour; issue a new one with `password-link`.

**New shop with its super admin:**
```sh
pnpm provision --env staging create-shop --shop "Назва СТО" --email owner@example.com --name "Імʼя Прізвище"
```
Prints the shop id, the owner's user id and the link. Keep the shop id; the other commands need it.

**Add an admin or staff member** (until shops can do this in the app, USR-2):
```sh
pnpm provision --env staging add-user --tenant <shop id> --email person@example.com --name "Імʼя" --role staff
```
`--role` is `admin` or `staff`. Each shop has exactly one super admin, created with the shop. Each person belongs to one shop.

**New set-password link** (expired link, forgotten password before email is set up):
```sh
pnpm provision --env staging password-link --email person@example.com
```

**Suspend or reactivate a shop:**
```sh
pnpm provision --env staging suspend --tenant <shop id>
pnpm provision --env staging reactivate --tenant <shop id>
```
On their next sync attempt, a suspended shop's devices show a red "access closed" banner and stop syncing. Unsynced work stays on the device, still pending; after reactivation it syncs the next time the app is opened or reloaded.

**Finding a shop id:** Supabase dashboard → Table Editor → `tenants`.

If a command fails after creating the login, the script deletes that login again, so the same email can be used on the next try.

## Before the first real shop

Production does not exist yet. Before a shop starts using the app:

1. **Domain.** Buy one and serve production from it (for example `app.<domain>`). Each device's local data and the installed app belong to the address, so the address must never change once a shop uses it.
2. **Supabase production project** in Frankfurt on the **Pro plan**: daily backups and no pausing. Repeat the dashboard settings above with the production URL.
3. **Custom SMTP** (Resend, Postmark, Amazon SES or similar) in Authentication → Emails. Supabase's built-in email only reaches your own team and is heavily rate limited, so "forgot password" emails would not arrive.
4. **Production deploy:** a `production` environment in `wrangler.jsonc` and a GitHub `production` environment with its own tokens and keys, deployed on demand rather than on every push.
5. **Backups and restore**, written up and rehearsed once (next step of phase 4).
6. **Error tracking**, so a failed sync on a shop's device is visible (phase 4).
