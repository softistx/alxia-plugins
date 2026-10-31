import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { localChannels } from '@nxgt/redis';
import { inMemoryRecipients } from '@softistx/notifications-contracts/testing';
import {
	createTestHost,
	startReplSet,
	type TestHost,
	type TestMode,
} from '@softistx/plugin-kit/test-host';
import type { ExecutionResult } from 'graphql';
import type { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import {
	keyOf,
	type NotificationsMongo,
	type NotifyInput,
	notificationsChannels,
	notificationsModule,
} from './index';

let replSet: MongoMemoryReplSet;
beforeAll(async () => {
	replSet = await startReplSet();
});
afterAll(async () => {
	await replSet.stop();
});

const types = [{ key: 'news', defaults: { inApp: true, email: false } }];
const texts = {
	en: { 'news.item.title': 'News: {{headline}}' },
	fr: { 'news.item.title': 'Actualité : {{headline}}' },
};

type Stream = AsyncIterableIterator<ExecutionResult>;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Reads a stream the way a client does, from the start, and keeps what arrived. */
function watch(stream: Stream) {
	const seen: ExecutionResult[] = [];
	void (async () => {
		for (;;) {
			const step = await stream.next();
			if (step.done) return;
			seen.push(step.value);
		}
	})();
	return {
		seen,
		stream,
		/** Waits for `n` results in all. */
		async got(n: number) {
			for (let i = 0; i < 100 && seen.length < n; i++) await sleep(50);
			return seen;
		},
	};
}

describe.each(['perOrganization', 'single'] as TestMode[])(
	'realtime %s',
	(mode) => {
		let host: TestHost;
		const org = mode === 'single' ? undefined : 'north';
		const local = localChannels({ channels: notificationsChannels });
		const recipients = inMemoryRecipients();
		const module = notificationsModule({
			ports: {
				recipients,
				realtime: local.channels.notificationsChanged,
			},
			events: () => host.events,
			types,
			texts,
			now: () => host.clock.now(),
		});
		let seq = 0;
		const streams: Stream[] = [];

		beforeAll(async () => {
			host = await createTestHost({ mode, modules: [module], replSet });
			for (const o of Object.values(host.orgs)) {
				for (const [userId, locale] of [
					['admin', 'en'],
					['manager', 'en'],
					['member', 'fr'],
				] as const) {
					recipients.add(o.id, { userId, name: userId, locale, active: true });
				}
			}
		});
		afterAll(async () => {
			await Promise.all(streams.map((s) => s.return?.()));
			await local.close();
			await host.stop();
		});

		async function notify(userId: string, slug = org) {
			const input: NotifyInput = {
				userId,
				type: 'news',
				templateKey: 'news.item',
				params: { headline: `h${++seq}` },
				eventId: `evt-${seq}`,
			};
			const result = await module.api.notify(await scopeOf(slug), input);
			return { result, input };
		}

		async function open(operation: string, user: string, slug = org) {
			const result = await host.subscribe(operation, { org: slug, user });
			if (!(Symbol.asyncIterator in result)) {
				throw new Error(`refused: ${JSON.stringify(result.errors)}`);
			}
			streams.push(result);
			return watch(result);
		}
		const ADDED = 'subscription { notificationAdded { id type title readAt } }';
		const COUNT = 'subscription { notificationUnreadCountChanged }';
		const slug = (s: string) => (mode === 'single' ? undefined : s);

		test('notify emits notifications.notification.created once, a duplicate emits nothing', async () => {
			await host.drain(org);
			const { result, input } = await notify('admin');
			expect(result.status).toBe('created');
			expect(await host.drain(org)).toBe(1);
			const again = await module.api.notify(await scopeOf(org), input);
			expect(again.status).toBe('duplicate');
			expect(await host.drain(org)).toBe(0);
		});

		test("a duplicate inside the caller's transaction does not abort it", async () => {
			await host.drain(org);
			const scope = await scopeOf(org);
			const input: NotifyInput = {
				userId: 'admin',
				type: 'news',
				templateKey: 'news.item',
				params: { headline: 'twice' },
				eventId: `evt-twice-${++seq}`,
			};
			// Two writes of one `{ userId, type, eventId }` in one transaction, as two rules of a subscriber make.
			const statuses = await scope.mongo.transaction?.(async (mongo) => [
				(await module.api.notify({ ...scope, mongo }, input)).status,
				(await module.api.notify({ ...scope, mongo }, input)).status,
			]);
			expect(statuses).toEqual(['created', 'duplicate']);
			expect(await host.drain(org)).toBe(1);
		});

		test('two concurrent notify calls of one key give one created and one duplicate', async () => {
			await host.drain(org);
			const scope = await scopeOf(org);
			const input: NotifyInput = {
				userId: 'admin',
				type: 'news',
				templateKey: 'news.item',
				params: { headline: 'race' },
				eventId: `evt-race-${++seq}`,
			};
			const results = await Promise.all(
				Array.from({ length: 6 }, () => module.api.notify(scope, input)),
			);
			expect(results.filter((r) => r.status === 'created')).toHaveLength(1);
			expect(results.filter((r) => r.status === 'duplicate')).toHaveLength(5);
			expect(await host.drain(org)).toBe(1);
		});

		async function scopeOf(slugOrUndefined = org) {
			const key = slugOrUndefined ?? Object.keys(host.orgs)[0] ?? '';
			const tenant = host.orgs[key];
			if (!tenant) throw new Error(`no organisation ${key}`);
			const db = await host.tenancy.databaseOf(tenant);
			const { mongo } = host.tenancy.forModule(
				{ mongo: db, core: host.tenancy.core } as never,
				'notifications' as never,
			) as unknown as { mongo: NotificationsMongo };
			return { tenant, mongo };
		}

		test('the viewer receives the notification, rendered in their locale', async () => {
			const member = await open(ADDED, 'member');
			const { result } = await notify('member');
			expect(result.status).toBe('created');
			await host.drain(org);
			const [got] = await member.got(1);
			expect(got?.errors).toBeUndefined();
			expect(got?.data).toMatchObject({
				notificationAdded: {
					type: 'news',
					title: expect.stringContaining('Actualité'),
					readAt: null,
				},
			});
		});

		test('another user gets nothing', async () => {
			const manager = await open(ADDED, 'manager');
			const member = await open(ADDED, 'member');
			await notify('member');
			await host.drain(org);
			expect(await member.got(1)).toHaveLength(1);
			await sleep(250);
			expect(manager.seen).toEqual([]);
		});

		if (mode === 'perOrganization') {
			test('the same user id in another organisation gets nothing', async () => {
				const south = await open(ADDED, 'member', slug('south'));
				const north = await open(ADDED, 'member', slug('north'));
				await notify('member', slug('north'));
				await host.drain(slug('north'));
				expect(await north.got(1)).toHaveLength(1);
				await sleep(250);
				expect(south.seen).toEqual([]);
				// And the other way round.
				await notify('member', slug('south'));
				await host.drain(slug('south'));
				expect(await south.got(1)).toHaveLength(1);
				expect(north.seen).toHaveLength(1);
			});
		}

		test('an anonymous viewer cannot subscribe', async () => {
			const result = await host.subscribe(ADDED, { org });
			expect(Symbol.asyncIterator in result).toBe(false);
			expect((result as ExecutionResult).errors).toBeDefined();
		});

		test('the unread-count stream starts at the current count (reconnect resume), then follows creations and reads', async () => {
			// The first test left unread items for admin.
			const before = await host.graphql<{ notificationUnreadCount: number }>(
				'{ notificationUnreadCount }',
				{ org, user: 'admin' },
			);
			const start = before.data?.notificationUnreadCount ?? -1;
			expect(start).toBeGreaterThan(0);

			const count = await open(COUNT, 'admin');
			expect((await count.got(1))[0]?.data).toEqual({
				notificationUnreadCountChanged: start,
			});

			await notify('admin');
			await host.drain(org);
			expect((await count.got(2))[1]?.data).toEqual({
				notificationUnreadCountChanged: start + 1,
			});

			await host.graphql('mutation { markAllNotificationsRead }', {
				org,
				user: 'admin',
			});
			expect((await count.got(3))[2]?.data).toEqual({
				notificationUnreadCountChanged: 0,
			});

			// A reconnect starts from the count again.
			await count.stream.return?.();
			const again = await open(COUNT, 'admin');
			expect((await again.got(1))[0]?.data).toEqual({
				notificationUnreadCountChanged: 0,
			});
		});
	},
);

describe('realtime options', () => {
	test('a stream sees only its own tenant and user, even for the same user id', async () => {
		const local = localChannels({ channels: notificationsChannels });
		const channel = local.channels.notificationsChanged;
		const mine = channel.stream(keyOf('north', 'ann'));
		const sameUserElsewhere = channel.stream(keyOf('south', 'ann'));
		const otherUser = channel.stream(keyOf('north', 'bob'));
		const seen = { mine: 0, south: 0, bob: 0 };
		const read = async (it: AsyncIterator<unknown>, key: keyof typeof seen) => {
			for (;;) {
				if ((await it.next()).done) return;
				seen[key]++;
			}
		};
		const reads = [
			read(mine, 'mine'),
			read(sameUserElsewhere, 'south'),
			read(otherUser, 'bob'),
		];
		await sleep(50);
		await channel.publish({
			tenant: 'north',
			userId: 'ann',
			kind: 'added',
			notificationId: 'n1',
		});
		await sleep(150);
		expect(seen).toEqual({ mine: 1, south: 0, bob: 0 });
		await local.close();
		await Promise.all(reads);
	});

	test('realtime without events is refused when the module is built', () => {
		const local = localChannels({ channels: notificationsChannels });
		expect(() =>
			notificationsModule({
				ports: {
					recipients: inMemoryRecipients(),
					realtime: local.channels.notificationsChanged,
				},
				types,
			}),
		).toThrow(/events/);
	});

	test('without a realtime channel the subscriptions refuse with a code', async () => {
		const recipients = inMemoryRecipients();
		const module = notificationsModule({ ports: { recipients }, types });
		const host = await createTestHost({
			mode: 'single',
			modules: [module],
			replSet,
		});
		try {
			const result = await host.subscribe(
				'subscription { notificationAdded { id } }',
				{ user: 'member' },
			);
			expect(Symbol.asyncIterator in result).toBe(false);
			expect((result as ExecutionResult).errors?.[0]?.message).toBe(
				'notifications.errors.realtime-disabled',
			);
		} finally {
			await host.stop();
		}
	});
});
