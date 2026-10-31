import { requireMember } from '@alxia/access';
import { NotificationsError, toGraphqlError } from './errors';
import type { NotifyScope, Service } from './service';

/** What the resolvers read from the GraphQL context: the names the test host and a real host share. */
export interface Context {
	readonly viewer: { readonly id: string } | null;
	readonly access: never;
	readonly scope: () => Promise<{ tenant: { id: string }; member: unknown }>;
	readonly tenancy: {
		forModule(source: never, name: never): { mongo: unknown };
	};
}

/**
 * The viewer's own scope. The feed is the viewer's only: no resolver takes a
 * user id, and every service call is keyed on the viewer's id, so no grant is
 * involved (plan, Q7).
 */
async function own(ctx: Context): Promise<{
	userId: string;
	scope: NotifyScope;
}> {
	// Safe: the context is the host's, the guard reads its viewer and scope.
	const scope = (await requireMember(ctx as never)) as unknown as {
		tenant: { id: string };
	};
	const viewer = ctx.viewer as { id: string };
	const { mongo } = ctx.tenancy.forModule(
		scope as never,
		'notifications' as never,
	);
	return {
		userId: viewer.id,
		scope: { tenant: scope.tenant, mongo: mongo as never },
	};
}

async function guarded<T>(run: () => Promise<T>): Promise<T> {
	try {
		return await run();
	} catch (error) {
		if (error instanceof NotificationsError) throw toGraphqlError(error);
		throw error;
	}
}

export function createResolvers(service: Service) {
	return {
		Query: {
			notifications: (
				_: unknown,
				args: { first?: number; after?: string | null; unreadOnly?: boolean },
				ctx: Context,
			) =>
				guarded(async () => {
					const { userId, scope } = await own(ctx);
					return service.feed(scope, userId, {
						first: args.first ?? 20,
						after: args.after,
						unreadOnly: args.unreadOnly ?? false,
					});
				}),
			notificationUnreadCount: (_: unknown, __: unknown, ctx: Context) =>
				guarded(async () => {
					const { userId, scope } = await own(ctx);
					return service.unreadCount(scope, userId);
				}),
			notificationPreferences: (_: unknown, __: unknown, ctx: Context) =>
				guarded(async () => {
					const { userId, scope } = await own(ctx);
					return service.preferencesOf(scope, userId);
				}),
		},
		Mutation: {
			markNotificationsRead: (
				_: unknown,
				args: { ids: string[] },
				ctx: Context,
			) =>
				guarded(async () => {
					const { userId, scope } = await own(ctx);
					return service.markRead(scope, userId, args.ids);
				}),
			markAllNotificationsRead: (_: unknown, __: unknown, ctx: Context) =>
				guarded(async () => {
					const { userId, scope } = await own(ctx);
					return service.markAllRead(scope, userId);
				}),
			setNotificationPreference: (
				_: unknown,
				args: { input: { type: string; inApp: boolean; email: boolean } },
				ctx: Context,
			) =>
				guarded(async () => {
					const { userId, scope } = await own(ctx);
					return service.setPreference(scope, userId, args.input);
				}),
		},
	};
}
