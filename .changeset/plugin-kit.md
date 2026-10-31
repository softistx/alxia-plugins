---
'@softistx/plugin-kit': minor
---

First release: the `UiPlugin` manifest (`mocks` optional) with `defineUiPlugin` and `menuFor`, `mergeLocales` and `LocaleCollisionError`, `mergeMockHandlers` and `seedMocks`, `pluginHostContext` for the BFF host, `host-stub.graphqls`, the `./routes` subpath with `pluginRoute` (it reads `node:fs`, so the main entry stays browser-safe), and the `./test-host` subpath (`createTestHost` on an in-memory replica set in `perOrganization` or `single` mode, with `graphql`, `subscribe`, `emit`, `drain`, `sentMails` and a settable clock).

The package ships its guide, troubleshooting and roadmap in `docs/`.
