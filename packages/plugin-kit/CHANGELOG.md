# @softistx/plugin-kit

## 0.1.0

### Minor Changes

- [#30](https://github.com/softistx/alxia-plugins/pull/30) [`b8dcfad`](https://github.com/softistx/alxia-plugins/commit/b8dcfadde444b110234663063cbbc86e3c9aaa2f) Thanks [@SteveGT96](https://github.com/SteveGT96)! - First release: the `UiPlugin` manifest (`mocks` optional) with `defineUiPlugin` and `menuFor`, `mergeLocales` and `LocaleCollisionError`, `mergeMockHandlers` and `seedMocks`, `pluginHostContext` for the BFF host, `host-stub.graphqls`, the `./routes` subpath with `pluginRoute` (it reads `node:fs`, so the main entry stays browser-safe), and the `./test-host` subpath (`createTestHost` on an in-memory replica set in `perOrganization` or `single` mode, with `graphql`, `subscribe`, `emit`, `drain`, `sentMails` and a settable clock).
  
  The package ships its guide, troubleshooting and roadmap in `docs/`.
