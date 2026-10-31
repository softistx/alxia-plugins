import { join } from 'node:path';

export const ROOT = new URL('..', import.meta.url).pathname.replace(/\/$/, '');

/** The fields of a package.json these scripts read. */
interface PackageJson {
	name: string;
	version: string;
	private?: boolean;
	scripts?: Record<string, string>;
	dependencies?: Record<string, string>;
	devDependencies?: Record<string, string>;
	peerDependencies?: Record<string, string>;
	optionalDependencies?: Record<string, string>;
}

export interface WorkspacePackage {
	readonly name: string;
	readonly version: string;
	readonly dir: string;
	readonly private: boolean;
	readonly scripts: Readonly<Record<string, string>>;
	/** Sibling packages named in any dependency field. */
	readonly needs: readonly string[];
}

const FIELDS = [
	'dependencies',
	'devDependencies',
	'peerDependencies',
	'optionalDependencies',
] as const;

/** Every `packages/*` member, in a stable order, with the siblings it names. */
export async function readPackages(): Promise<WorkspacePackage[]> {
	const manifests: Array<{ rel: string; json: PackageJson }> = [];
	for (const rel of [
		...new Bun.Glob('packages/*/package.json').scanSync(ROOT),
	].sort()) {
		// Safe: a workspace manifest has the fields of PackageJson.
		manifests.push({
			rel,
			json: (await Bun.file(join(ROOT, rel)).json()) as PackageJson,
		});
	}
	const names = new Set(manifests.map((m) => m.json.name));
	return manifests.map(({ rel, json }) => ({
		name: json.name,
		version: json.version,
		dir: join(ROOT, rel.replace(/\/package\.json$/, '')),
		private: json.private === true,
		scripts: json.scripts ?? {},
		needs: [
			...new Set(
				FIELDS.flatMap((field) => Object.keys(json[field] ?? {})).filter(
					(dep) => names.has(dep),
				),
			),
		],
	}));
}

/** The packages in waves: each wave needs only those before it. */
export function waves<T extends { name: string; needs: readonly string[] }>(
	nodes: readonly T[],
): T[][] {
	const names = new Set(nodes.map((node) => node.name));
	const done = new Set<string>();
	let left = [...nodes];
	const result: T[][] = [];
	while (left.length > 0) {
		const ready = left.filter((node) =>
			node.needs.every((need) => !names.has(need) || done.has(need)),
		);
		if (ready.length === 0) {
			throw new Error(
				`dependency cycle between: ${left.map((n) => n.name).join(', ')}`,
			);
		}
		for (const node of ready) done.add(node.name);
		left = left.filter((node) => !ready.includes(node));
		result.push(ready);
	}
	return result;
}
