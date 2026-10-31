import { describe, expect, test } from 'bun:test';
import { liveStream, SKIP } from './realtime';

/** A source fed by hand that records `return()` and ends a pending `next()` when it is called. */
function fakeSource<T>() {
	const queue: T[] = [];
	let waiting: ((r: IteratorResult<T>) => void) | undefined;
	const state = { returns: 0, nexts: 0 };
	const source: AsyncIterator<T> = {
		next() {
			state.nexts++;
			const value = queue.shift();
			if (value !== undefined) {
				return Promise.resolve({ done: false, value });
			}
			return new Promise((resolve) => {
				waiting = resolve;
			});
		},
		return() {
			state.returns++;
			waiting?.({ done: true, value: undefined });
			return Promise.resolve({ done: true, value: undefined });
		},
	};
	return {
		source,
		state,
		push(value: T) {
			if (waiting) {
				const resolve = waiting;
				waiting = undefined;
				resolve({ done: false, value });
			} else queue.push(value);
		},
	};
}

describe('liveStream', () => {
	test('return() ends the source while a next() is pending', async () => {
		const fake = fakeSource<number>();
		const stream = liveStream(fake.source, async (n) => n);
		const pending = stream.next();
		await stream.return?.();
		expect(fake.state.returns).toBe(1);
		expect((await pending).done).toBe(true);
	});

	test('return() before the first next() still ends the source', async () => {
		const fake = fakeSource<number>();
		const stream = liveStream(
			fake.source,
			async (n) => n,
			async () => 0,
		);
		await stream.return?.();
		expect(fake.state.returns).toBe(1);
		expect(fake.state.nexts).toBe(0);
	});

	test('a failing initial() rejects the first next(); the stream can still be ended', async () => {
		const fake = fakeSource<number>();
		const stream = liveStream(
			fake.source,
			async (n) => n,
			async () => {
				throw new Error('count failed');
			},
		);
		await expect(stream.next()).rejects.toThrow('count failed');
		await stream.return?.();
		expect(fake.state.returns).toBe(1);
	});

	test('the source is read while initial() runs, and SKIP drops a change', async () => {
		const fake = fakeSource<number>();
		const stream = liveStream(
			fake.source,
			async (n) => (n % 2 === 0 ? SKIP : n),
			async () => 100,
		);
		expect((await stream.next()).value).toBe(100);
		expect(fake.state.nexts).toBe(1);
		fake.push(2);
		fake.push(3);
		expect((await stream.next()).value).toBe(3);
		await stream.return?.();
	});
});
