import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { VALID_UNSUBSCRIBE_TOKEN } from '../mocks';
import { api, contextOf, fakeHost, seed } from '../test/host';
import { loadBell, markBell } from './bell';
import { loadFeed, markFeed, PAGE_SIZE } from './feed';
import { loadPreferences, setPreference } from './preferences';
import { hasToken, unsubscribe } from './unsubscribe';

beforeAll(() => api.listen({ onUnhandledRequest: 'error' }));
afterAll(() => api.close());
beforeEach(() => seed());

const get = (path: string) => new Request(`https://app.test${path}`);
const post = (path: string, fields: Record<string, string | string[]>) => {
	const body = new FormData();
	for (const [key, value] of Object.entries(fields)) {
		for (const one of [value].flat()) body.append(key, one);
	}
	return new Request(`https://app.test${path}`, { method: 'POST', body });
};

describe('feed loader', () => {
	it('returns the first page with the paging info and the unread count', async () => {
		const feed = await loadFeed({
			request: get('/feed'),
			context: contextOf(),
		});
		expect(feed.nodes).toHaveLength(PAGE_SIZE);
		expect(feed.pageInfo.hasNextPage).toBe(true);
		expect(feed.totalCount).toBe(45);
		expect(feed.unreadCount).toBe(30);
	});

	it('follows the after cursor of the URL', async () => {
		const first = await loadFeed({
			request: get('/feed'),
			context: contextOf(),
		});
		const second = await loadFeed({
			request: get(`/feed?after=${first.pageInfo.endCursor}`),
			context: contextOf(),
		});
		expect(second.nodes[0]?.id).not.toBe(first.nodes[0]?.id);
		expect(second.nodes).toHaveLength(PAGE_SIZE);
	});

	it('refuses an anonymous request with a 401', async () => {
		const context = contextOf(fakeHost({ session: null }));
		await expect(
			loadFeed({ request: get('/feed'), context }),
		).rejects.toMatchObject({
			init: { status: 401 },
		});
	});

	it('throws the API status when the operation fails', async () => {
		const context = contextOf(
			fakeHost({
				execute: async () => ({
					errors: [
						{ message: 'forbidden', extensions: { http: { status: 403 } } },
					],
				}),
			}),
		);
		await expect(
			loadFeed({ request: get('/feed'), context }),
		).rejects.toMatchObject({
			init: { status: 403 },
		});
	});
});

describe('feed action', () => {
	it('marks the given notifications read', async () => {
		const context = contextOf();
		const result = await markFeed({
			request: post('/feed', { intent: 'read', id: ['n45', 'n44'] }),
			context,
		});
		expect(result).toEqual({ ok: true, changed: 2 });
		expect(
			(await loadFeed({ request: get('/feed'), context })).unreadCount,
		).toBe(28);
	});

	it('marks everything read', async () => {
		const context = contextOf();
		const result = await markFeed({
			request: post('/feed', { intent: 'read-all' }),
			context,
		});
		expect(result).toEqual({ ok: true, changed: 30 });
	});

	it('answers a failure instead of throwing', async () => {
		const result = await markFeed({
			request: post('/feed', { intent: 'nope' }),
			context: contextOf(),
		});
		expect(result.ok).toBe(false);
	});
});

describe('bell', () => {
	it('lists the latest ten and the count', async () => {
		const bell = await loadBell({
			request: get('/bell'),
			context: contextOf(),
		});
		expect(bell).toMatchObject({ ok: true, unreadCount: 30 });
		expect(bell.ok && bell.nodes).toHaveLength(10);
	});

	it('never throws: a failure is { ok: false }', async () => {
		const context = contextOf(fakeHost({ session: null }));
		expect(await loadBell({ request: get('/bell'), context })).toEqual({
			ok: false,
		});
		expect(
			(
				await markBell({
					request: post('/bell', { intent: 'read-all' }),
					context,
				})
			).ok,
		).toBe(false);
	});
});

describe('preferences', () => {
	it('lists the types with their choice', async () => {
		const list = await loadPreferences({
			request: get('/p'),
			context: contextOf(),
		});
		expect(list.map((p) => p.type)).toEqual([
			'invoice-overdue',
			'comment-added',
			'export-ready',
		]);
	});

	it('saves a change', async () => {
		const result = await setPreference({
			request: post('/p', {
				type: 'comment-added',
				inApp: 'false',
				email: 'true',
			}),
			context: contextOf(),
		});
		expect(result).toMatchObject({
			ok: true,
			preference: { inApp: false, email: true },
		});
	});

	it('reports a mandatory type as a failure', async () => {
		const result = await setPreference({
			request: post('/p', {
				type: 'invoice-overdue',
				inApp: 'false',
				email: 'false',
			}),
			context: contextOf(),
		});
		expect(result).toMatchObject({ ok: false, type: 'invoice-overdue' });
	});
});

describe('unsubscribe', () => {
	const anonymous = () => contextOf(fakeHost({ session: null }));

	it('works without a session, with a valid token', async () => {
		const result = await unsubscribe({
			request: post(`/u?token=${VALID_UNSUBSCRIBE_TOKEN}`, {}),
			context: anonymous(),
		});
		expect(result).toEqual({ status: 'done' });
	});

	it('fails on a bad token and reports a missing one', async () => {
		expect(
			await unsubscribe({
				request: post('/u?token=bad', {}),
				context: anonymous(),
			}),
		).toEqual({
			status: 'failed',
		});
		expect(
			await unsubscribe({ request: post('/u', {}), context: anonymous() }),
		).toEqual({
			status: 'missing-token',
		});
		expect(hasToken({ request: get('/u?token=x') })).toEqual({ token: true });
	});
});
