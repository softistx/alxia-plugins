---
'@softistx/notifications-contracts': minor
---

First release: `NotificationType` and `NotificationRule` (with `rule()`, whose `to` and `params` use method syntax so `rule<Payload>()` fits a `NotificationRule<unknown>[]`), the `Recipients` port, the `notifications.notification.created` event (`NOTIFICATION_CREATED`, emitted in the transaction of the item's write), the `schema/notifications.graphqls` SDL (queries, mutations and the `notificationAdded` / `notificationUnreadCountChanged` subscriptions; every type and input prefixed `Notification`, including `NotificationPreferenceInput`), and the `/testing` subpath with `describeRecipients(makeImpl)` and an in-memory `Recipients`.
