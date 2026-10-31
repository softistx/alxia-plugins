import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { inMemoryRecipients } from '@softistx/notifications-contracts/testing';
import {
	createTestHost,
	startReplSet,
	type TestHost,
	type TestMode,
} from '@softistx/plugin-kit/test-host';
import type { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import {
	type NotificationsMongo,
	type NotifyInput,
	notificationsModule,
} from './index';

let replSet: MongoMemoryReplSet;
beforeAll(async () => {
	replSet = await startReplSet();
});
afterAll(async () => {
	await replSet.stop();
});

const types = [
	{ key: 'news', defaults: { inApp: true, email: false } },
	{ key: 'quiet', defaults: { inApp: false, email: false } },
	{
		key: 'security',
		defaults: { inApp: true, email: true },
		mandatory: true,
		labelKey: 'host.types.security',
	},
];

const texts = {
	en: {
		'news.item.title': 'News: {{headline}}',
		'news.item.body': 'Read {{headline}} now',
		'notifications.types.news': 'News',
		'host.types.security': 'Security',
	},
	fr: {
		'news.item.title': 'Actualité : {{headline}}',
		'notifications.types.news': 'Actualités',
	},
};

interface Feed {
	notifications: {
		nodes: Array<{
			id: string;
			type: string;
			title: string;
			body: string | null;
			readAt: string | null;
		}>;
		pageInfo: { hasNextPage: boolean; endCursor: string | null };
		totalCount: number;
	};
}
const FEED = `query($first: Int, $after: String, $unreadOnly: Boolean) {
	notifications(first: $first, after: $after, unreadOnly: $unreadOnly) {
		nodes { id type title body readAt }
		pageInfo { hasNextPage endCursor }
		totalCount
	}
}`;

describe.each(['perOrganization', 'single'] as TestMode[])('%s', (mode) => {
	let host: TestHost;
	const org = mode === 'single' ? undefined : 'north';
	const recipients = inMemoryRecipients();
	const module = notificationsModule({
		ports: { recipients },
		types,
		texts,
		now: () => host.clock.now(),
	});
	let seq = 0;
	const fresh = () => `evt-${++seq}`;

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
		await host.stop();
	});

	/** The module's handle and tenant in `slug`'s database (the only one in `single`). */
	async function handle(slug = org) {
		const key = slug ?? Object.keys(host.orgs)[0] ?? '';
		const tenant = host.orgs[key];
		if (!tenant) throw new Error(`no organisation ${key}`);
		const db = await host.tenancy.databaseOf(tenant);
		const { mongo } = host.tenancy.forModule(
			{ mongo: db, core: host.tenancy.core } as never,
			'notifications' as never,
		) as unknown as { mongo: NotificationsMongo };
		return { tenant, mongo };
	}

	/** `api.notify` as another module would call it, in `slug`'s database. */
	async function notify(input: NotifyInput, slug = org) {
		return module.api.notify(await handle(slug), input);
	}
	const feed = (
		user: string,
		variables: Record<string, unknown> = {},
		slug = org,
	) => host.graphql<Feed>(FEED, { org: slug, user, variables });
	const count = async (user: string, slug = org) =>
		(
			await host.graphql<{ notificationUnreadCount: number }>(
				'{ notificationUnreadCount }',
				{ org: slug, user },
			)
		).data?.notificationUnreadCount;
	const item = (n: number) => ({
		type: 'news',
		templateKey: 'news.item',
		params: { headline: `h${n}` },
	});

	describe('feed', () => {
		test('pages newest first with a total count, and a cursor for the next page', async () => {
			for (let n = 1; n <= 5; n++) {
				await notify({ userId: 'manager', eventId: fresh(), ...item(n) });
			}
			const first = await feed('manager', { first: 2 });
			expect(first.errors).toBeUndefined();
			const page1 = first.data?.notifications;
			expect(page1?.nodes.map((n) => n.title)).toEqual([
				'News: h5',
				'News: h4',
			]);
			expect(page1?.totalCount).toBe(5);
			expect(page1?.pageInfo.hasNextPage).toBe(true);

			const second = await feed('manager', {
				first: 2,
				after: page1?.pageInfo.endCursor,
			});
			expect(second.data?.notifications.nodes.map((n) => n.title)).toEqual([
				'News: h3',
				'News: h2',
			]);
			const third = await feed('manager', {
				first: 2,
				after: second.data?.notifications.pageInfo.endCursor,
			});
			expect(third.data?.notifications.nodes.map((n) => n.title)).toEqual([
				'News: h1',
			]);
			expect(third.data?.notifications.pageInfo.hasNextPage).toBe(false);
			expect(third.data?.notifications.pageInfo.endCursor).toBeNull();
		});

		test('a cursor of another user or filter is refused with a code', async () => {
			const page = await feed('manager', { first: 1 });
			const stolen = await feed('admin', {
				first: 1,
				after: page.data?.notifications.pageInfo.endCursor,
			});
			expect(stolen.errors?.[0]?.message).toBe(
				'notifications.errors.invalid-cursor',
			);
		});

		test('unread count and read marking', async () => {
			for (let n = 1; n <= 3; n++) {
				await notify({ userId: 'admin', eventId: fresh(), ...item(n) });
			}
			expect(await count('admin')).toBe(3);
			const all = await feed('admin');
			const [a, b] = all.data?.notifications.nodes ?? [];
			const mark = await host.graphql<{ markNotificationsRead: number }>(
				`mutation($ids: [ID!]!) { markNotificationsRead(ids: $ids) }`,
				{ org, user: 'admin', variables: { ids: [a?.id, b?.id, 'not-an-id'] } },
			);
			expect(mark.data?.markNotificationsRead).toBe(2);
			expect(await count('admin')).toBe(1);

			const again = await host.graphql<{ markNotificationsRead: number }>(
				`mutation($ids: [ID!]!) { markNotificationsRead(ids: $ids) }`,
				{ org, user: 'admin', variables: { ids: [a?.id] } },
			);
			expect(again.data?.markNotificationsRead).toBe(0);

			const unread = await feed('admin', { unreadOnly: true });
			expect(unread.data?.notifications.totalCount).toBe(1);
			expect(unread.data?.notifications.nodes[0]?.readAt).toBeNull();
			const readOne = (await feed('admin')).data?.notifications.nodes.find(
				(n) => n.id === a?.id,
			);
			expect(readOne?.readAt).toBe(host.clock.now().toISOString());

			const rest = await host.graphql<{ markAllNotificationsRead: number }>(
				'mutation { markAllNotificationsRead }',
				{ org, user: 'admin' },
			);
			expect(rest.data?.markAllNotificationsRead).toBe(1);
			expect(await count('admin')).toBe(0);
		});
	});

	describe('own feed only', () => {
		test("a user sees none of another user's notifications", async () => {
			await notify({ userId: 'manager', eventId: fresh(), ...item(9) });
			const mine = await feed('member');
			expect(mine.data?.notifications.nodes).toEqual([]);
			expect(await count('member')).toBe(0);
		});

		test("marking another user's ids changes nothing", async () => {
			const before = await count('manager');
			const ids = (await feed('manager')).data?.notifications.nodes.map(
				(n) => n.id,
			);
			const result = await host.graphql<{ markNotificationsRead: number }>(
				`mutation($ids: [ID!]!) { markNotificationsRead(ids: $ids) }`,
				{ org, user: 'member', variables: { ids } },
			);
			expect(result.data?.markNotificationsRead).toBe(0);
			expect(await count('manager')).toBe(before);
			const all = await host.graphql<{ markAllNotificationsRead: number }>(
				'mutation { markAllNotificationsRead }',
				{ org, user: 'member' },
			);
			expect(all.data?.markAllNotificationsRead).toBe(0);
			expect(await count('manager')).toBe(before);
		});

		test('an anonymous viewer is refused', async () => {
			const result = await host.graphql(FEED, { org });
			expect(result.errors?.[0]?.message).toContain('unauthenticated');
		});
	});

	describe('rendering', () => {
		test("is read-time, in the viewer's locale, falling back to en", async () => {
			await notify({ userId: 'member', eventId: fresh(), ...item(1) });
			await notify({ userId: 'admin', eventId: fresh(), ...item(1) });
			const fr = (await feed('member')).data?.notifications.nodes[0];
			// fr has a title but no body: the body falls back to the en text.
			expect(fr?.title).toBe('Actualité : h1');
			expect(fr?.body).toBe('Read h1 now');
			const en = (await feed('admin')).data?.notifications.nodes[0];
			expect(en?.title).toBe('News: h1');
		});

		test('a text changed after creation shows on read; a vanished template shows the stored text', async () => {
			const { mongo } = await handle();
			const items = mongo.db.notifications_items;
			await items.create({
				userId: 'admin',
				type: 'news',
				eventId: fresh(),
				templateKey: 'news.item',
				params: { headline: 'live' },
				text: { title: 'STORED', body: null },
				link: null,
				readAt: null,
			});
			await items.create({
				userId: 'admin',
				type: 'news',
				eventId: fresh(),
				templateKey: 'removed.template',
				params: {},
				text: { title: 'Stored title', body: 'Stored body' },
				link: null,
				readAt: null,
			});
			const nodes = (await feed('admin', { first: 2 })).data?.notifications
				.nodes;
			expect(nodes?.[0]).toMatchObject({
				title: 'Stored title',
				body: 'Stored body',
			});
			expect(nodes?.[1]?.title).toBe('News: live');
		});

		test('the generic template shows a title and body as given, and notify stores the text', async () => {
			await notify({
				userId: 'admin',
				type: 'news',
				eventId: fresh(),
				title: 'Plain title',
				body: 'Plain body',
			});
			const node = (await feed('admin', { first: 1 })).data?.notifications
				.nodes[0];
			expect(node).toMatchObject({ title: 'Plain title', body: 'Plain body' });
		});

		test('notify refuses an unknown type, and a template with no text and no title', async () => {
			await expect(
				notify({ userId: 'admin', type: 'nope', eventId: fresh(), title: 'x' }),
			).rejects.toThrow('notifications.errors.unknown-type');
			await expect(
				notify({
					userId: 'admin',
					type: 'news',
					eventId: fresh(),
					templateKey: 'nowhere',
				}),
			).rejects.toThrow('notifications.errors.unknown-template');
		});
	});

	describe('notify is idempotent', () => {
		test('the same {userId, type, eventId} creates one notification', async () => {
			const eventId = fresh();
			const before = await count('manager');
			const first = await notify({ userId: 'manager', eventId, ...item(7) });
			const second = await notify({ userId: 'manager', eventId, ...item(7) });
			expect(first.status).toBe('created');
			expect(second.status).toBe('duplicate');
			expect('id' in second && 'id' in first && second.id === first.id).toBe(
				true,
			);
			expect(await count('manager')).toBe((before ?? 0) + 1);
		});

		test('concurrent calls with one event id create one', async () => {
			const eventId = fresh();
			const before = await count('manager');
			const results = await Promise.all(
				Array.from({ length: 5 }, () =>
					notify({ userId: 'manager', eventId, ...item(8) }),
				),
			);
			expect(results.filter((r) => r.status === 'created')).toHaveLength(1);
			expect(await count('manager')).toBe((before ?? 0) + 1);
		});

		test('another user or another type with the same event id is a new notification', async () => {
			const eventId = fresh();
			expect(
				(await notify({ userId: 'admin', eventId, ...item(1) })).status,
			).toBe('created');
			expect(
				(await notify({ userId: 'manager', eventId, ...item(1) })).status,
			).toBe('created');
			expect(
				(
					await notify({
						userId: 'admin',
						eventId,
						type: 'security',
						title: 't',
					})
				).status,
			).toBe('created');
		});
	});

	describe('preferences', () => {
		const PREFS = `{ notificationPreferences { type label inApp email mandatory } }`;
		const SET = `mutation($input: SetNotificationPreferenceInput!) {
			setNotificationPreference(input: $input) { type label inApp email mandatory }
		}`;

		test('lists every type with defaults, translated labels and the mandatory flag', async () => {
			const en = await host.graphql<{
				notificationPreferences: Array<Record<string, unknown>>;
			}>(PREFS, { org, user: 'admin' });
			expect(en.data?.notificationPreferences).toEqual([
				{
					type: 'news',
					label: 'News',
					inApp: true,
					email: false,
					mandatory: false,
				},
				{
					type: 'quiet',
					label: 'notifications.types.quiet',
					inApp: false,
					email: false,
					mandatory: false,
				},
				{
					type: 'security',
					label: 'Security',
					inApp: true,
					email: true,
					mandatory: true,
				},
			]);
			const fr = await host.graphql<{
				notificationPreferences: Array<{ label: string }>;
			}>(PREFS, { org, user: 'member' });
			expect(fr.data?.notificationPreferences[0]?.label).toBe('Actualités');
		});

		test('a choice overrides the defaults for that user only, and notify honours the in-app flag', async () => {
			const set = await host.graphql<{
				setNotificationPreference: { inApp: boolean; email: boolean };
			}>(SET, {
				org,
				user: 'manager',
				variables: { input: { type: 'news', inApp: false, email: true } },
			});
			expect(set.errors).toBeUndefined();
			expect(set.data?.setNotificationPreference).toMatchObject({
				inApp: false,
				email: true,
			});
			const mine = await host.graphql<{
				notificationPreferences: Array<{
					type: string;
					inApp: boolean;
					email: boolean;
				}>;
			}>(PREFS, { org, user: 'manager' });
			expect(mine.data?.notificationPreferences[0]).toMatchObject({
				type: 'news',
				inApp: false,
				email: true,
			});
			const others = await host.graphql<{
				notificationPreferences: Array<{ inApp: boolean }>;
			}>(PREFS, { org, user: 'admin' });
			expect(others.data?.notificationPreferences[0]?.inApp).toBe(true);

			const muted = await notify({
				userId: 'manager',
				eventId: fresh(),
				...item(1),
			});
			expect(muted.status).toBe('muted');
			// The choice is changed again, not duplicated.
			await host.graphql(SET, {
				org,
				user: 'manager',
				variables: { input: { type: 'news', inApp: true, email: false } },
			});
			expect(
				(await notify({ userId: 'manager', eventId: fresh(), ...item(1) }))
					.status,
			).toBe('created');
		});

		test('a type that is off by default stays off until the user opts in', async () => {
			const eventId = fresh();
			const off = await notify({
				userId: 'admin',
				type: 'quiet',
				eventId,
				title: 'q',
			});
			expect(off.status).toBe('muted');
			await host.graphql(SET, {
				org,
				user: 'admin',
				variables: { input: { type: 'quiet', inApp: true, email: false } },
			});
			expect(
				(await notify({ userId: 'admin', type: 'quiet', eventId, title: 'q' }))
					.status,
			).toBe('created');
		});

		test('a mandatory type cannot be changed, and ignores a stored choice', async () => {
			const refused = await host.graphql(SET, {
				org,
				user: 'member',
				variables: { input: { type: 'security', inApp: false, email: false } },
			});
			expect(refused.errors?.[0]?.message).toBe(
				'notifications.errors.mandatory-type',
			);

			const { mongo } = await handle();
			await mongo.db.notifications_preferences.create({
				userId: 'member',
				type: 'security',
				inApp: false,
				email: false,
			});
			const result = await notify({
				userId: 'member',
				type: 'security',
				eventId: fresh(),
				title: 'Password changed',
			});
			expect(result.status).toBe('created');
			const prefs = await host.graphql<{
				notificationPreferences: Array<{
					type: string;
					inApp: boolean;
					email: boolean;
				}>;
			}>(PREFS, { org, user: 'member' });
			expect(
				prefs.data?.notificationPreferences.find((p) => p.type === 'security'),
			).toMatchObject({ inApp: true, email: true });
		});

		test('an unknown type is refused with a code', async () => {
			const result = await host.graphql(SET, {
				org,
				user: 'admin',
				variables: { input: { type: 'nope', inApp: true, email: true } },
			});
			expect(result.errors?.[0]?.message).toBe(
				'notifications.errors.unknown-type',
			);
		});
	});

	describe('permissions', () => {
		test("the catalogue holds the plugin's permissions with the tier grants", () => {
			expect(host.access.roleCan('admin', 'notifications:manage')).toBe(true);
			expect(host.access.roleCan('manager', 'notifications:read')).toBe(true);
			expect(host.access.roleCan('manager', 'notifications:manage')).toBe(
				false,
			);
			expect(host.access.roleCan('member', 'notifications:read')).toBe(true);
		});
	});

	if (mode === 'perOrganization') {
		describe('tenant isolation', () => {
			test('a notification of one organisation is invisible and unmarkable from the other', async () => {
				await notify(
					{ userId: 'admin', eventId: 'shared-event', ...item(1) },
					'north',
				);
				const south = await notify(
					{ userId: 'admin', eventId: 'shared-event', ...item(99) },
					'south',
				);
				// Same user id and event id in another tenant: a new notification.
				expect(south.status).toBe('created');

				const northFeed = (await feed('admin', {}, 'north')).data
					?.notifications;
				const southFeed = (await feed('admin', {}, 'south')).data
					?.notifications;
				expect(northFeed?.nodes.some((n) => n.title === 'News: h99')).toBe(
					false,
				);
				expect(southFeed?.nodes.map((n) => n.title)).toEqual(['News: h99']);

				const northIds = northFeed?.nodes.map((n) => n.id);
				const marked = await host.graphql<{ markNotificationsRead: number }>(
					`mutation($ids: [ID!]!) { markNotificationsRead(ids: $ids) }`,
					{ org: 'south', user: 'admin', variables: { ids: northIds } },
				);
				expect(marked.data?.markNotificationsRead).toBe(0);
				expect(await count('admin', 'south')).toBe(1);
			});

			test('a preference set in one organisation does not apply in the other', async () => {
				await host.graphql(
					`mutation { setNotificationPreference(input: { type: "news", inApp: false, email: false }) { type } }`,
					{ org: 'north', user: 'member' },
				);
				expect(
					(
						await notify(
							{ userId: 'member', eventId: fresh(), ...item(1) },
							'north',
						)
					).status,
				).toBe('muted');
				expect(
					(
						await notify(
							{ userId: 'member', eventId: fresh(), ...item(1) },
							'south',
						)
					).status,
				).toBe('created');
			});

			test('a user who is not a member of the organisation is refused', async () => {
				const outsider = await createTestHost({
					mode,
					modules: [module],
					replSet,
					users: [{ id: 'visitor', role: 'member', orgs: ['south'] }],
				});
				try {
					const result = await outsider.graphql(FEED, {
						org: 'north',
						user: 'visitor',
					});
					expect(result.errors).toBeDefined();
				} finally {
					await outsider.stop();
				}
			});
		});
	}
});
