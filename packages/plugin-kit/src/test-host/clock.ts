/** A clock a spec moves by hand. The host stamps events and `emit()` with it. */
export interface TestClock {
	now(): Date;
	set(date: Date | string | number): void;
	advance(ms: number): void;
}

export const START = '2026-01-01T00:00:00.000Z';

export function createClock(start: Date | string | number = START): TestClock {
	let current = new Date(start).getTime();
	return {
		now: () => new Date(current),
		set(date) {
			current = new Date(date).getTime();
		},
		advance(ms) {
			current += ms;
		},
	};
}
