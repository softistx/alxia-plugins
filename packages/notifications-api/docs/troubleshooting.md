# Troubleshooting

## `notifications.errors.unknown-type`

`notify()` or `setNotificationPreference` named a type the host did not declare.
Add it to the `types` option of `notificationsModule`; keys are matched exactly.

## `notifications.errors.unknown-template`

`notify()` was given a `templateKey` that has no `<templateKey>.title` text in
any locale of the recipient's chain (`fr-CA`, `fr`, `en`), and no `title` to
fall back on. Add the texts to the `texts` option, or pass `title` and `body`.

## `notifications.errors.mandatory-type`

`setNotificationPreference` targeted a mandatory type. Its channels are the
type's `defaults` and cannot be changed. Hide the switch in the UI when
`NotificationPreference.mandatory` is true.

## `notifications.errors.invalid-cursor`

The `after` cursor was made for another user or another `unreadOnly` value, or
was altered. Restart from the first page.

## `Cannot return null for non-nullable field Mutation.unsubscribeNotifications.`

The SDL declares `unsubscribeNotifications` and `Subscription.notificationAdded`,
but this package does not resolve them yet: signed unsubscribe tokens arrive with
the mail slice and the subscription with the realtime slice.

## `notifications.errors.invalid-input`

The code is declared and translated, but this version raises none: it is kept
for the input validation of the rules and mail slices. Nothing to fix on your
side today.

## `notifications: duplicate type "<key>"`

Thrown by `notificationsModule` at startup, as a plain `Error`: two entries of
the `types` option share a key. Keep one entry per key.

```ts
types: [
	{ key: 'invoice-overdue', defaults: { inApp: true, email: true } },
	// { key: 'invoice-overdue', ... }  <- remove the second one
],
```

## A notification shows its stored text instead of the current one

The feed renders `<templateKey>.title` at read time and falls back to the text
stored at creation when no locale of the chain has that key. Check the key and
that your `texts` option holds it.

## `notify()` returns `muted`

The user switched the in-app channel of that type off (or the type is off by
default and the user never opted in). A mandatory type is never muted.
