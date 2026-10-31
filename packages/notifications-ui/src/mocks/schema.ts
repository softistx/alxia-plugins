import { loadSdl } from '@nxgt/msw-graphql/sdl';
import { buildASTSchema, extendSchema, parse } from 'graphql';

/** The file a package's `exports` names, for Node and Bun; none in a browser, where Vite reads `?raw`. */
function fileOf(specifier: string): { file: URL } | Record<string, never> {
	try {
		return { file: new URL(import.meta.resolve(specifier)) };
	} catch {
		return {};
	}
}

/**
 * The SDL the mocks answer: the host stub (`DateTime`, `Node`, the root
 * types) plus the plugin's own, both read from the packages that ship them.
 * Vite reads the `?raw` imports (dev server and builds); Node and Bun read
 * the files the packages' `exports` name.
 */
export async function loadMockSchema() {
	const stub = '@softistx/plugin-kit/host-stub.graphqls';
	const contracts =
		'@softistx/notifications-contracts/schema/notifications.graphqls';
	const [stubSdl, contractsSdl] = await Promise.all([
		loadSdl({
			vite: () => import('@softistx/plugin-kit/host-stub.graphqls?raw'),
			...fileOf(stub),
		}),
		loadSdl({
			vite: () =>
				import(
					'@softistx/notifications-contracts/schema/notifications.graphqls?raw'
				),
			...fileOf(contracts),
		}),
	]);
	return extendSchema(buildASTSchema(parse(stubSdl)), parse(contractsSdl));
}
