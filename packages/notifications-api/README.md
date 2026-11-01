# @softistx/notifications-api

> **Deprecated.** This package is abandoned (2026-10-31) and will receive no further release. Do not adopt it.

The API half of the notifications plugin, as an `@alxia/modules` module: the
viewer's in-app feed, unread count, read marking, per-user preferences with
mandatory types, rules and queued mail, live `notificationAdded` and unread-count
subscriptions, and `notify()` for other modules. The UI is a separate package (see
[Not yet](#not-yet)); see [docs/](docs/README.md) for the roadmap and
troubleshooting.

Private, published to GitHub Packages (see
[`@softistx/notifications-contracts`](../notifications-contracts/README.md) for
the registry setup).

```sh
bun add @softistx/notifications-api @softistx/notifications-contracts \
  @alxia/access @alxia/events @alxia/modules @alxia/tenancy @nxgt/mail @nxgt/mongo @nxgt/redis \
  graphql zod typescript
```

Peers: `@softistx/notifications-contracts` (`^0.1.0`, the host's single copy, which
its schema codegen also reads), `@alxia/access` (`^0.2.0`), `@alxia/events` (`^0.1.0`), `@alxia/modules`,
`@alxia/tenancy` (`^0.1.0`), `@nxgt/mail` (`^1.2.0`),
`@nxgt/mongo` (`^0.24.0 || ^0.25.0`), `@nxgt/redis` (`^0.13.0`), `graphql` (`^16.0.0 || ^17.0.0`), `zod`
(`^4.6.5`), `typescript` (`^6.0.3 || ^7.0.0`).

## Exports

Everything comes from the package root (`.`).

| Export | Kind | What it is |
| --- | --- | --- |
| `notificationsModule` | function | Builds the module to put in your registry. |
| `resolveChannels` | function | `(type, stored?) => { inApp, email }`: the channels that apply to a user for a type (the type's defaults for a mandatory type, else the user's choice over the defaults). Use it to decide a channel yourself, for example before sending mail. |
| `NotificationsError` | class | The refusal the module throws: a `code` and `params`. |
| `CODES` | const | The error codes the module declares. |
| `NotificationsErrorCode` | type | One of `CODES`. |
| `DEFAULT_ROLES` | const | The default `roles` option: `admin`, `manager`, `member`. |
| `RoleTiers` | type | The shape of the `roles` option. |
| `GENERIC_TEMPLATE` | const | The texts key prefix (`notifications.generic`) of items created from a `title` instead of a `templateKey`. Not the base e-mail called `generic`, which is a mail name. |
| `NotificationsResolverContext` | type | What the module's resolvers read from the host's GraphQL context. See [Host GraphQL context](#host-graphql-context). |
| `Texts` | type | Texts per locale: `{ en: { key: 'text' } }`. |
| `NotificationsApi` | type | What `notifications.api` offers other modules (`notify`). |
| `NotificationsOptions`, `MailOptions` | types | The options of `notificationsModule`, and its `mail` part. |
| `mailJob`, `MailJob`, `MailsQueue`, `sendMailJob` | zod schema, types, function | The job on the host's `mails` queue, the queue port, and what the host's mail worker runs. See [Rules and mail](#rules-and-mail). |
| `MailTemplate`, `MailTemplateContext` | types | A host mail template: a typed function returning `Rendered`. |
| `signUnsubscribeToken`, `verifyUnsubscribeToken`, `UnsubscribeClaims` | functions, type | The signed unsubscribe token (HMAC-SHA256), for hosts that sign or check one themselves. |
| `NotifyInput`, `NotifyResult`, `NotifyScope` | types | The argument, result and scope of `api.notify`. |
| `notificationsChannels`, `RealtimeChannel`, `LiveSource`, `Change`, `keyOf` | const, types, function | The `notifications.changed` channel definition for the host's `defineRedis`, the port the module needs of the bound channel (its stream is a `LiveSource`), and the stream key of a tenant and viewer. See [Realtime](#realtime). |
| `NotificationsMongo` | type | A handle holding the two collections. |
| `FeedOptions`, `FeedPage`, `NotificationView`, `PreferenceView` | types | The shapes the feed and preferences return. |

## Register it

```ts
import { notificationsModule } from '@softistx/notifications-api';

export const notifications = notificationsModule({
	ports: { recipients }, // your Recipients implementation, see
	// ../notifications-contracts/README.md (add `mails` for rules that send mail)
	types: [
		{ key: 'invoice-overdue', defaults: { inApp: true, email: true } },
		{ key: 'password-changed', defaults: { inApp: true, email: true }, mandatory: true },
	],
	texts: {
		en: { 'invoice.overdue.title': 'Invoice {{number}} is overdue' },
		fr: { 'invoice.overdue.title': 'La facture {{number}} est en retard' },
	},
	roles: { admin: ['owner'], manager: ['staff'], member: ['guardian'] },
});

export const registered = [/* ..., */ notifications] as const;
```

The module owns `notifications_items`, `notifications_preferences` and
`notifications_deliveries`, and its
GraphQL comes from the contracts' `schema/notifications.graphqls`.

### Migration

`notifications.0001-indexes` creates the indexes of the first two collections: unique
`{ userId, type, eventId }` on items (the idempotency key of `notify`) and
unique `{ userId, type }` on preferences. It is idempotent (creating an index
that exists is a no-op) and runs outside a transaction.
`notifications.0002-deliveries-indexes` creates the unique
`{ userId, type, eventId, channel }` index of the delivery log. You register nothing:
it is part of the module, so the `@alxia/tenancy` store that was given the
registry runs it with the rest of its migrations, per tenant, when you migrate
your tenants.

### Host GraphQL context

The resolvers read the host's GraphQL context through the exported type
`NotificationsResolverContext`: the guard context of `@alxia/access` (the
viewer and the member's tenant source) plus `tenancy`, the host's tenancy
store (`core`, `databaseOf(tenant)` and `forModule(source, name)`). A host
that builds its context from `@alxia/tenancy` and `@alxia/access` already
satisfies it; a test host or a custom context checks itself against it:

```ts
import type { NotificationsResolverContext } from '@softistx/notifications-api';

const context = buildContext(request) satisfies NotificationsResolverContext;
```

The public `unsubscribeNotifications` mutation reads only `tenancy`, since the
signed token names the tenant.

## Notify from another module

List `notifications` in your module's `dependsOn`, then call its `api` with the
tenant and your module's handle (which then holds the notifications
collections):

```ts
const result = await notifications.api.notify(
	{ tenant, mongo },
	{
		userId,
		type: 'invoice-overdue',
		eventId: event.id, // the call is idempotent on { userId, type, eventId }
		templateKey: 'invoice.overdue',
		params: { number: 'F-2026-12' },
		link: '/invoices/F-2026-12',
	},
);
```

`result.status` is one of:

- `created`: the notification was written.
- `duplicate`: the same `{userId, type, eventId}` was notified before; nothing is written. The item is looked up before it is created, so a repeat inside a subscriber's transaction returns `duplicate` and does not abort that transaction.
- `muted`: the user switched the in-app channel of that type off. A mandatory type is never muted. `muted` wins over `duplicate`: a muted user notified again with the same `eventId` gets `muted`.

Two more rules:

- Without a `templateKey`, pass `title` (and `body`): they are shown as given.
- An unknown type or a template with no text and no `title` throws a
  `NotificationsError` with a code.

## Rules and mail

A rule turns a host event into notifications. `notificationsModule` makes one
subscriber per event type from `rules` (declare the events in some module's
`emits`, as for any `@alxia/events` subscriber): so each event is delivered
once per module by the events inbox, and the delivery log below makes the mail
once-only even if a handler is called again.

```ts
import { rule } from '@softistx/notifications-contracts';
import { notificationsModule, sendMailJob } from '@softistx/notifications-api';

export const notifications = notificationsModule({
	ports: {
		recipients,
		mails: mailsQueue, // your bound @nxgt/redis queue of `mailJob`
	},
	types: [{ key: 'invoice-overdue', defaults: { inApp: true, email: true } }],
	rules: [
		rule<{ ownerIds: string[]; number: string }>('invoicing.invoice.overdue', {
			type: 'invoice-overdue',
			template: 'generic', // or the name of one of your own templates
			to: (event) => event.payload.ownerIds,
			params: (event) => ({
				title: `Invoice ${event.payload.number} is overdue`,
				body: 'Please pay it.',
				link: `https://app.example.com/invoices/${event.payload.number}`,
			}),
		}),
	],
	mail: {
		brand: 'Acme',
		unsubscribe: {
			secret: process.env.NOTIFICATIONS_SECRET!, // 32 characters or more
			url: (token) => `https://app.example.com/unsubscribe?token=${token}`,
		},
	},
});

// The host's mail worker (one per process that sends):
mailsQueue.work((job) => sendMailJob(mailer, job.data));
```

For each rule and each user id `to()` returns, the engine reads the contact
(`Recipients.contactsOf`), skips an unknown or inactive user, resolves the
channels from the type's defaults and the user's preferences
(`resolveChannels`), then:

- **in-app** (channel on): `api.notify` with `eventId` = the event's id. The item
  uses the texts `<template>.title`/`.body` (or `<type>.title`/`.body`) when
  the host defines them, else the params' `title` and `body`. A `link` param
  becomes the item's link. The base e-mail's name `generic` is never a texts
  key: with `template: 'generic'` the keys tried are `<type>.title`/`.body`. With
  neither texts nor a `title`, no item is created: the `in-app` row is skipped
  with `no-text` and the event goes on.
- **mail** (only when the rule has a `template`, the channel is on and the
  contact has an address): the mail is rendered in the contact's locale and
  added to `ports.mails` as a `MailJob` with `idempotencyKey` and queue job id
  = a hash of `tenant/type/eventId/userId`, tags `{ notification: <type> }`,
  and the `List-Unsubscribe` / `List-Unsubscribe-Post` headers (`listUnsubscribe`
  from `@nxgt/mail`; left out for a mandatory type). A rule without a
  `template` sends no mail. With a base template the title and body come from
  the host's texts in the contact's locale (`<template>.title`/`.body`, then
  `<type>.title`/`.body`), else from the `title` and `body` params; with none of
  them the mail is skipped.

`ports.mails` has this shape (`MailsQueue`):

```ts
interface MailsQueue {
	add(job: MailJob, options?: { id?: string }): Promise<unknown>;
}
```

The host provides the queue: a bound `@nxgt/redis` queue of the `mailJob` schema
fits; the mail code itself only calls `add`. `@nxgt/redis` is also a peer
of this package, for the realtime channel.

A rule that cannot work (unknown type or template, a `template` without
`mail` and `ports.mails`, a secret under 32 characters, two rules with the same
`event` and `type`, a rule on `notifications.notification.created`) throws when
the module is built, not at the first event. To notify one event in two ways,
give the rules two types.

### Templates

Two kinds, found by the rule's `template` name (the host's win):

- **Base templates**, built with Maizzle (`@nxgt/mail-i18n`) at the package's
  build and read at run time by `@nxgt/mail/renderer`. `generic` takes its
  title and body from the host's texts or the `title` and `body` params, in the
  order the mail bullet above gives; with a `link` param it is the action variant
  (button with `actionLabel`, default the `notifications.action.open` text).
  Built in `en` and `fr`; the contact's locale is matched with `pickLocale`
  (`fr-CA` gets `fr`, an unknown language gets `en`). The footer shows `brand`
  and the unsubscribe link.
- **Host templates**, typed functions in `mail.templates`:

```ts
import type { MailTemplate } from '@softistx/notifications-api';

const invoicePaid: MailTemplate = (params, { locale, brand, unsubscribeUrl }) => ({
	subject: locale.startsWith('fr') ? `Facture ${params.number} payée` : `Invoice ${params.number} paid`,
	html: `<p>...</p><a href="${unsubscribeUrl}">Unsubscribe</a>`,
	text: `... ${unsubscribeUrl}`,
});
// notificationsModule({ ..., mail: { ..., templates: { 'invoice-paid': invoicePaid } } })
```

`locale` is the contact's own tag, as `Recipients` returned it; a host that
builds its templates with Maizzle can call its own `createMailRenderer` inside
the function.

### One-click unsubscribe

`mail.unsubscribe.url(token)` must return an `https:` URL (RFC 8058;
`listUnsubscribe` refuses anything else). The endpoint behind it must accept
the mail client's `POST` with `List-Unsubscribe=One-Click` and unsubscribe on
that request alone, and should also answer a `GET` with a page for people who
click the link in the body. Both can call the mutation or `api.unsubscribe`.

`mail.unsubscribe.mailto` is optional: an address that unsubscribes whoever
writes to it, for clients that only send mail, added to `List-Unsubscribe`
beside the URL. Omitted, the header carries the URL alone. The host must
process mail sent to that address itself.

Use a different `secret` per environment (production, staging, local): a token
signed in one is valid in any environment that shares the secret and the tenant ids.

The token is `base64url(claims).base64url(HMAC-SHA256(secret))` with
`{ tenant, userId, type }`; it has no expiry (an old mail's link must keep
working) and can only switch mail off. Changing the secret invalidates old
links. Two ways to use it:

- The SDL's public `unsubscribeNotifications(token: String!): Boolean!`: no
  session, the token names the tenant. Point `mail.unsubscribe.url` at a page
  or endpoint that calls it (a mail client POSTs `List-Unsubscribe=One-Click` to
  the URL, RFC 8058).
- `api.unsubscribe(scope, token)` from your own endpoint, and
  `api.readUnsubscribeToken(token)` to find the tenant first.

Both set `email: false` for that user and type and leave `inApp` alone; a second
click changes nothing. A forged, truncated or other-tenant token, a tenant that is unknown or deleted, or an unknown
type, is `notifications.errors.invalid-unsubscribe`; a mandatory type is
`notifications.errors.mandatory-type`.

### The delivery log

`notifications_deliveries` has one row per `{ userId, type, eventId, channel }`
(`in-app` or `mail`), unique: the row is written first and is the lock that
makes a redelivered event send one mail. `status` is `queued` (mail handed to
the queue), `created`, `duplicate`, `muted` or `skipped`; a skipped row has a
`reason`: `opted-out`, `no-address`, `inactive`, `unknown-user` or `no-text`. A mail row
also keeps the `template`, the `locale` and the queue `jobId`.

### Building the base templates

`bun run build` runs `build:mail` first (`maizzle build` in `mail/`, output in
`mails/`, shipped in the package and never committed). A checkout needs it
before `bun test`, which reads `mails/`.

## The feed

Always the viewer's own, newest first, cursor-paged (`first` defaults to 20, at
most 100; a cursor is good for one user and one `unreadOnly` value).

```graphql
query Feed($after: String) {
  notifications(first: 20, after: $after, unreadOnly: false) {
    nodes { id type title body link readAt createdAt }
    pageInfo { hasNextPage endCursor }
    totalCount
  }
  notificationUnreadCount
}

mutation Read($ids: [ID!]!) {
  markNotificationsRead(ids: $ids) # how many changed
}

mutation ReadAll {
  markAllNotificationsRead # how many changed
}
```

## Preferences

One entry per declared type, the viewer's choice over the type's defaults. A
mandatory type is listed but cannot be changed.

```graphql
query Preferences {
  notificationPreferences { type label inApp email mandatory }
}

mutation Set {
  setNotificationPreference(
    input: { type: "invoice-overdue", inApp: true, email: false }
  ) { type inApp email mandatory }
}
```

## Texts and read-time rendering

An item stores its `templateKey` and `params`, plus the text rendered when it
was created. On every read the feed renders `<templateKey>.title` and
`<templateKey>.body` (`{{param}}` placeholders) in the viewer's locale, taken
from `Recipients.contactsOf` (`fr-CA` tries `fr-CA`, `fr`, then `en`). When the
template no longer exists, the stored text is shown. The host's `texts` win over
the plugin's for a key both define. The type labels are
`notifications.types.<key>` (or the type's `labelKey`).

## Permissions

`notifications:read` and `notifications:manage`. The module's `defaultGrants`
map your role names to them through the `roles` option, which names the host
role behind each generic tier (default `DEFAULT_ROLES`: roles called `admin`,
`manager` and `member`):

| Tier | Holds |
| --- | --- |
| `admin` | `notifications:read`, `notifications:manage` |
| `manager`, `member` | `notifications:read` |

A role listed in several tiers gets the union. The grants reach your
`@alxia/access` setup through the registered module's `defaultGrants`, as for
any module in the registry; your catalogue still decides what a role holds.

Reading and marking one's own notifications needs no grant, only membership:
every resolver is keyed on the viewer, and no operation takes a user id.
`notifications:manage` gates nothing yet: it is declared for a later admin slice.

## Realtime

Two subscriptions, both for the viewer in their tenant only:

```graphql
subscription { notificationAdded { id type title body link createdAt } }
subscription { notificationUnreadCountChanged }
```

- `notificationAdded` pushes each new notification, rendered in the viewer's locale.
- `notificationUnreadCountChanged` yields the **current unread count first**, then the
  new count each time it changes (a notification arrives, or some are marked
  read). A client that reconnects restarts it and resumes from the count; the
  missed notifications are in `notifications(unreadOnly: true)`. Pub/sub
  replays nothing.

Wire the channel and the events bus:

```ts
import { createEvents } from '@alxia/events';
import { defineRedis, openRedis } from '@nxgt/redis';
import { notificationsChannels, notificationsModule } from '@softistx/notifications-api';

const redis = await openRedis(
	defineRedis({ uri: process.env.REDIS_URL!, prefix: 'myapp', channels: notificationsChannels }),
);

const notifications = notificationsModule({
	ports: {
		recipients,
		realtime: redis.channels.notificationsChanged,
	},
	events: () => events, // built from the registry that holds this module
	types,
});
const events = createEvents({ store: tenancy, queues });
```

How it flows: `notify()` writes the item and emits `notifications.notification.created`
in one transaction. The module's own subscriber publishes it on the
`notifications.changed` channel once it committed, so the host runs the events
relay and the `events.notifications` worker as for any module with
subscribers (in a spec, `events.drain()`). Marking read publishes at once.
Every instance holds one Redis subscription for the channel; a stream is keyed
by tenant and viewer, and each delivery is checked again against both, so a
subscriber of another organisation or another user receives nothing. The
message carries ids only; the text is rendered when delivered.

A subscription awaits the stream's `ready()` (`@nxgt/redis` 0.13: the
`SUBSCRIBE` is confirmed) before its first count or result, so a change
published right after connecting is not missed. A `RealtimeChannel` whose
stream has no `ready()` still works but keeps that race.

Without `ports.realtime` the subscriptions answer
`notifications.errors.realtime-disabled`; `ports.realtime` needs `events`.
`localChannels` from `@nxgt/redis` runs it in one process (a spec, a
development run). `events` also makes `notify()` emit the event without
realtime.

## Codes

`notifications.errors.unknown-type`, `.mandatory-type`, `.unknown-template`,
`.invalid-cursor`, `.invalid-input`, `.invalid-unsubscribe`, `.realtime-disabled`, in the module's `codes` and translated in
its en/fr `texts`. A GraphQL error carries the code as its message and in
`extensions.code`.

## Testing

Its specs run on `@softistx/plugin-kit/test-host` in both tenancy modes (the
tenant-isolation spec in `perOrganization` only), with the in-memory
`Recipients` of `@softistx/notifications-contracts/testing`.

## Not yet

- The UI is a separate package: [`@softistx/notifications-ui`](../notifications-ui/README.md).

See the [roadmap](docs/roadmap.md).
