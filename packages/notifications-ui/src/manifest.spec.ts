import { createMockState } from '@nxgt/msw-graphql';
import {
	menuFor,
	mergeLocales,
	mergeMockHandlers,
	seedMocks,
} from '@softistx/plugin-kit';
import { describe, expect, it } from 'vitest';
import { notificationSubscriptions, notificationsUi } from './index';
import { en, fr } from './locales';
import { mocks, storeOf } from './mocks';

const keys = (tree: Record<string, unknown>, prefix = ''): string[] =>
	Object.entries(tree).flatMap(([key, value]) =>
		typeof value === 'object' && value !== null
			? keys(value as Record<string, unknown>, `${prefix}${key}.`)
			: [`${prefix}${key}`],
	);

describe('notificationsUi', () => {
	it('is the notifications plugin', () => {
		expect(notificationsUi.name).toBe('notifications');
	});

	it('has the same keys in English and French', () => {
		expect(keys(fr).sort()).toEqual(keys(en).sort());
	});

	it('merges under its namespace without colliding with the host', () => {
		const merged = mergeLocales('fr', { app: { title: 'Mon app' } }, [
			notificationsUi,
		]);
		expect(merged).toMatchObject({
			app: { title: 'Mon app' },
			notifications: { feed: { title: 'Notifications' } },
		});
	});

	it('shows its menu to viewers with notifications:read only', () => {
		const side = (permissions: string[]) =>
			menuFor([notificationsUi], 'side', new Set(permissions)).map(
				(item) => item.id,
			);
		expect(side(['notifications:read'])).toEqual(['feed']);
		expect(side([])).toEqual([]);
	});

	it('merges and seeds its mocks', () => {
		const plugin = { ...notificationsUi, mocks };
		expect(mergeMockHandlers([plugin]).length).toBeGreaterThan(0);
		const db = createMockState();
		seedMocks([plugin], db);
		expect(storeOf(db).notifications).toHaveLength(45);
		expect(db).toHaveProperty('notifications');
	});

	it('keeps msw off the main entry: the manifest has no mocks', () => {
		expect(notificationsUi).not.toHaveProperty('mocks');
		expect(mergeMockHandlers([notificationsUi])).toEqual([]);
	});

	it('names the two subscriptions the host must allow', () => {
		expect(Object.keys(notificationSubscriptions)).toEqual([
			'NotificationUnreadCountChanged',
			'NotificationAdded',
		]);
		for (const [name, document] of Object.entries(notificationSubscriptions)) {
			expect(document).toContain(`subscription ${name}`);
		}
	});
});
