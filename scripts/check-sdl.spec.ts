import { expect, test } from 'bun:test';
import { mergeProblems, STUB } from './check-sdl';

const stub = await Bun.file(STUB).text();
const notes = {
	label: 'notes.graphqls',
	sdl: 'type Notification implements Node { id: ID! at: DateTime! }\nextend type Query { notifications: [Notification!]! }',
};

test('a plugin that extends the stub merges', () => {
	expect(mergeProblems(stub, [notes])).toEqual([]);
});

test('a plugin type that collides with a host type fails', () => {
	const problems = mergeProblems(stub, [
		{ label: 'bad.graphqls', sdl: 'type Query { x: Int }' },
	]);
	expect(problems.join()).toContain('bad.graphqls');
});

test('two plugins defining the same type collide', () => {
	const other = { ...notes, label: 'other.graphqls' };
	expect(mergeProblems(stub, [notes, other]).join()).toContain(
		'other.graphqls',
	);
});
