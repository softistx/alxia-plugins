# Guide

## What is in the package

| Export | Subpath | Use |
|---|---|---|
| `NotificationType`, `NotificationRule`, `rule()` | `.` | the host declares what it notifies about |
| `Recipients`, `Contact`, `RecipientsScope` | `.` | the port the host implements |
| `NOTIFICATION_CREATED`, `notificationCreated()` | `.` | emitted by `notifications-api` for each notification it creates |
| `describeRecipients`, `inMemoryRecipients` | `./testing` | prove a `Recipients`, or stand one in |
| `notifications.graphqls` | `./schema/notifications.graphqls` | the GraphQL surface |

Also exported: the types `NotificationChannels`, `RuleContext`, `NotificationCreatedEvent`, `NotificationCreatedPayload`; from `./testing`, `recipientsSeed`, `RecipientsSeed`, `RecipientsFixture`, `InMemoryRecipients`.

`./testing` imports `bun:test`: use it from specs run by `bun test`.

## Notification types

`key` is lower case with dashes. `defaults` are the channels used until the
user chooses. A `mandatory` type cannot be switched off. The label shown in the
preferences comes from `labelKey`, by default `notifications.types.<key>`.

## Rules

A rule maps one event type to the users to notify. `to` may be async and gets
`{ scope }` as its second argument. `params` returns flat values (string,
number, boolean, null) used to render the title, body and mail. Without a
`template`, no mail is sent.

## Recipients

`contactsOf(userIds, scope)` rules, which `describeRecipients` checks:

- a known user gives its contact, with `name`, `locale`, `active` and an
  optional `email` (absent when the user has no address);
- an unknown id, or a user of another tenant, is left out;
- a repeated id gives one contact; the order is not specified;
- an inactive user is returned with `active: false`; the plugin skips them.

`RecipientsScope` is `{ tenant: { id } }`. Any `@alxia/tenancy` `TenantScope`
fits, so the host passes its scope unchanged.

## The schema

All plugin types start with `Notification`.

- `notifications(first = 20, after, unreadOnly = false)` returns a
  `NotificationConnection` (`nodes`, `pageInfo { hasNextPage, endCursor }`,
  `totalCount`), newest first.
- `notificationUnreadCount` is an `Int!`.
- `notificationPreferences` has one entry per type, defaults applied.
- `markNotificationsRead(ids)` and `markAllNotificationsRead` return how many
  notifications changed.
- `setNotificationPreference(input: { type, inApp, email })` returns the entry.
- `unsubscribeNotifications(token)` is the one-click link of a mail: the signed
  token is the credential, no session is needed.
- `notificationAdded` pushes each new notification to its recipient, rendered in their locale.
- `notificationUnreadCountChanged` is an `Int!`: the current unread count first (a
  reconnect resumes from it), then the new count each time it changes.

## Troubleshooting

See [troubleshooting.md](troubleshooting.md): conformance failures, SDL merge conflicts, `bun:test` and missing host types.
