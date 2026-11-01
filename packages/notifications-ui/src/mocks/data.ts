import { currentScope, type MockState, mockState } from '@nxgt/msw-graphql';
import type { NotificationNode, NotificationPreference } from '../model/types';

export interface Store {
	notifications: NotificationNode[];
	preferences: NotificationPreference[];
}

/**
 * The plugin's slice of the shared mock state: `db.notifications`, one
 * `Store` per mock scope (a Playwright worker), next to the host's own data.
 */
type WithNotifications = MockState & {
	notifications?: Record<string, Store>;
};

/** The mock API's data inside the shared `db`, for the current mock scope. */
export function storeOf(db: MockState = mockState): Store {
	const slice = db as WithNotifications;
	const scopes = slice.notifications ?? {};
	slice.notifications = scopes;
	const scope = currentScope() ?? '';
	const store = scopes[scope] ?? { notifications: [], preferences: [] };
	scopes[scope] = store;
	return store;
}

const KINDS = [
	{
		type: 'invoice-overdue',
		title: (n: number) => `Invoice ${1000 + n} is overdue`,
		body: 'It was due last Friday.',
	},
	{
		type: 'comment-added',
		title: (n: number) => `Ada commented on report ${n}`,
		body: 'Can we move the review to Monday?',
	},
	{
		type: 'export-ready',
		title: (n: number) => `Export ${n} is ready`,
		body: null,
	},
] as const;

/** Notifications from the newest, an hour apart, a third of them read. */
export function seedNotifications(
	count = 45,
	now = Date.now(),
): NotificationNode[] {
	return Array.from({ length: count }, (_, index) => {
		const kind = KINDS[index % KINDS.length] as (typeof KINDS)[number];
		const number = count - index;
		return {
			id: `n${number}`,
			type: kind.type,
			title: kind.title(number),
			body: kind.body,
			link: kind.type === 'export-ready' ? '/exports' : null,
			readAt:
				index % 3 === 2
					? new Date(now - index * 3_600_000 + 60_000).toISOString()
					: null,
			createdAt: new Date(now - index * 3_600_000).toISOString(),
		};
	});
}

export const seedPreferences = (): NotificationPreference[] => [
	{
		type: 'invoice-overdue',
		label: 'Overdue invoices',
		inApp: true,
		email: true,
		mandatory: true,
	},
	{
		type: 'comment-added',
		label: 'Comments',
		inApp: true,
		email: false,
		mandatory: false,
	},
	{
		type: 'export-ready',
		label: 'Finished exports',
		inApp: true,
		email: true,
		mandatory: false,
	},
];

/** Back to the seed data: the plugin's `mocks.seed`, and between specs. */
export function resetStore(db: MockState = mockState, now = Date.now()): void {
	const store = storeOf(db);
	store.notifications = seedNotifications(45, now);
	store.preferences = seedPreferences();
}
