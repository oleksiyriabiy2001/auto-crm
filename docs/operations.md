# Operations runbook

How the app is deployed and how shops are set up. For the platform owner. No secret values belong in this file; it only says where they live.

## Environments

| Environment | App | Backend | Data |
| --- | --- | --- | --- |
| Local | `pnpm dev` (http://localhost:5173) | `supabase start` | Demo shop from `supabase/seed.sql`, reset with `supabase db reset` |
| Staging | https://auto-crm-staging.oleksiyriabiy.workers.dev | Supabase project `auto-crm-staging` (`sqwabnyhvnunkloixwpp`, London, Free plan) | Test shops only |
| Production | Not created yet | Not created yet | See "Before the first real shop" |

Staging is on the Supabase Free plan: it has **no backups** of its own (make one with `pnpm backup`, see "Backups and restore") and pauses after 7 days without activity (restore it from the dashboard). Don't keep anything there you would mind losing.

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

## Backups and restore

### What a backup is

`pnpm backup` writes one SQL file with every row of the database:
- shops, people and memberships;
- products, categories, barcodes and stock movements;
- the audit log;
- logins (`auth` schema), including emails and password hashes.

It does not contain the tables and functions themselves: those come from `supabase/migrations`. It also leaves out the dashboard settings and keys (see "Settings made by hand" above) and the app itself.

Files go to `~/auto-crm-backups/<env>-<UTC time>.sql`, readable by your user only. A backup holds every shop's data and password hashes, so treat it like a secret:
- keep it out of git, chats and shared or cloud-synced folders;
- for a copy off this machine, use an encrypted drive.

Each shop can also export its own products and stock to CSV from the app. That is the second safety net, not a replacement.

### Making a backup

Needs Docker running. Run from the repo root:

```sh
pnpm backup --env staging
```

The first time, `.env.staging.local` needs `SUPABASE_DB_URL`:
1. In the Supabase dashboard, open **Connect → Direct → Session pooler** and copy the string (port 5432, host ending in `pooler.supabase.com`).
2. Replace the password placeholder with the database password.
3. If the password contains `@ : / # ? %`, URL-encode those characters.

Use the Session pooler string, not "Direct connection" (IPv6 only, which many networks can't reach) or "Transaction pooler" (port 6543, where backups fail).

**When to back up:**
- Staging: before a risky migration, and before trying out a restore.
- Production: Supabase's daily backups are the main protection (Pro plan, last 7 days). A `pnpm backup` is the copy you keep yourself:
  - weekly;
  - before every migration that changes or moves data;
  - before suspending or deleting anything.

### Restoring

A restore puts the database back to the moment of the backup. Everything confirmed after that moment is gone from the server, but shop devices still have it. Always follow "After any restore" below.

**Into local Supabase** (to check a backup, or to look at old data):
```sh
supabase start
pnpm backup restore ~/auto-crm-backups/<file>.sql
```
It asks first, then:
1. wipes the local database and re-applies the migrations;
2. loads the file;
3. moves the sync counter ahead;
4. prints row counts to compare against the source.

Hosted Supabase is often a version ahead of the local stack, so from `auth` it loads only the logins (`auth.users`, `auth.identities`). Sessions are dropped, so everyone signs in again. Staff and admins sign in at http://localhost:5173 with their real passwords; the demo accounts are gone until `supabase db reset`.

**Into a new cloud project** (when the original project is lost):
1. Create the project. Repeat "Settings made by hand", the GitHub variables and secrets, and `.env.<env>.local`.
2. Apply the migrations from the commit the backup was taken at (or later):
   ```sh
   supabase link --project-ref <new project id>
   supabase db push --remote
   ```
3. Load the backup. The local stack must be running, because psql runs in its container. Use the new project's Session pooler string:
   ```sh
   supabase start
   docker exec -i supabase_db_auto-crm psql "<session pooler string>" --single-transaction -v ON_ERROR_STOP=1 \
     --file - --command "select setval('private.server_seq', (select last_value from private.server_seq) + 1000000000)" \
     < ~/auto-crm-backups/<file>.sql
   ```
4. Point the app at the new project (`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`) and redeploy.

This path has not been rehearsed yet. Try it once on a throwaway project before production holds real shops.

**From Supabase's own backups** (Pro plan; Database → Backups, or a point-in-time restore if that add-on is on):
1. The restore replaces the project's data in place, and the project is offline while it runs.
2. Afterwards, move the sync counter ahead in the SQL editor:
   ```sql
   select setval('private.server_seq', (select last_value from private.server_seq) + 1000000000);
   ```

To keep the current data as well, restore into a new project instead.

### After any restore

Every device still holds its own copy of the data, which can include work the server no longer has. Moving the sync counter ahead makes sure devices keep receiving new changes, but they never re-download what the restore took away. So each device must start over:

1. **Tell the shops** the backup time: anything recorded after it must be entered again (sales, receipts, new products).
2. **On each device**, open the app online and wait until it shows nothing left to sync. That work was never on the server, so it still goes through.
3. **Clear the app's site data** in the browser. On Android Chrome: Settings → Site settings → All sites → the app's address → Clear & reset. On a computer: the padlock in the address bar → Site settings → Delete data. Anything still unsynced at this point is lost.
4. **Sign in again.** The device downloads the restored data.
5. **Re-enter** the missing work, then check stock on a few products.

## Before the first real shop

Production does not exist yet. Before a shop starts using the app:

1. **Domain.** Buy one and serve production from it (for example `app.<domain>`). Each device's local data and the installed app belong to the address, so the address must never change once a shop uses it.
2. **Supabase production project** in Frankfurt on the **Pro plan**: daily backups and no pausing. Repeat the dashboard settings above with the production URL.
3. **Custom SMTP** (Resend, Postmark, Amazon SES or similar) in Authentication → Emails. Supabase's built-in email only reaches your own team and is heavily rate limited, so "forgot password" emails would not arrive.
4. **Production deploy:** a `production` environment in `wrangler.jsonc` and a GitHub `production` environment with its own tokens and keys, deployed on demand rather than on every push.
5. **Backups:** rehearse "Into a new cloud project" (see "Backups and restore") once on a throwaway project, and add `.env.production.local` with `SUPABASE_DB_URL` for `pnpm backup --env production`.
6. **Error tracking**, so a failed sync on a shop's device is visible (phase 4).
