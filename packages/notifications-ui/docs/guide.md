# Guide

## What the host provides

| Needs | For | How |
| --- | --- | --- |
| `pluginHostContext` set on every request | every loader and action | `@softistx/plugin-kit`: `context.set(pluginHostContext, { execute, session, permissions })` in middleware or `getLoadContext`. |
| A subscription route | the live bell | `createSubscriptionProxy` from `@alxia/react-router/subscription`, with `allow: { ...notificationSubscriptions }`. Raise `idleTimeout` above the 15 s heartbeat. |
| `@nxgt/material` styles and an `I18nProvider` | the look and the texts | `@import "@nxgt/material/styles.css"` and `@source` the package; `mergeLocales`. |
| A shell that reads `handle.title` | the pages' `h1` | The feed and preferences export `handle.title`, so the shell draws the one `h1`. |

The unsubscribe page has its own `AuthCard` (its own `main` and `h1`): mount
it with `notificationsPublicRoutes`, outside the signed-in layout.

## Screens

### Feed (`<base>/feed`)

`@nxgt/material`'s `Notifications` as a panel. The loader reads the first 20
notifications and the unread count; "Load more" fetches the next page with the
server's cursor (`?after=<endCursor>`) and appends it. Mark read, mark all read
update the screen at once and post to the route's action
(`intent=read` with `id`s, or `intent=read-all`); the list is not reloaded
after a write, so a loaded second page stays. When a write is refused the
screen reads the feed again and shows an alert.

### Preferences (`<base>/preferences`)

One group per notification type with two switches, "In the app" and "By
email". Each change is saved on its own (`type`, `inApp`, `email` posted to the
route's action); a refused change goes back and says so. A mandatory type shows
its switches on and disabled with a note.

### Unsubscribe (`<base>/unsubscribe?token=...`)

Public. The page asks for a click and posts the token: opening the link never
unsubscribes (a mail scanner may open it). A missing, expired or invalid token
shows an error notice.

## The bell and the live count

`NotificationsBell` loads `bellPath` once, then keeps two subscriptions
(`NotificationUnreadCountChanged`, `NotificationAdded`) over server-sent events
through the host's proxy, with one distinct connection each. It stops them when
it unmounts. Reading from the bell posts to `bellPath` without revalidating the
page's other loaders.

## Mocks

The mocks are on the `./mocks` subpath, so the main entry never imports `msw`.
Install `msw`, `@nxgt/msw-graphql`, `graphql` and
`@softistx/notifications-contracts`, then add them to the manifest:

```ts
import { notificationsUi } from '@softistx/notifications-ui';
import { mocks } from '@softistx/notifications-ui/mocks';

const plugin = { ...notificationsUi, mocks }; // for mergeMockHandlers / seedMocks
```

`mocks.handlers` answer every operation on any `/graphql` endpoint (or the
`endpoint` of `createHandlers({ endpoint, state })`) through
`@nxgt/msw-graphql`: each operation is validated against the plugin's SDL and
run by resolvers over a seed of 45 notifications (30 unread) and three types
(one mandatory). The data lives in the shared mock state under
`notifications`; read it with `storeOf(db)`. Subscriptions are not mocked: with
mocks on, the bell shows the loaded count and stays still. Reset the data
between specs with `resetStore()`. `VALID_UNSUBSCRIBE_TOKEN` is the token the
mock accepts.
