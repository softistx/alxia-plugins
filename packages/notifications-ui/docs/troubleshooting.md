# Troubleshooting

## `pluginRoute("..."): <path> does not exist; was @softistx/notifications-ui built?`

`notificationsRoutes` resolves the compiled route modules. In this repository
run `bun run build` first; in a host, reinstall the package. The same helper
also throws `... has no export "./routes/x"` (an outdated package) and
`... is not installed above <appDirectory>` (install it, or pass `appDirectory`).

## `TypeError: context.get is not a function` (or a missing host) in a loader

The host did not set `pluginHostContext`, or the host and the plugin resolve two
copies of `@softistx/plugin-kit` (the key is matched by identity: keep it a peer
and install one copy). Set it on every request (see the
[guide](guide.md#what-the-host-provides)). In a `createRoutesStub` test, pass a
`RouterContextProvider`, not a function.

## The bell stays at 0 and never updates

The subscription route refuses the operation. Spread `notificationSubscriptions`
into the proxy's `allow`, and check `eventsUrl`. A stream that is cut after
about 10 seconds needs a larger `idleTimeout` on the server (see
`@alxia/react-router` "Subscriptions for a BFF").

## The feed shows "The notifications could not be read."

The loader got a GraphQL error from `host.execute()`; the status of
`extensions.http.status` is the response status (502 without one). A 401 means
the viewer has no session.

## The unsubscribe button is disabled

The link has no `token` query parameter. Open the link from the email again.

## 401 `Sign in first.`

A signed-in route (`feed`, `preferences`, `bell`) ran with `host.session === null`.
Mount `notificationsRoutes` inside the host's authenticated layout; only
`notificationsPublicRoutes` may be reached without a session.

## The unsubscribe page says the link has expired or is not valid

The token is rejected by the API (expired, altered, or signed with another
secret): the page shows an error notice and nothing is unsubscribed. Use the
link of a more recent email, or change the choices in the notification
settings.

## `Cannot use GraphQLSchema ... from another module or realm` with the mocks

Two copies of `graphql` are loaded: a bundler resolved its ESM build for the
mocks and left `@nxgt/msw-graphql` to load the CommonJS one. Make the tool
process `@nxgt/msw-graphql` too (Vitest: `server.deps.inline:
['@nxgt/msw-graphql']`), or dedupe `graphql` in the host's Vite config.

## `pluginRoute` is not exported, or `notificationsUi.mocks` is undefined

Both moved so the main entries stay free of `node:fs` and `msw`: import
`pluginRoute` from `@softistx/plugin-kit/routes`, and the mocks from
`@softistx/notifications-ui/mocks` (`{ ...notificationsUi, mocks }`).
