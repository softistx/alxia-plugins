# @softistx/notifications-api

The API half of the notifications plugin, as an `@alxia/modules` module: the
viewer's in-app feed, unread count, read marking, per-user preferences with
mandatory types, and `notify()` for other modules. The rules engine and mail
(N3), the realtime subscription (N4) and the UI (N5) come in later slices.

Private, published to GitHub Packages (see
[`@softistx/notifications-contracts`](../notifications-contracts/README.md) for
the registry setup).

```sh
bun add @softistx/notifications-api @softistx/notifications-contracts
```

Peers: `@alxia/access`, `@alxia/modules`, `@alxia/tenancy`, `@nxgt/mongo`,
`graphql`, `zod`, `typescript`.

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

The module owns `notifications_items` and `notifications_preferences`, its
GraphQL comes from the contracts' `schema/notifications.graphqls`, and its
index migration is `notifications.0001-indexes`.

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
result.status; // 'created' | 'duplicate' | 'muted'
```

- `duplicate`: the same `{userId, type, eventId}` was notified before; nothing is written.
- `muted`: the user switched the in-app channel of that type off. A mandatory type is never muted.
- Without a `templateKey`, pass `title` (and `body`): they are shown as given.
- An unknown type or a template with no text and no `title` throws a
  `NotificationsError` with a code.

## Texts and read-time rendering

An item stores its `templateKey` and `params`, plus the text rendered when it
was created. On every read the feed renders `<templateKey>.title` and
`<templateKey>.body` (`{{param}}` placeholders) in the viewer's locale, taken
from `Recipients.contactsOf` (`fr-CA` tries `fr-CA`, `fr`, then `en`). When the
template no longer exists, the stored text is shown. The host's `texts` win over
the plugin's for a key both define. The type labels are
`notifications.types.<key>` (or the type's `labelKey`).

## Permissions

`notifications:read` and `notifications:manage`. The `roles` option maps the
three generic tiers to your role names: `admin` holds both, `manager` and
`member` hold `read`. A role listed in several tiers gets the union. Reading and
marking one's own notifications needs no grant, only membership: every resolver
is keyed on the viewer, and no operation takes a user id.

## Codes

`notifications.errors.unknown-type`, `.mandatory-type`, `.unknown-template`,
`.invalid-cursor`, `.invalid-input`, in the module's `codes` and translated in
its en/fr `texts`. A GraphQL error carries the code as its message and in
`extensions.code`.

## Testing

Its specs run on `@softistx/plugin-kit/test-host` in both tenancy modes (the
tenant-isolation spec in `perOrganization` only), with the in-memory
`Recipients` of `@softistx/notifications-contracts/testing`.
