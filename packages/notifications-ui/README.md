# @softistx/notifications-ui

> **Deprecated.** This package is abandoned (2026-10-31) and will receive no further release. Do not adopt it.

The UI half of the notifications plugin for a React Router host: the feed, a
bell with a live unread count, the notification preferences and the public
one-click unsubscribe page, all on `@nxgt/material`. It talks to
[`@softistx/notifications-api`](../notifications-api/README.md) through the
host's own GraphQL client and never imports it. See [docs/](docs/README.md) for
the guide, the roadmap and troubleshooting.

Private, published to GitHub Packages (see
[`@softistx/notifications-contracts`](../notifications-contracts/README.md) for
the registry setup).

```sh
bun add @softistx/notifications-ui @softistx/plugin-kit \
  @nxgt/material graphql-sse react react-dom react-router typescript
bun add -d @react-router/dev   # for notificationsRoutes in routes.ts
bun add -d msw @nxgt/msw-graphql graphql @softistx/notifications-contracts   # only to use the mocks
```

Peers: `@softistx/plugin-kit` (`^0.1.0`, one copy shared with the host, because
`pluginHostContext` is matched by identity), `@nxgt/material` (`^3.88.0`), `graphql-sse` (`^2.5.0`), `react` and
`react-dom` (`^19.0.0`), `react-router` (`^8.0.0`), `typescript`
(`^6.0.3 || ^7.0.0`). Optional: `@react-router/dev` (`^8.0.0`, only
`routes-config`), `msw` (`^2.12.10 || ^3.0.0`), `@nxgt/msw-graphql`
(`^0.7.0`), `graphql` (`^16.0.0 || ^17.0.0`) and
`@softistx/notifications-contracts` (`^0.1.0`), all four only for `./mocks`.

## Exports

| Subpath | Export | What it is |
| --- | --- | --- |
| `.` | `notificationsUi` | The `UiPlugin` manifest: menu (`feed` in the side menu, `preferences` in settings, both for `notifications:read`) and en/fr locales. No mocks: see `./mocks`. |
| `.` | `notificationSubscriptions` | `{ NotificationUnreadCountChanged, NotificationAdded }` documents, to spread into the host's subscription proxy `allow`. |
| `.` | `NotificationAddedDocument`, `UnreadCountChangedDocument` | The two subscription documents on their own, for a host that builds its `allow` list by hand. |
| `.` | `NAMESPACE` | `'notifications'`: the i18n namespace of the plugin's texts (`UiPlugin.name`). |
| `./mocks` | `mocks` | `{ handlers, seed }` for the manifest: `{ ...notificationsUi, mocks }`. Needs the optional peers above. |
| `./mocks` | `createHandlers({ endpoint?, state? })`, `MockHandlersOptions` | The msw handlers on a chosen endpoint and mock state. |
| `./mocks` | `resetStore(db?)`, `storeOf(db?)`, `seedNotifications`, `seedPreferences` | The seed, and the plugin's data in the shared `db` (`db.notifications`). |
| `./mocks` | `VALID_UNSUBSCRIBE_TOKEN` | The token the mocks accept. |
| `.` | `FeedData`, `NotificationNode`, `NotificationPage`, `NotificationPreference` | Types. |
| `./bell` | `NotificationsBell`, `NotificationsBellProps` | The bell for the shell and its props type (props below). |
| `./bell` | `createSseSubscribe`, `Subscribe`, `Subscription`, `Sink` | The SSE transport the bell uses, and its type. |
| `./routes-config` | `notificationsRoutes({ base })`, `NotificationsRoutesOptions` | `route()` entries for `<base>/feed`, `<base>/preferences`, `<base>/bell`. |
| `./routes-config` | `notificationsPublicRoutes({ base })` | The `<base>/unsubscribe` entry, for a layout without a session. |
| `./routes/*` | `feed`, `preferences`, `unsubscribe`, `bell` | The compiled route modules (loader, action, component), resolved by `pluginRoute`. |

## Mount it

```ts
// app/routes.ts
import { route } from '@react-router/dev/routes';
import {
	notificationsPublicRoutes,
	notificationsRoutes,
} from '@softistx/notifications-ui/routes-config';

export default [
	...notificationsPublicRoutes({ base: 'notifications' }), // /notifications/unsubscribe?token=...
	route('organizations/:slug', 'routes/organization/layout.tsx', [
		...notificationsRoutes({ base: 'notifications' }), // feed, preferences, bell
	]),
];
```

Both functions resolve the compiled route modules with `pluginRoute`, so the
package must be installed and built; they throw at build time otherwise.

The loaders and actions are BFF code: they read the host from the router
context (`context.get(pluginHostContext)` from `@softistx/plugin-kit`, set once
by the host's middleware) and run the plugin's operations through
`host.execute()`. The unsubscribe page works with `host.session === null`.

## The bell

```tsx
import { NotificationsBell } from '@softistx/notifications-ui/bell';

<NotificationsBell
	bellPath="/organizations/acme/notifications/bell"
	feedPath="/organizations/acme/notifications/feed"
	eventsUrl="/events" // the host's subscription route, the default
/>
```

| Prop | Type | Default | Effect |
| --- | --- | --- | --- |
| `bellPath` | `string` | required | The `bell` route: loaded for the latest ten and the count, posted to for mark read. |
| `feedPath` | `string` | required | The "View all notifications" link. |
| `eventsUrl` | `string` | `/events` | The host's `createSubscriptionProxy` route. |
| `subscribe` | `Subscribe` | SSE client on `eventsUrl` | Replaces the transport (a test, another protocol). |

The badge follows `notificationUnreadCountChanged` (its first event is the
current count, so a reconnect resumes), and a `notificationAdded` event puts
the new notification first in the list. The bell lives in the shell of every
page, so its `bell` route never throws: when the API is down it shows the bell
with a retry line, not an error page. Expose the two subscriptions in the host:

```ts
import { notificationSubscriptions } from '@softistx/notifications-ui';

createSubscriptionProxy({ endpoint, getToken, allow: { ...notificationSubscriptions } });
```

## Texts

Merge the locales under the `notifications` namespace and give the result to
the `I18nProvider`:

```ts
import { mergeLocales } from '@softistx/plugin-kit';
import { notificationsUi } from '@softistx/notifications-ui';

const messages = mergeLocales('fr', hostMessages, [notificationsUi]);
```

The namespace is `NAMESPACE` (`'notifications'`): keys read `notifications.feed.title`. Without a provider the screens show their English text.
