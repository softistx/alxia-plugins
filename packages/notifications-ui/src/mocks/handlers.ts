import { graphql, HttpResponse } from 'msw';
import type { NotificationPreference } from '../model/types';
import { store } from './data';

/** The token the mock API accepts on the unsubscribe page. */
export const VALID_UNSUBSCRIBE_TOKEN = 'valid-token';

interface Body {
	data?: Record<string, any> | null;
	errors?: { message: string; extensions?: Record<string, any> }[];
}

const reply = (body: Body) => HttpResponse.json<Body>(body);

const refuse = (message: string, status: number) =>
	reply({
		data: null,
		errors: [{ message, extensions: { code: message, http: { status } } }],
	});

const unread = () =>
	store.notifications.filter((n) => n.readAt === null).length;

/**
 * msw handlers for the plugin's operations, on any GraphQL endpoint. They run
 * the same operations as the real API over the seeded store, so a host's
 * screens work without a backend. (Subscriptions are not mocked: the bell
 * shows the loaded count and stays still.)
 */
export const handlers = [
	graphql.query('NotificationFeed', ({ variables }) => {
		const {
			first = 20,
			after = null,
			unreadOnly = false,
		} = variables as {
			first?: number;
			after?: string | null;
			unreadOnly?: boolean;
		};
		const all = unreadOnly
			? store.notifications.filter((n) => n.readAt === null)
			: store.notifications;
		const start = after === null ? 0 : Number(after);
		const nodes = all.slice(start, start + first);
		const end = start + nodes.length;
		return reply({
			data: {
				notifications: {
					nodes,
					pageInfo: {
						hasNextPage: end < all.length,
						endCursor: nodes.length ? String(end) : null,
					},
					totalCount: all.length,
				},
				notificationUnreadCount: unread(),
			},
		});
	}),
	graphql.query('NotificationPreferences', () =>
		reply({ data: { notificationPreferences: store.preferences } }),
	),
	graphql.mutation('MarkNotificationsRead', ({ variables }) => {
		const ids = new Set((variables as { ids: string[] }).ids);
		let changed = 0;
		store.notifications = store.notifications.map((n) => {
			if (!ids.has(n.id) || n.readAt !== null) return n;
			changed += 1;
			return { ...n, readAt: new Date().toISOString() };
		});
		return reply({ data: { markNotificationsRead: changed } });
	}),
	graphql.mutation('MarkAllNotificationsRead', () => {
		const changed = unread();
		store.notifications = store.notifications.map((n) =>
			n.readAt === null ? { ...n, readAt: new Date().toISOString() } : n,
		);
		return reply({ data: { markAllNotificationsRead: changed } });
	}),
	graphql.mutation('SetNotificationPreference', ({ variables }) => {
		const input = (
			variables as {
				input: Pick<NotificationPreference, 'type' | 'inApp' | 'email'>;
			}
		).input;
		const current = store.preferences.find((p) => p.type === input.type);
		if (!current) return refuse('notifications.errors.unknown-type', 404);
		if (current.mandatory) return refuse('notifications.errors.mandatory', 403);
		const next = { ...current, inApp: input.inApp, email: input.email };
		store.preferences = store.preferences.map((p) =>
			p.type === input.type ? next : p,
		);
		return reply({ data: { setNotificationPreference: next } });
	}),
	graphql.mutation('UnsubscribeNotifications', ({ variables }) => {
		const { token } = variables as { token: string };
		if (token !== VALID_UNSUBSCRIBE_TOKEN)
			return refuse('notifications.errors.invalid-token', 400);
		return reply({ data: { unsubscribeNotifications: true } });
	}),
];
