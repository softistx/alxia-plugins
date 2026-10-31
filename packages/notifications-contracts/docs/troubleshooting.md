# Troubleshooting

Each entry is headed by the message you will see.

## `Cannot find module 'bun:test'`

**When**: you import `@softistx/notifications-contracts/testing` from
application code, or run the spec with Node or another runner.
**Why**: the `/testing` subpath uses `bun:test` for `describeRecipients`.
**Fix**: import it only in spec files run by `bun test`. For a `Recipients` in
non-Bun code, write a small object that satisfies the `Recipients` type.

## `Recipients > never returns a user of another tenant` fails (`Expected: [] Received: [...]`)

**When**: `describeRecipients` runs against your implementation.
**Why**: `contactsOf` looks users up by id only. The seed stored the `foreign`
contact under another tenant and the lookup ignored `scope.tenant.id`.
**Fix**: filter on the scope's tenant in the query.

```ts
const users = await db.collection('users').find({ _id: { $in: ids }, tenantId: scope.tenant.id });
```

## `Recipients > returns one contact per user, whatever the order or repeats of the ids` fails

**When**: your implementation returns a contact once per id given.
**Why**: the same id appears twice in the input and the output is not
deduplicated.
**Fix**: deduplicate the ids first: `[...new Set(userIds)]`.

## `Recipients > returns an inactive user, flagged inactive` fails

**When**: your query filters out disabled users.
**Why**: the port returns inactive users with `active: false`; the plugin
decides to skip them.
**Fix**: drop the filter and map the disabled state to `active`.

## `Recipients > has no email for a user without an address` fails

**When**: the contact carries `email: ''` or `null`.
**Why**: a missing address must be `undefined` so no mail is attempted.
**Fix**: map an empty or null address to `undefined` (omit the key).

## `Type "Notification" already exists in the schema. It cannot also be defined in this type definition.`

**When**: you merge `notifications.graphqls` into a host schema.
**Why**: the host already defines a type with a plugin name, or the SDL is
added twice (two globs matching the same file).
**Fix**: rename the host type (plugin types all start with `Notification`)
and list the SDL file once.

## `Field "Query.notifications" can only be defined once.`

**When**: the host schema already has a field the plugin extends.
**Why**: `notifications`, `notificationUnreadCount`, `notificationPreferences`,
the four mutations, `notificationAdded` and `notificationUnreadCountChanged` are reserved by the plugin.
**Fix**: remove or rename the host field.

## `Unknown type "DateTime".` (or `"Node"`)

**When**: you build or generate code from `notifications.graphqls` alone.
**Why**: the SDL assumes the host provides `DateTime`, `ID` and `Node`.
**Fix**: add `@softistx/plugin-kit/host-stub.graphqls` to the schema list for
codegen; a real host already has these types.

## `Cannot extend type "Subscription" because it is not defined.`

**When**: the host schema has no `Subscription` type.
**Why**: the SDL uses `extend type Subscription`.
**Fix**: declare a `type Subscription` in the host (it may hold a single
placeholder field).
