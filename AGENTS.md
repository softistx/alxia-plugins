# alxia-plugins

Business plugins for alxia applications, as four private npm packages
(`@softistx/plugin-kit`, `notifications-contracts`, `-api`, `-ui`) in a Bun
workspace. The plan is `docs/plans/alxia-plugins-v1.md`, the how-to is
`docs/plugin-authoring.md`. The owner's global rules (worktrees, Conventional
Commits, merges, token economy) are in `~/.claude/CLAUDE.md`; this file adds
only what is specific here. A review checks every item below.

## Verify

The green bar is CI's: `bunx biome ci`, `bun run build`, `bun run typecheck`,
`bun run check:sdl` (merges every SDL with `host-stub.graphqls`) and
`bun run test`. While working run a package's own `test` (`bun test ./src/`,
vitest for `-ui`), not the whole suite.

## Dependencies (plan §2.1)

- `-contracts` depends on nothing at runtime but types and SDL text.
- `-ui` never imports `-api`; a host imports a plugin only through its public entry.
- A `-ui` package declares `@softistx/plugin-kit` as a **peer** (`^0.1.0`, dev
  `workspace:*`), never a dependency: `pluginHostContext` is matched by identity.
- A `-api` package declares its `-contracts` as a **peer** (`^0.1.0`, dev
  `workspace:*`): the host owns the single copy its codegen reads.
- A `-ui` main entry imports no `msw` and no `node:*`: mocks live on `./mocks`,
  `pluginRoute` on plugin-kit's `./routes`. `UiPlugin.mocks` stays optional.
- In-house packages only (`@nxgt/*`, `@alxia/*`); a reusable part goes to its
  own package, filed as an issue there.

## Ownership (plan §2.7, §2.8)

- Collections `<plugin>_*`; migration ids `<plugin>.NNNN-slug` (`@nxgt/mongo` refuses `/`), forward-only;
  error codes `<plugin>.errors.<slug>`; UI strings under the namespace `<plugin>`.
- The SDL uses only `extend type Query|Mutation|Subscription` and its own types,
  every one prefixed with the plugin's name (`Notification*`, inputs too).
- Plugin code touches only `ModuleMongo` handles from the scope, never names a
  database, and assumes no more than one tenant.
- Mock handlers use `@nxgt/msw-graphql` and keep their data in the shared `db`
  under the plugin's name, not in a module variable.

## Rules for every package

- A route module is a plain file reading `context.get(pluginHostContext)`.
- No `any` in public types, except the `AnyStore` / `AnyScope` aliases of the plugin-kit test host; a file or function with two jobs is split.
- Every UI GraphQL document has a spec that validates it against the stub and
  the contracts SDL.
- One changeset per package, describing its shipped surface; the README names
  every export and every peer.
