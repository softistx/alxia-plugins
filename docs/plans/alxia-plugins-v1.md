# alxia plugins — implementation plan v1

Status: abandoned 2026-10-31 (owner). The plugin architecture diverges from the alxia apps; see the root roadmap.

Status: approved by the owner on 2026-10-31 (decisions in §10). Coordinating session: `softistx/alxia-plugins`. Tracking issue: #7. Roadmap: [docs/roadmap.md](../roadmap.md).
Pilot: notifications v1. Kernel: public `softistx/alxia` (`@alxia/*`, npm). Plugins: private `softistx/alxia-plugins` (`@softistx/*`, GitHub Packages).

## 1. Goals and non-goals

Goals
- Ship features as **full vertical slices** (API + UI). Each plugin is a set of npm packages that runs inside the host app's process.
- Extract a **shared kernel** (modules, tenancy, access, events) from the host API into `@alxia/*`. All hosts and plugins build on it.
- Ship **notifications v1** (in-app feed with realtime updates, queued mail, preferences per user and per type) and adopt it in a school-management app first, then an operations app.
- Give every slice a GitHub issue, a roadmap entry and acceptance criteria that can be checked.

Non-goals (v1)
- Runtime plugin loading or a marketplace. Composition is explicit, in the host's code, at build time.
- Plugin-owned host data (parties, users, contacts). Plugins reach that data through ports only.
- Push notifications and digests (v2). A school-management app keeps its digests until v2.
- Cross-process event delivery between apps. The bus is per app; the outbox lives in each tenant's database (an org database, or the single database).
- Kernel phase 2 (numbering, org settings, defineDocument). It starts with the invoicing plugin.

## 2. Architecture

### 2.1 Packages and dependencies

```
                    @nxgt/mongo   @nxgt/redis   @nxgt/mail   @nxgt/material   @nxgt/msw-graphql
                         ^             ^            ^              ^                 ^
  softistx/alxia (public, npm)         |            |              |                 |
  @alxia/modules  <── @alxia/tenancy   |            |              |                 |
        ^   ^              ^           |            |              |                 |
        |   └── @alxia/access          |            |              |                 |
        |              ^               |            |              |                 |
        └──────── @alxia/events ───────┘            |              |                 |
                       ^        (@alxia/graphql, @alxia/react-router already exist)  |
  softistx/alxia-plugins (private, GitHub Packages)                                  |
  @softistx/plugin-kit (UI manifest, route helper, i18n/mock merge, test host)       |
  @softistx/notifications-contracts  (event types, ports, SDL, port conformance tests)
        ^                    ^
  @softistx/notifications-api   @softistx/notifications-ui ──> plugin-kit, material, msw-graphql
   (modules, tenancy, access, events, mail, graphql)
        ^                    ^
  host api (app A, app B)   host ui (app A, app B)
```

Rules: `-contracts` depends on nothing at runtime except types and graphql SDL text. `-ui` never imports `-api`. A host imports a plugin only through the package's public entry.

### 2.2 API plugin manifest

A plugin's API is an `@alxia/modules` module produced by a factory. The host supplies ports and options.

```ts
// @alxia/modules
export interface ModuleDefinition<Name extends string = string> {
  name: Name; dependsOn?: readonly string[];
  collections?: Record<string, AnyCollectionDefinition>; coreCollections?: ...;
  typeDefs?: readonly string[]; resolvers?: Record<string, unknown>;
  services?: (scope: RequestScope) => unknown;
  permissions?: readonly Permission[]; defaultGrants?: Record<RoleName, readonly Permission[]>; // a plugin factory resolves its tiers (§8 Q7) to host role names first
  codes?: readonly string[]; texts?: Record<Locale, Record<string, string>>; // translations
  migrations?: readonly Migration[]; coreMigrations?: readonly Migration[];
  jobs?: Record<string, ModuleJob>;
  emits?: readonly EventType[];                       // declared, checked at boot
  subscribers?: Record<EventType, Subscriber>;        // run by the event dispatcher
  api?: unknown;                                      // public.ts surface for hard deps
}
// Type-level hook: the host registers its list once and every handle is typed from it.
declare module "@alxia/modules" { interface Register { modules: typeof registered } }
export type ModuleMongo<Name> = /* own + dependsOn collections, from Register */;
```

```ts
// @softistx/notifications-api
export function notificationsModule(o: {
  ports: { recipients: Recipients };           // from -contracts
  rules?: readonly NotificationRule[];         // host-declared
  types?: readonly NotificationType[];         // host notification types (key, defaults, mandatory)
  templates?: readonly MailTemplate[];         // host-added templates; plugin ships base ones
  mail: { queue: "mails"; from: string; unsubscribeSecret: string; linkBase: string };
}): Module<"notifications">;
// rule("invoicing.invoice.overdue", { to: (e, ctx) => userIds, type: "invoice-overdue", template: "invoice-overdue", params: e => ({...}) })
```

### 2.3 Ports

Ports are interfaces in `-contracts`. The host implements them; the plugin never reads host collections.

```ts
export interface Recipients {
  contactsOf(userIds: readonly string[], scope: TenantScope):
    Promise<ReadonlyArray<{ userId: string; email?: string; name: string; locale: string; active: boolean }>>;
}
```

Each port ships a conformance suite (`@softistx/notifications-contracts/testing`: `describeRecipients(makeImpl)`). The host runs it in its own tests.

### 2.4 Events and transactional outbox (`@alxia/events`)

- **Envelope**: `{ id: ObjectId, type: "<module>.<entity>.<verb>", version: 1, tenant, occurredAt, actor, aggregate: { type, id }, payload }`. Event types and payload types live in the emitter's `-contracts`, or in host code for host events.
- **Emit**: `events.emit(scope, event)` inserts into the tenant database's `_outbox` collection (the org database, or the single database) **in the same Mongo session/transaction** as the domain write. Mongo must run as a replica set; test hosts use a single-node replica set.
- **Relay**: one relay per process, with a leader lock in Redis (`@nxgt/redis`). It scans the outbox of each active tenant through `eachTenant` (one fixed tenant on the `single` store) for `dispatchedAt: null` in `_id` order. It enqueues one `@nxgt/redis` job per (event, subscriber) on queue `events.<module>`, with `jobId = <eventId>:<subscriber>` for dedupe, then sets `dispatchedAt`. A Mongo change stream can replace the poll later (Q3).
- **Delivery**: at-least-once. Each subscriber records `_inbox { eventId, subscriber }` (unique index) in the same transaction as its effects. A duplicate becomes a no-op.
- **Ordering**: no global order. Relay order per tenant follows `_id`. Subscribers must tolerate reordering (compare `aggregate` version/`occurredAt`; never assume prior events arrived). Strict per-aggregate order, if ever needed, means queue group keys (not v1).
- **Retention**: TTL index on `dispatchedAt` (7 days); `_inbox` TTL 30 days. Failed jobs follow the queue's `attempts`/backoff, then move to a dead-letter list surfaced by `jobs:failed`.
- **Without Redis** (dev, tests): `events.drain(tenant)` runs subscribers in-process and in order (in `single` mode, `tenant` is the fixed one). The test host calls it explicitly.
- **Hard dependencies**: a direct call through `api` is allowed only when the caller lists the callee in `dependsOn` (boundary test).

### 2.5 Tenancy (`@alxia/tenancy`)

- **Multi-tenant hosts** (owner, 2026-10-31, decision 10): a shared **core** database (accounts, organisation registry, cross-organisation data) plus **one database per organisation**. This is an operations app's model today. **Single-tenant hosts** (decision 11) use the `single` store: one database. A school-management app moves to the per-organisation model in slice S0 (one database per school; accounts, families/guardians spanning schools and shared reference data stay in core).
- `TenantStore` interface: `databaseOf(tenant)`, `scope(request)`, `eachTenant(fn)`, `provision(tenant)`. Two implementations (owner, 2026-10-31, decision 11): `perOrganization` (core database plus one database per organisation, extracted from an operations app's `src/core/tenancy/*`) and `single` (one database, a fixed tenant, no header; `eachTenant` visits that one tenant).
- **Plugins work in both modes unchanged**: no plugin code, migration or job assumes more than one tenant or names a database. The plugin-kit test host runs each plugin's conformance specs in both modes.
- `perOrganization`: request scope comes from a configurable header (default `x-organization-id`; a school-management app keeps `x-school-id` through this option), with a membership check through a host port (`IsMember`). `single`: no header and no membership check; the scope always carries the fixed tenant, and access is left to `@alxia/access` permissions.
- Plugin code touches only `ModuleMongo` handles from the scope. It never names a database.
- `provision` runs `db:sync` (indexes) and migrations for every registered module, plugins included, idempotently. On the `single` store it runs on the one database (at boot or through `db:migrate`).

### 2.6 Permissions (`@alxia/access`)

- Permission strings are `<area>:read|manage`. Plugins declare their own (`notifications:read`, `notifications:manage`) plus grants on three generic tiers (`admin`, `manager`, `member`). The plugin factory's `roles` option maps each tier to host role names and produces `defaultGrants` keyed by those names, so the kernel only ever merges host role names (§8 Q7).
- Guards: `requirePermission(scope, p)`, `requireSelf(scope, userId)`, from `scope-guards.ts`. The catalogue is built from the registry; boot fails on unknown or duplicate permissions.

### 2.7 Migrations, collections, codes, translations: ownership

| Item | Owner | Rule |
|---|---|---|
| Collections | plugin | names prefixed `<plugin>_` (e.g. `notifications_items`); the registry rejects duplicates; plugins never write host collections |
| Migrations | plugin | ids `<plugin>.NNNN-slug`, run by host `db:migrate` in `dependsOn` order, forward-only |
| Error codes | plugin | `<plugin>.errors.<slug>`, in `codes` |
| Texts (codes, mail, notification titles) | plugin ships `texts` (en, fr); host may override by key | loaded into the host's translations store by the registry, as host module texts are |
| UI strings | `-ui` `locales/*.json`, namespace `<plugin>` | merged at build (§2.10) |

### 2.8 GraphQL schema composition and codegen

- `-contracts` ships `schema/*.graphqls`. The SDL uses only `extend type Query|Mutation|Subscription` plus its own types, and assumes the host provides the `DateTime` and `ID` scalars and the `Node` interface. `-api` imports the same files as `typeDefs`.
- Plugin codegen (`-api` resolvers, `-ui` operations) runs against `plugin-kit/host-stub.graphqls` plus the plugin SDL.
- Host API codegen adds `node_modules/@softistx/*-contracts/schema/*.graphqls` to its schema globs. The committed `schema.graphql` includes the plugin types. The host UI copies the schema as today, so its codegen sees the plugin types.
- A CI check in alxia-plugins validates the SDL merge against the stub (no conflicting type names: plugin types are prefixed, e.g. `Notification*`).

### 2.9 UI composition and manifest

```ts
// @softistx/plugin-kit
export interface UiPlugin {
  name: string;
  menu: ReadonlyArray<{ id: string; labelKey: string; icon: string; to: string;
    permission?: string; placement: "side" | "app-bar" | "settings" }>;
  locales: Record<Locale, Record<string, unknown>>;
  mocks?: { handlers: RequestHandler[]; seed?: (db: MockState) => void }; // optional: the host takes it from "<plugin>-ui/mocks"
}
export function pluginRoute(pkgFile: string /* "@softistx/x-ui/routes/feed" */): string; // path relative to appDirectory
```

```ts
// host app/routes.ts (explicit)
route("organizations/:slug", "routes/organization/layout.tsx", [
  ...notificationsRoutes({ base: "notifications" }),
]),
// host shell: plugins = [notificationsUi]; menu items filtered by viewer permissions
```

- Route modules ship as compiled ESM. Their loaders and actions are BFF code that uses `alxiaOf(context)` and runs operations through the host's `execute()`. The host passes this in through `pluginHostContext`, a React Router context key published by plugin-kit (§8 Q5), so the plugin never imports host code.
- The realtime feed uses `@alxia/react-router/subscription` (SSE) to relay the API's `notificationAdded` subscription.
- Reusable visual parts (e.g. a bell button with a badge) go to `@nxgt/material`, not into the plugin.

### 2.10 i18n and mocks merge

- i18n: the host's i18n setup spreads `notificationsUi.locales[lng]` under the namespace `notifications`. A test fails if a plugin key collides with a host key.
- Mocks: the host's `app/mocks/index.ts` concatenates the plugin's `mocks.handlers` (imported from `@softistx/notifications-ui/mocks`, so the main entry stays free of `msw`) and calls `seed`. Plugin handlers use `@nxgt/msw-graphql` against the plugin's own operations.

### 2.11 Testing strategy

- **Unit**: rules, templates and preference resolution are pure functions, tested in their own package.
- **Test host** (`@softistx/plugin-kit/test-host`): an in-memory Mongo replica set and a fake tenancy, either two orgs (`perOrganization`) or one (`single`). It registers the plugin plus a stub host module (users, an event emitter) and stub ports, and exposes `graphql(op, { org, user })`, `emit()`, `drain()`, `sentMails()` and `clock`. All `-api` integration specs run on it, including a tenant-isolation spec, which runs in `perOrganization` mode only; every other conformance spec runs in both modes.
- **Contract**: port conformance suites run in each host. A host-side smoke spec boots the real host with the plugin.
- **UI**: vitest + Testing Library with plugin mocks. Each host adds one Playwright spec per adopted plugin screen (phone viewport, axe).

## 3. Repository layout: softistx/alxia-plugins

```
.changeset/  .github/workflows/{ci.yml,release.yml}  bunfig.toml  biome.json  tsconfig.base.json
docs/plans/alxia-plugins-v1.md   docs/roadmap.md   docs/plugin-authoring.md
packages/
  plugin-kit/                 @softistx/plugin-kit (ui manifest, pluginRoute, merges, test-host, host-stub.graphqls)
  notifications-contracts/    src/{events,ports,types}.ts  schema/*.graphqls  src/testing/
  notifications-api/          src/{module.ts,collections,services,resolvers,rules,templates,mail,subscribers,jobs,migrations,texts}
  notifications-ui/           src/{routes,components,graphql,model,server,locales,mocks}  src/manifest.ts
```

Each plugin directory set is self-contained, so it can be split into its own repo later.

## 4. Release and registry setup

- Changesets with independent versions. `release.yml` runs on push to `develop` with `environment: npm` (deployment branches: develop) and `permissions: { contents: write, packages: write, pull-requests: write }`. It uses the workflow `GITHUB_TOKEN`; there is no NPM_TOKEN.
- Each package sets `publishConfig.registry: "https://npm.pkg.github.com"` and `repository.url` (this links the package to the repo).
- Publishing: `changeset version` happens in the release PR. On merge, a script runs `bun publish` for each package whose version is not yet on the registry, so `workspace:*` is rewritten (Q6). Tags are `<pkg>@<version>`.
- Consumers commit `bunfig.toml` `[install.scopes] "@softistx" = { url = "https://npm.pkg.github.com", token = "$GITHUB_TOKEN" }` (no `.npmrc`). Their CI uses `GITHUB_TOKEN` with `packages: read`. Each package's settings grant Actions access to the host API, the host UI, the host API and the host UI. Local development exports a `read:packages` PAT as `GITHUB_TOKEN`. Docker builds pass it as a BuildKit secret (R6).
- Kernel `@alxia/*` packages follow alxia's existing public npm release. Their docs and READMEs name no private app.

## 5. Slices

Conventions: Conventional Commits. One integration branch `feat/<slug>` off `develop` per effort and repo, slice PRs into it, one PR into `develop`. Worktrees under `~/workspace/worktrees/<repo>/<slug>`. Opus plans and reviews; Sonnet implements. Each slice gets one GitHub issue plus a roadmap entry.

### Phase K: kernel in softistx/alxia (effort `feat/kernel-phase-1`)

**K1 `@alxia/modules`**
- Scope: `defineModule`, `resolveModules` (dependsOn order, unknown-name and cycle errors), `Register` type hook, `ModuleMongo`/`CollectionsOf`/`ViewOf`, `ModuleJob`, `emits`/`subscribers`/`texts` fields, a boundary-test helper (`assertBoundaries(registry, srcGlob)`), registry readers (`typeDefsOf`, `permissionsOf`, `migrationsOf`, `jobsOf`, `textsOf`).
- Acceptance: parity with an operations app's `src/core/module.ts` tests; type tests (`expectTypeOf`) for a forbidden collection; README plus docs/ with a generic example; published.
- Depends on: none.

**K2 `@alxia/tenancy`**
- Scope: `TenantStore` interface; `perOrganization` store, core database + database-per-org (organization-db, request-scope from a configurable header, organization-context with an `IsMember` port, each-database migrate/sync, provision); `single` store (one database, fixed tenant); isolation spec.
- Acceptance: an operations app's tenancy specs ported and green; header name configurable (covers a school-management app's `x-school-id`); a `single` store (one database, fixed tenant) passes the same `TenantStore` contract specs.
- Depends on: K1.

**K3 `@alxia/access`**
- Scope: `Permission` type `<area>:read|manage`, role catalogue (built-in roles supplied by the host), `defaultGrants` merge, catalogue from the registry, guards (`requirePermission`, scope guards), GraphQL error mapping hook.
- Acceptance: an operations app's `access/*` and `scope-guards` specs ported; boot error on an unknown permission in grants.
- Depends on: K1, K2 (scope type).

**K4 `@alxia/events`**
- Scope: envelope, `emit` in session, `_outbox`/`_inbox` collections and indexes (registered as a kernel module), relay with leader lock, `@nxgt/redis` dispatch, `drain()` for no-Redis runs, TTLs, dead-letter listing, emitted/subscribed type checks at boot.
- Acceptance: specs for at-least-once (duplicate job, then one effect), crash between enqueue and `dispatchedAt` (dedupe by jobId), rollback (no outbox row), two-tenant isolation, ordering per tenant; emit, relay and `drain` run unchanged on the `single` store.
- Depends on: K1, K2.

### Phase O: the host API adoption (effort `feat/alxia-kernel`)

**O1 kernel adoption.** Replace `src/core/module.ts`, `core/tenancy/*`, `core/access/{catalogue,guards,roles}` and `shared/scope-guards.ts` with the `@alxia/*` packages. Remove the `Temporary, until a host app issue` marker. Close #54.
- Acceptance: whole suite green with no behaviour change; boundaries spec on the kernel helper; docs/extending.md updated.
- Depends on: K1–K3.

**O2 events wiring.** Register the events kernel module, the relay in the worker process and the `events.*` queues in `src/queues.ts`. Emit `invoicing.invoice.overdue` (from the existing overdue job) and `inventory.stock.low`. No subscribers yet.
- Acceptance: integration spec shows outbox rows created in transaction and dispatched.
- Depends on: O1, K4.

### Phase P/N: alxia-plugins (effort `feat/notifications-v1`)

**P0 repo bootstrap.** Bun workspace, biome, tsconfig, changesets, ci.yml (typecheck, lint, test, SDL check), release.yml (§4), `@softistx/plugin-kit` (UiPlugin, pluginRoute, `pluginHostContext`, merges, test host, host stub SDL), docs/plugin-authoring.md, roadmap.
- Acceptance: a dummy `0.0.1` of plugin-kit is published to GitHub Packages and installed from a consumer branch with the bunfig scope.
- Depends on: K1, K2 (test host).

**N1 notifications-contracts.** Types: `NotificationType`, `NotificationRule`, `Recipients` port + conformance suite, events emitted by the plugin (`notifications.notification.created`), SDL (`Notification`, `NotificationConnection`, `NotificationPreference`, queries `notifications`, `notificationUnreadCount`, `notificationPreferences`; mutations `markNotificationsRead`, `markAllNotificationsRead`, `setNotificationPreference`, `unsubscribeNotifications(token)`; subscription `notificationAdded`).
- Acceptance: SDL merges with the host stub; conformance suite passes against an in-memory impl; published.
- Depends on: P0.

**N2 notifications-api core.** Module factory; collections `notifications_items` (userId, type, templateKey, params, text (rendered fallback), link, readAt, eventId, unique `{userId, type, eventId}`), `notifications_preferences`; services `notify()` (direct send, exposed in `api`), list/unread/mark read; preferences per user and type with mandatory types; permissions and tier grants with the `roles` option (Q7); items rendered at read time in the viewer's locale, stored text as fallback (Q8); codes; texts en/fr; migrations; resolvers.
- Acceptance: test-host specs for read-time rendering with the stored-text fallback, feed paging, unread count, read marking, own-feed-only guard, preference overrides, tenant isolation (`perOrganization` only), idempotent `notify` with the same eventId.
- Depends on: N1, K3.

**N3 rules engine and mail.** Subscribers built from host `rules` (event, then `to()`, then `Recipients.contactsOf`, then preference filter, then in-app item and/or queued mail via `@nxgt/mail` on the host's `mails` queue). Base templates (layout, generic) as a Maizzle build read by `@nxgt/mail/renderer`, plus host templates as typed functions returning `Rendered` (Q2). Signed one-click unsubscribe tokens (`List-Unsubscribe`, `List-Unsubscribe-Post`). Delivery log `notifications_deliveries`.
- Acceptance: event-to-mail spec on the test host (`sentMails()`), duplicate event yields one mail, opted-out type yields no mail, unsubscribe token round trip, locale picked from the contact.
- Depends on: N2, K4.

**N4 realtime.** `notificationAdded` and unread-count subscription via `@alxia/graphql`, with cross-instance fan-out through `@nxgt/redis` pub/sub, filtered to the viewer and tenant.
- Acceptance: spec shows that a subscriber in another org or for another user receives nothing; reconnect resumes from the unread count.
- Depends on: N2.

**N5 notifications-ui.** Routes (`feed`, `preferences`, `unsubscribe` public page), bell with unread badge and a live count via SSE, feed list (server-mode paging), preferences screen (switches per type and channel), BFF loaders/actions, locales en/fr, msw handlers plus seed, `notificationsUi` manifest, `notificationsRoutes({ base })`. Bell/badge primitives go to `@nxgt/material` if missing (a separate issue there).
- Acceptance: vitest specs on mocks; WCAG 2.2 AA and phone checked in a host Playwright spec (done in S4); route helper resolves inside a real React Router build.
- Depends on: N1 (operations), P0.

### Phase S: a school-management app (effort `feat/alxia-kernel` then `feat/notifications-plugin`)

**S0 the host API: one database per school.** Proposed to that app's session, which plans it and validates it with the owner. Move school-owned collections from the shared database (`schoolId` field, `src/tenancy/scoped.ts`) to one database per school; accounts, families/guardians spanning schools and shared reference data stay in the core database. Idempotent, resumable data migration with a dry run and a fixture copy; `x-school-id` kept as the request header.
- Acceptance: suite green; migration tested on a fixture copy (counts and checksums per school); rollback procedure documented.
- Depends on: none (can start in parallel with phase K).

**S1 the host API kernel migration.** Move `src/modules/index.ts` to `@alxia/modules`, `src/tenancy` to `@alxia/tenancy` (header option `x-school-id`), and guards to `@alxia/access`.
- Acceptance: suite green, no behaviour change, `x-school-id` still accepted.
- Depends on: S0, K1–K3.

**S2 events wiring.** Outbox and relay. Emit the events that today trigger notifications (decisions, news published, and so on).
- Depends on: S1, K4.

**S3 notifications adoption (API).** Register `notificationsModule` with a `Recipients` implementation (guardians and staff), rules, types and templates migrated from `src/modules/notifications/{mail,rules}`. Data migration from `guardian-notifications` to `notifications_items` and from preferences to `notifications_preferences`; existing unsubscribe tokens keep working (compat verifier). Delete the replaced code (target: about 2k lines removed). Digests stay: `notification-digests` and the digest services become a host module that `dependsOn: ["notifications"]` and reads through `api`.
- Acceptance: parity specs for each existing notification and mail; conformance suite green; migration idempotent and tested on a fixture copy.
- Depends on: S2, N3, N4.

**S4 notifications adoption (UI).** the host UI composes the routes, menu, locales and mocks. Old screens are removed. A Playwright spec covers phone, axe and the unsubscribe page.
- Depends on: S3, N5.

### Phase X: an operations app adoption (effort `feat/notifications-plugin`)

**X1 the host API.** Register the plugin with a `Recipients` implementation over members. Rules: `invoicing.invoice.overdue` notifies invoicing managers; `inventory.stock.low` notifies inventory managers.
- Depends on: O2, N3, N4.

**X2 the host UI.** Compose routes, bell in the app bar, preferences under account settings, mocks, Playwright spec.
- Depends on: X1, N5.

Critical path: K1 → K2 → K3/K4 → O1 → P0 → N1 → N2 → N3 → S1 → S2 → S3 → S4, with S0 running in parallel from the start. O2/X* and N4/N5 run in parallel where their dependencies allow.

## 6. Coordination

- The alxia-plugins session owns this plan, the issues (labels `slice`, `repo:<name>`, `phase:<K|O|P|N|S|X>`), `docs/roadmap.md` and cross-repo tracking.
- Kernel slices run through agents in an alxia worktree. Adoption slices (O*, S*, X*) go as requests to the sessions of the operations app and the school-management app, each with its issue link and acceptance criteria.
- Upstream bugs found in `@nxgt/*` or `@alxia/*` go through report-to-upstream, with `Temporary, until <pkg>#<n>` markers.

## 7. Risks

- **R1** a school-management app data migration to one database per school (S0): shared vs school-owned boundary, guardians with children in several schools, downtime. Mitigation: dry run, fixture copy, resumable migration, owner validation through the school-management app session.
- **R2** Transactions need a replica set. Any host or test running standalone Mongo breaks the outbox. Check every environment, including CI and dev compose.
- **R3** Kernel extraction can drift between an operations app's evolving core and `@alxia/*`. Freeze an operations app's core changes during O1 and port its specs first.
- **R4** React Router route modules from node_modules: Vite `ssr.noExternal`, HMR and the route file path relative to the app directory. Prototype in P0 before N5.
- **R5** Type-level `Register` hook complexity (slow typecheck, unreadable errors). Keep a runtime fallback type and budget typecheck time.
- **R6** GitHub Packages auth in Docker builds, Dependabot and Renovate needs a token in each place. Document per app.
- **R7** a school-management app notification data migration (guardian notifications, unsubscribe tokens). Old mail links must keep working after cutover.
- **R8** SDL name collisions between host and plugin types. Mitigated by the plugin-type prefix rule and the CI check.

## 8. Technical questions, settled by the coordinating session (2026-10-31)

- **Q2 Mail templates**: on `@nxgt/mail`. The plugin's base templates (layout, generic) are a Maizzle build shipped in `-api` and read by `@nxgt/mail/renderer` (`createMailRenderer`). A host template is a typed function `(params, { locale }) => Rendered`, so a school-management app's `*.mail.ts` move over as functions. Locale through `pickLocale`, unsubscribe headers through `listUnsubscribe`.
- **Q3 Relay trigger**: polling, about 1 s, backing off to 5 s when the outbox is empty. Change streams only if measurements call for them.
- **Q4 Public `@alxia/plugins`**: deferred until a second plugin exists (roadmap: Later).
- **Q5 BFF context contract**: plugin-kit exports a React Router context key (`pluginHostContext`, from `createContext`). The host server sets it once (`execute()`, the session, the viewer's permissions) in its middleware or `getLoadContext`; plugin loaders read `context.get(pluginHostContext)`. No factory argument, so route modules stay plain files.
- **Q6 Publishing**: alxia's `scripts/publish.ts` pattern (`bun publish` per package whose version is not on the registry, in dependency order; `changeset version` only for versioning). Auth through `bunfig.toml` with `$GITHUB_TOKEN`. Proven by P0's dummy publish.
- **Q7 Role mapping**: a plugin's `defaultGrants` name three generic tiers, `admin`, `manager`, `member`. The factory takes `roles: { admin: [...], manager: [...], member: [...] }`, mapping each tier to host role names (an operations app: owner/admin, managers, members; a school-management app: direction, staff, guardians). Own-feed access never depends on a grant: it is `requireSelf`.
- **Q8 Notification text**: store `templateKey` + params, render at read time in the viewer's locale, with the rendered text stored as a fallback when a template disappears.

(Q1, the school-management app tenancy strategy, was settled by the owner: decision 10.)

## 9. Definition of done (effort)

All slices merged through their integration branches into `develop`. Packages published (alxia on npm, plugins on GitHub Packages). A school-management app and an operations app run notifications from the plugin. A school-management app's old notifications code removed (digests excepted). Docs current: alxia READMEs, plugin-authoring.md, each host's extending docs.

## 10. Owner decisions

| # | Decision |
|---|---|
| 1 | A plugin is npm packages mounted in each app's process, as a full vertical slice: API (typeDefs, service, migrations, permissions, codes, translations, jobs) and UI (routes, @nxgt/material screens, BFF, i18n, msw mocks). |
| 2 | Data lives in the host app's Mongo under its org tenant. |
| 3 | Kernel extracted into public softistx/alxia as `@alxia/*`. Phase 1: modules, tenancy, access, events. Phase 2 (invoicing): numbering, org settings, defineDocument. the host API adopts first, then the host API, a clinic app later. |
| 4 | Host entities are reached through ports the host implements; the plugin owns none of that data. |
| 5 | Events go through a bus plus outbox. Direct `public.ts` calls only for declared hard dependencies. |
| 6 | UI is composed explicitly in the host's `app/routes.ts`. The shell reads the plugin manifest (menu, permissions). i18n and mocks are merged at build. |
| 7 | softistx/alxia-plugins: private Bun monorepo, changesets, independent versions, splittable. Packages `@softistx/<plugin>-api/-ui/-contracts` on GitHub Packages via GITHUB_TOKEN (`packages: write`, environment `npm`, branch develop). Consumers use a bunfig scope with `$GITHUB_TOKEN` (no `.npmrc`). |
| 8 | Pilot: notifications v1 (feed, unread, realtime via subscription, queued mail, preferences per user and type; push and digests in v2). Host declares rules; plugin provides engine, templates and `notify()`. A school-management app adopts first, then an operations app. |
| 9 | The alxia-plugins session coordinates: plan, issues, roadmap, kernel work via agents, adoption PRs requested from app sessions. |
| 10 | One tenancy model for every host: a shared core database plus one database per organisation (an operations app's model). A school-management app is proposed to move to one database per school (S0), with cross-school data (accounts, families/guardians, reference data) kept in core. `@alxia/tenancy` ships this strategy for multi-tenant hosts; the request header name is configurable. Single-tenant hosts: decision 11. |
| 11 | Plugins also run in a single-tenant host (2026-10-31): `@alxia/tenancy` ships a `single` store (one database, fixed tenant) beside `perOrganization`, and plugin specs run in both modes (the tenant-isolation spec in `perOrganization` only). |
