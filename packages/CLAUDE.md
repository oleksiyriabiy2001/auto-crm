# packages

- **core**: source-only (`exports` → `src/index.ts`, no build step). No DOM or Node types; adds `exactOptionalPropertyTypes`. Uses zod 4 (`import { z } from 'zod'`). Schemas are named `XSchema` with inferred type `X`. Fields are camelCase.
- **adapter-supabase**: `createSupabaseGateway({ url, publishableKey })`. Validates every response with the core schemas. Same tsconfig as core plus DOM types.
- **adapter-supabase/provisioning/**: the platform owner's script (`pnpm provision`: create-shop, add-user, password-link, suspend, reactivate). Node only, never imported by the app: its own tsconfig with Node types, run by Node's built-in type stripping, so relative imports keep `.ts` and it cannot import `@auto-crm/core` at runtime. Uses the secret key and the service_role-only SQL functions in `supabase/migrations/*_provisioning.sql`. Tested by `provisioning.contract.test.ts` in `pnpm test:contract`.
- **contract-tests**: `describeGatewayContract(harness)`, the suite every adapter must pass (SPEC.md "Contract tests"). Each adapter runs it from a `*.contract.test.ts` file with a harness that provisions two shops, registered in `vitest.contract.config.ts`.
