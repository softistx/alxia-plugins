import {
	createExecutor,
	GraphQLHttpError,
	graphqlEndpoint,
	type MockState,
	mockState,
} from '@nxgt/msw-graphql';
import type { GraphQLFieldResolver, GraphQLSchema } from 'graphql';
import type { NotificationPreference } from '../model/types';
import { storeOf } from './data';
import { loadMockSchema } from './schema';

/** The token the mock API accepts on the unsubscribe page. */
export const VALID_UNSUBSCRIBE_TOKEN = 'valid-token';

export interface MockHandlersOptions {
	/** The GraphQL endpoint to answer. Default: any URL ending in `/graphql`. */
	readonly endpoint?: string | RegExp;
	/** The shared mock state the data lives in. Default: `@nxgt/msw-graphql`'s `mockState`. */
	readonly state?: MockState;
}

type Resolver = GraphQLFieldResolver<unknown, unknown>;

/** Puts `resolver` on a field of the mock schema; the schema is the contract, so a typo throws. */
function resolve(
	schema: GraphQLSchema,
	type: 'Query' | 'Mutation',
	field: string,
	resolver: Resolver,
): void {
	const root =
		type === 'Query' ? schema.getQueryType() : schema.getMutationType();
	const target = root?.getFields()[field];
	if (!target) throw new Error(`the mock schema has no ${type}.${field}`);
	target.resolve = resolver;
}

/** The plugin's resolvers over the `notifications` slice of `state`. */
function withResolvers(schema: GraphQLSchema, state: MockState): GraphQLSchema {
	const data = () => storeOf(state);
	const unread = () =>
		data().notifications.filter((n) => n.readAt === null).length;

	resolve(schema, 'Query', 'notifications', (_root, args) => {
		const {
			first = 20,
			after = null,
			unreadOnly = false,
		} = args as {
			first?: number;
			after?: string | null;
			unreadOnly?: boolean;
		};
		const all = unreadOnly
			? data().notifications.filter((n) => n.readAt === null)
			: data().notifications;
		const start = after === null ? 0 : Number(after);
		const nodes = all.slice(start, start + first);
		const end = start + nodes.length;
		return {
			nodes,
			pageInfo: {
				hasNextPage: end < all.length,
				endCursor: nodes.length ? String(end) : null,
			},
			totalCount: all.length,
		};
	});
	resolve(schema, 'Query', 'notificationUnreadCount', unread);
	resolve(schema, 'Query', 'notificationPreferences', () => data().preferences);
	resolve(schema, 'Mutation', 'markNotificationsRead', (_root, args) => {
		const ids = new Set((args as { ids: string[] }).ids);
		const store = data();
		let changed = 0;
		store.notifications = store.notifications.map((n) => {
			if (!ids.has(n.id) || n.readAt !== null) return n;
			changed += 1;
			return { ...n, readAt: new Date().toISOString() };
		});
		return changed;
	});
	resolve(schema, 'Mutation', 'markAllNotificationsRead', () => {
		const store = data();
		const changed = unread();
		store.notifications = store.notifications.map((n) =>
			n.readAt === null ? { ...n, readAt: new Date().toISOString() } : n,
		);
		return changed;
	});
	resolve(schema, 'Mutation', 'setNotificationPreference', (_root, args) => {
		const { input } = args as {
			input: Pick<NotificationPreference, 'type' | 'inApp' | 'email'>;
		};
		const store = data();
		const current = store.preferences.find((p) => p.type === input.type);
		if (!current)
			throw new GraphQLHttpError('notifications.errors.unknown-type', 404);
		if (current.mandatory)
			throw new GraphQLHttpError('notifications.errors.mandatory', 403);
		const next = { ...current, inApp: input.inApp, email: input.email };
		store.preferences = store.preferences.map((p) =>
			p.type === input.type ? next : p,
		);
		return next;
	});
	resolve(schema, 'Mutation', 'unsubscribeNotifications', (_root, args) => {
		if ((args as { token: string }).token !== VALID_UNSUBSCRIBE_TOKEN)
			throw new GraphQLHttpError('notifications.errors.invalid-token', 400);
		return true;
	});
	return schema;
}

/**
 * msw handlers for the plugin's operations, built on `@nxgt/msw-graphql`: each
 * operation is parsed, validated against the plugin's SDL and executed by
 * resolvers over the seeded data, so a host's screens work without a backend
 * and a document the API would refuse is refused here too. The data lives in
 * `state.notifications`, next to the host's own mock data. (Subscriptions are
 * not mocked: the bell shows the loaded count and stays still.)
 */
export function createHandlers({
	endpoint = /\/graphql$/,
	state = mockState,
}: MockHandlersOptions = {}) {
	// The schema loads on the first request, so importing the mocks stays synchronous.
	let ready: Promise<ReturnType<typeof createExecutor>> | undefined;
	const execute: ReturnType<typeof createExecutor> = async (input) => {
		ready ??= loadMockSchema().then((schema) =>
			createExecutor({ schema: withResolvers(schema, state), state }),
		);
		return (await ready)(input);
	};
	return [graphqlEndpoint(endpoint, execute)];
}
