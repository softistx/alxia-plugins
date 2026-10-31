import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import type { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import {
	createTestHost,
	startReplSet,
	type TestHost,
	type TestMode,
} from './index';
import { probeModule } from './probe';

let replSet: MongoMemoryReplSet;
beforeAll(async () => {
	replSet = await startReplSet();
});
afterAll(async () => {
	await replSet.stop();
});

describe.each(['perOrganization', 'single'] as TestMode[])('%s', (mode) => {
	let host: TestHost;
	const org = mode === 'single' ? undefined : 'north';
	beforeAll(async () => {
		host = await createTestHost({ mode, modules: [probeModule], replSet });
	});
	afterAll(async () => {
		await host.stop();
	});

	test('boots with the organisations of the mode', () => {
		expect(Object.keys(host.orgs)).toEqual(
			mode === 'single' ? ['main'] : ['north', 'south'],
		);
	});

	test('a permission-guarded mutation and query run as a user', async () => {
		const add = await host.graphql('mutation { probeAdd(text: "hello") }', {
			org,
			user: 'manager',
		});
		expect(add.errors).toBeUndefined();
		const read = await host.graphql('{ probeItems }', { org, user: 'member' });
		expect(read.data).toEqual({ probeItems: ['hello'] });
	});

	test('a member may not manage, an anonymous viewer may not read', async () => {
		const add = await host.graphql('mutation { probeAdd(text: "no") }', {
			org,
			user: 'member',
		});
		expect(add.errors?.[0]?.message).toContain('forbidden');
		const read = await host.graphql('{ probeItems }', { org });
		expect(read.errors?.[0]?.message).toContain('unauthenticated');
	});

	test('emit then drain runs the subscriber once, stamped by the clock', async () => {
		host.clock.set('2026-03-01T10:00:00Z');
		await host.emit(org, {
			type: 'host.stub.happened',
			aggregate: { type: 'thing', id: '1' },
			payload: { label: 'a' },
		});
		expect(await host.drain(org)).toBe(1);
		expect(await host.drain(org)).toBe(0);
		const read = await host.graphql<{ probeItems: string[] }>(
			'{ probeItems }',
			{ org, user: 'member' },
		);
		expect(read.data?.probeItems).toContain('event:a');
	});

	test('the memory mailer and the clock are real', async () => {
		await host.mailer.send({
			from: 'a@x.test',
			to: 'b@x.test',
			subject: 's',
			html: '<p>t</p>',
			text: 't',
		});
		expect(host.sentMails()).toHaveLength(1);
		host.clock.advance(1000);
		expect(host.clock.now().toISOString()).toBe('2026-03-01T10:00:01.000Z');
	});
});

describe('perOrganization isolation', () => {
	test('an organisation never reads another one, and a non-member is refused', async () => {
		const host = await createTestHost({
			mode: 'perOrganization',
			modules: [probeModule],
			replSet,
			users: [
				{ id: 'ann', role: 'manager', orgs: ['north'] },
				{ id: 'bob', role: 'manager', orgs: ['south'] },
			],
		});
		try {
			await host.graphql('mutation { probeAdd(text: "north only") }', {
				org: 'north',
				user: 'ann',
			});
			const south = await host.graphql('{ probeItems }', {
				org: 'south',
				user: 'bob',
			});
			expect(south.data).toEqual({ probeItems: [] });
			const crossing = await host.graphql('{ probeItems }', {
				org: 'north',
				user: 'bob',
			});
			expect(crossing.errors).toBeDefined();
		} finally {
			await host.stop();
		}
	});
});
