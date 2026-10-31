import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

export interface PluginRouteOptions {
	/** The React Router app directory. Default `<cwd>/app`, where `react-router.config.ts` puts it. */
	readonly appDirectory?: string;
}

function packageOf(specifier: string): { name: string; subpath: string } {
	const parts = specifier.split('/');
	const size = specifier.startsWith('@') ? 2 : 1;
	if (parts.length <= size) {
		throw new Error(
			`pluginRoute("${specifier}"): expected "<package>/<route module>", e.g. "@softistx/x-ui/routes/feed"`,
		);
	}
	return {
		name: parts.slice(0, size).join('/'),
		subpath: `./${parts.slice(size).join('/')}`,
	};
}

type Exports = string | { [condition: string]: Exports } | undefined;

/** The file an `exports` entry names for a bundler/Node ESM import, or undefined. */
function target(entry: Exports): string | undefined {
	if (typeof entry === 'string') return entry;
	if (!entry) return undefined;
	for (const condition of ['import', 'default']) {
		const found = target(entry[condition]);
		if (found) return found;
	}
	return undefined;
}

function resolveExport(
	manifest: { exports?: Record<string, Exports> },
	subpath: string,
): string | undefined {
	const map = manifest.exports;
	if (!map) return subpath;
	if (subpath in map) return target(map[subpath]);
	// A pattern such as "./routes/*": "./dist/routes/*.js".
	for (const [key, value] of Object.entries(map)) {
		const star = key.indexOf('*');
		if (star < 0) continue;
		const head = key.slice(0, star);
		const tail = key.slice(star + 1);
		if (
			subpath.startsWith(head) &&
			subpath.endsWith(tail) &&
			subpath.length >= key.length - 1
		) {
			const matched = subpath.slice(head.length, subpath.length - tail.length);
			return target(value)?.replace('*', matched);
		}
	}
	return undefined;
}

/**
 * The path of a plugin's route module, for a host's `routes.ts`, relative to
 * the app directory as React Router's `route()` expects:
 *
 * ```ts
 * route('feed', pluginRoute('@softistx/notifications-ui/routes/feed'))
 * ```
 *
 * The module ships as compiled ESM, so the specifier is resolved through the
 * package's `exports` (`./routes/feed` -> `./dist/routes/feed.js`) from the
 * app's `node_modules`. The result looks like
 * `../node_modules/@softistx/notifications-ui/dist/routes/feed.js`. Throws
 * when the package, the export or the file is missing, at build time, not on
 * the first request.
 */
export function pluginRoute(
	pkgFile: string,
	options: PluginRouteOptions = {},
): string {
	const appDirectory = options.appDirectory ?? join(process.cwd(), 'app');
	const { name, subpath } = packageOf(pkgFile);

	// The nearest node_modules/<name> walking up from the app directory.
	for (let dir = appDirectory; ; dir = dirname(dir)) {
		const root = join(dir, 'node_modules', name);
		if (existsSync(join(root, 'package.json'))) {
			const manifest = JSON.parse(
				readFileSync(join(root, 'package.json'), 'utf8'),
			);
			const file = resolveExport(manifest, subpath);
			if (!file) {
				throw new Error(
					`pluginRoute("${pkgFile}"): ${name} has no export "${subpath}"`,
				);
			}
			const absolute = join(root, file);
			if (!existsSync(absolute)) {
				throw new Error(
					`pluginRoute("${pkgFile}"): ${absolute} does not exist; was ${name} built?`,
				);
			}
			// The real path: Vite resolves symlinks (a workspace link, `bun link`), and
			// the route's manifest key must be the path of the chunk it emits.
			const from = existsSync(appDirectory)
				? realpathSync(appDirectory)
				: appDirectory;
			return relative(from, realpathSync(absolute)).split('\\').join('/');
		}
		if (dirname(dir) === dir) break;
	}
	throw new Error(
		`pluginRoute("${pkgFile}"): ${name} is not installed above ${appDirectory}`,
	);
}
