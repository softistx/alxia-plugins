import { describe, expect, test } from 'bun:test';
import type { Contact, Recipients, RecipientsScope } from '../ports';

/** The users the suite asks the implementation to hold, in the tenant of `scope`. */
export interface RecipientsSeed {
	readonly contacts: readonly Contact[];
	/** Contacts that belong to another tenant, which `scope` must never see. */
	readonly foreign: readonly Contact[];
}

/** What `makeImpl` returns: the implementation over the seeded users, and the scope to query. */
export interface RecipientsFixture {
	readonly recipients: Recipients;
	readonly scope: RecipientsScope;
}

const ACTIVE: Contact = {
	userId: '000000000000000000000001',
	email: 'ada@example.com',
	name: 'Ada',
	locale: 'en',
	active: true,
};
const NO_EMAIL: Contact = {
	userId: '000000000000000000000002',
	name: 'Brice',
	locale: 'fr',
	active: true,
};
const INACTIVE: Contact = {
	userId: '000000000000000000000003',
	email: 'carl@example.com',
	name: 'Carl',
	locale: 'fr',
	active: false,
};
const FOREIGN: Contact = {
	userId: '000000000000000000000004',
	email: 'dora@example.com',
	name: 'Dora',
	locale: 'en',
	active: true,
};
const UNKNOWN = '0000000000000000000000ff';

/** Seeded for every case; `makeImpl` stores them in the host's own data. */
export const recipientsSeed: RecipientsSeed = {
	contacts: [ACTIVE, NO_EMAIL, INACTIVE],
	foreign: [FOREIGN],
};

const byId = (a: Contact, b: Contact) => a.userId.localeCompare(b.userId);

/**
 * The conformance suite of the `Recipients` port. Call it inside a spec file
 * of the host: `makeImpl` receives the seed, stores it the way the host stores
 * users (the `foreign` ones under another tenant) and returns the
 * implementation with the scope of the first tenant. It is called once per case.
 */
export function describeRecipients(
	makeImpl: (
		seed: RecipientsSeed,
	) => RecipientsFixture | Promise<RecipientsFixture>,
): void {
	describe('Recipients', () => {
		const setup = () => makeImpl(recipientsSeed);

		test('returns the contact of a known user', async () => {
			const { recipients, scope } = await setup();
			const found = await recipients.contactsOf([ACTIVE.userId], scope);
			expect(found).toHaveLength(1);
			expect(found[0]).toMatchObject({
				userId: ACTIVE.userId,
				email: ACTIVE.email,
				name: ACTIVE.name,
				locale: ACTIVE.locale,
				active: true,
			});
		});

		test('returns nothing for no ids', async () => {
			const { recipients, scope } = await setup();
			expect(await recipients.contactsOf([], scope)).toEqual([]);
		});

		test('leaves out an id with no user', async () => {
			const { recipients, scope } = await setup();
			const found = await recipients.contactsOf(
				[UNKNOWN, ACTIVE.userId],
				scope,
			);
			expect(found.map((c) => c.userId)).toEqual([ACTIVE.userId]);
		});

		test('returns one contact per user, whatever the order or repeats of the ids', async () => {
			const { recipients, scope } = await setup();
			const found = await recipients.contactsOf(
				[NO_EMAIL.userId, ACTIVE.userId, NO_EMAIL.userId],
				scope,
			);
			expect([...found].sort(byId).map((c) => c.userId)).toEqual([
				ACTIVE.userId,
				NO_EMAIL.userId,
			]);
		});

		test('has no email for a user without an address', async () => {
			const { recipients, scope } = await setup();
			const [found] = await recipients.contactsOf([NO_EMAIL.userId], scope);
			expect(found?.email).toBeUndefined();
			expect(found?.name).toBe(NO_EMAIL.name);
		});

		test('returns an inactive user, flagged inactive', async () => {
			const { recipients, scope } = await setup();
			const [found] = await recipients.contactsOf([INACTIVE.userId], scope);
			expect(found?.active).toBe(false);
		});

		test('never returns a user of another tenant', async () => {
			const { recipients, scope } = await setup();
			expect(await recipients.contactsOf([FOREIGN.userId], scope)).toEqual([]);
		});
	});
}
