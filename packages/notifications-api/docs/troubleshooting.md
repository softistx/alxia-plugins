# Troubleshooting

## `notifications.errors.unknown-type`

`notify()` or `setNotificationPreference` named a type the host did not declare.
Add it to the `types` option of `notificationsModule`; keys are matched exactly.

## `notifications.errors.unknown-template`

`notify()` was given a `templateKey` that has no `<templateKey>.title` text in
any locale of the recipient's chain (`fr-CA`, `fr`, `en`), and no `title` to
fall back on. Add the texts to the `texts` option, or pass `title` and `body`.

## `notifications: two rules for "<event>" name the same event and type`

Two rules of `notificationsModule` share an `event` and a `type`, so one user
would get two notifications with one event id (the second would be a
duplicate). Merge them into one rule, or give each its own type.

## `notifications: a rule on "notifications.notification.created"`

A rule on the module's own event would notify about its own notifications
without end. Rules react to the host's events.

## `notifications.errors.mandatory-type`

`setNotificationPreference` targeted a mandatory type. Its channels are the
type's `defaults` and cannot be changed. Hide the switch in the UI when
`NotificationPreference.mandatory` is true.

## `notifications.errors.invalid-cursor`

The `after` cursor was made for another user or another `unreadOnly` value, or
was altered. Restart from the first page.

## `notifications.errors.realtime-disabled`

A subscription was opened but the module has no `ports.realtime`. Pass the
bound `notificationsChanged` channel (see [Realtime](../README.md#realtime)).

## `notifications: ports.realtime needs the events option`

The live subscriptions are fed by `notifications.notification.created`, so the
module needs the host's bus: `events: () => events`.

## A subscriber is connected but receives nothing

The change reaches the subscription through the events relay: the item is
written with `notifications.notification.created` in the same transaction, and
the module's own subscriber publishes it once it committed. Check that the
host runs the relay and the worker of the `events.notifications` queue (in a
spec, `await events.drain()`). Redis pub/sub is fire and forget: a client that
was disconnected misses what was published meanwhile, so after a reconnect it
reads `notificationUnreadCount` or restarts `notificationUnreadCountChanged`,
whose first result is the current count.

## Why did my user get no mail?

Every mail decision is a row in `notifications_deliveries` (channel `mail`, per
user, type and event id). Look there first: `status: 'queued'` means the mail
was handed to your `mails` queue (check your worker next), and `status:
'skipped'` has a `reason`:

- `opted-out`: the user switched the e-mail channel of that type off (or the
  type's default is off). Mandatory types ignore the user's choice.
- `no-address`: `Recipients.contactsOf` returned the user without an `email`.
- `inactive`: the contact has `active: false`.
- `unknown-user`: `contactsOf` returned nothing for that id in this tenant.
- `no-text`: the rule uses the base template (`generic`) and neither the host's
  texts (`<type>.title`, in the contact's locale chain) nor the `title` param
  gave it a subject. Add the texts, or return `title` from `params`. The same
  reason is logged on the `in-app` row of a rule that has no texts and no
  `title` either.

No row at all means the rule did not run for that user: the rule has no
`template`, the event type does not match, or `to()` did not return the id.

## `notifications.errors.invalid-unsubscribe`

The token of `unsubscribeNotifications` / `api.unsubscribe` is not one this
module signed: it was altered or cut, signed with another secret (the
`mail.unsubscribe.secret` changed since the mail went out), made for another
tenant or for an organization that is unknown or deleted, or names a type the host no longer declares. Nothing is changed.
Send the user to their preferences screen instead.

## `notifications: rule for "<event>" sends mail (template "<name>") but the module has no mail option and ports.mails`

A rule has a `template` and `notificationsModule` was given no `mail` option or no
`ports.mails`. Pass both, or remove the `template` for an in-app-only rule.
The same check names an unknown type (`names the unknown type`) or an unknown
mail template (`names the unknown mail template`): declare the type in `types`,
and either define the template in `mail.templates` or use `generic`.

## `notifications: the unsubscribe secret must be at least 32 characters`

`mail.unsubscribe.secret` is too short to sign with. Use a random value of 32
characters or more from your secrets store.

## `notifications: the base e-mails are not built (mails/mail-manifest.json)`

The package's `mails/` folder is missing: you are running from a checkout
that was not built. Run `bun run build:mail` in `packages/notifications-api`
(an installed package ships it).

## `module "notifications" subscribes to "<event>", which no module in the registry emits`

Code `events.unknown-subscription`. Each rule is a subscriber of its `event`; `@alxia/events` refuses a subscriber
of a type no module declares in `emits`. Declare the event in the module that
emits it. A rule that is registered but silent usually names an event type
written differently from the emitter's.

## `notifications.errors.invalid-input`

The code is declared and translated, but this version raises none: it is kept
for input validation in a later slice. Nothing to fix on your side today.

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
