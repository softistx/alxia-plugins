---
'@softistx/notifications-ui': minor
---

First release: the `feed`, `preferences` and public `unsubscribe` routes (`notificationsRoutes` and `notificationsPublicRoutes` for the host's `routes.ts`), a `bell` resource route and `NotificationsBell` with a live unread count over the host's subscription proxy, paging by the server's cursor, switches per type and channel, the `notificationsUi` manifest with en/fr locales, the `notificationSubscriptions` documents to allow, and msw mocks on the `./mocks` subpath (built on `@nxgt/msw-graphql`, data in the shared mock state under `notifications`), so the main entry imports no `msw`.

`@softistx/plugin-kit` is a peer (`^0.1.0`): `pluginHostContext` is matched by identity, so the host and the plugin must share one copy.
