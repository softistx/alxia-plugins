# Roadmap

What the notifications API gives a host application, by stage. No dates.

## Shipped

- First release:
  - The viewer's in-app feed: cursor paging, unread count, mark read and mark all read.
  - Per-user preferences per type, with mandatory types.
  - `notify()` for other modules: idempotent on `{ userId, type, eventId }`, rendered at read time in the viewer's locale.
  - Rules: host events become in-app items and mail, per the user's preferences, with a delivery log.
  - Queued mail on the host's `mails` queue, from typed host templates or the base `generic` e-mail (en/fr), with signed one-click unsubscribe (`unsubscribeNotifications`).
  - Realtime: `notificationAdded` and `notificationUnreadCountChanged`, fed by `notifications.notification.created` and fanned out across instances on a `@nxgt/redis` channel, filtered to the viewer and the tenant.

The UI is a separate package, `@softistx/notifications-ui`.

## Not planned

- Abandoned on 2026-10-31: the plugin architecture diverges from the alxia apps; `@softistx/*` 0.1.0 deprecated, repository archived.
