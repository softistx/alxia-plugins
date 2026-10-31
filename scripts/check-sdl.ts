#!/usr/bin/env bun
/**
 * The SDL merge check: every plugin's `packages/*\/schema/*.graphqls` is merged
 * with plugin-kit's `host-stub.graphqls`, each package on its own and then all
 * together, and the run fails on a collision (a type two sources define, a
 * field an `extend` repeats) or on any schema error. The plugin SDL only uses
 * `extend type Query|Mutation|Subscription` and its own types; the stub is the
 * rest of what it may assume of the host.
 */
import { join } from 'node:path';
import {
	assertValidSchema,
	buildASTSchema,
	extendSchema,
	type GraphQLSchema,
	parse,
} from 'graphql';
import { ROOT } from './packages';

export const STUB = join(ROOT, 'packages/plugin-kit/schema/host-stub.graphqls');

export interface SdlSource {
	readonly label: string;
	readonly sdl: string;
}

/** Merges `sources` onto the stub; returns the problems, empty when they merge. */
export function mergeProblems(stub: string, sources: SdlSource[]): string[] {
	const problems: string[] = [];
	const base = (): GraphQLSchema => buildASTSchema(parse(stub));
	const extend = (schema: GraphQLSchema, source: SdlSource): GraphQLSchema => {
		try {
			const merged = extendSchema(schema, parse(source.sdl));
			assertValidSchema(merged);
			return merged;
		} catch (error) {
			problems.push(`${source.label}: ${(error as Error).message}`);
			return schema;
		}
	};
	// Each source against the stub alone: it must stand without its siblings.
	for (const source of sources) extend(base(), source);
	// Then all of them, which is what a host with several plugins builds.
	let all = base();
	for (const source of sources) all = extend(all, source);
	return [...new Set(problems)];
}

async function main(): Promise<void> {
	const sources: SdlSource[] = [];
	for (const rel of [
		...new Bun.Glob('packages/*/schema/*.graphqls').scanSync(ROOT),
	].sort()) {
		if (join(ROOT, rel) === STUB) continue;
		sources.push({ label: rel, sdl: await Bun.file(join(ROOT, rel)).text() });
	}
	const problems = mergeProblems(await Bun.file(STUB).text(), sources);
	if (problems.length > 0) {
		console.error('SDL merge check failed:');
		for (const problem of problems) console.error(`  ${problem}`);
		process.exit(1);
	}
	console.log(
		`SDL merge check: ${sources.length} plugin file(s) merge with the host stub.`,
	);
}

if (import.meta.main) {
	await main();
}
