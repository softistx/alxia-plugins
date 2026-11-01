# @softistx/notifications-ui

## 0.1.0

### Minor Changes

- [#30](https://github.com/softistx/alxia-plugins/pull/30) [`b8dcfad`](https://github.com/softistx/alxia-plugins/commit/b8dcfadde444b110234663063cbbc86e3c9aaa2f) Thanks [@SteveGT96](https://github.com/SteveGT96)! - First release: the `feed`, `preferences` and public `unsubscribe` routes (`notificationsRoutes` and `notificationsPublicRoutes` for the host's `routes.ts`), a `bell` resource route and `NotificationsBell` with a live unread count over the host's subscription proxy, paging by the server's cursor, switches per type and channel, the `notificationsUi` manifest with en/fr locales, the `notificationSubscriptions` documents to allow, and msw mocks on the `./mocks` subpath (built on `@nxgt/msw-graphql`, data in the shared mock state under `notifications`), so the main entry imports no `msw`.
  
  `@softistx/plugin-kit` is a peer (`^0.1.0`): `pluginHostContext` is matched by identity, so the host and the plugin must share one copy.

### Patch Changes

- Updated dependencies [[`b8dcfad`](https://github.com/softistx/alxia-plugins/commit/b8dcfadde444b110234663063cbbc86e3c9aaa2f), [`b8dcfad`](https://github.com/softistx/alxia-plugins/commit/b8dcfadde444b110234663063cbbc86e3c9aaa2f)]:
  - @softistx/notifications-contracts@0.1.0
  - @softistx/plugin-kit@0.1.0
