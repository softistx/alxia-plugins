# Roadmap

What the alxia plugins give a host application, by stage. Plan:
[plans/alxia-plugins-v1.md](plans/alxia-plugins-v1.md). Tracking: #7.

## Now

- **schoolz moves to one database per school** (schoolz-api#279).
- **Plugin workspace and `@softistx/plugin-kit`** (#1): the UI manifest, the
  route helper, i18n and mock merges, a test host, publishing to GitHub
  Packages.
- **Kernel adoption by the hosts**: operix-api (#54, #139), then
  schoolz-api (#280, #281).

## Next

- **`@softistx/notifications-contracts`** (#2): the types, the `Recipients` port with
  its conformance suite, the plugin's event and the GraphQL SDL.

- **Notifications v1** (#2–#6): an in-app feed with a live unread count,
  queued mail with one-click unsubscribe, preferences per user and type,
  `notify()` for direct sends, and rules the host declares on its events.

## Later

- **Notifications in the hosts**: schoolz first (schoolz-api#282,
  schoolz-ui#541), then operix (operix-api#140, operix-ui#131).
- **Kernel phase 2** with the invoicing plugin: numbering, organisation
  settings, `defineDocument`.
- A public `@alxia/plugins` for the UI manifest and route helper, once a
  second plugin exists.

## Not planned (v1)

- Runtime plugin loading or a marketplace.
- Push notifications and digests (notifications v2).
- Event delivery across applications.

## Shipped

- **Shared kernel** (`@alxia/modules`, `@alxia/tenancy`, `@alxia/access`,
  `@alxia/events`, in softistx/alxia): modules a host composes, one database
  per organisation (or a single database for a single-tenant host),
  permissions and guards, events with a transactional outbox. Every plugin
  builds on it. softistx/alxia#472. `@alxia/modules` 0.1.0,
  `@alxia/tenancy` 0.1.0, `@alxia/access` 0.1.0, `@alxia/events` 0.1.0.
