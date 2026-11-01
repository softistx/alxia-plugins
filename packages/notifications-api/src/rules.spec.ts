import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import type { EventEnvelope } from '@alxia/events';
import { rule } from '@softistx/notifications-contracts';
import { inMemoryRecipients } from '@softistx/notifications-contracts/testing';
import {
	createTestHost,
	startReplSet,
	type TestHost,
	type TestMode,
} from '@softistx/plugin-kit/test-host';
import type { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import {
	type MailJob,
	NotificationsError,
	type NotificationsMongo,
	notificationsModule,
	sendMailJob,
	signUnsubscribeToken,
	verifyUnsubscribeToken,
} from './index';
import type { EngineMongo } from './rules/engine';

let replSet: MongoMemoryReplSet;
beforeAll(async () => {
	replSet = await startReplSet();
});
afterAll(async () => {
	await replSet.stop();
});

const SECRET = 'a-secret-of-at-least-thirty-two-characters';
const OVERDUE = 'host.invoice.overdue';
const NEWS = 'host.invoice.paid';
const NOTE = 'host.invoice.note';
const BARE = 'host.invoice.bare';
const QUIET = 'host.invoice.quiet';

const types = [
	{ key: 'invoice-overdue', defaults: { inApp: true, email: true } },
	{ key: 'invoice-paid', defaults: { inApp: true, email: true } },
	{ key: 'invoice-note', defaults: { inApp: true, email: true } },
	{ key: 'invoice-bare', defaults: { inApp: false, email: true } },
	{ key: 'invoice-quiet', defaults: { inApp: true, email: false } },
	{
		key: 'security',
		defaults: { inApp: true, email: true },
		mandatory: true,
	},
];

interface Payload {
	readonly users: readonly string[];
	readonly number: string;
}

const rules = [
	// The base template, with a link.
	rule<Payload>(OVERDUE, {
		type: 'invoice-overdue',
		template: 'generic',
		to: (event) => event.payload.users,
		params: (event) => ({
			title: `Invoice ${event.payload.number} is overdue`,
			body: 'Please pay it.',
			link: `https://app.example.com/invoices/${event.payload.number}`,
		}),
	}),
	// A host template, a typed function.
	rule<Payload>(NEWS, {
		type: 'invoice-paid',
		template: 'invoice-paid',
		to: (event) => event.payload.users,
		params: (event) => ({ number: event.payload.number }),
	}),
	// The base template with the host's texts only: no `title` param.
	rule<Payload>(NOTE, {
		type: 'invoice-note',
		template: 'generic',
		to: (event) => event.payload.users,
		params: (event) => ({ number: event.payload.number }),
	}),
	// The base template with nothing to say: neither a text nor a `title`.
	rule<Payload>(BARE, {
		type: 'invoice-bare',
		template: 'generic',
		to: (event) => event.payload.users,
	}),
	// An in-app-only rule with nothing to say: neither a text nor a `title`.
	rule<Payload>(QUIET, {
		type: 'invoice-quiet',
		to: (event) => event.payload.users,
	}),
];

const texts = {
	en: {
		'invoice-paid.title': 'Invoice {{number}} paid',
		'invoice-note.title': 'Note on invoice {{number}}',
		'invoice-note.body': 'See invoice {{number}}.',
	},
	fr: {
		'invoice-paid.title': 'Facture {{number}} payée',
		'invoice-note.title': 'Note sur la facture {{number}}',
		'invoice-note.body': 'Voir la facture {{number}}.',
	},
};

describe.each(['perOrganization', 'single'] as TestMode[])(
	'rules %s',
	(mode) => {
		let host: TestHost;
		const org = mode === 'single' ? undefined : 'north';
		const recipients = inMemoryRecipients();
		let failQueue = 0;
		const queued: Array<{ job: MailJob; id: string | undefined }> = [];
		const module = notificationsModule({
			ports: {
				recipients,
				mails: {
					async add(job, options) {
						if (failQueue > 0) {
							failQueue--;
							throw new Error('queue down');
						}
						queued.push({ job, id: options?.id });
						await sendMailJob(host.mailer, job);
					},
				},
			},
			types,
			texts,
			rules,
			mail: {
				brand: 'Acme',
				unsubscribe: {
					secret: SECRET,
					url: (token) => `https://app.example.com/unsubscribe?token=${token}`,
				},
				templates: {
					'invoice-paid': (params, { locale, unsubscribeUrl }) => ({
						subject:
							locale === 'fr'
								? `Facture ${params['number']} payée`
								: `Invoice ${params['number']} paid`,
						html: `<p>${locale}</p><a href="${unsubscribeUrl}">x</a>`,
						text: `${locale} ${unsubscribeUrl}`,
					}),
				},
			},
			now: () => host.clock.now(),
		});

		beforeAll(async () => {
			host = await createTestHost({
				mode,
				modules: [module],
				replSet,
				hostEmits: [OVERDUE, NEWS, NOTE, BARE, QUIET],
			});
			for (const o of Object.values(host.orgs)) {
				for (const [userId, locale, email] of [
					['admin', 'en', 'admin@example.com'],
					['manager', 'en', 'manager@example.com'],
					['member', 'fr', 'member@example.com'],
					['nomail', 'en', undefined],
				] as const) {
					recipients.add(o.id, {
						userId,
						name: userId,
						locale,
						email,
						active: true,
					});
				}
				recipients.add(o.id, {
					userId: 'gone',
					name: 'gone',
					locale: 'en',
					email: 'gone@example.com',
					active: false,
				});
			}
		});
		afterAll(async () => {
			await host.stop();
		});

		let seq = 0;
		const number = () => `F-${++seq}-${Math.random().toString(36).slice(2, 6)}`;

		async function handle() {
			const key = org ?? Object.keys(host.orgs)[0] ?? '';
			const tenant = host.orgs[key];
			if (!tenant) throw new Error('no organisation');
			const db = await host.tenancy.databaseOf(tenant);
			const { mongo } = host.tenancy.forModule(
				{ mongo: db, core: host.tenancy.core } as never,
				'notifications' as never,
			) as unknown as { mongo: EngineMongo & NotificationsMongo };
			return { tenant, mongo };
		}

		async function emit(type: string, users: string[], n = number()) {
			host.mailer.clear();
			await host.emit(org, {
				type,
				aggregate: { type: 'invoice', id: n },
				payload: { users, number: n },
			});
			await host.drain(org);
			return n;
		}

		const deliveries = async (userId: string) =>
			(await handle()).mongo.db.notifications_deliveries.findMany({
				filter: { userId },
			});

		test('an event becomes an in-app item and a queued mail with unsubscribe headers', async () => {
			const n = await emit(OVERDUE, ['manager']);
			const sent = host.sentMails();
			expect(sent).toHaveLength(1);
			const mail = sent[0];
			expect(mail?.to).toBe('manager@example.com');
			expect(mail?.subject).toBe(`Invoice ${n} is overdue`);
			expect(mail?.html).toContain('Please pay it.');
			expect(mail?.html).toContain(`https://app.example.com/invoices/${n}`);
			expect(mail?.html).toContain('Acme');
			expect(mail?.headers?.['List-Unsubscribe-Post']).toBe(
				'List-Unsubscribe=One-Click',
			);
			expect(mail?.headers?.['List-Unsubscribe']).toContain(
				'/unsubscribe?token=',
			);
			expect(mail?.tags).toEqual({ notification: 'invoice-overdue' });
			expect(queued.at(-1)?.id).toBe(mail?.idempotencyKey as string);

			const { mongo } = await handle();
			const items = await mongo.db.notifications_items.findMany({
				filter: { userId: 'manager', type: 'invoice-overdue' },
			});
			expect(
				items.some((i) => i.text.title === `Invoice ${n} is overdue`),
			).toBe(true);
			expect(items.find((i) => i.eventId.length > 0)?.link).toContain(
				'/invoices/',
			);

			const rows = (await deliveries('manager')).filter(
				(d) => d.type === 'invoice-overdue',
			);
			expect(rows.map((r) => `${r.channel}:${r.status}`).sort()).toContain(
				'mail:queued',
			);
			expect(rows.map((r) => `${r.channel}:${r.status}`)).toContain(
				'in-app:created',
			);
		});

		test('the locale is picked from the contact', async () => {
			await emit(OVERDUE, ['member']);
			expect(host.sentMails()[0]?.html).toContain('Ne plus recevoir');
			await emit(OVERDUE, ['manager']);
			expect(host.sentMails()[0]?.html).toContain('Unsubscribe from this kind');

			await emit(NEWS, ['member']);
			const fr = host.sentMails()[0];
			expect(fr?.subject).toMatch(/^Facture F-.* payée$/);
			expect(fr?.html).toStartWith('<p>fr</p>');
			await emit(NEWS, ['manager']);
			expect(host.sentMails()[0]?.subject).toMatch(/^Invoice F-.* paid$/);
		});

		test('the base mail takes its texts from the host, per locale, without a title param', async () => {
			const n = await emit(NOTE, ['manager', 'member']);
			const sent = host.sentMails();
			expect(sent).toHaveLength(2);
			const en = sent.find((m) => m.to === 'manager@example.com');
			const fr = sent.find((m) => m.to === 'member@example.com');
			expect(en?.subject).toBe(`Note on invoice ${n}`);
			expect(en?.html).toContain(`See invoice ${n}.`);
			expect(fr?.subject).toBe(`Note sur la facture ${n}`);
			expect(fr?.html).toContain(`Voir la facture ${n}.`);
			// The in-app items were created too, not rolled back.
			const row = (await deliveries('manager')).find(
				(d) => d.channel === 'in-app' && d.type === 'invoice-note',
			);
			expect(row?.status).toBe('created');
		});

		test('a base mail with no text at all is skipped with a reason, and the event does not fail', async () => {
			await emit(BARE, ['manager']);
			expect(host.sentMails()).toHaveLength(0);
			const row = (await deliveries('manager')).find(
				(d) => d.channel === 'mail' && d.type === 'invoice-bare',
			);
			expect(row?.status).toBe('skipped');
			expect(row?.reason).toBe('no-text');
		});

		test('an in-app item with no text at all is skipped with a reason, and the event does not fail', async () => {
			await emit(QUIET, ['manager']);
			const row = (await deliveries('manager')).find(
				(d) => d.channel === 'in-app' && d.type === 'invoice-quiet',
			);
			expect(row?.status).toBe('skipped');
			expect(row?.reason).toBe('no-text');
		});

		test('a redelivered event sends one mail', async () => {
			const n = number();
			const event: EventEnvelope = {
				id: `evt-redelivered-${n}`,
				type: OVERDUE,
				version: 1,
				tenant: (await handle()).tenant.id,
				occurredAt: new Date(),
				actor: null,
				aggregate: { type: 'invoice', id: n },
				payload: { users: ['admin'], number: n },
			};
			const handler = module.subscribers[OVERDUE] as (
				e: never,
				c: never,
			) => Promise<void>;
			const { tenant, mongo } = await handle();
			host.mailer.clear();
			for (let i = 0; i < 3; i++) {
				await handler(event as never, { tenant: tenant.id, mongo } as never);
			}
			expect(host.sentMails()).toHaveLength(1);
			const rows = (await deliveries('admin')).filter(
				(d) => d.eventId === event.id,
			);
			expect(rows.filter((r) => r.channel === 'mail')).toHaveLength(1);
		});

		test('a failed queue add rolls the delivery back and the retry sends one mail', async () => {
			host.mailer.clear();
			const n = number();
			failQueue = 1;
			await host.emit(org, {
				type: OVERDUE,
				aggregate: { type: 'invoice', id: n },
				payload: { users: ['admin'], number: n },
			});
			const mailRows = async () =>
				(await deliveries('admin')).filter(
					(d) => d.channel === 'mail' && d.status === 'queued',
				).length;
			const before = await mailRows();
			await expect(host.drain(org)).rejects.toThrow('queue down');
			expect(host.sentMails()).toHaveLength(0);
			expect(await mailRows()).toBe(before);
			expect(await host.drain(org)).toBeGreaterThan(0);
			expect(host.sentMails()).toHaveLength(1);
			expect(await mailRows()).toBe(before + 1);
			const items = (await handle()).mongo.db.notifications_items;
			const mine = await items.findMany({
				filter: { userId: 'admin', type: 'invoice-overdue' },
			});
			expect(mine.filter((i) => i.text.title.includes(n))).toHaveLength(1);
		});

		test('an opted-out type sends no mail but keeps the in-app item', async () => {
			const { mongo } = await handle();
			await mongo.db.notifications_preferences.upsert(
				{ userId: 'member', type: 'invoice-overdue' },
				{ inApp: true, email: false },
			);
			const n = await emit(OVERDUE, ['member']);
			expect(host.sentMails()).toHaveLength(0);
			const rows = (await deliveries('member')).filter(
				(d) => d.type === 'invoice-overdue',
			);
			expect(
				rows.some(
					(r) =>
						r.channel === 'mail' &&
						r.status === 'skipped' &&
						r.reason === 'opted-out',
				),
			).toBe(true);
			const items = await mongo.db.notifications_items.findMany({
				filter: { userId: 'member', type: 'invoice-overdue' },
			});
			expect(items.some((i) => i.text.title.includes(n))).toBe(true);
		});

		test('no address, inactive and unknown users get no mail and leave a reason', async () => {
			await emit(OVERDUE, ['nomail', 'gone', 'nobody']);
			expect(host.sentMails()).toHaveLength(0);
			const reason = async (u: string) =>
				(await deliveries(u)).find((d) => d.channel === 'mail')?.reason;
			expect(await reason('nomail')).toBe('no-address');
			expect(await reason('gone')).toBe('inactive');
			expect(await reason('nobody')).toBe('unknown-user');
		});

		test('the unsubscribe link round trips and switches the mail off', async () => {
			await emit(OVERDUE, ['admin']);
			const header = host.sentMails()[0]?.headers?.['List-Unsubscribe'] ?? '';
			const token = new URL(header.replace(/^<|>$/g, '')).searchParams.get(
				'token',
			) as string;
			const claims = module.api.readUnsubscribeToken(token);
			expect(claims).toEqual({
				tenant: (await handle()).tenant.id,
				userId: 'admin',
				type: 'invoice-overdue',
			});

			const scope = await handle();
			await module.api.unsubscribe(scope, token);
			await module.api.unsubscribe(scope, token); // idempotent
			const stored = await scope.mongo.db.notifications_preferences.findFirst({
				userId: 'admin',
				type: 'invoice-overdue',
			});
			expect(stored).toMatchObject({ email: false, inApp: true });

			await emit(OVERDUE, ['admin']);
			expect(host.sentMails()).toHaveLength(0);
		});

		test('the public mutation unsubscribes without a session', async () => {
			await emit(OVERDUE, ['manager']);
			const header = host.sentMails()[0]?.headers?.['List-Unsubscribe'] ?? '';
			const token = new URL(header.replace(/^<|>$/g, '')).searchParams.get(
				'token',
			);
			const mutation =
				'mutation($t: String!) { unsubscribeNotifications(token: $t) }';
			const ok = await host.graphql<{ unsubscribeNotifications: boolean }>(
				mutation,
				{
					org,
					variables: { t: token },
				},
			);
			expect(ok.errors).toBeUndefined();
			expect(ok.data?.unsubscribeNotifications).toBe(true);
			await emit(OVERDUE, ['manager']);
			expect(host.sentMails()).toHaveLength(0);

			const bad = await host.graphql(mutation, {
				org,
				variables: { t: 'nope' },
			});
			expect(bad.errors?.[0]?.extensions?.['code']).toBe(
				'notifications.errors.invalid-unsubscribe',
			);
		});

		test('a forged, truncated or foreign token is refused', async () => {
			const scope = await handle();
			const good = signUnsubscribeToken(SECRET, {
				tenant: scope.tenant.id,
				userId: 'manager',
				type: 'invoice-overdue',
			});
			const bad = [
				`${good}x`,
				good.slice(0, -4),
				'nonsense',
				signUnsubscribeToken('another-secret-of-thirty-two-chars!!', {
					tenant: scope.tenant.id,
					userId: 'manager',
					type: 'invoice-overdue',
				}),
				signUnsubscribeToken(SECRET, {
					tenant: 'other',
					userId: 'manager',
					type: 'invoice-overdue',
				}),
				signUnsubscribeToken(SECRET, {
					tenant: scope.tenant.id,
					userId: 'manager',
					type: 'no-such-type',
				}),
			];
			for (const token of bad) {
				await expect(
					module.api.unsubscribe(scope, token),
				).rejects.toMatchObject({
					code: 'notifications.errors.invalid-unsubscribe',
				});
			}
			const mandatory = signUnsubscribeToken(SECRET, {
				tenant: scope.tenant.id,
				userId: 'manager',
				type: 'security',
			});
			await expect(
				module.api.unsubscribe(scope, mandatory),
			).rejects.toBeInstanceOf(NotificationsError);
			expect(verifyUnsubscribeToken(SECRET, good)?.userId).toBe('manager');
		});
	},
);

describe('rules configuration', () => {
	const recipients = inMemoryRecipients();
	const base = { ports: { recipients }, types };
	const r = rule(OVERDUE, {
		type: 'invoice-overdue',
		template: 'generic',
		to: () => [],
	});
	const mail = {
		brand: 'Acme',
		unsubscribe: { secret: SECRET, url: () => 'https://x.example/u' },
	};
	const mails = { add: async () => undefined };

	test('a rule with a template needs the mail option and the queue', () => {
		expect(() => notificationsModule({ ...base, rules: [r] })).toThrow(/mail/);
		expect(() => notificationsModule({ ...base, rules: [r], mail })).toThrow(
			/mail/,
		);
	});
	test('an unknown type or template, or a short secret, is refused at start-up', () => {
		const ports = { recipients, mails };
		expect(() =>
			notificationsModule({
				ports,
				types,
				rules: [rule(OVERDUE, { type: 'nope', to: () => [] })],
			}),
		).toThrow(/unknown type/);
		expect(() =>
			notificationsModule({
				ports,
				types,
				mail,
				rules: [
					rule(OVERDUE, {
						type: 'invoice-overdue',
						template: 'missing',
						to: () => [],
					}),
				],
			}),
		).toThrow(/unknown mail template/);
		expect(() =>
			notificationsModule({
				ports,
				types,
				mail: {
					...mail,
					unsubscribe: { ...mail.unsubscribe, secret: 'short' },
				},
			}),
		).toThrow(/32 characters/);
	});
	test("two rules on one event and type, or a rule on the module's own event, are refused", () => {
		const twin = () => rule(OVERDUE, { type: 'invoice-overdue', to: () => [] });
		expect(() =>
			notificationsModule({ ...base, rules: [twin(), twin()] }),
		).toThrow(/same event and type/);
		// Another type on the same event is fine.
		expect(() =>
			notificationsModule({
				...base,
				rules: [twin(), rule(OVERDUE, { type: 'invoice-paid', to: () => [] })],
			}),
		).not.toThrow();
		expect(() =>
			notificationsModule({
				...base,
				rules: [
					rule('notifications.notification.created', {
						type: 'invoice-overdue',
						to: () => [],
					}),
				],
			}),
		).toThrow(/notifications\.notification\.created/);
	});
	test('a rule without a template sends no mail and needs no mail option', () => {
		const m = notificationsModule({
			...base,
			rules: [rule(OVERDUE, { type: 'invoice-overdue', to: () => [] })],
		});
		expect(Object.keys(m.subscribers)).toEqual([OVERDUE]);
	});
});
