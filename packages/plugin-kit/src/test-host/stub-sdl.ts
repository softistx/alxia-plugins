import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The package's own `schema/host-stub.graphqls`, wherever the build put this file. */
function readStub(): string {
	for (
		let dir = dirname(fileURLToPath(import.meta.url));
		dirname(dir) !== dir;
		dir = dirname(dir)
	) {
		const file = join(dir, 'schema', 'host-stub.graphqls');
		if (existsSync(file)) return readFileSync(file, 'utf8');
	}
	throw new Error('@softistx/plugin-kit: schema/host-stub.graphqls not found');
}

/** `host-stub.graphqls`, the SDL the plugin assumes its host provides. */
export const hostStubSdl: string = readStub();
