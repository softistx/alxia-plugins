# alxia-plugins

Business plugins (notifications first; invoicing, inventory, messaging and projects later) that alxia applications mount as npm packages: an API module on the `@alxia/*` kernel and a UI module composed into the host's routes.

Private. Packages are published to GitHub Packages as `@softistx/<plugin>-api`, `-ui` and `-contracts`.

The plan: [docs/plans/alxia-plugins-v1.md](docs/plans/alxia-plugins-v1.md).

- [Writing a plugin](packages/plugin-kit/docs/guide.md): setup, release, the UI manifest, route modules, the test host.
- [`@softistx/notifications-contracts`](packages/notifications-contracts/README.md): the notifications types, `Recipients` port, event and SDL.
- [Roadmap](docs/roadmap.md).
