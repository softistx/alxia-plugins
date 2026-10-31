---
'@softistx/notifications-api': minor
---

First release: `notificationsModule(options)` on `@alxia/modules` with the `notifications_items`, `notifications_preferences` and `notifications_deliveries` collections and their migrations; the viewer's feed (cursor paging, unread count, mark read); per-user preferences with mandatory types; `api.notify()` (idempotent on `{userId, type, eventId}`); rules that build a subscriber per event, with contacts from `Recipients`, an in-app item and a mail queued on the host's `mails` queue (`ports.mails`), base e-mails `generic` and the action variant in en and fr, and host templates as typed functions; signed one-click unsubscribe (`api.unsubscribe`, `api.readUnsubscribeToken`, the public `unsubscribeNotifications` mutation); realtime `notificationAdded` and `notificationUnreadCountChanged` over a `@nxgt/redis` channel keyed by tenant and viewer (`ports.realtime`, `events`); the `notifications:read` / `notifications:manage` permissions with the `roles` tier mapping, error codes, en/fr texts and read-time rendering.

Peers: `@softistx/notifications-contracts`, `@alxia/access`, `@alxia/events`, `@alxia/modules`, `@alxia/tenancy`, `@nxgt/mail` (`^1.2.0`), `@nxgt/mongo`, `@nxgt/redis`, `graphql`, `zod`.
