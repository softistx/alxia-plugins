import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
	assertValidSchema,
	buildASTSchema,
	extendSchema,
	parse,
} from 'graphql';

const read = (path: string) =>
	readFileSync(join(import.meta.dir, path), 'utf8');
const stub = readFileSync(
	Bun.resolveSync('@softistx/plugin-kit/host-stub.graphqls', import.meta.dir),
	'utf8',
);
const sdl = read('../schema/notifications.graphqls');

describe('notifications SDL', () => {
	const merged = extendSchema(buildASTSchema(parse(stub)), parse(sdl));

	test('merges with the host stub into a valid schema', () => {
		expect(() => assertValidSchema(merged)).not.toThrow();
	});

	test('adds the queries, mutations and subscription of the plan', () => {
		const fields = (type: 'Query' | 'Mutation' | 'Subscription') =>
			Object.keys(
				(type === 'Query'
					? merged.getQueryType()
					: type === 'Mutation'
						? merged.getMutationType()
						: merged.getSubscriptionType()
				)?.getFields() ?? {},
			);
		expect(fields('Query')).toEqual(
			expect.arrayContaining([
				'notifications',
				'notificationUnreadCount',
				'notificationPreferences',
			]),
		);
		expect(fields('Mutation')).toEqual(
			expect.arrayContaining([
				'markNotificationsRead',
				'markAllNotificationsRead',
				'setNotificationPreference',
				'unsubscribeNotifications',
			]),
		);
		expect(fields('Subscription')).toEqual(
			expect.arrayContaining([
				'notificationAdded',
				'notificationUnreadCountChanged',
			]),
		);
	});

	test('defines Notification, NotificationConnection and NotificationPreference', () => {
		for (const name of [
			'Notification',
			'NotificationConnection',
			'NotificationPreference',
		]) {
			expect(merged.getType(name)).toBeDefined();
		}
	});

	test('every type the plugin adds is prefixed Notification', () => {
		const stubTypes = new Set(
			Object.keys(buildASTSchema(parse(stub)).getTypeMap()),
		);
		const added = Object.keys(merged.getTypeMap()).filter(
			(name) => !stubTypes.has(name) && !name.startsWith('__'),
		);
		expect(
			added.filter((n) => !/^(Notification|SetNotification)/.test(n)),
		).toEqual([]);
	});
});
