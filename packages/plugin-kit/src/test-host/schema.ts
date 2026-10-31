import type { Module } from '@alxia/modules';
import { typeDefsOf } from '@alxia/modules';
import { makeExecutableSchema } from '@graphql-tools/schema';
import { hostStubSdl } from './stub-sdl';

/** The executable schema: the host stub SDL, then each module's SDL and resolvers. */
export function buildSchema(
	modules: readonly Module[],
	extraTypeDefs: readonly string[] = [],
) {
	const resolvers: Record<string, Record<string, unknown>> = {};
	for (const module of modules) {
		for (const [type, fields] of Object.entries(module.resolvers ?? {})) {
			// Safe: a module's resolvers are a record of fields per type.
			resolvers[type] = { ...resolvers[type], ...(fields as object) };
		}
	}
	return makeExecutableSchema({
		typeDefs: [hostStubSdl, ...extraTypeDefs, ...typeDefsOf(modules as never)],
		resolvers: resolvers as never,
	});
}
