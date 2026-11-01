#!/usr/bin/env bun
/**
 * Runs one script in every package, a package only once every sibling it
 * names has run it, so a build never starts before the declarations it
 * imports exist. Packages of one wave run in parallel.
 *
 *   bun run scripts/workspace.ts build
 */
import { $ } from 'bun';
import { readPackages, waves } from './packages';

async function main(script: string): Promise<void> {
	const packages = (await readPackages()).filter((p) => p.scripts[script]);
	for (const wave of waves(packages)) {
		const results = await Promise.all(
			wave.map(async (pkg) => {
				console.log(`> ${pkg.name} ${script}`);
				const run = await $`bun run ${script}`.cwd(pkg.dir).nothrow();
				return { pkg, code: run.exitCode };
			}),
		);
		const failed = results.filter((r) => r.code !== 0);
		if (failed.length > 0) {
			console.error(
				`${script} failed in: ${failed.map((r) => r.pkg.name).join(', ')}`,
			);
			process.exit(1);
		}
	}
}

if (import.meta.main) {
	const script = process.argv[2];
	if (!script) {
		console.error('usage: bun run scripts/workspace.ts <script>');
		process.exit(2);
	}
	await main(script);
}
