# @softistx/plugin-kit

> **Deprecated.** This package is abandoned (2026-10-31) and will receive no further release. Do not adopt it.

What a host application and its alxia plugins share. A plugin's UI package
exports a `UiPlugin`; the host composes it explicitly, at build time. A plugin's
API package is an `@alxia/modules` module; the `test-host` subpath boots it
in-process for specs.

Private, published to GitHub Packages. Install with the scope in `bunfig.toml`:

```toml
[install.scopes]
"@softistx" = { url = "https://npm.pkg.github.com", token = "$GITHUB_TOKEN" }
```

```sh
export GITHUB_TOKEN=<a PAT with read:packages>   # CI: the workflow token, packages: read
bun add @softistx/plugin-kit
```

Every peer is optional except `typescript` (`^6.0.3 || ^7.0.0`, for the
declarations). The main entry uses `react-router` (`^8.0.0`) and, as types,
`msw` and `@nxgt/msw-graphql`. `@softistx/plugin-kit/test-host` uses `@alxia/*`,
`@nxgt/mongo`, `@nxgt/mail`, `@nxgt/redis`, `mongodb`,
`mongodb-memory-server-core`, `graphql`, `@graphql-tools/schema` and `zod`.
Install what the subpath you import needs.

## In 30 seconds

```ts
// app/routes.ts: a plugin's route module, shipped as compiled ESM
import { route } from '@react-router/dev/routes';
import { pluginRoute } from '@softistx/plugin-kit/routes';

route('feed', pluginRoute('@softistx/notifications-ui/routes/feed'));
```

```ts
// app/root.tsx: the host sets the BFF context once; plugin loaders only read it
import { pluginHostContext } from '@softistx/plugin-kit';

export const middleware = [
	async ({ context, request }, next) => {
		context.set(pluginHostContext, {
			execute: (operation, variables) => runAsViewer(request, operation, variables),
			session: await sessionOf(request),
			permissions: await permissionsOf(request),
		});
		return next();
	},
];
```

```ts
// the host's i18n and mocks setup
import { mergeLocales, mergeMockHandlers, seedMocks } from '@softistx/plugin-kit';
import { notificationsUi } from '@softistx/notifications-ui';
import { mocks } from '@softistx/notifications-ui/mocks';

const messages = mergeLocales('en', hostMessages, [notificationsUi]); // throws on a key collision

const withMocks = { ...notificationsUi, mocks }; // the mocks are not on the main entry
const handlers = [...hostHandlers, ...mergeMockHandlers([withMocks])];
seedMocks([withMocks], mockState);
```

## API

| Export | What it does |
| --- | --- |
| `UiPlugin`, `defineUiPlugin(plugin)` | the manifest: `name`, `menu`, `locales`, and `mocks` when the plugin has them (optional: a UI package keeps them off its main entry, on a `./mocks` subpath) |
| `menuFor(plugins, placement, permissions)` | the menu items a viewer may see |
| `@softistx/plugin-kit/routes`: `pluginRoute(pkgFile, { appDirectory? })` | the route module's path relative to the app directory, resolved through the package's `exports`. A subpath because it reads `node:fs`: the main entry stays safe to import in the browser |
| `pluginHostContext`, `PluginHost`, `PluginSession` | the React Router context key carrying `execute()`, the session and the viewer's permissions |
| `mergeLocales(locale, host, plugins)`, `LocaleCollisionError` | spreads each plugin's locale under its namespace; throws on a collision |
| `mergeMockHandlers(plugins)`, `seedMocks(plugins, db)` | concatenates the msw handlers; runs the seeds |
| `@softistx/plugin-kit/host-stub.graphqls` | the SDL a plugin assumes its host provides (`DateTime`, `Node`, base `Query`/`Mutation`/`Subscription`) |
| `@softistx/plugin-kit/test-host` | `createTestHost`, `startReplSet`, `hostStubSdl`, `createClock`, `ROLES` and their types |

## The test host

```ts
import { createTestHost } from '@softistx/plugin-kit/test-host';

const host = await createTestHost({ mode: 'perOrganization', modules: [myPluginModule] });
await host.graphql('{ myItems }', { org: 'north', user: 'manager' });
const live = await host.subscribe('subscription { myChanged }', { org: 'north', user: 'manager' });
// `live` is a stream of results (a refused operation comes back as one result with `errors`); end it with `live.return()`.
await host.emit('north', { type: 'host.stub.happened', aggregate: { type: 'thing', id: '1' }, payload: {} });
await host.drain('north');
host.sentMails();
host.clock.advance(60_000);
await host.stop();
```

See [docs/guide.md](./docs/guide.md) for the full guide.
