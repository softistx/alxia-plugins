---
'@softistx/notifications-api': minor
---

Rules and queued mail. `notificationsModule` now builds a subscriber per rule event: contacts from `Recipients`, the user's preferences, an in-app item through `notify` and a mail added to the host's `mails` queue (`ports.mails`, a `MailJob` with idempotency key and `List-Unsubscribe` headers). Base e-mails `generic` and the action variant, built with Maizzle in en and fr and read by `@nxgt/mail/renderer`, plus host templates as typed functions (`mail.templates`). Signed one-click unsubscribe: `api.unsubscribe`, `api.readUnsubscribeToken`, and the public `unsubscribeNotifications` mutation now resolves. New `notifications_deliveries` collection (migration `notifications.0002-deliveries-indexes`) logs each delivery and locks duplicates. New peers `@alxia/events` and `@nxgt/mail`. The module no longer declares `emits` (it never emitted); emission of `notifications.notification.created` moves to the realtime slice.
