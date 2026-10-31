---
'@softistx/notifications-api': minor
'@softistx/notifications-contracts': minor
'@softistx/plugin-kit': minor
---

Realtime notifications. `Subscription.notificationAdded` now resolves, and the SDL gains `notificationUnreadCountChanged` (the current unread count first, so a reconnect resumes from it, then each change). Fan-out across instances is a `@nxgt/redis` channel, `notificationsChannels`, keyed by tenant and viewer: a subscriber of another organisation or user receives nothing. New options `ports.realtime` and `events`; `notifications.notification.created` is emitted again, in the transaction of the item's write, and the module's own subscriber publishes it once committed. New code `notifications.errors.realtime-disabled`, new peer `@nxgt/redis`. plugin-kit's test host gains `host.subscribe(operation, caller)`.
