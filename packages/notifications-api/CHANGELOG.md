# @softistx/notifications-api

## 0.1.0

### Minor Changes

- [#30](https://github.com/softistx/alxia-plugins/pull/30) [`b8dcfad`](https://github.com/softistx/alxia-plugins/commit/b8dcfadde444b110234663063cbbc86e3c9aaa2f) Thanks [@SteveGT96](https://github.com/SteveGT96)! - First release: `notificationsModule(options)` on `@alxia/modules` with the `notifications_items`, `notifications_preferences` and `notifications_deliveries` collections and their migrations; the viewer's feed (cursor paging, unread count, mark read); per-user preferences with mandatory types; `api.notify()` (idempotent on `{userId, type, eventId}`; a repeat inside a subscriber's transaction returns `duplicate` and does not abort it); rules that build a subscriber per event, with contacts from `Recipients`, an in-app item and a mail queued on the host's `mails` queue (`ports.mails`), base e-mails `generic` and the action variant in en and fr, taking their title and body from the host's texts in the contact's locale (`<template>`, then `<type>`) before the `title` and `body` params, and host templates as typed functions; a mail or an in-app item with no text at all is logged as skipped with the reason `no-text`, and the event goes on; `notificationsModule` refuses two rules on one `event` and `type`, and a rule on `notifications.notification.created`; signed one-click unsubscribe (`api.unsubscribe`, `api.readUnsubscribeToken`, the public `unsubscribeNotifications` mutation); realtime `notificationAdded` and `notificationUnreadCountChanged` over a `@nxgt/redis` channel keyed by tenant and viewer (`ports.realtime`, `events`), whose subscriptions await the stream's `ready()` before reading, so a change published right after subscribing is seen (`@nxgt/redis` `^0.13.0`); the `notifications:read` / `notifications:manage` permissions with the `roles` tier mapping, error codes, en/fr texts and read-time rendering. Exports the `NotificationsResolverContext` and `LiveSource` types.
  
  Peers: `@softistx/notifications-contracts`, `@alxia/access`, `@alxia/events`, `@alxia/modules`, `@alxia/tenancy`, `@nxgt/mail` (`^1.2.0`), `@nxgt/mongo`, `@nxgt/redis`, `graphql`, `zod`.

### Patch Changes

- Updated dependencies [[`b8dcfad`](https://github.com/softistx/alxia-plugins/commit/b8dcfadde444b110234663063cbbc86e3c9aaa2f)]:
  - @softistx/notifications-contracts@0.1.0
