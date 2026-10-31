# Writing a plugin

How a plugin is built, composed into a host and tested. The architecture is in
[the plan](plans/alxia-plugins-v1.md); this page is what an author needs at the
keyboard. Each plugin is up to three packages (`-contracts`, `-api`, `-ui`) and
all of them depend on `@softistx/plugin-kit`.

## Setup

- **Registry.** Packages are on GitHub Packages. A consumer commits `bunfig.toml`
  (no `.npmrc`):

  ```toml
  [install.scopes]
  "@softistx" = { url = "https://npm.pkg.github.com", token = "$GITHUB_TOKEN" }
  ```

  Locally, export a `read:packages` PAT as `GITHUB_TOKEN`. In CI, use the
  workflow token with `permissions: packages: read`; each package's settings
  must grant the consuming repository access. In a Docker build, pass the token
  as a BuildKit secret (`RUN --mount=type=secret,id=github_token
  GITHUB_TOKEN=$(cat /run/secrets/github_token) bun install`), never an `ARG`.
- **Workspace.** `bun install` at the root, `bun run build` (dependencies first),
  `bun run typecheck`, `bun run test`, `bun run check:sdl`, `bunx biome check`.
- **Releasing.** Add a changeset (`bun run changeset`). On `develop`,
  `release.yml` opens the "Version packages" PR; merging it runs
  `scripts/publish.ts`, which runs `bun publish` for each package whose version
  is not on the registry yet, in dependency order, and tags `<pkg>@<version>`.
  The job runs in the `npm` environment (deployment branches: `develop`) and
  authenticates with the workflow `GITHUB_TOKEN` (`packages: write`); there is
  no `NPM_TOKEN`.
- **A package** sets `publishConfig.registry` to `https://npm.pkg.github.com` and
  `repository.url` (this links it to the repository), lists `dist` in `files`, and
  ships compiled ESM. `private: true` packages (the `examples/`) are never
  published.

## The UI manifest

```ts
import { defineUiPlugin } from '@softistx/plugin-kit';

export const notificationsUi = defineUiPlugin({
	name: 'notifications', // also the i18n namespace
	menu: [{ id: 'feed', labelKey: 'menu.feed', icon: 'bell', to: 'feed', permission: 'notifications:read', placement: 'side' }],
	locales: { en, fr },
});
```

The manifest carries no `mocks`: they live on the package's `./mocks` subpath
so its main entry never imports `msw` (see "i18n and mocks").
The host decides where it is mounted (`notificationsRoutes({ base })` returns
`route()` entries built with `pluginRoute` from `@softistx/plugin-kit/routes`), shows `menuFor(plugins, 'side',
permissions)` and merges locales and mocks (below). A plugin never imports host
code.

### Route modules from `node_modules`

`pluginRoute('@softistx/notifications-ui/routes/feed')`, imported from
`@softistx/plugin-kit/routes` (a subpath because it reads `node:fs`, so the main
entry stays safe in the browser), resolves the specifier
through the package's `exports` (so it needs `"./routes/*": { "import":
"./dist/routes/*.js" }`) and returns the file's path relative to the app
directory, for example `../node_modules/@softistx/notifications-ui/dist/routes/feed.js`.
It reads the real path of the file (see the findings below) and throws at
build time when the package is not installed, the export is missing or the
file is not built.

A route module is a plain file. Its loader and action read the host:

```ts
export async function loader({ context }: LoaderFunctionArgs) {
	const host = context.get(pluginHostContext); // set once by the host
	const { data } = await host.execute<Feed>(feedQuery, { first: 20 });
	return data;
}
```

The host sets the key in its middleware (`pluginHostContext` is a
`createContext` key; no factory argument, so route modules stay plain files).
`PluginHost` carries `execute(operation, variables)` (a GraphQL operation run
as the viewer through the host's own client), `session` (`null` on a public
page) and `permissions` (the viewer's, in the current organisation).

### R4: findings

Prototype: `examples/r4-host` (React Router 8 framework mode, Vite 8) mounts
`examples/r4-plugin-ui`'s compiled `dist/routes/feed.js` through `pluginRoute`.
`bun run verify` in `examples/r4-host` builds, serves the build with
`react-router-serve`, starts `react-router dev` and fetches `/plugin/feed` in
each. Not part of CI (it starts servers); run it after a change to
`pluginRoute`, to `pluginHostContext` or to a React Router upgrade.

- **The route file path** is relative to the app directory and points into
  `node_modules`: `route('plugin/feed', '../node_modules/<pkg>/dist/routes/feed.js')`.
  React Router accepts it, and a build and the dev server both serve it.
- **Symlinks need the real path.** With a workspace link or `bun link`, the
  path through `node_modules` and the file Vite emits differ, and the build
  fails with `Chunk not found: .../feed.js?__react-router-build-client-route`.
  `pluginRoute` returns the path of `realpath(file)`; for a registry install
  (no symlink) the two are the same, which the prototype also covered by
  replacing the link with a copied package.
- **No `ssr.noExternal` was needed.** Route modules are entry points of the
  route graph, so Vite transforms and bundles them in the SSR build even though
  they sit in `node_modules`. `@softistx/plugin-kit` is imported by the host and
  by the plugin and resolves to one module, so `pluginHostContext` is one key
  (the loader saw the session the host's middleware set). Add
  `ssr: { noExternal: ['@softistx/<plugin>-ui'] }` only when a plugin ships
  non-route modules that import CSS or raw assets, which Node cannot load
  natively. `react-router` and `react` are peers of the plugin and must resolve
  to the host's single copy.
- **Ship production JSX.** `Bun.build` emits `jsxDEV` calls unless told
  otherwise; the root `build.ts` sets `jsx: { development: false }`, and a
  plugin's compiled route must not import `react/jsx-dev-runtime`.
- **HMR** of a file inside `node_modules` is not exercised: edit the plugin's
  source, rebuild its `dist`, and the dev server reloads it. Treat plugin UI as
  a dependency, not as live source of the host.

## i18n and mocks

```ts
const messages = mergeLocales(lng, hostMessages, [notificationsUi]);
// { ...hostMessages, notifications: notificationsUi.locales[lng] }
```

`mergeLocales` throws a `LocaleCollisionError` naming the keys when the host
already has the namespace. Call it in a test of the host's i18n setup and a
collision fails the suite.

Mocks: `UiPlugin.mocks` is optional, and a `-ui` package exports its mocks from
a `./mocks` subpath (`import { mocks } from '@softistx/notifications-ui/mocks'`),
never from `.`: `msw`, `@nxgt/msw-graphql` and `graphql` are optional peers
only that subpath uses. The host adds them where it mocks the API
(`const withMocks = { ...notificationsUi, mocks }`), then
`mergeMockHandlers([withMocks])` concatenates the handlers and
`seedMocks([withMocks], db)` runs each `seed` against the shared mock state.

Plugin handlers are built on `@nxgt/msw-graphql`: `createExecutor` over a schema
made of `host-stub.graphqls` plus the plugin's SDL, with resolvers over the
plugin's data, so a mocked answer is validated like the real API's. The data
lives in the shared `db` under the plugin's name (`db.notifications`), one slice
per mock scope, never in a module-level variable.

## GraphQL SDL

`-contracts` ships `schema/*.graphqls`. The SDL uses `extend type Query |
Mutation | Subscription` and its own types, and assumes only what
`@softistx/plugin-kit/host-stub.graphqls` declares: `DateTime`, the `Node`
interface and `ID`. Plugin codegen runs against the stub plus the plugin SDL.
CI runs `bun run check:sdl`, which merges every `packages/*/schema/*.graphqls`
with the stub, each alone and all together, and fails on a collision (a type
defined twice, a repeated field). Prefix a plugin's type names to avoid one.

## The test host

`createTestHost` from `@softistx/plugin-kit/test-host` boots, in one process:

- an in-memory single-node MongoDB replica set (`mongodb-memory-server-core`;
  transactions need a replica set). No Docker.
- a fake tenancy over `@alxia/tenancy`: `mode: 'perOrganization'` (a core
  database plus one database per organisation, two by default: `north` and
  `south`) or `mode: 'single'` (one database, one organisation, no header).
- the registry: `@alxia/events`' module, a stub `host` module (it declares the
  event `host.stub.happened`; `hostEmits` replaces the list) and your `modules`.
- an `@alxia/access` catalogue over the three generic tiers `admin` (holds
  everything), `manager` and `member`; default users are one per tier, in every
  organisation (`users` overrides, with `orgs` to restrict a user).
- a GraphQL schema built from the host stub SDL plus your modules' `typeDefs`
  and `resolvers`.

```ts
const host = await createTestHost({ mode: 'perOrganization', modules: [notifications] });

await host.graphql('{ notifications { id } }', { org: 'north', user: 'member' });
await host.emit('north', { type: 'host.stub.happened', aggregate: { type: 'thing', id: '1' }, payload: {} });
await host.drain('north');   // runs subscribers in-process; returns how many events
host.sentMails();            // what the memory mailer (@nxgt/mail) received
host.clock.advance(60_000);  // stamps emit()'s events; reads via ctx.clock
await host.stop();
```

A spec file with several hosts shares one replica set: `const replSet = await
startReplSet()`, pass `replSet`, and stop it in `afterAll`.

**Resolver context.** Resolvers receive a `TestHostContext`: `request`, `viewer`
(`{ id }` or `null`), `access`, `scope()` (the request's tenant scope, resolved
once), `tenancy`, `events`, `mailer` and `clock`. The guards of `@alxia/access`
take it as is: `requirePermission(ctx, 'notifications:read')`. A real host
builds the same names from its request.

**What is real.** Everything above runs the real packages. `drain()` is the
no-Redis path of `@alxia/events`: relay, queues and workers are not started, so
a spec of delivery through `@nxgt/redis` is out of its reach. `sentMails()` and
`mailer` are `@nxgt/mail`'s memory mailer: a plugin's mail code (N3) takes the
`Mailer` port and the host passes `ctx.mailer`. `clock` is a settable clock
the host reads for `emit()`; kernel code that calls `new Date()` itself is not
affected, and the plugin's own services should take their time from it.

**Which specs run where.** All `-api` integration specs run on the test host.
The tenant-isolation spec runs in `perOrganization` only; every other
conformance spec runs in both modes (`describe.each(['perOrganization',
'single'])`, see `packages/plugin-kit/src/test-host/host.spec.ts`).

## Troubleshooting

- **`plugin "<name>" collides with the host's <locale> translations at: <keys>`**
  (`LocaleCollisionError`): the host already has a message tree under the
  plugin's namespace. Rename the host's key, or the plugin's `name`.
- **`a single-tenant test host has exactly one organisation`**: `mode: 'single'`
  with `orgs` of any other length. Pass one slug or none.
- **`@softistx/plugin-kit: schema/host-stub.graphqls not found`**: the package
  was installed without its `schema` folder (a hand-made `files` list or a
  partial copy). Reinstall it.
- **`unknown organisation "<slug>"; this host has: ...`**: `graphql`, `emit` or
  `drain` named an organisation the host did not create. Use a slug from
  `host.orgs`.
- **`pluginRoute(...)`: "is not installed above", "has no export", "does not
  exist; was it built?"**: the package is missing, lacks the `./routes/*`
  export, or its `dist` is not built.
- **`Chunk not found: ...?__react-router-build-client-route`**: a symlinked
  package whose route path is not the real path; use `pluginRoute` (see R4).

## Rules

- In-house packages only: `@nxgt/*` and `@alxia/*`; no third-party Redis, S3 or
  mail client.
- **A `-ui` package declares `@softistx/plugin-kit` as a peer** (`^0.1.0`, with a
  `workspace:*` dev dependency), never a dependency: `pluginHostContext` is a
  `createContext` key, matched by identity, so the host and the plugin must
  resolve one copy.
- **A `-api` package declares its `-contracts` package as a peer** (`^0.1.0`, with
  a `workspace:*` dev dependency): the host owns the single copy its schema
  codegen reads. A `-ui` package uses its `-contracts` as a dev dependency (and
  an optional peer for its mocks).
- **A `-ui` main entry imports no `msw` and no `node:*`**: mocks go on `./mocks`,
  `pluginRoute` on plugin-kit's `./routes`.
- A reusable component goes to `@nxgt/material`, a reusable helper to its
  `@alxia/*` or `@nxgt/*` package, filed as an issue there.
- Plugin code touches only `ModuleMongo` handles from the scope and never names
  a database; no code, migration or job assumes more than one tenant.
