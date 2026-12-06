# apps/crm

- `@` → `apps/crm/src`.
- `src/gateway.ts` is the composition root and the only place that picks the backend. Only services and the sync engine import it.
- Supabase URL and publishable key come from `VITE_SUPABASE_*` env vars (`.env.development` holds local defaults).
- Routes need a session unless `meta.public` is set.
- Error tracking: `src/plugins/sentry.plugin.ts` is the only module that imports `@sentry/vue`. It stays off unless the build sets `VITE_SENTRY_DSN`. The sync engine reports through its `report` option and `SyncService` through `onShopChange`. Reports carry ids, operation types and error details only, never shop data (names, notes, emails); keep breadcrumbs that could hold it off. `@sentry/vite-plugin` (last in `vite.config.ts`) uploads source maps and injects the release only where `SENTRY_AUTH_TOKEN` is set (the staging deploy job); maps never ship, and a failed upload fails the build.
- Hosting: Cloudflare Workers static assets, configured in `wrangler.jsonc` (SPA mode, `staging` environment). `public/_headers` makes `/assets/*` immutable; everything else revalidates, which `sw.js` and `index.html` need. Check a build locally with `pnpm build`, then `pnpm --filter @auto-crm/crm exec wrangler dev -e staging`.
- Vitest project `crm` (`pnpm test --project crm`) runs `src/**/*.test.ts` in Node. Tests of `src/data/` pass an in-memory IndexedDB from `fake-indexeddb` to `LocalDatabase`, a fresh `IDBFactory` per test. UI code is verified with `pnpm type-check` and Playwright (`apps/crm/e2e`, `pnpm test:e2e`, run against `vite build --mode development` + `vite preview`, so the service worker is real). E2E tests share the seeded shop: make each run's data unique (e.g. a random note) and leave nothing unsynced.

## UI

- Views and components use `<script setup lang="ts">` and Tailwind.
- Build screens from the shared components in `src/shared/components/`: `AppButton` (variants, `to` for a link styled as a button), `AppInput`, `AppSelect`, `AppTextarea` (`invalid` sets `aria-invalid`), `FormField` (visible label with the error inside it) and `ErrorAlert`. Don't restyle raw controls in a view; add a variant instead. Components set no width, so the caller adds `w-full` or flex classes.
- A form keeps its fields in one `reactive()` object (`const form = reactive({ email: '', password: '' })`, `v-model="form.email"`), shaped like the zod schema it is checked against. Submit status (`invalid`, `error`, `submitting`) stays in separate `ref`s.
- Tailwind v4 has no `tailwind.config.js`. Theme tokens go in `@theme` in `src/styles/main.css`.
- All UI text goes through `t()`. Text for a value (a unit, a movement type, an error code) is a plain function in a `labels.ts` that calls `i18n.global.t`, with one `case` per value so ESLint can check every key; never build a key from a value. Composables are only for code that needs Vue reactivity or lifecycle. Messages live in `src/i18n/locales/uk.json` with camelCase keys nested by feature (`products.form.name`). Format dates and numbers with `Intl`, and money from its currency code.

## Project structure

Code is grouped by feature. There are no app-wide `stores/`, `services/` or `components/` folders outside `src/shared/`.

```
src/
  features/<feature>/         a page or a group of related pages
    <Name>View.vue            pages
    <feature>.routes.ts       exports `<feature>Routes: RouteRecordRaw[]`
    <feature>.service.ts      class + exported instance
    <feature>.store.ts        Pinia store
    <feature>.types.ts / <feature>.schema.ts (zod form schemas)
    <feature>.labels.ts       display text for the feature's values and errors
    components/               PascalCase .vue
    composables/              use<Name>.ts
  shared/                     used by several features: services/ stores/ components/ composables/,
                              utils/ (plain functions: labels.ts display text, format.ts Intl formatters,
                              number-text.ts typed numbers, product-search.ts)
  data/                       Dexie: LocalDatabase (one per shop), DeviceDatabase, the core repository interfaces
  sync/                       SyncEngine (push, pull, backoff) and SyncService (starts it for a session)
  router/index.ts             combines feature routes, guards sign-in
  plugins/                    app-wide Vue plugins installed in main.ts as `<name>.plugin.ts` (sentry.plugin.ts: error tracking)
  gateway.ts                  picks the backend
```

- A feature owns its folder; create only the files it needs. Related pages that share code (login, forgot password, set password) are one feature.
- Inside a feature, import its own files relatively. A feature never imports another feature, and `src/shared/` never imports a feature; move shared code to `src/shared/`. ESLint enforces both.
- File names: `<name>.store.ts`, `<name>.service.ts`, `<name>.plugin.ts`, etc., named after the feature or shared concern (`session.store.ts`). Pages end in `View.vue`.
- **Services** are classes with one method per use case, dependencies through the constructor, and one exported instance so tests can build their own with fakes:
  ```ts
  export class AuthService {
    constructor(private readonly gateway: RemoteGateway) {}
    signIn(email: string, password: string) { return this.gateway.auth.signIn(email, password) }
  }
  export const authService = new AuthService(gateway)
  ```
- **Sync:** only `src/sync/` calls `push`, `pull`, `pullAuditLog` and `bootstrap`. The audit log is read-only and has its own cursor: the engine pulls it after the normal pull, only for roles that may see it (`pullAuditLog` option). Local tables hold server data only, written by pull; screens show them with the user's `pending` and `accepted` outbox operations replayed on top, so a rejected or discarded change simply disappears. Services add to the outbox and then call `syncService.requestSync()`. Sync tests use `FakeGateway` (`src/sync/fake-gateway.ts`) and pass manual timers, because Vitest's fake timers also freeze the in-memory IndexedDB.
- **Local database:** only services and the sync engine use `src/data/`. Inside `DexieTransactionRunner.run`, await only repository calls: a network call or timer inside an IndexedDB transaction lets it commit early. IndexedDB can't index booleans or null, so filter `deletedAt` and `isActive` in code. A schema change is a new `this.version(n)` in `LocalDatabase`; never edit a shipped version.
- **Stores** use the setup-function form of `defineStore`, export `use<Name>Store`, and call services, never the gateway.
- **Scanning:** `useScannerListener` runs once, in `AppLayout`. A screen that handles scans itself calls `useScanHandler`: handlers form a stack and the newest gets each scan, so the scan screen and stocktake take over from the app-wide lookup (`useScanLookup`) while open. The camera (`CameraScanner`) emits into the same flow. Barcode rules (burst detection, formats, validation) live in `packages/core/src/barcode.ts`.
- **Batch writes:** services expose `build…()` versions of their writes (`buildCreate`, `buildUpdate`, `buildMovement`, …). Combine them with `shopAccess.submitMany` when several operations must be written all or nothing (scan lists, stocktake, CSV import); the single-write methods are one-item submits of the same builds.
- **Device-only drafts** (scan lists, a stocktake in progress) live in `localStorage` per user, are checked with zod when read back, and are never synced: they become operations only when the user records them.
- **No native dialogs** (`window.confirm`, `alert`) in new code; confirm inline on the page. The existing ones are to be replaced by an in-app dialog.
- **Reports** are pure functions in `packages/core/src/reports.ts`; days are calendar days in `SHOP_TIME_ZONE` (`src/shared/utils/format.ts`).
- **Screens read live:** `useLiveQuery(() => service.read(), [sources])` (`src/shared/composables/useLiveQuery.ts`) re-runs a service read whenever the local data it touched changes, including pulls and other tabs. The read may await only service and repository calls. Tests of live queries set `Dexie.dependencies.indexedDB` and `IDBKeyRange`, because `liveQuery` does nothing without a global IndexedDB.
