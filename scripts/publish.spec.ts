import { expect, test } from 'bun:test';
import { waves } from './packages';
import { changesetsGitTagEvent } from './publish';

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
