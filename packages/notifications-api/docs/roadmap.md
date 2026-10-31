# Roadmap

What the notifications API gives a host application, by stage. No dates.

## Now

- The viewer's in-app feed: cursor paging, unread count, mark read and mark all read.
- Per-user preferences per type, with mandatory types.
- `notify()` for other modules: idempotent on `{ userId, type, eventId }`, rendered at read time in the viewer's locale.

- Rules: host events become in-app items and mail, per the user's preferences, with a delivery log.
- Queued mail on the host's `mails` queue, from typed host templates or the base `generic` e-mail (en/fr), with signed one-click unsubscribe (`unsubscribeNotifications`).

## Next

- Realtime: `Subscription.notificationAdded` resolves.
- UI: a separate package.
