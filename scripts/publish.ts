#!/usr/bin/env bun
/**
 * Publishes every package whose current version is not on the registry yet,
 * in dependency order, with `bun publish`.
 *
 * Same pattern as softistx/alxia's `scripts/publish.ts`: `changeset version`
 * only versions and writes changelogs; the publish is ours because `bun
 * publish` is what rewrites `workspace:*` into a real version, and the
 * lockfile is Bun's.
 *
 * The registry is GitHub Packages. Each package's `publishConfig.registry`
 * names it; credentials come from `bunfig.toml`, which reads `$GITHUB_TOKEN`
 * (the workflow token in CI, `packages: write`). Nothing is written to
 * `~/.npmrc`.
 *
 * Output: every published package prints `New tag: <name>@<version>` and,
 * when `$CHANGESETS_OUTPUT` is set, appends one NDJSON `git-tag` event for
 * `changesets/action@v2`. The tag is created here, because the action pushes
 * it straight after.
 */

import { appendFile } from 'node:fs/promises';
import { $ } from 'bun';
import { ROOT, readPackages as readWorkspace, waves } from './packages';

const REGISTRY = 'https://npm.pkg.github.com';

/** One NDJSON event `changesets/action@v2` reads from `$CHANGESETS_OUTPUT`. */
export function changesetsGitTagEvent(
	packageName: string,
	tag: string,
): string {
	return `${JSON.stringify({ type: 'git-tag', tag, packageName })}\n`;
}

/** The public packages, dependencies first. */
export async function inPublishOrder() {
	const packages = (await readWorkspace()).filter((p) => !p.private);
	return waves(packages).flat();
}

/**
 * Already on the registry at this exact version? Then there is nothing to do.
 *
 * Reads the packument: GitHub Packages answers 405 on the per-version path
 * (`/<name>/<version>`), and 404 on the packument of a package never published.
 */
export async function isPublished(
	name: string,
	version: string,
): Promise<boolean> {
	const token = process.env.GITHUB_TOKEN;
	const res = await fetch(`${REGISTRY}/${name.replace('/', '%2F')}`, {
		headers: {
			accept: 'application/json',
			...(token ? { authorization: `Bearer ${token}` } : {}),
		},
	}).catch((error: unknown) => {
		throw new Error(`could not reach the registry for ${name}@${version}`, {
			cause: error,
		});
	});
	// 404 means not published. Anything else but 200 is not a safe "no": a 401
	// would make every package look unpublished and fail at publish instead.
	if (res.status === 404) return false;
	if (res.status !== 200) {
		throw new Error(
			`registry answered ${res.status} for ${name}@${version}: check $GITHUB_TOKEN (packages: read)`,
		);
	}
	const packument = (await res.json()) as {
		versions?: Record<string, unknown>;
	};
	return version in (packument.versions ?? {});
}

async function main(): Promise<void> {
	const packages = await inPublishOrder();
	const changesetsOutput = process.env.CHANGESETS_OUTPUT;
	let published = 0;
	let failed = 0;

	for (const pkg of packages) {
		if (await isPublished(pkg.name, pkg.version)) {
			console.log(`  skip      ${pkg.name}@${pkg.version} (already published)`);
			continue;
		}
		const result = await $`bun publish`.cwd(pkg.dir).quiet().nothrow();
		if (result.exitCode === 0) {
			published++;
			console.log(`  published ${pkg.name}@${pkg.version}`);
			const tag = `${pkg.name}@${pkg.version}`;
			const tagged = await $`git tag --force ${tag}`
				.cwd(ROOT)
				.quiet()
				.nothrow();
			if (tagged.exitCode !== 0) {
				console.error(`  warning   could not tag ${tag}`);
			}
			console.log(`New tag: ${tag}`);
			if (changesetsOutput) {
				await appendFile(
					changesetsOutput,
					changesetsGitTagEvent(pkg.name, tag),
				);
			}
		} else {
			failed++;
			console.error(`  FAILED    ${pkg.name}@${pkg.version}`);
			console.error(
				`${result.stdout}${result.stderr}`
					.trim()
					.split('\n')
					.map((l) => `            ${l}`)
					.join('\n'),
			);
		}
	}

	console.log(
		`\n${published} published, ${failed} failed, ` +
			`${packages.length - published - failed} already up to date.`,
	);
	if (failed > 0) process.exit(1);
}

if (import.meta.main) {
	await main();
}
