# @softistx/notifications-api

The API half of the notifications plugin, as an `@alxia/modules` module: the
viewer's in-app feed, unread count, read marking, per-user preferences with
mandatory types, and `notify()` for other modules. See [Not yet](#not-yet) for
what comes in later slices, and [docs/](docs/README.md) for the roadmap and
troubleshooting.

Private, published to GitHub Packages (see
[`@softistx/notifications-contracts`](../notifications-contracts/README.md) for
the registry setup).

```sh
bun add @softistx/notifications-api @softistx/notifications-contracts \
  @alxia/access @alxia/modules @alxia/tenancy @nxgt/mongo graphql zod typescript
```

Peers: `@alxia/access`, `@alxia/modules`, `@alxia/tenancy` (`^0.1.0`),
`@nxgt/mongo` (`^0.24.0 || ^0.25.0`), `graphql` (`^16.0.0 || ^17.0.0`), `zod`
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
| `GENERIC_TEMPLATE` | const | The template key of items created from a `title` instead of a `templateKey`. |
| `Texts` | type | Texts per locale: `{ en: { key: 'text' } }`. |
| `NotificationsApi` | type | What `notifications.api` offers other modules (`notify`). |
| `NotificationsOptions` | type | The options of `notificationsModule`. |
| `NotifyInput`, `NotifyResult`, `NotifyScope` | types | The argument, result and scope of `api.notify`. |
| `NotificationsMongo` | type | A handle holding the two collections. |
| `FeedOptions`, `FeedPage`, `NotificationView`, `PreferenceView` | types | The shapes the feed and preferences return. |

## Register it

```ts
import { notificationsModule } from '@softistx/notifications-api';

export const notifications = notificationsModule({
	ports: { recipients }, // your Recipients implementation, see -contracts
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

The module owns `notifications_items` and `notifications_preferences`, and its
GraphQL comes from the contracts' `schema/notifications.graphqls`.

### Migration

`notifications.0001-indexes` creates the indexes of both collections: unique
`{ userId, type, eventId }` on items (the idempotency key of `notify`) and
unique `{ userId, type }` on preferences. It is idempotent (creating an index
that exists is a no-op) and runs outside a transaction. You register nothing:
it is part of the module, so the `@alxia/tenancy` store that was given the
registry runs it with the rest of its migrations, per tenant, when you migrate
your tenants.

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
- `duplicate`: the same `{userId, type, eventId}` was notified before; nothing is written.
- `muted`: the user switched the in-app channel of that type off. A mandatory type is never muted. `muted` wins over `duplicate`: a muted user notified again with the same `eventId` gets `muted`.
- Without a `templateKey`, pass `title` (and `body`): they are shown as given.
- An unknown type or a template with no text and no `title` throws a
  `NotificationsError` with a code.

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
`notifications:manage` gates nothing yet: it is declared for the rules and mail
slices.

## Codes

`notifications.errors.unknown-type`, `.mandatory-type`, `.unknown-template`,
`.invalid-cursor`, `.invalid-input`, in the module's `codes` and translated in
its en/fr `texts`. A GraphQL error carries the code as its message and in
`extensions.code`.

## Testing

Its specs run on `@softistx/plugin-kit/test-host` in both tenancy modes (the
tenant-isolation spec in `perOrganization` only), with the in-memory
`Recipients` of `@softistx/notifications-contracts/testing`.

## Not yet

- `rules` is accepted by `notificationsModule` and ignored until the rules engine ships.
- `Mutation.unsubscribeNotifications` is declared in the SDL but not resolved until queued mail ships; see [troubleshooting](docs/troubleshooting.md).
- `Subscription.notificationAdded` is declared but not resolved until the realtime slice ships.
- The UI is a separate package.

See the [roadmap](docs/roadmap.md).
