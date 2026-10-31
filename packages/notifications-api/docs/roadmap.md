# Roadmap

What the notifications API gives a host application, by stage. No dates.

## Now

- The viewer's in-app feed: cursor paging, unread count, mark read and mark all read.
- Per-user preferences per type, with mandatory types.
- `notify()` for other modules: idempotent on `{ userId, type, eventId }`, rendered at read time in the viewer's locale.

## Next

- Rules and queued mail: rules turn host events into notifications, mail goes through a queue, and `unsubscribeNotifications` starts to resolve.
- Realtime: `Subscription.notificationAdded` resolves.
- UI: a separate package.
