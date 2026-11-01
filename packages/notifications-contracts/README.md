# @softistx/notifications-contracts

> **Deprecated.** This package is abandoned (2026-10-31) and will receive no further release. Do not adopt it.

What the notifications plugin and its host agree on, with no runtime
dependency: the types a host declares (`NotificationType`, `NotificationRule`),
the `Recipients` port the host implements, the event reserved for created notifications, the
GraphQL SDL, and a conformance suite for the port.

Private, published to GitHub Packages. Install with the scope in `bunfig.toml`:

```toml
[install.scopes]
"@softistx" = { url = "https://npm.pkg.github.com", token = "$GITHUB_TOKEN" }
```

```sh
export GITHUB_TOKEN=<a PAT with read:packages>   # CI: the workflow token, packages: read
bun add @softistx/notifications-contracts
```

Peers are optional except `typescript` (`^6.0.3 || ^7.0.0`): `@alxia/events`
(`^0.1.0`) is used as types only, `graphql` (`^16.0.0 || ^17.0.0`) by hosts that
parse the SDL.

## Declare types and rules

```ts
import { rule, type NotificationType } from '@softistx/notifications-contracts';

export const types: NotificationType[] = [
	{ key: 'invoice-overdue', defaults: { inApp: true, email: true } },
	{ key: 'password-changed', defaults: { inApp: true, email: true }, mandatory: true },
];

export const rules = [
	rule('invoicing.invoice.overdue', {
		type: 'invoice-overdue',
		template: 'invoice-overdue',
		to: (event) => [event.payload.ownerId],
		params: (event) => ({ number: event.payload.number }),
	}),
];
```

The rule's `template` names a mail template: see the
[Templates section of the api README](../notifications-api/README.md#templates).

## Implement `Recipients`

The plugin never reads the host's users. The host answers one question: how to
reach these user ids in this tenant.

```ts
import type { Recipients } from '@softistx/notifications-contracts';

export const recipients: Recipients = {
	async contactsOf(userIds, scope) {
		const users = await usersIn(scope.tenant.id, userIds); // the host's own query
		return users.map((u) => ({
			userId: u.id, email: u.email, name: u.displayName, locale: u.locale, active: !u.disabled,
		}));
	},
};
```

An id with no user is left out, an id given twice yields one contact, and an
inactive user is returned with `active: false`. A `TenantScope` from
`@alxia/tenancy` can be passed as the `scope` as it is.

## Prove it: the conformance suite

```ts
// recipients.spec.ts in the host
import { describeRecipients } from '@softistx/notifications-contracts/testing';

describeRecipients(async (seed) => {
	await storeUsers('tenant-a', seed.contacts);   // the host's own storage
	await storeUsers('tenant-b', seed.foreign);    // another tenant: must stay invisible
	return { recipients, scope: { tenant: { id: 'tenant-a' } } };
});
```

`inMemoryRecipients()` from the same subpath is a ready `Recipients` for specs
of code that needs one (`add(tenantId, contact)`).

## The event

```ts
import { notificationCreated } from '@softistx/notifications-contracts';

await events.emit(source, notificationCreated({
	notificationId, userId, type: 'invoice-overdue', createdAt: new Date().toISOString(),
}));
```

`notifications-api` emits it for each notification it creates, in the transaction
of the write (when the host gives it its `events`). `notifications.notification.created` has the
notification as its aggregate and a JSON payload (dates as ISO strings), as `@alxia/events` asks.

## The SDL

`schema/notifications.graphqls` extends `Query`, `Mutation` and `Subscription`
and assumes the host's `DateTime`, `ID` and `Node`. Add it to the host's schema
globs:

```ts
import schema from '@softistx/notifications-contracts/schema/notifications.graphqls' with { type: 'text' };
```

More in [docs/guide.md](docs/guide.md); errors and traps in [docs/troubleshooting.md](docs/troubleshooting.md).
