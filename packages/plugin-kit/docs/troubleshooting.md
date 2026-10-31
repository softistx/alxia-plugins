# Troubleshooting

Each entry is headed by the message you will see.

## `plugin "<namespace>" collides with the host's <locale> translations at: <keys>`

Thrown as `LocaleCollisionError` when the plugins' translations are merged into
the host's. It happens when the host already has a key under the plugin's
namespace, or two plugins share a name. The plugin's messages live under its own
name, so the host (or the other plugin) must not use that name. Rename the host's
key; the error's `locale`, `namespace` and `keys` fields say where.

```ts
try {
  mergeLocales(hostMessages, plugins);
} catch (error) {
  if (error instanceof LocaleCollisionError) console.error(error.namespace, error.keys);
  throw error;
}
```

## `@softistx/plugin-kit: schema/host-stub.graphqls not found`

`hostStubSdl` reads the package's `schema/host-stub.graphqls` at import time and
looks for it in each parent directory of the built file. It fails when the
package was copied or bundled without its `schema` folder. Import it from the
installed package rather than bundling it, or keep `node_modules/@softistx/plugin-kit/schema`
in the image.

## `pluginRoute("<specifier>"): expected "<package>/<route module>", e.g. "@softistx/x-ui/routes/feed"`

The specifier has only a package name. Add the route module's subpath:
`pluginRoute('@softistx/notifications-ui/routes/feed')`.

## `pluginRoute("<specifier>"): <package> has no export "<subpath>"`

The package's `exports` map has no such subpath. Check the name against the
plugin's documented route modules.

## `pluginRoute("<specifier>"): <path> does not exist; was <package> built?`

The export exists in `package.json` but the file is missing, usually in a
workspace link that has not been built. Run the package's build first.

## `pluginRoute("<specifier>"): <package> is not installed above <directory>`

The package was not found in any `node_modules` above the app directory. Install
it, and run `pluginRoute` from the host's app directory.

## `unknown organisation "<slug>"; this host has: <slugs>`

A test-host call (`graphql`, `subscribe`, `emit`, `drain`) named an `org` the
test host did not create. Pass one of the listed slugs, or set `orgs` when
creating the host.

## `a single-tenant test host has exactly one organisation`

`mode: 'single'` was given an `orgs` list that is not exactly one slug. Pass one
slug, or use `mode: 'perOrganization'`.

## `organisation "<slug>" did not provision`

The test host could not set up that organisation's database. Check that the
modules you passed provision without errors; the cause is usually a failing
module `init`.
