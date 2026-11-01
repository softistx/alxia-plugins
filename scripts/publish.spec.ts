import { afterEach, expect, test } from 'bun:test';
import { waves } from './packages';
import { changesetsGitTagEvent, isPublished } from './publish';

test('a dependency is published before its dependent', () => {
	const order = waves([
		{ name: '@softistx/b', needs: ['@softistx/a'] },
		{ name: '@softistx/a', needs: [] },
	]).flat();
	expect(order.map((p) => p.name)).toEqual(['@softistx/a', '@softistx/b']);
});

test('a dependency cycle is refused', () => {
	expect(() =>
		waves([
			{ name: 'a', needs: ['b'] },
			{ name: 'b', needs: ['a'] },
		]),
	).toThrow('dependency cycle');
});

test('the git-tag event is one NDJSON line', () => {
	expect(changesetsGitTagEvent('@softistx/a', '@softistx/a@0.0.1')).toBe(
		'{"type":"git-tag","tag":"@softistx/a@0.0.1","packageName":"@softistx/a"}\n',
	);
});

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});

function answer(status: number, body?: unknown): string[] {
	const urls: string[] = [];
	globalThis.fetch = (async (url: string) => {
		urls.push(url);
		return new Response(body === undefined ? null : JSON.stringify(body), {
			status,
		});
	}) as unknown as typeof fetch;
	return urls;
}

test('a package the registry does not know is not published', async () => {
	const urls = answer(404);
	expect(await isPublished('@softistx/a', '0.1.0')).toBe(false);
	expect(urls).toEqual(['https://npm.pkg.github.com/@softistx%2Fa']);
});

test('a version listed in the packument is published', async () => {
	answer(200, { versions: { '0.1.0': {} } });
	expect(await isPublished('@softistx/a', '0.1.0')).toBe(true);
});

test('a version missing from the packument is not published', async () => {
	answer(200, { versions: { '0.0.9': {} } });
	expect(await isPublished('@softistx/a', '0.1.0')).toBe(false);
});

test('any other status is refused, not read as "not published"', async () => {
	answer(405);
	await expect(isPublished('@softistx/a', '0.1.0')).rejects.toThrow(
		'registry answered 405',
	);
});
