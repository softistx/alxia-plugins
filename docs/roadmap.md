# Roadmap

What the alxia plugins give a host application, by stage. Plan:
[plans/alxia-plugins-v1.md](plans/alxia-plugins-v1.md). Tracking: #7.

## Not planned

- **All plugin work.** Abandoned on 2026-10-31 (owner): the plugin architecture
  diverges from the alxia apps; `@softistx/*` 0.1.0 deprecated, repository
  archived. Dropped: notifications in the hosts (schoolz-api#282,
  schoolz-ui#541, operix-api#140, operix-ui#131), the invoicing plugin, a
  public `@alxia/plugins`.
- **Not affected**: the `@alxia/*` kernel stays, and its adoption by the hosts
  (operix-api #54, #139; schoolz-api #280, #281) and kernel phase 2 continue,
  tracked in softistx/alxia. schoolz's one database per school shipped
  (schoolz-api#302).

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
- **Plugin workspace and `@softistx/plugin-kit`** (#1): the UI manifest, the
  route helper, i18n and mock merges, a test host. `@softistx/plugin-kit` 0.1.0.
- **Notifications v1 (deprecated)** (#2–#6): an in-app feed with a live unread count, queued
  mail with one-click unsubscribe, preferences per user and type, `notify()` for
  direct sends, and rules the host declares on its events.
  `@softistx/notifications-contracts` 0.1.0, `@softistx/notifications-api` 0.1.0,
  `@softistx/notifications-ui` 0.1.0 (with `@softistx/plugin-kit` 0.1.0).
