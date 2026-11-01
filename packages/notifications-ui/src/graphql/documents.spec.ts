import { readFileSync } from 'node:fs';
import {
	buildASTSchema,
	extendSchema,
	type GraphQLSchema,
	parse,
	validate,
} from 'graphql';
import { describe, expect, it } from 'vitest';
import * as documents from './documents';

const sdl = (specifier: string) =>
	readFileSync(new URL(import.meta.resolve(specifier)), 'utf8');

/** The schema plugin codegen sees: the host stub plus the plugin's SDL. */
const schema: GraphQLSchema = extendSchema(
	buildASTSchema(parse(sdl('@softistx/plugin-kit/host-stub.graphqls'))),
	parse(sdl('@softistx/notifications-contracts/schema/notifications.graphqls')),
);

const texts = Object.entries(documents as Record<string, unknown>).flatMap(
	([name, value]) =>
		typeof value === 'string' ? [[name, value] as const] : [],
);

describe('GraphQL documents', () => {
	it('finds the documents', () => {
		expect(texts.length).toBeGreaterThanOrEqual(8);
	});

	for (const [name, text] of texts) {
		it(`${name} is valid against the host stub and the contracts SDL`, () => {
			expect(validate(schema, parse(text)).map((e) => e.message)).toEqual([]);
		});
	}
});
