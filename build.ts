/**
 * The build for every package: `bun run ../../build.ts` from a package
 * directory. JavaScript from `Bun.build` (ESM, dependencies external, so a
 * consumer never gets a second copy of a class), declarations from `tsc`
 * against the package's `tsconfig.build.json`. Entry points come from the
 * package's `alxia.entrypoints`.
 */
import { rm } from 'node:fs/promises';
import { $ } from 'bun';

const pkg = await Bun.file('package.json').json();
const entrypoints: string[] = pkg.alxia?.entrypoints ?? ['src/index.ts'];

await rm('dist', { recursive: true, force: true });

const result = await Bun.build({
	entrypoints,
	outdir: 'dist',
	root: 'src',
	target: 'node',
	format: 'esm',
	packages: 'external',
	// Production JSX runtime: a library never ships `jsxDEV` calls.
	jsx: { runtime: 'automatic', importSource: 'react', development: false },
	splitting: true,
	sourcemap: 'linked',
	naming: { entry: '[dir]/[name].[ext]', chunk: 'chunks/[name]-[hash].[ext]' },
});
if (!result.success) {
	console.error(`${pkg.name}: build failed`);
	for (const log of result.logs) console.error(log);
	process.exit(1);
}

const tsc = await $`tsc -p tsconfig.build.json --emitDeclarationOnly`
	.quiet()
	.nothrow();
if (tsc.exitCode !== 0) {
	console.error(`${pkg.name}: declarations failed`);
	console.error(tsc.stdout.toString(), tsc.stderr.toString());
	process.exit(1);
}
