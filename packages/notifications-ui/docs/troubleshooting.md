# Troubleshooting

## `pluginRoute("@softistx/notifications-ui/routes/feed"): ... does not exist; was @softistx/notifications-ui built?`

`notificationsRoutes` resolves the compiled route modules. In this repository
run `bun run build` first; in a host, reinstall the package.

## `TypeError: context.get is not a function` (or a missing host) in a loader

The host did not set `pluginHostContext`. Set it on every request (see the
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
