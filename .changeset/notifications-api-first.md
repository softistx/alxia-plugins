---
'@softistx/notifications-api': patch
---

First release: `notificationsModule(options)` with the `notifications_items` and `notifications_preferences` collections, the viewer's feed (cursor paging, unread count, mark read), per-user preferences with mandatory types, `api.notify()` (idempotent on `{userId, type, eventId}`), the `notifications:read` / `notifications:manage` permissions with the `roles` tier mapping, codes, en/fr texts, read-time rendering with the stored text as fallback, and the first migration.
